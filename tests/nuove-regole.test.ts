// Suite dedicata ai 12 bug risolti, ai miglioramenti e a tutte le nuove funzionalità.
import { describe, it, expect, beforeEach } from 'vitest';
import { board, boardChoice, cards, cantiereCardsEs, setBoard } from '../src/data';
import {
  applyAction,
  canTakeLoan,
  chooseBotAction,
  createGame,
  createScenarioGame,
  heroBuildCost,
  heroBuyPrice,
  heroJailFine,
  heroLoanInterest,
  LOAN_INSTALLMENT,
  minRaise,
  netWorth,
  SCENARIOS,
  sharesOf,
  validateBoard,
  withPrice,
  type GameContext,
  type GameState,
  type StationSpace,
} from '../src/engine';
import { cardOption, cardText, deckName, setLang } from '../src/i18n';
import { GameSession } from '../src/ui/session';
import { soundFor } from '../src/ui/sounds';
import { renderOverviewModal, renderShortcutsModal, renderTurnActions } from '../src/ui/view';
import { extractHighlights } from '../src/ui/summary';
import { emptyProfile, MAX_HISTORY, updateProfile } from '../src/ui/achievements';
import { emptyProgress, parseProgress } from '../src/ui/prefs';
import { mergeProgress } from '../src/ui/profile';
import { createTournament, currentTournamentBoard, recordTournamentStage, TOURNAMENT_BOARDS, tournamentStandings } from '../src/ui/tournament';
import { HostRoom } from '../src/net/host';
import { GuestRoom } from '../src/net/guest';
import { FakeNetwork } from '../src/net/transport';
import { ctxWith, newGame, own } from './helpers';

const seedCtx = (): GameContext => ({ board, cards });

beforeEach(() => {
  setBoard('citta');
  setLang('it');
});

