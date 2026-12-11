// Diorama urbano realistico HD+ (v2) per Gioco Folle!:
// edifici monumentali molto più grandi e dettagliati (case con abbaini/balconi/portici/tegole 3D,
// Grand Hotel a 3 livelli con colonnato e insegna luminosa, Campanile 2.55u con orologio HD,
// palazzi storici, torre Art Déco, borgo con botteghe e panni stesi, darsena, faro e scritta fluttuante "Gioco FOLLE!").
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  cardDeckTexture,
  clockTowerTex,
  floatingSignTextures,
  hotelSignTex,
  realisticFacadeTextures,
  roofTileTextures,
} from './boardTextures';
import { boardArt } from '../boardArt';
import bannerVenti from '../../assets/images/striscione_venti.webp';
import {
  artX,
  villageLighting,
  boatWake,
  shoals,
  deckMesh,
  dioramaData,
  gableGeometry,
  makeTree,
  stoneMaterial,
  tintedRoof,
  skirtMesh,
  terrainMesh,
  Terrain,
  waterMesh,
  waterNormals,
  type DioramaData,
  type TreeKind,
} from './diorama';

// ---------- Materiali condivisi che si illuminano automaticamente di notte ----------
const nightMaterials: THREE.MeshStandardMaterial[] = [];
const facadeCache = new Map<string, THREE.MeshStandardMaterial>();

function makeLitFacade(
  wallHex: string,
  shutterHex: string,
  cols: number,
  rows: number,
  door: boolean,
  seed: number,
  groundStyle: 'stone' | 'shop' | 'arcade' = 'stone',
): THREE.MeshStandardMaterial {
  const key = `${wallHex}|${shutterHex}|${cols}|${rows}|${door ? 1 : 0}|${seed}|${groundStyle}`;
  const cached = facadeCache.get(key);
  if (cached) return cached;
  const { map, glow, bump } = realisticFacadeTextures(wallHex, shutterHex, cols, rows, door, seed, groundStyle);
  const m = new THREE.MeshStandardMaterial({
    map,
    bumpMap: bump,
    bumpScale: 0.015,
    emissiveMap: glow,
    emissive: new THREE.Color(0xffd27a),
    emissiveIntensity: 0,
    roughness: 0.78,
    metalness: 0.04,
  });
  facadeCache.set(key, m);
  nightMaterials.push(m);
  return m;
}

// Materiali tetti con texture & bump map realistiche (coppi in terracotta, ardesia, rame)
let roofTerracottaMat: THREE.MeshStandardMaterial | null = null;
let roofTerracottaDarkMat: THREE.MeshStandardMaterial | null = null;
let roofSlateMat: THREE.MeshStandardMaterial | null = null;
let roofCopperMat: THREE.MeshStandardMaterial | null = null;
let porchLanternMat: THREE.MeshStandardMaterial | null = null;
let hotelSignMat: THREE.MeshStandardMaterial | null = null;

function getRoofMats() {
  if (!roofTerracottaMat) {
    const tc = roofTileTextures('terracotta');
    const sl = roofTileTextures('slate');
    const cp = roofTileTextures('copper');
    roofTerracottaMat = new THREE.MeshStandardMaterial({ map: tc.map, bumpMap: tc.bump, bumpScale: 0.025, roughness: 0.74 });
    roofTerracottaDarkMat = new THREE.MeshStandardMaterial({ color: 0xdca898, map: tc.map, bumpMap: tc.bump, bumpScale: 0.025, roughness: 0.76 });
    roofSlateMat = new THREE.MeshStandardMaterial({ map: sl.map, bumpMap: sl.bump, bumpScale: 0.02, roughness: 0.58, metalness: 0.18 });
    roofCopperMat = new THREE.MeshStandardMaterial({ map: cp.map, bumpMap: cp.bump, bumpScale: 0.016, roughness: 0.42, metalness: 0.52 });
  }
  return {
    terracotta: roofTerracottaMat!,
    terracottaDark: roofTerracottaDarkMat!,
    slate: roofSlateMat!,
    copper: roofCopperMat!,
  };
}

function getPorchLanternMat(): THREE.MeshStandardMaterial {
  if (!porchLanternMat) {
    porchLanternMat = new THREE.MeshStandardMaterial({
      color: 0xfff6d6,
      emissive: 0xffc857,
      emissiveIntensity: 0.25,
      roughness: 0.2,
    });
    nightMaterials.push(porchLanternMat);
  }
  return porchLanternMat;
}

function getHotelSignMat(): THREE.MeshStandardMaterial {
  if (!hotelSignMat) {
    const tex = hotelSignTex();
    hotelSignMat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xffe082),
      emissiveIntensity: 0.35,
      roughness: 0.3,
    });
    nightMaterials.push(hotelSignMat);
  }
  return hotelSignMat;
}

const HOUSE_PALETTES = [
  { wall: '#f3e6cf', shutter: '#2a6445', roof: 'terracotta' as const },
  { wall: '#ecd1a2', shutter: '#543b28', roof: 'terracottaDark' as const },
  { wall: '#e8cbc2', shutter: '#324861', roof: 'slate' as const },
  { wall: '#dce4d2', shutter: '#5c4632', roof: 'terracotta' as const },
];

let houseWallMats: THREE.MeshStandardMaterial[] | null = null;
let hotelBaseMat: THREE.MeshStandardMaterial | null = null;
let hotelMidMat: THREE.MeshStandardMaterial | null = null;
let hotelTopMat: THREE.MeshStandardMaterial | null = null;

function getHouseWallMats(): THREE.MeshStandardMaterial[] {
  if (!houseWallMats) {
    houseWallMats = HOUSE_PALETTES.map((p, i) => makeLitFacade(p.wall, p.shutter, 2, 2, true, i + 1, 'stone'));
  }
  return houseWallMats;
}

function getHotelMats() {
  if (!hotelBaseMat) {
    hotelBaseMat = makeLitFacade('#e9e0ce', '#26384a', 5, 2, true, 11, 'arcade');
    hotelMidMat = makeLitFacade('#f2ead9', '#26384a', 5, 2, false, 17, 'stone');
    hotelTopMat = makeLitFacade('#f7f1e3', '#26384a', 4, 2, false, 23, 'stone');
  }
  return { base: hotelBaseMat!, mid: hotelMidMat!, top: hotelTopMat! };
}

const STONE_PLINTH = new THREE.MeshStandardMaterial({ color: 0xc9c1b2, roughness: 0.84 });
const STONE_LIGHT = new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 0.78 });
const DARK_IRON = new THREE.MeshStandardMaterial({ color: 0x242a32, roughness: 0.42, metalness: 0.78 });
const BRASS_TRIM = new THREE.MeshStandardMaterial({ color: 0xd9a74a, roughness: 0.24, metalness: 0.92 });
const HEDGE_MAT = new THREE.MeshStandardMaterial({ color: 0x357439, roughness: 0.9 });
const BRICK_MAT = new THREE.MeshStandardMaterial({ color: 0x9c4632, roughness: 0.85 });
const WOOD_MAT = new THREE.MeshStandardMaterial({ color: 0x764724, roughness: 0.76 });
const GLASS_DARK = new THREE.MeshStandardMaterial({ color: 0x1e2e40, roughness: 0.14, metalness: 0.45 });

function makeGableRoof(w: number, h: number, d: number, mat: THREE.Material): THREE.Mesh {
  const sh = new THREE.Shape();
  sh.moveTo(-w / 2, 0);
  sh.lineTo(w / 2, 0);
  sh.lineTo(0, h);
  sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false });
  geo.translate(0, 0, -d / 2);
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// Balcone 3D realistico in pietra con ringhiera in ferro battuto e fioriera opzionale
function makeBalcony(w: number, depth: number, withFlowers = true): THREE.Group {
  const g = new THREE.Group();
  const slab = new THREE.Mesh(new THREE.BoxGeometry(w, 0.018, depth), STONE_LIGHT);
  slab.castShadow = slab.receiveShadow = true;
  g.add(slab);
  // Mensole in pietra sotto la soletta
  for (const sx of [-w * 0.34, w * 0.34]) {
    const corbel = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.022, depth * 0.7), STONE_PLINTH);
    corbel.position.set(sx, -0.016, -depth * 0.12);
    g.add(corbel);
  }
  // Corrimano e montanti in ferro battuto
  const railH = 0.048;
  const topFront = new THREE.Mesh(new THREE.BoxGeometry(w, 0.008, 0.008), DARK_IRON);
  topFront.position.set(0, railH, depth / 2 - 0.005);
  const topL = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, depth), DARK_IRON);
  topL.position.set(-w / 2 + 0.005, railH, 0);
  const topR = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, depth), DARK_IRON);
  topR.position.set(w / 2 - 0.005, railH, 0);
  g.add(topFront, topL, topR);

  const bars = Math.max(4, Math.round(w / 0.032));
  for (let i = 0; i <= bars; i++) {
    const bx = -w / 2 + 0.006 + (i / bars) * (w - 0.012);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.005, railH, 0.005), DARK_IRON);
    bar.position.set(bx, railH / 2, depth / 2 - 0.005);
    g.add(bar);
  }
  if (withFlowers) {
    const pot = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 0.018, 0.02), BRICK_MAT);
    pot.position.set(0, 0.018, depth / 2 - 0.012);
    const bush = new THREE.Mesh(new THREE.BoxGeometry(w * 0.58, 0.02, 0.024), HEDGE_MAT);
    bush.position.set(0, 0.032, depth / 2 - 0.012);
    g.add(pot, bush);
    const flCols = [0xe11d48, 0xf59e0b, 0xf472b6];
    for (let k = -1; k <= 1; k++) {
      const fl = new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 6), new THREE.MeshStandardMaterial({ color: flCols[(k + 1) % 3], roughness: 0.7 }));
      fl.position.set(k * w * 0.16, 0.044, depth / 2 - 0.008);
      g.add(fl);
    }
  }
  return g;
}

// Abbaino 3D (dormer window) da innestare sui tetti a falde / mansarde
function makeDormer(roofMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.072, 0.09), STONE_LIGHT);
  body.castShadow = true;
  const win = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.048, 0.014), getPorchLanternMat());
  win.position.set(0, 0.004, 0.042);
  const roof = makeGableRoof(0.098, 0.044, 0.105, roofMat);
  roof.position.set(0, 0.036, 0);
  g.add(body, win, roof);
  return g;
}

// Comignolo realistico in mattoni con cappello e doppi fumaioli in terracotta
function makeChimney(height: number, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.042 * scale, height, 0.042 * scale), BRICK_MAT);
  shaft.position.y = height / 2;
  const cap = new THREE.Mesh(new THREE.BoxGeometry(0.056 * scale, 0.014 * scale, 0.056 * scale), STONE_PLINTH);
  cap.position.y = height + 0.006 * scale;
  shaft.castShadow = cap.castShadow = true;
  g.add(shaft, cap);
  for (const sx of [-0.011 * scale, 0.011 * scale]) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.007 * scale, 0.009 * scale, 0.022 * scale, 8), BRICK_MAT);
    pot.position.set(sx, height + 0.02 * scale, 0);
    g.add(pot);
  }
  return g;
}

// ---------- CASE REALISTICHE HD+ (proporzionate per 4 case nitide senza sovrapposizioni sui tetti né sulle pedine!) ----------
export function makeHouse(variant = 0, ownerColor?: string): THREE.Group {
  const g = new THREE.Group();
  const idx = Math.abs(variant) % HOUSE_PALETTES.length;
  const pal = HOUSE_PALETTES[idx];
  const wallMat = getHouseWallMats()[idx];
  const roofs = getRoofMats();
  const roofMat = roofs[pal.roof];

  // Zoccolo in pietra + gradino d'ingresso (ingombro X <= 0.206, Z in [-0.102 .. +0.122])
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.032, 0.175), STONE_PLINTH);
  plinth.position.y = 0.016;
  const step = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.016, 0.034), STONE_LIGHT);
  step.position.set(0, 0.008, 0.1);

  // Corpo principale slanciato a 2 piani
  const walls = new THREE.Mesh(new THREE.BoxGeometry(0.176, 0.215, 0.162), wallMat);
  walls.position.y = 0.138;
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(0.192, 0.016, 0.178), STONE_LIGHT);
  cornice.position.y = 0.25;

  // Tetto realistico con tegole 3D (larghezza 0.204 < 0.22 passo tra 4 case -> ZERO sovrapposizione!)
  let roof: THREE.Mesh;
  if (idx % 2 === 0) {
    roof = makeGableRoof(0.204, 0.105, 0.196, roofMat);
    roof.position.y = 0.258;
    const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.202, 8), BRICK_MAT);
    ridge.rotation.x = Math.PI / 2;
    ridge.position.y = 0.363;
    g.add(ridge);
    // Abbaino orientato CORRETTAMENTE verso l'esterno (falda sinistra x < 0 -> rotation.y = -PI/2!)
    const dorm = makeDormer(roofMat);
    dorm.scale.setScalar(0.68);
    dorm.position.set(-0.044, 0.296, 0.022);
    dorm.rotation.y = -Math.PI / 2;
    g.add(dorm);
  } else {
    roof = new THREE.Mesh(new THREE.ConeGeometry(0.144, 0.112, 4), roofMat);
    roof.position.y = 0.314;
    roof.rotation.y = Math.PI / 4;
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 8), BRASS_TRIM);
    finial.position.y = 0.372;
    g.add(finial);
  }

  // Comignolo dettagliato con doppi fumaioli
  const chim = makeChimney(0.09, 0.78);
  chim.position.set(0.048, 0.275, -0.038);
  g.add(chim);

  // Portico d'ingresso compatto con 2 colonnine e lanterna calda
  const porchRoof = makeGableRoof(0.08, 0.028, 0.044, roofMat);
  porchRoof.position.set(0, 0.114, 0.098);
  for (const sx of [-0.03, 0.03]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0075, 0.088, 8), STONE_LIGHT);
    col.position.set(sx, 0.07, 0.11);
    col.castShadow = true;
    g.add(col);
  }
  const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.01, 8, 8), getPorchLanternMat());
  lantern.position.set(0.022, 0.1, 0.09);
  g.add(lantern);

  // Balconcino in ferro battuto fiorito al piano superiore
  const balc = makeBalcony(0.086, 0.032, true);
  balc.position.set(0, 0.15, 0.092);
  g.add(balc);

  // Siepi ai lati dell'ingresso
  for (const sx of [-0.06, 0.06]) {
    const hedge = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.03, 0.024), HEDGE_MAT);
    hedge.position.set(sx, 0.022, 0.098);
    hedge.castShadow = true;
    g.add(hedge);
  }

  for (const m of [plinth, step, walls, cornice, roof, porchRoof]) {
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }

  if (ownerColor) {
    const crest = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.015, 0.012), new THREE.MeshStandardMaterial({ color: ownerColor, roughness: 0.35 }));
    crest.position.set(0, 0.114, 0.122);
    g.add(crest);
  }
  // tanti pezzi piccoli: uniti per materiale si disegnano molto più in fretta
  mergeStatic(g);
  return g;
}

