// Battute della mossa (ciclo 3, L2): il copione ordinato di quello che è successo in una mossa,
// da animare una battuta alla volta (dadi, passi, pagamenti, acquisti, aste, carte, scambi,
// progetti, catene, fallimenti, fine partita).
//
// Puro e deterministico: dipende solo da stato prima, stato dopo, azione e contesto. Si basa sulle
// righe nuove del registro (che il motore scrive nell'ordine in cui le cose succedono) e sulle
// differenze tra i due stati per ciò che il registro non dice (progetti, catene, passaggi di proprietà).
// Non è esportato da engine/index.ts: si carica con import() quando serve, fuori dal pacchetto iniziale.
//
// Garanzia: per ogni posto (e per la Panchina del Parco) la somma dei pagamenti è uguale alla
// variazione dei soldi. Se qualcosa non si spiega con il registro, una battuta di pagamento con
// motivo "bankruptcy" (in una mossa con fallimento) o "other" chiude i conti: le prove controllano
// che "other" non compaia mai.
import type { Beat, BeatTiming, BeatType, BeatWeight, Party, PaymentReason } from '../contracts/cycle3';
import type { Message } from '../i18n';
import { findCard, gameCards } from './cards';
import { findChain } from './chains';
import { heroBuildCost } from './heroes';
import { bigMoments, type MoneyChange, type Moment } from './moments';
import { projectDividend, splitDividend } from './projects';
import { landmarkPrice, unmortgageCost, type Action } from './rules';
import type { GameContext, GameState } from './state';
import type { CardEffect, DeckId, Space } from './types';

export type { Beat };

// Durate di base per tipo, in ms (velocità normale, veloce, istantanea). "move" è per passo.
export const BEAT_MS: Record<BeatType, BeatTiming> = {
  dice: { normal: 400, fast: 200, instant: 0 },
  move: { normal: 100, fast: 50, instant: 0 },
  payment: { normal: 360, fast: 180, instant: 0 },
  buy: { normal: 550, fast: 260, instant: 0 },
  decline: { normal: 350, fast: 150, instant: 0 },
  auctionStart: { normal: 600, fast: 250, instant: 0 },
  bid: { normal: 260, fast: 120, instant: 0 },
  auctionPass: { normal: 250, fast: 100, instant: 0 },
  auctionEnd: { normal: 650, fast: 300, instant: 0 },
  build: { normal: 600, fast: 250, instant: 0 },
  sell: { normal: 450, fast: 200, instant: 0 },
  mortgage: { normal: 450, fast: 200, instant: 0 },
  unmortgage: { normal: 450, fast: 200, instant: 0 },
  card: { normal: 950, fast: 420, instant: 0 },
  jail: { normal: 800, fast: 350, instant: 0 },
  trade: { normal: 700, fast: 300, instant: 0 },
  transfer: { normal: 450, fast: 200, instant: 0 },
  project: { normal: 650, fast: 300, instant: 0 },
  chain: { normal: 800, fast: 350, instant: 0 },
  event: { normal: 900, fast: 400, instant: 0 },
  loan: { normal: 500, fast: 200, instant: 0 },
  share: { normal: 450, fast: 200, instant: 0 },
  landmark: { normal: 800, fast: 350, instant: 0 },
  goal: { normal: 1200, fast: 500, instant: 0 },
  groupComplete: { normal: 1400, fast: 600, instant: 0 },
  hotel: { normal: 1200, fast: 520, instant: 0 },
  bankrupt: { normal: 1800, fast: 800, instant: 0 },
  turn: { normal: 160, fast: 80, instant: 0 },
  gameOver: { normal: 2400, fast: 1200, instant: 0 },
};

// Importi che fanno di un pagamento un momento "grande" (stessa soglia del suono dell'affitto pesante).
export const BIG_PAYMENT = 200;
export const SMALL_PAYMENT = 50;

type Draft = Omit<Beat, 'id' | 'ms'> & { ms?: BeatTiming };

// Chi riceve i pagamenti alla banca fatti con pay(): con la Panchina del Parco finiscono nel piatto.
function sinkOf(state: GameState): Party {
  return state.rules?.parkPot ? 'pot' : 'bank';
}

function partyKey(p: Party): string {
  return typeof p === 'number' ? String(p) : p;
}

