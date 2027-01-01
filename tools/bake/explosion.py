"""The fireball of the grenades and of the bomb: burning gas in a real simulation, filmed into one picture.

    pip install numba numpy pillow
    python tools/bake/explosion.py <work folder> [cells] -> public/assets/blast.webp

Gas is pushed along, swirls, rises when it is hot, spreads while it burns and cannot go through the floor. That is solved
step by step on a grid, and then the grid is looked at from the side. The picture has 8 x 8 moments, later ones farther
apart. Red is the glow of the fire, green the light on the smoke, alpha how much it covers. The colours are chosen in the
game, so the smoke takes the light of the place where it goes off.
Our own work from the first to the last step: nothing here comes from a photograph or from anybody else.
"""
import math
import os
import sys

import numpy as np
from numba import njit, prange
from PIL import Image

OUT, N = os.path.abspath(sys.argv[1]), int(sys.argv[2]) if len(sys.argv) > 2 else 96
SHEET = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'assets', 'blast.webp')
os.makedirs(OUT, exist_ok=True)
# The room in metres, how long is filmed, and the size of one moment.
W, LONG, SIDE, MOMENTS = 6.2, 2.7, 192, 64
h = W / N
F = np.float32
rng = np.random.default_rng(11)


@njit(fastmath=True, inline='always')
def at(a, x, y, z):
    n = a.shape[0]
    x, y, z = min(max(x, 0.0), n - 1.001), min(max(y, 0.0), n - 1.001), min(max(z, 0.0), n - 1.001)
    i, j, k = int(x), int(y), int(z)
    fx, fy, fz = x - i, y - j, z - k
    c00 = a[i, j, k] * (1 - fx) + a[i + 1, j, k] * fx
    c10 = a[i, j + 1, k] * (1 - fx) + a[i + 1, j + 1, k] * fx
    c01 = a[i, j, k + 1] * (1 - fx) + a[i + 1, j, k + 1] * fx
    c11 = a[i, j + 1, k + 1] * (1 - fx) + a[i + 1, j + 1, k + 1] * fx
    return (c00 * (1 - fy) + c10 * fy) * (1 - fz) + (c01 * (1 - fy) + c11 * fy) * fz


@njit(parallel=True, fastmath=True)
def carry(a, u, v, w, s, out):
    """Where did the gas in this cell come from? s: seconds in cells per metre. With one step back and forth to keep it sharp."""
    n = a.shape[0]
    for i in prange(n):
        for j in range(n):
            for k in range(n):
                x, y, z = i - 0.5 * s * u[i, j, k], j - 0.5 * s * v[i, j, k], k - 0.5 * s * w[i, j, k]
                mu, mv, mw = at(u, x, y, z), at(v, x, y, z), at(w, x, y, z)
                px, py, pz = i - s * mu, j - s * mv, k - s * mw
                got = at(a, px, py, pz)
                # Forward again: what is missing was lost by the smoothing.
                qx, qy, qz = i + s * mu, j + s * mv, k + s * mw
                ahead = at(a, qx, qy, qz)
                back = 0.5 * (got + ahead)
                sharp = got + 0.42 * (a[i, j, k] - back)
                # Never more than the cells it came from.
                b0, b1, b2 = int(min(max(px, 0), n - 2)), int(min(max(py, 0), n - 2)), int(min(max(pz, 0), n - 2))
                lo, hi = a[b0, b1, b2], a[b0, b1, b2]
                for di in range(2):
                    for dj in range(2):
                        for dk in range(2):
                            c = a[b0 + di, b1 + dj, b2 + dk]
                            lo, hi = min(lo, c), max(hi, c)
                out[i, j, k] = min(max(sharp, lo), hi)


