"""Local Jupyter controller for the live MoldCell browser, using native MCP tools."""

from __future__ import annotations
import atexit
import asyncio
from collections import Counter
from contextlib import asynccontextmanager
from html import escape
from itertools import permutations
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import sys
from urllib.request import urlopen

from IPython.display import HTML, display
from mcp import ClientSession
from mcp.client.streamable_http import streamablehttp_client
import qwen_cell

ROOT = Path(__file__).resolve().parent
URL = qwen_cell.URL
GEOMETRY = json.loads((ROOT.parent / "web/src/layout.json").read_text(encoding="utf-8"))
RECIPES = {r["id"]: r for r in GEOMETRY["recipes"]}
TYPES = list(RECIPES)
BINS = ("OK", "NG", "HOLD")
_owned = None


def health():
    try:
        with urlopen(URL + "/health", timeout=1) as response:
            data = json.load(response)
            if data.get("moldcell"):
                return data
    except OSError:
        return None
    raise RuntimeError("Port in use. Set MOLDCELL_PORT to a free port.")


def stop_server():
    global _owned
    if _owned is not None and _owned.poll() is None:
        _owned.terminate()
        try:
            _owned.wait(4)
        except subprocess.TimeoutExpired:
            _owned.kill()
    _owned = None


atexit.register(stop_server)


async def start_server():
    global _owned
    if health():
        return "Connected to the active server"
    env = os.environ.copy()
    for var in ("OPENROUTER_API_KEY", "OPENAI_API_KEY"):
        env.pop(var, None)
    _owned = subprocess.Popen(
        [sys.executable, str(ROOT / "server.py")],
        env=env,
        cwd=ROOT,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        stdin=subprocess.DEVNULL,
    )
    for _ in range(100):
        await asyncio.sleep(0.1)
        if health():
            return "Server started"
        if _owned.poll() is not None:
            break
    stop_server()
    raise RuntimeError(
        "Server startup failed. Check dependencies and port with python lab/server.py."
    )


@asynccontextmanager
async def tools(*, run_id=None):
    options = (
        dict(headers={"X-MoldCell-Run": run_id}, sse_read_timeout=3600)
        if run_id
        else {}
    )
    async with streamablehttp_client(URL + "/mcp", **options) as channels:
        async with ClientSession(*channels[:2]) as session:
            await session.initialize()

            async def invoke(name, **args):
                result = await session.call_tool(name, args)
                if result.isError:
                    raise RuntimeError(result.content[0].text)
                if name == "capture_image":
                    return result.content[0].data
                return result.structuredContent or json.loads(result.content[0].text)

            yield invoke


def layout_scores(counts=(1, 3, 1)):
    values = {}
    for key in ("baseline", "compact"):
        cfg = GEOMETRY[key]
        pick = GEOMETRY["pick"]
        length = math.dist(cfg["outlet"], cfg["turn"]) + math.dist(cfg["turn"], pick)
        cx, z = cfg["rack"]
        reach = [math.dist(pick, (cx + i * cfg["pitch"], z)) for i in (-1, 0, 1)]
        robot = sum(f * d for f, d in zip(counts, reach))
        alternatives = [
            sum(f * d for f, d in zip(perm, reach)) for perm in permutations(counts)
        ]
        values[key] = {
            "belt": length,
            "reach": reach,
            "robot": robot,
            "total": length * sum(counts) + robot,
            "best": min(alternatives),
        }
    return values


def cause(exc):
    while getattr(exc, "exceptions", None):
        exc = exc.exceptions[0]
    return str(exc)
