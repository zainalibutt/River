"""Everything the viewer's own two builds can put on, each thing a layer over the same body.

One file carries all of it. Every vertex says which piece it belongs to, and the game draws the pieces
that are worn. A tag is "kind:choice"; what has no tag is always there.
"""

from __future__ import annotations

from dataclasses import replace

from look import Look

BASE = {"head", "lipUpper", "lipLower", "teethUpper", "teethLower", "tongue", "brows", "shoes"}
WRIST = {"watch"}
LEGS = {"trousers", "stripe"}
HANDS = {"hand.l", "hand.r"}
OWN = BASE | WRIST | HANDS | LEGS | {"hair", "beard", "frames", "lenses", "earrings", "scarf", "cap", "flower", "square"}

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

# What is bought: five cuts of one suit, each in the cloth of its house until another is chosen. See tailor.py.
SUIT_CLOTH = {
    "luggage": dict(jacket="574734", lapel="4a3c2c", accent="8a1f2e", trousers="574734"),
    "commuter": dict(jacket="3b4454", lapel="2a313d", accent="8a1f2e", trousers="3b4454"),
    "dining": dict(jacket="4a0f1c", lapel="0c0b0e", trousers="111216"),
    "chairman": dict(jacket="17233f", lapel="0b0d16", accent="8a1f2e", trousers="17233f"),
    "lastword": dict(jacket="d8ccb4", lapel="0c0b0e", trousers="111216"),
}


def layers(look: Look):
    """(tag, the look to build, which of its parts to keep), one at a time."""
    plain = replace(look, hair="", beard="", glasses="", hat="", outfit="tux", extras=("watch",))
    yield "", plain, BASE.__contains__
    yield "hands", plain, HANDS.__contains__
    yield "legs", plain, LEGS.__contains__
    yield "wrist:plain", plain, WRIST.__contains__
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
    for name in SUIT_CLOTH:
        cut = replace(plain, outfit=name, extras=())
        yield f"outfit:{name}", cut, lambda part: part not in OWN
        yield f"legs:{name}", cut, LEGS.__contains__
