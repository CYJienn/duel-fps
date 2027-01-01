"""Shared Blender helpers: materials, boxes with world-space texture coordinates, lightmap packing, baking.

Game coordinates are x, y up, z. Blender is x, y, z up. The glTF exporter turns Blender's back into the game's,
so a game point (x, y, z) is placed at (x, -z, y) here.
"""
import hashlib
import math
import os
import tempfile
import time

import bpy
import mathutils
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
TEXTURES = os.path.join(ROOT, 'assets-src', 'textures')


def log(*a):
    print('[bake]', *a, flush=True)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA'):
        try:
            prefs.compute_device_type = kind
        except TypeError:
            continue
        prefs.get_devices()
        gpus = [d for d in prefs.devices if d.type == kind]
        if gpus:
            for d in prefs.devices:
                d.use = d.type == kind
            scene.cycles.device = 'GPU'
            log('baking on', gpus[0].name, kind)
            break
    else:
        log('no usable graphics chip, baking on the processor')
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 8
    scene.cycles.sample_clamp_indirect = 10
    scene.cycles.use_adaptive_sampling = False
    scene.world = bpy.data.worlds.new('World')
    scene.world.use_nodes = True
    return scene


def image(path, colour):
    img = bpy.data.images.load(path, check_existing=True)
    img.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'
    return img


# Raise this number after changing how graded() works.
GRADE = 1


def graded(folder, name, colour, saturation, contrast):
    """A copy of the photograph with a chosen average colour (linear light), so all surfaces share one palette."""
    out = os.path.join(tempfile.gettempdir(), 'duel-textures')
    os.makedirs(out, exist_ok=True)
    photo = os.path.join(TEXTURES, folder, 'Diffuse.jpg')
    # The same photograph with the same wishes gives the same picture, so it is made only once.
    wish = hashlib.sha1(repr((GRADE, folder, os.path.getmtime(photo), colour, saturation, contrast)).encode()).hexdigest()[:12]
    path = os.path.join(out, f'{name}-{wish}.jpg')
    if os.path.exists(path):
        return path
    src = bpy.data.images.load(photo)
    src.colorspace_settings.name = 'Non-Color'
    w, h = src.size
    px = np.empty(w * h * 4, np.float32)
    src.pixels.foreach_get(px)
    bpy.data.images.remove(src)
    rgb = px.reshape(-1, 4)[:, :3]
    lin = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    grey = (lin @ np.array([0.2126, 0.7152, 0.0722], np.float32))[:, None]
    mean = grey.mean()
    tone = np.power(np.maximum(grey, 1e-5) / mean, contrast) * mean
    lin = (grey + (lin - grey) * saturation) / np.maximum(grey, 1e-5) * tone
    lin = np.clip(lin / lin.mean(0) * np.array(colour, np.float32), 0, 1)
    srgb = np.where(lin <= 0.0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - 0.055)
    out_px = np.ones(w * h * 4, np.float32)
    out_px.reshape(-1, 4)[:, :3] = srgb
    img = bpy.data.images.new(f'{name}-graded', w, h)
    img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(out_px)
    # Under another name first, so that a run that is stopped here leaves no half picture behind.
    img.filepath_raw, img.file_format = path + '.part', 'JPEG'
    img.save(quality=92)
    bpy.data.images.remove(img)
    os.replace(path + '.part', path)
    return path


def textured(name, folder, colour=None, saturation=1.0, contrast=1.0, bump=1.0):
    """A material from one Poly Haven set. colour is the wanted average, in linear light."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    bsdf = n['Principled BSDF']
    base = os.path.join(TEXTURES, folder)
    paint = n.new('ShaderNodeTexImage')
    paint.image = image(graded(folder, name, colour, saturation, contrast) if colour else os.path.join(base, 'Diffuse.jpg'), True)
    l.new(paint.outputs['Color'], bsdf.inputs['Base Color'])
    arm = n.new('ShaderNodeTexImage')
    arm.image = image(os.path.join(base, 'arm.jpg'), False)
    split = n.new('ShaderNodeSeparateColor')
    l.new(arm.outputs['Color'], split.inputs['Color'])
    l.new(split.outputs['Green'], bsdf.inputs['Roughness'])
    l.new(split.outputs['Blue'], bsdf.inputs['Metallic'])
    nor = n.new('ShaderNodeTexImage')
    nor.image = image(os.path.join(base, 'nor_gl.jpg'), False)
    relief = n.new('ShaderNodeNormalMap')
    relief.inputs['Strength'].default_value = bump
    l.new(nor.outputs['Color'], relief.inputs['Color'])
    l.new(relief.outputs['Normal'], bsdf.inputs['Normal'])
    return m


def plain(name, colour, roughness=1.0, metallic=0.0, emit=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*colour, 1)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    if emit:
        bsdf.inputs['Emission Color'].default_value = (*emit[0], 1)
        bsdf.inputs['Emission Strength'].default_value = emit[1]
    return m


def mesh_object(name, verts, faces, material, density=1.0):
    """verts are game coordinates. density scales how many lightmap pixels the object gets."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([(x, -z, y) for x, y, z in verts], [], faces)
    me.materials.append(material)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    ob['density'] = density
    return ob