@njit(parallel=True, fastmath=True)
def swirl(u, v, w, eps, dt):
    """Gives small eddies back what the grid takes from them."""
    n = u.shape[0]
    cx, cy, cz, m = np.zeros_like(u), np.zeros_like(u), np.zeros_like(u), np.zeros_like(u)
    for i in prange(1, n - 1):
        for j in range(1, n - 1):
            for k in range(1, n - 1):
                cx[i, j, k] = 0.5 * (w[i, j + 1, k] - w[i, j - 1, k] - v[i, j, k + 1] + v[i, j, k - 1])
                cy[i, j, k] = 0.5 * (u[i, j, k + 1] - u[i, j, k - 1] - w[i + 1, j, k] + w[i - 1, j, k])
                cz[i, j, k] = 0.5 * (v[i + 1, j, k] - v[i - 1, j, k] - u[i, j + 1, k] + u[i, j - 1, k])
                m[i, j, k] = math.sqrt(cx[i, j, k] ** 2 + cy[i, j, k] ** 2 + cz[i, j, k] ** 2)
    for i in prange(2, n - 2):
        for j in range(2, n - 2):
            for k in range(2, n - 2):
                gx, gy, gz = m[i + 1, j, k] - m[i - 1, j, k], m[i, j + 1, k] - m[i, j - 1, k], m[i, j, k + 1] - m[i, j, k - 1]
                size = math.sqrt(gx * gx + gy * gy + gz * gz) + 1e-5
                gx, gy, gz = gx / size, gy / size, gz / size
                f = eps * dt
                u[i, j, k] += f * (gy * cz[i, j, k] - gz * cy[i, j, k])
                v[i, j, k] += f * (gz * cx[i, j, k] - gx * cz[i, j, k])
                w[i, j, k] += f * (gx * cy[i, j, k] - gy * cx[i, j, k])


@njit(parallel=True, fastmath=True)
def press(u, v, w, p, grow, h, rounds):
    """No gas gets lost or squeezed: it goes where there is room. Only burning makes more of it. Open at the sides, closed at the floor."""
    n = u.shape[0]
    d = np.zeros_like(u)
    for i in prange(1, n - 1):
        for j in range(1, n - 1):
            for k in range(n - 1):
                below = w[i, j, k - 1] if k > 0 else -w[i, j, 0]
                d[i, j, k] = 0.5 * h * (u[i + 1, j, k] - u[i - 1, j, k] + v[i, j + 1, k] - v[i, j - 1, k] + w[i, j, k + 1] - below) - h * h * grow[i, j, k]
    for r in range(rounds):
        for colour in range(2):
            for i in prange(1, n - 1):
                for j in range(1, n - 1):
                    for k in range((i + j + colour) % 2, n - 1, 2):
                        below = p[i, j, k - 1] if k > 0 else p[i, j, k]
                        new = (p[i + 1, j, k] + p[i - 1, j, k] + p[i, j + 1, k] + p[i, j - 1, k] + p[i, j, k + 1] + below - d[i, j, k]) / 6
                        p[i, j, k] += 1.75 * (new - p[i, j, k])
    for i in prange(1, n - 1):
        for j in range(1, n - 1):
            for k in range(n - 1):
                below = p[i, j, k - 1] if k > 0 else p[i, j, k]
                u[i, j, k] -= 0.5 * (p[i + 1, j, k] - p[i - 1, j, k]) / h
                v[i, j, k] -= 0.5 * (p[i, j + 1, k] - p[i, j - 1, k]) / h
                w[i, j, k] -= 0.5 * (p[i, j, k + 1] - below) / h
            w[i, j, 0] = max(0.0, w[i, j, 0]) * 0.3
            u[i, j, 0] *= 0.9
            v[i, j, 0] *= 0.9


def clouds(scale, seed):
    """Soft noise from -1 to 1 on the grid."""
    g = np.random.default_rng(seed)
    out, weight = np.zeros((N, N, N), F), 1.0
    x = np.arange(N, dtype=F) * h
    for octave in range(4):
        size = scale / 2 ** octave
        cells = int(W / size) + 3
        grid = g.uniform(-1, 1, (cells, cells, cells)).astype(F)
        t = x / size
        i = t.astype(int)
        f = t - i
        f = f * f * (3 - 2 * f)

        def mix(a, axis):
            lo, hi = np.take(a, i, axis), np.take(a, i + 1, axis)
            shape = [1, 1, 1]
            shape[axis] = N
            return lo + (hi - lo) * f.reshape(shape)

        out += weight * mix(mix(mix(grid, 0), 1), 2)
        weight *= 0.55
    return (out / np.abs(out).max()).astype(F)


