"""The Night Train's engine and tender: cathedral ironwork on an honest ten-wheeler.

RIVER_OUT=dir [RIVER_AIR=samples] blender -b -P engine.py, then ironpack.mjs.
"""

from __future__ import annotations

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import numpy as np

import ironwork as iw
from ironwork import (TAU, Kit, along, arc, ball, blanket, box, crocket, curve, dense, drift, fleur, foil, frame, front, hexnut, lancet, move, pipe, plate, pointed, rect, ring,
                      rivet, scale, side, spin, stroke, turn, turned, upright)

# Colour in linear light, then gloss (0 matt, .5 varnish, 1 polished iron, 1.5 brass and steel) and glow.
IRON = (0.037, 0.054, 0.095, 0.85, 0)
BLACK = (0.0185, 0.026, 0.048, 0.6, 0)
BOILER = (0.019, 0.033, 0.064, 0.7, 0)
EDGE = (0.078, 0.100, 0.150, 1.15, 0)
BRASS = (0.485, 0.262, 0.0685, 1.5, 0)
OLD = (0.262, 0.144, 0.042, 1.3, 0)
STEEL = (0.20, 0.245, 0.335, 1.5, 0)
COPPER = (0.30, 0.115, 0.055, 1.5, 0)
OXBLOOD = (0.202, 0.0103, 0.0262, 0.5, 0)
DEEP = (0.127, 0.007, 0.0194, 0.5, 0)
SNOW = (0.70, 0.79, 0.90, 0, 0)
ICE = (0.397, 0.552, 0.716, 1.0, 0)
COAL = (0.020, 0.022, 0.028, 0.75, 0)
AMBER = (1.0, 0.47, 0.12, 0.5, 1.2)
RUBY = (0.95, 0.035, 0.03, 0.5, 2.5)
EMBER = (1.0, 0.27, 0.045, 0, 3)
LAMP = (1.0, 0.80, 0.50, 0.5, 3)

RAIL, DECK, MID = -1.38, 0.62, 1.6          # top of rail, running board, middle of the boiler
WHEEL, AXLES, CRANK = 1.15, (2.05, -0.4, -2.85), 0.42
AXLE_Y = RAIL + WHEEL
SHELL = 1.44
FACE = 5.55
CHIMNEY = 4.35
CAB0, CAB1, WALL, EAVES, RIDGE = -4.2, -6.55, 2.28, 3.25, 5.25
T0, T1 = -7.0, -10.95

e = Kit()


def fade(points_to):
    return lambda p: np.array([points_to(q) for q in p])


def blend(a, b, t):
    t = np.clip(np.asarray(t, float), 0, 1)[:, None]
    return np.asarray(a) * (1 - t) + np.asarray(b) * t


# ---------------------------------------------------------------- pieces used again and again
CROCKET = iw.finish(crocket(), EDGE)
GOLD_CROCKET = iw.finish(crocket(), OLD)
RIVET = iw.finish(rivet(), EDGE)


def rivets(places, size=1.0, kit=None):
    """Each place is a frame whose w points out of the metal."""
    (kit or e).add(RIVET, to=[m @ scale(size) for m in places])


def crockets(p0, p1, out, count, size, kit, soup=CROCKET, ends=(0.08, 0.94)):
    p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
    kit.add(soup, to=[frame(p0 + (p1 - p0) * t, out, p1 - p0, size) for t in np.linspace(*ends, count)])


def fleuron(size=1.0, mat=OLD):
    """The bud on the tip of a spire; w is up."""
    k = Kit()
    k.add(turn([(0.05, 0), (0.05, 0.12), (0.13, 0.16), (0.13, 0.2), (0.05, 0.25), (0.045, 0.42), (0.14, 0.56), (0.12, 0.66), (0.05, 0.76), (0.03, 0.9), (0, 1.02)], 10), mat)
    for i in range(4):
        a = i * TAU / 4
        k.add(crocket(), mat, frame((0.04 * math.cos(a), 0.04 * math.sin(a), 0.2), (math.cos(a), math.sin(a), 0), (0, 0, 1), 0.24))
    return k.soup().at(scale(size))


def spire(r, high, sides, buds, size, mat=IRON, bud=CROCKET, flare=1.25):
    """A bell-cast spire with crockets up its arrises; w is up."""
    k = Kit()
    prof = [(r * flare, 0), (r * flare, high * 0.02), (r * 1.02, high * 0.09), (r * 0.8, high * 0.24), (r * 0.42, high * 0.6), (r * 0.09, high * 0.96), (0, high * 0.97)]
    k.add(turn(prof, sides).warp(lambda p: p @ iw.spin(TAU / sides / 2)[:3, :3].T), mat, angle=20)
    for i in range(sides):
        a = (i + 0.5) * TAU / sides
        d = np.array([math.cos(a), math.sin(a), 0])
        line = [d * q[0] + (0, 0, q[1]) for q in prof[1:6]]
        k.add(pipe(line, np.linspace(0.05, 0.028, len(line)) * r * 1.6, 5), EDGE)
        for t in np.linspace(0.14, 0.86, buds):
            rr, h = np.interp(t, [q[1] / high for q in prof], [q[0] for q in prof]), t * high
            k.add(bud, to=frame(d * rr + (0, 0, h), d, (-d[0] * 0.3, -d[1] * 0.3, 1), size * (1.15 - 0.5 * t)))
    k.add(fleuron(high * 0.2), to=move(0, 0, high * 0.93))
    return k.soup()


def gablet(a, rise, w, buds=3, size=0.05, eye=True, mat=IRON):
    """A little crocketed gable over an arch, in the flat; base at v = 0."""
    k = Kit()
    k.add(plate(np.array([(a, 0), (0, rise), (-a, 0)]), [foil(3, a * 0.13, a * 0.12, 4, 0, rise * 0.36)] if eye else [], w, 0.006), mat)
    k.add(stroke([(a * 1.08, -0.01), (0, rise * 1.08), (-a * 1.08, -0.01)], a * 0.16, w * 1.6), EDGE)
    for s in (1, -1):
        crockets((s * a * 1.1, 0, w), (0, rise * 1.1, w), (s * rise, a, 0), buds, size, k)
    k.add(fleuron(rise * 0.42), to=frame((0, rise * 1.05, w * 0.6), (1, 0, 0), (0, 0, -1)))
    return k.soup()


def pinnacle(wide, shaft, high):
    """Shaft with a blind lancet a face, four gablets and a spire; w is up."""
    k = Kit()
    h = wide / 2
    k.add(box(-h, -h, 0, h, h, shaft, 0.012), IRON)
    k.add(box(-h * 1.2, -h * 1.2, 0, h * 1.2, h * 1.2, 0.05, 0.015), EDGE)
    gab = gablet(h * 1.05, wide * 1.25, 0.02, 2, wide * 0.17, False)
    for i in range(4):
        a = i * TAU / 4
        d = np.array([math.cos(a), math.sin(a), 0])
        m = frame(d * h, (-d[1], d[0], 0), (0, 0, 1))
        k.add(stroke(lancet(0, 0.08, h * 0.62, shaft - 0.16 - h, h * 0.9, 4), 0.028, 0.02, True), EDGE, m)
        k.add(gab, to=m @ move(0, shaft - 0.04, 0.004))
    k.add(spire(wide * 0.5, high, 4, 5, wide * 0.3, flare=1.05).at(spin(0)), to=move(0, 0, shaft))
    return k.soup()


def column(high, r=0.05, bands=(0.5,)):
    """A slim shaft with a base, capital and annulets; w is up."""
    prof = [(r * 1.9, 0), (r * 1.9, 0.05), (r * 1.5, 0.07), (r * 1.6, 0.1), (r, 0.13)]
    for b in bands:
        prof += [(r, high * b - 0.03), (r * 1.45, high * b - 0.015), (r * 1.45, high * b + 0.015), (r, high * b + 0.03)]
    prof += [(r, high - 0.16), (r * 1.25, high - 0.15), (r * 1.1, high - 0.13), (r * 1.7, high - 0.05), (r * 1.95, high - 0.045), (r * 1.95, high), (0, high)]
    return turn(prof, 10)


def lantern(size=1.0):
    """A hanging ruby lantern: six panes, brass bars, a little spire. Its ring is at the origin; w is up."""
    k = Kit()
    r = 0.105
    k.add(turn([(r * 0.8, -0.44), (r, -0.40), (r * 1.06, -0.2), (r * 0.9, -0.17)], 6), RUBY)
    for i in range(6):
        a = i * TAU / 6
        d = np.array([math.cos(a), math.sin(a), 0])
        k.add(pipe([d * r * 0.84 + (0, 0, -0.45), d * r * 1.05 + (0, 0, -0.40), d * r * 1.11 + (0, 0, -0.19)], 0.011, 5), OLD)
        b = a + TAU / 12
        c = np.array([math.cos(b), math.sin(b), 0])
        k.add(stroke(pointed(r * 0.46, 0.085, 4), 0.014, 0.012), OLD, frame(c * r * 0.92 + (0, 0, -0.28), (-c[1], c[0], 0), (0, 0, 1)))
    k.add(turn([(0, -0.52), (0.022, -0.5), (0.012, -0.475), (r * 0.6, -0.465), (r * 0.95, -0.45), (r * 0.95, -0.435), (r * 0.7, -0.43)], 12), OLD)
    k.add(turn([(r * 1.1, -0.2), (r * 1.32, -0.185), (r * 1.32, -0.17), (r * 0.8, -0.12), (r * 0.42, -0.05), (0.02, -0.02), (0, -0.015)], 6), IRON, angle=25)
    for i in range(6):
        a = i * TAU / 6
        d = np.array([math.cos(a), math.sin(a), 0])
        k.add(CROCKET, to=frame(d * r * 1.25 + (0, 0, -0.175), d, (0, 0, 1), 0.045))
    t = np.linspace(0, TAU, 11)[:-1]
    k.add(pipe(np.stack([0.022 * np.cos(t), 0 * t, 0.022 * np.sin(t)], 1), 0.006, 5, True), OLD)
    return k.soup().at(scale(size))


LANTERN = lantern()


def scroll(reach, rise, kit, to, mat=IRON):
    """A wrought bracket in the flat: out along u from a wall at u = 0, with a curl beneath and the hook at its end."""
    kit.add(pipe(curve([(0, 0, 0), (reach * 0.35, rise * 0.75, 0), (reach * 0.75, rise, 0), (reach, rise * 0.8, 0), (reach * 1.02, rise * 0.45, 0), (reach * 0.86, rise * 0.42, 0),
                             (reach * 0.84, rise * 0.62, 0)], 5), 0.017, 6), mat, to)
    a = np.linspace(0, 2.6 * math.pi, 20)
    r = np.linspace(0.02, 0.115, 20)
    c = np.stack([reach * 0.3 + r * np.cos(-a), rise * 0.25 + r * np.sin(-a), 0 * a], 1)
    kit.add(pipe(np.concatenate([c, [(0.0, -0.13, 0)]]), 0.012, 6), mat, to)
    kit.add(box(-0.03, -0.2, -0.035, 0.012, 0.1, 0.035, 0.008), mat, to)
    kit.add(CROCKET, to=to @ frame((reach * 0.55, rise * 0.92, 0), (-0.3, 1, 0), (1, 0.2, 0), 0.07))


def cresting(long, high, unit=0.3, mat=IRON):
    """Wrought iron along a ridge: arches between fleurs, in the flat, middle at u = 0."""
    k = Kit()
    n = max(int(round(long / unit)), 1)
    w = long / n
    a = w * 0.33
    top = high * 0.46
    one = plate(np.concatenate([[(-w / 2, 0), (w / 2, 0), (w / 2, top * 0.7)], pointed(w * 0.5, top * 0.62, 5, 0, top * 0.7)[1:-1], [(-w / 2, top * 0.7)]]),
                [lancet(0, high * 0.07, a, top * 0.42, top * 0.55, 5)], 0.022, 0.006, True).warp(lambda p: p - (0, 0, 0.011))
    lily = plate(fleur(high * 0.52), (), 0.022, 0.006, True).warp(lambda p: p + (0, top * 1.22, -0.011))
    s = Kit().add(one, mat).add(lily, EDGE).soup()
    k.add(s, to=[move((i + 0.5) * w - long / 2) for i in range(n)])
    knob = Kit().add(turn([(0.018, 0), (0.018, top * 1.1), (0.03, top * 1.14), (0.012, top * 1.3), (0, top * 1.55)], 6), EDGE, frame((0, 0, 0), (0, 0, 1), (1, 0, 0))).soup()
    k.add(knob, to=[move(i * w - long / 2) for i in range(n + 1)])
    k.add(box(-long / 2, -0.03, -0.03, long / 2, 0.03, 0.03, 0.01), EDGE)
    return k.soup()


