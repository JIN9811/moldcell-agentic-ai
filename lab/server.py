"""MoldCell local server. One active browser tab owns the simulation."""

from __future__ import annotations
import asyncio
import base64
import os
import sys
import threading
import uuid
import webbrowser
from pathlib import Path
from typing import Annotated, Literal
from pydantic import Field
from specimens import inspect_photo, FRAMES
from inventory import Sample, Medium, Quantity, catalog, cycles
import uvicorn
from mcp.server.fastmcp import FastMCP, Image
from starlette.responses import JSONResponse
from starlette.routing import WebSocketRoute, Route, Mount
from starlette.staticfiles import StaticFiles
from starlette.websockets import WebSocketDisconnect

PORT = int(os.environ.get("MOLDCELL_PORT", "8765"))
URL = f"http://127.0.0.1:{PORT}"
mcp = FastMCP(
    "MoldCell", host="127.0.0.1", port=PORT, stateless_http=True, json_response=True
)


def selected_team():
    from team import LIVE

    request = mcp.get_context().request_context.request
    return LIVE.get(request.headers.get("X-MoldCell-Run")) if request else None


clients = {}
ready = asyncio.Event()


async def ws(socket):
    if socket.headers.get("origin") not in {URL, f"http://localhost:{PORT}"}:
        await socket.close()
        return
    await socket.accept()
    pending = clients[socket] = {}
    ready.set()
    try:
        while True:
            reply = await socket.receive_json()
            future = pending.get(reply.get("id"))
            if future is not None and not future.done():
                if "error" in reply:
                    future.set_exception(RuntimeError(reply["error"]))
                else:
                    future.set_result(reply["data"])
    except WebSocketDisconnect:
        pass
    finally:
        clients.pop(socket, None)
        if not clients:
            ready.clear()
        for future in pending.values():
            if not future.done():
                future.set_exception(RuntimeError("Browser disconnected."))


async def rpc(name, *, _owner=None, **args):
    team = None
    if name != "set_paused":
        try:
            team = selected_team()
        except (LookupError, ValueError):
            # Monitor requests run outside an MCP context.
            pass
    if team:
        _owner = team.owner
        await team.play.wait()
    if not clients and name == "launch_simulator":
        await asyncio.to_thread(webbrowser.open, URL + "/")
    if not clients:
        try:
            await asyncio.wait_for(
                ready.wait(), timeout=18 if name == "launch_simulator" else 2
            )
        except TimeoutError:
            raise RuntimeError(f"{URL}/ is not connected.") from None
    socket = (
        next(reversed(clients))
        if not _owner
        else next(
            (ws for ws in clients if ws.query_params.get("owner") == _owner), None
        )
    )
    if socket is None:
        raise RuntimeError("The active cell disconnected.")
    key = uuid.uuid4().hex
    pending = clients[socket]
    future = pending[key] = asyncio.get_running_loop().create_future()
    try:
        await socket.send_json(dict(id=key, name=name, args=args))
        if name == "set_paused":
            return await asyncio.wait_for(future, timeout=5)
        now = team.active_time if team else asyncio.get_running_loop().time
        deadline = now() + 75
        while not future.done():
            if team:
                await team.play.wait()
            remaining = deadline - now()
            if remaining <= 0:
                raise TimeoutError
            await asyncio.wait([future], timeout=remaining)
        if team:
            await team.play.wait()
        return future.result()
    except TimeoutError:
        raise RuntimeError(
            "Timeout. Check the active tab and get_cell_state."
        ) from None
    finally:
        pending.pop(key, None)


async def status(name):
    info = await rpc(name)
    return {k: v for k, v in info.items() if k not in ("logs", "comparison")} | {
        "url": URL
    }


@mcp.tool()
async def launch_simulator() -> dict:
    """Open the local web simulator or attach to the latest connected tab. Return its current phase."""
    return await status("launch_simulator")


@mcp.tool()
async def get_cell_state() -> dict:
    """Read the live browser state. Counts are ordered [OK, NG, HOLD]."""
    return await status("get_cell_state")


@mcp.tool()
async def get_jig_state() -> dict:
    """Read actual OK, NG and HOLD jig occupancy and shot IDs. The queue and cumulative counts do not measure occupancy."""
    live = (await rpc("get_jig_state"))["jigs"]
    if team := selected_team():
        team.jigs = live
        team.update(team)
    return live