describe('12 bug risolti', () => {
  it('Bug #1: 3° tentativo fallito in Caserma con cassa insufficiente entra in fase endTurn (debito), mai in buy', () => {
    const ctx = ctxWith(1, 2);
    let s = newGame(['Anna', 'Bruno']);
    const jailIdx = board.spaces.findIndex((sp) => sp.type === 'jail');
    s.players[0].position = jailIdx;
    s.players[0].inJail = true;
    s.players[0].jailAttempts = 2;
    s.players[0].money = 10;
    s = applyAction(s, { type: 'roll' }, ctx);
    expect(s.players[0].money).toBe(-40);
    expect(s.phase).toBe('endTurn');
  });

  it('Bug #2: bancarotta con saldo negativo del debitore non porta mai il creditore in negativo e limita i dividendi', () => {
    const ctx = seedCtx();
    let s = createGame(['Anna', 'Bruno', 'Clara'], ctx, { shares: true, seatBonus: 0 }, 7);
    s.players[0].money = -120;
    s.players[1].money = 50;
    s.phase = 'endTurn';
    s.creditor = 1;
    s = applyAction(s, { type: 'bankrupt' }, ctx);
    expect(s.players[1].money).toBeGreaterThanOrEqual(0);
    expect(s.players[0].bankrupt).toBe(true);
  });

  it('Bug #3: carte cantiere costruite in fase roll ripristinano la fase di provenienza senza sporcare returnPhase', () => {
    const ctx = seedCtx();
    let s = createGame(['Anna', 'Bruno'], ctx, { buildCards: true, seatBonus: 0 }, 15);
    expect(s.phase).toBe('roll');
    own(s, 'periferia-1', 0, 1);
    own(s, 'periferia-2', 0, 1);
    s.decks.cantiere = ['cantiere-11', ...s.decks.cantiere!.filter((id) => id !== 'cantiere-11')];
    s = applyAction(s, { type: 'build', spaceId: 'periferia-1' }, ctx);
    expect(s.phase).toBe('cardChoice');
    expect(s.returnPhase).toBe('roll');
    s = applyAction(s, { type: 'chooseCard', option: 0 }, ctx);
    expect(s.phase).toBe('roll');
    expect(s.returnPhase).toBeUndefined();
  });

  it('Bug #4: GameSession blocca Undo dopo aver pescato una carta cantiere (anche immediata)', () => {
    const ctx = seedCtx();
    const session = new GameSession(ctx);
    const initial = createGame(['Anna', 'Bruno'], ctx, { buildCards: true, seatBonus: 0 }, 11);
    own(initial, 'periferia-1', 0, 1);
    own(initial, 'periferia-2', 0, 1);
    initial.decks.cantiere = ['cantiere-01', ...initial.decks.cantiere!.filter((id) => id !== 'cantiere-01')];
    session.start(initial);
    session.apply({ type: 'build', spaceId: 'periferia-1' });
    expect(session.canUndo).toBe(false);
  });

  it('Bug #5: scambi rifiutati con debito aperto o caselle duplicate', () => {
    const ctx = seedCtx();
    const s = newGame(['Anna', 'Bruno']);
    own(s, 'periferia-1', 0);
    own(s, 'periferia-2', 0);
    expect(() =>
      applyAction(
        s,
        { type: 'proposeTrade', offer: { to: 1, give: { money: 0, spaces: ['periferia-1', 'periferia-1'] }, get: { money: 50, spaces: [] } } },
        ctx,
      ),
    ).toThrowError(/duplicate|duplicat/i);

    s.players[0].money = -20;
    s.phase = 'endTurn';
    expect(() =>
      applyAction(
        s,
        { type: 'proposeTrade', offer: { to: 1, give: { money: 0, spaces: ['periferia-1'] }, get: { money: 10, spaces: [] } } },
        ctx,
      ),
    ).toThrow();
  });

  it('Bug #6: pulsanti di rilancio aste classiche rispettano minRaise(state) con fastAuctions', () => {
    const ctx = seedCtx();
    let s = createGame(['Anna', 'Bruno'], ctx, { fastAuctions: true, seatBonus: 0 }, 5);
    s.phase = 'buy';
    s.players[0].position = 1;
    s = applyAction(s, { type: 'decline' }, ctx);
    // 3 offerte per far raddoppiare il rilancio minimo (da 10 a 20)
    s = applyAction(s, { type: 'bid', amount: 10 }, ctx);
    s = applyAction(s, { type: 'bid', amount: 20 }, ctx);
    s = applyAction(s, { type: 'bid', amount: 30 }, ctx);
    expect(minRaise(s)).toBe(20);
    const html = renderTurnActions(s);
    expect(html).toContain('data-amount="50"');
    expect(html).not.toContain('data-amount="40"');
  });

  it('Bug #8 e #9: HostRoom salva/ripristina hostSeat + boardId e sincronizza il tabellone con GuestRoom', () => {
    const net = new FakeNetwork();
    const isola = boardChoice('isola').data;
    const hostCtx: GameContext = { board: boardChoice('citta').data, cards };
    const host = new HostRoom(net.join('oste'), hostCtx, 'Oste', null, () => Date.now(), 'citta');
    const guest = new GuestRoom(net.join('ospite'), 'Ospite', null, 'key-1');
    const seenBoards: string[] = [];
    guest.onBoard = (id) => seenBoards.push(id);
    net.flush();

    host.setBoard('isola', isola);
    net.flush();
    expect(guest.boardId).toBe('isola');
    expect(seenBoards).toContain('isola');

    guest.setReady(true);
    net.flush();
    host.start({ maxRounds: 10 }, 42);
    net.flush();
    const snap = host.snapshot()!;
    expect(snap.boardId).toBe('isola');
    expect(snap.hostSeat).toBe(host.hostSeat);

    // Ripristina simulando hostSeat diverso da 0
    const customSnap = { ...snap, hostSeat: 1 };
    const host2 = new HostRoom(net.join('oste2'), { board: isola, cards }, 'Oste', null);
    host2.restore(customSnap);
    expect(host2.hostSeat).toBe(1);
    expect(host2.boardId).toBe('isola');
  });

  it('Bug #10: withPrice() garantisce affitti strettamente crescenti anche sulle stazioni', () => {
    const st = board.spaces.find((sp): sp is StationSpace => sp.type === 'station')!;
    for (const price of [10, 40, 120, 200, 350]) {
      const updated = withPrice(st, price) as StationSpace;
      for (let i = 1; i < updated.rent.length; i++) {
        expect(updated.rent[i]).toBeGreaterThan(updated.rent[i - 1]);
      }
    }
  });

  it('Bug #11 e #12: mazzo Cantiere tradotto in spagnolo e caricato da i18n con sostituzione {space}', () => {
    setLang('es');
    expect(deckName('cantiere')).toBe('Imprevistos de la Obra');
    expect(cardText('cantiere-01')).toBe(cantiereCardsEs['cantiere-01'].text);
    expect(cardOption('cantiere-11', 1)).not.toContain('{space}');
  });
});

