// Diorami dei tabelloni illustrati: il disegno del centro diventa un plastico in rilievo.
// Il rilievo (quote e acqua) si calcola una volta dal disegno con scripts/diorami.py e sta in diorami/<id>.json.
import * as THREE from 'three';
import lago from './diorami/lago.json';
import alpi from './diorami/alpi.json';
import venti from './diorami/venti.json';

export interface DioramaData {
  n: number;
  lo: number;
  hi: number;
  level: number | null;
  heights: string;
  water: string;
  // [x, z, larghezza, profondità, rotazione, colore tetto, colore muro]
  houses: [number, number, number, number, number, string, string][];
  // [x, z, scala, colore]
  trees: [number, number, number, string][];
}

const DATA: Record<string, DioramaData> = {
  lago: lago as DioramaData,
  alpi: alpi as DioramaData,
  venti: venti as DioramaData,
};

export function dioramaData(boardId: string): DioramaData | null {
  return DATA[boardId] ?? null;
}

function b64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export const HALF = 4.5; // il centro va da -4.5 a +4.5 su x e z
export const BASE_Y = -0.04; // piano del tabellone sotto il diorama

// Quote del rilievo: griglia n×n, la riga 0 è il bordo in alto del disegno (z = -4.5)
export class Terrain {
  readonly n: number;
  readonly h: Float32Array;
  readonly w: Uint8Array;
  readonly level: number | null;

  constructor(d: DioramaData) {
    this.n = d.n;
    this.level = d.level;
    const raw = b64(d.heights);
    const view = new DataView(raw.buffer);
    const N = d.n * d.n;
    this.h = new Float32Array(N);
    for (let k = 0; k < N; k++) this.h[k] = d.lo + (view.getUint16(k * 2, true) / 65535) * (d.hi - d.lo);
    const bits = b64(d.water);
    this.w = new Uint8Array(N);
    for (let k = 0; k < N; k++) this.w[k] = (bits[k >> 3] >> (7 - (k & 7))) & 1;
  }

  private cell(x: number, z: number): [number, number, number, number] {
    const n = this.n;
    const u = THREE.MathUtils.clamp(((x + HALF) / (2 * HALF)) * (n - 1), 0, n - 1.0001);
    const v = THREE.MathUtils.clamp(((z + HALF) / (2 * HALF)) * (n - 1), 0, n - 1.0001);
    const j = Math.floor(u), i = Math.floor(v);
    return [i, j, u - j, v - i];
  }

  // quota del suolo (bilineare)
  heightAt(x: number, z: number): number {
    const [i, j, fu, fv] = this.cell(x, z);
    const n = this.n, h = this.h;
    const a = h[i * n + j], b = h[i * n + j + 1], c = h[(i + 1) * n + j], e = h[(i + 1) * n + j + 1];
    return (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + e * fu) * fv;
  }

  // quota più bassa sotto un rettangolo (per appoggiare case e monumenti senza farli galleggiare)
  groundUnder(x: number, z: number, r: number): number {
    let m = Infinity;
    for (const [dx, dz] of [[0, 0], [r, r], [-r, r], [r, -r], [-r, -r], [r, 0], [-r, 0], [0, r], [0, -r]]) {
      m = Math.min(m, this.heightAt(x + dx, z + dz));
    }
    return m;
  }

  isWater(x: number, z: number): boolean {
    const [i, j, fu, fv] = this.cell(x, z);
    return this.w[(i + Math.round(fv)) * this.n + j + Math.round(fu)] === 1;
  }

  // dove galleggia una barca: il pelo dell'acqua o, nei torrenti, il suolo
  waterY(x: number, z: number): number {
    return this.level ?? this.heightAt(x, z) + 0.03;
  }
}

// ---------- Texture procedurali ----------

