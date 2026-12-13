"""Generalised detail normal map for pattern2 garments: per-panel edge classes, full-rib panels,
placket and kangaroo-pocket details. Heights in mm."""
import numpy as np
from scipy.spatial import cKDTree
from matplotlib.path import Path
from nmap import dense, g, sst, dash

DEFAULT = {'sideR': 'sewn', 'sideL': 'sewn', 'shR': 'sewn', 'shL': 'sewn', 'armR': 'sewn', 'armL': 'sewn',
           'capF': 'sewn', 'capB': 'sewn', 'underF': 'sewn', 'underB': 'sewn', 'hem': 'hem', 'shem': 'hem', 'neck': 'neck'}
RIBP = 0.0024

def classes_for(meta, name, order):
    c = meta.get('classes', {}).get(name, {})
    return {e: c.get(e, DEFAULT.get(e, 'edge')) for e in order}

def trees(order, E, cl):
    out = {}
    for k in set(cl.values()):
        P = []; T = []
        for n in order:
            if cl[n] == k: p, t = dense(E[n]); P.append(p); T.append(t)
        out[k] = (cKDTree(np.vstack(P)), np.concatenate(T))
    return out

def q(tr, k, pts):
    if k not in tr: return np.full(len(pts), 9.0), np.zeros(len(pts))
    t, T = tr[k]; d, i = t.query(pts); return d, T[i]

def rib_band(d, t, w):
    band = sst(w, w - 0.0012, d)
    h = band * (0.28 * np.cos(2 * np.pi * t / RIBP)) + 0.25 * band - 0.3 * (1 - sst(0, 0.003, d))
    h += -0.45 * g(d - w, 0.0007)
    for r in (w + 0.004, w + 0.0095): h += -0.3 * g(d - r, 0.00045) * dash(t)
    return h

def seg_dist(pts, poly):
    p, t = dense(poly); tr = cKDTree(p); d, i = tr.query(pts); return d, t[i]

def height(tr, pts, full_rib, details):
    h = np.zeros(len(pts))
    d, t = q(tr, 'sewn', pts); h += -0.45 * g(d, 0.0009) + 0.16 * g(d - 0.0032, 0.0018)
    d, t = q(tr, 'hem', pts)
    for r in (0.014, 0.0205): h += -0.35 * g(d - r, 0.00045) * dash(t)
    h += 0.22 * sst(0.0245, 0.0225, d) - 0.25 * (1 - sst(0.0, 0.0025, d))
    d, t = q(tr, 'neck', pts); h += np.where(d < 1, rib_band(d, t, 0.017), 0)
    d, t = q(tr, 'band', pts); h += np.where(d < 1, rib_band(d, t, 0.024), 0)
    d, t = q(tr, 'edge', pts); h += -0.3 * (1 - sst(0.0, 0.0025, d))
    if full_rib: h += 0.28 * np.cos(2 * np.pi * pts[:, 0] / RIBP) + 0.2
    for kind, prm in details:
        if kind == 'placket':
            x0, x1, y0, y1 = prm
            out = np.array([[x0, y1], [x0, y0], [x1, y0], [x1, y1]])
            d, t = seg_dist(pts, out)
            ins = (pts[:, 0] > x0) & (pts[:, 0] < x1) & (pts[:, 1] > y0)
            h += 0.35 * ins * sst(0.0, 0.0015, d) - 0.4 * g(d, 0.0008) - 0.3 * g(d - 0.002, 0.00045) * dash(t) * ins
            dc = np.abs(pts[:, 0]) + np.where(pts[:, 1] > y0 + 0.012, 0, 1)
            h += -0.6 * g(dc, 0.0007)
            # box stitch at placket bottom
            bx = np.array([[x0 + 0.003, y0 + 0.003], [x1 - 0.003, y0 + 0.003], [x0 + 0.003, y0 + 0.012], [x1 - 0.003, y0 + 0.012]])
            d2, t2 = seg_dist(pts, bx); h += -0.3 * g(d2, 0.00045) * dash(t2) * ins
        if kind == 'pocket':
            y0, y1, hwb, hwt, yo = prm
            sewnL = [np.array([[-hwb, yo], [-hwb, y0], [hwb, y0], [hwb, yo]]), np.array([[-hwt, y1], [hwt, y1]])]
            opens = [np.array([[hwt, y1], [hwb, yo]]), np.array([[-hwt, y1], [-hwb, yo]])]
            poly = np.array([[-hwb, y0], [hwb, y0], [hwb, yo], [hwt, y1], [-hwt, y1], [-hwb, yo]])
            ins = Path(poly).contains_points(pts)
            ds = np.min([seg_dist(pts, s)[0] for s in sewnL], 0); dts = seg_dist(pts, sewnL[0])[1]
            do, to = zip(*[seg_dist(pts, o) for o in opens]); k = np.argmin(do, 0); do = np.min(do, 0); to = np.choose(k, to)
            dd = np.minimum(ds, do)
            h += ins * (0.6 * sst(0.0, 0.004, dd)) - 0.45 * g(ds, 0.0009) + 0.35 * g(do, 0.0012) * ins
            h += -0.3 * g(ds - 0.0025, 0.00045) * dash(dts) * ins
            h += -0.3 * g(do - 0.012, 0.00045) * dash(to) * ins
    return h

