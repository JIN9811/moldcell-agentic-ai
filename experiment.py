"""MoldCell conference experiment. Separate assignments for observation, routing and diagnosis."""

import asyncio, os, json, shutil, time
from contextlib import nullcontext
from urllib.request import urlopen
from pathlib import Path
from html import escape
import qwen_cell as q
from specimens import FRAMES, ASSETS
import base64
from bridge import local_stream
from moldcell_lab import tools, RECIPES, TYPES, BINS, cause, start_server, health

NOMINAL = {k: v for k, v in RECIPES["OK"].items() if k not in ("id", "label")}
UNITS = {
    "pressure": ("Injection pressure", "MPa"),
    "temp": ("Melt temperature", "°C"),
    "pack": ("Holding pressure", "MPa"),
    "speed": ("Injection speed", "mm/s"),
}
CASES = {k: {p: rec[p] for p in NOMINAL} for k, rec in RECIPES.items()}
CASES.update(
    COLD=dict(NOMINAL, temp=195),
    BOTH=dict(NOMINAL, pressure=88, temp=195),
    HIGH=dict(NOMINAL, pressure=152),
    TRIPLE=dict(NOMINAL, pressure=88, temp=195, pack=34),
)
CASES.update({frame: {} for frame in FRAMES})
CASES["D05"] = dict(NOMINAL, speed=105, temp=205)
GOALS = {
    "fill": "Restore material in the unfilled corner on the next part. Excess material can wait.",
    "edge": "Remove excess material beyond the part edge on the next part. The unfilled corner can wait.",
}
STUDIES = ("linked", "masked", "fixed", "informed")
CASELABEL = {
    "SHORT": "A  ·  Short shot",
    "COLD": "B  ·  Short shot",
    "BOTH": "C  ·  Persistent short shot",
    "HOLD": "D  ·  Multiple defects",
    "FLASH": "E  ·  Flash",
    "SINK": "F  ·  Sink mark",
    "OK": "G  ·  Nominal",
    "HIGH": "H  ·  Flash",
    "TRIPLE": "I  ·  Adjustment limit",
}
LABEL = {k: r["label"] for k, r in RECIPES.items()} | {
    "HOLD": "Hold",
    "NO_PART": "No part",
}


def eligible(flags, p):
    """Only variables that agree with BOTH the image and measured settings."""
    return [
        k
        for f, k, bad in [
            ("SHORT", "pressure", p["pressure"] < 100),
            ("SHORT", "temp", p["temp"] < 210),
            ("FLASH", "speed", p["speed"] > 100),
            ("FLASH", "pressure", p["pressure"] > 145),
            ("SINK", "pack", p["pack"] < 45),
        ]
        if f in flags and bad
    ]


def destination(flags):
    if "NO_PART" in flags or len(flags) > 1:
        return "HOLD"
    return "NG" if flags else "OK"


def describe(key, before):
    label, unit = UNITS[key]
    return f"{label} {before[key]:g} → {NOMINAL[key]:g} {unit}"


def local_available():
    base = os.environ.get("MOLDCELL_LOCAL_API")
    if base and shutil.which("qwen"):
        try:
            with urlopen(base.rstrip("/") + "/models", timeout=2) as r:
                return any(
                    v["id"] == os.getenv("MOLDCELL_MODEL", "gemma4:31b")
                    for v in json.load(r)["data"]
                )
        except (ValueError, OSError):
            pass
    return False


SYSTEM = """You handle {role} for the simulated molding cell. Use native MCP tool calls only, one at a time. Do not repeat calls. Stop on error. Reply with Done when finished."""


