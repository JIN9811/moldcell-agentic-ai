"""Read-only stdio MCP adapter for the two independent inspection pipelines."""

import os, json, hashlib, csv
from pathlib import Path
from mcp.server.fastmcp import FastMCP
from flash import inspect_encoded, ROOT
from quality import assess

mcp = FastMCP("MeasuredInspection")


@mcp.tool()
def localize_flash(frame_id: str) -> dict:
    """Locate candidate flash pixels. Use frame_id 70, 95 or 60 for different SSAL photos, or current for the configured camera file. No grade is assigned."""
    if frame_id == "current":
        p = Path(os.environ["MOLDCELL_FRAME"])
        source = "camera file"
    elif frame_id in {"70", "95", "60"}:
        p = ROOT / "samples" / (frame_id + "_3648_2736.jpg")
        source = "SSAL test photo"
    else:
        raise ValueError("Unknown frame")
    data = p.read_bytes()
    return inspect_encoded(data) | dict(
        input=source, frame_id=frame_id, sha256=hashlib.sha256(data).hexdigest()
    )


@mcp.tool()
def inspect_shell() -> dict:
    """Read a new externally supplied ProBayes-compatible shell measurement snapshot and compute two model scores. No camera, robot or machine command is sent."""
    snapshot = json.loads(Path(os.environ["MOLDCELL_SNAPSHOT"]).read_text())
    return assess(snapshot["measurements"]) | dict(
        cycle=snapshot["cycle"], input="measurement file"
    )


@mcp.tool()
def replay_shell(cycle: int) -> dict:
    """Look up the held-out forecast for a recorded ProBayes shell cycle. No ground truth or actuation."""
    with open(ROOT / "held_out.csv") as f:
        for row in csv.DictReader(f):
            if int(row["cycle"]) == cycle:
                votes = {k: float(row[k.lower() + "_vote"]) for k in ("SHORT", "SINK")}
                return dict(
                    cycle=cycle,
                    input="ProBayes held-out replay",
                    vote_fraction=votes,
                    flags=[k for k, v in votes.items() if v > 0.5],
                    disposition="UNASSESSED",
                )
    raise ValueError("Cycle not found")


if __name__ == "__main__":
    mcp.run(transport="stdio")
