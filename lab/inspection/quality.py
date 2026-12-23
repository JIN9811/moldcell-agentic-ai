"""Numerical inspection model for the ProBayes shell only. No actuator I/O."""

import cv2 as cv
import numpy as np
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CHANNELS = (
    "SCA_PartWeight",
    "CV_Width1",
    "CV_Height1",
    "CV_Width2",
    "CV_Height2",
    "CV_Width3",
    "CV_Diameter3",
    "IR_Img1TempSprue",
    "IR_Img1TempDome",
    "IR_Img1TempFull",
    "IR_Img1TempEdgeHor",
    "IR_Img1TempEdgeVer",
)
TARGETS = {"SHORT": "LBL_Underfilled", "SINK": "LBL_SinkMarks"}


def measurements(row):
    values = np.array([float(row[k]) for k in CHANNELS], dtype=np.float32)
    if not np.isfinite(values).all() or np.any(values[:7] <= 0):
        raise ValueError("Invalid weight, dimension or temperature reading")
    return values


@lru_cache(maxsize=2)
def forest(code):
    return cv.ml.RTrees_load(str(ROOT / (code + ".xml.gz")))


def scores(model, x):
    votes = model.getVotes(x, 0)
    idx = np.where(votes[0] == 1)[0].item()
    return votes[1:, idx] / votes[1:].sum(axis=1)


def assess(values):
    """Use measured grams, mm and deg C only. Returns tree votes, not calibrated probabilities."""
    a = measurements(values).reshape(1, -1)
    votes = {k: float(scores(forest(k), a)[0]) for k in TARGETS}
    return dict(
        model="ProBayes full fit",
        vote_fraction=votes,
        flags=[k for k, v in votes.items() if v > 0.5],
        scope="underfill and sink only",
        disposition="UNASSESSED",
    )
