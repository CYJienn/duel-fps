"""Builds the visual map of Depot from src/shared/maps/depot.json, so what players see is what they hit, then bakes its light.

    blender -b --factory-startup -P tools/bake/build_map.py -- <work folder> [preview | bake] [samples]

preview only draws a few pictures. bake also writes map.glb and light.exr for tools/optimise-assets.mjs.
The middle hall is as large as the whole map once was. The side halls and both ends lie around it, and outside of the
side halls the two loading bays with zones A and B, which are higher.
"""
import json
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(__file__))
import bpy
import mathutils
import numpy as np

import lib
from kit import Face, M, SCALE, SOLIDS, add, container, crate, guard, hidden_faces, load, parts, place, props, sign, tube

args = sys.argv[sys.argv.index('--') + 1:]
OUT, MODE, SAMPLES = args[0], args[1] if len(args) > 1 else 'preview', int(args[2]) if len(args) > 2 else 768
# Pixels of the light pictures: walls and floors, then trims and props.
SIZES = {'map': 3072, 'props': 2560}
os.makedirs(OUT, exist_ok=True)
random.seed(7)
scene = lib.reset()
scene.world.node_tree.nodes['Background'].inputs[1].default_value = 0

with open(os.path.join(lib.ROOT, 'src', 'shared', 'maps', 'depot.json'), encoding='utf-8') as f:
    MAP = json.load(f)
H = 4.2
# Half the length and half the width up to the wall of the loading bays, and of the middle hall.
X, Z, HX, HZ = 30, 18, 18, 12
# How far the loading bays go, and their height.
B, T = 27.4, 5.8


def turned(s):
    a, b = s['min'], s['max']
    t = {**s, 'id': s['id'] + '~', 'min': [-b[0], a[1], -b[2]], 'max': [-a[0], b[1], -a[2]]}
    if 'ramp' in s:
        t['ramp'] = {**s['ramp'], 'dir': -s['ramp']['dir']}
    return t


SOLIDS += MAP['whole'] + MAP['half'] + [turned(s) for s in MAP['half']]

# ---- Materials. Each photograph is pulled to a chosen average colour, so everything shares one cool grey palette.
M.update({
    'floor': lib.textured('floor', 'concrete_floor_03', (0.205, 0.210, 0.215), 0.35, 0.8, bump=0.6),
    'concrete': lib.textured('concrete', 'concrete_wall_008', (0.330, 0.330, 0.320), 0.6, 1.25),
    'plaster': lib.textured('plaster', 'painted_plaster_wall', (0.480, 0.480, 0.460), 0.8, 1.8),
    'dark': lib.textured('dark', 'painted_concrete_02', (0.105, 0.112, 0.120), 0.8, 1.2),
    'teal': lib.textured('teal', 'painted_plaster_wall', (0.050, 0.225, 0.235), 0.8, 1.9),
    'orange': lib.textured('orange', 'painted_plaster_wall', (0.560, 0.175, 0.040), 0.8, 1.9),
    'roof': lib.textured('roof', 'corrugated_iron', (0.170, 0.180, 0.190), 0.6, 1.3),
    'box-teal': lib.textured('box-teal', 'corrugated_iron', (0.055, 0.235, 0.260), 0.6, 1.5),
    'box-orange': lib.textured('box-orange', 'rusty_painted_metal', (0.330, 0.075, 0.040), 1.0, 1.0),
    'wood': lib.textured('wood', 'wood_planks', (0.235, 0.150, 0.082), 0.85, 1.15),
    'steel': lib.plain('steel', (0.10, 0.11, 0.12), 0.55, 0.6),
    'yellow': lib.plain('yellow', (0.62, 0.40, 0.04), 0.6),
    'black': lib.plain('black', (0.025, 0.025, 0.027), 0.6),
    'white': lib.plain('white', (0.78, 0.78, 0.74), 0.8),
    'ink': lib.plain('ink', (0.055, 0.058, 0.062), 0.8),
    'ink-west': lib.plain('ink-west', (0.012, 0.115, 0.10), 0.7),
    'ink-east': lib.plain('ink-east', (0.42, 0.10, 0.022), 0.7),
    'letters': lib.plain('letters', (0.66, 0.66, 0.62), 0.7),
    'letters-dark': lib.plain('letters-dark', (0.045, 0.043, 0.040), 0.8),
    'galvanised': lib.plain('galvanised', (0.36, 0.38, 0.39), 0.42, 0.7),
    'red': lib.plain('red', (0.42, 0.030, 0.022), 0.35),
    'green': lib.plain('green', (0.015, 0.20, 0.085), 0.5),
    'cabinet': lib.plain('cabinet', (0.24, 0.27, 0.27), 0.45),
    'joint': lib.plain('joint', (0.035, 0.035, 0.037), 0.9),
    'lamp': lib.plain('lamp', (0.8, 0.8, 0.8), 0.5, emit=((1.0, 0.86, 0.68), 9)),
    'sky': lib.plain('sky', (0.8, 0.8, 0.8), 0.5, emit=((0.80, 0.90, 1.0), 7)),
})
SCALE.update({'floor': 2.5, 'concrete': 2.71, 'plaster': 2.0, 'dark': 4.0, 'teal': 2.0, 'orange': 2.0, 'roof': 1.12, 'box-teal': 1.12, 'box-orange': 2.2,
         'wood': 1.5})


# Skylights through which the sun falls: x, z, width and depth. Their twins are added below.
SUNNY = [(0, 23, 4.6, 3.2), (-10.4, 22.6, 3.0, 2.4), (17.2, 22.6, 3.0, 2.4), (0, 15.2, 3.2, 2.4)]
SUNNY += [(-x, -z, w, d) for x, z, w, d in SUNNY]


def roof(name, x0, x1, z0, z1, y):
    """A ceiling with a hole wherever the sun falls through."""
    holes = [(x - w / 2, x + w / 2, z - d / 2, z + d / 2) for x, z, w, d in SUNNY if x0 < x < x1 and z0 < z < z1]
    zs = sorted({z0, z1, *(v for h in holes for v in h[2:])})
    for a, b in zip(zs, zs[1:]):
        xs = sorted({x0, x1, *(v for h in holes if h[2] <= a and b <= h[3] for v in h[:2])})
        for p, q in zip(xs, xs[1:]):
            if not any(h[0] <= p and q <= h[1] and h[2] <= a and b <= h[3] for h in holes):
                add(name, (p, y, a), (q, y + 0.5, b), 'roof', skip=['top', 'north', 'south', 'east', 'west'], density=0.4)


