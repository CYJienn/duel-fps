"""Shapes the stones and tiles that the outdoor maps need, as heights in metres, and colours them by what wears them. No photograph is used.

    python tools/bake/patterns.py        writes assets-src/textures/own_*/{Diffuse,nor_gl,arm}.jpg

Every picture repeats without a seam. Needs numpy, scipy and Pillow. Everything is worked out twice as large as it is saved.
"""
import os

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'assets-src', 'textures')
N = 2048
SAVED = 1024
rng = np.random.default_rng(11)
ys, xs = np.mgrid[0:N, 0:N] / N


def noise(low, high, power=1.0):
    """Soft random hills between two sizes, counted in waves per picture. Mean 0, spread 1."""
    f = np.fft.fft2(rng.standard_normal((N, N)))
    r = np.hypot(np.fft.fftfreq(N)[:, None] * N, np.fft.fftfreq(N)[None] * N)
    f *= ((r >= low) & (r <= high)) / np.maximum(r, 1) ** power
    out = np.fft.ifft2(f).real
    return out / out.std()


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def soft(a, dots):
    return gaussian_filter(a, dots, mode='wrap')


def stones(rows, across, metres, gap, wander, jitter, lean=0.0):
    """Rows of stones that differ in width and height. Returns the distance to the joint in metres, a number for each stone, and where in the stone each dot is."""
    # Large bends move whole edges, small ones break them.
    wx = (noise(2, 14) * wander + noise(14, 70, 1.3) * wander * 0.45 + noise(70, 420, 1.1) * wander * 0.16) / metres
    wy = (noise(2, 14) * wander + noise(14, 70, 1.3) * wander * 0.45 + noise(70, 420, 1.1) * wander * 0.16) / metres
    edges = np.concatenate([[0], (np.arange(1, rows) + rng.uniform(-jitter, jitter, rows - 1)) / rows, [1]])
    y = (ys + wy) % 1
    row = np.clip(np.searchsorted(edges, y.ravel(), 'right').reshape(N, N) - 1, 0, rows - 1)
    dy = np.minimum(y - edges[row], edges[row + 1] - y)
    dist, who = np.zeros((N, N)), np.zeros((N, N), int)
    inx, iny = np.zeros((N, N)), np.zeros((N, N))
    for r in range(rows):
        n = across + int(rng.integers(-1, 2)) if across > 3 else across
        cuts = (np.arange(n) + rng.uniform(-jitter, jitter, n)) / n + rng.uniform(0, 1)
        cuts = np.sort(cuts % 1)
        slope = rng.normal(0, lean, n + 1)
        here = row == r
        iny[here] = (y[here] - edges[r]) / (edges[r + 1] - edges[r]) - 0.5
        x = (xs[here] + wx[here]) % 1
        # The upright joints lean a little to one side.
        k = np.searchsorted(cuts, x, 'right') - 1
        x = (x + slope[k] * iny[here]) % 1
        k = np.searchsorted(cuts, x, 'right') - 1
        left = np.where(k < 0, cuts[-1] - 1, cuts[k])
        right = np.where(k + 1 < n, cuts[(k + 1) % n], cuts[0] + 1)
        right = np.where(k < 0, cuts[0], right)
        a, b = np.minimum(x - left, right - x) * metres, dy[here] * metres
        inx[here] = (x - left) / (right - left) - 0.5
        c = 0.022
        dist[here] = np.where((a < c) & (b < c), c - np.hypot(c - a, c - b), np.minimum(a, b))
        who[here] = r * (across + 2) + k % n
    return dist - gap / 2, who, inx, iny


