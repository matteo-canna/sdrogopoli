// Giocatore controllato dal computer: sceglie sempre un'azione valida in base allo stato.
// Il livello (facile, normale, difficile) e il carattere (costruttore, collezionista…) cambiano
// alcune manopole: riserva di soldi, voglia di comprare e costruire, offerte e scambi.
import { actingPlayer, canTakeLoan, computeRent, groupHasBuildings, interestOn, landmarkPrice, minRaise, ownsWholeGroup, sameTeam, sharePrice, sharesOf, targetSpace, tradeCompletions, unmortgageCost, HOTEL, MAX_COUNTERS, MIN_BID, type Action } from './rules';
import { heroBuildCost, heroBuyPrice, heroJailFine } from './heroes';
import type { BotLevel, BotProfile, BotStyle, GameContext, GameState, Player, TradeSide } from './state';
import { SHARES_PER_GROUP, THEATRE_MIN_RENT, type LandmarkId } from './state';
import type { PropertySpace, Space } from './types';
import { cardValue, findCard } from './cards';

// Soldi che il computer normale cerca di tenere da parte per pagare affitti e tasse.
const RESERVE = 150;
const BUILD_RESERVE = 150;

export const BOT_LEVELS: { id: BotLevel; label: string }[] = [
  { id: 'facile', label: 'Facile' },
  { id: 'normale', label: 'Normale' },
  { id: 'difficile', label: 'Difficile' },
];

export const BOT_STYLES: { id: BotStyle; label: string; text: string }[] = [
  { id: 'equilibrato', label: 'Equilibrato', text: 'gioca senza manie' },
  { id: 'costruttore', label: 'Costruttore', text: 'punta tutto sulle case' },
  { id: 'collezionista', label: 'Collezionista', text: 'compra tutto quello che trova' },
  { id: 'prudente', label: 'Prudente', text: 'tiene i soldi da parte' },
  { id: 'mercante', label: 'Mercante', text: 'paga bene per gli scambi e li accetta volentieri' },
];

export const DEFAULT_BOT: BotProfile = { level: 'normale', style: 'equilibrato' };

interface Knobs {
  reserve: number;
  buildReserve: number;
  // probabilità di una scelta sbagliata (comprare, costruire)
  mistakes: number;
  // quanto offre all'asta, in proporzione al prezzo
  auction: { base: number; completes: number; blocks: number };
  // quanto deve guadagnare per accettare uno scambio
  acceptMargin: number;
  // quanto offre per la via che gli manca (volte il prezzo)
  offerMult: number;
  proposeTrades: boolean;
  // tiene una riserva pari agli affitti più alti degli avversari
  dangerAware: boolean;
  // ipoteca le vie sparse per costruire sul quartiere completo
  mortgageToBuild: boolean;
  // compra solo vie che servono a completare un quartiere (e poche fermate)
  buyOnlyUseful: boolean;
  // valore in più per fermate e servizi
  stationBonus: number;
  payJail: boolean;
  // risponde alle offerte troppo basse con una controproposta
  counters: boolean;
}

export function botKnobs(profile: BotProfile = DEFAULT_BOT): Knobs {
  const k: Knobs = {
    reserve: RESERVE,
    buildReserve: BUILD_RESERVE,
    mistakes: 0,
    auction: { base: 0.9, completes: 1.6, blocks: 1.2 },
    acceptMargin: 1.15,
    offerMult: 2.5,
    proposeTrades: true,
    dangerAware: false,
    mortgageToBuild: false,
    buyOnlyUseful: false,
    stationBonus: 0,
    payJail: true,
    counters: true,
  };
  if (profile.level === 'facile') {
    Object.assign(k, {
      reserve: 60,
      buildReserve: 60,
      mistakes: 0.35,
      auction: { base: 0.7, completes: 1, blocks: 0.7 },
      acceptMargin: 0.85,
      proposeTrades: false,
      payJail: false,
      counters: false,
    });
  } else if (profile.level === 'difficile') {
    Object.assign(k, {
      auction: { base: 1.05, completes: 1.9, blocks: 1.5 },
      acceptMargin: 1.3,
      offerMult: 2.8,
      dangerAware: true,
      mortgageToBuild: true,
    });
  }
  switch (profile.style) {
    case 'costruttore':
      // poche fermate e servizi, ogni soldo nelle case
      k.buildReserve = Math.round(k.buildReserve * 0.3);
      k.buyOnlyUseful = true;
      k.mortgageToBuild = true;
      break;
    case 'collezionista':
      k.reserve = Math.round(k.reserve * 0.4);
      k.stationBonus = 0.5;
      k.auction = { ...k.auction, base: k.auction.base + 0.3 };
      break;
    case 'prudente':
      k.reserve *= 2;
      k.buildReserve = Math.round(k.buildReserve * 1.5);
      k.payJail = false;
      k.acceptMargin += 0.25;
      k.auction = { ...k.auction, base: k.auction.base - 0.15 };
      break;
    case 'mercante':
      k.proposeTrades = true;
      k.offerMult = Math.max(k.offerMult, 2.8);
      k.acceptMargin = Math.max(1, k.acceptMargin - 0.1);
      break;
  }
  return k;
}