def side(s):
    return 'teal' if (s['min'][0] + s['max'][0]) < 0 else 'orange'


# Doorways in the walls between the halls, by the axis along which they are wide.
GATES = [s for s in SOLIDS if 'gate' in s['id']]


def in_gate(x, z, room=0.15):
    """Whether this point of a wall is a doorway."""
    return any(s['min'][0] - room < x < s['max'][0] + room and s['min'][2] - room < z < s['max'][2] + room for s in GATES)


# ---- Walls and floor

def wall(s, lower, upper, band=1.25, guards=True):
    lo, hi, skip = s['min'], s['max'], hidden_faces(s)
    add(s['id'] + '-low', lo, (hi[0], band, hi[2]), lower, skip=[*skip, 'top', 'bottom'], bevel=0.012)
    add(s['id'] + '-up', (lo[0], band, lo[2]), hi, upper, skip=[*skip, 'top', 'bottom'], bevel=0.012, density=0.75)
    faces = {'north': (0, lo[2], -1), 'south': (0, hi[2], 1), 'west': (2, lo[0], -1), 'east': (2, hi[0], 1)}
    for name, (along, at, out) in faces.items():
        if name in skip:
            continue
        # A kerb at the floor and a rail between the two paints. Both are far thinner than a player is from the wall.
        for tag, y0, y1, depth, mat, dens in (('kerb', 0, 0.12, 0.022, 'dark', 0.6), ('rail', band - 0.035, band + 0.035, 0.012, 'steel', 0.4)):
            a, b = [0, y0, 0], [0, y1, 0]
            a[along], b[along] = lo[along], hi[along]
            other = 2 - along
            a[other], b[other] = sorted((at, at + out * depth))
            if name in ('west', 'east'):
                a[along] -= depth
                b[along] += depth
            back = {'north': 'south', 'south': 'north', 'west': 'east', 'east': 'west'}[name]
            add(f"{s['id']}-{tag}-{name}", a, b, mat, skip=['bottom', back], density=dens)
    if guards:
        for cx, sx, fx in ((lo[0], -1, 'west'), (hi[0], 1, 'east')):
            for cz, sz, fz in ((lo[2], -1, 'north'), (hi[2], 1, 'south')):
                if fx not in skip and fz not in skip:
                    guard(cx, cz, sx, sz)


for s in SOLIDS:
    lo, hi, name = s['min'], s['max'], s['id'].rstrip('~')
    if name == 'floor':
        add('floor', (-X, -0.5, -B), (X, 0, B), 'floor', skip=['bottom', 'north', 'south', 'east', 'west'])
    elif name == 'ceiling':
        roof('ceiling', -X, X, -Z, Z, H)
    elif name == 'bay-ceiling':
        roof('bay-ceiling', -X, X, lo[2] if lo[2] > 0 else -B, B if lo[2] > 0 else hi[2], T)
    elif name in ('outer-end', 'outer-side'):
        wall(s, side(s) if name == 'outer-end' else 'dark', 'concrete', guards=False)
    elif name.startswith(('hall-wall', 'end-wall', 'bay-wall')):
        wall(s, side(s) if name.startswith('end') else 'dark', 'concrete')
    elif 'gate' in name:
        # The wall above a doorway, on a steel beam.
        add(s['id'], (lo[0], lo[1] + 0.14, lo[2]), hi, 'concrete', skip=[*hidden_faces(s), 'top', 'bottom'], density=0.6)
        thin = 0 if hi[0] - lo[0] < 1 else 2
        a, b = [lo[0], lo[1], lo[2]], [hi[0], lo[1] + 0.14, hi[2]]
        a[thin] -= 0.02
        b[thin] += 0.02
        add('lintel', a, b, 'steel', bevel=0.008, density=0.5)
    elif name in ('spawn-wall', 'lane-stub', 'start-side-a', 'start-side-b', 'start-side-c', 'start-side-d'):
        wall(s, side(s), 'plaster')
    elif name.startswith(('hall-stub', 'bay-screen')):
        wall(s, 'dark', 'plaster')
    elif name in ('divider-a', 'divider-b', 'divider-mid'):
        wall(s, 'dark', 'plaster')
    elif name in ('mid-pillar', 'lane-pillar'):
        wall(s, 'concrete', 'concrete')
    elif name in ('lane-block', 'start-box') or '-box-' in name:
        near = 'box-' + side(s)
        other = 'box-orange' if near == 'box-teal' else 'box-teal'
        # In the high bays a container stands alone and one sees over it from above.
        container(s, (near, other) if hi[1] > 3 else (other,) if name in ('bay-box-2', 'bay-box-4') else (near,))
    elif s['mat'] == 'cover':
        crate(s)
    elif s['mat'] == 'platform':
        skip = [f for f in hidden_faces(s) if f != 'top'] + ['bottom']
        if 'ramp' in s:
            r = s['ramp']
            top = lambda x, z, lo=lo, hi=hi, r=r: r['low'] + ((x - lo[0]) / (hi[0] - lo[0]) if r['dir'] == 1 else (hi[0] - x) / (hi[0] - lo[0])) * (hi[1] - r['low'])
            add(s['id'], lo, hi, 'concrete', skip=skip, top=top)
        else:
            add(s['id'], lo, hi, 'concrete', skip=skip, bevel=0.012)
            # Painted edge, so the drop is easy to see.
            z = lo[2] if lo[2] > 0 else hi[2] - 0.1
            add('edge', (lo[0], hi[1], z), (hi[0], hi[1] + 0.004, z + 0.1), 'yellow', skip=['bottom'], density=0.4)

# ---- Real props

def both(ob, at, turn=0.0, **kw):
    """Places a prop and its twin on the other side of the map."""
    place(ob, at, turn, **kw)
    place(ob, (-at[0], at[1], -at[2]), turn + 180, **kw)