def make(meta, strength=1.0, texel=0.0007):
    ext = meta['ext']; N = min(4096, int(2 ** np.ceil(np.log2(ext / texel))))
    H = np.zeros((N, N)); M = np.zeros((N, N), bool); px = ext / N
    for name, (order, E) in meta['outlines'].items():
        ox, oy = meta['offs'][name]
        bnd = np.vstack([E[n][:-1] for n in order]); path = Path(bnd)
        lo, hi = bnd.min(0) - 0.006, bnd.max(0) + 0.006
        i0, i1 = int((lo[0] + ox) / px), int((hi[0] + ox) / px) + 1
        j0, j1 = int((lo[1] + oy) / px), int((hi[1] + oy) / px) + 1
        I, J = np.meshgrid(np.arange(max(i0, 0), min(i1, N)), np.arange(max(j0, 0), min(j1, N)), indexing='xy')
        pts = np.stack([(I.ravel() + .5) * px - ox, (J.ravel() + .5) * px - oy], 1)
        inside = path.contains_points(pts, radius=0.004) | path.contains_points(pts, radius=-0.004)
        cl = classes_for(meta, name, order); tr = trees(order, E, cl)
        det = [(k, p) for k, pn, p in meta.get('details', []) if pn == name]
        hh = height(tr, pts, name in meta.get('ribfull', ()), det)
        H[J.ravel()[inside], I.ravel()[inside]] = hh[inside]; M[J.ravel()[inside], I.ravel()[inside]] = True
    gy, gx = np.gradient(H, px * 1000)
    n = np.stack([-gx * strength, -gy * strength, np.ones_like(H)], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    img = ((n * 0.5 + 0.5) * 255).astype(np.uint8); img[~M] = (128, 128, 255)
    return img[::-1], N, M[::-1]

def rib_mask(meta, FL):
    r = np.zeros(len(FL), np.float32)
    for name, (order, E) in meta['outlines'].items():
        if name not in meta['off']: continue
        a = meta['off'][name]; b = a + meta['n'][name]
        if name in meta.get('ribfull', ()): r[a:b] = 1; continue
        cl = classes_for(meta, name, order); tr = trees(order, E, cl); p = FL[a:b, :2]
        r[a:b] = np.maximum(q(tr, 'neck', p)[0] < 0.0175, q(tr, 'band', p)[0] < 0.025)
    return r

if __name__ == '__main__':
    import sys
    from pattern2 import build
    from PIL import Image
    V, F, P, R, S, FL, M, RS = build(sys.argv[1])
    img, N, mask = make(M); print(N, mask[0, -1], mask[2, -3]); Image.fromarray(img).save(f'nm2_{sys.argv[1]}.png')