function knobsOf(p: Player): Knobs {
  return botKnobs(p.bot);
}

// Numero tra 0 e 1 che dipende solo dallo stato: lo stesso stato dà sempre la stessa scelta.
function chance(state: GameState, salt: number): number {
  let h = ((state.seed ?? 0) ^ Math.imul(state.eventCount ?? 0, 2654435761) ^ Math.imul(state.current + 1, 40503) ^ Math.imul(salt, 97)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 2246822507) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 3266489909) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}

function spaceOf(ctx: GameContext, id: string): Space {
  return ctx.board.spaces.find((s) => s.id === id)!;
}

function myHoldings(state: GameState, ctx: GameContext) {
  return Object.entries(state.ownership)
    .filter(([, o]) => o.owner === state.current)
    .map(([id, own]) => ({ id, own, space: spaceOf(ctx, id) }));
}

// Riserva da tenere: per il difficile cresce con gli affitti più cari degli avversari.
function reserveFor(state: GameState, ctx: GameContext, k: Knobs): number {
  if (!k.dangerAware) return k.reserve;
  let threat = 0;
  for (const [id, own] of Object.entries(state.ownership)) {
    if (own.owner === state.current || state.players[own.owner].bankrupt) continue;
    threat = Math.max(threat, computeRent(state, ctx, id, 7));
  }
  return Math.max(k.reserve, Math.round(threat * 0.6));
}

// Quanto vale per il computer una casella libera: completare un quartiere conta molto.
function wantsToBuy(state: GameState, ctx: GameContext, space: Space, k: Knobs): boolean {
  if (!('price' in space)) return false;
  const price = heroBuyPrice(state, state.current, space.price);
  const money = state.players[state.current].money;
  if (money < price) return false;
  // il facile ogni tanto lascia perdere una buona occasione
  if (k.mistakes && chance(state, 1) < k.mistakes) return false;
  let reserve = reserveFor(state, ctx, k);
  // a inizio partita il difficile compra quasi tutto: le vie libere finiscono presto
  if (k.dangerAware && Object.keys(state.ownership).length < 14) reserve = Math.min(reserve, k.reserve / 2);
  if (space.type === 'property') {
    const group = ctx.board.spaces.filter((s): s is PropertySpace => s.type === 'property' && s.group === space.group);
    const ownedByMe = group.filter((g) => state.ownership[g.id]?.owner === state.current).length;
    const ownedByOthers = group.filter((g) => state.ownership[g.id] && state.ownership[g.id].owner !== state.current).length;
    // completa il quartiere: compra anche intaccando la riserva
    if (ownedByMe === group.length - 1) return true;
    // blocca un avversario che sta per completarlo
    if (ownedByOthers === group.length - 1) return money - price >= reserve / 2;
  } else if (k.buyOnlyUseful) {
    return money - price >= reserve * 2;
  } else if (k.stationBonus) {
    return money - price >= reserve / (1 + k.stationBonus);
  }
  return money - price >= reserve;
}

