"""The pieces that the maps are made of: boxes, crates, containers, pipes, letters and real props.

A map script fills M, SCALE and SOLIDS first. Everything built afterwards is collected in parts and props.
"""
import math
import os
import random
import shutil
import tempfile

import bpy
import mathutils

import lib

M, SCALE = {}, {}
SOLIDS, parts, props = [], [], []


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
    if 'letters-dark' in M:
        crate_details(lo, hi)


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


def container(s, mats):
    """Steel containers, one on top of the other: as many as there are materials."""
    lo, hi, skip = s['min'], s['max'], hidden_faces(s)
    half = hi[1] / len(mats)
    # Up to the ceiling nobody sees the top.
    closed = hi[1] > 3
    for i, other in enumerate(mats):
        y0, y1 = i * half, (i + 1) * half
        add(s['id'], (lo[0] + 0.03, y0 + 0.02, lo[2] + 0.03), (hi[0] - 0.03, y1 - 0.02, hi[2] - 0.03), other, skip=[*skip, 'bottom', *(['top'] if i or closed else [])], density=0.9)
        w = 0.12
        for x in (lo[0], hi[0] - w):
            for z in (lo[2], hi[2] - w):
                add('post', (x, y0, z), (x + w, y1 - 0.01, z + w), other, bevel=0.01, density=0.5)
        for a, b in ((y0, y0 + w), (y1 - w - 0.01, y1 - 0.01)):
            for z in (lo[2], hi[2] - w):
                add('rail', (lo[0] + w, a, z), (hi[0] - w, b, z + w), other, density=0.5)
            for x in (lo[0], hi[0] - w):
                add('rail', (x, a, lo[2] + w), (x + w, b, hi[2] - w), other, density=0.5)
        container_details((lo[0], y0, lo[2]), (hi[0], y1 - 0.01, hi[2]), other, skip, 'letters')


class Face:
    """One side of a box. u runs along it from a to b, y up, and out away from it."""

    def __init__(self, name, line, a, b):
        self.name, self.line, self.a, self.b = name, line, a, b
        self.along_x = name in ('north', 'south')
        self.out = 1 if name in ('south', 'east') else -1
        # On which end text begins, for somebody who stands in front of it.
        self.right = 1 if name in ('south', 'west') else -1

    def point(self, u, y, out):
        w = self.line + self.out * out
        return (u, y, w) if self.along_x else (w, y, u)

    def flat(self, u0, u1, y0, y1, out, mat, density=0.2):
        """Only the front: for marks that are thinner than paint."""
        p, q = self.point(min(u0, u1), y0, 0), self.point(max(u0, u1), y1, out)
        add('plate', [min(p[i], q[i]) for i in range(3)], [max(p[i], q[i]) for i in range(3)], mat,
            skip=[s for s in ('north', 'south', 'west', 'east', 'top', 'bottom') if s != self.name], density=density)

    def plate(self, u0, u1, y0, y1, out, mat, start=0.0, density=0.35, **kw):
        p, q = self.point(min(u0, u1), y0, start), self.point(max(u0, u1), y1, out)
        back = {'north': 'south', 'south': 'north', 'west': 'east', 'east': 'west'}[self.name]
        add('plate', [min(p[i], q[i]) for i in range(3)], [max(p[i], q[i]) for i in range(3)], mat, skip=[back], density=density, **kw)


CODES = random.Random(41)
# None of these lines exists.
NAMES = ('OSTHAVN', 'VANTARO', 'KESTREL LINE', 'SALTWIND', None)


def container_details(lo, hi, mat, hidden, letters):
    """Cast corners, doors with their bars, the number and the name of the line."""
    x0, y0, z0, x1, y1, z1 = *lo, *hi
    along_x = x1 - x0 >= z1 - z0
    code = f"{CODES.choice(('MRDU', 'OSHU', 'VNTU', 'KSTU'))} {CODES.randrange(100000, 999999)} {CODES.randrange(10)}"
    name = CODES.choice(NAMES)
    faces = [Face('north', z0, x0, x1), Face('south', z1, x0, x1), Face('west', x0, z0, z1), Face('east', x1, z0, z1)]
    for f in faces:
        if f.name in hidden:
            continue
        for u, t in ((f.a, 1), (f.b, -1)):
            for y in (y0, y1 - 0.13):
                f.plate(u, u + t * 0.17, y, y + 0.12, 0.006, mat, density=0.3)
                f.flat(u + t * 0.05, u + t * 0.125, y + 0.035, y + 0.085, 0.0075, 'black')
        end = f.b if f.right == 1 else f.a
        long = f.b - f.a
        if f.along_x == along_x:
            sign(code, f.point(end - f.right * 0.85, y1 - 0.36, -0.026), 0.11, f.name, letters)
            sign('MAX. GROSS 30 480 KG', f.point(end - f.right * 0.80, y1 - 0.53, -0.026), 0.05, f.name, letters)
            if name:
                sign(name, f.point((f.a + f.b) / 2, y0 + (y1 - y0) * 0.45, -0.026), min(0.5, long / len(name) * 0.72), f.name, letters)
            continue
        # The doors.
        w = 0.12
        f.plate((f.a + f.b) / 2 - 0.02, (f.a + f.b) / 2 + 0.02, y0 + w, y1 - w, -0.012, 'black', start=-0.03)
        for q in (0.16, 0.38, 0.62, 0.84):
            u = f.a + w + (long - 2 * w) * q
            tube(f.point(u, y0 + 0.08, -0.006), f.point(u, y1 - 0.10, -0.006), 0.015, 'galvanised', 7)
            for y in (y0 + 0.20, y0 + 0.75, y1 - 0.75, y1 - 0.22):
                f.plate(u - 0.032, u + 0.032, y - 0.028, y + 0.028, 0.006, 'galvanised', start=-0.026, density=0.25)
            f.plate(u - 0.02, u + 0.20, y0 + 1.02, y0 + 1.055, 0.012, 'galvanised', start=-0.008)
        for u in (f.a + w, f.b - w):
            for i in range(4):
                y = y0 + w + 0.15 + (y1 - y0 - 2 * w - 0.3) * i / 3
                f.plate(u - 0.045, u + 0.045, y - 0.045, y + 0.045, 0.004, mat, start=-0.02, density=0.25)
        u = (f.a + f.b) / 2 + f.right * long * 0.24
        sign(code[:4], f.point(u, y1 - 0.40, -0.022), 0.10, f.name, letters)
        sign(code[5:], f.point(u, y1 - 0.56, -0.022), 0.10, f.name, letters)
        f.plate(u - 0.13, u + 0.13, y0 + 1.25, y0 + 1.44, -0.018, 'galvanised', start=-0.027)


