# Draws the home screen's hero backdrop (img/home/heat.webp): orange to yellow glow, angled facets, comic dots and torn bands.
# python3 art/make_home_heat.py
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
W, H, S = 768, 1376, 2; w, h = W * S, H * S
y, x = np.mgrid[0:h, 0:w].astype(np.float32); x /= S; y /= S
def mix(a, b, t): return a + (b - a) * t[..., None]
c = lambda s: np.array([int(s[i:i + 2], 16) for i in (0, 2, 4)], np.float32)
r = np.hypot((x - 384) / 430, (y - 640) / 640)                      # glow behind the hero
im = mix(c('fff27a')[None, None], c('ffcf1f'), np.clip(r / .42, 0, 1) ** 1.2)
im = mix(im, c('ff9d12'), np.clip((r - .34) / .5, 0, 1) ** .9); im = mix(im, c('f26a0c'), np.clip((r - .8) / .75, 0, 1))
def poly(ps, blur=0):
    m = Image.new('L', (w, h), 0); ImageDraw.Draw(m).polygon([(a * S, b * S) for a, b in ps], fill=255)
    if blur: m = m.filter(ImageFilter.GaussianBlur(blur * S))
    return np.asarray(m, np.float32) / 255
rng = np.random.default_rng(7)
# big facets: soft light and dark planes, stronger away from the glow
F = [([(0, 180), (300, 70), (120, 520)], .10), ([(120, 520), (0, 180), (0, 760)], -.08), ([(300, 70), (560, 60), (430, 330)], .07), ([(560, 60), (768, 150), (640, 420)], -.09),
     ([(768, 150), (768, 620), (640, 420)], .11), ([(640, 420), (768, 620), (600, 800)], -.06), ([(0, 760), (120, 520), (190, 900)], .09), ([(0, 760), (190, 900), (0, 1130)], -.10),
     ([(768, 620), (768, 1080), (600, 800)], .08), ([(600, 800), (768, 1080), (520, 1200)], -.08), ([(190, 900), (0, 1130), (260, 1220)], .07), ([(430, 330), (300, 70), (120, 520)], -.04)]
fall = np.clip((r - .25) / .6, 0, 1)
for ps, k in F:
    m = poly(ps, .6) * fall * abs(k) * 1.5; im = mix(im, c('fff3a0') if k > 0 else c('c84a00'), m)
# light rays from behind the hero
a = np.arctan2(y - 640, x - 384); ray = np.clip(np.sin(a * 9 + .4) * 3, 0, 1) * np.clip(1 - np.abs(r - .5) / .7, 0, 1); im = mix(im, c('fff6b0'), ray * .13)
# comic dots, bigger towards the edges
p = 11.0; u = (x + y) / 1.41421 / p; v = (x - y) / 1.41421 / p; d = np.hypot(u - np.round(u), v - np.round(v)); size = .10 + .24 * np.clip((r - .35) / .9, 0, 1)
im = mix(im, c('d95400'), np.clip((size - d) * p * 1.2, 0, 1) * np.clip((r - .3) / .5, 0, 1) * .22)
# torn bands, top and bottom
def band(edge, inner, outer, lip):
    global im
    im = mix(im, c(lip), poly(inner)); im = mix(im, c(outer), poly(edge))
band([(0, 0), (768, 0), (768, 34), (150, 82), (112, 112), (128, 84), (0, 94)], [(0, 0), (768, 0), (768, 50), (142, 100), (92, 138), (110, 104), (0, 114)], 'ee7408', 'c94a05')
band([(0, 1376), (768, 1376), (768, 1196), (668, 1206), (690, 1172), (0, 1236)], [(0, 1376), (768, 1376), (768, 1176), (694, 1183), (714, 1150), (0, 1214)], 'ea560a', 'bd3f04')
im += rng.normal(0, 1.2, im.shape[:2])[..., None]
Image.fromarray(np.clip(im, 0, 255).astype(np.uint8)).resize((W, H), Image.LANCZOS).save('img/home/heat.webp', quality=88, method=6)