barrel, drum = load('barrel_03'), load('Barrel_02')
shelf, chest = load('steel_frame_shelves_01', scale=0.1), load('wooden_military_crate', target=2600)
box_, barrier = load('wooden_crate_02', target=1500), load('concrete_road_barrier_02', target=2600)
door = load('rollershutter_door', keep='rollershutter_door')
lo, hi = min(v.co.x for v in door.data.vertices), max(v.co.x for v in door.data.vertices)
door.data.transform(mathutils.Matrix.Translation((-(lo + hi) / 2, 0, 0)))
pipe, valve, bend = (load('modular_industrial_pipes_01', keep=k, target=t) for k, t in (('pipe02', 500), ('pipe08', 1600), ('pipe05', 500)))
for p in (pipe, valve, bend):
    lo = [min(v.co[i] for v in p.data.vertices) for i in range(3)]
    hi = [max(v.co[i] for v in p.data.vertices) for i in range(3)]
    p.data.transform(mathutils.Matrix.Translation((-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2])))

both(barrel, (-17.66, 0, -11.66), 20)
both(drum, (-16.95, 0, -11.69), 70)
both(shelf, (-17.75, 0, 4.95), 90)
both(shelf, (-29.75, 0, -7.55), 90)
both(shelf, (-29.75, 0, 21.15), 90)
for x, z in ((-17.75, 4.95), (-29.75, -7.55), (-29.75, 21.15)):
    for y, turns in ((0.07, 90), (0.545, 90), (1.02, 90), (1.49, 90)):
        both(box_ if y != 0.545 else chest, (x, y, z), turns if y == 0.545 else 0, scale=(0.72, 0.86, 0.8) if y != 0.545 else (0.8, 0.8, 0.85))
both(chest, (-17.72, 0, -4.27), 90)
both(chest, (-17.72, 0.46, -4.25), 90)
both(barrier, (-13.41, 0, 0), 90)
both(barrier, (8.81, 0, 14.48), 90)
both(barrier, (12.61, 0, 20.18), 90)
for z in (-1.3, 1.3):
    both(door, (-17.99, 0, z), 90, scale=(1.9, 0.55, 1.15), density=0.8)
# Loading doors all along the outer walls.
for z in (-5.2, -2.6, 0, 2.6, 5.2, 23.8):
    both(door, (-29.99, 0, z), 90, scale=(1.9, 0.55, 1.15), density=0.8)
for x in (-20.0, -9.5, 9.4, 20.0):
    both(door, (x, 0, 17.99), 180, scale=(1.9, 0.55, 1.15), density=0.8)
# The bays have gates for lorries, two of them on the dock.
for x, y in ((-26.6, 0), (-21.6, 0), (-16.6, 0), (-3.4, 0), (0, 0), (3.4, 0), (16.6, 1.05), (20.4, 1.05)):
    both(door, (x, y, B - 0.01), 180, scale=(2.7, 0.55, 1.4), density=0.8)
both(barrel, (-29.62, 0, 9.4), 40)
both(barrel, (-29.63, 0, 10.15), 115)
both(barrel, (-29.62, 0, 26.25), 200)
both(barrel, (-29.63, 0, 27.0), 75)
both(drum, (-29.62, 0, -9.4), 10)
both(pipe, (-29.88, 0.0, 7.6), 0)
both(valve, (-29.88, 1.95, 7.6), 0)
both(pipe, (-29.88, 2.3, 7.6), 0)
both(pipe, (-29.88, 0.0, 8.0), 0)
both(pipe, (-29.88, 1.95, 8.0), 0)
both(door, (-11.65, 0, 11.99), 180, scale=(1.7, 0.55, 1.15), density=0.8)
both(door, (-15.6, 0, -11.99), 0, scale=(1.9, 0.55, 1.15), density=0.8)
both(door, (6.95, 0, -11.99), 0, scale=(1.7, 0.55, 1.15), density=0.8)
both(pipe, (-17.88, 0.0, 8.2), 0)
both(valve, (-17.88, 1.95, 8.2), 0)
both(pipe, (-17.88, 2.3, 8.2), 0)
both(pipe, (-17.88, 0.0, 8.6), 0)
both(pipe, (-17.88, 1.95, 8.6), 0)


# Pipes and cable trays high on the walls, above every head: round the middle hall, along the walls of the bays and at the top of the bays.
for k in (1, -1):
    for wall_x, wall_z, up in ((HX, HZ, 0), (X, Z, 0), (X, B, 1.2)):
        for y, r, mat in ((3.55, 0.07, 'teal'), (3.36, 0.045, 'steel'), (3.24, 0.03, 'orange')):
            tube((0.05 - wall_x, y + up, k * (wall_z - 0.12)), (wall_x - 0.05, y + up, k * (wall_z - 0.12)), r, mat)
        for x in range(1 - wall_x, wall_x, 2):
            z = sorted((k * (wall_z - 0.02), k * (wall_z - 0.2)))
            add('bracket', (x - 0.02, 3.18 + up, z[0]), (x + 0.02, 3.66 + up, z[1]), 'steel', density=0.3)
    add('tray', (-10.4, 3.5, k * 2.62 if k > 0 else -2.78), (10.4, 3.56, 2.78 if k > 0 else -2.62), 'steel', density=0.3)
    # Along the back of the side halls.
    add('tray', (-17.9, 3.5, k * 12.5 if k > 0 else -12.66), (17.9, 3.56, 12.66 if k > 0 else -12.5), 'steel', density=0.3)

def flip(k, *p):
    return tuple(k * v if i != 1 else v for i, v in enumerate(p))


def span(name, k, a, b, mat, **kw):
    """A box on one half of the map, turned round for k = -1."""
    a, b = flip(k, *a), flip(k, *b)
    add(name, [min(a[i], b[i]) for i in range(3)], [max(a[i], b[i]) for i in range(3)], mat, **kw)


