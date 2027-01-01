"""Shapes the glove that the player sees in front of the camera: round the finger bones of the soldier, as one distance field.

    python tools/bake/glove.py shape <bones.json> <work folder>     a mesh, still without texture coordinates
    python tools/bake/glove.py paint <bones.json> <work folder>     colour, relief and roughness, after build_soldier.py unwrapped it

Lengths are metres, in the frame of the right hand: x from the wrist to the fingers, y out of the palm, z to the thumb.
All of it is our own work. Needs numpy, scipy, scikit-image and Pillow. build_soldier.py starts both steps.
"""
import json
import os
import sys

import numpy as np

rng = np.random.default_rng(4)
MODE, BONES, WORK = sys.argv[1:4]
with open(BONES) as f:
    B = {k: np.array(v) for k, v in json.load(f).items()}
# Half the thickness at each joint and at the tip, glove included: thumb, then first to little finger.
R = ((0.0160, 0.0134, 0.0122, 0.0108), (0.0122, 0.0110, 0.0100, 0.0088), (0.0125, 0.0113, 0.0102, 0.0090), (0.0120, 0.0107, 0.0097, 0.0086), (0.0108, 0.0095, 0.0087, 0.0078))


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


class Waves:
    """Soft noise in space, as a sum of waves."""

    def __init__(self, size, many=18, warp=0.0):
        d = rng.normal(size=(many, 3))
        self.k = (d / np.linalg.norm(d, axis=1, keepdims=True) * (2 * np.pi / (size * rng.uniform(0.75, 1.5, (many, 1))))).astype(np.float32)
        self.p = rng.uniform(0, 2 * np.pi, many).astype(np.float32)
        self.a = np.float32(np.sqrt(2 / many))

    def __call__(self, p):
        out = np.zeros(len(p), np.float32)
        for k, c in zip(self.k, self.p):
            out += np.sin(p @ k + c)
        return out * self.a


big, folds, small, grain = Waves(0.045), Waves(0.016), Waves(0.005), Waves(0.0011, 30)


def capsule(p, a, b, ra, rb):
    ab = b - a
    h = np.clip((p - a) @ ab / (ab @ ab), 0, 1)
    return np.linalg.norm(p - a - h[:, None] * ab, axis=1) - (ra + (rb - ra) * h)


FINGERS = []
for n in range(5):
    joints = [B[f'{n}{i}'] for i in range(3)]
    way = B[f'{n}2x']
    joints.append(joints[2] + way * (0.0215 if n else 0.0235) * (0.82 if n == 4 else 1))
    FINGERS.append({'j': [j.astype(np.float32) for j in joints], 'palm': [B[f'{n}{i}y'].astype(np.float32) for i in range(3)], 'r': R[n]})


def finger(p, f):
    """Distance to the bones, how far along them, and the angle round them: 0 on the back, half a turn on the palm side."""
    best, along, angle, radius = np.full(len(p), 9.0, np.float32), np.zeros(len(p), np.float32), np.zeros(len(p), np.float32), np.zeros(len(p), np.float32)
    start = 0.0
    lengths = []
    for i in range(3):
        a, b = f['j'][i], f['j'][i + 1]
        ab = b - a
        long = float(np.linalg.norm(ab))
        h = (p - a) @ ab / long ** 2
        c = np.clip(h, 0, 1)
        q = p - a - c[:, None] * ab
        # Not quite round: a little wider than high.
        d = np.linalg.norm(q, axis=1)
        palm = f['palm'][i] - ab * (f['palm'][i] @ ab) / long ** 2
        palm = palm / np.linalg.norm(palm)
        side = np.cross(ab / long, palm)
        r = f['r'][i] + (f['r'][i + 1] - f['r'][i]) * c
        here = d - r < best - 0
        best = np.where(here, d - r, best)
        along = np.where(here, start + np.where(i == 2, h, c) * long, along)
        angle = np.where(here, np.arctan2(q @ side, -(q @ palm)), angle)
        radius = np.where(here, r, radius)
        start += long
        lengths.append(start)
    return best, along, angle, radius, lengths


