"""Turns the Rocketbox soldier into the opponent: neutral colours, no flag or insignia, no goggles, four clips.
The same file also holds a smoother pair of sleeves and gloves for the first-person view.

    blender -b --factory-startup -P tools/bake/build_soldier.py -- <folder with a copy of assets-src/opponent> <out.glb> [preview]
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import bpy
import mathutils
import numpy as np

import lib

SRC, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
PREVIEW = 'preview' in sys.argv
scene = lib.reset()
scene.render.fps = 30


def load_fbx(name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=os.path.join(SRC, name))
    return [o for o in bpy.data.objects if o not in before]


new = load_fbx('Military_Male_04.fbx')
body = next(o for o in new if o.type == 'MESH')
rig = next(o for o in new if o.type == 'ARMATURE')
for o in new:
    if o not in (body, rig):
        bpy.data.objects.remove(o)
rig.animation_data_clear()


# ---- Colours

def pixels(name):
    img = bpy.data.images.load(os.path.join(SRC, name))
    img.colorspace_settings.name = 'Non-Color'
    w, h = img.size
    a = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(h, w, 4)[:, :, :3]


def write(name, rgb, colour):
    h, w = rgb.shape[:2]
    a = np.ones((h, w, 4), np.float32)
    a[:, :, :3] = np.clip(rgb, 0, 1)
    img = bpy.data.images.new(name, w, h)
    img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(a.ravel())
    img.filepath_raw, img.file_format = os.path.join(SRC, name + '.png'), 'PNG'
    img.save()
    bpy.data.images.remove(img)
    out = bpy.data.images.load(os.path.join(SRC, name + '.png'))
    out.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'
    return out


def blur(a, r):
    for axis in (0, 1):
        pad = np.concatenate([np.take(a, range(-r, 0), axis), a, np.take(a, range(r), axis)], axis)
        c = np.cumsum(pad, axis, dtype=np.float64)
        n = a.shape[axis]
        a = ((np.take(c, range(2 * r, 2 * r + n), axis) - np.take(c, range(0, n), axis)) / (2 * r)).astype(np.float32)
    return a


def cover(rgb, boxes, from_):
    """Paints cloth from another place over the flag and the badges. Boxes are shares of the picture, from the top left."""
    h, w = rgb.shape[:2]
    for (x0, y0, x1, y1), (sx, sy) in zip(boxes, from_):
        X0, X1, Y0, Y1 = int(x0 * w), int(x1 * w), int((1 - y1) * h), int((1 - y0) * h)
        SX, SY = int(sx * w), int((1 - sy) * h)
        patch = rgb[SY:SY + Y1 - Y0, SX:SX + X1 - X0].copy()
        soft = np.ones(patch.shape[:2], np.float32)
        for i in range(10):
            soft[i, :] *= i / 10
            soft[-1 - i, :] *= i / 10
            soft[:, i] *= i / 10
            soft[:, -1 - i] *= i / 10
        soft = soft[:, :, None]
        rgb[Y0:Y1, X0:X1] = rgb[Y0:Y1, X0:X1] * (1 - soft) + patch * soft
    return rgb


def cloth(rgb, dark, light, flat=0.62):
    """Dyes the pattern: keeps folds and seams, weakens the camouflage, and sets one range of colour."""
    grey = rgb @ np.array([0.30, 0.59, 0.11], np.float32)
    wide = blur(grey, 24)
    mixed = np.clip(grey - (wide - wide.mean()) * flat, 0, 1)
    t = np.clip((mixed - 0.08) / 0.62, 0, 1)[:, :, None]
    return np.array(dark, np.float32) * (1 - t) + np.array(light, np.float32) * t


def skin(rgb):
    return rgb


def material(kind):
    m = next(m for m in body.data.materials if m.name.startswith('sm005_' + kind))
    colour = pixels(f"sm005_{kind}_color{'' if kind == 'head' else '_acu'}.tga")
    if kind == 'body':
        colour = cover(colour, [(0.135, 0.525, 0.215, 0.68), (0.775, 0.54, 0.86, 0.68)], [(0.03, 0.50 + 0.18, ), (0.88, 0.50 + 0.18)])
        colour = cloth(colour, (0.030, 0.034, 0.036), (0.40, 0.415, 0.40))
    elif kind == 'equipment':
        colour = cloth(colour, (0.030, 0.031, 0.030), (0.40, 0.375, 0.32))
    elif kind == 'helmet':
        colour = cloth(colour, (0.022, 0.024, 0.026), (0.36, 0.37, 0.355))
    spec = pixels(f'sm005_{kind}_specular.tga').mean(2)
    rough = np.clip(0.95 - spec * (0.55 if kind == 'head' else 0.8), 0.35, 0.97)
    orm = np.stack([np.ones_like(rough), rough, np.zeros_like(rough)], 2)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    n.clear()
    out, bsdf = n.new('ShaderNodeOutputMaterial'), n.new('ShaderNodeBsdfPrincipled')
    l.new(bsdf.outputs[0], out.inputs[0])
    c, o, r = n.new('ShaderNodeTexImage'), n.new('ShaderNodeTexImage'), n.new('ShaderNodeTexImage')
    c.image, o.image, r.image = write(f'{kind}-colour', colour, True), write(f'{kind}-rough', orm, False), write(f'{kind}-relief', pixels(f'sm005_{kind}_normal.tga'), False)
    split, bump = n.new('ShaderNodeSeparateColor'), n.new('ShaderNodeNormalMap')
    l.new(c.outputs[0], bsdf.inputs['Base Color'])
    l.new(o.outputs[0], split.inputs[0])
    l.new(split.outputs['Green'], bsdf.inputs['Roughness'])
    l.new(split.outputs['Blue'], bsdf.inputs['Metallic'])
    l.new(r.outputs[0], bump.inputs['Color'])
    l.new(bump.outputs[0], bsdf.inputs['Normal'])
    m.use_backface_culling = True
    m.name = 'soldier-' + kind


for k in ('body', 'head', 'helmet', 'equipment'):
    material(k)

# ---- Shape

import bmesh

bm = bmesh.new()
bm.from_mesh(body.data)
mw = body.matrix_world
helmet = next(i for i, m in enumerate(body.data.materials) if m.name == 'soldier-helmet')
left = set(f for f in bm.faces if f.material_index == helmet)
gone = []
while left:
    group, todo = [], [left.pop()]
    while todo:
        f = todo.pop()
        group.append(f)
        for e in f.edges:
            for g in e.link_faces:
                if g in left:
                    left.remove(g)
                    todo.append(g)
    pts = [mw @ v.co for f in group for v in f.verts]
    # The folded-out goggles and their arm stick out in front of the face, far outside the head's hit area.
    if min(p.y for p in pts) < -0.165 and min(p.z for p in pts) > 1.55 and max(p.y for p in pts) < 0.02:
        gone += group
lib.log('goggles:', len(gone), 'faces removed')
bmesh.ops.delete(bm, geom=gone, context='FACES')
bm.to_mesh(body.data)
bm.free()
body.name = 'soldier'

# Sleeves and gloves for the first-person view: only the arms, with rounder shapes.
bpy.ops.object.select_all(action='DESELECT')
body.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.duplicate()
arms = bpy.context.view_layer.objects.active
arms.name = 'arms'
names = {g.index: g.name for g in arms.vertex_groups}
near = ('UpperArm', 'Forearm', 'Hand', 'Finger')
strong = [max(v.groups, key=lambda e: e.weight).group if v.groups else -1 for v in arms.data.vertices]
inside = [any(k in names.get(g, '') for k in near) for g in strong]
bm = bmesh.new()
bm.from_mesh(arms.data)
bm.verts.ensure_lookup_table()
bmesh.ops.delete(bm, geom=[f for f in bm.faces if not all(inside[v.index] for v in f.verts)], context='FACES')
bm.to_mesh(arms.data)
bm.free()
# Seen from the eye, the loose sleeves hide the hands. They become slimmer towards the bone; the gloves stay as they are.
def joint(name):
    return rig.matrix_world @ next(b for b in rig.data.bones if b.name.endswith(name)).head_local


for side in 'LR':
    shoulder, elbow, wrist = joint(f'{side} UpperArm'), joint(f'{side} Forearm'), joint(f'{side} Hand')
    index = {g.index: g.name for g in arms.vertex_groups if f' {side} ' in g.name}
    to_world, to_local = arms.matrix_world.copy(), arms.matrix_world.inverted()
    for v in arms.data.vertices:
        sleeve = sum(e.weight for e in v.groups if any(k in index.get(e.group, '') for k in ('UpperArm', 'Forearm')))
        if sleeve <= 0.01:
            continue
        at = to_world @ v.co
        ends = min(((elbow, wrist), (shoulder, elbow)), key=lambda ab: (at - mathutils.geometry.intersect_point_line(at, *ab)[0]).length)
        near_, t = mathutils.geometry.intersect_point_line(at, *ends)
        # Full effect at the elbow, less at the wrist, where the sleeve meets the glove.
        slim = 0.36 if ends[0] == shoulder else 0.36 - 0.14 * max(0, min(1, t)) ** 2
        v.co = to_local @ at.lerp(near_, slim * min(1, sleeve))
# The arms hang on nothing but themselves, so the rest of the body can stay away.
for g in list(arms.vertex_groups):
    if not any(k in g.name for k in near):
        arms.vertex_groups.remove(g)
bpy.ops.object.vertex_group_normalize_all(lock_active=False)
for mod in list(arms.modifiers):
    if mod.type != 'ARMATURE':
        arms.modifiers.remove(mod)
# The hands are made of pieces that only lie against each other. Rounding would pull them apart, and light would show between them.
bm = bmesh.new()
bm.from_mesh(arms.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0004 / arms.matrix_world.to_scale().x)
bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=10)
bm.to_mesh(arms.data)
bm.free()
sub = arms.modifiers.new('round', 'SUBSURF')
sub.levels = sub.render_levels = 1
sub.uv_smooth = 'PRESERVE_BOUNDARIES'
bpy.ops.object.modifier_move_to_index(modifier='round', index=0)
bpy.ops.object.modifier_apply(modifier='round')
arms.data.shade_smooth()
# Dark woven gloves, so that hands and sleeves are easy to tell apart. A clean cut above the wrist, then a pattern of our own.
WEAVE = 0.045  # metres covered by one picture


def weave_picture(name, size=512, threads=36):
    """Height of a twill weave with a little wear, as colour and relief pictures. Drawn here, so it needs no licence."""
    rng = np.random.default_rng(7)
    y, x = np.mgrid[0:size, 0:size] / size
    u, v = x * threads, y * threads
    over = ((np.floor(u) + np.floor(v)) % 4) < 2
    round_u, round_v = np.sin((u % 1) * np.pi), np.sin((v % 1) * np.pi)
    height = np.where(over, 0.55 + 0.45 * round_u ** 0.6, 0.45 * round_v ** 0.6)
    spectrum = np.fft.fft2(rng.standard_normal((size, size)))
    f = np.hypot(np.fft.fftfreq(size)[:, None], np.fft.fftfreq(size)[None]) * size
    cloud = np.real(np.fft.ifft2(spectrum * np.exp(-((f / 9) ** 2))))
    cloud = (cloud - cloud.min()) / (cloud.max() - cloud.min())
    height = height * (0.75 + 0.25 * cloud)
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * 0.9
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * 0.9
    n = np.dstack([-dx, -dy, np.ones_like(dx)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    shade_ = (0.095 + 0.06 * height + 0.045 * cloud)
    colour = np.dstack([shade_, shade_ * 1.0, shade_ * 1.03])
    out = []
    for kind, data in (('colour', colour), ('relief', n * 0.5 + 0.5)):
        img = bpy.data.images.new(f'{name}-{kind}', size, size)
        if kind == 'relief':
            img.colorspace_settings.name = 'Non-Color'
        img.pixels.foreach_set(np.dstack([data, np.ones((size, size))]).astype(np.float32).ravel())
        img.pack()
        out.append(img)
    return out


glove = bpy.data.materials.new('soldier-glove')
glove.use_nodes = True
nodes, links = glove.node_tree.nodes, glove.node_tree.links
shade = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
shade.inputs['Roughness'].default_value = 0.86
shade.inputs['Metallic'].default_value = 0
# Woven cloth has no shine. With it, folds that turn away from the eye would light up.
shade.inputs['Specular IOR Level'].default_value = 0
colour_tex, relief_tex, relief = nodes.new('ShaderNodeTexImage'), nodes.new('ShaderNodeTexImage'), nodes.new('ShaderNodeNormalMap')
colour_tex.image, relief_tex.image = weave_picture('soldier-glove')
links.new(colour_tex.outputs['Color'], shade.inputs['Base Color'])
links.new(relief_tex.outputs['Color'], relief.inputs['Color'])
links.new(relief.outputs['Normal'], shade.inputs['Normal'])
arms.data.materials.append(glove)
bm = bmesh.new()
bm.from_mesh(arms.data)
uv = bm.loops.layers.uv.active
turn = arms.matrix_world.inverted()
size_ = arms.matrix_world.to_scale().x
for side in 'LR':
    elbow, wrist = turn @ joint(f'{side} Forearm'), turn @ joint(f'{side} Hand')
    along = (wrist - elbow).normalized()
    cut = elbow + (wrist - elbow) * 0.90
    mine = [f for f in bm.faces if (f.calc_center_median().x > 0) == (wrist.x > 0)]
    geom = mine + list({e for f in mine for e in f.edges}) + list({v for f in mine for v in f.verts})
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=cut, plane_no=along)
    # Two directions around the hand, so that the weave follows it instead of the old picture's layout.
    across = along.orthogonal().normalized()
    up = along.cross(across)
    for f in bm.faces:
        if (f.calc_center_median().x > 0) != (wrist.x > 0) or (f.calc_center_median() - cut).dot(along) <= 0:
            continue
        f.material_index = len(arms.data.materials) - 1
        n = f.normal
        # The side the face looks at decides which two directions the picture runs along.
        k = max(range(3), key=lambda i: abs(n.dot((along, across, up)[i])))
        s_, t_ = ((across, up), (along, up), (along, across))[k]
        for loop in f.loops:
            loop[uv].uv = (loop.vert.co.dot(s_) * size_ / WEAVE, loop.vert.co.dot(t_) * size_ / WEAVE)
bm.to_mesh(arms.data)
bm.free()
lib.log('soldier', sum(len(p.vertices) - 2 for p in body.data.polygons), 'triangles, arms', sum(len(p.vertices) - 2 for p in arms.data.polygons))

# ---- Clips. Both skeletons follow the same convention, so directions can be copied bone by bone.

CLIPS = {'idle': ('m_idle_neutral_01.max.fbx', 1, 120), 'walk': ('m_walk_neutral.max.fbx', 1, 33), 'run': ('m_run_neutral.max.fbx', 1, 24), 'crouch': ('m_crouch_idle.max.fbx', 1, 90)}
KEEP = [b.name for b in rig.data.bones if not any(k in b.name for k in ('Eye', 'Mouth', 'Lip', 'lip', 'Jaw', 'Tongue', 'Masseter', 'Caninus', 'Cheek', 'brow', 'Nose', 'Finger'))]
rest_world = {b.name: (rig.matrix_world @ b.matrix_local) for b in rig.data.bones}
for name, (file, first, last) in CLIPS.items():
    new = load_fbx(file)
    src = next(o for o in new if o.type == 'ARMATURE')
    action = bpy.data.actions.new(name)
    rig.animation_data_create()
    rig.animation_data.action = action
    feet = []
    step = 3 if name in ('idle', 'crouch') else 1
    for f in range(first, last + 1, step):
        scene.frame_set(f)
        want = {n: (src.matrix_world @ src.pose.bones[n].matrix).to_quaternion() for n in KEEP if n in src.pose.bones}
        hip = (src.matrix_world @ src.pose.bones['Bip01 Pelvis'].matrix).translation
        feet.append([(src.matrix_world @ src.pose.bones[n].matrix).translation - hip for n in ('Bip01 L Foot', 'Bip01 R Foot')])
        world = {}
        for b in rig.data.bones:
            parent = world.get(b.parent.name) if b.parent else rig.matrix_world.copy()
            local_rest = (b.parent.matrix_local.inverted() @ b.matrix_local) if b.parent else b.matrix_local.copy()
            here = parent @ local_rest
            if b.name in want:
                q = here.inverted().to_quaternion() @ want[b.name] if False else here.to_quaternion().inverted() @ want[b.name]
                p = rig.pose.bones[b.name]
                p.rotation_mode = 'QUATERNION'
                p.rotation_quaternion = q
                p.keyframe_insert('rotation_quaternion', frame=(f - first))
                shift = mathutils.Matrix()
                if b.name == 'Bip01 Pelvis':
                    move = here.inverted() @ mathutils.Vector((0, 0, hip.z))
                    p.location = move
                    p.keyframe_insert('location', frame=(f - first))
                    shift = mathutils.Matrix.Translation(move)
                here = here @ shift @ q.to_matrix().to_4x4()
            world[b.name] = here
    # While a foot stands on the ground it moves back as fast as the body moves forward.
    speeds = [max((b[i].y - a[i].y) * 30 / step for i in (0, 1)) for a, b in zip(feet, feet[1:])]
    lib.log(name, 'length', round((last - first) / 30, 2), 's, ground speed about', round(float(np.median(speeds)), 2), 'm/s, hip height', round(hip.z, 2))
    for o in new:
        bpy.data.objects.remove(o)
for a in list(bpy.data.actions):
    if a.name not in CLIPS:
        bpy.data.actions.remove(a)
    else:
        a.use_fake_user = True

if PREVIEW:
    scene.cycles.device = 'CPU'
    scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.55, .57, .6, 1)
    lib.area_light('l', (1.5, 3.2, -2.5), (2, 2), 160, (1, 1, 1))
    arms.hide_render = True
    for name, frame in (('idle', 0), ('walk', 8), ('run', 6), ('crouch', 0)):
        rig.animation_data.action = bpy.data.actions[name]
        scene.frame_set(frame)
        lib.camera((1.7, 1.35, -2.9), (0, 0.92, 0), 36, 420, 520)
        lib.render(os.path.join(SRC, f'pose-{name}.png'), 16)
    # Blender looks along +y at the soldier's face, the game looks along -z.
else:
    rig.animation_data.action = None
    for p in rig.pose.bones:
        p.matrix_basis = mathutils.Matrix()
    bpy.ops.object.select_all(action='DESELECT')
    for o in (rig, body, arms):
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_animations=True, export_animation_mode='ACTIONS', export_yup=True,
                              export_skins=True, export_all_influences=False, export_morph=False, export_optimize_animation_size=True, export_tangents=False)
    lib.log(os.path.basename(OUT), round(os.path.getsize(OUT) / 1e6, 1), 'MB')