# Round ducts for fresh air under the roof of the bays, flat ones in the side halls. All of them over every head.
for k in (1, -1):
    y, z, r = 4.98, k * (Z + 1.35), 0.27
    tube((-28.6, y, z), (28.6, y, z), r, 'galvanised', 20)
    for x in range(-28, 29, 2):
        # Where two lengths meet, and the strap from which they hang.
        tube((x - 0.02, y, z), (x + 0.02, y, z), r + 0.018, 'galvanised', 20)
        if x % 4 == 0:
            for dz in (-r - 0.01, r + 0.01):
                add('strap', (x + 0.4, y, z + dz - 0.006), (x + 0.43, T, z + dz + 0.006), 'steel', density=0.2)
    for x in (-23, -11, 1, 12, 24):
        # Outlets that look into the room.
        add('outlet', (x - 0.34, y - 0.15, min(z + k * r * 0.9, z + k * (r + 0.13))), (x + 0.34, y + 0.15, max(z + k * r * 0.9, z + k * (r + 0.13))), 'galvanised', density=0.4)
        face = Face('south' if k > 0 else 'north', z + k * (r + 0.13), x - 0.34, x + 0.34)
        face.flat(x - 0.30, x + 0.30, y - 0.115, y + 0.115, 0.002, 'black')
        for i in range(5):
            face.plate(x - 0.30, x + 0.30, y - 0.10 + i * 0.046, y - 0.085 + i * 0.046, 0.016, 'galvanised', start=0.002, density=0.2)
    add('duct', (-15.6, 3.66, min(k * 16.85, k * 17.35)), (15.6, 3.96, max(k * 16.85, k * 17.35)), 'galvanised', bevel=0.006, density=0.5)
    for x in range(-15, 16, 2):
        add('flange', (x - 0.02, 3.64, min(k * 16.83, k * 17.37)), (x + 0.02, 3.98, max(k * 16.83, k * 17.37)), 'galvanised', density=0.3)
    for x in (-12.2, -5.6, 1.4, 9.6):
        face = Face('north' if k > 0 else 'south', k * 16.85, x - 0.4, x + 0.4)
        face.flat(x - 0.4, x + 0.4, 3.70, 3.92, 0.004, 'black')
        for i in range(5):
            face.plate(x - 0.4, x + 0.4, 3.71 + i * 0.044, 3.725 + i * 0.044, 0.02, 'steel', start=0.004, density=0.2)
    # Water against fire: a red pipe under the roof, with a nozzle every few metres.
    for zz, top, x1 in ((7.4, H, 17.6), (14.0, H, 17.6), (Z + 3.4, T, 29.6), (Z + 7.4, T, 29.6)):
        tube((-x1, top - 0.20, k * zz), (x1, top - 0.20, k * zz), 0.024, 'red', 8)
        for x in np.arange(-x1 + 1.6, x1, 3.2):
            tube((x, top - 0.20, k * zz), (x, top - 0.29, k * zz), 0.012, 'galvanised', 6)
            tube((x, top - 0.292, k * zz), (x, top - 0.298, k * zz), 0.028, 'galvanised', 8)
    # Cables on the trays.
    for zz, x1 in ((2.70, 10.4), (12.58, 17.9)):
        for i, mat in enumerate(('black', 'black', 'orange', 'black')):
            tube((-x1, 3.575 + 0.008 * (i % 2), k * zz - 0.055 + 0.035 * i), (x1, 3.575 + 0.008 * ((i + 1) % 2), k * zz - 0.055 + 0.035 * i), 0.014, mat, 5)
    # A crane that runs along the bay, with its hook pulled up.
    for x in (-5.0, 19.6):
        x *= k
        add('crane', (x - 0.13, T - 0.86, min(k * (Z + 0.45), k * (B - 0.05))), (x + 0.13, T - 0.52, max(k * (Z + 0.45), k * (B - 0.05))), 'yellow', density=0.5)
        add('crane-foot', (x - 0.20, T - 0.90, min(k * (Z + 0.45), k * (B - 0.05))), (x + 0.20, T - 0.86, max(k * (Z + 0.45), k * (B - 0.05))), 'yellow', density=0.4)
        for zz in (Z + 2.2, B - 1.9):
            add('hanger', (x - 0.05, T - 0.52, k * zz - 0.05), (x + 0.05, T - 0.02, k * zz + 0.05), 'steel', density=0.3)
        zz = k * (Z + 6.9)
        add('trolley', (x - 0.24, T - 1.28, zz - 0.30), (x + 0.24, T - 0.94, zz + 0.30), 'steel', bevel=0.012, density=0.5)
        for d in (-0.05, 0.05):
            tube((x, T - 1.28, zz + d), (x, T - 1.86, zz + d), 0.009, 'black', 5)
        add('block', (x - 0.06, T - 2.02, zz - 0.10), (x + 0.06, T - 1.84, zz + 0.10), 'yellow', bevel=0.01, density=0.4)
        ring = [(0.075 * math.cos(a), 0.075 * math.sin(a)) for a in np.linspace(math.radians(120), math.radians(-150), 9)]
        for (p, q), (m, n) in zip(ring, ring[1:]):
            tube((x, T - 2.11 + q, zz + p), (x, T - 2.11 + n, zz + m), 0.016, 'steel', 6)

# Light girders across, between the beams.
for z in range(-17, 18, 2):
    add('girder', (-X, H - 0.07, z - 0.025), (X, H, z + 0.025), 'steel', skip=['top', 'east', 'west'], density=0.25)
for k in (1, -1):
    for i in range(6):
        z = k * (Z + 1.2 + i * 1.55)
        add('girder', (-X, T - 0.10, z - 0.03), (X, T, z + 0.03), 'steel', skip=['top', 'east', 'west'], density=0.25)


