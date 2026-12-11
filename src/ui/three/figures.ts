// Pedine-personaggio scolpite ad alta definizione, costruite con geometrie PBR composite.
// Le pose muovono le articolazioni (testa, braccia, gambe, accessori) in funzione del tempo.
import * as THREE from 'three';
import type { Appearance } from '../../engine';
import type { Piece, Pose, Reaction } from './characters3d';

// Il corpo di una pedina: le parti che si muovono. Tutto è costruito alto ~1, poi si scala.
export interface FigureParts {
  group: THREE.Group;
  head: THREE.Object3D;
  body: THREE.Object3D;
  arms: THREE.Object3D[];
  legs: THREE.Object3D[];
  // elementi secondari che oscillano (coda, antenna)
  wiggle: THREE.Object3D[];
}

function mat(
  color: THREE.ColorRepresentation,
  rough = 0.45,
  metal = 0.08,
  clearcoat = 0,
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: rough,
    metalness: metal,
    clearcoat,
    clearcoatRoughness: 0.1,
  });
}

function glowMat(color: THREE.ColorRepresentation, intensity = 1.1): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: intensity,
    roughness: 0.25,
    metalness: 0.1,
  });
}

function mesh(geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const me = new THREE.Mesh(geo, m);
  me.position.set(x, y, z);
  me.castShadow = true;
  me.receiveShadow = true;
  return me;
}