BOX_FACES = {'bottom': (0, 1, 2, 3), 'top': (4, 7, 6, 5), 'south': (3, 2, 6, 7), 'north': (1, 0, 4, 5), 'east': (2, 1, 5, 6), 'west': (0, 3, 7, 4)}


def box(name, lo, hi, material, skip=(), bevel=0.0, density=1.0, metres=2.0, top=None):
    """An axis-aligned box. skip names faces nobody can see. top(x, z) may give a sloped top."""
    (x0, y0, z0), (x1, y1, z1) = lo, hi
    verts = [(x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), (x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1)]
    if top:
        verts[4:] = [(x, top(x, z), z) for x, _, z in verts[4:]]
    ob = mesh_object(name, verts, list(BOX_FACES.values()), material, density)
    if bevel > 0:
        mod = ob.modifiers.new('bevel', 'BEVEL')
        mod.width, mod.segments, mod.limit_method = bevel, 2, 'ANGLE'
        mod.harden_normals = True
        apply_modifiers(ob)
    drop_faces(ob, lo, hi, skip)
    world_uv(ob, metres)
    return ob


def apply_modifiers(ob):
    # On a desk of its own. In the large scene Blender would go through thousands of objects for each of them.
    desk = bpy.data.scenes.get('desk') or bpy.data.scenes.new('desk')
    desk.collection.objects.link(ob)
    layer = desk.view_layers[0]
    layer.update()
    deps = layer.depsgraph
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(deps), preserve_all_data_layers=True, depsgraph=deps)
    desk.collection.objects.unlink(ob)
    ob.modifiers.clear()
    ob.data = me


def drop_faces(ob, lo, hi, skip):
    if not skip:
        return
    import bmesh
    planes = {'bottom': (2, lo[1]), 'top': (2, hi[1]), 'south': (1, -hi[2]), 'north': (1, -lo[2]), 'east': (0, hi[0]), 'west': (0, lo[0])}
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    gone = [f for f in bm.faces if any(all(abs(v.co[planes[s][0]] - planes[s][1]) < 1e-4 for v in f.verts) for s in skip)]
    bmesh.ops.delete(bm, geom=gone, context='FACES')
    bm.to_mesh(ob.data)
    bm.free()


def world_uv(ob, metres):
    """Texture coordinates in metres, so every surface has the same amount of detail."""
    me = ob.data
    uv = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        n = p.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for li in p.loop_indices:
            x, y, z = ob.matrix_world @ me.vertices[me.loops[li].vertex_index].co
            u, v = ((y, z), (x, z), (x, y))[ax]
            uv.data[li].uv = (u / metres, v / metres)


def islands(me, uv):
    """For every face the number of its first neighbour in the same piece of the light picture. Blender's own function takes minutes for this."""
    m, n = len(me.polygons), len(me.loops)
    corner, counts = np.empty(n, np.int32), np.empty(m, np.int32)
    me.loops.foreach_get('vertex_index', corner)
    me.polygons.foreach_get('loop_total', counts)
    face = np.repeat(np.arange(m), counts)
    # Faces hang together where they share a corner of the mesh at the same place of the picture.
    keys = np.stack([corner.astype(np.int64), *np.round(uv * 1e5).astype(np.int64).T], 1)
    _, shared = np.unique(keys, axis=0, return_inverse=True)
    shared = shared.ravel()
    label = np.arange(m)
    while True:
        first = np.full(shared.max() + 1, m)
        np.minimum.at(first, shared, label[face])
        now = label.copy()
        np.minimum.at(now, face, first[shared])
        if (now == label).all():
            return label
        label = now