def stitches(e, s, high=0.00042):
    """A seam at distance e, running along s: a ridge, and thread on both sides of it."""
    dash = 0.5 + 0.5 * np.cos(2 * np.pi * s / 0.0026)
    return high * np.exp(-(e / 0.0007) ** 2) - 0.00030 * np.exp(-((np.abs(e) - 0.0013) / 0.00035) ** 2) + 0.00034 * np.exp(-((np.abs(e) - 0.0024) / 0.00033) ** 2) * step(0.25, 0.6, dash)


BACK = np.array([0, -1, 0], np.float32)
WRIST = np.zeros(3, np.float32)
ARM = -B['arm'].astype(np.float32)  # from the wrist to the elbow


def field(p, fine=False):
    """
    Distance to the glove for many points. With fine also what each place is made of: [cloth, leather, rubber, thread, fluff],
    and the small relief that is only painted.
    """
    p = p.astype(np.float32)
    x, y, z = p.T
    parts, seams = [], np.zeros(len(p), np.float32)
    lift = np.zeros(len(p), np.float32)
    leather, rubber, thread = (np.zeros(len(p), np.float32) for _ in range(3))
    weave_s, weave_t = x.copy(), z.copy()
    dist = np.full(len(p), 9.0, np.float32)
    nearest = np.full(len(p), 9.0, np.float32)
    for n, f in enumerate(FINGERS):
        d, s, a, r, (s1, s2, s3) = finger(p, f)
        arc = np.abs(a)
        own = np.zeros(len(p), np.float32)
        out = step(0.004, 0.016, s) if n else step(0.018, 0.034, s)
        e = (arc - 1.72) * r
        seam = out * step(s3 + 0.004, s3 - 0.004, s)
        own += stitches(e, s) * seam
        palm_side = step(1.70, 1.76, arc)
        own += 0.00022 * palm_side * out
        # Ribs that stretch over the joints, folds on the other side.
        for c, wide in ((s1, 0.0085), (s2, 0.0055)):
            near = step(wide, wide * 0.6, np.abs(s - c))
            own += 0.00046 * np.cos(2 * np.pi * (s - c) / 0.0031) * near * step(1.25, 1.0, arc)
            own -= 0.0010 * np.exp(-((s - c + 0.0012 * np.sin(a * 3)) / 0.0011) ** 2) * step(1.9, 2.3, arc)
            own -= 0.0006 * np.exp(-((s - c - 0.0042) / 0.0010) ** 2) * step(2.0, 2.5, arc)
        # Plates of soft rubber on the back of the first two links.
        for lo, hi, high, half in ((0.34 * s1 + 0.003, s1 - 0.0100, 0.0015, 0.0066), (s1 + 0.0100, s2 - 0.0062, 0.0011, 0.0055)):
            if n == 0 and lo < s1:
                continue
            q = np.hypot(np.maximum(np.abs(s - (lo + hi) / 2) - (hi - lo) / 2 + 0.0022, 0), np.maximum(np.abs(a) * r - half + 0.0022, 0)) - 0.0022
            plate = step(0.0004, -0.0006, q)
            own += high * plate * (1 - 0.35 * np.exp(-((np.abs(s - (lo + hi) / 2) - (hi - lo) / 6) / 0.0006) ** 2))
            rubber = np.maximum(rubber, plate * (d < 0.006))
        d = d - 0.0005 * np.exp(-((s - s1) / 0.006) ** 2)
        mine = d < nearest
        nearest = np.where(mine, d, nearest)
        k = 0.0014 if n else 0.004
        dist = smin(dist, d, k)
        lift = np.where(mine, own, lift)
        leather = np.where(mine, palm_side, leather)
        thread = np.where(mine, seam * np.exp(-((np.abs(e) - 0.0024) / 0.00045) ** 2), thread)
        weave_s, weave_t = np.where(mine, s, weave_s), np.where(mine, a * r, weave_t)
    # The hand itself: four bones side by side, the ball of the thumb and the outer edge.
    roots = [FINGERS[n]['j'][0] for n in range(1, 5)]
    hand = np.full(len(p), 9.0, np.float32)
    for n, root in enumerate(roots):
        begin = np.array([0.008, 0.001, 0.016 - 0.0105 * n], np.float32)
        hand = smin(hand, capsule(p, begin, root - np.array([0.002, -0.0005, 0], np.float32), 0.0155, 0.0128 - 0.0006 * n), 0.011)
    t0, t1 = FINGERS[0]['j'][0], FINGERS[0]['j'][1]
    hand = smin(hand, capsule(p, np.array([0.012, 0.007, 0.016], np.float32), t1, 0.0165, 0.0142), 0.012)
    hand = smin(hand, capsule(p, t1, roots[0] - np.array([0.030, -0.004, 0.0], np.float32), 0.0095, 0.0115), 0.012)
    hand = smin(hand, capsule(p, np.array([0.010, 0.006, -0.020], np.float32), roots[3] + np.array([-0.010, 0.006, 0], np.float32), 0.0150, 0.0110), 0.010)
    hand = smin(hand, capsule(p, roots[0] + np.array([-0.006, 0.0055, 0], np.float32), roots[3] + np.array([-0.006, 0.0055, 0], np.float32), 0.0095, 0.0085), 0.010)
    # Cuff: wider than the sleeve that goes into it.
    u = -(p @ ARM)
    q = p + u[:, None] * ARM
    across = B['thumb'].astype(np.float32) - ARM * (B['thumb'].astype(np.float32) @ ARM)
    across /= np.linalg.norm(across)
    flat = np.cross(across, ARM)
    w, v = q @ across, q @ flat
    far = np.clip(-u, 0, 0.09)
    wide, high = 0.0305 + 0.055 * far, 0.0248 + 0.060 * far
    around = np.hypot(w / wide, v / high)
    cuff = (around - 1) * np.minimum(wide, high)
    end = -u - 0.060
    cuff = np.maximum(cuff, end)
    cuff = np.maximum(cuff, u - 0.004)
    ring = np.arctan2(v, w)
    hand = smin(hand, cuff, 0.016)
    d = smin(dist, hand, 0.0055)
    at_hand = step(0.004, -0.001, hand - dist)
    lift *= 1 - at_hand
    # The back of a hand is bent: the little finger lies lower than the others.
    arch = np.interp(z, [-0.040, -0.023, -0.0015, 0.022, 0.05], [0.0125, 0.0035, -0.001, -0.001, 0.004]).astype(np.float32) * np.clip(x / 0.085, 0, 1)
    y = y - arch
    back = step(-0.001, -0.006, y)
    over = np.zeros(len(p), np.float32)
    # Knuckle guard: one bridge with a dome on each joint.
    bridge = np.full(len(p), 9.0, np.float32)
    for n, root in enumerate(roots):
        dx, dz = x - root[0] + 0.001, z - root[2]
        q = np.hypot(np.maximum(np.abs(dx) - 0.0060, 0), np.maximum(np.abs(dz) - 0.0042, 0)) - 0.0042
        bridge = smin(bridge, q, 0.004)
        over += back * 0.0026 * np.sqrt(np.clip(1 - (dx / 0.0112) ** 2 - (dz / 0.0092) ** 2, 0, 1))
    guard = back * step(0.0003, -0.0008, bridge)
    over += 0.0013 * guard
    # Seams over the back of the hand, and the edge of the leather round the palm.
    in_hand = at_hand * step(-0.004, 0.006, x)
    for n in (0, 2):
        a, b = (roots[n] + roots[n + 1]) / 2, np.array([0.006, 0, 0.010 - 0.018 * (n / 2)])
        zz = b[2] + (a[2] - b[2]) * np.clip((x - b[0]) / (a[0] - b[0]), 0, 1)
        e = z - zz
        over += back * in_hand * stitches(e, x, 0.0003) * step(a[0] - 0.014, a[0] - 0.018, x)
        thread = np.maximum(thread, back * in_hand * np.exp(-((np.abs(e) - 0.0024) / 0.00045) ** 2) * step(a[0] - 0.014, a[0] - 0.018, x))
    palm = step(0.0005, 0.0015, y - 0.0015)
    over += in_hand * (0.0003 * palm + stitches((y - 0.0010) * 1.0, x, 0.0003) * step(-0.02, 0.0, x))
    thread = np.maximum(thread, in_hand * np.exp(-((np.abs(y - 0.0010) - 0.0024) / 0.00045) ** 2))
    leather = np.where(at_hand > 0.5, palm * step(-0.006, 0.002, x), leather)
    rubber = np.maximum(rubber * (1 - at_hand), guard)
    # The strap round the wrist, and the hem.
    on_cuff = step(0.006, -0.002, u) * step(0.002, -0.001, cuff - dist)
    band = step(0.0125, 0.0115, np.abs(u + 0.022))
    over += on_cuff * 0.0013 * band
    tab = band * step(0.0, 0.0006, (ring + 1.9)) * step(0.0, 0.0006, -(ring + 0.9))
    over += on_cuff * 0.0011 * tab
    hem = np.exp(-((u + 0.0565) / 0.0022) ** 2)
    over += on_cuff * 0.0011 * hem
    over -= on_cuff * 0.0010 * np.exp(-((u + 0.0520) / 0.0008) ** 2)
    for c in (-0.0125, -0.0315):
        mark = on_cuff * np.exp(-((u - c) / 0.0004) ** 2) * step(0.3, 0.6, 0.5 + 0.5 * np.cos(ring * 0.029 / 0.0026 * 2 * np.pi))
        over += 0.00025 * mark
        thread = np.maximum(thread, mark)
    leather = np.where(on_cuff > 0.5, 0, leather)
    # Cloth is never smooth: folds where the hand bends, and more of them at the wrist and the thumb.
    soft = (1 - 0.75 * rubber) * (1 - 0.7 * band * on_cuff)
    warped = p + 0.004 * np.stack([big(p), big(p[:, [1, 2, 0]]), big(p[:, [2, 0, 1]])], 1)
    fold = folds(warped * np.array([1.9, 1, 0.8], np.float32))
    bend = np.exp(-(np.linalg.norm(p - np.array([0.004, 0.002, 0.0]), axis=1) / 0.034) ** 2) + 0.8 * np.exp(-(np.linalg.norm(p - t1, axis=1) / 0.022) ** 2)
    over += soft * (0.00022 * big(p) + (0.00016 + 0.00062 * bend) * (1 - np.abs(fold)) - 0.00040 * bend)
    lift = lift + over
    if not fine:
        # The mesh carries what changes the outline; the rest is painted.
        return d - np.where(at_hand > 0.5, over, lift)
    m = np.stack([np.clip(1 - leather - rubber, 0, 1), leather * (1 - rubber), rubber, thread, on_cuff * band], 1)
    weave = np.sin(weave_s * 2 * np.pi / 0.00105) * np.sin(weave_t * 2 * np.pi / 0.00105)
    weave = np.where(((weave_s / 0.00105).astype(int) + (weave_t / 0.00105).astype(int)) % 2 == 0, weave, -weave) * 0.000060
    hide = 0.000030 * np.abs(grain(p)) + 0.000045 * small(p * 1.6)
    # Small drops of silicone on the palm, for a firm hold.
    gx, gz = weave_s / 0.0044, weave_t / 0.0038
    row = np.floor(gz)
    gx = gx + 0.5 * (row % 2)
    drop = np.hypot((gx - np.floor(gx) - 0.5) * 0.0044, (gz - row - 0.5) * 0.0038)
    drops = step(0.00125, 0.00085, drop) * leather * at_hand * step(0.006, 0.012, y) * step(0.016, 0.024, x)
    tiny = m[:, 0] * weave * (1 - m[:, 4]) + m[:, 1] * hide + 0.00035 * drops + m[:, 2] * 0.000015 * grain(p) + m[:, 4] * 0.00012 * grain(p * 0.8)
    return d - lift - tiny, m, drops