// Cerca di coprire un debito: prima vende case, poi ipoteca ciò che rende meno.
// Serve anche al pulsante "Copri il debito automaticamente" delle persone.
export function raiseMoney(state: GameState, ctx: GameContext): Action | null {
  // prima le quote e gli edifici speciali, poi le case e le ipoteche
  const share = Object.entries(state.shares ?? {}).find(([, h]) => h.includes(state.current));
  if (share) return { type: 'sellShare', group: share[0] };
  const lm = Object.entries(state.landmarks ?? {}).find(([, l]) => l.owner === state.current);
  if (lm) return { type: 'sellLandmark', group: lm[0] };
  const holdings = myHoldings(state, ctx);
  const withHouses = holdings
    .filter((h) => h.space.type === 'property' && h.own.houses > 0)
    .sort((a, b) => b.own.houses - a.own.houses);
  for (const h of withHouses) {
    const space = h.space as PropertySpace;
    const groupMax = Math.max(
      ...ctx.board.spaces
        .filter((s): s is PropertySpace => s.type === 'property' && s.group === space.group)
        .map((s) => state.ownership[s.id]?.houses ?? 0),
    );
    if (h.own.houses === groupMax) return { type: 'sell', spaceId: h.id };
  }
  const mortgageable = mortgageCandidates(state, ctx);
  return mortgageable.length ? { type: 'mortgage', spaceId: mortgageable[0].id } : null;
}

// Caselle che si possono ipotecare, prima quelle che non fanno parte di un quartiere completo.
function mortgageCandidates(state: GameState, ctx: GameContext) {
  return myHoldings(state, ctx)
    .filter((h) => !h.own.mortgaged && 'mortgage' in h.space)
    .filter((h) => {
      if (h.space.type !== 'property') return true;
      return !groupHasBuildings(state, ctx, h.space.group);
    })
    .sort((a, b) => score(a) - score(b));

  function score(h: { space: Space }): number {
    const complete = h.space.type === 'property' && ownsWholeGroup(state, ctx, state.current, h.space.group);
    return (complete ? 10000 : 0) + ('price' in h.space ? h.space.price : 0);
  }
}

// Vie su cui si può costruire adesso (quartiere completo, nessuna ipoteca, costruzione uniforme).
function buildable(state: GameState, ctx: GameContext) {
  return myHoldings(state, ctx)
    .filter((h): h is { id: string; own: typeof h.own; space: PropertySpace } => h.space.type === 'property')
    .filter((h) => ownsWholeGroup(state, ctx, state.current, h.space.group))
    .filter((h) => h.own.houses < HOTEL)
    .filter((h) => {
      const owns = groupOf(ctx, h.space.group).map((g) => state.ownership[g.id]);
      return owns.every((o) => !o.mortgaged) && h.own.houses <= Math.min(...owns.map((o) => o.houses));
    });
}

// Costruisce in modo uniforme sul quartiere più redditizio che può permettersi.
function tryBuild(state: GameState, ctx: GameContext, k: Knobs): Action | null {
  const money = state.players[state.current].money;
  const reserve = Math.max(k.buildReserve, k.dangerAware ? reserveFor(state, ctx, k) / 2 : 0);
  const candidates = buildable(state, ctx)
    .filter((h) => money - heroBuildCost(state, state.current, h.space.housePrice) >= reserve)
    .sort((a, b) => b.space.rent[a.own.houses + 1] - a.space.rent[a.own.houses] - (a.space.rent[b.own.houses + 1] - b.space.rent[b.own.houses]));
  if (!candidates.length) return null;
  // il facile non sceglie la via migliore, e a volte non costruisce affatto
  if (k.mistakes) {
    if (chance(state, 2) < k.mistakes) return null;
    return { type: 'build', spaceId: candidates[Math.floor(chance(state, 3) * candidates.length)].id };
  }
  return { type: 'build', spaceId: candidates[0].id };
}

// Edificio speciale: quando il quartiere ha già almeno 3 case per via (o quando le case sono
// finite), se i soldi bastano. Fontana dove gli affitti sono alti, teatro dove sono bassi,
// mercato coperto in mezzo.
function tryLandmark(state: GameState, ctx: GameContext, k: Knobs): Action | null {
  if (!state.rules?.landmarks) return null;
  const money = state.players[state.current].money;
  for (const g of ctx.board.groups) {
    if (state.landmarks?.[g.id] || !ownsWholeGroup(state, ctx, state.current, g.id)) continue;
    const streets = groupOf(ctx, g.id);
    const owns = streets.map((sp) => state.ownership[sp.id]);
    if (owns.some((o) => o.mortgaged) || owns.some((o) => o.houses < 3)) continue;
    if (money - landmarkPrice(ctx, g.id) < Math.max(k.buildReserve, reserveFor(state, ctx, k) / 2)) continue;
    if (k.mistakes && chance(state, 5) < k.mistakes) return null;
    const rent = streets.reduce((a, sp) => a + computeRent(state, ctx, sp.id, 7), 0) / streets.length;
    const landmark: LandmarkId = rent >= 240 ? 'fontana' : rent < THEATRE_MIN_RENT * 1.5 ? 'teatro' : 'mercato';
    return { type: 'buildLandmark', group: g.id, landmark };
  }
  return null;
}

