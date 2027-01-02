import os, random, sys
from PIL import Image, ImageFilter

SIDE = 192
random.seed(742)
seeds = Image.new('L', (SIDE, SIDE))
seeds.putdata([int(max(0, min(255, random.gauss(128, 62)))) for _ in range(SIDE * SIDE)])
wide = Image.new('L', (SIDE * 3, SIDE * 3))
for i in range(9):
    wide.paste(seeds, (i % 3 * SIDE, i // 3 * SIDE))
soft = wide.filter(ImageFilter.GaussianBlur(0.35)).crop((SIDE, SIDE, SIDE * 2, SIDE * 2))
alpha = soft.point(lambda v: int(max(0, min(4, (v - 104) / 16))) * 3)
tint = [Image.new('L', (SIDE, SIDE), v) for v in (230, 214, 190)]
path = os.path.join(sys.argv[1], 'wall.webp')
Image.merge('RGBA', (*tint, alpha)).save(path, 'WEBP', quality=10, alpha_quality=100, method=6)
print('wall', os.path.getsize(path))
