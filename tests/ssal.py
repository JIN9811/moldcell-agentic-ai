"""Compare each replay with the archived held-out pixel evaluation."""

import csv, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "lab"))
from specimens import FRAMES, inspect_photo

with open(ROOT / "lab/inspection/flash_holdout.csv") as f:
    rows = {r["frame"]: r for r in csv.DictReader(f)}
assert len(FRAMES) == 5
for frame in FRAMES:
    num = int(frame[-2:])
    assert num % 5 == 0
    row = rows[f"{num}_4032_3024"]
    event, view = inspect_photo(frame)
    assert "iou" not in event and "reference" not in event and "bin" not in event
    assert event["marked_pixels"] == int(row["detected"])
    for k in ("intersection", "union", "iou"):
        assert view[k] == float(row[k])
    print(frame, event["marked_pixels"], view["iou"])