def extinguisher(k, x, z, facing):
    """Red bottle on the wall, with its sign above."""
    face = {'north': ('north', 'south'), 'south': ('south', 'north'), 'east': ('east', 'west'), 'west': ('west', 'east')}[facing][0 if k > 0 else 1]
    x, z = k * x, k * z
    f = Face(face, z if face in ('north', 'south') else x, 0, 0)
    u = x if f.along_x else z
    tube(f.point(u, 0.72, 0.095), f.point(u, 1.14, 0.095), 0.072, 'red', 14)
    ring = [(0.072, 1.14), (0.058, 1.19), (0.026, 1.215)]
    for (r0, y0), (r1, y1) in zip(ring, ring[1:]):
        tube(f.point(u, y0 - 0.01, 0.095), f.point(u, y1, 0.095), r1, 'red', 12)
    f.plate(u - 0.022, u + 0.022, 1.21, 1.26, 0.125, 'black', start=0.06)
    f.plate(u - 0.012, u + 0.09, 1.262, 1.275, 0.105, 'steel', start=0.085)
    tube(f.point(u - 0.02, 1.235, 0.11), f.point(u - 0.10, 1.05, 0.10), 0.010, 'black', 6)
    tube(f.point(u - 0.10, 1.05, 0.10), f.point(u - 0.085, 0.80, 0.09), 0.012, 'black', 6)
    f.plate(u - 0.05, u + 0.05, 0.88, 1.02, 0.169, 'letters', start=0.160)
    f.plate(u - 0.085, u + 0.085, 0.95, 0.97, 0.06, 'steel')
    f.plate(u - 0.11, u + 0.11, 1.62, 1.84, 0.006, 'red')
    f.plate(u - 0.03, u + 0.03, 1.65, 1.76, 0.0075, 'letters', start=0.006)
    f.plate(u - 0.014, u + 0.03, 1.765, 1.80, 0.0075, 'letters', start=0.006)


for k in (1, -1):
    for x, z, facing in ((-15.9, 17.995, 'north'), (5.4, 18.405, 'south'), (-20.0, 18.405, 'south'), (-29.995, 7.0, 'east'), (-12.795, 7.3, 'east'), (3.95, 12.405, 'south')):
        extinguisher(k, x, z, facing)


def way_out(k, x, y, z, facing):
    """The green sign over a doorway."""
    face = facing if k > 0 else {'north': 'south', 'south': 'north', 'east': 'west', 'west': 'east'}[facing]
    x, z = k * x, k * z
    f = Face(face, z if face in ('north', 'south') else x, 0, 0)
    u = x if f.along_x else z
    f.plate(u - 0.30, u + 0.30, y - 0.11, y + 0.11, 0.03, 'green', density=0.5)
    sign('EXIT', f.point(u - f.right * 0.07, y, 0.032), 0.12, f.name, 'letters')
    f.plate(u + f.right * 0.16, u + f.right * 0.25, y - 0.012, y + 0.012, 0.032, 'letters', start=0.03)


for k in (1, -1):
    for x, y, z, facing in ((-23.2, 3.15, 18.0, 'north'), (2.4, 3.15, 18.0, 'north'), (-14.85, 3.15, 12.0, 'north'), (6.0, 3.15, 12.4, 'south'), (-18.0, 3.15, 6.8, 'east'), (-18.4, 3.15, -6.95, 'west')):
        way_out(k, x, y, z, facing)
    # The gates for lorries have numbers, rubber blocks at their feet and a lamp beside them.
    f = Face('north' if k > 0 else 'south', k * (B - 0.005), 0, 0)
    for i, x in enumerate((-26.6, -21.6, -16.6, -3.4, 0, 3.4, 16.6, 20.4)):
        high = 1.05 if x > 10 else 0
        if x != 0:
            sign(f"{'A' if k > 0 else 'B'}{i + 1}", f.point(k * x, 3.72 + (0.55 if high else 0), 0.0), 0.42, f.name, 'ink')
        for s_ in (-1, 1):
            u = k * (x + s_ * 1.62)
            if not high:
                f.plate(u - 0.11, u + 0.11, 0.0, 0.42, 0.10, 'black', density=0.4)
            f.plate(u - 0.045, u + 0.045, high + 1.62, high + 1.86, 0.07, 'cabinet', density=0.35)
            f.plate(u - 0.028, u + 0.028, high + 1.755, high + 1.81, 0.082, 'red', start=0.07, density=0.25)
            f.plate(u - 0.028, u + 0.028, high + 1.665, high + 1.72, 0.082, 'green', start=0.07, density=0.25)
        # Steel in the floor where the lorries' doors scrape it.
        if not high:
            span('sill', 1, (k * x - 1.3, 0, min(k * (B - 0.42), k * (B - 0.02))), (k * x + 1.3, 0.003, max(k * (B - 0.42), k * (B - 0.02))), 'galvanised', skip=['bottom'], density=0.5)

# The joints between the concrete plates of the high walls, and the holes of the forms in which they were cast.
for k in (1, -1):
    for wall_z, out, y0 in ((Z, -1, 1.29), (Z + 0.4, 1, 1.29), (B, -1, 1.29)):
        f = Face(('south' if out > 0 else 'north') if k > 0 else ('north' if out > 0 else 'south'), k * wall_z, 0, 0)
        top = H if out < 0 and wall_z == Z else T
        for x in np.arange(-27.5, 28, 2.75):
            if any('gate' in s['id'] and s['min'][0] - 0.1 < k * x < s['max'][0] + 0.1 and abs((s['min'][2] + s['max'][2]) / 2 - (Z + 0.2)) < 0.3 for s in map(lambda s: s if k > 0 else turned(s), SOLIDS)) and wall_z != B:
                continue
            f.flat(k * x - 0.006, k * x + 0.006, y0, top, 0.0015, 'ink', density=0.25)
            for u in (0.55, 2.2):
                for y in (1.9, 3.1):
                    a = k * (x + u)
                    if in_gate(a, f.line) and wall_z != B:
                        continue
                    f.flat(a - 0.017, a + 0.017, y - 0.017, y + 0.017, 0.0015, 'ink', density=0.1)

# Roof beams, each standing on a column at both side walls. The columns are thinner than the gap a player leaves to the wall.
RAMPS = [s for s in SOLIDS if s['mat'] in ('platform', 'cover')]