// Quota di quartiere: dove gli avversari incassano di più, se avanzano soldi (il doppio della
// riserva) e se non ne ha già due di quel quartiere.
function tryBuyShare(state: GameState, ctx: GameContext, k: Knobs): Action | null {
  if (!state.rules?.shares) return null;
  const me = state.current;
  const money = state.players[me].money;
  let best: { group: string; value: number } | null = null;
  for (const g of ctx.board.groups) {
    const holders = sharesOf(state, g.id);
    if (holders.length >= SHARES_PER_GROUP || holders.filter((h) => h === me).length >= 2) continue;
    if (money - sharePrice(ctx, g.id) < reserveFor(state, ctx, k) * 2) continue;
    // affitto che gli altri incassano nel quartiere: lì le quote rendono
    let value = 0;
    for (const sp of groupOf(ctx, g.id)) {
      const own = state.ownership[sp.id];
      if (!own || own.owner === me || sameTeam(state, me, own.owner)) continue;
      value += computeRent(state, ctx, sp.id, 7);
    }
    if (value / sharePrice(ctx, g.id) < 0.5) continue;
    if (!best || value > best.value) best = { group: g.id, value };
  }
  return best ? { type: 'buyShare', group: best.group } : null;
}

// Ipoteca una via sparsa per avere i soldi di una casa sul quartiere completo (fino a 3 case).
function tryMortgageToBuild(state: GameState, ctx: GameContext, k: Knobs): Action | null {
  if (!k.mortgageToBuild) return null;
  const money = state.players[state.current].money;
  const target = buildable(state, ctx).filter((h) => h.own.houses < 3).sort((a, b) => b.space.rent[3] - a.space.rent[3])[0];
  const buildCost = target ? heroBuildCost(state, state.current, target.space.housePrice) : 0;
  if (!target || money - buildCost >= k.buildReserve) return null;
  const lone = mortgageCandidates(state, ctx).filter((h) => h.space.type !== 'property' || !ownsWholeGroup(state, ctx, state.current, h.space.group));
  const pick = lone.find((h) => 'mortgage' in h.space && money + h.space.mortgage - buildCost >= k.buildReserve);
  return pick ? { type: 'mortgage', spaceId: pick.id } : null;
}

function tryUnmortgage(state: GameState, ctx: GameContext, k: Knobs): Action | null {
  const money = state.players[state.current].money;
  // chi ipoteca per costruire riscatta solo quando è davvero ricco (altrimenti ipoteca e riscatta di continuo)
  const keep = k.mortgageToBuild ? Math.max(k.buildReserve, BUILD_RESERVE) * 4 : k.buildReserve * 2;
  const h = myHoldings(state, ctx).find((x) => x.own.mortgaged && 'mortgage' in x.space && money - unmortgageCost(x.space.mortgage) >= keep);
  return h ? { type: 'unmortgage', spaceId: h.id } : null;
}

// Prestito bancario per evitare bancarotta o la svendita di case/quartieri completi.
function tryLoanForDebt(state: GameState): Action | null {
  if (!state.rules?.loans) return null;
  const me = state.players[state.current];
  if (me.money >= 0) return null;
  const need = -me.money;
  if (need <= 200 && canTakeLoan(state, me.id, 200)) return { type: 'takeLoan', amount: 200 };
  if (canTakeLoan(state, me.id, 400)) return { type: 'takeLoan', amount: 400 };
  if (canTakeLoan(state, me.id, 200)) return { type: 'takeLoan', amount: 200 };
  return null;
}

