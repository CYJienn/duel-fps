"""Makes the knife and the red dot sight of the rifle. Both are our own design: shapes, scratches and wear all come from this file.

    blender -b --factory-startup -P tools/bake/build_gear.py -- <out folder> [preview]
    node tools/optimise-assets.mjs model <out folder>/gear.glb gear

Gun space, like tools/import-guns.mjs: metres, x right, y up, z back. The blade points to -z.
The sight is placed exactly where it belongs on the rifle, so the game only has to add it to the gun.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

import lib

OUT = os.path.abspath(sys.argv[sys.argv.index('--') + 1])
PREVIEW = 'preview' in sys.argv
SIZE = 2048
os.makedirs(OUT, exist_ok=True)
scene = lib.reset()


def at(x, y, z):
    """Gun space to Blender."""
    return Vector((x, -z, y))


def lerp(a, b, t):
    return a + (b - a) * t


def smooth(t):
    t = min(1, max(0, t))
    return t * t * (3 - 2 * t)


# ---- Shapes

def finish(name, bm, material, bevel=0.0, sharp=34):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    me.materials.append(material)
    if bevel:
        mod = ob.modifiers.new('bevel', 'BEVEL')
        mod.width, mod.segments, mod.limit_method, mod.angle_limit = bevel, 2, 'ANGLE', math.radians(35)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier='bevel')
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        e.smooth = len(e.link_faces) == 2 and e.calc_face_angle(0) < math.radians(sharp)
    bm.to_mesh(ob.data)
    bm.free()
    return ob


def loft(name, rings, material, closed=True, **kw):
    """Joins rings of points. Every ring has the same number of points."""
    bm = bmesh.new()
    rows = [[bm.verts.new(at(*p)) for p in ring] for ring in rings]
    n = len(rows[0])
    for a, b in zip(rows, rows[1:]):
        for i in range(n):
            quad = [a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]]
            bm.faces.new(quad)
    if closed:
        bm.faces.new(rows[0])
        bm.faces.new(rows[-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    return finish(name, bm, material, **kw)


def turned(name, profile, centre, axis, material, sides=40, ridges=0.0, **kw):
    """Turned on a lathe. profile: (along the axis, radius). A profile that returns to its start is a tube."""
    bm = bmesh.new()
    c = Vector(centre)
    ax = {'x': (Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))), 'y': (Vector((0, 1, 0)), Vector((0, 0, 1)), Vector((1, 0, 0))),
          'z': (Vector((0, 0, 1)), Vector((1, 0, 0)), Vector((0, 1, 0)))}[axis]
    tube = profile[0] == profile[-1]
    points = profile[:-1] if tube else profile
    rows = []
    for along, r, *grip in points:
        row = []
        for i in range(sides):
            a = 2 * math.pi * i / sides
            rr = r - (ridges if grip and i % 2 else 0)
            row.append(bm.verts.new(at(*(c + ax[0] * along + ax[1] * math.cos(a) * rr + ax[2] * math.sin(a) * rr))))
        rows.append(row)
    pairs = list(zip(rows, rows[1:])) + ([(rows[-1], rows[0])] if tube else [])
    for a, b in pairs:
        for i in range(sides):
            bm.faces.new([a[i], a[(i + 1) % sides], b[(i + 1) % sides], b[i]])
    if not tube:
        bm.faces.new(rows[0])
        bm.faces.new(rows[-1])
    return finish(name, bm, material, **kw)


def block(name, lo, hi, material, bevel=0.0006, **kw):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    a, b = Vector(lo), Vector(hi)
    for v in bm.verts:
        p = Vector((lerp(a.x, b.x, v.co.x + 0.5), lerp(a.y, b.y, v.co.y + 0.5), lerp(a.z, b.z, v.co.z + 0.5)))
        v.co = at(*p)
    return finish(name, bm, material, bevel=bevel, **kw)


def plate(name, outline, thick, material, bevel=0.0006, holes=()):
    """An outline of (z, y) points, from x = thick[0] to thick[1]."""
    bm = bmesh.new()
    face = bm.faces.new([bm.verts.new(at(thick[0], y, z)) for z, y in outline])
    out = bmesh.ops.extrude_face_region(bm, geom=[face])
    for v in out['geom']:
        if isinstance(v, bmesh.types.BMVert):
            v.co.x = thick[1]
    ob = finish(name, bm, material)
    for z, y, r in holes:
        cut = turned('cut', [(-0.05, r), (0.05, r)], (sum(thick) / 2, y, z), 'x', material, sides=20)
        mod = ob.modifiers.new('hole', 'BOOLEAN')
        mod.object, mod.operation, mod.solver = cut, 'DIFFERENCE', 'EXACT'
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier='hole')
        bpy.data.objects.remove(cut)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bpy.data.objects.remove(ob)
    return finish(name, bm, material, bevel=bevel)


# ---- Surfaces

def surface(name, colour, rough, metal, worn=(0.5, 0.5, 0.5), wear=0.5, edge=0.0007, streak=None, grain=0.0, bump=0.0, grip=False, dust=0.35, blotch=0.0):
    """Base colour, bright worn edges, dust in the corners, fine scratches and a relief."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    t = m.node_tree
    t.nodes.clear()
    n = lambda kind, **props: _node(t, kind, props)
    link = t.links.new
    pos = n('ShaderNodeNewGeometry')
    coords = n('ShaderNodeTexCoord').outputs['Object']

    def noise(scale, detail=6.0, stretch=(1, 1, 1), roughness=0.6):
        mapping = n('ShaderNodeMapping')
        mapping.inputs['Scale'].default_value = stretch
        link(coords, mapping.inputs['Vector'])
        x = n('ShaderNodeTexNoise')
        x.inputs['Scale'].default_value, x.inputs['Detail'].default_value, x.inputs['Roughness'].default_value = scale, detail, roughness
        link(mapping.outputs[0], x.inputs['Vector'])
        return x.outputs[0]

    def maths(op, a, b, clamp=False):
        x = n('ShaderNodeMath')
        x.operation, x.use_clamp = op, clamp
        for i, v in enumerate((a, b)):
            if hasattr(v, 'is_output'):
                link(v, x.inputs[i])
            else:
                x.inputs[i].default_value = v
        return x.outputs[0]

    def ramp(v, lo, hi):
        x = n('ShaderNodeMapRange')
        x.interpolation_type = 'SMOOTHSTEP'
        link(v, x.inputs['Value'])
        x.inputs['From Min'].default_value, x.inputs['From Max'].default_value = lo, hi
        return x.outputs[0]

    def mix(f, a, b, colour_=True):
        x = n('ShaderNodeMix')
        x.data_type = 'RGBA' if colour_ else 'FLOAT'
        i = (6, 7, 2) if colour_ else (2, 3, 0)
        link(f, x.inputs[0])
        for k, v in zip(i, (a, b)):
            if hasattr(v, 'is_output'):
                link(v, x.inputs[k])
            else:
                x.inputs[k].default_value = (*v, 1) if colour_ else v
        return x.outputs[i[2]]

    # Where a rounded edge differs from the real shape, something would have rubbed.
    bevel = n('ShaderNodeBevel', samples=8)
    bevel.inputs['Radius'].default_value = edge
    dot = n('ShaderNodeVectorMath', operation='DOT_PRODUCT')
    link(bevel.outputs[0], dot.inputs[0])
    link(pos.outputs['True Normal'], dot.inputs[1])
    rim = maths('SUBTRACT', 1.0, dot.outputs['Value'])
    worn_mask = maths('MULTIPLY', ramp(rim, 0.004, 0.10), ramp(noise(240, 5), lerp(0.62, 0.30, wear), lerp(0.80, 0.52, wear)), True)
    if streak:
        lines = ramp(noise(90, 3, streak, 0.75), 0.635, 0.70)
        worn_mask = maths('MAXIMUM', worn_mask, maths('MULTIPLY', lines, 0.55))
    ao = n('ShaderNodeAmbientOcclusion', samples=16)
    ao.inputs['Distance'].default_value = 0.006
    hollow = maths('MULTIPLY', ramp(ao.outputs['AO'], 0.75, 0.25), dust)
    base = mix(ramp(noise(60, 4), 0.3, 0.7), tuple(c * (1 - 0.18 - blotch) for c in colour), tuple(c * (1.12 + blotch) for c in colour))
    base = mix(hollow, base, (0.045, 0.040, 0.034))
    base = mix(worn_mask, base, worn)
    r = mix(ramp(noise(140, 5), 0.3, 0.7), max(0.05, rough - 0.07), min(1, rough + 0.09), False)
    r = mix(hollow, r, 0.85, False)
    r = mix(worn_mask, r, 0.30, False)
    met = mix(hollow, metal, 0.0, False)
    met = mix(worn_mask, met, 1.0 if metal > 0 or wear > 0.3 else 0.0, False)

    height = maths('MULTIPLY', noise(900, 3), grain)
    if streak:
        height = maths('ADD', height, maths('MULTIPLY', noise(420, 4, streak), 0.35))
    if grip:
        # Two crossing sets of grooves.
        for angle in (0.72, -0.72):
            turn = n('ShaderNodeMapping')
            turn.inputs['Rotation'].default_value = (angle, 0, 0)
            link(coords, turn.inputs['Vector'])
            w = n('ShaderNodeTexWave', wave_type='BANDS', bands_direction='Y')
            w.inputs['Scale'].default_value = 105
            link(turn.outputs[0], w.inputs['Vector'])
            height = maths('ADD', height, maths('MULTIPLY', ramp(w.outputs[1], 0.0, 0.42), 1.3))
    b = n('ShaderNodeBump')
    b.inputs['Strength'].default_value, b.inputs['Distance'].default_value = bump, 0.0006
    link(height, b.inputs['Height'])
    link(bevel.outputs[0], b.inputs['Normal'])

    out = n('ShaderNodeOutputMaterial')
    shader = n('ShaderNodeBsdfPrincipled')
    for v, key in ((base, 'Base Color'), (r, 'Roughness'), (met, 'Metallic'), (b.outputs[0], 'Normal')):
        link(v, shader.inputs[key])
    link(shader.outputs[0], out.inputs[0])
    m['made'] = True
    parts[m.name] = {'colour': base, 'rough': r, 'metal': met, 'shader': shader, 'out': out}
    return m


