"""Rebuild the flash model from the SSAL checkout without network access."""

import csv, sys
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import cv2 as cv, numpy as np
from flash import ROOT, W, H, features, locate


def pair(p):
    a = cv.imread(str(p), cv.IMREAD_COLOR | cv.IMREAD_IGNORE_ORIENTATION)
    b = cv.imread(str(p.parent.parent / "labels" / (p.stem + ".png")), 0)
    if a is None or b is None or a.shape[:2] != b.shape:
        raise ValueError(p)
    m = cv.resize((b > 0).astype("float32"), (W, H), interpolation=cv.INTER_AREA) >= 0.5
    return a, m


def sample(p):
    a, m = pair(p)
    rng = np.random.default_rng(int(p.stem.split("_")[0]) + a.shape[0])
    fg = np.flatnonzero(m)
    bg = np.flatnonzero(~m)
    edges = cv.dilate(m.astype("uint8"), np.ones((9, 9), "uint8")) > 0
    near = np.flatnonzero(edges & ~m)
    sub = np.concatenate(
        [
            rng.choice(arr, min(len(arr), n), replace=False)
            for arr, n in [(fg, 384), (near, 384), (bg, 1024)]
        ]
    )
    return features(a)[sub], m.ravel()[sub].astype(np.int32)


def check(p):
    a, m = pair(p)
    pred, out = locate(a)
    tp = int((m & out).sum())
    union = int((m | out).sum())
    return dict(
        frame=p.stem,
        gt=int(m.sum()),
        detected=int(out.sum()),
        intersection=tp,
        union=union,
        iou=round(tp / union, 6),
    )


def main(folder):
    files = sorted(
        (Path(folder) / "Injection-Molded Defect Dataset" / "images").glob("*.jpg")
    )
    assert len(files) == 201
    test = [f for f in files if int(f.stem.split("_")[0]) % 5 == 0]
    train = [f for f in files if f not in test]
    cv.setNumThreads(1)
    cv.setRNGSeed(93)
    with ThreadPoolExecutor(5) as pool:
        x, y = [np.concatenate(z) for z in zip(*pool.map(sample, train))]
        print(len(train), len(test), x.shape, flush=True)
        forest = cv.ml.RTrees_create()
        forest.setMaxDepth(15)
        forest.setMinSampleCount(12)
        forest.setTermCriteria((cv.TERM_CRITERIA_MAX_ITER, 40, 0))
        forest.train(x, cv.ml.ROW_SAMPLE, y)
        forest.save(str(ROOT / "flash.xml.gz"))
        rows = list(pool.map(check, test))
    with open(ROOT / "flash_holdout.csv", "w") as f:
        w = csv.DictWriter(f, fieldnames=rows[0].keys())
        w.writeheader()
        w.writerows(rows)
    print(
        "held-out macro IoU",
        np.mean([r["iou"] for r in rows]),
        "micro IoU",
        sum(r["intersection"] for r in rows) / sum(r["union"] for r in rows),
    )


if __name__ == "__main__":
    main(sys.argv[1])
