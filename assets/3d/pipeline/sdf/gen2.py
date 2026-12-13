"""LOTUS garment generator v2: SDF garment shells with seams, stitches, ribs and drape folds.
z-up metres, front = -Y.  usage: python gen2.py <fit> <out.ply>
"""
import numpy as np, sys, json
from scipy import ndimage
from skimage import measure
import trimesh

FIT = sys.argv[1]; OUT = sys.argv[2]
V = float(sys.argv[3]) if len(sys.argv) > 3 else 0.0025

TEE_NECK = dict(NA=0.088, NB=0.135, NC=0.105, NCY=-0.065, NCZ=1.565)
BASE = dict(p=2.3, top=1.535, slope=0.34, th=0.006, neck='tee', sleeve='short', hemkind='hem', F=1.0, k=0.04,
            kind='tee', cuffrib=0.0, bandrib=0.0)
G = {
 'regular': dict(hem=0.86, rx=[(0.84,.188),(1.05,.182),(1.25,.192),(1.42,.196)], ryf=[(0.84,.128),(1.05,.122),(1.25,.142),(1.42,.13)], ryb=[(0.84,.126),(1.05,.12),(1.25,.128),(1.42,.128)],
                 S=(0.19,1.40), segs=[((0.616,0,-0.788),0.19)], r=[(0,.084),(0.19,.074)]),
 'oversize':dict(hem=0.75, rx=[(0.74,.235),(1.05,.236),(1.25,.238),(1.42,.236)], ryf=[(0.74,.152),(1.05,.15),(1.25,.16),(1.42,.146)], ryb=[(0.74,.15),(1.05,.148),(1.25,.15),(1.42,.144)],
                 top=1.525, slope=0.30, S=(0.24,1.375), segs=[((0.80,0,-0.60),0.27)], r=[(0,.098),(0.26,.09)], F=1.6),
 'slim':    dict(hem=0.88, rx=[(0.86,.168),(1.05,.16),(1.25,.18),(1.42,.188)], ryf=[(0.86,.116),(1.05,.11),(1.25,.132),(1.42,.122)], ryb=[(0.86,.114),(1.05,.108),(1.25,.12),(1.42,.12)],
                 top=1.54, slope=0.36, S=(0.185,1.405), segs=[((0.57,0,-0.82),0.16)], r=[(0,.074),(0.15,.062)], F=0.6),
 'crop':    dict(hem=1.07, rx=[(1.05,.198),(1.25,.198),(1.42,.2)], ryf=[(1.05,.135),(1.25,.142),(1.42,.13)], ryb=[(1.05,.133),(1.25,.13),(1.42,.128)],
                 S=(0.20,1.40), segs=[((0.64,0,-0.77),0.18)], r=[(0,.085),(0.17,.078)], F=0.9),
 'longsleeve':dict(hem=0.84, rx=[(0.82,.19),(1.05,.184),(1.25,.193),(1.42,.196)], ryf=[(0.82,.13),(1.05,.124),(1.25,.142),(1.42,.13)], ryb=[(0.82,.128),(1.05,.122),(1.25,.128),(1.42,.128)],
                 S=(0.19,1.40), segs=[((0.55,0,-0.835),0.30),((0.40,-0.26,-0.88),0.28)],
                 r=[(0,.08),(0.3,.062),(0.48,.05),(0.52,.052),(0.535,.042),(0.58,.042)], sleeve='long', cuffrib=0.05, F=0.9),
 'polo':    dict(hem=0.85, rx=[(0.83,.196),(1.05,.19),(1.25,.198),(1.42,.2)], ryf=[(0.83,.132),(1.05,.126),(1.25,.144),(1.42,.132)], ryb=[(0.83,.13),(1.05,.124),(1.25,.13),(1.42,.13)],
                 S=(0.195,1.40), segs=[((0.616,0,-0.788),0.19)], r=[(0,.084),(0.165,.076),(0.172,.071),(0.19,.071)], neck='polo', cuffrib=0.022, th=0.0065, F=0.8, kind='polo'),
 'hoodie':  dict(hem=0.74, rx=[(0.72,.205),(0.80,.208),(0.83,.226),(1.05,.232),(1.25,.236),(1.42,.232)], ryf=[(0.72,.142),(0.80,.145),(0.83,.158),(1.05,.158),(1.25,.166),(1.42,.15)],
                 ryb=[(0.72,.14),(0.80,.143),(0.83,.155),(1.05,.152),(1.25,.155),(1.42,.148)],
                 top=1.525, slope=0.30, S=(0.235,1.385), segs=[((0.60,0,-0.80),0.30),((0.45,-0.28,-0.85),0.30)],
                 r=[(0,.10),(0.3,.082),(0.50,.07),(0.53,.072),(0.545,.052),(0.60,.052)], th=0.009, neck='hood', sleeve='long',
                 cuffrib=0.055, bandrib=0.075, hemkind='band', F=1.3, k=0.05, kind='hoodie'),
}[FIT]
C = dict(BASE); C.update(G)
th = C['th']; F = C['F']
hood = C['neck'] == 'hood'
zmax = 1.90 if hood else 1.62
xs = np.arange(-0.58, 0.58, V, dtype=np.float32); ys = np.arange(-0.26, 0.26, V, dtype=np.float32)
zs = np.arange(C['hem'] - 0.03, zmax, V, dtype=np.float32)
X, Y, Z = np.meshgrid(xs, ys, zs, indexing='ij', sparse=True)
print('grid', len(xs), len(ys), len(zs))

