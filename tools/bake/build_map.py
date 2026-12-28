"""Builds the visual map from src/shared/map.json, so what players see is what they hit, then bakes its light.

    blender -b --factory-startup -P tools/bake/build_map.py -- <work folder> [preview | bake] [samples]

preview only draws a few pictures. bake also writes map.glb and light.exr for tools/optimise-assets.mjs.
"""
import json
import math
import os
import random
import shutil
import sys
import tempfile

sys.path.insert(0, os.path.dirname(__file__))
import bpy
import mathutils

import lib

args = sys.argv[sys.argv.index('--') + 1:]
OUT, MODE, SAMPLES = args[0], args[1] if len(args) > 1 else 'preview', int(args[2]) if len(args) > 2 else 768
SIZE = 2048
os.makedirs(OUT, exist_ok=True)
random.seed(7)
scene = lib.reset()
scene.world.node_tree.nodes['Background'].inputs[1].default_value = 0

with open(os.path.join(lib.ROOT, 'src', 'shared', 'map.json'), encoding='utf-8') as f:
    MAP = json.load(f)
H = 4.2


def turned(s):
    a, b = s['min'], s['max']
    t = {**s, 'id': s['id'] + '~', 'min': [-b[0], a[1], -b[2]], 'max': [-a[0], b[1], -a[2]]}
    if 'ramp' in s:
        t['ramp'] = {**s['ramp'], 'dir': -s['ramp']['dir']}
    return t


SOLIDS = MAP['whole'] + MAP['half'] + [turned(s) for s in MAP['half']]

# ---- Materials. Each photograph is pulled to a chosen average colour, so everything shares one cool grey palette.
M = {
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
    'cabinet': lib.plain('cabinet', (0.24, 0.27, 0.27), 0.45),
    'joint': lib.plain('joint', (0.035, 0.035, 0.037), 0.9),
    'lamp': lib.plain('lamp', (0.8, 0.8, 0.8), 0.5, emit=((1.0, 0.86, 0.68), 9)),
    'sky': lib.plain('sky', (0.8, 0.8, 0.8), 0.5, emit=((0.80, 0.90, 1.0), 7)),
}
SCALE = {'floor': 2.5, 'concrete': 2.71, 'plaster': 2.0, 'dark': 4.0, 'teal': 2.0, 'orange': 2.0, 'roof': 1.12, 'box-teal': 1.12, 'box-orange': 2.2,
         'wood': 1.5}
parts, props = [], []


def add(name, lo, hi, mat, **kw):
    ob = lib.box(name, lo, hi, M[mat], metres=SCALE.get(mat, 1.0), **kw)
    parts.append(ob)
    return ob


def hidden_faces(s):
    """Faces fully covered by another solid."""
    out = []
    (x0, y0, z0), (x1, y1, z1) = s['min'], s['max']
    faces = {'west': ((x0, y0, z0), (x0, y1, z1)), 'east': ((x1, y0, z0), (x1, y1, z1)), 'north': ((x0, y0, z0), (x1, y1, z0)),
             'south': ((x0, y0, z1), (x1, y1, z1)), 'bottom': ((x0, y0, z0), (x1, y0, z1)), 'top': ((x0, y1, z0), (x1, y1, z1))}
    for name, (a, b) in faces.items():
        for o in SOLIDS:
            if o is s or 'ramp' in o or o['mat'] == 'prop':
                continue
            if all(o['min'][i] - 1e-6 <= a[i] and b[i] <= o['max'][i] + 1e-6 for i in range(3)):
                out.append(name)
                break
    return out


def side(s):
    return 'teal' if (s['min'][0] + s['max'][0]) < 0 else 'orange'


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


def guard(cx, cz, sx, sz):
    """A yellow and black steel angle on an exposed corner."""
    for i in range(6):
        y0, y1 = 0.12 + i * 0.18, 0.12 + (i + 1) * 0.18
        mat = 'yellow' if i % 2 == 0 else 'black'
        t, w = 0.006, 0.07
        add('guard', (min(cx, cx + sx * t) if sx < 0 else cx - w, y0, min(cz, cz + sz * t)),
            (cx + w if sx < 0 else cx + sx * t, y1, max(cz, cz + sz * t)), mat, skip=['bottom', 'top'], density=0.4)
        add('guard', (min(cx, cx + sx * t), y0, cz if sz < 0 else cz - w), (max(cx, cx + sx * t), y1, cz + w if sz < 0 else cz), mat,
            skip=['bottom', 'top'], density=0.4)


