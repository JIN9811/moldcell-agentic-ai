"""State, measurements, receipts and Qwen telemetry. No Python agent scheduler."""

import asyncio, json, os, secrets, time
from bridge import local_stream, validate_endpoint
import qwen_cell as q
from experiment import (
    Experiment,
    CASES,
    BINS,
    FRAMES,
    local_available,
    tools,
    describe,
    eligible,
)
from native_qwen import ACCESS, ROOT, PROFILES, execute, project

from inventory import PRODUCTS, items

DEFAULT_POLICY = "D455: clear OK, single defect NG, multiple or missing HOLD. SSAL: NG at 2000 or more flash pixels, otherwise HOLD."
LIVE = {}


def sorting_target(mode, data):
    """Resolve each order independently, including orders on a reused team."""
    if mode not in ("local", "external"):
        raise ValueError("Model connection required.")
    local = mode == "local"
    base = os.getenv("MOLDCELL_LOCAL_API", "") if local else q.API
    model = os.getenv("MOLDCELL_MODEL", "gemma4:31b") if local else q.MODEL
    if "base_url" in data or "model" in data:
        base, model = validate_endpoint(
            data.get("base_url", base), data.get("model", model)
        )
    if base.rstrip("/") == q.API and not data.get("key"):
        raise ValueError("Set API_KEY with getpass for OpenRouter.")
    return base.rstrip("/"), model


def compact(row):
    return {
        k: v
        for k, v in row.items()
        if k
        in (
            "shot",
            "source",
            "specimen",
            "metrics",
            "findings",
            "bin",
            "decision",
            "nest",
            "verification",
            "threshold_px",
            "margin_px",
            "distance_px",
            "review_band_px",
            "within_band",
        )
    }