// ---------- robottino (chassis smaltato, giunti metallici, nucleo luminoso) ----------
function buildRobot(color: string): FigureParts {
  const chassis = mat(color, 0.24, 0.52, 0.75);
  const metalDark = mat(0x2d333d, 0.34, 0.82);
  const chrome = mat(0xe3e8ef, 0.16, 0.94);
  const brass = mat(0xd8a848, 0.24, 0.9);
  const glass = mat(0x162436, 0.06, 0.35, 1.0);
  const eyeGlow = glowMat(0x6ee7ff, 1.35);
  const coreGlow = glowMat(0xffd36e, 1.25);

  const group = new THREE.Group();

  // Busto corazzato con pettorale, vita meccanica e reattore
  const torso = new THREE.Group();
  torso.position.set(0, 0.5, 0);
  torso.add(mesh(new THREE.BoxGeometry(0.3, 0.32, 0.22), chassis, 0, 0.02, 0));
  torso.add(mesh(new THREE.BoxGeometry(0.24, 0.2, 0.03), chrome, 0, 0.04, 0.11));
  // Nucleo energetico sul petto con ghiera in ottone
  const ring = mesh(new THREE.TorusGeometry(0.052, 0.012, 10, 20), brass, 0, 0.05, 0.125);
  torso.add(ring);
  torso.add(mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.018, 18), coreGlow, 0, 0.05, 0.124));
  (torso.children[torso.children.length - 1] as THREE.Mesh).rotation.x = Math.PI / 2;
  // Cintura e giunto vita
  torso.add(mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.07, 16), metalDark, 0, -0.15, 0));
  torso.add(mesh(new THREE.BoxGeometry(0.26, 0.045, 0.2), brass, 0, -0.12, 0));
  // Spalline e zaino batteria posteriore
  for (const s of [-1, 1]) {
    torso.add(mesh(new THREE.SphereGeometry(0.068, 14, 10), chassis, s * 0.18, 0.14, 0));
  }
  torso.add(mesh(new THREE.BoxGeometry(0.2, 0.22, 0.09), metalDark, 0, 0.03, -0.14));
  for (const s of [-1, 1]) {
    torso.add(mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.16, 12), brass, s * 0.055, 0.04, -0.19));
  }
  // Collo articolato
  torso.add(mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.06, 14), metalDark, 0, 0.2, 0));

  // Testa con visiera lucida, occhi LED, padiglioni sensore e antenna
  const headG = new THREE.Group();
  headG.position.set(0, 0.77, 0);
  headG.add(mesh(new THREE.BoxGeometry(0.27, 0.21, 0.23), chassis));
  headG.add(mesh(new THREE.SphereGeometry(0.135, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), chassis, 0, 0.085, 0));
  headG.add(mesh(new THREE.BoxGeometry(0.22, 0.095, 0.026), glass, 0, 0.01, 0.115));
  headG.add(mesh(new THREE.BoxGeometry(0.235, 0.11, 0.012), brass, 0, 0.01, 0.108));
  for (const s of [-1, 1]) {
    headG.add(mesh(new THREE.SphereGeometry(0.024, 12, 10), eyeGlow, s * 0.058, 0.012, 0.124));
    const ear = mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.04, 14), brass, s * 0.145, 0.01, 0);
    ear.rotation.z = Math.PI / 2;
    headG.add(ear);
  }
  const antenna = new THREE.Group();
  antenna.position.set(0, 0.15, 0);
  antenna.add(mesh(new THREE.CylinderGeometry(0.01, 0.016, 0.12, 10), chrome, 0, 0.06, 0));
  antenna.add(mesh(new THREE.SphereGeometry(0.032, 14, 12), coreGlow, 0, 0.13, 0));
  headG.add(antenna);

  // Braccia articolate con spalla, gomito in ottone e mano
  const arms = [-1, 1].map((s) => {
    const a = new THREE.Group();
    a.position.set(s * 0.21, 0.63, 0);
    a.add(mesh(new THREE.CylinderGeometry(0.038, 0.034, 0.13, 12), metalDark, 0, -0.065, 0));
    a.add(mesh(new THREE.SphereGeometry(0.04, 12, 10), brass, 0, -0.135, 0));
    a.add(mesh(new THREE.CylinderGeometry(0.042, 0.036, 0.11, 12), chassis, 0, -0.2, 0));
    a.add(mesh(new THREE.SphereGeometry(0.044, 12, 10), chrome, 0, -0.265, 0));
    return a;
  });

  // Gambe con ginocchio e stivali magnetici poggiati a y >= 0
  const legs = [-1, 1].map((s) => {
    const l = new THREE.Group();
    l.position.set(s * 0.095, 0.34, 0);
    l.add(mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.14, 12), metalDark, 0, -0.07, 0));
    l.add(mesh(new THREE.SphereGeometry(0.044, 12, 10), brass, 0, -0.15, 0));
    l.add(mesh(new THREE.BoxGeometry(0.1, 0.12, 0.11), chassis, 0, -0.22, 0));
    l.add(mesh(new THREE.BoxGeometry(0.115, 0.06, 0.16), metalDark, 0, -0.3, 0.02));
    return l;
  });

  group.add(torso, headG, ...arms, ...legs);
  return { group, head: headG, body: torso, arms, legs, wiggle: [antenna] };
}