def _node(tree, kind, props):
    x = tree.nodes.new(kind)
    for k, v in props.items():
        setattr(x, k, v)
    return x


parts = {}
BRIGHT = (0.60, 0.60, 0.59)
coat = surface('coat', (0.052, 0.054, 0.058), 0.42, 1, BRIGHT, 0.75, 0.0008, streak=(1, 0.10, 1), bump=0.12, blotch=0.12)
ground = surface('ground', (0.50, 0.50, 0.495), 0.29, 1, (0.74, 0.74, 0.73), 0.6, 0.0005, streak=(1, 1, 0.08), bump=0.10, dust=0.15)
honed = surface('honed', (0.78, 0.78, 0.77), 0.17, 1, (0.85, 0.85, 0.85), 0.2, 0.0002, streak=(1, 1, 0.06), bump=0.05, dust=0.0)
steel = surface('steel', (0.10, 0.10, 0.105), 0.40, 1, BRIGHT, 0.8, 0.0009, grain=0.5, bump=0.12)
rubber = surface('rubber', (0.036, 0.038, 0.036), 0.72, 0, (0.10, 0.10, 0.095), 0.25, 0.0010, grain=0.8, bump=0.55, grip=True, dust=0.5)
anodised = surface('anodised', (0.020, 0.021, 0.023), 0.46, 1, (0.42, 0.42, 0.42), 0.55, 0.0006, grain=0.9, bump=0.10)
inside = surface('inside', (0.010, 0.010, 0.011), 0.85, 0, (0.03, 0.03, 0.03), 0.0, 0.0004, dust=0.1)
bolt = surface('bolt', (0.13, 0.13, 0.135), 0.36, 1, BRIGHT, 0.7, 0.0005, grain=0.3, bump=0.08)