// Strati di terra e roccia per le pareti del plastico
function strataTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const bands = ['#4f6b34', '#6b4f33', '#7d5d3c', '#8a6a48', '#6e5440', '#9a8064', '#7a6652', '#5d4a3a'];
    let y = 0;
    let k = 0;
    while (y < 128) {
      const hgt = k === 0 ? 10 : 8 + ((k * 37) % 17);
      ctx.fillStyle = bands[k % bands.length];
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= 512; x += 16) ctx.lineTo(x, y + Math.sin(x * 0.03 + k) * 2.5);
      ctx.lineTo(512, 128);
      ctx.lineTo(0, 128);
      ctx.fill();
      y += hgt;
      k++;
    }
    for (let i = 0; i < 1400; i++) {
      const x = (i * 211) % 512, yy = 12 + ((i * 97) % 116);
      ctx.fillStyle = i % 3 ? 'rgba(30,20,12,0.22)' : 'rgba(235,220,190,0.18)';
      ctx.fillRect(x, yy, 2 + (i % 4), 1 + (i % 2));
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}

// Normal map d'acqua: onde morbide sommate, ripetibile
let waterNormalTex: THREE.CanvasTexture | null = null;
export function waterNormals(): THREE.CanvasTexture {
  if (waterNormalTex) return waterNormalTex;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(S, S);
    const waves: [number, number, number, number][] = [];
    for (let k = 0; k < 14; k++) {
      // direzioni intere: la texture si ripete senza cuciture
      const fx = ((k * 7) % 9) - 4, fz = ((k * 5) % 7) + 1 - 4;
      waves.push([fx || 1, fz || 2, 0.6 / (1 + k * 0.35), k * 1.7]);
    }
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        let dx = 0, dy = 0;
        for (const [fx, fz, a, ph] of waves) {
          const p = ((x * fx + y * fz) / S) * Math.PI * 2 + ph;
          const cs = Math.cos(p) * a;
          dx += cs * fx;
          dy += cs * fz;
        }
        const nx = -dx * 0.08, ny = -dy * 0.08;
        const l = Math.hypot(nx, ny, 1);
        const o = (y * S + x) * 4;
        img.data[o] = ((nx / l) * 0.5 + 0.5) * 255;
        img.data[o + 1] = ((ny / l) * 0.5 + 0.5) * 255;
        img.data[o + 2] = ((1 / l) * 0.5 + 0.5) * 255;
        img.data[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  waterNormalTex = new THREE.CanvasTexture(c);
  waterNormalTex.wrapS = waterNormalTex.wrapT = THREE.RepeatWrapping;
  waterNormalTex.repeat.set(6, 6);
  return waterNormalTex;
}

// ---------- Mesh ----------

// Il suolo in rilievo con il disegno sopra
export function terrainMesh(t: Terrain, art: THREE.Texture): THREE.Mesh {
  const n = t.n;
  const geo = new THREE.PlaneGeometry(2 * HALF, 2 * HALF, n - 1, n - 1);
  geo.rotateX(-Math.PI / 2);
  // dopo la rotazione il vertice k = i*n + j sta a z crescente con i: riga i del disegno
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let k = 0; k < pos.count; k++) pos.setY(k, t.h[k]);
  geo.computeVertexNormals();
  // niente bumpMap: sul disegno costava moltissimo (da 30 a 4 fotogrammi al secondo senza scheda grafica)
  const mat = new THREE.MeshStandardMaterial({ map: art, roughness: 0.92, metalness: 0 });
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = true;
  m.castShadow = true;
  m.name = 'diorama-terreno';
  return m;
}

// Le quattro pareti del plastico: dal suolo (o dall'acqua) fino al tabellone
export function skirtMesh(t: Terrain): THREE.Mesh {
  const n = t.n;
  const top = (i: number, j: number): number => Math.max(t.h[i * n + j], t.level ?? -1);
  const verts: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  const edges: [(k: number) => [number, number], (k: number) => [number, number]][] = [
    [(k) => [0, k], (k) => [-HALF + (k / (n - 1)) * 2 * HALF, -HALF]], // nord
    [(k) => [n - 1, n - 1 - k], (k) => [HALF - (k / (n - 1)) * 2 * HALF, HALF]], // sud
    [(k) => [n - 1 - k, 0], (k) => [-HALF, HALF - (k / (n - 1)) * 2 * HALF]], // ovest
    [(k) => [k, n - 1], (k) => [HALF, -HALF + (k / (n - 1)) * 2 * HALF]], // est
  ];
  for (const [ij, xz] of edges) {
    const start = verts.length / 3;
    for (let k = 0; k < n; k++) {
      const [i, j] = ij(k);
      const [x, z] = xz(k);
      const y = top(i, j);
      verts.push(x, y, z, x, BASE_Y, z);
      const u = (k / (n - 1)) * 4;
      uvs.push(u, 1, u, Math.max(0, 1 - (y - BASE_Y) / 1.6));
    }
    for (let k = 0; k < n - 1; k++) {
      const a = start + k * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: strataTexture(), roughness: 0.95, side: THREE.DoubleSide }));
  m.receiveShadow = true;
  return m;
}

