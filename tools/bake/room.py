"""A small test room with known colours. It proves that the game shows baked light as bright as Blender does.

    blender -b --factory-startup -P tools/bake/room.py -- <output folder>
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import lib

out = sys.argv[sys.argv.index('--') + 1]
os.makedirs(out, exist_ok=True)
lib.reset()
grey, white = lib.plain('grey', (0.5, 0.5, 0.5)), lib.plain('white', (0.8, 0.8, 0.8))
red, blue = lib.plain('red', (0.6, 0.08, 0.05)), lib.plain('blue', (0.08, 0.15, 0.6))
for m in (grey, white, red, blue):
    # Pure matte paint: the comparison is about light, not about reflections.
    m.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value = 0
W, H, D = 3, 3, 4
objects = [
    lib.box('floor', (-W, -0.2, -D), (W, 0, D), grey),
    lib.box('ceiling', (-W, H, -D), (W, H + 0.2, D), white),
    lib.box('left', (-W - 0.2, 0, -D), (-W, H, D), red),
    lib.box('right', (W, 0, -D), (W + 0.2, H, D), blue),
    lib.box('back', (-W, 0, -D - 0.2), (W, H, -D), grey),
    lib.box('front', (-W, 0, D), (W, H, D + 0.2), grey),
    lib.box('crate', (-1.6, 0, -1.8), (-0.4, 1.2, -0.6), white, skip=('bottom',), bevel=0.02),
    lib.box('panel', (0.6, 0.6, -2.6), (2.0, 2.0, -2.5), white),
]
lib.area_light('lamp', (0.5, 2.95, 0), (1.2, 0.4), 60, (1, 0.93, 0.84))
room = lib.pack_lightmap(objects, 512, 60)
img = lib.bake_lightmap(room, 512, 1024)
noisy, clean = os.path.join(out, 'noisy.exr'), os.path.join(out, 'light.exr')
lib.save_exr(img, noisy)
lib.denoise(noisy, clean, 512)
lib.export_glb([room], os.path.join(out, 'room.glb'))
lib.camera((0.3, 1.63, 3.6), (0, 1.3, -4), 73.7, 640, 360)
lib.render(os.path.join(out, 'blender.exr'), 1024, exr=True)
