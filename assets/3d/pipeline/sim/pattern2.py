"""Patterns for polo and hoodie (extra pieces: collar, hood, waistband, cuffs).
Same output contract as pattern.build plus: REST (rest-shape coords), meta['classes'], meta['ribfull'],
meta['details'] (normal-map details) and meta['extras'] (buttons / drawstrings anchors)."""
import numpy as np, os
HOOD_DOWN = os.environ.get('HOOD_DOWN') == '1'   # experimental hood-down drape (not used for the shipped model)
from pattern import bez, resample, length, mesh_panel, sleeve_outline

def spec(kind):
    if kind == 'polo':
        return dict(W=0.28, L=0.70, arm=0.235, sh=0.045, nw=0.072, fd=0.07, bd=0.02, shw=0.152,
                    bic=0.21, cap=0.072, sl=0.17, hemw=0.185, collar=0.075, stand=0.028)
    if kind == 'longsleeve':   # regular tee body, long sleeve finished with a rib cuff
        return dict(W=0.275, L=0.70, arm=0.235, sh=0.045, nw=0.085, fd=0.095, bd=0.022, shw=0.145,
                    bic=0.205, cap=0.072, sl=0.535, hemw=0.108, cuffw=0.092, cuffh=0.065)
    return dict(W=0.305, L=0.62, arm=0.27, sh=0.035, nw=0.095, fd=0.085, bd=0.03, shw=0.19,
                bic=0.235, cap=0.055, sl=0.50, hemw=0.145, band=0.065, bandk=0.88, cuffw=0.095, cuffh=0.07)

def body_outline2(S, neckdrop):
    W, L = S['W'], S['L']; spx = S['nw'] + S['shw']; spy = L - S['sh']; ua = L - S['arm']
    E = {}
    E['hem'] = np.array([[-W, 0], [W, 0]])
    E['sideR'] = np.array([[W, 0], [W, ua]])
    E['armR'] = bez(np.array([W, ua]), np.array([W - 0.035, ua + 0.01]), np.array([spx - 0.02, ua + 0.08]), np.array([spx, spy]))
    E['shR'] = np.array([[spx, spy], [S['nw'], L]])
    nk = np.linspace(0, np.pi / 2, 80); E['neckR'] = np.stack([S['nw'] * np.cos(nk), L - neckdrop * np.sin(nk)], 1)
    nk = np.linspace(np.pi / 2, np.pi, 80); E['neckL'] = np.stack([S['nw'] * np.cos(nk), L - neckdrop * np.sin(nk)], 1)
    E['shL'] = E['shR'][::-1] * [-1, 1]; E['armL'] = E['armR'][::-1] * [-1, 1]; E['sideL'] = E['sideR'][::-1] * [-1, 1]
    return ['hem', 'sideR', 'armR', 'shR', 'neckR', 'neckL', 'shL', 'armL', 'sideL'], E

def rect(x0, x1, y0, y1, names):
    a, b, c, d = names
    E = {a: np.array([[x0, y1], [x1, y1]]), b: np.array([[x1, y1], [x1, y0]]), c: np.array([[x1, y0], [x0, y0]]), d: np.array([[x0, y0], [x0, y1]])}
    return [a, b, c, d], E

def pack(boxes, gap=0.02):
    """shelf packing; boxes name->(w,h). returns offsets for box min corner and extent."""
    tot = sum(w * h for w, h in boxes.values()); lim = max(max(w for w, h in boxes.values()), np.sqrt(tot) * 1.25)
    x = y = rowh = 0; out = {}
    for n, (w, h) in sorted(boxes.items(), key=lambda kv: -kv[1][1]):
        if x + w > lim: x = 0; y += rowh + gap; rowh = 0
        out[n] = (x + gap, y + gap); x += w + gap; rowh = max(rowh, h)
    return out, max(lim, y + rowh) + 2 * gap

