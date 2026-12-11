// Pedine: forme semplici (finché il personaggio 3D non è pronto), freccia del turno e reazioni.
import * as THREE from 'three';
import type { GameState, LandmarkId } from '../../engine';
import type { Piece, Reaction } from './characters3d';
import { inkOn } from '../characters';

export interface Hop {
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

// Freccia che fluttua sopra la pedina di chi è di turno.
export function makeMarker(): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.ConeGeometry(0.1, 0.2, 4),
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffd54a, emissiveIntensity: 0.8 }),
  );
  m.rotation.x = Math.PI;
  return m;
}


// Bandierina sulla casella posseduta: colore e sigla del proprietario (sbiadita se ipotecata).
const flagTextures = new Map<string, THREE.CanvasTexture>();
function flagTexture(color: string, mark: string): THREE.CanvasTexture {
  const key = `${color}|${mark}`;
  let tex = flagTextures.get(key);
  if (!tex) {
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 64;
    const g = c.getContext('2d')!;
    g.fillStyle = color;
    g.fillRect(0, 0, 96, 64);
    g.strokeStyle = 'rgba(255,255,255,0.9)';
    g.lineWidth = 6;
    g.strokeRect(3, 3, 90, 58);
    g.fillStyle = inkOn(color);
    g.font = `bold ${mark.length > 1 ? 34 : 44}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(mark, 48, 35);
    tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    flagTextures.set(key, tex);
  }
  return tex;
}

export function makeOwnerFlag(color: string, mark: string, mortgaged: boolean): THREE.Group {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.5, 6), new THREE.MeshStandardMaterial({ color: 0xeeeeee }));
  pole.position.y = 0.25;
  const cloth = new THREE.Mesh(
    new THREE.PlaneGeometry(0.34, 0.24),
    new THREE.MeshStandardMaterial({ map: flagTexture(color, mark), side: THREE.DoubleSide, transparent: mortgaged, opacity: mortgaged ? 0.4 : 1 }),
  );
  cloth.position.set(-0.17, 0.37, 0);
  pole.castShadow = true;
  g.add(pole, cloth);
  // la bandierina si gira verso chi guarda il tabellone dall'esterno
  return g;
}

// Modelli 3D compositi per gli edifici speciali di quartiere (Fontana, Mercato coperto, Teatro).
export function makeLandmark(id: LandmarkId, ownerColor: string): THREE.Group {
  const g = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: 0xe9e2d4, roughness: 0.78, metalness: 0.05 });
  const accent = new THREE.MeshStandardMaterial({ color: ownerColor, roughness: 0.42, metalness: 0.18 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd9b04a, roughness: 0.3, metalness: 0.72 });
  const parts: THREE.Mesh[] = [];

  if (id === 'fontana') {
    const water = new THREE.MeshStandardMaterial({ color: 0x3ea8d8, roughness: 0.18, metalness: 0.12 });
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.07, 16), stone);
    basin.position.y = 0.035;
    const pool = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.02, 16), water);
    pool.position.y = 0.068;
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 0.16, 12), stone);
    pillar.position.y = 0.14;
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.05, 0.04, 14), stone);
    bowl.position.y = 0.22;
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.1, 10), accent);
    spire.position.y = 0.29;
    const drop = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 8), water);
    drop.position.y = 0.35;
    parts.push(basin, pool, pillar, bowl, spire, drop);
  } else if (id === 'mercato') {
    const awning = new THREE.MeshStandardMaterial({ color: 0xc94a38, roughness: 0.65, metalness: 0.05 });
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 0.24), stone);
    plinth.position.y = 0.02;
    parts.push(plinth);
    // quattro colonne angolari + tettoia a volta
    for (const sx of [-0.12, 0.12]) {
      for (const sz of [-0.08, 0.08]) {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.18, 8), stone);
        col.position.set(sx, 0.13, sz);
        parts.push(col);
      }
    }
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.34, 14, 1, false, 0, Math.PI), accent);
    roof.rotation.z = Math.PI / 2;
    roof.position.y = 0.22;
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.025, 0.05), awning);
    ridge.position.y = 0.355;
    const banner = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.02), gold);
    banner.position.set(0, 0.24, 0.11);
    parts.push(roof, ridge, banner);
  } else {
    // teatro: basamento, facciata a colonnato, timpano e cupola dorata
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.24), stone);
    plinth.position.y = 0.025;
    const hall = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.19, 0.18), stone);
    hall.position.set(0, 0.145, -0.01);
    const pediment = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.08, 4), accent);
    pediment.rotation.y = Math.PI / 4;
    pediment.scale.set(1.15, 1, 0.8);
    pediment.position.set(0, 0.28, -0.01);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), gold);
    dome.position.set(0, 0.24, -0.02);
    parts.push(plinth, hall, pediment, dome);
    for (const sx of [-0.09, 0, 0.09]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.18, 8), stone);
      col.position.set(sx, 0.14, 0.095);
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

