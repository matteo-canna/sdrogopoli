// Pedine: forme semplici (finché il personaggio 3D non è pronto), freccia del turno e reazioni.
import * as THREE from 'three';
import type { GameState, LandmarkId } from '../../engine';
import type { Piece, Reaction } from './characters3d';
import { inkOn } from '../characters';

export interface Hop {
  origin: number;
  index: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  height: number;
}

export interface TokenView {
  mesh: THREE.Group;
  shownPosition: number;
  queue: Hop[];
  hopTime: number;
  // personaggio animato (null finché non è caricato: intanto si vede la pedina semplice)
  character: Piece | null;
  // momento in cui nascondere la pedina dopo la bancarotta
  hideAt: number;
  wasBankrupt: boolean;
  inJail: boolean;
  // reazione da mostrare appena il personaggio si ferma
  pendingReaction: Reaction | null;
}

// Come reagisce un giocatore a quello che è appena successo (null = nessuna reazione).
export function reactionFor(prev: GameState, next: GameState, playerId: number): Reaction | null {
  const before = prev.players[playerId];
  const after = next.players[playerId];
  if (!before || !after || after.bankrupt) return null;
  const owned = [0, 0];
  const houses = [0, 0];
  [prev, next].forEach((s, k) => {
    for (const o of Object.values(s.ownership)) {
      if (o.owner !== playerId) continue;
      owned[k]++;
      houses[k] += o.houses;
    }
  });
  if (houses[1] > houses[0]) return 'build';
  if (owned[1] > owned[0]) return 'cheer';
  if (after.money < before.money) return 'hit';
  if (after.money > before.money) return 'collect';
  return null;
}

// Ogni giocatore ha una pedina di forma diversa, oltre che di colore diverso.
export function makeToken(color: string, shape: number): THREE.Group {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.15 });
  const g = new THREE.Group();
  const parts: THREE.Mesh[] = [];
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.17, 0.06, 28), mat);
  base.position.y = 0.03;
  parts.push(base);
  switch (shape % 4) {
    case 0: {
      // pedone: cono e testa tonda
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.36, 24), mat);
      body.position.y = 0.22;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 24, 16), mat);
      head.position.y = 0.44;
      parts.push(body, head);
      break;
    }
    case 1: {
      // torre: cilindro con merli
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.34, 20), mat);
      body.position.y = 0.23;
      parts.push(body);
      for (let k = 0; k < 4; k++) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 0.06), mat);
        const a = (k * Math.PI) / 2;
        m.position.set(Math.cos(a) * 0.08, 0.43, Math.sin(a) * 0.08);
        parts.push(m);
      }
      break;
    }
    case 2: {
      // gemma: ottaedro su uno stelo
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 0.16, 12), mat);
      stem.position.y = 0.14;
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.16), mat);
      gem.position.y = 0.36;
      gem.scale.y = 1.3;
      parts.push(stem, gem);
      break;
    }
    default: {
      // anello: un toro in piedi
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.1, 12), mat);
      stem.position.y = 0.1;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.05, 14, 28), mat);
      ring.position.y = 0.3;
      parts.push(stem, ring);
    }
  }
  for (const m of parts) {
    m.castShadow = true;
    g.add(m);
  }
  return g;
}

// Indicatore cristallino dorato che fluttua sopra la pedina di chi è di turno.
export function makeMarker(): THREE.Group {
  const g = new THREE.Group();
  const gemMat = new THREE.MeshPhysicalMaterial({
    color: 0xffdf70,
    emissive: 0xe6a825,
    emissiveIntensity: 0.72,
    roughness: 0.14,
    metalness: 0.75,
    clearcoat: 1.0,
  });
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.115, 0), gemMat);
  gem.scale.set(0.9, 1.35, 0.9);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.145, 0.016, 10, 24),
    new THREE.MeshStandardMaterial({ color: 0xf4d378, emissive: 0xd99b1e, emissiveIntensity: 0.5, roughness: 0.2, metalness: 0.92 }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -0.02;
  g.add(gem, ring);
  return g;
}