STENCILS = ('FRAGILE', 'THIS SIDE UP', 'KEEP DRY', 'HANDLE WITH CARE')


def crate_details(lo, hi):
    """Nails in the boards, and what was sprayed on through a stencil."""
    w = 0.11
    for f in (Face('north', lo[2], lo[0], hi[0]), Face('south', hi[2], lo[0], hi[0]), Face('west', lo[0], lo[2], hi[2]), Face('east', hi[0], lo[2], hi[2])):
        for u in (f.a + 0.055, f.b - 0.055):
            for y in (lo[1] + 0.035, lo[1] + 0.075, hi[1] - 0.075, hi[1] - 0.035):
                for du in (-0.022, 0.022):
                    f.flat(u + du - 0.0035, u + du + 0.0035, y - 0.0035, y + 0.0035, 0.0012, 'steel', density=0.1)
        if f.b - f.a < 0.8:
            continue
        roll, mid = CODES.random(), (f.a + f.b) / 2
        if roll < 0.55:
            text = CODES.choice(STENCILS)
            sign(text, f.point(mid, (lo[1] + hi[1]) / 2 + CODES.uniform(-0.12, 0.2), -0.0265), min(0.11, (f.b - f.a - 2 * w) / len(text) * 1.15), f.name, 'letters-dark')
        if roll > 0.35:
            sign(f'{CODES.randrange(100, 999)}-{CODES.randrange(10, 99)}', f.point(f.a + (f.b - f.a) * (0.3 if f.right == 1 else 0.7), lo[1] + 0.26, -0.0265), 0.075, f.name, 'letters-dark')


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
    bpy.context.scene.collection.objects.link(new)
    props.append(new)


def tube(a, b, r, mat, sides=10):
    """A straight pipe between two game points."""
    A, B = mathutils.Vector((a[0], -a[2], a[1])), mathutils.Vector((b[0], -b[2], b[1]))
    turn = (B - A).to_track_quat('Z', 'Y')
    ring = [turn @ mathutils.Vector((r * math.cos(2 * math.pi * i / sides), r * math.sin(2 * math.pi * i / sides), 0)) for i in range(sides)]
    me = bpy.data.meshes.new('tube')
    me.from_pydata([A + v for v in ring] + [B + v for v in ring], [], [(i, (i + 1) % sides, sides + (i + 1) % sides, sides + i) for i in range(sides)])
    uv, long = me.uv_layers.new(name='UVMap').data, (B - A).length
    for i in range(sides):
        for k, (u, v) in enumerate(((i, 0), (i + 1, 0), (i + 1, long), (i, long))):
            uv[i * 4 + k].uv = (u / sides, v)
    me.materials.append(M[mat])
    me.shade_smooth()
    ob = bpy.data.objects.new('tube', me)
    bpy.context.scene.collection.objects.link(ob)
    ob['density'] = 0.5
    parts.append(ob)


def sign(text, at, height, facing, mat='ink'):
    """Letters painted on a wall. facing is the direction the wall looks towards."""
    # They become a mesh in a scene of their own. In the large one Blender would go through everything for each word.
    desk = bpy.data.scenes.get('letters') or bpy.data.scenes.new('letters')
    c = bpy.data.curves.new('sign', 'FONT')
    c.body, c.size, c.align_x, c.align_y = text, height * 1.4, 'CENTER', 'CENTER'
    # Round letters need few corners at this size.
    c.resolution_u = 4 if height > 0.3 else 2
    ob = bpy.data.objects.new('sign', c)
    desk.collection.objects.link(ob)
    layer = desk.view_layers[0]
    layer.update()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(layer.depsgraph))
    turn = {'south': 0, 'east': 90, 'north': 180, 'west': 270}[facing]
    me.transform(mathutils.Matrix.Translation((at[0], -at[2], at[1])) @ mathutils.Matrix.Rotation(math.radians(turn), 4, 'Z') @ mathutils.Matrix.Rotation(math.radians(90), 4, 'X'))
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(c)
    new = bpy.data.objects.new('sign', me)
    bpy.context.scene.collection.objects.link(new)
    me.materials.clear()
    me.materials.append(M[mat])
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    new['density'] = 0.8
    parts.append(new)