// ---------- GRAND HOTEL MONUMENTALE HD+ (3 livelli, colonnato, 4 balconi, 3 abbaini, insegna luminosa — 100% entro la fascia!) ----------
export function makeHotel(ownerColor?: string): THREE.Group {
  const g = new THREE.Group();
  const { base: baseMat, mid: midMat, top: topMat } = getHotelMats();
  const roofs = getRoofMats();
  const awningColor = ownerColor ?? '#b91c1c';
  const awningMat = new THREE.MeshStandardMaterial({ color: awningColor, roughness: 0.42 });

  // Basamento (w=0.70, d=0.25 -> centrato a z=-0.35: retro a -0.475 dentro la casella, fronte gradini a -0.185!)
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, 0.25), STONE_PLINTH);
  plinth.position.y = 0.025;
  const stairs = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.026, 0.065), STONE_LIGHT);
  stairs.position.set(0, 0.013, 0.145);

  // 1° livello: Piano terra & mezzanino
  const tier1 = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.25, 0.22), baseMat);
  tier1.position.y = 0.175;
  const corn1 = new THREE.Mesh(new THREE.BoxGeometry(0.685, 0.026, 0.25), STONE_LIGHT);
  corn1.position.y = 0.308;

  // 2° livello: Piano nobile
  const tier2 = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.23, 0.2), midMat);
  tier2.position.y = 0.435;
  const corn2 = new THREE.Mesh(new THREE.BoxGeometry(0.635, 0.026, 0.23), STONE_LIGHT);
  corn2.position.y = 0.558;

  // 3° livello: Attico suite
  const tier3 = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.17, 0.175), topMat);
  tier3.position.y = 0.655;
  const corn3 = new THREE.Mesh(new THREE.BoxGeometry(0.555, 0.024, 0.205), STONE_LIGHT);
  corn3.position.y = 0.748;

  // 4 Lesene angolari in pietra chiara
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pil = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.52, 0.036), STONE_LIGHT);
      pil.position.set(sx * 0.315, 0.305, sz * 0.102);
      pil.castShadow = true;
      g.add(pil);
    }
  }

  // Tetto mansardato in rame ossidato con 3 abbaini 3D e coronamento in ottone
  const mansard = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.32, 0.145, 4), roofs.copper);
  mansard.position.y = 0.83;
  mansard.rotation.y = Math.PI / 4;
  mansard.scale.set(1.22, 1, 0.46);
  const roofDeck = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.024, 0.135), BRASS_TRIM);
  roofDeck.position.y = 0.905;

  for (const dx of [-0.14, 0, 0.14]) {
    const dorm = makeDormer(roofs.slate);
    dorm.scale.setScalar(0.75);
    dorm.position.set(dx, 0.8, 0.072);
    g.add(dorm);
  }

  // Insegna luminosa "GRAND HOTEL" sulla sommità
  const signFrame = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.09, 0.028), BRASS_TRIM);
  signFrame.position.set(0, 0.96, 0.035);
  const signFront = new THREE.Mesh(new THREE.PlaneGeometry(0.33, 0.074), getHotelSignMat());
  signFront.position.set(0, 0.96, 0.051);
  const signBack = new THREE.Mesh(new THREE.PlaneGeometry(0.33, 0.074), getHotelSignMat());
  signBack.position.set(0, 0.96, 0.019);
  signBack.rotation.y = Math.PI;
  g.add(signFrame, signFront, signBack);

  // Colonnato d'ingresso Grand Hotel con pensilina, tappeto e 2 lanterne
  const marquee = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.034, 0.078), awningMat);
  marquee.position.set(0, 0.15, 0.138);
  const marqueeTrim = new THREE.Mesh(new THREE.BoxGeometry(0.252, 0.011, 0.084), BRASS_TRIM);
  marqueeTrim.position.set(0, 0.168, 0.138);
  const carpet = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.008, 0.085), awningMat);
  carpet.position.set(0, 0.052, 0.142);
  for (const sx of [-0.1, -0.045, 0.045, 0.1]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.012, 0.105, 10), STONE_LIGHT);
    col.position.set(sx, 0.098, 0.165);
    col.castShadow = true;
    g.add(col);
  }
  for (const sx of [-0.105, 0.105]) {
    const sconce = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), getPorchLanternMat());
    sconce.position.set(sx, 0.13, 0.118);
    g.add(sconce);
  }

  // 4 balconi 3D in ferro battuto fioriti aderenti alle facciate
  for (const bx of [-0.18, 0.18]) {
    const b1 = makeBalcony(0.14, 0.042, true);
    b1.position.set(bx, 0.34, 0.116);
    const b2 = makeBalcony(0.12, 0.038, false);
    b2.position.set(bx * 0.85, 0.58, 0.102);
    g.add(b1, b2);
  }

  for (const cx of [-0.15, 0.15]) {
    const ch = makeChimney(0.1, 0.85);
    ch.position.set(cx, 0.85, -0.042);
    g.add(ch);
  }
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.009, 0.17, 8), BRASS_TRIM);
  pole.position.set(0, 1.075, 0.035);
  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.06, 0.008), awningMat);
  flag.position.set(0.06, 1.125, 0.035);

  for (const m of [plinth, stairs, tier1, corn1, tier2, corn2, tier3, corn3, mansard, roofDeck, marquee, marqueeTrim, carpet, pole, flag]) {
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }
  // tanti pezzi piccoli: uniti per materiale si disegnano molto più in fretta
  mergeStatic(g);
  return g;
}

// ---------- Generatore deterministico ----------
function rand(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const LAKE = { x: 2.18, z: 2.18, r: 1.28 };
export const PARK = { x: -2.1, z: -2.1 };

// Tabelloni illustrati: il centro è il disegno (vedi boardArt.ts) e sopra spuntano pochi pezzi 3D
// messi esattamente sopra quelli dipinti. Le misure sono in pixel dell'illustrazione (1024×1024).
export const ILLUSTRATED_BOARDS = ['lago', 'alpi', 'venti'] as const;

// Un pezzo che si muove da solo (funivia, trenino…): ogni fotogramma riceve il tempo trascorso.
interface Mover {
  obj: THREE.Object3D;
  step: (time: number) => void;
}

interface RoadCar {
  mesh: THREE.Group;
  t: number;
  speed: number;
  lane: number;
}

// Chiave di un materiale: due materiali con gli stessi valori (creati uguali in punti diversi) si disegnano insieme.
function matKey(mat: THREE.Material, keep: Set<THREE.Material>): string {
  const m = mat as THREE.MeshPhysicalMaterial;
  if (keep.has(mat) || !(m.isMeshStandardMaterial || (mat as THREE.MeshBasicMaterial).isMeshBasicMaterial)) return mat.uuid;
  const tex = (t: THREE.Texture | null | undefined) => t?.uuid ?? '';
  return [
    m.type, m.color?.getHex(), m.emissive?.getHex(), m.emissiveIntensity, m.roughness, m.metalness, m.clearcoat, m.clearcoatRoughness,
    m.transparent, m.opacity, m.side, m.depthWrite, m.flatShading, tex(m.map), tex(m.bumpMap), m.bumpScale, tex(m.emissiveMap),
    tex(m.normalMap), tex(m.roughnessMap), tex(m.alphaMap), m.envMapIntensity, m.toneMapped,
  ].join(',');
}

// Unisce i pezzi fermi di un gruppo in una geometria per materiale (stessa resa, molte meno chiamate
// di disegno). Gli oggetti in "moving" (e quello che contengono) restano come sono; i materiali in
// "keep" e quelli che si accendono di notte non vengono scambiati con altri dagli stessi valori.
export function mergeStatic(root: THREE.Object3D, moving = new Set<THREE.Object3D>(), keep = new Set<THREE.Material>()): void {
  for (const m of nightMaterials) keep.add(m);
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const buckets = new Map<string, { mat: THREE.Material; cast: boolean; geos: THREE.BufferGeometry[] }>();
  const baked: THREE.Mesh[] = [];
  const visit = (o: THREE.Object3D): void => {
    if (moving.has(o)) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && !(m as unknown as THREE.InstancedMesh).isInstancedMesh && !Array.isArray(m.material) && m.visible) {
      const src = m.geometry;
      let g = src.index ? src.toNonIndexed() : src.clone();
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      g.morphAttributes = {};
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      if (m.matrixWorld.determinant() < 0) g = flipWinding(g);
      const key = `${matKey(m.material, keep)}|${m.castShadow}`;
      let b = buckets.get(key);
      if (!b) buckets.set(key, (b = { mat: m.material, cast: m.castShadow, geos: [] }));
      b.geos.push(g);
      baked.push(m);
    }
    for (const c of [...o.children]) visit(c);
  };
  visit(root);
  for (const m of baked) {
    m.removeFromParent();
    m.geometry.dispose();
  }
  for (const b of buckets.values()) {
    const merged = mergeGeometries(b.geos, false);
    for (const g of b.geos) g.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, b.mat);
    mesh.castShadow = b.cast;
    mesh.receiveShadow = true;
    root.add(mesh);
  }
  // i gruppi rimasti vuoti si tolgono
  const empty: THREE.Object3D[] = [];
  root.traverse((o) => {
    if (o !== root && o.type === 'Group' && o.children.length === 0 && !moving.has(o)) empty.push(o);
  });
  for (const o of empty) o.removeFromParent();
}

// Inverte l'ordine dei vertici dei triangoli (serve quando un pezzo era specchiato con una scala negativa).
function flipWinding(g: THREE.BufferGeometry): THREE.BufferGeometry {
  for (const name of Object.keys(g.attributes)) {
    const attr = g.attributes[name] as THREE.BufferAttribute;
    const n = attr.itemSize;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < attr.count; i += 3) {
      for (let k = 0; k < n; k++) {
        const a = arr[(i + 1) * n + k];
        arr[(i + 1) * n + k] = arr[(i + 2) * n + k];
        arr[(i + 2) * n + k] = a;
      }
    }
    attr.needsUpdate = true;
  }
  return g;
}

interface SkyBird {
  root: THREE.Group;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
  radius: number;
  speed: number;
  phase: number;
  height: number;
  centerX: number;
  centerZ: number;
}

interface SmokePuff {
  mesh: THREE.Mesh;
  origin: THREE.Vector3;
  phase: number;
  speed: number;
}

interface CloudCluster {
  group: THREE.Group;
  radius: number;
  speed: number;
  angle: number;
  height: number;
}

