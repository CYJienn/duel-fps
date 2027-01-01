"""Turns the Rocketbox woman into the second soldier. She gets the skeleton of the man, so both move alike and are hit in the same places.

    blender -b --factory-startup -P tools/bake/build_woman.py -- <folder with a copy of assets-src/opponent and assets-src/opponent-female, in which build_soldier.py has run> <out.glb> [preview folder]

Her file has no clips: she uses those of the man. Her own hair is part of her head in the original. It is pressed onto a skull,
so that every hair style of the game fits. The skull is that of the man, SKULL times as large.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import bpy
# After bpy: as a Python module Blender brings it along.
import bmesh
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

import lib
import soldiers

ARGS = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = ARGS[:2]
PREVIEW = ARGS[2] if len(ARGS) > 2 else None
# The same number as HAIR_FIT in src/client/render/wardrobe.ts.
SKULL = 0.935
# How far her shoulders are closer together than his, on each side. In the original it is 38 mm.
NARROW = 0.019
scene = lib.reset()


def pair(file):
    new = soldiers.load_fbx(SRC, file)
    body, rig = next(o for o in new if o.type == 'MESH'), next(o for o in new if o.type == 'ARMATURE')
    for o in new:
        if o not in (body, rig):
            bpy.data.objects.remove(o)
    rig.animation_data_clear()
    return body, rig


man, his = pair('Military_Male_04.fbx')
body, hers = pair('Military_Female_02.fbx')
place = lambda rig: {b.name: rig.matrix_world @ b.matrix_local for b in rig.data.bones}
A, B = place(his), place(hers)
FACE = ('Eye', 'Mouth', 'Lip', 'lip', 'Jaw', 'Tongue', 'Masseter', 'Caninus', 'Cheek', 'brow', 'Nose')
is_face = lambda name: any(k in name for k in FACE)

# ---- Her joints: his, with narrower shoulders and her own face.
target = {n: m.copy() for n, m in A.items()}
for n in target:
    side = 1 if ' L ' in n else -1 if ' R ' in n else 0
    if side and any(k in n for k in ('UpperArm', 'Forearm', 'Hand', 'Finger')):
        target[n].translation.x -= side * NARROW

NEXT = {'Spine': 'Spine1', 'Spine1': 'Spine2', 'Spine2': 'Neck', 'Neck': 'Head',
        **{f'{s} {a}': f'{s} {b}' for s in 'LR' for a, b in (('Clavicle', 'UpperArm'), ('UpperArm', 'Forearm'), ('Forearm', 'Hand'), ('Thigh', 'Calf'), ('Calf', 'Foot'), ('Foot', 'Toe0'))}}
move = {}
for n, m in B.items():
    if is_face(n):
        continue
    here = n.replace('Bip01 ', '')
    fit = Matrix.Identity(4)
    if here in NEXT:
        # Turned and stretched along the bone until its end is where the next joint has to be.
        to = f'Bip01 {NEXT[here]}'
        was, now = m.inverted() @ B[to].translation, target[n].inverted() @ target[to].translation
        turn = was.rotation_difference(now).to_matrix().to_4x4()
        along = was.normalized()
        fit = turn @ Matrix.Scale(now.length / was.length, 4, along)
    move[n] = target[n] @ fit @ m.inverted()
for n in B:
    if is_face(n):
        move[n] = move['Bip01 Head']
        target[n] = Matrix.Translation(move[n] @ B[n].translation) @ A[n].to_quaternion().to_matrix().to_4x4()

names = {g.index: g.name for g in body.vertex_groups}
W, back = body.matrix_world.copy(), body.matrix_world.inverted()
for v in body.data.vertices:
    p, total = Vector(), 0
    at = W @ v.co
    for g in v.groups:
        if names[g.group] in move and g.weight > 0:
            p += move[names[g.group]] @ at * g.weight
            total += g.weight
    if total:
        v.co = back @ (p / total)

# ---- One skeleton for her: a copy of his with the changed joints.
bpy.ops.object.select_all(action='DESELECT')
his.select_set(True)
bpy.context.view_layer.objects.active = his
bpy.ops.object.duplicate()
rig = bpy.context.view_layer.objects.active
bpy.ops.object.mode_set(mode='EDIT')
inv = rig.matrix_world.inverted()
for b in rig.data.edit_bones:
    b.use_connect = False
for b in rig.data.edit_bones:
    shift = inv @ target[b.name].translation - inv @ A[b.name].translation
    b.head += shift
    b.tail += shift
bpy.ops.object.mode_set(mode='OBJECT')
for mod in body.modifiers:
    if mod.type == 'ARMATURE':
        mod.object = rig
body.parent = rig
body.matrix_world = W
bpy.context.view_layer.update()

# ---- Pictures

kinds = [m.name.split('_')[1] for m in body.data.materials]
face = soldiers.pixels(os.path.join(SRC, 'sf004_head_color.tga'))
for kind in ('body', 'head', 'helmet', 'equipment'):
    # Flags, badges and the name on the back of the vest.
    boxes, cloth_ = soldiers.FLAGS
    soldiers.material(body, SRC, 'sf004', kind, 'woman', ([*boxes, (0.455, 0.350, 0.545, 0.382)], [*cloth_, (0.455, 0.328)]),
                      # A shining hairpin at the back.
                      lambda rgb: soldiers.cover(rgb, [(0.875, 0.755, 0.95, 0.845)], [(0.60, 0.885)]))

# ---- A skull instead of the hair. Hair is what is dark in the picture, outside the face, the eyes and the mouth.

head = kinds.index('head')
to_world = body.matrix_world
bm = bmesh.new()
bm.from_mesh(body.data)
uv = bm.loops.layers.uv.active
size = face.shape[0]
light = soldiers.blur(face.max(2)[:, :, None], 6)[:, :, 0]


def hairy(u, v):
    """0 for skin, 1 for hair. v counts from the top."""
    if u < 0.215 and v > 0.58 or (0.19 < u < 0.33 and v > 0.85):
        return 0.0
    if math.hypot((u - 0.5) / 0.20, (v - 0.30) / 0.17) < 1 or (0.19 < min(u, 1 - u) < 0.29 and 0.29 < v < 0.42):
        return 0.0
    x, y = min(size - 1, max(0, int(u * size))), min(size - 1, max(0, int((1 - v) * size)))
    return float(np.clip((0.42 - light[y, x]) / 0.14, 0, 1))


mine = [f for f in bm.faces if f.material_index == head]
share = {}
for f in mine:
    for loop in f.loops:
        u, v = loop[uv].uv
        share[loop.vert] = max(share.get(loop.vert, 0), hairy(u, 1 - v))
# A striped hair clip, and strands that only lie below others.
clip = [f for f in mine if all(0.13 < l[uv].uv[0] < 0.215 and 0.18 < l[uv].uv[1] < 0.36 for l in f.loops)]
middle = (target['Bip01 LEye'].translation + target['Bip01 REye'].translation) / 2
his_middle = (A['Bip01 LEye'].translation + A['Bip01 REye'].translation) / 2
hm = next(i for i, m in enumerate(man.data.materials) if 'head' in m.name)
skull = BVHTree.FromPolygons([middle + (man.matrix_world @ v.co - his_middle) * SKULL for v in man.data.vertices], [tuple(p.vertices) for p in man.data.polygons if p.material_index == hm])
centre = middle + Vector((0, 0.062, 0.018))
back = to_world.inverted()
# Layers of hair that lie below others would end up in the same place as those.
bm.normal_update()
bm.verts.ensure_lookup_table()
bm.verts.index_update()
shape_ = BVHTree.FromPolygons([v.co.copy() for v in bm.verts], [tuple(v.index for v in f.verts) for f in mine if f not in clip])
inner = []
for f in mine:
    if f in clip or min(share[v] for v in f.verts) < 0.5:
        continue
    at = f.calc_center_median()
    out = back @ centre
    d = (at - out).normalized()
    hit = shape_.ray_cast(at + d * 0.12, d)[0]
    if hit is not None and (hit - at).length * to_world.to_scale().x < 0.06:
        inner.append(f)
lib.log('eyes at', [round(x, 3) for x in middle], 'his', [round(x, 3) for x in his_middle], '- hair clip', len(clip), 'faces')

edge = [to_world @ v.co for v, s in share.items() if 0.02 < s < 0.6]
moved = 0
for v, s in share.items():
    if s <= 0:
        continue
    p = to_world @ v.co
    d = (p - centre).normalized()
    hit = skull.ray_cast(centre, d)[0]
    if hit is None:
        continue
    # His ears stick out of the skull, and hers are somewhere else.
    if abs(hit.x) > 0.0705:
        hit = centre + (hit - centre) * (0.0705 / abs(hit.x))
    # At the neck a little less, or it would come through the collar.
    hit = centre + (hit - centre) * (1 - 0.17 * min(1, max(0, (middle.z - 0.045 - p.z) / 0.035)))
    far, want = (p - centre).length, (hit - centre).length
    # Near the hairline her own shape goes over into the skull.
    near = min(((p - e).length for e in edge), default=1)
    t = min(1, s * 1.2) * min(1, 0.35 + near / 0.03)
    if far > want or t > 0.9:
        v.co = back @ (centre + d * (far + (want - far) * t))
        moved += 1
# The ends of her hair would come through the collar.
low = [f for f in mine if f not in clip and min(share[v] for v in f.verts) > 0.3 and all((to_world @ v.co).z < middle.z - 0.085 for v in f.verts)]
# Tufts over the ears.
low += [f for f in mine if f not in low and max(share[v] for v in f.verts) > 0.25 and max(abs((to_world @ v.co).x) for v in f.verts) > 0.0730]
bmesh.ops.delete(bm, geom=list({*clip, *inner, *low}), context='FACES')
# Without a face around them corners would stay behind.
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
lib.log('scalp:', moved, 'corners moved,', len(inner), 'faces below others taken away')
bm.normal_update()
smooth = {v.index: v.normal.copy() for v, s in share.items() if v.is_valid and s > 0}
bm.verts.index_update()
smooth = {v.index: v.normal.copy() for v, s in share.items() if v.is_valid and s > 0}
bm.to_mesh(body.data)
bm.free()
me = body.data
normals = [Vector(c.vector) for c in me.corner_normals]
for loop in me.loops:
    if loop.vertex_index in smooth:
        normals[loop.index] = smooth[loop.vertex_index]
me.normals_split_custom_set(normals)
body.name = 'woman'
lib.log('woman', sum(len(p.vertices) - 2 for p in me.polygons), 'triangles, highest point', round(max((to_world @ v.co).z for v in me.vertices), 3))
for o in (man, his, hers):
    bpy.data.objects.remove(o)
soldiers.shade(body, SRC)
# The game puts the picture of his gloves on hers, so that it is there only once.
soldiers.gloves(body, SRC, lib.plain('woman-glove', (0.03, 0.03, 0.03), 0.8), NARROW)

if PREVIEW:
    import mathutils
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 10
    scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.8, .82, .85, 1)
    scene.render.resolution_x = scene.render.resolution_y = 520
    full = me.copy()
    for name, d, z, scale, helmet in (('all', (0, -1, 0), 0.92, 1.95, True), ('side', (1, 0, 0), 0.92, 1.95, True), ('face', (0, -1, 0.02), middle.z, 0.36, False), ('half', (-0.8, -0.8, 0.1), middle.z, 0.36, False), ('left', (1, 0, 0.05), middle.z, 0.36, False), ('back', (0.3, 1, 0.1), middle.z, 0.36, False)):
        b2 = bmesh.new()
        b2.from_mesh(full)
        if not helmet:
            h = kinds.index('helmet')
            bmesh.ops.delete(b2, geom=[f for f in b2.faces if f.material_index == h], context='FACES')
        b2.to_mesh(me)
        b2.free()
        c = bpy.data.cameras.new(name)
        c.type, c.ortho_scale = 'ORTHO', scale
        o = bpy.data.objects.new(name, c)
        scene.collection.objects.link(o)
        o.location = Vector((0, middle.y + 0.04, z)) + Vector(d) * 2
        o.rotation_euler = (-Vector(d)).to_track_quat('-Z', 'Y').to_euler()
        scene.camera = o
        scene.render.filepath = os.path.join(PREVIEW, name + '.png')
        bpy.ops.render.render(write_still=True)
    b2 = bmesh.new()
    b2.from_mesh(full)
    b2.to_mesh(me)
    b2.free()

bpy.ops.object.select_all(action='DESELECT')
for o in (rig, body):
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_animations=False, export_yup=True, export_skins=True, export_all_influences=False, export_morph=False, export_tangents=False)
lib.log(os.path.basename(OUT), round(os.path.getsize(OUT) / 1e6, 1), 'MB')