# ---- Knife

KNIFE = []
GUARD_Z, TIP_Z = -0.058, -0.236
LENGTH = GUARD_Z - TIP_Z


def blade_at(s):
    """Spine, end of the flat, edge and half thickness at a share of the length."""
    clip = smooth((s - 0.60) / 0.40)
    top = 0.0128 - 0.0040 * clip - 0.0078 * max(0, (s - 0.60) / 0.40) ** 1.25
    belly = max(0, (s - 0.52) / 0.48)
    low = -0.0168 + 0.0178 * belly ** 2.35
    if s >= 1:
        top = low = 0.0010
    grind = lerp(0.0016, 0.0010, s)
    grind = min(grind, lerp(low, top, 0.62))
    thick = 0.00235 * (1 - 0.72 * max(0, (s - 0.45) / 0.55) ** 1.6)
    return top, grind, low, thick


def section(s, start):
    top, grind, low, t = blade_at(s)
    z = GUARD_Z - s * LENGTH
    # Before the grind starts the blade is as thick as the spine down to the edge.
    lower = lerp(t * 0.92, 0.00042, start)
    honed_at = low + min(0.0016, (grind - low) * 0.2)
    swedge = lerp(t, t * 0.30, smooth((s - 0.56) / 0.12))
    under = lerp(top, grind, 0.30)
    # A shallow groove along the flat.
    groove = 0.0007 * smooth((s - 0.09) / 0.03) * (1 - smooth((s - 0.55) / 0.04))
    f1, f2, f3 = lerp(top, grind, 0.42), lerp(top, grind, 0.60), lerp(top, grind, 0.78)
    half = [(swedge, top), (t, under), (t, f1), (t - groove, lerp(f1, f2, 0.45)), (t - groove, lerp(f2, f3, 0.55)), (t, f3), (t, grind),
            (lower, honed_at), (lerp(lower, 0.00002, start), low)]
    return [(x, y, z) for x, y in half] + [(-x, y, z) for x, y in reversed(half)]