def quatre_strip(long, high, unit, depth=0.03):
    """A pierced quatrefoil valance hanging below v = 0, its lower edge cut to small points."""
    n = max(int(round(long / unit)), 1)
    w = long / n
    r = min(w, high * 0.8) * 0.21
    low = [(-w / 2, 0), (-w / 2, -high * 0.82), (-w * 0.25, -high * 0.86), (0, -high), (w * 0.25, -high * 0.86), (w / 2, -high * 0.82), (w / 2, 0)]
    one = plate(np.array(low), [foil(4, r * 0.95, r * 0.8, 4, 0, -high * 0.45)], depth, 0.005)
    return iw.finish(one, IRON).at([move((i + 0.5) * w - long / 2) for i in range(n)])


# ---------------------------------------------------------------- boiler
def on_boiler(raw, r=SHELL):
    """Flat work wrapped round the barrel: u along the train, v up the curve from its waist, w out."""
    return raw.warp(lambda p: np.stack([p[:, 0], MID + (r + p[:, 2]) * np.sin(p[:, 1] / r), (r + p[:, 2]) * np.cos(p[:, 1] / r)], 1))


def around(x, r, angles):
    """Frames on the barrel, w out; angle 0 is the waist on the camera's side, a quarter turn the crown."""
    return [frame((x, MID + r * math.sin(a), r * math.cos(a)), (1, 0, 0), (0, math.cos(a), -math.sin(a))) for a in angles]


def boiler():
    prof = [(SHELL, x) for x in np.arange(-4.2, 3.51, 0.22)]
    e.add(turn(prof, 96), BOILER, along(0, MID))
    # The smokebox is a size larger, with its own wrapper and seams.
    box_r = 1.52
    e.add(turn([(SHELL, 3.42), (box_r - 0.02, 3.43), (box_r, 3.45), *[(box_r, x) for x in np.arange(3.6, 5.5, 0.24)], (box_r, FACE)], 96), BLACK, along(0, MID))
    ring_angles = np.linspace(-0.75, math.pi + 0.75, 64)
    for x in (3.52, 5.36):
        rivets(around(x, box_r, ring_angles), 1.25)
    e.add(turn([(box_r, -0.05), (box_r + 0.025, -0.04), (box_r + 0.025, 0.04), (box_r, 0.05)], 96), IRON, along(4.42, MID))
    rivets(around(4.42, box_r + 0.025, ring_angles), 1.1)
    # Bands: a broad iron strap between two fine brass beads, riveted both edges.
    bands = (3.36, 2.45, 1.2, -0.05, -1.3, -2.3, -3.3)
    strap = [(SHELL, -0.085), (SHELL + 0.018, -0.08), (SHELL + 0.026, -0.07), (SHELL + 0.026, 0.07), (SHELL + 0.018, 0.08), (SHELL, 0.085)]
    bead = [(SHELL, -0.018), (SHELL + 0.016, -0.012), (SHELL + 0.022, 0), (SHELL + 0.016, 0.012), (SHELL, 0.018)]
    for x in bands:
        e.add(turn(strap, 96), IRON, along(x, MID))
        for d in (-0.105, 0.105):
            e.add(turn(bead, 96), BRASS, along(x + d, MID))
        rivets(around(x, SHELL + 0.026, np.linspace(-0.7, math.pi + 0.7, 58)), 1.05)
    # Blind arcading in low relief, bay by bay, above the waist.
    for x0, x1 in zip(bands[1:], bands):
        w = x1 - x0 - 0.3
        c = (x0 + x1) / 2
        n = max(int(round(w / 0.46)), 1)
        for i in range(n):
            a = w / n / 2
            u = c - w / 2 + (2 * i + 1) * a
            p = dense(lancet(u, 0.12, a * 0.9, 0.62, a * 1.7, 9), closed=False)
            for s in (1, -1):
                raw = on_boiler(stroke(p, 0.030, 0.026), SHELL)
                e.add(raw, OLD, None if s > 0 else iw.MIRROR)
                e.add(on_boiler(stroke(foil(3, 0.045, 0.045, 5, u, 0.84), 0.020, 0.020, True), SHELL), OLD, None if s > 0 else iw.MIRROR)
    # A cast roundel on the smokebox side.
    u, v = 4.89, 0.36
    roundel = Kit().add(on_boiler(stroke(ring(0.25, 40, u, v), 0.05, 0.045, True, iw.STEP), box_r), BRASS)
    flat = turn([(0.245, 0.0), (0.24, 0.012), (0.18, 0.014), (0.12, 0.014), (0.06, 0.014), (0, 0.014)], 32).warp(lambda p: p + (u, v, 0))
    roundel.add(on_boiler(flat, box_r), OXBLOOD)
    roundel.add(on_boiler(stroke(foil(6, 0.125, 0.072, 7, u, v), 0.024, 0.04, True), box_r), OLD)
    roundel.add(on_boiler(stroke(foil(3, 0.045, 0.045, 6, u, v), 0.016, 0.034, True), box_r), BRASS)
    e.add(roundel, both=True)
    # Firebox: straight sides down to the frames, with rows of stays.
    r = SHELL + 0.09
    a = np.linspace(0, math.pi, 33)
    arch = np.concatenate([[(-r, -1.0)], np.stack([-r * np.cos(a), r * np.sin(a)], 1), [(r, -1.0)]])
    shell = plate(arch[::-1], (), 1.8, 0.03)
    e.add(shell, BLACK, front(-4.2, MID))
    e.add(stroke(arch, 0.05, 0.05), BRASS, front(-2.42, MID))
    for x in np.arange(-4.0, -2.45, 0.2):
        for y in np.arange(0.75, 1.6, 0.2):
            e.add(RIVET, to=side(x, y, r), both=True)
    # Handrail on turned stanchions.
    y, z = 2.42, 1.42
    e.add(pipe([(x, y, z) for x in np.linspace(-4.15, 5.3, 40)], 0.021, 8), STEEL, both=True)
    post = turn([(0.03, 0), (0.03, 0.02), (0.014, 0.05), (0.014, 0.16), (0.036, 0.19), (0.042, 0.22), (0.036, 0.25), (0, 0.27)], 10)
    slope = math.atan2(y - MID, z - 0.2)
    for x in np.arange(-3.9, 5.3, 1.02):
        e.add(post, BRASS, frame((x, y - 0.22 * math.sin(slope), z - 0.22 * math.cos(slope)), (1, 0, 0), (0, math.cos(slope), -math.sin(slope))), both=True)


def face():
    """The west front: a rose window for a smokebox door, under a crocketed gable, between clustered buttresses."""
    c = front(FACE, MID)
    R = 1.17
    centre, mid, rim = np.array((1.0, 0.36, 0.07, 0.4, 2.6)), np.array((1.0, 0.13, 0.03, 0.4, 2.0)), np.array((0.62, 0.02, 0.025, 0.4, 1.25))

    def glass(p):
        r = np.hypot(p[:, 1] - MID, p[:, 2]) / R
        out = blend(centre, mid, r / 0.5)
        far = r > 0.5
        out[far] = blend(mid, rim, (r[far] - 0.5) / 0.45)
        return out
    e.add(turn([(R + 0.02, 0), (R, 0.0), *[(r, 0.0) for r in np.linspace(R, 0.0, 9)[1:]]], 48), glass, c @ move(0, 0, 0.105))
    # Pierced plate: twelve petals, twelve foils, and a ring of small eyes.
    n = 12
    petals, foils = [], []
    for k in range(n):
        a = k * TAU / n
        petal = np.concatenate([[(0.052, 0.36)], pointed(0.126, 0.25, 7, 0, 0.60), [(-0.052, 0.36)]])
        petals.append(turned(petal, a))
        foils.append(turned(foil(4, 0.064, 0.062, 5, 0, 0.985), a + TAU / n / 2))
    eyes = [turned(foil(3, 0.022, 0.024, 4, 0, 1.075), k * TAU / n) for k in range(n)]
    e.add(plate(ring(R, 72), petals + foils + eyes + [foil(6, 0.125, 0.07, 6)], 0.075, 0.014), IRON, c @ move(0, 0, 0.06))
    # First order: mullions as little columns, arches springing between them. Second order: cusps within.
    for k in range(n):
        a = spin(k * TAU / n)
        b = spin((k + 0.5) * TAU / n)
        petal = np.concatenate([[(0.070, 0.33)], pointed(0.150, 0.285, 7, 0, 0.60), [(-0.070, 0.33)]])
        e.add(stroke(petal, 0.034, 0.05, profile=iw.STEP), EDGE, c @ a @ move(0, 0, 0.12))
        e.add(stroke(foil(4, 0.064, 0.074, 6, 0, 0.985), 0.026, 0.035, True), EDGE, c @ b @ move(0, 0, 0.12))
        e.add(pipe([(0, 0.31, 0.15), (0, 0.60, 0.15)], 0.027, 8), OLD, c @ b)
        e.add(turn([(0.03, 0), (0.045, 0.02), (0.045, 0.035), (0.03, 0.05)], 8), BRASS, c @ b @ frame((0, 0.585, 0.15), (0, 0, 1), (1, 0, 0)))
        cusp = foil(3, 0.044, 0.050, 5, 0, 0.665)
        e.add(stroke(cusp, 0.018, 0.04, True), OLD, c @ a @ move(0, 0, 0.09))
        e.add(pipe([(0, 0.36, 0.118), (0, 0.6, 0.118)], 0.011, 5), EDGE, c @ a)
        e.add(ball(0.03, 8, 4), BRASS, c @ b @ move(0, 0.845, 0.16))
    # Hub: a sexfoil, a boss, and the locking wheel of a real smokebox door.
    e.add(turn([(0.33, 0), (0.33, 0.07), (0.31, 0.09), (0.285, 0.09), (0.265, 0.06), (0.25, 0.06), (0.235, 0.0)], 48), EDGE, c @ move(0, 0, 0.12))
    e.add(stroke(foil(6, 0.125, 0.078, 7), 0.026, 0.05, True), BRASS, c @ move(0, 0, 0.12))
    e.add(turn([(0.075, 0), (0.075, 0.1), (0.055, 0.13), (0.035, 0.14), (0.035, 0.26), (0.05, 0.27), (0.05, 0.31), (0.02, 0.33), (0, 0.33)], 20), BRASS, c @ move(0, 0, 0.1))
    for k in range(2):
        e.add(pipe([(-0.2, 0, 0.36 - 0.05 * k), (0.02, 0, 0.36 - 0.05 * k)], (0.02, 0.014), 8), STEEL, c @ spin(0.5 + 1.9 * k))
    # Rim of the door, then stepped rings out to the wall.
    e.add(turn([(1.42, 0), (1.42, 0.10), (1.40, 0.13), (1.36, 0.13), (1.345, 0.15), (1.345, 0.21), (1.33, 0.24), (1.29, 0.25), (1.265, 0.23), (1.25, 0.2), (1.235, 0.2), (1.225, 0.225),
                (1.205, 0.235), (1.185, 0.225), (1.175, 0.19), (1.15, 0.16), (1.13, 0.12)], 96), IRON, c)
    e.add(turn([(1.247, 0.19), (1.25, 0.225), (1.24, 0.24), (1.225, 0.24), (1.215, 0.22)], 96), BRASS, c)
    for k in range(24):     # a bead between each pair of dogs
        a = (k + 0.5) * TAU / 24
        e.add(ball(0.026, 8, 4), OLD, c @ spin(a) @ move(1.385, 0, 0.135))
    for k in range(12):
        m = c @ spin((k + 0.5) * TAU / 12)
        e.add(box(1.27, -0.045, 0.2, 1.47, 0.045, 0.275, 0.014), IRON, m)
        e.add(hexnut(0.034, 0.045), STEEL, m @ move(1.40, 0, 0.27))
    # The wall behind, cut to a pointed arch, with a lit trefoil at its head and quatrefoils at its feet.
    a, rise, spring = 1.62, 1.95, 0.1
    outline = np.concatenate([[(a, -1.52)], pointed(a, rise, 16, 0, spring), [(-a, -1.52)]])
    lit = [foil(3, 0.10, 0.105, 7, 0, 1.63)]
    feet = [foil(4, 0.075, 0.07, 5, s * 1.32, -1.22, TAU / 8) for s in (1, -1)]
    e.add(plate(outline, [ring(1.40, 72), *lit, *feet], 0.16, 0.012), BLACK, front(FACE - 0.1, MID))
    e.add(plate(ring(0.25, 20, 0, 1.63), (), 0.01, 0.002), (0.95, 0.10, 0.03, 0.4, 2.0), front(FACE - 0.07, MID))
    for s in (1, -1):
        e.add(plate(ring(0.155, 16, s * 1.32, -1.22), (), 0.01, 0.002), (0.9, 0.03, 0.03, 0.4, 1.8), front(FACE - 0.07, MID))
    e.add(stroke(foil(3, 0.10, 0.122, 8, 0, 1.63), 0.034, 0.06, True), BRASS, front(FACE + 0.05, MID))
    for s in (1, -1):
        e.add(stroke(foil(4, 0.075, 0.085, 6, s * 1.32, -1.22, TAU / 8), 0.026, 0.045, True), OLD, front(FACE + 0.05, MID))
    for da, wide, high, mat in ((0.05, 0.12, 0.30, IRON), (-0.045, 0.075, 0.2, EDGE), (-0.105, 0.036, 0.13, BRASS)):
        p = np.concatenate([[(a + da, -1.52)], pointed(a + da, rise + da * 1.2, 20, 0, spring), [(-a - da, -1.52)]])
        e.add(stroke(p, wide, high, profile=iw.STEP), mat, front(FACE + 0.04, MID))
    rivets([front(FACE + 0.06, MID) @ move(q[0], q[1], 0) for q in np.concatenate([pointed(1.47, 1.78, 13, 0, spring)])[2:-2] if abs(q[0]) > 0.5], 0.9)
    # Gable, its slopes crocketed, run back over the smokebox.
    g = [(1.80, 0.95), (0, 2.72), (-1.80, 0.95)]
    wall = np.array([(1.80, 0.95), (0, 2.72), (-1.80, 0.95), *(pointed(a, rise, 16, 0, spring)[::-1][6:-6])])
    daggers = [foil(3, 0.055, 0.058, 5, s * 1.12, 1.42) for s in (1, -1)]
    e.add(plate(wall, daggers, 0.12, 0.01), IRON, front(FACE - 0.1, MID))
    for s in (1, -1):
        e.add(stroke(foil(3, 0.055, 0.07, 6, s * 1.12, 1.42), 0.02, 0.03, True), OLD, front(FACE + 0.01, MID))
    e.add(stroke(g, 0.13, 0.26, profile=iw.STEP), EDGE, front(FACE - 0.08, MID))
    e.add(stroke(np.array(g) * (0.93, 1) - (0, 0.09), 0.03, 0.05), BRASS, front(FACE + 0.02, MID))
    big = iw.finish(crocket(), IRON)
    for s in (1, -1):
        crockets((FACE + 0.05, MID + 1.0, s * 1.80), (FACE + 0.05, MID + 2.76, 0), (0, 1.8, s * 1.77), 9, 0.155, e, big, (0.12, 0.80))
    # Buttresses.
    for s in (1, -1):
        z = s * 1.93
        x = FACE + 0.02
        e.add(box(x - 0.2, -0.02, z - 0.23, x + 0.24, 0.22, z + 0.23, 0.025), IRON)
        e.add(box(x - 0.17, 0.22, z - 0.2, x + 0.21, 0.32, z + 0.2, 0.03), EDGE)
        e.add(turn([(0.13, 0), (0.13, 2.4)], 8), BLACK, upright(x, 0.3, z, turn=TAU / 16))
        shaft = iw.finish(column(2.42, 0.052, (0.36, 0.70)), IRON)
        gold = iw.finish(column(2.42, 0.036, (0.36, 0.70)), OLD)
        e.add(shaft, to=[upright(x + 0.12 * i, 0.3, z + 0.12 * j) for i in (1, -1) for j in (1, -1)])
        e.add(gold, to=[upright(x + 0.155 * i, 0.3, z + 0.155 * j) for i, j in ((1, 0), (0, 1), (0, -1))])
        e.add(box(x - 0.21, 2.70, z - 0.21, x + 0.21, 2.80, z + 0.21, 0.03), EDGE)
        e.add(pinnacle(0.30, 0.52, 1.02), to=upright(x, 2.80, z))
        # A flyer from the buttress back to the smokebox.
        e.add(plate(np.array([(0, 2.35), (0, 2.62), (-0.95, 3.0), (-0.95, 2.86), (-0.6, 2.70), (-0.3, 2.5), (-0.15, 2.3)]), (), 0.09, 0.012, True), IRON,
              frame((x - 0.1, 0, z - s * 0.03), (1, 0, s * 0.72), (0, 1, 0)))
    # Saddle under the smokebox.
    e.add(plate(np.array([(1.35, -0.1), (1.05, 0.75), (-1.05, 0.75), (-1.35, -0.1)]), (), 1.5, 0.03), BLACK, front(3.75, 0))


