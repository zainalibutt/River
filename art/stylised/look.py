"""Everything that makes one player not another."""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np


def v(*a) -> np.ndarray:
    return np.array(a, float)


def lin(hex_colour: str) -> np.ndarray:
    """A hex colour as the linear numbers a mesh carries."""
    c = np.array([int(hex_colour[i : i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


@dataclass(frozen=True)
class Look:
    name: str
    # proportion
    head: float = 1.14          # head scale against a realistic one
    hand: float = 1.04
    shoulder: float = 1.0
    girth: float = 1.0
    belly: float = 0.0
    neck: float = 1.0
    tall: float = 1.0
    lean: float = 0.0           # degrees forward at the hips
    # skull
    wide: float = 1.0
    long: float = 1.0
    jaw: float = 1.0
    chin: float = 1.0
    chin_out: float = 0.0       # millimetres forward
    cleft: float = 0.0
    cheekbone: float = 1.0
    cheek: float = 1.0
    ridge: float = 1.0
    ear: float = 1.0
    # nose
    nose: float = 1.0           # how far it stands out
    nose_long: float = 0.0      # millimetres lower
    nose_wide: float = 1.0
    nose_tip: float = 1.0
    nose_bump: float = 0.0
    # eyes
    eye: float = 1.0
    open_up: float = 0.74
    open_down: float = 0.56
    eye_tilt: float = 4.0       # degrees, outer corner up
    lid: float = 0.3            # how far the upper lid rests shut
    lash: float = 1.0
    wing: float = 0.0
    # brows
    brow: float = 1.0
    brow_arch: float = 1.0
    brow_tilt: float = 0.0      # millimetres the inner end sits lower
    brow_high: float = 0.0
    # mouth
    mouth: float = 1.0
    mouth_turn: float = 0.0
    lips: float = 1.0
    upper: float = 1.0
    folds: float = 0.0          # laughter lines
    blush: float = 0.3
    stubble: float = 0.0
    freckles: int = 0
    # dress
    hair: str = "side"
    beard: str = ""
    outfit: str = "suit"
    glasses: str = ""
    hat: str = ""
    extras: tuple[str, ...] = ()
    colours: dict[str, str] = field(default_factory=dict)
