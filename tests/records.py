"""Audit intervention and native call provenance in the supplied matched trial records."""

import json
from pathlib import Path

runs = json.loads((Path(__file__).resolve().parents[1] / "notebooks" / "studies" / "study.json").read_text())
pairs = {(t["study"], t["goal"]): t for t in runs}
assert len(runs) == len(pairs) == 8
first = runs[0]["rows"][0]
masked = []
for (study, goal), trial in pairs.items():
    a, b = trial["rows"]
    assert a["params"] == first["params"] and a["metrics"] == first["metrics"]
    assert a["findings"] == ["SHORT", "FLASH"]
    assert a["bin"] == "HOLD" and b["bin"] == "NG" and b["shot"] == a["shot"] + 1
    assert [k for k in a["params"] if a["params"][k] != b["params"][k]] == [
        a["variable"]
    ]
    target = {"edge": "FLASH", "fill": "SHORT"}[goal]
    assert (target not in b["findings"]) == (trial["result"] == "Target cleared")
    sessions = trial["sessions"]
    calls = [e for e in trial["events"] if e["via"] == "Qwen Code"]
    if study in ("linked", "masked"):
        assert len(sessions) == 6 and len(calls) == 12
        assert len(set((e["session"], e["call_id"]) for e in calls)) == len(calls)
        for e in calls:
            context = sessions[e["session"] - 1]
            assert e["tool"] in context["tools"] and e["role"] == context["role"]
            assert context["status"] == "complete"
        priority = next(c for c in calls if c["tool"] == "prioritize_finding")
        proposal = next(c for c in calls if c["tool"] == "propose_trial")
        assert proposal["args"]["variable"] == a["variable"]
        assert priority["args"]["finding"] == trial["dispatch"]["selected"]
        delivered = priority["args"]["finding"] if study == "linked" else None
        assert trial["dispatch"]["delivered"] == delivered
        process = next(s for s in sessions if s["role"] == "Process")
        assert process["instruction"].startswith(
            f"Priority message: {json.dumps(delivered)}."
        )
        assert "set_process_params" not in process["tools"]
        if study == "masked":
            masked.append(process["instruction"])
    else:
        assert not sessions and not calls and trial["dispatch"] is None
assert len(masked) == 2 and masked[0] == masked[1]
print(
    "PASS 8 matched trials, 16 shots, 48 native model calls and identical masked tasks"
)