def headlamp():
    """One great lamp in an iron and brass lantern house on a corbel before the gable."""
    x, y, r = 5.98, 3.98, 0.30
    c = front(x, y)
    h = 0.40
    # corbel
    for i, w in enumerate((0.16, 0.24, 0.33, 0.42)):
        e.add(box(FACE - 0.1, y - 0.86 + i * 0.105, -w, FACE + 0.12 + i * 0.12, y - 0.76 + i * 0.105, w, 0.025), (IRON, EDGE)[i % 2])
    e.add(box(FACE - 0.25, y - 0.45, -0.5, x + 0.13, y - 0.39, 0.5, 0.02), IRON)
    e.add(box(FACE - 0.2, y - 0.39, -h, x - 0.02, y + 0.42, h, 0.02), BLACK)
    # drum, bezel and ribbed lens
    e.add(turn([(r + 0.07, -0.02), (r + 0.07, 0.10), (r + 0.05, 0.13), (r + 0.02, 0.135), (r + 0.005, 0.11), (r, 0.05)], 40), BRASS, c)
    lens = [(r, 0.05)]
    for k in range(5, 0, -1):
        q = r * k / 5.5
        lens += [(q + 0.022, 0.075 + 0.05 * (1 - (k / 5.5) ** 2)), (q, 0.055 + 0.05 * (1 - (k / 5.5) ** 2))]
    lens += [(0.03, 0.125), (0, 0.13)]
    e.add(turn(lens, 40), lambda p: blend((1.0, 0.90, 0.66, 0.5, 3), (1.0, 0.62, 0.26, 0.5, 2.2), np.hypot(p[:, 1] - y, p[:, 2]) / r), c)
    for k in range(8):
        e.add(ball(0.018, 6, 4), OLD, c @ spin((k + 0.5) * TAU / 8) @ move(r + 0.045, 0, 0.125))
    # pointed hood over the lens, columns at the corners, side quatrefoils
    p = np.concatenate([[(0.37, -0.36)], pointed(0.37, 0.46, 9, 0, 0.0), [(-0.37, -0.36)]])
    e.add(plate(np.array([(0.42, -0.39), (0.42, 0.42), (0, 0.80), (-0.42, 0.42), (-0.42, -0.39)]), [p], 0.10, 0.01), IRON, front(x - 0.03, y))
    e.add(stroke(p, 0.045, 0.09, profile=iw.STEP), OLD, front(x + 0.06, y))
    e.add(stroke([(0.49, 0.38), (0, 0.84), (-0.49, 0.38)], 0.07, 0.14), EDGE, front(x - 0.03, y))
    for s in (1, -1):
        e.add(column(0.86, 0.032, (0.5,)), OLD, upright(x + 0.06, y - 0.39, s * 0.44))
        e.add(column(0.86, 0.032, (0.5,)), OLD, upright(FACE - 0.15, y - 0.39, s * 0.44))
        crockets((x + 0.05, y + 0.42, s * 0.47), (x + 0.05, y + 0.84, 0), (0, 0.47, s * 0.42), 4, 0.085, e)
        m = side(x - 0.17, y + 0.13, h)
        e.add(plate(foil(4, 0.065, 0.062, 6), (), 0.012, 0.003), (1.0, 0.42, 0.10, 0.5, 1.6), m if s > 0 else iw.MIRROR @ m)
        e.add(stroke(foil(4, 0.065, 0.074, 7), 0.026, 0.04, True), OLD, m if s > 0 else iw.MIRROR @ m)
        e.add(spire(0.055, 0.42, 4, 3, 0.03), to=upright(x + 0.06, y + 0.47, s * 0.44))
        e.add(spire(0.055, 0.42, 4, 3, 0.03), to=upright(FACE - 0.15, y + 0.47, s * 0.44))
    e.add(spire(0.40, 0.95, 8, 6, 0.075), to=upright((x + FACE) / 2 - 0.1, y + 0.42, 0) @ scale(0.92, 1.0, 1))
    return (x + 0.13, y, 0.0)


def chimney():
    x, foot, neck, crown = CHIMNEY, MID + 1.40, 3.62, 5.18

    def radius(y):
        t = np.clip((y - neck) / (crown - neck), 0, 1)
        return 0.40 + 0.06 * t + 0.27 * t**3.2
    # skirt fitted to the barrel
    skirt = turn([(0.80, 0.0), (0.80, 0.05), (0.72, 0.09), (0.60, 0.18), (0.51, 0.32), (0.47, 0.46), (0.49, 0.50), (0.53, 0.52), (0.53, 0.58), (0.47, 0.62), (0.40, 0.64)], 48)

    def saddle(p):
        q = p.copy()
        drop = np.clip(1 - p[:, 2] / 0.32, 0, 1)
        q[:, 2] += drop * (np.sqrt(np.maximum(1.52**2 - p[:, 0] ** 2, 0)) - 1.40)
        return q
    e.add(skirt.warp(saddle), IRON, upright(x, foot, 0))
    ys = np.linspace(neck, crown, 14)
    e.add(turn([(radius(y), y) for y in ys], 48), BLACK, upright(x, 0, 0))
    for k in range(12):     # clustered shafts that part into the flare
        a = (k + 0.5) * TAU / 12
        line = [((radius(y) + 0.012) * math.cos(a), (radius(y) + 0.012) * math.sin(a), y) for y in ys]
        e.add(pipe(line, np.linspace(0.036, 0.05, len(line)), 8), IRON if k % 2 else EDGE, upright(x, 0, 0))
    for y, w, mat in ((3.70, 0.055, BRASS), (4.36, 0.05, BRASS), (4.46, 0.03, OLD)):
        r = radius(y) + 0.035
        e.add(turn([(r - 0.02, -w), (r + 0.02, -w * 0.8), (r + 0.035, 0), (r + 0.02, w * 0.8), (r - 0.02, w)], 48), mat, upright(x, y, 0))
    # blind lancets round the flare
    for k in range(12):
        a = k * TAU / 12
        r = radius(4.75)
        m = upright(x, 0, 0) @ frame((radius(4.60) * math.cos(a), radius(4.60) * math.sin(a), 4.60), (-math.sin(a), math.cos(a), 0),
                                     (math.cos(a) * (radius(5.05) - radius(4.6)), math.sin(a) * (radius(5.05) - radius(4.6)), 0.45))
        e.add(stroke(lancet(0, 0, 0.075, 0.22, 0.15, 5), 0.02, 0.022, True), OLD, m)
    # coronet: a lip, a ring of open lancets leaning out, and fleurs standing on it
    R = radius(crown)
    lip = [(R - 0.02, -0.06), (R + 0.05, -0.04), (R + 0.075, 0), (R + 0.075, 0.04), (R + 0.03, 0.07), (R - 0.03, 0.07), (R - 0.06, 0.02), (R - 0.10, -0.2)]
    e.add(turn(lip, 64), OLD, upright(x, crown, 0))
    n = 14
    w = TAU / n * (R + 0.02)
    high = 0.46
    bay = Kit()
    bay.add(plate(np.array([(-w / 2, 0), (w / 2, 0), (w / 2, high * 0.72), (w * 0.33, high * 0.80), (0, high * 1.12), (-w * 0.33, high * 0.80), (-w / 2, high * 0.72)]),
                  [lancet(0, 0.05, w * 0.29, high * 0.42, high * 0.38, 6)], 0.045, 0.009, True), IRON)
    bay.add(stroke(np.concatenate([[(w * 0.36, 0.03)], pointed(w * 0.36, high * 0.48, 6, 0, high * 0.47), [(-w * 0.36, 0.03)]]), 0.026, 0.026, base=0.04), EDGE)
    bay.add(plate(fleur(0.27), (), 0.04, 0.009, True), OLD, move(0, high * 1.02, 0.003))
    bay.add(pipe([(w / 2, 0, 0.03), (w / 2, high * 0.85, 0.03)], 0.026, 7), EDGE)
    bay.add(fleuron(0.24), to=frame((w / 2, high * 0.83, 0.03), (1, 0, 0), (0, 0, -1)))
    mats = []
    for k in range(n):
        a = k * TAU / n
        d = np.array([math.cos(a), math.sin(a), 0])
        mats.append(upright(x, crown + 0.05, 0) @ frame(d * (R - 0.01), (-d[1], d[0], 0), d * 0.16 + (0, 0, 1)))
    e.add(bay.soup(), to=mats)
    # throat
    throat = turn([(0.0, -0.62), (0.3, -0.62), (0.52, -0.42), (R - 0.09, -0.05), (R - 0.07, 0.05)], 40)
    throat.t = throat.t[:, ::-1]
    e.add(throat, lambda p: blend((1.0, 0.34, 0.06, 0, 3), (0.30, 0.035, 0.012, 0.2, 0.7), (p[:, 1] - crown + 0.45) / 0.45), upright(x, crown, 0))
    e.add(turn([(0.62, -0.18), (0.0, -0.10)], 32), lambda p: blend((1.0, 0.42, 0.09, 0, 3), (1.0, 0.16, 0.03, 0, 2.4), np.hypot(p[:, 0] - x, p[:, 2]) / 0.6), upright(x, crown, 0))
    return (x, crown + 0.45, 0.0)


