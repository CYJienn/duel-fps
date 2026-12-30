"""Shapes and worn surfaces for small things made in Blender: the knife, the sight and our own guns.

Gun space, like tools/import-guns.mjs: metres, x right, y up, z back. Everything points to -z.
"""
import math

import bmesh
import bpy
from mathutils import Vector

# Every surface that was made, with the links that the baking needs.
parts = {}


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
    bpy.context.scene.collection.objects.link(ob)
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
