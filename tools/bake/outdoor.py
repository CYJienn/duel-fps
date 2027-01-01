"""Builds an outdoor map from src/shared/maps/<id>.json, so what players see is what they hit, then bakes its light.

    blender -b --factory-startup -P tools/bake/outdoor.py -- <harbour | oldtown> <work folder> [preview | pack | bake] [samples] [views]

The walls are drawn from the 2 x 2 m cells of the plan: neighbouring boxes of the collision become one building with
doors, windows and a roof. How a building looks is in this file, where it stands is not.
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
from kit import M, SCALE, SOLIDS, crate, load, parts, place, props, sign, tube

args = sys.argv[sys.argv.index('--') + 1:]
ID, OUT, MODE, SAMPLES = args[0], args[1], args[2] if len(args) > 2 else 'preview', int(args[3]) if len(args) > 3 else 384
HARBOUR = ID == 'harbour'
# Pixels of the light pictures, and metres of one cell of the plan.
SIZES, CELL = {'map': 3072, 'props': 2048}, 2
os.makedirs(OUT, exist_ok=True)
random.seed(5 if HARBOUR else 9)
scene = lib.reset()
with open(os.path.join(lib.ROOT, 'src', 'shared', 'maps', f'{ID}.json'), encoding='utf-8') as f:
    MAP = json.load(f)
SOLIDS += MAP['whole']
FLOOR = next(s for s in SOLIDS if s['mat'] == 'floor')
WEST, NORTH = FLOOR['min'][0] + 1, FLOOR['min'][2] + 1
COLS, ROWS = round(-2 * WEST / CELL), round(-2 * NORTH / CELL)
ZONES = {z['name']: z['at'] for z in MAP['zones']}

# ---- Materials


def tinted(name, base, colour):
    """The same picture in another colour. In the game it costs no second picture."""
    m = M[base].copy()
    m.name = name
    n, l = m.node_tree.nodes, m.node_tree.links
    bsdf = n['Principled BSDF']
    paint = bsdf.inputs['Base Color'].links[0].from_socket
    mix = n.new('ShaderNodeMix')
    mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1
    a, b = [s for s in mix.inputs if s.type == 'RGBA']
    l.new(paint, a)
    b.default_value = (*colour, 1)
    l.new([s for s in mix.outputs if s.type == 'RGBA'][0], bsdf.inputs['Base Color'])
    M[name] = m
    SCALE[name] = SCALE.get(base, 1.0)


M.update({
    'plaster': lib.textured('plaster', 'painted_plaster_wall', (0.62, 0.62, 0.61), 0.35, 1.5),
    'concrete': lib.textured('concrete', 'concrete_wall_008', (0.330, 0.325, 0.310), 0.6, 1.2),
    'sheet': lib.textured('sheet', 'corrugated_iron', (0.52, 0.52, 0.52), 0.35, 1.4),
    'rust': lib.textured('rust', 'rusty_painted_metal', (0.42, 0.40, 0.38), 0.75, 1.0),
    'wood': lib.textured('wood', 'wood_planks', (0.240, 0.155, 0.088), 0.85, 1.15),
    'pale-wood': lib.textured('pale-wood', 'wood_planks', (0.52, 0.52, 0.51), 0.25, 1.1),
    'steel': lib.plain('steel', (0.10, 0.11, 0.12), 0.55, 0.6),
    'galvanised': lib.plain('galvanised', (0.38, 0.40, 0.41), 0.5, 0.5),
    'yellow': lib.plain('yellow', (0.62, 0.40, 0.04), 0.6),
    'black': lib.plain('black', (0.025, 0.025, 0.027), 0.6),
    'white': lib.plain('white', (0.74, 0.74, 0.70), 0.8),
    'glass': lib.plain('glass', (0.018, 0.024, 0.028), 0.12),
    'joint': lib.plain('joint', (0.035, 0.035, 0.037), 0.9),
    'lamp': lib.plain('lamp', (0.8, 0.8, 0.8), 0.5, emit=((1.0, 0.86, 0.68), 9)),
    'ink': lib.plain('ink', (0.055, 0.058, 0.062), 0.8),
    # Cloth behind a pane is as smooth as the pane in front of it.
    # Letters have names of their own: in the game their paint comes off.
    'letters': lib.plain('letters', (0.74, 0.74, 0.70), 0.7),
    'letters-dark': lib.plain('letters-dark', (0.055, 0.058, 0.062), 0.7),
    'curtain': lib.plain('curtain', (0.34, 0.32, 0.28), 0.12),
    'iron': lib.plain('iron', (0.055, 0.052, 0.050), 0.62, 0.7),
})
SCALE.update({'plaster': 2.4, 'concrete': 2.71, 'sheet': 1.12, 'rust': 2.2, 'wood': 1.5, 'pale-wood': 1.5})
if HARBOUR:
    M['floor'] = lib.textured('floor', 'concrete_floor_03', (0.215, 0.212, 0.205), 0.35, 0.95, bump=0.7)
    M['flags'] = M['floor']
    SCALE.update({'floor': 2.8, 'flags': 2.8})
    for name, colour in (('wall-0', (0.62, 0.66, 0.68)), ('wall-1', (0.30, 0.42, 0.52)), ('wall-2', (0.78, 0.74, 0.64)), ('wall-3', (0.36, 0.44, 0.38)),
                         ('wall-4', (0.52, 0.20, 0.13)), ('shutter-0', (0.80, 0.80, 0.78)), ('shutter-1', (0.22, 0.34, 0.46)),
                         ('box-0', (0.10, 0.44, 0.50)), ('box-1', (0.92, 0.36, 0.07)), ('box-2', (0.12, 0.22, 0.46)), ('box-3', (0.62, 0.10, 0.07)),
                         ('box-4', (0.70, 0.68, 0.62)), ('box-5', (0.16, 0.36, 0.20)), ('roof', (0.40, 0.42, 0.43))):
        tinted(name, 'sheet', colour)
    M['door'] = lib.plain('door', (0.075, 0.125, 0.175), 0.5)
    tinted('hull', 'rust', (0.17, 0.27, 0.44))
    tinted('hull-low', 'rust', (0.62, 0.16, 0.10))
    M['crane'] = lib.plain('crane', (0.09, 0.24, 0.40), 0.55)
    M['crane-far'] = lib.plain('crane-far', (0.42, 0.17, 0.08), 0.6)
else:
    M['floor'] = lib.textured('floor', 'own_setts')
    M['flags'] = lib.textured('flags', 'own_slabs')
    M['blocks'] = lib.textured('blocks', 'own_blocks')
    M['tiles'] = lib.textured('tiles', 'own_tiles')
    SCALE.update({'floor': 2.0, 'flags': 3.2, 'blocks': 2.4, 'tiles': 1.2})
    for name, colour in (('wall-0', (0.98, 0.80, 0.50)), ('wall-1', (0.98, 0.90, 0.74)), ('wall-2', (0.92, 0.58, 0.38)), ('wall-3', (0.90, 0.72, 0.60)),
                         ('wall-4', (0.80, 0.80, 0.72)), ('wall-5', (0.96, 0.70, 0.34)), ('stone', (0.80, 0.72, 0.58))):
        tinted(name, 'plaster', colour)
    for name, colour in (('shutter-0', (0.10, 0.26, 0.20)), ('shutter-1', (0.12, 0.26, 0.42)), ('shutter-2', (0.42, 0.20, 0.10)), ('shutter-3', (0.52, 0.58, 0.54))):
        tinted(name, 'pale-wood', colour)
    M['tile'], M['zinc'] = lib.plain('tile', (0.34, 0.145, 0.075), 0.9), lib.plain('zinc', (0.20, 0.21, 0.21), 0.55, 0.5)
    M['water'] = lib.plain('water', (0.03, 0.09, 0.10), 0.05)
    for name, colour, rough in (('leaf-0', (0.045, 0.105, 0.022), 0.55), ('leaf-1', (0.085, 0.150, 0.035), 0.55), ('leaf-2', (0.16, 0.13, 0.035), 0.7), ('clay', (0.36, 0.15, 0.075), 0.9)):
        M[name] = lib.plain(name, colour, rough)
    for name, colour in (('cloth-0', (0.62, 0.10, 0.07)), ('cloth-1', (0.72, 0.68, 0.58)), ('cloth-2', (0.10, 0.24, 0.40)), ('cloth-3', (0.72, 0.42, 0.08))):
        M[name] = lib.plain(name, colour, 0.95)

# ---- Many small shapes become a few objects

shapes = {}


def quad(pts, mat, density=0.5, uv=None):
    """Four points in game coordinates, seen from the side where they run against the clock."""
    b = shapes.setdefault(density, ([], [], [], []))
    k = len(b[0])
    b[0].extend(pts)
    b[1].append((k, k + 1, k + 2, k + 3)[:len(pts)])
    b[2].append(mat)
    b[3].append(uv)


def box(lo, hi, mat, density=0.5, skip=(), turned=False):
    (x0, y0, z0), (x1, y1, z1) = lo, hi
    v = [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), (x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)]
    for name, face in lib.BOX_FACES.items():
        if name not in skip:
            quad([v[i] for i in face], mat, density, 'turned' if turned else None)


def quad_to(pts, toward, mat, density=0.5, uv=None):
    """The same, seen from the side to which this direction points."""
    a, b, c = (np.array(pts[i], float) for i in (0, 1, 2))
    if float(np.cross(b - a, c - a) @ np.array(toward, float)) < 0:
        pts, uv = pts[::-1], uv[::-1] if uv else None
    quad(list(pts), mat, density, uv)


def hang(a, b, sag, r, mat='black', pieces=7):
    """A cable between two points."""
    at_ = lambda t: tuple(a[i] + (b[i] - a[i]) * t - (sag * 4 * t * (1 - t) if i == 1 else 0) for i in range(3))
    for i in range(pieces):
        tube(at_(i / pieces), at_((i + 1) / pieces), r, mat, 4)


# For everything that was added later. So the houses stay where and as they are, whatever is hung on them.
more = random.Random(77)


def finish():
    for density, (verts, faces, mats, uvs) in shapes.items():
        me = bpy.data.meshes.new('shapes')
        me.from_pydata([(x, -z, y) for x, y, z in verts], [], faces)
        names = sorted(set(mats))
        for n in names:
            me.materials.append(M[n])
        me.polygons.foreach_set('material_index', [names.index(m) for m in mats])
        layer = me.uv_layers.new(name='UVMap').data
        me.update()
        for p, mat, uv in zip(me.polygons, mats, uvs):
            metres = SCALE.get(mat, 1.0)
            ax = max(range(3), key=lambda i: abs(p.normal[i]))
            for j, li in enumerate(p.loop_indices):
                x, y, z = me.vertices[me.loops[li].vertex_index].co
                u, w = ((y, z), (x, z), (x, y))[ax] if uv is None or uv == 'turned' else uv[j]
                layer[li].uv = (w / metres, u / metres) if uv == 'turned' else (u / metres, w / metres)
        ob = bpy.data.objects.new('shapes', me)
        scene.collection.objects.link(ob)
        ob['density'] = density
        parts.append(ob)


# ---- What stands in each cell

KINDS = {'store', 'house', 'stack', 'low'}
kind = [[None] * COLS for _ in range(ROWS)]
for s in SOLIDS:
    if s['mat'] in KINDS:
        for r in range(round((s['min'][2] - NORTH) / CELL), round((s['max'][2] - NORTH) / CELL)):
            for c in range(round((s['min'][0] - WEST) / CELL), round((s['max'][0] - WEST) / CELL)):
                kind[r][c] = s['mat']


def at(grid, r, c, other):
    return grid[r][c] if 0 <= r < ROWS and 0 <= c < COLS else other


# Large blocks are cut into buildings of about eight metres. Leftovers join a neighbour.
region = [[None] * COLS for _ in range(ROWS)]
block = 5 if HARBOUR else 4
members = []
for r in range(ROWS):
    for c in range(COLS):
        if kind[r][c] not in ('store', 'house') or region[r][c] is not None:
            continue
        mine, todo = [], [(r, c)]
        region[r][c] = len(members)
        while todo:
            a, b = todo.pop()
            mine.append((a, b))
            for da, db in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                i, j = a + da, b + db
                if at(kind, i, j, None) == kind[r][c] and region[i][j] is None and (i + 1) // block == (r + 1) // block and (j + 2) // block == (c + 2) // block:
                    region[i][j] = len(members)
                    todo.append((i, j))
        members.append(mine)
for k, mine in enumerate(members):
    if 0 < len(mine) < 5:
        near = {}
        for a, b in mine:
            for da, db in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                o = at(region, a + da, b + db, None)
                if o is not None and o != k:
                    near[o] = near.get(o, 0) + 1
        if near:
            to = max(near, key=near.get)
            for a, b in mine:
                region[a][b] = to
            members[to] += mine
            members[k] = []

TALL = MAP['height']
style = []
for k, mine in enumerate(members):
    # Neighbours never have the same colour.
    used = {style[o]['wall'] for a, b in mine for da, db in ((1, 0), (-1, 0), (0, 1), (0, -1)) for o in [at(region, a + da, b + db, None)] if o is not None and o < k}
    choice = [f'wall-{i}' for i in range(5 if HARBOUR else 6) if f'wall-{i}' not in used] or ['wall-1']
    if HARBOUR and mine:
        middle = sum(b for _, b in mine) / len(mine)
        # The west is blue and grey, the east red and sand, so that everybody knows where they are.
        liked = [w for w in choice if w in (('wall-1', 'wall-0', 'wall-3') if middle < COLS / 2 else ('wall-4', 'wall-2', 'wall-0'))]
        choice = liked or choice
    style.append({'wall': random.choice(choice), 'height': TALL + (random.choice((0, 0, 0.8, 1.6)) if HARBOUR else random.choice((0, 0.5, 1.1, 1.9, 2.6))),
                  'shutter': f'shutter-{random.randrange(2 if HARBOUR else 4)}', 'trim': random.choice(('white', 'stone')) if not HARBOUR else 'galvanised', 'quoins': k % 5 in (0, 2, 3)})
HEIGHT = {s['mat']: s['max'][1] for s in SOLIDS if s['mat'] in KINDS}


def height(r, c):
    k = at(kind, r, c, 'out')
    return 99 if k == 'out' else 0 if k is None else style[region[r][c]]['height'] if region[r][c] is not None else HEIGHT[k]


ROOF = [s for s in SOLIDS if s['mat'] == 'roof']


def roofed(r, c):
    x, z = WEST + (c + 0.5) * CELL, NORTH + (r + 0.5) * CELL
    return next((s for s in ROOF if s['min'][0] < x < s['max'][0] and s['min'][2] < z < s['max'][2]), None)


# ---- One side of a building. u runs along the wall, y up and out away from it.

class Side:
    """A stretch of wall. facing: 0 north, 1 south, 2 west, 3 east, as the direction it looks."""

    def __init__(self, facing, line, a, b):
        self.facing, self.line, self.a, self.b = facing, line, a, b
        self.name = ('north', 'south', 'west', 'east')[facing]
        self.out = 1 if facing in (1, 3) else -1
        self.holes = []
        self.normal = ((0, 0, -1), (0, 0, 1), (-1, 0, 0), (1, 0, 0))[facing]

    def point(self, u, y, out):
        w = self.line + self.out * out
        return (u, y, w) if self.facing < 2 else (w, y, u)

    def panel(self, u0, u1, y0, y1, mat, density, out=0.0, turned=False):
        p = [self.point(u0, y0, out), self.point(u1, y0, out), self.point(u1, y1, out), self.point(u0, y1, out)]
        # Seen from outside the points must run against the clock.
        quad(p if self.facing in (1, 2) else p[::-1], mat, density, 'turned' if turned else None)

    def box(self, u0, u1, y0, y1, d, mat, density=0.45, start=0.0, skip=(), turned=False):
        p, q = self.point(u0, y0, start), self.point(u1, y1, d)
        lo, hi = [min(p[i], q[i]) for i in range(3)], [max(p[i], q[i]) for i in range(3)]
        back = {'north': 'south', 'south': 'north', 'west': 'east', 'east': 'west'}[self.name]
        box(lo, hi, mat, density, skip=(*skip, back) if start < 0.02 else skip, turned=turned)


    def holed(self, y0, y1, mat, density, out=0.0, turned=False):
        """The wall between two heights, with an opening wherever a window or a door was put."""
        mine = [(max(a, self.a), min(b, self.b), max(c, y0), min(d, y1)) for a, b, c, d in self.holes if a < self.b and b > self.a and c < y1 and d > y0]
        us, ys = sorted({self.a, self.b, *(v for h in mine for v in h[:2])}), sorted({y0, y1, *(v for h in mine for v in h[2:])})
        for v0, v1 in zip(ys, ys[1:]):
            start = None
            for u0, u1 in zip(us, us[1:]):
                open_ = any(a <= u0 and u1 <= b and c <= v0 and v1 <= d for a, b, c, d in mine)
                if open_ and start is not None:
                    self.panel(start, u0, v0, v1, mat, density, out, turned)
                    start = None
                elif not open_ and start is None:
                    start = u0
            if start is not None:
                self.panel(start, self.b, v0, v1, mat, density, out, turned)

    def inside(self, u0, u1, y0, y1, deep, mat, density=0.5, foot=True, out=0.0):
        """The four sides of an opening in the wall."""
        p = self.point
        along, off = np.subtract(p(1, 0, 0), p(0, 0, 0)), (0, 1, 0)
        for u, t in ((u0, along), (u1, -along)):
            quad_to([p(u, y0, out), p(u, y0, -deep), p(u, y1, -deep), p(u, y1, out)], t, mat, density)
        for y, t in ((y1, (0, -1, 0)), *(((y0, off),) if foot else ())):
            quad_to([p(u0, y, out), p(u1, y, out), p(u1, y, -deep), p(u0, y, -deep)], t, mat, density)


def frame(s, u, w, y0, y1, d, t, mat, foot=True):
    s.box(u - w / 2 - t, u - w / 2, y0, y1 + t, d, mat)
    s.box(u + w / 2, u + w / 2 + t, y0, y1 + t, d, mat)
    s.box(u - w / 2, u + w / 2, y1, y1 + t, d, mat)
    if foot:
        s.box(u - w / 2 - t - 0.05, u + w / 2 + t + 0.05, y0 - 0.07, y0, d + 0.05, mat)


def pane(s, a, b, y0, y1, deep, wood, bars=(1, 1), curtain=True):
    """Glass behind the wall, in a frame of its own. bars: how many pieces wide and high."""
    t, back = 0.055, -deep
    s.panel(a, b, y0, y1, 'glass', 0.3, back + 0.004)
    if curtain and more.random() < 0.6:
        roll, w = more.random(), b - a
        if roll < 0.55:
            for k, wide in ((a, more.uniform(0.18, 0.42) * w), (b, -more.uniform(0.18, 0.42) * w)):
                # Folds: strips that are alternately a little nearer.
                n = 4
                for i in range(n):
                    p, q = k + wide * i / n, k + wide * (i + 1) / n
                    out0, out1 = (0.006, 0.016) if i % 2 == 0 else (0.016, 0.006)
                    quad_to([s.point(p, y0, back + out0), s.point(q, y0, back + out1), s.point(q, y1, back + out1), s.point(p, y1, back + out0)], s.normal, 'curtain', 0.3)
        else:
            s.panel(a, b, y0 + (y1 - y0) * more.uniform(0.35, 0.8), y1, 'curtain', 0.3, back + 0.008)
    for p, q, c, d in ((a, a + t, y0, y1), (b - t, b, y0, y1), (a + t, b - t, y0, y0 + t), (a + t, b - t, y1 - t, y1)):
        s.box(p, q, c, d, back + 0.05, wood, 0.3, start=back)
    for i in range(1, bars[0]):
        u = a + (b - a) * i / bars[0]
        s.box(u - 0.032, u + 0.032, y0 + t, y1 - t, back + 0.045, wood, 0.3, start=back)
    for i in range(1, bars[1]):
        y = y0 + (y1 - y0) * i / bars[1]
        s.box(a + t, b - t, y - 0.016, y + 0.016, back + 0.035, wood, 0.25, start=back)


def leaves(s, u, y, out, wide, high, deep, many, size, kinds):
    """Single leaves, each a little folded, in a cloud of this size."""
    for _ in range(many):
        p = np.array((u + more.gauss(0, wide / 2.6), y + more.random() ** 0.8 * high, out + more.uniform(0, deep)))
        way, tilt, long = more.uniform(0, 2 * math.pi), more.uniform(-0.7, 0.7), size * more.uniform(0.7, 1.35)
        e = np.array((math.cos(way), math.sin(way) * 0.8, tilt)) * long
        f_ = np.array((-math.sin(way), math.cos(way), more.uniform(-0.4, 0.4))) * long * 0.34
        q = [s.point(*(p - e / 2)), s.point(*(p + f_)), s.point(*(p + e / 2)), s.point(*(p - f_))]
        mat = more.choice(kinds)
        quad_to(q, s.normal, mat, 0.22)


def ivy(s, u, wide, high, many, top=0.0):
    """Climbs from the ground, or hangs from above if top is given."""
    for _ in range(many // 14):
        x, y, way = u + more.uniform(-wide, wide) * 0.25, top or 0.05, more.gauss(0, 0.5)
        reach = high * more.uniform(0.35, 1)
        for i in range(14):
            way += more.gauss(0, 0.35)
            x += math.sin(way) * reach / 14 * 1.1
            y += (-1 if top else 1) * abs(math.cos(way)) * reach / 14
            x = min(max(x, s.a + 0.08, u - wide), s.b - 0.08, u + wide)
            leaves(s, x, y, 0.012, 0.16, 0.14, 0.055, 2, 0.085, ('leaf-0', 'leaf-0', 'leaf-0', 'leaf-1', 'leaf-1', 'leaf-2'))


def slats(s, a, b, y0, y1, mat):
    """One wing of a shutter: a frame, and boards between that lie aslant."""
    t, d = 0.055, 0.045
    for p, q, c, e in ((a, a + t, y0, y1), (b - t, b, y0, y1), (a + t, b - t, y0, y0 + t), (a + t, b - t, y1 - t, y1), (a + t, b - t, (y0 + y1) / 2 - t / 2, (y0 + y1) / 2 + t / 2)):
        s.box(p, q, c, e, d, mat, 0.35, start=0.012)
    s.panel(a + t, b - t, y0 + t, y1 - t, 'black', 0.2, 0.014)
    n = max(3, round((y1 - y0) / 0.085))
    for i in range(n):
        y = y0 + t + (y1 - y0 - 2 * t) * i / n
        h = (y1 - y0 - 2 * t) / n
        quad_to([s.point(a + t, y, 0.040), s.point(b - t, y, 0.040), s.point(b - t, y + h * 0.98, 0.018), s.point(a + t, y + h * 0.98, 0.018)], s.normal, mat, 0.25)


def window(s, u, y0, w, h, st, shutters, deep=0.13):
    a, b, y1 = u - w / 2, u + w / 2, y0 + h
    s.holes.append((a, b, y0, y1))
    s.inside(a, b, y0, y1, deep, st.get('wall', 'wall-1'), 0.45)
    pane(s, a, b, y0, y1, deep, 'white' if not shutters or more.random() < 0.6 else 'wood', (2, 3) if h > 1 else (2, 2))
    # A flat band of render round it, and a sill of stone with a nose.
    for p, q, c, d in ((a - 0.11, a, y0, y1 + 0.11), (b, b + 0.11, y0, y1 + 0.11), (a, b, y1, y1 + 0.11)):
        s.box(p, q, c, d, 0.018, st['trim'], 0.4)
    s.box(a - 0.15, b + 0.15, y0 - 0.085, y0, 0.085, 'stone' if 'stone' in M else st['trim'], 0.45)
    if shutters:
        for k in (-1, 1):
            p = u + k * (w / 2 + 0.125)
            q = p + k * w * 0.48
            slats(s, min(p, q), max(p, q), y0 - 0.02, y1 + 0.02, st['shutter'])
            s.box(p - 0.015, p + 0.015, y0 + 0.2, y0 + 0.26, 0.055, 'iron', 0.2, start=0.012)
    if HARBOUR or y0 < 3.5:
        return
    roll = more.random()
    if roll < 0.30:
        # Flowers.
        s.box(a + 0.02, b - 0.02, y0 + 0.005, y0 + 0.16, 0.075, 'clay', 0.4, start=-0.06)
        kinds = ('leaf-0', 'leaf-1', 'leaf-1', *more.choice((('cloth-0',), ('cloth-3',), ('white',), ('cloth-0', 'white'))))
        leaves(s, u, y0 + 0.13, -0.04, w * 0.72, 0.20, 0.16, 90, 0.075, kinds)
        leaves(s, u, y0 - 0.10, 0.07, w * 0.72, 0.24, 0.07, 45, 0.07, kinds)
    elif roll < 0.48:
        # A low railing of iron.
        for y in (y0 + 0.08, y0 + 0.52):
            s.box(a - 0.03, b + 0.03, y, y + 0.025, 0.105, 'iron', 0.25, start=0.08)
        for i in range(9):
            x = a + (b - a) * i / 8
            s.box(x - 0.008, x + 0.008, y0 + 0.08, y0 + 0.52, 0.10, 'iron', 0.2, start=0.084)


def house(s, st, y1, ends):
    """ends says whether the building ends there at a corner that sticks out."""
    face(s, st, y1, ends)
    # Last, because only now it is known where the openings are.
    s.holed(0.55, 3.2, st['wall'], 1.0)
    s.holed(3.2, y1, st['wall'], 0.62)
    a, b = s.a - (0.03 if ends[0] else 0), s.b + (0.03 if ends[1] else 0)
    doors = sorted(h[:2] for h in s.holes if h[2] == 0)
    for p, q in zip([a, *(d[1] for d in doors)], [*(d[0] for d in doors), b]):
        # Round a corner the next wall covers the end of this one. Two faces in one place would turn black.
        caps = [c for c, there in zip(('west', 'east') if s.facing < 2 else ('north', 'south'), (p == a and ends[0], q == b and ends[1])) if there]
        s.box(p, q, 0, 0.55, 0.03, 'blocks', 0.9, skip=['bottom', *caps])
    if st['quoins']:
        for end, k in ((s.a, 0), (s.b, 1)):
            if not ends[k]:
                continue
            y, i = 0.55, s.facing // 2
            while y < y1 - 0.5:
                w = 0.46 if i % 2 else 0.28
                s.box(end if k == 0 else end - w, end + w if k == 0 else end, y + 0.008, y + 0.30, 0.022, 'stone', 0.5)
                y, i = y + 0.308, i + 1


def face(s, st, y1, ends):
    """Everything on the wall of a house."""
    long = s.b - s.a
    s.box(s.a, s.b, y1 - 0.24, y1 - 0.06, 0.09, st['trim'], 0.35)
    s.box(s.a, s.b, y1 - 0.34, y1 - 0.24, 0.045, st['trim'], 0.3)
    s.box(s.a, s.b, 3.24, 3.33, 0.03, st['trim'], 0.35)
    if long > 5 and more.random() < 0.75:
        # A cable that somebody fixed to the wall.
        y = 3.40 + more.uniform(0, 0.12)
        n = max(2, round(long / 1.1))
        for i in range(n):
            hang(s.point(s.a + long * i / n, y, 0.016), s.point(s.a + long * (i + 1) / n, y, 0.016), 0.02, 0.006, 'black', 3)
    if ends[0] and long > 5:
        tube(s.point(s.a + 0.16, 0.3, 0.07), s.point(s.a + 0.16, y1 - 0.1, 0.07), 0.045, 'galvanised', 7)
    if y1 > 4 and more.random() < 0.20:
        k = more.choice((0, 1))
        ivy(s, s.a + 0.5 if k == 0 else s.b - 0.5, 0.95, more.uniform(2.6, y1 - 0.4), 560)
    n = max(1, round(long / 2.7))
    if long < 3.2:
        # A narrow end: one small window high up, or nothing.
        if random.random() < 0.7:
            window(s, (s.a + s.b) / 2, 4.0, 0.7, 1.05, st, False)
        return
    door = random.randrange(n) if random.random() < 0.8 else -1
    for i in range(n):
        u = s.a + long * (i + 0.5) / n
        if y1 >= 5.9:
            window(s, u, 3.95, 0.95, 1.4, st, random.random() < 0.85)
        if i == door:
            wide = random.choice((1.05, 1.05, 2.0)) if long / n > 2.6 else 1.05
            top = 2.25 if wide < 1.5 else 2.5
            deep = 0.14
            s.holes.append((u - wide / 2, u + wide / 2, 0, top))
            s.inside(u - wide / 2, u + wide / 2, 0, top, deep, 'stone', 0.6, foot=False, out=0.03)
            s.box(u - wide / 2, u + wide / 2, 0, 0.035, 0.03, 'stone', 0.6, start=-deep, skip=['bottom'])
            s.panel(u - wide / 2, u + wide / 2, 0.035, top, st['shutter'], 0.8, -deep)
            # Boards side by side, with a dark gap between two of them.
            for j in range(1, round(wide / 0.17)):
                x = u - wide / 2 + wide * j / round(wide / 0.17)
                s.panel(x - 0.004, x + 0.004, 0.035, top, 'black', 0.2, -deep + 0.0015)
            frame(s, u, wide, 0, top, 0.05, 0.17, 'stone', False)
            s.box(u - 0.11, u + 0.11, top - 0.03, top + 0.24, 0.075, 'stone', 0.5)
            for j in range(1, 3 if wide < 1.5 else 4):
                y = top * j / (3 if wide < 1.5 else 4)
                s.box(u - wide / 2 + 0.03, u + wide / 2 - 0.03, y - 0.055, y + 0.055, -deep + 0.03, st['shutter'], 0.4, start=-deep)
                s.box(u - wide / 2, u - wide / 2 + 0.34, y - 0.02, y + 0.02, -deep + 0.038, 'iron', 0.25, start=-deep + 0.03)
            s.box(u + wide / 2 - 0.16, u + wide / 2 - 0.10, 0.94, 1.16, -deep + 0.012, 'iron', 0.3, start=-deep)
            tube(s.point(u + wide / 2 - 0.13, 1.08, -deep + 0.055), s.point(u + wide / 2 - 0.25, 1.08, -deep + 0.055), 0.011, 'iron', 6)
            if random.random() < 0.45:
                # A sun cloth above the door, over everybody's head.
                cloth, d, w = f'cloth-{random.randrange(4)}', 0.95, wide / 2 + 0.55
                stripes = round(w * 2 / 0.3)
                for j in range(stripes):
                    p, q = u - w + 2 * w * j / stripes, u - w + 2 * w * (j + 1) / stripes
                    mat = cloth if j % 2 == 0 else 'cloth-1'
                    pts = [s.point(p, 2.62, d), s.point(q, 2.62, d), s.point(q, 3.1, 0.02), s.point(p, 3.1, 0.02)]
                    pts = pts if s.facing in (1, 2) else pts[::-1]
                    quad(pts, mat, 0.5)
                    quad([(x, y - 0.012, z) for x, y, z in pts[::-1]], mat, 0.3)
                    s.box(p, q, 2.44, 2.62, d, mat, 0.3, start=d - 0.012)
                for k in (-1, 1):
                    tube(s.point(u + k * (w - 0.06), 2.62, d - 0.05), s.point(u + k * (w - 0.06), 2.5, 0.01), 0.012, 'steel', 5)
            else:
                lantern(s, u + wide / 2 + 0.42, 2.35)
        elif random.random() < 0.62:
            window(s, u, 1.12, 0.85, 1.25, st, random.random() < 0.6)


def lantern(s, u, y):
    s.box(u - 0.02, u + 0.02, y + 0.24, y + 0.28, 0.24, 'black', 0.25)
    s.box(u - 0.07, u + 0.07, y - 0.02, y + 0.20, 0.27, 'lamp', 0.25, start=0.13)
    s.box(u - 0.09, u + 0.09, y + 0.20, y + 0.24, 0.29, 'black', 0.25, start=0.11)


numbers = iter(random.sample(range(1, 100), 99))


def store(s, st, y1, ends):
    """A warehouse: a concrete foot, steel sheet above it, roller doors and a strip of windows."""
    long, foot = s.b - s.a, 1.0
    gates(s, st, y1, ends)
    s.holed(0.10, foot, 'concrete', 1.0)
    s.holed(foot, 3.4, st['wall'], 1.0, 0.012)
    s.holed(3.4, y1, st['wall'], 0.6, 0.012)
    low = sorted(h[:2] for h in s.holes if h[2] == 0)
    for p, q in zip([s.a, *(d[1] for d in low)], [*(d[0] for d in low), s.b]):
        s.box(p, q, 0, 0.10, 0.02, 'steel', 0.5, skip=['bottom'])
        s.box(p, q, foot - 0.03, foot + 0.05, 0.03, 'galvanised', 0.4)


def machine(s, u, y):
    """A cooler for the air inside, on two brackets, over everybody's head."""
    w, h, d = 0.46, 0.33, 0.36
    s.box(u - w, u + w, y - h, y + h, d, 'white', 0.5, start=0.06)
    ring = [(0.25 * math.cos(math.pi * k / 8), 0.25 * math.sin(math.pi * k / 8)) for k in range(17)]
    for (a, b), (c, e) in zip(ring, ring[1:]):
        quad_to([s.point(u - 0.12, y, d + 0.003), s.point(u - 0.12 + a, y + b, d + 0.003), s.point(u - 0.12 + c, y + e, d + 0.003)], s.normal, 'black', 0.2)
    for r in (0.08, 0.15, 0.22):
        for k in range(12):
            p, q = 2 * math.pi * k / 12, 2 * math.pi * (k + 1) / 12
            tube(s.point(u - 0.12 + r * math.cos(p), y + r * math.sin(p), d + 0.012), s.point(u - 0.12 + r * math.cos(q), y + r * math.sin(q), d + 0.012), 0.005, 'galvanised', 4)
    for k in (-0.3, 0.3):
        s.box(u + k - 0.02, u + k + 0.02, y - h - 0.05, y - h, d, 'steel', 0.3)
        tube(s.point(u + k, y - h - 0.04, d - 0.03), s.point(u + k, y - h - 0.34, 0.02), 0.014, 'steel', 5)
    tube(s.point(u + w - 0.06, y - h + 0.08, 0.09), s.point(u + w - 0.06, y - h - 0.75, 0.05), 0.016, 'black', 6)