// Rimborsa il prestito bancario quando la cassa supera comodamente la riserva.
function tryRepayLoan(state: GameState, ctx: GameContext, k: Knobs): Action | null {
  const me = state.players[state.current];
  const debt = me.loan ?? 0;
  if (debt <= 0) return null;
  const keep = Math.max(reserveFor(state, ctx, k) * 1.5, 250);
  const surplus = Math.floor(me.money - keep);
  if (surplus <= 0) return null;
  if (surplus >= debt) return { type: 'repayLoan', amount: debt };
  if (surplus >= 100) return { type: 'repayLoan', amount: Math.floor(surplus / 50) * 50 };
  return null;
}

// ---------- aste e scambi ----------

function groupOf(ctx: GameContext, group: string): PropertySpace[] {
  return ctx.board.spaces.filter((s): s is PropertySpace => s.type === 'property' && s.group === group);
}

// Vero se, ottenendo "spaceId", il giocatore completerebbe il quartiere.
function wouldComplete(state: GameState, ctx: GameContext, playerId: number, spaceId: string): boolean {
  const space = spaceOf(ctx, spaceId);
  if (space.type !== 'property') return false;
  return groupOf(ctx, space.group).every((g) => g.id === spaceId || state.ownership[g.id]?.owner === playerId);
}

// Quanto vale una casella per un giocatore che la riceve.
function valueFor(state: GameState, ctx: GameContext, playerId: number, spaceId: string, k: Knobs): number {
  const space = spaceOf(ctx, spaceId);
  if (!('price' in space)) return 0;
  const base = state.ownership[spaceId]?.mortgaged ? space.price - space.mortgage : space.price;
  if (wouldComplete(state, ctx, playerId, spaceId)) return base * 2.5;
  if (space.type === 'station') {
    const owned = ctx.board.spaces.filter((s) => s.type === 'station' && state.ownership[s.id]?.owner === playerId).length;
    return base * (1 + 0.25 * owned + k.stationBonus);
  }
  if (space.type === 'utility') return base * (1 + k.stationBonus);
  return base;
}

// Stima quanto vale una casella all'asta per un giocatore (usata dal livello difficile):
// prezzo base, più un premio se completa il quartiere o gli manca una sola via, più un premio
// di blocco se un avversario completerebbe il quartiere, meno una penalità se dopo l'acquisto
// gli resterebbero meno di 150 contanti.
export function auctionValue(state: GameState, ctx: GameContext, playerId: number, spaceId: string): number {
  const space = spaceOf(ctx, spaceId);
  if (!space || !('price' in space)) return 0;
  const player = state.players[playerId];
  if (!player) return 0;
  const k = knobsOf(player);
  let value = space.price + (space.type !== 'property' ? Math.round(space.price * (k.stationBonus / 2)) : 0);
  const completes = wouldComplete(state, ctx, playerId, spaceId);
  if (completes) {
    value += Math.round(space.price * 0.9);
  } else if (space.type === 'property') {
    const group = groupOf(ctx, space.group);
    const ownedByMe = group.filter((g) => g.id !== spaceId && state.ownership[g.id]?.owner === playerId).length;
    // comprandola gli manca una sola via per completare il quartiere
    if (ownedByMe > 0 && group.length - (ownedByMe + 1) === 1) {
      value += Math.round(space.price * 0.35);
    }
  }
  const blocks = state.players.some(
    (p) => p.id !== playerId && !p.bankrupt && !sameTeam(state, playerId, p.id) && wouldComplete(state, ctx, p.id, spaceId),
  );
  if (blocks) {
    value += Math.round(space.price * 0.65);
  }
  const cashAfter = player.money - space.price;
  if (cashAfter < RESERVE) {
    value -= RESERVE - cashAfter;
  }
  return Math.max(0, value);
}