def dome(x, r, wall, roof, lit):
    """A chapter house in little: an eight-sided arcaded drum under a crocketed bell-cast roof."""
    base = MID + SHELL - 0.10
    up = upright(x, base, 0)
    skirt = turn([(r * 1.35, 0.0), (r * 1.33, 0.05), (r * 1.18, 0.13), (r * 1.1, 0.24), (r * 1.1, 0.29), (r, 0.31)], 48)

    def saddle(p):
        q = p.copy()
        q[:, 2] += np.clip(1 - p[:, 2] / 0.3, 0, 1) * (np.sqrt(np.maximum(SHELL**2 - p[:, 0] ** 2, 0)) - SHELL + 0.08)
        return q
    e.add(skirt.warp(saddle), IRON, up)
    e.add(turn([(r * 1.1, 0.285), (r * 1.14, 0.30), (r * 1.14, 0.32), (r * 1.08, 0.335)], 48), BRASS, up)
    inner = r * math.cos(TAU / 16)
    w = 2 * r * math.sin(TAU / 16)
    k = Kit()
    k.add(plate(rect(-w / 2, 0, w / 2, wall), [lancet(0, 0.06, w * 0.29, wall * 0.40, wall * 0.36, 7)], 0.05, 0.008), IRON, move(0, 0, -0.05))
    k.add(plate(rect(-w * 0.4, 0.02, w * 0.4, wall * 0.96), (), 0.005, 0.001), lit, move(0, 0, -0.045))
    k.add(stroke(lancet(0, 0.055, w * 0.32, wall * 0.41, wall * 0.40, 7), 0.028, 0.026, True), OLD)
    k.add(pipe([(0, 0.06, -0.015), (0, wall * 0.55, -0.015)], 0.011, 6), EDGE)
    k.add(stroke(foil(3, 0.03, 0.033, 4, 0, wall * 0.62), 0.013, 0.02, True), EDGE, move(0, 0, -0.02))
    k.add(gablet(w * 0.44, w * 0.62, 0.03, 3, 0.042), to=move(0, wall * 0.93, 0.02))
    faces = [up @ frame((inner * math.cos(a), inner * math.sin(a), 0.32), (-math.sin(a), math.cos(a), 0), (0, 0, 1)) for a in np.arange(8) * TAU / 8]
    e.add(k.soup(), to=faces)
    pin = Kit().add(column(wall, 0.034, (0.45,)), EDGE).add(spire(0.045, 0.30, 4, 3, 0.026), to=move(0, 0, wall))
    e.add(pin, to=[up @ move(r * math.cos(a), r * math.sin(a), 0.32) for a in (np.arange(8) + 0.5) * TAU / 8])
    e.add(turn([(r * 1.02, wall - 0.02), (r * 1.10, wall + 0.01), (r * 1.10, wall + 0.05), (r * 1.0, wall + 0.07)], 8), EDGE, up @ move(0, 0, 0.32) @ spin(TAU / 16), angle=30)
    e.add(spire(r * 0.92, roof, 8, 6, 0.085, BOILER, GOLD_CROCKET, 1.08), to=up @ move(0, 0, 0.32 + wall + 0.04))
    return base + 0.32 + wall


def ridge():
    y = MID + SHELL + 0.02
    for x0, x1 in ((2.88, 3.62), (0.32, 1.18), (-3.35, -1.72)):
        e.add(cresting(x1 - x0, 0.40), to=side((x0 + x1) / 2, y, 0))
    dome(2.0, 0.58, 0.42, 0.98, (1.0, 0.33, 0.07, 0.4, 1.0))
    dome(-0.62, 0.62, 0.42, 1.04, (1.0, 0.33, 0.07, 0.4, 1.0))
    # whistle and paired safety valves before the cab
    for z in (-0.17, 0.17):
        e.add(turn([(0.11, 0), (0.11, 0.05), (0.07, 0.08), (0.07, 0.30), (0.10, 0.33), (0.10, 0.37), (0.05, 0.42), (0.03, 0.55), (0.045, 0.58), (0, 0.62)], 14), BRASS, upright(-3.72, y + 0.05, z))
    e.add(turn([(0.035, 0), (0.035, 0.24), (0.065, 0.26), (0.065, 0.46), (0.04, 0.50), (0.015, 0.52), (0.015, 0.58), (0, 0.60)], 12), BRASS, upright(-3.98, y + 0.05, 0.42))


# ---------------------------------------------------------------- running gear
def footplate():
    x0, x1 = CAB1, 5.32
    for s in (1, -1):
        z0, z1 = sorted((s * 1.2, s * 2.5))
        e.add(box(x0, DECK - 0.05, z0, x1, DECK, z1, 0.012), IRON)
    long = x1 - x0
    e.add(pipe([(x0, DECK - 0.025, 2.505), (x1, DECK - 0.025, 2.505)], 0.027, 8), OLD, both=True)
    e.add(quatre_strip(long, 0.27, 0.235), to=side((x0 + x1) / 2, DECK - 0.05, 2.455), both=True)
    rivets([m for x in np.arange(x0 + 0.1, x1, 0.2) for m in (upright(x, DECK, 2.42), upright(x, DECK, -2.42))], 0.8)
    # front platform: stepped down behind the beam
    e.add(box(5.2, -0.03, -2.35, 6.2, 0.02, 2.35, 0.012), IRON)
    e.add(plate(np.array([(5.27, 0.0), (5.34, 0.0), (5.34, 0.5), (5.30, 0.62), (5.2, 0.62), (5.2, 0.56), (5.27, 0.5)]), (), 1.2, 0.008, True), IRON, side(0, 0, 1.28), both=True)
    e.add(plate(rect(5.35, 0.08, 5.36, 0.5), (), 0.9, 0.002, True), DEEP, side(0, 0, 1.45), both=True)
    for i in range(3):
        e.add(stroke(lancet(0, 0.1, 0.12, 0.2, 0.17, 5), 0.026, 0.024, True), OLD, front(5.34, 0, 1.62 + i * 0.33), both=True)
    # splashers
    r0, a0 = WHEEL + 0.10, math.acos((DECK - AXLE_Y) / (WHEEL + 0.10))
    for x in AXLES:
        a = np.linspace(math.pi / 2 - a0, math.pi / 2 + a0, 25)
        rim = np.stack([r0 * np.cos(a), r0 * np.sin(a)], 1)
        h0 = DECK - AXLE_Y
        seg = np.concatenate([rim, [(-r0 * math.sin(a0) + 0.001, h0)], [(r0 * math.sin(a0) - 0.001, h0)]])
        holes = [turned(foil(3, 0.05, 0.053, 5, 0, 1.08), t) for t in (-0.46, 0.46)] + [turned(foil(4, 0.066, 0.066, 5, 0, 1.05), 0)] + [
            turned(foil(3, 0.05, 0.053, 5, 0, 1.08), t) for t in (-0.25, 0.25)]
        m = side(x, AXLE_Y, 0)
        e.add(plate(seg, holes, 0.035, 0.006), OXBLOOD, m @ move(0, 0, 2.26), both=True)
        e.add(plate(seg, (), 0.01, 0.002), BLACK, m @ move(0, 0, 2.235), both=True)
        for h in holes:
            c = h.mean(0)
            e.add(stroke(c + (h - c) * 1.12, 0.016, 0.016, True), BRASS, m @ move(0, 0, 2.293), both=True)
        e.add(stroke(rim, 0.05, 0.05), BRASS, m @ move(0, 0, 2.275), both=True)
        top = np.stack([np.stack([r0 * np.cos(a), r0 * np.sin(a), np.full(25, z)], 1) for z in (2.29, 1.4)], 1)
        e.add(iw.grid(top), IRON, m, both=True)
        rivets([m @ frame((r0 * math.cos(t), r0 * math.sin(t), 2.18), (0, 0, 1), (-math.sin(t), math.cos(t), 0)) for t in a[1:-1]], 0.7)
    # main frames, seen between the wheels
    frames = [(6.0, -0.5), (6.0, -0.04), (5.3, -0.04), (5.3, 0.55), (-4.2, 0.55), (-4.2, -0.6), (5.2, -0.6)]
    cuts = [lancet(x, -0.55, 0.30, 0.35, 0.45, 6) for x in ((AXLES[0] + AXLES[1]) / 2, (AXLES[1] + AXLES[2]) / 2, 3.45)]
    e.add(plate(np.array(frames)[::-1], cuts, 0.06, 0.01), BLACK, side(0, 0, 1.40), both=True)
    e.add(box(-4.0, -0.6, -1.3, 5.2, 0.5, 1.3, 0.02), (0.012, 0.015, 0.021, 0.2, 0))


def cylinders():
    y, z, r, x0, x1 = AXLE_Y + 0.02, 2.10, 0.40, 3.92, 5.18
    k = Kit()
    c = along(0, y, z)
    ribs = []
    for x in np.arange(x0 + 0.13, x1 - 0.1, 0.095):
        ribs += [(r - 0.02, x - 0.03), (r + 0.005, x - 0.022), (r + 0.005, x + 0.022), (r - 0.02, x + 0.03)]
    k.add(turn([(r - 0.02, x0), *ribs, (r - 0.02, x1)], 48), OXBLOOD, c)
    for x in (x0, x1):
        d = 1 if x == x1 else -1
        flange = [(r - 0.02, -0.06), (r + 0.045, -0.055), (r + 0.055, -0.045), (r + 0.055, 0.045), (r + 0.045, 0.055), (r - 0.03, 0.06), (r - 0.05, 0.10), (0.0, 0.13)]
        m = c @ move(0, 0, x) if d > 0 else frame((x, y, z), (0, 0, 1), (0, 1, 0))
        k.add(turn(flange, 48), IRON, m)
        k.add(hexnut(0.024, 0.03), STEEL, [m @ spin(i * TAU / 14) @ move(r + 0.005, 0, 0.055) for i in range(14)])
        if d > 0:       # the cover: a small rose in relief
            for i in range(8):
                k.add(stroke(np.concatenate([[(0.03, 0.09)], pointed(0.082, 0.13, 5, 0, 0.18), [(-0.03, 0.09)]]), 0.02, 0.035), OLD, m @ spin(i * TAU / 8) @ move(0, 0, 0.105))
            k.add(turn([(0.09, 0.1), (0.09, 0.16), (0.07, 0.18), (0.05, 0.18), (0.03, 0.22), (0, 0.23)], 20), BRASS, m)
            k.add(turn([(0.345, 0.085), (0.345, 0.12), (0.325, 0.13), (0.31, 0.11)], 40), BRASS, m)
        else:
            k.add(turn([(0.10, 0.1), (0.10, 0.2), (0.07, 0.24), (0, 0.24)], 16), STEEL, m)
    # valve chest above, with a pointed brass-lined panel
    k.add(box(x0 + 0.02, y + 0.33, z - 0.36, x1 - 0.02, DECK - 0.06, z + 0.36, 0.03), IRON)
    k.add(turn([(0.13, 0), (0.13, 0.05), (0.10, 0.08), (0, 0.09)], 20), OLD, along(x1 - 0.03, y + 0.52, z))
    for x in (4.18, 4.55, 4.92):
        k.add(stroke(foil(4, 0.05, 0.05, 5), 0.018, 0.02, True), OLD, side(x, y + 0.50, z + 0.355))
    # drain cocks and pipe
    for x in (4.1, 5.0):
        k.add(turn([(0.02, -0.16), (0.02, -0.06), (0.035, -0.05), (0.035, 0)], 8), BRASS, upright(x, y - r, z))
    k.add(pipe(curve([(4.1, y - r - 0.15, z), (4.6, y - r - 0.17, z), (5.0, y - r - 0.15, z), (5.5, y - r - 0.12, z - 0.1)], 5), 0.013, 6), COPPER)
    # slide bars, piston rod, crosshead at mid stroke
    zz = 2.25
    for dy in (-0.15, 0.15):
        k.add(box(2.86, y + dy - 0.03, zz - 0.045, x0, y + dy + 0.03, zz + 0.045, 0.01), STEEL)
    k.add(pipe([(x0, y, zz), (3.2, y, zz)], 0.035, 12), STEEL)
    k.add(box(3.10, y - 0.13, zz - 0.07, 3.42, y + 0.13, zz + 0.075, 0.03), STEEL)
    k.add(turn([(0.06, 0), (0.06, 0.04), (0.045, 0.055), (0, 0.055)], 14), BRASS, side(3.24, y, zz + 0.07))
    k.add(plate(np.array([(2.82, -0.24), (2.94, -0.24), (2.98, 0.2), (3.12, 0.55), (2.70, 0.55), (2.80, 0.2)]), [ring(0.05, 10, 2.9, 0.36)], 0.10, 0.012, True), IRON, side(0, y, zz - 0.05))
    # steam pipe from smokebox to chest
    k.add(pipe(curve([(4.55, 1.35, 1.35), (4.55, 1.15, 1.72), (4.55, 0.85, 1.92), (4.55, 0.55, 1.95)], 6), 0.13, 14), IRON)
    k.add(turn([(0.13, -0.03), (0.21, -0.025), (0.21, 0.025), (0.13, 0.03)], 20), EDGE, upright(4.55, 0.66, 1.95))
    k.add(hexnut(0.02, 0.022), STEEL, [upright(4.55, 0.685, 1.95) @ spin(i * TAU / 8) @ move(0.175, 0, 0) for i in range(8)])
    e.add(k, both=True)