export function waterMaterial(hex: number, opacity: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: hex,
    roughness: 0.06,
    metalness: 0.1,
    transparent: true,
    opacity,
    normalMap: waterNormals(),
    normalScale: new THREE.Vector2(0.45, 0.45),
    depthWrite: false,
  });
}

// L'acqua: un pelo piatto per lago e mare, una lama che segue il suolo per torrenti e cascate
export function waterMesh(t: Terrain, mat: THREE.Material): THREE.Mesh {
  if (t.level !== null) {
    const geo = new THREE.PlaneGeometry(2 * HALF - 0.01, 2 * HALF - 0.01);
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, mat);
    m.position.y = t.level;
    m.receiveShadow = true;
    m.renderOrder = 2;
    return m;
  }
  const n = t.n;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const map = new Int32Array(n * n).fill(-1);
  const vid = (i: number, j: number): number => {
    const k = i * n + j;
    if (map[k] < 0) {
      map[k] = pos.length / 3;
      pos.push(-HALF + (j / (n - 1)) * 2 * HALF, t.h[k] + 0.028, -HALF + (i / (n - 1)) * 2 * HALF);
      uv.push(j / (n - 1), 1 - i / (n - 1));
    }
    return map[k];
  };
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < n - 1; j++) {
      const wet = t.w[i * n + j] + t.w[i * n + j + 1] + t.w[(i + 1) * n + j] + t.w[(i + 1) * n + j + 1];
      if (wet < 2) continue;
      const a = vid(i, j), b = vid(i, j + 1), c = vid(i + 1, j), d = vid(i + 1, j + 1);
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = 2;
  return m;
}

// Un ritaglio del disegno (per i mazzi di carte e lo striscione che diventano oggetti veri)
// px: posizione in pixel del disegno (1024×1024) → mondo
export function artX(px: number): number {
  return -HALF + (px / 1024) * 2 * HALF;
}

// Bordo delle carte: tante righe sottili color avorio
let cardEdgeMat: THREE.MeshStandardMaterial | null = null;
function cardEdges(): THREE.MeshStandardMaterial {
  if (cardEdgeMat) return cardEdgeMat;
  const c = document.createElement('canvas');
  c.width = 8;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    for (let y = 0; y < 64; y++) {
      ctx.fillStyle = y % 3 === 0 ? '#cfc6b4' : y % 3 === 1 ? '#f7f2e6' : '#ece4d2';
      ctx.fillRect(0, y, 8, 1);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  cardEdgeMat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.7, side: THREE.DoubleSide });
  return cardEdgeMat;
}