function chooseAuctionAction(state: GameState, ctx: GameContext, me: number): Action {
  const a = state.auction!;
  const player = state.players[me];
  const k = knobsOf(player);
  const money = player.money;
  const completes = wouldComplete(state, ctx, me, a.spaceId);
  const blocks = state.players.some((p) => p.id !== me && !p.bankrupt && wouldComplete(state, ctx, p.id, a.spaceId));
  let limit: number;
  if (player.bot?.level === 'difficile') {
    limit = Math.min(auctionValue(state, ctx, me, a.spaceId), money - (completes ? 20 : k.reserve / 2));
  } else {
    const space = spaceOf(ctx, a.spaceId);
    const price = 'price' in space ? space.price : 0;
    const worth = price * (completes ? k.auction.completes : blocks ? k.auction.blocks : k.auction.base + (space.type !== 'property' ? k.stationBonus / 2 : 0));
    limit = Math.min(worth, money - (completes ? 20 : k.reserve / 2));
  }
  if (a.secret) {
    // asta segreta: offre una quota ragionata del proprio tetto (più alta se completa o blocca)
    const factor = completes ? 0.92 : blocks ? 0.85 : 0.72;
    const raw = Math.floor((limit * factor) / 10) * 10;
    const bid = Math.min(money, raw);
    return bid >= MIN_BID ? { type: 'secretBid', amount: bid } : { type: 'secretBid', amount: 0 };
  }
  const next = a.highestBid + minRaise(state);
  return next <= limit && a.highestBidder !== me ? { type: 'bid', amount: next } : { type: 'pass' };
}

function sharesValue(state: GameState, ctx: GameContext, playerId: number, groups: string[] | undefined): number {
  if (!groups?.length) return 0;
  return groups.reduce((sum, g) => {
    const base = sharePrice(ctx, g);
    const hasOppRent = groupOf(ctx, g).some((sp) => {
      const own = state.ownership[sp.id];
      return own && own.owner !== playerId && !sameTeam(state, playerId, own.owner);
    });
    return sum + Math.round(base * (hasOppRent ? 1.15 : 0.75));
  }, 0);
}

function chooseTradeResponse(state: GameState, ctx: GameContext): Action {
  const t = state.trade!;
  const me = t.to;
  const player = state.players[me];
  const k = knobsOf(player);
  const isSmart = player.bot?.level !== 'facile';
  const interest = interestOn(state, ctx, t.give.spaces);
  if (player.money - t.get.money + t.give.money < interest) return { type: 'rejectTrade' };

  const completions = tradeCompletions(state, ctx, t);
  const completedByMe = new Set(completions.filter((c) => c.player === me).map((c) => c.group));
  const meCompletes = completedByMe.size > 0;
  const otherCompletes = completions.some((c) => c.player === t.from);

  const jailVal = 50;
  const received =
    t.give.money -
    interest +
    (t.give.jailCards ?? 0) * jailVal +
    sharesValue(state, ctx, me, t.give.shares) +
    t.give.spaces.reduce((sum, id) => {
      const space = spaceOf(ctx, id);
      if (isSmart && space.type === 'property' && completedByMe.has(space.group)) {
        const base = state.ownership[id]?.mortgaged ? space.price - space.mortgage : space.price;
        return sum + base * 2.5;
      }
      return sum + valueFor(state, ctx, me, id, k);
    }, 0);

  const givenSpacesValue = t.get.spaces.reduce((sum, id) => {
    const space = spaceOf(ctx, id);
    return sum + ('price' in space ? space.price : 0);
  }, 0);
  const breaksMine = t.get.spaces.some(wouldCompleteMine);

  // Scambio reciproco (entrambi completano un quartiere): le vie cedute erano bloccate dall'altro.
  if (isSmart && meCompletes && otherCompletes && !breaksMine) {
    const reciprocalLost = t.get.money + givenSpacesValue * 0.5;
    const margin = sameTeam(state, me, t.from) ? k.acceptMargin * 0.6 : k.acceptMargin;
    if (received >= reciprocalLost * margin && received > 0) return { type: 'acceptTrade' };
    return { type: 'rejectTrade' };
  }

  // cedere una casella che completa il quartiere dell'avversario costa molto di più
  const lost =
    t.get.money +
    (t.get.jailCards ?? 0) * jailVal +
    sharesValue(state, ctx, me, t.get.shares) +
    t.get.spaces.reduce((sum, id) => {
      const space = spaceOf(ctx, id);
      const price = 'price' in space ? space.price : 0;
      return sum + (wouldComplete(state, ctx, t.from, id) ? price * 2 : price) + (wouldCompleteMine(id) ? price * 1.5 : 0);
    }, 0);
  // con un compagno di squadra si guarda il bene comune: basta che lo scambio non sia rovinoso
  const margin = sameTeam(state, me, t.from) ? k.acceptMargin * 0.6 : k.acceptMargin;
  // Regola per normale e difficile: rifiuta uno scambio che fa completare un quartiere all'altro
  // e non a sé, a meno che riceva almeno il 150% del valore delle vie date più 100.
  const minForCompletion = isSmart && otherCompletes && !meCompletes ? t.get.money + Math.round(givenSpacesValue * 1.5) + 100 : 0;
  const required = Math.max(lost * margin, sameTeam(state, me, t.from) ? minForCompletion * 0.6 : minForCompletion);
  if (received >= required && received > 0) return { type: 'acceptTrade' };
  // offerta di soldi per le mie vie, non troppo lontana: chiedo quanto mi serve per accettare
  if (
    k.counters &&
    (t.counters ?? 0) < MAX_COUNTERS &&
    !t.give.spaces.length &&
    !(t.give.jailCards ?? 0) &&
    !(t.give.shares?.length) &&
    t.get.spaces.length &&
    !t.get.money &&
    !(t.get.jailCards ?? 0) &&
    !(t.get.shares?.length) &&
    received >= lost * 0.6
  ) {
    const ask = Math.ceil((Math.max(lost * k.acceptMargin, minForCompletion) + interest) / 10) * 10;
    if (ask + interestOn(state, ctx, t.get.spaces) <= Math.max(state.players[t.from].money, 0)) {
      return { type: 'counterTrade', offer: { give: { money: 0, spaces: [...t.get.spaces] }, get: { money: ask, spaces: [] } } };
    }
  }
  return { type: 'rejectTrade' };

  // vero se la casella fa parte di un quartiere che possiedo già tutto
  function wouldCompleteMine(id: string): boolean {
    const space = spaceOf(ctx, id);
    return space.type === 'property' && ownsWholeGroup(state, ctx, me, space.group);
  }
}

