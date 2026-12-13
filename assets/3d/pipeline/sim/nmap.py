"""Detail normal map in pattern (UV) space: seams, twin-needle hems, rib neckband with coverstitch."""
import numpy as np
from scipy.spatial import cKDTree
from matplotlib.path import Path

SEWN = {'sideR', 'sideL', 'shR', 'shL', 'armR', 'armL', 'capF', 'capB', 'underF', 'underB'}
HEM = {'hem', 'shem'}
NECK = {'neck'}

def dense(poly, step=0.0003):
    poly = np.asarray(poly, float); seg = np.linalg.norm(np.diff(poly, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)]); t = np.arange(0, s[-1], step)
    return np.stack([np.interp(t, s, poly[:, 0]), np.interp(t, s, poly[:, 1])], 1), t

def edge_trees(order, E):
    out = {}
    for cls, names in (('sewn', SEWN), ('hem', HEM), ('neck', NECK)):
        P = []; T = []
        for n in order:
            if n in names:
                p, t = dense(E[n]); P.append(p); T.append(t)
        if P: out[cls] = (cKDTree(np.vstack(P)), np.concatenate(T))
    return out

def query(trees, cls, pts):
    if cls not in trees: return np.full(len(pts), 9.0), np.zeros(len(pts))
    tr, T = trees[cls]; d, i = tr.query(pts); return d, T[i]

def g(x, w): return np.exp(-(x / w) ** 2)
def sst(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def dash(t, L=0.003, duty=0.7): f = (t / L) % 1.0; return sst(0, 0.12, f) * sst(duty, duty - 0.12, f)

def height(trees, pts, rib_band=0.017):
    h = np.zeros(len(pts))
    d, t = query(trees, 'sewn', pts)
    h += -0.45 * g(d, 0.0009) + 0.16 * g(d - 0.0032, 0.0018)
    d, t = query(trees, 'hem', pts)
    for r in (0.014, 0.0205):
        h += -0.35 * g(d - r, 0.00045) * dash(t)
    h += 0.22 * sst(0.0245, 0.0225, d) - 0.25 * (1 - sst(0.0, 0.0025, d))
    d, t = query(trees, 'neck', pts)
    band = sst(rib_band, rib_band - 0.0012, d)
    h += band * (0.28 * np.cos(2 * np.pi * t / 0.0024)) + 0.25 * band - 0.3 * (1 - sst(0.0, 0.003, d))
    h += -0.45 * g(d - rib_band, 0.0007)
    for r in (rib_band + 0.004, rib_band + 0.0095):
        h += -0.3 * g(d - r, 0.00045) * dash(t)
    return h  # in mm

def make(meta, N=None, strength=1.0, texel=0.0007):
    ext = meta['ext']; N = N or int(2 ** np.ceil(np.log2(ext / texel)) if ext / texel > 1500 else 2048)
    N = min(N, 4096)
    H = np.zeros((N, N)); M = np.zeros((N, N), bool)
    px = ext / N
    for name, (order, E) in meta['outlines'].items():
        ox, oy = meta['offs'][name]
        bnd = np.vstack([E[n][:-1] for n in order]); path = Path(bnd)
        lo, hi = bnd.min(0) - 0.006, bnd.max(0) + 0.006
        i0, i1 = int((lo[0] + ox) / px), int((hi[0] + ox) / px) + 1
        j0, j1 = int((lo[1] + oy) / px), int((hi[1] + oy) / px) + 1
        I, J = np.meshgrid(np.arange(max(i0, 0), min(i1, N)), np.arange(max(j0, 0), min(j1, N)), indexing='xy')
        pts = np.stack([(I.ravel() + .5) * px - ox, (J.ravel() + .5) * px - oy], 1)
        inside = path.contains_points(pts, radius=0.004) | path.contains_points(pts, radius=-0.004)
        tr = edge_trees(order, E)
        hh = height(tr, pts)
        Hs = H[J.ravel(), I.ravel()]
        H[J.ravel()[inside], I.ravel()[inside]] = hh[inside]; M[J.ravel()[inside], I.ravel()[inside]] = True
    gy, gx = np.gradient(H, px * 1000)            # mm per mm
    n = np.stack([-gx * strength, -gy * strength, np.ones_like(H)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    img = ((n * 0.5 + 0.5) * 255).astype(np.uint8)
    img[~M] = (128, 128, 255)
    return img[::-1], N   # row 0 = top (v=1)

def vertex_dists(meta, FL):
    """per-vertex distances (in pattern space) to neck and hem edges."""
    dn = np.full(len(FL), 9.0); dh = np.full(len(FL), 9.0)
    for name, (order, E) in meta['outlines'].items():
        a = meta['off'][name]; b = a + meta['n'][name]; tr = edge_trees(order, E)
        p = FL[a:b, :2]
        dn[a:b] = query(tr, 'neck', p)[0]; dh[a:b] = query(tr, 'hem', p)[0]
    return dn, dh

if __name__ == '__main__':
    import sys; sys.path.insert(0, '.')
    from pattern import build
    from PIL import Image
    V, F, P, R, S, FL, M = build('regular')
    img, N = make(M); print(N); Image.fromarray(img).save('nm_test.png')