// Mazzo di carte vero al posto di quello dipinto: la faccia sopra è il disegno stesso.
// corners: i quattro angoli del mazzo nel disegno (pixel), in giro.
export function deckMesh(t: Terrain, artMat: THREE.Material, corners: [number, number][], height: number): THREE.Group {
  const g = new THREE.Group();
  const pts = corners.map(([px, py]) => new THREE.Vector2(artX(px), artX(py)));
  let base = Infinity, ground = -Infinity;
  const cx = pts.reduce((a, p) => a + p.x, 0) / 4, cz = pts.reduce((a, p) => a + p.y, 0) / 4;
  for (const p of [...pts, new THREE.Vector2(cx, cz)]) {
    const y = t.heightAt(p.x, p.y);
    base = Math.min(base, y);
    ground = Math.max(ground, Math.max(y, t.level ?? -1));
  }
  base -= 0.02;
  const top = ground + height;
  // faccia sopra
  const tg = new THREE.BufferGeometry();
  const pos: number[] = [], uv: number[] = [];
  corners.forEach(([px, py], k) => {
    pos.push(pts[k].x, top, pts[k].y);
    uv.push(px / 1024, 1 - py / 1024);
  });
  tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  tg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  // il verso dei triangoli dipende dal giro degli angoli: la faccia deve guardare in su
  const e1 = new THREE.Vector3(pts[1].x - pts[0].x, 0, pts[1].y - pts[0].y);
  const e2 = new THREE.Vector3(pts[2].x - pts[0].x, 0, pts[2].y - pts[0].y);
  const up = new THREE.Vector3().crossVectors(e1, e2).y > 0;
  tg.setIndex(up ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]);
  tg.computeVertexNormals();
  const topMesh = new THREE.Mesh(tg, artMat);
  topMesh.castShadow = topMesh.receiveShadow = true;
  // fianchi
  const sp: number[] = [], su: number[] = [], si: number[] = [];
  for (let k = 0; k < 4; k++) {
    const a = pts[k], b = pts[(k + 1) % 4];
    const o = sp.length / 3;
    const len = a.distanceTo(b) * 4;
    sp.push(a.x, top, a.y, b.x, top, b.y, a.x, base, a.y, b.x, base, b.y);
    su.push(0, (top - base) * 30, len, (top - base) * 30, 0, 0, len, 0);
    si.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  sg.setAttribute('uv', new THREE.Float32BufferAttribute(su, 2));
  sg.setIndex(si);
  sg.computeVertexNormals();
  const sides = new THREE.Mesh(sg, cardEdges());
  sides.castShadow = sides.receiveShadow = true;
  g.add(topMesh, sides);
  return g;
}

// Tetto a capanna: colmo lungo x, larghezza w, profondità d, altezza h (base a y = 0)
export function gableGeometry(w: number, d: number, h: number): THREE.BufferGeometry {
  const shape = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, h)]);
  const g = new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false });
  g.translate(0, 0, -w / 2);
  g.rotateY(Math.PI / 2);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 4, uv.getY(k) * 4);
  return g;
}

// ---------- Alberi ----------
const treeMats = new Map<string, THREE.MeshStandardMaterial>();
function leafMat(hex: string, lift = 1): THREE.MeshStandardMaterial {
  // pochi toni di verde: così i materiali uguali si disegnano insieme
  const c = new THREE.Color(hex).multiplyScalar(lift);
  const q = (v: number): number => Math.min(1, Math.round(v * 14) / 14);
  const key = `${q(c.r)},${q(c.g)},${q(c.b)}`;
  let m = treeMats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: new THREE.Color(q(c.r), q(c.g), q(c.b)), roughness: 0.88, flatShading: true });
    treeMats.set(key, m);
  }
  return m;
}
const BARK = new THREE.MeshStandardMaterial({ color: 0x5a3f2a, roughness: 0.92 });
const CROWN = new THREE.IcosahedronGeometry(1, 1);
const CONE = new THREE.ConeGeometry(1, 1, 9);
const TRUNK = new THREE.CylinderGeometry(0.7, 1, 1, 6);

export type TreeKind = 'oak' | 'pine' | 'cypress' | 'olive';

