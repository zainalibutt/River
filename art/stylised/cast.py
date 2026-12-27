"""The house cast. Each entry is a person first and a set of numbers second."""

from house import HOUSE
from look import Look

CAST = {
    # The composed professional: a long, square, shaved face that gives nothing away for free.
    "marlowe": Look("marlowe", head=1.13, shoulder=1.10, neck=1.06, wide=0.99, long=1.06, jaw=1.22, chin=1.25, chin_out=3, cleft=1, cheekbone=1.15,
                    cheek=0.86, ridge=1.15, nose=1.25, nose_long=2.5, nose_wide=0.92, nose_tip=0.92, eye=0.96, open_up=0.66, open_down=0.46, eye_tilt=3,
                    lid=0.33, lash=0.7, brow=1.05, brow_arch=0.8, brow_tilt=1.5, mouth=1.02, mouth_turn=0.05, lips=0.92, upper=0.92, folds=0.5,
                    blush=0.22, stubble=0.26, hair="slick", outfit="tux", extras=("square", "watch"),
                    colours=dict(skin="cf9873", lips="b4614f", hair="2b2220", jacket="15161b", shirt="f0ebe2", tie="0b0b0e", lapel="08080b",
                                 accent="f0ebe2", trousers="111216", shoes="0c0b0d", metal="c9ccd2", eye="5f9aa8")),
    # The high roller: a heart of a face, all cheekbone, lash and mouth.
    "ines": Look("ines", head=1.13, shoulder=0.86, girth=0.84, wide=0.98, long=0.96, jaw=0.82, chin=0.86, chin_out=1, cheekbone=1.2, cheek=1.04,
                 ridge=0.62, ear=0.86, nose=0.55, nose_long=-1.5, nose_wide=0.82, nose_tip=0.82, eye=1.10, open_up=0.72, open_down=0.50, eye_tilt=8,
                 lid=0.33, lash=1.5, wing=1.0, brow=0.80, brow_arch=1.7, brow_tilt=-0.5, brow_high=2, mouth=0.98, mouth_turn=0.35, lips=1.30, upper=1.1,
                 blush=0.34, neck=0.78, hair="bob", outfit="dress", extras=("chain",), lean=4,
                 colours=dict(skin="96593c", lips="c2333c", hair="1b141c", jacket="0f0e14", accent="dfe3ea", trousers="0f0e14", shade="4a1f2c",
                              shadow="0.48", blush="b0402f", shoes="0d0b0d", metal="e6eaf0", eye="7a4320")),
    # The veteran regular: broad, round and bearded, going grey at the edges and pleased about it.
    "okoro": Look("okoro", head=1.14, shoulder=1.13, girth=0.99, belly=0.0, neck=1.10, wide=1.04, long=1.02, jaw=1.10, chin=1.04, cheekbone=1.15, cheek=1.02,
                  ridge=1.25, ear=1.05, nose=0.80, nose_wide=1.55, nose_tip=1.28, eye=0.98, open_up=0.64, open_down=0.46, eye_tilt=-1, lid=0.31, lash=0.9,
                  brow=1.35, brow_arch=1.1, brow_tilt=-1, mouth=1.16, mouth_turn=0.6, lips=1.10, folds=0.7, blush=0.20, hair="crop", beard="short",
                  outfit="tux", extras=("watch", "shawl"),
                  colours=dict(skin="6b3f2a", lips="8f4c42", hair="2b201b", grey="7d7068", jacket="3f0f1a", lapel="0a080b", shirt="efe7da", tie="0b0a0d", blush="8f3526",
                               accent="d6a03f", trousers="121015", shoes="0d0a0b", metal="dfae4b", eye="5a3519")),
    # The ambitious newcomer: long neck, big ears, enormous eyes and nowhere to hide any of it.
    "wren": Look("wren", head=1.14, shoulder=0.90, girth=0.86, wide=0.94, long=1.0, jaw=0.90, chin=0.95, cheekbone=0.9, cheek=1.0, ridge=0.70, ear=1.28,
                 nose=0.70, nose_long=-2.5, nose_wide=0.90, nose_tip=1.02, eye=1.10, open_up=0.80, open_down=0.60, eye_tilt=1, lid=0.17, lash=0.8,
                 brow=1.15, brow_arch=1.2, brow_tilt=-2.5, brow_high=2, mouth=0.88, mouth_turn=0.3, lips=0.90, blush=0.58, freckles=34, neck=0.82,
                 hair="curls", glasses="round", outfit="tux", lean=5,
                 colours=dict(skin="ecb994", lips="cc7a68", hair="6e2d18", jacket="121b33", lapel="090b14", tie="0a0b10", shirt="f0ebe2", accent="c9ccd2", blush="d8553f",
                              trousers="0f1628", shoes="0c0b0d", metal="b9bec4", frames="2a2320", lenses="dfeef0", eye="58a05c", lash="3a1d14")),
    # The quiet strategist: a smooth oval, level brows, and eyes that are always half closed.
    "sato": Look("sato", head=1.12, shoulder=0.95, girth=0.92, wide=1.00, long=1.03, jaw=0.98, chin=0.92, cheekbone=1.15, cheek=0.98, ridge=0.75, ear=0.95,
                 nose=0.75, nose_long=1, nose_wide=1.05, nose_tip=0.92, eye=0.95, open_up=0.54, open_down=0.40, eye_tilt=7, lid=0.40, lash=1.0, brow=1.05,
                 brow_arch=0.35, brow_tilt=0.5, mouth=0.92, mouth_turn=0.2, lips=0.88, blush=0.20, neck=0.92, hair="side", outfit="tux", extras=("watch", "plain"),
                 colours=dict(skin="e0ae86", lips="bb7665", hair="23222e", jacket="1d1e24", lapel="0a0a0d", shirt="101014", accent="c9c3b4", trousers="15161a", shoes="0c0c0f",
                              metal="c7ccd2", eye="4a2f1f")),
    # The eccentric: a beak, a pointed chin, and spectacles that arrive before she does.
    "dolores": Look("dolores", head=1.14, shoulder=0.92, girth=0.98, belly=0.1, wide=0.99, long=1.02, jaw=0.88, chin=0.94, chin_out=3, cheekbone=1.15,
                    cheek=1.0, ridge=0.8, ear=1.1, nose=1.55, nose_long=5, nose_wide=0.88, nose_tip=0.95, nose_bump=1, eye=1.04, open_up=0.74, open_down=0.54,
                    eye_tilt=2, lid=0.25, lash=1.1, wing=0.5, brow=0.70, brow_arch=2.0, brow_tilt=-2, brow_high=4, mouth=1.04, mouth_turn=0.15, lips=0.80,
                    folds=1.1, blush=0.44, neck=0.86, hair="bun", glasses="square", outfit="tux", extras=("chain", "open", "shawl"),
                    colours=dict(skin="e0a884", lips="b8323c", hair="d6cfc6", brows="a79c92", jacket="10271f", lapel="080c0b", shirt="0f0f12", accent="d8a437", shade="5c6f8f",
                                 shadow="0.55", trousers="101312", shoes="0c0b0d", metal="efe8dc", frames="7c1f2d", lenses="e7d9c2", eye="5d8fb8")),
    # The showman: a shaved head, a dinner suit and a grin that has already won.
    "rafa": Look("rafa", head=1.14, shoulder=1.08, girth=1.02, neck=1.10, wide=1.06, long=1.02, jaw=1.12, chin=1.0, chin_out=2, cheekbone=1.25, cheek=1.05,
                 ridge=1.2, ear=1.02, nose=1.0, nose_long=1, nose_wide=1.15, nose_tip=1.08, eye=1.0, open_up=0.70, open_down=0.48, eye_tilt=2, lid=0.28,
                 lash=0.9, brow=1.40, brow_arch=1.5, brow_tilt=-1.5, brow_high=1, mouth=1.10, mouth_turn=0.55, lips=0.88, folds=0.6, blush=0.24,
                 stubble=0.55, hair="bald", outfit="tux", extras=("watch", "shawl"),
                 colours=dict(skin="b47a52", lips="9c5444", hair="241b17", brows="241b17", jacket="cfc3ac", shirt="f3efe6", tie="0b0b0e",
                              lapel="c4b79e", accent="7c1f2d", trousers="141418", shoes="0f0d0e", metal="e0b25c", eye="4a2c1a")),
    # The barrister: every hair in its place, a pale suit, and a look that reads the small print.
    "noor": Look("noor", head=1.13, shoulder=0.88, girth=0.86, wide=0.96, long=1.0, jaw=0.86, chin=0.92, chin_out=1, cheekbone=1.15, cheek=1.0,
                 ridge=0.85, ear=0.92, nose=0.95, nose_long=1.5, nose_wide=0.92, nose_tip=0.9, eye=1.06, open_up=0.66, open_down=0.48, eye_tilt=6,
                 lid=0.36, lash=1.4, wing=0.7, brow=0.95, brow_arch=1.3, brow_tilt=0.5, brow_high=1, mouth=0.96, mouth_turn=0.1, lips=1.15, upper=1.0,
                 blush=0.26, neck=0.84, hair="bun", outfit="tux", extras=("chain", "open"), lean=2,
                 colours=dict(skin="c58c63", lips="a8404a", hair="16110f", jacket="141318", shirt="d9cdb8", lapel="08080b",
                              accent="b08d4a", trousers="111015", shoes="0d0b0c", metal="d4af5a", eye="5a3a22")),
    # The surgeon: a crown of hair, a long throat, and hands that have never once shaken.
    "amara": Look("amara", head=1.12, shoulder=0.90, girth=0.86, wide=0.97, long=1.02, jaw=0.88, chin=0.90, chin_out=1, cheekbone=1.3, cheek=0.98, ridge=0.7,
                  ear=0.88, nose=0.72, nose_wide=1.30, nose_tip=1.08, eye=1.08, open_up=0.70, open_down=0.50, eye_tilt=6, lid=0.32, lash=1.5, wing=0.8,
                  brow=0.95, brow_arch=1.4, brow_high=2, mouth=1.02, mouth_turn=0.25, lips=1.42, upper=1.15, blush=0.22, neck=0.82, tall=1.02,
                  hair="afro", outfit="dress", extras=("earrings", "chain"), lean=2,
                  colours=dict(skin="4f2d1f", lips="8d2f3a", hair="120d0c", jacket="0d4a3a", accent="d9a648", trousers="0d3a2e", shade="2a4a2e", shadow="0.45",
                               blush="8a3428", shoes="0d0b0d", metal="e0b45a", eye="4a2a18")),
    # The bandleader: squared off on top, a roll-neck under velvet, and always half a beat ahead.
    "baptiste": Look("baptiste", head=1.13, shoulder=1.04, girth=0.94, neck=1.04, wide=0.97, long=1.07, jaw=1.04, chin=1.0, chin_out=2, cheekbone=1.3, cheek=0.90,
                     ridge=1.05, ear=1.0, nose=0.90, nose_wide=1.38, nose_tip=1.12, eye=1.0, open_up=0.62, open_down=0.46, eye_tilt=3, lid=0.38, lash=0.9,
                     brow=1.15, brow_arch=1.0, brow_tilt=0, mouth=1.10, mouth_turn=0.45, lips=1.22, folds=0.35, blush=0.18, hair="hightop", beard="goatee",
                     outfit="tux", extras=("roll", "shawl", "watch", "flower"), tall=1.03,
                     colours=dict(skin="5a3523", lips="7d4238", hair="15100e", jacket="1c1f4d", lapel="0b0c1c", shirt="14141a", accent="b3283a", trousers="0f1018",
                                  shoes="0c0b0d", metal="d8b060", eye="3f2616")),
    # The shipowner: pale, straight-backed, ice in the eyes and none in the glass.
    "ingrid": Look("ingrid", head=1.12, shoulder=0.96, girth=0.88, wide=0.96, long=1.07, jaw=1.00, chin=1.02, chin_out=2, cheekbone=1.35, cheek=0.86, ridge=0.9,
                   ear=0.92, nose=1.0, nose_long=1, nose_wide=0.84, nose_tip=0.84, eye=1.0, open_up=0.62, open_down=0.44, eye_tilt=5, lid=0.36, lash=1.1, wing=0.5,
                   brow=0.75, brow_arch=1.1, brow_tilt=1, brow_high=1, mouth=1.0, mouth_turn=-0.05, lips=0.95, folds=0.5, blush=0.26, neck=0.86, tall=1.05,
                   hair="chignon", outfit="tux", extras=("open", "earrings"),
                   colours=dict(skin="f0c8ac", lips="a83a44", hair="dcc79a", brows="b59a6a", jacket="4d5b70", lapel="1b212c", shirt="15161c", accent="c9d2dc",
                                shade="7a8aa0", trousers="14151a", shoes="0c0b0d", metal="d9dee6", eye="7fb4cc")),
    # The bridge engineer: a wine-dark turban, a great grey beard, and all the time in the world.
    "harjit": Look("harjit", head=1.13, shoulder=1.12, girth=1.03, neck=1.08, wide=1.03, long=1.02, jaw=1.05, chin=1.0, cheekbone=1.1, cheek=1.02, ridge=1.15,
                   ear=1.0, nose=1.30, nose_long=2.5, nose_wide=1.10, nose_tip=1.05, nose_bump=0.6, eye=0.98, open_up=0.64, open_down=0.46, eye_tilt=1, lid=0.32,
                   lash=0.9, brow=1.35, brow_arch=1.0, brow_tilt=-1, mouth=1.02, mouth_turn=0.4, lips=0.92, folds=0.7, blush=0.24, beard="full",
                   hair="", hat="turban", outfit="tux", extras=("square", "watch"),
                   colours=dict(skin="a26a45", lips="8f5044", hair="4a4340", brows="3a322e", grey="a9a19a", scarf="6d1428", jacket="14161f", lapel="08080b",
                                shirt="f0ebe2", tie="0b0b0e", accent="6d1428", trousers="111216", shoes="0c0b0d", metal="d8b060", eye="4a2f1c")),
    # The soprano: generous in every direction, and quite able to stop a train.
    "lucia": Look("lucia", head=1.13, shoulder=0.96, girth=1.04, belly=0.1, wide=1.02, long=0.98, jaw=0.94, chin=0.94, cheekbone=1.05, cheek=1.12, ridge=0.7,
                  ear=0.9, nose=0.85, nose_long=0.5, nose_wide=0.95, nose_tip=0.95, eye=1.12, open_up=0.74, open_down=0.54, eye_tilt=5, lid=0.28, lash=1.6,
                  wing=0.9, brow=1.0, brow_arch=1.6, brow_high=2, mouth=1.08, mouth_turn=0.45, lips=1.30, upper=1.05, folds=0.3, blush=0.46, neck=0.90,
                  hair="waves", outfit="dress", extras=("earrings",), lean=1,
                  colours=dict(skin="e2ab86", lips="b01f2e", hair="2a1512", jacket="7a1020", accent="e6c27a", trousers="5a0c18", shade="5a2a30", shadow="0.45",
                               shoes="0d0b0d", metal="e6c27a", eye="4f6a3a")),
    # The ambassador: a gust of white hair, one good eye, and a monocle on it.
    "anton": Look("anton", head=1.12, shoulder=0.98, girth=0.90, neck=0.92, wide=0.93, long=1.10, jaw=0.98, chin=1.02, chin_out=2, cheekbone=1.4, cheek=0.78,
                  ridge=1.3, ear=1.18, nose=1.50, nose_long=4, nose_wide=0.92, nose_tip=0.92, nose_bump=1.0, eye=0.94, open_up=0.58, open_down=0.44, eye_tilt=0,
                  lid=0.36, lash=0.5, brow=1.50, brow_arch=1.2, brow_tilt=0.5, mouth=0.96, mouth_turn=0.05, lips=0.74, folds=1.2, blush=0.40,
                  hair="swept", beard="moustache", glasses="monocle", outfit="tux", extras=("scarf",), tall=1.03,
                  colours=dict(skin="e8bd9c", lips="a8695a", hair="ece7df", brows="cfc8be", scarf="f3efe6", jacket="101116", lapel="060608", shirt="f0ebe2",
                               tie="f3efe6", trousers="0f1014", shoes="0b0a0c", metal="e0b45a", frames="d8b060", lenses="dfeef0", eye="5f7f9a")),
    # The watchmaker: a fringe cut with a ruler, red silk to the chin, and very little patience.
    "mei": Look("mei", head=1.14, shoulder=0.84, girth=0.82, wide=1.01, long=0.95, jaw=0.86, chin=0.86, cheekbone=1.1, cheek=1.06, ridge=0.55, ear=0.9,
                nose=0.55, nose_long=-1, nose_wide=0.98, nose_tip=0.90, eye=1.06, open_up=0.62, open_down=0.46, eye_tilt=8, lid=0.34, lash=1.2, wing=0.9,
                brow=0.90, brow_arch=0.6, brow_tilt=1, mouth=0.90, mouth_turn=0.05, lips=1.12, blush=0.40, neck=0.80, hair="blunt", outfit="mandarin",
                extras=("watch",), lean=3,
                colours=dict(skin="efc6a0", lips="b8232f", hair="0f0e14", jacket="8a1222", accent="d9a648", trousers="111015", shoes="0d0b0c", metal="e0b45a", eye="2f1e16")),
    # The astronomer: midnight silk, a scholar's brow, and an eye for what is nearly out of sight.
    "samira": Look("samira", head=1.12, shoulder=0.90, girth=0.90, wide=0.98, long=1.01, jaw=0.92, chin=0.94, cheekbone=1.1, cheek=1.02, ridge=0.85, ear=0.9,
                   nose=1.15, nose_long=1.5, nose_wide=0.95, nose_tip=0.92, nose_bump=0.4, eye=1.10, open_up=0.70, open_down=0.50, eye_tilt=4, lid=0.30, lash=1.5,
                   wing=0.5, brow=1.20, brow_arch=1.1, brow_high=1, mouth=0.98, mouth_turn=0.35, lips=1.10, folds=0.25, blush=0.32, neck=0.86,
                   hair="", glasses="round", outfit="tux", extras=("headscarf", "watch"),
                   colours=dict(skin="bd8259", lips="9a4048", hair="1b1412", brows="1b1412", scarf="1f3a5f", jacket="15161c", lapel="08080b", shirt="1f3a5f", accent="d9dee6",
                                trousers="111216", shoes="0c0b0d", metal="d9dee6", frames="b98a3c", lenses="dfeef0", eye="4a321c")),
    # The viewer's own place at the table, seen mostly from behind: two builds, coloured in the game.
    "avery": Look("avery", head=1.13, shoulder=1.01, neck=1.02, wide=1.0, long=1.02, jaw=1.08, chin=1.04, cheekbone=1.1, cheek=0.96, ridge=1.0,
                  nose=1.05, eye=1.0, open_up=0.70, open_down=0.50, lid=0.29, lash=0.8, brow=1.1, mouth=1.0, mouth_turn=0.15, lips=0.95, blush=0.24,
                  hair="side", outfit="tux", extras=("square", "watch"),
                  colours=dict(skin="c89070", lips="ac5f50", hair="3a2a20", jacket="16171d", shirt="f0ebe2", tie="0b0b0e", lapel="08080b",
                               accent="8a1f2e", scarf="8a1f2e", trousers="111216", shoes="0c0b0d", metal="d8b060", frames="b98a3c", lenses="dfeef0", eye="5a6f58")),
    "quinn": Look("quinn", head=1.13, shoulder=0.90, girth=0.88, wide=0.97, long=0.99, jaw=0.88, chin=0.92, cheekbone=1.15, cheek=1.0, ridge=0.85,
                  ear=0.94, nose=0.88, nose_wide=0.92, eye=1.06, open_up=0.72, open_down=0.52, eye_tilt=5, lid=0.30, lash=1.3, wing=0.5, brow=0.9,
                  brow_arch=1.2, mouth=0.98, mouth_turn=0.2, lips=1.12, blush=0.30, neck=0.86, hair="bob", outfit="tux", extras=("chain", "open", "shawl"),
                  colours=dict(skin="c89070", lips="a8404a", hair="3a2a20", jacket="16171d", shirt="101014", lapel="08080b", accent="8a1f2e", scarf="8a1f2e", tie="0b0b0e", frames="b98a3c", lenses="dfeef0",
                               trousers="111216", shoes="0c0b0d", metal="d8b060", eye="5a6f58")),
    # The conductor. The cards are his: he deals them, turns them and takes them back.
    "albin": Look("albin", head=1.12, shoulder=1.02, girth=0.96, tall=1.04, wide=0.95, long=1.07, jaw=0.96, chin=0.95, chin_out=1, cheekbone=1.2, cheek=0.92,
                  ridge=1.1, ear=1.15, nose=1.35, nose_long=3, nose_wide=1.12, nose_tip=1.15, eye=0.96, open_up=0.66, open_down=0.46, eye_tilt=-2, lid=0.30,
                  lash=0.6, brow=1.45, brow_arch=1.2, brow_tilt=0, mouth=0.94, mouth_turn=0.2, lips=0.72, folds=0.9, blush=0.46, neck=0.96,
                  hair="fringe", beard="moustache", hat="kepi", outfit="uniform",
                  colours=dict(skin="dda27f", lips="b06a5c", hair="cfc9c0", jacket="14151c", lapel="5c1420", shirt="f1e6d2", glove="efe9dc", accent="d9a648",
                               trousers="101117", shoes="0d0b0f", metal="e0b25c", peak="17131a", eye="6a8c9c")),
}

CAST |= HOUSE
