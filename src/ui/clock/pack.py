import sys, os
from PIL import Image, ImageFilter, ImageEnhance, ImageDraw, ImageChops
src, out = sys.argv[1:3]
os.makedirs(out, exist_ok=True)
def load(n):
    return Image.open(os.path.join(src, n + '.png')).convert('RGBA')
def lift(im, k, warm=0.0):
    r, g, b, a = im.split()
    f = lambda m: (lambda v: int(min(255, 255 * (1 - (1 - min(1, v / 255 * m)) ** 1.0))))
    return Image.merge('RGBA', (r.point(f(k * (1 + warm))), g.point(f(k)), b.point(f(k * (1 - warm))), a))
total = 0
def save(im, n, q, size=None):
    global total
    if size:
        im = im.resize(size, Image.LANCZOS)
    p = os.path.join(out, n + '.webp')
    im.save(p, 'WEBP', quality=q, alpha_quality=90, method=6, exact=False)
    total += os.path.getsize(p)
    print(n, im.size, os.path.getsize(p))
face = lift(load('face'), 1.10, 0.012)
save(face, 'face', 82)
save(lift(load('ring'), 1.06), 'ring', 80)
save(lift(load('wheel'), 1.08), 'wheel', 82)
save(lift(load('cock'), 1.08), 'cock', 84)
save(load('cap'), 'cap', 86)
for n, blur in (('hour', 7), ('minute', 10)):
    im = load(n)
    save(im, n, 88)
    a = im.getchannel('A')
    pad = Image.new('L', im.size, 0)
    pad.paste(a)
    a = pad.filter(ImageFilter.GaussianBlur(blur))
    shade = Image.merge('RGBA', (*(Image.new('L', im.size, v) for v in (28, 17, 8)), a.point(lambda v: int(v * 0.62))))
    save(shade, n + '-cast', 60, (im.size[0] // 3, im.size[1] // 3))
print('total', total)
