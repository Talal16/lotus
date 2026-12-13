"""Flat sewing pattern -> triangulated panels wrapped around the mannequin, with sewing pairs.
Produces a dict usable by drape.py.  Units metres, z-up, front -y."""
import numpy as np
from scipy.spatial import Delaunay
from matplotlib.path import Path

H = 0.011  # target edge length

def bez(p0, p1, p2, p3, n=200):
    t = np.linspace(0, 1, n)[:, None]
    return (1-t)**3*p0 + 3*(1-t)**2*t*p1 + 3*(1-t)*t**2*p2 + t**3*p3

def resample(poly, n):
    poly = np.asarray(poly, float); seg = np.linalg.norm(np.diff(poly, axis=0), axis=1)
    s = np.concatenate([[0], np.cumsum(seg)]); t = np.linspace(0, s[-1], n)
    return np.stack([np.interp(t, s, poly[:, k]) for k in range(2)], 1)

def length(poly): return float(np.linalg.norm(np.diff(np.asarray(poly), axis=0), axis=1).sum())

def tee_spec(fit='regular'):
    S = dict(W=0.275, L=0.70, arm=0.235, sh=0.045, nw=0.085, fd=0.095, bd=0.022, shw=0.145,
             bic=0.205, cap=0.072, sl=0.15, hemw=0.18, longs=False)
    if fit == 'oversize': S.update(W=0.33, L=0.74, arm=0.27, sh=0.035, shw=0.21, bic=0.235, cap=0.06, sl=0.22, hemw=0.215)
    if fit == 'slim': S.update(W=0.25, L=0.70, arm=0.225, bic=0.185, sl=0.13, hemw=0.165)
    if fit == 'crop': S.update(L=0.50)
    if fit == 'longsleeve': S.update(sl=0.60, hemw=0.105, longs=True)
    return S

def body_outline(S, neckdrop):
    """half-closed outline pieces of a body panel in (u,v); v=0 hem, v=L high point shoulder."""
    W, L = S['W'], S['L']; spx = S['nw'] + S['shw']; spy = L - S['sh']
    ua = L - S['arm']
    E = {}
    E['hem'] = np.array([[-W, 0], [W, 0]])
    E['sideR'] = np.array([[W, 0], [W, ua]])
    E['armR'] = bez(np.array([W, ua]), np.array([W - 0.035, ua + 0.01]), np.array([spx - 0.02, ua + 0.08]), np.array([spx, spy]))
    E['shR'] = np.array([[spx, spy], [S['nw'], L]])
    nk = np.linspace(0, np.pi, 120)
    E['neck'] = np.stack([S['nw'] * np.cos(nk), L - neckdrop * np.sin(nk)], 1)          # R -> L across front
    E['shL'] = E['shR'][::-1] * [-1, 1]
    E['armL'] = E['armR'][::-1] * [-1, 1]
    E['sideL'] = E['sideR'][::-1] * [-1, 1]
    return ['hem', 'sideR', 'armR', 'shR', 'neck', 'shL', 'armL', 'sideL'], E

def sleeve_outline(S, armlen_f, armlen_b):
    b, c, sl, hw = S['bic'], S['cap'], S['sl'], S['hemw']
    E = {}
    # s>0 = front half. cap from front underarm (b,0) up to top (0,c) then back underarm (-b,0)
    E['capF'] = bez(np.array([b, 0]), np.array([b * 0.55, 0.0]), np.array([b * 0.45, c]), np.array([0, c]))
    E['capB'] = bez(np.array([0, c]), np.array([-b * 0.45, c]), np.array([-b * 0.6, 0.0]), np.array([-b, 0]))
    E['underB'] = np.array([[-b, 0], [-hw, -sl]])
    E['shem'] = np.array([[-hw, -sl], [hw, -sl]])
    E['underF'] = np.array([[hw, -sl], [b, 0]])
    # scale cap width so cap halves ~ match armholes (+4% ease)
    return ['capF', 'capB', 'underB', 'shem', 'underF'], E