// Un albero alto circa 0.2·s, base a y = 0
export function makeTree(kind: TreeKind, s: number, hex: string, seed: number): THREE.Group {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number): void => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x * s, y * s, z * s);
    m.scale.set(sx * s, sy * s, sz * s);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  };
  const r = (k: number): number => {
    const v = Math.sin(seed * 12.9898 + k * 78.233) * 43758.5453;
    return v - Math.floor(v);
  };
  if (kind === 'pine') {
    add(TRUNK, BARK, 0, 0.03, 0, 0.012, 0.06, 0.012);
    const dark = leafMat(hex, 0.9), mid = leafMat(hex, 1.05);
    add(CONE, dark, 0, 0.1, 0, 0.07, 0.12, 0.07);
    add(CONE, mid, 0, 0.17, 0, 0.055, 0.1, 0.055);
    add(CONE, dark, 0, 0.235, 0, 0.038, 0.08, 0.038);
  } else if (kind === 'cypress') {
    add(TRUNK, BARK, 0, 0.02, 0, 0.01, 0.04, 0.01);
    add(CROWN, leafMat(hex, 0.85), 0, 0.15, 0, 0.032, 0.13, 0.032);
  } else if (kind === 'olive') {
    add(TRUNK, BARK, 0, 0.035, 0, 0.012, 0.07, 0.012);
    const m = leafMat('#8a9a6a', 1);
    add(CROWN, m, 0, 0.1, 0, 0.065, 0.04, 0.06);
    add(CROWN, m, 0.03, 0.12, 0.015, 0.04, 0.03, 0.04);
  } else {
    add(TRUNK, BARK, 0, 0.035, 0, 0.012, 0.07, 0.012);
    const a = leafMat(hex, 1.1), b = leafMat(hex, 0.92);
    add(CROWN, a, 0, 0.11, 0, 0.06, 0.055, 0.06);
    add(CROWN, b, (r(1) - 0.5) * 0.05, 0.13 + r(2) * 0.02, (r(3) - 0.5) * 0.05, 0.042, 0.04, 0.042);
    add(CROWN, a, (r(4) - 0.5) * 0.06, 0.09, (r(5) - 0.5) * 0.06, 0.04, 0.035, 0.04);
  }
  g.rotation.y = r(6) * Math.PI * 2;
  return g;
}

// Muratura a conci di pietra (fortini, castello, mura)
const stoneMats = new Map<string, THREE.MeshStandardMaterial>();
export function stoneMaterial(hex: string): THREE.MeshStandardMaterial {
  let m = stoneMats.get(hex);
  if (m) return m;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d');
  if (ctx) {
    const base = new THREE.Color(hex);
    ctx.fillStyle = '#' + base.clone().multiplyScalar(0.55).getHexString();
    ctx.fillRect(0, 0, S, S);
    const rowH = 16;
    for (let r = 0; r < S / rowH; r++) {
      let x = r % 2 ? -12 : 0;
      while (x < S) {
        const w = 20 + ((r * 7 + x) % 3) * 6;
        const k = 0.82 + (((r * 13 + x * 7) % 11) / 11) * 0.3;
        ctx.fillStyle = '#' + base.clone().multiplyScalar(k).getHexString();
        ctx.fillRect(x + 1, r * rowH + 1, w - 2, rowH - 2);
        x += w;
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.92 });
  stoneMats.set(hex, m);
  return m;
}

// Tetto a coppi chiaro e neutro, tinto con il colore del tetto dipinto
let roofGrey: { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } | null = null;
function roofTiles(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  if (roofGrey) return roofGrey;
  const S = 128;
  const make = (bump: boolean): THREE.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = bump ? '#202020' : '#b8b8b8';
      ctx.fillRect(0, 0, S, S);
      const cols = 8, rows = 8;
      for (let r = 0; r < rows; r++) {
        for (let k = 0; k < cols; k++) {
          const x = k * (S / cols) + (r % 2 ? S / cols / 2 : 0);
          const y = r * (S / rows);
          const g = ctx.createLinearGradient(x, 0, x + S / cols, 0);
          const v = bump ? 255 : 205 + (((r * 31 + k * 17) % 9) - 4) * 6;
          g.addColorStop(0, `rgb(${v * 0.62},${v * 0.62},${v * 0.62})`);
          g.addColorStop(0.5, `rgb(${v},${v},${v})`);
          g.addColorStop(1, `rgb(${v * 0.62},${v * 0.62},${v * 0.62})`);
          ctx.fillStyle = g;
          ctx.fillRect(x + 1, y, S / cols - 2, S / rows - 1);
          if (x + S / cols > S) ctx.fillRect(x - S + 1, y, S / cols - 2, S / rows - 1);
        }
      }
    }
    const t = new THREE.CanvasTexture(c);
    if (!bump) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };
  roofGrey = { map: make(false), bump: make(true) };
  return roofGrey;
}