class Team(Experiment):
    def __init__(self, mode, key, update):
        super().__init__(mode, key, update)
        self.jigs = None
        self.chat = []
        self.queue = []
        self.boundary_messages = []
        self.next_message = 1
        self.order = None
        self.policy_text = DEFAULT_POLICY
        self.lot = []
        self.cursor = self.turn = 0
        self.current = self.active_shot = None
        self.stopping = False
        self.play = asyncio.Event()
        self.play.set()
        self.control_lock = asyncio.Lock()
        self.paused_at = None
        self.pause_seconds = 0.0
        self.native_deadline = None
        self.started = time.monotonic()
        self.base_url = None
        self.model = (
            os.getenv("MOLDCELL_MODEL", "gemma4:31b") if mode == "local" else q.MODEL
        )
        self.phase = "READY"
        self.by_call = {}
        self.children = {}
        self.delegations = []
        self.active_ids = []
        self.selection = None
        self.last_source = None
        self.threshold = 2000
        self.band = None

    def resume(self, saved, live):
        """Recover completed history only when the physical browser state still matches."""
        last = saved["rows"][-1]
        if (
            live["phase"] != "SORTED"
            or live["shots"] != last["shot"]
            or live["counts"] != last["counts"]
            or live["destination"] != last["bin"]
            or live.get("specimen") != last.get("specimen")
        ):
            return False
        self.jigs = live.get("jigs")
        shift = saved["sorting"]
        self.chat, self.delegations = shift["chat"], shift["delegations"]
        self.rows, self.events, self.sessions = (
            saved["rows"],
            saved["events"],
            saved["sessions"],
        )
        self.turn, self.phase = shift["turn"], shift["phase"]
        self.policy_text = shift["policy_text"]
        self.last_source = last.get("specimen") or last["source"]
        self.next_message = 1 + sum(m["role"] == "Operator" for m in self.chat)
        self.threshold = shift.get("threshold_px", last.get("threshold_px", 2000))
        self.band = shift.get("review_band_px", last.get("review_band_px"))
        self.started -= saved["elapsed"]
        return True

    def active_time(self):
        return (self.paused_at or time.monotonic()) - self.pause_seconds

    def set_paused(self, paused):
        if paused == (not self.play.is_set()):
            return
        if paused:
            self.paused_at = time.monotonic()
            self.play.clear()
        else:
            self.pause_seconds += time.monotonic() - self.paused_at
            self.paused_at = None
            self.play.set()
        if self.native_deadline and not self.native_deadline.expired():
            self.native_deadline.reschedule(
                None
                if paused
                else asyncio.get_running_loop().time()
                + max(0, self.native_budget - self.active_time())
            )

    async def pause_control(self, rpc, paused):
        """Freeze the tool boundary and the owning browser, including in-flight motion."""
        async with self.control_lock:
            if paused == (not self.play.is_set()):
                return
            if paused:
                self.set_paused(True)
            try:
                reply = await rpc("set_paused", _owner=self.owner, paused=paused)
                if reply.get("paused") != paused:
                    raise RuntimeError("Pause state was not acknowledged by the cell.")
            except Exception:
                if paused:
                    self.set_paused(False)
                raise
            if not paused:
                self.set_paused(False)
            self.post(
                "Harness",
                "Paused · position retained" if paused else "Resumed",
                shot=self.active_shot,
            )

    def snapshot(self):
        return dict(
            chat=self.chat,
            jigs=self.jigs,
            work=self.order,
            selection=self.selection,
            active_shot=self.active_shot,
            policy_text=self.policy_text,
            threshold_px=self.threshold,
            review_band_px=self.band,
            lot_size=len(self.lot),
            cursor=self.cursor,
            queue=len(self.queue),
            stopping=self.stopping,
            paused=not self.play.is_set(),
            turn=self.turn,
            current=self.current,
            access=ACCESS,
            model=self.model,
            delegations=self.delegations,
            harness="Qwen Code · native agent",
            phase=self.phase,
        )

    def ledger(self):
        state = dict(
            policy=self.policy_text,
            phase=self.phase,
            shot=self.active_shot,
            source=self.last_source,
            active_report=compact(self.current or {}),
            jig_occupancy=self.jigs["occupied"] if self.jigs else None,
            requested=len(self.lot),
            sorted=self.cursor,
            end_lot=self.stopping,
            pending_instructions=self.queue[:],
            history=[compact(r) for r in self.rows[-6:]] if not self.order else [],
            threshold_px=self.threshold,
            review_band_px=self.band,
        )
        if not self.order:
            state["last_source"] = state.pop("source")
            state["input_search"] = self.selection
            state["prior_turns"] = [
                dict(
                    request=s["instruction"][:260],
                    reply=s["reply"][:320],
                    work=s.get("work"),
                )
                for s in self.sessions
                if s["role"] == "Coordinator" and s.get("reply")
            ][-3:]
        return state

    def post(self, role, text, recipient="", session=None, shot=None):
        self.chat.append(
            dict(
                role=role,
                text=text,
                to=recipient,
                shot=shot,
                session=session,
                time=time.time(),
            )
        )
        self.update(self)

    def enqueue(self, text):
        self.queue.append(dict(id=self.next_message, text=text))
        self.next_message += 1
        self.post("Operator", text)

    def handoff(self, role):
        """Visible state each delegate can use, independent of the coordinator's paraphrase."""
        report = self.current or {}
        shot = self.active_shot
        if role == "Quality" and report:
            packet = dict(inspection=compact(report), policy=self.policy_text)
            if self.boundary_messages:
                packet["operator_messages_before_shot"] = self.boundary_messages
            return packet
        if role == "Robot" and report.get("bin"):
            return dict(shot=shot, bin=report["bin"], phase=self.phase)
        if role in ("Inspection", "Verifier") and shot:
            return dict(
                shot=shot, sensor="photo" if self.last_source in FRAMES else "D455"
            )
        return None

    def delegate_context(self, role):
        for session in reversed(self.sessions):
            if session["role"] == role and session["status"] == "running":
                return session.get("evidence")
        return self.handoff(role)

    def session(self, role, task, parent=None, shot=None):
        sid = len(self.sessions) + 1
        s = dict(
            id=sid,
            role=role,
            part=shot,
            model=self.model,
            tools=ACCESS[role],
            instruction=task,
            system=ROOT if role == "Coordinator" else PROFILES[role],
            start=round(time.monotonic() - self.started, 3),
            status="running",
            parent_tool_use_id=parent,
            turn=self.turn,
            qwen_session=self.qid,
        )
        if evidence := self.handoff(role):
            s["evidence"] = evidence
        self.sessions.append(s)
        return s

    def close(self, session, failed=False):
        session.update(
            status="failed" if failed else "complete",
            end=round(time.monotonic() - self.started, 3),
        )

    def observe(self, data):
        """Use actual parent_tool_use_id and call IDs from the Qwen CLI, never a guessed chain."""
        if data.get("type") == "system" and data.get("subtype") == "init":
            self.qid = data["session_id"]
            self.root["qwen_session"] = self.qid
            self.root["qwen_version"] = data.get("qwen_code_version")
            self.root["registered"] = [
                x for x in data.get("agents", []) if x.capitalize() in PROFILES
            ]
            self.update(self)
            return
        parent = data.get("parent_tool_use_id")
        session = self.children.get(parent) if parent else self.root
        if not session:
            return
        for b in data.get("message", {}).get("content", []):
            if not isinstance(b, dict):
                continue
            if b.get("type") == "tool_use":
                name = b["name"].removeprefix("mcp__cell__")
                args = b["input"]
                cid = b["id"]
                event = dict(
                    t=round(time.monotonic() - self.started, 2),
                    role=session["role"],
                    tool=name,
                    args=args,
                    via="Qwen Code",
                    session=session["id"],
                    call_id=cid,
                    parent_tool_use_id=parent,
                    qwen_session=self.qid,
                    status="running",
                )
                self.events.append(event)
                self.by_call[cid] = event
                if name == "agent":
                    role = args["subagent_type"].capitalize()
                    child = self.session(role, args["prompt"], cid, self.active_shot)
                    self.children[cid] = child
                    self.delegations.append(
                        dict(
                            session=child["id"],
                            parent=session["id"],
                            role=role,
                            call_id=cid,
                            shot=self.active_shot,
                            turn=self.turn,
                            description=args["description"],
                        )
                    )
                    if self.active_shot is not None:
                        self.active_ids.append(child["id"])
                    self.emit(role, args["description"])
                    self.post(
                        "Coordinator",
                        args["description"],
                        role,
                        child["id"],
                        self.active_shot,
                    )
                else:
                    self.emit(session["role"], name.replace("_", " ").capitalize())
            elif b.get("type") == "tool_result":
                cid = b["tool_use_id"]
                e = self.by_call.get(cid)
                if not e:
                    continue
                v = b.get("content", "")
                if isinstance(v, str):
                    try:
                        v = json.loads(v)
                    except ValueError:
                        pass
                failed = b.get("is_error", False)
                e.update(result=v, status="failed" if failed else "complete")
                if e["tool"] == "agent":
                    child = self.children[cid]
                    self.close(child, failed)
                    child["reply"] = str(v)
                    self.emit("Coordinator", "Reviewing the report")
                    if child["role"] != "Process" or failed:
                        self.post(
                            child["role"],
                            str(v)[:500],
                            "Coordinator",
                            child["id"],
                            child["part"],
                        )
                self.update(self)

    async def dispatch_lot(self, source, count, policy, threshold, band, rationale=""):
        if self.order:
            raise ValueError(
                "This request already has a lot. Check the remaining quantity."
            )
        match = self.selection
        if match and (source not in match["eligible"] or count != match["count"]):
            # Return evidence to the coordinator. Never silently replace the source or quantity.
            return dict(
                dispatched=False,
                conflict="Source or quantity outside the requested inventory. No shot started.",
                search=match,
                action="Use a matching source and count or explain the gap to the operator.",
            )
        self.lot = items(source, count)
        self.threshold, self.band = threshold, band
        self.policy_text = policy
        medium = "Recorded photo" if self.lot[0] in FRAMES else "Simulated wrist camera"
        self.order = dict(
            source=source,
            count=len(self.lot),
            request=self.request,
            medium=medium,
            rationale=rationale,
        )
        self.root["work"] = dict(source=source, count=len(self.lot), medium=medium)
        self.post("Harness", f"{len(self.lot)} queued · {medium}")
        if rationale:
            self.post("Coordinator", rationale, "Operator", self.root["id"])
        return await self.advance()

    async def advance(self):
        await self.play.wait()
        if self.stopping or self.cursor >= len(self.lot):
            return {"remaining": 0, "end_lot": True}
        before = await self.call("Cell", "get_cell_state")
        await self.play.wait()
        if self.stopping:
            return {"remaining": 0, "end_lot": True}
        if before["busy"] or before["phase"] not in ("READY", "SORTED"):
            raise ValueError("An active part is still at the station.")
        self.boundary_messages = self.queue[:] if self.cursor else []
        self.before = before
        source = self.lot[self.cursor]
        self.active_ids = []
        self.active_shot = before["shots"] + 1
        self.last_source = source if source in FRAMES else "D455"
        self.current = None
        self.phase = "LOADING"
        self.emit("Coordinator", "Presenting the part")
        if source in FRAMES:
            await self.call("Cell", "load_specimen", frame=source)
        else:
            await self.call("Cell", "set_process_params", **CASES[PRODUCTS[source]])
        state = await self.call("Cell", "start_injection")
        self.phase = state["phase"]
        if self.phase != "ON_BELT" or state["shots"] != self.active_shot:
            raise RuntimeError("Part identifier mismatch.")
        self.update(self)
        return dict(
            shot=self.active_shot,
            source=self.last_source,
            phase=self.phase,
            index=self.cursor + 1,
            total=len(self.lot),
            policy=self.policy_text,
        )

    def policy(self, policy, threshold, band, pending_id=None):
        if threshold is not None:
            self.threshold = threshold
        if band is not None:
            self.band = band
        self.policy_text = policy
        if pending_id is not None:
            self.boundary_messages = [
                m for m in self.boundary_messages if m["id"] != pending_id
            ]
            self.queue[:] = [m for m in self.queue if m["id"] != pending_id]
        self.post("Coordinator", policy, "Quality", self.root["id"])
        return {"policy": policy}

    async def inspected(self):
        state = await self.call("Cell", "get_cell_state")
        r = state["review"]
        if not r or r["shot"] != self.active_shot:
            raise ValueError("Shot evidence mismatch")
        self.phase = "CHECKED"
        self.current = dict(
            shot=r["shot"],
            input=self.lot[self.cursor],
            origin=self.order["medium"],
            source="SSAL" if state["specimen"] else "D455",
            findings=r["findings"],
            metrics=r["metrics"],
            observation=r["reason"],
            agreement=sorted(r["findings"]) == sorted(r["reference"]),
            params={} if state["specimen"] else state["params"],
        )
        if state["specimen"]:
            self.current["specimen"] = state["specimen"]
            self.current["mask_score"] = self.mask_score
            margin = r["metrics"]["marked_pixels"] - self.threshold
            self.current.update(
                threshold_px=self.threshold, margin_px=margin, distance_px=abs(margin)
            )
            if self.band is not None:
                self.current.update(
                    review_band_px=self.band, within_band=abs(margin) <= self.band
                )
        else:
            self.current["frame"] = await self.call("Cell", "capture_image")
        self.update(self)
        return compact(self.current)

    def ticket(self, args, threshold):
        self.phase = "TICKETED"
        self.current.update(
            bin=args["bin"],
            decision=args["reason"],
            policy=self.policy_text,
            ticket=self.active_ids[-1] if self.active_ids else None,
        )
        if threshold is not None and self.current.get("specimen"):
            self.current["ticket_threshold_px"] = threshold
        self.update(self)

    async def deposited(self):
        state = await self.call("Cell", "get_cell_state")
        r = self.current
        expected = list(self.before["counts"])
        expected[BINS.index(r["bin"])] += 1
        if (
            state["phase"] != "SORTED"
            or state["shots"] != r["shot"]
            or state["counts"] != expected
            or state["destination"] != r["bin"]
        ):
            raise RuntimeError("Deposit does not match the issued ticket.")
        r.update(nest=state["nest"], counts=expected, sessions=self.active_ids.copy())
        self.jigs = state.get("jigs")
        self.rows.append(r)
        self.cursor += 1
        self.current = self.active_shot = None
        self.phase = "SORTED"
        self.update(self)
        return dict(
            nest=r["nest"], remaining=len(self.lot) - self.cursor, end_lot=self.stopping
        )

    def record(self, shot):
        for r in ([self.current] if self.current else []) + list(reversed(self.rows)):
            if r["shot"] == shot:
                self.advice_row = r
                return dict(
                    **compact(r),
                    settings=r["params"],
                    supported=eligible(r["findings"], r["params"])
                    if r["params"]
                    else [],
                )
        raise ValueError("Shot absent from the shift record.")

    def advise(self, choice, reason):
        r = self.advice_row
        if r.get("specimen"):
            v = "Check " + choice.replace("_", " ")
        elif choice in eligible(r["findings"], r["params"]):
            v = describe(choice, r["params"])
        else:
            v = "No supported adjustment"
        self.post(
            "Process",
            v + ". " + reason + " No settings changed.",
            "Operator",
            self.sessions[-1]["id"],
            r["shot"],
        )

    async def run_turn(self):
        local = os.getenv("MOLDCELL_LOCAL_API", "").rstrip("/")
        base = self.base_url or (local if self.mode == "local" else q.API)
        if (
            self.mode == "local"
            and base == local
            and not self.key
            and self.model == os.getenv("MOLDCELL_MODEL", "gemma4:31b")
            and not await asyncio.to_thread(local_available)
        ):
            raise RuntimeError("Gemma 4 is unavailable.")
        self.running = True
        self.final = ""
        self.run_id = secrets.token_hex(16)
        LIVE[self.run_id] = self
        try:
            with local_stream(
                base,
                self.model,
                project=lambda b: project(b, self.ledger, self.delegate_context),
                upstream_key=self.key,
                vllm=base == local,
            ) as (api, key):
                async with tools(run_id=self.run_id) as self.invoke:
                    state = await self.call("Cell", "launch_simulator")
                    self.phase = state["phase"]
                    self.jigs = state.get("jigs")
                    while self.queue:
                        await self.play.wait()
                        self.turn += 1
                        self.request = self.queue.pop(0)["text"]
                        if self.active_shot is None:
                            self.selection = self.order = None
                            self.lot = []
                            self.cursor = 0
                        self.by_call.clear()
                        self.children.clear()
                        self.qid = None
                        self.root = self.session("Coordinator", self.request)
                        self.emit("Coordinator", "Reading the instruction")
                        reply = await execute(self, self.request, api, key)
                        await self.play.wait()
                        self.root["reply"] = reply
                        self.close(self.root)
                        if (
                            self.order
                            and self.cursor < len(self.lot)
                            and not self.stopping
                            and not self.current
                        ):
                            raise RuntimeError("Incomplete order. " + reply[:200])
                        if self.order and self.cursor:
                            self.final = f"{self.cursor} of {len(self.lot)} sorted"
                            self.post(
                                "Harness",
                                self.final
                                + (
                                    " · stopped at part boundary"
                                    if self.stopping
                                    else " · deposits verified"
                                ),
                            )
                        else:
                            self.final = "Response complete"
                        if reply and self.chat[-1]["role"] != "Process":
                            self.post("Coordinator", reply, "Operator", self.root["id"])
                    self.emit("Complete", self.final)
        finally:
            for session in self.sessions:
                if session["status"] == "running":
                    self.close(session, True)
            self.set_paused(False)
            LIVE.pop(self.run_id, None)
            self.running = False
            self.key = None
            self.queue.clear()