# ---- The start: a small, very hot and very uneven ball of burning gas close to the floor, and the dust it blows off it.
X, Y, Z = np.meshgrid(*[(np.arange(N, dtype=F) + 0.5) * h] * 3, indexing='ij')
X -= W / 2
Y -= W / 2
rough = clouds(0.5, 1)
r = np.sqrt(X ** 2 + Y ** 2 + (Z - 0.28) ** 2) + 1e-4
# Tongues: in some directions much more flies away than in others.
way = np.zeros((N, N, N), F)
for _ in range(26):
    a, up = rng.uniform(0, 2 * math.pi), rng.uniform(-0.05, 1) ** 1.0
    d = np.array([math.cos(a) * math.sqrt(1 - min(1, abs(up)) ** 2), math.sin(a) * math.sqrt(1 - min(1, abs(up)) ** 2), up])
    way = np.maximum(way, np.exp(((X * d[0] + Y * d[1] + (Z - 0.28) * d[2]) / r - 1) * rng.uniform(16, 60)) * rng.uniform(0.35, 1))
ball = np.clip((0.46 + 0.5 * way + 0.3 * rough - r) / 0.1, 0, 1).astype(F)
u, v, w = [np.zeros((N, N, N), F) for _ in range(3)]
fine = clouds(0.22, 9)
fuel, hot, smoke, p = ball * np.clip(0.85 + 0.8 * fine, 0.1, 1.6), ball * np.clip(0.9 + 0.5 * fine, 0.2, 1.4), ball * np.clip(0.9 - 0.9 * fine, 0, 2), np.zeros((N, N, N), F)
speed = (13 + 34 * way + 12 * rough + 14 * fine) * ball
u += speed * X / r
v += speed * Y / r
w += speed * (Z - 0.28) / r
dust = np.zeros((N, N, N), F)
ring = np.sqrt(X ** 2 + Y ** 2)
floor = clouds(0.35, 4)
# Small eddies that the grid alone would not make.
stir = [clouds(0.24, 20 + i) for i in range(3)]


def step(dt, t):
    global u, v, w, fuel, hot, smoke, dust
    burn = np.minimum(fuel, dt * (2.2 + 6.5 * hot) * (fuel > 0.004))
    fuel -= burn
    hot = np.clip(hot + burn * 2.3, 0, 1.6)
    smoke += burn * 1.6
    # The blast wave runs over the floor and lifts what lies on it.
    front = 1.0 + 15 * t if t < 0.16 else 0
    if front:
        lift = np.exp(-((ring - front) / 0.35) ** 2) * (Z < 0.22) * np.clip(0.5 + floor, 0, 1) * math.exp(-t * 9)
        dust += lift * dt * 34
        w += lift * dt * 170
        u += lift * dt * 260 * X / (ring + 0.1)
        v += lift * dt * 260 * Y / (ring + 0.1)
    w += dt * (11.0 * hot + 0.55 * np.minimum(smoke, 1) - 1.3 * dust)
    stirred = np.minimum(1, hot + 0.5 * smoke) * dt * 95 * math.exp(-t * 2.6)
    cut = int(t * 97) % N
    for a, by in zip((u, v, w), stir):
        a += stirred * np.roll(by, cut, 2)
    swirl(u, v, w, 17.0, dt)
    grow = burn / dt * 3.4
    press(u, v, w, p, grow.astype(F), h, 26)
    # Air slows it down. What is fast loses more.
    drag = 1 / (1 + dt * (0.8 + 0.07 * np.sqrt(u * u + v * v + w * w)))
    u, v, w = (u * drag).astype(F), (v * drag).astype(F), (w * drag).astype(F)
    s = dt / h
    moved = [np.empty_like(u) for _ in range(7)]
    for a, out in zip((u, v, w, fuel, hot, smoke, dust), moved):
        carry(a.astype(F), u, v, w, s, out)
    u, v, w, fuel, hot, smoke, dust = moved
    # It cools: by glowing when it is very hot, and slowly afterwards.
    hot = np.maximum(0, hot - dt * (1.9 * hot ** 3 + 1.1 * hot + 0.2)).astype(F)
    smoke *= 1 - dt * (0.3 if t < 0.4 else 0.95)
    dust *= 1 - dt * 0.55