@mcp.tool()
async def clear_jigs(target: Literal["ALL", "OK", "NG", "HOLD"]) -> dict:
    """Empty the requested simulated jigs and verify actual remaining contents. Use ALL for an unqualified request. Preserve the shift, counters and work in progress."""
    change = await rpc("clear_jigs", target=target)
    live = await rpc("get_jig_state")
    before, after = change["before"], live["jigs"]
    expected = {
        grade: [] if target in ("ALL", grade) else ids
        for grade, ids in before["shot_ids"].items()
    }
    if (
        after != change["after"]
        or after["shot_ids"] != expected
        or any(after["occupied"][g] != len(ids) for g, ids in expected.items())
        or any(live[key] != change[key] for key in ("shots", "counts"))
    ):
        raise RuntimeError("Jig contents changed before the unload could be verified.")
    removed = {g: n - after["occupied"][g] for g, n in before["occupied"].items()}
    receipt = dict(
        target=target,
        removed=removed,
        removed_total=sum(removed.values()),
        remaining=after["occupied"],
        verified=True,
    )
    if team := selected_team():
        team.jigs = after
        team.post(
            "Harness",
            f"Removed {receipt['removed_total']} · "
            + " · ".join(f"{g} {n} remaining" for g, n in after["occupied"].items()),
        )
    return receipt


@mcp.tool()
async def get_process_params() -> dict:
    """Read simulated pressure MPa, speed mm/s, pack MPa and temp Celsius."""
    return await rpc("get_process_params")


@mcp.tool()
async def set_process_params(
    pressure: float | None = None,
    speed: float | None = None,
    pack: float | None = None,
    temp: float | None = None,
    step_index: int | None = None,
    step_count: int | None = None,
) -> dict:
    """For the next shot, set pressure 60–160 MPa, speed 30–125 mm/s, pack 20–90 MPa or temp 185–275 C. Omit unchanged fields. Optionally display step_index and step_count for a batch."""
    return await rpc(
        "set_process_params", **{k: v for k, v in locals().items() if v is not None}
    )


@mcp.tool()
async def load_specimen(frame: str) -> dict:
    """Load a recorded SSAL view for the next simulated shot (SSAL05, SSAL10, SSAL15, SSAL20 or SSAL25)."""
    if frame not in FRAMES:
        raise ValueError("Unknown SSAL frame")
    return await rpc("load_specimen", frame=frame)


@mcp.tool()
async def localize_flash() -> dict:
    """Run the pixel classifier on the recorded SSAL image for the current part. Return candidate area and bounding boxes in grid pixels."""
    shot = await rpc("photo_id")
    result, comparison = await asyncio.to_thread(inspect_photo, shot["frame"])
    await rpc("show_flash", shot=shot["shot"], result=result, comparison=comparison)
    team = selected_team()
    if team:
        team.mask_score = {k: comparison[k] for k in ("iou", "intersection", "union")}
    return result | {"shot": shot["shot"]}


@mcp.tool()
async def verify_flash(shot: int) -> dict:
    """Recalculate the same recorded image with at least 25 of 40 votes versus the usual 21. Return measured areas and their difference."""
    from specimens import ASSETS
    from inspection.flash import locate
    import cv2 as cv

    team = selected_team()
    state = await rpc("get_cell_state")
    row = state.get("review")
    if not row or row["shot"] != shot or not state["specimen"]:
        raise ValueError("Select the measured SSAL shot.")
    frame = state["specimen"]
    image = cv.imread(str(ASSETS / f"{frame}.png"))
    strict, _ = await asyncio.to_thread(locate, image, min_votes=25)
    a = row["metrics"]["marked_pixels"]
    b = strict["marked_pixels"]
    out = dict(shot=shot, frame=frame, area_21=a, area_25=b, delta_px=b - a)
    if team and team.current:
        team.current["verification"] = out
        team.update(team)
    return out


@mcp.tool()
async def process_record(shot: int) -> dict:
    """Read the specified part's report and available process settings."""
    return selected_team().record(shot)


@mcp.tool()
async def advance_lot() -> dict:
    """Present one more part from the active lot after a verified deposit. Never exceed the requested count."""
    return await selected_team().advance()


