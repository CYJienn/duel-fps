"""What both soldiers from Rocketbox need: reading and writing pictures, plain cloth instead of camouflage, no flags."""
import os

import bpy
import numpy as np


def load_fbx(folder, name):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=os.path.join(folder, name))
    return [o for o in bpy.data.objects if o not in before]


def pixels(path):
    img = bpy.data.images.load(path)
    img.colorspace_settings.name = 'Non-Color'
    w, h = img.size
    a = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(h, w, 4)[:, :, :3]


def write(path, rgb, colour):
    h, w = rgb.shape[:2]
    a = np.ones((h, w, 4), np.float32)
    a[:, :, :3] = np.clip(rgb, 0, 1)
    img = bpy.data.images.new(os.path.basename(path), w, h)
    img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(a.ravel())
    img.filepath_raw, img.file_format = path + '.png', 'PNG'
    img.save()
    bpy.data.images.remove(img)
    out = bpy.data.images.load(path + '.png')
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


FLAGS = [(0.135, 0.525, 0.215, 0.68), (0.775, 0.54, 0.86, 0.68)], [(0.03, 0.50 + 0.18), (0.88, 0.50 + 0.18)]


def material(body, folder, prefix, kind, name, flags=FLAGS, head=None):
    """Turns the material of one part into the one of the game. head: changes the picture of the face."""
    m = next(m for m in body.data.materials if m.name.startswith(f'{prefix}_{kind}'))
    file = lambda what: os.path.join(folder, f'{prefix}_{kind}_{what}.tga')
    colour = pixels(file('color' if kind == 'head' else 'color_acu'))
    if kind == 'body':
        colour = cloth(cover(colour, *flags), (0.030, 0.034, 0.036), (0.40, 0.415, 0.40))
    elif kind == 'equipment':
        colour = cloth(colour, (0.030, 0.031, 0.030), (0.40, 0.375, 0.32))
    elif kind == 'helmet':
        colour = cloth(colour, (0.022, 0.024, 0.026), (0.36, 0.37, 0.355))
    elif head:
        colour = head(colour)
    spec = pixels(file('specular')).mean(2)
    rough = np.clip(0.95 - spec * (0.55 if kind == 'head' else 0.8), 0.35, 0.97)
    orm = np.stack([np.ones_like(rough), rough, np.zeros_like(rough)], 2)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    n.clear()
    out, bsdf = n.new('ShaderNodeOutputMaterial'), n.new('ShaderNodeBsdfPrincipled')
    l.new(bsdf.outputs[0], out.inputs[0])
    c, o, r = n.new('ShaderNodeTexImage'), n.new('ShaderNodeTexImage'), n.new('ShaderNodeTexImage')
    at = lambda what: os.path.join(folder, f'{name}-{kind}-{what}')
    c.image, o.image, r.image = write(at('colour'), colour, True), write(at('rough'), orm, False), write(at('relief'), pixels(file('normal')), False)
    split, bump = n.new('ShaderNodeSeparateColor'), n.new('ShaderNodeNormalMap')
    l.new(c.outputs[0], bsdf.inputs['Base Color'])
    l.new(o.outputs[0], split.inputs[0])
    l.new(split.outputs['Green'], bsdf.inputs['Roughness'])
    l.new(split.outputs['Blue'], bsdf.inputs['Metallic'])
    l.new(r.outputs[0], bump.inputs['Color'])
    l.new(bump.outputs[0], bsdf.inputs['Normal'])
    m.use_backface_culling = True
    m.name = f'{name}-{kind}'
    return m