// Se due giocatori si completerebbero un quartiere a vicenda propone lo scambio reciproco;
// altrimenti, se manca una sola via per completare un quartiere, prova a comprarla.
function tryProposeTrade(state: GameState, ctx: GameContext, k: Knobs): Action | null {
  if (!k.proposeTrades || state.tradeProposedThisTurn) return null;
  const me = state.current;
  const player = state.players[me];
  const money = player.money;
  const isSmart = player.bot?.level !== 'facile';

  if (isSmart) {
    for (const gMine of ctx.board.groups) {
      if (groupHasBuildings(state, ctx, gMine.id)) continue;
      const myGroup = groupOf(ctx, gMine.id);
      const myMissing = myGroup.filter((s) => state.ownership[s.id]?.owner !== me);
      if (myMissing.length === 0 || myMissing.length >= myGroup.length) continue;
      const other = state.ownership[myMissing[0].id]?.owner;
      if (other === undefined || other === me || state.players[other].bankrupt) continue;
      if (!myMissing.every((s) => state.ownership[s.id]?.owner === other)) continue;

      for (const gTheirs of ctx.board.groups) {
        if (gTheirs.id === gMine.id || groupHasBuildings(state, ctx, gTheirs.id)) continue;
        const theirGroup = groupOf(ctx, gTheirs.id);
        const theirMissing = theirGroup.filter((s) => state.ownership[s.id]?.owner !== other);
        if (theirMissing.length === 0 || theirMissing.length >= theirGroup.length) continue;
        if (!theirMissing.every((s) => state.ownership[s.id]?.owner === me)) continue;

        const giveSpaces = theirMissing.map((s) => s.id);
        const getSpaces = myMissing.map((s) => s.id);
        const giveValue = theirMissing.reduce((sum, s) => sum + s.price, 0);
        const getValue = myMissing.reduce((sum, s) => sum + s.price, 0);
        // evita di proporre uno scambio reciproco troppo sbilanciato che verrebbe rifiutato a ogni turno
        if (giveValue > getValue * 2.5 || getValue > giveValue * 2.5) continue;
        if (interestOn(state, ctx, getSpaces) > money) continue;
        if (interestOn(state, ctx, giveSpaces) > state.players[other].money) continue;
        return {
          type: 'proposeTrade',
          offer: {
            to: other,
            give: { money: 0, spaces: giveSpaces },
            get: { money: 0, spaces: getSpaces },
          },
        };
      }
    }
  }

  for (const g of ctx.board.groups) {
    const group = groupOf(ctx, g.id);
    const missing = group.filter((s) => state.ownership[s.id]?.owner !== me);
    if (missing.length !== 1) continue;
    const target = missing[0];
    const own = state.ownership[target.id];
    if (!own || state.players[own.owner].bankrupt) continue;
    if (group.some((s) => (state.ownership[s.id]?.houses ?? 0) > 0)) continue;
    const minOffer = Math.max(target.price * 2.3, isSmart ? Math.round(target.price * 1.5) + 100 : 0);
    const desired = Math.max(Math.round(target.price * k.offerMult), Math.ceil(minOffer / 10) * 10);
    const offer = Math.min(desired, money - k.reserve);
    // sotto questa cifra l'altro computer rifiuterebbe comunque
    if (offer < minOffer) continue;
    const give: TradeSide = { money: offer, spaces: [] };
    return { type: 'proposeTrade', offer: { to: own.owner, give, get: { money: 0, spaces: [target.id] } } };
  }
  return null;
}