def small_wheel(r, spokes=10):
    k = Kit()
    k.add(turn([(r - 0.10, -0.05), (r - 0.10, 0.05), (r - 0.085, 0.065), (r - 0.02, 0.065), (r, 0.05), (r, -0.06), (r + 0.03, -0.08)], 40), STEEL)
    k.add(turn([(r - 0.10, 0.04), (r - 0.13, 0.045), (r - 0.16, 0.03), (r - 0.16, -0.04)], 40), OXBLOOD)
    for i in range(spokes):
        k.add(box(-0.028, 0.08, -0.025, 0.028, r - 0.12, 0.03, 0.014), OXBLOOD, spin(i * TAU / spokes))
    k.add(turn([(0.14, -0.04), (0.14, 0.06), (0.11, 0.09), (0.07, 0.09), (0.06, 0.12), (0, 0.13)], 20), IRON)
    k.add(turn([(0.078, 0.085), (0.08, 0.10), (0.065, 0.105)], 20), BRASS)
    return k.soup()


def bogie():
    r = 0.47
    w = small_wheel(r)
    for x in (3.55, 5.35):
        e.add(w, to=side(x, RAIL + r, 1.62), both=True)
        e.add(box(x - 0.14, RAIL + r - 0.12, 1.80, x + 0.14, RAIL + r + 0.14, 1.92, 0.03), IRON, both=True)
    bar = np.array([(3.2, -0.82), (5.7, -0.82), (5.7, -0.70), (5.1, -0.66), (4.8, -0.56), (4.1, -0.56), (3.8, -0.66), (3.2, -0.70)])
    e.add(plate(bar, [foil(4, 0.05, 0.045, 5, 4.45, -0.69)], 0.05, 0.01), IRON, side(0, 0, 1.76), both=True)


def pilot():
    """The beam, buffers and hook; and a portcullis swept forward to a prow."""
    x = 6.2
    y0, y1 = -0.46, 0.04
    e.add(box(x - 0.16, y0, -2.48, x, y1, 2.48, 0.02), OXBLOOD)
    for y in (y0 + 0.035, y1 - 0.035):
        e.add(box(x - 0.02, y - 0.035, -2.5, x + 0.028, y + 0.035, 2.5, 0.01), IRON)
    e.add(pipe([(x + 0.01, y1 + 0.012, -2.5), (x + 0.01, y1 + 0.012, 2.5)], 0.02, 8), BRASS)
    rivets([front(x + 0.028, y, z) for y in (y0 + 0.035, y1 - 0.035) for z in np.arange(-2.4, 2.41, 0.16)], 0.8)
    for z in (-2.17, 2.17):
        e.add(stroke(foil(4, 0.075, 0.07, 6), 0.024, 0.03, True), BRASS, front(x, -0.21, z))
    # sprung round buffers on turned sockets
    for z in (-1.62, 1.62):
        b = front(x, -0.21, z)
        e.add(plate(foil(4, 0.17, 0.12, 6, 0, 0, TAU / 8), (), 0.04, 0.012), IRON, b)
        e.add(hexnut(0.028, 0.03), STEEL, [b @ spin((i + 0.5) * TAU / 4) @ move(0.225, 0, 0.038) for i in range(4)])
        e.add(turn([(0.17, 0.03), (0.165, 0.07), (0.125, 0.13), (0.125, 0.33), (0.145, 0.345), (0.145, 0.39), (0.125, 0.405), (0.085, 0.41)], 28), IRON, b)
        e.add(turn([(0.135, 0.20), (0.15, 0.215), (0.15, 0.235), (0.135, 0.25)], 28), BRASS, b)
        e.add(turn([(0.075, 0.38), (0.075, 0.55), (0.10, 0.585)], 20), STEEL, b)
        e.add(turn([(0.10, 0.575), (0.24, 0.585), (0.255, 0.60), (0.255, 0.625), (0.235, 0.645), (0.20, 0.652), (0.19, 0.642), (0.175, 0.642), (0.165, 0.656), (0.06, 0.668), (0, 0.67)], 40), EDGE, b)
        e.add(turn([(0.055, 0.66), (0.05, 0.685), (0.03, 0.70), (0, 0.703)], 16), BRASS, b)
        e.add(turn([(0.19, 0.64), (0.187, 0.652), (0.178, 0.652), (0.175, 0.64)], 40), BRASS, b)
    # hook and chain
    e.add(plate(foil(4, 0.10, 0.08, 5), (), 0.05, 0.012), IRON, front(x, -0.2, 0))
    e.add(pipe(curve([(6.2, -0.2, 0), (6.42, -0.2, 0), (6.54, -0.25, 0), (6.57, -0.17, 0), (6.53, -0.09, 0)], 5), np.linspace(0.05, 0.022, 21), 8), STEEL)
    t = np.linspace(0, TAU, 17)[:-1]
    link = pipe(np.stack([0.036 * np.cos(t), 0.066 * np.sin(t), 0 * t], 1), 0.015, 6, True)
    p = curve([(6.5, -0.25, 0.0), (6.52, -0.52, 0.03), (6.42, -0.62, 0.3), (6.30, -0.42, 0.56)], 5)
    for i, (a, b) in enumerate(zip(p, p[1:])):
        d = b - a
        q = np.cross(d, (1, 0, 0) if i % 2 else (0.3, 0.5, 0.8))
        e.add(link, IRON, frame((a + b) / 2, q, d))
    # the blades
    n = 8
    toe = lambda z: 7.14 - 0.36 * abs(z) - 0.05 * z * z
    for i in range(-n, n + 1):
        z = i * 2.02 / n
        tall = -0.02 + 0.10 * math.cos(z * 1.2) if abs(z) < 1.2 else -0.54
        head = x + 0.10
        sweep = lambda y: head + (toe(z) - head) * min(max((0.05 - y) / 1.34, 0), 1) ** 2.1
        line = np.array([(sweep(y), y, z) for y in np.linspace(-1.29, tall - 0.14, 16)])
        d = np.gradient(line, axis=0)
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        up = np.stack([-d[:, 1], d[:, 0], 0 * d[:, 0]], 1) * -1     # out of the prow
        w, h = 0.034, 0.10
        ends = np.clip(np.linspace(0.3, 6, len(line)), 0, 1)[:, None]
        sec = np.stack([line + np.array((0, 0, w)), line + np.array((0, 0, w * 0.75)) + up * h * 0.6 * ends, line + up * h * ends, line - np.array((0, 0, w * 0.75)) + up * h * 0.6 * ends,
                        line - np.array((0, 0, w)), line - up * 0.03], 1)
        raw = iw.grid(sec, closed_v=True)
        m = raw.p[raw.t]
        if (np.einsum("ij,ij->i", np.cross(m[:, 1] - m[:, 0], m[:, 2] - m[:, 0]), m.mean(1) - line.mean(0)) > 0).mean() < 0.5:
            raw.t = raw.t[:, ::-1]
        e.add(raw, IRON if i else EDGE, angle=30)
        tip = line[-1]
        e.add(plate(np.array([(0.0, 0.30), (-0.03, 0.20), (-0.072, 0.09), (-0.035, 0.02), (-0.03, -0.03), (0.03, -0.03), (0.035, 0.02), (0.072, 0.09), (0.03, 0.20)]), (), 0.04, 0.012, True),
              EDGE, front(tip[0] - 0.01, tip[1], z))
        e.add(ball(0.045, 8, 5), OLD, move(tip[0] + 0.01, tip[1] - 0.02, z))
    for y, f, mat, r in ((-1.25, 0.94, EDGE, 0.040), (-0.92, 0.50, IRON, 0.030), (-0.66, 0.255, OLD, 0.024)):
        zs = np.linspace(-2.08, 2.08, 41)
        e.add(pipe([(x + 0.10 + (toe(z) - x - 0.10) * f + 0.015, y, z) for z in zs], r, 7), mat)
    for z in (-1.7, -0.8, 0.8, 1.7):
        e.add(pipe([(x - 0.1, -0.42, z), (x + 0.10 + (toe(z) - x - 0.10) * 0.49, -0.92, z)], 0.03, 7), IRON)


def fittings():
    """Pipes, boxes and valves along the sides, and the lanterns."""
    where = []
    k = Kit()
    # injector: up from below the cab, along the boiler to the clack valve
    k.add(pipe(curve([(-4.0, 0.35, 2.05), (-3.95, 1.0, 1.72), (-3.7, 1.45, 1.60), (-2.0, 1.52, 1.54), (0.4, 1.60, 1.52), (2.55, 1.72, 1.52), (2.72, 1.92, 1.46)], 7), 0.042, 9), COPPER)
    k.add(pipe([(-4.1, 2.12, 1.50), *[(x, 2.12, 1.415) for x in np.linspace(-3.6, 3.2, 12)], (3.42, 2.12, 1.50), (4.5, 2.12, 1.555)], 0.024, 8), OLD)
    for x in (-3.0, -1.9, -0.7, 0.55, 1.75):
        k.add(box(x - 0.03, 1.40 + 0.03 * (x + 3) / 1.6, 1.36, x + 0.03, 1.68 + 0.02 * (x + 3), 1.60, 0.012), IRON)
    k.add(turn([(0.10, 0), (0.10, 0.04), (0.065, 0.06), (0.065, 0.16), (0.09, 0.18), (0.09, 0.22), (0.05, 0.26), (0.02, 0.30), (0, 0.30)], 14), BRASS, upright(2.74, 1.90, 1.47))
    k.add(turn([(0.085, 0), (0.085, 0.03), (0.05, 0.05), (0.05, 0.14)], 14), BRASS, side(2.74, 1.98, 1.36))
    # sand pipes from the after dome
    for x, d in ((-0.72, -0.5), (-0.5, 0.5)):
        a = np.linspace(1.15, -0.25, 12)
        path = [(x + d * i / 11 * 0.5, MID + (SHELL + 0.04) * math.sin(t), (SHELL + 0.04) * math.cos(t)) for i, t in enumerate(a)]
        k.add(pipe(path + [(x + d * 0.6, 0.95, 1.56), (x + d * 0.7, 0.62, 1.6)], 0.021, 7), IRON)
    # lubricators and a sandbox standing on the board
    for x in (0.83, -1.62):
        k.add(box(x - 0.16, DECK, 1.72, x + 0.16, DECK + 0.05, 2.12, 0.012), IRON)
        k.add(box(x - 0.13, DECK + 0.05, 1.75, x + 0.13, DECK + 0.30, 2.06, 0.02), OXBLOOD)
        k.add(box(x - 0.15, DECK + 0.30, 1.73, x + 0.15, DECK + 0.335, 2.08, 0.012), BRASS)
        k.add(stroke(lancet(0, 0.0, 0.05, 0.09, 0.07, 5), 0.014, 0.014, True), BRASS, [side(x + i * 0.065, DECK + 0.09, 2.06) for i in (-1, 1)])
        k.add(pipe(curve([(x, DECK + 0.33, 1.9), (x, DECK + 0.55, 1.88), (x + 0.12, DECK + 0.8, 1.62), (x + 0.15, DECK + 0.95, 1.44)], 5), 0.011, 6), COPPER)
        k.add(turn([(0.03, 0), (0.03, 0.05), (0.045, 0.06), (0.03, 0.09), (0, 0.10)], 10), BRASS, upright(x, DECK + 0.33, 1.9))
    # snifting valves behind the chimney, and hand holds with steps at the front
    k.add(turn([(0.09, 0), (0.09, 0.04), (0.055, 0.07), (0.055, 0.15), (0.11, 0.18), (0.11, 0.21), (0.07, 0.27), (0, 0.30)], 14), BRASS, frame((3.72, MID + 1.52 * math.sin(1.1), 1.52 * math.cos(1.1)), (1, 0, 0), (0, math.cos(1.1), -math.sin(1.1))))
    # washout plugs along the barrel, low
    for x in (-3.8, -3.2, -2.7):
        k.add(turn([(0.075, 0), (0.075, 0.02), (0.045, 0.03), (0.045, 0.06), (0, 0.065)], 12), BRASS, side(x, 1.98, SHELL + 0.035))
    # steps
    for x in (-6.05,):
        for y in (-0.12, -0.56):
            k.add(box(x - 0.24, y - 0.02, 2.12, x + 0.24, y + 0.02, 2.5, 0.01), IRON)
        k.add(plate(np.array([(-0.26, 0.6), (-0.20, -0.62), (0.20, -0.62), (0.26, 0.6)]), [lancet(0, -0.05, 0.10, 0.22, 0.2, 5)], 0.03, 0.006, True), IRON, side(x, 0, 2.12))
    # lanterns
    for x, y, root in ((3.36, 2.55, SHELL), (0.58, 2.62, SHELL), (-1.95, 2.62, SHELL)):
        z = math.sqrt(root**2 - (y - 0.2 - MID) ** 2) + 0.02
        m = frame((x, y - 0.18, z), (0, 0, 1), (0, 1, 0))
        reach = 2.12 - z
        scroll(reach, 0.34, k, m)
        hang = (x, y - 0.18 + 0.34 * 0.40, 2.12 - reach * 0.05)
        k.add(LANTERN, to=upright(*hang, s=1.18))
        where.append((round(x, 2), round(hang[1] - 0.36, 2), round(hang[2], 2)))
    e.add(k, both=True)
    return where