def crate(s):
    """A shipping crate: planks inside a frame of boards, exactly as big as its collision box."""
    lo, hi = s['min'], s['max']
    t, w = 0.028, 0.11
    parts.append(lib.box(s['id'], [v + t for v in lo], [hi[0] - t, hi[1] - t, hi[2] - t], M['wood'], skip=['bottom'], metres=1.5))
    boards = []
    for x in (0, 1):
        for z in (0, 1):
            boards.append(((lo[0] if x == 0 else hi[0] - w, lo[1], lo[2] if z == 0 else hi[2] - t), (lo[0] + w if x == 0 else hi[0], hi[1], lo[2] + t if z == 0 else hi[2])))
            boards.append(((lo[0] if x == 0 else hi[0] - t, lo[1], lo[2] + t if z == 0 else hi[2] - w), (lo[0] + t if x == 0 else hi[0], hi[1], lo[2] + w if z == 0 else hi[2] - t)))
    for y0, y1 in ((lo[1], lo[1] + w), (hi[1] - w, hi[1])):
        for z in (0, 1):
            boards.append(((lo[0] + w, y0, lo[2] if z == 0 else hi[2] - t), (hi[0] - w, y1, lo[2] + t if z == 0 else hi[2])))
        for x in (0, 1):
            boards.append(((lo[0] if x == 0 else hi[0] - t, y0, lo[2] + w), (lo[0] + t if x == 0 else hi[0], y1, hi[2] - w)))
    for x0, x1 in ((lo[0] + t, lo[0] + t + w), (hi[0] - t - w, hi[0] - t)):
        boards.append(((x0, hi[1] - t, lo[2] + t), (x1, hi[1], hi[2] - t)))
    for a, b in boards:
        ob = lib.box('board', a, b, M['wood'], bevel=0.005, density=0.8, metres=1.5)
        board_uv(ob, a, b)
        parts.append(ob)


def board_uv(ob, a, b):
    """Lays one plank of the photograph along the board."""
    size = [b[i] - a[i] for i in range(3)]
    long = max(range(3), key=lambda i: size[i])
    axis = {0: 0, 1: 2, 2: 1}[long]
    plank, shift = random.randrange(8), random.random()
    uv = ob.data.uv_layers[0].data
    for p in ob.data.polygons:
        n = p.normal
        flat = max(range(3), key=lambda i: abs(n[i]))
        across = next(i for i in range(3) if i not in (axis, flat)) if flat != axis else (axis + 1) % 3
        mids = [sum(ob.data.vertices[v].co[across] for v in p.vertices) / len(p.vertices)] * 2
        for li in p.loop_indices:
            co = ob.data.vertices[ob.data.loops[li].vertex_index].co
            along = co[axis] if flat != axis else co[(axis + 2) % 3]
            uv[li].uv = (along / 1.5 + shift, (plank + 0.5) / 8 + (co[across] - mids[0]) / 1.5)


def container(s):
    """Two stacked steel containers that fill a full-height block."""
    lo, hi, skip = s['min'], s['max'], hidden_faces(s)
    mat = 'box-' + side(s)
    half = H / 2
    for i, other in ((0, mat), (1, 'box-orange' if mat == 'box-teal' else 'box-teal')):
        y0, y1 = i * half, (i + 1) * half
        add(s['id'], (lo[0] + 0.03, y0 + 0.02, lo[2] + 0.03), (hi[0] - 0.03, y1 - 0.02, hi[2] - 0.03), other, skip=[*skip, 'bottom', *(['top'] if i else [])], density=0.9)
        w = 0.12
        for x in (lo[0], hi[0] - w):
            for z in (lo[2], hi[2] - w):
                add('post', (x, y0, z), (x + w, y1 - 0.01, z + w), other, bevel=0.01, density=0.5)
        for a, b in ((y0, y0 + w), (y1 - w - 0.01, y1 - 0.01)):
            for z in (lo[2], hi[2] - w):
                add('rail', (lo[0] + w, a, z), (hi[0] - w, b, z + w), other, density=0.5)
            for x in (lo[0], hi[0] - w):
                add('rail', (x, a, lo[2] + w), (x + w, b, hi[2] - w), other, density=0.5)


