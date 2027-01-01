"""Draws the traces of use that the game lays over every wall and floor: one picture that repeats without a seam.

    python tools/bake/wear.py <work folder>        writes public/assets/wear.webp, and a look at each part into the work folder

Red: stains with a darker edge, as dried water leaves them. Also the hollows where water stands.
Green: scuffs, scratches and the curves of wheels. Blue: cracks and chips.
All of it is our own work. Needs numpy, scipy and Pillow.
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree

N = 1024
rng = np.random.default_rng(26)
freq = np.hypot(np.fft.fftfreq(N)[:, None] * N, np.fft.fftfreq(N)[None] * N)


def noise(low, high, power=1.0):
    """Soft random hills between two sizes, counted in waves per picture. Mean 0, spread 1."""
    f = np.fft.fft2(rng.standard_normal((N, N))) * ((freq >= low) & (freq <= high)) / np.maximum(freq, 1) ** power
    out = np.fft.ifft2(f).real
    return out / out.std()


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def bend(img, metres):
    """Moves every dot a little, so that nothing stays a straight line or a clean curve."""
    y, x = np.mgrid[0:N, 0:N].astype(float)
    return map_coordinates(img, [y + noise(3, 40, 1.4) * metres, x + noise(3, 40, 1.4) * metres], order=1, mode='wrap')


def stains():
    height = noise(2, 260, 1.55)
    out = 0.5 + 0.16 * height
    # Each level where water stood for a while left a thin dark line.
    for level in (-0.55, 0.35, 1.05):
        d = np.abs(height - level - 0.10 * noise(20, 200, 1.0))
        out -= 0.16 * np.exp(-(d / 0.035) ** 2) * step(-0.4, 0.8, noise(1, 6))
    return np.clip(out, 0, 1)


def repeated(draw):
    """Draws on a picture nine times as large and folds it back, so that lines go on at the other side."""
    big = Image.new('L', (3 * N, 3 * N), 0)
    draw(ImageDraw.Draw(big))
    a = np.asarray(big, float).reshape(3, N, 3, N) / 255
    return a.max((0, 2))


def scuffs():
    def scratches(d):
        for _ in range(520):
            x, y = rng.uniform(N, 2 * N, 2)
            long, way = rng.exponential(70) + 8, rng.uniform(0, np.pi)
            bow = rng.normal(0, 0.10)
            pts = [(x + np.cos(way + bow * t) * long * t, y + np.sin(way + bow * t) * long * t) for t in np.linspace(0, 1, 9)]
            d.line(pts, fill=int(rng.uniform(60, 230)), width=int(rng.choice((1, 1, 1, 2, 3))))

    def wheels(d):
        for _ in range(9):
            cx, cy, r = rng.uniform(0.6 * N, 2.4 * N), rng.uniform(0.6 * N, 2.4 * N), rng.uniform(260, 900)
            a = rng.uniform(0, 360)
            for side in (0, 46):
                box = [cx - r - side, cy - r - side, cx + r + side, cy + r + side]
                d.arc(box, a, a + rng.uniform(25, 80), fill=int(rng.uniform(90, 190)), width=int(rng.uniform(11, 17)))

    thin = gaussian_filter(repeated(scratches), 0.6, mode='wrap')
    wide = gaussian_filter(repeated(wheels), 2.2, mode='wrap') * step(-0.9, 1.2, noise(30, 300, 0.7)) * step(-1.0, 0.6, noise(3, 14))
    dust = step(0.4, 2.6, noise(30, 420, 0.5) + 0.7 * noise(2, 10))
    return np.clip(0.75 * thin + 0.85 * wide + 0.55 * dust, 0, 1)


def cracks():
    pts = rng.uniform(0, N, (26, 2))
    tiled = np.concatenate([pts + (dx * N, dy * N) for dx in (-1, 0, 1) for dy in (-1, 0, 1)])
    y, x = np.mgrid[0:N, 0:N].astype(float)
    # The edge between two cells of a net, with a walk that wanders.
    wx, wy = x + 16 * noise(2, 18, 1.2) + 3.2 * noise(18, 160, 0.9), y + 16 * noise(2, 18, 1.2) + 3.2 * noise(18, 160, 0.9)
    d, _ = cKDTree(tiled).query(np.stack([wx, wy], -1), k=2)
    edge = d[..., 1] - d[..., 0]
    wide = 1.1 + 0.9 * noise(3, 30)
    net = np.exp(-(edge / np.maximum(wide, 0.35)) ** 2) * step(-0.2, 0.7, noise(1, 5))
    # Chips and small holes, more of them along the cracks.
    near = gaussian_filter(net, 9, mode='wrap')
    pits = step(2.55, 3.1, noise(40, 260, 0.35) + 5.0 * near)
    chips = step(2.1, 2.35, noise(12, 120, 0.9) + 3.4 * near)
    return np.clip(np.maximum.reduce([net, 0.8 * pits, 0.65 * chips]), 0, 1)


def main(work):
    parts = [stains(), bend(scuffs(), 1.3), cracks()]
    rgb = (np.stack(parts, -1) * 255 + 0.5).astype(np.uint8)
    os.makedirs(work, exist_ok=True)
    for name, a in zip(('stains', 'scuffs', 'cracks'), parts):
        Image.fromarray((a * 255).astype(np.uint8)).save(os.path.join(work, f'wear-{name}.png'))
    out = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'assets', 'wear.webp')
    Image.fromarray(rgb).save(out, quality=72, method=6)
    print(out, os.path.getsize(out) // 1000, 'KB', [round(float(a.mean()), 3) for a in parts])


if __name__ == '__main__':
    main(sys.argv[1])
