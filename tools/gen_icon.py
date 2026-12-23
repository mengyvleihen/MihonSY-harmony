"""Generates the HarmonyOS app icon (216x216 PNG) without external assets."""
from PIL import Image, ImageDraw
import os

S = 432  # supersampled
img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
# rounded background with vertical gradient
bg = Image.new('RGBA', (S, S), (0, 0, 0, 0))
bd = ImageDraw.Draw(bg)
for y in range(S):
    t = y / (S - 1)
    r = int(18 + (58 - 18) * t)
    g = int(150 + (92 - 150) * t)
    b = int(136 + (190 - 136) * t)
    bd.line([(0, y), (S, y)], fill=(r, g, b, 255))
mask = Image.new('L', (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle([12, 12, S - 12, S - 12], radius=96, fill=255)
img.paste(bg, (0, 0), mask)
d = ImageDraw.Draw(img)
# open book glyph
white = (255, 255, 255, 245)
d.rounded_rectangle([96, 118, 206, 318], radius=14, fill=white)
d.rounded_rectangle([226, 118, 336, 318], radius=14, fill=white)
d.polygon([(206, 140), (226, 140), (226, 318), (206, 318)], fill=(18, 120, 120, 255))
for i in range(4):
    y = 160 + i * 34
    d.rounded_rectangle([116, y, 186, y + 10], radius=5, fill=(58, 92, 190, 255))
    d.rounded_rectangle([246, y, 316, y + 10], radius=5, fill=(58, 92, 190, 255))
# bookmark ribbon
d.polygon([(292, 250), (322, 250), (322, 330), (307, 312), (292, 330)], fill=(240, 96, 96, 255))
img = img.resize((216, 216), Image.LANCZOS)
out = os.path.join(os.path.dirname(__file__), '..', 'harmony', 'AppScope', 'resources', 'base', 'media', 'app_icon.png')
img.save(out)
out2 = os.path.join(os.path.dirname(__file__), '..', 'harmony', 'entry', 'src', 'main', 'resources', 'base', 'media', 'app_icon.png')
img.save(out2)
print('icon written', out, out2)