def grille(s, u, y, w, h):
    s.panel(u - w / 2, u + w / 2, y - h / 2, y + h / 2, 'black', 0.3, 0.016)
    frame(s, u, w, y - h / 2, y + h / 2, 0.055, 0.04, 'galvanised')
    n = max(3, round(h / 0.075))
    for i in range(n):
        c = y - h / 2 + h * i / n
        quad_to([s.point(u - w / 2, c, 0.050), s.point(u + w / 2, c, 0.050), s.point(u + w / 2, c + h / n * 0.9, 0.020), s.point(u - w / 2, c + h / n * 0.9, 0.020)], s.normal, 'galvanised', 0.25)


def gates(s, st, y1, ends):
    """Everything on the wall of a warehouse."""
    long, foot = s.b - s.a, 1.0
    if long > 5:
        # A steel tube for cables along the whole wall, with boxes where they branch off.
        y = 3.78
        tube(s.point(s.a + 0.1, y, 0.045), s.point(s.b - 0.1, y, 0.045), 0.016, 'galvanised', 6)
        for u in np.arange(s.a + 0.8, s.b - 0.4, 1.6):
            s.box(u - 0.02, u + 0.02, y - 0.03, y + 0.03, 0.065, 'galvanised', 0.2)
        u = s.a + long * more.uniform(0.3, 0.7)
        s.box(u - 0.08, u + 0.08, y - 0.08, y + 0.08, 0.085, 'galvanised', 0.35)
    if ends[0] and long > 5 and more.random() < 0.6:
        # A ladder to the roof. It begins over everybody's head.
        u = s.a + 0.55
        for k in (-0.21, 0.21):
            tube(s.point(u + k, 2.45, 0.15), s.point(u + k, y1 + 0.5, 0.15), 0.02, 'yellow', 6)
            for y in np.arange(2.7, y1, 1.1):
                tube(s.point(u + k, y, 0.15), s.point(u + k, y, 0.0), 0.012, 'galvanised', 5)
        for y in np.arange(2.55, y1 + 0.3, 0.29):
            tube(s.point(u - 0.21, y, 0.15), s.point(u + 0.21, y, 0.15), 0.012, 'galvanised', 5)
    s.box(s.a, s.b, y1 - 0.22, y1 + 0.06, 0.07, 'galvanised', 0.35)
    for k, u in ((0, s.a), (1, s.b)):
        if ends[k]:
            s.box(u - 0.06 if k else u, u if k else u + 0.06, 0, y1, 0.035, 'galvanised', 0.4)
            for i in range(6):
                s.box(u - 0.07 if k else u, u if k else u + 0.07, 0.12 + i * 0.18, 0.30 + i * 0.18, 0.045, 'yellow' if i % 2 == 0 else 'black', 0.4)
    if ends[1] and long > 5:
        tube(s.point(s.b - 0.32, 0.1, 0.09), s.point(s.b - 0.32, y1 - 0.1, 0.09), 0.055, 'galvanised', 7)
    n = max(1, round(long / 4.6))
    if long < 3.5:
        if random.random() < 0.5:
            s.box((s.a + s.b) / 2 - 0.35, (s.a + s.b) / 2 + 0.35, 1.25, 2.05, 0.14, 'galvanised', 0.6)
            s.box((s.a + s.b) / 2 - 0.10, (s.a + s.b) / 2 + 0.10, 1.70, 1.88, 0.145, 'yellow', 0.4, start=0.139)
        return
    for i in range(n):
        u = s.a + long * (i + 0.5) / n
        w = min(3.1, long / n - 1.0)
        roll = random.random()
        if roll < 0.62 and w > 1.6:
            deep = 0.17
            s.holes.append((u - w / 2, u + w / 2, 0, 3.1))
            s.inside(u - w / 2, u + w / 2, 0, 3.1, deep, 'concrete', 0.6, foot=False, out=0.012)
            quad_to([s.point(u - w / 2, 0.002, 0.02), s.point(u + w / 2, 0.002, 0.02), s.point(u + w / 2, 0.002, -deep), s.point(u - w / 2, 0.002, -deep)], (0, 1, 0), 'steel', 0.6)
            s.panel(u - w / 2, u + w / 2, 0, 3.1, st['shutter'], 0.9, -deep, turned=True)
            for k in (-1, 1):
                x = u + k * (w / 2 - 0.045)
                s.box(x - 0.045, x + 0.045, 0, 3.1, -deep + 0.055, 'steel', 0.35, start=-deep, skip=['bottom'])
            frame(s, u, w, 0, 3.1, 0.085, 0.13, 'yellow' if random.random() < 0.3 else 'steel', False)
            s.box(u - w / 2 - 0.1, u + w / 2 + 0.1, 3.23, 3.55, 0.20, 'galvanised', 0.4)
            s.box(u - w / 2, u + w / 2, 0, 0.09, -deep + 0.03, 'black', 0.4, start=-deep, skip=['bottom'])
            # A lamp on an arm over the gate.
            tube(s.point(u + w / 2 + 0.3, 3.70, 0.02), s.point(u + w / 2 + 0.3, 3.86, 0.34), 0.016, 'steel', 6)
            s.box(u + w / 2 + 0.18, u + w / 2 + 0.42, 3.76, 3.86, 0.50, 'steel', 0.3, start=0.28)
            if more.random() < 0.5:
                machine(s, u - w / 2 + 0.3, 4.32) if y1 > 5.2 else None
            sign(f'{next(numbers):02d}', s.point(u, 4.15, 0.024), 0.62, s.name, 'letters')
        elif roll < 0.85:
            s.holes.append((u - 0.5, u + 0.5, 0, 2.15))
            s.inside(u - 0.5, u + 0.5, 0, 2.15, 0.10, 'concrete', 0.5, foot=False, out=0.012)
            s.box(u - 0.5, u + 0.5, 0, 0.03, 0.02, 'concrete', 0.5, start=-0.10, skip=['bottom'])
            s.panel(u - 0.5, u + 0.5, 0.03, 2.15, 'door', 0.8, -0.10)
            s.panel(u - 0.17, u + 0.17, 1.35, 1.95, 'glass', 0.4, -0.097)
            frame(s, u, 0.34, 1.35, 1.95, -0.088, 0.03, 'steel', False)
            s.panel(u - 0.42, u + 0.42, 0.06, 0.34, 'galvanised', 0.5, -0.0975)
            frame(s, u, 1.0, 0, 2.15, 0.06, 0.09, 'galvanised', False)
            s.box(u + 0.34, u + 0.42, 0.98, 1.16, -0.088, 'galvanised', 0.3, start=-0.10)
            tube(s.point(u + 0.38, 1.10, -0.045), s.point(u + 0.25, 1.10, -0.045), 0.011, 'galvanised', 6)
            if y1 > 5.2 and more.random() < 0.7:
                grille(s, u, 3.15, 0.9, 0.5) if more.random() < 0.5 else machine(s, u, 3.25)
            s.box(u - 0.2, u + 0.2, 2.42, 2.52, 0.24, 'steel', 0.3)
            s.box(u - 0.17, u + 0.17, 2.40, 2.42, 0.22, 'lamp', 0.3, start=0.04)
        if y1 > 5 and long / n > 2.4:
            w = long / n - 0.9
            s.holes.append((u - w / 2, u + w / 2, 4.75, 5.55))
            s.inside(u - w / 2, u + w / 2, 4.75, 5.55, 0.12, 'galvanised', 0.4, out=0.012)
            m_ = max(2, round(w / 0.9)) * 2
            for j in range(m_):
                # Old panes: some are dusty, one or the other is gone.
                p, q, roll = u - w / 2 + w * j / m_, u - w / 2 + w * (j + 1) / m_, more.random()
                s.panel(p, q, 4.75, 5.15, 'black' if roll < 0.07 else 'curtain' if roll < 0.28 else 'glass', 0.3, -0.11)
                roll = more.random()
                s.panel(p, q, 5.15, 5.55, 'black' if roll < 0.07 else 'curtain' if roll < 0.22 else 'glass', 0.3, -0.11)
            s.box(u - w / 2, u + w / 2, 5.135, 5.165, -0.085, 'steel', 0.25, start=-0.11)
            frame(s, u, w, 4.75, 5.55, 0.05, 0.06, 'galvanised')
            for j in range(1, m_):
                x = u - w / 2 + w * j / m_
                s.box(x - (0.02 if j % 2 == 0 else 0.011), x + (0.02 if j % 2 == 0 else 0.011), 4.75, 5.55, -0.08, 'steel', 0.3, start=-0.11)


