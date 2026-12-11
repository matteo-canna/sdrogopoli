// Effetti particellari 3D leggeri (zero allocazioni per frame): monete dorate, scintille acquisto,
// sbuffi di cantiere alla costruzione e coriandoli per la vittoria.
import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  age: number;
  life: number;
  gravity: number;
  baseScale: number;
}

const COIN_GEO = new THREE.CylinderGeometry(0.055, 0.055, 0.016, 12);
const SPARK_GEO = new THREE.OctahedronGeometry(0.042, 0);
const PUFF_GEO = new THREE.DodecahedronGeometry(0.055, 0);
const CONFETTO_GEO = new THREE.BoxGeometry(0.075, 0.012, 0.045);

const GOLD_MAT = new THREE.MeshStandardMaterial({
  color: 0xf4c442,
  emissive: 0xd99b1e,
  emissiveIntensity: 0.45,
  roughness: 0.22,
  metalness: 0.9,
});
const PUFF_MAT = new THREE.MeshStandardMaterial({
  color: 0xf7f1e3,
  roughness: 0.92,
  transparent: true,
  opacity: 0.85,
});

const CONFETTI_COLORS = [0xe63946, 0xf4c442, 0x2a9d8f, 0x3b82f6, 0xa855f7, 0xf97316];
const CONFETTI_MATS = CONFETTI_COLORS.map(
  (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, metalness: 0.15 }),
);

export class BurstFX {
  readonly group = new THREE.Group();
  private particles: Particle[] = [];
  private impact = new THREE.Mesh(
    new THREE.RingGeometry(0.91, 1, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffdc73, transparent: true, depthWrite: false, toneMapped: false }),
  );
  private impactAge = 1;

  land(point: THREE.Vector3): void {
    this.impactAge = 0;
    this.impact.position.copy(point).setY(0.014);
    this.group.add(this.impact);
    for (let i = 0; i < 7; i++) {
      const angle = 2 * Math.PI * i / 7;
      this.spawn(SPARK_GEO, GOLD_MAT, point, Math.cos(angle) * 0.92, 0.65 + Math.random() * 0.7,
        Math.sin(angle) * 0.92, 0.27 + Math.random() * 0.15, 5, 0.58);
    }
  }


  get active(): boolean {
    return this.impactAge < 1 || this.particles.length > 0;
  }

  private spawn(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    origin: THREE.Vector3,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    gravity: number,
    scale = 1,
  ): void {
    // Limita il pool attivo per mantenere 60 fps anche in partite con molti bot veloci
    if (this.particles.length > 140) {
      const old = this.particles.shift()!;
      this.group.remove(old.mesh);
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(origin);
    mesh.scale.setScalar(scale);
    mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    this.group.add(mesh);
    this.particles.push({
      mesh,
      vel: new THREE.Vector3(vx, vy, vz),
      spin: new THREE.Vector3((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 11, (Math.random() - 0.5) * 9),
      age: 0,
      life,
      gravity,
      baseScale: scale,
    });
  }

  // Esplosione di monete dorate e scintille (acquisto via / incasso affitto)
  burstCoins(origin: THREE.Vector3, count = 12): void {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 0.55 + Math.random() * 0.85;
      const geo = i % 3 === 0 ? SPARK_GEO : COIN_GEO;
      this.spawn(
        geo,
        GOLD_MAT,
        origin,
        Math.cos(a) * spd,
        1.6 + Math.random() * 1.1,
        Math.sin(a) * spd,
        0.75 + Math.random() * 0.35,
        4.6,
        0.85 + Math.random() * 0.4,
      );
    }
  }

  // Sbuffi di cantiere + scintille d'oro (costruzione casa / hotel / monumento)
  burstBuild(origin: THREE.Vector3, colorHex?: string): void {
    const accentMat = colorHex
      ? new THREE.MeshStandardMaterial({ color: colorHex, emissive: colorHex, emissiveIntensity: 0.35, roughness: 0.3 })
      : GOLD_MAT;
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const spd = 0.38 + Math.random() * 0.42;
      this.spawn(PUFF_GEO, PUFF_MAT, origin, Math.cos(a) * spd, 0.75 + Math.random() * 0.45, Math.sin(a) * spd, 0.55 + Math.random() * 0.25, 1.4, 0.9 + Math.random() * 0.45);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      const spd = 0.65 + Math.random() * 0.55;
      this.spawn(SPARK_GEO, i % 2 === 0 ? GOLD_MAT : accentMat, origin, Math.cos(a) * spd, 1.4 + Math.random() * 0.9, Math.sin(a) * spd, 0.7 + Math.random() * 0.3, 3.8, 0.9);
    }
  }

  // Cascata di coriandoli colorati per la vittoria finale
  burstVictory(origin: THREE.Vector3): void {
    for (let i = 0; i < 42; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 0.6 + Math.random() * 1.9;
      const mat = CONFETTI_MATS[i % CONFETTI_MATS.length];
      this.spawn(
        CONFETTO_GEO,
        mat,
        origin,
        Math.cos(a) * spd,
        2.4 + Math.random() * 1.9,
        Math.sin(a) * spd,
        1.5 + Math.random() * 0.9,
        3.2,
        1.0 + Math.random() * 0.5,
      );
    }
  }

  update(dt: number): void {
    if (this.impactAge < 1) {
      this.impactAge = Math.min(1, this.impactAge + dt / 0.34);
      this.impact.scale.setScalar(0.18 + 0.33 * (1 - (1 - this.impactAge) ** 2));
      this.impact.material.opacity = 1 - this.impactAge;
      if (this.impactAge === 1) this.impact.removeFromParent();
    }
    if (!this.particles.length) return;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.group.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.mesh.position.y < 0.03) {
        p.mesh.position.y = 0.03;
        p.vel.y = Math.abs(p.vel.y) * 0.32;
        p.vel.x *= 0.72;
        p.vel.z *= 0.72;
      }
      p.mesh.rotation.x += p.spin.x * dt;
      p.mesh.rotation.y += p.spin.y * dt;
      p.mesh.rotation.z += p.spin.z * dt;
      const t = p.age / p.life;
      const fade = t < 0.68 ? 1 : Math.max(0.001, 1 - (t - 0.68) / 0.32);
      p.mesh.scale.setScalar(p.baseScale * fade);
    }
  }

  clear(): void {
    this.impactAge = 1;
    this.impact.removeFromParent();
    for (const p of this.particles) this.group.remove(p.mesh);
    this.particles.length = 0;
  }
}
