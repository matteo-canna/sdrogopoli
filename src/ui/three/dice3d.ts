// Dadi 3D in avorio smussato con punti smaltati in rilievo: cadono e rotolano fino al risultato del motore.
import * as THREE from 'three';
import { boardSide } from './layout';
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
  private rotation = new THREE.Matrix4();

  get rolling(): boolean {
    return !!(this.anim[0] || this.anim[1]);
  }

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
    const eastWest = Math.abs(at.x) > Math.abs(at.z);
    const along = eastWest ? at.z : at.x;
    const edge = boardSide() / 2;
    const rail = Math.sign((eastWest ? at.x : at.z) || 1) * (edge + 0.43);
    const offset = THREE.MathUtils.clamp(along, 1.14 - edge, edge - 1.14);
    const side = eastWest ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    const center = eastWest ? new THREE.Vector3(rail, 0, offset) : new THREE.Vector3(offset, 0, rail);
    values.forEach((v, i) => {
      const die = this.meshes[i];
      const final = FACE_UP[v].clone();
      final.y = (Math.random() - 0.5) * 0.8;
      const end = center.clone().addScaledVector(side, i ? 0.31 : -0.31).setY(-0.04);
      const start = end.clone().addScaledVector(side, along > 0 ? -0.52 : 0.52).setY(1.65 + i * 0.22);
      this.anim[i] = {
        start,
        end,
        final,
        spin: new THREE.Vector3((i ? -1 : 1) * Math.PI * 3, Math.PI * 1.5, Math.PI * (2 + i)),
        t: 0,
      };
      die.scale.setScalar(1);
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
      a.t = reduceMotion || !Number.isFinite(speed) ? 1 : Math.min(a.t + (dt * speed) / DICE_SECONDS, 1);
      const u = a.t;
      const first = 0.51 + i * 0.045;
      const second = first + 0.26;
      const arc = (v: number) => 4 * v * (1 - v);
      const height = u < first
        ? (a.start.y - a.end.y) * (1 - (u / first) ** 2)
        : u < second ? 0.33 * arc((u - first) / 0.26) : 0.075 * arc((u - second) / (1 - second));
      const spin = (1 - u) ** 1.65;
      die.rotation.set(a.final.x + a.spin.x * spin, a.final.y + a.spin.y * spin, a.final.z + a.spin.z * spin);
      const m = this.rotation.makeRotationFromQuaternion(die.quaternion).elements;
      const support = 0.061 + 0.119 * (Math.abs(m[1]) + Math.abs(m[5]) + Math.abs(m[9]));
      die.position.lerpVectors(a.start, a.end, 1 - (1 - u) ** 1.55);
      die.position.y = a.end.y + support + height;
      if (u >= 1) this.anim[i] = null;
    });
    if (this.rolling) this.hideAt = Math.max(this.hideAt, now + 0.85);
    if (this.hideAt && !this.rolling) {
      const k = reduceMotion || !Number.isFinite(speed) ? 1 : THREE.MathUtils.smoothstep(this.hideAt - now, 0, 0.18);
      for (const die of this.meshes) die.scale.setScalar(k);
    }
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
