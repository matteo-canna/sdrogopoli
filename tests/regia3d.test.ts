import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CameraRig } from '../src/ui/three/camera';
import { Dice3D } from '../src/ui/three/dice3d';
import { Terrain, dioramaData, shoals } from '../src/ui/three/diorama';

describe('Regia del tabellone', () => {
  it.each([
    [1280, 720, 283, 308, 76, 0],
    [1024, 768, 0, 302, 76, 0],
    [1920, 1080, 324, 354, 76, 0],
    [380, 620, 0, 0, 0, 68],
    [806, 290, 0, 0, 0, 68],
  ])('la cornice non finisce dietro ai comandi a %d × %d', (w, h, left, right, bottom, top) => {
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 140);
    const rig = new CameraRig(camera);
    rig.resize(w, h, left, right, bottom, top);
    for (let i = 0; i < 16; i++) {
      rig.update(0, null, true);
      camera.updateMatrixWorld();
      for (const x of [-6.54, 6.54]) for (const z of [-6.54, 6.54]) {
        const p = new THREE.Vector3(x, -0.5, z).project(camera);
        const px = (1 + p.x) * w / 2;
        const py = (1 - p.y) * h / 2;
        expect(px).toBeGreaterThan(left);
        expect(px).toBeLessThan(w - right);
        expect(py).toBeGreaterThan(top);
        expect(py).toBeLessThan(h - bottom);
      }
      rig.rotate(Math.PI / 8);
    }
  });

  it('il salto delle animazioni mantiene le sei facce corrette sulla cornice', () => {
    const scene = new THREE.Scene();
    const dice = new Dice3D(scene);
    for (let i = 1; i <= 6; i++) {
      const pair: [number, number] = [i, 7 - i];
      dice.roll(pair, new THREE.Vector3(5, 0, -5), 3);
      dice.update(0.1, 1, false, 0.1);
      expect(dice.rolling).toBe(true);
      dice.finish();
      dice.update(0, 1, false, 0.1);
      expect(dice.rolling).toBe(false);
      scene.updateMatrixWorld();
      scene.children.forEach((die, k) => {
        const face = die.children.find(f =>
          f.children.filter(p => (p as THREE.Mesh).geometry instanceof THREE.CylinderGeometry).length === pair[k],
        )!;
        const up = new THREE.Vector3(0, 1, 0).transformDirection(face.matrixWorld);
        expect(up.y).toBeCloseTo(1);
        expect(die.position.z).toBeCloseTo(-5.93);
        expect(die.position.y).toBeCloseTo(0.14);
      });
    }
  });

  it('a movimento ridotto i dadi si posano subito e poi scompaiono', () => {
    const scene = new THREE.Scene();
    const dice = new Dice3D(scene);
    dice.roll([5, 3], new THREE.Vector3(-5, 0, 0), 2);
    dice.update(0, Infinity, true, 0);
    expect(dice.rolling).toBe(false);
    expect(scene.children.every(d => d.visible && d.position.x === -5.93)).toBe(true);
    dice.update(0, Infinity, true, 3);
    expect(scene.children.some(d => d.visible)).toBe(false);
  });

  it('le rive sono più chiare dell’acqua profonda', () => {
    const t = new Terrain(dioramaData('lago')!);
    const pixels = shoals(t).image.data;
    const channel = (x: number, y: number) => pixels[4 * ((t.n - 1 - y) * t.n + x) + 1];
    expect(channel(74, 105)).toBeGreaterThan(channel(112, 105));
  });
});
