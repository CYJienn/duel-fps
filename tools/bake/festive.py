"""The papers of the Chinese New Year decoration, all in one picture. Our own drawing; the characters come from the font Noto Serif CJK (SIL OFL 1.1).

    python tools/bake/festive.py [font file] -> public/assets/new-year.webp

The places in the picture are the same as in SHEET in src/client/render/festive.ts.
"""
import math
import os
import random
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

FONT = sys.argv[1] if len(sys.argv) > 1 else '/usr/share/fonts/opentype/noto/NotoSerifCJK-Black.ttc'
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'assets', 'new-year.webp')
S = 2  # Drawn twice as large, then reduced.
SIMPLIFIED = 2  # The place of the simplified Chinese letters in that font file.
RED, DARK, GOLD, PALE = (178, 14, 22), (128, 6, 14), (238, 178, 62), (255, 222, 128)
random.seed(27)
sheet = Image.new('RGB', (1024 * S, 1024 * S), RED)
font = lambda size: ImageFont.truetype(FONT, size * S, index=SIMPLIFIED)


def paper(w, h):
    """Red paper with a fine pattern of gold dust."""
    p = Image.new('RGB', (w * S, h * S), RED)
    d = ImageDraw.Draw(p)
    for _ in range(w * h // 90):
        x, y, r = random.randrange(w * S), random.randrange(h * S), random.choice((1, 1, 2))
        d.ellipse((x - r, y - r, x + r, y + r), fill=random.choice((DARK, (206, 38, 34), (214, 120, 48))))
    return p


def frame(d, w, h, far, thick):
    d.rectangle((far * S, far * S, (w - far) * S, (h - far) * S), outline=GOLD, width=thick * S)


def corner_waves(d, w, h, far, size):
    """The square spirals that run round old Chinese windows."""
    for sx, sy in ((1, 1), (-1, 1), (1, -1), (-1, -1)):
        x0, y0 = (far if sx > 0 else w - far), (far if sy > 0 else h - far)
        pts = [(0, 1), (0, 0), (1, 0), (1, 0.62), (0.36, 0.62), (0.36, 0.34), (0.68, 0.34)]
        d.line([((x0 + sx * a * size) * S, (y0 + sy * b * size) * S) for a, b in pts], fill=GOLD, width=max(2, int(size * 0.13)) * S // 1)


def letter(p, text, x, y, size, turn=0):
    """One character in gold, with a dark edge so that it stands out. x and y are its middle."""
    f = font(size)
    box = f.getbbox(text)
    w, h = box[2] - box[0] + 24 * S, box[3] - box[1] + 24 * S
    glyph = Image.new('L', (w, h), 0)
    ImageDraw.Draw(glyph).text((12 * S - box[0], 12 * S - box[1]), text, font=f, fill=255)
    if turn:
        glyph = glyph.rotate(turn, expand=True, resample=Image.BICUBIC)
    at = (int(x * S - glyph.width / 2), int(y * S - glyph.height / 2))
    shade = glyph.filter(ImageFilter.GaussianBlur(3 * S)).point(lambda v: min(255, v * 2))
    p.paste(Image.new('RGB', glyph.size, DARK), (at[0] + 2 * S, at[1] + 3 * S), shade)
    # Lighter at the top, like gold leaf.
    gold = Image.new('RGB', glyph.size)
    g = ImageDraw.Draw(gold)
    for i in range(glyph.height):
        k = i / glyph.height
        g.line((0, i, glyph.width, i), fill=tuple(int(a * (1 - k) + b * k) for a, b in zip(PALE, GOLD)))
    p.paste(gold, at, glyph)


# Two lines that belong together, for the two sides of a door.
LINES = ('恭喜发财', '万事如意', '新年快乐', '身体健康', '出入平安', '步步高升', '年年有余', '大吉大利')
for i, line in enumerate(LINES):
    p = paper(128, 512)
    d = ImageDraw.Draw(p)
    frame(d, 128, 512, 5, 2)
    frame(d, 128, 512, 10, 1)
    for k, c in enumerate(line):
        letter(p, c, 64, 70 + k * 124, 92)
    sheet.paste(p, (i * 128 * S, 0))

# Luck and spring, on papers that stand on one corner. The picture is turned, so that the character stands upright on the wall.
for i, c in enumerate('福春'):
    p = paper(320, 320)
    d = ImageDraw.Draw(p)
    frame(d, 320, 320, 10, 4)
    frame(d, 320, 320, 20, 1)
    corner_waves(d, 320, 320, 28, 44)
    letter(p, c, 160, 160, 170, turn=45)
    sheet.paste(p, (i * 320 * S, 512 * S))

# The year of the goat, round.
p = paper(384, 384)
d = ImageDraw.Draw(p)
circle = lambda r, **k: d.ellipse(((192 - r) * S, (192 - r) * S, (192 + r) * S, (192 + r) * S), **k)
circle(186, outline=GOLD, width=6 * S)
circle(174, outline=GOLD, width=1 * S)
# Clouds all round, as in a paper cut.
for i in range(16):
    a = i / 16 * 2 * math.pi
    x, y = 192 + math.sin(a) * 151, 192 - math.cos(a) * 151
    for r, w in ((17, 4), (8, 3)):
        d.arc(((x - r) * S, (y - r) * S, (x + r) * S, (y + r) * S), math.degrees(a) - 210, math.degrees(a) + 60, fill=GOLD, width=w * S)
circle(122, outline=GOLD, width=4 * S)
letter(p, '羊', 192, 176, 168)
f = font(30)
d.text((192 * S, 282 * S), '2027', font=f, fill=PALE, anchor='mm')
sheet.paste(p, (640 * S, 512 * S))

# The line that goes over a door.
p = paper(512, 128)
d = ImageDraw.Draw(p)
frame(d, 512, 128, 5, 2)
frame(d, 512, 128, 10, 1)
for k, c in enumerate('恭贺新禧'):
    letter(p, c, 70 + k * 124, 62, 92)
sheet.paste(p, (0, 896 * S))

small = sheet.resize((1024, 1024), Image.LANCZOS)
small.save(OUT, quality=88, method=6)
print(OUT, round(os.path.getsize(OUT) / 1e3), 'KB')