def ship(s):
    """The quay side of a ship: a hull as high as the wall that stops the players."""
    a, b, top = s.a, s.b, TALL
    s.panel(a, b, 0, 0.9, 'hull-low', 1.0)
    s.panel(a, b, 0.9, top, 'hull', 0.8)
    s.box(a, b, 0.86, 0.98, 0.012, 'white', 0.4)
    for y in (2.6, 4.3):
        s.box(a, b, y, y + 0.05, 0.012, 'hull', 0.3)
    for x in np.arange(a + 1.5, b, 3.0):
        s.box(x, x + 0.04, 0.9, top, 0.010, 'hull', 0.3)
    s.box(a, b, top - 0.18, top + 0.12, 0.10, 'hull', 0.4)
    for x in np.arange(a, b + 0.1, 1.5):
        tube((x, top, s.line + 0.25), (x, top + 1.05, s.line + 0.25), 0.022, 'white', 5)
    for y in (0.55, 1.05):
        tube((a, top + y, s.line + 0.25), (b, top + y, s.line + 0.25), 0.018, 'white', 5)
    sign('MERIDIAN STAR', s.point((a + b) / 2, 5.25, 0.012), 0.75, s.name, 'letters')
    for x in np.arange(a + 1.2, b, 2.4):
        # Round windows in a ring of bolts.
        ring = [(0.17 * math.cos(math.pi * k / 7), 0.17 * math.sin(math.pi * k / 7)) for k in range(15)]
        for (p, q), (m_, n_) in zip(ring, ring[1:]):
            quad_to([s.point(x, 3.55, 0.008), s.point(x + p, 3.55 + q, 0.008), s.point(x + m_, 3.55 + n_, 0.008)], s.normal, 'glass', 0.25)
            quad_to([s.point(x + p, 3.55 + q, 0.02), s.point(x + m_, 3.55 + n_, 0.02), s.point(x + m_ * 1.3, 3.55 + n_ * 1.3, 0.02), s.point(x + p * 1.3, 3.55 + q * 1.3, 0.02)], s.normal, 'galvanised', 0.25)
    # How deep she lies in the water, and holes through which the deck runs dry.
    for x in (a + 0.7, b - 0.7):
        for i, mark in enumerate(('2', '4', '6', '8')):
            sign(mark, s.point(x, 1.25 + i * 0.5, 0.012), 0.2, s.name, 'letters')
    for x in np.arange(a + 2.6, b, 4.8):
        s.panel(x - 0.16, x + 0.16, top - 0.42, top - 0.32, 'black', 0.3, 0.012)
    # Rubber blocks on the quay wall.
    for x in np.arange(a + 2, b, 4.0):
        s.box(x - 0.22, x + 0.22, 0.2, 1.5, 0.16, 'black', 0.5)
    # The load on deck.
    for i, x in enumerate(np.arange(a, b - 0.1, 2.5)):
        for y in range(random.choice((1, 2, 2, 3))):
            steel_box((x + 0.04, top + 0.4 + y * 2.6, s.line + 1.6), (x + 2.46, top + 3.0 + y * 2.6, s.line + 7.6), f'box-{random.randrange(6)}', 0.22, ('north', 'south', 'west', 'east', 'top'), simple=True)