// ---------- gatto (pelo vellutato, collare con campanello d'oro, occhi espressivi) ----------
function buildCat(color: string): FigureParts {
  const fur = mat(color, 0.76, 0.02);
  const pale = mat(new THREE.Color(color).lerp(new THREE.Color(0xfffaf0), 0.62), 0.8, 0.01);
  const earInner = mat(0xe8a0a8, 0.72, 0.02);
  const noseMat = mat(0xd97383, 0.4, 0.04, 0.35);
  const eyeMat = mat(0x16191d, 0.06, 0.15, 1.0);
  const irisMat = mat(0x38a169, 0.15, 0.1, 0.8);
  const glintMat = mat(0xffffff, 0.1, 0, 1.0);
  const collarMat = mat(0xb82936, 0.45, 0.08, 0.3);
  const bellGold = mat(0xf0be4a, 0.18, 0.94);

  const group = new THREE.Group();

  // Corpo morbido con pancia chiara e collare regale
  const torso = new THREE.Group();
  torso.position.set(0, 0.44, 0);
  torso.add(mesh(new THREE.CapsuleGeometry(0.135, 0.19, 8, 16), fur, 0, 0, 0));
  torso.add(mesh(new THREE.SphereGeometry(0.095, 14, 12), pale, 0, -0.02, 0.075));
  const collar = mesh(new THREE.TorusGeometry(0.105, 0.02, 10, 22), collarMat, 0, 0.165, 0);
  collar.rotation.x = Math.PI / 2;
  torso.add(collar);
  torso.add(mesh(new THREE.SphereGeometry(0.032, 14, 12), bellGold, 0, 0.145, 0.11));

  // Testa espressiva con guance, nasino, baffi, occhi con riflesso e orecchie bicolore
  const headG = new THREE.Group();
  headG.position.set(0, 0.76, 0);
  const skull = mesh(new THREE.SphereGeometry(0.145, 18, 14), fur);
  skull.scale.set(1.06, 0.96, 0.98);
  headG.add(skull);
  // Guance paffute
  for (const s of [-1, 1]) {
    headG.add(mesh(new THREE.SphereGeometry(0.052, 12, 10), pale, s * 0.044, -0.045, 0.105));
  }
  headG.add(mesh(new THREE.SphereGeometry(0.023, 10, 8), noseMat, 0, -0.022, 0.148));
  for (const s of [-1, 1]) {
    // Orecchio esterno + interno
    const ear = mesh(new THREE.ConeGeometry(0.058, 0.155, 6), fur, s * 0.092, 0.145, -0.01);
    ear.rotation.set(-0.12, s * 0.25, -s * 0.24);
    headG.add(ear);
    const inner = mesh(new THREE.ConeGeometry(0.034, 0.105, 6), earInner, s * 0.092, 0.138, 0.012);
    inner.rotation.set(-0.12, s * 0.25, -s * 0.24);
    headG.add(inner);
    // Occhio stratificato con pupilla e punto luce
    headG.add(mesh(new THREE.SphereGeometry(0.03, 12, 10), irisMat, s * 0.06, 0.015, 0.122));
    headG.add(mesh(new THREE.SphereGeometry(0.021, 10, 8), eyeMat, s * 0.06, 0.015, 0.134));
    headG.add(mesh(new THREE.SphereGeometry(0.008, 8, 6), glintMat, s * 0.052, 0.026, 0.15));
    // Baffetti sottili
    for (const dy of [-0.012, 0.008]) {
      const w = mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.085, 6), pale, s * 0.115, -0.035 + dy, 0.11);
      w.rotation.z = Math.PI / 2 + s * (dy > 0 ? 0.12 : -0.14);
      headG.add(w);
    }
  }

  // Zampette anteriori con cuscinetti chiari
  const arms = [-1, 1].map((s) => {
    const a = new THREE.Group();
    a.position.set(s * 0.13, 0.51, 0.04);
    a.add(mesh(new THREE.CapsuleGeometry(0.038, 0.12, 6, 10), fur, 0, -0.09, 0));
    a.add(mesh(new THREE.SphereGeometry(0.042, 10, 8), pale, 0, -0.18, 0.015));
    return a;
  });

  // Zampe posteriori poggiate a y >= 0.01
  const legs = [-1, 1].map((s) => {
    const l = new THREE.Group();
    l.position.set(s * 0.088, 0.29, 0);
    l.add(mesh(new THREE.CapsuleGeometry(0.048, 0.12, 6, 10), fur, 0, -0.1, 0));
    l.add(mesh(new THREE.SphereGeometry(0.054, 12, 10), pale, 0, -0.22, 0.03));
    return l;
  });

  // Coda morbida a 4 segmenti con punta chiara
  const tail = new THREE.Group();
  tail.position.set(0, 0.36, -0.14);
  let node: THREE.Object3D = tail;
  for (let i = 0; i < 4; i++) {
    const piece = new THREE.Group();
    piece.position.y = i ? 0.085 : 0;
    const isTip = i === 3;
    piece.add(mesh(new THREE.CapsuleGeometry(0.032 - i * 0.004, 0.072, 6, 10), isTip ? pale : fur, 0, 0.042, 0));
    piece.rotation.x = i < 2 ? -0.38 : 0.22;
    node.add(piece);
    node = piece;
  }

  group.add(torso, headG, tail, ...arms, ...legs);
  return { group, head: headG, body: torso, arms, legs, wiggle: [tail] };
}

