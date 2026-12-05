"""Navi Safety brand art from the owner's logo (navi safety (1).png: red heart-and-hand mark with an orange sun, navy and
green wordmark on white). Cuts the mark out with a real alpha matte (un-blend from white, not a threshold) and writes the
launcher, adaptive, themed, splash and notification icons into assets/safety/ plus the in-app mark and lockup in assets/brand/.
Usage: python3 scripts/generate-safety-assets.py "/path/to/navi safety (1).png"
"""
import sys
from PIL import Image

src = Image.open(sys.argv[1]).convert('RGB')

BRAND = {'red': (196, 0, 36), 'orange': (252, 164, 32), 'navy': (16, 40, 76), 'green': (76, 168, 72)}

def matte(img, colors):
    """White -> transparent. Every pixel is a blend of one brand colour and white, so pick the colour that explains it best
    and take alpha from that blend. (A plain distance-from-white matte would make the orange sun slightly see-through.)"""
    px = img.load()
    out = Image.new('RGBA', img.size)
    o = out.load()
    for y in range(img.height):
        for x in range(img.width):
            p = px[x, y]
            if min(p) > 250:
                o[x, y] = (0, 0, 0, 0)
                continue
            best = None
            for name in colors:
                C = BRAND[name]
                # alpha from the channel where the colour is furthest from white
                k = max(range(3), key=lambda i: 255 - C[i])
                a = max(0.0, min(1.0, (255 - p[k]) / (255 - C[k])))
                err = sum((a * C[i] + (1 - a) * 255 - p[i]) ** 2 for i in range(3))
                if best is None or err < best[0]:
                    best = (err, C, a)
            _, C, a = best
            o[x, y] = (C[0], C[1], C[2], round(a * 255))
    return out

def bbox_pad(img, pad):
    box = img.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox()
    c = img.crop(box)
    w, h = c.size
    s = max(w, h) + 2 * pad
    sq = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    sq.alpha_composite(c, ((s - w) // 2, (s - h) // 2))
    return sq

mark = matte(src.crop((430, 0, 1070, 660)), ['red', 'orange'])          # heart, hand and sun
lock = matte(src.crop((60, 0, 1440, 960)), ['red', 'orange', 'navy', 'green'])           # mark + wordmark (navy and green text, for light surfaces)
mark_sq = bbox_pad(mark, 12)

def place(img, size, content, bg=None):
    base = Image.new('RGBA', (size, size), bg or (0, 0, 0, 0))
    m = img.resize((int(size * content), int(size * content)), Image.LANCZOS)
    base.alpha_composite(m, ((size - m.width) // 2, (size - m.height) // 2))
    return base

def silhouette(img):
    a = img.getchannel('A')
    w = Image.merge('RGBA', (Image.new('L', img.size, 255),) * 3 + (a,))
    return w

d = 'assets/safety/'
place(mark_sq, 1024, 0.74, (255, 255, 255, 255)).convert('RGB').save(d + 'icon.png')
place(mark_sq, 1024, 0.56).save(d + 'android-icon-foreground.png')      # Android crops to a safe circle: keep the mark inside it
place(silhouette(mark_sq), 1024, 0.56).save(d + 'android-icon-monochrome.png')
place(mark_sq, 512, 1.0).save(d + 'splash-icon.png')
place(silhouette(mark_sq), 96, 0.9).save(d + 'notification-icon.png')
mark_sq.resize((256, 256), Image.LANCZOS).save('assets/brand/navisafety-mark.png')
lock.resize((690, 480), Image.LANCZOS).save('assets/brand/navisafety-lockup.png')
print('ok')