def garden_wall(s, y1):
    s.panel(s.a, s.b, 0, y1, 'blocks', 0.95)


def steel_box(lo, hi, mat, density=0.8, sides=('north', 'south', 'west', 'east', 'top'), simple=False):
    """A shipping container."""
    (x0, y0, z0), (x1, y1, z1) = lo, hi
    d, w = 0.035, 0.13
    gone = [f for f in ('north', 'south', 'west', 'east', 'top', 'bottom') if f not in sides]
    box((x0 + d, y0 + 0.02, z0 + d), (x1 - d, y1 - 0.02, z1 - d), mat, density, skip=gone)
    if simple:
        return
    for x in (x0, x1 - w):
        for z in (z0, z1 - w):
            box((x, y0, z), (x + w, y1 - 0.01, z + w), mat, 0.4, skip=['bottom', 'top'])
    for a, b in ((y0, y0 + w), (y1 - w - 0.01, y1 - 0.01)):
        for z, f in ((z0, 'north'), (z1 - w, 'south')):
            if f in sides:
                box((x0 + w, a, z), (x1 - w, b, z + w), mat, 0.4, skip=['west', 'east'])
        for x, f in ((x0, 'west'), (x1 - w, 'east')):
            if f in sides:
                box((x, a, z0 + w), (x + w, b, z1 - w), mat, 0.4, skip=['north', 'south'])
    # Cast corners with a hole for the crane, a little thicker than the posts.
    for x, ex in ((x0, 'west'), (x1, 'east')):
        for z, ez in ((z0, 'north'), (z1, 'south')):
            for y in (y0, y1 - 0.13):
                for (lo_, hi_), f_ in ((((x - 0.006 if x == x0 else x - 0.17, y, z - 0.006 if z == z0 else z), (x + 0.17 if x == x0 else x + 0.006, y + 0.12, z if z == z0 else z + 0.006)), ez),
                                       (((x - 0.006 if x == x0 else x, y, z - 0.006 if z == z0 else z - 0.17), (x if x == x0 else x + 0.006, y + 0.12, z + 0.17 if z == z0 else z + 0.006)), ex)):
                    if f_ in sides:
                        box(lo_, hi_, mat, 0.3)
                if ez in sides:
                    t = Side(0 if ez == 'north' else 1, z, 0, 0)
                    u = x + 0.085 * (1 if x == x0 else -1)
                    t.panel(u - 0.038, u + 0.038, y + 0.035, y + 0.085, 'black', 0.2, 0.0075)
                if ex in sides:
                    t = Side(2 if ex == 'west' else 3, x, 0, 0)
                    u = z + 0.085 * (1 if z == z0 else -1)
                    t.panel(u - 0.038, u + 0.038, y + 0.035, y + 0.085, 'black', 0.2, 0.0075)
    along_x = x1 - x0 > z1 - z0
    # The name of a line that does not exist, and the number of the box.
    ink = 'letters-dark' if mat in ('box-4', 'box-1') else 'letters'
    code = f"{more.choice(('MRDU', 'OSHU', 'VNTU', 'KSTU'))} {more.randrange(100000, 999999)} {more.randrange(10)}"
    line = more.choice(('OSTHAVN', 'VANTARO', 'KESTREL LINE', 'SALTWIND', None, None))
    for f_, facing, w_, a, b in ((('north', 0, z0, x0, x1), ('south', 1, z1, x0, x1)) if along_x else (('west', 2, x0, z0, z1), ('east', 3, x1, z0, z1))):
        if f_ not in sides or b - a < 3:
            continue
        t = Side(facing, w_, a, b)
        right = 1 if facing in (1, 2) else -1
        end = b if right == 1 else a
        sign(code, t.point(end - right * 1.05, y1 - 0.36, -0.029), 0.13, t.name, ink)
        sign('MAX. GROSS 30 480 KG', t.point(end - right * 0.95, y1 - 0.56, -0.029), 0.055, t.name, ink)
        if line:
            sign(line, t.point((a + b) / 2 - right * (0.4 if b - a > 5 else 0), y0 + (y1 - y0) * 0.50, -0.029), min(0.60, (b - a) / len(line) * 0.72), t.name, ink)
        # Pockets for the forks of a lifter.
        for q in (-0.9, 0.9):
            t.panel((a + b) / 2 + q - 0.18, (a + b) / 2 + q + 0.18, y0 + 0.005, y0 + 0.115, 'black', 0.3, 0.002)
    # Doors on the short ends: smooth sheets, four locking bars and their handles.
    ends = (('west', 2, x0, z0, z1), ('east', 3, x1, z0, z1)) if along_x else (('north', 0, z0, x0, x1), ('south', 1, z1, x0, x1))
    f, facing, line, a, b = ends[random.randrange(2)]
    if f not in sides:
        return
    s = Side(facing, line, a, b)
    s.panel(a + w, b - w, y0 + w, y1 - w, mat, 0.6, -0.028, turned=True)
    s.box((a + b) / 2 - 0.02, (a + b) / 2 + 0.02, y0 + w, y1 - w, -0.012, 'black', 0.3, start=-0.028)
    for u in (0.2, 0.4, 0.6, 0.8):
        p = a + w + (b - a - 2 * w) * u
        tube(s.point(p, y0 + 0.1, -0.008), s.point(p, y1 - 0.12, -0.008), 0.016, 'galvanised', 6)
        s.box(p - 0.02, p + 0.22, y0 + 1.05, y0 + 1.09, 0.012, 'galvanised', 0.3, start=-0.012)
        for y in (y0 + 0.20, y0 + 0.75, y1 - 0.75, y1 - 0.22):
            s.box(p - 0.035, p + 0.035, y - 0.03, y + 0.03, 0.006, 'galvanised', 0.2, start=-0.026)
    for u in (a + w, b - w):
        for i in range(4):
            y = y0 + w + 0.15 + (y1 - y0 - 2 * w - 0.3) * i / 3
            s.box(u - 0.05, u + 0.05, y - 0.05, y + 0.05, 0.004, mat, 0.25, start=-0.02)
    half = (a + b) / 2 + (1 if facing in (1, 2) else -1) * (b - a) * 0.24
    sign(code[:4], s.point(half, y1 - 0.42, -0.024), 0.12, s.name, ink)
    sign(code[5:], s.point(half, y1 - 0.60, -0.024), 0.12, s.name, ink)
    s.box(half - 0.14, half + 0.14, y0 + 1.25, y0 + 1.45, -0.020, 'galvanised', 0.3, start=-0.027)