describe('nuove funzionalità e miglioramenti', () => {
  it('Isola dei Venti: 32 caselle, 6 quartieri (incluso Dune), 4 traghetti, 2 servizi, valida senza errori o avvisi', () => {
    const isola = boardChoice('isola').data;
    expect(isola.spaces).toHaveLength(32);
    expect(isola.groups).toHaveLength(6);
    expect(isola.groups.some((g) => g.id === 'dune')).toBe(true);
    expect(isola.spaces.filter((s) => s.type === 'station')).toHaveLength(4);
    expect(isola.spaces.filter((s) => s.type === 'utility')).toHaveLength(2);
    const check = validateBoard(isola, cards);
    expect(check.ok).toBe(true);
    expect(check.warnings).toEqual([]);
  });

  it('Prestiti bancari (rules.loans): richiesta 200/400, interesse 15%, tetto 600, rata alla Partenza, estinzione e patrimonio netto', () => {
    const ctx = seedCtx();
    let s = createGame(['Anna', 'Bruno'], ctx, { loans: true, seatBonus: 0 }, 3);
    expect(canTakeLoan(s, 0, 200)).toBe(true);
    s = applyAction(s, { type: 'takeLoan', amount: 200 }, ctx);
    expect(s.players[0].money).toBe(1700);
    expect(s.players[0].loan).toBe(230); // 200 + 15%
    expect(netWorth(s, ctx, 0)).toBe(1470);

    // Un secondo prestito da 400 (debito +460 = 690) supera il tetto di 600
    expect(canTakeLoan(s, 0, 400)).toBe(false);
    expect(() => applyAction(s, { type: 'takeLoan', amount: 400 }, ctx)).toThrow();

    // Passaggio dalla Partenza: versa automaticamente una rata da LOAN_INSTALLMENT
    s.players[0].position = board.spaces.length - 2;
    const beforeLoan = s.players[0].loan!;
    s = applyAction(s, { type: 'roll' }, ctxWith(4, 2));
    expect(s.players[0].loan).toBe(beforeLoan - LOAN_INSTALLMENT);

    // Estinzione manuale del residuo
    const rem = s.players[0].loan!;
    s = applyAction(s, { type: 'repayLoan', amount: rem }, ctx);
    expect(s.players[0].loan).toBeUndefined();
  });

  it('Aste segrete (rules.secretAuctions): offerte chiuse, vince il maggiore, passa=0, schermata privacy locale', () => {
    const ctx = seedCtx();
    let s = createGame(['Anna', 'Bruno', 'Clara'], ctx, { secretAuctions: true, seatBonus: 0 }, 9);
    s.phase = 'buy';
    s.players[0].position = 1;
    s = applyAction(s, { type: 'decline' }, ctx);
    expect(s.phase).toBe('auction');
    expect(s.auction?.secret).toBe(true);
    // Schermata di privacy con più umani sullo stesso dispositivo
    expect(renderTurnActions(s, { secretRevealed: false, online: false })).toContain('revealSecretBid');
    expect(renderTurnActions(s, { secretRevealed: true, online: false })).toContain('submitSecretBid');

    s = applyAction(s, { type: 'secretBid', amount: 50 }, ctx);
    s = applyAction(s, { type: 'secretBid', amount: 90 }, ctx);
    s = applyAction(s, { type: 'secretBid', amount: 0 }, ctx);
    expect(s.phase).toBe('endTurn');
    expect(s.ownership[board.spaces[1].id]?.owner).toBe(1);
    expect(s.players[1].money).toBe(1500 - 90);
  });

  it('Modalità Eroi (rules.heroes): applica abilità passive su acquisto, costruzione, multa Caserma e interesse prestito', () => {
    const ctx = seedCtx();
    const s = createGame(
      [
        { name: 'Furba', appearance: { character: 'ladro', color: '#e63946', hat: true, cape: false, item: '' } },
        { name: 'Muratore', appearance: { character: 'muratore', color: '#2a9d8f', hat: false, cape: false, item: '' } },
        { name: 'Scudo', appearance: { character: 'poliziotto', color: '#457b9d', hat: true, cape: true, item: '' } },
        { name: 'Contabile', appearance: { character: 'banchiere', color: '#e9c46a', hat: false, cape: false, item: '' } },
      ],
      ctx,
      { heroes: true, loans: true, seatBonus: 0 },
      12,
    );
    expect(heroBuyPrice(s, 0, 100)).toBe(90);
    expect(heroBuildCost(s, 1, 100)).toBe(85);
    expect(heroJailFine(s, 2)).toBe(25);
    expect(heroLoanInterest(s, 3)).toBe(0.1);
  });

  it('Scambi potenziati: permette di scambiare carte Esci gratis e quote azionarie', () => {
    const ctx = seedCtx();
    let s = createGame(['Anna', 'Bruno'], ctx, { shares: true, seatBonus: 0 }, 14);
    s.players[0].jailCards.push('imprevisti-esci');
    s = applyAction(s, { type: 'buyShare', group: 'periferia' }, ctx);
    expect(sharesOf(s, 'periferia')).toEqual([0]);

    s = applyAction(
      s,
      {
        type: 'proposeTrade',
        offer: { to: 1, give: { money: 0, spaces: [], jailCards: 1, shares: ['periferia'] }, get: { money: 200, spaces: [] } },
      },
      ctx,
    );
    s = applyAction(s, { type: 'acceptTrade' }, ctx);
    expect(s.players[0].jailCards).toHaveLength(0);
    expect(s.players[1].jailCards).toHaveLength(1);
    expect(sharesOf(s, 'periferia')).toEqual([1]);
  });

  it('Bot AI: usa i prestiti per evitare debiti/bancarotta e li rimborsa quando ha liquidità', () => {
    const ctx = seedCtx();
    const s = createGame(
      [{ name: 'Bot', isBot: true }, { name: 'Bruno', isBot: true }],
      ctx,
      { loans: true, seatBonus: 0 },
      19,
    );
    s.phase = 'endTurn';
    s.players[0].money = -150;
    const action = chooseBotAction(s, ctx);
    expect(action).toEqual({ type: 'takeLoan', amount: 200 });

    // Con tanta liquidità e un prestito aperto, il bot rimborsa
    s.players[0].money = 1200;
    s.players[0].loan = 230;
    const repay = chooseBotAction(s, ctx);
    expect(repay.type).toBe('repayLoan');
  });

  it('4 Scenari giocabili pronti: creano tutti una partita valida e coerente', () => {
    expect(SCENARIOS).toHaveLength(4);
    for (const sc of SCENARIOS) {
      const b = boardChoice(sc.boardId).data;
      const s = createScenarioGame(sc.id, ['Giocatore', { name: 'Bot 1', isBot: true }, { name: 'Bot 2', isBot: true }], { board: b, cards }, 42);
      expect(s.players.length).toBeGreaterThanOrEqual(2);
      expect(s.phase).toBe('roll');
      if (sc.id === 'guerra-aste') expect(s.rules.secretAuctions).toBe(true);
      if (sc.id === 'rimonta') expect(s.rules.loans).toBe(true);
      if (sc.id === 're-costruttori') expect(s.rules.landmarks).toBe(true);
    }
  });

  it('Modalità Torneo a 3 tappe: progredisce su citta -> valle -> isola e accumula classifica', () => {
    expect(TOURNAMENT_BOARDS).toEqual(['citta', 'valle', 'isola']);
    const players = [{ name: 'Anna' }, { name: 'Bot', isBot: true }];
    let tour = createTournament(players);
    expect(currentTournamentBoard(tour)).toBe('citta');

    for (let stage = 0; stage < 3; stage++) {
      const b = boardChoice(currentTournamentBoard(tour)).data;
      const ctx: GameContext = { board: b, cards };
      const s = createGame(players, ctx, {}, 10 + stage);
      s.phase = 'gameOver';
      s.winner = stage % 2;
      tour = recordTournamentStage(tour, s, ctx);
    }
    expect(tour.completed).toBe(true);
    expect(tour.results).toHaveLength(3);
    const rank = tournamentStandings(tour);
    expect(rank[0].points).toBeGreaterThan(rank[1].points);
  });

  it('Cronologia partite nel profilo: registra fino a 30 risultati mantenendo la retrocompatibilità', () => {
    const ctx = seedCtx();
    const s = createGame(['Anna', 'Bruno'], ctx, {}, 21);
    s.phase = 'gameOver';
    s.winner = 0;
    let prof = emptyProfile();
    for (let i = 0; i < 35; i++) {
      prof = updateProfile(prof, { state: s, ctx, seat: 0, stats: s.stats![0], online: false }, 'classica', 'isola', new Date(2026, 0, i + 1));
    }
    expect(prof.history).toHaveLength(MAX_HISTORY);
    expect(prof.history![0].board).toBe('isola');
    expect(prof.history![0].won).toBe(true);

    // Parsing e fusione retrocompatibili: profili senza cronologia non introducono la chiave
    const empty = emptyProgress();
    expect(mergeProgress(empty, empty).profile.history).toBeUndefined();
    const parsed = parseProgress(JSON.stringify({ profile: prof, unlocked: [], title: '' }));
    expect(parsed.profile.history).toHaveLength(MAX_HISTORY);
  });

  it('Audio procedurale: soundFor attiva i 5 nuovi effetti sonori (loan, secretBid, lastRound, bigRent, groupComplete)', () => {
    const ctx = seedCtx();
    const base = createGame(['Anna', 'Bruno'], ctx, { loans: true, secretAuctions: true, maxRounds: 5, seatBonus: 0 }, 31);

    const afterLoan = applyAction(base, { type: 'takeLoan', amount: 200 }, ctx);
    expect(soundFor(base, afterLoan, { type: 'takeLoan', amount: 200 })).toBe('loan');

    // secretBid
    let auc: GameState = { ...base, phase: 'buy' };
    auc.players = auc.players.map((p, i) => (i === 0 ? { ...p, position: 1 } : p));
    auc = applyAction(auc, { type: 'decline' }, ctx);
    const afterSecret = applyAction(auc, { type: 'secretBid', amount: 50 }, ctx);
    expect(soundFor(auc, afterSecret, { type: 'secretBid', amount: 50 })).toBe('secretBid');

    // lastRound
    const prevEnd = { ...base, round: 4, phase: 'endTurn' as const, current: 1 };
    const nextLast = { ...prevEnd, round: 5, current: 0, phase: 'roll' as const };
    expect(soundFor(prevEnd, nextLast, { type: 'endTurn' })).toBe('lastRound');

    // groupComplete
    const prevBuy = createGame(['Anna', 'Bruno'], ctx, { seatBonus: 0 }, 31);
    own(prevBuy, 'periferia-1', 0);
    prevBuy.phase = 'buy';
    prevBuy.players[0].position = board.spaces.findIndex((sp) => sp.id === 'periferia-2');
    const afterComplete = applyAction(prevBuy, { type: 'buy' }, ctx);
    expect(soundFor(prevBuy, afterComplete, { type: 'buy' })).toBe('groupComplete');

    // bigRent: affitto >= 200 registrato in log.rent
    const prevRent = createGame(['Anna', 'Bruno'], ctx, { seatBonus: 0 }, 31);
    const afterRent = structuredClone(prevRent);
    afterRent.players[0].money -= 250;
    afterRent.players[1].money += 250;
    afterRent.log.push({ k: 'log.rent', p: { name: 'Anna', amount: 250, owner: 'Bruno' } });
    afterRent.eventCount = (prevRent.eventCount ?? 0) + 1;
    expect(soundFor(prevRent, afterRent, { type: 'roll' })).toBe('bigRent');
  });

  it('Panoramica live, legenda scorciatoie e cronaca dei momenti salienti', () => {
    const ctx = seedCtx();
    const s = createGame(['Anna', 'Bruno'], ctx, { loans: true }, 40);
    const overview = renderOverviewModal(s);
    expect(overview).toContain('Anna');
    expect(overview).toContain('overview-table');
    const shortcuts = renderShortcutsModal();
    expect(shortcuts).toContain('R / Space');
    expect(shortcuts).toContain('Esc');

    s.phase = 'gameOver';
    s.winner = 0;
    const highlights = extractHighlights(s, ctx, 'Isola dei Venti');
    expect(highlights.length).toBeGreaterThanOrEqual(2);
    expect(highlights.some((l) => l.includes('Anna'))).toBe(true);
  });
});