class StepWriter {
  readonly beats: Draft[] = [];
  // differenza ancora da spiegare per posto e per il piatto (dopo − prima, meno i pagamenti già scritti)
  readonly residual = new Map<string, number>();
  // soldi "in quel momento" (prima + pagamenti già scritti), per le carte che dipendono dai contanti
  readonly running: number[];
  // posizione corrente di ogni pedina, aggiornata a ogni spostamento
  readonly pos: number[];
  // pagamenti in attesa dello spostamento (stipendio passando dalla Partenza…)
  private deferred: Draft[] = [];
  private passGoSeat: number | null = null;
  // ultimo proprietario che ha incassato un affitto (per i dividendi delle quote)
  lastRentOwner: number | null = null;
  // ultima carta "muovi di N" con N negativo: la pedina va indietro
  backwardsNext = false;
  readonly sink: Party;
  readonly size: number;

  constructor(
    readonly prev: GameState,
    readonly next: GameState,
    readonly ctx: GameContext,
  ) {
    next.players.forEach((p, i) => this.residual.set(String(i), p.money - (prev.players[i]?.money ?? 0)));
    this.residual.set('pot', (next.pot ?? 0) - (prev.pot ?? 0));
    this.residual.set('bank', 0);
    this.running = prev.players.map((p) => p.money);
    this.pos = prev.players.map((p) => p.position);
    this.sink = sinkOf(next);
    this.size = ctx.board.spaces.length;
  }

  // Posto di un nome del registro. Con nomi uguali si preferisce chi è di turno, poi chi agisce.
  seat(name: unknown): number | null {
    const matches = this.next.players.filter((p) => p.name === name).map((p) => p.id);
    if (matches.length <= 1) return matches[0] ?? null;
    if (matches.includes(this.prev.current)) return this.prev.current;
    if (matches.includes(this.next.current)) return this.next.current;
    return matches[0];
  }

  push(d: Draft): void {
    this.beats.push(d);
  }

  payment(from: Party, to: Party, amount: number, reason: PaymentReason, extra: Partial<Draft> = {}, defer = false): void {
    if (!Number.isFinite(amount) || amount <= 0 || partyKey(from) === partyKey(to)) return;
    const players = [from, to].filter((p): p is number => typeof p === 'number');
    const weight: BeatWeight = amount >= BIG_PAYMENT ? 'big' : amount < SMALL_PAYMENT ? 'small' : 'normal';
    const d: Draft = { type: 'payment', weight, players, spaces: [], amount, from, to, reason, ...extra };
    this.residual.set(partyKey(from), (this.residual.get(partyKey(from)) ?? 0) + amount);
    this.residual.set(partyKey(to), (this.residual.get(partyKey(to)) ?? 0) - amount);
    if (typeof from === 'number') this.running[from] -= amount;
    if (typeof to === 'number') this.running[to] += amount;
    if (defer) this.deferred.push(d);
    else this.push(d);
  }

  // Stipendio e pagamenti della Partenza: si mostrano subito dopo il passo che li ha causati.
  passGo(seat: number): void {
    this.passGoSeat = seat;
  }

  move(seat: number, target: number, msg: Message): void {
    const from = this.pos[seat] ?? 0;
    const path: number[] = [];
    if (this.backwardsNext) {
      for (let i = from; i !== target && path.length < this.size; ) {
        i = (i - 1 + this.size) % this.size;
        path.push(i);
      }
    } else if (from === target && this.passGoSeat === seat) {
      // giro completo (carta "vai alla Partenza" stando già lì)
      for (let k = 1; k <= this.size; k++) path.push((from + k) % this.size);
    } else {
      for (let i = from; i !== target && path.length < this.size; ) {
        i = (i + 1) % this.size;
        path.push(i);
      }
    }
    const passGo = this.passGoSeat === seat || (!this.backwardsNext && path.includes(0) && target !== 0);
    const space = this.ctx.board.spaces[target]?.id;
    if (path.length) {
      this.push({ type: 'move', weight: 'normal', players: [seat], spaces: space ? [space] : [], path, passGo, ...(this.backwardsNext ? { backwards: true } : {}), msg });
    }
    this.pos[seat] = target;
    this.backwardsNext = false;
    this.passGoSeat = null;
    this.flushDeferred();
  }

  jump(seat: number, target: number, msg?: Message): void {
    const space = this.ctx.board.spaces[target]?.id;
    if (this.pos[seat] !== target) this.push({ type: 'move', weight: 'normal', players: [seat], spaces: space ? [space] : [], path: [target], jump: true, passGo: false, ...(msg ? { msg } : {}) });
    this.pos[seat] = target;
  }

  flushDeferred(): void {
    for (const d of this.deferred) this.push(d);
    this.deferred = [];
  }
}