export class City {
  readonly group = new THREE.Group();
  private readonly boardId: string;
  private lampMat = new THREE.MeshStandardMaterial({ color: 0xfff5d6, emissive: 0xffcc66, emissiveIntensity: 0.15, roughness: 0.2 });
  private haloMat = new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0, depthWrite: false });
  private groundMat?: THREE.MeshStandardMaterial;
  private wakes: THREE.Mesh[] = [];
  private waterMat: THREE.MeshStandardMaterial;
  readonly signGroup = new THREE.Group();
  private signSparks: THREE.Mesh[] = [];
  private signBeamMat: THREE.MeshBasicMaterial;
  private boats: THREE.Object3D[] = [];
  private fountainDrops: { mesh: THREE.Mesh; phase: number; angle: number; radius: number }[] = [];
  private fountainAt = { x: PARK.x, z: PARK.z, y: 0.52 };
  private lighthouseBeam: THREE.Group | null = null;
  private towerBeacon: THREE.Mesh | null = null;
  private policeBeacons: { blue: THREE.MeshStandardMaterial; red: THREE.MeshStandardMaterial } | null = null;
  private trafficLights: { red: THREE.MeshStandardMaterial; amber: THREE.MeshStandardMaterial; green: THREE.MeshStandardMaterial } | null = null;
  private cars: RoadCar[] = [];
  private lamps: THREE.Object3D[] = [];
  private carLightsMat = new THREE.MeshStandardMaterial({ color: 0xfff9db, emissive: 0xffe082, emissiveIntensity: 0.2 });
  private ferrisRotor: THREE.Group | null = null;
  private ferrisCabins: THREE.Group[] = [];
  private windmillBlades: THREE.Group | null = null;
  private balloonGroup: THREE.Group | null = null;
  private balloonBurnerMat: THREE.MeshStandardMaterial | null = null;
  private birds: SkyBird[] = [];
  private clouds: CloudCluster[] = [];
  private cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0, transparent: true, opacity: 0.86 });
  private smokePuffs: SmokePuff[] = [];
  // tabelloni illustrati: dove girano le barche, mulini in più, pezzi che si muovono da soli
  private boatOrbit = { x: LAKE.x, z: LAKE.z, radii: [LAKE.r * 0.58, LAKE.r * 0.42, LAKE.r * 0.26] };
  private boatPaths: THREE.CatmullRomCurve3[] = [];
  private terrain: Terrain | null = null;
  private draws: { mesh: THREE.Mesh; start: THREE.Vector3; progress: number }[] = [];
  private artMat: THREE.MeshStandardMaterial | null = null;
  private dayWater: number;
  private rotors: THREE.Group[] = [];
  private movers: Mover[] = [];
  private chimneys: THREE.Vector3[] = [
    new THREE.Vector3(1.14, 0.72, 3.06), // Club Nautico
    new THREE.Vector3(-2.95, 1.56, 2.02), // Borgo Vecchio
    new THREE.Vector3(3.15, 1.66, -1.22), // Centro Storico
  ];
  private smokeMat = new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.95, transparent: true, opacity: 0.36, depthWrite: false });
  private waterRipples: { mesh: THREE.Mesh; phase: number }[] = [];
  private rippleMat = new THREE.MeshBasicMaterial({ color: 0xe6f6ff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
  private sunMesh: THREE.Mesh;
  private moonMesh: THREE.Mesh;
  private starsMat: THREE.PointsMaterial;
  private time = 0;
  private nightWater = new THREE.Color(0x19587c);
  private boatPoint = new THREE.Vector3();
  private boatDirection = new THREE.Vector3();

  constructor(boardId = 'citta') {
    this.boardId = boardId;
    const rnd = rand(2026);
    const waterHex = boardId === 'isola' ? 0x22a6c4 : boardId === 'valle' ? 0x2c7ea6 : boardId === 'alpi' ? 0x8fd0e0 : boardId === 'venti' ? 0x57f4e3 : boardId === 'lago' ? 0x71d2cf : 0x2a84be;
    this.dayWater = waterHex;
    this.waterMat = new THREE.MeshStandardMaterial({
      color: waterHex,
      roughness: 0.14,
      metalness: 0.35,
      transparent: true,
      opacity: 0.89,
    });
    this.signBeamMat = new THREE.MeshBasicMaterial({
      color: 0xffe082,
      transparent: true,
      opacity: 0.04,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    if ((ILLUSTRATED_BOARDS as readonly string[]).includes(boardId)) {
      // il disegno fa già da città: niente quartieri costruiti, solo i pezzi 3D del tema
      this.buildIllustrated(boardId);
    } else {
      this.buildPark(rnd);
      this.buildLake();
      this.buildHistoricDistrict(rnd);
      this.buildMarketDistrict(rnd);
      this.buildSignatureLandmark();
      this.buildCentralPlazaAndDecks();
      this.buildStreetLamps();
      this.buildTrafficCars();
    }
    if (!this.terrain) this.buildFloatingSign();
    this.buildCornerLandmarks();
    this.buildHotAirBalloon();
    this.buildBirds(rnd);
    this.buildClouds(rnd);
    this.buildSmokePuffs();

    // Sole, Luna e campo stellare
    this.sunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 20, 16),
      new THREE.MeshBasicMaterial({ color: 0xfff3b0 }),
    );
    this.moonMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.68, 20, 16),
      new THREE.MeshBasicMaterial({ color: 0xdbeafe }),
    );
    this.group.add(this.sunMesh, this.moonMesh);

    const starPos: number[] = [];
    for (let i = 0; i < 420; i++) {
      const th = rnd() * Math.PI * 2;
      const ph = Math.acos(0.15 + rnd() * 0.85);
      const R = 36 + rnd() * 8;
      starPos.push(Math.sin(ph) * Math.cos(th) * R, Math.cos(ph) * R, Math.sin(ph) * Math.sin(th) * R);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
    this.starsMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.24, transparent: true, opacity: 0, depthWrite: false });
    this.group.add(new THREE.Points(starGeo, this.starsMat));
    this.bakeStatic();
    this.update(0, false);
  }

  // La città ha centinaia di pezzi fermi: disegnarli uno per uno rallenta molto i dispositivi deboli.
  // Si uniscono in una sola geometria per materiale; restano a parte le cose che si muovono.
  private bakeStatic(): void {
    const moving = new Set<THREE.Object3D>([
      this.signGroup,
      this.sunMesh,
      this.moonMesh,
      ...this.boats,
      ...this.draws.map(d => d.mesh),
      ...this.lamps,
      ...this.cars.map((c) => c.mesh),
      ...this.fountainDrops.map((d) => d.mesh),
      ...this.birds.map((b) => b.root),
      ...this.clouds.map((c) => c.group),
      ...this.smokePuffs.map((s) => s.mesh),
      ...this.waterRipples.map((w) => w.mesh),
      ...(this.lighthouseBeam ? [this.lighthouseBeam] : []),
      ...(this.towerBeacon ? [this.towerBeacon] : []),
      ...(this.ferrisRotor ? [this.ferrisRotor] : []),
      ...(this.windmillBlades ? [this.windmillBlades] : []),
      ...(this.balloonGroup ? [this.balloonGroup] : []),
      ...this.rotors,
      ...this.movers.map((m) => m.obj),
    ]);
    // materiali che cambiano da soli (lampeggianti, semafori, nuvole…): non si scambiano con altri uguali
    const keep = new Set<THREE.Material>([
      this.lampMat,
      this.haloMat,
      this.waterMat,
      this.signBeamMat,
      this.carLightsMat,
      this.cloudMat,
      this.smokeMat,
      this.rippleMat,
    ]);
    if (this.balloonBurnerMat) keep.add(this.balloonBurnerMat);
    if (this.policeBeacons) keep.add(this.policeBeacons.blue).add(this.policeBeacons.red);
    if (this.trafficLights) keep.add(this.trafficLights.red).add(this.trafficLights.amber).add(this.trafficLights.green);
    mergeStatic(this.group, moving, keep);
  }


  // ---------- 0. TABELLONI ILLUSTRATI: il disegno diventa un plastico in rilievo ----------
  // Suolo in rilievo, acqua vera, case e alberi 3D sopra quelli dipinti, monumenti e mazzi di carte veri.
  private buildIllustrated(boardId: string): void {
    const data = dioramaData(boardId);
    const url = boardArt(boardId);
    if (data && url) {
      const t = (this.terrain = new Terrain(data));
      const art = new THREE.TextureLoader().load(url);
      art.colorSpace = THREE.SRGBColorSpace;
      art.anisotropy = 8;
      this.artMat = new THREE.MeshStandardMaterial({ map: art, roughness: 0.55 });
      const land = terrainMesh(t, art);
      this.groundMat = land.material as THREE.MeshStandardMaterial;
      villageLighting(data, this.groundMat);
      this.group.add(land, skirtMesh(t));
      const wm = this.waterMat;
      wm.normalMap = waterNormals();
      wm.normalScale.set(0.29, 0.29);
      if (t.level !== null) wm.map = shoals(t);
      wm.roughness = 0.305;
      wm.metalness = 0.05;
      wm.opacity = boardId === 'alpi' ? 0.72 : 0.71;
      if (boardId === 'venti') {
        const c = document.createElement('canvas');
        c.width = c.height = 256;
        const ctx = c.getContext('2d')!;
        ctx.fillStyle = '#b6b6b6';
        ctx.fillRect(0, 0, 256, 256);
        ctx.fillStyle = '#fff';
        ctx.filter = 'blur(3px)';
        ctx.fillRect(82, 0, 92, 33);
        wm.alphaMap = new THREE.CanvasTexture(c);
        wm.opacity = 1;
      }
      wm.depthWrite = false;
      const water = waterMesh(t, wm);
      this.group.add(water);
      this.buildDioramaHouses(data, boardId);
      this.buildDioramaTrees(data, boardId);
    }
    if (boardId === 'venti') this.buildVenti();
    else if (boardId === 'alpi') this.buildAlpi();
    else this.buildLagoPieces();
    this.wakes = this.boats.map(boat => {
      const wake = boatWake();
      boat.add(wake);
      return wake;
    });
  }

  // quota del suolo sotto un punto del disegno (pixel)
  private gy(px: number, py: number, r = 0.05): number {
    return this.terrain ? this.terrain.groundUnder(artX(px), artX(py), r) : -0.02;
  }

  // pelo dell'acqua sotto un punto del disegno (pixel)
  private wy(px: number, py: number): number {
    return this.terrain ? this.terrain.waterY(artX(px), artX(py)) : -0.015;
  }

  // zone del disegno dove al posto delle casette c'è un monumento costruito a parte
  private static readonly SKIP: Record<string, [number, number, number, number][]> = {
    lago: [[95, 320, 310, 530], [400, 0, 500, 210], [820, 0, 1024, 150], [895, 300, 960, 440]],
    venti: [[640, 200, 800, 340]],
    alpi: [],
  };

  private dioramaFacade(hex: string, k: number): THREE.MeshStandardMaterial {
    // il colore dipinto è in ombra: si sceglie la tinta più vicina tra intonaci veri
    const walls = ['#f1e4c6', '#e9c48b', '#e7ab8f', '#f6f2ea', '#d99a62', '#cdbfa6', '#e8d47e', '#c9d1b8'];
    const c = new THREE.Color(hex);
    const m = Math.max(c.r, c.g, c.b, 0.01);
    const n = [c.r / m, c.g / m, c.b / m];
    let best = 0, bd = Infinity;
    walls.forEach((w, i) => {
      const d = new THREE.Color(w);
      const dm = Math.max(d.r, d.g, d.b);
      const e = (n[0] - d.r / dm) ** 2 + (n[1] - d.g / dm) ** 2 + (n[2] - d.b / dm) ** 2;
      if (e < bd) { bd = e; best = i; }
    });
    const shutters = ['#2a6445', '#543b28', '#324861'];
    return makeLitFacade(walls[best], shutters[k % 3], 2, 2, true, 40 + best, 'stone');
  }

  private roofFor(hex: string): THREE.MeshStandardMaterial {
    return tintedRoof(hex);
  }

  // Casa con muri, tetto a capanna e (a volte) il comignolo
  private makeHouse(x: number, z: number, w: number, d: number, rot: number, hgt: number, wall: THREE.Material, roof: THREE.Material, chimney: boolean): THREE.Group {
    const t = this.terrain;
    const r = Math.max(w, d) / 2;
    const base = t ? t.groundUnder(x, z, r) : 0;
    const top = t ? Math.max(t.heightAt(x, z), base) : 0;
    const H = hgt + (top - base);
    const g = new THREE.Group();
    g.position.set(x, base - 0.015, z);
    g.rotation.y = rot;
    const walls = new THREE.Mesh(new THREE.BoxGeometry(w, H, d), wall);
    walls.position.y = H / 2;
    const rf = new THREE.Mesh(gableGeometry(w + 0.035, d + 0.05, Math.min(0.16, d * 0.42)), roof);
    rf.position.y = H;
    const eave = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.012, d + 0.055), STONE_LIGHT);
    eave.position.y = H - 0.004;
    const parts: THREE.Mesh[] = [walls, rf, eave];
    if (chimney) {
      const ch = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.07, 0.03), BRICK_MAT);
      ch.position.set(w * 0.28, H + d * 0.3, d * 0.12);
      parts.push(ch);
    }
    for (const m of parts) { m.castShadow = true; m.receiveShadow = true; g.add(m); }
    this.group.add(g);
    return g;
  }

  private buildDioramaHouses(data: DioramaData, boardId: string): void {
    const skip = City.SKIP[boardId] ?? [];
    const rnd = rand(77);
    const tall = boardId === 'lago' ? 1.49 : 1.2;
    data.houses.forEach(([x, z, w, d, rot, roofHex, wallHex], k) => {
      const px = ((x + 4.5) / 9) * 1024, py = ((z + 4.5) / 9) * 1024;
      if (skip.some(([a, b, c, e]) => px >= a && px <= c && py >= b && py <= e)) return;
      const W = Math.max(0.15, w), D = Math.max(0.15, Math.min(d, 0.32));
      const hgt = (0.13 + rnd() * 0.1) * tall;
      const wall = boardId === 'venti' ? makeLitFacade('#f6f2ea', ['#2f5d8a', '#2a6445', '#324861'][k % 3], 2, 2, true, 51 + (k % 3), 'stone') : this.dioramaFacade(wallHex, k);
      this.makeHouse(x, z, W, D, rot, hgt, wall, this.roofFor(roofHex), rnd() < 0.45);
    });
  }

  private buildDioramaTrees(data: DioramaData, boardId: string): void {
    const t = this.terrain;
    if (!t) return;
    data.trees.forEach(([x, z, s, hex], k) => {
      if (t.isWater(x, z)) return;
      const kind: TreeKind = boardId === 'alpi' ? 'pine' : boardId === 'venti' ? (k % 3 === 0 ? 'cypress' : 'olive') : k % 4 === 0 ? 'cypress' : 'oak';
      const tree = makeTree(kind, s * (kind === 'pine' ? 1.16 : 1.36), hex, k + 1);
      tree.position.set(x, t.groundUnder(x, z, 0.03) - 0.01, z);
      this.group.add(tree);
    });
  }

  // Mazzi di carte veri sopra quelli dipinti
  private addDecks(corners: [number, number][][]): void {
    if (!this.terrain || !this.artMat) return;
    for (const c of corners) {
      const stack = deckMesh(this.terrain, this.artMat, c, 0.17);
      const face = stack.children[0] as THREE.Mesh;
      const geometry = face.geometry.clone();
      geometry.computeBoundingBox();
      const start = geometry.boundingBox!.getCenter(new THREE.Vector3());
      const card = new THREE.Mesh(geometry.center(), this.artMat);
      card.castShadow = true;
      card.visible = false;
      this.draws.push({ mesh: card, start, progress: 1 });
      this.group.add(stack, card);
    }
  }

  draw(deck: 'sorte' | 'quartiere'): void {
    const card = this.draws[deck === 'sorte' ? 1 : 0];
    if (card) card.progress = 0;
  }

  updateDraws(dt: number, still: boolean): boolean {
    let active = false;
    for (const card of this.draws) {
      if (card.progress === 1) continue;
      const u = card.progress = still ? 1 : Math.min(1, card.progress + dt / 0.66);
      const lift = Math.sin(Math.PI * u);
      const mesh = card.mesh;
      mesh.visible = u < 1;
      mesh.position.copy(card.start);
      mesh.position.y += lift * 0.64;
      mesh.position.x -= Math.sign(card.start.x) * lift * 0.24;
      mesh.rotation.set(lift * 0.32, lift * 0.24, Math.sin(u * Math.PI * 2) * 0.16);
      active ||= mesh.visible;
    }
    return active;
  }

  // Le barche girano su percorsi chiusi nell'acqua (pixel del disegno)
  private setBoatPaths(paths: [number, number][][]): void {
    this.boatPaths = paths.map(
      (p) => new THREE.CatmullRomCurve3(p.map(([px, py]) => new THREE.Vector3(artX(px), 0, artX(py))), true, 'centripetal'),
    );
  }

  // Ponte ad arco in pietra tra due punti del disegno
  private makeBridge(ax: number, ay: number, bx: number, by: number, width: number, rise: number, wood = false): void {
    const a = new THREE.Vector3(artX(ax), this.gy(ax, ay, 0.03), artX(ay));
    const b = new THREE.Vector3(artX(bx), this.gy(bx, by, 0.03), artX(by));
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const g = new THREE.Group();
    g.position.set(a.x, 0, a.z);
    g.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
    const stone = wood ? WOOD_MAT : STONE_LIGHT;
    const N = 12;
    const deckY = (u: number): number => a.y + (b.y - a.y) * u + Math.sin(u * Math.PI) * rise + 0.03;
    for (let i = 0; i < N; i++) {
      const u0 = i / N, u1 = (i + 1) / N;
      const y0 = deckY(u0), y1 = deckY(u1);
      const segLen = Math.hypot(len / N, y1 - y0);
      const deck = new THREE.Mesh(new THREE.BoxGeometry(segLen + 0.004, 0.035, width), stone);
      deck.position.set(((u0 + u1) / 2) * len, (y0 + y1) / 2, 0);
      deck.rotation.z = Math.atan2(y1 - y0, len / N);
      g.add(deck);
      for (const s of [-1, 1]) {
        const par = new THREE.Mesh(new THREE.BoxGeometry(segLen + 0.004, 0.035, 0.018), wood ? WOOD_MAT : STONE_PLINTH);
        par.position.set(deck.position.x, deck.position.y + 0.034, (s * width) / 2);
        par.rotation.z = deck.rotation.z;
        g.add(par);
      }
    }
    // l'arco sotto il ponte (o i pali di legno)
    if (!wood) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(len / 2, 0.03, 6, 20, Math.PI), STONE_PLINTH);
      arch.scale.set(1, (rise + 0.05) / (len / 2), width / 0.06);
      arch.position.set(len / 2, Math.min(a.y, b.y) - 0.02, 0);
      g.add(arch);
    } else {
      for (const u of [0.3, 0.7]) {
        for (const s of [-1, 1]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.02, deckY(u) - Math.min(a.y, b.y) + 0.06, 0.02), WOOD_MAT);
          post.position.set(u * len, (deckY(u) + Math.min(a.y, b.y) - 0.06) / 2, (s * width) / 2);
          g.add(post);
        }
      }
    }
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.group.add(g);
  }

  // Barchetta a remi ormeggiata
  private makeRowboat(px: number, py: number, rot: number, hex: number): void {
    const g = new THREE.Group();
    g.position.set(artX(px), this.wy(px, py) - 0.012, artX(py));
    g.rotation.y = rot;
    const sh = new THREE.Shape();
    sh.moveTo(-0.11, 0); sh.quadraticCurveTo(-0.08, 0.045, 0.03, 0.045); sh.quadraticCurveTo(0.1, 0.03, 0.12, 0);
    sh.quadraticCurveTo(0.1, -0.03, 0.03, -0.045); sh.quadraticCurveTo(-0.08, -0.045, -0.11, 0);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.035, bevelEnabled: false });
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 0.035, 0);
    const hull = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: hex, roughness: 0.6 }));
    const inner = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.006, 0.06), WOOD_MAT);
    inner.position.y = 0.032;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.012, 0.08), WOOD_MAT);
    seat.position.y = 0.038;
    for (const m of [hull, inner, seat]) { m.castShadow = true; g.add(m); }
    this.group.add(g);
  }

  // Torre quadrata in pietra con merli (castello, fortini)
  private makeKeep(px: number, py: number, w: number, h: number, mat: THREE.Material, roof?: THREE.Material): void {
    const g = new THREE.Group();
    const y = this.gy(px, py, w / 2);
    g.position.set(artX(px), y - 0.02, artX(py));
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), mat);
    body.position.y = h / 2;
    g.add(body);
    if (roof) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(w * 0.78, w * 0.9, 4), roof);
      cone.rotation.y = Math.PI / 4;
      cone.position.y = h + w * 0.45;
      g.add(cone);
    } else {
      const n = 3;
      for (let i = 0; i < n; i++) {
        for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const m = new THREE.Mesh(new THREE.BoxGeometry(w / 5, w / 5, w / 5), mat);
          const off = (i / (n - 1) - 0.5) * (w - w / 5);
          m.position.set(sx ? (sx * (w - w / 5)) / 2 : off, h + w / 10, sz ? (sz * (w - w / 5)) / 2 : off);
          g.add(m);
        }
      }
    }
    // finestrelle scure
    for (const fy of [0.45, 0.72]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(w * 0.16, w * 0.3, 0.01), DARK_IRON);
      win.position.set(0, h * fy, w / 2 + 0.003);
      g.add(win);
    }
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.group.add(g);
  }

  // Muro merlato tra due punti del disegno
  private makeWall(pts: [number, number][], h: number, mat: THREE.Material): void {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
      const steps = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 30));
      for (let s = 0; s < steps; s++) {
        const u0 = s / steps, u1 = (s + 1) / steps;
        const x0 = artX(ax + (bx - ax) * u0), z0 = artX(ay + (by - ay) * u0);
        const x1 = artX(ax + (bx - ax) * u1), z1 = artX(ay + (by - ay) * u1);
        const len = Math.hypot(x1 - x0, z1 - z0);
        const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
        const y = this.terrain ? this.terrain.groundUnder(mx, mz, len / 2) : 0;
        const seg = new THREE.Mesh(new THREE.BoxGeometry(len + 0.01, h, 0.06), mat);
        seg.position.set(mx, y + h / 2 - 0.03, mz);
        seg.rotation.y = -Math.atan2(z1 - z0, x1 - x0);
        seg.castShadow = seg.receiveShadow = true;
        this.group.add(seg);
        const mer = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.062), mat);
        mer.position.set(mx, y + h - 0.015, mz);
        mer.rotation.y = seg.rotation.y;
        mer.castShadow = true;
        this.group.add(mer);
      }
    }
  }

  // Mulino a vento bianco con pale che girano (le pale vanno in this.rotors)
  private makeWindmill(px: number, py: number, turn: number): void {
    const roofs = getRoofMats();
    const g = new THREE.Group();
    g.position.set(artX(px), this.gy(px, py, 0.2) - 0.02, artX(py));
    g.rotation.y = turn;
    // torre a calce bianca con due finestrelle (come quelle dipinte)
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.24, 0.7, 18), new THREE.MeshStandardMaterial({ color: 0xf4eee2, roughness: 0.85 }));
    for (const wy of [0.32, 0.52]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.07, 0.03), DARK_IRON);
      win.position.set(0, wy, 0.2 - (wy - 0.32) * 0.1);
      g.add(win);
    }
    tower.position.y = 0.37;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.22, 18), roofs.terracottaDark);
    cap.position.y = 0.83;
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.15, 0.03), WOOD_MAT);
    door.position.set(0, 0.1, 0.225);
    for (const m of [tower, cap, door]) { m.castShadow = true; m.receiveShadow = true; g.add(m); }
    const rotor = new THREE.Group();
    rotor.position.set(0, 0.68, 0.2);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.07, 10), WOOD_MAT);
    hub.rotation.x = Math.PI / 2;
    rotor.add(hub);
    const sailMat = new THREE.MeshStandardMaterial({ color: 0xf6efdd, roughness: 0.8, side: THREE.DoubleSide });
    for (let i = 0; i < 4; i++) {
      const arm = new THREE.Group();
      arm.rotation.z = (i * Math.PI) / 2;
      const spar = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.5, 0.02), WOOD_MAT);
      spar.position.y = 0.25;
      const sail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.38, 0.006), sailMat);
      sail.position.set(0.07, 0.28, 0.006);
      spar.castShadow = sail.castShadow = true;
      arm.add(spar, sail);
      rotor.add(arm);
    }
    g.add(rotor);
    this.rotors.push(rotor);
    this.group.add(g);
  }

  // Faro a strisce bianche e rosse con il fascio di luce che gira
  private makeLighthouse(px: number, py: number, scale: number, withBeam: boolean): void {
    const g = new THREE.Group();
    g.position.set(artX(px), this.gy(px, py, 0.15 * scale) - 0.02, artX(py));
    g.scale.setScalar(scale);
    const white = new THREE.MeshStandardMaterial({ color: 0xf8f5ec, roughness: 0.58 });
    const red = new THREE.MeshStandardMaterial({ color: 0xc8312a, roughness: 0.5 });
    const parts: THREE.Mesh[] = [];
    const H = 1.0;
    for (let i = 0; i < 5; i++) {
      const r0 = 0.17 - i * 0.012, r1 = 0.17 - (i + 1) * 0.012;
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, H / 5, 20), i % 2 ? red : white);
      seg.position.y = (H / 5) * (i + 0.5);
      parts.push(seg);
    }
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 0.08, 20), STONE_PLINTH);
    plinth.position.y = 0.0;
    const gallery = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.11, 0.05, 20), DARK_IRON);
    gallery.position.y = H + 0.02;
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.16, 16), new THREE.MeshStandardMaterial({ color: 0xfff5d6, emissive: 0xffd27a, emissiveIntensity: 1 }));
    glass.position.y = H + 0.12;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), red);
    dome.position.y = H + 0.2;
    parts.push(plinth, gallery, dome);
    for (const m of parts) { m.castShadow = true; m.receiveShadow = true; g.add(m); }
    g.add(glass);
    if (withBeam) {
      const beam = new THREE.Group();
      beam.position.y = H + 0.12;
      const bMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false });
      for (const s of [1, -1]) {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.3, 16, 1, true), bMat);
        cone.rotation.x = (s * -Math.PI) / 2;
        cone.position.z = s * 0.7;
        beam.add(cone);
      }
      g.add(beam);
      this.lighthouseBeam = beam;
    }
    this.group.add(g);
  }

  // Isola dei Venti: mulini, fari, fortini con le mura, molo, mazzi veri, striscione al vento, barche intorno
  private buildVenti(): void {
    this.makeWindmill(340, 296, 0.5);
    this.makeWindmill(208, 430, 0.9);
    this.makeWindmill(312, 648, 0.3);
    this.makeLighthouse(735, 318, 1.05, true);
    this.makeLighthouse(615, 905, 0.42, false);
    const stone = stoneMaterial('#c9bda5');
    this.makeWall([[330, 740], [440, 830], [600, 880]], 0.12, stone);
    this.makeWall([[790, 440], [880, 540], [870, 640], [805, 700]], 0.12, stone);
    this.makeKeep(880, 550, 0.22, 0.3, stone);
    this.makeKeep(805, 700, 0.2, 0.26, stone);
    this.makeKeep(440, 830, 0.22, 0.28, stone);
    this.addDecks([
      [[18, 135], [180, 12], [262, 110], [100, 262]],
      [[755, 900], [905, 758], [1010, 870], [850, 1010]],
    ]);
    this.buildBanner();
    this.setBoatPaths([
      [[70, 260], [115, 450], [105, 720], [60, 800], [40, 500]],
      [[930, 180], [1000, 300], [990, 560], [950, 600], [940, 400]],
      [[260, 960], [450, 990], [680, 985], [700, 940], [450, 950]],
    ]);
    for (const col of [0x8a4b2a, 0x2563eb, 0xd93829]) this.boats.push(this.makeSailboat(col));
  }

  // Lo striscione "ISOLA DEI VENTI" diventa un telo vero tra due pali che ondeggia al vento
  private buildBanner(): void {
    const tex = new THREE.TextureLoader().load(bannerVenti);
    tex.colorSpace = THREE.SRGBColorSpace;
    const W = 3.3, H = 0.93;
    const geo = new THREE.PlaneGeometry(W, H, 24, 2);
    const mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.22, transparent: true, alphaTest: 0.4, roughness: 0.85, side: THREE.DoubleSide });
    const cloth = new THREE.Mesh(geo, mat);
    cloth.castShadow = true;
    const g = new THREE.Group();
    const x = artX(510), z = artX(68);
    const y0 = this.wy(510, 68);
    g.position.set(x, y0 + 0.18 + H / 2, z);
    g.rotation.x = -0.5;
    g.add(cloth);
    this.group.add(g);
    for (const s of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.18 + H + 0.1, 8), WOOD_MAT);
      pole.position.set(x + s * (W / 2 - 0.12), y0 + (0.18 + H + 0.1) / 2 - 0.05, z + 0.05);
      pole.rotation.x = -0.5 * 0.9;
      pole.castShadow = true;
      this.group.add(pole);
    }
    const base = (geo.attributes.position as THREE.BufferAttribute).array.slice() as Float32Array;
    this.movers.push({
      obj: g,
      step: (time) => {
        const p = geo.attributes.position as THREE.BufferAttribute;
        for (let k = 0; k < p.count; k++) {
          const bx = base[k * 3];
          p.setZ(k, Math.sin(bx * 2.2 + time * 2.1) * 0.035 + Math.sin(bx * 5 + time * 3.3) * 0.012);
        }
        p.needsUpdate = true;
        geo.computeVertexNormals();
      },
    });
  }

  // Passo Alpino: chalet, ponti, mucche, galleria, funivia con due cabine, trenino a cremagliera
  private buildAlpi(): void {
    const t = this.terrain;
    // chalet: muri in legno o intonaco bianco, tetti larghi in ardesia o legno
    const woodWall = makeLitFacade('#8a5a36', '#3b2a1c', 3, 2, true, 71, 'stone');
    const whiteWall = makeLitFacade('#f2ede2', '#7a3b22', 3, 2, true, 72, 'stone');
    const slateR = tintedRoof('#727b86'), woodR = tintedRoof('#8a5236');
    const chalets: [number, number, number, number, number, THREE.Material, THREE.Material][] = [
      [135, 285, 0.62, 0.42, 0.1, woodWall, slateR],
      [400, 45, 0.36, 0.28, -0.1, whiteWall, woodR],
      [440, 630, 0.42, 0.32, 0.15, whiteWall, slateR],
      [512, 690, 0.3, 0.24, 0.1, woodWall, slateR],
      [165, 815, 0.72, 0.46, -0.05, woodWall, woodR],
      [895, 815, 0.66, 0.42, 0.2, makeLitFacade('#b8432f', '#f2ede2', 3, 2, true, 73, 'stone'), slateR],
      [870, 485, 0.3, 0.22, 0.3, woodWall, slateR],
    ];
    chalets.forEach(([px, py, w, d, rot, wall, roof], k) => {
      this.makeHouse(artX(px), artX(py), w, d, rot, 0.2 + (k % 2) * 0.05, wall, roof, true);
    });
    // ponti sul torrente
    this.makeBridge(555, 75, 610, 50, 0.1, 0.06, true);
    this.makeBridge(75, 420, 120, 420, 0.1, 0.05);
    this.makeBridge(490, 435, 535, 405, 0.1, 0.05);
    this.makeBridge(640, 650, 675, 612, 0.08, 0.04, true);
    this.makeBridge(515, 885, 570, 875, 0.12, 0.06);
    // mucche al pascolo
    const cows: [number, number][] = [[340, 90], [440, 160], [770, 195], [825, 210], [330, 730], [420, 820], [250, 960]];
    cows.forEach(([px, py], k) => this.makeCow(px, py, k * 1.7));
    // galleria del trenino
    const portal = new THREE.Group();
    portal.position.set(artX(790), this.gy(790, 50, 0.08) - 0.02, artX(50));
    portal.rotation.y = 0.5;
    const arch = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.035, 8, 16, Math.PI), new THREE.MeshStandardMaterial({ color: 0x8c8c86, roughness: 0.9 }));
    arch.position.y = 0.08;
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.075, 16, 0, Math.PI), new THREE.MeshBasicMaterial({ color: 0x0b0b0b }));
    hole.position.set(0, 0.08, 0.005);
    for (const s of [-1, 1]) {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 0.07), arch.material);
      jamb.position.set(s * 0.09, 0.04, 0);
      portal.add(jamb);
    }
    portal.add(arch, hole);
    this.group.add(portal);

    // piloni della funivia (in alto a destra e accanto al torrente)
    const topG = this.gy(942, 130, 0.05), lowG = this.gy(630, 470, 0.05);
    const top = new THREE.Vector3(artX(942), topG + 0.55, artX(130));
    const low = new THREE.Vector3(artX(630), lowG + 0.45, artX(470));
    for (const [p, g0] of [[top, topG], [low, lowG]] as [THREE.Vector3, number][]) {
      const pylon = new THREE.Group();
      pylon.position.set(p.x, g0 - 0.02, p.z);
      const hgt = p.y - g0 + 0.02;
      const mast = new THREE.Mesh(new THREE.BoxGeometry(0.06, hgt, 0.06), new THREE.MeshStandardMaterial({ color: 0x8b939c, roughness: 0.5, metalness: 0.6 }));
      mast.position.y = hgt / 2;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 0.05), DARK_IRON);
      arm.position.y = hgt;
      arm.rotation.y = Math.atan2(low.z - top.z, low.x - top.x) + Math.PI / 2;
      const station = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.18), STONE_LIGHT);
      station.position.y = 0.06;
      mast.castShadow = arm.castShadow = station.castShadow = true;
      pylon.add(mast, arm, station);
      this.group.add(pylon);
    }
    const dir = new THREE.Vector3().subVectors(low, top);
    const len = dir.length();
    const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize().multiplyScalar(0.11);
    for (const s of [1, -1]) {
      const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, len, 6), DARK_IRON);
      cable.position.copy(top).add(low).multiplyScalar(0.5).addScaledVector(side, s);
      cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      this.group.add(cable);
    }
    // due cabine rosse: una sale mentre l'altra scende
    const cabinMat = new THREE.MeshStandardMaterial({ color: 0xc8312a, roughness: 0.35, metalness: 0.15 });
    [1, -1].forEach((s, k) => {
      const cab = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.12, 0.11), cabinMat);
      body.position.y = -0.12;
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.045, 0.09), getPorchLanternMat());
      win.position.y = -0.1;
      const hanger = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.07, 0.01), DARK_IRON);
      hanger.position.y = -0.035;
      body.castShadow = true;
      cab.add(body, win, hanger);
      this.group.add(cab);
      this.movers.push({
        obj: cab,
        step: (time) => {
          const u = 0.5 + 0.42 * Math.sin(time * 0.22 + k * Math.PI);
          cab.position.copy(top).lerp(low, u).addScaledVector(side, s);
          cab.position.y -= Math.sin(u * Math.PI) * 0.08; // il cavo si incurva un poco
        },
      });
    });

    // trenino a cremagliera sul binario dipinto (va e viene, segue il pendio)
    const from = new THREE.Vector3(artX(592), 0, artX(330));
    const to = new THREE.Vector3(artX(792), 0, artX(78));
    const train = new THREE.Group();
    const yaw = Math.atan2(to.x - from.x, to.z - from.z);
    const carMat = new THREE.MeshStandardMaterial({ color: 0xc0392b, roughness: 0.4 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.5 });
    for (let i = 0; i < 2; i++) {
      const car = new THREE.Group();
      car.position.z = i * 0.34;
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.13, 0.3), carMat);
      body.position.y = 0.08;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.03, 0.31), roofMat);
      roof.position.y = 0.16;
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.165, 0.045, 0.24), getPorchLanternMat());
      win.position.y = 0.1;
      body.castShadow = roof.castShadow = true;
      car.add(body, roof, win);
      train.add(car);
    }
    train.rotation.y = yaw;
    this.group.add(train);
    this.movers.push({
      obj: train,
      step: (time) => {
        const u = 0.5 + 0.38 * Math.sin(time * 0.18);
        train.position.copy(from).lerp(to, u);
        const ya = t ? t.heightAt(train.position.x, train.position.z) : 0.06;
        const ahead = new THREE.Vector3().copy(from).lerp(to, Math.min(1, u + 0.04));
        const yb = t ? t.heightAt(ahead.x, ahead.z) : 0.06;
        train.position.y = ya + 0.005;
        train.rotation.x = -Math.atan2(yb - ya, from.distanceTo(to) * 0.04);
      },
    });

    // fumo dai comignoli degli chalet
    this.chimneys = chalets.slice(0, 5).map(([px, py]) => new THREE.Vector3(artX(px), this.gy(px, py) + 0.34, artX(py)));
    this.setBoatPaths([]);
  }

  // Mucca pezzata
  private makeCow(px: number, py: number, rot: number): void {
    const g = new THREE.Group();
    g.position.set(artX(px), this.gy(px, py, 0.04) - 0.005, artX(py));
    g.rotation.y = rot;
    const white = new THREE.MeshStandardMaterial({ color: 0xf2eee6, roughness: 0.8 });
    const brown = new THREE.MeshStandardMaterial({ color: 0x6b3f22, roughness: 0.8 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.05, 0.05), white);
    body.position.y = 0.055;
    const spot = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.052, 0.052), brown);
    spot.position.set(-0.02, 0.056, 0);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.035), brown);
    head.position.set(0.068, 0.07, 0);
    g.add(body, spot, head);
    for (const [lx, lz] of [[0.04, 0.018], [0.04, -0.018], [-0.04, 0.018], [-0.04, -0.018]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.035, 0.012), white);
      leg.position.set(lx, 0.017, lz);
      g.add(leg);
    }
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
    this.group.add(g);
  }

  // Lago: campanile, castello, Grand Hotel, torre con la cupola, ponti, barche, fontana, mazzi veri
  private buildLagoPieces(): void {
    const roofs = getRoofMats();
    const t = this.terrain;
    // campanile con la guglia
    const camp = new THREE.Group();
    camp.position.set(artX(444), this.gy(444, 190, 0.08) - 0.02, artX(190));
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.0, 0.2), makeLitFacade('#e6d3b0', '#4a3525', 1, 5, true, 81, 'stone'));
    shaft.position.y = 0.5;
    const belfry = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.22), STONE_LIGHT);
    belfry.position.y = 1.08;
    for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const hole = new THREE.Mesh(new THREE.BoxGeometry(sx ? 0.01 : 0.08, 0.1, sz ? 0.01 : 0.08), DARK_IRON);
      hole.position.set(sx * 0.111, 1.08, sz * 0.111);
      camp.add(hole);
    }
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.42, 4), roofs.slate);
    spire.rotation.y = Math.PI / 4;
    spire.position.y = 1.37;
    const cross = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.07, 0.01), BRASS_TRIM);
    cross.position.y = 1.62;
    camp.add(shaft, belfry, spire, cross);
    camp.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.group.add(camp);
    // chiesa accanto al campanile
    this.makeHouse(artX(488), artX(170), 0.34, 0.22, -0.1, 0.24, makeLitFacade('#eadcc0', '#4a3525', 2, 1, true, 82, 'arcade'), roofs.terracotta, false);

    // castello sulla collina: mastio, torri e mura
    const castleStone = stoneMaterial('#b8ad98');
    this.makeKeep(868, 48, 0.24, 0.5, castleStone);
    this.makeKeep(948, 40, 0.2, 0.42, castleStone);
    this.makeKeep(960, 110, 0.16, 0.3, castleStone, roofs.terracottaDark);
    this.makeWall([[868, 48], [948, 40], [960, 110], [880, 120], [868, 48]], 0.16, castleStone);

    // Grand Hotel: tre piani a portici, tetto in ardesia a padiglione
    const hm = getHotelMats();
    const hotel = new THREE.Group();
    const hx = artX(205), hz = artX(445);
    const hb = t ? t.groundUnder(hx, hz, 0.45) : 0;
    hotel.position.set(hx, hb - 0.02, hz);
    hotel.rotation.y = 0.38;
    const lift = (t ? t.heightAt(hx, hz) : 0) - hb;
    const floors: [THREE.Material, number][] = [[hm.base, 0.18 + lift], [hm.mid, 0.16], [hm.top, 0.15]];
    let fy = 0;
    for (const [mat, h] of floors) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(1.25, h, 0.62), mat);
      f.position.y = fy + h / 2;
      fy += h;
      const band = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.015, 0.65), STONE_LIGHT);
      band.position.y = fy;
      hotel.add(f, band);
    }
    const hroof = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.66, 0.26, 4, 1), tintedRoof('#7d8794'));
    hroof.rotation.y = Math.PI / 4;
    hroof.scale.set(1.35, 1, 0.68);
    hroof.position.y = fy + 0.13;
    hotel.add(hroof);
    for (let i = 0; i < 5; i++) {
      const dormer = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.05), STONE_LIGHT);
      dormer.position.set(-0.4 + i * 0.2, fy + 0.08, 0.3);
      hotel.add(dormer);
    }
    hotel.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.group.add(hotel);

    // torre con la cupola verde rame
    const dome = new THREE.Group();
    dome.position.set(artX(925), this.gy(925, 415, 0.06) - 0.02, artX(415));
    const dshaft = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.62, 0.13), makeLitFacade('#efe3c9', '#4a3525', 1, 4, true, 83, 'stone'));
    dshaft.position.y = 0.31;
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.08, 0.1, 12), STONE_LIGHT);
    drum.position.y = 0.67;
    const cup = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), roofs.copper);
    cup.position.y = 0.72;
    const lantern = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.08, 8), roofs.copper);
    lantern.position.y = 0.83;
    dome.add(dshaft, drum, cup, lantern);
    dome.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.group.add(dome);

    // ponti in pietra
    this.makeBridge(300, 368, 428, 330, 0.16, 0.12);
    this.makeBridge(95, 655, 95, 765, 0.14, 0.1);
    this.makeBridge(425, 918, 548, 925, 0.15, 0.1);

    // barchette a remi ormeggiate dove sono dipinte
    const rowboats: [number, number, number, number][] = [
      [345, 556, 0.5, 0x8a5a36], [370, 548, 0.4, 0x9a6a3e], [777, 542, 0.1, 0xd8b44a], [777, 592, 0.05, 0x3e74b8],
      [627, 717, 1.3, 0x8a5a36], [368, 852, 1.4, 0x9a6a3e], [307, 858, 1.5, 0x8a5a36],
    ];
    for (const [px, py, rot, col] of rowboats) this.makeRowboat(px, py, rot, col);

    // fontana nel lago
    const fy0 = this.wy(640, 587);
    const basin = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 8, 24), STONE_LIGHT);
    basin.rotation.x = Math.PI / 2;
    basin.position.set(artX(640), fy0 + 0.01, artX(587));
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.16, 10), STONE_LIGHT);
    col.position.set(artX(640), fy0 + 0.08, artX(587));
    this.group.add(basin, col);
    this.fountainAt = { x: artX(640), z: artX(587), y: fy0 + 0.17 };
    const dropMat = new THREE.MeshStandardMaterial({ color: 0xcbeeff, roughness: 0.1, transparent: true, opacity: 0.85 });
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), dropMat);
      this.group.add(m);
      this.fountainDrops.push({ mesh: m, phase: i / 12, angle: (i / 12) * Math.PI * 2, radius: 0.16 + (i % 2) * 0.08 });
    }

    this.addDecks([
      [[25, 145], [192, 5], [285, 150], [120, 278]],
      [[747, 892], [897, 727], [1004, 834], [857, 990]],
    ]);
    this.setBoatPaths([
      [[230, 640], [380, 600], [520, 520], [600, 560], [560, 690], [430, 760], [280, 740]],
      [[330, 470], [440, 430], [520, 470], [450, 540], [340, 540]],
      [[200, 700], [320, 680], [400, 800], [300, 830], [200, 790]],
    ]);
    this.boats.push(this.makeSteamer());
    for (const c of [0xd93829, 0x2563eb]) this.boats.push(this.makeSailboat(c));
    this.chimneys = [];
  }

  // Battello a vapore bianco con il fumaiolo nero e rosso
  private makeSteamer(): THREE.Object3D {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.07, 0.14), new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.45 }));
    hull.position.y = 0.04;
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.425, 0.02, 0.145), new THREE.MeshStandardMaterial({ color: 0x9c2a22, roughness: 0.5 }));
    stripe.position.y = 0.015;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.07, 0.1), new THREE.MeshStandardMaterial({ color: 0xfaf8f2, roughness: 0.5 }));
    deck.position.set(-0.02, 0.11, 0);
    const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.03, 0.12, 12), new THREE.MeshStandardMaterial({ color: 0x1d1d1f, roughness: 0.5 }));
    funnel.position.set(0.03, 0.2, 0);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.025, 12), new THREE.MeshStandardMaterial({ color: 0xc8312a, roughness: 0.5 }));
    band.position.set(0.03, 0.2, 0);
    for (const m of [hull, stripe, deck, funnel, band]) { m.castShadow = true; g.add(m); }
    this.group.add(g);
    return g;
  }
  // ---------- 1. PARCO MONUMENTALE (NW: x < 0, z < 0) ----------
  private buildPark(rnd: () => number): void {
    const cx = PARK.x, cz = PARK.z;
    const roofs = getRoofMats();

    // Fontana monumentale a 2 vasche ingrandita con 14 getti d'acqua animati!
    const step = new THREE.Mesh(new THREE.CylinderGeometry(0.66, 0.72, 0.045, 36), STONE_PLINTH);
    step.position.set(cx, 0.0, cz);
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.6, 0.12, 36), STONE_LIGHT);
    basin.position.set(cx, 0.075, cz);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.038, 10, 36), STONE_LIGHT);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(cx, 0.135, cz);
    const fWater = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.02, 32), this.waterMat);
    fWater.position.set(cx, 0.12, cz);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.12, 0.42, 16), STONE_LIGHT);
    col.position.set(cx, 0.29, cz);
    const bowl1 = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.14, 0.07, 24), STONE_LIGHT);
    bowl1.position.set(cx, 0.34, cz);
    const bowl2 = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.08, 0.055, 20), STONE_LIGHT);
    bowl2.position.set(cx, 0.51, cz);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.052, 14, 12), BRASS_TRIM);
    finial.position.set(cx, 0.58, cz);
    for (const m of [step, basin, rim, col, bowl1, bowl2, finial]) { m.castShadow = true; m.receiveShadow = true; }
    this.group.add(step, basin, rim, fWater, col, bowl1, bowl2, finial);

    const dropMat = new THREE.MeshStandardMaterial({ color: 0xcbeeff, roughness: 0.1, transparent: true, opacity: 0.85 });
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), dropMat);
      this.group.add(m);
      this.fountainDrops.push({ mesh: m, phase: i / 14, angle: (i / 14) * Math.PI * 2, radius: 0.3 + (i % 2) * 0.12 });
    }

    // Grande Padiglione Neoclassico del Parco (Belvedere con scalinata, 8 colonne, cupola in rame e lanterna!)
    const pav = new THREE.Group();
    pav.position.set(-1.12, -0.02, -3.02);
    const pBase1 = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.53, 0.06, 8), STONE_PLINTH);
    pBase1.position.y = 0.03;
    const pBase2 = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.45, 0.06, 8), STONE_LIGHT);
    pBase2.position.y = 0.09;
    pav.add(pBase1, pBase2);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const colP = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.46, 10), STONE_LIGHT);
      colP.position.set(Math.cos(a) * 0.36, 0.35, Math.sin(a) * 0.36);
      colP.castShadow = true;
      pav.add(colP);
    }
    const entab = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.4, 0.07, 8), STONE_LIGHT);
    entab.position.y = 0.6;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.39, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), roofs.copper);
    dome.position.y = 0.63;
    const cupola = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.11, 8), STONE_LIGHT);
    cupola.position.y = 1.04;
    const cupTop = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.12, 8), BRASS_TRIM);
    cupTop.position.y = 1.15;
    const innerLight = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), getPorchLanternMat());
    innerLight.position.y = 0.52;
    for (const m of [pBase1, pBase2, entab, dome, cupola, cupTop]) { m.castShadow = true; m.receiveShadow = true; }
    pav.add(entab, dome, cupola, cupTop, innerLight);
    this.group.add(pav);

    // 3 panchine attorno alla fontana (il lato verso il Padiglione resta libero come vialetto d'accesso!)
    for (const i of [1, 2]) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const bench = this.makeBench();
      bench.position.set(cx + Math.cos(a) * 1.02, 0, cz + Math.sin(a) * 1.02);
      bench.rotation.y = -a + Math.PI / 2;
      this.group.add(bench);
    }

    // Alberi monumentali nel parco (più alti per bilanciare il nuovo skyline!)
    const treeSpots: [number, number, 'oak' | 'pine' | 'cypress'][] = [
      [-3.28, -3.22, 'pine'], [-3.35, -2.35, 'oak'], [-3.25, -1.25, 'oak'], [-2.75, -3.38, 'cypress'],
      [-2.1, -3.45, 'pine'], [-1.85, -0.88, 'pine'], [-3.05, -0.85, 'cypress'],
      [-2.55, -1.08, 'oak'], [-0.82, -1.98, 'cypress'], [-2.95, -2.9, 'oak'],
    ];
    for (const [tx, tz, kind] of treeSpots) {
      const tr = this.makeTree(kind, 1.15 + rnd() * 0.45);
      tr.position.set(tx, -0.02, tz);
      tr.rotation.y = rnd() * Math.PI * 2;
      this.group.add(tr);
    }
  }

  private makeBench(): THREE.Group {
    const g = new THREE.Group();
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.02, 0.082), WOOD_MAT);
    seat.position.set(0, 0.06, 0);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.072, 0.018), WOOD_MAT);
    back.position.set(0, 0.105, -0.038);
    back.rotation.x = -0.18;
    for (const sx of [-0.105, 0.105]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.066, 0.076), DARK_IRON);
      leg.position.set(sx, 0.033, 0);
      g.add(leg);
    }
    for (const m of [seat, back]) { m.castShadow = true; g.add(m); }
    return g;
  }

  private makeTree(kind: 'oak' | 'pine' | 'cypress', scale: number): THREE.Group {
    const g = new THREE.Group();
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5d3e24, roughness: 0.9 });
    if (kind === 'cypress') {
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.036, 0.16, 8), trunkMat);
      tr.position.y = 0.08;
      const fol = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.64, 12), new THREE.MeshStandardMaterial({ color: 0x275731, roughness: 0.88 }));
      fol.position.y = 0.42;
      tr.castShadow = fol.castShadow = true;
      g.add(tr, fol);
    } else if (kind === 'pine') {
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.042, 0.46, 8), trunkMat);
      tr.position.y = 0.23;
      tr.castShadow = true;
      g.add(tr);
      const pineMat = new THREE.MeshStandardMaterial({ color: 0x2f6a39, roughness: 0.86 });
      for (const [ox, oy, oz, rx, ry] of [[0, 0.5, 0, 0.24, 0.09], [-0.11, 0.46, 0.07, 0.16, 0.07], [0.11, 0.47, -0.06, 0.17, 0.07]]) {
        const c = new THREE.Mesh(new THREE.SphereGeometry(rx, 12, 10), pineMat);
        c.scale.set(1, ry / rx, 1);
        c.position.set(ox, oy, oz);
        c.castShadow = true;
        g.add(c);
      }
    } else {
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.044, 0.24, 8), trunkMat);
      tr.position.y = 0.12;
      tr.castShadow = true;
      g.add(tr);
      const greens = [0x3b7f40, 0x4a924c, 0x2e6b36];
      const oakMat = new THREE.MeshStandardMaterial({ color: greens[Math.floor(scale * 10) % greens.length], roughness: 0.88 });
      for (const [ox, oy, oz, r] of [[0, 0.34, 0, 0.17], [-0.095, 0.29, 0.06, 0.125], [0.1, 0.3, -0.045, 0.12], [0.02, 0.42, -0.02, 0.115]]) {
        const c = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), oakMat);
        c.position.set(ox, oy, oz);
        c.castShadow = true;
        g.add(c);
      }
    }
    g.scale.setScalar(scale);
    return g;
  }

  // ---------- 2. LAGO, FARO MONUMENTALE & CLUB NAUTICO (SE: x > 0, z > 0) ----------
  private buildLake(): void {
    const roofs = getRoofMats();
    const lake = new THREE.Mesh(new THREE.CircleGeometry(LAKE.r, 56), this.waterMat);
    lake.rotation.x = -Math.PI / 2;
    lake.position.set(LAKE.x, -0.022, LAKE.z);
    lake.receiveShadow = true;
    this.group.add(lake);

    const quay = new THREE.Mesh(new THREE.TorusGeometry(LAKE.r + 0.045, 0.05, 10, 52), STONE_PLINTH);
    quay.rotation.x = Math.PI / 2;
    quay.position.set(LAKE.x, 0.0, LAKE.z);
    quay.receiveShadow = true;
    this.group.add(quay);

    // Pontile in legno + Darsena / Club Nautico sul lungolago!
    const pier = new THREE.Group();
    pier.position.set(1.14, 0.02, 1.68);
    pier.rotation.y = -0.46;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.036, 0.24), WOOD_MAT);
    deck.castShadow = deck.receiveShadow = true;
    pier.add(deck);
    for (const px of [-0.24, 0, 0.24]) {
      for (const pz of [-0.11, 0.11]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.14, 8), WOOD_MAT);
        post.position.set(px, 0.01, pz);
        pier.add(post);
      }
    }
    this.group.add(pier);

    // Club Nautico (Darsena in stile lago di Como con porticato, finestre calde e tetto in ardesia!)
    const club = new THREE.Group();
    club.position.set(1.02, -0.01, 3.16);
    club.rotation.y = 0.65;
    const clubWall = makeLitFacade('#f4eee2', '#1d4ed8', 3, 2, true, 91, 'arcade');
    const cPlinth = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.06, 0.46), STONE_PLINTH);
    cPlinth.position.y = 0.03;
    const cBody = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.42, 0.4), clubWall);
    cBody.position.y = 0.27;
    const cCorn = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.028, 0.44), STONE_LIGHT);
    cCorn.position.y = 0.49;
    const cRoof = makeGableRoof(0.7, 0.2, 0.48, roofs.slate);
    cRoof.position.y = 0.504;
    const cVeranda = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.024, 0.14), roofs.slate);
    cVeranda.position.set(0, 0.24, 0.26);
    cVeranda.rotation.x = 0.18;
    for (const sx of [-0.26, -0.09, 0.09, 0.26]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.22, 8), STONE_LIGHT);
      col.position.set(sx, 0.13, 0.31);
      club.add(col);
    }
    const cDorm = makeDormer(roofs.slate);
    cDorm.position.set(0, 0.57, 0.14);
    const cChim = makeChimney(0.14, 1.0);
    cChim.position.set(0.18, 0.55, -0.08);
    for (const m of [cPlinth, cBody, cCorn, cRoof, cVeranda]) { m.castShadow = true; m.receiveShadow = true; club.add(m); }
    club.add(cDorm, cChim);
    this.group.add(club);

    // Faro Costiero Monumentale (1.30u di altezza!) con scogliera, casetta del guardiano e fascio rotante!
    const lh = new THREE.Group();
    lh.position.set(3.26, -0.02, 1.18);
    const rock = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 0.12, 10), new THREE.MeshStandardMaterial({ color: 0x6c737c, roughness: 0.9 }));
    rock.position.y = 0.06;
    const cottage = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.24, 0.24), makeLitFacade('#f4efe4', '#b91c1c', 2, 1, true, 99, 'stone'));
    cottage.position.set(-0.04, 0.18, -0.24);
    const cotRoof = makeGableRoof(0.3, 0.11, 0.28, roofs.terracotta);
    cotRoof.position.set(-0.04, 0.3, -0.24);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.18, 0.92, 24), new THREE.MeshStandardMaterial({ color: 0xf8f5ec, roughness: 0.58 }));
    tower.position.y = 0.56;
    const band1 = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.155, 0.22, 24), new THREE.MeshStandardMaterial({ color: 0xd93829, roughness: 0.52 }));
    band1.position.y = 0.42;
    const band2 = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.13, 0.2, 24), new THREE.MeshStandardMaterial({ color: 0xd93829, roughness: 0.52 }));
    band2.position.y = 0.8;
    const gallery = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.12, 0.055, 24), DARK_IRON);
    gallery.position.y = 1.04;
    const rail = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.01, 8, 24), DARK_IRON);
    rail.rotation.x = Math.PI / 2; rail.position.y = 1.12;
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.18, 20), new THREE.MeshStandardMaterial({ color: 0xfff5d6, emissive: 0xffd27a, emissiveIntensity: 1.0 }));
    glass.position.y = 1.15;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.112, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xd93829, roughness: 0.42 }));
    dome.position.y = 1.24;
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.014, 0.14, 8), BRASS_TRIM);
    spire.position.y = 1.38;
    for (const m of [rock, cottage, cotRoof, tower, band1, band2, gallery, rail, dome, spire]) { m.castShadow = true; m.receiveShadow = true; lh.add(m); }
    lh.add(glass);

    const beamGrp = new THREE.Group();
    beamGrp.position.y = 1.15;
    const bMat = new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false });
    const cone1 = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.35, 16, 1, true), bMat);
    cone1.rotation.x = -Math.PI / 2; cone1.position.z = 0.72;
    const cone2 = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.35, 16, 1, true), bMat);
    cone2.rotation.x = Math.PI / 2; cone2.position.z = -0.72;
    beamGrp.add(cone1, cone2);
    lh.add(beamGrp);
    this.lighthouseBeam = beamGrp;
    this.group.add(lh);

    for (const col of [0xd93829, 0xeab308, 0x2563eb]) this.boats.push(this.makeSailboat(col));
    // Cerchi d'increspatura animati sull'acqua del lago
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.21, 32), this.rippleMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(LAKE.x, -0.014, LAKE.z);
      this.group.add(ring);
      this.waterRipples.push({ mesh: ring, phase: i / 3 });
    }
    for (const [tx, tz] of [[3.38, 2.95], [3.42, 0.88], [1.95, 0.72]]) {
      const tr = this.makeTree('pine', 1.15);
      tr.position.set(tx, -0.02, tz);
      this.group.add(tr);
    }
  }

  private makeSailboat(color: number): THREE.Object3D {
    const g = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.1 });
    const white = new THREE.MeshStandardMaterial({ color: 0xfaf8f2, roughness: 0.6, side: THREE.DoubleSide });
    const sh = new THREE.Shape();
    sh.moveTo(-0.15, 0); sh.lineTo(0.085, 0.06); sh.lineTo(0.175, 0); sh.lineTo(0.085, -0.06); sh.closePath();
    const hullGeo = new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 2 });
    hullGeo.rotateX(Math.PI / 2);
    const hull = new THREE.Mesh(hullGeo, hullMat);
    hull.position.y = 0.032;
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.009, 0.34, 8), WOOD_MAT);
    mast.position.set(0.01, 0.2, 0);
    const sailGeo = new THREE.BufferGeometry();
    sailGeo.setAttribute('position', new THREE.Float32BufferAttribute([0.01, 0.36, 0, -0.125, 0.085, 0.015, 0.01, 0.085, 0], 3));
    sailGeo.computeVertexNormals();
    const sail = new THREE.Mesh(sailGeo, white);
    const jibGeo = new THREE.BufferGeometry();
    jibGeo.setAttribute('position', new THREE.Float32BufferAttribute([0.01, 0.34, 0, 0.155, 0.075, -0.01, 0.01, 0.075, 0], 3));
    jibGeo.computeVertexNormals();
    const jib = new THREE.Mesh(jibGeo, white);
    for (const m of [hull, mast, sail, jib]) { m.castShadow = true; g.add(m); }
    this.group.add(g);
    return g;
  }

  // ---------- 3. CENTRO STORICO MONUMENTALE & SKYLINE (NE: x > 0, z < 0) ----------
  private buildHistoricDistrict(rnd: () => number): void {
    const roofs = getRoofMats();

    // A) GRANDE TORRE CAMPANARIA DEL CENTRO STORICO (altezza ~2.58 unità!)
    const bell = new THREE.Group();
    bell.position.set(2.04, -0.02, -2.04);
    const towerMat = makeLitFacade('#e5d5ba', '#4a3525', 2, 5, true, 31, 'stone');
    // Podio a gradoni
    const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.1, 0.68), STONE_PLINTH);
    p1.position.y = 0.05;
    const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.12, 0.58), STONE_LIGHT);
    p2.position.y = 0.16;
    // Fusto della torre con lesene angolari in pietra
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.38, 0.48), towerMat);
    shaft.position.y = 0.91;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.068, 1.42, 0.068), STONE_LIGHT);
        pil.position.set(sx * 0.225, 0.92, sz * 0.225);
        pil.castShadow = true;
        bell.add(pil);
      }
    }
    // Portale con timpano triangolare alla base della torre
    const portal = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 0.06), STONE_LIGHT);
    portal.position.set(0, 0.34, 0.245);
    const ped = makeGableRoof(0.3, 0.11, 0.08, STONE_LIGHT);
    ped.position.set(0, 0.48, 0.245);
    bell.add(portal, ped);

    // 4 OROLOGI MONUMENTALI HD con lancette e cornice dorata sulle 4 facce!
    const clkTex = clockTowerTex();
    const clkMat = new THREE.MeshStandardMaterial({ map: clkTex, emissiveMap: clkTex, emissive: new THREE.Color(0xffe082), emissiveIntensity: 0.25, roughness: 0.3 });
    nightMaterials.push(clkMat);
    for (let s = 0; s < 4; s++) {
      const a = (s * Math.PI) / 2;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.018, 10, 24), BRASS_TRIM);
      ring.position.set(Math.sin(a) * 0.245, 1.35, Math.cos(a) * 0.245);
      ring.rotation.y = a;
      const cf = new THREE.Mesh(new THREE.CircleGeometry(0.138, 24), clkMat);
      cf.position.set(Math.sin(a) * 0.252, 1.35, Math.cos(a) * 0.252);
      cf.rotation.y = a;
      bell.add(ring, cf);
    }

    // Cornicione sporgente a mensole + Cella Campanaria aperta a 8 colonne + Campana di bronzo + Cupola ottagonale in rame!
    const ledge = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.07, 0.6), STONE_LIGHT);
    ledge.position.y = 1.63;
    for (const sx of [-0.21, 0.21]) {
      for (const sz of [-0.21, 0.21]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.38, 10), STONE_LIGHT);
        col.position.set(sx, 1.85, sz);
        col.castShadow = true;
        bell.add(col);
        // Pinnacolo d'angolo
        const pin = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.16, 4), STONE_LIGHT);
        pin.position.set(sx * 1.15, 2.15, sz * 1.15);
        bell.add(pin);
      }
    }
    const brassBell = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.16, 18), BRASS_TRIM);
    brassBell.position.y = 1.84;
    const bCap = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 0.56), STONE_LIGHT);
    bCap.position.y = 2.06;
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 0.14, 8), STONE_LIGHT);
    drum.position.y = 2.16;
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.52, 8), roofs.copper);
    spire.position.y = 2.48;
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.16, 0.022), BRASS_TRIM);
    crossV.position.y = 2.8;
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.022, 0.022), BRASS_TRIM);
    crossH.position.y = 2.83;
    for (const m of [p1, p2, shaft, ledge, brassBell, bCap, drum, spire, crossV, crossH]) { m.castShadow = true; m.receiveShadow = true; bell.add(m); }
    this.group.add(bell);

    // B) GRATTACIELO ART DÉCO DI LUSSO (angolo NE esterno: 3.12, -3.12, altezza ~2.25u!)
    const tower = this.makeArtDecoTower();
    tower.position.set(3.12, -0.02, -3.12);
    this.group.add(tower);

    // C) 4 GRANDI PALAZZI STORICI ITALIANI (molto più grandi e dettagliati, con balconi 3D, abbaini, portici e comignoli!)
    const palazzi: [number, number, number, number, number, string, 'terracotta' | 'terracottaDark' | 'slate', number, boolean][] = [
      [1.08, -1.56, 0.66, 1.18, 0.58, '#ecd9bc', 'terracotta',     41, true],
      [3.04, -1.14, 0.74, 1.38, 0.66, '#e6c5a8', 'terracottaDark', 42, true],
      [1.08, -3.02, 0.72, 1.28, 0.66, '#f0e4d0', 'slate',          43, true],
      [2.12, -3.15, 0.64, 1.08, 0.58, '#dde5d4', 'terracotta',     44, false],
      [3.12, -2.14, 0.62, 1.15, 0.6,  '#eedcb6', 'terracottaDark', 45, false],
    ];
    palazzi.forEach(([px, pz, w, h, d, wall, roofKind, seed, hasShop], i) => {
      const b = this.makeGrandPalazzo(w, h, d, wall, roofKind, seed, hasShop);
      b.position.set(px, -0.02, pz);
      b.rotation.y = (i % 2) * (Math.PI / 2);
      this.group.add(b);
    });

    for (const [cx, cz] of [[3.55, -0.78], [3.55, -1.68], [3.55, -2.62], [0.72, -3.48]]) {
      const cy = this.makeTree('cypress', 1.15 + rnd() * 0.3);
      cy.position.set(cx, -0.02, cz);
      this.group.add(cy);
    }
  }

  private makeArtDecoTower(): THREE.Group {
    const g = new THREE.Group();
    const roofs = getRoofMats();
    const m1 = makeLitFacade('#dfd6c5', '#2a394a', 4, 4, true, 51, 'arcade');
    const m2 = makeLitFacade('#eae2d2', '#2a394a', 3, 3, false, 53, 'stone');
    const m3 = makeLitFacade('#f2ebdc', '#2a394a', 2, 2, false, 55, 'stone');

    const base = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.14, 0.76), STONE_PLINTH);
    base.position.y = 0.07;
    const t1 = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.88, 0.68), m1);
    t1.position.y = 0.56;
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.73, 0.04, 0.73), STONE_LIGHT);
    c1.position.y = 1.01;
    const t2 = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.56, 0.52), m2);
    t2.position.y = 1.3;
    const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.036, 0.56), BRASS_TRIM);
    c2.position.y = 1.59;
    const t3 = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.36), m3);
    t3.position.y = 1.77;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.24, 0.24, 8), roofs.copper);
    crown.position.y = 2.06;
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.025, 0.3, 10), BRASS_TRIM);
    spire.position.y = 2.31;
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), new THREE.MeshStandardMaterial({ color: 0xff2e43, emissive: 0xff1e35, emissiveIntensity: 1.5 }));
    beacon.position.y = 2.47;
    this.towerBeacon = beacon;

    // Lesene verticali cromate agli spigoli dei gradoni
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const fin1 = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.9, 0.038), STONE_LIGHT);
        fin1.position.set(sx * 0.34, 0.56, sz * 0.34);
        const fin2 = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.58, 0.032), BRASS_TRIM);
        fin2.position.set(sx * 0.26, 1.3, sz * 0.26);
        g.add(fin1, fin2);
      }
    }
    for (const m of [base, t1, c1, t2, c2, t3, crown, spire]) { m.castShadow = true; m.receiveShadow = true; g.add(m); }
    g.add(beacon);
    return g;
  }

  // Palazzo realistico multi-piano per la città centrale (bugnato, balconi 3D, tendoni negozi, tetto a tegole, abbaini e comignoli!)
  private makeGrandPalazzo(
    w: number,
    h: number,
    d: number,
    wallHex: string,
    roofKind: 'terracotta' | 'terracottaDark' | 'slate',
    seed: number,
    hasShop: boolean,
  ): THREE.Group {
    const g = new THREE.Group();
    const roofs = getRoofMats();
    const roofMat = roofs[roofKind];
    const floors = Math.max(3, Math.round(h * 3.1));
    const mat = makeLitFacade(wallHex, '#31463e', 3, floors, true, seed, hasShop ? 'shop' : 'stone');

    // Basamento in pietra + corpo principale
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.06, d + 0.05), STONE_PLINTH);
    plinth.position.y = 0.03;
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    body.position.y = 0.06 + h / 2;

    // Cornicione superiore sporgente + fasce marcapiano 3D reali!
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 0.075, 0.042, d + 0.075), STONE_LIGHT);
    cornice.position.y = 0.06 + h + 0.014;
    const beltY = 0.06 + h / floors;
    const belt = new THREE.Mesh(new THREE.BoxGeometry(w + 0.032, 0.024, d + 0.032), STONE_LIGHT);
    belt.position.y = beltY;

    // Tetto a due falde con texture tegole, colmo, 2 abbaini e doppi comignoli!
    const roofH = 0.21;
    const roof = makeGableRoof(w + 0.09, roofH, d + 0.08, roofMat);
    roof.position.y = 0.06 + h + 0.034;
    const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, d + 0.09, 8), BRICK_MAT);
    ridge.rotation.x = Math.PI / 2;
    ridge.position.y = 0.06 + h + 0.034 + roofH;

    // 2 abbaini sui due spioventi del tetto
    for (const s of [-1, 1]) {
      const dorm = makeDormer(roofMat);
      dorm.position.set(s * (w * 0.23), 0.06 + h + 0.11, 0);
      dorm.rotation.y = s * (Math.PI / 2);
      g.add(dorm);
    }

    // Comignolo realistico + piccolo lucernario/unità tecnica sul retro
    const chim = makeChimney(0.17, 1.15);
    chim.position.set(w * 0.22, 0.06 + h + 0.12, -d * 0.24);
    g.add(chim);

    // 2 Balconi 3D in ferro battuto con fioriere sul piano nobile (fronte + retro)
    const balcY = beltY + (h / floors) * 0.92;
    const balcF = makeBalcony(w * 0.42, 0.068, true);
    balcF.position.set(0, balcY, d / 2 + 0.03);
    const balcB = makeBalcony(w * 0.36, 0.06, false);
    balcB.position.set(0, balcY, -(d / 2 + 0.028));
    balcB.rotation.y = Math.PI;
    g.add(balcF, balcB);

    // Tendoni da bottega / caffè al piano terra se hasShop!
    if (hasShop) {
      const shopCols = [0xc2410c, 0x1d4ed8, 0x15803d, 0x9f1239];
      const awMat = new THREE.MeshStandardMaterial({ color: shopCols[seed % shopCols.length], roughness: 0.65 });
      for (const sx of [-w * 0.28, w * 0.28]) {
        const aw = new THREE.Mesh(new THREE.BoxGeometry(w * 0.32, 0.018, 0.11), awMat);
        aw.position.set(sx, beltY - 0.04, d / 2 + 0.045);
        aw.rotation.x = 0.36;
        aw.castShadow = true;
        g.add(aw);
      }
      // Lampioncino sopra il portone
      const gl = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), getPorchLanternMat());
      gl.position.set(0, beltY - 0.025, d / 2 + 0.025);
      g.add(gl);
    }

    for (const m of [plinth, body, cornice, belt, roof, ridge]) { m.castShadow = true; m.receiveShadow = true; g.add(m); }
    return g;
  }

  // ---------- 4. BORGO VECCHIO & MERCATO (SW: x < 0, z > 0) ----------
  private buildMarketDistrict(rnd: () => number): void {
    // 5 grandi palazzine del Borgo Vecchio con botteghe, balconi fioriti e PANNI STESI tra due palazzi!
    const borgo: [number, number, number, number, number, string, 'terracotta' | 'terracottaDark' | 'slate', number][] = [
      [-3.12, 1.15, 0.68, 1.24, 0.62, '#f2d3b0', 'terracotta',     71],
      [-3.12, 2.15, 0.66, 1.48, 0.64, '#d6e4ed', 'slate',          72],
      [-3.08, 3.12, 0.72, 1.12, 0.64, '#f0cac0', 'terracottaDark', 73],
      [-2.08, 3.15, 0.7,  1.34, 0.62, '#ede0b5', 'terracotta',     74],
      [-1.08, 3.12, 0.66, 1.08, 0.62, '#dde7cd', 'slate',          75],
    ];
    borgo.forEach(([px, pz, w, h, d, wall, roofKind, seed], i) => {
      const b = this.makeGrandPalazzo(w, h, d, wall, roofKind, seed, true);
      b.position.set(px, -0.02, pz);
      b.rotation.y = (i < 3 ? Math.PI / 2 : Math.PI);
      this.group.add(b);
    });

    // Dettaglio iconico di Gioco Folle! ("Via dei Panni Stesi"): 2 fili di panni colorati tesi tra le palazzine del Borgo!
    const laundryCols = [0xef4444, 0xfef08a, 0x38bdf8, 0xffffff, 0x4ade80, 0xf472b6];
    for (const [yLine, zOff] of [[0.78, 0], [0.98, 0.08]]) {
      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-2.78, yLine, 2.25 + zOff),
        new THREE.Vector3(-2.15, yLine - 0.06, 2.82 + zOff),
      ]);
      this.group.add(new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x4b5563 })));
      for (let k = 1; k <= 5; k++) {
        const t = k / 6;
        const cloth = new THREE.Mesh(
          new THREE.BoxGeometry(0.065, 0.075, 0.012),
          new THREE.MeshStandardMaterial({ color: laundryCols[(k + Math.round(yLine * 10)) % laundryCols.length], roughness: 0.85 }),
        );
        cloth.position.set(-2.78 + t * 0.63, yLine - Math.sin(t * Math.PI) * 0.06 - 0.04, 2.25 + zOff + t * 0.57);
        cloth.rotation.y = 0.72;
        cloth.castShadow = true;
        this.group.add(cloth);
      }
    }

    // 4 bancarelle ricche del Mercato con tendoni a righe, lampadine calde e cassette di frutta
    const stallColors = [0xd93829, 0x2563eb, 0x16a34a, 0xea580c];
    const stallCoords: [number, number, number][] = [
      [-1.35, 1.32, 0.35], [-2.18, 1.38, -0.2], [-1.35, 2.18, 1.4], [-2.15, 2.18, 2.15],
    ];
    stallCoords.forEach(([sx, sz, rot], i) => {
      const st = new THREE.Group();
      st.position.set(sx, -0.01, sz);
      st.rotation.y = rot;
      const counter = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.25), WOOD_MAT);
      counter.position.y = 0.07;
      for (const px of [-0.22, 0.22]) {
        for (const pz of [-0.1, 0.1]) {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 6), WOOD_MAT);
          pole.position.set(px, 0.17, pz);
          st.add(pole);
        }
      }
      for (let k = -1; k <= 1; k++) {
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, 0.018, 0.33),
          new THREE.MeshStandardMaterial({ color: k === 0 ? 0xfaf6ee : stallColors[i], roughness: 0.7 }),
        );
        stripe.position.set(k * 0.18, 0.345, 0);
        stripe.rotation.x = 0.18;
        stripe.castShadow = true;
        st.add(stripe);
      }
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), getPorchLanternMat());
      bulb.position.set(0, 0.32, 0.14);
      st.add(bulb);
      for (let k = -1; k <= 1; k++) {
        const crate = new THREE.Mesh(
          new THREE.BoxGeometry(0.11, 0.055, 0.14),
          new THREE.MeshStandardMaterial({ color: [0xf59e0b, 0x22c55e, 0xef4444][(i + k + 3) % 3], roughness: 0.7 }),
        );
        crate.position.set(k * 0.135, 0.165, 0.01);
        st.add(crate);
      }
      counter.castShadow = true;
      st.add(counter);
      this.group.add(st);
    });

    const oak = this.makeTree('oak', 1.15 + rnd() * 0.2);
    oak.position.set(-0.92, -0.02, 0.92);
    this.group.add(oak);
  }

  // ---------- 4B. ATTRATTIVA SIGNATURE TEMATIZZATA PER TABELLONE (Ruota Panoramica / Mulino a Vento / Ruota Alpina) ----------
  private buildSignatureLandmark(): void {
    const roofs = getRoofMats();
    const anchor = new THREE.Group();
    anchor.position.set(2.42, -0.02, 3.44);
    anchor.rotation.y = -0.35;

    if (this.boardId === 'isola') {
      // Mulino a vento mediterraneo bianco con tetto in terracotta e 4 pale in legno + tela che ruotano nella brezza
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.08, 18), STONE_PLINTH);
      base.position.y = 0.04;
      const tower = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.25, 0.82, 20),
        new THREE.MeshStandardMaterial({ color: 0xf7f2e8, roughness: 0.72 }),
      );
      tower.position.y = 0.48;
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.21, 0.24, 20), roofs.terracotta);
      cap.position.y = 1.01;
      const finial = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), BRASS_TRIM);
      finial.position.y = 1.14;
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.17, 0.04), WOOD_MAT);
      door.position.set(0, 0.16, 0.23);
      for (const m of [base, tower, cap, finial, door]) {
        m.castShadow = true;
        m.receiveShadow = true;
        anchor.add(m);
      }

      const rotor = new THREE.Group();
      rotor.position.set(0, 0.84, 0.22);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.08, 12), BRASS_TRIM);
      hub.rotation.x = Math.PI / 2;
      rotor.add(hub);
      const sailMat = new THREE.MeshStandardMaterial({ color: 0xfaf4e4, roughness: 0.78, side: THREE.DoubleSide });
      for (let i = 0; i < 4; i++) {
        const arm = new THREE.Group();
        arm.rotation.z = (i * Math.PI) / 2;
        const spar = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.56, 0.022), WOOD_MAT);
        spar.position.y = 0.28;
        const sail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.44, 0.008), sailMat);
        sail.position.set(0.078, 0.31, 0.008);
        spar.castShadow = sail.castShadow = true;
        arm.add(spar, sail);
        rotor.add(arm);
      }
      anchor.add(rotor);
      this.windmillBlades = rotor;
    } else if (this.boardId === 'valle') {
      // Chalet del Mulino Alpino con tetto in ardesia e ruota idraulica rotante in legno
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.08, 0.42), STONE_PLINTH);
      plinth.position.y = 0.04;
      const chalet = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.36, 0.34), WOOD_MAT);
      chalet.position.y = 0.26;
      const roof = makeGableRoof(0.58, 0.22, 0.44, roofs.slate);
      roof.position.y = 0.44;
      const snowCap = makeGableRoof(0.59, 0.06, 0.45, new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.6 }));
      snowCap.position.y = 0.6;
      for (const m of [plinth, chalet, roof, snowCap]) {
        m.castShadow = true;
        m.receiveShadow = true;
        anchor.add(m);
      }
      const wheel = new THREE.Group();
      wheel.position.set(0.28, 0.26, 0);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.018, 8, 24), WOOD_MAT);
      rim.rotation.y = Math.PI / 2;
      wheel.add(rim);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.016, 0.4), WOOD_MAT);
        spoke.rotation.x = a;
        wheel.add(spoke);
      }
      anchor.add(wheel);
      this.windmillBlades = wheel;
    } else {
      // Città sul Lago: Ruota Panoramica Storica illuminata sul lungolago con 10 cabine basculanti colorate!
      const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.4, 0.06, 20), STONE_PLINTH);
      plinth.position.y = 0.03;
      anchor.add(plinth);
      // Supporti ad A in ferro battuto (davanti e dietro)
      for (const sz of [-0.14, 0.14]) {
        for (const sx of [-1, 1]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.86, 8), DARK_IRON);
          leg.position.set(sx * 0.16, 0.44, sz);
          leg.rotation.z = sx * 0.36;
          leg.castShadow = true;
          anchor.add(leg);
        }
      }
      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.34, 12), BRASS_TRIM);
      axle.rotation.x = Math.PI / 2;
      axle.position.y = 0.82;
      anchor.add(axle);

      const rotor = new THREE.Group();
      rotor.position.set(0, 0.82, 0);
      const R = 0.54;
      for (const sz of [-0.07, 0.07]) {
        const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.014, 8, 32), BRASS_TRIM);
        rim.position.z = sz;
        rim.castShadow = true;
        rotor.add(rim);
      }
      const cabinCols = [0xd93829, 0xeab308, 0x2563eb, 0x16a34a, 0xa855f7];
      const count = 10;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2;
        const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, R * 2, 6), DARK_IRON);
        spoke.rotation.z = a;
        rotor.add(spoke);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 6), this.lampMat);
        bulb.position.set(Math.cos(a) * R, Math.sin(a) * R, 0.075);
        rotor.add(bulb);

        // Cabina passeggeri che rimane verticale mentre la ruota gira
        const cab = new THREE.Group();
        cab.position.set(Math.cos(a) * R, Math.sin(a) * R, 0);
        const hanger = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.06, 0.14), DARK_IRON);
        hanger.position.y = -0.02;
        const pod = new THREE.Mesh(
          new THREE.BoxGeometry(0.088, 0.078, 0.1),
          new THREE.MeshStandardMaterial({ color: cabinCols[i % cabinCols.length], roughness: 0.28, metalness: 0.18 }),
        );
        pod.position.y = -0.07;
        pod.castShadow = true;
        const win = new THREE.Mesh(new THREE.BoxGeometry(0.092, 0.028, 0.065), getPorchLanternMat());
        win.position.y = -0.062;
        cab.add(hanger, pod, win);
        rotor.add(cab);
        this.ferrisCabins.push(cab);
      }
      anchor.add(rotor);
      this.ferrisRotor = rotor;
    }

    this.group.add(anchor);
  }

  // ---------- 10. MONGOLFIERA ANIMATA SOPRA IL DIORAMA ----------
  private buildHotAirBalloon(): void {
    const bg = new THREE.Group();
    const envGeo = new THREE.SphereGeometry(0.32, 20, 16);
    const stripeCols = [0xc92a3e, 0xf7efe0, 0xd9a134, 0x1d6b4c];
    // Pallone composto da spicchi bicolore + collarino inferiore
    const mainBall = new THREE.Mesh(
      envGeo,
      new THREE.MeshStandardMaterial({ color: stripeCols[0], roughness: 0.65 }),
    );
    mainBall.scale.set(0.95, 1.18, 0.95);
    mainBall.position.y = 0.44;
    mainBall.castShadow = true;
    bg.add(mainBall);

    // 4 bande verticali a contrasto in oro/avorio
    for (let i = 0; i < 4; i++) {
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(0.305, 0.032, 8, 24),
        new THREE.MeshStandardMaterial({ color: i % 2 === 0 ? stripeCols[1] : stripeCols[2], roughness: 0.62 }),
      );
      band.position.y = 0.44;
      band.scale.set(0.96, 1.17, 0.96);
      band.rotation.y = (i * Math.PI) / 4;
      bg.add(band);
    }
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.08, 0.14, 14), new THREE.MeshStandardMaterial({ color: stripeCols[2], roughness: 0.55 }));
    skirt.position.y = 0.06;
    const burnerMat = new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xff8c24, emissiveIntensity: 1.1, roughness: 0.2 });
    this.balloonBurnerMat = burnerMat;
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 8), burnerMat);
    flame.position.y = -0.01;
    const basket = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.11, 0.14), WOOD_MAT);
    basket.position.y = -0.14;
    basket.castShadow = true;
    for (const sx of [-0.055, 0.055]) {
      for (const sz of [-0.055, 0.055]) {
        const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.14, 4), DARK_IRON);
        rope.position.set(sx, -0.04, sz);
        bg.add(rope);
      }
    }
    bg.add(skirt, flame, basket);
    bg.position.set(-2.4, 3.05, 2.2);
    if (this.terrain) bg.scale.setScalar(0.72);
    this.balloonGroup = bg;
    this.group.add(bg);
  }

  // ---------- 11. STORMO DI GABBIANI / UCCELLI IN VOLO ----------
  private buildBirds(rnd: () => number): void {
    const birdMat = new THREE.MeshStandardMaterial({ color: 0xf8f9fa, roughness: 0.65, side: THREE.DoubleSide });
    const wingGeo = new THREE.BoxGeometry(0.09, 0.008, 0.032);
    wingGeo.translate(0.045, 0, 0);
    const bodyGeo = new THREE.ConeGeometry(0.015, 0.07, 6);
    bodyGeo.rotateX(Math.PI / 2);

    for (let i = 0; i < 6; i++) {
      const root = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, birdMat);
      const leftWing = new THREE.Mesh(wingGeo, birdMat);
      leftWing.rotation.y = Math.PI;
      const rightWing = new THREE.Mesh(wingGeo, birdMat);
      root.add(body, leftWing, rightWing);
      this.group.add(root);
      this.birds.push({
        root,
        leftWing,
        rightWing,
        radius: 1.4 + rnd() * 2.2,
        speed: 0.34 + rnd() * 0.22,
        phase: rnd() * Math.PI * 2,
        height: 2.05 + rnd() * 0.75,
        centerX: i < 3 ? LAKE.x * 0.65 : PARK.x * 0.55,
        centerZ: i < 3 ? LAKE.z * 0.65 : PARK.z * 0.55,
      });
    }
  }

  // ---------- 12. NUVOLE VOLUMETRICHE STILIZZATE NEL CIELO ----------
  private buildClouds(rnd: () => number): void {
    const puffGeo = new THREE.SphereGeometry(0.65, 10, 8);
    for (let i = 0; i < 6; i++) {
      const cg = new THREE.Group();
      const puffs = 3 + (i % 3);
      for (let k = 0; k < puffs; k++) {
        const m = new THREE.Mesh(puffGeo, this.cloudMat);
        const s = 0.68 + (k === 1 ? 0.42 : (k % 2) * 0.18);
        m.scale.set(s * 1.35, s * 0.56, s * 0.95);
        m.position.set((k - (puffs - 1) / 2) * 0.78, (k % 2) * 0.16, ((k * 7) % 3 - 1) * 0.22);
        cg.add(m);
      }
      this.group.add(cg);
      this.clouds.push({
        group: cg,
        radius: 12.5 + rnd() * 6,
        speed: 0.018 + rnd() * 0.014,
        angle: (i / 6) * Math.PI * 2 + rnd() * 0.4,
        height: 6.4 + rnd() * 2.2,
      });
    }
  }

  // ---------- 13. SBUFFI DI FUMO DAI COMIGNOLI ----------
  private buildSmokePuffs(): void {
    const geo = new THREE.SphereGeometry(0.055, 8, 6);
    for (const origin of this.chimneys) {
      for (let k = 0; k < 3; k++) {
        const mesh = new THREE.Mesh(geo, this.smokeMat);
        mesh.position.copy(origin);
        this.group.add(mesh);
        this.smokePuffs.push({ mesh, origin, phase: k / 3, speed: 0.28 + (k % 2) * 0.05 });
      }
    }
  }

  // ---------- 5. PIAZZA CENTRALE & 2 MAZZI DI CARTE FISICI 3D ----------
  private buildCentralPlazaAndDecks(): void {
    const curb = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.88, 0.05, 36), STONE_PLINTH);
    curb.position.y = 0.0;
    curb.receiveShadow = true;
    this.group.add(curb);

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const bush = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 8), HEDGE_MAT);
      bush.scale.set(1.2, 0.72, 1.2);
      bush.position.set(Math.cos(a) * 0.68, 0.055, Math.sin(a) * 0.68);
      bush.castShadow = true;
      this.group.add(bush);
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.048, 0.05, 12), DARK_IRON);
      lamp.position.set(Math.cos(a) * 0.36, 0.04, Math.sin(a) * 0.36);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.03, 12), this.lampMat);
      lens.rotation.x = -Math.PI / 2;
      lens.position.set(Math.cos(a) * 0.36, 0.066, Math.sin(a) * 0.36);
      this.group.add(lamp, lens);
    }

    // 2 Mazzi fisici di carte 3D su piazzole diagonali tangenti alla rotonda (fuori da strade e incroci!)
    const decks: [number, number, number, 'sorte' | 'quartiere'][] = [
      [-1.16, -1.16, -Math.PI / 4, 'sorte'],
      [1.16, 1.16, Math.PI * 0.75, 'quartiere'],
    ];
    for (const [dx, dz, rot, kind] of decks) {
      const dg = new THREE.Group();
      dg.position.set(dx, 0.01, dz);
      dg.rotation.y = rot;
      const tray = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.035, 0.68), STONE_PLINTH);
      tray.receiveShadow = true;
      dg.add(tray);
      const topTex = cardDeckTexture(kind);
      const cardSide = new THREE.MeshStandardMaterial({ color: 0xf4efe4, roughness: 0.75 });
      const cardTop = new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.45 });
      const stack = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.13, 0.58), [cardSide, cardSide, cardTop, cardSide, cardSide, cardSide]);
      stack.position.y = 0.088;
      stack.castShadow = true;
      const topCard = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.014, 0.58), [cardSide, cardSide, cardTop, cardSide, cardSide, cardSide]);
      topCard.position.set(0.015, 0.165, -0.01);
      topCard.rotation.y = 0.06;
      topCard.castShadow = true;
      dg.add(stack, topCard);
      this.group.add(dg);
    }
  }

  // ---------- 6. SCRITTA AEREA FLUTTUANTE 3D: "Gioco FOLLE!" (sollevata sopra lo skyline!) ----------
  private buildFloatingSign(): void {
    const { map, emissive } = floatingSignTextures();
    this.signGroup.position.set(0, 3.45, 0);

    const w = 3.85, h = 1.18, depth = 0.16;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, h + 0.16, depth), BRASS_TRIM);
    this.signGroup.add(frame);

    const body = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, h + 0.05, depth + 0.02), DARK_IRON);
    this.signGroup.add(body);

    const faceMat = new THREE.MeshStandardMaterial({
      map,
      emissiveMap: emissive,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.88,
      roughness: 0.22,
      metalness: 0.18,
    });
    const front = new THREE.Mesh(new THREE.PlaneGeometry(w, h), faceMat);
    front.position.z = depth / 2 + 0.016;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(w, h), faceMat);
    back.position.z = -(depth / 2 + 0.016);
    back.rotation.y = Math.PI;
    this.signGroup.add(front, back);

    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const stud = new THREE.Mesh(new THREE.OctahedronGeometry(0.095, 0), BRASS_TRIM);
        stud.position.set(sx * (w / 2 + 0.08), sy * (h / 2 + 0.08), 0);
        this.signGroup.add(stud);
      }
    }
    const sparkMat = new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xfbbf24, emissiveIntensity: 1.25, roughness: 0.15 });
    for (let i = 0; i < 6; i++) {
      const sp = new THREE.Mesh(new THREE.OctahedronGeometry(0.082, 0), sparkMat);
      this.signGroup.add(sp);
      this.signSparks.push(sp);
    }

    this.group.add(this.signGroup);

    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.28, 0.44, 3.15, 24, 1, true), this.signBeamMat);
    beam.position.set(0, 1.64, 0);
    this.group.add(beam);
  }

  // ---------- 7. LAMPIONI D'EPOCA ----------
  private buildStreetLamps(): void {
    const spots: [number, number, number][] = [];
    for (const t of [-3.1, -1.55, 1.55, 3.1]) {
      spots.push([t, -3.65, 0], [t, 3.65, Math.PI], [-3.65, t, Math.PI / 2], [3.65, t, -Math.PI / 2]);
    }
    const haloGeo = new THREE.SphereGeometry(0.18, 10, 8);
    for (const [lx, lz, rot] of spots) {
      const lg = new THREE.Group();
      lg.position.set(lx, -0.02, lz);
      lg.rotation.y = rot;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.04, 0.09, 8), DARK_IRON);
      base.position.y = 0.045;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.02, 0.48, 8), DARK_IRON);
      pole.position.y = 0.28;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.018, 0.12), DARK_IRON);
      arm.position.set(0, 0.51, -0.05);
      const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.046, 10, 8), this.lampMat);
      lantern.position.set(0, 0.485, -0.1);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.038, 8), DARK_IRON);
      cap.position.set(0, 0.53, -0.1);
      const halo = new THREE.Mesh(haloGeo, this.haloMat);
      halo.position.set(0, 0.485, -0.1);
      pole.castShadow = true;
      lg.add(base, pole, arm, lantern, cap, halo);
      this.group.add(lg);
      this.lamps.push(lg);
    }
  }

  // ---------- 8. MICRO-TRAFFICO ANIMATO ----------
  private buildTrafficCars(): void {
    const specs: [number, number, number, boolean][] = [
      [0xd93829, 0.05, 0.028, false],
      [0xeab308, 0.42, 0.024, false],
      [0x2f6f4f, 0.74, 0.021, true],
    ];
    for (const [col, startT, speed, isBus] of specs) {
      const cg = new THREE.Group();
      const paint = new THREE.MeshStandardMaterial({ color: col, roughness: 0.26, metalness: 0.3 });
      const len = isBus ? 0.36 : 0.25;
      const h = isBus ? 0.13 : 0.07;
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.12, h, len), paint);
      body.position.y = 0.026 + h / 2;
      body.castShadow = true;
      cg.add(body);
      if (!isBus) {
        const cab = new THREE.Mesh(new THREE.BoxGeometry(0.104, 0.058, 0.125), GLASS_DARK);
        cab.position.set(0, 0.112, -0.015);
        cab.castShadow = true;
        cg.add(cab);
      } else {
        // Tram storico stile Liberty/milanese con finestre calde, tetto curvo e pantografo in ottone!
        const win = new THREE.Mesh(
          new THREE.BoxGeometry(0.126, 0.048, len * 0.84),
          new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffd27a, emissiveIntensity: 0.55 }),
        );
        win.position.set(0, 0.114, 0);
        const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.062, len * 0.94, 10), new THREE.MeshStandardMaterial({ color: 0xf4ecd8, roughness: 0.55 }));
        roof.rotation.x = Math.PI / 2;
        roof.scale.set(1, 1, 0.45);
        roof.position.set(0, 0.162, 0);
        const panto = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.036, 0.07), BRASS_TRIM);
        panto.position.set(0, 0.195, 0);
        const bumperF = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.016, 0.02), BRASS_TRIM);
        bumperF.position.set(0, 0.036, len / 2 + 0.008);
        cg.add(win, roof, panto, bumperF);
      }
      const wheelMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.9 });
      for (const wx of [-0.06, 0.06]) {
        for (const wz of [-len * 0.32, len * 0.32]) {
          const w = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.02, 10), wheelMat);
          w.rotation.z = Math.PI / 2;
          w.position.set(wx, 0.026, wz);
          cg.add(w);
        }
      }
      for (const lx of [-0.038, 0.038]) {
        const hl = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), this.carLightsMat);
        hl.position.set(lx, 0.058, len / 2 + 0.004);
        const tl = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 6), new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 0.9 }));
        tl.position.set(lx, 0.058, -len / 2 - 0.004);
        cg.add(hl, tl);
      }
      this.group.add(cg);
      this.cars.push({ mesh: cg, t: startT, speed, lane: isBus ? 3.92 : 4.14 });
    }
  }

  // ---------- 9. MONUMENTI ARCHITETTONICI SUI 4 ANGOLI (sull'apron esterno, orientati verso il centro, ZERO sovrapposizioni!) ----------
  private buildCornerLandmarks(): void {
    const roofs = getRoofMats();

    // Angolo 0 — PARTENZA (+5.80, +5.80): Arco Trionfale Neoclassico tangente all'angolo (fronte +Z verso il centro!)
    const startArch = new THREE.Group();
    startArch.position.set(5.8, -0.04, 5.8);
    startArch.rotation.y = -Math.PI * 0.75;
    for (const sx of [-0.3, 0.3]) {
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 0.16), STONE_LIGHT);
      pier.position.set(sx, 0.31, 0);
      pier.castShadow = true;
      const baseP = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.2), STONE_PLINTH);
      baseP.position.set(sx, 0.05, 0);
      const urn = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), BRASS_TRIM);
      urn.position.set(sx, 0.85, 0);
      startArch.add(pier, baseP, urn);
    }
    const entab = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.14, 0.18), new THREE.MeshStandardMaterial({ color: 0xd93829, roughness: 0.38 }));
    entab.position.set(0, 0.68, 0);
    const attic = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.08, 0.16), STONE_LIGHT);
    attic.position.set(0, 0.78, 0);
    const goldTop = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.026, 0.21), BRASS_TRIM);
    goldTop.position.set(0, 0.75, 0);
    for (const m of [entab, attic, goldTop]) { m.castShadow = true; startArch.add(m); }
    this.group.add(startArch);

    // Angolo 10 — CASERMA (-5.80, +5.80): Stazione di Polizia Neoclassica orientata verso il centro!
    const jail = new THREE.Group();
    jail.position.set(-5.8, -0.04, 5.8);
    jail.rotation.y = Math.PI * 0.75;
    const jBase = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.07, 0.44), STONE_PLINTH);
    jBase.position.y = 0.035;
    const jBody = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.44, 0.38), makeLitFacade('#dcd7cc', '#1e293b', 3, 2, true, 88, 'stone'));
    jBody.position.y = 0.29;
    const jCorn = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.034, 0.42), STONE_LIGHT);
    jCorn.position.y = 0.52;
    const jRoof = makeGableRoof(0.54, 0.13, 0.44, roofs.slate);
    jRoof.position.y = 0.535;
    for (let k = -1; k <= 1; k++) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.17, 8), DARK_IRON);
      bar.position.set(k * 0.048 - 0.125, 0.33, 0.198);
      jail.add(bar);
    }
    const blueMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, emissive: 0x2563eb, emissiveIntensity: 1.5 });
    const redMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.2 });
    const bLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.064, 12), blueMat);
    bLamp.position.set(-0.09, 0.67, 0);
    const rLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.064, 12), redMat);
    rLamp.position.set(0.09, 0.67, 0);
    for (const m of [jBase, jBody, jCorn, jRoof]) { m.castShadow = true; m.receiveShadow = true; jail.add(m); }
    jail.add(bLamp, rLamp);
    this.policeBeacons = { blue: blueMat, red: redMat };
    this.group.add(jail);

    // Angolo 20 — PANCHINA DEL PARCO (-5.80, -5.80): Pergolato + panchina + quercia orientati verso il centro!
    const freeCorner = new THREE.Group();
    freeCorner.position.set(-5.8, -0.04, -5.8);
    freeCorner.rotation.y = Math.PI * 0.25;
    const b3d = this.makeBench();
    b3d.scale.setScalar(1.45);
    const t3d = this.makeTree('oak', 1.05);
    t3d.position.set(0.32, 0, -0.02);
    for (const sx of [-0.22, 0.22]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.42, 8), WOOD_MAT);
      p.position.set(sx, 0.21, -0.04);
      p.castShadow = true;
      freeCorner.add(p);
    }
    const pergola = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.024, 0.22), WOOD_MAT);
    pergola.position.set(0, 0.42, -0.03);
    pergola.castShadow = true;
    freeCorner.add(b3d, t3d, pergola);
    this.group.add(freeCorner);

    // Angolo 30 — FERMATO DAI VIGILI (+5.80, -5.80): Garitta + semaforo 3 luci + sbarra orientati verso il centro!
    const copCorner = new THREE.Group();
    copCorner.position.set(5.8, -0.04, -5.8);
    copCorner.rotation.y = -Math.PI * 0.25;
    const booth = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.4, 0.26), STONE_LIGHT);
    booth.position.set(0.18, 0.2, -0.04);
    const boothRoof = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.13, 4), roofs.slate);
    boothRoof.position.set(0.18, 0.46, -0.04);
    boothRoof.rotation.y = Math.PI / 4;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.6, 10), DARK_IRON);
    post.position.set(-0.2, 0.3, 0.02);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.26, 0.09), DARK_IRON);
    box.position.set(-0.2, 0.5, 0.02);
    const tlRed = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.5 });
    const tlAmb = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.1 });
    const tlGrn = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.1 });
    for (const [ly, mat] of [[0.58, tlRed], [0.5, tlAmb], [0.42, tlGrn]] as [number, THREE.MeshStandardMaterial][]) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), mat);
      l.position.set(-0.2, ly, 0.068);
      copCorner.add(l);
    }
    this.trafficLights = { red: tlRed, amber: tlAmb, green: tlGrn };
    for (let k = 0; k < 5; k++) {
      const seg = new THREE.Mesh(new THREE.BoxGeometry(0.084, 0.028, 0.022), new THREE.MeshStandardMaterial({ color: k % 2 === 0 ? 0xd93829 : 0xfafafa }));
      seg.position.set(0.08 - k * 0.08, 0.18 + k * 0.024, 0.09);
      seg.rotation.z = -0.28;
      copCorner.add(seg);
    }
    for (const m of [booth, boothRoof, post, box]) { m.castShadow = true; copCorner.add(m); }
    this.group.add(copCorner);
  }

  // Quanta città si vede: con la qualità bassa niente lampioni, barche né animazioni secondarie
  setDetail(d: { trees: number; lamps: boolean; boats: boolean }): void {
    for (const l of this.lamps) l.visible = d.lamps;
    for (const b of this.boats) b.visible = d.boats;
    for (const c of this.cars) c.mesh.visible = d.boats;
    for (const b of this.birds) b.root.visible = d.boats;
    for (const cl of this.clouds) cl.group.visible = d.boats;
    for (const f of this.fountainDrops) f.mesh.visible = d.boats;
    for (const m of this.movers) m.obj.visible = d.boats;
    for (const s of this.smokePuffs) s.mesh.visible = d.lamps;
    for (const r of this.waterRipples) r.mesh.visible = d.boats;
    if (this.balloonGroup) this.balloonGroup.visible = d.lamps;
  }

  // ---------- Ciclo Giorno/Notte ----------
  setNight(n: number, sunAngle = 0): void {
    const glow = THREE.MathUtils.smoothstep(n, 0.28, 0.88);
    for (const m of nightMaterials) m.emissiveIntensity = glow * 1.4;
    this.lampMat.emissiveIntensity = 0.15 + glow * 2.6;
    this.haloMat.opacity = glow * 0.28;
    // di giorno aloni e stelle sono invisibili: non si disegnano proprio
    this.haloMat.visible = this.haloMat.opacity > 0.005;
    this.carLightsMat.emissiveIntensity = 0.2 + glow * 2.2;
    if (this.groundMat) this.groundMat.emissiveIntensity = glow * 0.64;
    this.signBeamMat.opacity = 0.03 + glow * 0.14;
    this.waterMat.color.setHex(this.dayWater).lerp(this.nightWater, n);
    this.cloudMat.color.setHex(0xffffff).lerp(new THREE.Color(0x2d3b5c), n);
    this.cloudMat.opacity = 0.84 - n * 0.34;
    this.starsMat.opacity = THREE.MathUtils.smoothstep(n, 0.45, 0.95) * 0.92;
    this.starsMat.visible = this.starsMat.opacity > 0.005;

    const R = 28;
    const sy = Math.cos(sunAngle) * R * 0.65;
    const sx = Math.sin(sunAngle) * R;
    const sz = -10;
    this.sunMesh.position.set(sx, sy, sz);
    this.sunMesh.visible = sy > -2;
    this.moonMesh.position.set(-sx, -sy, sz);
    this.moonMesh.visible = -sy > -2;
  }

  // ---------- Animazioni continue ----------
  update(dt: number, still: boolean): void {
    if (still) return;
    this.time += dt;

    // 1. Scritta fluttuante "Gioco Folle!" ben sopra lo skyline
    this.signGroup.position.y = 3.48 + Math.sin(this.time * 1.7) * 0.16;
    this.signGroup.rotation.y = this.time * 0.38;
    this.signGroup.rotation.z = Math.sin(this.time * 1.1) * 0.035;
    this.signSparks.forEach((sp, i) => {
      const a = this.time * 1.1 + (i / this.signSparks.length) * Math.PI * 2;
      sp.position.set(Math.cos(a) * 2.22, Math.sin(a * 2) * 0.58, Math.sin(a) * 0.48);
      sp.rotation.y += dt * 3;
    });

    // 2. Barche a vela + increspature del lago
    if (this.boats[0]?.visible) {
      this.boats.forEach((b, i) => {
        const path = this.boatPaths[i % Math.max(1, this.boatPaths.length)];
        if (path) {
          // tabelloni illustrati: la barca segue il suo giro nell'acqua
          const u = (this.time * (0.018 + i * 0.004) + i * 0.37) % 1;
          const p = path.getPointAt(u, this.boatPoint);
          const tg = path.getTangentAt(u, this.boatDirection);
          const wake = this.wakes[i];
          wake.scale.z = 1 + 0.09 * Math.sin(this.time * 4.3 + i);
          wake.scale.x = 1 + 0.05 * Math.sin(this.time * 3.8 + i);
          const wy = this.terrain ? this.terrain.waterY(p.x, p.z) : 0;
          b.position.set(p.x, wy - 0.012 + Math.sin(this.time * 2.4 + i) * 0.006, p.z);
          b.rotation.y = -Math.atan2(tg.z, tg.x);
          b.rotation.z = Math.sin(this.time * 2.1 + i) * 0.05;
          return;
        }
        const a = this.time * (0.14 + i * 0.045) + i * ((Math.PI * 2) / 3);
        const o = this.boatOrbit;
        const r = o.radii[i % o.radii.length];
        b.position.set(o.x + Math.cos(a) * r, -0.015 + Math.sin(this.time * 2.4 + i) * 0.008, o.z + Math.sin(a) * r);
        b.rotation.y = -a + Math.PI / 2;
        b.rotation.z = Math.sin(this.time * 2.1 + i) * 0.06;
      });
      for (const rp of this.waterRipples) {
        const u = (this.time * 0.24 + rp.phase) % 1;
        const sc = 0.6 + u * 4.4;
        rp.mesh.scale.set(sc, sc, 1);
        rp.mesh.visible = u < 0.96;
      }
    }

    // 3. Zampilli della fontana monumentale
    if (this.fountainDrops[0]?.mesh.visible) {
      for (const d of this.fountainDrops) {
        const u = (this.time * 0.95 + d.phase) % 1;
        const r = d.radius * u;
        const f = this.fountainAt;
        const y = f.y + 0.28 * u - 0.65 * u * u;
        d.mesh.position.set(f.x + Math.cos(d.angle) * r, Math.max(f.y - 0.4, y), f.z + Math.sin(d.angle) * r);
        const s = 0.55 + Math.sin(u * Math.PI) * 0.72;
        d.mesh.scale.setScalar(s);
      }
    }

    // 4. Ruota panoramica / Mulino a vento / Ruota idraulica alpina
    if (this.ferrisRotor) {
      this.ferrisRotor.rotation.z = this.time * 0.34;
      for (const cab of this.ferrisCabins) cab.rotation.z = -this.ferrisRotor.rotation.z;
    }
    if (this.windmillBlades) {
      if (this.boardId === 'valle') this.windmillBlades.rotation.x = this.time * 0.85;
      else this.windmillBlades.rotation.z = -this.time * 0.72;
    }
    this.rotors.forEach((r, i) => (r.rotation.z = -this.time * (0.62 + i * 0.09)));
    if (this.movers[0]?.obj.visible) for (const m of this.movers) m.step(this.time);

    // 5. Mongolfiera in volo lento e fiamma calda
    if (this.balloonGroup && this.balloonGroup.visible) {
      const a = this.time * 0.14;
      this.balloonGroup.position.set(
        Math.cos(a) * 3.49,
        2.95 + Math.sin(this.time * 0.9) * 0.22,
        Math.sin(a) * 3.22,
      );
      this.balloonGroup.rotation.y = -a;
      this.balloonGroup.rotation.z = Math.sin(this.time * 0.7) * 0.04;
      if (this.balloonBurnerMat) {
        this.balloonBurnerMat.emissiveIntensity = 0.9 + Math.sin(this.time * 11) * 0.45;
      }
    }

    // 6. Stormo di uccelli che volteggiano con battito d'ali
    if (this.birds[0]?.root.visible) {
      for (const b of this.birds) {
        const a = this.time * b.speed + b.phase;
        b.root.position.set(
          b.centerX + Math.cos(a) * b.radius,
          b.height + Math.sin(this.time * 1.4 + b.phase) * 0.12,
          b.centerZ + Math.sin(a) * b.radius,
        );
        b.root.rotation.y = -a;
        const flap = Math.sin(this.time * 9.5 + b.phase * 4) * 0.52;
        b.leftWing.rotation.z = -flap;
        b.rightWing.rotation.z = flap;
      }
    }

    // 7. Nuvole che scorrono dolcemente nel cielo
    if (this.clouds[0]?.group.visible) {
      for (const cl of this.clouds) {
        const a = cl.angle + this.time * cl.speed;
        cl.group.position.set(Math.cos(a) * cl.radius, cl.height, Math.sin(a) * cl.radius);
        cl.group.rotation.y = -a;
      }
    }

    // 8. Sbuffi di fumo che salgono dai comignoli
    if (this.smokePuffs[0]?.mesh.visible) {
      for (const sp of this.smokePuffs) {
        const u = (this.time * sp.speed + sp.phase) % 1;
        sp.mesh.position.set(
          sp.origin.x + Math.sin(u * 4 + sp.phase * 6) * 0.08 + u * 0.18,
          sp.origin.y + u * 0.65,
          sp.origin.z + u * 0.09,
        );
        const sc = 0.45 + u * 1.25;
        sp.mesh.scale.setScalar(sc * (1 - u * 0.6));
      }
    }

    if (this.terrain && this.waterMat.normalMap) {
      // le onde scorrono piano sull'acqua
      this.waterMat.normalMap.offset.set(this.time * 0.012, this.time * 0.007);
    }
        if (this.lighthouseBeam) this.lighthouseBeam.rotation.y += dt * 1.35;
    if (this.towerBeacon) {
      const s = 0.8 + Math.sin(this.time * 6) * 0.35;
      this.towerBeacon.scale.setScalar(s);
    }

    if (this.policeBeacons) {
      const flash = Math.sin(this.time * 9) > 0;
      this.policeBeacons.blue.emissiveIntensity = flash ? 2.2 : 0.1;
      this.policeBeacons.red.emissiveIntensity = flash ? 0.1 : 2.2;
    }
    if (this.trafficLights) {
      const phase = Math.floor(this.time * 0.45) % 3;
      this.trafficLights.red.emissiveIntensity = phase === 0 ? 1.8 : 0.08;
      this.trafficLights.green.emissiveIntensity = phase === 1 ? 1.8 : 0.08;
      this.trafficLights.amber.emissiveIntensity = phase === 2 ? 1.8 : 0.08;
    }

    if (this.cars[0]?.mesh.visible) {
      for (const c of this.cars) {
        c.t = (c.t + dt * c.speed) % 1;
        const L = c.lane;
        const p = c.t * 4;
        const seg = Math.floor(p);
        const f = p - seg;
        let x = 0, z = 0, yaw = 0;
        if (seg === 0) { x = -L + f * 2 * L; z = -L; yaw = Math.PI / 2; }
        else if (seg === 1) { x = L; z = -L + f * 2 * L; yaw = 0; }
        else if (seg === 2) { x = L - f * 2 * L; z = L; yaw = -Math.PI / 2; }
        else { x = -L; z = L - f * 2 * L; yaw = Math.PI; }
        c.mesh.position.set(x, -0.015, z);
        c.mesh.rotation.y = yaw;
      }
    }
  }
}