for s in SOLIDS:
    lo, hi, name = s['min'], s['max'], s['id'].rstrip('~')
    if name == 'floor':
        add('floor', (-18, -0.5, -12), (18, 0, 12), 'floor', skip=['bottom', 'north', 'south', 'east', 'west'])
    elif name == 'ceiling':
        add('ceiling', (-18, H, -12), (18, 4.7, 12), 'roof', skip=['top', 'north', 'south', 'east', 'west'], density=0.4)
    elif name in ('outer-end', 'outer-side'):
        wall(s, side(s) if name == 'outer-end' else 'dark', 'concrete', guards=False)
    elif name in ('spawn-wall', 'lane-stub'):
        wall(s, side(s), 'plaster')
    elif name in ('divider-a', 'divider-b', 'divider-mid'):
        wall(s, 'dark', 'plaster')
    elif name in ('mid-pillar', 'lane-pillar'):
        wall(s, 'concrete', 'concrete')
    elif name == 'lane-block':
        container(s)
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

SHORT = os.path.join(tempfile.gettempdir(), 'duel-props')
if not os.path.isdir(SHORT):
    # Blender on Windows cannot open files whose full path is longer than 260 characters, so it reads a copy with a short path.
    source = os.path.join(lib.ROOT, 'assets-src', 'props')
    shutil.copytree('\\\\?\\' + source if os.name == 'nt' else source, SHORT)
library = {}