stations = sorted({0, 0.03, 0.075, 0.085, 0.10, 0.12, 0.15, 0.2, 0.3, 0.4, 0.5, 0.55, 0.57, 0.59, 0.62, 0.66, 0.70, 0.74, 0.78, 0.82, 0.86, 0.89, 0.92, 0.945, 0.965, 0.98, 0.99, 1.0})
blade = loft('blade', [section(s, smooth((s - 0.075) / 0.055)) for s in stations], coat, sharp=9)
blade.data.materials.append(ground)
blade.data.materials.append(honed)
bm = bmesh.new()
bm.from_mesh(blade.data)
for f in bm.faces:
    c = sum((v.co for v in f.verts), Vector()) / len(f.verts)
    s = (c.y + GUARD_Z) / LENGTH
    top, grind, low, _ = blade_at(min(0.9999, max(0, s)))
    if s > 0.076 and c.z < grind:
        f.material_index = 2 if c.z < low + min(0.0016, (grind - low) * 0.2) else 1
    elif s > 0.58 and c.z > lerp(top, grind, 0.30):
        f.material_index = 1
bm.to_mesh(blade.data)
bm.free()
KNIFE.append(blade)


def handle_ring(z, w, h, y=0.0, power=2.7, n=28):
    ring = []
    for i in range(n):
        a = 2 * math.pi * i / n
        c, s = math.cos(a), math.sin(a)
        ring.append((w * math.copysign(abs(c) ** (2 / power), c), y + h * math.copysign(abs(s) ** (2 / power), s), z))
    return ring


rings = []
for i in range(41):
    t = i / 40
    z = lerp(-0.0535, 0.0525, t)
    # Narrow behind the guard, a swell for the palm, narrow again before the end.
    w = 0.0108 + 0.0024 * math.sin(math.pi * min(1, t * 1.05)) ** 1.5
    h = 0.0150 + 0.0022 * math.sin(math.pi * (t * 1.7 - 0.28)) + 0.0018 * smooth((t - 0.8) / 0.2)
    y = -0.0012 * math.sin(math.pi * t) - 0.0014 * smooth((t - 0.75) / 0.25)
    rings.append(handle_ring(z, w, h, y))
KNIFE.append(loft('handle', rings, rubber, sharp=50))
# Two smooth bands, one at each end of the grip.
for z0, z1 in ((-0.0545, -0.0490), (0.0480, 0.0535)):
    grow = 0.0009
    t = (((z0 + z1) / 2) + 0.0535) / 0.106
    w = 0.0108 + 0.0024 * math.sin(math.pi * min(1, max(0, t) * 1.05)) ** 1.5 + grow
    h = 0.0150 + 0.0022 * math.sin(math.pi * (t * 1.7 - 0.28)) + 0.0018 * smooth((t - 0.8) / 0.2) + grow
    y = -0.0012 * math.sin(math.pi * t) - 0.0014 * smooth((t - 0.75) / 0.25)
    KNIFE.append(loft('band', [handle_ring(z0, w, h, y), handle_ring(z1, w, h, y)], steel, bevel=0.0006))
