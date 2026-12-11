import { describe, expect, it } from 'vitest';
import { artX, dioramaData, Terrain } from '../src/ui/three/diorama';

// I plastici in rilievo dei tabelloni illustrati (scripts/diorami.py → src/ui/three/diorami/*.json)
describe('diorami 3D dei tabelloni illustrati', () => {
  for (const id of ['lago', 'alpi', 'venti']) {
    it(`${id}: quote e acqua si leggono bene`, () => {
      const d = dioramaData(id);
      expect(d).not.toBeNull();
      const t = new Terrain(d!);
      expect(t.h.length).toBe(d!.n * d!.n);
      let min = Infinity, max = -Infinity, wet = 0;
      for (let k = 0; k < t.h.length; k++) {
        min = Math.min(min, t.h[k]);
        max = Math.max(max, t.h[k]);
        wet += t.w[k];
      }
      // il plastico sta sopra il piano del tabellone (-0.04) e non diventa una montagna enorme
      expect(min).toBeGreaterThan(-0.04);
      expect(max).toBeLessThan(1.6);
      expect(max - min).toBeGreaterThan(0.3);
      expect(wet).toBeGreaterThan(100);
      expect(d!.trees.length).toBeGreaterThan(5);
    });
  }

  it('il lago è più basso delle case intorno e le barche galleggiano sul pelo dell’acqua', () => {
    const t = new Terrain(dioramaData('lago')!);
    const x = artX(400), z = artX(560);
    expect(t.isWater(x, z)).toBe(true);
    expect(t.heightAt(x, z)).toBeLessThan(t.level!);
    expect(t.waterY(x, z)).toBe(t.level);
    // il castello in alto a destra sta sulla collina
    expect(t.heightAt(artX(900), artX(70))).toBeGreaterThan(0.4);
  });

  it('i tabelloni vecchi non hanno plastico', () => {
    expect(dioramaData('citta')).toBeNull();
  });
});
