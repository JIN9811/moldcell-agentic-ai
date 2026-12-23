"""Replicate grouped evaluation on 564 distinct machine cycles."""

import csv, sys, hashlib, json
from pathlib import Path
from collections import Counter
import numpy as np, cv2 as cv
from quality import CHANNELS, TARGETS, ROOT, measurements, scores


def export(src):
    import pyarrow.parquet as pq

    assert (
        hashlib.md5(src.read_bytes()).hexdigest() == "f04efe419e63db5fb4a392e1569ea417"
    )
    pf = pq.ParquetFile(src)
    keys = ["MET_MaterialName"] + sorted(
        k for k in pf.schema_arrow.names if k.startswith("SET_")
    )
    cols = [
        "MET_MachineCycleID",
        "MET_ExperimentNumber",
        *keys,
        *CHANNELS,
        *TARGETS.values(),
        "LBL_NOK",
    ]
    d = pf.read(columns=cols).to_pylist()
    recipes = {}
    with open(ROOT / "cycles.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["recipe", *cols])
        w.writeheader()
        for row in d:
            key = tuple(row[k] for k in keys)
            row["recipe"] = recipes.setdefault(key, len(recipes))
            w.writerow(row)
    print("unique recipe groups", len(recipes))


def train(x, y):
    cv.setRNGSeed(47)
    rf = cv.ml.RTrees_create()
    rf.setMaxDepth(10)
    rf.setMinSampleCount(5)
    rf.setTermCriteria((cv.TERM_CRITERIA_MAX_ITER, 101, 0))
    rf.train(x, cv.ml.ROW_SAMPLE, y.astype(np.int32))
    return rf


def main():
    cv.setNumThreads(1)
    if len(sys.argv) > 1:
        export(Path(sys.argv[1]))
    with open(ROOT / "cycles.csv") as f:
        rows = list(csv.DictReader(f))
    assert len(rows) == len({r["MET_MachineCycleID"] for r in rows}) == 564
    g = np.asarray([int(r["recipe"]) for r in rows])
    assert len(set(g)) == 45
    x = np.stack([measurements(r) for r in rows])
    y = np.array([[int(r[col]) for col in TARGETS.values()] for r in rows])
    assert all(int(r["LBL_NOK"]) == int(t.any()) for r, t in zip(rows, y))
    oof = np.full(y.shape, np.nan)
    for j, code in enumerate(TARGETS):
        for group in sorted(set(g)):
            valid = g == group
            model = train(x[~valid], y[~valid, j])
            oof[valid, j] = scores(model, x[valid])
        train(x, y[:, j]).save(str(ROOT / (code + ".xml.gz")))
    assert np.isfinite(oof).all()
    pred = oof > 0.5
    with open(ROOT / "held_out.csv", "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(
            ["cycle", "group", "short_vote", "sink_vote", "short_label", "sink_label"]
        )
        for r, q, t in zip(rows, oof, y):
            w.writerow([r["MET_MachineCycleID"], r["recipe"], *q, *t])
    for k, a, b in [
        ("SHORT", y[:, 0], pred[:, 0]),
        ("SINK", y[:, 1], pred[:, 1]),
        ("EITHER", y.any(1), pred.any(1)),
    ]:
        print(
            k,
            "TP FN FP TN",
            int((a & b).sum()),
            int((a & ~b).sum()),
            int(((a == 0) & b).sum()),
            int(((a == 0) & ~b).sum()),
        )


if __name__ == "__main__":
    main()