# The guard: a little longer below, to stop the finger.
outline = []
for i in range(36):
    a = 2 * math.pi * i / 36
    c, s = math.cos(a), math.sin(a)
    outline.append((0.0112 * math.copysign(abs(c) ** 0.72, c), (0.0205 if s > 0 else 0.0275) * math.copysign(abs(s) ** 0.82, s)))
KNIFE.append(loft('guard', [[(x * k, y * k, z) for x, y in outline] for z, k in ((-0.0600, 0.93), (-0.0588, 1.0), (-0.0552, 1.0), (-0.0540, 0.93))], steel, sharp=40))
# The end cap with a hole for a cord.
cap = [(0.0530, 0.94), (0.0545, 1.0), (0.0600, 1.0), (0.0640, 0.86), (0.0655, 0.62)]
KNIFE.append(loft('cap', [handle_ring(z, 0.0118 * k, 0.0172 * k, -0.0024, 2.9) for z, k in cap], steel, sharp=40))

# ---- Red dot sight. Its middle line runs above both iron sights of the rifle.

SIGHT = []
AXIS, FRONT, BACK = 0.0885, -0.079, -0.037
# The game puts the glass and the dot at LENS_Z.
OPEN, LENS_Z = 0.0172, FRONT + 0.0045
tube = [(FRONT, 0.0180), (FRONT - 0.0010, 0.0188), (FRONT - 0.0010, 0.0206), (FRONT, 0.0215), (FRONT + 0.0060, 0.0215), (FRONT + 0.0074, 0.0201), (BACK - 0.0074, 0.0201),
        (BACK - 0.0060, 0.0215), (BACK, 0.0215), (BACK + 0.0010, 0.0206), (BACK + 0.0010, 0.0188), (BACK, 0.0180)]
SIGHT.append(turned('tube', [*tube, tube[0]], (0, AXIS, 0), 'z', anodised, sides=56, sharp=30))
inner = [(FRONT, 0.0180), (BACK, 0.0180), (BACK - 0.0015, OPEN), (FRONT + 0.0015, OPEN)]
SIGHT.append(turned('bore', [*inner, inner[0]], (0, AXIS, 0), 'z', inside, sides=56, sharp=30))
# Switch on the right, battery cap on the left, height screw on top.
middle = (FRONT + BACK) / 2
SIGHT.append(turned('switch-base', [(0.0174, 0.0092), (0.0232, 0.0092)], (0, AXIS, middle), 'x', anodised, sides=36, bevel=0.0005))
SIGHT.append(turned('switch', [(0.0232, 0.0084), (0.0238, 0.0100, 1), (0.0308, 0.0100, 1), (0.0318, 0.0089)], (0, AXIS, middle), 'x', anodised, sides=48, ridges=0.0007, sharp=20))
SIGHT.append(turned('switch-slot', [(0.0316, 0.0030), (0.0322, 0.0030)], (0, AXIS, middle), 'x', bolt, sides=20, bevel=0.0002))
SIGHT.append(turned('cover', [(-0.0258, 0.0062), (-0.0250, 0.0070), (-0.0174, 0.0070)], (0, AXIS, middle + 0.003), 'x', anodised, sides=32, sharp=30))
SIGHT.append(turned('screw-base', [(0.0174, 0.0074), (0.0222, 0.0074)], (0, AXIS, middle), 'y', anodised, sides=32, bevel=0.0005))
SIGHT.append(turned('screw', [(0.0222, 0.0054), (0.0250, 0.0054)], (0, AXIS, middle), 'y', bolt, sides=28, bevel=0.0005))
# Saddle, clamp and the arm that goes down the left side of the gun.
for z0, z1 in ((-0.0715, -0.0605), (-0.0555, -0.0445)):
    # The top stays inside the wall of the tube, or it would show in the opening.
    SIGHT.append(block('leg', (-0.0095, 0.0590, z0), (0.0095, 0.0710, z1), anodised, 0.0004))