from scipy.interpolate import PchipInterpolator
def prof(pts, z):
    a = np.array(pts, dtype=np.float64); zz = np.clip(z, a[0, 0], a[-1, 0])
    return PchipInterpolator(a[:, 0], a[:, 1])(zz).astype(np.float32)
def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
from functools import reduce
def mx(*a): return reduce(np.maximum, a)
def gauss(x, w): return np.exp(-(x / w) ** 2)
def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

rng = np.random.default_rng(11)
def nfield(cells=(10, 5, 10)):
    small = rng.standard_normal(cells).astype(np.float32)
    co = [(X + 0.58) / 1.16 * (cells[0] - 1) + 0 * Y + 0 * Z, (Y + 0.26) / 0.52 * (cells[1] - 1) + 0 * X + 0 * Z,
          (Z - zs[0]) / (zs[-1] - zs[0]) * (cells[2] - 1) + 0 * X + 0 * Y]
    return ndimage.map_coordinates(small, co, order=3, mode='nearest').astype(np.float32)

# ---------------- torso (superellipse section, front/back depth differ)
p = C['p']
rx = prof(C['rx'], Z)
ry = np.where(Y < 0, prof(C['ryf'], Z), prof(C['ryb'], Z)).astype(np.float32)
ax, ay = np.abs(X) / rx + 1e-6, np.abs(Y) / ry + 1e-6
q = (ax ** p + ay ** p) ** (1 / p)
gx = q ** (1 - p) * ax ** (p - 1) / rx; gy = q ** (1 - p) * ay ** (p - 1) / ry
d = (q - 1) / np.sqrt(gx * gx + gy * gy); del ax, ay, gx, gy, q

# ---------------- sleeves (polyline tapered tubes)
rp = np.array(C['r'], dtype=np.float32); Ltot = sum(L for _, L in C['segs'])
sleeves = []
for sg in (1, -1):
    A = np.array([C['S'][0] * sg, 0, C['S'][1]], dtype=np.float32); t0 = 0.0
    best = None
    for i, (dv, L) in enumerate(C['segs']):
        v = np.array([dv[0] * sg, dv[1], dv[2]], dtype=np.float32); v /= np.linalg.norm(v)
        px, py, pz = X - A[0], Y - A[1], Z - A[2]
        u = px * v[0] + py * v[1] + pz * v[2]
        hi = L + (0.08 if i == len(C['segs']) - 1 else 0)
        uc = np.clip(u, 0, hi)
        cx, cy, cz = px - v[0] * uc, py - v[1] * uc, pz - v[2] * uc
        rad = np.sqrt(cx * cx + (cy * 1.08) ** 2 + cz * cz)
        tg = t0 + uc + np.minimum(u, 0) * (i == 0)
        r = np.interp(np.clip(tg, 0, Ltot), rp[:, 0], rp[:, 1]).astype(np.float32)
        di = rad - r
        if best is None: best = [di, tg, rad]
        else:
            m = di < best[0]
            best = [np.where(m, di, best[0]), np.where(m, tg, best[1]), np.where(m, rad, best[2])]
        A = A + v * L; t0 += L
    sleeves.append(best)
    d = smin(d, best[0], C['k'])

ztop = C['top'] - C['slope'] * np.sqrt(X * X + 0.0009)
d = -smin(-d, -(Z - ztop) / 1.06, 0.025)