# ---- Walls

def runs(facing):
    """Every stretch of wall that somebody could see, as (line, a, b, y0, y1, kind, region, corner at a, corner at b)."""
    dr, dc = ((-1, 0), (1, 0), (0, -1), (0, 1))[facing]
    outer, inner = (ROWS, COLS) if facing < 2 else (COLS, ROWS)
    for i in range(outer):
        now = None
        for j in range(inner + 1):
            r, c = (i, j) if facing < 2 else (j, i)
            this = None
            if j < inner and kind[r][c]:
                y0, y1 = height(r + dr, c + dc), height(r, c)
                if y0 < y1:
                    this = (round(y0, 2), round(y1, 2), kind[r][c], region[r][c])
            if now and this != now[0]:
                (y0, y1, k, reg), start = now
                line = (NORTH if facing < 2 else WEST) + (i + (1 if facing in (1, 3) else 0)) * CELL
                base = WEST if facing < 2 else NORTH
                corner = [not at(kind, *((i, q) if facing < 2 else (q, i)), 'out') for q in (start - 1, j)]
                yield line, base + start * CELL, base + j * CELL, y0, y1, k, reg, corner
                now = None
            if this and not now:
                now = (this, j)


if HARBOUR:
    # The yard is open to the north. Two more buildings close it, just outside the plan.
    dice = random.getstate()
    for a, wall, shutter, higher in ((-10, 'wall-1', 'shutter-0', 0.8), (0, 'wall-4', 'shutter-1', 0)):
        store(Side(1, NORTH, a, a + 10), {'wall': wall, 'shutter': shutter, 'trim': 'galvanised'}, TALL + higher, (False, False))
    random.setstate(dice)

for facing in range(4):
    for line, a, b, y0, y1, k, reg, corner in runs(facing):
        s = Side(facing, line, a, b)
        if k == 'stack':
            continue
        if HARBOUR and facing == 0 and line == 30 and y0 == 0:
            # The ship is one piece, however many buildings the plan makes of it.
            if a == -12:
                ship(Side(facing, line, -12, 12))
        elif k == 'low':
            garden_wall(s, y1)
        elif y0 > 0:
            s.panel(a, b, y0, y1, style[reg]['wall'], 0.45)
            if not HARBOUR:
                s.box(a, b, y1 - 0.24, y1 - 0.06, 0.09, style[reg]['trim'], 0.3)
            else:
                s.box(a, b, y1 - 0.22, y1 + 0.06, 0.07, 'galvanised', 0.3)
        else:
            (store if HARBOUR else house)(s, style[reg], y1, corner)

for s in SOLIDS:
    if s['mat'] != 'stack':
        continue
    (x0, _, z0), (x1, top, z1) = s['min'], s['max']
    along_x = x1 - x0 >= z1 - z0
    long, wide = (x1 - x0, z1 - z0) if along_x else (z1 - z0, x1 - x0)
    pieces = max(1, round(long / 6)) if long != 8 else 1
    for i in range(round(wide / 2)):
        for j in range(pieces):
            p, q = (long * j / pieces, long * (j + 1) / pieces), (i * 2, i * 2 + 2)
            lo, hi = ((x0 + p[0], z0 + q[0]), (x0 + p[1], z0 + q[1])) if along_x else ((x0 + q[0], z0 + p[0]), (x0 + q[1], z0 + p[1]))
            seen = ['top']
            for f, (dx, dz) in (('north', (0, -1)), ('south', (0, 1)), ('west', (-1, 0)), ('east', (1, 0))):
                ring = [(lo[0] + 1 + 2 * m, lo[1] - 1 if f == 'north' else hi[1] + 1) for m in range(round((hi[0] - lo[0]) / 2))] if dz else \
                    [(lo[0] - 1 if f == 'west' else hi[0] + 1, lo[1] + 1 + 2 * m) for m in range(round((hi[1] - lo[1]) / 2))]
                if any(at(kind, round((z - NORTH - 1) / 2), round((x - WEST - 1) / 2), 'out') is None for x, z in ring):
                    seen.append(f)
            colours = random.sample([0, 1, 2, 3, 4, 5], 2)
            for t, colour in enumerate(colours):
                steel_box((lo[0], t * top / 2, lo[1]), (hi[0], (t + 1) * top / 2, hi[1]), f'box-{colour}', sides=[f for f in seen if f != 'top' or t == 1])

# ---- Roofs


def roofs():
    """Tiles that rise from every eave. The height is the distance to the nearest edge, which gives real hips and valleys."""
    n = 2
    for k, mine in enumerate(members):
        if not mine:
            continue
        cells = {(r * n + i, c * n + j) for r, c in mine for i in range(n) for j in range(n)}
        depth = {}
        ring, d = cells, 0
        # Rings of one metre. A corner of a square counts as inside when all four squares around it are.
        inside = lambda S, i, j: all(q in S for q in ((i, j), (i - 1, j), (i, j - 1), (i - 1, j - 1)))
        corners = {(i + a, j + b) for i, j in cells for a in (0, 1) for b in (0, 1)}
        left = {p for p in corners if inside(cells, *p)}
        for p in corners - left:
            depth[p] = 0
        while left:
            d += 1
            edge = {(i, j) for i, j in left if any((i + a, j + b) not in left for a in (-1, 0, 1) for b in (-1, 0, 1))}
            for p in edge:
                depth[p] = d
            left -= edge
        y, slope = style[k]['height'], 0.42
        for i, j in more.sample(sorted(p for p in depth if depth[p] in (1, 2)), min(2, len(mine) // 5)):
            x, z, h = WEST + j * CELL / n, NORTH + i * CELL / n, y + slope * depth[i, j]
            w, tall = more.uniform(0.22, 0.34), more.uniform(0.9, 1.4)
            box((x - w, h - 0.5, z - 0.22), (x + w, h + tall, z + 0.22), style[k]['wall'], 0.3, skip=['bottom'])
            box((x - w - 0.05, h + tall, z - 0.27), (x + w + 0.05, h + tall + 0.07, z + 0.27), 'stone', 0.3)
            for q in (-0.5, 0.5):
                tube((x + w * q, h + tall, z), (x + w * q, h + tall + 0.32, z), 0.075, 'tile', 7)
            if more.random() < 0.6:
                # An old aerial.
                tube((x, h + tall, z + 0.2), (x, h + tall + 1.7, z + 0.2), 0.016, 'steel', 5)
                for m_ in range(5):
                    a = 0.42 - m_ * 0.05
                    tube((x - a, h + tall + 1.62, z + 0.2 - 0.5 + m_ * 0.22), (x + a, h + tall + 1.62, z + 0.2 - 0.5 + m_ * 0.22), 0.007, 'steel', 4)
                tube((x, h + tall + 1.62, z - 0.35), (x, h + tall + 1.62, z + 0.65), 0.010, 'steel', 4)
        point = lambda i, j: (WEST + j * CELL / n, y + slope * depth[i, j], NORTH + i * CELL / n)
        for i, j in cells:
            deep = [depth[i, j], depth[i, j + 1], depth[i + 1, j + 1], depth[i + 1, j]]
            if min(deep) > 3:
                continue
            P = [point(i, j), point(i, j + 1), point(i + 1, j + 1), point(i + 1, j)]
            order = [(0, 3, 2), (0, 2, 1)] if deep[0] == deep[2] or deep[1] != deep[3] else [(0, 3, 1), (1, 3, 2)]
            for t in order:
                a, b, c = (P[q] for q in t)
                nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1])
                nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
                # The rows of tiles lie across the slope.
                uv = [(p[2], p[0]) if abs(nx) > abs(nz) else (p[0], p[2]) for p in (a, b, c)]
                flip = -1 if (nx if abs(nx) > abs(nz) else nz) > 0 else 1
                quad([a, b, c], 'tiles', 0.4, [(u, v * flip) for u, v in uv])


