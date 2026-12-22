"""Prepara el arte de los carretes y los iconos a partir de los originales (fuera de dist).
Uso: python scripts/art.py
- Normaliza cada imagen por la altura del conjunto carrete+caja (bbox del alfa sólido, no del lienzo),
  alineando todas en la misma línea de base, en un lienzo común. Alfa real conservado (WebP con alfa).
- Icono de la app: WebApp.jpeg -> icon-192/512 y apple-touch-icon.
"""
from PIL import Image
import numpy as np, os, sys

SRC = 'fotos carretes'
OUT = 'public/films'
ALIAS = {'gold-200': ['gold-200', 'gols-200']}  # el original de Gemini se guardó con un typo
NAMES = ['gold-200', 'portra-160', 'ultra-400', 'color-800', '800t', 'tx-400', 'd3200', 'caducado-200']
SOLID_H, CANVAS_H, BASE_MARGIN, SIDE = 590, 640, 28, 28

def find(n):
    for c in ALIAS.get(n, [n]):
        p = f'{SRC}/{c}.png'
        if os.path.exists(p): return p
    return None

def solid_bbox(im):
    a = np.array(im)[..., 3]
    ys, xs = np.where(a >= 200)
    return xs.min(), ys.min(), xs.max() + 1, ys.max() + 1

def main():
    os.makedirs(OUT, exist_ok=True)
    loaded = {}
    for n in NAMES:
        p = find(n)
        if not p: print('FALTA', n); continue
        im = Image.open(p).convert('RGBA'); loaded[n] = (im, solid_bbox(im))
    max_ratio = max((b[2] - b[0]) / (b[3] - b[1]) for _, b in loaded.values())
    cw = int(round((max_ratio * SOLID_H + 2 * SIDE) / 2)) * 2
    total = 0
    for n, (im, (x0, y0, x1, y1)) in loaded.items():
        s = SOLID_H / (y1 - y0)
        r = im.convert('RGBa').resize((round(im.width * s), round(im.height * s)), Image.LANCZOS).convert('RGBA')
        cx, sy1 = (x0 + x1) / 2 * s, y1 * s
        canvas = Image.new('RGBA', (cw, CANVAS_H), (0, 0, 0, 0))
        ox, oy = round(cw / 2 - cx), round(CANVAS_H - BASE_MARGIN - sy1)
        # pegado con recorte manual (el origen puede caer fuera del lienzo)
        sx0, sy0 = max(0, -ox), max(0, -oy)
        piece = r.crop((sx0, sy0, min(r.width, cw - ox), min(r.height, CANVAS_H - oy)))
        canvas.alpha_composite(piece, (max(0, ox), max(0, oy)))
        a = np.array(canvas); a[a[..., 3] < 6] = 0; canvas = Image.fromarray(a)  # sombra casi invisible fuera
        f = f'{OUT}/{n}.webp'
        canvas.save(f, 'WEBP', quality=80, alpha_quality=85, method=6)
        kb = os.path.getsize(f) / 1024; total += kb
        print(f'{n}: {cw}x{CANVAS_H} {kb:.0f} KB')
    print(f'total {total:.0f} KB')
    # iconos de la app
    ic = Image.open(f'{SRC}/WebApp.jpeg').convert('RGB')
    for name, px in [('icon-192.png', 192), ('icon-512.png', 512), ('apple-touch-icon.png', 180)]:
        ic.resize((px, px), Image.LANCZOS).save(f'public/{name}', optimize=True)
        print(name, os.path.getsize(f'public/{name}') // 1024, 'KB')

main()
