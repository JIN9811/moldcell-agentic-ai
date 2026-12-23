"""Independent SSAL replay inputs for the live MCP simulator."""

from pathlib import Path
import json
import base64

ROOT = Path(__file__).resolve().parents[1] / "web"
FRAMES = tuple(json.loads((ROOT / "src/profiles.json").read_text()))
ASSETS = ROOT / "public/ssal"


def inspect_photo(frame):
    import cv2 as cv
    import numpy as np
    from inspection.flash import locate

    if frame not in FRAMES:
        raise ValueError("Select a specimen first.")
    im = cv.imread(str(ASSETS / f"{frame}.png"))
    result, mask = locate(im)
    # Only the human-facing comparison sees the reference, after inference.
    truth = cv.imread(str(ASSETS / f"{frame}_ref.png"), 0) > 0
    intersection = int((mask & truth).sum())
    union = int((mask | truth).sum())
    layers = dict(
        iou=round(intersection / union, 6) if union else None,
        intersection=intersection,
        union=union,
    )
    for key, m, color in [
        ("prediction", mask, (28, 70, 255)),
        ("reference", truth, (255, 200, 0)),
    ]:
        buf = np.zeros((*m.shape, 4), dtype="uint8")
        buf[m] = (*color, 190)
        buf[m & (cv.erode(m.astype("uint8"), np.ones((3, 3), "uint8")) == 0), 3] = 255
        layers[key] = base64.b64encode(cv.imencode(".png", buf)[1]).decode()
    return {**result, "frame": frame}, layers