def eave(s, y, bend=(0, 0)):
    """The row of tiles that sticks out over the wall, and the boards below it. bend: 1 at a corner that sticks out, -1 at one that goes in."""
    out, drop = 0.42, 0.18
    a, b = s.a - bend[0] * out, s.b + bend[1] * out
    pts = [s.point(a, y - drop, out), s.point(b, y - drop, out), s.point(s.b, y, 0), s.point(s.a, y, 0)]
    uv = [(a, 0), (b, 0), (s.b, 0.46), (s.a, 0.46)]
    turn = s.facing in (1, 2)
    quad(pts if turn else pts[::-1], 'tiles', 0.5, uv if turn else uv[::-1])
    low = [(x, h - 0.05, z) for x, h, z in pts]
    quad(low[::-1] if turn else low, 'wood', 0.35)
    s.box(a, b, y - drop - 0.05, y - drop, out, 'wood', 0.3, start=out - 0.02)
    # The first row of tiles, one by one, as far as the wall goes straight.
    n = max(1, round((s.b - s.a) / 0.2))
    w, r = (s.b - s.a) / n, 0.072
    for i in range(n):
        u, lie = s.a + w * (i + 0.5), more.uniform(-0.012, 0.012)
        edge = out + 0.035 + more.uniform(-0.012, 0.012)
        ring = [(-r * math.cos(math.pi * k / 4), r * math.sin(math.pi * k / 4)) for k in range(5)]
        foot, head = y - drop + 0.012, y + 0.014
        for (p, h), (q, g) in zip(ring, ring[1:]):
            quad_to([s.point(u + p + lie, foot + h, edge), s.point(u + q + lie, foot + g, edge), s.point(u + q * 0.9, head + g, 0), s.point(u + p * 0.9, head + h, 0)],
                    (s.normal[0] + (p + q) * 4 * abs(s.normal[2]), 1, s.normal[2] + (p + q) * 4 * abs(s.normal[0])), 'tile', 0.25)
        for k in range(1, 4):
            quad_to([s.point(u + ring[0][0] + lie, foot, edge)] + [s.point(u + ring[j][0] + lie, foot + ring[j][1], edge) for j in (k, k + 1)], s.normal, 'black', 0.1)
    # Gutter with its brackets.
    tube(s.point(a, y - drop - 0.05, out + 0.05), s.point(b, y - drop - 0.05, out + 0.05), 0.05, 'zinc', 7)


if HARBOUR:
    for r in range(ROWS):
        for c in range(COLS):
            if kind[r][c] == 'store':
                x, z, y = WEST + c * CELL, NORTH + r * CELL, height(r, c)
                quad([(x, y, z), (x, y, z + 2), (x + 2, y, z + 2), (x + 2, y, z)], 'roof', 0.15)
else:
    roofs()
    for facing in range(4):
        for line, a, b, y0, y1, k, reg, corner in runs(facing):
            if k == 'house':
                dr, dc = ((-1, 0), (1, 0), (0, -1), (0, 1))[facing]
                bend = []
                for u, out in ((a - 1, corner[0]), (b + 1, corner[1])):
                    # The cell in front of the wall, one step past its end.
                    r, c = (round((line - NORTH) / 2) - (1 if facing == 1 else 0), round((u - WEST - 1) / 2)) if facing < 2 else (round((u - NORTH - 1) / 2), round((line - WEST) / 2) - (1 if facing == 3 else 0))
                    bend.append(1 if out else -1 if height(r + dr, c + dc) >= y1 else 0)
                eave(Side(facing, line, a, b), y1, bend)
            elif k == 'low':
                s = Side(facing, line, a, b)
                s.box(a, b, y1, y1 + 0.09, 0.06, 'tiles', 0.5, start=-1)
    for r in range(ROWS):
        for c in range(COLS):
            if kind[r][c] == 'low':
                x, z = WEST + c * CELL, NORTH + r * CELL
                quad([(x, 3.29, z), (x, 3.29, z + 2), (x + 2, 3.29, z + 2), (x + 2, 3.29, z)], 'tiles', 0.2)

# Roofs over passages: a room above a street, or the steel roof of the hall.
for r in range(ROWS):
    for c in range(COLS):
        s = roofed(r, c)
        if not s or kind[r][c]:
            continue
        x, z, lo, hi = WEST + c * CELL, NORTH + r * CELL, s['min'][1], s['max'][1]
        light = HARBOUR and abs(x + 1) in (8, 6) and r % 3 != 0
        if not light:
            quad([(x, lo, z), (x + 2, lo, z), (x + 2, lo, z + 2), (x, lo, z + 2)], 'roof' if HARBOUR else 'wood', 0.7)
            if HARBOUR:
                quad([(x, hi, z), (x, hi, z + 2), (x + 2, hi, z + 2), (x + 2, hi, z)], 'roof', 0.15)
        else:
            for i in range(3):
                box((x + i * 0.66, lo, z), (x + i * 0.66 + 0.05, lo + 0.12, z + 2), 'steel', 0.3)
        box((x, lo - (0.16 if HARBOUR else 0.2), z - 0.07), (x + 2, lo, z + 0.07), 'steel' if HARBOUR else 'wood', 0.4, skip=['top'])
        for facing, (dr, dc) in enumerate(((-1, 0), (1, 0), (0, -1), (0, 1))):
            if at(kind, r + dr, c + dc, 'out') or roofed(r + dr, c + dc):
                continue
            line = (z if facing == 0 else z + 2) if facing < 2 else (x if facing == 2 else x + 2)
            t = Side(facing, line, x if facing < 2 else z, (x if facing < 2 else z) + 2)
            if HARBOUR:
                t.box(t.a, t.b, lo - 0.1, hi + 0.15, 0.05, 'yellow' if lo < 5 else 'galvanised', 0.5)
            else:
                t.box(t.a, t.b, lo, lo + 0.22, 0.05, 'stone', 0.5)
                if (c + r) % 2 == 0:
                    window(t, (t.a + t.b) / 2, lo + 0.85, 0.8, 1.2, {'trim': 'white', 'shutter': 'shutter-1'}, False)
                t.holed(lo, hi + 0.2, 'wall-1', 0.7)
                eave(t, hi + 0.2)
        if not HARBOUR:
            quad([(x, hi + 0.2, z), (x, hi + 0.2, z + 2), (x + 2, hi + 0.2, z + 2), (x + 2, hi + 0.2, z)], 'tiles', 0.2)

# ---- Floor: one piece, so that its light has no seams

verts, index, faces, mats = [], {}, [], []
squares = [z['at'] for z in MAP['zones']] + ([] if HARBOUR else [[-14, -30, 10, -14], [-14, 18, 8, 28], [16, 6, 32, 18]])


def corner_of(r, c):
    if (r, c) not in index:
        index[r, c] = len(verts)
        verts.append((WEST + c * CELL, 0, NORTH + r * CELL))
    return index[r, c]


for r in range(ROWS):
    for c in range(COLS):
        if kind[r][c]:
            continue
        x, z = WEST + (c + 0.5) * CELL, NORTH + (r + 0.5) * CELL
        faces.append((corner_of(r, c), corner_of(r + 1, c), corner_of(r + 1, c + 1), corner_of(r, c + 1)))
        mats.append(1 if any(a - 0.5 <= x <= b + 0.5 and n - 0.5 <= z <= s + 0.5 for a, n, b, s in squares) else 0)
floor = lib.mesh_object('floor', verts, faces, M['floor'])
floor.data.materials.append(M['flags'])
floor.data.polygons.foreach_set('material_index', mats)
uv = floor.data.uv_layers.new(name='UVMap').data
for p in floor.data.polygons:
    for li in p.loop_indices:
        x, y, _ = floor.data.vertices[floor.data.loops[li].vertex_index].co
        m = SCALE['flags' if p.material_index else 'floor']
        uv[li].uv = (x / m, y / m)

# ---- Things that stand on the floor


def stone_box(s, mat, lip=None):
    (x0, y0, z0), (x1, y1, z1) = s['min'], s['max']
    if 'ramp' in s:
        r = s['ramp']
        low, high = (r['low'], y1) if r['dir'] == 1 else (y1, r['low'])
        quad([(x0, low, z0), (x0, low, z1), (x1, high, z1), (x1, high, z0)], lip or mat, 1.0)
        for z, flip in ((z0, False), (z1, True)):
            pts = [(x1, 0, z), (x0, 0, z), (x0, low, z), (x1, high, z)]
            quad(pts[::-1] if flip else pts, mat, 0.8)
        return
    box((x0, y0, z0), (x1, y1, z1), mat, 1.0, skip=['bottom', 'top'])
    quad([(x0, y1, z0), (x0, y1, z1), (x1, y1, z1), (x1, y1, z0)], lip or mat, 1.0)


for s in SOLIDS:
    lo, hi = s['min'], s['max']
    if s['mat'] == 'cover':
        crate(s)
    elif s['mat'] == 'platform':
        stone_box(s, 'blocks', 'flags')
    elif s['mat'] == 'fountain':
        if lo[1] > 0:
            tube(((lo[0] + hi[0]) / 2, lo[1] - 0.4, (lo[2] + hi[2]) / 2), ((lo[0] + hi[0]) / 2, hi[1] - 0.25, (lo[2] + hi[2]) / 2), 0.26, 'stone', 16)
            box((lo[0], hi[1] - 0.25, lo[2]), (hi[0], hi[1], hi[2]), 'stone', 0.7)
            continue
        t = 0.3
        box((lo[0], 0, lo[2]), (hi[0], hi[1] - 0.12, hi[2]), 'blocks', 1.0, skip=['bottom', 'top'])
        for a, b in (((lo[0], lo[2]), (hi[0], lo[2] + t)), ((lo[0], hi[2] - t), (hi[0], hi[2])), ((lo[0], lo[2] + t), (lo[0] + t, hi[2] - t)), ((hi[0] - t, lo[2] + t), (hi[0], hi[2] - t))):
            box((a[0], hi[1] - 0.12, a[1]), (b[0], hi[1], b[1]), 'stone', 0.8)
        quad([(lo[0] + t, hi[1] - 0.10, lo[2] + t), (lo[0] + t, hi[1] - 0.10, hi[2] - t), (hi[0] - t, hi[1] - 0.10, hi[2] - t), (hi[0] - t, hi[1] - 0.10, lo[2] + t)], 'water', 0.5)

