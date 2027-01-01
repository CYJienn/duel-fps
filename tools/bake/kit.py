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
    bpy.ops.mesh.primitive_cylinder_add(vertices=sides, radius=r, depth=(B - A).length, location=(A + B) / 2, rotation=(B - A).to_track_quat('Z', 'Y').to_euler(), end_fill_type='NOTHING')
    ob = bpy.context.object
    ob.data.transform(ob.matrix_world)
    ob.matrix_world = mathutils.Matrix()
    ob.data.materials.append(M[mat])
    ob.data.shade_smooth()
    ob['density'] = 0.5
    parts.append(ob)


def sign(text, at, height, facing, mat='ink'):
    """Letters painted on a wall. facing is the direction the wall looks towards."""
    c = bpy.data.curves.new('sign', 'FONT')
    c.body, c.size, c.align_x, c.align_y = text, height * 1.4, 'CENTER', 'CENTER'
    ob = bpy.data.objects.new('sign', c)
    bpy.context.scene.collection.objects.link(ob)
    turn = {'south': 0, 'east': 90, 'north': 180, 'west': 270}[facing]
    ob.matrix_world = mathutils.Matrix.Translation((at[0], -at[2], at[1])) @ mathutils.Matrix.Rotation(math.radians(turn), 4, 'Z') @ mathutils.Matrix.Rotation(math.radians(90), 4, 'X')
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    me.transform(ob.matrix_world)
    bpy.data.objects.remove(ob)
    new = bpy.data.objects.new('sign', me)
    bpy.context.scene.collection.objects.link(new)
    me.materials.clear()
    me.materials.append(M[mat])
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    new['density'] = 0.8
    parts.append(new)
