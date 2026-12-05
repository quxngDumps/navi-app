"""NaviCare Smart launcher/splash art: the NaviCare emblem with its red recoloured to teal (gold head kept).

Sizing matches scripts/generate-brand-assets.cjs. Needs Pillow. Run: python3 -I scripts/generate-smart-assets.py
"""
import colorsys
import shutil
from pathlib import Path

from PIL import Image

root = Path(__file__).resolve().parent.parent
mark = Image.open(root / 'assets/brand/navicare-mark.png').convert('RGBA')
out = root / 'assets/smart'
out.mkdir(exist_ok=True)

TEAL = (38, 179, 166)  # #26B3A6, the Smart accent


def recolour(img: Image.Image) -> Image.Image:
    px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
            # Red hues (wrapping around 0) become teal; the gold head (about 40 degrees) is untouched.
            if s > 0.35 and (h < 0.06 or h > 0.93):
                px[x, y] = (*TEAL, a)
    return img


def fit(img: Image.Image, canvas: int, size: int, bg=None) -> Image.Image:
    scaled = img.resize((size, size), Image.LANCZOS)
    tile = Image.new('RGBA', (canvas, canvas), bg or (0, 0, 0, 0))
    tile.alpha_composite(scaled, ((canvas - size) // 2, (canvas - size) // 2))
    return tile


teal = recolour(mark.copy())
fit(teal, 1024, 780, (255, 255, 255, 255)).convert('RGB').save(out / 'icon.png', optimize=True)
fit(teal, 1024, 640).save(out / 'android-icon-foreground.png', optimize=True)
fit(teal, 512, 480).save(out / 'splash-icon.png', optimize=True)
# The themed-icon silhouette is colourless, so the NaviCare one is reused as is.
shutil.copyfile(root / 'assets/android-icon-monochrome.png', out / 'android-icon-monochrome.png')
print('wrote', sorted(p.name for p in out.iterdir()))
