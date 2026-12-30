"""Draws the stone and tile pictures that the outdoor maps need. All of it is our own work: no photograph is used.

    python tools/bake/patterns.py        writes assets-src/textures/own_*/{Diffuse,nor_gl,arm}.jpg

Every picture repeats without a seam. Needs numpy and Pillow.
"""
import os

import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'assets-src', 'textures')
N = 1024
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


def stones(rows, across, metres, gap, wander, jitter):
    """Rows of stones that differ in width. Returns the distance to the joint in metres and a number for each stone."""
    wx, wy = noise(2, 14) * wander / metres, noise(2, 14) * wander / metres
    edges = np.concatenate([[0], (np.arange(1, rows) + rng.uniform(-jitter, jitter, rows - 1)) / rows, [1]])
    y = (ys + wy) % 1
    row = np.clip(np.searchsorted(edges, y.ravel(), 'right').reshape(N, N) - 1, 0, rows - 1)
    dy = np.minimum(y - edges[row], edges[row + 1] - y)
    dist, who = np.zeros((N, N)), np.zeros((N, N), int)
    for r in range(rows):
        cuts = (np.arange(across) + rng.uniform(-jitter, jitter, across)) / across + rng.uniform(0, 1)
        cuts = np.sort(cuts % 1)
        here = row == r
        x = (xs[here] + wx[here]) % 1
        k = np.searchsorted(cuts, x, 'right') - 1
        left = cuts[k] - (k < 0)
        right = np.where(k + 1 < across, cuts[(k + 1) % across], cuts[0] + 1)
        right = np.where(k < 0, cuts[0], right)
        a, b = np.minimum(x - left, right - x) * metres, dy[here] * metres
        # Round corners.
        c = 0.02
        dist[here] = np.where((a < c) & (b < c), c - np.hypot(c - a, c - b), np.minimum(a, b))
        who[here] = r * across + k % across
    return dist - gap / 2, who


def save(name, colour, height, metres, rough, strength):
    """height is in metres. colour is linear light."""
    folder = os.path.join(OUT, name)
    os.makedirs(folder, exist_ok=True)
    dot = metres / N
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * dot) * strength
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / (2 * dot) * strength
    n = np.stack([-dx, dy, np.ones_like(dx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    # How far a place lies below what surrounds it.
    f = np.fft.fft2(height)
    r = np.hypot(np.fft.fftfreq(N)[:, None] * N, np.fft.fftfreq(N)[None] * N)
    around = np.fft.ifft2(f * np.exp(-(r / 26) ** 2)).real
    shade = np.clip(1 - np.maximum(around - height, 0) * 60, 0.25, 1)
    colour = np.clip(colour * (0.55 + 0.45 * shade[..., None]), 0, 1)
    srgb = np.where(colour <= 0.0031308, colour * 12.92, 1.055 * colour ** (1 / 2.4) - 0.055)
    put = lambda f, a: Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(folder, f), quality=93)
    put('Diffuse.jpg', srgb)
    put('nor_gl.jpg', n * 0.5 + 0.5)
    put('arm.jpg', np.stack([shade, np.clip(rough, 0, 1), np.zeros_like(shade)], -1))
    print(name, 'average colour', colour.mean((0, 1)).round(3))


def masonry(name, metres, rows, across, gap, wander, jitter, base, joint, spread, dome, relief):
    d, who = stones(rows, across, metres, gap, wander, jitter)
    many = who.max() + 1
    tone, warm, lift = rng.normal(0, 1, many)[who], rng.normal(0, 1, many)[who], rng.uniform(0, 1, many)[who]
    inside = step(0, 0.012, d)
    fine, spots, big = noise(60, 400, 0.6), noise(12, 90, 1.0), noise(1, 5)
    height = inside * (0.012 + 0.006 * lift + dome * step(0, 0.06, d)) + inside * (0.0007 * fine + 0.0016 * spots) + (1 - inside) * 0.001 * fine
    stone = np.array(base) * (np.exp(spread * tone + 0.09 * spots + 0.07 * fine + 0.07 * big))[..., None] * (1 + np.stack([warm, 0 * warm, -warm], -1) * 0.045)
    dirt = np.array(joint) * np.exp(0.16 * fine)[..., None]
    save(name, stone * inside[..., None] + dirt * (1 - inside[..., None]), height * relief, metres, 0.93 - 0.17 * inside - 0.05 * spots * inside, 1.0)


# Small stones for streets, large slabs for squares, rough blocks for garden walls and the feet of houses.
masonry('own_setts', 2.0, 15, 10, 0.011, 0.0022, 0.13, (0.225, 0.200, 0.172), (0.070, 0.058, 0.046), 0.17, 0.005, 0.85)
masonry('own_slabs', 3.2, 5, 4, 0.009, 0.0012, 0.10, (0.330, 0.290, 0.235), (0.095, 0.080, 0.062), 0.10, 0.0, 0.55)
masonry('own_blocks', 2.4, 9, 6, 0.014, 0.0060, 0.17, (0.350, 0.285, 0.205), (0.200, 0.165, 0.122), 0.15, 0.008, 1.1)

# Curved clay tiles: columns of half pipes, and each row lies on the one below.
metres, cols, rows = 1.2, 6, 4
u, v = xs * cols % 1, ys * rows % 1
col, row = (xs * cols).astype(int), (ys * rows).astype(int)
tone = rng.normal(0, 1, (rows, cols))[row, col]
warm = rng.normal(0, 1, (rows, cols))[row, col]
arch = np.sqrt(np.clip(1 - ((u - 0.5) / 0.36) ** 2, 0, 1)) * 0.062
trough = 0.018 * ((np.abs(u - 0.5) - 0.36) / 0.14).clip(0, 1) ** 2
height = np.maximum(arch, trough) + 0.022 * v + 0.0006 * noise(60, 400, 0.6)
lip = step(0.93, 0.985, v)
colour = np.array((0.420, 0.165, 0.078)) * np.exp(0.20 * tone + 0.10 * noise(3, 40) + 0.07 * noise(60, 400, 0.6))[..., None] * (1 + np.stack([0 * warm, warm, warm], -1) * 0.12)
colour = colour * (1 - 0.55 * (arch <= 0.002))[..., None] * (1 - 0.35 * lip)[..., None]
save('own_tiles', colour, height, metres, 0.86 + 0.05 * noise(3, 40), 0.8)
