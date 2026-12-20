"""The house cast. Each entry is a person first and a set of numbers second."""

from person import Look

CAST = {
    # The composed professional.
    "marlowe": Look("marlowe", head=1.04, shoulder=1.08, jaw=1.14, chin=1.2, nose=1.2, brow=0.95, brow_tilt=-0.25, lid=0.38,
                    face_long=1.06, mouth_turn=0.1, hair="slick", outfit="suit", extras=("square", "watch"),
                    colours=dict(skin="c98f6b", lips="a8614e", hair="2a2422", jacket="1f3a4d", shirt="f1e6d2", tie="a5402d", lapel="16303f",
                                 accent="e0b25c", trousers="1a2d3b", shoes="3a2219", metal="d9a648", eye="5b7f86")),
    # The high roller.
    "ines": Look("ines", head=1.04, shoulder=0.86, girth=0.84, jaw=0.80, chin=0.85, nose=0.8, nose_wide=0.85, cheek=1.15,
                 brow=0.85, brow_tilt=-0.3, eye=1.14, eye_tilt=1, lid=0.30, lips=1.35, mouth_turn=0.5, neck=0.80, hair="bob", outfit="dress",
                 extras=("chain",), lean=4,
                 colours=dict(skin="8a5238", lips="b03a3f", hair="17131a", jacket="b5432f", accent="e0b25c", trousers="8f3022",
                              shoes="2b1714", metal="e0b25c", eye="6b4423")),
    # The veteran regular.
    "okoro": Look("okoro", head=1.04, shoulder=1.16, girth=1.26, belly=0.9, jaw=1.14, chin=0.95, nose=0.9, nose_wide=1.35,
                  cheek=1.2, brow=1.1, brow_tilt=-0.5, lid=0.34, lips=1.3, mouth=1.15, mouth_turn=0.9, neck=1.22, hair="crop",
                  beard="full", outfit="waistcoat", extras=("watch",),
                  colours=dict(skin="5f3826", lips="7d4238", hair="16110f", jacket="6b2436", shirt="e9ddc6", tie="d6a03f",
                               accent="d6a03f", trousers="33202a", shoes="1d1413", metal="dfae4b", eye="3b2418")),
    # The ambitious newcomer.
    "wren": Look("wren", head=1.06, shoulder=0.90, girth=0.86, jaw=0.88, chin=0.9, nose=0.75, nose_drop=-0.4, brow=0.95,
                 brow_tilt=-0.7, eye=1.18, lid=0.14, mouth_turn=0.3, neck=0.84, hair="curls", glasses="round", outfit="hoodie", lean=7,
                 colours=dict(skin="e2ab86", lips="c57a67", hair="a3502a", jacket="3f7a6e", shirt="efe4cf", accent="f0c466",
                              trousers="34425c", shoes="e9dfcb", metal="b9bec4", frames="2a2320", lenses="dfeef0", eye="4d7b4f")),
    # The quiet strategist.
    "sato": Look("sato", head=1.04, shoulder=0.95, girth=0.92, jaw=0.95, face_long=1.12, nose=0.95, cheek=1.2, brow=0.8,
                 brow_tilt=-0.35, eye=0.9, lid=0.5, mouth=0.9, mouth_turn=0.3, neck=0.92, hair="side", outfit="knit", extras=("watch",),
                 colours=dict(skin="dda97f", lips="b9765f", hair="20202a", jacket="33364f", accent="c9c3b4", trousers="22232f",
                              shoes="1b1b22", metal="c7ccd2", eye="2f211b")),
    # The eccentric.
    "dolores": Look("dolores", head=1.04, shoulder=0.92, girth=1.06, belly=0.35, jaw=0.96, chin=1.1, nose=1.35, nose_drop=0.7,
                    cheek=1.25, brow=0.85, brow_tilt=-0.2, lid=0.36, lips=1.1, mouth_turn=0.1, neck=0.9, hair="bun", glasses="square",
                    outfit="rolled", extras=("chain",),
                    colours=dict(skin="d79c78", lips="a83a3a", hair="cfc7bd", jacket="7a4b8a", shirt="d8a437", accent="d8a437",
                                 trousers="3d2a3f", shoes="2a1a20", metal="e2b862", frames="7c1f2d", lenses="e7d9c2", eye="54708a")),
}
