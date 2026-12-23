"""Offline checks of inventory, role boundaries and optional native run exports."""

import asyncio
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "lab"))

from inventory import catalog, cycles, items, PRODUCTS, FRAMES
from native_qwen import ACCESS, PROFILES, ROOT as COORDINATOR, project
from team import Team


def model_request(system, role):
    return dict(
        messages=[
            dict(role="system", content=system),
            dict(role="user", content="Task"),
        ],
        tools=[dict(function=dict(name="mcp__cell__" + t)) for t in ACCESS[role]],
    )


async def check():
    assert catalog("nominal", "either", 1)["eligible"] == ["clear"]
    assert not catalog("nominal", "photo", 1)["eligible"]
    assert not catalog("underfill", "photo", 1)["eligible"]
    assert catalog("flash", "wrist", 1)["eligible"] == ["flash"]
    assert items("photos", 5) == list(FRAMES)
    assert items("mixed", 5) == list(PRODUCTS)
    for n in range(1, 6):
        for source in ["mixed", "photos", *FRAMES, *PRODUCTS]:
            assert len(items(source, n)) == n
        assert items("clear", n) == ["clear"] * n
    assert cycles("OK")["totals"] == {"OK": 409, "NG": 155}
    assert cycles("OK", 1, 18556)["examples"][0]["weight_g"] == 95.14
    assert cycles("NG", 1, 18556)["matched"] == 0
    team = Team("local", None, None)
    team.selection = catalog("nominal", "either", 1)
    for source, count in [("photos", 5), ("clear", 5), ("flash", 1)]:
        response = await team.dispatch_lot(source, count, "test", 2000, None)
        assert response["dispatched"] is False and not team.lot and not team.events
    team.root = dict(id=1)
    team.qid = "test"
    team.lot = items("mixed", 5)
    team.active_shot = 1
    team.current = dict(
        shot=1,
        source="D455",
        findings=[],
        metrics=dict(corner=1, outside=0, centerRatio=0.97),
        agreement=True,
        params=dict(pack=60),
        input="clear",
        frame="private",
    )
    assert set(team.handoff("Inspection")) == {"shot", "sensor"}
    quality = team.session("Quality", "Evaluate evidence")
    req = project(
        model_request(PROFILES["Quality"], "Quality"),
        team.ledger,
        team.delegate_context,
    )
    assert (
        json.loads(req["messages"][0]["content"].splitlines()[-1])
        == quality["evidence"]
    )
    report = quality["evidence"]["inspection"]
    assert set(report) == {"shot", "source", "findings", "metrics"}
    assert report["findings"] == []
    team.close(quality)
    team.ticket(dict(bin="OK", reason="No defects"), None)
    assert team.handoff("Robot") == dict(shot=1, bin="OK", phase="TICKETED")
    team.phase, team.cursor = "SORTED", 1
    team.enqueue("Ask about shot 1.")
    team.enqueue("Change the policy for remaining shots.")
    team.enqueue("Another order.")
    body = project(model_request(COORDINATOR, "Coordinator"), team.ledger)
    assert "pending_id" in body["messages"][-1]["content"]
    assert body["messages"][-1]["role"] == "user"
    team.policy("Revised", None, None, 2)
    team.policy("Revised", None, None, 2)
    assert [m["id"] for m in team.ledger()["pending_instructions"]] == [1, 3]
    print(
        "PASS inventory, quantities, incompatible selections, reference isolation and queued instructions"
    )


def audit(path):
    shift = json.loads(path.read_text())
    assert not shift["running"] and not shift["error"]
    root = next(
        s
        for s in reversed(shift["sessions"])
        if s["role"] == "Coordinator" and (s.get("work") or {}).get("source") == "clear"
    )
    calls = [
        e
        for e in shift["events"]
        if e.get("via") == "Qwen Code" and e["qwen_session"] == root["qwen_session"]
    ]
    assert all(c["status"] == "complete" for c in calls)
    tools = {c["tool"]: c for c in calls}
    assert tools["find_sources"]["args"]["sample"] == "nominal"
    assert tools["dispatch_lot"]["args"]["source"] == "clear"
    assert tools["dispatch_lot"]["args"]["count"] == 1
    assert "advance_lot" not in tools
    by_id = {c["call_id"]: c for c in calls if c["tool"] == "agent"}
    for c in calls:
        if c["parent_tool_use_id"]:
            assert (
                by_id[c["parent_tool_use_id"]]["args"]["subagent_type"]
                == c["role"].lower()
            )
    result = tools["seat_part"]["result"]
    row = next(r for r in shift["rows"] if r["shot"] == result["shot"])
    assert (
        row["counts"] == result["counts"]
        and row["bin"] == tools["issue_ticket"]["args"]["bin"] == "OK"
    )
    assert (
        row["input"] == "clear"
        and row["findings"] == []
        and tools["read_wrist_metrics"]["result"]["present"]
    )
    assert result["phase"] == "SORTED" and result["remaining"] == 0
    q = next(
        s for s in shift["sessions"] if s["id"] == tools["issue_ticket"]["session"]
    )
    if "evidence" in q:
        assert q["evidence"]["inspection"]["metrics"] == row["metrics"]
    print(
        "PASS native nominal order, child calls and receipt", row["shot"], row["counts"]
    )


if __name__ == "__main__":
    asyncio.run(check())
    for filename in sys.argv[1:]:
        audit(Path(filename))
