// I tre tabelloni illustrati (dicembre 2026): Lago dell'Imbarcadero, Passo Alpino, Isola dei Venti.
// Sostituiscono i tabelloni di prima, che restano solo per riprendere le partite salvate.
import { describe, expect, it } from 'vitest';
import { ALL_BUILTIN_BOARDS, BOARDS, DEFAULT_BOARD, LEGACY_BOARDS, boardChoice, isLegacyBoard } from '../src/data';
import { BOARD_ART } from '../src/ui/boardArt';
import { spaceName } from '../src/i18n';

const classic = boardChoice('citta').data;

describe('tabelloni illustrati', () => {
  it('si scelgono solo i tre nuovi, il Lago è il predefinito', () => {
    expect(BOARDS.map((b) => b.id)).toEqual(['lago', 'alpi', 'venti']);
    expect(DEFAULT_BOARD).toBe('lago');
    // quelli di prima si caricano ancora (partite salvate) ma non si propongono
    for (const old of ['citta', 'valle', 'isola']) {
      expect(isLegacyBoard(old)).toBe(true);
      expect(boardChoice(old).id).toBe(old);
    }
    expect(LEGACY_BOARDS).toHaveLength(3);
  });

  it.each(BOARDS.map((b) => [b.id, b] as const))('%s: ha il suo disegno al centro', (id) => {
    expect(BOARD_ART[id]).toMatch(/board_\w+\.jpg/);
  });

  it.each(BOARDS.map((b) => [b.id, b] as const))('%s: stessa economia del tabellone classico, nomi propri', (_id, choice) => {
    const spaces = choice.data.spaces;
    expect(spaces).toHaveLength(40);
    spaces.forEach((s, i) => {
      const old = classic.spaces[i];
      expect(s.type).toBe(old.type);
      // prezzi, affitti e tasse restano quelli già bilanciati
      for (const k of ['price', 'housePrice', 'rent', 'mortgage', 'amount', 'salary', 'diceMultiplier'] as const) {
        expect((s as Record<string, unknown>)[k], `${s.id}.${k}`).toEqual((old as Record<string, unknown>)[k]);
      }
      // ogni casella ha un nome italiano pulito, inglese e spagnolo per quelle speciali
      expect(s.name.length).toBeGreaterThan(3);
      if (s.type !== 'property') {
        expect(choice.names[s.id], s.id).toBeTruthy();
        expect(spaceName(s.id, 'es')).not.toBe(s.id);
      }
    });
  });

  it('id di caselle e quartieri unici tra tutti i tabelloni del gioco', () => {
    const spaceIds = ALL_BUILTIN_BOARDS.flatMap((b) => b.data.spaces.map((s) => s.id));
    expect(new Set(spaceIds).size).toBe(spaceIds.length);
    const groupIds = ALL_BUILTIN_BOARDS.flatMap((b) => b.data.groups.map((g) => g.id));
    expect(new Set(groupIds).size).toBe(groupIds.length);
  });
  // le partite complete tra computer su ogni tabellone sono in tabelloni-completi.test.ts
});