def load(kind, keep=None, target=None, scale=1.0):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(SHORT, kind, kind + '.gltf'))
    new = [o for o in bpy.data.objects if o not in before]
    for o in [o for o in new if o.type != 'MESH']:
        bpy.data.objects.remove(o)
        new.remove(o)
    chosen = [o for o in new if keep is None or o.name.split('.')[0].endswith(keep)]
    for o in new:
        if o not in chosen:
            bpy.data.objects.remove(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in chosen:
        o.data.transform(mathutils.Matrix.Scale(scale, 4) @ o.matrix_world)
        o.matrix_world = mathutils.Matrix()
        o.select_set(True)
    bpy.context.view_layer.objects.active = chosen[0]
    if len(chosen) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    faces = len(ob.data.polygons)
    if target and faces > target:
        mod = ob.modifiers.new('fewer', 'DECIMATE')
        mod.ratio = target / faces
        lib.apply_modifiers(ob)
    lib.log(kind, keep or '', faces, '->', len(ob.data.polygons), 'faces')
    ob.hide_render = True
    ob.location = (0, 0, -50)
    return ob


def place(ob, at, turn=0.0, scale=(1, 1, 1), density=0.5, tilt=0.0):
    """at is the point on the floor below the middle of the prop, in game coordinates. turn is in degrees."""
    me = ob.data.copy()
    rot = mathutils.Matrix.Rotation(math.radians(turn), 4, 'Z') @ mathutils.Matrix.Rotation(math.radians(tilt), 4, 'X')
    me.transform(mathutils.Matrix.Translation((at[0], -at[2], at[1])) @ rot @ mathutils.Matrix.Diagonal((*scale, 1)))
    new = bpy.data.objects.new(ob.name + '-copy', me)
    new['density'] = density
    scene.collection.objects.link(new)
    props.append(new)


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
for y, turns in ((0.07, 90), (0.545, 90), (1.02, 90), (1.49, 90)):
    both(box_ if y != 0.545 else chest, (-17.75, y, 4.95), turns if y == 0.545 else 0, scale=(0.72, 0.86, 0.8) if y != 0.545 else (0.8, 0.8, 0.85))
both(chest, (-17.72, 0, -5.97), 90)
both(chest, (-17.72, 0.46, -5.95), 90)
both(barrier, (-13.41, 0, 0), 90)
for z in (-2.6, 0, 2.6):
    both(door, (-17.99, 0, z), 90, scale=(1.9, 0.55, 1.15), density=0.8)
both(door, (-11.65, 0, 11.99), 180, scale=(1.7, 0.55, 1.15), density=0.8)
both(door, (-15.6, 0, -11.99), 0, scale=(1.9, 0.55, 1.15), density=0.8)
both(door, (6.95, 0, -11.99), 0, scale=(1.7, 0.55, 1.15), density=0.8)
both(pipe, (-17.88, 0.0, 8.2), 0)
both(valve, (-17.88, 1.95, 8.2), 0)
both(pipe, (-17.88, 2.3, 8.2), 0)
both(pipe, (-17.88, 0.0, 8.6), 0)
both(pipe, (-17.88, 1.95, 8.6), 0)


def tube(a, b, r, mat, sides=10):
    """A straight pipe between two game points."""
    A, B = mathutils.Vector((a[0], -a[2], a[1])), mathutils.Vector((b[0], -b[2], b[1]))
    bpy.ops.mesh.primitive_cylinder_add(vertices=sides, radius=r, depth=(B - A).length, location=(A + B) / 2, rotation=(B - A).to_track_quat('Z', 'Y').to_euler(), end_fill_type='NOTHING')
    ob = bpy.context.object
    ob.data.transform(ob.matrix_world)
    ob.matrix_world = mathutils.Matrix()
    ob.data.materials.append(M[mat])
    ob.data.shade_smooth()
    ob['density'] = 0.5
    parts.append(ob)


# Pipes and cable trays high on the walls, above every head.
for k in (1, -1):
    for y, r, mat in ((3.55, 0.07, 'teal'), (3.36, 0.045, 'steel'), (3.24, 0.03, 'orange')):
        tube((-17.95, y, k * 11.88), (17.95, y, k * 11.88), r, mat)
    for x in range(-17, 18, 2):
        add('bracket', (x - 0.02, 3.18, k * 11.98 if k < 0 else 11.8), (x + 0.02, 3.66, -11.8 if k < 0 else 11.98), 'steel', density=0.3)
    add('tray', (-10.4, 3.5, k * 2.62 if k > 0 else -2.78), (10.4, 3.56, 2.78 if k > 0 else -2.62), 'steel', density=0.3)

# Roof beams, each standing on a column at both side walls. The columns are thinner than the gap a player leaves to the wall.
for x in (-16.4, -14.2, -11.65, -8.75, -5.75, -2.2, 2.2, 5.75, 8.75, 11.65, 14.2, 16.4):
    add('beam', (x - 0.09, H - 0.17, -12), (x + 0.09, H, 12), 'steel', skip=['top', 'north', 'south'], density=0.4)
    add('beam-foot', (x - 0.14, H - 0.19, -12), (x + 0.14, H - 0.17, 12), 'steel', skip=['north', 'south'], density=0.4)
    for k in (1, -1):
        for w, near, far in ((0.09, 0.012, 0.10), (0.10, 0.10, 0.115), (0.10, 0.0, 0.012)):
            z = sorted((k * (12 - near), k * (12 - far)))
            inside = any(s['min'][0] - 0.1 < x < s['max'][0] + 0.1 and s['max'][2] >= 11.9 and s['mat'] == 'platform' for s in SOLIDS if k > 0) or \
                any(s['min'][0] - 0.1 < x < s['max'][0] + 0.1 and s['min'][2] <= -11.9 and s['mat'] == 'platform' for s in SOLIDS if k < 0)
            if not inside:
                half = 0.012 if near == 0.012 else w
                add('column', (x - half, 0, z[0]), (x + half, H - 0.19, z[1]), 'steel', skip=['top', 'bottom'], density=0.4)

# Cut joints in the concrete floor.
for x in range(-16, 17, 4):
    add('joint', (x - 0.007, 0, -12), (x + 0.007, 0.0015, 12), 'joint', skip=['bottom', 'north', 'south', 'east', 'west'], density=0.3)
for z in (-8, -4, 0, 4, 8):
    add('joint', (-18, 0, z - 0.007), (18, 0.0015, z + 0.007), 'joint', skip=['bottom', 'north', 'south', 'east', 'west'], density=0.3)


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
        door = lambda x0, y0, x1, y1, mat: add('cabinet-door', (min(p[0] - half[0] * x0, p[0] - half[0] * x1) - abs(ox) * f, y + y0 * h, min(p[1] - half[1] * x0, p[1] - half[1] * x1) - abs(oz) * f),
                                               (max(p[0] - half[0] * x0, p[0] - half[0] * x1) + abs(ox) * f, y + y1 * h, max(p[1] - half[1] * x0, p[1] - half[1] * x1) + abs(oz) * f), mat, density=0.7)
        door(-0.9, 0.06, 0.9, 0.94, 'cabinet')
        door(0.72, 0.42, 0.8, 0.58, 'black')
        door(-0.35, 0.68, 0.05, 0.84, 'yellow')
        tube((cx + ox * 0.06, y + h, cz + oz * 0.06), (cx + ox * 0.06, H - 0.01, cz + oz * 0.06), 0.022, 'steel', 8)


cabinet(-12.795, -5.2, 'east')
cabinet(-12.795, -6.1, 'east', w=0.45, h=0.6, y=1.25)
cabinet(5.6, 11.995, 'north')
cabinet(-1.0, 6.2, 'west', w=0.5, h=0.7, y=1.15)
cabinet(-13.205, 4.6, 'west')


# ---- Painted signs and floor lines

def sign(text, at, height, facing, mat='ink'):
    """Letters painted on a wall. facing is the direction the wall looks towards."""
    c = bpy.data.curves.new('sign', 'FONT')
    c.body, c.size, c.align_x, c.align_y = text, height * 1.4, 'CENTER', 'CENTER'
    ob = bpy.data.objects.new('sign', c)
    scene.collection.objects.link(ob)
    turn = {'south': 0, 'east': 90, 'north': 180, 'west': 270}[facing]
    ob.matrix_world = mathutils.Matrix.Translation((at[0], -at[2], at[1])) @ mathutils.Matrix.Rotation(math.radians(turn), 4, 'Z') @ mathutils.Matrix.Rotation(math.radians(90), 4, 'X')
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    me.transform(ob.matrix_world)
    bpy.data.objects.remove(ob)
    new = bpy.data.objects.new('sign', me)
    scene.collection.objects.link(new)
    me.materials.clear()
    me.materials.append(M[mat])
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    new['density'] = 0.8
    parts.append(new)


for k, name, away in ((-1, 'WEST', 'west'), (1, 'EAST', 'east')):
    toward = 'east' if k < 0 else 'west'
    sign(name, (k * 13.205, 2.3, 0), 0.75, away, f'ink-{away}')
    sign(name, (k * 12.795, 2.3, 0), 0.75, toward, f'ink-{away}')
sign('A', (0, 2.6, 3.205), 0.8, 'south')
sign('B', (0, 2.6, -3.205), 0.8, 'north')
sign('A', (-3, 2.6, 2.795), 0.6, 'north')
sign('B', (3, 2.6, -2.795), 0.6, 'south')
for k in (1, -1):
    for z in (2.35, -2.35):
        add('line', (min(k * 5.2, k * 10.4), 0, z - 0.05), (max(k * 5.2, k * 10.4), 0.003, z + 0.05), 'yellow', skip=['bottom'], density=0.3)
    for i in range(7):
        z = -1.05 + i * 0.35
        add('stop', (min(k * 12.0, k * 12.35), 0, z - 0.09), (max(k * 12.0, k * 12.35), 0.003, z + 0.09), 'yellow', skip=['bottom'], density=0.3)

# ---- Light. Every lamp has a twin on the other side, so neither player gets the darker half.
WARM, COOL, DAY = (1.0, 0.86, 0.68), (0.92, 0.97, 1.0), (0.80, 0.90, 1.0)
lights = []


def lamp(x, z, power, along='x', length=1.5):
    y = H - 0.24
    dx, dz = (length / 2, 0.1) if along == 'x' else (0.1, length / 2)
    for a, b in ((x, z), (-x, -z)):
        add('housing', (a - dx, y, b - dz), (a + dx, y + 0.07, b + dz), 'steel', skip=['bottom'], density=0.3)
        add('tube', (a - dx + 0.03, y - 0.015, b - dz + 0.03), (a + dx - 0.03, y + 0.01, b + dz - 0.03), 'lamp', skip=['top'], density=0.2)
        lib.area_light('lamp', (a, y - 0.03, b), (2 * dx - 0.06, 2 * dz - 0.06), power, WARM)
        lights.append({'at': [a, y - 0.03, b], 'size': [2 * dx - 0.06, 2 * dz - 0.06], 'watts': power, 'colour': WARM})


def skylight(x, z, w, d, power):
    for a, b in ((x, z), (-x, -z)):
        add('sky', (a - w / 2, H - 0.012, b - d / 2), (a + w / 2, H, b + d / 2), 'sky', skip=['top'], density=0.2)
        for i in range(1, 4):
            xx = a - w / 2 + w * i / 4
            add('bar', (xx - 0.02, H - 0.05, b - d / 2), (xx + 0.02, H - 0.012, b + d / 2), 'steel', density=0.2)
        lib.area_light('sky', (a, H - 0.03, b), (w, d), power, DAY)
        lights.append({'at': [a, H - 0.03, b], 'size': [w, d], 'watts': power, 'colour': DAY})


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

with open(os.path.join(OUT, 'lights.json'), 'w') as f:
    json.dump(lights, f)
for ob in bpy.data.objects:
    if ob.type == 'MESH' and ob.hide_render:
        ob.hide_viewport = True
lib.log(len(parts), 'parts and', len(props), 'props,', sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in parts + props), 'triangles')

