"""Prepare lossless model inputs and approximate shape profiles from SSAL top views."""

import json, sys
from pathlib import Path
import cv2 as cv
import numpy as np
from train_flash import pair
from flash import W, H, ROOT


def rim(im, mask):
    # The clean mold edge is estimated solely for drawing the mesh. Never input to locate().
    gray = cv.cvtColor(im, cv.COLOR_BGR2GRAY)
    fg = (gray > 133).astype("uint8")
    fg[mask] = 0
    kernel = cv.getStructuringElement(cv.MORPH_ELLIPSE, (9, 9))
    fg = cv.morphologyEx(fg, cv.MORPH_OPEN, kernel)
    contour = max(
        cv.findContours(fg, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_NONE)[0],
        key=cv.contourArea,
    )
    outline = np.zeros_like(fg)
    cv.drawContours(outline, [contour], -1, 1, -1)
    y, x = np.nonzero(outline)
    cx, cy = x.mean(), y.mean()
    u = np.arange(320) * 2 * np.pi / 320
    r = np.arange(210, dtype="float32")[None, :]

    def radius(a):
        rays = cv.remap(
            a,
            (cx + np.cos(u[:, None]) * r).astype("float32"),
            (cy + np.sin(u[:, None]) * r).astype("float32"),
            cv.INTER_NEAREST,
        )
        return (r * rays).max(axis=1)

    edge = radius(outline)
    smooth = (
        sum(np.roll(edge, j) * w for j, w in enumerate([1, 2, 3, 4, 3, 2, 1], -3)) / 16
    )
    tip = radius(mask.astype("uint8"))
    return dict(
        center=[round(cx, 2), round(cy, 2)],
        rim=smooth.round(2).tolist(),
        flash=np.where(tip > 0, np.maximum(tip, smooth + 1), smooth).round(2).tolist(),
    )


def main(folder):
    dest = ROOT.parents[1] / "web" / "public" / "ssal"
    dest.mkdir(parents=True, exist_ok=True)
    profiles = {}
    for i in (5, 10, 15, 20, 25):
        p = (
            Path(folder)
            / "Injection-Molded Defect Dataset"
            / "images"
            / f"{i}_4032_3024.jpg"
        )
        img, mask = pair(p)
        frame = cv.resize(img, (W, H), interpolation=cv.INTER_AREA)
        name = f"SSAL{i:02}"
        assert cv.imwrite(str(dest / f"{name}.png"), frame)
        assert cv.imwrite(str(dest / f"{name}_ref.png"), mask.astype("uint8") * 255)
        profiles[name] = rim(frame, mask)
    (ROOT.parents[1] / "web" / "src" / "profiles.json").write_text(
        json.dumps(profiles, separators=(",", ":")) + "\n"
    )


if __name__ == "__main__":
    main(sys.argv[1])
