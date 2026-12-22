# Análisis de las tablas de M-Film (referencia en D:/ref): formato, 17^3 frente a 33^3, trilineal frente a tetraédrica, dominante de grises.
import sys, glob, os, zlib, numpy as np
REF = sys.argv[1]
def load(p):
    d = open(p, 'rb').read(); assert d[:4] == b'FOL1' and len(d) == 8 + 33**3 * 3
    return np.frombuffer(d[8:], np.uint8).reshape(33, 33, 33, 3)  # [b][g][r][canal]
def tri(L, pos):  # pos (N,3) en celdas [r,g,b] -> (N,3) 0..255
    n = L.shape[0]; p = np.clip(pos, 0, n - 1 - 1e-6); i = p.astype(int); f = p - i
    out = 0
    for dr in (0, 1):
        for dg in (0, 1):
            for db in (0, 1):
                w = (f[:, 0] if dr else 1 - f[:, 0]) * (f[:, 1] if dg else 1 - f[:, 1]) * (f[:, 2] if db else 1 - f[:, 2])
                out = out + w[:, None] * L[i[:, 2] + db, i[:, 1] + dg, i[:, 0] + dr].astype(float)
    return out
def tet(L, pos):
    n = L.shape[0]; p = np.clip(pos, 0, n - 1 - 1e-6); i = p.astype(int); f = p - i
    out = np.zeros((len(p), 3))
    for k in range(len(p)):
        r, g, b = f[k]; ir, ig, ib = i[k]
        c = lambda dr, dg, db: L[ib + db, ig + dg, ir + dr].astype(float)
        if r >= g:
            if g >= b: v = (1-r)*c(0,0,0) + (r-g)*c(1,0,0) + (g-b)*c(1,1,0) + b*c(1,1,1)
            elif r >= b: v = (1-r)*c(0,0,0) + (r-b)*c(1,0,0) + (b-g)*c(1,0,1) + g*c(1,1,1)
            else: v = (1-b)*c(0,0,0) + (b-r)*c(0,0,1) + (r-g)*c(1,0,1) + g*c(1,1,1)
        else:
            if b >= g: v = (1-b)*c(0,0,0) + (b-g)*c(0,0,1) + (g-r)*c(0,1,1) + r*c(1,1,1)
            elif b >= r: v = (1-g)*c(0,0,0) + (g-b)*c(0,1,0) + (b-r)*c(0,1,1) + r*c(1,1,1)
            else: v = (1-g)*c(0,0,0) + (g-r)*c(0,1,0) + (r-b)*c(1,1,0) + b*c(1,1,1)
        out[k] = v
    return out
rng = np.random.default_rng(1)
pts = rng.uniform(0, 32, (4000, 3))
files = sorted(glob.glob(os.path.join(REF, 'app/assets/looks/*.lut')))
tot_raw = tot_gz = 0; worst17 = 0; mean17 = []; mtt = []; wtt = 0
for f in files:
    L = load(f); raw = open(f, 'rb').read(); tot_raw += len(raw); tot_gz += len(zlib.compress(raw, 9))
    L17 = L[::2, ::2, ::2]
    a = tri(L, pts); b = tri(L17, pts / 2); e = np.abs(a - b)
    mean17.append(e.mean()); worst17 = max(worst17, e.max())
    t = np.abs(tet(L, pts[:600]) - a[:600]); mtt.append(t.mean()); wtt = max(wtt, t.max())
print('tablas', len(files), '| bytes crudos', tot_raw, '| zlib-9', tot_gz, '| por tabla', tot_raw // len(files), tot_gz // len(files))
print('17^3 vs 33^3: error medio (0-255) %.3f | medio máx entre tablas %.3f | peor punto %.1f' % (np.mean(mean17), np.max(mean17), worst17))
print('trilineal vs tetraédrica en 33^3: error medio %.3f | peor tabla %.3f | peor punto %.1f' % (np.mean(mtt), np.max(mtt), wtt))