# ---------------- hood
if hood:
    hx, hy, hz = X / 0.118, (Y - 0.035) / 0.152, (Z - 1.685) / 0.19
    hq = np.sqrt(hx * hx + hy * hy + hz * hz)
    dh = (hq - 1) * 0.135
    dh -= 0.006 * gauss(X, 0.03) * (Y > 0.0) * sstep(1.65, 1.75, Z)   # slight centre ridge of 2-panel hood
    d = smin(d, dh, 0.045); del hx, hy, hz, hq

# ---------------- hem waistband gather (hoodie)
if C['bandrib']:
    zb = C['hem'] + C['bandrib']
    d += 0.010 * (1 - sstep(zb - 0.004, zb + 0.004, Z)) * (np.abs(X) < 0.3)

# ---------------- folds (soft, large scale)
n1 = nfield(); n2 = nfield((8, 4, 8)); n3 = nfield((14, 6, 14))
axX = np.abs(X)
fold = 0.0012 * n3 * (0.6 + 0.4 * F)                     # broad organic variation
side = sstep(0.06, 0.16, axX); low = sstep(1.25, 1.05, Z)
ang = np.arctan2(X, -Y)
hemz = C['hem'] + (C['bandrib'] or 0)
flute = sstep(hemz + 0.22, hemz, Z)                         # vertical flutes near hem
fold += 0.0042 * F * flute * np.sin(ang * 7 + n1 * 1.4) * (1 - 0.3 * side)
for sg in (1, -1):                                           # drag lines from armpit toward chest
    apx, apz = 0.15 * sg, 1.33
    dx, dz = sg * (X - apx), Z - apz
    w = sstep(0.22, 0.0, np.sqrt(dx * dx + dz * dz)) * sstep(0.0, 0.03, -dx + 0.03) * sstep(0.0, 0.03, apz + 0.02 - Z)
    fold += 0.0026 * F * w * np.sin((dz * 0.8 - dx * 0.6) * 55 + n2 * 1.5)
for tg, rad in [(sl[1], sl[2]) for sl in sleeves]:
    on = sstep(0.0, 0.03, tg) * (rad < 0.17)
    if C['sleeve'] == 'long':
        fold += 0.0026 * F * on * sstep(0.32, 0.42, tg) * np.sin(tg * 70 + n2 * 2.5 + rad * 20)   # forearm stacking
        fold += 0.0022 * F * on * gauss(tg - 0.30, 0.05) * np.sin(tg * 120 + n1 * 2)              # elbow
    fold += 0.0018 * F * on * gauss(tg - 0.04, 0.05) * np.sin(tg * 90 + n2 * 2)                  # underarm
d = d - fold; del fold, n3

# ---------------- seams, stitches, panels (grooves pushed inward)
GD, GW = 0.0013, 0.0016
groove = np.zeros_like(d)
top_band = sstep(-0.035, -0.01, Z - ztop)
groove += GD * gauss(Y - 0.006, GW) * top_band * (axX > 0.06)                                   # shoulder seam
groove += GD * gauss(Y, GW) * sstep(0.7, 0.95, axX / rx) * (Z < 1.33)                          # side seams
for tg, rad in [(sl[1], sl[2]) for sl in sleeves]:
    r = np.interp(np.clip(tg, 0, Ltot), rp[:, 0], rp[:, 1]).astype(np.float32)
    onS = (rad < r + 0.02)
    groove += GD * gauss(tg - 0.004, GW) * onS                                                 # armhole seam
    if C['cuffrib']:
        groove += GD * 1.2 * gauss(tg - (Ltot - C['cuffrib']), GW) * onS                       # cuff join
    else:
        groove += GD * 0.8 * (gauss(tg - (Ltot - 0.013), 0.0011) + gauss(tg - (Ltot - 0.019), 0.0011)) * onS
if C['hemkind'] == 'hem':
    onT = (axX < rx + 0.03)
    groove += GD * 0.8 * (gauss(Z - (C['hem'] + 0.014), 0.0011) + gauss(Z - (C['hem'] + 0.020), 0.0011)) * onT
    d -= 0.0006 * sstep(C['hem'] + 0.024, C['hem'] + 0.018, Z) * onT                         # turned hem
else:
    groove += GD * 1.2 * gauss(Z - (C['hem'] + C['bandrib']), GW)

