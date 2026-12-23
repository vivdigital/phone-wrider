#!/usr/bin/env python3
"""Draw Phone Wrider icons: a phone outline with the Wrider Scanner red scanner."""
import os
from PIL import Image, ImageDraw

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))

def draw(size):
    s = size * 4  # supersample
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # phone body
    x0, y0, x1, y1 = s*0.28, s*0.06, s*0.72, s*0.94
    d.rounded_rectangle([x0, y0, x1, y1], radius=s*0.09, fill=(24, 26, 27, 255), outline=(90, 95, 100, 255), width=max(2, s//64))
    # screen
    d.rounded_rectangle([x0+s*0.035, y0+s*0.035, x1-s*0.035, y1-s*0.035], radius=s*0.065, fill=(10, 10, 16, 255))
    # dynamic island
    d.rounded_rectangle([s*0.44, y0+s*0.07, s*0.56, y0+s*0.115], radius=s*0.022, fill=(0, 0, 0, 255))
    # Wrider scanner segments across the middle
    seg_w, seg_h, gap = s*0.032, s*0.055, s*0.012
    total = 7*seg_w + 6*gap
    sx = (s - total) / 2
    sy = s*0.46
    colors = [(61,6,8),(122,13,16),(255,42,42),(255,90,90),(255,42,42),(122,13,16),(61,6,8)]
    for i, c in enumerate(colors):
        x = sx + i*(seg_w+gap)
        d.rectangle([x, sy, x+seg_w, sy+seg_h], fill=c+(255,))
    # home bar
    d.rounded_rectangle([s*0.44, y1-s*0.075, s*0.56, y1-s*0.058], radius=s*0.008, fill=(150,150,150,255))
    return img.resize((size, size), Image.LANCZOS)

os.makedirs(os.path.join(ROOT, "icons"), exist_ok=True)
for size in (16, 32, 48, 128):
    draw(size).save(os.path.join(ROOT, "icons", f"icon{size}.png"))
print("icons written")
