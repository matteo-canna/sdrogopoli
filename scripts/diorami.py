# Diorami 3D dei tabelloni illustrati: dal disegno del centro (src/assets/images/board_<id>.jpg)
# si ricavano il rilievo del terreno, dove c'è acqua, le case (dai tetti) e gli alberi.
# Il risultato va in src/ui/three/diorami/<id>.json e lo legge src/ui/three/diorama.ts.
# Si rifà con:  python3 scripts/diorami.py   (servono numpy, opencv-python-headless, pillow)
# Con --debug scrive anche /tmp/diorama_<id>.jpg con quello che ha trovato.
import base64, json, math, sys
from pathlib import Path
import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
N = 192  # punti della griglia del rilievo per lato
SIDE = 9.0  # lato del centro del tabellone nella scena 3D


def world(px):
    return round(-SIDE / 2 + px / 1024 * SIDE, 3)


def gauss(shape, cx, cy, r):
    y, x = np.mgrid[0:shape[0], 0:shape[1]]
    return np.exp(-(((x - cx) ** 2 + (y - cy) ** 2) / (2 * r * r)))


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# Zone da trattare come acqua o come terra a mano (mazzi di carte e striscione dipinti, che diventano 3D)
CONFIG = {
    'lago': {
        'water_force': [(20, 10, 285, 285)],  # mazzo col cigno, sul lago
        'land_force': [(740, 720, 1024, 1024)],  # mazzo "Carte Destino", sul prato
        'land': (0.14, 0.12, 45), 'bottom': -0.03, 'level': 0.09,
        'hills': [(905, 90, 110, 0.38), (870, 200, 90, 0.18), (60, 470, 90, 0.08)],
        'tree': {'vmax': 0.55, 'smin': 0.3, 'hue': (70, 150), 'kind': 'oak'},
    },
    'venti': {
        'water_force': [(10, 10, 270, 270), (750, 750, 1024, 1024), (300, 20, 720, 120)],
        'land_force': [],
        'land': (0.12, 0.34, 60), 'bottom': -0.03, 'level': 0.08,
        'hills': [(730, 300, 120, 0.22), (300, 330, 140, 0.12), (230, 600, 110, 0.08)],
        'tree': {'vmax': 0.5, 'smin': 0.3, 'hue': (70, 150), 'kind': 'oak'},
    },
    'alpi': {
        'water_force': [], 'land_force': [],
        'land': (0.12, 0.06, 30), 'bottom': None, 'level': None,
        'hills': [(30, 60, 150, 0.8), (250, 0, 120, 0.45), (940, 0, 130, 0.6), (980, 470, 140, 0.7),
                  (930, 600, 130, 0.5), (30, 660, 120, 0.55), (700, 300, 90, 0.3), (360, 420, 80, 0.35),
                  (470, 270, 80, 0.32), (130, 0, 120, 0.4), (1024, 200, 110, 0.45), (650, 1024, 90, 0.12)],
        'rock_gain': 0.35,
        'tree': {'vmax': 0.42, 'smin': 0.35, 'hue': (75, 165), 'kind': 'pine'},
    },
}


def masks(a):
    hsv = cv2.cvtColor(a, cv2.COLOR_RGB2HSV).astype(np.float32)
    h, s, v = hsv[..., 0] * 2, hsv[..., 1] / 255, hsv[..., 2] / 255
    water = (h > 165) & (h < 218) & (s > 0.2) & (v > 0.25)
    foam = (s < 0.2) & (v > 0.78)  # schiuma di onde e cascate (vale solo vicino all'acqua)
    return h, s, v, water, foam