if C['kind'] == 'hoodie':  # kangaroo pocket
    pz0, pz1 = C['hem'] + C['bandrib'] + 0.012, 1.08
    wz = np.interp(Z, [pz0, pz1], [0.175, 0.105]).astype(np.float32)
    inZ = sstep(pz0, pz0 + 0.004, Z) * sstep(pz1, pz1 - 0.004, Z)
    # slanted openings: from (±0.105,pz1) to (±0.175, pz1-0.13)
    ox = 0.105 + (pz1 - Z) / 0.13 * 0.07
    inX = sstep(0.004, 0.0, axX - np.minimum(wz, ox + 0.0)) * (Y < 0)
    patch = inZ * inX
    d -= 0.0032 * patch
    open_ = gauss(axX - ox, 0.0022) * sstep(pz1 - 0.135, pz1 - 0.125, Z) * sstep(pz1 + 0.004, pz1, Z) * (Y < 0)
    groove += 0.0035 * open_
    groove += GD * gauss(Z - (pz1 - 0.006), 0.0011) * (axX < 0.105) * (Y < 0)
    groove += GD * gauss(Z - (pz0 + 0.006), 0.0011) * (axX < 0.17) * (Y < 0)
if C['kind'] == 'polo':     # placket
    pl = sstep(0.0185, 0.0165, axX) * sstep(1.335, 1.34, Z) * (Y < 0)
    d -= 0.0013 * pl
    groove += GD * (gauss(axX - 0.0175, 0.0011) * (Z > 1.335) + gauss(Z - 1.336, 0.0011) * (axX < 0.0185)) * (Y < 0)
    groove += GD * 0.7 * gauss(X - 0.0, 0.0008) * (Z > 1.34) * (Y < 0)                        # overlap line
if hood:
    groove += GD * gauss(X, GW) * sstep(1.6, 1.66, Z) * (Y > -0.08)                            # hood centre seam
d = d + groove; del groove

# ---------------- neck geometry + shell
if C['neck'] == 'tee':
    N = TEE_NECK
elif C['neck'] == 'polo':
    N = dict(NA=0.074, NB=0.088, NC=0.07, NCY=-0.022, NCZ=1.56)
if C['neck'] in ('tee', 'polo'):
    ne = (np.sqrt((X / N['NA']) ** 2 + ((Y - N['NCY']) / N['NB']) ** 2 + ((Z - N['NCZ']) / N['NC']) ** 2) - 1) * N['NA']
    collar = sstep(0.02, 0.0, ne) * (Z > 1.40)
    d -= 0.0008 * collar * (C['neck'] == 'tee')
    d += GD * gauss(ne - 0.018, GW) * (Z > 1.40) * (C['neck'] == 'tee')                       # neck band seam
    s = np.abs(d) - (th / 2 + 0.0014 * collar)
    s = np.maximum(s, -ne)
else:
    cut = (np.sqrt((X / 0.088) ** 2 + ((Y + 0.14) / 0.14) ** 2 + ((Z - 1.685) / 0.155) ** 2) - 1) * 0.09
    rim = sstep(0.018, 0.0, cut)
    s = np.abs(d) - (th / 2 + 0.003 * rim)
    s = np.maximum(s, -cut)
del d
s = np.maximum(s, C['hem'] - Z)
for sg, (tg, rad) in zip((1, -1), [(sl[1], sl[2]) for sl in sleeves]):
    s = np.maximum(s, np.minimum(np.minimum(tg - Ltot, (rp[-1, 1] + 0.04) - rad), X * sg - rx * 0.95))

# ---------------- solid add-ons
def capsule(a, b, r):
    a = np.array(a, np.float32); b = np.array(b, np.float32); v = b - a; L = np.linalg.norm(v); v /= L
    px, py, pz = X - a[0], Y - a[1], Z - a[2]; u = np.clip(px * v[0] + py * v[1] + pz * v[2], 0, L)
    return np.sqrt((px - v[0] * u) ** 2 + (py - v[1] * u) ** 2 + (pz - v[2] * u) ** 2) - r