def pack_lightmap(objects, size, texels_per_metre=40, padding=4, least=3.2):
    """Joins everything and gives it a second set of texture coordinates without overlaps. least: no piece is thinner than so many pixels."""
    start = time.time()
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objects:
        me = ob.data
        while len(me.uv_layers) > 1:
            me.uv_layers.remove(me.uv_layers[-1])
        me.uv_layers[0].name = 'UVMap'
        me.uv_layers.new(name='Lightmap')
        old = me.attributes.get('density')
        if old:
            me.attributes.remove(old)
        me.attributes.new('density', 'FLOAT', 'FACE').data.foreach_set('value', np.full(len(me.polygons), ob.get('density', 1.0), np.float32))
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    me = ob.data
    me.uv_layers['UVMap'].active_render = True
    me.uv_layers.active = me.uv_layers['Lightmap']
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.0, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    # Every face gets its fair number of pixels: its real size times its density.
    me = ob.data
    n, m = len(me.loops), len(me.polygons)
    density, areas, counts = np.empty(m, np.float32), np.empty(m, np.float32), np.empty(m, np.int32)
    me.attributes['density'].data.foreach_get('value', density)
    me.polygons.foreach_get('area', areas)
    me.polygons.foreach_get('loop_total', counts)
    uv = np.empty(n * 2, np.float32)
    layer = me.uv_layers['Lightmap'].data
    layer.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    used, real = uv_area(ob)
    uv *= (np.repeat(density, counts) * texels_per_metre / size / math.sqrt(used / real))[:, None]
    # A strip thinner than a pixel would get no light at all and turn black. So nothing is thinner than this.
    least /= size
    label = islands(me, uv)
    count = len(np.unique(label))
    island = label[np.repeat(np.arange(m), counts)]
    lo, hi = np.full((island.max() + 1, 2), np.inf, np.float32), np.full((island.max() + 1, 2), -np.inf, np.float32)
    np.minimum.at(lo, island, uv)
    np.maximum.at(hi, island, uv)
    wide = hi - lo
    grow = np.where((wide > 1e-7) & (wide < least), least / np.maximum(wide, 1e-7), 1.0).astype(np.float32)
    middle = (lo + hi) / 2
    uv = middle[island] + (uv - middle[island]) * grow[island]
    layer.foreach_set('uv', uv.ravel())
    me.attributes.remove(me.attributes['density'])
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, rotate_method='AXIS_ALIGNED', scale=True, margin_method='FRACTION', margin=padding / size, shape_method='AABB')
    bpy.ops.object.mode_set(mode='OBJECT')
    log(count, 'islands')
    used, real = uv_area(ob)
    log(f'packed in {time.time() - start:.0f} s: {used * 100:.0f}% of the lightmap used, {math.sqrt(used / real) * size:.0f} pixels per metre on average')
    return ob


def uv_area(ob):
    me = ob.data
    n, m = len(me.loops), len(me.polygons)
    uv, areas, totals = np.empty(n * 2, np.float32), np.empty(m, np.float32), np.empty(m, np.int32)
    me.uv_layers['Lightmap'].data.foreach_get('uv', uv)
    me.polygons.foreach_get('area', areas)
    me.polygons.foreach_get('loop_total', totals)
    uv = uv.reshape(-1, 2).astype(np.float64)
    starts = np.concatenate(([0], np.cumsum(totals)[:-1]))
    after = np.arange(n) + 1
    after[starts + totals - 1] = starts
    cross = uv[:, 0] * uv[after, 1] - uv[after, 0] * uv[:, 1]
    return float(np.abs(np.add.reduceat(cross, starts)).sum() / 2), float(areas.sum())


def bake_lightmap(ob, size, samples):
    """Diffuse light without surface colour, 32-bit. The value is irradiance / pi."""
    scene = bpy.context.scene
    img = bpy.data.images.new('lightmap', size, size, alpha=False, float_buffer=True)
    img.colorspace_settings.name = 'Linear Rec.709'
    muted = []
    for m in {s.material for s in ob.material_slots if s.material}:
        n = m.node_tree.nodes
        t = n.new('ShaderNodeTexImage')
        t.image = img
        for other in n:
            other.select = False
        t.select = True
        n.active = t
        # Fine surface relief is smaller than a lightmap pixel and would only add noise.
        bsdf = n.get('Principled BSDF')
        if bsdf and bsdf.inputs['Normal'].is_linked:
            link = bsdf.inputs['Normal'].links[0]
            muted.append((m, link.from_socket, bsdf.inputs['Normal']))
            m.node_tree.links.remove(link)
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    ob.data.uv_layers.active = ob.data.uv_layers['Lightmap']
    scene.cycles.samples = samples
    start = time.time()
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=8, margin_type='EXTEND', use_clear=True)
    log(f'baked {size} x {size} with {samples} samples in {time.time() - start:.0f} s')
    for m, a, b in muted:
        m.node_tree.links.new(a, b)
    for s in ob.material_slots:
        n = s.material.node_tree.nodes
        for t in [t for t in n if t.type == 'TEX_IMAGE' and t.image == img]:
            n.remove(t)
    ob.data.uv_layers.active = ob.data.uv_layers['UVMap']
    return img