def shade(body, folder, size=1024, samples=48, reach=0.16):
    """
    Works out how little light reaches the places between pouches, under straps and in folds, and puts it into the red part of the
    roughness picture, and a little into the colour. The head is done without the helmet, because somebody may not wear one.
    """
    scene = bpy.context.scene
    scene.world.light_settings.distance = reach
    scene.cycles.samples = samples
    parts = list(body.data.materials)
    helmet = next((i for i, m in enumerate(parts) if m.name.endswith('helmet')), -1)
    found = {}
    import bmesh
    for bare in (True, False):
        ob = body.copy()
        ob.data = body.data.copy()
        ob.parent = None
        ob.matrix_world = body.matrix_world
        ob.modifiers.clear()
        scene.collection.objects.link(ob)
        if bare:
            bm = bmesh.new()
            bm.from_mesh(ob.data)
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index == helmet], context='FACES')
            bm.to_mesh(ob.data)
            bm.free()
        nodes = []
        for i, m in enumerate(parts):
            t = m.node_tree.nodes.new('ShaderNodeTexImage')
            t.image = bpy.data.images.new(f'shade-{i}-{bare}', size, size, float_buffer=True)
            t.image.colorspace_settings.name = 'Non-Color'
            m.node_tree.nodes.active = t
            nodes.append((m, t))
        hidden = body.hide_render
        body.hide_render = True
        bpy.ops.object.select_all(action='DESELECT')
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(type='AO', margin=12, use_clear=True)
        body.hide_render = hidden
        for i, (m, t) in enumerate(nodes):
            if (i == helmet) != bare:
                a = np.empty(size * size * 4, np.float32)
                t.image.pixels.foreach_get(a)
                found[m.name] = blur(a.reshape(size, size, 4)[:, :, :1], 1)
            m.node_tree.nodes.remove(t)
        bpy.data.objects.remove(ob)
    for m in parts:
        bsdf = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        paint = bsdf.inputs['Base Color'].links[0].from_node
        orm = bsdf.inputs['Roughness'].links[0].from_node.inputs[0].links[0].from_node
        for node, what in ((paint, 'colour'), (orm, 'rough')):
            w, h = node.image.size
            a = np.empty(w * h * 4, np.float32)
            node.image.pixels.foreach_get(a)
            a = a.reshape(h, w, 4)
            k = max(1, w // size)
            # Where nothing was measured there is no surface.
            s = np.clip(np.kron(found[m.name][:, :, 0], np.ones((k, k), np.float32))[:h, :w], 0, 1)
            s = np.where(s > 0.002, s, 1)[:, :, None]
            rgb = a[:, :, :3] * (0.62 + 0.38 * s) if what == 'colour' else np.concatenate([np.clip(0.06 + s * 1.05, 0, 1), a[:, :, 1:3]], 2)
            node.image = write(os.path.join(folder, f'{m.name}-{what}-shade'), rgb, what == 'colour')
    print('[bake] shade of', body.name, {k: round(float(v.mean()), 2) for k, v in found.items()}, flush=True)


def gloves(body, folder, stuff, shift=0.0):
    """
    Puts the gloves of glove.py on a whole soldier instead of the hands from the file. build_soldier.py has saved them with fewer
    corners. shift: how far the hands of this body are nearer to its middle.
    """
    import bmesh
    import mathutils
    data = np.load(os.path.join(folder, 'glove-far.npz'), allow_pickle=True)
    names = {g.index: g.name for g in body.vertex_groups}
    hand = lambda n: ' Hand' in n or 'Finger' in n
    bm = bmesh.new()
    bm.from_mesh(body.data)
    layer = bm.verts.layers.deform.active
    mine = {v for v in bm.verts if sum(w for g, w in v[layer].items() if hand(names[g])) > 0.5}
    # What is left of the old hand lies inside the cuff.
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(v in mine for v in f.verts)], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(body.data)
    bm.free()
    back = body.matrix_world.inverted()
    new = []
    for side in 'RL':
        me = bpy.data.meshes.new('glove-' + side)
        s = -1 if side == 'R' else 1
        v, tri, uv = data['v'].copy(), data['tri'], data['uv']
        v[:, 0] = np.abs(v[:, 0]) * s - s * shift
        if side == 'L':
            tri, uv = tri[:, ::-1], uv[:, ::-1]
        me.from_pydata([back @ mathutils.Vector(p) for p in v.tolist()], [], tri.tolist())
        me.uv_layers.new(name=body.data.uv_layers[0].name).data.foreach_set('uv', uv.reshape(-1).astype(np.float32))
        me.materials.append(stuff)
        me.shade_smooth()
        o = bpy.data.objects.new('glove-' + side, me)
        o.matrix_world = body.matrix_world
        bpy.context.scene.collection.objects.link(o)
        for i, w in enumerate(data['w']):
            for k, x in w.items():
                name = f'Bip01 {side} {k}'
                (o.vertex_groups.get(name) or o.vertex_groups.new(name=name)).add([i], x, 'REPLACE')
        new.append(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in (*new, body):
        o.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    print('[bake] gloves on', body.name, len(data['tri']), 'triangles each', flush=True)