def ryf_at(z): return float(np.interp(z, *zip(*C['ryf'])))
if C['kind'] == 'polo':
    zt = C['top'] - C['slope'] * np.sqrt(X * X + 0.0009)
    e = np.sqrt((X / 0.075) ** 2 + ((Y + 0.022) / 0.089) ** 2); rr = (e - 1) * 0.08
    phi = np.abs(np.arctan2(X, -(Y + 0.022)))
    Lw = 0.05 + 0.03 * gauss(phi - 0.5, 0.45)
    base = zt - 0.004 - 0.026 * gauss(phi, 0.7)
    stand = mx(*[np.abs(rr) - 0.0028, Z - (base + 0.032), base - 0.004 - Z, 0.09 - phi])
    leaf = mx(*[np.abs(Z - (base + 0.034 - 0.8 * rr)) / 1.28 - 0.0026, -rr, rr - Lw, (0.10 + rr * 2.2) - phi])
    col = np.minimum(stand, leaf); del stand, leaf, e, rr, phi, Lw, base, zt
    s = np.minimum(s, col)
    for bz in (1.455, 1.395):
        yf = -ryf_at(bz) - 0.0012 - th / 2 - 0.0013
        btn = np.maximum(np.sqrt(X ** 2 + (Z - bz) ** 2) - 0.0058, np.abs(Y - (yf - 0.0012)) - 0.0016)
        s = np.minimum(s, btn)
if hood:
    for sg in (1, -1):
        y1 = -ryf_at(1.30) - th - 0.004
        s = np.minimum(s, smin(capsule((0.045 * sg, -0.135, 1.585), (0.05 * sg, -0.158, 1.47), 0.0042),
                               capsule((0.05 * sg, -0.158, 1.47), (0.052 * sg, y1, 1.30), 0.0042), 0.01))
        s = np.minimum(s, capsule((0.052 * sg, y1, 1.30), (0.052 * sg, y1 + 0.002, 1.27), 0.0052))   # aglet

verts, faces, normals, _ = measure.marching_cubes(s, 0.0, spacing=(V, V, V), step_size=1)
del s
verts += np.array([xs[0], ys[0], zs[0]])
m = trimesh.Trimesh(verts, faces, process=True)
parts = m.split(only_watertight=False)
parts = sorted(parts, key=lambda k: -len(k.faces))
keep = [parts[0]] + [p_ for p_ in parts[1:] if len(p_.faces) > 400]   # strings/buttons are separate parts
m = trimesh.util.concatenate(keep)
trimesh.smoothing.filter_taubin(m, iterations=4)
print('faces', len(m.faces), 'parts', len(keep), 'euler', m.euler_number)
m.export(OUT)

# ---------------- rib mask per vertex (for shader rib knit)
v = m.vertices; X1, Y1, Z1 = v[:, 0], v[:, 1], v[:, 2]
rib = np.zeros(len(v), bool)
if C['neck'] == 'tee':
    N = TEE_NECK
    ne1 = (np.sqrt((X1 / N['NA']) ** 2 + ((Y1 - N['NCY']) / N['NB']) ** 2 + ((Z1 - N['NCZ']) / N['NC']) ** 2) - 1) * N['NA']
    rib |= (ne1 < 0.018) & (Z1 > 1.40)
if C['kind'] == 'polo':
    zt = C['top'] - C['slope'] * np.sqrt(X1 * X1 + 0.0009)
    rib |= (np.sqrt((X1 / 0.075) ** 2 + ((Y1 + 0.022) / 0.089) ** 2) < 1.0 + 0.07 / 0.08) & (Z1 > zt - 0.05) & (np.abs(X1) < 0.16)
if C['bandrib']:
    rib |= Z1 < C['hem'] + C['bandrib']
if hood:
    cut = (np.sqrt((X1 / 0.088) ** 2 + ((Y1 + 0.14) / 0.14) ** 2 + ((Z1 - 1.685) / 0.155) ** 2) - 1) * 0.09
    rib |= False & (cut < 0)
if C['cuffrib']:
    for sg in (1, -1):
        A = np.array([C['S'][0] * sg, 0, C['S'][1]]); t0 = 0; tb = np.full(len(v), -1.0); db = np.full(len(v), 9.0)
        for i, (dv, L) in enumerate(C['segs']):
            vv = np.array([dv[0] * sg, dv[1], dv[2]]); vv /= np.linalg.norm(vv)
            pp = v - A; u = np.clip(pp @ vv, 0, L); dist = np.linalg.norm(pp - np.outer(u, vv), axis=1)
            mk = dist < db; db = np.where(mk, dist, db); tb = np.where(mk, t0 + u, tb); A = A + vv * L; t0 += L
        rib |= (tb > Ltot - C['cuffrib'] - 0.002) & (db < 0.12)
np.save(OUT.replace('.ply', '_rib.npy'), rib.astype(np.float32))
json.dump(dict(fit=FIT, hem=C['hem'], top=C['top']), open(OUT.replace('.ply', '.json'), 'w'))
