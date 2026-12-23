"""Builds the HarmonyOS app icon (216x216, opaque square) from the upstream MihonSY icon.

Source: ruzhe85/MihonSY app/src/main/ic_launcher-web.png (512x512 RGBA, stored verbatim
as tools/assets/mihon_sy_icon_512.png). Upstream ships a circular icon with transparent
corners; HarmonyOS expects a square, full-bleed 216x216 PNG. We keep the original artwork
untouched and extend its rim colours radially into the transparent corners so the system
mask produces the same round look as the Android launcher icon.

Usage: python tools/gen_icon.py
"""
from PIL import Image
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, 'assets', 'mihon_sy_icon_512.png')
OUTS = [
    os.path.join(HERE, '..', 'harmony', 'AppScope', 'resources', 'base', 'media', 'app_icon.png'),
    os.path.join(HERE, '..', 'harmony', 'entry', 'src', 'main', 'resources', 'base', 'media', 'app_icon.png'),
]
TARGET = 216

src = Image.open(SRC).convert('RGBA')
w, h = src.size
px = src.load()
cx, cy = (w - 1) / 2.0, (h - 1) / 2.0
# Radius at which the circular artwork is fully opaque (leave a small safety margin).
opaque_r = min(w, h) / 2.0 - 5.0

out = Image.new('RGBA', (w, h))
op = out.load()
for y in range(h):
    dy = y - cy
    for x in range(w):
        dx = x - cx
        r = math.hypot(dx, dy)
        r_src, g_src, b_src, a_src = px[x, y]
        if a_src == 255:
            op[x, y] = (r_src, g_src, b_src, 255)
            continue
        # Extend rim colour along the ray from the centre into transparent corners.
        scale = (opaque_r / r) if r > 0 else 0.0
        sx = int(round(cx + dx * scale))
        sy = int(round(cy + dy * scale))
        sx = max(0, min(w - 1, sx))
        sy = max(0, min(h - 1, sy))
        er, eg, eb, ea = px[sx, sy]
        # Blend antialiased original edge pixels over the extension.
        af = a_src / 255.0
        rr = int(round(r_src * af + er * (1 - af)))
        gg = int(round(g_src * af + eg * (1 - af)))
        bb = int(round(b_src * af + eb * (1 - af)))
        op[x, y] = (rr, gg, bb, 255)

icon = out.resize((TARGET, TARGET), Image.LANCZOS).convert('RGB')
for dest in OUTS:
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    icon.save(dest, optimize=True)
    print('icon written', os.path.normpath(dest), icon.size, os.path.getsize(dest), 'bytes')