# ---------------------------------------------------------------- the cab
def cab():
    long = CAB0 - CAB1
    c = (CAB0 + CAB1) / 2
    wins = [(-4.68, 0.21), (-5.24, 0.21)]
    door = (-6.05, 0.34)
    y0, spring, rise = 1.72, 0.82, 0.42
    holes = [lancet(x, y0, a, spring, rise, 8) for x, a in wins] + [lancet(door[0], DECK + 0.02, door[1], 1.62, 0.62, 9)]
    k = Kit()
    k.add(plate(rect(CAB1, DECK, CAB0, EAVES), holes, 0.09, 0.012), IRON, side(0, 0, WALL - 0.09))
    # windows: amber quarries behind leads, a mullion with a foiled head, stepped jambs
    glow = lambda p: blend((1.0, 0.36, 0.08, 0.5, 1.25), (1.0, 0.62, 0.22, 0.5, 1.2), (p[:, 1] - 1.7) / 1.1)
    for x, a in wins:
        k.add(iw.grid(np.stack([np.stack([np.full(9, u), np.linspace(y0 - 0.02, y0 + 1.3, 9), np.zeros(9)], 1) for u in (x - a - 0.02, x + a + 0.02)])), glow, side(0, 0, WALL - 0.075))
        m = side(0, 0, WALL)
        inner = lancet(x, y0, a, spring, rise, 9)
        k.add(stroke(lancet(x, y0 - 0.01, a + 0.035, spring + 0.01, rise + 0.05, 9), 0.075, 0.055, True, iw.STEP), EDGE, m)
        k.add(stroke(lancet(x, y0 + 0.012, a - 0.008, spring, rise - 0.02, 9), 0.018, 0.02, True), BRASS, m)
        z = WALL - 0.06
        k.add(pipe([(x, y0, z), (x, y0 + spring * 0.92, z)], 0.016, 7), EDGE)
        for s in (1, -1):
            k.add(stroke(pointed(a / 2, a * 0.72, 6, x + s * a / 2, y0 + spring * 0.72), 0.024, 0.035), EDGE, side(0, 0, z - 0.012))
        k.add(stroke(foil(4, 0.05, 0.047, 6, x, y0 + spring + 0.12), 0.02, 0.035, True), EDGE, side(0, 0, z - 0.012))
        for q in np.arange(-6, 7) * 0.115:      # leads
            for s in (1, -1):
                p = np.array([(x - a, y0 + 0.45 + q - s * a), (x + a, y0 + 0.45 + q + s * a)])
                if p[:, 1].min() > y0 - 0.05 and p[:, 1].max() < y0 + spring + 0.1:
                    k.add(stroke(p, 0.009, 0.012), BLACK, side(0, 0, WALL - 0.07))
        k.add(box(x - a - 0.1, y0 - 0.12, WALL - 0.02, x + a + 0.1, y0 - 0.05, WALL + 0.11, 0.02), EDGE)
        k.add(gablet(a + 0.13, 0.36, 0.045, 4, 0.05), to=side(x, y0 + spring + 0.20, WALL))
    # doorway: firelight from a white-hot floor up to dark
    fire = lambda p: blend((1.0, 0.26, 0.035, 0, 1.5), (0.16, 0.02, 0.008, 0, 0.5), (p[:, 1] - 1.05) / 1.7)
    x, a = door
    k.add(iw.grid(np.stack([np.stack([np.full(12, u), np.linspace(DECK, 2.95, 12), np.zeros(12)], 1) for u in np.linspace(CAB1 + 0.05, x + a + 0.12, 3)])), fire, side(0, 0, WALL - 0.55))
    for u, flip in ((x - a - 0.05, 1), (x + a + 0.05, -1)):
        raw = iw.grid(np.stack([np.stack([np.full(12, u), np.linspace(DECK, 2.95, 12), np.full(12, z)], 1) for z in (WALL - 0.55, WALL - 0.08)]))
        k.add(raw if flip < 0 else iw.Raw(raw.p, raw.t[:, ::-1]), lambda p: fire(p) * (0.6, 0.5, 0.5, 1, 0.6))
    # what stands in the light: a brake column, regulator and gauge
    k.add(pipe([(x + 0.12, DECK, WALL - 0.4), (x + 0.12, 1.55, WALL - 0.4)], 0.022, 8), BLACK)
    k.add(pipe([(x - 0.02, 1.55, WALL - 0.4), (x + 0.26, 1.55, WALL - 0.4)], 0.018, 7), OLD)
    k.add(pipe(curve([(x - 0.3, 2.9, WALL - 0.42), (x - 0.18, 2.3, WALL - 0.42), (x - 0.2, 1.9, WALL - 0.42), (x - 0.3, 1.5, WALL - 0.42)], 6), 0.026, 8), BLACK)
    k.add(turn([(0.10, 0), (0.10, 0.03), (0.085, 0.035), (0, 0.035)], 20), OLD, side(x + 0.16, 2.12, WALL - 0.42))
    k.add(pipe([(x + 0.16, 2.12, WALL - 0.42), (x + 0.16, 2.9, WALL - 0.42)], 0.016, 7), BLACK)
    gate = [foil(4, 0.05, 0.048, 5, x + i * a * 0.66, DECK + 0.52) for i in (-1, 0, 1)] + [lancet(x + i * a * 0.4, DECK + 0.08, a * 0.155, 0.20, 0.13, 5) for i in (-2, -1, 0, 1, 2)]
    k.add(plate(rect(x - a, DECK, x + a, DECK + 0.68), gate, 0.03, 0.006, True), IRON, side(0, 0, WALL - 0.07))
    k.add(pipe([(x - a, DECK + 0.69, WALL - 0.05), (x + a, DECK + 0.69, WALL - 0.05)], 0.022, 8), OLD)
    m = side(0, 0, WALL)
    k.add(stroke(lancet(x, DECK, a + 0.04, 1.64, 0.68, 10)[:-1], 0.09, 0.07, profile=iw.STEP), EDGE, m)
    k.add(stroke(lancet(x, DECK, a - 0.005, 1.63, 0.61, 10), 0.02, 0.03), BRASS, m)
    for s in (1, -1):
        k.add(pipe([(x + s * (a + 0.13), 0.95, WALL + 0.09), (x + s * (a + 0.13), 2.15, WALL + 0.09)], 0.017, 7), BRASS)
        for y in (0.95, 2.15):
            k.add(turn([(0.03, 0), (0.03, 0.02), (0.015, 0.03), (0.015, 0.09), (0.028, 0.10), (0, 0.12)], 8), BRASS, side(x + s * (a + 0.13), y, WALL))
    # lower panels
    for i in range(3):
        cx = -4.52 - i * 0.44
        k.add(plate(rect(cx - 0.18, 0.78, cx + 0.18, 1.50), (), 0.012, 0.003), OXBLOOD, m)
        k.add(stroke(rect(cx - 0.19, 0.77, cx + 0.19, 1.51), 0.024, 0.028, True), OLD, m)
        k.add(stroke(lancet(cx, 0.82, 0.13, 0.36, 0.24, 7), 0.022, 0.026, True), IRON, side(0, 0, WALL + 0.01))
        k.add(stroke(foil(4, 0.042, 0.04, 5, cx, 1.10), 0.014, 0.02, True), BRASS, side(0, 0, WALL + 0.01))
    # string course and cornice with a pierced frill beneath
    k.add(box(CAB1 + 0.0, 1.55, WALL - 0.01, -5.57, 1.59, WALL + 0.045, 0.012), EDGE)
    k.add(box(CAB1 - 0.03, EAVES - 0.1, WALL - 0.04, CAB0 + 0.03, EAVES, WALL + 0.09, 0.025), EDGE)
    # corner buttresses, each with its pinnacle
    for x in (CAB0 - 0.02, CAB1 + 0.04):
        k.add(box(x - 0.09, DECK, WALL - 0.06, x + 0.09, 1.55, WALL + 0.16, 0.02), IRON)
        k.add(box(x - 0.075, 1.55, WALL - 0.06, x + 0.075, EAVES, WALL + 0.11, 0.018), IRON)
        k.add(box(x - 0.10, 1.53, WALL - 0.06, x + 0.10, 1.60, WALL + 0.18, 0.02), EDGE)
        k.add(column(1.52, 0.027, (0.5,)), OLD, upright(x, 1.62, WALL + 0.125))
        k.add(pinnacle(0.19, 0.30, 0.72), to=upright(x, EAVES + 0.02, WALL + 0.10))
    e.add(k, both=True)
    # front wall and gable, seen over the boiler
    slope = [(2.66, EAVES - 0.05), (2.25, 3.52), (1.15, 4.33), (0, RIDGE)]
    prof = np.array(slope + [(-u, v) for u, v in slope[:-1][::-1]])
    wall = np.array([(WALL, DECK), (WALL, EAVES), (0, RIDGE - 0.1), (-WALL, EAVES), (-WALL, DECK)])
    spect = [lancet(s * 1.86, 1.75, 0.17, 0.62, 0.34, 7) for s in (1, -1)]
    rose = ring(0.42, 40, 0, 3.86)
    e.add(plate(wall, [*spect, rose], 0.08, 0.01), IRON, front(CAB0 - 0.08))
    for lit in (rect(-2.1, 1.7, -1.6, 2.8), rect(1.6, 1.7, 2.1, 2.8), ring(0.44, 24, 0, 3.86)):
        e.add(plate(lit, (), 0.004, 0.001), (1.0, 0.42, 0.10, 0.5, 1.2), front(CAB0 - 0.075))
    for s in (1, -1):
        e.add(pipe([(CAB0 - 0.01, 1.75, s * 1.86), (CAB0 - 0.01, 2.36, s * 1.86)], 0.013, 6), EDGE)
        e.add(stroke(foil(4, 0.042, 0.042, 5, s * 1.86, 2.44), 0.018, 0.03, True), EDGE, front(CAB0 - 0.03))
        for y in (1.90, 2.05, 2.20):
            e.add(pipe([(CAB0 - 0.02, y, s * 1.69), (CAB0 - 0.02, y, s * 2.03)], 0.007, 5), BLACK)
    for q in spect:
        c = q.mean(0)
        e.add(stroke(c + (q - c) * 1.08, 0.045, 0.04, True, iw.STEP), EDGE, front(CAB0))
    for s in (1, -1):       # blind lancets stepping down beside the rose
        for u, foot, tall, rise in ((0.72, 3.28, 0.52, 0.30), (1.06, 3.24, 0.34, 0.27), (1.38, 3.20, 0.14, 0.24)):
            e.add(stroke(lancet(s * u, foot, 0.135, tall, rise, 7), 0.045, 0.045, True, iw.STEP), EDGE, front(CAB0))
            e.add(stroke(foil(3, 0.035, 0.035, 5, s * u, foot + tall + 0.02), 0.016, 0.022, True), OLD, front(CAB0))
    r = front(CAB0, 3.86)
    e.add(turn([(0.48, 0), (0.48, 0.05), (0.45, 0.07), (0.42, 0.05), (0.41, 0.0)], 48), OLD, r)
    for i in range(8):
        e.add(stroke(np.concatenate([[(0.03, 0.10)], pointed(0.115, 0.17, 6, 0, 0.22), [(-0.03, 0.10)]]), 0.03, 0.05), EDGE, r @ spin(i * TAU / 8) @ move(0, 0, -0.03))
        e.add(stroke(foil(3, 0.025, 0.025, 4, 0, 0.365), 0.014, 0.04, True), EDGE, r @ spin((i + 0.5) * TAU / 8) @ move(0, 0, -0.03))
    e.add(turn([(0.12, 0), (0.12, 0.04), (0.09, 0.055), (0.07, 0.02)], 24), OLD, r @ move(0, 0, -0.02))
    # roof: slates in courses on a bell-cast slope
    x0, x1 = CAB1 - 0.22, CAB0 + 0.20
    e.add(plate(np.concatenate([prof, (prof * (0.985, 1) - (0, 0.09))[::-1]]), (), x1 - x0, 0.012, True), BOILER, front(x0))
    lines = [np.array(slope)[i] * (1 - t) + np.array(slope)[i + 1] * t for i in range(3) for t in np.linspace(0, 1, 5)[:-1]]
    for s in (1, -1):
        for (u, v) in lines[1:]:
            e.add(pipe([(x0 + 0.03, v + 0.004, s * u), (x1 - 0.03, v + 0.004, s * u)], 0.016, 6), IRON)
        for x in np.linspace(x0 + 0.03, x1 - 0.03, 5):      # standing ribs
            e.add(pipe([(x, v + 0.015, s * u) for u, v in slope], 0.027, 7), EDGE)
    for x, d in ((x1 - 0.02, 1), (x0 - 0.04, 1)):
        m = front(x)
        e.add(stroke(prof, 0.12, 0.07, profile=iw.STEP), EDGE, m)
        e.add(stroke(prof * (0.95, 1) - (0, 0.10), 0.03, 0.05), BRASS, m)
        for s in (1, -1):
            for (u0, v0), (u1, v1), n in zip(slope, slope[1:], (1, 4, 4)):
                crockets((x + 0.04, v0 + 0.02, s * u0), (x + 0.04, v1 + 0.02, s * u1), (0, u0 - u1, s * (v1 - v0)), n, 0.13, e, ends=(0.2, 0.85) if n > 1 else (0.5, 0.5))
        e.add(fleuron(0.62), to=upright(x + 0.03, RIDGE - 0.03, 0))
    e.add(cresting(x1 - x0 - 0.3, 0.42, 0.28), to=side((x0 + x1) / 2, RIDGE + 0.04, 0))
    # the back stands open above a low wall
    e.add(box(CAB1, DECK, -WALL + 0.12, CAB1 + 0.05, 1.7, WALL - 0.12, 0.01), BLACK)