def build(kind='polo', arm_deg=50):
    S = spec(kind); hem_z = 1.52 - S['L']
    of, Ef = body_outline2(S, S['fd']); ob, Eb = body_outline2(S, S['bd'])
    osl, Es = sleeve_outline(S, 0, 0)
    k = (length(Ef['armR']) + length(Eb['armR'])) / (length(Es['capF']) + length(Es['capB']))
    osl, Es = sleeve_outline(dict(S, bic=S['bic'] * k, cap=S['cap'] * k), 0, 0)
    H = 0.011
    n = lambda *e: max(3, int(round(np.mean([length(x) for x in e]) / H)) + 1)
    cf = {'hem': n(Ef['hem']), 'sideR': n(Ef['sideR']), 'armR': n(Ef['armR'], Es['capF']), 'shR': n(Ef['shR']),
          'neckR': n(Ef['neckR']), 'neckL': n(Ef['neckR']), 'shL': n(Ef['shR']), 'armL': n(Ef['armR'], Es['capF']), 'sideL': n(Ef['sideR'])}
    cb = dict(cf); cb['neckR'] = cb['neckL'] = n(Eb['neckR']); cb['armR'] = cb['armL'] = n(Eb['armR'], Es['capB'])
    cs = {'capF': cf['armR'], 'capB': cb['armR'], 'underB': n(Es['underB']), 'shem': n(Es['shem']), 'underF': n(Es['underB'])}
    panels = {'front': (mesh_panel(of, Ef, cf), of, Ef), 'back': (mesh_panel(ob, Eb, cb), ob, Eb),
              'sleeveR': (mesh_panel(osl, Es, cs), osl, Es), 'sleeveL': (mesh_panel(osl, Es, cs), osl, Es)}
    lnF, lnB = length(Ef['neckR']), length(Eb['neckR'])
    classes = {p: {} for p in panels}; ribfull = set(); details = []; extras = {}
    if kind == 'polo':
        Lt = 2 * (lnF + lnB); Wc = S['collar']
        E = {}; xs = np.cumsum([0, lnF, lnB, lnB, lnF])
        E['cbL'] = np.array([[xs[0], 0], [xs[1], 0]]); E['cbBL'] = np.array([[xs[1], 0], [xs[2], 0]])
        E['cbBR'] = np.array([[xs[2], 0], [xs[3], 0]]); E['cbR'] = np.array([[xs[3], 0], [xs[4], 0]])
        E['cendR'] = np.array([[Lt, 0], [Lt + 0.004, Wc]]); E['ctop'] = np.array([[Lt + 0.004, Wc], [-0.004, Wc]]); E['cendL'] = np.array([[-0.004, Wc], [0, 0]])
        oc = ['cbL', 'cbBL', 'cbBR', 'cbR', 'cendR', 'ctop', 'cendL']
        cc = {'cbL': cf['neckL'], 'cbBL': cb['neckL'], 'cbBR': cb['neckR'], 'cbR': cf['neckR'], 'cendR': n(E['cendR']), 'ctop': n(E['ctop']), 'cendL': n(E['cendR'])}
        panels['collar'] = (mesh_panel(oc, E, cc), oc, E); ribfull.add('collar')
        classes['collar'] = {e: 'sewn' for e in ('cbL', 'cbBL', 'cbBR', 'cbR')} | {e: 'edge' for e in ('cendR', 'ctop', 'cendL')}
        for p in ('front', 'back'): classes[p] = {'neckR': 'sewn', 'neckL': 'sewn'}
        for p in ('sleeveR', 'sleeveL'): classes[p] = {'shem': 'band'}
        top = S['L'] - S['fd']
        details.append(('placket', 'front', (-0.017, 0.017, top - 0.125, top)))
        extras['buttons'] = [('front', (0.0, top - 0.035)), ('front', (0.0, top - 0.08))]
    else:
        # waistband (front/back), cuffs, hood panels
        HOODIE = kind == 'hoodie'
        Wb = S.get('W', 0) * S.get('bandk', 0); hb = S.get('band', 0)
        for p in (('bandF', 'bandB') if HOODIE else ()):
            ob_, Eb_ = rect(-Wb, Wb, -hb, 0, ['btop', 'bR', 'bbot', 'bL'])
            cc = {'btop': cf['hem'], 'bR': n(Eb_['bR']), 'bbot': cf['hem'], 'bL': n(Eb_['bR'])}
            panels[p] = (mesh_panel(ob_, Eb_, cc), ob_, Eb_); ribfull.add(p)
            classes[p] = {'btop': 'sewn', 'bR': 'sewn', 'bL': 'sewn', 'bbot': 'edge'}
        cw, ch = S['cuffw'], S['cuffh']
        for p in ('cuffR', 'cuffL'):
            ok, Ek = rect(-cw, cw, -ch, 0, ['kt', 'kR', 'kb', 'kL'])
            cc = {'kt': cs['shem'], 'kR': n(Ek['kR']), 'kb': cs['shem'], 'kL': n(Ek['kR'])}
            panels[p] = (mesh_panel(ok, Ek, cc), ok, Ek); ribfull.add(p)
            classes[p] = {'kt': 'sewn', 'kR': 'sewn', 'kL': 'sewn', 'kb': 'edge'}
        for p in ('front', 'back'): classes[p] = {'neckR': 'sewn', 'neckL': 'sewn', 'hem': 'sewn'} if HOODIE else {'neckR': 'neck', 'neckL': 'neck'}
        for p in ('sleeveR', 'sleeveL'): classes[p] = {'shem': 'sewn'}
    if kind == 'hoodie':
        a1, a2 = lnF, lnF + lnB
        E = {'hbF': np.array([[0, 0], [a1, 0]]), 'hbB': bez(np.array([a1, 0]), np.array([a1 + 0.04, 0]), np.array([a2 - 0.03, 0.005]), np.array([a2, 0.02])),
             'hback': bez(np.array([a2, 0.02]), np.array([a2 + 0.05, 0.16]), np.array([a2 + 0.02, 0.33]), np.array([0.13, 0.375])),
             'hface': bez(np.array([0.13, 0.375]), np.array([0.03, 0.37]), np.array([-0.01, 0.2]), np.array([0, 0]))}
        oh = ['hbF', 'hbB', 'hback', 'hface']
        ch_ = {'hbF': cf['neckR'], 'hbB': cb['neckR'], 'hback': n(E['hback']), 'hface': n(E['hface'])}
        for p in ('hoodR', 'hoodL'):
            panels[p] = (mesh_panel(oh, E, ch_), oh, E); classes[p] = {'hbF': 'sewn', 'hbB': 'sewn', 'hback': 'sewn', 'hface': 'hem'}
        details.append(('pocket', 'front', (0.012, 0.235, 0.17, 0.10, 0.10)))
        extras['strings'] = [('hoodR', (0.016, 0.05)), ('hoodL', (0.016, 0.05))]
    # ---------------- 3D placement
    th = np.radians(arm_deg)
    def place_body(p, side):
        u, v = p[:, 0], p[:, 1]; R = 0.26; ang = u / R
        x = R * np.sin(ang); y = -(0.175 * np.cos(ang) + 0.015 + (0.012 if kind == 'hoodie' else 0)) * side
        t = np.clip((v - (S['L'] - S['arm'] - 0.05)) / (S['arm'] + 0.05), 0, 1) ** 1.5
        return np.stack([x, y * (1 - 0.80 * t), hem_z + v + 0.012], 1)
    def place_sleeve(p, sg, b=None, t0=0.0):
        s, t = p[:, 0], p[:, 1] + t0
        bb = Es['capF'][0, 0] if b is None else b; r = 2 * bb / (2 * np.pi) + 0.012
        phi = s / bb * np.pi
        d = np.array([np.sin(th) * sg, 0, -np.cos(th)]); up = np.array([np.cos(th) * sg, 0, np.sin(th)]); fr = np.array([0, -1, 0])
        A0 = np.array([0.215 * sg, 0, 1.455]); a = Es['capF'][-1, 1] - t
        return A0 + np.outer(a, d) + np.outer(r * np.cos(phi), up) + np.outer(r * np.sin(phi), fr) - up * r
    neck_z = 1.52 + 0.012
    def place_collar(p):
        x, y = p[:, 0], p[:, 1]; r0 = Lt / (2 * np.pi) + 0.004; hs = S['stand']; al = np.radians(28)
        w = np.maximum(y - hs, 0); rad = np.where(y <= hs, r0, r0 + 0.006 + w * np.sin(al)); z = np.where(y <= hs, y, hs + 0.004 - w * np.cos(al))
        phi = -2 * np.pi * x / Lt
        return np.stack([rad * np.sin(phi), -rad * np.cos(phi) + 0.005, z], 1)
    def place_hood(p, sg):
        a, b = p[:, 0], p[:, 1]
        if HOOD_DOWN:
            # hood down: a hood-up shell around the neckline that is tipped backwards more and more with
            # height, so it starts as a loose fold lying over the upper back (no head to hold it up)
            a2 = lnF + lnB; phi = np.clip(a / a2, 0, 1.15) * np.pi
            r = 0.095 + 0.03 * np.clip(b / 0.2, 0, 1)
            x = sg * r * np.sin(phi); y = -r * np.cos(phi) + 0.01; z = b
            th_ = np.radians(165) * np.clip(b / 0.22, 0, 1) ** 1.2
            yp, zp = 0.13, 0.0; dy, dz = y - yp, z - zp
            return np.stack([x, yp + dy * np.cos(th_) + dz * np.sin(th_), 1.515 + zp - dy * np.sin(th_) + dz * np.cos(th_)], 1)
        return np.stack([sg * (0.11 + 0.0 * a), -0.11 + a, 1.505 + b], 1)
    V = []; F = []; FL = []; REST = []; off = {}; base = 0
    for name, ((p, tri, ei), order, E) in panels.items():
        if name == 'collar': continue
        if name == 'front': P = place_body(p, 1)
        elif name == 'back': P = place_body(p, -1)
        elif name == 'sleeveR': P = place_sleeve(p, 1)
        elif name == 'sleeveL': P = place_sleeve(p, -1)
        elif name == 'bandF': P = place_body(p, 1)
        elif name == 'bandB': P = place_body(p, -1)
        elif name == 'cuffR': P = place_sleeve(p, 1, S['cuffw'], -S['sl'])
        elif name == 'cuffL': P = place_sleeve(p, -1, S['cuffw'], -S['sl'])
        elif name == 'hoodR': P = place_hood(p, 1)
        elif name == 'hoodL': P = place_hood(p, -1)
        elif name == 'collar': P = place_collar(p) + [0, 0, 1.535]
        flat = np.c_[p, np.zeros(len(p))]
        rest = (place_collar(p) if name == 'collar' else flat)
        V.append(P); FL.append(flat); REST.append(rest); F.append(tri + base); off[name] = base; base += len(p)
    V = np.vstack(V); F = np.vstack(F); FL = np.vstack(FL); REST = np.vstack(REST)
    g = lambda pn, e: [off[pn] + i for i in panels[pn][0][2][e]]
    pairs = []; labels = []
    def sew(a, b, rev=False, lab=''):
        A, B = a, (b[::-1] if rev else b); assert len(A) == len(B), (lab, len(A), len(B))
        pairs.extend(zip(A, B)); labels.extend([lab] * len(A))
    sew(g('front', 'sideR'), g('back', 'sideR'), lab='sideR'); sew(g('front', 'sideL'), g('back', 'sideL'), lab='sideL')
    sew(g('front', 'shR'), g('back', 'shR'), lab='shR'); sew(g('front', 'shL'), g('back', 'shL'), lab='shL')
    sew(g('front', 'armR'), g('sleeveR', 'capF'), lab='armFR'); sew(g('back', 'armR'), g('sleeveR', 'capB'), rev=True, lab='armBR')
    sew(g('front', 'armL'), g('sleeveL', 'capF'), rev=True, lab='armFL'); sew(g('back', 'armL'), g('sleeveL', 'capB'), lab='armBL')
    for sl in ('sleeveR', 'sleeveL'): sew(g(sl, 'underF'), g(sl, 'underB'), rev=True, lab='under' + sl[-1])
    if kind == 'polo':
        pass  # collar is built on the draped neckline after the simulation (make_garment.add_collar)
    else:
        for sg, cu, sl in (('R', 'cuffR', 'sleeveR'), ('L', 'cuffL', 'sleeveL')):
            sew(g(cu, 'kt'), g(sl, 'shem'), lab='cuff' + sg); sew(g(cu, 'kR'), g(cu, 'kL'), rev=True, lab='cuffseam' + sg)
    if kind == 'hoodie':
        sew(g('bandF', 'btop'), g('front', 'hem'), lab='bandF'); sew(g('bandB', 'btop'), g('back', 'hem'), lab='bandB')
        sew(g('bandF', 'bR'), g('bandB', 'bR'), lab='bandR'); sew(g('bandF', 'bL'), g('bandB', 'bL'), lab='bandL')
        sew(g('hoodR', 'hbF'), g('front', 'neckR'), rev=True, lab='hoodFR'); sew(g('hoodR', 'hbB'), g('back', 'neckR'), lab='hoodBR')
        sew(g('hoodL', 'hbF'), g('front', 'neckL'), lab='hoodFL'); sew(g('hoodL', 'hbB'), g('back', 'neckL'), rev=True, lab='hoodBL')
        sew(g('hoodR', 'hback'), g('hoodL', 'hback'), lab='hoodC')
    # UV packing
    boxes = {}; mins = {}
    for name, ((p, tri, ei), order, E) in panels.items():
        lo, hi = p.min(0), p.max(0); boxes[name] = tuple(hi - lo); mins[name] = lo
    po, ext = pack(boxes)
    offs = {k: (po[k][0] - mins[k][0], po[k][1] - mins[k][1]) for k in panels}
    meta = dict(ext=ext, offs=offs, outlines={k: (v[1], v[2]) for k, v in panels.items()}, off=off,
                n={k: len(v[0][0]) for k, v in panels.items() if k in off}, labels=labels, classes=classes, ribfull=ribfull,
                details=details, extras=extras, S=S, collar=(dict(Lt=Lt, W=Wc, hs=S['stand']) if kind == 'polo' else None))
    rings = {}
    return V, F, np.array(pairs), rings, S, FL, meta, REST

if __name__ == '__main__':
    import sys, trimesh
    V, F, P, R, S, FL, M, RS = build(sys.argv[1] if len(sys.argv) > 1 else 'polo')
    print(V.shape, F.shape, P.shape, 'maxgap', np.linalg.norm(V[P[:, 0]] - V[P[:, 1]], axis=1).max(), 'ext', M['ext'])
    trimesh.Trimesh(V, F, process=False).export('panels.ply')
