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
