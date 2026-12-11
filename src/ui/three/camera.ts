import * as THREE from 'three';
import { turnTowards } from './layout';

export type CameraMode = 'follow' | 'overview';
export const MIN_ZOOM = 0.45;
export const MAX_ZOOM = 1.8;

export class CameraRig {
  yaw = 0;
  zoom = 1;
  private target = new THREE.Vector3();
  private lookAt = new THREE.Vector3();
  private orbit = 0;
  private elevation = 1.04;
  private distance = 18;
  private freeWidth = 1;
  private freeHeight = 1;
  private initialized = false;
  settled = false;

  constructor(private camera: THREE.PerspectiveCamera, private spread = 1) {}

  update(dt: number, token: THREE.Object3D | null, reduceMotion: boolean, dice = false): void {
    const p = token?.position;
    const bearing = p ? Math.atan2(p.x, p.z) : 0;
    const elevation = p ? 0.69 : 1.06;
    const tan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const k = reduceMotion || !this.initialized ? 1 : 1 - Math.exp(-dt * 5.8);
    this.orbit = turnTowards(this.orbit, bearing + this.yaw, k);
    const sin = Math.sin(this.orbit), cos = Math.cos(this.orbit);
    let distance = 6.85;
    if (p) {
      const focus = dice ? 0.93 : 0.8;
      this.target.set(p.x * focus, dice ? 0.34 : 0.22, p.z * focus);
      if (dice) distance += 0.5;
      if (this.camera.aspect * this.freeWidth < 0.65) distance += 0.42;
    } else {
      const half = 5.5 * this.spread + 1.09;
      const extent = half * (Math.abs(sin) + Math.abs(cos));
      const horizontal = tan * this.camera.aspect * this.freeWidth * 0.97;
      const vertical = tan * this.freeHeight * 0.95;
      const depth = extent * Math.cos(elevation);
      distance = Math.max(extent / horizontal + depth, extent * Math.sin(elevation) / vertical + 0.6);
      const shift = extent * depth / distance;
      this.target.set(sin * shift, 0, cos * shift);
    }
    distance *= this.zoom;
    this.lookAt.lerp(this.target, k);
    this.distance += (distance - this.distance) * k;
    this.elevation += (elevation - this.elevation) * k;
    const radius = this.distance * Math.cos(this.elevation);
    this.camera.position.set(radius * sin, this.distance * Math.sin(this.elevation), radius * cos).add(this.lookAt);
    this.camera.lookAt(this.lookAt);
    this.initialized = true;
    this.settled = this.lookAt.distanceToSquared(this.target) < 1e-5 &&
      Math.abs(distance - this.distance) < 0.004 && Math.abs(Math.sin((this.orbit - bearing - this.yaw) / 2)) < 0.0004;
  }

  rotate(delta: number): void {
    this.yaw = Math.atan2(Math.sin(this.yaw + delta), Math.cos(this.yaw + delta));
  }

  zoomBy(factor: number): void {
    this.zoom = THREE.MathUtils.clamp(this.zoom * factor, MIN_ZOOM, MAX_ZOOM);
  }

  get moved(): boolean {
    return Math.abs(this.yaw) > 1e-3 || Math.abs(this.zoom - 1) > 1e-3;
  }

  reset(): void {
    this.yaw = 0;
    this.zoom = 1;
  }

  resize(w: number, h: number, left = 0, right = 0, bottom = 0, top = 0): void {
    this.freeWidth = Math.max(0.25, 1 - (left + right) / w);
    this.freeHeight = Math.max(0.4, 1 - (bottom + top) / h);
    this.camera.fov = w / h < 0.8 ? 55 : 42;
    this.camera.setViewOffset(w, h, (right - left) / 2, (bottom - top) / 2, w, h);
  }
}