class Experiment:
    def __init__(self, mode="rules", key=None, update=None):
        self.update = update or (lambda x: None)
        self.key = key
        self.mode = mode
        self.history = []
        self.rows = []
        self.events = []
        self.running = False
        self.message = "Idle"
        self.role = ""
        self.started = 0
        self.via = ""
        self.final = ""
        self.last_frame = ""
        self.ideas = []
        self.sessions = []
        self.dispatch = None
        self.study = None
        self.goal = None

    @property
    def engine(self):
        return {
            "local": "Gemma 4 31B · Qwen Code",
            "external": "Gemma 4 · OpenRouter",
            "rules": "Rule controller",
        }[self.mode]

    def emit(self, role, text, via=""):
        self.role, self.message, self.via = role, text, via
        self.update(self)

    def log(self, role, tool, args, via="Python", payload=None):
        event = dict(
            t=round(time.monotonic() - self.started, 2),
            role=role,
            tool=tool,
            args=args,
            via=via,
        )
        if payload is not None:
            event["result"] = payload
        self.events.append(event)
        self.update(self)

    async def call(self, role, tool, **args):
        out = await self.invoke(tool, **args)
        payload = (
            out
            if tool
            in (
                "get_process_params",
                "measure_surface",
                "localize_flash",
                "report_inspection",
                "request_process_check",
                "set_process_params",
                "get_defect_rules",
            )
            else None
        )
        if tool in ("get_cell_state", "launch_simulator"):
            payload = {k: out[k] for k in ("phase", "counts", "shots")}
        self.log(role, tool, args, payload=payload)
        return out

    async def agent(self, role, tools_allowed, task):
        args = dict(
            names=tools_allowed,
            instructions=SYSTEM.format(role=role),
            api=self.api,
            model=self.model,
        )
        session = dict(
            id=len(self.sessions) + 1,
            role=role,
            model=self.model,
            part=len(self.rows) + (1 if role in ("Inspection", "Routing") else 0),
            tools=tools_allowed,
            instruction=task,
            system=args["instructions"],
            start=round(time.monotonic() - self.started, 3),
            status="running",
        )
        self.sessions.append(session)
        self.update(self)
        try:
            _, calls, replies = await asyncio.to_thread(
                q.agent, role, task, self.token, **args
            )
        except Exception:
            session.update(
                status="failed", end=round(time.monotonic() - self.started, 3)
            )
            raise
        session.update(status="complete", end=round(time.monotonic() - self.started, 3))
        for ref, name, params in calls:
            content = replies[ref]
            if isinstance(content, str):
                try:
                    content = json.loads(content)
                except ValueError:
                    pass
            if isinstance(content, dict):
                content = {
                    k: v
                    for k, v in content.items()
                    if k not in ("logs", "advice", "review", "params", "url")
                }
            self.log(role, name, params, "Qwen Code", content)
            self.events[-1].update(session=session["id"], call_id=ref)
        return [(name, params) for _, name, params in calls]

    async def shot(self):
        idx = len(self.rows) + 1
        before = await self.call("Verifier", "get_cell_state")
        if before["busy"] or before["phase"] not in ("READY", "SORTED"):
            raise ValueError("Complete or reset the active cycle.")
        photo = before.get("specimen")
        classify = self.ai and not self.study
        sequence = (
            ["start_injection", "read_wrist_metrics", "report_inspection"]
            if classify
            else ["start_injection", "measure_surface"]
        )
        if photo:
            sequence = ["start_injection", "localize_flash", "report_inspection"]
        self.emit("Inspection", f"Inspecting part {idx}", " → ".join(sequence))
        if self.ai:
            prompt = (
                "Call start_injection once, then read_wrist_metrics. Use the numbers to "
                "classify the part. Use report_inspection exactly once. If present is false, "
                "report only NO_PART. Otherwise include every matching finding in this order: "
                "SHORT if cornerFillPct < 45, FLASH if overflowPct > 30, SINK if centerBrightnessPct < 60. "
                "For a pass report findings=[] and one measured value. Give an English reason "
                "in 10 words or less with observed percentages and relevant limits. Use plain words like corner fill instead of field names."
                if classify
                else "Call start_injection once, then call measure_surface on the new part."
            )
            if photo:
                prompt = (
                    "Call start_injection once. Then call localize_flash once. "
                    "Use report_inspection once with findings=[FLASH] if status is CANDIDATE, or [] otherwise. "
                    "Give an English reason of up to nine words citing the marked pixel count."
                )
            calls = await self.agent("Inspection", sequence, prompt)
            if [c[0] for c in calls] != sequence:
                raise RuntimeError("Incomplete inspection trace.")
        else:
            await self.call("Inspection", "start_injection")
            if photo:
                data = await self.call("Inspection", "localize_flash")
                await self.call(
                    "Inspection",
                    "report_inspection",
                    findings=["FLASH"] if data["status"] == "CANDIDATE" else [],
                    reason=f"{data['marked_pixels']} candidate pixels",
                )
            else:
                await self.call("Inspection", "measure_surface")
        checked = await self.call("Verifier", "get_cell_state")
        assert (
            checked["phase"] == "CHECKED" and checked["shots"] == before["shots"] + 1
        ), "Unexpected part ID"
        review = checked["review"]
        self.last_frame = (
            base64.b64encode((ASSETS / f"{photo}.png").read_bytes()).decode()
            if photo
            else await self.call("Inspection", "capture_image")
        )
        flags = review["findings"]
        if classify:
            report = calls[-1][1]
            assert sorted(set(report["findings"])) == sorted(flags), "Report mismatch."
        route_prompt = f"Findings: {json.dumps(flags)}. Route an empty list to OK, a single defect to NG, multiple defects or NO_PART to HOLD. Call pick_product then choose the bin in place_product."
        if photo:
            area = review["metrics"]["marked_pixels"]
            target = "NG" if flags == ["FLASH"] and area >= 2000 else "HOLD"
            route_prompt = f"Photograph report: {flags}, {area} candidate pixels. Simulation rule: use NG only for FLASH with at least 2000 candidate pixels. Otherwise use HOLD. Call pick_product then place_product with your selected bin."
        else:
            target = destination(flags)
        assert target == review["bin"] and review["shot"] == checked["shots"], (
            "Part ID or classification mismatch."
        )
        meaning = " · ".join(LABEL[f] for f in flags) or "Pass"
        self.emit(
            "Routing",
            f"{meaning} · transferring part",
            "pick_product → place_product",
        )
        if self.ai:
            calls = await self.agent(
                "Routing",
                ["pick_product", "place_product"],
                route_prompt,
            )
            if calls != [("pick_product", {}), ("place_product", {"bin": target})]:
                raise RuntimeError(
                    "Routing command does not match the inspection result."
                )
        else:
            await self.call("Routing", "pick_product")
            await self.call("Routing", "place_product", bin=target)
        after = await self.call("Verifier", "get_cell_state")
        expected = list(before["counts"])
        expected[BINS.index(target)] += 1
        assert (
            after["counts"] == expected
            and after["phase"] == "SORTED"
            and after["review"] == review
            and after["shots"] == checked["shots"]
        ), "Bin count mismatch"
        row = dict(
            number=idx,
            shot=review["shot"],
            metrics=review["metrics"],
            findings=flags,
            code=review["code"],
            bin=target,
            frame=self.last_frame,
            params={} if photo else before["params"],
            counts=after["counts"],
            change="",
            reason="",
            variable=None,
        )
        if classify:
            row["inspection_reason"] = report["reason"]
            row["reference"] = review["reference"]
            row["agreement"] = sorted(flags) == sorted(review["reference"])
        if photo:
            row.update(specimen=photo, frame_format="png")
        self.rows.append(row)
        self.emit("Verifier", f"Confirmed deposit in {target}", "get_cell_state")
        return row

    async def review_photo(self, row):
        self.emit("Process", "Choosing a diagnostic check")
        if self.ai:
            task = (
                f"Inspection reported {row['findings']} with {row['metrics']['marked_pixels']} marked pixels. "
                "No production readings accompany this photograph. Select one useful next check via request_process_check. "
                "Give a short English reason in up to ten words. Do not claim a cause or invent measurements."
            )
            calls = await self.agent("Process", ["request_process_check"], task)
            if len(calls) != 1 or calls[0][0] != "request_process_check":
                raise RuntimeError("Missing process check")
            choice = calls[0][1]
        else:
            choice = await self.call(
                "Process",
                "request_process_check",
                check="parting_line" if row["findings"] else "image",
                reason="No paired process measurements.",
            )
        row.update(
            proposed=choice["check"],
            reason=choice["reason"],
            change="Check " + choice["check"].replace("_", " "),
        )
        self.update(self)

    async def delegate(self, row):
        """Only the priority agent sees the objective in the two MAS treatments."""
        evidence = {k: row[k] for k in ("findings", "metrics")}
        self.emit("Priority", "Selecting the target defect", "prioritize_finding")
        task = (
            f"Production objective: {GOALS[self.goal]} Observations: {json.dumps(evidence)}. "
            "Choose the single observed defect to address now. Call prioritize_finding once. "
            "Explain your selection in one short English sentence. Do not recommend settings."
        )
        calls = await self.agent("Priority", ["prioritize_finding"], task)
        if len(calls) != 1 or calls[0][0] != "prioritize_finding":
            raise RuntimeError("Expected one priority selection.")
        decision = calls[0][1]
        if decision["finding"] not in row["findings"]:
            raise RuntimeError("The selected defect was not observed.")
        # This is the only experimental manipulation between the two model treatments.
        delivered = decision["finding"] if self.study == "linked" else None
        self.dispatch = dict(
            sender="Priority",
            recipient="Process",
            selected=decision["finding"],
            reason=decision["reason"],
            delivered=delivered,
        )
        self.update(self)
        return delivered

    async def diagnose(self, row):
        priority = await self.delegate(row) if self.ai and self.study else None
        self.emit(
            "Process",
            "Checking settings against visual defects",
            "get_process_params · get_defect_rules",
        )
        if self.ai:
            evidence = {k: row[k] for k in ["findings", "metrics"]}
            task = f"""Observed {json.dumps(evidence)}. Prior interventions {json.dumps(self.ideas)}. Nominal settings {json.dumps(NOMINAL)}.
Read get_process_params and get_defect_rules. Call propose_trial exactly once with one variable supported by BOTH the findings and an actual threshold violation. Choose one of pressure, temp, speed, pack, stop. For multiple deviations choose just one. If none match, choose stop. Give a short English reason with the observed value and the threshold."""
            if self.study:
                task = (
                    f"Priority message: {json.dumps(priority)}. If a priority is supplied, address that defect first. "
                    "If null, choose any supported defect. " + task
                )
            calls = await self.agent(
                "Process",
                ["get_process_params", "get_defect_rules", "propose_trial"],
                task,
            )
            names = [c[0] for c in calls]
            if (
                sorted(names)
                != ["get_defect_rules", "get_process_params", "propose_trial"]
                or names[-1] != "propose_trial"
            ):
                raise RuntimeError("Incomplete diagnostic tool sequence.")
            item = calls[-1][1]
            key = item["variable"]
            reason = item["reason"]
        else:
            p = await self.call("Process", "get_process_params")
            await self.call("Process", "get_defect_rules")
            flags = row["findings"]
            if self.study == "informed":
                requested = {"fill": "SHORT", "edge": "FLASH"}[self.goal]
                flags = [requested] if requested in flags else flags
            key = next(iter(eligible(flags, p)), "stop")
            reason = {
                "pressure": "Injection pressure is outside the permitted range.",
                "temp": "Melt temperature is below 210 °C.",
                "pack": "Holding pressure is below 45 MPa.",
                "speed": "Injection speed exceeds 100 mm/s.",
                "stop": "No matching process deviation.",
            }[key]
        current = await self.call("Verifier", "get_process_params")
        assert current == row["params"], "Settings changed after injection."
        row["eligible"] = eligible(row["findings"], current)
        row["proposed"] = key
        row["reason"] = reason
        if key not in eligible(row["findings"], current):
            row["change"] = "Abstain"
            return None
        row["variable"] = key
        row["change"] = describe(key, current)
        self.ideas.append({"observed": row["findings"], "proposed": key})
        return key

    async def trial(
        self, case="COLD", policy="agent", budget=2, *, study=None, goal=None
    ):
        """Observe first. In recovery mode a single change is tested on a NEW shot."""
        if self.running:
            raise RuntimeError("Run in progress")
        if case not in CASES and case not in ("FIVE", "CURRENT"):
            raise ValueError(case)
        if policy not in ("agent", "fixed", "single", "repeat"):
            raise ValueError(policy)
        if policy == "fixed" and case not in ("SHORT", "COLD", "BOTH"):
            raise ValueError("Select a short shot for the pressure-only policy.")
        if self.mode == "external" and not self.key:
            raise ValueError("OpenRouter key required.")
        if self.mode == "local" and not local_available():
            raise ValueError("Local model unavailable.")
        if study:
            if (
                study not in STUDIES
                or goal not in GOALS
                or case != "D05"
                or policy != "agent"
            ):
                raise ValueError("Invalid decision experiment.")
            if (study in ("linked", "masked")) != (self.mode != "rules"):
                raise ValueError("Controller does not match treatment.")
            budget = 1
        self.sessions = []
        self.study, self.goal, self.dispatch = study, goal, None
        self.run_mode = self.mode
        self.ai = self.mode != "rules" and policy != "fixed"
        self.model = (
            os.environ.get("MOLDCELL_MODEL", "gemma4:31b")
            if self.mode == "local"
            else q.MODEL
        )
        stream = (
            local_stream(os.environ["MOLDCELL_LOCAL_API"], self.model)
            if self.mode == "local" and self.ai
            else nullcontext((q.API, self.key))
        )
        self.rows = []
        self.events = []
        self.ideas = []
        self.last_frame = ""
        self.final = ""
        self.running = True
        self.started = time.monotonic()
        self.case = case
        self.policy = policy
        self.emit("Setup", "Connecting to cell", "launch_simulator")
        try:
            if not await asyncio.to_thread(health):
                await start_server()
            with stream as (self.api, self.token):
                async with tools() as self.invoke:
                    state = await self.call("Setup", "launch_simulator")
                    if state["busy"] or state["phase"] not in ("READY", "SORTED"):
                        raise ValueError("Complete or reset the active cycle.")
                    plan = (
                        TYPES
                        if case == "FIVE"
                        else [case] * (5 if policy == "repeat" else 1)
                    )
                    if case in FRAMES and policy == "repeat":
                        pos = FRAMES.index(case)
                        plan = FRAMES[pos:] + FRAMES[:pos]
                    for step, choice in enumerate(plan):
                        if choice in FRAMES:
                            await self.call("Controller", "load_specimen", frame=choice)
                            row = await self.shot()
                            await self.review_photo(row)
                            self.final = f"{step + 1} SSAL sorted"
                            continue
                        if choice == "CURRENT" and state.get("specimen"):
                            await self.call(
                                "Controller", "set_process_params", **state["params"]
                            )
                        if choice != "CURRENT":
                            actual = await self.call(
                                "Controller", "set_process_params", **CASES[choice]
                            )
                            assert actual == CASES[choice]
                        for n in range(budget + 1):
                            row = await self.shot()
                            if row["bin"] == "OK":
                                self.final = (
                                    "Recovery verified" if n else "Pass verified"
                                )
                                break
                            if "NO_PART" in row["findings"]:
                                self.final = "Check part position"
                                break
                            if policy == "fixed":
                                if n:
                                    self.final = "Short shot persists"
                                    break
                                key = "pressure"
                                target = row["params"][key] + 20
                                row.update(
                                    variable=key,
                                    change=f"Injection pressure {row['params'][key]:g} → {target:g} MPa",
                                    reason="Fixed policy adds 20 MPa to injection pressure.",
                                )
                            else:
                                if n == budget and policy == "agent" and case != "FIVE":
                                    self.final = "Adjustment limit reached"
                                    break
                                key = await self.diagnose(row)
                                if not key:
                                    self.final = "No valid intervention"
                                    break
                                target = NOMINAL[key]
                            self.emit(
                                "Process", row["change"], "Basis · " + row["reason"]
                            )
                            if policy in ("single", "repeat") or case == "FIVE":
                                self.final = "Sorted · recommendation only"
                                break
                            actual = await self.call(
                                "Controller", "set_process_params", **{key: target}
                            )
                            assert actual == dict(row["params"], **{key: target}), (
                                "Single-variable check failed"
                            )
                            self.log(
                                "Verifier",
                                "compare_settings",
                                {key: [row["params"][key], actual[key]]},
                            )
                        if len(plan) > 1:
                            self.final = f"{step + 1} parts sorted"
            if self.study and len(self.rows) == 2:
                target = {"fill": "SHORT", "edge": "FLASH"}[self.goal]
                last = self.rows[-1]
                self.final = (
                    "Unverified"
                    if "NO_PART" in last["findings"]
                    else "Target remains"
                    if target in last["findings"]
                    else "Target cleared"
                )
            self.emit("Complete", self.final, "get_cell_state")
            return self.rows
        except Exception as e:
            self.final = "Run stopped"
            self.emit("Stopped", cause(e)[:180])
            raise RuntimeError(cause(e)) from None
        finally:
            self.running = False
            self.elapsed = round(time.monotonic() - self.started, 1)
            self.history.append(
                dict(
                    case=case,
                    policy=policy,
                    mode=self.mode if self.ai else "rules",
                    result=self.final,
                    seconds=self.elapsed,
                    rows=self.rows,
                    events=self.events,
                )
            )
            self.update(self)