@mcp.tool()
async def request_process_check(
    check: Literal["pressure", "speed", "clamping", "parting_line", "image"],
    reason: str,
) -> dict:
    """Request a diagnostic check for a photographed specimen. No process values are recorded with these photos. No settings are applied."""
    if team := selected_team():
        team.advise(check, reason)
    return {"check": check, "reason": reason, "settings_applied": False}


@mcp.tool()
async def start_injection() -> dict:
    """From READY or SORTED, mould one simulated part and wait for ON_BELT."""
    return await rpc("start_injection")


@mcp.tool()
async def capture_image() -> Image:
    """Capture the current simulated wrist camera RGB frame as a JPEG. Best when ON_BELT."""
    frame = await rpc("capture_image")
    return Image(data=base64.b64decode(frame["image"]), format="jpeg")


@mcp.tool()
async def inspect_product() -> dict:
    """Inspect the actual simulated wrist RGB frame using fixed image regions. Return code, findings, metrics, bin, advice and shot."""
    return await rpc("inspect_product")


@mcp.tool()
async def pick_product() -> dict:
    """After CHECKED, grasp the part with the UR5e and wait for HELD."""
    return await rpc("pick_product")


@mcp.tool()
async def place_product(bin: Literal["OK", "NG", "HOLD"]) -> dict:
    """Seat the HELD part in the next free position of the selected jig, return home and report counts [OK,NG,HOLD]."""
    return await rpc("place_product", bin=bin)


@mcp.tool()
async def get_defect_rules() -> dict:
    """Read the educational defect thresholds and parameter adjustment directions."""
    return await rpc("get_defect_rules")


@mcp.tool()
async def measure_surface() -> dict:
    """Read the current virtual wrist camera. Reports observed visual features only, without process conditions or destination."""
    review = (await rpc("inspect_product"))["review"]
    return {k: review[k] for k in ("shot", "findings", "metrics")}


@mcp.tool()
async def read_wrist_metrics() -> dict:
    """Sample the D455 frame. Return shot, coverage percentages and relative center brightness, without a diagnosis."""
    return await rpc("read_wrist_metrics")


@mcp.tool()
async def report_inspection(
    findings: list[Literal["SHORT", "FLASH", "SINK", "NO_PART"]], reason: str
) -> dict:
    """Submit all detected defects, or [] for a pass, and a brief English measurement-based reason."""
    team = selected_team()
    result = await rpc(
        "report_inspection", findings=findings, reason=reason, awaitTicket=bool(team)
    )
    if team:
        return await team.inspected()
    return result


@mcp.tool()
async def propose_trial(
    variable: Literal["pressure", "speed", "pack", "temp", "stop"], reason: str
) -> dict:
    """Register one proposed variable to restore to nominal for a virtual test or choose stop. Does not change the machine."""
    if team := selected_team():
        team.advise(variable, reason)
    return {"variable": variable, "reason": reason, "proposal_only": True}


@mcp.tool()
async def prioritize_finding(finding: Literal["SHORT", "FLASH"], reason: str) -> dict:
    """Send one observed defect as the priority for the next trial. Include a concise English justification. Does not set a process variable."""
    return {"finding": finding, "reason": reason}


@mcp.tool()
async def find_sources(sample: Sample, medium: Medium, count: Quantity = 1) -> dict:
    """Look up compatible inputs before dispatch. Use nominal for good/normal/OK parts, not a routing rule. Use either unless the operator specifies simulated wrist or recorded photo. Default one. No movement."""
    match = catalog(sample, medium, count)
    if team := selected_team():
        team.selection = match
        team.update(team)
    return match


@mcp.tool()
async def query_cycles(
    label: Literal["OK", "NG", "all"] = "all",
    limit: Quantity = 1,
    cycle: int | None = None,
) -> dict:
    """Read real production labels, counts and example cycles. No matching photos and no movement."""
    return cycles(label, limit, cycle)


