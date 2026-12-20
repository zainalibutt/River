"""The house cast. Each entry is a person first and a set of numbers second."""

from look import Look

CAST = {
    # The composed professional: a long, square, shaved face that gives nothing away for free.
    "marlowe": Look("marlowe", head=1.13, shoulder=1.10, neck=1.06, wide=0.97, long=1.12, jaw=1.22, chin=1.25, chin_out=3, cleft=1, cheekbone=1.15,
                    cheek=0.86, ridge=1.15, nose=1.25, nose_long=2.5, nose_wide=0.92, nose_tip=0.92, eye=0.96, open_up=0.66, open_down=0.46, eye_tilt=3,
                    lid=0.33, lash=0.7, brow=1.05, brow_arch=0.8, brow_tilt=1.5, mouth=1.02, mouth_turn=0.05, lips=0.92, upper=0.92, folds=0.5,
                    blush=0.22, stubble=0.26, hair="slick", outfit="suit", extras=("square", "watch"),
                    colours=dict(skin="cf9873", lips="b4614f", hair="2b2220", jacket="1f3a4d", shirt="f1e6d2", tie="a5402d", lapel="16303f",
                                 accent="e0b25c", trousers="1a2d3b", shoes="3a2219", metal="d9a648", eye="5f9aa8")),
    # The high roller: a heart of a face, all cheekbone, lash and mouth.
    "ines": Look("ines", head=1.13, shoulder=0.86, girth=0.84, wide=0.96, long=0.98, jaw=0.74, chin=0.74, chin_out=1, cheekbone=1.35, cheek=0.98,
                 ridge=0.62, ear=0.86, nose=0.55, nose_long=-1.5, nose_wide=0.82, nose_tip=0.82, eye=1.10, open_up=0.72, open_down=0.50, eye_tilt=8,
                 lid=0.33, lash=1.5, wing=1.0, brow=0.80, brow_arch=1.7, brow_tilt=-0.5, brow_high=2, mouth=0.98, mouth_turn=0.35, lips=1.45, upper=1.1,
                 blush=0.34, neck=0.78, hair="bob", outfit="dress", extras=("chain",), lean=4,
                 colours=dict(skin="96593c", lips="c2333c", hair="1b141c", jacket="b5432f", accent="e0b25c", trousers="8f3022", shade="4a1f2c",
                              shadow="0.48", blush="b0402f", shoes="2b1714", metal="e0b25c", eye="7a4320")),
    # The veteran regular: broad, round and bearded, going grey at the edges and pleased about it.
    "okoro": Look("okoro", head=1.15, shoulder=1.16, girth=1.26, belly=0.9, neck=1.22, wide=1.12, long=0.98, jaw=1.22, chin=1.05, cheekbone=1.1, cheek=1.22,
                  ridge=1.25, ear=1.05, nose=0.80, nose_wide=1.55, nose_tip=1.28, eye=0.98, open_up=0.64, open_down=0.46, eye_tilt=-1, lid=0.31, lash=0.9,
                  brow=1.35, brow_arch=1.1, brow_tilt=-1, mouth=1.16, mouth_turn=0.6, lips=1.25, folds=0.9, blush=0.20, hair="crop", beard="short",
                  outfit="waistcoat", extras=("watch",),
                  colours=dict(skin="6b3f2a", lips="8f4c42", hair="2b201b", grey="7d7068", jacket="6b2436", shirt="e9ddc6", tie="d6a03f", blush="8f3526",
                               accent="d6a03f", trousers="33202a", shoes="1d1413", metal="dfae4b", eye="5a3519")),
    # The ambitious newcomer: long neck, big ears, enormous eyes and nowhere to hide any of it.
    "wren": Look("wren", head=1.14, shoulder=0.90, girth=0.86, wide=0.90, long=1.04, jaw=0.80, chin=0.80, cheekbone=0.9, cheek=0.95, ridge=0.70, ear=1.28,
                 nose=0.70, nose_long=-2.5, nose_wide=0.90, nose_tip=1.02, eye=1.18, open_up=0.88, open_down=0.66, eye_tilt=1, lid=0.17, lash=0.8,
                 brow=1.15, brow_arch=1.2, brow_tilt=-2.5, brow_high=2, mouth=0.98, mouth_turn=0.3, lips=0.82, blush=0.58, freckles=34, neck=0.82,
                 hair="curls", glasses="round", outfit="hoodie", lean=7,
                 colours=dict(skin="ecb994", lips="cc7a68", hair="b4532a", jacket="3f7a6e", shirt="efe4cf", accent="f0c466", blush="d8553f",
                              trousers="34425c", shoes="e9dfcb", metal="b9bec4", frames="2a2320", lenses="dfeef0", eye="58a05c", lash="3a1d14")),
    # The quiet strategist: a smooth oval, level brows, and eyes that are always half closed.
    "sato": Look("sato", head=1.12, shoulder=0.95, girth=0.92, wide=1.00, long=1.08, jaw=0.98, chin=0.92, cheekbone=1.4, cheek=0.92, ridge=0.75, ear=0.95,
                 nose=0.75, nose_long=1, nose_wide=1.05, nose_tip=0.92, eye=0.95, open_up=0.54, open_down=0.40, eye_tilt=7, lid=0.40, lash=1.0, brow=1.05,
                 brow_arch=0.35, brow_tilt=0.5, mouth=0.92, mouth_turn=0.2, lips=0.88, blush=0.20, neck=0.92, hair="side", outfit="knit", extras=("watch",),
                 colours=dict(skin="e0ae86", lips="bb7665", hair="23222e", jacket="33364f", accent="c9c3b4", trousers="22232f", shoes="1b1b22",
                              metal="c7ccd2", eye="4a2f1f")),
    # The eccentric: a beak, a pointed chin, and spectacles that arrive before she does.
    "dolores": Look("dolores", head=1.14, shoulder=0.92, girth=1.06, belly=0.35, wide=0.98, long=1.06, jaw=0.84, chin=0.86, chin_out=4, cheekbone=1.35,
                    cheek=1.0, ridge=0.8, ear=1.1, nose=1.55, nose_long=5, nose_wide=0.88, nose_tip=0.95, nose_bump=1, eye=1.04, open_up=0.74, open_down=0.54,
                    eye_tilt=2, lid=0.25, lash=1.1, wing=0.5, brow=0.70, brow_arch=2.0, brow_tilt=-2, brow_high=4, mouth=1.04, mouth_turn=0.15, lips=0.80,
                    folds=1.1, blush=0.44, neck=0.86, hair="bun", glasses="square", outfit="rolled", extras=("chain",),
                    colours=dict(skin="e0a884", lips="b8323c", hair="d6cfc6", brows="a79c92", jacket="7a4b8a", shirt="d8a437", accent="d8a437", shade="5c6f8f",
                                 shadow="0.55", trousers="3d2a3f", shoes="2a1a20", metal="e2b862", frames="7c1f2d", lenses="e7d9c2", eye="5d8fb8")),
    # The showman: a shaved head, a dinner suit and a grin that has already won.
    "rafa": Look("rafa", head=1.14, shoulder=1.08, girth=1.02, neck=1.10, wide=1.06, long=1.02, jaw=1.12, chin=1.0, chin_out=2, cheekbone=1.25, cheek=1.05,
                 ridge=1.2, ear=1.02, nose=1.0, nose_long=1, nose_wide=1.15, nose_tip=1.08, eye=1.0, open_up=0.70, open_down=0.48, eye_tilt=2, lid=0.28,
                 lash=0.9, brow=1.40, brow_arch=1.5, brow_tilt=-1.5, brow_high=1, mouth=1.10, mouth_turn=0.55, lips=1.05, folds=0.8, blush=0.24,
                 stubble=0.55, hair="bald", outfit="tux", extras=("watch",),
                 colours=dict(skin="b47a52", lips="9c5444", hair="241b17", brows="241b17", jacket="16161c", shirt="f3ece0", tie="7c1f2d",
                              lapel="0e0e12", accent="7c1f2d", trousers="141418", shoes="0f0d0e", metal="e0b25c", eye="4a2c1a")),
    # The barrister: every hair in its place, a pale suit, and a look that reads the small print.
    "noor": Look("noor", head=1.13, shoulder=0.88, girth=0.86, wide=0.94, long=1.04, jaw=0.82, chin=0.84, chin_out=1, cheekbone=1.3, cheek=0.94,
                 ridge=0.85, ear=0.92, nose=0.95, nose_long=1.5, nose_wide=0.92, nose_tip=0.9, eye=1.06, open_up=0.66, open_down=0.48, eye_tilt=6,
                 lid=0.36, lash=1.4, wing=0.7, brow=0.95, brow_arch=1.3, brow_tilt=0.5, brow_high=1, mouth=0.96, mouth_turn=0.1, lips=1.15, upper=1.0,
                 blush=0.26, neck=0.84, hair="bun", outfit="suit", extras=("chain",), lean=2,
                 colours=dict(skin="c58c63", lips="a8404a", hair="16110f", jacket="d9cbb2", shirt="2e2a33", tie="2e2a33", lapel="cbbb9f",
                              accent="b08d4a", trousers="cdbfa6", shoes="3a2620", metal="d4af5a", eye="5a3a22")),
    # The conductor. The cards are his: he deals them, turns them and takes them back.
    "albin": Look("albin", head=1.12, shoulder=1.02, girth=0.96, tall=1.04, wide=0.92, long=1.14, jaw=0.96, chin=0.95, chin_out=1, cheekbone=1.2, cheek=0.92,
                  ridge=1.1, ear=1.15, nose=1.35, nose_long=3, nose_wide=1.12, nose_tip=1.15, eye=0.96, open_up=0.66, open_down=0.46, eye_tilt=-2, lid=0.30,
                  lash=0.6, brow=1.45, brow_arch=1.2, brow_tilt=0, mouth=0.94, mouth_turn=0.2, lips=0.72, folds=0.9, blush=0.46, neck=0.96,
                  hair="fringe", beard="moustache", hat="kepi", outfit="uniform",
                  colours=dict(skin="dda27f", lips="b06a5c", hair="cfc9c0", jacket="22304f", lapel="7c1f2d", shirt="f1e6d2", glove="efe9dc", accent="d9a648",
                               trousers="1a2238", shoes="17131a", metal="e0b25c", peak="17131a", eye="6a8c9c")),
}
