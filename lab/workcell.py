"""Notebook client for the same controller used by Monitor."""

import asyncio
import base64
import json
import os
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from IPython.display import display, Image
from moldcell_lab import start_server, URL, tools
from bridge import validate_endpoint
from qwen_cell import API as OPENROUTER


def _request(path, payload=None):
    request = Request(
        URL + path,
        headers={"X-MoldCell": "1", "Content-Type": "application/json"},
        data=None if payload is None else json.dumps(payload).encode(),
    )
    try:
        with urlopen(request, timeout=30) as response:
            return json.load(response)
    except HTTPError as exc:
        raise RuntimeError(json.load(exc).get("error", str(exc))) from None


async def request(path, payload=None):
    return await asyncio.to_thread(_request, path, payload)


class Cell:
    def __init__(self):
        self.controller = "rules"
        self.key = None
        self._sorting = None
        self.last = {}

    async def connect(self, *, base_url=None, model=None, api_key=None):
        """Optionally select a chat-completions endpoint for this client's sorting orders."""
        await start_server()
        async with tools() as invoke:
            state = await invoke("launch_simulator")
        self.config = await request("/api/config")
        settings = None
        if base_url is not None or model is not None or api_key is not None:
            local = os.getenv("MOLDCELL_LOCAL_API", "").strip().rstrip("/")
            key = (api_key or "").strip() or None
            if not (base_url or local) and self.config["local"] and not key:
                # A separately launched server can own the local URL.
                settings = dict(mode="local", model=model)
            else:
                base, name = validate_endpoint(base_url or local, model)
                if base == OPENROUTER and not key:
                    raise ValueError("Set API_KEY with getpass for OpenRouter.")
                settings = dict(
                    base_url=base,
                    model=name,
                    key=key,
                    mode="local" if base == local else "external",
                )
        self.controller = "local" if self.config["local"] else "rules"
        self._sorting = settings
        print(
            f"{URL}/mcp   {state['phase']}   {self.config['clients']} connected tab(s)"
        )
        if settings:
            label = (
                "MOLDCELL_LOCAL_API"
                if settings["mode"] == "local"
                else settings["base_url"]
            )
            print("LLM endpoint", label)
            print(
                "Qwen Code",
                settings["model"],
                "·",
                "Bearer token" if key else "No API key",
            )
        else:
            print(
                "Controller",
                {"local": "Gemma 4 via Qwen Code", "rules": "Rule-based"}[
                    self.controller
                ],
            )

    async def reset(self):
        self.last = await request("/api/run", {"reset": True})

    async def pause(self):
        return await request("/api/run", {"pause": True})

    async def resume(self):
        return await request("/api/run", {"resume": True})

    async def end_lot(self):
        return await request("/api/run", {"stop": True})

    async def chat(self, instruction, *, wait=True):
        """Send a natural language task to the sorting coordinator."""
        if self._sorting is not None:
            data = {"chat": instruction, **self._sorting}
        elif self.controller not in ("local", "external"):
            raise RuntimeError(
                "The sorting exercise requires Gemma 4 via Qwen Code. Configure the model first."
            )
        else:
            data = {"chat": instruction, "mode": self.controller}
            if self.controller == "external":
                if not self.key:
                    raise ValueError("Set cell.key with getpass first.")
                data["key"] = self.key
        result = await request("/api/run", data)
        if result.get("control"):
            return result
        job = result["id"]
        return await self.wait_for_shift(job) if wait else job

    async def wait_for_shift(self, job):
        progress = display("Connected to the sorting harness", display_id=True)
        version = -1
        while True:
            status = await request("/api/status?v=" + str(version))
            if version != status["version"]:
                version = status["version"]
                if status["id"] != job:
                    raise RuntimeError("The active job has changed.")
                self.last = status
                if progress:
                    progress.update(
                        "Paused"
                        if (status.get("sorting") or {}).get("paused")
                        else f"{status['role']}   {status['message']}   {len(status['rows'])} sorted"
                    )
                if not status["running"]:
                    if status.get("error"):
                        raise RuntimeError(status["error"])
                    return status
            await asyncio.sleep(0.55)

    async def compare(self, goal="edge", study="linked"):
        """Run one matched D05 intervention, then measure a new part."""
        mode = self.controller if study in ("linked", "masked") else "rules"
        if mode == "rules" and study in ("linked", "masked"):
            raise ValueError("Select a local model or external controller for MAS.")
        return await self.run("D05", "agent", mode, study=study, goal=goal)

    async def run(
        self, case="COLD", policy="agent", controller=None, *, study=None, goal=None
    ):
        mode = controller or self.controller
        if policy == "fixed":
            mode = "rules"
        data = {"case": case, "policy": policy, "mode": mode}
        if study:
            data.update(study=study, goal=goal)
        if mode == "external":
            if not self.key:
                raise ValueError("Set cell.key with getpass first.")
            data["key"] = self.key
        rid = (await request("/api/run", data))["id"]
        progress = display(f"{rid}   {case}   {policy}   {mode}", display_id=True)
        last_version = -1
        while True:
            r = await request("/api/status?v=" + str(last_version))
            if r["version"] != last_version:
                last_version = r["version"]
                if r["id"] != rid:
                    raise RuntimeError("The active run has changed.")
                self.last = r
                if progress:
                    progress.update(f"{rid}   {case}   {mode}   {r.get('message', '')}")
                if not r["running"]:
                    break
            await asyncio.sleep(0.45)
        if r.get("error"):
            raise RuntimeError(r["error"])
        for row in r["rows"]:
            print(
                f"{row['shot']:03}  {row['code']:<6}  {row['bin']:<4}  {row['change']}"
            )
        return r


def show_frame(row):
    display(Image(data=base64.b64decode(row["frame"]), width=350))
    print("Measurements", row["metrics"])
    print("Findings", row["findings"], "    Bin", row["bin"])
    if row["reason"]:
        print(row["reason"])