# ---------------------------------------------------------------- the tender
def tender():
    w, low, high = 2.24, 0.42, 2.28
    long = T0 - T1
    c = (T0 + T1) / 2
    e.add(box(T1, low, -w, T0, high, w, 0.05), BLACK)
    k = Kit()
    n = 9
    bay = (long - 0.24) / n
    one = Kit()
    a = bay * 0.40
    one.add(plate(rect(-a, 0.10, a, 1.62), (), 0.014, 0.004), OXBLOOD)
    one.add(plate(rect(-bay / 2, 0.06, bay / 2, 1.68), [lancet(0, 0.14, a * 0.92, 0.80, 0.42, 9)], 0.055, 0.010), IRON)
    one.add(stroke(lancet(0, 0.135, a * 0.99, 0.81, 0.46, 9), 0.034, 0.03, True, iw.STEP), OLD, move(0, 0, 0.05))
    one.add(pipe([(0, 0.15, 0.03), (0, 0.80, 0.03)], 0.015, 7), IRON)
    for s in (1, -1):
        one.add(stroke(pointed(a * 0.45, 0.17, 6, s * a * 0.45, 0.78), 0.020, 0.028), IRON, move(0, 0, 0.012))
    one.add(stroke(foil(4, 0.042, 0.04, 5, 0, 1.06), 0.016, 0.028, True), BRASS, move(0, 0, 0.012))
    for s in (1, -1):
        one.add(stroke(foil(3, 0.03, 0.028, 4, s * bay * 0.33, 1.50), 0.012, 0.016, True), OLD, move(0, 0, 0.055))
    rib = Kit().add(box(-0.032, 0.02, 0, 0.032, 1.74, 0.085, 0.012), IRON).add(column(1.70, 0.015, (0.5,)), EDGE, frame((0, 0.03, 0.09), (0, 0, 1), (1, 0, 0))).add(
        spire(0.05, 0.30, 4, 3, 0.03), to=frame((0, 1.92, 0.10), (0, 0, 1), (1, 0, 0)))
    k.add(one, to=[side(T1 + 0.12 + (i + 0.5) * bay, low, w) for i in range(n)])
    k.add(rib, to=[side(T1 + 0.12 + i * bay, low, w) for i in range(n + 1)])
    k.add(box(T1 - 0.03, low - 0.05, w - 0.05, T0 + 0.03, low + 0.06, w + 0.15, 0.025), EDGE)
    k.add(box(T1 - 0.03, high - 0.07, w - 0.05, T0 + 0.03, high + 0.02, w + 0.15, 0.03), EDGE)
    k.add(pipe([(T1, low + 0.075, w + 0.13), (T0, low + 0.075, w + 0.13)], 0.013, 6), BRASS)
    # flared rim with an openwork rail
    flare = plate(np.array([(0, 0), (0.05, 0), (0.09, 0.13), (0.20, 0.26), (0.20, 0.31), (0.15, 0.31), (0.03, 0.16)]), (), long + 0.06, 0.008, True)
    k.add(flare, IRON, frame((T0 + 0.03, high, w - 0.06), (0, 0, 1), (0, 1, 0)))
    k.add(pipe([(T1 - 0.03, high + 0.31, w + 0.115), (T0 + 0.03, high + 0.31, w + 0.115)], 0.028, 8), OLD)
    # outside frames, their openings pointed, with boxes and springs
    axles = (-7.75, -8.98, -10.2)
    r = 0.58
    fr = np.array([(T1 + 0.1, 0.42), (T1 + 0.1, -0.40), (T1 + 0.4, -0.62), (T0 - 0.4, -0.62), (T0 - 0.1, -0.40), (T0 - 0.1, 0.42)])
    cuts = [lancet((p + q) / 2, -0.45, 0.24, 0.24, 0.42, 7) for p, q in zip(axles, axles[1:])]
    k.add(plate(fr, cuts, 0.06, 0.012), IRON, side(0, 0, 1.98))
    for q in cuts:
        m = q.mean(0)
        k.add(stroke(m + (q - m) * 1.07, 0.03, 0.025, True), OLD, side(0, 0, 2.04))
    wheel = small_wheel(r, 12)
    for x in axles:
        k.add(wheel, to=side(x, RAIL + r, 1.78))
        k.add(box(x - 0.15, -1.0, 1.98, x + 0.15, -0.55, 2.16, 0.03), IRON)
        k.add(turn([(0.11, 0), (0.11, 0.03), (0.08, 0.05), (0, 0.06)], 16), BRASS, side(x, -0.80, 2.16))
        for i in range(6):
            half = 0.52 - i * 0.075
            bow = curve([(x - half, -0.17 - i * 0.032 + 0.10 * (half / 0.52) ** 2, 2.10), (x, -0.30 - i * 0.032 + 0.02, 2.10), (x + half, -0.17 - i * 0.032 + 0.10 * (half / 0.52) ** 2, 2.10)], 6)
            up = np.array((0, 0.013, 0))
            sec = np.stack([bow + up + (0, 0, 0.055), bow + up - (0, 0, 0.055), bow - up - (0, 0, 0.055), bow - up + (0, 0, 0.055)], 1)
            raw = iw.grid(sec, closed_v=True)
            m = raw.p[raw.t]
            if np.einsum("ij,ij->i", np.cross(m[:, 1] - m[:, 0], m[:, 2] - m[:, 0]), m.mean(1) - bow.mean(0)).sum() < 0:
                raw.t = raw.t[:, ::-1]
            k.add(raw, EDGE, angle=30)
        k.add(box(x - 0.06, -0.58, 2.03, x + 0.06, -0.22, 2.17, 0.015), IRON)
        for s in (1, -1):
            k.add(pipe([(x + s * 0.5, -0.06, 2.10), (x + s * 0.5, 0.36, 2.10)], 0.02, 6), IRON)
            k.add(box(x + s * 0.5 - 0.05, 0.10, 2.02, x + s * 0.5 + 0.05, 0.18, 2.15, 0.012), IRON)
    e.add(k, both=True)
    e.add(quatre_strip(long, 0.24, 0.235), to=side(c, low - 0.04, w + 0.07), both=True)
    # coal, heaped
    rng = np.random.default_rng(7)
    heap = lambda x, z: 0.98 * np.exp(-(((x - (c + 0.55)) / 1.35) ** 2) ** 1.4) * np.clip(1 - (abs(z) / 2.1) ** 2.4, 0, 1) + 0.06
    xs, zs = np.linspace(T1 + 0.05, T0 - 0.05, 30), np.linspace(-w + 0.03, w - 0.03, 24)
    X, Z = np.meshgrid(xs, zs, indexing="ij")
    bed = iw.grid(np.stack([X, high + heap(X, Z) - 0.05, Z], -1))
    bed.t = bed.t[:, ::-1]
    e.add(bed, COAL, angle=20)
    lump = ball(1, 6, 4)
    for i in range(520):
        x, z = rng.uniform(T1 + 0.15, T0 - 0.12), rng.uniform(-w + 0.12, w - 0.12)
        s = rng.uniform(0.07, 0.15)
        key = np.round(lump.p, 4)
        _, same = np.unique(key, axis=0, return_inverse=True)
        p = lump.p * rng.uniform(0.68, 1.18, same.max() + 1)[same.ravel()][:, None]
        q, _ = np.linalg.qr(rng.normal(size=(3, 3)))
        m = np.eye(4)
        m[:3, :3] = q * (s * (np.linalg.det(q)))
        m[:3, 3] = x, high + heap(x, z) + rng.uniform(-0.03, 0.05), z
        e.add(iw.Raw(p, lump.t), COAL if i % 9 else (0.05, 0.056, 0.068, 1.1, 0), m, angle=12)
    # end walls, rear buffers, coupling
    e.add(box(T1 - 0.08, 0.0, -2.35, T1 + 0.02, 0.42, 2.35, 0.02), OXBLOOD)
    e.add(box(T0 - 0.03, high, -w, T0 + 0.04, high + 0.62, w, 0.02), IRON)
    e.add(box(T1 + 0.62, high, -w + 0.1, T1 + 0.68, high + 0.50, w - 0.1, 0.02), IRON)
    e.add(cresting(2 * w - 0.4, 0.34, 0.30), to=front(T1 + 0.65, high + 0.52, 0))
    for z in (-1.62, 1.62):
        b = frame((T1 - 0.08, 0.2, z), (0, 0, 1), (0, 1, 0))
        e.add(turn([(0.16, 0), (0.12, 0.08), (0.12, 0.22), (0.07, 0.23), (0.07, 0.33), (0.23, 0.34), (0.24, 0.37), (0.1, 0.40), (0, 0.40)], 24), IRON, b)
    e.add(pipe([(T1 - 0.05, 0.1, 0), (-11.6, 0.1, 0)], 0.06, 10), IRON)
    e.add(ball(0.12, 12, 8), IRON, move(-11.55, 0.1, 0))
    for z in (-0.5, 0.5):
        e.add(pipe(curve([(T1, 0.1, z), (-11.2, -0.25, z * 0.9), (-11.45, -0.3, z * 0.9), (-11.7, 0.0, z)], 6), 0.045, 8), BLACK)
    # drawbar and fall plate to the cab
    e.add(box(T0 - 0.1, 0.42, -1.6, CAB1 + 0.1, 0.56, 1.6, 0.02), IRON)
    e.add(box(T0, -0.6, -1.0, CAB1, 0.35, 1.0, 0.02), (0.012, 0.015, 0.021, 0.2, 0))
    e.add(box(T1 + 0.2, -0.6, -1.6, T0 - 0.2, 0.42, 1.6, 0.02), (0.012, 0.015, 0.021, 0.2, 0))
    # tail lantern on a crook
    k = Kit()
    k.add(pipe(curve([(T1 + 0.12, high + 0.2, 1.95), (T1 + 0.12, high + 0.95, 1.95), (T1 + 0.10, high + 1.22, 2.0), (T1 + 0.04, high + 1.30, 2.14), (T1, high + 1.18, 2.24)], 6), 0.022, 7), IRON)
    hang = (T1, high + 1.17, 2.24)
    k.add(LANTERN, to=upright(*hang, s=1.35))
    k.add(CROCKET, to=frame((T1 + 0.12, high + 0.75, 1.95), (0, 0, -1), (0, 1, 0), 0.09))
    e.add(k, both=True)
    return (hang[0], round(hang[1] - 0.42, 2), hang[2])


