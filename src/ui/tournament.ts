// Torneo a 3 tappe: Città sul Lago → Valle Stretta → Isola dei Venti, con classifica cumulativa salvata in localStorage.
import type { GameContext, GameRules, GameState, PlayerSetup } from '../engine';
import { standings } from './summary';
import { readPref, removePref, writePref } from './prefs';

export const TOURNAMENT_KEY = 'sdrogopoli-torneo';
export const TOURNAMENT_BOARDS = ['citta', 'valle', 'isola'] as const;
export type TournamentBoardId = (typeof TOURNAMENT_BOARDS)[number];

export interface TournamentStageResult {
  board: TournamentBoardId;
  order: number[];
  pointsAwarded: number[];
}

export interface TournamentState {
  stage: number;
  boards: TournamentBoardId[];
  players: PlayerSetup[];
  rules: Partial<GameRules>;
  points: number[];
  results: TournamentStageResult[];
  completed: boolean;
}

export function createTournament(players: PlayerSetup[], rules: Partial<GameRules> = {}): TournamentState {
  return {
    stage: 0,
    boards: [...TOURNAMENT_BOARDS],
    players: players.map((p) => ({ ...p })),
    rules: { ...rules },
    points: players.map(() => 0),
    results: [],
    completed: false,
  };
}

// Registra il risultato della tappa corrente, assegna punti (N per il 1°, N-1 per il 2°, …) e avanza.
export function recordTournamentStage(t: TournamentState, state: GameState, ctx: GameContext): TournamentState {
  if (t.completed || t.stage >= t.boards.length) return t;
  const order = standings(state, ctx);
  const n = t.players.length;
  const awarded = t.players.map(() => 0);
  order.forEach((pid, rank) => {
    if (pid >= 0 && pid < n) awarded[pid] = Math.max(1, n - rank);
  });
  const points = t.points.map((pts, i) => pts + (awarded[i] ?? 0));
  const stageBoard = t.boards[t.stage];
  const results = [...t.results, { board: stageBoard, order, pointsAwarded: awarded }];
  const nextStage = t.stage + 1;
  return {
    ...t,
    stage: nextStage,
    points,
    results,
    completed: nextStage >= t.boards.length,
  };
}

export function tournamentStandings(t: TournamentState): { playerIndex: number; name: string; points: number; isBot: boolean }[] {
  return t.players
    .map((p, idx) => ({ playerIndex: idx, name: p.name, points: t.points[idx] ?? 0, isBot: !!p.bot }))
    .sort((a, b) => b.points - a.points || a.playerIndex - b.playerIndex);
}

export function currentTournamentBoard(t: TournamentState): TournamentBoardId {
  return t.boards[Math.min(t.stage, t.boards.length - 1)];
}

export function saveTournament(t: TournamentState): void {
  writePref(TOURNAMENT_KEY, JSON.stringify(t));
}

export function loadTournament(): TournamentState | null {
  try {
    const raw = readPref(TOURNAMENT_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw);
    if (!o || !Array.isArray(o.players) || !Array.isArray(o.boards) || !Array.isArray(o.points)) return null;
    return o as TournamentState;
  } catch {
    return null;
  }
}

export function clearTournament(): void {
  removePref(TOURNAMENT_KEY);
}