// Bandierina sulla casella posseduta: colore e sigla del proprietario (sbiadita se ipotecata).
const flagTextures = new Map<string, THREE.CanvasTexture>();
function flagTexture(color: string, mark: string): THREE.CanvasTexture {
  const key = `${color}|${mark}`;
  let tex = flagTextures.get(key);
  if (!tex) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 84;
    const g = c.getContext('2d')!;
    g.fillStyle = color;
    g.fillRect(0, 0, 128, 84);
    g.strokeStyle = 'rgba(255,248,224,0.92)';
    g.lineWidth = 7;
    g.strokeRect(4, 4, 120, 76);
    g.fillStyle = inkOn(color);
    g.font = `800 ${mark.length > 1 ? 42 : 54}px "Plus Jakarta Sans", system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(mark, 64, 44);
    tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    flagTextures.set(key, tex);
  }
  return tex;
}

export function makeOwnerFlag(color: string, mark: string, mortgaged: boolean): THREE.Group {
  const g = new THREE.Group();
  const brass = new THREE.MeshStandardMaterial({ color: 0xd8ae52, roughness: 0.25, metalness: 0.9 });
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.045, 0.028, 12), brass);
  foot.position.y = 0.014;
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.52, 8), brass);
  pole.position.y = 0.26;
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 8), brass);
  finial.position.y = 0.53;
  const cloth = new THREE.Mesh(
    new THREE.PlaneGeometry(0.35, 0.24),
    new THREE.MeshStandardMaterial({ map: flagTexture(color, mark), roughness: 0.55, side: THREE.DoubleSide, transparent: mortgaged, opacity: mortgaged ? 0.42 : 1 }),
  );
  cloth.position.set(-0.175, 0.39, 0);
  pole.castShadow = true;
  cloth.castShadow = true;
  g.add(foot, pole, finial, cloth);
  return g;
}

// Modelli 3D compositi di alta fattura per gli edifici speciali di quartiere (Fontana, Mercato coperto, Teatro).
export function makeLandmark(id: LandmarkId, ownerColor: string): THREE.Group {
  const g = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: 0xeee6d8, roughness: 0.68, metalness: 0.04 });
  const plinthStone = new THREE.MeshStandardMaterial({ color: 0xcfc6b5, roughness: 0.8, metalness: 0.04 });
  const accent = new THREE.MeshPhysicalMaterial({ color: ownerColor, roughness: 0.32, metalness: 0.22, clearcoat: 0.6 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xdfb44e, roughness: 0.22, metalness: 0.92 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x242a32, roughness: 0.38, metalness: 0.82 });
  const parts: THREE.Mesh[] = [];

  if (id === 'fontana') {
    const water = new THREE.MeshPhysicalMaterial({ color: 0x38a6dc, roughness: 0.08, metalness: 0.1, clearcoat: 1.0, transparent: true, opacity: 0.86 });
    const step = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.032, 24), plinthStone);
    step.position.y = 0.016;
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.2, 0.075, 24), stone);
    basin.position.y = 0.068;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.018, 10, 24), stone);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.105;
    const pool = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.168, 0.02, 24), water);
    pool.position.y = 0.095;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.056, 0.17, 16), stone);
    pillar.position.y = 0.175;
    const bowl1 = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.052, 0.042, 18), stone);
    bowl1.position.y = 0.23;
    const bowl2 = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.032, 0.03, 16), accent);
    bowl2.position.y = 0.31;
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.08, 12), gold);
    spire.position.y = 0.365;
    // 4 zampilli arcuati cristallini
    for (let k = 0; k < 4; k++) {
      const a = (k * Math.PI) / 2;
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.008, 6, 12, Math.PI * 0.78), water);
      arc.position.set(Math.cos(a) * 0.065, 0.24, Math.sin(a) * 0.065);
      arc.rotation.y = -a;
      arc.rotation.z = -0.35;
      parts.push(arc);
    }
    const topJet = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), water);
    topJet.position.y = 0.42;
    parts.push(step, basin, rim, pool, pillar, bowl1, bowl2, spire, topJet);
  } else if (id === 'mercato') {
    const glassRoof = new THREE.MeshPhysicalMaterial({ color: 0xcbe8f8, roughness: 0.12, metalness: 0.18, clearcoat: 1.0, transparent: true, opacity: 0.72 });
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.045, 0.26), plinthStone);
    plinth.position.y = 0.022;
    parts.push(plinth);
    // 6 colonne in ghisa + arco frontale vetrato stile Galleria Ottocentesca
    for (const sx of [-0.14, 0, 0.14]) {
      for (const sz of [-0.095, 0.095]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.019, 0.19, 10), iron);
        col.position.set(sx, 0.135, sz);
        parts.push(col);
      }
    }
    const vault = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.35, 16, 1, false, 0, Math.PI), glassRoof);
    vault.rotation.z = Math.PI / 2;
    vault.position.y = 0.23;
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.365, 0.022, 0.036), gold);
    ridge.position.y = 0.352;
    // Tendoni a righe laterali e bancarelle interne colorate
    for (const sz of [-0.125, 0.125]) {
      const awning = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.018, 0.06), accent);
      awning.position.set(0, 0.205, sz);
      awning.rotation.x = sz > 0 ? 0.35 : -0.35;
      parts.push(awning);
    }
    for (const sx of [-0.08, 0.08]) {
      const stall = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.065, 0.12), stone);
      stall.position.set(sx, 0.075, 0);
      parts.push(stall);
    }
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.048, 0.018), gold);
    plaque.position.set(0, 0.255, 0.115);
    parts.push(vault, ridge, plaque);
  } else {
    // Teatro dell'Opera: scalinata, colonnato neoclassico, timpano, cupola dorata e insegna luminosa
    const velvet = new THREE.MeshStandardMaterial({ color: 0xa61c28, roughness: 0.7 });
    const glow = new THREE.MeshStandardMaterial({ color: 0xfff0b8, emissive: 0xffcf5c, emissiveIntensity: 0.9, roughness: 0.2 });
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.05, 0.28), plinthStone);
    plinth.position.y = 0.025;
    const carpet = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.01, 0.08), velvet);
    carpet.position.set(0, 0.052, 0.12);
    const hall = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.2, 0.2), stone);
    hall.position.set(0, 0.15, -0.015);
    const entab = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.032, 0.24), stone);
    entab.position.set(0, 0.26, 0);
    const pediment = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.085, 4), accent);
    pediment.rotation.y = Math.PI / 4;
    pediment.scale.set(1.18, 1, 0.85);
    pediment.position.set(0, 0.315, -0.005);
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.105, 0.055, 16), stone);
    drum.position.set(0, 0.295, -0.03);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.095, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), gold);
    dome.position.set(0, 0.32, -0.03);
    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.055, 8), gold);
    finial.position.set(0, 0.435, -0.03);
    const marquee = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.032, 0.022), glow);
    marquee.position.set(0, 0.245, 0.125);
    parts.push(plinth, carpet, hall, entab, pediment, drum, dome, finial, marquee);
    for (const sx of [-0.11, -0.04, 0.04, 0.11]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.017, 0.195, 10), stone);
      col.position.set(sx, 0.148, 0.105);
      parts.push(col);
    }
  }

  for (const m of parts) {
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }
  return g;
}

// Indicatori 3D delle quote azionarie vendute per un quartiere: gettoni metallici col colore dei soci.
export function makeShareBadges(colors: string[]): THREE.Group {
  const g = new THREE.Group();
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xe6c15a, roughness: 0.28, metalness: 0.78 });
  const spacing = 0.11;
  const startX = -((colors.length - 1) * spacing) / 2;
  colors.forEach((hex, idx) => {
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.05, 0.032, 16), rimMat);
    rim.position.set(startX + idx * spacing, 0.016, 0);
    const face = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.036, 0.036, 16),
      new THREE.MeshStandardMaterial({ color: hex, roughness: 0.35, metalness: 0.2 }),
    );
    face.position.set(startX + idx * spacing, 0.019, 0);
    rim.castShadow = true;
    face.castShadow = true;
    g.add(rim, face);
  });
  return g;
}

