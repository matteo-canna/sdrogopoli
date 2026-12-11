// Dadi 3D in avorio smussato con punti smaltati in rilievo: cadono e rotolano fino al risultato del motore.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const DICE_SECONDS = 0.9;

// rotazione che porta in alto (+Y) la faccia con il valore indicato
const FACE_UP: Record<number, THREE.Euler> = {
  1: new THREE.Euler(0, 0, 0),
  6: new THREE.Euler(Math.PI, 0, 0),
  2: new THREE.Euler(-Math.PI / 2, 0, 0),
  5: new THREE.Euler(Math.PI / 2, 0, 0),
  3: new THREE.Euler(0, 0, Math.PI / 2),
  4: new THREE.Euler(0, 0, -Math.PI / 2),
};

// coordinate 2D dei punti (in spazio [-1, 1] sulla faccia)
const PIP_LAYOUT: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [[-0.5, -0.5], [0.5, 0.5]],
  3: [[-0.52, -0.52], [0, 0], [0.52, 0.52]],
  4: [[-0.48, -0.48], [0.48, -0.48], [-0.48, 0.48], [0.48, 0.48]],
  5: [[-0.5, -0.5], [0.5, -0.5], [0, 0], [-0.5, 0.5], [0.5, 0.5]],
  6: [[-0.48, -0.54], [0.48, -0.54], [-0.48, 0], [0.48, 0], [-0.48, 0.54], [0.48, 0.54]],
};

interface DiceAnim {
  start: THREE.Vector3;
  end: THREE.Vector3;
  final: THREE.Euler;
  spin: THREE.Vector3;
  t: number;
}

export class Dice3D {
  private meshes: THREE.Group[];
  private anim: (DiceAnim | null)[] = [null, null];
  private hideAt = 0;

  get visibleUntil(): number {
    return this.hideAt;
  }

  constructor(scene: THREE.Scene) {
    const shared = createSharedDiceAssets();
    this.meshes = [makeDie(shared), makeDie(shared)];
    for (const m of this.meshes) scene.add(m);
  }

  // Lancia i dadi vicino al punto "at"; restano visibili fino a "hideAt".
  roll(values: [number, number], at: THREE.Vector3, hideAt: number): void {
    const inward = at.clone().multiplyScalar(-1).setY(0);
    if (inward.lengthSq() > 0.01) inward.normalize();
    const side = new THREE.Vector3(-inward.z, 0, inward.x);
    const center = at.clone().add(inward.multiplyScalar(1.6));
    values.forEach((v, i) => {
      const die = this.meshes[i];
      const final = FACE_UP[v].clone();
      final.y += Math.random() * Math.PI * 2;
      const end = center.clone().add(side.clone().multiplyScalar(i === 0 ? -0.34 : 0.34)).setY(0.18);
      const start = end.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.65, 2.45, (Math.random() - 0.5) * 0.65));
      this.anim[i] = {
        start,
        end,
        final,
        spin: new THREE.Vector3(Math.PI * (4 + i * 2), Math.PI * 2, Math.PI * (2 + i * 2)),
        t: 0,
      };
      die.visible = true;
    });
    this.hideAt = hideAt;
  }

  finish(): void {
    for (const a of this.anim) if (a) a.t = 1;
  }

  update(dt: number, speed: number, reduceMotion: boolean, now: number): void {
    this.anim.forEach((a, i) => {
      if (!a) return;
      const die = this.meshes[i];
      a.t = reduceMotion ? 1 : Math.min(a.t + (dt * speed) / DICE_SECONDS, 1);
      const u = a.t;
      // caduta elastica con due rimbalzi morbidi sul panno
      const bounce =
        u < 0.6
          ? 1 - (u / 0.6) ** 2
          : u < 0.85
            ? 0.13 * Math.sin(((u - 0.6) / 0.25) * Math.PI)
            : 0.035 * Math.sin(((u - 0.85) / 0.15) * Math.PI);
      const k = Math.min(u / 0.6, 1);
      die.position.set(
        a.start.x + (a.end.x - a.start.x) * k,
        a.end.y + Math.max(bounce, 0) * (a.start.y - a.end.y),
        a.start.z + (a.end.z - a.start.z) * k,
      );
      const ease = 1 - (1 - u) ** 3;
      die.rotation.set(
        a.final.x + a.spin.x * (1 - ease),
        a.final.y + a.spin.y * (1 - ease),
        a.final.z + a.spin.z * (1 - ease),
      );
      if (u >= 1) this.anim[i] = null;
    });
    if (this.hideAt && now > this.hideAt) {
      for (const d of this.meshes) d.visible = false;
      this.hideAt = 0;
    }
  }
}