// ---------- astronauta (tuta EVA, visiera oro specchiato, zaino a doppia bombola) ----------
function buildAstronaut(color: string): FigureParts {
  const suitAccent = mat(color, 0.38, 0.14, 0.35);
  const white = mat(0xf4f5f7, 0.34, 0.06, 0.4);
  const grey = mat(0x7c8694, 0.42, 0.55);
  const darkBoot = mat(0x282d35, 0.65, 0.2);
  const goldVisor = mat(0xf0b232, 0.07, 0.96, 1.0);
  const ledGreen = glowMat(0x4ade80, 1.2);
  const ledCyan = glowMat(0x38bdf8, 1.2);

  const group = new THREE.Group();

  // Busto EVA con pannello telemetria, cintura e zaino a doppia bombola
  const torso = new THREE.Group();
  torso.position.set(0, 0.5, 0);
  torso.add(mesh(new THREE.CapsuleGeometry(0.165, 0.19, 8, 16), white, 0, 0, 0));
  // Imbracatura colorata e fascia ventrale
  torso.add(mesh(new THREE.CylinderGeometry(0.172, 0.172, 0.065, 18), suitAccent, 0, -0.07, 0));
  for (const s of [-1, 1]) {
    torso.add(mesh(new THREE.BoxGeometry(0.045, 0.22, 0.24), suitAccent, s * 0.095, 0.04, 0));
  }
  // Modulo telemetria pettorale con LED
  torso.add(mesh(new THREE.BoxGeometry(0.15, 0.11, 0.055), grey, 0, 0.04, 0.15));
  torso.add(mesh(new THREE.BoxGeometry(0.032, 0.022, 0.015), ledGreen, -0.035, 0.055, 0.178));
  torso.add(mesh(new THREE.BoxGeometry(0.032, 0.022, 0.015), ledCyan, 0.01, 0.055, 0.178));
  torso.add(mesh(new THREE.BoxGeometry(0.024, 0.024, 0.015), suitAccent, 0.048, 0.02, 0.178));
  // Collare metallico
  torso.add(mesh(new THREE.CylinderGeometry(0.125, 0.14, 0.045, 18), grey, 0, 0.17, 0));
  // Zaino EVA a doppia bombola + foglio termico oro
  torso.add(mesh(new THREE.BoxGeometry(0.22, 0.24, 0.09), white, 0, 0.03, -0.17));
  torso.add(mesh(new THREE.BoxGeometry(0.16, 0.09, 0.02), goldVisor, 0, 0.05, -0.215));
  for (const s of [-1, 1]) {
    torso.add(mesh(new THREE.CapsuleGeometry(0.04, 0.14, 6, 12), grey, s * 0.068, 0.02, -0.2));
  }
  // Antenna radio sullo zaino
  const comms = new THREE.Group();
  comms.position.set(0.09, 0.15, -0.18);
  comms.add(mesh(new THREE.CylinderGeometry(0.007, 0.01, 0.16, 8), grey, 0, 0.08, 0));
  comms.add(mesh(new THREE.SphereGeometry(0.018, 10, 8), ledCyan, 0, 0.165, 0));
  torso.add(comms);

  // Casco sferico con visiera oro specchiato e lampada laterale
  const headG = new THREE.Group();
  headG.position.set(0, 0.81, 0);
  headG.add(mesh(new THREE.SphereGeometry(0.165, 20, 16), white));
  const visor = mesh(new THREE.SphereGeometry(0.138, 18, 14), goldVisor, 0, 0.005, 0.058);
  visor.scale.set(1.0, 0.78, 0.62);
  headG.add(visor);
  // Cornice casco e faretti laterali
  const rim = mesh(new THREE.TorusGeometry(0.132, 0.016, 10, 22), grey, 0, 0.005, 0.065);
  rim.scale.set(1.0, 0.78, 1);
  headG.add(rim);
  headG.add(mesh(new THREE.BoxGeometry(0.036, 0.042, 0.055), suitAccent, 0.165, 0.02, 0.01));
  headG.add(mesh(new THREE.SphereGeometry(0.014, 10, 8), ledCyan, 0.165, 0.025, 0.042));

  // Braccia con polsini colorati e guanti pressurizzati
  const arms = [-1, 1].map((s) => {
    const a = new THREE.Group();
    a.position.set(s * 0.2, 0.62, 0);
    a.add(mesh(new THREE.SphereGeometry(0.056, 12, 10), suitAccent, 0, 0, 0));
    a.add(mesh(new THREE.CapsuleGeometry(0.048, 0.14, 6, 10), white, 0, -0.11, 0));
    a.add(mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.028, 12), grey, 0, -0.2, 0));
    a.add(mesh(new THREE.SphereGeometry(0.048, 12, 10), suitAccent, 0, -0.24, 0));
    return a;
  });

  // Gambe con ginocchiere e scarponi lunari poggiati a y >= 0.01
  const legs = [-1, 1].map((s) => {
    const l = new THREE.Group();
    l.position.set(s * 0.092, 0.34, 0);
    l.add(mesh(new THREE.CapsuleGeometry(0.058, 0.15, 6, 12), white, 0, -0.11, 0));
    l.add(mesh(new THREE.BoxGeometry(0.08, 0.045, 0.03), suitAccent, 0, -0.14, 0.055));
    l.add(mesh(new THREE.BoxGeometry(0.11, 0.075, 0.155), darkBoot, 0, -0.29, 0.022));
    l.add(mesh(new THREE.BoxGeometry(0.115, 0.026, 0.16), grey, 0, -0.32, 0.022));
    return l;
  });

  group.add(torso, headG, ...arms, ...legs);
  return { group, head: headG, body: torso, arms, legs, wiggle: [comms] };
}