def build(board, debug=False):
    cfg = CONFIG[board]
    a = np.asarray(Image.open(ROOT / f'src/assets/images/board_{board}.jpg').convert('RGB'))
    H, W = a.shape[:2]
    h, s, v, water, foam = masks(a)
    w = water.astype(np.uint8)
    near = cv2.dilate(w, np.ones((25, 25), np.uint8)) > 0
    w = (water | (foam & near)).astype(np.uint8)
    w = cv2.morphologyEx(w, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    w = cv2.morphologyEx(w, cv2.MORPH_OPEN, np.ones((9, 9), np.uint8))
    # solo le macchie d'acqua grandi (le finestre azzurre non sono laghi)
    k, lab, st, _ = cv2.connectedComponentsWithStats(w)
    keep = np.zeros_like(w)
    for i in range(1, k):
        if st[i, 4] > 3000:
            keep[lab == i] = 1
    w = keep
    for x0, y0, x1, y1 in cfg['water_force']:
        w[y0:y1, x0:x1] = 1
    for x0, y0, x1, y1 in cfg['land_force']:
        w[y0:y1, x0:x1] = 0
    water = w.astype(bool)

    # rilievo: la terra sale allontanandosi dall'acqua, le colline e le montagne sono a mano
    base, rise, dist_px = cfg['land']
    dist = cv2.distanceTransform((~water).astype(np.uint8), cv2.DIST_L2, 5)
    height = base + rise * smooth(dist, 0, dist_px)
    for cx, cy, r, amp in cfg['hills']:
        height = height + amp * gauss((H, W), cx, cy, r)
    if 'rock_gain' in cfg:
        rock = ((s < 0.2) & (v > 0.3) & (v < 0.97)).astype(np.float32)
        height = height + cfg['rock_gain'] * cv2.GaussianBlur(rock, (0, 0), 22)
    # sotto l'acqua il fondo scende (lago e mare incassati); torrenti incassati di poco
    wb = cv2.GaussianBlur(water.astype(np.float32), (0, 0), 6)
    if cfg['bottom'] is not None:
        height = height * (1 - wb) + cfg['bottom'] * wb
    else:
        height = height - 0.1 * wb  # il torrente scorre in una gola, anche sui pendii
    height = cv2.GaussianBlur(height.astype(np.float32), (0, 0), 3)
    # vicino al bordo le cime si abbassano un poco: il diorama ha le sue pareti ma non deve fare da muro
    yy, xx = np.mgrid[0:H, 0:W]
    edge = np.minimum(np.minimum(xx, W - 1 - xx), np.minimum(yy, H - 1 - yy)).astype(np.float32)
    cap = 0.35 + 1.5 * smooth(edge, 0, 120)
    height = np.minimum(height, cap)

    grid = cv2.resize(height, (N, N), interpolation=cv2.INTER_AREA)
    wgrid = cv2.resize(water.astype(np.float32), (N, N), interpolation=cv2.INTER_AREA) > 0.5
    lo, hi = float(grid.min()), float(grid.max())
    q = np.round((grid - lo) / (hi - lo) * 65535).astype('<u2')

    # case: macchie di tetti in cotto; le file lunghe diventano più case una accanto all'altra
    houses = []
    roof = (((h < 24) | (h > 345)) & (s > 0.45) & (v > 0.42)).astype(np.uint8)
    roof = cv2.morphologyEx(roof, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    k, lab, st, cen = cv2.connectedComponentsWithStats(roof)
    for i in range(1, k):
        x, y, bw, bh, area = st[i]
        if area < 220 or (x < 290 and y < 290 and board == 'lago'):
            continue
        ys, xs = np.nonzero(lab == i)
        pts = np.stack([xs, ys], 1).astype(np.float32)
        (cx, cy), (rw, rh), ang = cv2.minAreaRect(pts)
        if rw < rh:
            rw, rh, ang = rh, rw, ang + 90
        pieces = max(1, int(round(rw / max(rh * 1.25, 26))))
        th = math.radians(ang)
        ux, uy = math.cos(th), math.sin(th)
        roof_col = a[lab == i].mean(0)
        for p in range(pieces):
            off = (p + 0.5) / pieces - 0.5
            px, py = cx + ux * off * rw, cy + uy * off * rw
            # il muro dipinto sta sotto il tetto (vista dall'alto e un po' da sud)
            wy = int(min(H - 1, py + rh * 0.7))
            wall = a[max(0, wy - 3):wy + 3, max(0, int(px) - 3):int(px) + 3].reshape(-1, 3).mean(0)
            gx, gy = min(N - 1, int(px / W * N)), min(N - 1, int((py + rh * 0.25) / H * N))
            if wgrid[gy, gx]:
                continue
            houses.append([world(px), world(py + rh * 0.25), round(rw / pieces / 1024 * SIDE * 0.92, 3),
                           round(rh / 1024 * SIDE * 1.15, 3), round(-th, 3),
                           '#%02x%02x%02x' % tuple(int(c) for c in roof_col), '#%02x%02x%02x' % tuple(int(c) for c in wall)])

    # alberi: macchie di verde scuro
    trees = []
    tc = cfg['tree']
    tmask = ((h > tc['hue'][0]) & (h < tc['hue'][1]) & (s > tc['smin']) & (v < tc['vmax'])).astype(np.uint8)
    tmask &= (~water).astype(np.uint8)
    tmask = cv2.morphologyEx(tmask, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    k, lab, st, cen = cv2.connectedComponentsWithStats(tmask)
    for i in range(1, k):
        x, y, bw, bh, area = st[i]
        if area < 110:
            continue
        # una macchia grande è un boschetto: un albero ogni ~30 px
        n = max(1, min(6, int(area / 700) + 1))
        ys, xs = np.nonzero(lab == i)
        rng = np.random.default_rng(i)
        for j in range(n):
            t = rng.integers(0, len(xs))
            px, py = (xs[t], ys[t]) if n > 1 else (cen[i][0], cen[i][1])
            size = math.sqrt(area / n) / 1024 * SIDE
            col = a[lab == i].mean(0) * 1.05
            trees.append([world(px), world(py + min(bh, 40) * 0.3), round(max(0.6, min(1.6, size / 0.16)), 2),
                          '#%02x%02x%02x' % tuple(int(min(255, c)) for c in col)])

    out = {
        'n': N, 'lo': round(lo, 4), 'hi': round(hi, 4), 'level': cfg['level'],
        'heights': base64.b64encode(q.tobytes()).decode(),
        'water': base64.b64encode(np.packbits(wgrid.astype(np.uint8)).tobytes()).decode(),
        'houses': houses, 'trees': trees,
    }
    dest = ROOT / f'src/ui/three/diorami/{board}.json'
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(out, separators=(',', ':')) + '\n')
    print(board, 'case', len(houses), 'alberi', len(trees), 'quota', round(lo, 2), round(hi, 2))
    if debug:
        vis = a.copy()
        vis[water] = (vis[water] * 0.4 + np.array([0, 80, 255]) * 0.6).astype(np.uint8)
        hv = ((height - lo) / (hi - lo) * 255).astype(np.uint8)
        for hs in houses:
            px, py = (hs[0] + 4.5) / 9 * 1024, (hs[1] + 4.5) / 9 * 1024
            cv2.circle(vis, (int(px), int(py)), 6, (255, 0, 0), 2)
        for t in trees:
            px, py = (t[0] + 4.5) / 9 * 1024, (t[1] + 4.5) / 9 * 1024
            cv2.circle(vis, (int(px), int(py)), 4, (255, 255, 0), -1)
        Image.fromarray(np.concatenate([vis, np.stack([hv] * 3, -1)], 1)).resize((1024, 512)).save(f'/tmp/diorama_{board}.jpg')


if __name__ == '__main__':
    for b in CONFIG:
        build(b, '--debug' in sys.argv)
