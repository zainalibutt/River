"""Everything the viewer's own two builds can put on, each thing a layer over the same body.

One file carries all of it. Every vertex says which piece it belongs to, and the game draws the pieces
that are worn. A tag is "kind:choice"; what has no tag is always there.
"""

from __future__ import annotations

from dataclasses import replace

from look import Look

BASE = {"head", "lipUpper", "lipLower", "teethUpper", "teethLower", "tongue", "brows", "shoes", "watch"}
LEGS = {"trousers"}
HANDS = {"hand.l", "hand.r"}
OWN = BASE | HANDS | LEGS | {"hair", "beard", "frames", "lenses", "earrings", "scarf", "cap", "flower", "square"}

CUTS = ("side", "slick", "crop", "curls", "bob", "waves", "bun", "afro")
SPECTACLES = {"round": "round", "square": "square", "monocle": "monocle"}
BEARDS = ("moustache", "goatee", "full")
# What the shirt is made of goes with the way it is worn.
OUTFITS = {
    "dinner": dict(outfit="tux", extras=("lined",), shirt="f0ebe2"),
    "silk": dict(outfit="tux", extras=("open", "shawl", "chain", "lined"), shirt="101014"),
    "roll": dict(outfit="tux", extras=("roll", "shawl", "lined"), shirt="14141a"),
    "waistcoat": dict(outfit="waistcoat", extras=(), shirt="f0ebe2"),
    "mandarin": dict(outfit="mandarin", extras=(), shirt="f0ebe2"),
    "gown": dict(outfit="dress", extras=("chain",), shirt="f0ebe2"),
}


def layers(look: Look):
    """(tag, the look to build, which of its parts to keep), one at a time."""
    plain = replace(look, hair="", beard="", glasses="", hat="", outfit="tux", extras=("watch",))
    yield "", plain, BASE.__contains__
    yield "hands", plain, HANDS.__contains__
    yield "legs", plain, LEGS.__contains__
    for cut in CUTS:
        yield f"cut:{cut}", replace(plain, hair=cut), {"hair"}.__contains__
    yield "cut:turban", replace(plain, hat="turban"), {"cap"}.__contains__
    yield "cut:scarf", replace(plain, extras=("headscarf",)), {"scarf"}.__contains__
    for name, kind in SPECTACLES.items():
        yield f"eyes:{name}", replace(plain, glasses=kind), {"frames", "lenses"}.__contains__
    for beard in BEARDS:
        yield f"beard:{beard}", replace(plain, beard=beard), {"beard"}.__contains__
    for pin in ("flower", "square"):
        yield f"pin:{pin}", replace(plain, extras=(pin,)), {pin}.__contains__
    yield "ears:drops", replace(plain, extras=("earrings",)), {"earrings"}.__contains__
    for name, worn in OUTFITS.items():
        dressed = replace(plain, outfit=worn["outfit"], extras=worn["extras"], colours={**look.colours, "shirt": worn["shirt"]})
        yield f"outfit:{name}", dressed, lambda part: part not in OWN
