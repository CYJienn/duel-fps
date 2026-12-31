"""Hair for the soldiers, taken from other people of the same collection, Microsoft Rocketbox (MIT).

    blender -b --factory-startup -P tools/bake/build_hair.py -- <copy of assets-src/opponent> <copy of assets-src/hair> <out.glb>

All of them share one skeleton and one way of laying out the picture of the head. So the hair of anybody can be cut out of
that picture and put on our man, a hair's breadth above his skin. The woman wears the same hair, a little smaller.
Names in the file: hair-male-<style>, and hair-male-<style>-low for what shows under a helmet.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import bpy
# After bpy: as a Python module Blender brings it along.
import bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import lib

ARGS = sys.argv[sys.argv.index('--') + 1:]
MAN, SRC, OUT = ARGS[:3]
ONLY = os.environ['HAIR'].split(',') if os.environ.get('HAIR') else None
# The skull of our woman, compared with the man: the same number as in build_woman.py.
SKULL = 0.935
SIZE = 1024

# Who lends the hair, and whether it hides the ears. fringe: hair hangs over the forehead, so the skin there tells less.
PEOPLE = {
    'crop': ('Male_Adult_10', 'm024', False), 'side': ('Male_Adult_01', 'm002', False), 'swept': ('Male_Adult_02', 'm003', False),
    'curly': ('Male_Adult_04', 'm006', False), 'bun': ('Female_Adult_17', 'f006', False), 'ponytail': ('Female_Adult_01', 'f001', False),
    'bob': ('Female_Adult_05', 'f005', True), 'long': ('Female_Adult_08', 'f008', True), 'pixie': ('Female_Adult_13', 'f019', False), 'dreads': ('Sports_Male_03', 'm300', False),
}
FRINGE = {'m002', 'f005', 'f008', 'f019'}
# These hang out below a helmet.
LONG = ('bun', 'ponytail', 'bob', 'long', 'dreads')
scene = lib.reset()


# ---- Pictures

def picture(name):
    """Rows from the bottom, as in Blender. Values as they are in the file."""
    img = bpy.data.images.load(os.path.join(SRC, name))
    img.colorspace_settings.name = 'Non-Color'
    w, h = img.size
    a = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    return a.reshape(h, w, 4)


def linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lab(rgb):
    x = linear(rgb) @ np.array([[.4124, .2126, .0193], [.3576, .7152, .1192], [.1805, .0722, .9505]], np.float32) / np.array([.9505, 1, 1.089], np.float32)
    f = np.where(x > .008856, np.cbrt(x), 7.787 * x + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


def cut_out(rgb, prefix, covers_ears):
    """Where the picture of a head shows hair, 0 to 1. Colours decide, between two lines that are the same for everybody."""
    h, w = rgb.shape[:2]
    y = 1 - (np.arange(h)[:, None] + 0.5) / h
    x = (np.arange(w)[None, :] + 0.5) / w
    side = np.abs(x - 0.5) + 0 * y
    y = y + 0 * x
    line = lambda pts: np.interp(side, [p[0] for p in pts], [p[1] for p in pts])
    always = y < line(((0, 0.10), (0.1, 0.10), (0.2, 0.2), (0.3, 0.27), (0.5, 0.30)))
    if prefix in ('f008', 'f019'):
        always = y < line(((0, 0.03), (0.15, 0.03), (0.2, 0.1), (0.3, 0.27), (0.5, 0.30)))
    never = y > line(((0, 0.22), (0.12, 0.22), (0.15, 0.36), (0.205, 0.40), (0.3, 0.46), (0.5, 0.52)))
    black = rgb.max(-1) < 0.004
    colour = lab(rgb)
    if prefix in FRINGE:
        face = (y > 0.27) & (y < 0.36) & (side < 0.13) & (side > 0.06)
    else:
        face = (y > 0.18) & (y < 0.23) & (side < 0.07)
    hair, skin = colour[always & ~black][::7], colour[face][::7]
    a, b = np.median(hair, 0), np.median(skin, 0)
    way = np.linalg.solve(np.cov(hair.T) + np.cov(skin.T) + np.eye(3) * 4, a - b)
    share = (colour - (a + b) / 2) @ way / (abs((a - b) @ way) / 2)
    m = np.clip(0.5 + 0.9 * share, 0, 1)
    m[always] = 1
    m[never] = 0
    if not covers_ears:
        m[((side - 0.252) / 0.043) ** 2 + ((y - 0.345) / 0.055) ** 2 < 1] = 0
    # Bright specks inside dark hair are not skin.
    for _ in range(3):
        soft = blur(m, 6)
        m = np.where((soft > 0.8) & ~never, np.maximum(m, soft), m)
    return m


def blur(a, r):
    for axis in (0, 1):
        pad = np.concatenate([np.repeat(np.take(a, [0], axis), r, axis), a, np.repeat(np.take(a, [-1], axis), r, axis)], axis)
        c = np.cumsum(pad, axis, dtype=np.float64)
        n = a.shape[axis]
        a = ((np.take(c, range(2 * r, 2 * r + n), axis) - np.take(c, range(0, n), axis)) / (2 * r)).astype(np.float32)
    return a


def look_up(a, u, v):
    """Between four dots of the picture."""
    h, w = a.shape[:2]
    x, y = np.clip(u * w - 0.5, 0, w - 1.001), np.clip(v * h - 0.5, 0, h - 1.001)
    i, j = x.astype(int), y.astype(int)
    fx, fy = x - i, y - j
    if a.ndim == 3:
        fx, fy = fx[..., None], fy[..., None]
    return (a[j, i] * (1 - fx) + a[j, i + 1] * fx) * (1 - fy) + (a[j + 1, i] * (1 - fx) + a[j + 1, i + 1] * fx) * fy


# ---- People

def load(folder, file):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=os.path.join(folder, file))
    new = [o for o in bpy.data.objects if o not in before]
    mesh, rig = next(o for o in new if o.type == 'MESH'), next(o for o in new if o.type == 'ARMATURE')
    bones = {b.name.split(' ', 1)[-1]: rig.matrix_world @ b.head_local for b in rig.data.bones}
    me = mesh.data
    me.calc_loop_triangles()
    to = np.array(mesh.matrix_world)
    at = np.array([v.co for v in me.vertices]) @ to[:3, :3].T + to[:3, 3]
    uv = np.array([d.uv for d in me.uv_layers[0].data])
    kinds = [m.name.split('_')[1] for m in me.materials]
    tris = np.array([t.vertices for t in me.loop_triangles])
    loops = np.array([t.loops for t in me.loop_triangles])
    kind = np.array([kinds[t.material_index] for t in me.loop_triangles])
    for o in new:
        bpy.data.objects.remove(o)
    return at, uv, tris, loops, kind, bones


def islands(uv, tris, loops):
    """Which connected piece of the picture each triangle belongs to."""
    key = {}
    parent = list(range(len(tris)))

    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i
    for i, (t, l) in enumerate(zip(tris, loops)):
        for a, b in zip(t, l):
            k = (int(a), round(float(uv[b][0]), 4), round(float(uv[b][1]), 4))
            if k in key:
                parent[root(i)] = root(key[k])
            else:
                key[k] = i
    return np.array([root(i) for i in range(len(tris))])


class Man:
    """Our own soldier: his skin, his helmet, and what is below the head."""

    def __init__(self):
        at, _, tris, _, kind, bones = load(MAN, 'Military_Male_04.fbx')
        tree = lambda *k: BVHTree.FromPolygons([Vector(p) for p in at], [tuple(map(int, t)) for t in tris[np.isin(kind, k)]])
        self.skin, self.helmet, self.rest = tree('head'), tree('helmet'), tree('head', 'body', 'equipment')
        eyes = np.array([bones['LEye'], bones['REye']]) if 'REye' in bones else np.array([bones['LEye'] * 1.0, Vector((-bones['LEye'].x, bones['LEye'].y, bones['LEye'].z))])
        self.eye = eyes.mean(0)
        head = at[np.unique(tris[kind == 'head'])]
        up = head[head[:, 2] > self.eye[2] + 0.03]
        self.middle = Vector((0, (up[:, 1].min() + up[:, 1].max()) / 2, self.eye[2] + 0.018))

    def away(self, tree, p):
        """How far a point is outside of this surface, and which way is out."""
        at, normal, _, _ = tree.find_nearest(p)
        if at is None:
            return 1.0, Vector((0, 0, 1))
        return (p - at).dot(normal), normal


man = Man()


# ---- One style

class Hair:
    """Triangles with the place that each corner has in one of the two pictures of its person."""

    def __init__(self, name):
        person, prefix, covers_ears = PEOPLE[name]
        at, uv, tris, loops, kind, bones = load(SRC, f'{person}.fbx')
        head, strands = picture(f'{prefix}_head_color.tga'), picture(f'{prefix}_opacity_color.tga')
        mask = cut_out(head[:, :, :3], prefix, covers_ears)
        self.pictures = [np.dstack([head[:, :, :3], mask]), strands]
        eye = np.array([0, bones['LEye'].y, bones['LEye'].z])
        fit = 1 / SKULL if prefix[0] == 'f' else 1.0
        at = (at - eye) * fit + np.array([0, man.eye[1], man.eye[2]])

        # From the head: every triangle that shows some hair, and all pieces that are nothing but hair.
        i = np.flatnonzero(kind == 'head')
        group = islands(uv, tris[i], loops[i])
        keep = np.zeros(len(i), bool)
        self.plain = np.zeros(len(i), bool)
        for g in np.unique(group):
            mine = group == g
            c = uv[loops[i[mine]]].reshape(-1, 2)
            x, y = c[:, 0].mean(), 1 - c[:, 1].mean()
            if y < 0.45 and (c[:, 0].max() - c[:, 0].min()) > 0.7:
                keep[mine] = self.shows(mask, uv[loops[i[mine]]])
            elif (x < 0.2 and y > 0.55) or (x < 0.32 and y > 0.86) or mine.sum() < 4:
                continue
            else:
                keep[mine] = self.plain[mine] = True
        cap = i[keep]
        self.plain = self.plain[keep]
        # From the picture with transparent strands: everything but the lashes.
        j = np.flatnonzero(kind == 'opacity')
        group = islands(uv, tris[j], loops[j])
        good = np.ones(len(j), bool)
        for g in np.unique(group):
            c = at[tris[j[group == g]]].reshape(-1, 3)
            if abs(c[:, 2].mean() - man.eye[2]) < 0.012 and c[:, 1].mean() < man.eye[1] + 0.02 and np.ptp(c[:, 2]) < 0.03 and np.ptp(c[:, 0]) < 0.05:
                good[group == g] = False
        cards = j[good]
        self.tri = np.concatenate([tris[cap], tris[cards]])
        self.uv = np.concatenate([uv[loops[cap]], uv[loops[cards]]])
        self.of = np.concatenate([np.zeros(len(cap), int), np.ones(len(cards), int)])
        self.plain = np.concatenate([self.plain, np.ones(len(cards), bool)])
        self.at = at
        self.name = name
        if prefix == 'm300':
            # His front strands hang over the eyes.
            c = at[self.tri] - man.eye
            face = ((np.abs(c[..., 0]) < 0.085) & (c[..., 1] < 0.05) & (c[..., 2] < 0.075)).any(1) & self.plain
            for part in ('tri', 'uv', 'of', 'plain'):
                setattr(self, part, getattr(self, part)[~face])
        self.settle(mask)

    @staticmethod
    def shows(mask, uv):
        """Whether any of ten places in each triangle shows hair."""
        w = np.array([(a, b, 3 - a - b) for a in range(4) for b in range(4 - a)]) / 3
        p = np.einsum('kc,tcd->tkd', w, uv)
        return look_up(mask, p[..., 0], p[..., 1]).max(1) > 0.35

    def settle(self, mask):
        """Lays the edge of the hair on his skin, and lifts everything that would be inside his head."""
        used = np.unique(self.tri)
        # How far every corner of the cap is from the hairline, along the head.
        edge = np.full(len(self.at), np.inf)
        cap = self.of == 0
        corner = look_up(mask, self.uv[cap][..., 0], self.uv[cap][..., 1])
        for t, c, plain in zip(self.tri[cap], corner, self.plain[cap]):
            for v, m in zip(t, c):
                if m < 0.5 and not plain:
                    edge[v] = 0
        pairs = np.concatenate([self.tri[cap][:, [0, 1]], self.tri[cap][:, [1, 2]], self.tri[cap][:, [2, 0]]])
        long = np.linalg.norm(self.at[pairs[:, 0]] - self.at[pairs[:, 1]], axis=1)
        for _ in range(40):
            np.minimum.at(edge, pairs[:, 0], edge[pairs[:, 1]] + long)
            np.minimum.at(edge, pairs[:, 1], edge[pairs[:, 0]] + long)
        for v in used:
            p = Vector(self.at[v])
            tree = man.rest if p.z < man.eye[2] - 0.05 else man.skin
            far, out = man.away(tree, p)
            if (p - man.middle).normalized().dot(out) < -0.2:
                continue
            want = max(far, 0.0016)
            if edge[v] < 0.03 and far < 0.03:
                k = edge[v] / 0.03
                k = k * k * (3 - 2 * k)
                want = 0.0012 * (1 - k) + want * k
            self.at[v] = p + out * (want - far)

    def light(self):
        """Which way each corner looks, and how open it lies. A strand is lit like the hair it belongs to."""
        n = np.zeros_like(self.at)
        cap = self.of == 0
        a, b, c = (self.at[self.tri[cap][:, k]] for k in range(3))
        face = np.cross(b - a, c - a)
        for k in range(3):
            np.add.at(n, self.tri[cap][:, k], face)
        # The same place can be two corners, where the picture has a seam.
        _, same = np.unique(np.round(self.at, 5), axis=0, return_inverse=True)
        whole = np.zeros((same.max() + 1, 3))
        np.add.at(whole, same.ravel(), n)
        n = whole[same.ravel()]
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        verts = [Vector(p) for p in self.at]
        surface = BVHTree.FromPolygons(verts, [tuple(map(int, t)) for t in self.tri[cap]])
        middle = np.array(man.middle)
        for v in np.unique(self.tri[~cap]):
            p = self.at[v]
            hit, normal, _, far = surface.find_nearest(Vector(p))
            out = p - np.array([0, middle[1], max(min(p[2], middle[2] + 0.02), middle[2] - 0.2)])
            out /= np.linalg.norm(out) + 1e-9
            k = max(0.0, 1 - far / 0.03) if hit else 0
            near = np.array(normal) if hit else out
            if near @ out < 0:
                near = -near
            n[v] = near * k + out * (1 - k)
            n[v] /= np.linalg.norm(n[v]) + 1e-9
        # The lamps hang above. Hair that curls under at its ends would be black, though light shines through real hair.
        n[:, 2] = np.maximum(n[:, 2], 0.18)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        # Straight lines outwards. Where other hair or the head is in the way, it is darker.
        everything = BVHTree.FromPolygons(verts, [tuple(map(int, t)) for t in self.tri])
        rng = np.random.default_rng(3)
        ways = rng.normal(size=(24, 3))
        ways /= np.linalg.norm(ways, axis=1, keepdims=True)
        open_ = np.ones(len(self.at))
        for v in np.unique(self.tri):
            d = ways + n[v] * 1.05
            d /= np.linalg.norm(d, axis=1, keepdims=True)
            start = Vector(self.at[v] + n[v] * 0.004)
            free = 0.0
            for w in d:
                w = Vector(w)
                a, b = everything.ray_cast(start, w, 0.05)[3], man.skin.ray_cast(start, w, 0.05)[3]
                far = min(a if a is not None else 0.05, b if b is not None else 0.05)
                free += far / 0.05
            open_[v] = free / len(d)
        self.normal, self.open = n, open_

    def pack(self):
        """Gives all pieces a new place in one square picture, equally large for equal hair, and draws them there."""
        # Many strands use the same piece of the old picture. It is packed only once.
        spot, corners, key = {}, [], np.zeros((len(self.tri), 3), int)
        for i in range(len(self.tri)):
            for k in range(3):
                u, v = self.uv[i][k]
                where = (int(self.of[i]), round(float(u), 4), round(float(v), 4))
                if where not in spot:
                    spot[where] = len(corners)
                    corners.append(self.at[self.tri[i][k]])
                key[i, k] = spot[where]
        good = (key[:, 0] != key[:, 1]) & (key[:, 1] != key[:, 2]) & (key[:, 2] != key[:, 0])
        for name in ('tri', 'uv', 'of', 'plain'):
            setattr(self, name, getattr(self, name)[good])
        key = key[good]
        first = {}
        for i, k in enumerate(key):
            first.setdefault(tuple(sorted(k)), i)
        order = list(first.values())
        bm = bmesh.new()
        uv = bm.loops.layers.uv.new('UVMap')
        number = bm.faces.layers.int.new('number')
        verts = [bm.verts.new(p) for p in corners]
        for i in order:
            try:
                face = bm.faces.new([verts[k] for k in key[i]])
            except ValueError:
                continue
            face[number] = i
            for loop, (u, v) in zip(face.loops, self.uv[i]):
                loop[uv].uv = (u + 2 * self.of[i], v)
        me = bpy.data.meshes.new(self.name)
        bm.to_mesh(me)
        bm.free()
        ob = bpy.data.objects.new(self.name, me)
        scene.collection.objects.link(ob)
        bpy.context.view_layer.objects.active = ob
        ob.select_set(True)
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.select_all(action='SELECT')
        bpy.ops.uv.average_islands_scale()
        bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=0.004)
        bpy.ops.object.mode_set(mode='OBJECT')
        place = np.full((len(corners), 2), np.nan)
        for p in me.polygons:
            for l in p.loop_indices:
                place[me.loops[l].vertex_index] = me.uv_layers[0].data[l].uv
        bpy.data.objects.remove(ob)
        new = place[key]
        self.draw(new[order], order)
        self.uv = new

    def draw(self, new, order):
        """Every dot of the new picture from its place in the old ones."""
        colour = np.zeros((SIZE, SIZE, 3), np.float32)
        cover = np.zeros((SIZE, SIZE), np.float32)
        filled = np.zeros((SIZE, SIZE), bool)
        clean = np.zeros((SIZE, SIZE), bool)
        for t, s, of, plain in zip(new, self.uv[order], self.of[order], self.plain[order]):
            q = t * SIZE
            lo, hi = np.floor(q.min(0) - 2).astype(int), np.ceil(q.max(0) + 2).astype(int)
            lo, hi = np.maximum(lo, 0), np.minimum(hi, SIZE)
            if (hi <= lo).any():
                continue
            X, Y = np.meshgrid(np.arange(lo[0], hi[0]) + 0.5, np.arange(lo[1], hi[1]) + 0.5)
            (ax, ay), (bx, by), (cx, cy) = q
            det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
            if abs(det) < 1e-9:
                continue
            u = ((by - cy) * (X - cx) + (cx - bx) * (Y - cy)) / det
            v = ((cy - ay) * (X - cx) + (ax - cx) * (Y - cy)) / det
            w = 1 - u - v
            # A little over the edge, so that nothing shines through at a seam.
            e = 1.5 / math.sqrt(abs(det))
            inside = np.minimum(np.minimum(u, v), w)
            here = inside > -e
            if not here.any():
                continue
            su = u * s[0][0] + v * s[1][0] + w * s[2][0]
            sv = u * s[0][1] + v * s[1][1] + w * s[2][1]
            c = look_up(self.pictures[of], su % 1.0 if of == 0 else np.clip(su, 0, 1), np.clip(sv, 0, 1))
            box = (slice(lo[1], hi[1]), slice(lo[0], hi[0]))
            strong = here & ((inside >= 0) | ~filled[box])
            colour[box][strong] = c[..., :3][strong]
            cover[box][strong] = 1 if plain and of == 0 else c[..., 3][strong]
            filled[box] |= here & (inside >= 0)
            clean[box] |= here & bool(plain)
        # Only light and dark are kept: the colour comes in the game. In the middle it is exactly the chosen one.
        light = linear(colour) @ np.array([0.2126, 0.7152, 0.0722], np.float32)
        solid = cover > 0.5
        # At the hairline the picture is half skin. Only what is hair for certain says how light the hair is.
        solid = np.where(clean, solid, blur(cover, 5) > 0.985)
        z = np.log(light + 0.0025)
        low, high = np.percentile(z[solid], 16), np.percentile(z[solid], 84)
        around, spread = (low + high) / 2, high - low
        z = (z - around) * min(1.6, 0.8 / max(spread, 0.05))
        tone = np.clip(np.exp(z) / BRIGHT, 0, 1)
        # Dots without hair get the tone of the hair beside them, or a pale line shows at every edge.
        weight = solid.astype(np.float32)
        near, sum_ = tone * weight, weight
        fill = tone.copy()
        done = solid.copy()
        for r in (2, 4, 8, 16, 32):
            a, b = blur(near, r), blur(sum_, r)
            new_ = (b > 0.02) & ~done
            fill[new_] = (a / np.maximum(b, 1e-6))[new_]
            done |= new_
        fill[~done] = np.median(tone[solid])
        # There the strands stay, but not how light the skin between them is.
        strands = np.clip((light + 0.0025) / (blur(light, 4) + 0.0025), 0.5, 1.7)
        fill = np.where(solid | clean, fill, np.clip(fill * strands ** 0.8, 0, 1))
        px = np.ones((SIZE, SIZE, 4), np.float32)
        px[:, :, :3] = np.where(fill <= 0.0031308, fill * 12.92, 1.055 * np.maximum(fill, 1e-6) ** (1 / 2.4) - 0.055)[:, :, None]
        px[:, :, 3] = cover
        img = bpy.data.images.new(f'hair-{self.name}', SIZE, SIZE, alpha=True)
        img.alpha_mode = 'CHANNEL_PACKED'
        img.pixels.foreach_set(px.ravel())
        img.pack()
        self.image = img

    def object(self, name, material, keep=None):
        tri = self.tri if keep is None else self.tri[keep]
        uv = self.uv if keep is None else self.uv[keep]
        used, place = np.unique(tri, return_inverse=True)
        me = bpy.data.meshes.new(name)
        me.from_pydata([Vector(p) for p in self.at[used]], [], [tuple(map(int, t)) for t in place.reshape(-1, 3)])
        me.uv_layers.new(name='UVMap').data.foreach_set('uv', uv.reshape(-1))
        shade = me.color_attributes.new('shade', 'BYTE_COLOR', 'CORNER')
        g = np.clip(0.38 + 0.95 * self.open[tri.reshape(-1)], 0, 1)
        shade.data.foreach_set('color', np.stack([g, g, g, np.ones_like(g)], -1).reshape(-1))
        me.color_attributes.active_color_index = 0
        me.materials.append(material)
        me.shade_smooth()
        me.normals_split_custom_set_from_vertices([Vector(n) for n in self.normal[used]])
        ob = bpy.data.objects.new(name, me)
        scene.collection.objects.link(ob)
        lib.log(name, len(tri), 'triangles')
        return ob

    def below_helmet(self):
        """What hangs out below a helmet. Hair above its edge is under it, or would stick out through it."""
        free = {}

        def is_free(v):
            if v not in free:
                p = Vector(self.at[v])
                d = p - man.middle
                # Its edge at the back is lower than at the sides, so a line straight out decides.
                flat = Vector((d.x, d.y, 0)).normalized()
                free[v] = man.helmet.ray_cast(p - flat * 0.03, (flat + Vector((0, 0, 0.15))).normalized(), 0.12)[0] is None and p.z < man.eye[2] + 0.02
            return free[v]
        return np.array([any(is_free(int(v)) for v in t) and np.mean([self.at[v][2] for v in t]) < man.eye[2] + 0.02 for t in self.tri])


class Mohawk(Hair):
    """One tall stripe in the middle. Nobody in the collection has one, so it is made of strands of the short hair."""

    # The place of the strands in that picture: left, right, roots, tips.
    PIECE = (0.278, 0.500, 0.798, 0.988)

    def __init__(self, name):
        self.name = name
        strands = picture(f"{PEOPLE['crop'][1]}_opacity_color.tga")
        self.pictures = [None, strands]
        rng = np.random.default_rng(7)
        at, tri, uv, normal, open_ = [], [], [], [], []

        def card(root, along, up, wide, tall, lean, face):
            first = len(at)
            flip = rng.random() < 0.5
            left, right, low, high = self.PIECE
            a = rng.integers(0, 5) * 0.15
            u0, u1 = left + (right - left) * a, left + (right - left) * (a + 0.4)
            rows = 4
            for r in range(rows):
                s = r / (rows - 1)
                p = root + up * tall * s + lean * tall * s * s
                for e, sign in ((0, -1), (1, 1)):
                    at.append(p + along * sign * wide / 2 * (1 - 0.7 * s * s))
                    uv.append((u1 if (e == 0) == flip else u0, low + (high - low) * s))
                    n = face * 0.55 + up * 0.75
                    normal.append(n / np.linalg.norm(n))
                    open_.append(0.12 + 0.5 * s)
            for r in range(rows - 1):
                a = first + 2 * r
                tri.extend([(a, a + 1, a + 3), (a, a + 3, a + 2)])

        middle = np.array(man.middle)
        # From the forehead over the top to the neck.
        steps = 38
        for i in range(steps):
            turn = math.radians(-60 + 178 * i / (steps - 1))
            for x in (-0.013, -0.005, 0.004, 0.012):
                turn_ = turn + rng.normal() * 0.02
                d = Vector((x / 0.1, math.sin(turn_), math.cos(turn_))).normalized()
                hit, n, _, _ = man.skin.ray_cast(man.middle, d)
                if hit is None:
                    continue
                n = np.array(n if n.dot(d) > 0 else -n)
                back = np.array([0, math.cos(turn_), -math.sin(turn_)])
                back -= n * (back @ n)
                back /= np.linalg.norm(back)
                tall = (0.062 - 0.030 * max(0.0, math.degrees(turn_) - 40) / 78) * (1 - 0.35 * (abs(x) / 0.013) ** 2) * rng.uniform(0.74, 1.1)
                side = np.array([1.0 if x > 0 else -1.0, 0, 0])
                lean = back * rng.uniform(-0.12, 0.5) + np.array([rng.normal() * 0.10, 0, 0])
                root = np.array(hit) - n * 0.003
                if (i + (x > 0)) % 4 == 0:
                    card(root, np.array([1.0, 0, 0]), n, 0.018, tall, lean, -back)
                else:
                    card(root, back, n, 0.022, tall * 1.12, lean, side)
        self.at, self.tri, self.uv = np.array(at), np.array(tri), np.array(uv)[np.array(tri)]
        self.of, self.plain = np.ones(len(tri), int), np.ones(len(tri), bool)
        self.normal, self.open = np.array(normal), np.array(open_)

    def light(self):
        pass


# How much lighter than the chosen colour the lightest strand can be. The same number as in wardrobe.ts.
BRIGHT = 2.6


def hair_material(image):
    m = bpy.data.materials.new('hair')
    m.name = image.name
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    shade = next(x for x in n if x.type == 'BSDF_PRINCIPLED')
    t, c, mul = n.new('ShaderNodeTexImage'), n.new('ShaderNodeVertexColor'), n.new('ShaderNodeMix')
    t.image, c.layer_name = image, 'shade'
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
    shade.inputs['Roughness'].default_value = 0.7
    shade.inputs['Metallic'].default_value = 0
    m.use_backface_culling = False
    return m


made = []
for style in (*PEOPLE, 'mohawk'):
    if ONLY and style not in ONLY:
        continue
    hair = Mohawk(style) if style == 'mohawk' else Hair(style)
    hair.light()
    hair.pack()
    material = hair_material(hair.image)
    made.append(hair.object(f'hair-male-{style}', material))
    if style in LONG:
        made.append(hair.object(f'hair-male-{style}-low', material, hair.below_helmet()))

bpy.ops.object.select_all(action='DESELECT')
for o in made:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_yup=True, export_animations=False, export_tangents=False, export_vertex_color='ACTIVE')
lib.log(os.path.basename(OUT), round(os.path.getsize(OUT) / 1e6, 2), 'MB')