interface DiceAssets {
  bodyGeo: THREE.BufferGeometry;
  bodyMat: THREE.Material;
  pipGeo: THREE.BufferGeometry;
  aceGeo: THREE.BufferGeometry;
  aceRingGeo: THREE.BufferGeometry;
  pipMat: THREE.Material;
  aceMat: THREE.Material;
  goldMat: THREE.Material;
}

function createSharedDiceAssets(): DiceAssets {
  return {
    bodyGeo: new RoundedBoxGeometry(0.35, 0.35, 0.35, 4, 0.056),
    bodyMat: new THREE.MeshPhysicalMaterial({
      color: 0xfbf5e6,
      roughness: 0.16,
      metalness: 0.02,
      clearcoat: 0.92,
      clearcoatRoughness: 0.08,
    }),
    pipGeo: new THREE.CylinderGeometry(0.026, 0.023, 0.01, 16),
    aceGeo: new THREE.CylinderGeometry(0.038, 0.035, 0.01, 20),
    aceRingGeo: new THREE.TorusGeometry(0.044, 0.0055, 8, 24),
    pipMat: new THREE.MeshPhysicalMaterial({
      color: 0x191716,
      roughness: 0.14,
      metalness: 0.05,
      clearcoat: 0.85,
    }),
    aceMat: new THREE.MeshPhysicalMaterial({
      color: 0xb91c1c,
      roughness: 0.12,
      metalness: 0.08,
      clearcoat: 1.0,
    }),
    goldMat: new THREE.MeshStandardMaterial({
      color: 0xdca94a,
      roughness: 0.22,
      metalness: 0.94,
    }),
  };
}

function makeDie(a: DiceAssets): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Mesh(a.bodyGeo, a.bodyMat);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const half = 0.174;
  const spread = 0.165;

  // Mappa delle 6 facce coerente con FACE_UP: +Y=1, -Y=6, +Z=2, -Z=5, +X=3, -X=4
  const faces: { value: number; rot: [number, number, number] }[] = [
    { value: 1, rot: [0, 0, 0] },
    { value: 6, rot: [Math.PI, 0, 0] },
    { value: 2, rot: [Math.PI / 2, 0, 0] },
    { value: 5, rot: [-Math.PI / 2, 0, 0] },
    { value: 3, rot: [0, 0, -Math.PI / 2] },
    { value: 4, rot: [0, 0, Math.PI / 2] },
  ];

  for (const f of faces) {
    const faceG = new THREE.Group();
    faceG.rotation.set(...f.rot);
    for (const [px, pz] of PIP_LAYOUT[f.value]) {
      const isAce = f.value === 1;
      const pip = new THREE.Mesh(isAce ? a.aceGeo : a.pipGeo, isAce ? a.aceMat : a.pipMat);
      pip.position.set(px * spread, half, pz * spread);
      faceG.add(pip);
      if (isAce) {
        const halo = new THREE.Mesh(a.aceRingGeo, a.goldMat);
        halo.rotation.x = Math.PI / 2;
        halo.position.set(0, half + 0.002, 0);
        faceG.add(halo);
      }
    }
    group.add(faceG);
  }

  group.visible = false;
  // prima si porta in alto la faccia giusta (X e Z), poi si gira attorno all'asse verticale (Y)
  group.rotation.order = 'YXZ';
  return group;
}