barrel, drum = load('barrel_03', target=420), load('Barrel_02', target=420)
for s in SOLIDS:
    if s['mat'] == 'prop' and s['id'].startswith('barrels'):
        lo, hi = s['min'], s['max']
        long = 0 if hi[0] - lo[0] > hi[2] - lo[2] else 2
        n = max(1, round((hi[long] - lo[long]) / 0.62))
        for i in range(n):
            p = [(lo[0] + hi[0]) / 2, 0, (lo[2] + hi[2]) / 2]
            p[long] = lo[long] + (hi[long] - lo[long]) * (i + 0.5) / n
            place(random.choice((barrel, drum)), p, random.randrange(360))

# ---- Painted lines, letters and far things

LETTER_WAYS = [(z['name'], z['at']) for z in MAP['zones']]


def wayfinder(text, facing, line, u, y, height, mat):
    s = Side(facing, line, u, u)
    sign(text, s.point(u, y, 0.02), height, s.name, mat)


def way_signs():
    """Large letters on the walls round each zone, where the wall is long enough."""
    for name, (x0, z0, x1, z1) in LETTER_WAYS:
        done = 0
        for facing in range(4):
            best = None
            for line, a, b, y0, y1, k, reg, corner in runs(facing):
                if k == 'stack' or k == 'low' or y0 > 0 or b - a < 3.5 or (HARBOUR and facing == 0 and line == 30):
                    continue
                u = (a + b) / 2
                x, z = (u, line) if facing < 2 else (line, u)
                away = math.hypot(max(x0 - x, 0, x - x1), max(z0 - z, 0, z - z1))
                if away < 6 and (best is None or b - a > best[0]):
                    # Between two windows.
                    n = max(1, round((b - a) / (4.6 if HARBOUR else 2.7)))
                    best = (b - a, line, a + (b - a) * (n // 2) / n if n > 1 else a + 0.7)
            if best and done < 3:
                done += 1
                s = Side(facing, best[1], best[2] - 0.5, best[2] + 0.5)
                s.box(s.a, s.b, 2.42, 3.42, 0.10, 'white', 0.7)
                s.box(s.a - 0.03, s.b + 0.03, 2.39, 3.45, 0.08, 'black', 0.4)
                sign(name, s.point(best[2], 2.92, 0.104), 0.72, s.name, 'ink')


def lids():
    """Round covers of iron, and grates where the rain runs off. Flat on the floor: nobody stumbles."""
    free = [(r, c) for r in range(1, ROWS - 1) for c in range(1, COLS - 1) if not any(kind[r + i][c + j] or roofed(r + i, c + j) for i in (-1, 0, 1) for j in (-1, 0, 1))]
    for i, (r, c) in enumerate(more.sample(free, 14)):
        x, z = WEST + (c + 0.5) * CELL + 0.35, NORTH + (r + 0.5) * CELL - 0.3
        if any(s['min'][1] < 0.5 < s['max'][1] and s['min'][0] - 0.6 < x < s['max'][0] + 0.6 and s['min'][2] - 0.6 < z < s['max'][2] + 0.6 for s in SOLIDS if s['mat'] != 'floor'):
            continue
        if i % 2:
            for r0, r1, mat, h in ((0, 0.34, 'iron', 0.0015), (0.34, 0.40, 'black', 0.0010), (0.11, 0.14, 'black', 0.0025), (0.22, 0.25, 'black', 0.0025)):
                for k in range(20):
                    p, q = 2 * math.pi * k / 20, 2 * math.pi * (k + 1) / 20
                    ring = [(x + r1 * math.cos(p), h, z + r1 * math.sin(p)), (x + r1 * math.cos(q), h, z + r1 * math.sin(q)), (x + r0 * math.cos(q), h, z + r0 * math.sin(q)), (x + r0 * math.cos(p), h, z + r0 * math.sin(p))]
                    quad_to(ring if r0 else ring[:3], (0, 1, 0), mat, 0.4)
        else:
            quad_to([(x - 0.3, 0.001, z - 0.2), (x + 0.3, 0.001, z - 0.2), (x + 0.3, 0.001, z + 0.2), (x - 0.3, 0.001, z + 0.2)], (0, 1, 0), 'black', 0.4)
            for k in range(9):
                u = x - 0.3 + 0.6 * k / 8
                quad_to([(u - 0.022, 0.0025, z - 0.2), (u + 0.022, 0.0025, z - 0.2), (u + 0.022, 0.0025, z + 0.2), (u - 0.022, 0.0025, z + 0.2)], (0, 1, 0), 'iron', 0.4)


way_signs()
if HARBOUR:
    for r in range(0, ROWS, 2):
        for c in range(COLS):
            if not kind[r][c] and not at(kind, r - 1, c, 'out'):
                z = NORTH + r * CELL
                box((WEST + c * CELL, 0, z - 0.008), (WEST + c * CELL + 2, 0.0015, z + 0.008), 'joint', 0.3, skip=['bottom', 'north', 'south', 'east', 'west'])
    for c in range(0, COLS, 2):
        for r in range(ROWS):
            if not kind[r][c] and not at(kind, r, c - 1, 'out'):
                x = WEST + c * CELL
                box((x - 0.008, 0, NORTH + r * CELL), (x + 0.008, 0.0015, NORTH + r * CELL + 2), 'joint', 0.3, skip=['bottom', 'north', 'south', 'east', 'west'])
    # Rails of the crane, sunk into the concrete, and iron lids.
    for z in (24.5, 28.4):
        for w_, mat in ((0.075, 'black'), (0.034, 'galvanised')):
            box((-12, 0, z - w_), (12, 0.0012 if mat == 'black' else 0.0024, z + w_), mat, 0.4, skip=['bottom', 'north', 'south', 'east', 'west'])
    lids()
    # The edge of the quay.
    for i in range(24):
        box((-12 + i, 0, 29.2), (-11 + i, 0.004, 29.45), 'yellow' if i % 2 == 0 else 'black', 0.4, skip=['bottom'])
    # A bridge crane over the quay. It stands on the roofs, so nobody can walk into it.
    for x in (-19, 19):
        for z in (24.5, 28.5):
            box((x - 0.35, TALL, z - 0.35), (x + 0.35, 13, z + 0.35), 'crane', 0.35)
        box((x - 0.3, 10.2, 24.5), (x + 0.3, 10.7, 28.5), 'crane', 0.3)
    for z in (24.5, 28.5):
        box((-21, 13, z - 0.4), (21, 14.3, z + 0.4), 'crane', 0.35)
        for x in range(-20, 21, 2):
            box((x - 0.05, 13, z - 0.44), (x + 0.05, 14.3, z + 0.44), 'crane', 0.2)
    box((-3.4, 13.6, 23.9), (-0.6, 15.6, 29.1), 'galvanised', 0.35)
    for x in (-3, -1):
        for z in (25.5, 27.5):
            tube((x, 10.7, z), (x, 13.6, z), 0.03, 'black', 5)
    box((-3.3, 10.4, 24.0), (-0.7, 10.7, 29.0), 'yellow', 0.35)
    steel_box((-3.22, 7.8, 23.5), (-0.78, 10.4, 29.5), 'box-1', 0.4, ('north', 'south', 'west', 'east', 'top', 'bottom'))
    # Cranes at the next quay.
    for x, z, colour in ((-46, 58, 'crane-far'), (38, 62, 'crane-far'), (-58, -30, 'crane')):
        for dx in (-6, 6):
            for dz in (-5, 5):
                box((x + dx - 0.6, 0, z + dz - 0.6), (x + dx + 0.6, 30, z + dz + 0.6), colour, 0.06)
        box((x - 7, 18, z - 5.5), (x + 7, 19.2, z - 4.5), colour, 0.06)
        box((x - 7, 18, z + 4.5), (x + 7, 19.2, z + 5.5), colour, 0.06)
        box((x - 1.4, 29, z - 34), (x + 1.4, 31, z + 16), colour, 0.06)
        box((x - 0.5, 31, z - 5), (x + 0.5, 42, z - 4), colour, 0.06)
        for e in (-32, 14):
            tube((x, 41.5, z - 4.5), (x, 31, z + e), 0.18, colour, 5)
        box((x - 2.5, 31, z + 4), (x + 2.5, 34, z + 13), 'white', 0.06)
else:
    # The church, north of its square.
    x, z = -4, -38
    for y0, y1, w in ((0, 13, 3.2), (13, 13.5, 3.5), (13.5, 18, 2.9), (18, 18.5, 3.3)):
        box((x - w, y0, z - w), (x + w, y1, z + w), 'wall-1' if w in (3.2, 2.9) else 'stone', 0.2, skip=['bottom'])
    for f, (dx, dz) in enumerate(((0, 1), (1, 0), (-1, 0))):
        s = Side((1, 3, 2)[f], (z if dz else x) + (dz or dx) * 2.9, 0, 0)
        u = x if dz else z
        s.panel(u - 0.8, u + 0.8, 14.3, 16.8, 'black', 0.15, 0.02)
        frame(s, u, 1.6, 14.3, 16.8, 0.1, 0.22, 'stone')
    for a, b in (((-3.3, -3.3), (3.3, -3.3)), ((3.3, -3.3), (3.3, 3.3)), ((3.3, 3.3), (-3.3, 3.3)), ((-3.3, 3.3), (-3.3, -3.3))):
        quad([(x + b[0], 18.5, z + b[1]), (x + a[0], 18.5, z + a[1]), (x, 24, z)], 'tiles', 0.15)
    tube((x, 24, z), (x, 25.6, z), 0.06, 'steel', 5)
    for k in range(12):
        # The clock over the square.
        p = 2 * math.pi * k / 12
        box((x + 1.0 * math.sin(p) - 0.05, 12.0 + 1.0 * math.cos(p) - 0.05, z + 3.2), (x + 1.0 * math.sin(p) + 0.05, 12.0 + 1.0 * math.cos(p) + 0.05, z + 3.245), 'ink', 0.15)
        q = 2 * math.pi * (k + 1) / 12
        quad_to([(x, 12.0, z + 3.235), (x + 1.25 * math.sin(p), 12.0 + 1.25 * math.cos(p), z + 3.235), (x + 1.25 * math.sin(q), 12.0 + 1.25 * math.cos(q), z + 3.235)], (0, 0, 1), 'white', 0.15)
        tube((x + 1.27 * math.sin(p), 12.0 + 1.27 * math.cos(p), z + 3.23), (x + 1.27 * math.sin(q), 12.0 + 1.27 * math.cos(q), z + 3.23), 0.06, 'stone', 6)
    for turn_, long_ in ((0.72, 0.85), (-0.98, 0.58)):
        tube((x, 12.0, z + 3.26), (x + long_ * math.sin(turn_), 12.0 + long_ * math.cos(turn_), z + 3.26), 0.035, 'ink', 4)
    for y_ in (4.5, 9.6):
        box((x - 3.28, y_, z - 3.28), (x + 3.28, y_ + 0.22, z + 3.28), 'stone', 0.2)
    lids()
    # Wires from house to house.
    for a_, b_, sag in (((-14, 6.6, -6), (-10, 6.2, -5.2), 0.25), ((-8, 6.8, 9), (-8.6, 6.5, 14), 0.3), ((6, 6.5, -18), (12, 6.4, -17), 0.35), ((16, 6.6, 5), (16.4, 6.4, 11), 0.3), ((-22, 6.5, 14), (-15, 6.7, 15), 0.4), ((20, 6.6, -6), (26, 6.5, -5), 0.35)):
        hang(a_, b_, sag, 0.010, 'black', 8)
    # Washing between the houses.
    for (x0, z0), (x1, z1), y in (((-14, -1), (-10, -1), 4.7), ((-3, 6.1), (-3, 6.1), 0), ((12, 12), (16, 12), 4.5), ((8, 22), (-2, 22), 5.0), ((-20, -10), (-16, -10), 4.8), ((2, -11), (6, -11), 4.6)):
        if y == 0:
            continue
        tube((x0, y, z0), (x1, y, z1), 0.008, 'black', 4)
        x = min(x0, x1) + 0.4
        while x < max(x0, x1) - 0.7:
            w, h = random.uniform(0.35, 0.8), random.uniform(0.5, 1.0)
            for face in (1, -1):
                pts = [(x, y - h, z0 + 0.004 * face), (x + w, y - h, z0 + 0.004 * face), (x + w, y, z0 + 0.004 * face), (x, y, z0 + 0.004 * face)]
                quad(pts if face == 1 else pts[::-1], ('cloth-1', 'white', 'cloth-2', 'cloth-3', 'cloth-0')[int(x * 7) % 5], 0.3)
            x += w + random.uniform(0.08, 0.5)

# ---- Light

SUN = ({'from': (0.42, 0.80, 0.62), 'strength': 5.2, 'colour': (1.0, 0.94, 0.85), 'sky': 2.4} if HARBOUR
       else {'from': (-0.62, 0.66, 0.50), 'strength': 6.0, 'colour': (1.0, 0.85, 0.66), 'sky': 1.75})
toward = np.array(SUN['from']) / np.linalg.norm(SUN['from'])
data = bpy.data.lights.new('sun', 'SUN')
data.energy, data.color, data.angle = SUN['strength'], SUN['colour'], math.radians(0.8)
sun = bpy.data.objects.new('sun', data)
sun.rotation_euler = mathutils.Vector((toward[0], -toward[2], toward[1])).to_track_quat('Z', 'Y').to_euler()
scene.collection.objects.link(sun)
lights = [{'at': [0, 0, 0], 'size': [0, 0], 'watts': SUN['strength'], 'colour': SUN['colour'], 'sun': [round(float(v), 4) for v in toward]}]
if HARBOUR:
    hall = ROOF[0]
    for x in (-8, 0, 8):
        for z in (-4, 6):
            if at(kind, round((z - NORTH - 1) / 2), round((x - WEST - 1) / 2), None):
                continue
            y = hall['min'][1] - 0.3
            box((x - 0.75, y, z - 0.09), (x + 0.75, y + 0.07, z + 0.09), 'steel', 0.3, skip=['bottom'])
            box((x - 0.72, y - 0.015, z - 0.06), (x + 0.72, y + 0.01, z + 0.06), 'lamp', 0.2, skip=['top'])
            lib.area_light('lamp', (x, y - 0.03, z), (1.4, 0.12), 150, (1.0, 0.86, 0.68))
            lights.append({'at': [x, y - 0.03, z], 'size': [1.4, 0.12], 'watts': 150, 'colour': [1.0, 0.86, 0.68]})


def sky():
    """The colour of clear air, brighter round the sun, with own clouds. Returns the node whose strength sets how bright it is."""
    n, l = scene.world.node_tree.nodes, scene.world.node_tree.links
    bg = n['Background']
    way, split = n.new('ShaderNodeTexCoord'), n.new('ShaderNodeSeparateXYZ')
    l.new(way.outputs['Generated'], split.inputs[0])

    def calc(op, a, b=0.0, clamp=False):
        x = n.new('ShaderNodeMath')
        x.operation, x.use_clamp = op, clamp
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)):
                x.inputs[i].default_value = v
            else:
                l.new(v, x.inputs[i])
        return x.outputs[0]

    def blend(f, a, b):
        m = n.new('ShaderNodeMix')
        m.data_type = 'RGBA'
        if isinstance(f, float):
            m.inputs['Factor'].default_value = f
        else:
            l.new(f, m.inputs['Factor'])
        for s, v in zip([s for s in m.inputs if s.type == 'RGBA'], (a, b)):
            if isinstance(v, tuple):
                s.default_value = (*v, 1)
            else:
                l.new(v, s)
        return [s for s in m.outputs if s.type == 'RGBA'][0]

    up = calc('MAXIMUM', split.outputs['Z'], 0.0)
    haze = calc('POWER', calc('SUBTRACT', 1, up), 4.0)
    high, low = ((0.15, 0.33, 0.70), (0.66, 0.78, 0.90)) if HARBOUR else ((0.16, 0.33, 0.66), (0.92, 0.76, 0.58))
    air = blend(haze, high, low)
    dot = n.new('ShaderNodeVectorMath')
    dot.operation = 'DOT_PRODUCT'
    dot.inputs[1].default_value = (toward[0], -toward[2], toward[1])
    l.new(way.outputs['Generated'], dot.inputs[0])
    glow = calc('POWER', calc('MAXIMUM', dot.outputs['Value'], 0.0), 24.0)
    air = blend(calc('MULTIPLY', glow, 0.55), air, (1.5, 1.35, 1.1))
    # Clouds lie on a flat layer, so they get smaller towards the horizon.
    flat = n.new('ShaderNodeCombineXYZ')
    deep = calc('ADD', up, 0.10)
    l.new(calc('DIVIDE', split.outputs['X'], deep), flat.inputs[0])
    l.new(calc('DIVIDE', split.outputs['Y'], deep), flat.inputs[1])
    flat.inputs[2].default_value = 3.0 if HARBOUR else 8.0
    puff = n.new('ShaderNodeTexNoise')
    puff.inputs['Scale'].default_value, puff.inputs['Detail'].default_value, puff.inputs['Roughness'].default_value, puff.inputs['Distortion'].default_value = 0.75, 9, 0.56, 0.25
    l.new(flat.outputs[0], puff.inputs['Vector'])
    start, end = (0.50, 0.70) if HARBOUR else (0.56, 0.80)
    cover = calc('DIVIDE', calc('SUBTRACT', puff.outputs[0], start), end - start, True)
    cover = calc('MULTIPLY', cover, calc('MULTIPLY', up, 6.0, True))
    thick = calc('DIVIDE', calc('SUBTRACT', puff.outputs[0], end - 0.03), 0.16, True)
    cloud = blend(thick, (1.15, 1.13, 1.10) if HARBOUR else (1.25, 1.08, 0.90), (0.62, 0.66, 0.72))
    l.new(blend(calc('MULTIPLY', cover, 0.92), air, cloud), bg.inputs[0])
    return bg