const roofMats = new Map<string, THREE.MeshStandardMaterial>();
export function tintedRoof(hex: string): THREE.MeshStandardMaterial {
  const c = new THREE.Color(hex);
  const m = Math.max(c.r, c.g, c.b, 0.01);
  // stessa tinta, più luminosa (quello dipinto è in ombra), pochi toni
  const k = Math.min(1.25, 0.92 / m);
  const q = (v: number): number => Math.min(1, Math.round(v * k * 10) / 10);
  const tint = new THREE.Color(q(c.r), q(c.g), q(c.b));
  const key = tint.getHexString();
  let mat = roofMats.get(key);
  if (!mat) {
    const t = roofTiles();
    mat = new THREE.MeshStandardMaterial({ color: tint, map: t.map, bumpMap: t.bump, bumpScale: 0.6, roughness: 0.8 });
    roofMats.set(key, mat);
  }
  return mat;
}

export function villageLighting(data: DioramaData, ground: THREE.MeshStandardMaterial): void {
  const size = 512;
  const canvas = () => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    return c.getContext('2d')!;
  };
  const shade = canvas(), glow = canvas();
  shade.fillStyle = '#fff';
  shade.fillRect(0, 0, size, size);
  glow.fillStyle = '#000';
  glow.fillRect(0, 0, size, size);
  glow.globalCompositeOperation = 'lighter';
  function spot(ctx: CanvasRenderingContext2D, x: number, z: number, r: number, color: string) {
    const cx = (x + HALF) * size / 9, cy = (z + HALF) * size / 9;
    const radius = r * size / 9;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    g.addColorStop(0, color);
    g.addColorStop(1, 'transparent');
    ctx.fillStyle = g;
    ctx.fillRect(cx - radius, cy - radius, 2 * radius, 2 * radius);
  }
  for (const [x, z, s] of data.trees) spot(shade, x, z, s * 0.18, '#0000009e');
  for (const [x, z, w, d] of data.houses) {
    const r = Math.max(0.25, w, d);
    spot(shade, x, z, r, '#000000bf');
    spot(glow, x, z, r * 1.65, '#ff962e94');
  }
  ground.aoMap = new THREE.CanvasTexture(shade.canvas);
  ground.aoMapIntensity = 0.82;
  ground.emissiveMap = new THREE.CanvasTexture(glow.canvas);
  ground.emissive.setHex(0xffaf54);
  ground.emissiveIntensity = 0;
}

export function shoals(t: Terrain): THREE.DataTexture {
  const n = t.n;
  const distance = Float32Array.from(t.w, wet => wet ? n : 0);
  for (const step of [1, -1]) {
    for (let i = 0; i < distance.length; i++) {
      const k = step > 0 ? i : distance.length - i - 1;
      const x = k % n;
      if (x > 0 && x < n - 1) distance[k] = Math.min(distance[k], distance[k - step] + 1);
      const above = k - step * n;
      if (above >= 0 && above < distance.length) distance[k] = Math.min(distance[k], distance[above] + 1);
    }
  }
  const bytes = new Uint8Array(n * n * 4);
  for (let k = 0; k < distance.length; k++) {
    const d = distance[k];
    const shelf = Math.exp(-d / 5);
    const foam = Math.max(0, 1 - d / 2.4);
    const offset = ((n - 1 - Math.floor(k / n)) * n + k % n) * 4;
    bytes[offset] = 9 + 45 * shelf + 150 * foam;
    bytes[offset + 1] = 99 + 140 * shelf;
    bytes[offset + 2] = 176 + 79 * shelf;
    bytes[offset + 3] = 255;
  }
  const texture = new THREE.DataTexture(bytes, n, n);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function boatWake(): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    for (let i = 0; i < 80; i++) {
      const u = i / 80;
      const x = 241 - u * 230;
      const z = 64 + side * (11 + u * 36 + Math.sin(i * 5.3) * 7);
      ctx.strokeStyle = `rgba(203, 254, 255, ${(1 - u) * 0.56})`;
      ctx.lineWidth = 2 + i % 4;
      ctx.beginPath();
      ctx.moveTo(x, z);
      ctx.lineTo(x - 9, z + side * 2);
      ctx.stroke();
    }
  }
  const wake = new THREE.Mesh(
    new THREE.PlaneGeometry(0.59, 0.34).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }),
  );
  wake.position.set(-0.31, 0.036, 0);
  wake.renderOrder = 3;
  return wake;
}