def column(x, z, k, top=H):
    """k is the side on which the wall is."""
    if in_gate(x, z + k * 0.2) or any(s['min'][0] - 0.1 < x < s['max'][0] + 0.1 and s['min'][2] - 0.05 < z < s['max'][2] + 0.05 for s in RAMPS):
        return
    # Nothing to stand on where a wall or a container begins.
    if any(s['min'][1] == 0 and s['max'][1] >= H and s['min'][0] - 0.1 < x < s['max'][0] + 0.1 and s['min'][2] < z - k * 0.06 < s['max'][2] for s in SOLIDS):
        return
    for w, near, far in ((0.09, 0.012, 0.10), (0.10, 0.10, 0.115), (0.10, 0.0, 0.012)):
        a, b = sorted((z - k * near, z - k * far))
        half = 0.012 if near == 0.012 else w
        add('column', (x - half, 0, a), (x + half, top - 0.19, b), 'steel', skip=['top', 'bottom'], density=0.4)


BEAMS = (-28.9, -26.9, -24.2, -21.4, -19.0, -16.4, -14.2, -11.65, -8.75, -5.75, -2.2, 2.2, 5.75, 8.75, 11.65, 14.2, 16.4, 19.0, 21.4, 24.2, 26.9, 28.9)
for x in BEAMS:
    add('beam', (x - 0.09, H - 0.17, -Z), (x + 0.09, H, Z), 'steel', skip=['top', 'north', 'south'], density=0.4)
    add('beam-foot', (x - 0.14, H - 0.19, -Z), (x + 0.14, H - 0.17, Z), 'steel', skip=['north', 'south'], density=0.4)
    for k in (1, -1):
        column(x, k * Z, k)
        if abs(x) < HX:
            column(x, k * HZ, k)

# The bays have heavier beams, farther apart.
for x in (-27.0, -20.8, -13.4, -7.4, 0, 7.4, 13.4, 20.8, 27.0):
    for k in (1, -1):
        a, b = sorted((k * (Z + 0.4), k * B))
        add('beam', (x - 0.11, T - 0.34, a), (x + 0.11, T, b), 'steel', skip=['top', 'north', 'south'], density=0.4)
        add('beam-foot', (x - 0.18, T - 0.36, a), (x + 0.18, T - 0.34, b), 'steel', skip=['north', 'south'], density=0.4)
        column(x, k * B, k, T - 0.15)
        column(x, k * (Z + 0.4), -k, T - 0.15)

# Cut joints in the concrete floor.
for x in range(-28, 29, 4):
    add('joint', (x - 0.007, 0, -B), (x + 0.007, 0.0015, B), 'joint', skip=['bottom', 'north', 'south', 'east', 'west'], density=0.3)
for z in range(-24, 25, 4):
    add('joint', (-X, 0, z - 0.007), (X, 0.0015, z + 0.007), 'joint', skip=['bottom', 'north', 'south', 'east', 'west'], density=0.3)


def cabinet(x, z, facing, w=0.7, h=0.95, y=0.95, d=0.16):
    """An electrical cabinet with a pipe to the ceiling, and its twin."""
    for k in (1, -1):
        out = {'south': (0, 1), 'north': (0, -1), 'east': (1, 0), 'west': (-1, 0)}[facing]
        ox, oz = out[0] * k, out[1] * k
        cx, cz = x * k, z * k
        half = (w / 2, 0) if oz else (0, w / 2)
        a = (min(cx - half[0], cx + ox * d - half[0]), y, min(cz - half[1], cz + oz * d - half[1]))
        b = (max(cx + half[0], cx + ox * d + half[0]), y + h, max(cz + half[1], cz + oz * d + half[1]))
        add('cabinet', a, b, 'cabinet', bevel=0.012, density=0.7)
        f = 0.004
        p = (cx + ox * (d + f), cz + oz * (d + f))
        # The handle and the sticker stand out from the door. In one plane with it they would flicker and get no light.
        door = lambda x0, y0, x1, y1, mat, f=f: add('cabinet-door', (min(p[0] - half[0] * x0, p[0] - half[0] * x1) - abs(ox) * f, y + y0 * h, min(p[1] - half[1] * x0, p[1] - half[1] * x1) - abs(oz) * f),
                                               (max(p[0] - half[0] * x0, p[0] - half[0] * x1) + abs(ox) * f, y + y1 * h, max(p[1] - half[1] * x0, p[1] - half[1] * x1) + abs(oz) * f), mat, density=0.7)
        door(-0.9, 0.06, 0.9, 0.94, 'cabinet')
        door(0.72, 0.42, 0.8, 0.58, 'black', 0.012)
        door(-0.35, 0.68, 0.05, 0.84, 'yellow', 0.0065)
        tube((cx + ox * 0.06, y + h, cz + oz * 0.06), (cx + ox * 0.06, H - 0.01, cz + oz * 0.06), 0.022, 'steel', 8)


cabinet(-12.795, -5.2, 'east')
cabinet(-12.795, -6.1, 'east', w=0.45, h=0.6, y=1.25)
cabinet(8.7, 11.995, 'north')
cabinet(-1.0, 6.2, 'west', w=0.5, h=0.7, y=1.15)
cabinet(-13.205, 4.6, 'west')
cabinet(-8.6, 12.405, 'south')
cabinet(-7.7, 12.405, 'south', w=0.45, h=0.6, y=1.25)
cabinet(14.6, 12.405, 'south')
cabinet(-23.6, 8.595, 'north')
cabinet(-23.0, 9.005, 'south', w=0.5, h=0.7, y=1.15)


# ---- Painted signs and floor lines

for k, name, away in ((-1, 'WEST', 'west'), (1, 'EAST', 'east')):
    toward = 'east' if k < 0 else 'west'
    sign(name, (k * 13.205, 2.3, 0), 0.75, away, f'ink-{away}')
    sign(name, (k * 12.795, 2.3, 0), 0.75, toward, f'ink-{away}')
    sign(name, (k * 29.995, 2.75, 0), 0.75, 'east' if k < 0 else 'west', f'ink-{away}')
# Each zone has its letter on the walls around it, and the doors of the middle hall say where they lead.
for k, name, front, back in ((1, 'A', 'south', 'north'), (-1, 'B', 'north', 'south')):
    sign(name, (0, 3.35, k * (B - 0.005)), 1.5, back)
    sign(name, (k * -3.0, 3.3, k * (Z + 0.405)), 1.3, front)
    # Beside every way into the bay.
    for x in (-25.4, -11.6, -1.4, 25.4):
        sign(name, (k * x, 2.35, k * (Z - 0.005)), 0.7, back)
    for x in (3.7, -13.2):
        sign(name, (k * x, 2.6, k * 11.995), 0.7, back)
    sign('C', (k * -3, 2.6, k * 2.795), 0.6, back)
    sign('C', (0, 2.6, k * 3.205), 0.7, front)