bg = sky()


def picture_of_sky():
    """Draws the sky alone, sets its light to the wanted strength, and saves it for the game."""
    w, h = 2048, 1024
    s = bpy.data.scenes.new('sky')
    s.world, s.render.engine = scene.world, 'CYCLES'
    s.cycles.device, s.cycles.samples = scene.cycles.device, 4
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = w, h, 100
    s.view_settings.view_transform = 'Raw'
    cam = bpy.data.objects.new('eye', bpy.data.cameras.new('eye'))
    cam.data.type, cam.data.panorama_type = 'PANO', 'EQUIRECTANGULAR'
    # three.js looks along +x in the middle of such a picture, with +z to the right.
    cam.rotation_euler = (math.pi / 2, 0, -math.pi / 2)
    s.collection.objects.link(cam)
    s.camera = cam
    f = s.render.image_settings
    f.file_format, f.color_mode, f.color_depth = 'OPEN_EXR', 'RGB', '32'
    s.render.filepath = path = os.path.join(OUT, 'sky.exr')
    bpy.ops.render.render(write_still=True, scene=s.name)
    bpy.data.scenes.remove(s)
    img = bpy.data.images.load(path)
    img.colorspace_settings.name = 'Linear Rec.709'
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)
    up = (np.arange(h) + 0.5) / h * math.pi - math.pi / 2
    light = (px[..., :3] @ np.array([0.2126, 0.7152, 0.0722])).mean(1)
    got = float((light * np.maximum(np.sin(up), 0) * np.cos(up)).sum() * (math.pi / h) * 2 * math.pi)
    scale = SUN['sky'] / got
    bg.inputs[1].default_value = scale
    most = float(np.percentile(px[..., :3], 99.8))
    rgb = np.clip(px[..., :3] / most, 0, 1)
    out = np.ones((h, w, 4), np.float32)
    out[..., :3] = np.where(rgb <= 0.0031308, rgb * 12.92, 1.055 * rgb ** (1 / 2.4) - 0.055)
    # A little noise hides the steps of a smooth sky.
    out[..., :3] += np.random.default_rng(1).uniform(-0.5, 0.5, (h, w, 1)) / 255
    jpg = bpy.data.images.new('sky-jpg', w, h)
    jpg.colorspace_settings.name = 'Non-Color'
    jpg.pixels.foreach_set(out.ravel())
    jpg.filepath_raw, jpg.file_format = os.path.join(OUT, 'sky.jpg'), 'JPEG'
    jpg.save(quality=88)
    lights[0]['sky'] = round(scale * most, 4)
    lib.log(f'sky: strength {scale:.3f}, brightest {scale * most:.2f}')


finish()
picture_of_sky()
with open(os.path.join(OUT, 'lights.json'), 'w') as f:
    json.dump(lights, f)
for ob in bpy.data.objects:
    if ob.type == 'MESH' and ob.hide_render:
        ob.hide_viewport = True
lib.log(len(parts), 'parts and', len(props), 'props,', sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in [floor] + parts + props), 'triangles')

VIEWS = {
    'quay': ((-9, 1.63, 17), (6, 3.2, 30)), 'a': ((-20, 1.63, -21.5), (-30, 1.4, -11)), 'b': ((22.8, 1.63, -9.5), (31, 1.8, -22)), 'hall': ((-9, 1.63, 5), (8, 1.6, -5)),
    'north': ((0, 1.63, -30.5), (17, 1.8, -26)), 'yard': ((31, 1.63, 11), (12, 1.6, 4)), 'above': ((0, 58, 46), (0, 0, 2)),
} if HARBOUR else {
    'church': ((-6, 1.63, -15.5), (-3, 3.4, -30)), 'market': ((-15, 1.63, 21), (-30, 2.0, 8)), 'court': ((17, 1.63, 4), (28, 1.8, 14)), 'middle': ((7, 1.63, 3), (-8, 1.8, -5)),
    'arch': ((-17, 1.63, 8), (-18, 2.0, -8)), 'south': ((6, 1.63, 27), (-8, 2.0, 20)), 'above': ((0, 58, 46), (0, 0, 2)),
}
if MODE == 'preview':
    for name in (args[4].split(',') if len(args) > 4 else VIEWS):
        if ':' in name:
            # A place of one's own: name:x:y:z:x:y:z, from where and to where.
            name, *six = name.split(':')
            VIEWS[name] = tuple(map(float, six[:3])), tuple(map(float, six[3:]))
        lib.camera(*VIEWS[name], 73.7 if name != 'above' else 60, 960, 540)
        scene.camera.data.clip_end = 400
        lib.render(os.path.join(OUT, f'preview-{name}.png'), SAMPLES)
else:
    # Floor and walls have a light picture of their own, because that is where shadows show most. Thousands of small things, each
    # with its margin, would take the room away from them.
    floor['density'] = 1.3
    big = [floor, *(o for o in parts if o['density'] > 0.55 and not o.name.startswith(('sign', 'tube')))]
    for name, objects, padding in (('map', big, 3), ('props', [o for o in (*parts, *props) if o not in big], 1)):
        SIZE = SIZES[name]
        ob = lib.pack_lightmap(objects, SIZE, 24, padding, 3.2 if name == 'map' else 2.2)
        if MODE == 'pack':
            continue
        ob.name = ob.data.name = name
        noisy, clean = os.path.join(OUT, f'{name}-noisy.exr'), os.path.join(OUT, f'{name}-clean.exr')
        lib.save_exr(lib.bake_lightmap(ob, SIZE, SAMPLES), noisy)
        lib.denoise(noisy, clean, SIZE)
        img = bpy.data.images.load(clean)
        img.colorspace_settings.name = 'Linear Rec.709'
        lib.save_exr(lib.grime(ob, img, SIZE), os.path.join(OUT, f'{name}-light.exr'), 'DWAB', half=True)
    if MODE == 'pack':
        sys.exit(0)
    lib.export_glb([bpy.data.objects['map'], bpy.data.objects['props']], os.path.join(OUT, 'map.glb'))