VIEWS = {
    'spawn': ((-16.5, 1.63, 0), (0, 1.5, 0)), 'mid': ((-11.5, 1.63, 0.6), (8, 1.4, -0.3)), 'lane': ((-8.9, 1.63, 11.0), (6, 1.3, 7.5)),
    'platform': ((8.6, 1.63, 9.9), (-4, 1.3, 7.6)), 'corner': ((-5.8, 1.63, 4.0), (-12, 1.2, 9)), 'back': ((-13.9, 1.63, -6), (-18, 1.1, 2)),
}
if MODE == 'preview':
    wanted = args[3].split(',') if len(args) > 3 else VIEWS
    for name in wanted:
        lib.camera(*VIEWS[name], 73.7, 960, 540)
        lib.render(os.path.join(OUT, f'preview-{name}.png'), SAMPLES)
else:
    # Trims and props have thousands of tiny pieces that each need padding, so they share a light texture of
    # their own. That leaves the walls and floors, where shadows show, with sharp light.
    big = [o for o in parts if o['density'] > 0.6 or o.name.startswith('ceiling')]
    small = [o for o in parts + props if o not in big]
    groups = [('map', big, 4), ('props', small, 2)]
    if MODE == 'pack':
        for _, objects, padding in groups:
            lib.pack_lightmap(objects, SIZE, 40, padding)
        sys.exit(0)
    for name, objects, padding in groups:
        size = SIZE
        ob = lib.pack_lightmap(objects, size, 40, padding)
        ob.name = ob.data.name = name
        noisy, clean = os.path.join(OUT, f'{name}-noisy.exr'), os.path.join(OUT, f'{name}-clean.exr')
        lib.save_exr(lib.bake_lightmap(ob, size, SAMPLES), noisy)
        # The clean one is for comparing with Blender's own picture, the dirty one is for the game.
        lib.denoise(noisy, clean, size)
        img = bpy.data.images.load(clean)
        img.colorspace_settings.name = 'Linear Rec.709'
        lib.save_exr(lib.grime(ob, img, size), os.path.join(OUT, f'{name}-light.exr'), 'DWAB', half=True)
    lib.export_glb([bpy.data.objects['map'], bpy.data.objects['props']], os.path.join(OUT, 'map.glb'))
    for name in ('mid', 'lane'):
        lib.camera(*VIEWS[name], 73.7, 960, 540)
        lib.render(os.path.join(OUT, f'blender-{name}.exr'), 256, exr=True)
