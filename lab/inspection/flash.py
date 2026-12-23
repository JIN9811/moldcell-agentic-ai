"""Flash candidate segmentation on a single BGR frame. Inputs are pixels only."""

from pathlib import Path
from functools import lru_cache
import numpy as np
import cv2 as cv

ROOT = Path(__file__).resolve().parent
W, H = 384, 288


def features(frame):
    if (
        frame is None
        or frame.dtype != np.uint8
        or len(frame.shape) != 3
        or frame.shape[2] != 3
    ):
        raise ValueError("Supply an 8-bit BGR inspection frame.")
    image = cv.resize(frame, (W, H), interpolation=cv.INTER_AREA)
    gray = cv.cvtColor(image, cv.COLOR_BGR2GRAY)
    v = gray.astype(np.float32)
    grad = cv.magnitude(cv.Sobel(v, cv.CV_32F, 1, 0), cv.Sobel(v, cv.CV_32F, 0, 1))
    cut, bw = cv.threshold(gray, 0, 255, cv.THRESH_BINARY | cv.THRESH_OTSU)
    cols = [
        v,
        image.max(2) - image.min(2),
        v - cut,
        grad,
        cv.distanceTransform(bw, cv.DIST_L2, 3),
        cv.distanceTransform(255 - bw, cv.DIST_L2, 3),
    ]
    for radius in (2, 6, 14, 30):
        side = 2 * radius + 1
        kernel = cv.getStructuringElement(cv.MORPH_RECT, (side, side))
        lo = cv.erode(v, kernel)
        hi = cv.dilate(v, kernel)
        mean = cv.blur(v, (side, side))
        sd = np.sqrt(np.maximum(0, cv.blur(v * v, (side, side)) - mean * mean))
        cols.extend(
            [
                v - lo,
                hi - v,
                mean,
                sd,
                cv.blur(grad, (side, side)),
                cv.blur(bw, (side, side)),
                v - cv.morphologyEx(v, cv.MORPH_OPEN, kernel),
            ]
        )
    return np.stack(cols, axis=2).reshape(W * H, -1).astype(np.float32)


@lru_cache(maxsize=1)
def model():
    return cv.ml.RTrees_load(str(ROOT / "flash.xml.gz"))


def locate(frame, classifier=None, *, min_votes=None):
    f = features(frame)
    votes = (classifier if classifier is not None else model()).getVotes(f, 0)
    pos = np.where(votes[0] == 1)[0].item()
    required = votes[1:].sum(1) // 2 + 1 if min_votes is None else min_votes
    m = (votes[1:, pos] >= required).reshape(H, W).astype("uint8")
    n, idx, stats, _ = cv.connectedComponentsWithStats(m)
    keep = stats[:, 4] >= 8
    keep[0] = False
    mask = keep[idx]
    boxes = []
    for i in np.argsort(-stats[:, 4]):
        if keep[i]:
            x, y, w, h, area = map(int, stats[i])
            boxes.append([x, y, w, h])
    result = dict(
        source="image",
        task="flash_localization",
        grid=[W, H],
        regions_xywh=boxes,
        marked_pixels=int(mask.sum()),
        status="CANDIDATE" if boxes else "NO_CANDIDATE",
        disposition="UNASSESSED",
    )
    return result, mask


def inspect_encoded(data):
    return locate(
        cv.imdecode(
            np.frombuffer(data, "uint8"), cv.IMREAD_COLOR | cv.IMREAD_IGNORE_ORIENTATION
        )
    )[0]