SIGHT.append(block('saddle', (-0.0118, 0.0572, -0.0780), (0.0118, 0.0640, -0.0380), anodised, 0.0008))
SIGHT.append(block('rail', (-0.0108, 0.0508, -0.1000), (0.0108, 0.0566, -0.0080), anodised, 0.0006))
for z in (-0.0115, -0.0183, -0.0251, -0.0319, -0.0857, -0.0925):
    SIGHT.append(block('rib', (-0.0108, 0.0560, z - 0.0021), (0.0108, 0.0590, z + 0.0021), anodised, 0.0004))
SIGHT.append(turned('clamp', [(-0.0190, 0.0040), (-0.0182, 0.0048), (-0.0140, 0.0048), (-0.0140, 0.0022), (0.0136, 0.0022), (0.0136, 0.0040), (0.0152, 0.0040)], (0, 0.0606, -0.058), 'x', bolt, sides=6, sharp=20))
arm = [(-0.0920, 0.0562), (-0.0160, 0.0562), (-0.0160, 0.0440), (-0.0260, 0.0300), (-0.0260, 0.0020), (-0.0300, -0.0030), (-0.0780, -0.0030), (-0.0820, 0.0020), (-0.0820, 0.0300), (-0.0920, 0.0440)]
SIGHT.append(plate('arm', arm, (-0.0252, -0.0222), anodised, 0.0006, holes=((-0.0540, 0.0300, 0.0085), (-0.0360, 0.0340, 0.0045), (-0.0720, 0.0340, 0.0045))))
SIGHT.append(block('shelf', (-0.0250, 0.0520, -0.0920), (-0.0100, 0.0562, -0.0160), anodised, 0.0006))
SIGHT.append(block('foot', (-0.0236, -0.0030, -0.0760), (-0.0170, 0.0060, -0.0320), anodised, 0.0006))
for z in (-0.0680, -0.0400):
    SIGHT.append(turned('nut', [(-0.0288, 0.0036), (-0.0250, 0.0036)], (0, 0.0060, z), 'x', bolt, sides=6, bevel=0.0004, sharp=20))


def join(name, objects):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = ob.data.name = name
    return ob


knife, sight = join('knife-body', KNIFE), join('sight-body', SIGHT)
lib.log('triangles', {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in (knife, sight)})

# ---- One set of pictures for both

bpy.ops.object.select_all(action='DESELECT')
for o in (knife, sight):
    o.select_set(True)
    o.data.uv_layers.new(name='UVMap')
bpy.context.view_layer.objects.active = knife
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=0.003, area_weight=0.6)
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.average_islands_scale()
bpy.ops.uv.pack_islands(margin=0.004, rotate=True)
bpy.ops.object.mode_set(mode='OBJECT')

scene.render.bake.margin = 8
scene.render.bake.use_selected_to_active = False
used = [m for m in bpy.data.materials if m.get('made')]


def bake(kind, colour, samples, size=SIZE):
    img = bpy.data.images.new(kind, size, size, float_buffer=False, alpha=False)
    img.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'
    for m in used:
        t = m.node_tree
        node = t.nodes.get('target') or t.nodes.new('ShaderNodeTexImage')
        node.name, node.image = 'target', img
        t.nodes.active = node
        p = parts[m.name]
        if kind in ('colour', 'rough', 'metal'):
            e = t.nodes.get('give') or t.nodes.new('ShaderNodeEmission')
            e.name = 'give'
            t.links.new(p[kind], e.inputs[0])
            t.links.new(e.outputs[0], p['out'].inputs[0])
        else:
            t.links.new(p['shader'].outputs[0], p['out'].inputs[0])
    scene.cycles.samples = samples
    for i, o in enumerate((knife, sight)):
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        what = {'normal': 'NORMAL', 'shade': 'AO'}.get(kind, 'EMIT')
        bpy.ops.object.bake(type=what, use_clear=i == 0, margin=8)
    a = np.empty(size * size * 4, np.float32)
    img.pixels.foreach_get(a)
    lib.log('baked', kind)
    return img, a.reshape(-1, 4)


