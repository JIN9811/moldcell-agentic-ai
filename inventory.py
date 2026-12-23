"""What can be presented to the camera and what can only be queried."""

import csv
from collections import Counter
from functools import lru_cache
from pathlib import Path
from typing import Literal

from specimens import FRAMES

ROOT = Path(__file__).resolve().parent / "inspection"
PRODUCTS = {
    "clear": "OK",
    "underfill": "SHORT",
    "flash": "FLASH",
    "sink": "SINK",
    "compound": "D05",
}
Sample = Literal[
    "nominal", "underfill", "flash", "sink", "compound", "mixed", "defective", "any"
]
Medium = Literal["either", "wrist", "photo"]
Quantity = Literal[1, 2, 3, 4, 5]


def items(source, count):
    """Expand the requested quantity without rounding a single part up to a full set."""
    if not 1 <= count <= 5:
        raise ValueError("Choose between one and five parts.")
    if source == "mixed":
        return list(PRODUCTS)[:count]
    if source == "photos":
        return list(FRAMES)[:count]
    if source not in PRODUCTS and source not in FRAMES:
        raise ValueError("Unknown sample source.")
    return [source] * count


def catalog(sample: Sample, medium: Medium, count: Quantity):
    # These describe input conditions. No ticket or measured value is inferred here.
    wrist = {
        "nominal": ["clear"],
        "mixed": ["mixed"],
        "defective": [s for s in PRODUCTS if s != "clear"],
        "any": [*PRODUCTS, "mixed"],
    }.get(sample, [sample])
    photos = ["photos", *FRAMES] if sample in ("any", "flash", "defective") else []
    if medium == "photo":
        wrist = []
    if medium == "wrist":
        photos = []
    return dict(
        sample=sample,
        medium=medium,
        count=count,
        eligible=wrist + photos,
        wrist=wrist,
        photo=photos,
        note=(
            "No matching specimen. The recorded photos all have annotated flash. No verified good photo. No cell action."
            if not wrist and not photos
            else "Wrist uses simulated process conditions. Photos are captured flash examples. A named source repeats, mixed and photos take distinct parts in order. Inspect before deciding."
        ),
    )


@lru_cache(maxsize=1)
def production():
    with (ROOT / "cycles.csv").open(newline="") as f:
        return tuple(
            dict(
                cycle=int(r["MET_MachineCycleID"]),
                label="OK" if r["LBL_NOK"] == "0" else "NG",
                material=r["MET_MaterialName"],
                weight_g=float(r["SCA_PartWeight"]),
            )
            for r in csv.DictReader(f)
        )


def cycles(label="all", limit=1, cycle=None):
    inventory = production()
    matches = [
        r
        for r in inventory
        if (label == "all" or r["label"] == label)
        and (cycle is None or r["cycle"] == cycle)
    ]
    return dict(
        source="ProBayes production records, LBL_NOK (0 = OK, 1 = NG)",
        scope="Recorded labels only. No linked photographs, wrist frames or robot transfer.",
        totals=dict(Counter(r["label"] for r in inventory)),
        matched=len(matches),
        examples=matches[:limit],
    )
