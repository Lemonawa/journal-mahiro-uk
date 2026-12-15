"""Makes the site's icons from design/logo.png.

    python3 scripts/icons.py

The site's own picture is round: the favicons, the manifest's "any" icons
and the in-app logos (pwa-192x192.png, logo.png, and the small one the link
preview cards carry, scripts/og/pictures) are the picture cut to a circle
whose edge both cat ear tips sit right on, with see-through corners.
The apple-touch icon and Android's maskable one are the same framing as a
full square, since iOS and Android cut them to their own shape."""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SRC = Image.open(ROOT / 'design/logo.png').convert('RGB')
OUT = ROOT / 'public'


def fit():
    """The circle whose edge both ear tips touch: the ears' outline is the
    darkest ink in the top of the picture; for a centre row, the column
    where the farthest ink on the left and on the right is equally far,
    and that distance is the radius."""
    a = np.asarray(SRC).astype(int)
    W, H = SRC.size
    ys, xs = np.nonzero(a[: H * 2 // 5].sum(2) < 250)
    left = xs < W // 2
    cy = round(H * 0.47)  # low enough to keep the chin and a little collar
    best = None
    for cx in range(W * 2 // 5, W * 3 // 5):
        dl = np.hypot(xs[left] - cx, ys[left] - cy).max()
        dr = np.hypot(xs[~left] - cx, ys[~left] - cy).max()
        if best is None or abs(dl - dr) < best[0]:
            best = (abs(dl - dr), cx, max(dl, dr))
    return best[1], cy, round(best[2]) + 2


CX, CY, R = fit()
# The circle reaches a little past the picture's top: mirror the
# background out there instead of leaving it black.
PAD = 160
big = Image.fromarray(np.pad(np.asarray(SRC), ((PAD, PAD), (PAD, PAD), (0, 0)), mode='reflect'))
whole = big.crop((CX + PAD - R, CY + PAD - R, CX + PAD + R, CY + PAD + R))


def circle(img, size):
    """The square at `size`, cut to the circle inside it, see-through outside."""
    big = size * 4
    mask = Image.new('L', (big, big), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, big - 1, big - 1), fill=255)
    out = img.resize((size, size), Image.LANCZOS).convert('RGBA')
    out.putalpha(mask.resize((size, size), Image.LANCZOS))
    return out


circle(whole, 64).save(OUT / 'favicon.png', optimize=True)
circle(whole, 32).save(OUT / 'favicon-32.png', optimize=True)
# The same cut as one .ico, for whatever asks for /favicon.ico by name
# without reading the page (some crawlers and chat apps): 16 to 64 pixels,
# each drawn from the picture itself.
ICO = [64, 48, 32, 16]
circle(whole, ICO[0]).save(OUT / 'favicon.ico', format='ICO', sizes=[(s, s) for s in ICO], append_images=[circle(whole, s) for s in ICO[1:]])
# The picture's background is a pencil texture, so these stay full colour:
# cut to 256 colours it bands.
circle(whole, 192).save(OUT / 'icon-192.png', optimize=True)
circle(whole, 512).save(OUT / 'app-icon-512.png', optimize=True)
circle(whole, 192).save(OUT / 'pwa-192x192.png', optimize=True)
circle(whole, 256).save(OUT / 'logo.png', optimize=True)
whole.resize((180, 180), Image.LANCZOS).save(OUT / 'apple-touch-icon.png', optimize=True)
# Android's icon is the same square as iOS's (she wanted the two alike):
# cut to a circle it is exactly the round picture, ears on the edge.
whole.resize((512, 512), Image.LANCZOS).save(OUT / 'app-icon-512-maskable.png', optimize=True)
# The logo at the foot of a link preview card (scripts/og), at the 40 pixels
# it is drawn there. The cards' renderer scales a picture down without
# smoothing it first: from the 256-pixel logo it came out speckled.
circle(whole, 40).save(ROOT / 'scripts/og/pictures/logo.png', optimize=True)
print('icons written', CX, CY, R)