def grime(ob, img, size):
    """Large soft stains and dirt near the floor, as a multiplier. It hides that the photographs repeat."""
    m = bpy.data.materials.new('grime')
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    n.clear()
    geo, split, out, emit = n.new('ShaderNodeNewGeometry'), n.new('ShaderNodeSeparateXYZ'), n.new('ShaderNodeOutputMaterial'), n.new('ShaderNodeEmission')
    l.new(geo.outputs['Position'], split.inputs['Vector'])

    def noise(scale, detail, lo, hi, stretch=(1, 1, 1)):
        s, t, r = n.new('ShaderNodeVectorMath'), n.new('ShaderNodeTexNoise'), n.new('ShaderNodeMapRange')
        s.operation = 'MULTIPLY'
        s.inputs[1].default_value = stretch
        l.new(geo.outputs['Position'], s.inputs[0])
        l.new(s.outputs[0], t.inputs['Vector'])
        t.inputs['Scale'].default_value, t.inputs['Detail'].default_value, t.inputs['Roughness'].default_value = scale, detail, 0.62
        l.new(t.outputs[0], r.inputs['Value'])
        r.inputs['From Min'].default_value, r.inputs['From Max'].default_value = 0.32, 0.62
        r.inputs['To Min'].default_value, r.inputs['To Max'].default_value = lo, hi
        return r.outputs['Result']

    def math_(op, a, b):
        x = n.new('ShaderNodeMath')
        x.operation = op
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)):
                x.inputs[i].default_value = v
            else:
                l.new(v, x.inputs[i])
        return x.outputs[0]

    big = noise(0.42, 7, 0.70, 1.04)
    streaks = noise(1.7, 5, 0.82, 1.03, (1, 1, 0.12))
    foot = n.new('ShaderNodeMapRange')
    l.new(math_('ADD', split.outputs['Z'], math_('MULTIPLY', noise(2.3, 6, 0, 1), -0.35)), foot.inputs['Value'])
    foot.inputs['From Min'].default_value, foot.inputs['From Max'].default_value = -0.2, 0.5
    foot.inputs['To Min'].default_value, foot.inputs['To Max'].default_value = 0.62, 1.0
    up = n.new('ShaderNodeSeparateXYZ')
    l.new(geo.outputs['Normal'], up.inputs['Vector'])
    upright = math_('LESS_THAN', math_('ABSOLUTE', up.outputs['Z'], 0), 0.5)
    wall = math_('MULTIPLY', streaks, foot.outputs['Result'])
    wall = math_('ADD', math_('MULTIPLY', wall, upright), math_('SUBTRACT', 1, upright))
    l.new(math_('MULTIPLY', big, wall), emit.inputs['Strength'])
    l.new(emit.outputs[0], out.inputs['Surface'])
    t = n.new('ShaderNodeTexImage')
    t.image = bpy.data.images.new('grime', size, size, alpha=False, float_buffer=True)
    t.image.colorspace_settings.name = 'Non-Color'
    n.active = t
    was = [s.material for s in ob.material_slots]
    for s in ob.material_slots:
        s.material = m
    ob.data.uv_layers.active = ob.data.uv_layers['Lightmap']
    bpy.context.scene.cycles.samples = 4
    bpy.ops.object.bake(type='EMIT', margin=8, margin_type='EXTEND', use_clear=True)
    for s, old in zip(ob.material_slots, was):
        s.material = old
    ob.data.uv_layers.active = ob.data.uv_layers['UVMap']
    a, b = np.empty(size * size * 4, np.float32), np.empty(size * size * 4, np.float32)
    img.pixels.foreach_get(a)
    t.image.pixels.foreach_get(b)
    a = a.reshape(-1, 4)
    a[:, :3] *= np.where(b.reshape(-1, 4)[:, :1] > 0, b.reshape(-1, 4)[:, :1], 1)
    dirty = bpy.data.images.new('light-dirty', size, size, alpha=False, float_buffer=True)
    dirty.colorspace_settings.name = 'Linear Rec.709'
    dirty.pixels.foreach_set(a.ravel())
    return dirty


