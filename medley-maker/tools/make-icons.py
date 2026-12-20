"""Draws the app icons in public/icons/ (run: python3 tools/make-icons.py). Needs Pillow.
A magenta square with five rounded bars: blocks of a medley, or a waveform.
Bars stay inside the centre 60% so Android's round 'maskable' crop never cuts them."""
from pathlib import Path
from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "public" / "icons"
BG, FG = (180, 35, 90), (255, 255, 255)
HEIGHTS = [0.35, 0.7, 1.0, 0.55, 0.8]

def icon(size: int) -> Image.Image:
    scale = 4  # draw large, then shrink for smooth edges
    s = size * scale
    img = Image.new("RGB", (s, s), BG)
    d = ImageDraw.Draw(img)
    box = s * 0.6
    left, top = (s - box) / 2, (s - box) / 2
    gap = box * 0.08
    w = (box - gap * (len(HEIGHTS) - 1)) / len(HEIGHTS)
    for i, h in enumerate(HEIGHTS):
        x = left + i * (w + gap)
        bh = box * h
        y = top + (box - bh) / 2
        d.rounded_rectangle([x, y, x + w, y + bh], radius=w / 2, fill=FG)
    return img.resize((size, size), Image.LANCZOS)

OUT.mkdir(parents=True, exist_ok=True)
for name, size in [("icon-192.png", 192), ("icon-512.png", 512), ("maskable-512.png", 512), ("apple-touch-icon.png", 180), ("favicon-32.png", 32)]:
    icon(size).save(OUT / name, optimize=True)
print("wrote", sorted(p.name for p in OUT.iterdir()))