export const FIGURES: Record<string, (color: string) => FigureParts> = {
  robot: buildRobot,
  gatto: buildCat,
  astronauta: buildAstronaut,
};

// Quanto dura una reazione prima di tornare alla posa di base.
const REACTION_SECONDS = 1.2;

// Pedina-personaggio animata proceduralmente, con stessa interfaccia dei modelli 3D caricati.
export class FigureModel implements Piece {
  readonly root = new THREE.Group();
  private parts: FigureParts;
  private pose: Pose = 'idle';
  private basePose: Pose = 'idle';
  private time = 0;
  private reactionUntil = 0;
  private base: THREE.Mesh;

  constructor(look: Appearance, height: number, build = FIGURES[look.character]) {
    const tint = new THREE.Color(look.color);
    this.parts = (build ?? buildRobot)(look.color);
    const box = new THREE.Box3().setFromObject(this.parts.group);
    const tall = Math.max(box.max.y - box.min.y, 0.001);
    const k = (height * 0.93) / tall;
    this.parts.group.scale.setScalar(k);
    this.parts.group.position.y = height * 0.07 - box.min.y * k;
    this.root.add(this.parts.group);

    // Medaglione smaltato col colore del giocatore + anello esterno in ottone spazzolato
    this.base = new THREE.Mesh(
      new THREE.CylinderGeometry(height * 0.29, height * 0.315, height * 0.068, 32),
      new THREE.MeshPhysicalMaterial({
        color: tint,
        roughness: 0.28,
        metalness: 0.14,
        clearcoat: 0.65,
        clearcoatRoughness: 0.12,
      }),
    );
    this.base.name = 'base';
    this.base.position.y = height * 0.034;
    this.base.castShadow = true;
    this.base.receiveShadow = true;
    this.root.add(this.base);

    const brassRim = new THREE.Mesh(
      new THREE.TorusGeometry(height * 0.305, height * 0.018, 10, 32),
      new THREE.MeshStandardMaterial({ color: 0xd9a84c, roughness: 0.24, metalness: 0.92 }),
    );
    brassRim.rotation.x = Math.PI / 2;
    brassRim.position.y = height * 0.022;
    brassRim.castShadow = true;
    brassRim.receiveShadow = true;
    this.root.add(brassRim);
  }