# ---------------------------------------------------------------- snow
def icicles(p0, p1, count, seed, kit):
    rng = np.random.default_rng(seed)
    p0, p1 = np.asarray(p0, float), np.asarray(p1, float)
    for t in np.sort(rng.uniform(0, 1, count)):
        long, r = rng.uniform(0.05, 0.24), rng.uniform(0.010, 0.017)
        p = p0 + (p1 - p0) * t
        kit.add(turn([(0, -long), (r * 0.35, -long * 0.75), (r * 0.8, -long * 0.3), (r * 1.3, 0.0)], 6), ICE, upright(*p))


def snow():
    s = Kit()
    for sgn in (1, -1):
        icicles((CAB1 - 0.15, EAVES - 0.10, sgn * 2.64), (CAB0 + 0.12, EAVES - 0.10, sgn * 2.64), 26, 5, s)
        icicles((T1, 2.55, sgn * 2.385), (T0, 2.55, sgn * 2.385), 30, 6, s)
        icicles((3.4, DECK - 0.03, sgn * 2.52), (5.2, DECK - 0.03, sgn * 2.52), 12, 8, s)
    slope = np.array([(2.66, EAVES - 0.05), (2.25, 3.52), (1.15, 4.33), (0.06, RIDGE - 0.05)])
    reach = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(slope, axis=0), axis=1))])
    x0, x1 = CAB1 - 0.17, CAB0 + 0.14

    def roof(u, v):
        d = v * reach[-1]
        z, y = np.interp(d, reach, slope[:, 0]), np.interp(d, reach, slope[:, 1])
        return np.stack([x0 + u * (x1 - x0), y, z], -1), np.tile((0, 0.82, 0.57), (*u.shape, 1))
    s.add(blanket(roof, 90, 90, 0.085, 3, 0.45, (5, 4), 0.42), SNOW, both=True)

    def crown(r, xa, xb, a0, a1):
        def f(u, v):
            a = a0 + v * (a1 - a0)
            n = np.stack([0 * a, np.sin(a), np.cos(a)], -1)
            return np.stack([xa + u * (xb - xa), MID + r * np.sin(a), r * np.cos(a)], -1), n
        return f
    for i, (xa, xb) in enumerate(((2.55, 3.26), (1.30, 2.35), (0.05, 1.10), (-1.2, -0.15), (-2.2, -1.4), (-3.2, -2.4))):
        s.add(blanket(crown(SHELL, xa, xb, 1.02, 1.50), 34, 22, 0.05, 20 + i, 0.47, (3, 2)), SNOW, both=True)
    s.add(blanket(crown(1.52, 3.6, 5.3, 1.0, 1.5), 50, 24, 0.055, 40, 0.46, (5, 2)), SNOW, both=True)
    # ledges
    y = DECK
    for i, (a, b, z, w) in enumerate(((3.35, 5.25, 1.72, 0.30), (0.95, 1.1, 1.8, 0.2), (3.3, 5.2, 2.38, 0.16), (-4.1, -3.75, 2.3, 0.2), (-1.95, -1.3, 2.35, 0.2), (0.45, 1.2, 2.36, 0.2))):
        s.add(drift((a, y, z), (b, y, z), (0, 0, 1), w, 0.055, i), SNOW, both=True)
    s.add(drift((6.05, 0.03, -2.3), (6.05, 0.03, 2.3), (1, 0, 0), 0.24, 0.07, 11), SNOW)
    s.add(drift((5.75, 0.02, -1.5), (5.75, 0.02, 1.5), (1, 0, 0), 0.30, 0.06, 12), SNOW)
    for sgn in (1, -1):
        s.add(drift((T1, 2.60, sgn * 2.33), (T0, 2.60, sgn * 2.33), (0, 0, 1), 0.16, 0.07, 13), SNOW)
        s.add(drift((T1, 2.30, sgn * 2.33), (T0, 2.30, sgn * 2.33), (0, 0, 1), 0.10, 0.03, 14), SNOW)
        s.add(drift((T1, 0.48, sgn * 2.36), (T0, 0.48, sgn * 2.36), (0, 0, 1), 0.10, 0.035, 15), SNOW)
        s.add(drift((CAB1, EAVES, sgn * 2.33), (CAB0, EAVES, sgn * 2.33), (0, 0, 1), 0.10, 0.03, 16), SNOW)
        for x, _ in ((-4.68, 0), (-5.24, 0)):
            s.add(drift((x - 0.28, 1.67, sgn * 2.34), (x + 0.28, 1.67, sgn * 2.34), (0, 0, 1), 0.09, 0.045, int(-x * 9)), SNOW)
        # on the gable's shoulders and the buttress heads
        s.add(drift((FACE + 0.02, MID + 1.06, sgn * 1.78), (FACE + 0.02, MID + 2.30, sgn * 0.50), (1, 0, 0), 0.17, 0.05, 17), SNOW)
        s.add(drift((FACE - 0.16, 2.80, sgn * 2.08), (FACE + 0.2, 2.80, sgn * 2.08), (0, 0, 1), 0.10, 0.04, 18), SNOW)
        s.add(drift((FACE - 0.16, 0.32, sgn * 2.08), (FACE + 0.2, 0.32, sgn * 2.08), (0, 0, 1), 0.10, 0.04, 19), SNOW)
    for x in AXLES:
        r = WHEEL + 0.10

        def splash(u, v, x=x, r=r):
            a = math.pi / 2 + (u - 0.5) * 0.9
            n = np.stack([np.cos(a), np.sin(a), 0 * a], -1)
            return np.stack([x + r * np.cos(a), AXLE_Y + r * np.sin(a), 1.55 + v * 0.72], -1), n
        s.add(blanket(splash, 26, 18, 0.045, int(x * 10) + 60, 0.40, (3, 2)), SNOW, both=True)

    def coal(u, v):
        x, z = T1 + 0.2 + u * (T0 - T1 - 0.4), -2.0 + v * 4.0
        c = (T0 + T1) / 2
        y = 2.28 + 0.98 * np.exp(-(((x - (c + 0.55)) / 1.35) ** 2) ** 1.4) * np.clip(1 - (abs(z) / 2.1) ** 2.4, 0, 1) + 0.13
        return np.stack([x, y, z], -1), np.tile((0, 1.0, 0), (*u.shape, 1))
    s.add(blanket(coal, 80, 80, 0.06, 90, 0.52, (9, 9)), SNOW)
    e.add(s)


# ---------------------------------------------------------------- what turns
def wheel():
    k = Kit()
    R = WHEEL
    k.add(turn([(R - 0.13, -0.07), (R - 0.13, 0.075), (R - 0.115, 0.09), (R - 0.025, 0.09), (R - 0.004, 0.072), (R, 0.05), (R, -0.06)], 96), STEEL)
    k.add(turn([(R + 0.032, -0.10), (R + 0.035, -0.085), (R + 0.02, -0.065), (R, -0.055)], 96), STEEL)
    k.add(turn([(R - 0.125, 0.07), (R - 0.14, 0.085), (R - 0.16, 0.085), (R - 0.175, 0.07), (R - 0.215, 0.06), (R - 0.225, 0.045), (R - 0.225, -0.05)], 96), OXBLOOD)
    k.add(turn([(R - 0.165, 0.075), (R - 0.17, 0.095), (R - 0.185, 0.095), (R - 0.19, 0.07)], 96), BRASS)
    n = 16
    for i in range(n):
        m = spin((i + 0.5) * TAU / n)
        spoke = np.array([(0.052, 0.18), (0.036, 0.62), (0.036, 0.94), (-0.036, 0.94), (-0.036, 0.62), (-0.052, 0.18)])
        k.add(plate(spoke, (), 0.09, 0.02, True), OXBLOOD, m @ move(0, 0, -0.045))
        k.add(pipe([(0, 0.24, 0.05), (0, 0.70, 0.05)], 0.011, 6), BRASS, m)
        # spokes spring into pointed arches under the rim
        half = 0.72 * math.sin(math.pi / n) - 0.0
        k.add(stroke(pointed(half, 0.215, 7, 0, 0.71), 0.042, 0.07), OXBLOOD, spin(i * TAU / n) @ move(0, 0, -0.03))
        k.add(turn([(0.04, 0.04), (0.04, 0.062), (0.02, 0.072), (0, 0.072)], 10), BRASS, m @ move(0, 0.74, 0))
    k.add(turn([(0.27, -0.06), (0.27, 0.08), (0.25, 0.10), (0.20, 0.105), (0.18, 0.13), (0.15, 0.14), (0.13, 0.12), (0.12, 0.16), (0, 0.165)], 40), IRON)
    k.add(turn([(0.205, 0.10), (0.205, 0.12), (0.185, 0.13), (0.17, 0.12)], 40), BRASS)
    # counterweight opposite the pin, pierced
    a = np.linspace(math.pi - 0.62, math.pi + 0.62, 21)
    out = np.stack([0.93 * np.cos(a), 0.93 * np.sin(a)], 1)
    b = np.linspace(math.pi + 0.62, math.pi - 0.62, 15)
    bow = np.stack([(0.70 - 0.07 * np.cos((b - math.pi) * 2.4)) * np.cos(b), (0.70 - 0.07 * np.cos((b - math.pi) * 2.4)) * np.sin(b)], 1)
    tre = [turned(foil(3, 0.04, 0.042, 5, -0.79, 0, 0), t) for t in (-0.40, 0, 0.40)]
    k.add(plate(np.concatenate([out, bow]), tre, 0.05, 0.012), IRON, move(0, 0, 0.045))
    k.add(plate(np.concatenate([out, bow]), (), 0.03, 0.004), DEEP, move(0, 0, 0.025))
    for t in tre:
        c = t.mean(0)
        k.add(stroke(c + (t - c) * 1.15, 0.013, 0.014, True), BRASS, move(0, 0, 0.093))
    # crank and pin
    web = np.concatenate([arc(CRANK, 0, 0.145, -math.pi / 2, math.pi / 2, 13), arc(0, 0, 0.20, math.pi * 0.55, math.pi * 1.45, 11)])
    k.add(plate(web, (), 0.12, 0.02), IRON, move(0, 0, 0.05))
    k.add(turn([(0.085, 0.15), (0.085, 0.19), (0.062, 0.20), (0.062, 0.33), (0.085, 0.335), (0.085, 0.36), (0.06, 0.38), (0, 0.38)], 20), STEEL, move(CRANK, 0, 0))
    return k.soup()


def rod():
    k = Kit()
    xs = sorted(AXLES)
    # from end to end, swelling at each bearing, fluted between
    for a, b in zip(xs, xs[1:]):
        L = b - a
        up = [(0.10, 0.075), (0.35, 0.055), (L / 2, 0.068), (L - 0.35, 0.055), (L - 0.10, 0.075)]
        out = np.array([(u, -v) for u, v in up] + [(u, v) for u, v in up[::-1]])
        slot = np.array([(0.34, -0.026), (L - 0.34, -0.026), (L - 0.30, 0), (L - 0.34, 0.026), (0.34, 0.026), (0.30, 0)])
        k.add(plate(out, [slot], 0.076, 0.012, True), STEEL, move(a, 0, -0.038))
        k.add(plate(slot * (1, 1.05), (), 0.03, 0.002, True), OXBLOOD, move(a, 0, -0.015))
    for x in xs:
        k.add(turn([(0.095, -0.055), (0.155, -0.055), (0.168, -0.042), (0.168, 0.042), (0.155, 0.055), (0.11, 0.058), (0.10, 0.05), (0.095, 0.05), (0.09, 0.0)], 32), STEEL, move(x, 0, 0))
        k.add(turn([(0.105, 0.05), (0.105, 0.07), (0.082, 0.07), (0.080, 0.0)], 24), BRASS, move(x, 0, 0))
        k.add(turn([(0.05, 0.13), (0.05, 0.16), (0.062, 0.18), (0.062, 0.21), (0.03, 0.235), (0.018, 0.25), (0, 0.255)], 14), BRASS, upright(x, 0, 0))
        k.add(hexnut(0.02, 0.018), STEEL, [move(x, 0, 0.056) @ spin((i + 0.5) * TAU / 4) @ move(0.134, 0, 0) for i in range(4)])
    return k.soup()


if __name__ == "__main__":
    boiler()
    face()
    lens = headlamp()
    smoke = chimney()
    ridge()
    footplate()
    cylinders()
    bogie()
    pilot()
    lamps = fittings()
    cab()
    tail = tender()
    snow()
    print("lens", lens, "smoke", smoke, "lanterns", lamps, tail)
    folder = os.environ["RIVER_OUT"]
    os.makedirs(folder, exist_ok=True)
    iw.write({"engine": e.soup(), "wheel": wheel(), "rod": rod()}, os.path.join(folder, "engine.glb"), int(os.environ.get("RIVER_AIR", 64)))