@njit(parallel=True, fastmath=True)
def shade(dense, h, lx, ly, lz):
    """How much light from one side gets to each cell."""
    n = dense.shape[0]
    out = np.empty_like(dense)
    far = 26
    for i in prange(n):
        for j in range(n):
            for k in range(n):
                s = 0.0
                x, y, z = float(i), float(j), float(k)
                for q in range(far):
                    x, y, z = x + lx * 1.6, y + ly * 1.6, z + lz * 1.6
                    if x < 0 or y < 0 or z < 0 or x > n - 2 or y > n - 2 or z > n - 2:
                        break
                    s += at(dense, x, y, z)
                out[i, j, k] = math.exp(-s * h * 1.6)
    return out


@njit(parallel=True, fastmath=True)
def look(dense, light, glow, h, side, tilt):
    """From the side and a little from above, front to back."""
    n = dense.shape[0]
    out = np.zeros((side, side, 3), np.float32)
    ct, st = math.cos(tilt), math.sin(tilt)
    steps = int(n * 1.5)
    for py in prange(side):
        for px in range(side):
            x = (px + 0.5) / side * n
            up = (1 - (py + 0.5) / side) * n
            through, lit, fire = 1.0, 0.0, 0.0
            for q in range(steps):
                far = q - steps / 2
                y = n / 2 + far * ct + (up - n / 2) * st
                z = n / 2 + (up - n / 2) * ct - far * st - n * 0.03
                if z < 0 and st > 0:
                    break
                if y < 0 or y > n - 1.01 or z > n - 1.01 or x > n - 1.01:
                    continue
                d = at(dense, x, y, z)
                g = at(glow, x, y, z)
                if d < 1e-4 and g < 1e-4:
                    continue
                stop = 1 - math.exp(-d * h)
                fire += through * g * h
                lit += through * stop * at(light, x, y, z)
                through *= 1 - stop
                if through < 0.004:
                    break
            out[py, px, 0], out[py, px, 1], out[py, px, 2] = fire, lit, 1 - through
    return out


moments = [LONG * (i / (MOMENTS - 1)) ** 1.75 for i in range(MOMENTS)]
film, t, done = [], 0.0, 0
while done < MOMENTS:
    while done < MOMENTS and t >= moments[done] - 1e-6:
        thick = (smoke * 7.5 + dust * 2.6).astype(F)
        light = 0.62 * shade(thick, h, 0.42, -0.25, 0.87) + 0.38 * shade(thick, h, -0.1, -0.35, 0.93)
        # Fire is only seen where it is hot: from there it gets brighter very quickly.
        glow = (np.clip(hot - 0.2, 0, 2) ** 2.2 * 11).astype(F)
        film.append(look(thick, light.astype(F), glow, h, SIDE, math.radians(9)))
        if done % 8 == 0:
            print(f'[explosion] moment {done} at {t:.3f} s: fire {film[-1][..., 0].max():.2f}, covered {(film[-1][..., 2] > 0.1).mean():.2f}', flush=True)
        done += 1
    if done >= MOMENTS:
        break
    fast = float(np.sqrt(u * u + v * v + w * w).max())
    dt = min(1 / 60, max(1 / 900, 3.2 * h / max(fast, 1e-3)), moments[done] - t + 1e-6)
    step(dt, t)
    t += dt
film = np.stack(film)
np.savez_compressed(os.path.join(OUT, 'film.npz'), film=film.astype(np.float16))
# The root gives dark fire more of the 256 steps. The game squares it again.
film[..., 0] = np.sqrt(np.clip(film[..., 0] / 4, 0, 1))
rows = [np.concatenate(list(film[i:i + 8]), 1) for i in range(0, MOMENTS, 8)]
sheet = (np.clip(np.concatenate(rows, 0), 0, 1) * 255 + 0.5).astype(np.uint8)
Image.fromarray(sheet).save(os.path.join(OUT, 'sheet.png'))
Image.fromarray(sheet).save(SHEET, lossless=False, quality=86, method=6, use_sharp_yuv=True)
print('[explosion]', SHEET, round(os.path.getsize(SHEET) / 1e3), 'KB', flush=True)
