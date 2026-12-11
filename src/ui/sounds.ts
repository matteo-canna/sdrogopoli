// Sceglie il suono adatto confrontando lo stato prima e dopo un'azione.
import { actingPlayer, completeGroups, type Action, type BoardData, type GameState } from '../engine';
import { board, cards } from '../data';
import type { Sfx } from './audio';

export function soundFor(prev: GameState, next: GameState, action: Action, boardData: BoardData = board): Sfx | null {
  // le frasi nuove del registro (le partite vecchie hanno righe di testo, le nuove una chiave)
  const fresh = next.log.slice(-Math.max((next.eventCount ?? 0) - (prev.eventCount ?? 0), 0));
  const has = (key: string, old: string) => fresh.some((l) => (typeof l === 'string' ? l.includes(old) : l.k === key));
  const hasKey = (key: string) => fresh.some((l) => typeof l !== 'string' && l.k === key);
  const hasPrefix = (prefix: string) => fresh.some((l) => typeof l !== 'string' && l.k.startsWith(prefix));
  const actor = prev.players[actingPlayer(prev)];
  const after = next.players[actor.id];
  if (next.phase === 'gameOver') return 'win';
  if (!actor.inJail && after.inJail) return 'jail';
  if (next.rules?.maxRounds && prev.round < next.rules.maxRounds && next.round === next.rules.maxRounds) return 'lastRound';
  if (action.type === 'takeLoan' || action.type === 'repayLoan' || hasKey('log.takeLoan') || hasKey('log.repayLoan')) return 'loan';
  if (action.type === 'secretBid' && next.phase === 'auction') return 'secretBid';
  if (action.type === 'buildLandmark' || hasKey('log.buildsLandmark')) return 'landmark';
  if (action.type === 'buyShare' || hasKey('log.buysShare')) return 'share';
  if (hasPrefix('log.market.')) return 'wheel';
  if (hasPrefix('log.event.')) return 'event';
  const rentLine = fresh.find((l) => typeof l !== 'string' && l.k === 'log.rent');
  if (rentLine && typeof rentLine !== 'string' && Number(rentLine.p?.amount ?? 0) >= 200) return 'bigRent';
  if (action.type === 'buy' || action.type === 'acceptTrade' || has('log.auctionWon', "vince l'asta")) {
    const ctx = { board: boardData, cards };
    const completed = next.players.some(
      (p) => !p.bankrupt && completeGroups(next, ctx, p.id) > completeGroups(prev, ctx, p.id),
    );
    if (completed) return 'groupComplete';
  }
  if (has('log.draws', 'pesca')) return 'card';
  if (action.type === 'bid' || has('log.auctionWon', "vince l'asta")) return 'gavel';
  if (action.type === 'buy' || action.type === 'build' || action.type === 'acceptTrade') return 'buy';
  if (action.type === 'roll') {
    if (after.money < actor.money) return 'pay';
    if (after.money > actor.money) return 'coin';
    return 'dice';
  }
  if (after.money > actor.money) return 'coin';
  if (after.money < actor.money) return 'pay';
  return null;
}

// Suono per lo sblocco di uno o più traguardi.
export function soundForAchievement(unlockedCount: number): Sfx | null {
  return unlockedCount > 0 ? 'goal' : null;
}