function indexOfSpace(ctx: GameContext, id: unknown): number {
  return ctx.board.spaces.findIndex((s) => s.id === id);
}

function spaceOf(ctx: GameContext, id: unknown): Space | undefined {
  return ctx.board.spaces.find((s) => s.id === id);
}

function jailIndex(ctx: GameContext): number {
  const i = ctx.board.spaces.findIndex((s) => s.type === 'jail');
  return i < 0 ? 10 : i;
}

// Pagamenti di un effetto di carta pescata da "seat".
function cardPayments(w: StepWriter, seat: number, effect: CardEffect, cardId: string): void {
  const extra = { spaces: [] as string[], card: { id: cardId, deck: null } };
  switch (effect.kind) {
    case 'gain':
      w.payment('bank', seat, effect.amount, 'card', extra);
      break;
    case 'pay':
      w.payment(seat, w.sink, effect.amount, 'card', extra);
      break;
    case 'payEachPlayer':
      for (const o of w.next.players) if (o.id !== seat && !o.bankrupt) w.payment(seat, o.id, effect.amount, 'card', extra);
      break;
    case 'collectFromEachPlayer':
      for (const o of w.next.players) {
        if (o.id === seat || o.bankrupt) continue;
        w.payment(o.id, seat, Math.min(effect.amount, Math.max(w.running[o.id], 0)), 'card', extra);
      }
      break;
    case 'repairs': {
      let total = 0;
      for (const own of Object.values(w.next.ownership)) if (own.owner === seat) total += own.houses === 5 ? effect.perHotel : own.houses * effect.perHouse;
      w.payment(seat, w.sink, total, 'card', extra);
      break;
    }
    case 'moveBy':
      if (effect.steps < 0) w.backwardsNext = true;
      break;
    default:
      break;
  }
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

// Una riga del registro → battute.
function onLine(w: StepWriter, m: Message, winLines: Message[]): void {
  const p = m.p ?? {};
  const k = String(m.k);
  const who = w.seat(p.name);
  const me = who ?? w.prev.current;
  const ctx = w.ctx;
  const sp = (id: unknown) => (typeof id === 'string' ? [id] : []);
  switch (k) {
    case 'log.rolls': {
      const a = num(p.a);
      const b = num(p.b);
      w.push({ type: 'dice', weight: 'normal', players: [me], spaces: [], dice: [a, b], double: a === b, ...(w.next.rules?.sprintDie ? { sprint: w.next.lastSprint ?? null } : {}), msg: m });
      return;
    }
    case 'log.lands': {
      const target = indexOfSpace(ctx, p.space);
      if (target >= 0) w.move(me, target, m);
      return;
    }
    case 'log.passGo':
      w.passGo(me);
      w.payment('bank', me, num(p.amount), 'salary', { msg: m }, true);
      return;
    case 'log.marketHall':
      w.payment('bank', me, num(p.amount), 'landmark', { msg: m }, true);
      return;
    case 'log.loanInstallment':
      w.payment(me, 'bank', num(p.amount), 'loan', { msg: m }, true);
      return;
    case 'log.toJail':
      w.jump(me, jailIndex(ctx));
      w.push({ type: 'jail', weight: 'normal', players: [me], spaces: [ctx.board.spaces[jailIndex(ctx)]?.id ?? ''], jail: 'in', msg: m });
      return;
    case 'log.threeDoubles':
      w.push({ type: 'event', weight: 'small', players: [me], spaces: [], msg: m });
      return;
    case 'log.jailDouble':
      w.push({ type: 'jail', weight: 'normal', players: [me], spaces: [], jail: 'double', msg: m });
      return;
    case 'log.jailFine':
      w.push({ type: 'jail', weight: 'normal', players: [me], spaces: [], jail: 'fine', msg: m });
      w.payment(me, w.sink, num(p.amount), 'jailFine', { msg: m });
      return;
    case 'log.jailCard':
      w.push({ type: 'jail', weight: 'normal', players: [me], spaces: [], jail: 'card', msg: m });
      return;
    case 'log.rent': {
      const owner = w.seat(p.owner);
      const here = w.next.players[me] ? ctx.board.spaces[w.pos[me]]?.id : undefined;
      if (owner !== null) w.payment(me, owner, num(p.amount), 'rent', { spaces: here ? [here] : [], msg: m });
      w.lastRentOwner = owner;
      return;
    }
    case 'log.dividend':
      if (w.lastRentOwner !== null) w.payment(w.lastRentOwner, me, num(p.amount), 'dividend', { msg: m });
      return;
    case 'log.tax':
      w.payment(me, w.sink, num(p.amount), 'tax', { spaces: sp(ctx.board.spaces[w.pos[me]]?.id), msg: m });
      return;
    case 'log.pot':
      w.payment('pot', me, num(p.amount), 'pot', { spaces: sp(p.space), msg: m });
      return;
    case 'log.draws': {
      const card = findCard(gameCards(ctx), String(p.card));
      w.push({ type: 'card', weight: 'normal', players: [me], spaces: [], card: { id: String(p.card), deck: (card?.deck as DeckId) ?? null }, msg: m });
      if (card && card.effect.kind !== 'choice' && card.effect.kind !== 'getOutOfJailFree') cardPayments(w, me, card.effect, card.id);
      return;
    }
    case 'log.chooses': {
      const [id, opt] = String(p.choice ?? '').split('#');
      const card = findCard(gameCards(ctx), id);
      const option = num(opt);
      w.push({ type: 'card', weight: 'normal', players: [me], spaces: [], card: { id, deck: (card?.deck as DeckId) ?? null, option }, msg: m });
      if (card?.effect.kind === 'choice') {
        const chosen = card.effect.options[option];
        if (chosen) cardPayments(w, me, chosen.effect, card.id);
      }
      return;
    }
    case 'log.buys':
      w.push({ type: 'buy', weight: 'normal', players: [me], spaces: sp(p.space), amount: num(p.amount), msg: m });
      w.payment(me, 'bank', num(p.amount), 'purchase', { spaces: sp(p.space) });
      return;
    case 'log.declines':
      w.push({ type: 'decline', weight: 'small', players: [me], spaces: sp(ctx.board.spaces[w.pos[me]]?.id), msg: m });
      return;
    case 'log.auction':
    case 'log.secretAuction':
      w.push({ type: 'auctionStart', weight: 'normal', players: [], spaces: sp(p.space), secret: k === 'log.secretAuction', msg: m });
      return;
    case 'log.bids':
      w.push({ type: 'bid', weight: 'small', players: [me], spaces: [], amount: num(p.amount), msg: m });
      return;
    case 'log.secretBidSubmitted':
      // l'importo resta segreto: nessun numero nella battuta
      w.push({ type: 'bid', weight: 'small', players: [me], spaces: [], msg: m });
      return;
    case 'log.passes':
      w.push({ type: 'auctionPass', weight: 'small', players: [me], spaces: [], msg: m });
      return;
    case 'log.auctionWon':
      w.push({ type: 'auctionEnd', weight: 'normal', players: [me], spaces: sp(p.space), amount: num(p.amount), msg: m });
      w.payment(me, 'bank', num(p.amount), 'auction', { spaces: sp(p.space) });
      return;
    case 'log.noBids':
    case 'log.nobodyCanBid':
      w.push({ type: 'auctionEnd', weight: 'small', players: [], spaces: sp(p.space), msg: m });
      return;
    case 'log.proposes': {
      const to = w.seat(p.to);
      w.push({ type: 'trade', weight: 'normal', players: to === null ? [me] : [me, to], spaces: [], trade: 'proposed', msg: m });
      return;
    }
    case 'log.counters':
      w.push({ type: 'trade', weight: 'normal', players: [me], spaces: [], trade: 'countered', msg: m });
      return;
    case 'log.rejects':
      w.push({ type: 'trade', weight: 'small', players: [me], spaces: [], trade: 'rejected', msg: m });
      return;
    case 'log.accepts': {
      const t = w.prev.trade;
      w.push({ type: 'trade', weight: 'normal', players: t ? [t.from, t.to] : [me], spaces: t ? [...t.give.spaces, ...t.get.spaces] : [], trade: 'accepted', msg: m });
      if (t) {
        w.payment(t.from, t.to, t.give.money, 'trade');
        w.payment(t.to, t.from, t.get.money, 'trade');
        transfers(w, [...t.give.spaces, ...t.get.spaces]);
      }
      return;
    }
    case 'log.interest':
    case 'log.keepsMortgaged':
      w.payment(me, w.sink, num(p.amount), 'interest', { spaces: sp(p.space), msg: m });
      return;
    case 'log.interestReceived':
      w.payment(me, w.sink, num(p.amount), 'interest', { msg: m });
      return;
    case 'log.redeemsReceived':
      w.push({ type: 'unmortgage', weight: 'small', players: [me], spaces: sp(p.space), msg: m });
      w.payment(me, w.sink, num(p.amount), 'unmortgage', { spaces: sp(p.space) });
      return;
    case 'log.builds': {
      const space = spaceOf(ctx, p.space);
      const houses = w.next.ownership[String(p.space)]?.houses ?? 0;
      w.push({ type: 'build', weight: 'normal', players: [me], spaces: sp(p.space), houses, msg: m });
      if (space?.type === 'property') w.payment(me, 'bank', heroBuildCost(w.next, me, space.housePrice), 'build', { spaces: sp(p.space) });
      return;
    }
    case 'log.buildCard':
      w.push({ type: 'event', weight: 'small', players: [me], spaces: [], msg: m });
      return;
    case 'log.sellsHouse': {
      const space = spaceOf(ctx, p.space);
      w.push({ type: 'sell', weight: 'small', players: [me], spaces: sp(p.space), houses: w.next.ownership[String(p.space)]?.houses ?? 0, msg: m });
      if (space?.type === 'property') w.payment('bank', me, space.housePrice / 2, 'sell', { spaces: sp(p.space) });
      return;
    }
    case 'log.mortgages': {
      const space = spaceOf(ctx, p.space);
      w.push({ type: 'mortgage', weight: 'small', players: [me], spaces: sp(p.space), msg: m });
      if (space && 'mortgage' in space) w.payment('bank', me, space.mortgage, 'mortgage', { spaces: sp(p.space) });
      return;
    }
    case 'log.unmortgages': {
      const space = spaceOf(ctx, p.space);
      w.push({ type: 'unmortgage', weight: 'small', players: [me], spaces: sp(p.space), msg: m });
      if (space && 'mortgage' in space) w.payment(me, 'bank', unmortgageCost(space.mortgage), 'unmortgage', { spaces: sp(p.space) });
      return;
    }
    case 'log.buysShare':
      w.push({ type: 'share', weight: 'small', players: [me], spaces: [], amount: num(p.amount), msg: m });
      w.payment(me, 'bank', num(p.amount), 'share');
      return;
    case 'log.sellsShare':
      w.push({ type: 'share', weight: 'small', players: [me], spaces: [], amount: num(p.amount), msg: m });
      w.payment('bank', me, num(p.amount), 'share');
      return;
    case 'log.buildsLandmark':
      w.push({ type: 'landmark', weight: 'big', players: [me], spaces: [], msg: m });
      w.payment(me, 'bank', landmarkPrice(ctx, String(p.group)), 'landmark');
      return;
    case 'log.sellsLandmark':
      w.push({ type: 'landmark', weight: 'small', players: [me], spaces: [], msg: m });
      w.payment('bank', me, landmarkPrice(ctx, String(p.group)) / 2, 'landmark');
      return;
    case 'log.takeLoan':
      w.push({ type: 'loan', weight: 'normal', players: [me], spaces: [], amount: num(p.amount), msg: m });
      w.payment('bank', me, num(p.amount), 'loan');
      return;
    case 'log.repayLoan':
      w.push({ type: 'loan', weight: 'small', players: [me], spaces: [], amount: num(p.amount), msg: m });
      w.payment(me, 'bank', num(p.amount), 'loan');
      return;
    case 'log.turn':
      w.push({ type: 'turn', weight: 'small', players: [me], spaces: [], msg: m });
      return;
    case 'log.bankerTip':
      w.payment('bank', me, num(p.amount), 'banker', { msg: m });
      return;
    case 'log.wealthTax':
      w.payment(me, w.sink, num(p.amount), 'wealthTax', { msg: m });
      return;
    case 'log.eventGain':
      w.payment('bank', me, num(p.amount), 'event', { spaces: sp(p.space), msg: m });
      return;
    case 'log.eventPay':
      w.payment(me, w.sink, num(p.amount), 'event', { spaces: sp(p.space), msg: m });
      return;
    case 'log.bankrupt':
      w.push({ type: 'bankrupt', weight: 'big', players: [me], spaces: [], msg: m });
      return;
    case 'log.wins':
    case 'log.teamWins':
    case 'log.timeUp':
    case 'log.teamTimeUp':
    case 'log.goalWorth':
    case 'log.goalGroups':
    case 'log.goalSide':
      winLines.push(m);
      return;
    case 'log.start':
    case 'log.quickStart':
      return;
    default:
      if (k.startsWith('log.secretGoal.')) {
        w.push({ type: 'goal', weight: 'big', players: [me], spaces: [], amount: num(p.amount), msg: m });
        w.payment('bank', me, num(p.amount), 'goal');
        return;
      }
      // eventi di quartiere, Ruota del Mercato, Dado Sprint, banchiere nuovo, aste dopo un fallimento…
      w.push({ type: 'event', weight: k.startsWith('log.event.') || k.startsWith('log.market.') ? 'normal' : 'small', players: who === null ? [] : [who], spaces: sp(p.space), msg: m });
  }
}

// Passaggi di proprietà fuori da acquisto e asta (scambi, fallimenti).
const transferred = new WeakMap<StepWriter, Set<string>>();
function transfers(w: StepWriter, ids: Iterable<string>): void {
  const seen = transferred.get(w) ?? new Set<string>();
  transferred.set(w, seen);
  for (const id of ids) {
    if (seen.has(id)) continue;
    const before = w.prev.ownership[id]?.owner ?? null;
    const after = w.next.ownership[id]?.owner ?? null;
    if (before === after) continue;
    seen.add(id);
    w.push({ type: 'transfer', weight: 'small', players: [after, before].filter((x): x is number => x !== null), spaces: [id], owner: { from: before, to: after } });
  }
}

// Progetti: contributi, fasi completate e dividendi a inizio giro (non hanno righe nel registro).
function projectBeats(w: StepWriter): void {
  const { prev, next } = w;
  if (!next.projects) return;
  for (const [id, p] of Object.entries(next.projects)) {
    const before = prev.projects?.[id];
    for (const [seat, v] of Object.entries(p.contributors)) {
      const d = v - (before?.contributors[Number(seat)] ?? 0);
      if (d <= 0) continue;
      w.push({ type: 'project', weight: 'normal', players: [Number(seat)], spaces: [], amount: d, project: { id, stage: p.stage, kind: 'contribute' } });
      w.payment(Number(seat), 'bank', d, 'project');
    }
    if (before && p.stage > before.stage) {
      const funders = Object.entries(p.contributors).filter(([, v]) => v > 0).map(([s]) => Number(s));
      w.push({ type: 'project', weight: 'big', players: funders, spaces: [], project: { id, stage: p.stage, kind: 'phase' } });
    }
  }
}

function dividendBeats(w: StepWriter): void {
  const { prev, next } = w;
  if (!next.projects || !next.rules?.projects || next.round <= prev.round) return;
  for (const p of Object.values(next.projects)) {
    const split = splitDividend(next, p, projectDividend(p));
    const paid = Object.entries(split).filter(([, v]) => v > 0);
    if (!paid.length) continue;
    w.push({ type: 'project', weight: 'small', players: paid.map(([s]) => Number(s)), spaces: [], amount: paid.reduce((a, [, v]) => a + v, 0), project: { id: p.id, stage: p.stage, kind: 'dividend' } });
    for (const [seat, v] of paid) w.payment('bank', Number(seat), v, 'project');
  }
}

// Catene: offerte nuove, scelte (anche quella di ripiego a fine turno) e conseguenze arrivate.
function chainBeats(w: StepWriter, phase: 'choices' | 'consequences'): void {
  const { prev, next } = w;
  const c = next.chains;
  if (!c) return;
  const pc = prev.chains;
  if (phase === 'choices') {
    for (const pend of c.pending) {
      if (pc?.pending.some((x) => x.chainId === pend.chainId && x.player === pend.player)) continue;
      w.push({ type: 'chain', weight: 'normal', players: [pend.player], spaces: [], chain: { id: pend.chainId, kind: 'offered' } });
    }
    const older = [...(pc?.scheduled ?? [])];
    for (const s of c.scheduled) {
      const i = older.findIndex((x) => x.chainId === s.chainId && x.player === s.player && x.dueRound === s.dueRound && x.option === s.option);
      if (i >= 0) {
        older.splice(i, 1);
        continue;
      }
      chosen(w, s.chainId, s.option, s.player, s.dueRound);
    }
    // scelte già scadute nello stesso passo (ritardo zero o conseguenza risolta subito): si trovano nei risolti
    return;
  }
  const newResolved = Math.max(0, (c.total ?? 0) - (pc?.total ?? 0));
  const fresh = newResolved ? c.resolved.slice(-newResolved) : [];
  for (const r of fresh) {
    const wasScheduled = pc?.scheduled.some((x) => x.chainId === r.chainId && x.player === r.player && x.option === r.option);
    if (!wasScheduled && !c.scheduled.some((x) => x.chainId === r.chainId && x.player === r.player)) {
      // scelta fatta e risolta nella stessa mossa: prima la scelta
      if (!w.beats.some((b) => b.type === 'chain' && b.chain?.id === r.chainId && b.chain.kind === 'chosen' && b.players[0] === r.player)) chosen(w, r.chainId, r.option, r.player, r.round);
    }
    w.push({ type: 'chain', weight: r.amount ? 'normal' : 'small', players: [r.player], spaces: [], amount: Math.abs(r.amount) || undefined, chain: { id: r.chainId, kind: 'consequence', option: r.option, outcome: r.outcome } });
    if (r.amount > 0) w.payment('bank', r.player, r.amount, 'chain');
    else if (r.amount < 0) w.payment(r.player, 'bank', -r.amount, 'chain');
  }
}

function chosen(w: StepWriter, chainId: string, option: 'a' | 'b', player: number, dueRound: number): void {
  const opt = findChain(chainId)?.options.find((o) => o.id === option);
  w.push({ type: 'chain', weight: 'normal', players: [player], spaces: [], chain: { id: chainId, kind: 'chosen', option, dueRound } });
  if (!opt) return;
  if (opt.now > 0) w.payment('bank', player, opt.now, 'chain');
  else if (opt.now < 0) w.payment(player, 'bank', -opt.now, 'chain');
}

// Quello che il registro non spiega: si chiude con un pagamento esplicito, così i conti tornano sempre.
function reconcile(w: StepWriter): void {
  const bankrupt = w.next.players.some((p) => p.bankrupt && !w.prev.players[p.id]?.bankrupt);
  const reason: PaymentReason = bankrupt ? 'bankruptcy' : 'other';
  for (const [key, left] of w.residual) {
    if (key === 'bank' || !left) continue;
    const party: Party = key === 'pot' ? 'pot' : Number(key);
    if (left > 0) w.payment('bank', party, left, reason);
    else w.payment(party, 'bank', -left, reason);
  }
}

// Durata consigliata di una battuta (la mossa dipende dal numero di passi).
function timing(d: Draft): BeatTiming {
  const base = BEAT_MS[d.type];
  if (d.type === 'move') {
    if (d.jump) return { normal: 600, fast: 300, instant: 0 };
    const n = d.path?.length ?? 1;
    // i passi accelerano sui percorsi lunghi: al massimo 1 s a velocità normale
    const per = n > 7 ? Math.max(55, Math.round(base.normal * (7 / n))) : base.normal;
    return { normal: Math.min(per * n, 1000), fast: Math.min(Math.round((per * n) / 2), 500), instant: 0 };
  }
  const k = d.weight === 'big' ? 1.19 : d.weight === 'small' ? 0.62 : 1;
  return { normal: Math.round(base.normal * k), fast: Math.round(base.fast * k), instant: base.instant };
}

// Righe nuove del registro (le partite vecchie hanno righe di testo: si saltano).
function freshMessages(prev: GameState, next: GameState): Message[] {
  const n = Math.min(Math.max((next.eventCount ?? 0) - (prev.eventCount ?? 0), 0), next.log.length);
  return (n ? next.log.slice(-n) : []).filter((l): l is Message => typeof l === 'object' && !!l && typeof l.k === 'string');
}

export interface StepOptions {
  // numero della mossa nel registro (1 = dopo la prima azione): partita (session.actions.length),
  // replay (indice dello stato) e online (n del messaggio "state") usano lo stesso numero, quindi
  // le battute hanno gli stessi id. Assente: un'impronta dello stato dopo la mossa.
  step?: number;
}

// Impronta corta (FNV-1a) di ciò che distingue lo stato dopo la mossa.
function stepStamp(next: GameState, beats: readonly Draft[]): string {
  const text = JSON.stringify([next.eventCount ?? 0, next.round, next.current, next.phase, next.players.map((p) => p.money), beats.map((b) => [b.type, b.players, b.amount ?? 0])]);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `e${next.eventCount ?? 0}-${h.toString(36)}`;
}

// Il copione della mossa. "action" null = mossa sconosciuta (chi guarda online riceve solo gli stati).
export function describeStep(prev: GameState, next: GameState, action: Action | null, ctx: GameContext, opts: StepOptions = {}): Beat[] {
  void action; // l'azione non serve: tutto si ricava dagli stati, così partita, replay e online coincidono
  const w = new StepWriter(prev, next, ctx);
  const winLines: Message[] = [];
  for (const m of freshMessages(prev, next)) onLine(w, m, winLines);
  w.flushDeferred();
  projectBeats(w);
  chainBeats(w, 'choices');
  // passaggi di proprietà non ancora raccontati (fallimenti, aste in coda…)
  const told = new Set(w.beats.filter((b) => b.type === 'buy' || b.type === 'auctionEnd').flatMap((b) => b.spaces));
  const changed = new Set([...Object.keys(prev.ownership), ...Object.keys(next.ownership)]);
  transfers(w, [...changed].filter((id) => !told.has(id)));
  chainBeats(w, 'consequences');
  dividendBeats(w);
  reconcile(w);
  // momenti forti: quartiere completato e palazzo (il fallimento ha già la sua battuta)
  const bankruptTold = new Set(w.beats.filter((b) => b.type === 'bankrupt').map((b) => b.players[0]));
  for (const mo of bigMoments(prev, next, ctx)) {
    if (mo.msg.k === 'moment.bankrupt') {
      if (!bankruptTold.has(mo.seat)) w.push({ type: 'bankrupt', weight: 'big', players: [mo.seat], spaces: [], msg: mo.msg });
      continue;
    }
    const type: BeatType = mo.msg.k === 'moment.hotel' ? 'hotel' : 'groupComplete';
    const space = mo.msg.p?.space;
    w.push({ type, weight: 'big', players: [mo.seat], spaces: typeof space === 'string' ? [space] : [], msg: mo.msg });
  }
  if (next.phase === 'gameOver' && prev.phase !== 'gameOver') {
    const msg = winLines[winLines.length - 1];
    w.push({ type: 'gameOver', weight: 'big', players: next.winner === null ? [] : [next.winner], spaces: [], winner: next.winner, ...(next.winReason ? { winReason: next.winReason } : {}), ...(msg ? { msg } : {}) });
  }
  const step = opts.step !== undefined && Number.isInteger(opts.step) ? String(opts.step) : stepStamp(next, w.beats);
  return w.beats.map((d, i) => ({ ...d, id: `${step}:${i}`, ms: d.ms ?? timing(d) }));
}

// Variazione dei soldi per posto dalle battute: uguale a moneyChanges(prev, next).
export function beatsMoney(beats: readonly Beat[], players: number): MoneyChange[] {
  const delta = new Array<number>(players).fill(0);
  for (const b of beats) {
    if (b.type !== 'payment' || !b.amount) continue;
    if (typeof b.from === 'number') delta[b.from] -= b.amount;
    if (typeof b.to === 'number') delta[b.to] += b.amount;
  }
  return delta.flatMap((d, seat) => (d ? [{ seat, delta: d }] : []));
}

// Momenti forti dalle battute: stessi valori (e stesso ordine) di bigMoments(prev, next, ctx).
export function beatsMoments(beats: readonly Beat[]): Moment[] {
  const pick = (type: BeatType, key: string, icon: string): Moment[] =>
    beats.filter((b) => b.type === type && b.msg?.k === key).map((b) => ({ icon, seat: b.players[0], msg: { k: key as Message['k'], p: b.msg!.p } }));
  const bankrupt = beats
    .filter((b) => b.type === 'bankrupt')
    .map((b) => ({ icon: '💥', seat: b.players[0], msg: { k: 'moment.bankrupt' as Message['k'], p: { name: String(b.msg?.p?.name ?? '') } } }))
    .sort((a, b) => a.seat - b.seat);
  return [...pick('groupComplete', 'moment.group', '🏘️'), ...pick('hotel', 'moment.hotel', '🏢'), ...bankrupt];
}

// Scarta le battute già mostrate: stessa mossa ricevuta due volte online, stato rimandato,
// ridisegno dopo una ricarica. Dopo "Annulla" chiamare rewind(numero della mossa a cui si torna):
// le mosse annullate, se rigiocate, si mostrano di nuovo.
export class BeatDeduper {
  private seen = new Set<string>();

  fresh(beats: readonly Beat[]): Beat[] {
    const out = beats.filter((b) => !this.seen.has(b.id));
    for (const b of out) this.seen.add(b.id);
    // memoria corta: bastano gli ultimi passi
    if (this.seen.size > 2000) this.seen = new Set([...this.seen].slice(-1000));
    return out;
  }

  // Dimentica le battute delle mosse dopo "step" (id numerici) e quelle senza numero di mossa.
  rewind(step: number): void {
    for (const id of [...this.seen]) {
      const n = Number(id.split(':')[0]);
      if (!Number.isFinite(n) || n > step) this.seen.delete(id);
    }
  }

  reset(): void {
    this.seen.clear();
  }
}