export function chooseBotAction(state: GameState, ctx: GameContext): Action {
  if (state.trade) return chooseTradeResponse(state, ctx);
  const actor = actingPlayer(state);
  const me = state.players[actor];
  const k = knobsOf(me);
  switch (state.phase) {
    case 'auction':
      return chooseAuctionAction(state, ctx, actor);
    case 'roll':
      if (me.money < 0) return raiseMoney(state, ctx) ?? { type: 'bankrupt' };
      if (me.inJail && me.jailCards.length) return { type: 'useJailCard' };
      // all'inizio conviene uscire subito per comprare; più avanti meglio restare dentro
      if (k.payJail && me.inJail && me.money >= heroJailFine(state, actor) + k.reserve * 2 && Object.keys(state.ownership).length < 20) return { type: 'payJailFine' };
      return { type: 'roll' };
    case 'cardChoice': {
      const card = findCard(ctx.cards, state.pendingCard);
      if (!card || card.effect.kind !== 'choice') return { type: 'chooseCard', option: 0 };
      // il facile prende la prima; gli altri quella che conviene di più
      if (k.mistakes) return { type: 'chooseCard', option: 0 };
      let houses = 0;
      let hotels = 0;
      for (const o of Object.values(state.ownership)) {
        if (o.owner !== actor) continue;
        if (o.houses === HOTEL) hotels++;
        else houses += o.houses;
      }
      const start = ctx.board.spaces.find((sp) => sp.type === 'start');
      const values = card.effect.options.map((o) =>
        cardValue(o.effect, {
          others: state.players.filter((p) => p.id !== actor && !p.bankrupt).length,
          houses,
          hotels,
          salary: start && 'salary' in start ? start.salary : 200,
          position: me.position,
          size: ctx.board.spaces.length,
          indexOf: (id) => ctx.board.spaces.findIndex((sp) => sp.id === targetSpace(ctx.board, id)),
          jailIsSafe: Object.keys(state.ownership).length >= 20,
        }),
      );
      return { type: 'chooseCard', option: values.indexOf(Math.max(...values)) };
    }
    case 'mortgageChoice': {
      const head = state.pendingMortgages?.[0];
      if (!head) throw new Error('Nessuna ipoteca da scegliere');
      const space = spaceOf(ctx, head.spaceId);
      const cost = 'mortgage' in space ? space.mortgage : 0;
      return { type: 'chooseMortgage', spaceId: head.spaceId, redeem: me.money - cost >= 200 };
    }
    case 'buy': {
      const space = ctx.board.spaces[me.position];
      return wantsToBuy(state, ctx, space, k) ? { type: 'buy' } : { type: 'decline' };
    }
    case 'endTurn':
      if (me.money < 0) {
        const sell = raiseMoney(state, ctx);
        // se vendere obbligherebbe a smantellare case o fallire, chiede un prestito se disponibile
        if (!sell || sell.type === 'sell') {
          const loan = tryLoanForDebt(state);
          if (loan) return loan;
        }
        return sell ?? tryLoanForDebt(state) ?? { type: 'bankrupt' };
      }
      return (
        tryRepayLoan(state, ctx, k) ??
        tryUnmortgage(state, ctx, k) ??
        tryProposeTrade(state, ctx, k) ??
        tryLandmark(state, ctx, k) ??
        tryBuild(state, ctx, k) ??
        tryMortgageToBuild(state, ctx, k) ??
        tryBuyShare(state, ctx, k) ??
        { type: 'endTurn' }
      );
    default:
      throw new Error('La partita è finita');
  }
}