def mesh_panel(order, E, counts):
    """counts[name] = number of points on that edge (incl. both ends)."""
    bnd = []; edge_idx = {}
    for name in order:
        pts = resample(E[name], counts[name])
        start = len(bnd)
        ids = list(range(start, start + len(pts) - 1))  # drop last (it is next edge's first)
        bnd.extend(pts[:-1]); edge_idx[name] = ids
    nb = len(bnd)
    for name in order:  # close: last point of each edge = first of next
        edge_idx[name] = edge_idx[name] + [(edge_idx[name][-1] + 1) % nb]
    bnd = np.array(bnd); path = Path(bnd)
    lo, hi = bnd.min(0), bnd.max(0)
    gx = np.arange(lo[0], hi[0], H); gy = np.arange(lo[1], hi[1], H * 0.866)
    pts = [];
    for j, y in enumerate(gy):
        for x in gx: pts.append([x + (H / 2 if j % 2 else 0), y])
    pts = np.array(pts); ins = path.contains_points(pts)
    pts = pts[ins]
    # keep away from boundary
    from scipy.spatial import cKDTree
    dd, _ = cKDTree(bnd).query(pts); pts = pts[dd > 0.6 * H]
    allp = np.vstack([bnd, pts]); tri = Delaunay(allp).simplices
    cen = allp[tri].mean(1); tri = tri[path.contains_points(cen)]
    # drop slivers along concave boundary
    a = allp[tri]; e1, e2 = a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]; area = 0.5 * np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0])
    tri = tri[area > 1e-7]
    return allp, tri, edge_idx