export type SkyMode = 'cycle' | 'day' | 'night';

interface SkyKey {
  bg: number;
  hemiSky: number;
  hemiGround: number;
  hemi: number;
  sun: number;
  sunColor: number;
  night: number;
}

const SKY: SkyKey[] = [
  { bg: 0xb9dcf2, hemiSky: 0xffffff, hemiGround: 0x6f7f6e, hemi: 1.4, sun: 2.3, sunColor: 0xfffaf0, night: 0 },
  { bg: 0xec9e6c, hemiSky: 0xffcfa8, hemiGround: 0x6e5b4e, hemi: 1.1, sun: 1.8, sunColor: 0xff8c42, night: 0.42 },
  { bg: 0x0d1528, hemiSky: 0x7b91cc, hemiGround: 0x1e2432, hemi: 0.65, sun: 0.55, sunColor: 0x9fb8ff, night: 1 },
  { bg: 0xf1c2b8, hemiSky: 0xffe0d4, hemiGround: 0x7a767a, hemi: 1.15, sun: 1.6, sunColor: 0xffb896, night: 0.32 },
];
export const SKY_STEPS = SKY.length;

export function skyAt(phase: number): SkyKey & { sunAngle: number } {
  const p = ((phase % SKY.length) + SKY.length) % SKY.length;
  const i = Math.floor(p);
  const f = THREE.MathUtils.smoothstep(p - i, 0, 1);
  const a = SKY[i];
  const b = SKY[(i + 1) % SKY.length];
  const mix = (x: number, y: number) => new THREE.Color(x).lerp(new THREE.Color(y), f).getHex();
  return {
    bg: mix(a.bg, b.bg),
    hemiSky: mix(a.hemiSky, b.hemiSky),
    hemiGround: mix(a.hemiGround, b.hemiGround),
    hemi: a.hemi + (b.hemi - a.hemi) * f,
    sun: a.sun + (b.sun - a.sun) * f,
    sunColor: mix(a.sunColor, b.sunColor),
    night: a.night + (b.night - a.night) * f,
    sunAngle: (p / SKY.length) * Math.PI * 2,
  };
}
