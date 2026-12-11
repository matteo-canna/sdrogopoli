// 4 scenari giocabili pronti con situazioni, regole e obiettivi dedicati.
import { createGame, type GameContext, type GameRules, type GameState, type PlayerSetup } from './state';
import { openRound, netWorth } from './rules';
import type { PropertySpace } from './types';

export type ScenarioId = 'rimonta' | 'guerra-aste' | 're-costruttori' | 'ultimo-respiro';

export interface ScenarioDef {
  id: ScenarioId;
  boardId: string;
  rules: Partial<GameRules>;
}

export const SCENARIOS: ScenarioDef[] = [
  {
    id: 'rimonta',
    boardId: 'citta',
    rules: { maxRounds: 20, loans: true, heroes: true, seatBonus: 0 },
  },
  {
    id: 'guerra-aste',
    boardId: 'isola',
    rules: { startingMoney: 2200, secretAuctions: true, parkPot: true, maxRounds: 15, seatBonus: 0 },
  },
  {
    id: 're-costruttori',
    boardId: 'citta',
    rules: { startingMoney: 1600, buildCards: true, landmarks: true, goalGroups: 2, seatBonus: 0 },
  },
  {
    id: 'ultimo-respiro',
    boardId: 'valle',
    rules: { startingMoney: 350, loans: true, events: true, maxRounds: 12, seatBonus: 0 },
  },
];

export function findScenario(id: string): ScenarioDef | undefined {
  return SCENARIOS.find((s) => s.id === id);
}

// Crea una partita preconfigurata per lo scenario scelto.
export function createScenarioGame(
  scenarioId: ScenarioId,
  players: (string | PlayerSetup)[],
  ctx: GameContext,
  seed = 0,
): GameState {
  const def = findScenario(scenarioId) ?? SCENARIOS[0];
  const state = createGame(players, ctx, def.rules, seed);
  const props = ctx.board.spaces.filter((s): s is PropertySpace => s.type === 'property');
  const groups = ctx.board.groups.map((g) => props.filter((p) => p.group === g.id)).filter((g) => g.length >= 2);
  const n = state.players.length;

  if (scenarioId === 'rimonta') {
    // Il giocatore 0 parte in svantaggio con pochi contanti e una sola proprietà ipotecata; gli avversari hanno già terreno.
    state.players[0].money = 600;
    if (props[0]) state.ownership[props[0].id] = { owner: 0, houses: 0, mortgaged: true };
    let idx = 2;
    for (let p = 1; p < n; p++) {
      state.players[p].money = 1500;
      for (let k = 0; k < 2 && idx < props.length; k++) {
        state.ownership[props[idx++].id] = { owner: p, houses: 0, mortgaged: false };
      }
    }
  } else if (scenarioId === 'guerra-aste') {
    // Tutti con molta cassa, aste segrete e primo giocatore già su una via libera pronta per l'asta.
    const firstPropIdx = ctx.board.spaces.findIndex((s) => s.type === 'property');
    if (firstPropIdx > 0) state.players[0].position = 0;
  } else if (scenarioId === 're-costruttori') {
    // Ogni giocatore riceve subito un quartiere completo per iniziare subito a costruire.
    for (let p = 0; p < n && p < groups.length; p++) {
      for (const sp of groups[p]) {
        state.ownership[sp.id] = { owner: p, houses: 0, mortgaged: false };
      }
    }
  } else if (scenarioId === 'ultimo-respiro') {
    // Partita avanzata ad alta tensione: poche riserve e molti quartieri già edificati.
    for (let g = 0; g < groups.length; g++) {
      const owner = g % n;
      for (const sp of groups[g]) {
        state.ownership[sp.id] = { owner, houses: g < n ? 2 : 1, mortgaged: false };
      }
    }
  }

  state.history = [state.players.map((p) => netWorth(state, ctx, p.id))];
  return openRound(state, ctx);
}