scene.world.light_settings.distance = 0.03
colour, _ = bake('colour', True, 24)
normal, _ = bake('normal', False, 24)
_, rough = bake('rough', False, 24)
_, metal = bake('metal', False, 24)
_, shade = bake('shade', False, 48)
arm_px = np.ones((SIZE * SIZE, 4), np.float32)
arm_px[:, 0], arm_px[:, 1], arm_px[:, 2] = shade[:, 0], rough[:, 0], metal[:, 0]
arm_img = bpy.data.images.new('gear-arm', SIZE, SIZE, alpha=False)
arm_img.colorspace_settings.name = 'Non-Color'
arm_img.pixels.foreach_set(arm_px.ravel())
for img, name in ((colour, 'gear-colour'), (normal, 'gear-relief'), (arm_img, 'gear-arm')):
    img.name = name
    img.filepath_raw, img.file_format = os.path.join(OUT, name + '.png'), 'PNG'
    img.save()

gear = bpy.data.materials.new('gear')
gear.use_nodes = True
t = gear.node_tree
shader = t.nodes['Principled BSDF']


def picture(img):
    x = t.nodes.new('ShaderNodeTexImage')
    x.image = img
    return x


t.links.new(picture(colour).outputs[0], shader.inputs['Base Color'])
split = t.nodes.new('ShaderNodeSeparateColor')
t.links.new(picture(arm_img).outputs[0], split.inputs[0])
t.links.new(split.outputs[1], shader.inputs['Roughness'])
t.links.new(split.outputs[2], shader.inputs['Metallic'])
relief = t.nodes.new('ShaderNodeNormalMap')
t.links.new(picture(normal).outputs[0], relief.inputs['Color'])
t.links.new(relief.outputs[0], shader.inputs['Normal'])
for o in (knife, sight):
    o.data.materials.clear()
    o.data.materials.append(gear)
    for p in o.data.polygons:
        p.material_index = 0

points = {
    'knife-tip': (0, 0.0010, TIP_Z), 'knife-grip-right': (0, -0.001, -0.004),
    'sight-eye': (0, AXIS, LENS_Z),
}
for name, p in points.items():
    e = bpy.data.objects.new(name, None)
    e.location = at(*p)
    scene.collection.objects.link(e)

bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'gear.glb'), export_format='GLB', use_selection=True, export_yup=True, export_apply=False, export_tangents=False)
lib.log('wrote', os.path.join(OUT, 'gear.glb'))

if PREVIEW:
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 48
    scene.view_settings.view_transform = 'AgX'
    bg = scene.world.node_tree.nodes['Background']
    bg.inputs[0].default_value, bg.inputs[1].default_value = (0.55, 0.62, 0.70, 1), 0.7
    for spot, power, size in (((0.6, -0.4, 0.9), 14, 0.5), ((-0.8, 0.5, 0.5), 8, 0.4), ((0.1, 0.9, 0.3), 6, 0.3)):
        light = bpy.data.lights.new('l', 'AREA')
        light.energy, light.size = power, size
        o = bpy.data.objects.new('l', light)
        o.location = spot
        o.rotation_euler = (-Vector(spot)).to_track_quat('-Z', 'Y').to_euler()
        scene.collection.objects.link(o)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c'))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.data.clip_start = 0.005
    scene.render.resolution_x, scene.render.resolution_y = 1500, 750
    for name, eye, target, lens_mm, hide in (('knife-side', (0.42, 0.10, -0.085), (0, -0.002, -0.085), 48, sight), ('knife-eye', (-0.14, 0.12, 0.16), (0, 0, -0.10), 40, sight),
                                             ('sight-left', (-0.20, 0.14, 0.12), (0, 0.055, -0.055), 50, knife), ('sight-right', (0.20, 0.13, -0.19), (0, 0.06, -0.055), 50, knife)):
        cam.location = at(*eye)
        cam.rotation_euler = (at(*target) - cam.location).to_track_quat('-Z', 'Y').to_euler()
        cam.data.lens = lens_mm
        knife.hide_render, sight.hide_render = hide is knife, hide is sight
        scene.render.filepath = os.path.join(OUT, name + '.png')
        bpy.ops.render.render(write_still=True)
