# Extrae DATOS (no código) del proyecto de referencia M-Film for Sony: catálogo, parámetros por película y tablas de color.
# Uso: python scripts/py/build_films.py D:/ref/mfilm-sony-film-simulation
# Genera: src/data/mfilm.ts, public/luts/<clave>.lutz (33^3 RGB sin cabecera, gzip) y copia los avisos de licencia.
import sys, re, os, gzip, shutil, json
REF = sys.argv[1]
J = os.path.join(REF, 'app/src/app/mfilm/sony')
cat = open(os.path.join(J, 'roll/FilmCatalog.java'), encoding='utf8').read()
look = open(os.path.join(J, 'dark/FilmLook.java'), encoding='utf8').read()
tables = open(os.path.join(REF, 'app/assets/looks/TABLES.txt'), encoding='utf8').read()

films = []
for m in re.finditer(r'new Film\("([^"]+)", "([^"]+)", "([^"]+)", (\d+), "([^"]+)", (\d), 0xFF([0-9A-F]{6}), "([^"]*)"\)', cat):
    k, brand, name, iso, proc, grp, acc, desc = m.groups()
    films.append(dict(key=k, brand=brand, name=name, iso=int(iso), proc=proc, group=int(grp), accent='#' + acc.lower(), en=desc))
looks = {}
for m in re.finditer(r'new FilmLook\("([^"]+)", (true|false), ([-\d.]+)f, ([\d.]+)f, ([\d.]+)f, ([\d.]+)f, ([\d.]+)f, ([\d.]+)f, ([\d.]+)f, ([\d.]+)f, (true|false)\)', look):
    k, slide, ev, hal, thr, hr, hg, hb, gr, gs, mono = m.groups()
    looks[k] = dict(slide=slide == 'true', ev=float(ev), hal=float(hal), thr=float(thr), halc=[float(hr), float(hg), float(hb)], grain=float(gr), gsize=float(gs), mono=mono == 'true')
src = {}
for line in tables.splitlines():
    p = line.split()
    if len(p) >= 3 and p[0].upper().startswith('LOOK'):
        src[p[1]] = p[2]
assert len(films) == 79 and len(looks) == 79 and len(src) == 79, (len(films), len(looks), len(src))

# Carrete sólo usa las películas equivalentes a sus 7 originales (el resto del catálogo de M-Film no se incluye)
KEEP = ['gold200', 'portra160', 'ultramax400', 'superia800', 'cinestill800t', 'trix400', 'delta3200']
films = [f for f in films if f['key'] in KEEP]
assert len(films) == len(KEEP)
os.makedirs('public/luts', exist_ok=True)
for f in films:
    raw = open(os.path.join(REF, 'app/assets/looks', f['key'] + '.lut'), 'rb').read()
    assert raw[:4] == b'FOL1' and len(raw) == 8 + 33 ** 3 * 3
    with open(os.path.join('public/luts', f['key'] + '.lutz'), 'wb') as o:  # mtime=0: salida reproducible
        o.write(gzip.compress(raw[8:], 9, mtime=0))
for n in ('SPEKTRAFILM_LICENSE.txt', 'SPEKTRAFILM_CHANGELOG.txt', 'TABLES.txt'):
    shutil.copy(os.path.join(REF, 'app/assets/looks', n), os.path.join('public/luts', n))

rows = []
for f in films:
    l = looks[f['key']]
    rows.append(dict(f, **{'from': src[f['key']]}, look=l))
os.makedirs('src/data', exist_ok=True)
with open('src/data/mfilm.ts', 'w', encoding='utf8') as o:
    o.write('// GENERADO por scripts/py/build_films.py a partir de M-Film for Sony (datos de catálogo y parámetros). No editar a mano.\n')
    o.write('// Las tablas de color van en public/luts/ (CC BY-SA 4.0, adaptadas para Carrete: ver Créditos).\n')
    o.write('export interface MFilmRow { key: string; brand: string; name: string; iso: number; proc: string; group: number; accent: string; en: string; from: string;\n')
    o.write('  look: { slide: boolean; ev: number; hal: number; thr: number; halc: [number, number, number]; grain: number; gsize: number; mono: boolean } }\n')
    o.write('export const MFILM: MFilmRow[] = ' + json.dumps(rows, ensure_ascii=False, separators=(',', ':')).replace('},{"key"', '},\n{"key"') + ';\n')
print(len(rows), 'películas;', sum(os.path.getsize('public/luts/' + f['key'] + '.lutz') for f in films), 'bytes de tablas gzip')