def build(fit='regular', arm_deg=50, hem_z=None):
    S = tee_spec(fit)
    if hem_z is None: hem_z = 1.52 - S['L']
    of, Ef = body_outline(S, S['fd']); ob, Eb = body_outline(S, S['bd'])
    osl, Es = sleeve_outline(S, length(Ef['armR']), length(Eb['armR']))
    # match cap halves to armhole lengths (sleeve eases into armhole)
    k = (length(Ef['armR']) + length(Eb['armR'])) * 1.0 / (length(Es['capF']) + length(Es['capB']))
    osl, Es = sleeve_outline(dict(S, bic=S['bic'] * k, cap=S['cap'] * k), 0, 0)
    n = lambda *e: max(3, int(round(np.mean([length(x) for x in e]) / H)) + 1)
    cf = {'hem': n(Ef['hem']), 'sideR': n(Ef['sideR']), 'armR': n(Ef['armR'], Es['capF']), 'shR': n(Ef['shR']),
          'neck': n(Ef['neck']), 'shL': n(Ef['shR']), 'armL': n(Ef['armR'], Es['capF']), 'sideL': n(Ef['sideR'])}
    cb = dict(cf); cb['neck'] = n(Eb['neck']); cb['armR'] = cb['armL'] = n(Eb['armR'], Es['capB'])
    cs = {'capF': cf['armR'], 'capB': cb['armR'], 'underB': n(Es['underB']), 'shem': n(Es['shem']), 'underF': n(Es['underB'])}
    panels = {}
    panels['front'] = mesh_panel(of, Ef, cf)
    panels['back'] = mesh_panel(ob, Eb, cb)
    panels['sleeveR'] = mesh_panel(osl, Es, cs)
    panels['sleeveL'] = mesh_panel(osl, Es, cs)

    # ---- place in 3D
    th = np.radians(arm_deg)
    def place_body(p, side):
        u, v = p[:, 0], p[:, 1]
        R = 0.26; ang = u / R
        x = R * np.sin(ang); y = -(0.175 * np.cos(ang) + 0.015) * side
        z = hem_z + v
        t = np.clip((v - (S['L'] - S['arm'] - 0.05)) / (S['arm'] + 0.05), 0, 1) ** 1.5
        y = y * (1 - 0.80 * t)                             # lean top over the shoulders
        z = z + 0.012
        return np.stack([x, y, z], 1)
    def place_sleeve(p, sg):
        s, t = p[:, 0], p[:, 1]
        b = Es['capF'][0, 0]; r = 2 * b / (2 * np.pi) + 0.012
        phi = s / b * np.pi
        d = np.array([np.sin(th) * sg, 0, -np.cos(th)]); up = np.array([np.cos(th) * sg, 0, np.sin(th)])
        fr = np.array([0, -1, 0])
        A0 = np.array([0.215 * sg, 0, 1.455])
        a = (Es['capF'][-1, 1] - t) + 0.0
        P = A0 + np.outer(a, d) + np.outer(r * np.cos(phi), up) + np.outer(r * np.sin(phi), fr) - up * r
        return P
    V = []; F = []; FL = []; off = {}; base = 0
    for name, (p, tri, ei) in panels.items():
        if name == 'front': P = place_body(p, 1)
        elif name == 'back': P = place_body(p, -1)
        elif name == 'sleeveR': P = place_sleeve(p, 1)
        else: P = place_sleeve(p, -1)
        V.append(P); FL.append(np.c_[p, np.zeros(len(p))]); F.append(tri + base); off[name] = base; base += len(p)
    V = np.vstack(V); F = np.vstack(F); FL = np.vstack(FL)
    g = lambda pn, e: [off[pn] + i for i in panels[pn][2][e]]
    pairs = []; labels = []
    def sew(a, b, rev=False, lab=''):
        A, B = a, (b[::-1] if rev else b)
        assert len(A) == len(B), (len(A), len(B))
        pairs.extend(zip(A, B)); labels.extend([lab] * len(A))
    sew(g('front', 'sideR'), g('back', 'sideR'), lab='sideR')
    sew(g('front', 'sideL'), g('back', 'sideL'), lab='sideL')
    sew(g('front', 'shR'), g('back', 'shR'), lab='shR')
    sew(g('front', 'shL'), g('back', 'shL'), lab='shL')
    # armholes: front armR runs underarm->shoulder; capF runs underarm(front)->top
    sew(g('front', 'armR'), g('sleeveR', 'capF'), lab='armFR')
    sew(g('back', 'armR'), g('sleeveR', 'capB'), rev=True, lab='armBR')
    # left side: armL runs shoulder->underarm; sleeveL mirrored so capF is still front half
    sew(g('front', 'armL'), g('sleeveL', 'capF'), rev=True, lab='armFL')
    sew(g('back', 'armL'), g('sleeveL', 'capB'), lab='armBL')
    for sl in ('sleeveR', 'sleeveL'):
        sew(g(sl, 'underF'), g(sl, 'underB'), rev=True, lab='under' + sl[-1])
    # boundary rings for later (rib / hem detection)
    rings = dict(neck=g('front', 'neck') + g('back', 'neck'), hem=g('front', 'hem') + g('back', 'hem'),
                 cuff=g('sleeveR', 'shem') + g('sleeveL', 'shem'))
    # 2D layout for UVs (pattern pieces = UV islands) + per-vertex panel info
    W, L = S['W'], S['L']; b = Es['capF'][0, 0]; c = Es['capF'][-1, 1]; sl = S['sl']; G = 0.02
    if sl < 0.3:
        offs = {'front': (W + G, G), 'back': (3 * W + 2 * G, G), 'sleeveR': (b + G, L + 2 * G + sl), 'sleeveL': (3 * b + 2 * G, L + 2 * G + sl)}
        ext = max(4 * W + 3 * G, 4 * b + 3 * G), L + 3 * G + sl + c
    else:
        offs = {'front': (W + G, G), 'back': (3 * W + 2 * G, G), 'sleeveR': (4 * W + 3 * G + b, G + sl), 'sleeveL': (4 * W + 4 * G + 3 * b, G + sl)}
        ext = 4 * W + 5 * G + 4 * b, max(L + 2 * G, sl + c + 2 * G)
    meta = dict(ext=max(ext), offs=offs, outlines={'front': (of, Ef), 'back': (ob, Eb), 'sleeveR': (osl, Es), 'sleeveL': (osl, Es)},
                off=off, n={k: len(v[0]) for k, v in panels.items()}, labels=labels)
    return V, F, np.array(pairs), rings, S, FL, meta

if __name__ == '__main__':
    import sys, trimesh
    V, F, P, R, S, FL, M = build(sys.argv[1] if len(sys.argv) > 1 else 'regular')
    print(V.shape, F.shape, P.shape, 'maxgap', np.linalg.norm(V[P[:, 0]] - V[P[:, 1]], axis=1).max())
    trimesh.Trimesh(V, F, process=False).export('panels.ply')