  play(pose: Pose): void {
    this.pose = pose;
  }

  get currentPose(): Pose {
    return this.pose;
  }

  setBase(pose: Pose, _fade = 0.2, interrupt = false): void {
    this.basePose = pose;
    if (interrupt) this.reactionUntil = 0;
    if (this.time >= this.reactionUntil) this.pose = pose;
  }

  react(reaction: Reaction): void {
    this.pose = reaction;
    this.reactionUntil = this.time + REACTION_SECONDS;
  }

  get reacting(): boolean {
    return this.time < this.reactionUntil;
  }

  update(dt: number): void {
    this.time += dt;
    if (this.reactionUntil && this.time >= this.reactionUntil) {
      this.reactionUntil = 0;
      this.pose = this.basePose;
    }
    applyPose(this.parts, this.pose, this.time);
  }

  dispose(): void {
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      for (const mt of Array.isArray(m.material) ? m.material : [m.material]) mt.dispose();
    });
  }
}

// Mette le parti nella posizione giusta per la posa, al tempo t.
export function applyPose(p: FigureParts, pose: Pose, t: number): void {
  const g = p.group;
  const swing = (speed: number, amp: number, offset = 0) => Math.sin(t * speed + offset) * amp;
  g.rotation.set(0, g.rotation.y, 0);
  g.position.y = g.userData.baseY ?? (g.userData.baseY = g.position.y);
  p.head.rotation.set(0, 0, 0);
  for (const a of p.arms) a.rotation.set(0, 0, 0);
  for (const l of p.legs) l.rotation.set(0, 0, 0);
  for (const w of p.wiggle) w.rotation.z = swing(3, 0.12);

  switch (pose) {
    case 'walk':
      g.position.y += Math.abs(swing(11, 0.012));
      p.arms.forEach((a, i) => (a.rotation.x = swing(11, 0.7, i * Math.PI)));
      p.legs.forEach((l, i) => (l.rotation.x = swing(11, 0.6, i * Math.PI + Math.PI)));
      break;
    case 'jump':
      g.position.y += 0.02;
      for (const a of p.arms) a.rotation.x = -2.1;
      for (const l of p.legs) l.rotation.x = 0.5;
      break;
    case 'cheer':
      g.rotation.y += 0.06;
      g.position.y += Math.abs(swing(8, 0.02));
      p.arms.forEach((a, i) => {
        a.rotation.x = -2.4;
        a.rotation.z = swing(8, 0.25, i * Math.PI);
      });
      break;
    case 'hit':
      g.position.x = swing(28, 0.015);
      p.head.rotation.z = swing(28, 0.12);
      for (const a of p.arms) a.rotation.x = 0.5;
      break;
    case 'collect':
      p.arms.forEach((a) => (a.rotation.x = -1.3));
      g.position.y += Math.abs(swing(7, 0.015));
      break;
    case 'build':
      p.arms.forEach((a, i) => (a.rotation.x = -1.1 + swing(9, 0.5, i * 0.4)));
      p.head.rotation.x = 0.2;
      break;
    case 'defeat':
      g.rotation.x = 0.5;
      g.position.y -= 0.04;
      for (const a of p.arms) a.rotation.x = 0.4;
      break;
    case 'sit':
      g.position.y -= 0.06;
      for (const l of p.legs) l.rotation.x = -1.2;
      for (const a of p.arms) a.rotation.x = 0.3;
      break;
    default:
      g.position.y += swing(2, 0.006);
      p.head.rotation.y = swing(0.7, 0.18);
      break;
  }
  if (pose !== 'hit') g.position.x = 0;
}
