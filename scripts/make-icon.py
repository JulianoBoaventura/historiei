"""Gera os ícones do HISTORIEI (resources/icon.png, build/icon.png, build/icon.ico). Requer Pillow."""
import glob
import os
from PIL import Image, ImageDraw, ImageFont

S = 1024
root = os.path.join(os.path.dirname(__file__), '..')
img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
grad = Image.new('RGBA', (S, S))
gp = grad.load()
for y in range(S):
    for x in range(S):
        t = (x + y) / (2 * S)
        gp[x, y] = (int(139 * (1 - t) + 59 * t), int(92 * (1 - t) + 130 * t), 246, 255)
mask = Image.new('L', (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle([40, 40, S - 40, S - 40], radius=220, fill=255)
img.paste(grad, (0, 0), mask)
d = ImageDraw.Draw(img)
cands = glob.glob('/usr/share/fonts/**/DejaVuSans-Bold.ttf', recursive=True) + glob.glob('/usr/share/fonts/**/*Bold*.ttf', recursive=True)
font = ImageFont.truetype(cands[0], 600)
b = d.textbbox((0, 0), 'H', font=font)
w, h = b[2] - b[0], b[3] - b[1]
d.text(((S - w) / 2 - b[0] - 40, (S - h) / 2 - b[1] - 10), 'H', font=font, fill=(255, 255, 255, 255))
d.polygon([(760, 690), (760, 860), (905, 775)], fill=(255, 212, 0, 255))
os.makedirs(os.path.join(root, 'build'), exist_ok=True)
img.save(os.path.join(root, 'resources', 'icon.png'))
img.resize((512, 512), Image.LANCZOS).save(os.path.join(root, 'build', 'icon.png'))
img.save(os.path.join(root, 'build', 'icon.ico'), sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)])
print('ícones gerados')
