// Catalogo delle pedine: 20 personaggi illustrati (immagini con sfondo trasparente in public/pedine,
// ritagliate dal foglio originale del gioco). In 2D si mostrano come figurine, in 3D come sagome
// in piedi sul tabellone (src/ui/three/characters3d.ts).
import type { Appearance, Player } from '../engine';
import { t, type MsgKey } from '../i18n';
import { EXTRA_COLORS } from './achievements';

export interface CharacterDef {
  id: string;
  label: string;
  // emoji usata dove c'è solo testo (annunci, schermata di caricamento)
  emoji: string;
}

const PIECES: [string, string][] = [
  ['banchiere', '💰'],
  ['poliziotto', '👮'],
  ['ladro', '🦹'],
  ['muratore', '👷'],
  ['signora', '👒'],
  ['detective', '🕵️'],
  ['sindaco', '📣'],
  ['pilota', '🏎️'],
  ['chef', '👨‍🍳'],
  ['dottoressa', '🩺'],
  ['affarista', '💼'],
  ['postino', '✉️'],
  ['giornalista', '📰'],
  ['aviatore', '🛩️'],
  ['pompiere', '🚒'],
  ['atleta', '🏆'],
  ['capitano', '⚓'],
  ['mago', '🎩'],
  ['pasticcera', '🎂'],
  ['giardiniere', '🌷'],
];

export const CHARACTERS: CharacterDef[] = PIECES.map(([id, emoji]) => ({
  id,
  get label() {
    return t(`char.${id}` as MsgKey);
  },
  emoji,
}));

// Indirizzo dell'immagine della pedina.
export function characterArt(id: string): string {
  return `${import.meta.env.BASE_URL}pedine/${characterDef(id).id}.webp`;
}

// Figurina della pedina come <img> (decorativa: il nome si legge accanto o nell'etichetta).
export function characterImg(id: string, cls = 'piece-img'): string {
  return `<img class="${cls}" src="${characterArt(id)}" alt="" draggable="false" decoding="async">`;
}

// Colori tra cui scegliere: uno diverso per ciascun posto, nello stesso ordine (gli ultimi 4 servono alla modalità demo).
export const COLOR_CHOICES = ['#e4572e', '#2e86de', '#f4b400', '#8e44ad', '#27ae60', '#e84393', '#00b8b8', '#5d4037', '#ff8f00', '#9ccc00', '#90a4ae', '#263238'];
// Nome del colore nella lingua scelta (per chi non distingue i colori e per i lettori di schermo).
export function colorName(hex: string): string {
  const i = COLOR_CHOICES.indexOf(hex);
  if (i >= 0) return t(`color.${i}` as MsgKey);
  // colori sbloccati con i traguardi
  const extra = Object.entries(EXTRA_COLORS).find(([, h]) => h === hex);
  return extra ? t(`color.${extra[0]}` as MsgKey) : hex;
}

export function characterDef(id: string): CharacterDef {
  return CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[0];
}

export function knownCharacter(id: string | undefined): boolean {
  return CHARACTERS.some((c) => c.id === id);
}

// Pedina proposta a ciascun posto: tutte diverse, nell'ordine del foglio.
const SEAT_CHARACTERS = ['banchiere', 'poliziotto', 'chef', 'signora', 'pompiere', 'mago', 'detective', 'pasticcera', 'aviatore', 'muratore', 'dottoressa', 'capitano'];

// Aspetto proposto per il posto i (pedine e colori diversi).
export function defaultAppearance(seat: number): Appearance {
  return { character: SEAT_CHARACTERS[seat % SEAT_CHARACTERS.length], color: COLOR_CHOICES[seat % COLOR_CHOICES.length], hat: true, cape: true, item: '' };
}

// Aspetto di un giocatore; le partite salvate prima delle pedine illustrate (cavalieri, robot,
// statuette…) ricevono la pedina illustrata del loro posto e tengono il colore.
export function appearanceOf(p: Pick<Player, 'id' | 'appearance'>): Appearance {
  const look = p.appearance;
  if (!look) return defaultAppearance(p.id);
  if (knownCharacter(look.character)) return look;
  return { ...defaultAppearance(p.id), color: look.color };
}

export function playerColor(p: Pick<Player, 'id' | 'appearance'>): string {
  return appearanceOf(p).color;
}

// Sigla di ogni giocatore: l'iniziale del nome, o le prime due lettere se due nomi iniziano
// con la stessa lettera (e il numero del posto se non basta). Serve a riconoscere i giocatori
// anche senza distinguere i colori.
export function playerMarks(players: Pick<Player, 'name'>[]): string[] {
  const clean = players.map((p) => [...p.name.trim().toUpperCase()].filter((c) => /\p{L}|\p{N}/u.test(c)));
  const one = clean.map((c) => c[0] ?? '?');
  return clean.map((c, i) => {
    if (one.filter((x) => x === one[i]).length === 1) return one[i];
    const two = c.slice(0, 2).join('') || '?';
    const twos = clean.map((d) => d.slice(0, 2).join(''));
    return twos.filter((x) => x === two).length === 1 ? two : String(i + 1);
  });
}

// Colore del testo leggibile sopra un colore di sfondo (nero o bianco).
export function inkOn(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return '#fff';
  const n = parseInt(m[1], 16);
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return l > 0.22 ? '#1f2421' : '#ffffff';
}