def grid(fn, lo, hi, size):
    axes = [np.arange(a, b, size, dtype=np.float32) for a, b in zip(lo, hi)]
    shape = [len(a) for a in axes]
    out = np.empty(shape, np.float32)
    yy, zz = np.meshgrid(axes[1], axes[2], indexing='ij')
    for i, x in enumerate(axes[0]):
        out[i] = fn(np.stack([np.full(yy.size, x, np.float32), yy.ravel(), zz.ravel()], 1)).reshape(yy.shape)
    return out


LO, HI = np.array([-0.080, -0.050, -0.060]), np.array([0.215, 0.060, 0.085])

if MODE == 'shape':
    from skimage.measure import marching_cubes
    size = 0.0011
    v, faces, _, _ = marching_cubes(grid(field, LO, HI, size), 0.0, spacing=(size,) * 3)
    v = v + LO
    # Only the one large piece, and open at the end where the sleeve goes in.
    np.savez(os.path.join(WORK, 'glove-shape.npz'), v=v.astype(np.float32), f=faces.astype(np.int32))
    print('shape', len(v), 'points', v.min(0).round(3), v.max(0).round(3))
else:
    from PIL import Image
    from scipy.ndimage import distance_transform_edt, map_coordinates
    N = 2048
    data = np.load(os.path.join(WORK, 'glove-mesh.npz'))
    v, n, t, tri, tangent, sign = (data[k] for k in ('v', 'n', 'uv', 'tri', 'tangent', 'sign'))
    # Which place on the glove each dot of the picture shows.
    place, normal, tang, hand_ = (np.zeros((N, N, 3), np.float32) for _ in range(4))
    hit = np.zeros((N, N), bool)
    for k in range(len(tri)):
        q = t[k] * N - 0.5
        x0, y0 = np.maximum(np.floor(q.min(0)).astype(int) - 1, 0)
        x1, y1 = np.minimum(np.ceil(q.max(0)).astype(int) + 2, N)
        gx, gy = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1))
        a, b, c = q
        area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(area) < 1e-9:
            continue
        w1 = ((gx - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (gy - a[1])) / area
        w2 = ((b[0] - a[0]) * (gy - a[1]) - (gx - a[0]) * (b[1] - a[1])) / area
        w0 = 1 - w1 - w2
        inside = (w0 > -0.02) & (w1 > -0.02) & (w2 > -0.02)
        if not inside.any():
            continue
        yy, xx, w = gy[inside], gx[inside], np.stack([w0, w1, w2], -1)[inside].astype(np.float32)
        place[yy, xx] = w @ v[tri[k]]
        normal[yy, xx] = w @ n[k]
        tang[yy, xx] = w @ tangent[k]
        hand_[yy, xx, 0] = sign[k][0]
        hit[yy, xx] = True
    p, nn, tt = place[hit], normal[hit], tang[hit]
    nn /= np.maximum(np.linalg.norm(nn, axis=1, keepdims=True), 1e-6)
    tt -= nn * (tt * nn).sum(1, keepdims=True)
    tt /= np.maximum(np.linalg.norm(tt, axis=1, keepdims=True), 1e-6)
    bb = np.cross(nn, tt) * hand_[hit][:, :1]
    chunk = lambda fn, a: np.concatenate([fn(a[i:i + 400000]) for i in range(0, len(a), 400000)])
    # From the coarse mesh to the real surface.
    q = p.copy()
    for _ in range(5):
        q -= nn * np.clip(chunk(lambda a: field(a, True)[0], q), -0.0015, 0.0015)[:, None]
    e = 0.00010
    g = np.stack([chunk(lambda a: field(a + o, True)[0] - field(a - o, True)[0], q) for o in np.eye(3, dtype=np.float32) * e], 1)
    g /= np.linalg.norm(g, axis=1, keepdims=True)
    # Shade in corners: how much room there is above each place.
    size = 0.0016
    room = grid(field, LO, HI, size)
    look = lambda a: map_coordinates(room, ((a - LO) / size).T, order=1, mode='nearest')
    shade = np.ones(len(q), np.float32)
    flat = nn * 0.7 + g * 0.3
    flat /= np.linalg.norm(flat, axis=1, keepdims=True)
    away = rng.normal(size=(14, 3))
    away /= np.linalg.norm(away, axis=1, keepdims=True)
    closed = np.zeros(len(q), np.float32)
    for a in away:
        d = flat + 0.9 * a
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        seen = np.ones(len(q), np.float32)
        for far in (0.002, 0.004, 0.0075, 0.014, 0.024):
            seen = np.minimum(seen, np.clip(0.25 + look(q + flat * 0.0007 + d * far) / (far * 0.75), 0, 1))
        closed += seen
    shade = np.clip(closed / len(away) * 1.12, 0.12, 1)
    _, m, drops = (np.concatenate(a) for a in zip(*(field(q[i:i + 400000], True) for i in range(0, len(q), 400000))))
    # What lies higher than its surroundings is rubbed light, what lies deep keeps dust.
    wide = 0.0014
    high = np.clip(chunk(lambda a: field(a), q + nn * wide) - wide, -0.0006, 0.0006) / 0.0006
    spots, clouds, fine = chunk(small, q), chunk(big, q * 1.6), chunk(grain, q)
    cloth = np.array((0.030, 0.032, 0.031)) * np.exp(0.10 * clouds + 0.10 * fine + 0.05 * spots)[:, None]
    hide = np.array((0.042, 0.031, 0.023)) * np.exp(0.16 * clouds + 0.12 * spots + 0.06 * fine)[:, None]
    gum = np.array((0.014, 0.0145, 0.016)) * np.exp(0.05 * clouds)[:, None]
    fluff = np.array((0.018, 0.0185, 0.019)) * np.exp(0.22 * fine)[:, None]
    colour = m[:, :1] * cloth + m[:, 1:2] * hide + m[:, 2:3] * gum
    colour = colour * (1 - m[:, 4:5]) + fluff * m[:, 4:5]
    colour = colour * (1 - 0.75 * m[:, 3:4]) + np.array((0.115, 0.108, 0.095)) * 0.75 * m[:, 3:4]
    colour = colour * (1 - 0.7 * drops[:, None]) + np.array((0.030, 0.030, 0.031)) * 0.7 * drops[:, None]
    rub = step(0.15, 0.9, high + 0.25 * spots)[:, None] * (0.55 * m[:, :1] + 0.75 * m[:, 1:2] + 0.9 * m[:, 2:3])
    colour = colour * (1 + 0.55 * rub)
    dust = step(-0.1, -0.8, high + 0.2 * clouds)[:, None]
    colour = colour * (1 - 0.35 * dust) + np.array((0.105, 0.095, 0.078)) * 0.06 * dust
    colour *= (0.62 + 0.38 * shade)[:, None]
    rough = m[:, 0] * 0.93 + m[:, 1] * (0.62 + 0.08 * spots) + m[:, 2] * (0.46 + 0.06 * clouds) + 0.05 * fine - 0.10 * rub[:, 0]
    rough = rough * (1 - drops) + 0.38 * drops
    rough = np.clip(rough * (1 - m[:, 4]) + 0.97 * m[:, 4], 0.3, 1)
    relief = np.stack([(g * tt).sum(1), (g * bb).sum(1), (g * nn).sum(1)], 1)
    srgb = np.where(colour <= 0.0031308, colour * 12.92, 1.055 * np.clip(colour, 1e-6, 1) ** (1 / 2.4) - 0.055)
    near = distance_transform_edt(~hit, return_distances=False, return_indices=True)
    for name, a, empty in (('colour', srgb, 0), ('relief', relief * 0.5 + 0.5, 0), ('orm', np.stack([shade, rough, np.zeros_like(rough)], 1), 0)):
        img = np.zeros((N, N, 3), np.float32)
        img[hit] = a
        # The colour goes on beyond every piece, so that no edge shows from far away.
        img = img[near[0], near[1]]
        Image.fromarray((np.clip(img[::-1], 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(WORK, f'glove-{name}.png'))
    print('painted', hit.mean().round(3), 'of the picture used')