@mcp.tool()
async def dispatch_lot(
    source: Literal[
        "mixed",
        "photos",
        "clear",
        "underfill",
        "flash",
        "sink",
        "compound",
        "SSAL05",
        "SSAL10",
        "SSAL15",
        "SSAL20",
        "SSAL25",
    ],
    count: Annotated[
        Quantity,
        Field(description="Use the requested quantity from find_sources. Default 1."),
    ],
    policy: str,
    threshold_px: int = 2000,
    review_band_px: int | None = None,
    rationale: str = "",
) -> dict:
    """Present the first part. Select an eligible source from find_sources. Give a brief English rationale for that input. Use clear for nominal, photos for a recorded set, mixed for a simulated mix, SSALnn for Part nn. Include the full policy and requested photo cutoff and review band."""
    if team := selected_team():
        return await team.dispatch_lot(
            source, count, policy, threshold_px, review_band_px, rationale
        )
    return {
        "source": source,
        "count": count,
        "policy": policy,
    }


@mcp.tool()
async def update_sort_policy(
    policy: str,
    threshold_px: int | None = None,
    review_band_px: int | None = None,
    pending_id: int | None = None,
) -> dict:
    """Update the complete English sorting policy without starting a lot. At a part boundary pass the pending instruction id you applied. Leave other messages queued."""
    if team := selected_team():
        return team.policy(policy, threshold_px, review_band_px, pending_id)
    return {"policy": policy}


@mcp.tool()
async def answer_operator(message: str) -> dict:
    """Reply in concise English, grounded in the supplied shift record. No movement."""
    return {"message": message}


@mcp.tool()
async def investigate_shot(shot: int, question: str) -> dict:
    """Delegate a process question about one completed shot to an independent specialist."""
    return {"shot": shot, "question": question}


@mcp.tool()
async def issue_ticket(
    shot: int,
    bin: Literal["OK", "NG", "HOLD"],
    reason: str,
    threshold_px: int | None = None,
) -> dict:
    """Send the quality decision for the inspected shot to the robot. Use the provided policy."""
    ticket = await rpc("issue_ticket", shot=shot, bin=bin, reason=reason)
    if team := selected_team():
        team.ticket(ticket, threshold_px)
    return ticket


@mcp.tool()
async def take_part(shot: int) -> dict:
    """Grasp the part with the matching inspection ticket."""
    state = await rpc("take_part", shot=shot)
    if team := selected_team():
        team.phase = state["phase"]
    return {"shot": state["shots"], "phase": state["phase"]}


@mcp.tool()
async def seat_part(shot: int, bin: Literal["OK", "NG", "HOLD"]) -> dict:
    """Deposit the ticketed part in its assigned jig and return home."""
    state = await rpc("seat_part", shot=shot, bin=bin)
    extra = {}
    if team := selected_team():
        extra = await team.deposited()
    return {
        "shot": state["shots"],
        "phase": state["phase"],
        "counts": state["counts"],
        **extra,
    }


@mcp.tool()
async def reset_cell() -> dict:
    """Clear local simulation counts and restore the initial state and parameters."""
    return await status("reset_cell")


async def health(request):
    return JSONResponse(
        {
            "study": True,
            "workbench": True,
            "conference": True,
            "moldcell": True,
            "tabs": len(clients),
            "layout": "compact",
        }
    )


from monitor import endpoints


class RunGate:
    """Hold native calls at the MCP boundary. Keep control and status requests responsive."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope["path"].rstrip("/") == "/mcp":
            from team import LIVE

            key = dict(scope["headers"]).get(b"x-moldcell-run")
            if key and (team := LIVE.get(key.decode("ascii", errors="replace"))):
                await team.play.wait()
        await self.app(scope, receive, send)


app = mcp.streamable_http_app()
app.add_middleware(RunGate)
app.routes.extend(endpoints(URL, rpc, clients))
app.routes.extend(
    [
        Route("/health", health),
        WebSocketRoute("/ws", ws),
        Mount(
            "/",
            app=StaticFiles(
                directory=Path(__file__).resolve().parents[1] / "web" / "dist", html=True
            ),
        ),
    ]
)
if __name__ == "__main__":
    print(f"MoldCell   {URL}/     MCP   {URL}/mcp", flush=True)
    if "--open" in sys.argv:
        threading.Timer(1.0, webbrowser.open, args=[URL + "/"]).start()
    # Qwen can pause between tool discovery and the first request during inference.
    uvicorn.run(
        app,
        host="127.0.0.1",
        port=PORT,
        access_log=False,
        log_level="warning",
        timeout_keep_alive=90,
    )
