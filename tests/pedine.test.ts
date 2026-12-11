// Pedine illustrate: immagini, nomi, abilità della modalità Eroi e compatibilità con le scelte vecchie.
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CHARACTERS, appearanceOf, characterArt, defaultAppearance } from '../src/ui/characters';
import { cleanLook } from '../src/net/sanitize';
import { heroForPlayer, HERO_POWERS } from '../src/engine';
import { setLang, t, type MsgKey } from '../src/i18n';

describe('pedine illustrate', () => {
  it('sono 20, tutte diverse, ognuna con la sua immagine e il nome nelle tre lingue', () => {
    expect(CHARACTERS).toHaveLength(20);
    expect(new Set(CHARACTERS.map((c) => c.id)).size).toBe(20);
    for (const c of CHARACTERS) {
      expect(existsSync(`public/pedine/${c.id}.webp`), c.id).toBe(true);
      expect(characterArt(c.id)).toMatch(new RegExp(`pedine/${c.id}\\.webp$`));
      for (const lang of ['it', 'en', 'es'] as const) {
        setLang(lang);
        expect(t(`char.${c.id}` as MsgKey), `${lang} ${c.id}`).not.toBe(`char.${c.id}`);
      }
    }
    setLang('it');
  });

  it('i posti partono con pedine e colori tutti diversi', () => {
    const looks = Array.from({ length: 12 }, (_, i) => defaultAppearance(i));
    expect(new Set(looks.map((l) => l.character)).size).toBe(12);
    expect(new Set(looks.map((l) => l.color)).size).toBe(12);
    for (const l of looks) expect(CHARACTERS.some((c) => c.id === l.character)).toBe(true);
  });

  it('ogni pedina ha la sua abilità nella modalità Eroi, scelta in base al mestiere', () => {
    const hero = (character: string) => heroForPlayer({ id: 0, appearance: { character, color: '#000000', hat: true, cape: true, item: '' } }).id;
    for (const c of CHARACTERS) expect(Object.keys(HERO_POWERS)).toContain(hero(c.id));
    expect(hero('banchiere')).toBe('robot'); // Contabile
    expect(hero('muratore')).toBe('barbarian'); // Mastro muratore
    expect(hero('ladro')).toBe('rogue'); // Fiuto d'affari
    expect(hero('poliziotto')).toBe('knight'); // Scudo civico
  });

  it('una pedina che non esiste più diventa quella illustrata del posto, col suo colore', () => {
    const old = appearanceOf({ id: 2, appearance: { character: 'char_samurai', color: '#123456', hat: true, cape: true, item: '' } });
    expect(old).toMatchObject({ character: defaultAppearance(2).character, color: '#123456' });
    const ok = appearanceOf({ id: 2, appearance: { character: 'mago', color: '#123456', hat: true, cape: true, item: '' } });
    expect(ok.character).toBe('mago');
    // dal gioco online: le pedine sconosciute tornano a quella del posto
    expect(cleanLook({ character: 'knight', color: '#2e86de' }, 1).character).toBe(defaultAppearance(1).character);
    expect(cleanLook({ character: 'chef', color: '#2e86de', finish: 'gold' }, 1)).toEqual({ character: 'chef', color: '#2e86de', hat: true, cape: true, item: '' });
  });
});
