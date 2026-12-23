"""Audit the full Yu et al. image checkout and recreate the inventory."""

from pathlib import Path
import cv2 as c, numpy as np, hashlib as h
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

d = next(Path(__import__("sys").argv[1]).glob("Inj*"))
x = {p.stem: p for p in (d / "images").iterdir()}
y = {p.stem: p for p in (d / "labels").iterdir()}
print(len(x), len(y), len(set(x) ^ set(y)), flush=True)


def row(k):
    im = c.imread(str(x[k]), c.IMREAD_COLOR | c.IMREAD_IGNORE_ORIENTATION)
    m = c.imread(str(y[k]), 0)
    assert im is not None and m is not None
    assert im.shape[:2] == m.shape, (k, im.shape, m.shape)
    w, t = im.shape[1], im.shape[0]
    return dict(
        sample=k,
        image_sha256=h.sha256(im.tobytes()).hexdigest(),
        mask_sha256=h.sha256(m.tobytes()).hexdigest(),
        width=w,
        height=t,
        maximum=int(m.max()),
        marked=int((m > 0).sum()),
    )


with ThreadPoolExecutor(7) as pool:
    rs = list(pool.map(row, sorted(x)))
import csv

with open(Path(__file__).parent / "ssal_inventory.csv", "w") as f:
    a = csv.DictWriter(f, fieldnames=list(rs[0]))
    a.writeheader()
    a.writerows(rs)
for field in ("width", "height", "maximum", "image_sha256", "mask_sha256", "marked"):
    print(
        field,
        len(set(d[field] for d in rs)),
        Counter(d[field] for d in rs).most_common(5),
    )
print("empty", sum(not d["marked"] for d in rs))