def save_exr(img, path, codec='ZIP', half=False):
    s = bpy.data.scenes.new('exr')
    f = s.render.image_settings
    f.file_format, f.color_mode, f.color_depth, f.exr_codec = 'OPEN_EXR', 'RGB', '16' if half else '32', codec
    # Only counts for the DWA formats. About 1% average error on walls and floors, 2% on props. At 80 the light of Depot is 2 MB larger.
    f.quality = 60
    s.view_settings.view_transform = 'Raw'
    img.save_render(path, scene=s)
    bpy.data.scenes.remove(s)


def denoise(path_in, path_out, size, codec='DWAB'):
    """Cycles silently skips denoising for diffuse bakes, so it is a separate step."""
    s = bpy.data.scenes.new('denoise')
    s.render.resolution_x = s.render.resolution_y = size
    s.render.resolution_percentage = 100
    s.view_settings.view_transform = 'Raw'
    f = s.render.image_settings
    f.file_format, f.color_mode, f.color_depth, f.exr_codec = 'OPEN_EXR', 'RGB', '16', codec
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    s.collection.objects.link(cam)
    s.camera = cam
    s.render.engine = 'BLENDER_WORKBENCH'
    tree = bpy.data.node_groups.new('denoise', 'CompositorNodeTree')
    tree.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    src = tree.nodes.new('CompositorNodeImage')
    src.image = bpy.data.images.load(path_in)
    src.image.colorspace_settings.name = 'Linear Rec.709'
    dn = tree.nodes.new('CompositorNodeDenoise')
    out = tree.nodes.new('NodeGroupOutput')
    tree.links.new(src.outputs['Image'], dn.inputs['Image'])
    tree.links.new(dn.outputs['Image'], out.inputs[0])
    s.compositing_node_group = tree
    s.render.use_compositing = True
    s.render.filepath = path_out
    bpy.ops.render.render(write_still=True, scene=s.name)
    bpy.data.scenes.remove(s)


def export_glb(objects, path, textures=True):
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objects:
        ob.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_texcoords=True, export_normals=True,
                              export_tangents=False, export_materials='EXPORT', export_image_format='AUTO' if textures else 'NONE', export_yup=True)
    log(f'{os.path.basename(path)} {os.path.getsize(path) / 1e6:.1f} MB')


def area_light(name, at, size, power, colour):
    """A downward lamp. power in watts, as Blender counts it."""
    data = bpy.data.lights.new(name, 'AREA')
    data.shape, data.size, data.size_y, data.energy, data.color = 'RECTANGLE', size[0], size[1], power, colour
    ob = bpy.data.objects.new(name, data)
    ob.location = (at[0], -at[2], at[1])
    bpy.context.scene.collection.objects.link(ob)
    ob.visible_camera = False
    return ob


def camera(at, look, fov_vertical, width, height):
    data = bpy.data.cameras.new('camera')
    data.sensor_fit, data.angle = 'VERTICAL', math.radians(fov_vertical)
    data.clip_start, data.clip_end = 0.05, 100
    ob = bpy.data.objects.new('camera', data)
    a, b = mathutils.Vector((at[0], -at[2], at[1])), mathutils.Vector((look[0], -look[2], look[1]))
    ob.location = a
    ob.rotation_euler = (b - a).to_track_quat('-Z', 'Y').to_euler()
    s = bpy.context.scene
    s.collection.objects.link(ob)
    s.camera = ob
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = width, height, 100
    return ob


def render(path, samples, exr=False, transform='AgX', exposure=0.0):
    s = bpy.context.scene
    s.cycles.samples = samples
    s.cycles.use_denoising = True
    s.view_settings.view_transform = 'Raw' if exr else transform
    s.view_settings.exposure = exposure
    f = s.render.image_settings
    f.file_format, f.color_mode = ('OPEN_EXR', 'RGB') if exr else ('PNG', 'RGB')
    if exr:
        f.color_depth = '32'
    s.render.filepath = path
    bpy.ops.render.render(write_still=True)
