// Modalità Eroi (regola facoltativa): ogni personaggio ha un'abilità passiva unica.
import { JAIL_FINE, LOAN_INTEREST, type GameState, type Player } from './state';

export type HeroId = 'knight' | 'barbarian' | 'mage' | 'rogue' | 'hooded' | 'robot' | 'gatto' | 'astronauta';

export interface HeroPower {
  id: HeroId;
  // sconto su acquisto proprietà libere (0..1)
  buyDiscount?: number;
  // sconto sul costo di costruzione case/palazzi (0..1)
  buildDiscount?: number;
  // sconto sulla multa per uscire dalla Caserma (0..1)
  jailFineDiscount?: number;
  // sconto sulle tasse (0..1)
  taxDiscount?: number;
  // monete extra al passaggio dalla Partenza
  salaryBonus?: number;
  // sconto sull'affitto pagato agli altri (0..1)
  rentDiscount?: number;
  // bonus sull'affitto incassato dagli altri (0..1)
  rentBonus?: number;
  // tasso d'interesse personalizzato per i prestiti bancari
  loanInterest?: number;
}

export const HERO_POWERS: Record<HeroId, HeroPower> = {
  knight: { id: 'knight', jailFineDiscount: 0.5, taxDiscount: 0.2 },
  barbarian: { id: 'barbarian', buildDiscount: 0.15 },
  mage: { id: 'mage', salaryBonus: 40 },
  rogue: { id: 'rogue', buyDiscount: 0.1 },
  hooded: { id: 'hooded', rentDiscount: 0.15 },
  robot: { id: 'robot', loanInterest: 0.1, rentBonus: 0.1 },
  gatto: { id: 'gatto', rentBonus: 0.15, jailFineDiscount: 0.25 },
  astronauta: { id: 'astronauta', buyDiscount: 0.1, salaryBonus: 20 },
};

// Mappa ogni pedina illustrata verso l'abilità più affine al suo mestiere.
// Gli id delle abilità (knight, mage…) restano quelli delle prime pedine per non toccare le regole.
const CHARACTER_TO_HERO: Record<string, HeroId> = {
  poliziotto: 'knight',
  detective: 'knight',
  muratore: 'barbarian',
  giardiniere: 'barbarian',
  pompiere: 'barbarian',
  mago: 'mage',
  giornalista: 'mage',
  postino: 'mage',
  ladro: 'rogue',
  affarista: 'rogue',
  signora: 'hooded',
  dottoressa: 'hooded',
  capitano: 'hooded',
  banchiere: 'robot',
  sindaco: 'robot',
  chef: 'gatto',
  pasticcera: 'gatto',
  pilota: 'astronauta',
  aviatore: 'astronauta',
  atleta: 'astronauta',
};

const SEAT_HEROES: HeroId[] = ['knight', 'mage', 'barbarian', 'hooded', 'rogue', 'robot', 'gatto', 'astronauta'];

export function heroForPlayer(player: Pick<Player, 'id' | 'appearance'>): HeroPower {
  const charId = player.appearance?.character;
  const heroId = (charId && CHARACTER_TO_HERO[charId]) || SEAT_HEROES[player.id % SEAT_HEROES.length];
  return HERO_POWERS[heroId];
}

export function heroBuyPrice(state: GameState, playerId: number, basePrice: number): number {
  if (!state.rules?.heroes) return basePrice;
  const d = heroForPlayer(state.players[playerId]).buyDiscount ?? 0;
  return d > 0 ? Math.max(1, Math.round(basePrice * (1 - d))) : basePrice;
}

export function heroBuildCost(state: GameState, playerId: number, baseCost: number): number {
  if (!state.rules?.heroes) return baseCost;
  const d = heroForPlayer(state.players[playerId]).buildDiscount ?? 0;
  return d > 0 ? Math.max(1, Math.round(baseCost * (1 - d))) : baseCost;
}

export function heroJailFine(state: GameState, playerId: number): number {
  if (!state.rules?.heroes) return JAIL_FINE;
  const d = heroForPlayer(state.players[playerId]).jailFineDiscount ?? 0;
  return d > 0 ? Math.max(1, Math.round(JAIL_FINE * (1 - d))) : JAIL_FINE;
}

export function heroTaxAmount(state: GameState, playerId: number, baseTax: number): number {
  if (!state.rules?.heroes) return baseTax;
  const d = heroForPlayer(state.players[playerId]).taxDiscount ?? 0;
  return d > 0 ? Math.max(1, Math.round(baseTax * (1 - d))) : baseTax;
}

export function heroSalaryBonus(state: GameState, playerId: number): number {
  if (!state.rules?.heroes) return 0;
  return heroForPlayer(state.players[playerId]).salaryBonus ?? 0;
}

export function heroRentAdjust(state: GameState, ownerId: number, payerId: number, baseRent: number): number {
  if (!state.rules?.heroes || baseRent <= 0) return baseRent;
  const bonus = heroForPlayer(state.players[ownerId]).rentBonus ?? 0;
  const discount = heroForPlayer(state.players[payerId]).rentDiscount ?? 0;
  const factor = (1 + bonus) * (1 - discount);
  return factor === 1 ? baseRent : Math.max(1, Math.round(baseRent * factor));
}

export function heroLoanInterest(state: GameState, playerId: number): number {
  if (!state.rules?.heroes) return LOAN_INTEREST;
  return heroForPlayer(state.players[playerId]).loanInterest ?? LOAN_INTEREST;
}
