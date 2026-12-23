"""Audit two exported Qwen runs without any model, network or simulator."""

import json
import sys
from pathlib import Path
from collections import Counter

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "lab"))
from specimens import FRAMES, inspect_photo, ASSETS
from inspection.flash import locate
import cv2 as cv


def audit(path, band):
    run = json.loads(path.read_text())
    assert not run["running"] and not run["error"]
    sessions = {s["id"]: s for s in run["sessions"]}
    assert all(s["status"] == "complete" for s in sessions.values())
    (root,) = [s for s in sessions.values() if s["role"] == "Coordinator"]
    assert root["qwen_session"] and root["qwen_version"]
    native = [e for e in run["events"] if e["via"] == "Qwen Code"]
    delegates = {e["call_id"]: e for e in native if e["tool"] == "agent"}
    assert len(delegates) == len(sessions) - 1
    assert len({e["call_id"] for e in native}) == len(native)
    assert {s["parent_tool_use_id"] for s in sessions.values() if s != root} == set(
        delegates
    )
    assert sum(e["tool"] == "advance_lot" for e in native) == len(FRAMES) - 1
    (dispatch,) = [e["args"] for e in native if e["tool"] == "dispatch_lot"]
    assert dispatch["source"] == "photos" and dispatch["count"] == 5
    assert (dispatch["threshold_px"], dispatch["review_band_px"]) == (2000, band)
    for e in native:
        s = sessions[e["session"]]
        assert e["status"] == "complete" and e["tool"] in s["tools"]
        assert e["qwen_session"] == root["qwen_session"] == s["qwen_session"]
        assert e["role"] == s["role"]
        assert e["parent_tool_use_id"] == s["parent_tool_use_id"]
        if s != root:
            p = delegates[e["parent_tool_use_id"]]
            assert p["session"] == root["id"]
            assert p["args"]["subagent_type"] == s["role"].lower()
            assert p["args"]["prompt"] == s["instruction"]
    assert [r["specimen"] for r in run["rows"]] == list(FRAMES)
    bins = Counter()
    for r in run["rows"]:
        shot, frame = r["shot"], r["specimen"]
        path = [sessions[i]["role"] for i in r["sessions"]]
        tools = [e for e in native if e["session"] in r["sessions"]]
        assert all(sessions[e["session"]]["part"] == shot for e in tools)
        a = inspect_photo(frame)[0]["marked_pixels"]
        review = abs(a - 2000) <= band
        assert r["metrics"]["marked_pixels"] == a and r["within_band"] == review
        assert r["margin_px"] == a - 2000 and r["review_band_px"] == band
        assert path == ["Inspection"] + ["Verifier"] * review + ["Quality", "Robot"]
        assert [e["tool"] for e in tools] == (
            ["localize_flash", "report_inspection"]
            + ["verify_flash"] * review
            + ["issue_ticket", "take_part", "seat_part"]
        )
        assert tools[0]["result"]["marked_pixels"] == a
        assert tools[0]["result"]["frame"] == frame
        assert (
            "mask_score" not in tools[1]["result"] and "iou" not in tools[0]["result"]
        )
        b = None
        if review:
            b = locate(cv.imread(str(ASSETS / f"{frame}.png")), min_votes=25)[0][
                "marked_pixels"
            ]
            assert (
                tools[2]["result"]
                == r["verification"]
                == dict(shot=shot, frame=frame, area_21=a, area_25=b, delta_px=b - a)
            )
        else:
            assert not r.get("verification")
        ticket, pickup, deposit = tools[-3:]
        dest = "NG" if a >= 2000 and (not review or b >= 2000) else "HOLD"
        assert ticket["args"]["bin"] == deposit["args"]["bin"] == r["bin"] == dest
        assert (
            ticket["args"]["shot"]
            == pickup["args"]["shot"]
            == deposit["args"]["shot"]
            == shot
        )
        bins[dest] += 1
        assert (
            deposit["result"]["counts"]
            == r["counts"]
            == [bins[d] for d in ("OK", "NG", "HOLD")]
        )
        print(
            f"{band:3}  {frame}  {a:4}  {str(b or '-'):>4}  {dest:4}  {' → '.join(path)}"
        )
    return root


if __name__ == "__main__":
    files = [Path(x) for x in sys.argv[1:]] or [
        ROOT / f"notebooks/traces/Qwen_Sorting_{i}.json" for i in (250, 100)
    ]
    first, second = (audit(p, b) for p, b in zip(files, (250, 100), strict=True))
    assert first["qwen_session"] != second["qwen_session"]
    assert first["system"] == second["system"] and first["model"] == second["model"]
    assert (
        first["instruction"].replace("250 pixels", "100 pixels")
        == second["instruction"]
    )
    print("PASS · two independent Qwen sessions, ten measured images and deposits")
