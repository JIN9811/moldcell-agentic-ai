"""Check release consistency, paired notebook code and the single live demonstration."""

import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def read(name):
    return json.loads((ROOT / name).read_text(encoding="utf-8"))


def code(name):
    return [
        "".join(c["source"]) for c in read(name)["cells"] if c["cell_type"] == "code"
    ]


for name in ("Trace_Audit", "Sorting_Harness"):
    assert code(f"notebooks/{name}.ipynb") == code(f"notebooks/{name}.ko.ipynb"), name
for name in ("Trace_Audit", "Trace_Audit.ko"):
    cells = read(f"notebooks/{name}.ipynb")["cells"]
    for cell in cells:
        if cell["cell_type"] == "code":
            assert cell["execution_count"] is not None
            assert all(o["output_type"] != "error" for o in cell["outputs"])

for name in ["arm", "grip", "vision", "imm"]:
    rel = Path("models", name + ".glb")
    src = (ROOT / "web" / "public" / rel).read_bytes()
    assert src[:4] == b"glTF" and src == (ROOT / "web" / "dist" / rel).read_bytes()
for file in ["UR5e", "2F85", "D455", "IMM250"]:
    assert (ROOT / "web" / "usd" / (file + ".usdc")).read_bytes()[:8] == b"PXR-USDC"

run = read("notebooks/traces/Part20.json")
assert not run["running"] and not run["error"]
(row,) = run["rows"]
assert row["specimen"] == "SSAL20" and row["shot"] == 1
assert row["review_band_px"] == 250 and row["threshold_px"] == 2000
assert row["verification"] == dict(
    shot=1, frame="SSAL20", area_21=2180, area_25=1981, delta_px=-199
)
calls = [e for e in run["events"] if e["via"] == "Qwen Code"]
agents = {
    e["call_id"]: e["args"]["subagent_type"] for e in calls if e["tool"] == "agent"
}
assert list(agents.values()) == ["inspection", "verifier", "quality", "robot"]
for e in calls:
    assert e["status"] == "complete"
    if e["role"] != "Coordinator":
        assert agents[e["parent_tool_use_id"]] == e["role"].lower()
(ticket,) = [e for e in calls if e["tool"] == "issue_ticket"]
(seat,) = [e for e in calls if e["tool"] == "seat_part"]
assert ticket["args"]["bin"] == seat["args"]["bin"] == row["bin"] == "HOLD"
assert seat["result"]["counts"] == row["counts"] == [0, 0, 1]
for entry in read("docs/evidence.json"):
    assert (
        hashlib.sha256((ROOT / entry["path"]).read_bytes()).hexdigest()
        == entry["sha256"]
    ), entry["path"]
print("PASS language parity, geometry, Part 20 handoffs, counts and evidence hashes")
