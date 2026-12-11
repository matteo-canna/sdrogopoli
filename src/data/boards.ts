// I tabelloni disponibili. Ognuno ha i suoi dati e i nomi inglesi delle caselle che si traducono
// (le vie e i quartieri sono nomi propri e restano in italiano, come sul tabellone grande).
// Le carte sono le stesse per tutti: puntano alle caselle per "ruolo" (vedi "targets" nei JSON).
import type { BoardData } from '../engine/types';
import cittaJson from './board.json';
import cittaEn from './board.en.json';
import cittaEs from './board.es.json';
import valleJson from './board.valle.json';
import valleEn from './board.valle.en.json';
import valleEs from './board.valle.es.json';
import isolaJson from './board.isola.json';
import isolaEn from './board.isola.en.json';
import isolaEs from './board.isola.es.json';
import lagoJson from './board.lago.json';
import lagoEn from './board.lago.en.json';
import lagoEs from './board.lago.es.json';
import alpiJson from './board.alpi.json';
import alpiEn from './board.alpi.en.json';
import alpiEs from './board.alpi.es.json';
import ventiJson from './board.venti.json';
import ventiEn from './board.venti.en.json';
import ventiEs from './board.venti.es.json';

export interface BoardChoice {
  id: string;
  data: BoardData;
  // nomi inglesi delle caselle, per id
  names: Record<string, string>;
  // nomi spagnoli delle caselle, per id
  namesEs?: Record<string, string>;
  // fatto con l'editor: i nomi stanno nei dati (data.title, nomi di caselle e quartieri)
  custom?: boolean;
}

// I tabelloni da scegliere: i tre illustrati (Lago, Passo Alpino, Isola dei Venti, dicembre 2026).
export const BOARDS: BoardChoice[] = [
  { id: 'lago', data: lagoJson as BoardData, names: lagoEn as Record<string, string>, namesEs: lagoEs as Record<string, string> },
  { id: 'alpi', data: alpiJson as BoardData, names: alpiEn as Record<string, string>, namesEs: alpiEs as Record<string, string> },
  { id: 'venti', data: ventiJson as BoardData, names: ventiEn as Record<string, string>, namesEs: ventiEs as Record<string, string> },
];

// I tabelloni di prima: non si scelgono più, ma restano per riprendere partite salvate, repliche e link vecchi.
export const LEGACY_BOARDS: BoardChoice[] = [
  { id: 'citta', data: cittaJson as BoardData, names: cittaEn as Record<string, string>, namesEs: cittaEs as Record<string, string> },
  { id: 'valle', data: valleJson as BoardData, names: valleEn as Record<string, string>, namesEs: valleEs as Record<string, string> },
  { id: 'isola', data: isolaJson as BoardData, names: isolaEn as Record<string, string>, namesEs: isolaEs as Record<string, string> },
];

// Tutti i tabelloni del gioco, anche quelli di prima (servono per i nomi delle caselle nei salvataggi).
export const ALL_BUILTIN_BOARDS: BoardChoice[] = [...BOARDS, ...LEGACY_BOARDS];

export const DEFAULT_BOARD = BOARDS[0].id;

// I tabelloni fatti con l'editor (salvati nel browser, arrivati da un link o dentro una partita).
let custom: BoardChoice[] = [];

export function customBoards(): BoardChoice[] {
  return custom;
}

// Aggiunge o sostituisce un tabellone fatto con l'editor. Chi lo chiama l'ha già controllato.
export function addCustomBoard(id: string, data: BoardData): BoardChoice {
  const choice: BoardChoice = { id, data, names: {}, custom: true };
  custom = [...custom.filter((b) => b.id !== id), choice];
  return choice;
}

export function removeCustomBoard(id: string): void {
  custom = custom.filter((b) => b.id !== id);
}

// Un tabellone di prima: si gioca ancora se arriva da un salvataggio, ma non si propone più.
export function isLegacyBoard(id: string | undefined | null): boolean {
  return LEGACY_BOARDS.some((b) => b.id === id);
}

export function isBuiltinBoard(id: string | undefined | null): boolean {
  return ALL_BUILTIN_BOARDS.some((b) => b.id === id);
}

// Il tabellone con questo id; se non esiste (salvataggio vecchio o rovinato) quello predefinito.
export function boardChoice(id: string | undefined | null): BoardChoice {
  return ALL_BUILTIN_BOARDS.find((b) => b.id === id) ?? custom.find((b) => b.id === id) ?? BOARDS[0];
}