for k in (1, -1):
    for z in (2.35, -2.35):
        add('line', (min(k * 5.2, k * 10.4), 0, z - 0.05), (max(k * 5.2, k * 10.4), 0.003, z + 0.05), 'yellow', skip=['bottom'], density=0.3)
    # Lanes for lorries in the bays.
    for x0, x1, z in ((-29, -20.6, 20.0), (-13.4, -7.4, 21.0), (-29, -20.6, 24.2), (11.4, 27, 21.0), (24.6, 27, 24.6)):
        add('line', (min(k * x0, k * x1), 0, k * z - 0.06), (max(k * x0, k * x1), 0.003, k * z + 0.06), 'yellow', skip=['bottom'], density=0.3)
    # Lanes for carts in the side halls.
    for z in (13.0, 17.4):
        for x0, x1 in ((-10.6, -4.5), (4.5, 10.6)):
            add('line', (x0, 0, k * z - 0.05), (x1, 0.003, k * z + 0.05), 'yellow', skip=['bottom'], density=0.3)
    for i in range(7):
        z = -1.05 + i * 0.35
        add('stop', (min(k * 12.0, k * 12.35), 0, z - 0.09), (max(k * 12.0, k * 12.35), 0.003, z + 0.09), 'yellow', skip=['bottom'], density=0.3)

# ---- Light. Every lamp has a twin on the other side, so neither player gets the darker half.
WARM, COOL, DAY = (1.0, 0.86, 0.68), (0.92, 0.97, 1.0), (0.80, 0.90, 1.0)
lights = []
# What the sun brings to a square metre that faces it, in the same measure as in the game.
SUN = 20.0


def lamp(x, z, power, along='x', length=1.5, top=H):
    y = top - 0.24
    dx, dz = (length / 2, 0.1) if along == 'x' else (0.1, length / 2)
    for a, b in ((x, z), (-x, -z)):
        add('housing', (a - dx, y, b - dz), (a + dx, y + 0.07, b + dz), 'steel', skip=['bottom'], density=0.3)
        add('tube', (a - dx + 0.03, y - 0.015, b - dz + 0.03), (a + dx - 0.03, y + 0.01, b + dz - 0.03), 'lamp', skip=['top'], density=0.2)
        lib.area_light('lamp', (a, y - 0.03, b), (2 * dx - 0.06, 2 * dz - 0.06), power, WARM)
        lights.append({'at': [a, y - 0.03, b], 'size': [2 * dx - 0.06, 2 * dz - 0.06], 'watts': power, 'colour': WARM})


def skylight(x, z, w, d, power, top=H, sun=None):
    """sun: the direction in which the sun falls through, as (x, z) for one metre down, and how strong."""
    for k, a, b in ((1, x, z), (-1, -x, -z)):
        for p, q, m, n in ((-w / 2 - 0.08, -w / 2, -d / 2 - 0.08, d / 2 + 0.08), (w / 2, w / 2 + 0.08, -d / 2 - 0.08, d / 2 + 0.08), (-w / 2, w / 2, -d / 2 - 0.08, -d / 2), (-w / 2, w / 2, d / 2, d / 2 + 0.08)):
            add('curb', (a + p, top - 0.16, b + m), (a + q, top, b + n), 'steel', skip=['top'], density=0.3)
        if sun:
            # The sun: a lamp far above, all of whose light goes one way. The roof has a hole here, and the pane lets it through.
            way = mathutils.Vector((k * sun[0], -1, k * sun[1])).normalized()
            data = bpy.data.lights.new('beam', 'AREA')
            data.shape, data.size, data.size_y, data.color, data.spread = 'RECTANGLE', w + 1.6, d + 1.6, (1.0, 0.90, 0.74), math.radians(1.5)
            data.energy = sun[2] * data.size * data.size_y
            beam = bpy.data.objects.new('beam', data)
            down = mathutils.Vector((way.x, -way.z, way.y))
            beam.matrix_world = mathutils.Matrix.Translation(mathutils.Vector((a, -b, top)) - down * 5) @ down.to_track_quat('-Z', 'Y').to_matrix().to_4x4()
            scene.collection.objects.link(beam)
            beam.visible_camera = False
            lights.append({'at': [a, top, b], 'size': [w, d], 'watts': sun[2], 'colour': [1.0, 0.90, 0.74], 'beam': [round(v, 4) for v in way]})
        add('sky', (a - w / 2, top - 0.012, b - d / 2), (a + w / 2, top, b + d / 2), 'sky', skip=['top'], density=0.2)
        for i in range(1, 4):
            xx = a - w / 2 + w * i / 4
            add('bar', (xx - 0.02, top - 0.05, b - d / 2), (xx + 0.02, top - 0.012, b + d / 2), 'steel', density=0.2)
        lib.area_light('sky', (a, top - 0.03, b), (w, d), power, DAY)
        lights.append({'at': [a, top - 0.03, b], 'size': [w, d], 'watts': power, 'colour': DAY})


lamp(15.3, -7, 150, 'z')
lamp(15.3, 0, 190, 'z')
lamp(15.3, 7, 150, 'z')
lamp(11.6, -9.5, 170)
lamp(11.6, 0, 130, 'z')
lamp(11.6, 9.5, 170)
lamp(7.25, 0, 90)
skylight(4.0, 0, 2.6, 2.4, 620)
skylight(4.3, 6.2, 1.8, 2.4, 420)
lamp(4.0, -6.2, 170)
lamp(0, 10.5, 210)
lamp(8.0, 9.8, 110)
lamp(8.7, -5.0, 130)
lamp(1.9, -9.6, 90, 'z')
# The side halls, with daylight over the zone.
for x, power in ((-14.6, 130), (-9.0, 150), (9.0, 150), (14.7, 130)):
    lamp(x, 14.2 if x < 0 else 16.0, power)
