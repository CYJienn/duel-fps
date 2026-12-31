"""Hair for the soldiers. Every style is grown here from the shape of the head, so it needs no licence.

    blender -b --factory-startup -P tools/bake/build_hair.py -- <folder with the Rocketbox files> <out.glb> [preview folder]

Flat strips with strands painted on them grow out of the scalp, follow a direction, fall, and stay outside the head.
Names in the file: hair-<body>-<style>, and hair-<body>-<style>-low for what shows under a helmet.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import bpy
import mathutils
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import lib

ARGS = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = ARGS[:2]
PREVIEW = ARGS[2] if len(ARGS) > 2 else None
ONLY = os.environ.get('HAIR', '').split(',') if os.environ.get('HAIR') else None
BODIES = {'male': ('Military_Male_04.fbx', 'sm005'), 'female': ('Military_Female_02.fbx', 'sf004')}
scene = lib.reset()
UP = Vector((0, 0, 1))
BACK = Vector((0, 1, 0))


# ---- The picture: four strips of strands, white where the hair is lightest. The colour comes in the game.

def picture(size=1024):
    rng = np.random.default_rng(5)
    a = np.zeros((size, size), np.float32)
    c = np.full((size, size), 0.55, np.float32)
    y = np.arange(size) / size
    x = np.arange(size)[None, :]
    wide = size // 4
    for strip in range(4):
        # The first two are thick, the last two thin and ragged, for the outside.
        n = (120, 95, 60, 38)[strip]
        for k in range(n):
            at = (rng.random() * 0.86 + 0.07) * wide
            end = 1 - (0.10 + 0.35 * strip / 3) * rng.random() ** 1.6 - 0.35 * abs(at / wide - 0.5) ** 2
            start = 0 if strip < 3 else 0.12 * rng.random()
            bend = (rng.random(3) - 0.5) * (6, 4, 2)
            path = strip * wide + at + bend[0] * np.sin(y * 3.1 + bend[1]) + bend[2] * np.sin(y * 9 + k)
            half = (1.9 + 1.7 * rng.random()) * np.clip((end - y) / 0.22, 0, 1) ** 0.6 * np.clip((y - start) / 0.03 + (start == 0), 0, 1)
            cover = np.clip(half[:, None] - np.abs(x - path[:, None]) + 0.5, 0, 1)
            shade = 0.42 + 0.58 * rng.random()
            round_ = 1 - 0.35 * np.clip(np.abs(x - path[:, None]) / np.maximum(half[:, None], 0.5), 0, 1) ** 2
            c = c * (1 - cover) + shade * round_ * cover
            a = np.maximum(a, cover)
    px = np.ones((size, size, 4), np.float32)
    # Blender counts rows from the bottom; the root is at the top of the picture.
    px[:, :, :3] = c[::-1, :, None]
    px[:, :, 3] = a[::-1]
    img = bpy.data.images.new('hair', size, size, alpha=True)
    img.pixels.foreach_set(px.ravel())
    img.pack()
    return img


def hair_material():
    m = bpy.data.materials.new('hair')
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    shade = next(x for x in n if x.type == 'BSDF_PRINCIPLED')
    t, c, mul = n.new('ShaderNodeTexImage'), n.new('ShaderNodeVertexColor'), n.new('ShaderNodeMix')
    t.image, c.layer_name = picture(), 'shade'
    mul.data_type, mul.blend_type = 'RGBA', 'MULTIPLY'
    mul.inputs[0].default_value = 1
    l.new(t.outputs['Color'], mul.inputs[6])
    l.new(c.outputs['Color'], mul.inputs[7])
    l.new(mul.outputs[2], shade.inputs['Base Color'])
    clip = n.new('ShaderNodeMath')
    clip.operation = 'GREATER_THAN'
    clip.inputs[1].default_value = 0.4
    l.new(t.outputs['Alpha'], clip.inputs[0])
    l.new(clip.outputs[0], shade.inputs['Alpha'])
    shade.inputs['Roughness'].default_value = 0.62
    shade.inputs['Metallic'].default_value = 0
    m.use_backface_culling = False
    return m


HAIR = hair_material()


# ---- The head

class Head:
    def __init__(self, body):
        file, prefix = BODIES[body]
        before = set(bpy.data.objects)
        bpy.ops.import_scene.fbx(filepath=os.path.join(SRC, file))
        new = [o for o in bpy.data.objects if o not in before]
        self.mesh = next(o for o in new if o.type == 'MESH')
        rig = next(o for o in new if o.type == 'ARMATURE')
        rig.animation_data_clear()
        me, mw = self.mesh.data, self.mesh.matrix_world
        bone = {b.name.split(' ', 1)[-1]: rig.matrix_world @ b.head_local for b in rig.data.bones}
        self.eye, self.head = bone['LEye'], bone['Head']
        kind = [m.name.split('_')[1] for m in me.materials]
        verts = [mw @ v.co for v in me.vertices]
        faces = {k: [tuple(p.vertices) for p in me.polygons if kind[p.material_index].startswith(k)] for k in ('head', 'helmet', 'body', 'equipment')}
        self.skin = BVHTree.FromPolygons(verts, faces['head'])
        self.helmet = BVHTree.FromPolygons(verts, faces['helmet'])
        self.rest = BVHTree.FromPolygons(verts, faces['head'] + faces['body'] + faces['equipment'])
        used = np.array([verts[i] for f in faces['head'] for i in f])
        self.top = float(used[:, 2].max())
        self.back = float(used[used[:, 2] > self.eye.z][:, 1].max())
        self.front = float(used[used[:, 2] > self.eye.z + 0.03][:, 1].min())
        self.side = float(np.abs(used[used[:, 2] > self.eye.z + 0.03][:, 0]).max())
        # All measures below were made on the male head. Others are stretched to fit.
        self.middle = Vector((0, (self.front + self.back) / 2, self.eye.z + 0.018))
        self.tall = (self.top - self.eye.z) / 0.109
        self.objects = new
        self.materials, self.prefix = me.materials, prefix

    def z(self, above_eye):
        return self.eye.z + above_eye * self.tall

    # Height of the hairline over the eyes, by the angle from the front to the back.
    LINE = ((0, 0.071), (28, 0.070), (42, 0.060), (55, 0.036), (66, 0.012), (78, 0.004), (84, 0.022), (112, 0.022), (124, -0.022), (145, -0.066), (180, -0.076))

    def line(self, d):
        a = math.degrees(math.atan2(abs(d.x), -d.y))
        return self.z(np.interp(a, [p[0] for p in self.LINE], [p[1] for p in self.LINE]))

    def scalp(self, n, seed=1):
        """About n places spread evenly over the scalp, each with the way out of the head."""
        out = []
        total = int(n / 0.42)
        turn = math.pi * (3 - math.sqrt(5))
        for i in range(total):
            z = 1 - 2 * (i + 0.5) / total
            r = math.sqrt(1 - z * z)
            d = Vector((math.cos(turn * i + seed) * r, math.sin(turn * i + seed) * r, z))
            at, normal, _, _ = self.skin.ray_cast(self.middle, d)
            if at is None or at.z < self.line(d):
                continue
            out.append((at, normal if normal.dot(d) > 0 else -normal, d))
        return out

    def outside(self, tree, p, far):
        """Moves a point out until it is this far from the surface. Also returns the way out."""
        at, normal, _, _ = tree.find_nearest(p)
        away = (p - at).dot(normal)
        out = (p - self.middle).normalized()
        if normal.dot(out) < 0 and p.z > self.z(-0.03):
            normal, away = -normal, -away
        return (p + normal * (far - away) if away < far else p), normal


class Hair:
    def __init__(self, head, name):
        self.head, self.name = head, name
        self.rng = np.random.default_rng(sum(map(ord, name)) + 3)
        self.v, self.f, self.uv, self.n, self.c = [], [], [], [], []

    def rand(self, a=0.0, b=1.0):
        return a + (b - a) * float(self.rng.random())

    def strip(self, points, outs, width, shade, kind=None, tip=0.35):
        """One strip along these points. outs: the way out of the head at each of them."""
        kind = self.rng.integers(0, 4) if kind is None else kind
        flip = self.rng.random() < 0.5
        k = len(points)
        start = len(self.v)
        for i, (p, o) in enumerate(zip(points, outs)):
            along = (points[min(i + 1, k - 1)] - points[max(i - 1, 0)]).normalized()
            side = along.cross(o)
            side = side.normalized() if side.length > 1e-4 else Vector((1, 0, 0))
            s = i / (k - 1)
            half = side * width / 2 * (1 - (1 - tip) * s ** 1.8)
            face = side.cross(along).normalized()
            if face.dot(o) < 0:
                face = -face
            for e, sign in ((0, -1), (1, 1)):
                self.v.append(p + half * sign)
                self.uv.append(((kind + (0.02 + 0.96 * (1 - e if flip else e))) / 4, 1 - s))
                # Turned outwards a little at the edges, so that a strip looks round.
                self.n.append((o * 0.75 + face * 0.35 + side * sign * 0.28).normalized())
                g = shade * (0.62 + 0.38 * min(1, s * 2.2))
                self.c.append(g)
        for i in range(k - 1):
            a = start + 2 * i
            self.f.append((a, a + 1, a + 3, a + 2))

    def grow(self, root, normal, first, length, flow, *, pull=0.35, gravity=0.0, layer=0.006, parts=4, steps=4, width=0.02, shade=1.0, body=False, **more):
        """A strip that starts at root, goes in the direction first, and is turned by flow(point, out, share)."""
        p, v = root - normal * 0.002, first.normalized()
        points, outs = [p.copy()], [normal.copy()]
        n = parts * steps
        for i in range(n):
            s = (i + 1) / n
            tree = self.head.rest if body and p.z < self.head.z(-0.05) else self.head.skin
            _, out = self.head.outside(tree, p, 0)
            f = flow(p, out, s)
            v = (v * (1 - pull) + f * pull + Vector((0, 0, -gravity * s))).normalized()
            p = p + v * (length / n)
            p, out = self.head.outside(tree, p, layer * min(1, s * 3))
            if (i + 1) % steps == 0:
                points.append(p.copy())
                outs.append((out * 0.6 + (p - self.head.middle).normalized() * 0.4).normalized())
        self.strip(points, outs, width, shade, **more)
        return points

    def ball(self, at, radius, strips, axis):
        """Hair wound round itself."""
        for i in range(strips):
            a = Vector(self.rng.normal(size=3)).normalized() * 0.55 + axis
            a.normalize()
            u = a.orthogonal().normalized()
            u.rotate(mathutils.Quaternion(a, self.rand(0, 6.3)))
            w = a.cross(u)
            lift = self.rand(-0.75, 0.75)
            r = radius * math.sqrt(1 - lift * lift)
            sweep = self.rand(2.2, 3.4)
            pts = [at + a * lift * radius + (u * math.cos(t) + w * math.sin(t)) * r for t in np.linspace(0, sweep, 7)]
            self.strip(pts, [(p - at).normalized() for p in pts], radius * 0.62, self.rand(0.7, 1), kind=int(self.rng.integers(0, 2)), tip=0.8)
        self.core(at, radius * 0.9)

    def core(self, at, radius):
        """Something dark inside, so that nobody sees through."""
        start = len(self.v)
        rings, sides = 5, 8
        for i in range(rings + 1):
            for j in range(sides):
                b, a = math.pi * i / rings, 2 * math.pi * j / sides
                d = Vector((math.sin(b) * math.cos(a), math.sin(b) * math.sin(a), math.cos(b)))
                self.v.append(at + d * radius)
                self.uv.append((0.06 + 0.1 * j / sides, 0.99 - 0.1 * i / rings))
                self.n.append(d)
                self.c.append(0.4)
        for i in range(rings):
            for j in range(sides):
                a, b = start + i * sides + j, start + i * sides + (j + 1) % sides
                self.f.append((a, a + sides, b + sides, b))

    def under_helmet(self):
        """Only what hangs out below a helmet."""
        cache = {}

        def free(i):
            if i not in cache:
                p = self.v[i]
                # Hidden: the shell is right outside it. Straps are thin and do not count.
                out = Vector((p.x, p.y - self.head.middle.y, 0)).normalized()
                cache[i] = self.head.helmet.ray_cast(p, (out + UP * 0.15).normalized(), 0.06)[0] is None or p.z < self.head.z(-0.045)
            return cache[i]
        self.f = [f for f in self.f if all(free(i) for i in f)]

    def object(self, name):
        used = sorted({i for f in self.f for i in f})
        place = {i: k for k, i in enumerate(used)}
        me = bpy.data.meshes.new(name)
        me.from_pydata([self.v[i] for i in used], [], [tuple(place[i] for i in f) for f in self.f])
        uv = me.uv_layers.new(name='UVMap')
        col = me.color_attributes.new('shade', 'BYTE_COLOR', 'CORNER')
        for loop in me.loops:
            i = used[loop.vertex_index]
            uv.data[loop.index].uv = self.uv[i]
            g = self.c[i]
            col.data[loop.index].color = (g, g, g, 1)
        me.color_attributes.active_color_index = 0
        me.materials.append(HAIR)
        me.shade_smooth()
        me.normals_split_custom_set_from_vertices([self.n[i] for i in used])
        ob = bpy.data.objects.new(name, me)
        scene.collection.objects.link(ob)
        lib.log(name, len(self.f) * 2, 'triangles')
        return ob


# ---- Styles

def tangent(v, out):
    v = v - out * v.dot(out)
    return v.normalized() if v.length > 1e-5 else v


def crop(h):
    """Short, a little longer on top, brushed forward."""
    H = h.head
    for at, n, d in H.scalp(480):
        top = np.clip((at.z - H.z(0.045)) / 0.045, 0, 1)
        whirl = Vector((-0.25 * at.x / 0.09 + h.rand(-0.35, 0.35), -1, -0.2 - 0.9 * (1 - top)))
        flow = lambda p, out, s: tangent(whirl, out)
        h.grow(at, n, n * (0.35 + 0.65 * top) + tangent(whirl, n), 0.016 + 0.020 * top + h.rand(0, 0.008), flow, pull=0.3, layer=0.002 + 0.008 * top * h.rand(0.4, 1), parts=2, width=0.019, shade=h.rand(0.72, 1), kind=int(h.rng.integers(1, 4)), tip=0.5)


def side(h):
    """Parted on one side and combed over."""
    H = h.head
    part = 0.036
    for at, n, d in H.scalp(340):
        top = np.clip((at.z - H.z(0.04)) / 0.04, 0, 1)
        way = -1 if at.x < part else 1
        # Roots beside the parting move onto it, so that it is a thin line.
        if top > 0.5 and abs(at.x - part) < 0.012:
            at, _ = H.outside(H.skin, Vector((part + way * 0.0015, at.y, at.z + 0.002)), 0)
        whirl = Vector((way * 1.0, 0.15 if at.y < H.middle.y else 0.45, -0.1)) if top > 0.4 else Vector((0, 0.55, -1))
        flow = lambda p, out, s: tangent(whirl if p.z > H.z(0.05) else Vector((0, 0.5, -1)), out)
        long = (0.055 if way < 0 else 0.032) * top + 0.016
        lift = 0.75 * top * (1 if way < 0 else 0.5)
        h.grow(at, n, n * lift + tangent(whirl, n), long + h.rand(0, 0.010), flow, pull=0.3, layer=0.003 + 0.010 * top * h.rand(0.4, 1), parts=3, width=0.024, shade=h.rand(0.62, 1))


def swept(h):
    """Combed back from the forehead."""
    H = h.head
    for at, n, d in H.scalp(320):
        top = np.clip((at.z - H.z(0.035)) / 0.045, 0, 1)
        whirl = Vector((0.10 * at.x / 0.09, 1, -0.05 - 0.75 * (1 - top)))
        flow = lambda p, out, s: tangent(whirl, out)
        front = np.clip((H.middle.y - at.y) / 0.08, 0, 1)
        h.grow(at, n, n * (0.25 + 0.95 * top * front) + tangent(whirl, n) * 0.8, 0.020 + 0.050 * top + h.rand(0, 0.012), flow, pull=0.28, layer=0.003 + 0.013 * top * h.rand(0.35, 1), parts=3, width=0.024, shade=h.rand(0.62, 1))


def curly(h):
    """Tight curls all round."""
    H = h.head
    for at, n, d in H.scalp(330):
        top = np.clip((at.z - H.z(-0.01)) / 0.07, 0, 1)
        high = 0.010 + 0.022 * top + h.rand(-0.002, 0.007)
        u = n.orthogonal().normalized()
        u.rotate(mathutils.Quaternion(n, h.rand(0, 6.3)))
        w = n.cross(u)
        r, turns, way = h.rand(0.0055, 0.0085), h.rand(1.0, 1.5), 1 if h.rng.random() < 0.5 else -1
        pts, outs = [], []
        for i in range(6):
            s = i / 5
            t = way * s * turns * 2 * math.pi
            pts.append(at - n * 0.002 + n * high * s + (u * (math.cos(t) - 1) + w * math.sin(t)) * r * min(1, s * 2.5))
            outs.append((n * 1.1 + u * math.cos(t) * 0.45 + w * math.sin(t) * 0.45).normalized())
        h.strip(pts, outs, 0.0155, h.rand(0.68, 1) * (0.8 + 0.2 * top), kind=int(h.rng.integers(1, 3)), tip=0.7)


def mohawk(h):
    """One tall stripe in the middle. The rest is shaved."""
    H = h.head
    for at, n, d in H.scalp(1500):
        if abs(at.x) > 0.021 or at.z < H.z(-0.035):
            continue
        ahead = np.clip((H.middle.y + 0.02 - at.y) / 0.09, -0.6, 1)
        want = (n + Vector((0, 0.28 - 0.35 * ahead, 0.30))).normalized()
        tall = (0.052 + 0.012 * max(ahead, 0)) * (1 - 0.45 * np.clip((H.z(0.05) - at.z) / 0.08, 0, 1)) * (1 - 0.45 * (abs(at.x) / 0.021) ** 2)
        lean = Vector((h.rand(-0.16, 0.16), h.rand(-0.1, 0.1), 0))
        h.grow(at, n, want + lean, tall * h.rand(0.85, 1.1), lambda p, out, s: want, pull=0.15, layer=0.0, parts=3, width=0.017, shade=h.rand(0.6, 1), tip=0.45)


def gathered(h, tie, count=310):
    """All hair combed to one place at the back."""
    H = h.head
    for at, n, d in H.scalp(count):
        to = tie - at
        flow = lambda p, out, s: tangent(tie - p, out)
        # As far as the tie, along the head.
        far = to.length * 1.10
        long = min(far, 0.045 + h.rand(0, 0.03))
        h.grow(at, n, tangent(to, n) + n * 0.22, long, flow, pull=0.45, layer=0.0035 + h.rand(0, 0.004), parts=3 if long > 0.03 else 2, width=0.024, shade=h.rand(0.66, 1), tip=0.6)


def bun(h, low=False):
    H = h.head
    d = Vector((0, 1, 0.52 if not low else -0.62)).normalized()
    at, n, _, _ = H.skin.ray_cast(H.middle, d)
    n = n if n.dot(d) > 0 else -n
    tie = at + n * 0.006
    if not low:
        gathered(h, tie)
    h.ball(at + n * (0.024 if not low else 0.018), 0.031 if not low else 0.025, 34, n)


def tail(h, low=False, long=0.19):
    H = h.head
    d = Vector((0, 1, 0.42 if not low else -0.60)).normalized()
    at, n, _, _ = H.skin.ray_cast(H.middle, d)
    n = n if n.dot(d) > 0 else -n
    tie = at + n * 0.010
    if not low:
        gathered(h, tie)
        long = 0.23
    # A dark band, then hair that leaves it like water.
    h.core(tie + n * 0.004, 0.0125)
    for i in range(70):
        a = h.rand(0, 6.283)
        r = 0.011 * math.sqrt(h.rand())
        u = n.orthogonal().normalized()
        w = n.cross(u)
        spread = (u * math.cos(a) + w * math.sin(a)) * r
        start = tie + n * 0.006 + spread
        v = (n * 1.0 + UP * (0.35 if not low else -0.5) + spread * 38).normalized()
        p, pts, outs = start.copy(), [], []
        n_, l_ = 6, long * h.rand(0.78, 1.05)
        for k in range(n_ * 4 + 1):
            s = k / (n_ * 4)
            if k % 4 == 0:
                pts.append(p.copy())
                axis = Vector((tie.x, p.y - 0.02, p.z))
                outs.append((spread.normalized() * 0.7 + BACK * 0.5 + (p - axis).normalized() * 0.2).normalized())
            v = (v + Vector((0, 0.0, -0.24))).normalized()
            # Closer together again towards the end.
            v = (v - Vector((p.x - tie.x, 0, 0)) * 5 * s).normalized()
            p = p + v * (l_ / (n_ * 4))
            p, _ = H.outside(H.rest, p, 0.008 + 0.4 * r)
        h.strip(pts, outs, 0.020, h.rand(0.6, 1), tip=0.45)


def hanging(h, reach, flare, tight=False):
    """Parted in the middle and falling down on both sides, as far as reach metres under the eyes."""
    H = h.head
    for at, n, d in H.scalp(340):
        way = -1 if at.x < 0.004 else 1
        if tight and at.z > H.z(0.045):
            continue
        high = np.clip((at.z - H.z(0.02)) / 0.08, 0, 1)
        if high > 0.6 and abs(at.x - 0.004) < 0.013:
            at, _ = H.outside(H.skin, Vector((0.004 + way * 0.0015, at.y, at.z + 0.002)), 0)
        # Away from the parting first, then down. In front it stays beside the face.
        ahead = np.clip((H.middle.y - at.y) / 0.08, 0, 1)
        away = Vector((way * 1.0, 0.35 * ahead + 0.25, -0.15))
        down = Vector((way * flare, 0.10 * ahead, -1))

        def flow(p, out, s, away=away, down=down, way=way):
            k = np.clip((H.z(0.075) - p.z) / 0.05, 0, 1)
            f = away * (1 - k) + down * k
            # The face stays free.
            if p.y < H.middle.y - 0.035 and abs(p.x) < 0.068 and p.z < H.z(0.05):
                f = f + Vector((way * 1.6, 0.7, 0))
            return tangent(f, out) if p.z > H.z(-0.02) else f.normalized()
        far = (at.z - H.z(-reach)) * 1.12 + 0.035 * high
        layer = 0.002 + 0.006 * h.rand() if tight else 0.005 + 0.014 * h.rand(0.2, 1) * (0.45 + 0.55 * high)
        h.grow(at, n, tangent(away, n) + n * 0.4 * high, max(0.03, far * h.rand(0.9, 1.02)), flow, pull=0.4, gravity=0.12, layer=layer, parts=5 if far > 0.09 else 4, steps=5, width=0.032, shade=h.rand(0.6, 1) * (0.7 + 0.3 * layer / 0.019), body=True, tip=0.6)


STYLES = {
    'crop': (crop, None), 'side': (side, None), 'swept': (swept, None), 'curly': (curly, None), 'mohawk': (mohawk, None),
    'bun': (bun, lambda h: bun(h, True)), 'ponytail': (tail, lambda h: tail(h, True)),
    'bob': (lambda h: hanging(h, 0.066, 0.10), lambda h: hanging(h, 0.066, 0.02, True)), 'long': (lambda h: hanging(h, 0.135, 0.06), lambda h: hanging(h, 0.125, 0.0, True)),
}

made = []
for body, (file, _) in BODIES.items():
    if not os.path.exists(os.path.join(SRC, file)):
        lib.log('no file for the', body, 'head yet')
        continue
    head = Head(body)
    lib.log(body, 'head: top', round(head.top, 3), 'eye', [round(x, 3) for x in head.eye], 'stretched', round(head.tall, 3))
    for style, (grow, low) in STYLES.items():
        if ONLY and style not in ONLY:
            continue
        hair = Hair(head, style)
        grow(hair)
        name = f'hair-{body}-{style}'
        made.append(hair.object(name))
        if low:
            under = Hair(head, style)
            low(under)
            under.under_helmet()
            made.append(under.object(name + '-low'))
    if PREVIEW:
        # One picture for each style: in front, half from the side, behind.
        for m in head.materials:
            kind = m.name.split('_')[1]
            m.use_nodes = True
            n, l = m.node_tree.nodes, m.node_tree.links
            n.clear()
            out, b = n.new('ShaderNodeOutputMaterial'), n.new('ShaderNodeBsdfPrincipled')
            l.new(b.outputs[0], out.inputs[0])
            t = n.new('ShaderNodeTexImage')
            t.image = bpy.data.images.load(os.path.join(SRC, f"{head.prefix}_{kind}_color{'' if kind == 'head' else '_acu'}.tga"))
            l.new(t.outputs[0], b.inputs['Base Color'])
            b.inputs['Roughness'].default_value = 0.6
        for o in head.objects:
            o.hide_render = o is not head.mesh
        me = head.mesh.data
        helmet = [i for i, m in enumerate(me.materials) if 'helmet' in m.name][0]
        scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.42, .43, .45, 1)
        sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
        sun.data.energy, sun.rotation_euler = 3, (0.7, 0.35, 0)
        scene.collection.objects.link(sun)
        scene.cycles.samples = 10
        scene.cycles.device = 'CPU'
        scene.cycles.transparent_max_bounces = 24
        scene.render.resolution_x = scene.render.resolution_y = 300
        keep = me.copy()
        import bmesh

        def show(helmet_on):
            bm = bmesh.new()
            bm.from_mesh(keep)
            if not helmet_on:
                bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index == helmet], context='FACES')
            bm.to_mesh(me)
            bm.free()
        for ob in made:
            ob.hide_render = True
        for ob in [o for o in made if f'-{body}-' in o.name]:
            show(ob.name.endswith('-low'))
            ob.hide_render = False
            mid = head.middle + Vector((0, 0, -0.03))
            for view, d in (('a', (0, -1, 0.05)), ('b', (-0.8, -0.75, 0.15)), ('c', (0.75, 0.8, 0.25))):
                c = bpy.data.cameras.new(view)
                c.type, c.ortho_scale = 'ORTHO', 0.40
                o = bpy.data.objects.new(view, c)
                scene.collection.objects.link(o)
                o.location = mid + Vector(d) * 2
                o.rotation_euler = (-Vector(d)).to_track_quat('-Z', 'Y').to_euler()
                scene.camera = o
                scene.render.filepath = os.path.join(PREVIEW, f'{ob.name}-{view}.png')
                bpy.ops.render.render(write_still=True)
            ob.hide_render = True
        for ob in made:
            ob.hide_render = False
    for o in head.objects:
        bpy.data.objects.remove(o)

bpy.ops.object.select_all(action='DESELECT')
for o in made:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_yup=True, export_animations=False, export_tangents=False, export_vertex_color='ACTIVE')
lib.log(os.path.basename(OUT), round(os.path.getsize(OUT) / 1e6, 2), 'MB')