def save(name, colour, height, metres, rough, strength):
    """height is in metres. colour is linear light."""
    folder = os.path.join(OUT, name)
    os.makedirs(folder, exist_ok=True)
    dot = metres / N
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * dot) * strength
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / (2 * dot) * strength
    n = np.stack([-dx, dy, np.ones_like(dx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    # How far a place lies below what surrounds it, near and far: that much less of the sky reaches it.
    shade = np.ones((N, N))
    for size, much in ((0.004, 70), (0.012, 34), (0.035, 15)):
        shade *= np.clip(1 - np.maximum(soft(height, size / dot) - height, 0) * much, 0.35, 1)
    colour = np.clip(colour * (0.42 + 0.58 * shade[..., None]), 0, 1)

    def put(f, a):
        k = N // SAVED
        a = a.reshape(SAVED, k, SAVED, k, -1).mean((1, 3))
        if f == 'Diffuse.jpg':
            a = np.where(a <= 0.0031308, a * 12.92, 1.055 * np.maximum(a, 1e-6) ** (1 / 2.4) - 0.055)
        elif f == 'nor_gl.jpg':
            a = a / np.linalg.norm(a, axis=-1, keepdims=True) * 0.5 + 0.5
        Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(folder, f), quality=93)
    put('Diffuse.jpg', colour)
    put('nor_gl.jpg', n)
    put('arm.jpg', np.stack([shade, np.clip(rough, 0, 1), np.zeros_like(shade)], -1))
    print(name, 'average colour', colour.mean((0, 1)).round(3))


def masonry(name, metres, rows, across, gap, wander, jitter, base, joint, *, hues=0.06, spread=0.2, deep=0.012, dome=0.004, rough_face=0.0016, chips=0.35, worn=0.0, moss=0.0, lean=0.0, strength=1.0):
    """
    deep is how far the joint lies behind the stone, dome how round its back is, chips how much of its edges is broken off,
    worn how far shoes have polished it, and moss how green the joints are.
    """
    d, who, inx, iny = stones(rows, across, metres, gap, wander, jitter, lean)
    many = who.max() + 1
    per = lambda s=1.0: rng.normal(0, s, many)[who]
    tone, warm, lift, tiltx, tilty = per(), per(), rng.uniform(0, 1, many)[who], per(), per()
    grain, pits, lumps, big, veins = noise(300, 1000, 0.3), noise(50, 420, 0.7), noise(10, 80, 1.1), noise(1, 5), noise(4, 60, 1.2)
    # Broken edges: here and there the stone is gone two centimetres further in.
    broken = step(0.55, 1.7, noise(8, 60, 0.9) + 0.35 * noise(60, 300, 0.8)) * chips * 0.030
    d = d - broken * step(0.05, 0.0, d)
    inside = step(-0.002, 0.007, d)
    shoulder = 1 - np.exp(-np.maximum(d, 0) / 0.011)
    face = deep * (0.72 + 0.28 * lift) * shoulder + dome * step(0, 0.055, d) + 0.0022 * (tiltx * inx + tilty * iny)
    face += rough_face * (0.55 * lumps + 0.30 * pits - 0.55 * np.maximum(pits - 1.4, 0)) * (1 - 0.7 * worn) + 0.00016 * grain
    sand = 0.0011 * noise(40, 300, 0.6) + 0.00035 * grain + 0.0016 * step(0.3, 1.6, noise(30, 140, 0.5))
    height = np.where(inside > 0, face * inside + sand * (1 - inside), sand)
    stone = np.array(base) * np.exp(spread * tone + 0.055 * lumps + 0.050 * pits + 0.035 * grain + 0.06 * big)[..., None]
    stone = stone * (1 + np.stack([warm, 0.15 * warm, -warm], -1) * hues)
    # Veins of iron, grey weather on top, and light fresh breaks.
    iron = step(0.9, 2.2, veins + 0.5 * per())[..., None]
    stone = stone * (1 - iron * np.array((0.02, 0.16, 0.30)))
    weather = step(0.2, 1.8, noise(3, 30, 1.0) + 0.5 * per())[..., None]
    stone = stone * (1 - 0.34 * weather) + 0.02 * weather
    edge = step(0.030, 0.004, d)[..., None] * inside[..., None]
    stone = stone * (1 + 0.20 * edge * step(0, 1.5, lumps)[..., None]) * (1 - 0.28 * np.maximum(pits - 1.3, 0).clip(0, 1)[..., None])
    dirt = np.array(joint) * np.exp(0.20 * noise(40, 300, 0.6) + 0.10 * grain)[..., None]
    if moss:
        green = step(0.1, 1.5, noise(2, 22, 0.9))[..., None] * moss
        dirt = dirt * (1 - green) + np.array((0.045, 0.070, 0.022)) * np.exp(0.3 * grain)[..., None] * green
        spots = (step(1.3, 2.2, noise(20, 160, 0.8)) * step(0, 1.2, noise(2, 9)))[..., None] * moss * 0.55
        stone = stone * (1 - spots) + np.array((0.115, 0.125, 0.060)) * spots
    m = inside[..., None]
    rough = 0.94 - (0.10 + 0.34 * worn) * inside * step(0.0, 0.04, d) - 0.03 * pits
    save(name, stone * m + dirt * (1 - m), height, metres, rough, strength)


# Small stones for streets, large slabs for squares, rough blocks for garden walls and the feet of houses.
masonry('own_setts', 2.0, 15, 10, 0.010, 0.0042, 0.16, (0.215, 0.196, 0.172), (0.062, 0.053, 0.042), hues=0.055, spread=0.20, deep=0.011, dome=0.007, rough_face=0.0015, chips=0.30, worn=0.55, moss=0.55, lean=0.010, strength=0.95)
masonry('own_slabs', 3.2, 5, 4, 0.008, 0.0036, 0.14, (0.300, 0.268, 0.222), (0.082, 0.070, 0.054), hues=0.040, spread=0.13, deep=0.007, dome=0.0, rough_face=0.0015, chips=0.55, worn=0.45, moss=0.45, lean=0.004, strength=0.85)
masonry('own_blocks', 2.4, 9, 6, 0.012, 0.0100, 0.24, (0.330, 0.276, 0.205), (0.235, 0.200, 0.150), hues=0.070, spread=0.20, deep=0.013, dome=0.006, rough_face=0.0042, chips=0.60, worn=0.0, moss=0.30, lean=0.010, strength=1.0)

# Curved clay tiles: columns of half pipes, and each row lies on the one below. No two lie quite straight.
metres, cols, rows = 1.2, 6, 4
slip = rng.normal(0, 1, (rows, cols))
v0 = ys * rows
row = v0.astype(int) % rows
shift = slip[row, (xs * cols).astype(int) % cols] * 0.035
u, v = (xs * cols + 0.03 * slip[row, 0]) % 1, (v0 + shift) % 1
col = (xs * cols + 0.03 * slip[row, 0]).astype(int) % cols
pick = lambda: rng.normal(0, 1, (rows, cols))[row, col]
tone, warm, old = pick(), pick(), pick()
arch = np.sqrt(np.clip(1 - ((u - 0.5) / 0.36) ** 2, 0, 1)) * 0.062
trough = 0.018 * ((np.abs(u - 0.5) - 0.36) / 0.14).clip(0, 1) ** 2
grain = noise(200, 900, 0.3)
height = np.maximum(arch, trough) + 0.022 * v + 0.0008 * noise(20, 300, 0.8) + 0.00025 * grain
lip = step(0.93, 0.985, v)
colour = np.array((0.385, 0.150, 0.074)) * np.exp(0.30 * tone + 0.12 * noise(3, 40) + 0.06 * grain)[..., None] * (1 + np.stack([0 * warm, warm, warm], -1) * 0.14)
# Lichen and soot, more of it on some tiles than on others.
pale = step(1.0, 2.6, noise(14, 160, 0.8) + 0.55 * old)[..., None]
colour = colour * (1 - 0.45 * pale) + np.array((0.27, 0.225, 0.14)) * 0.45 * pale
soot = step(0.1, 1.9, noise(3, 30, 1.0) - 0.4 * old)[..., None]
colour = colour * (1 - 0.45 * soot)
colour = colour * (1 - 0.62 * (arch <= 0.002))[..., None] * (1 - 0.35 * lip)[..., None]
save('own_tiles', colour, height, metres, 0.88 + 0.04 * noise(3, 40), 0.8)