skylight(0, 15.2, 3.2, 2.4, 460, sun=(0.50, -0.42, SUN))
lamp(-7.0, 15.2, 110, 'z')
lamp(6.2, 15.2, 110, 'z')
# Both ends.
lamp(-27.2, 0, 170, 'z')
lamp(-27.0, 5.6, 140)
lamp(-27.0, -5.6, 140)
lamp(-20.4, 0, 100, 'z')
lamp(-22.4, 5.8, 120)
lamp(-22.4, -5.8, 120)
lamp(-25.4, 11.2, 150)
lamp(-25.4, -11.2, 150)
lamp(-22.8, 15.6, 150)
lamp(-22.8, -15.6, 150)
# The bays: daylight along the whole roof, most of it over the zone.
skylight(0, 23, 4.6, 3.2, 950, T, sun=(0.55, 0.42, SUN))
for x, power, sun in ((-24, 560, None), (-10.4, 470, (0.55, 0.42, SUN)), (10.4, 500, None), (17.2, 360, (0.55, 0.42, SUN)), (24, 560, None)):
    skylight(x, 22.6, 3.0, 2.4, power, T, sun)
for x, z in ((-17, 20.0), (-17, 25.6), (18.6, 26.0), (-28.4, 19.6), (28.4, 20.4)):
    lamp(x, z, 210, top=T)

with open(os.path.join(OUT, 'lights.json'), 'w') as f:
    json.dump(lights, f)
for ob in bpy.data.objects:
    if ob.type == 'MESH' and ob.hide_render:
        ob.hide_viewport = True
lib.log(len(parts), 'parts and', len(props), 'props,', sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in parts + props), 'triangles')

def see_through(on):
    """While the light is worked out the sun must pass the panes of the skylights. The file for the game only knows plain ones."""
    n, l = M['sky'].node_tree.nodes, M['sky'].node_tree.links
    out = next(x for x in n if x.type == 'OUTPUT_MATERIAL')
    for x in [x for x in n if x.name.startswith('sun-')]:
        n.remove(x)
    if not on:
        l.new(n['Principled BSDF'].outputs[0], out.inputs['Surface'])
        return
    path, clear, mix = n.new('ShaderNodeLightPath'), n.new('ShaderNodeBsdfTransparent'), n.new('ShaderNodeMixShader')
    path.name, clear.name, mix.name = 'sun-path', 'sun-clear', 'sun-mix'
    l.new(path.outputs['Is Shadow Ray'], mix.inputs[0])
    l.new(n['Principled BSDF'].outputs[0], mix.inputs[1])
    l.new(clear.outputs[0], mix.inputs[2])
    l.new(mix.outputs[0], out.inputs['Surface'])


see_through(True)
VIEWS = {
    'bay': ((-29.2, 1.63, 19.4), (-8, 1.5, 25)), 'dock': ((29, 1.63, 21.4), (8, 1.5, 25.6)), 'into': ((-10, 1.63, 19.6), (3, 1.6, 25)),
    'spawn': ((-16.5, 1.63, 0), (0, 1.5, 0)), 'mid': ((-11.5, 1.63, 0.6), (8, 1.4, -0.3)), 'lane': ((-8.9, 1.63, 11.0), (6, 1.3, 7.5)),
    'hall': ((-10.2, 1.63, 17.2), (6, 1.2, 13.6)), 'zone': ((5.0, 1.63, 26.6), (-6, 1.4, 20.4)), 'start': ((-28.6, 1.63, 5.6), (-18, 1.3, -4)), 'far': ((-26.6, 1.63, 15.6), (-18, 1.2, 10.5)),
    'door': ((-12, 1.63, 9.6), (-15.6, 1.4, 14)), 'platform': ((8.6, 1.63, 9.9), (-4, 1.3, 7.6)), 'corner': ((-5.8, 1.63, 4.0), (-12, 1.2, 9)), 'back': ((-13.9, 1.63, -6), (-18, 1.1, 2)),
}
if MODE == 'preview':
    wanted = args[3].split(',') if len(args) > 3 else VIEWS
    for name in wanted:
        if ':' in name:
            name, *six = name.split(':')
            VIEWS[name] = tuple(map(float, six[:3])), tuple(map(float, six[3:]))
        lib.camera(*VIEWS[name], 73.7, 960, 540)
        lib.render(os.path.join(OUT, f'preview-{name}.png'), SAMPLES)
else:
    # Trims and props have thousands of tiny pieces that each need padding, so they share a light texture of
    # their own. That leaves the walls and floors, where shadows show, with sharp light.
    big = [o for o in parts if o['density'] > 0.6 or o.name.startswith('ceiling')]
    small = [o for o in parts + props if o not in big]
    groups = [('map', big, 4, 3.2), ('props', small, 1, 2.2)]
    if MODE == 'pack':
        for name, objects, padding, least in groups:
            lib.pack_lightmap(objects, SIZES[name], 40, padding, least)
        sys.exit(0)
    for name, objects, padding, least in groups:
        size = SIZES[name]
        ob = lib.pack_lightmap(objects, size, 40, padding, least)
        ob.name = ob.data.name = name
        noisy, clean = os.path.join(OUT, f'{name}-noisy.exr'), os.path.join(OUT, f'{name}-clean.exr')
        lib.save_exr(lib.bake_lightmap(ob, size, SAMPLES), noisy)
        # The clean one is for comparing with Blender's own picture, the dirty one is for the game.
        lib.denoise(noisy, clean, size)
        img = bpy.data.images.load(clean)
        img.colorspace_settings.name = 'Linear Rec.709'
        lib.save_exr(lib.grime(ob, img, size), os.path.join(OUT, f'{name}-light.exr'), 'DWAB', half=True)
    see_through(False)
    lib.export_glb([bpy.data.objects['map'], bpy.data.objects['props']], os.path.join(OUT, 'map.glb'))
    for name in ('mid', 'lane'):
        lib.camera(*VIEWS[name], 73.7, 960, 540)
        lib.render(os.path.join(OUT, f'blender-{name}.exr'), 256, exr=True)
