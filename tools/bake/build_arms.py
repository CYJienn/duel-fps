"""Makes the sniper and the machine gun. Both are our own design, after no real model: shapes, scratches and wear come from this file.

    blender -b --factory-startup -P tools/bake/build_arms.py -- <out folder> [preview]
    node tools/optimise-assets.mjs model <out folder>/arms.glb arms

Gun space, like tools/import-guns.mjs: metres, x right, y up, z back. The bore points to -z. The grips are where those of the
rifle are, so the same hands fit.
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import bpy
import numpy as np
from mathutils import Vector

import lib
from shapes import at, block, lerp, loft, parts, plate, smooth, surface, turned

ARGS = sys.argv[sys.argv.index('--') + 1:]
OUT = os.path.abspath(ARGS[0])
PREVIEW, DRAFT = 'preview' in ARGS, 'draft' in ARGS
SIZE = 512 if DRAFT else 2048
os.makedirs(OUT, exist_ok=True)
scene = lib.reset()

BRIGHT = (0.60, 0.60, 0.59)
steel = surface('steel', (0.050, 0.052, 0.056), 0.40, 1, BRIGHT, 0.7, 0.0009, streak=(1, 1, 0.10), bump=0.10, blotch=0.10)
barrel = surface('barrel', (0.034, 0.035, 0.038), 0.36, 1, BRIGHT, 0.55, 0.0008, streak=(1, 1, 0.06), bump=0.08)
sand = surface('sand', (0.235, 0.190, 0.125), 0.62, 0, (0.36, 0.31, 0.23), 0.55, 0.0014, grain=0.7, bump=0.22, dust=0.55, blotch=0.06)
olive = surface('olive', (0.085, 0.098, 0.058), 0.60, 0, (0.20, 0.21, 0.16), 0.55, 0.0014, grain=0.7, bump=0.22, dust=0.55, blotch=0.06)
rubber = surface('rubber', (0.030, 0.031, 0.030), 0.74, 0, (0.09, 0.09, 0.085), 0.25, 0.0010, grain=0.8, bump=0.5, grip=True, dust=0.5)
black = surface('black', (0.022, 0.023, 0.025), 0.50, 1, (0.42, 0.42, 0.42), 0.5, 0.0007, grain=0.8, bump=0.10)
inside = surface('inside', (0.008, 0.008, 0.009), 0.85, 0, (0.03, 0.03, 0.03), 0.0, 0.0004, dust=0.1)
shiny = surface('shiny', (0.30, 0.30, 0.305), 0.26, 1, (0.6, 0.6, 0.6), 0.5, 0.0006, streak=(1, 1, 0.08), bump=0.06)


def rounded(z, w, h, y, x=0.0, power=4.0, n=28):
    """A ring across the gun with round corners: half width, half height and the height of its middle."""
    out = []
    for i in range(n):
        a = 2 * math.pi * i / n
        c, s = math.cos(a), math.sin(a)
        out.append((x + w * math.copysign(abs(c) ** (2 / power), c), y + h * math.copysign(abs(s) ** (2 / power), s), z))
    return out


def tilted(z, y, w, d, lean, power=3.0, n=24):
    """A ring for something that hangs down, like a grip: half width across and half depth along the gun."""
    out = []
    for i in range(n):
        a = 2 * math.pi * i / n
        c, s = math.cos(a), math.sin(a)
        dz = d * math.copysign(abs(s) ** (2 / power), s)
        out.append((w * math.copysign(abs(c) ** (2 / power), c), y - lean * dz, z + dz))
    return out


def grip(mat):
    """The pistol grip: where that of the rifle is, with a swell for the palm."""
    rings = []
    for i in range(13):
        t = i / 12
        swell = math.sin(math.pi * min(1, t * 1.1))
        rings.append(tilted(lerp(0.020, 0.062, t), lerp(-0.022, -0.118, t), 0.0125 + 0.0030 * swell, 0.0185 + 0.0030 * swell - 0.002 * t, 0.36))
    return loft('grip', rings, mat, sharp=50, bevel=0.0010)


def guard_loop(z0, z1, low, mat):
    """The guard round the trigger, and the trigger."""
    out = [(z0, -0.020), (z0, low + 0.008), (z0 + 0.008, low), (z1 - 0.008, low), (z1, low + 0.010), (z1, -0.020),
           (z1 - 0.004, -0.020), (z1 - 0.004, low + 0.011), (z1 - 0.010, low + 0.004), (z0 + 0.010, low + 0.004), (z0 + 0.004, low + 0.010), (z0 + 0.004, -0.020)]
    a = plate('guard', out, (-0.0055, 0.0055), mat, 0.0008)
    m = (z0 + z1) / 2 + 0.006
    b = plate('trigger', [(m - 0.004, -0.018), (m + 0.004, -0.018), (m + 0.002, -0.030), (m - 0.004, -0.041), (m - 0.0085, -0.043), (m - 0.0045, -0.030)], (-0.0032, 0.0032), shiny, 0.0006)
    return [a, b]


def rail(z0, z1, y, mat, w=0.0104):
    """A toothed rail for sights."""
    out = [block('rail', (-w, y, z0), (w, y + 0.0045, z1), mat, 0.0005)]
    z = z0 + 0.004
    while z < z1 - 0.004:
        out.append(block('tooth', (-w, y + 0.0040, z), (w, y + 0.0078, z + 0.0050), mat, 0.0004))
        z += 0.0100
    return out


# ---- The sniper: a bolt action with a long free barrel and a scope

BORE = 0.018
body, mag, bolt = [], [], []
# Barrel, thinner towards the front, with flutes and a brake with side openings.
body.append(turned('barrel', [(-0.200, 0.0150), (-0.260, 0.0146), (-0.300, 0.0124), (-0.780, 0.0100), (-0.786, 0.0100)], (0, BORE, 0), 'z', barrel, sides=36, sharp=30))
for i in range(6):
    a = math.radians(60 * i + 30)
    x, y = math.cos(a) * 0.0107, BORE + math.sin(a) * 0.0107
    body.append(block('flute', (x - 0.0011, y - 0.0011, -0.690), (x + 0.0011, y + 0.0011, -0.330), inside, 0.0))
body.append(turned('brake', [(-0.786, 0.0118), (-0.790, 0.0150), (-0.862, 0.0150), (-0.868, 0.0135), (-0.868, 0.0062), (-0.830, 0.0062)], (0, BORE, 0), 'z', steel, sides=36, sharp=30))
for z in (-0.852, -0.830, -0.808):
    for s in (-1, 1):
        body.append(block('vent', (s * 0.0152 - 0.0012, BORE - 0.0062, z), (s * 0.0152 + 0.0012, BORE + 0.0062, z + 0.0110), inside, 0.0))
# Receiver.
body.append(loft('receiver', [rounded(z, w, h, y, power=5) for z, w, h, y in ((-0.212, 0.0165, 0.0165, BORE), (-0.206, 0.0185, 0.0185, BORE), (0.050, 0.0185, 0.0185, BORE), (0.058, 0.0165, 0.0165, BORE - 0.001))], steel, bevel=0.0008))
body.append(block('port-dark', (0.0130, 0.0165, -0.142), (0.0191, 0.0320, -0.060), inside, 0.0))
body += rail(-0.196, 0.036, 0.0362, black)
# The stock: a straight fore-end, a deep body and a butt with a cheek piece.
fore = [(-0.470, 0.0150, 0.0130, -0.0090), (-0.464, 0.0190, 0.0165, -0.0100), (-0.380, 0.0215, 0.0185, -0.0110), (-0.240, 0.0225, 0.0205, -0.0120), (-0.205, 0.0225, 0.0235, -0.0140), (-0.080, 0.0225, 0.0235, -0.0140), (0.030, 0.0215, 0.0215, -0.0115), (0.070, 0.0200, 0.0190, -0.0060)]
body.append(loft('stock', [rounded(z, w, h, y, power=4.5) for z, w, h, y in fore], sand, bevel=0.0012))
butt = [(0.060, 0.0185, 0.0200, -0.0060), (0.100, 0.0160, 0.0190, -0.0040), (0.140, 0.0165, 0.0260, -0.0100), (0.190, 0.0180, 0.0430, -0.0270), (0.300, 0.0190, 0.0540, -0.0390), (0.322, 0.0190, 0.0560, -0.0410)]
body.append(loft('butt', [rounded(z, w, h, y, power=4) for z, w, h, y in butt], sand, bevel=0.0012))
body.append(loft('pad', [rounded(z, w, h, y, power=4) for z, w, h, y in ((0.322, 0.0185, 0.0550, -0.0410), (0.326, 0.0195, 0.0570, -0.0410), (0.340, 0.0190, 0.0560, -0.0410), (0.344, 0.0165, 0.0530, -0.0410))], rubber))
body.append(loft('cheek', [rounded(z, w, h, y, power=3.4) for z, w, h, y in ((0.150, 0.0140, 0.0080, 0.0230), (0.158, 0.0165, 0.0120, 0.0240), (0.285, 0.0165, 0.0120, 0.0240), (0.293, 0.0140, 0.0080, 0.0230))], sand, bevel=0.0008))
for z in (0.185, 0.258):
    body.append(turned('pillar', [(-0.004, 0.0042), (0.020, 0.0042)], (0, 0.0060, z), 'y', shiny, sides=16))
body.append(grip(rubber))
body += guard_loop(-0.052, 0.014, -0.052, black)
for z in (-0.430, -0.398, -0.366, -0.334):
    for s in (-1, 1):
        body.append(block('slot', (s * 0.0208 - 0.0016, -0.0150, z), (s * 0.0208 + 0.0016, -0.0050, z + 0.0200), inside, 0.0))
# The scope. The lens faces the eye at z = 0.066.
AXIS = 0.0840
tube = [(0.0660, 0.0148), (0.0660, 0.0196), (0.0640, 0.0204), (0.0250, 0.0204), (0.0120, 0.0152), (-0.1420, 0.0152), (-0.1760, 0.0262), (-0.1790, 0.0270), (-0.2400, 0.0270), (-0.2420, 0.0262), (-0.2420, 0.0236)]
body.append(turned('scope', tube, (0, AXIS, 0), 'z', black, sides=44, sharp=28, bevel=0.0))
body.append(turned('scope-back', [(0.0655, 0.0150), (0.0610, 0.0150)], (0, AXIS, 0), 'z', inside, sides=40))
body.append(turned('scope-front', [(-0.2380, 0.0238), (-0.2300, 0.0238)], (0, AXIS, 0), 'z', inside, sides=40))
body.append(turned('focus', [(0.0560, 0.0204), (0.0555, 0.0214, 1), (0.0360, 0.0214, 1), (0.0355, 0.0204)], (0, AXIS, 0), 'z', rubber, sides=64, ridges=0.0008, sharp=20))
body.append(block('turret', (-0.0165, AXIS - 0.0165, -0.0820), (0.0165, AXIS + 0.0165, -0.0480), black, 0.0030))
body.append(turned('knob-top', [(0.0150, 0.0110), (0.0180, 0.0122, 1), (0.0330, 0.0122, 1), (0.0345, 0.0108)], (0, AXIS, -0.0650), 'y', black, sides=48, ridges=0.0008, sharp=20))
body.append(turned('knob-side', [(0.0150, 0.0110), (0.0180, 0.0122, 1), (0.0310, 0.0122, 1), (0.0325, 0.0108)], (0, AXIS, -0.0650), 'x', black, sides=48, ridges=0.0008, sharp=20))
for z in (-0.122, -0.020):
    body.append(turned('ring', [(z - 0.0085, 0.0154), (z - 0.0085, 0.0190), (z + 0.0085, 0.0190), (z + 0.0085, 0.0154)], (0, AXIS, 0), 'z', steel, sides=36, sharp=30))
    body.append(block('mount', (-0.0125, 0.0430, z - 0.0085), (0.0125, AXIS - 0.0140, z + 0.0085), steel, 0.0008))
    for s in (-1, 1):
        body.append(turned('nut', [(s * 0.0120, 0.0042), (s * 0.0165, 0.0042)], (0, 0.0480, z), 'x', shiny, sides=6, sharp=20))
# Two folded legs under the fore-end.
for s in (-1, 1):
    body.append(turned('leg', [(-0.455, 0.0058), (-0.420, 0.0070), (-0.300, 0.0056), (-0.262, 0.0056), (-0.256, 0.0080), (-0.240, 0.0080)], (s * 0.0165, -0.0340, 0), 'z', black, sides=16, sharp=30))
body.append(block('leg-mount', (-0.0190, -0.0360, -0.4560), (0.0190, -0.0230, -0.4360), black, 0.0012))
# Magazine: short, five rounds.
mag.append(loft('mag', [rounded(z, 0.0118, h, y, power=7) for z, h, y in ((-0.1900, 0.0300, -0.0560), (-0.1880, 0.0315, -0.0560), (-0.1060, 0.0315, -0.0560), (-0.1040, 0.0300, -0.0560))], steel, bevel=0.0008))
mag.append(block('mag-foot', (-0.0135, -0.0905, -0.1930), (0.0135, -0.0855, -0.1010), black, 0.0012))
# The bolt with its handle and knob on the right.
bolt.append(turned('bolt', [(-0.1350, 0.0092), (0.0560, 0.0092), (0.0600, 0.0120), (0.0760, 0.0120), (0.0790, 0.0100)], (0, BORE, 0), 'z', shiny, sides=28, sharp=30))
bolt.append(loft('handle', [tilted(lerp(0.0440, 0.0560, t), lerp(0.0160, -0.0060, t), 0.0042, 0.0050, 0.0) for t in (0, 1)], steel, sharp=40))
bolt.append(loft('arm', [[(x, y + 0.0044 * math.sin(a), z + 0.0044 * math.cos(a)) for a in [2 * math.pi * i / 16 for i in range(16)]] for x, y, z in ((0.0060, 0.0150, 0.0440), (0.0220, 0.0100, 0.0460), (0.0420, 0.0000, 0.0500))], steel, sharp=40))
bolt.append(turned('knob', [(0.0400, 0.0050), (0.0440, 0.0090), (0.0500, 0.0104), (0.0560, 0.0090), (0.0590, 0.0040)], (0, -0.0010, 0.0505), 'x', rubber, sides=24, sharp=50))
SNIPER = {'body': body, 'mag': mag, 'bolt': bolt}

# ---- The machine gun: a tall receiver, a box with the belt, and two legs folded along the barrel

BORE = 0.012
body, mag, bolt = [], [], []
body.append(turned('barrel', [(-0.240, 0.0160), (-0.300, 0.0150), (-0.330, 0.0122), (-0.640, 0.0112), (-0.644, 0.0112)], (0, BORE, 0), 'z', barrel, sides=36, sharp=30))
body.append(turned('hider', [(-0.644, 0.0120), (-0.648, 0.0146), (-0.700, 0.0146), (-0.704, 0.0134), (-0.704, 0.0064), (-0.670, 0.0064)], (0, BORE, 0), 'z', steel, sides=32, sharp=30))
for i in range(5):
    a = math.radians(72 * i + 90)
    x, y = math.cos(a) * 0.0146, BORE + math.sin(a) * 0.0146
    body.append(block('vent', (x - 0.0018, y - 0.0018, -0.694), (x + 0.0018, y + 0.0018, -0.662), inside, 0.0))
body.append(turned('gas', [(-0.270, 0.0098), (-0.520, 0.0098), (-0.524, 0.0082), (-0.548, 0.0082)], (0, -0.0160, 0), 'z', steel, sides=28, sharp=30))
body.append(block('gas-block', (-0.0130, -0.0260, -0.5300), (0.0130, 0.0260, -0.4980), steel, 0.0016))
# The receiver and the cover over the belt.
body.append(loft('receiver', [rounded(z, w, h, y, power=7) for z, w, h, y in ((-0.262, 0.0215, 0.0300, 0.0020), (-0.256, 0.0235, 0.0325, 0.0020), (0.054, 0.0235, 0.0325, 0.0020), (0.062, 0.0210, 0.0295, 0.0020))], steel, bevel=0.0010))
body.append(loft('cover', [rounded(z, w, h, y, power=6) for z, w, h, y in ((-0.240, 0.0215, 0.0090, 0.0400), (-0.232, 0.0240, 0.0125, 0.0410), (-0.040, 0.0240, 0.0125, 0.0410), (-0.020, 0.0225, 0.0100, 0.0390), (0.030, 0.0200, 0.0070, 0.0370))], black, bevel=0.0010))
for z in (-0.215, -0.190, -0.165, -0.140, -0.115):
    body.append(block('press', (-0.0165, 0.0525, z), (0.0165, 0.0548, z + 0.0110), black, 0.0008))
body.append(block('port-dark', (0.0205, -0.0080, -0.1640), (0.0243, 0.0120, -0.0900), inside, 0.0))
body.append(block('flap', (0.0225, -0.0200, -0.1660), (0.0262, -0.0090, -0.0880), steel, 0.0008))
for z in (-0.236, -0.030, 0.036):
    for s in (-1, 1):
        body.append(turned('pin', [(s * 0.0225, 0.0044), (s * 0.0250, 0.0044)], (0, -0.0150, z), 'x', shiny, sides=18, sharp=30))
# A shield over the barrel, with holes, and a fore-end below it.
for s in (-1, 1):
    out = [(-0.4900, 0.0020), (-0.4900, 0.0290), (-0.4840, 0.0350), (-0.2620, 0.0350), (-0.2620, 0.0020)]
    body.append(plate('shield', out, tuple(sorted((s * 0.0200, s * 0.0218))), black, 0.0005, holes=tuple((z, 0.0190, 0.0075) for z in (-0.465, -0.435, -0.405, -0.375, -0.345, -0.315, -0.285))))
body.append(block('shield-top', (-0.0200, 0.0330, -0.4840), (0.0200, 0.0350, -0.2620), black, 0.0005))
body.append(loft('fore', [rounded(z, w, h, y, power=4.5) for z, w, h, y in ((-0.4700, 0.0180, 0.0140, -0.0260), (-0.4620, 0.0230, 0.0190, -0.0270), (-0.2700, 0.0240, 0.0200, -0.0270), (-0.2620, 0.0220, 0.0180, -0.0270))], olive, bevel=0.0012))
for z in (-0.440, -0.415, -0.390, -0.365, -0.340, -0.315, -0.290):
    body.append(block('ridge', (-0.0252, -0.0420, z), (0.0252, -0.0120, z + 0.0080), olive, 0.0016))
# Handle for carrying, turned to the left side.
body.append(turned('carry', [(-0.300, 0.0092), (-0.296, 0.0110), (-0.216, 0.0110), (-0.212, 0.0092)], (-0.0400, 0.0720, 0), 'z', rubber, sides=24, sharp=40))
for z in (-0.298, -0.214):
    body.append(loft('carry-arm', [[(x, y, z + dz) for x, y, dz in ((a, b, -0.004), (a + 0.007, b + 0.003, -0.004), (a + 0.007, b + 0.003, 0.004), (a, b, 0.004))] for a, b in ((-0.0190, 0.0450), (-0.0430, 0.0700))], steel, sharp=20))
# Sights: a ring at the back and a post between two ears at the front, on one line.
LINE = 0.0800
body.append(block('sight-base', (-0.0130, 0.0480, -0.0280), (0.0130, 0.0600, 0.0060), black, 0.0010))
body.append(turned('sight-ring', [(-0.0140, 0.0066), (-0.0140, 0.0098), (-0.0080, 0.0098), (-0.0080, 0.0066), (-0.0140, 0.0066)], (0, LINE, 0), 'z', black, sides=32, sharp=30))
body.append(block('sight-stem', (-0.0040, 0.0580, -0.0140), (0.0040, LINE - 0.0085, -0.0080), black, 0.0006))
body.append(block('post-base', (-0.0090, 0.0240, -0.5260), (0.0090, 0.0560, -0.5080), steel, 0.0010))
body.append(block('post', (-0.0011, 0.0550, -0.5180), (0.0011, LINE, -0.5160), steel, 0.0))
for s in (-1, 1):
    body.append(loft('ear', [[(s * (x + dx), y, -0.5170 + dz) for dx, dz in ((0, -0.007), (0.0022, -0.007), (0.0022, 0.007), (0, 0.007))] for x, y in ((0.0060, 0.0540), (0.0120, 0.0680), (0.0100, 0.0850))], steel, sharp=20))
# Butt, grip and trigger.
butt = [(0.056, 0.0195, 0.0240, -0.0020), (0.090, 0.0165, 0.0200, 0.0000), (0.130, 0.0165, 0.0240, -0.0050), (0.180, 0.0185, 0.0430, -0.0250), (0.268, 0.0195, 0.0560, -0.0380), (0.290, 0.0195, 0.0570, -0.0390)]
body.append(loft('butt', [rounded(z, w, h, y, power=4) for z, w, h, y in butt], olive, bevel=0.0012))
body.append(loft('pad', [rounded(z, w, h, y, power=4) for z, w, h, y in ((0.290, 0.0190, 0.0560, -0.0390), (0.294, 0.0200, 0.0580, -0.0390), (0.306, 0.0195, 0.0570, -0.0390), (0.310, 0.0170, 0.0540, -0.0390))], rubber))
body.append(grip(rubber))
body += guard_loop(-0.052, 0.014, -0.058, black)
for s in (-1, 1):
    body.append(turned('leg', [(-0.560, 0.0095), (-0.548, 0.0095), (-0.544, 0.0062), (-0.320, 0.0062), (-0.316, 0.0048), (-0.300, 0.0048)], (s * 0.0230, -0.0520, 0), 'z', steel, sides=16, sharp=30))
body.append(block('leg-mount', (-0.0265, -0.0580, -0.5300), (0.0265, -0.0240, -0.5080), steel, 0.0012))
# The box: a hundred rounds. The first of them show on their way up.
mag.append(loft('box', [rounded(z, 0.0440, h, y, x=-0.0060, power=8) for z, h, y in ((-0.2180, 0.0530, -0.0950), (-0.2140, 0.0560, -0.0950), (-0.0800, 0.0560, -0.0950), (-0.0760, 0.0530, -0.0950))], olive, bevel=0.0016))
mag.append(block('box-lid', (-0.0515, -0.0440, -0.2190), (0.0395, -0.0385, -0.0750), black, 0.0014))
for z in (-0.185, -0.147, -0.109):
    mag.append(block('box-rib', (-0.0512, -0.1380, z - 0.005), (0.0392, -0.0560, z + 0.005), olive, 0.0018))
brass = surface('brass', (0.52, 0.34, 0.12), 0.30, 1, (0.75, 0.55, 0.25), 0.3, 0.0004, dust=0.2)
for i in range(5):
    t = i / 4
    x, y = lerp(-0.0440, -0.0255, t), lerp(-0.0330, 0.0120, t)
    mag.append(turned('round', [(-0.1660, 0.0010), (-0.1600, 0.0026), (-0.1500, 0.0030), (-0.1480, 0.0046), (-0.1160, 0.0050), (-0.1140, 0.0050)], (x, y, 0), 'z', brass, sides=14, sharp=40))
bolt.append(block('slide', (0.0225, 0.0140, -0.1220), (0.0262, 0.0220, -0.0700), shiny, 0.0006))
bolt.append(loft('handle', [[(x, 0.0180 + r * math.sin(a), -0.0960 + r * math.cos(a)) for a in [2 * math.pi * i / 16 for i in range(16)]] for x, r in ((0.0250, 0.0050), (0.0380, 0.0050), (0.0400, 0.0072), (0.0520, 0.0072), (0.0540, 0.0056))], steel, sharp=40))
HEAVY = {'body': body, 'mag': mag, 'bolt': bolt}


def join(name, objects):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = ob.data.name = name
    return ob


pieces = [join(f'{gun}-{part}', objects) for gun, made in (('sniper', SNIPER), ('heavy', HEAVY)) for part, objects in made.items()]
lib.log('triangles', {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in pieces})

# ---- One set of pictures for both

bpy.ops.object.select_all(action='DESELECT')
for o in pieces:
    o.select_set(True)
    o.data.uv_layers.new(name='UVMap')
bpy.context.view_layer.objects.active = pieces[0]
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=0.002, area_weight=0.6)
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.average_islands_scale()
bpy.ops.uv.pack_islands(margin=0.004, rotate=True)
bpy.ops.object.mode_set(mode='OBJECT')

scene.render.bake.margin = 8
scene.render.bake.use_selected_to_active = False
used = [m for m in bpy.data.materials if m.get('made')]
# Each piece is baked alone, or the magazine would darken the inside of the gun for good.
for o in pieces:
    o.hide_render = True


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
    for i, o in enumerate(pieces):
        o.hide_render = False
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        what = {'normal': 'NORMAL', 'shade': 'AO'}.get(kind, 'EMIT')
        # A wider rim would paint over the neighbours of the pieces before.
        bpy.ops.object.bake(type=what, use_clear=i == 0, margin=2 if DRAFT else 4)
        o.hide_render = True
    a = np.empty(size * size * 4, np.float32)
    img.pixels.foreach_get(a)
    lib.log('baked', kind)
    return img, a.reshape(-1, 4)


fine = 4 if DRAFT else 20
scene.world.light_settings.distance = 0.03
colour, _ = bake('colour', True, fine)
normal, _ = bake('normal', False, fine)
_, rough = bake('rough', False, fine)
_, metal = bake('metal', False, fine)
_, shade = bake('shade', False, fine * 2)
arm_px = np.ones((SIZE * SIZE, 4), np.float32)
arm_px[:, 0], arm_px[:, 1], arm_px[:, 2] = shade[:, 0], rough[:, 0], metal[:, 0]
arm_img = bpy.data.images.new('arms-arm', SIZE, SIZE, alpha=False)
arm_img.colorspace_settings.name = 'Non-Color'
arm_img.pixels.foreach_set(arm_px.ravel())
for img, name in ((colour, 'arms-colour'), (normal, 'arms-relief'), (arm_img, 'arms-arm')):
    img.name = name
    img.filepath_raw, img.file_format = os.path.join(OUT, name + '.png'), 'PNG'
    img.save()

arms = bpy.data.materials.new('arms')
arms.use_nodes = True
t = arms.node_tree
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
for o in pieces:
    o.hide_render = False
    o.data.materials.clear()
    o.data.materials.append(arms)
    for p in o.data.polygons:
        p.material_index = 0

# The magazine turns about its front edge.
for name, pivot in (('sniper-mag', (0, -0.024, -0.190)), ('heavy-mag', (0, -0.040, -0.218))):
    o = bpy.data.objects[name]
    o.data.transform(__import__('mathutils').Matrix.Translation(-at(*pivot)))
    o.location = at(*pivot)

points = {
    'sniper-muzzle': (0, 0.018, -0.868), 'sniper-port': (0.022, 0.030, -0.100), 'sniper-grip-right': (0, -0.070, 0.036), 'sniper-grip-left': (0, -0.038, -0.300),
    'sniper-grip-mag': (0, -0.085, -0.148), 'sniper-grip-bolt': (0.050, -0.001, 0.0505), 'sniper-eye': (0, 0.0840, 0.066),
    'heavy-muzzle': (0, 0.012, -0.704), 'heavy-port': (0.026, 0.004, -0.128), 'heavy-grip-right': (0, -0.070, 0.036), 'heavy-grip-left': (0, -0.054, -0.312),
    'heavy-grip-mag': (0, -0.148, -0.148), 'heavy-grip-bolt': (0.046, 0.018, -0.096), 'heavy-eye': (0, 0.0800, -0.011),
}
for name, p in points.items():
    e = bpy.data.objects.new(name, None)
    e.location = at(*p)
    scene.collection.objects.link(e)

bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'arms.glb'), export_format='GLB', use_selection=True, export_yup=True, export_apply=False, export_tangents=False)
lib.log('wrote', os.path.join(OUT, 'arms.glb'))

if PREVIEW:
    scene.cycles.samples = 24
    scene.view_settings.view_transform = 'AgX'
    bg = scene.world.node_tree.nodes['Background']
    bg.inputs[0].default_value, bg.inputs[1].default_value = (0.55, 0.62, 0.70, 1), 0.8
    for spot, power, size in (((1.0, -0.7, 1.4), 45, 0.8), ((-1.4, 0.8, 0.9), 28, 0.7), ((0.2, 1.5, 0.6), 20, 0.6)):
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
    scene.render.resolution_x, scene.render.resolution_y = 1300, 560
    for name, eye, target, mm in (('right', (1.35, 0.25, -0.26), (0, -0.01, -0.26), 40), ('left', (-0.95, 0.35, 0.45), (0, 0.0, -0.22), 38), ('eye', (-0.13, 0.19, 0.42), (0.02, 0.0, -0.40), 26)):
        for gun in ('sniper', 'heavy'):
            cam.location = at(*eye)
            cam.rotation_euler = (at(*target) - cam.location).to_track_quat('-Z', 'Y').to_euler()
            cam.data.lens = mm
            for o in pieces:
                o.hide_render = not o.name.startswith(gun)
            scene.render.filepath = os.path.join(OUT, f'{gun}-{name}.png')
            bpy.ops.render.render(write_still=True)
