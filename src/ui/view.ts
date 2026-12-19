import {escapeHtml,printCard} from './printCard';
import { MAX_JAIL_ATTEMPTS } from '../engine/state';
import { softHyphens, tileCaption } from '../i18n/tileCaption';
import { projectArt } from './projectArt';
import { rentExposure } from '../engine/botPlan';
import { interestOn } from '../engine/rules';
import { gavel } from './cardArt';
import { seal, toolIcon } from './mapTools';
// Funzioni di rendering: trasformano lo stato del motore in HTML.
import { board, cards, currentBoard } from '../data';
import { boardArt } from './boardArt';
import { type GameContext, actingPlayer, findCard, gameCards, BOT_LEVELS, HOTEL, MAX_COUNTERS, tradeCompletions, tradeVerdict, BANKER_TIP, BOT_STYLES, canTakeLoan, completeGroups, computeRent, debtOptions, heroBuildCost, heroBuyPrice, heroForPlayer, heroJailFine, landmarkPrice, liquidationValue, LANDMARK_IDS, LOAN_AMOUNTS, LOAN_INSTALLMENT, loanDebtFor, MIN_BID, minRaise, netWorth, ownsWholeGroup, sharePrice, sharesOf, transferInterest, unmortgageCost, FOUNTAIN_FACTOR, MARKET_HALL_PAY, SHARE_CUT, SHARES_PER_GROUP, THEATRE_MIN_RENT, type BotProfile, type GameState, type LandmarkId, type Space, type TradeSide } from '../engine';
import { appearanceOf, characterImg, inkOn, playerColor, playerMarks } from './characters';
import { cardOption, spaceName, t, tn, type MsgKey } from '../i18n';

// Dischetto con il colore e la sigla del giocatore (la sigla lo distingue anche senza colori).
export function playerBadge(state: GameState, playerId: number, cls = 'token big'): string {
  const p = state.players[playerId];
  const c = playerColor(p);
  const mark = playerMarks(state.players)[playerId];
  if (cls === 'token big') return `<span class="token big portrait" data-pose="${state.winner===playerId?'winner':p.bankrupt?'out':p.inJail?'jail':state.current===playerId?'active':'rest'}"  style="background:${c};color:${inkOn(c)}" aria-hidden="true">${characterImg(appearanceOf(p).character, 'portrait-img')}<small>${escapeHtml(mark)}</small></span>`;
  return `<span class="${cls} mark" style="background:${c};color:${inkOn(c)}" aria-hidden="true">${escapeHtml(mark)}</span>`;
}


export function money(n: number): string {
  return `${board.currency.symbol} ${n}`;
}

export {escapeHtml} from './printCard';

// Caselle per lato e lato della griglia: un tabellone di 40 caselle ha 10 caselle per lato
// e una griglia 11x11 (gli angoli sono in comune tra due lati).
export function perSide(spaces = board.spaces.length): number {
  return Math.max(1, Math.round(spaces / 4));
}

export function gridSide(spaces = board.spaces.length): number {
  return perSide(spaces) + 1;
}

// Posizione di ogni casella nella griglia: la Partenza è in basso a destra
// e il percorso gira in senso orario (verso sinistra, poi su, poi a destra, poi giù).
export function gridPosition(index: number, spaces = board.spaces.length): { row: number; col: number } {
  const n = perSide(spaces);
  const g = n + 1;
  if (index <= n) return { row: g, col: g - index };
  if (index <= 2 * n) return { row: g - (index - n), col: 1 };
  if (index <= 3 * n) return { row: 1, col: 1 + (index - 2 * n) };
  return { row: 1 + (index - 3 * n), col: g };
}

export function side(index: number, spaces = board.spaces.length): string {
  const n = perSide(spaces);
  if (index % n === 0) return 'corner';
  if (index < n) return 'bottom';
  if (index < 2 * n) return 'left';
  if (index < 3 * n) return 'top';
  return 'right';
}

// Griglia e centro del tabellone: dipendono da quante caselle ha, quindi si scrivono qui
// (il CSS non sa quanto è lungo il tabellone). --cells serve per la misura delle caselle.
export function boardStyle(spaces = board.spaces.length): string {
  const g = gridSide(spaces);
  const track = `minmax(0, 1.6fr) repeat(${g - 2}, minmax(0, 1fr)) minmax(0, 1.6fr)`;
  return `--cells:${g};grid-template-columns:${track};grid-template-rows:${track}`;
}

export function centerStyle(spaces = board.spaces.length): string {
  const g = gridSide(spaces);
  return `grid-row:2 / ${g};grid-column:2 / ${g}`;
}

const ICONS: Partial<Record<Space['type'], string>> = {
  start: toolIcon('flag'),
  station: toolIcon('rail'),
  utility: toolIcon('istantanea'),
  tax: toolIcon('tax'),
  card: toolIcon('card'),
  jail: toolIcon('lock'),
  free: toolIcon('seat'),
  goToJail: toolIcon('lock'),
};

export function groupColor(space: Space): string | null {
  if (space.type !== 'property') return null;
  return board.groups.find((g) => g.id === space.group)?.color ?? null;
}

// Un simbolo per quartiere, per chi non distingue bene i colori: si vede solo con l'impostazione
// "Simboli sui quartieri" (attributo data-symbols della pagina, letto dal CSS).
export const GROUP_SYMBOLS = ['●', '▲', '■', '◆', '★', '✚', '♥', '♣', '⬟', '✦', '☾', '♠'] as const;
export function groupSymbol(groupId: string): string {
  const i = board.groups.findIndex((g) => g.id === groupId);
  return i < 0 ? '' : GROUP_SYMBOLS[i % GROUP_SYMBOLS.length];
}
function symbolHtml(space: Space): string {
  return space.type === 'property' ? `<span class="gsym" aria-hidden="true">${groupSymbol(space.group)}</span>` : '';
}

// Case e palazzo come piccoli segni dentro la fascia colorata, come sul tabellone vero.
function housePips(houses: number): string {
  if (houses <= 0) return '';
  const pips = houses === 5 ? '<i class="hotel"></i>' : '<i class="house"></i>'.repeat(houses);
  return `<span class="pips" aria-hidden="true">${pips}</span>`;
}

// Descrizione a voce di una casella: nome, proprietario, case e chi c'è sopra.
export function spaceLabel(state: GameState, i: number): string {
  const space = board.spaces[i];
  const own = state.ownership[space.id];
  const here = state.players.filter((p) => !p.bankrupt && p.position === i);
  return [
    spaceName(space.id),
    'price' in space && !own ? t('space.forSale', { amount: space.price }) : '',
    own ? t('space.ownedBy', { name: state.players[own.owner].name }) : '',
    own?.mortgaged ? t('space.mortgaged') : '',
    own && own.houses ? housesText(own.houses) : '',
    here.length ? t('space.here', { names: here.map((p) => p.name).join(', ') }) : '',
  ].filter(Boolean).join(', ');
}

// "palazzo", "1 casa", "3 case"
export function housesText(houses: number): string {
  return houses === 5 ? t('space.hotel') : tn('space.houses', houses);
}

// Tabellone e centro insieme, con le misure della griglia giuste per la sua lunghezza.
// Sui tabelloni illustrati il centro è il disegno del tabellone (lago, valle alpina, isola).
export function renderBoardBox(state: GameState, selected: string | null): string {
  const b = boardParts(state, selected);
  return `${b.open}${b.cells.join('')}${b.center}</div>`;
}

// Il tabellone in pezzi (apertura, una stringa per casella, centro): nel 2D si aggiornano solo i pezzi cambiati.
export function boardParts(state: GameState, selected: string | null): { open: string; cells: string[]; center: string } {
  const art = boardArt(currentBoard());
  const artStyle = art ? `;--board-art:url('${art}')` : '';
  return {
    open: `<div class="board board-${currentBoard()}" style="${boardStyle()}">`,
    cells: boardCells(state, selected),
    center: `<div class="center ${art ? 'has-art' : ''}" style="${centerStyle()}${artStyle}">${renderTable(state)}${projectArt(state)}</div>`,
  };
}

// Il tabellone è un solo punto di sosta per il tasto Tab: le frecce scorrono le caselle
// (tabindex "mobile": vale 0 solo per la casella selezionata o, senza selezione, per quella di chi gioca).
export function renderBoard(state: GameState, selected: string | null): string {
  return boardCells(state, selected).join('');
}
function boardCells(state: GameState, selected: string | null): string[] {
  const destination = state.auction?.spaceId ??
    (['buy', 'cardChoice', 'endTurn'].includes(state.phase) ? board.spaces[state.players[state.current].position]?.id : undefined);
  const stop = selected ?? board.spaces[state.players[state.current]?.position ?? 0]?.id;
  const marks = playerMarks(state.players);
  const cells = board.spaces.map((space, i) => {
    const { row, col } = gridPosition(i);
    const own = state.ownership[space.id];
    const color = groupColor(space);
    const here = state.players.filter((p) => !p.bankrupt && p.position === i);
    // figurine delle pedine su una basetta del colore del giocatore, con la sigla (per chi non
    // distingue i colori); quella di chi è di turno saltella
    const tokens = here
      .map((p) => {
        const c = playerColor(p);
        return `<span data-pawn="${p.id}" class="pawn art ${p.id === state.current && state.phase !== 'gameOver' ? 'now' : ''}" style="--c:${c}" title="${escapeHtml(p.name)}">${characterImg(appearanceOf(p).character, 'pawn-img')}<span class="pawn-mark" style="background:${c};color:${inkOn(c)}">${escapeHtml(marks[p.id])}</span></span>`;
      })
      .join('');
    const owner = own ? playerBadge(state, own.owner, 'owner') : '';
    const ownColor = own ? playerColor(state.players[own.owner]) : '';
    const price = 'price' in space && !own && !here.length ? `<span class="price">${board.currency.symbol} ${space.price}</span>` : '';
    const icon = ICONS[space.type] ? `<span class="icon">${ICONS[space.type]}</span>` : '';
    const label = spaceLabel(state, i);
    return `
      <button class="space ${state.event && space.type === 'property' && space.group === state.event.group ? 'district-event' : ''} ${state.auction?.spaceId === space.id ? 'under-auction' : ''} ${side(i)} t-${space.type} ${own ? 'owned' : ''} ${selected === space.id ? 'selected' : ''} ${destination === space.id ? 'decision-space' : ''} ${own?.mortgaged ? 'mortgaged' : ''}"
        style="grid-row:${row};grid-column:${col}${own ? `;--own:${ownColor}` : ''}" data-space="${space.id}" tabindex="${space.id === stop ? 0 : -1}" aria-label="${escapeHtml(label)}">
        ${color ? `<span class="band" style="background:${color}">${symbolHtml(space)}${housePips(own?.houses ?? 0)}${space.type === 'property' && state.landmarks?.[space.group] ? `<span class="lm" title="${t(`landmarkName.${state.landmarks[space.group].id}` as MsgKey)}">${LANDMARK_ICONS[state.landmarks[space.group].id]}</span>` : ''}</span>` : ''}
        ${owner}
        ${icon}
        <span class="name" title="${escapeHtml(spaceName(space.id))}">${escapeHtml(softHyphens(tileCaption(space.id)))}</span>
        ${price}
        <span class="pawns ${here.length > 3 ? 'crowd' : ''}">${tokens}</span>
      </button>`;
  });
  return cells;
}

// Evento del quartiere e andamento del mercato, quando le regole facoltative sono attive.
export function renderEvents(state: GameState): string {
  const rows: string[] = [];
  if (state.event) {
    rows.push(`<li class="ev ev-${state.event.id}">${t(`event.${state.event.id}` as MsgKey, { group: state.event.group })}</li>`);
  }
  if (state.market) {
    rows.push(`<li class="ev ev-${state.market.id}">${t(`market.${state.market.id}` as MsgKey)} <small>${t('market.until', { n: state.market.until })}</small></li>`);
  }
  return rows.length ? `<ul class="events" aria-label="${t('event.now')}">${rows.join('')}</ul>` : '';
}

// Il centro del tavolo: di chi è il turno, gli ultimi dadi e le ultime mosse.
export function renderTable(state: GameState): string {
  // chi deve muovere adesso (all'asta chi offre, in uno scambio chi risponde), come nella barra del turno
  const p = state.players[actingPlayer(state)];
  return `
    <h1 class="title">Gioco Folle!</h1>
    ${renderEvents(state)}
    ${state.phase === 'gameOver' ? '' : `<p class="table-turn">${playerBadge(state, p.id)} <span>${t('turn.of', { name: `<strong>${escapeHtml(p.name)}</strong>` })}</span></p>`}
    ${state.lastRoll ? `<span class="center-dice">${renderDice(state)}</span>` : ''}`;
}

// Quante vie del quartiere ha chi è di turno, e se comprando questa lo completerebbe.
function groupNote(state: GameState, group: string, spaceId: string): string {
  const me = state.current;
  const streets = board.spaces.filter((sp) => sp.type === 'property' && sp.group === group);
  const mine = streets.filter((sp) => state.ownership[sp.id]?.owner === me).length;
  const own = state.ownership[spaceId];
  if (!own && mine === streets.length - 1) return `<p class="group-note good">${toolIcon('trophy')} ${t('group.wouldComplete')}</p>`;
  if (own && own.owner !== me && streets.every((sp) => state.ownership[sp.id]?.owner === own.owner)) {
    return `<p class="group-note">${t('group.completeOf', { name: escapeHtml(state.players[own.owner].name) })}</p>`;
  }
  if (mine > 0) return `<p class="group-note">${t('group.youHave', { n: mine, total: streets.length })}</p>`;
  return '';
}

export const LANDMARK_ICONS: Record<LandmarkId, string> = { fontana: toolIcon('day'), mercato: toolIcon('vault'), teatro: toolIcon('trophy') };

export function landmarkText(id: LandmarkId, group: string): string {
  const streets = board.spaces.filter((sp) => sp.type === 'property' && sp.group === group).length;
  const params = { pct: Math.round((FOUNTAIN_FACTOR - 1) * 100), amount: money(id === 'mercato' ? MARKET_HALL_PAY * streets : THEATRE_MIN_RENT) };
  return t(`landmarkText.${id}` as MsgKey, params);
}

// Quote del quartiere ed edificio speciale (regole facoltative), con i comandi per chi è di turno.
function groupExtras(state: GameState, group: string): string {
  const r = state.rules;
  if (!r?.shares && !r?.landmarks) return '';
  const ctx = { board, cards };
  const me = state.current;
  const canAct = state.phase !== 'gameOver' && !state.trade && ['roll', 'buy', 'endTurn'].includes(state.phase) && actingPlayer(state) === me;
  const parts: string[] = [];
  if (r.shares) {
    const holders = sharesOf(state, group);
    const price = sharePrice(ctx, group);
    const names = [...new Set(holders)].map((h) => {
      const n = holders.filter((x) => x === h).length;
      return `${escapeHtml(state.players[h].name)}${n > 1 ? ` ×${n}` : ''}`;
    });
    const btns: string[] = [];
    if (canAct && holders.length < SHARES_PER_GROUP) {
      btns.push(`<button data-action="buyShare" data-group="${group}" ${state.players[me].money < price ? 'disabled' : ''}>${t('shares.buy', { amount: money(price) })}</button>`);
    }
    if (canAct && holders.includes(me)) btns.push(`<button data-action="sellShare" data-group="${group}">${t('shares.sell', { amount: money(price / 2) })}</button>`);
    parts.push(`<div class="extras shares"><h4>${toolIcon('chart')} ${t('shares.title')}</h4>
      <p>${t('shares.status', { sold: holders.length, n: SHARES_PER_GROUP, price: money(price), pct: Math.round(SHARE_CUT * 100) })}${names.length ? ` ${t('shares.holders', { names: names.join(', ') })}` : ''}</p>
      ${btns.length ? `<div class="actions">${btns.join('')}</div>` : ''}</div>`);
  }
  if (r.landmarks) {
    const lm = state.landmarks?.[group];
    const cost = landmarkPrice(ctx, group);
    let body = '';
    if (lm) {
      body = `<p>${LANDMARK_ICONS[lm.id]} ${t('landmark.here', { name: t(`landmarkName.${lm.id}` as MsgKey), owner: escapeHtml(state.players[lm.owner].name), text: landmarkText(lm.id, group) })}</p>`;
      if (canAct && lm.owner === me) body += `<div class="actions"><button data-action="sellLandmark" data-group="${group}">${t('landmark.sell', { name: t(`landmarkName.${lm.id}` as MsgKey), amount: money(cost / 2) })}</button></div>`;
    } else if (canAct && ownsWholeGroup(state, ctx, me, group)) {
      body = `<ul class="landmark-pick">${LANDMARK_IDS.map(
        (id) => `<li><div class="actions"><button data-action="buildLandmark" data-group="${group}" data-landmark="${id}" ${state.players[me].money < cost ? 'disabled' : ''}>${LANDMARK_ICONS[id]} ${t('landmark.build', { name: t(`landmarkName.${id}` as MsgKey), amount: money(cost) })}</button></div><small>${landmarkText(id, group)}</small></li>`,
      ).join('')}</ul>`;
    }
    if (body) parts.push(`<div class="extras landmarks"><h4>${toolIcon('vault')} ${t('landmark.title')}</h4>${body}</div>`);
  }
  return parts.join('');
}

// Carta della casella selezionata, che compare sopra il tabellone.
export function renderSpaceCard(state: GameState, spaceId: string): string {
  const space = board.spaces.find((s) => s.id === spaceId);
  if (!space) return '';
  return `<div class="space-card" role="dialog" aria-label="${escapeHtml(spaceName(space.id))}">
    <button class="card-close" data-action="closeCard" aria-label="${t('card.close')}">${toolIcon('close')}</button>
    ${renderSpaceDetails(state, spaceId)}
  </div>`;
}

// Scheda della casella selezionata, con i comandi per il giocatore di turno.
export function renderSpaceDetails(state: GameState, spaceId: string): string {
  const space = board.spaces.find((s) => s.id === spaceId)!;
  const own = state.ownership[space.id];
  const lines: string[] = [], quick: string[] = [];
  if (space.type === 'property') {
    const labels = [t('space.land'), ...[1, 2, 3, 4].map((n) => tn('space.houses', n)), t('space.hotelCap')];
    lines.push(`<p>${t('space.priceHouse', { price: money(space.price), house: money(space.housePrice) })}</p>`);
    lines.push(`<table class="rents">${space.rent.map((r, i) => `<tr class="${own && own.houses === i ? 'now' : ''}"><td>${labels[i]}</td><td>${money(r)}</td></tr>`).join('')}</table>`);
  } else if (space.type === 'station') {
    // si mostrano solo le fermate che esistono su questo tabellone
    const stops = board.spaces.filter((sp) => sp.type === 'station').length;
    lines.push(`<p>${t('space.price', { price: money(space.price) })}</p><p>${t('space.stationRent', { n: stops, rents: space.rent.slice(0, stops).map(money).join(' / ') })}</p>`);
  } else if (space.type === 'utility') {
    lines.push(`<p>${t('space.price', { price: money(space.price) })}</p><p>${t('space.utilityRent', { a: space.diceMultiplier[0], b: space.diceMultiplier[1] })}</p>`);
  } else if (space.type === 'tax') {
    lines.push(`<p>${t('space.taxText', { amount: money(space.amount) })}</p>`);
  } else if (space.type === 'start') {
    lines.push(`<p>${t('space.startText', { amount: money(space.salary) })}</p>`);
  }
  if (own) {
    const ownerName = escapeHtml(state.players[own.owner].name);
    const rent = computeRent(state, { board, cards }, space.id, 7);
    quick.push(`<p class="owner-line">${t('space.owner')} ${playerBadge(state, own.owner, 'token')} <strong>${ownerName}</strong>${own.mortgaged ? ` (${t('space.mortgaged')})` : ''}</p>`);
    if (space.type !== 'utility') quick.push(`<p>${t('space.rentNow', { amount: money(rent) })}</p>`);
  }
  if (!own && 'price' in space) quick.push(`<p>${t('space.price', { price: money(space.price) })}</p>`);
  if (space.type === 'property') {
    const group = board.groups.find(g => g.id === space.group);
    if (group) quick.push(`<small>${escapeHtml(group.name)}${own ? ' · ' + (own.houses === HOTEL ? t('space.hotelCap') : own.houses ? tn('space.houses', own.houses) : t('space.land')) : ''}</small>`);
  }
  if (space.type === 'property' && state.phase !== 'gameOver') lines.push(groupNote(state, space.group, space.id));
  if (space.type === 'property') quick.push(groupExtras(state, space.group));

  const buttons: string[] = [];
  const canManage = own && own.owner === state.current && state.phase !== 'gameOver';
  if (canManage && 'mortgage' in space) {
    const balance = state.players[state.current].money;
    const option = (action: string, label: string, delta: number, extra = '') =>
      `<div class="property-option"><button data-action="${action}" data-space="${space.id}">${label}</button>${balancePreview(balance, balance + delta)}${extra}</div>`;
    if (space.type === 'property' && !own.mortgaged) {
      const buildPrice = heroBuildCost(state, state.current, space.housePrice);
      if (own.houses < HOTEL) buttons.push(option('build', t('btn.build', { amount: money(buildPrice) }), -buildPrice,
        `<small>${t('table.nextRent')} · ${money(projectedRent(state, { board, cards }, space.id))}</small>`));
      if (own.houses > 0) buttons.push(`<button data-action="sell" data-space="${space.id}">${t('btn.sellHouse', { amount: money(space.housePrice / 2) })}</button>`);
    }
    if (!own.mortgaged) buttons.push(option('mortgage', t('btn.mortgage', { amount: money(space.mortgage) }), space.mortgage));
    else buttons.push(option('unmortgage', t('btn.unmortgage', { amount: money(unmortgageCost(space.mortgage)) }), -unmortgageCost(space.mortgage)));
  }

  return `
    <div class="details">
      <h3>${groupColor(space) ? `<span class="dot" style="background:${groupColor(space)}"></span>${symbolHtml(space)}` : ''}${escapeHtml(spaceName(space.id))}</h3>
      ${quick.join('')}
      ${lines.some(Boolean) ? `<details class="property-details" data-panel="property-${space.id}"><summary>${t('table.spaceDetails')}</summary>${lines.join('')}</details>` : ''}
      ${buttons.length ? `<div class="actions">${buttons.join('')}</div>` : ''}
    </div>`;
}

export function renderPlayers(state: GameState, privateSeat: number | null = null): string {
  const ctx = { board, cards, rng: Math.random };
  return state.players
    .map((p) => {
      // proprietà raggruppate per quartiere come quadratini colorati: il nome si legge al tocco
      // (o passando sopra) e nella descrizione a voce
      const mine = board.spaces.filter((sp) => state.ownership[sp.id]?.owner === p.id);
      const groupsOrder = [...board.groups.map((g) => g.id), 'station', 'utility'];
      const keyOf = (sp: Space) => (sp.type === 'property' ? sp.group : sp.type);
      const owned = groupsOrder
        .map((key) => {
          const list = mine.filter((sp) => keyOf(sp) === key);
          if (!list.length) return '';
          const g = board.groups.find((x) => x.id === key);
          const full = !!g && ownsWholeGroup(state, { board, cards }, p.id, g.id);
          const squares = list
            .map((sp) => {
              const o = state.ownership[sp.id];
              const c = groupColor(sp) ?? '#8a948d';
              const label = `${spaceName(sp.id)}${o.mortgaged ? ` (${t('space.mortgaged')})` : ''}${o.houses ? `, ${housesText(o.houses)}` : ''}`;
              const mark = o.houses === 5 ? toolIcon('hotel') : o.houses ? String(o.houses) : sp.type === 'station' ? toolIcon('rail') : sp.type === 'utility' ? toolIcon('istantanea') : '';
              return `<button class="chip mini ${o.mortgaged ? 'mortgaged' : ''}" data-space="${sp.id}" style="--g:${c};color:${inkOn(c)}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">${symbolHtml(sp)}<span class="mini-mark">${mark}</span></button>`;
            })
            .join('');
          return `<span class="own-group ${full ? 'full' : ''}" ${g ? `title="${escapeHtml(g.name)}"` : ''}>${squares}</span>`;
        })
        .join('');
      const active = p.id === state.current && state.phase !== 'gameOver';
      const where = p.left ? t('player.left') : p.bankrupt ? t('player.bankrupt') : p.inJail ? `${toolIcon('lock')} ${t('player.inJail')}` : `${toolIcon('pin')} ${escapeHtml(spaceName(board.spaces[p.position].id))}`;
      return `
        <div class="player ${active ? 'active' : ''} ${p.bankrupt ? 'out' : ''}" data-seat="${p.id}" style="--c:${playerColor(p)}">
          <div class="player-head">
            ${playerBadge(state, p.id)}
            <strong>${p.isBot ? toolIcon('bot') + ' ' : ''}${escapeHtml(p.name)}</strong>
            ${active ? `<span class="badge">${t('player.onTurn')}</span>` : ''}
            ${p.team !== undefined ? `<span class="badge team">${t('team.label', { n: p.team + 1 })}</span>` : ''}
            ${state.banker === p.id && state.rules?.bankerRole ? `<span class="badge banker" title="${escapeHtml(t('banker.hint', { amount: money(BANKER_TIP) }))}">${t('banker.badge')}</span>` : ''}
            ${(p.loan ?? 0) > 0 ? `<span class="badge loan">${t('loan.badge', { amount: money(p.loan!) })}</span>` : ''}
            <span class="money ${p.money < 0 ? 'negative' : ''}" title="${t('player.cash')}">${money(p.money)}</span>
          </div>
          ${p.bankrupt || p.id !== privateSeat ? '' : financePanel(state,p.id)}
          <div class="player-meta">
            <span>${where}</span>
            ${p.bot ? `<span class="bot-kind" title="${escapeHtml(botStyleText(p.bot.style))}">${toolIcon('bot')} ${escapeHtml(botLabel(p.bot))}</span>` : ''}
            ${p.bankrupt ? '' : `<span title="${t('player.worthHint')}">${t('player.worth', { amount: money(netWorth(state, ctx, p.id)) })}</span>`}
          </div>
          ${state.rules?.heroes && !p.bankrupt ? `<div class="hero-note">${toolIcon('trophy')} ${escapeHtml(t(`hero.${heroForPlayer(p).id}` as MsgKey))}</div>` : ''}
          ${p.jailCards.length ? `<div class="status pass-card">${toolIcon('card')} ${tn('player.jailCards', p.jailCards.length)}</div>` : ''}
          ${state.secretGoals?.[p.id]?.doneRound !== undefined ? `<div class="status secret-done">${toolIcon('flag')} ${escapeHtml(t('secret.badge', { goal: t(`goal.${state.secretGoals[p.id].id}` as MsgKey) }))}</div>` : ''}
          ${owned ? `<div class="chips">${owned}</div>` : ''}
        </div>`;
    })
    .join('');
}

function renderLoanControls(state: GameState, playerId: number): string {
  if (!state.rules?.loans) return '';
  const p = state.players[playerId];
  const owed = p.loan ?? 0;
  const btns: string[] = [];
  for (const amt of LOAN_AMOUNTS) {
    if (canTakeLoan(state, playerId, amt)) {
      const debt = loanDebtFor(state, playerId, amt);
      btns.push(`<button data-action="takeLoan" data-amount="${amt}">${toolIcon('vault')} ${t('loan.borrow', { amount: money(amt), owed: money(debt) })}</button>`);
    }
  }
  if (owed > 0 && p.money > 0) {
    const part = Math.min(LOAN_INSTALLMENT, owed, p.money);
    if (part < owed && part > 0) btns.push(`<button data-action="repayLoan" data-amount="${part}">${t('loan.repay', { amount: money(part) })}</button>`);
    if (p.money >= owed) btns.push(`<button data-action="repayLoan" data-amount="${owed}">${t('loan.repayAll', { amount: money(owed) })}</button>`);
  }
  if (!btns.length && owed === 0) return '';
  return `<div class="loan-box">
    ${owed > 0 ? `<p class="loan-owed">${toolIcon('vault')} ${t('loan.owed', { amount: money(owed) })}</p>` : ''}
    ${btns.length ? `<div class="loan-actions">${btns.join('')}</div>` : ''}
  </div>`;
}

export function balancePreview(before: number, after: number, label = t('table.balanceAfter')): string {
  return `<div class="payment-preview" data-short="${after < 0}"><span>${label}</span>
    <span><strong>${money(before)}</strong> → <b>${money(after)}</b></span></div>`;
}

export function projectedRent(state: GameState, ctx: GameContext, id: string): number {
  const plot = state.ownership[id];
  const ownership = { ...state.ownership, [id]: { ...plot, houses: Math.min(HOTEL, plot.houses + 1) } };
  return computeRent({ ...state, ownership }, ctx, id, 7);
}

// Pulsanti delle azioni disponibili nella fase corrente.
export function renderTurnActions(state: GameState, opts?: { secretRevealed?: boolean; online?: boolean }): string {
  if (state.phase === 'gameOver') {
    return `<p class="winner">${seal('trophy')} ${t('turn.wins', { name: escapeHtml(state.players[state.winner!].name) })}</p>
      <button data-action="newGame">${t('btn.newGame')}</button>`;
  }
  const p = state.players[actingPlayer(state)];
  const banner = state.trade ? renderTradeOffer(state) : state.phase === 'auction' ? renderAuction(state) : '';
  if (p.isBot) return `${banner}${p.bot ? `<q class="quip">${t(`quip.${p.bot.style}`)}</q>` : ''}<p class="hint">${toolIcon('bot')} ${t('turn.thinking', { name: escapeHtml(p.name) })}</p>`;
  const b: string[] = [banner];
  if (state.trade) {
    b.push(`<button class="primary" data-action="acceptTrade">${t('btn.accept')}</button>`);
    if ((state.trade.counters ?? 0) < MAX_COUNTERS) b.push(`<button data-action="counterTrade">${t('btn.counter')}</button>`);
    b.push(`<button data-action="rejectTrade">${t('btn.reject')}</button>`);
    return b.join('');
  }
  if (state.phase === 'auction') {
    const a = state.auction!;
    if (a.secret) {
      const humans = state.players.filter((x) => !x.isBot && !x.bankrupt).length;
      const needPrivacy = !opts?.online && humans > 1 && !opts?.secretRevealed;
      if (needPrivacy) {
        b.push(`<div class="offer secret-privacy">
          <p>${toolIcon('lock')} ${t('secretAuction.privacy', { name: escapeHtml(p.name) })}</p>
          <button class="primary" data-action="revealSecretBid">${t('secretAuction.reveal', { name: escapeHtml(p.name) })}</button>
        </div>`);
      } else {
        const defVal = Math.min(MIN_BID, Math.max(p.money, 0));
        b.push(`<div class="offer secret-bid">
          <p>${t('secretAuction.prompt', { name: escapeHtml(p.name) })}</p>
          <div class="secret-bid-row">
            <input type="number" inputmode="numeric" min="0" max="${Math.max(p.money, 0)}" step="10" value="${defVal}" data-secret-bid aria-label="${t('secretAuction.title')}">
            <button class="primary" data-action="submitSecretBid">${t('secretAuction.submit')}</button>
            <button data-action="secretPass">${t('secretAuction.pass')}</button>
          </div>
        </div>`);
      }
      return b.join('');
    }
    const step = minRaise(state);
    const base = Math.max(MIN_BID, a.highestBid);
    const offsets = a.highestBid === 0 ? [0, step * 4, step * 9] : [step, step * 5, step * 10];
    for (const delta of offsets) {
      const amount = base + delta;
      b.push(`<button class="${delta === offsets[0] ? 'primary' : ''}" data-action="bid" data-amount="${amount}" ${amount <= p.money ? `aria-describedby="bid-balance-${amount}"` : ''} ${amount > p.money ? 'disabled' : ''}>
        ${t('btn.bid', { amount: money(amount) })}${amount <= p.money ? `<small id="bid-balance-${amount}" aria-hidden="true">${t('table.balanceIfWon')} · ${money(p.money - amount)}</small>` : ''}</button>`);
    }
    b.push(`<button data-action="pass">${t('btn.pass')}</button>`);
    return b.join('');
  }
  if (state.phase === 'mortgageChoice' && state.pendingMortgages?.length) {
    // riscatto dell'ipoteca all'acquisto: una casella alla volta
    const sid = state.pendingMortgages[0].spaceId;
    const space = board.spaces.find((s) => s.id === sid);
    if (space && 'mortgage' in space) {
      const keep = Math.min(transferInterest(space.mortgage), Math.max(p.money, 0));
      b.push(`<div class="offer mortgage-choice"><p>${t('mortgageChoice.prompt', { name: escapeHtml(p.name), space: escapeHtml(spaceName(sid)) })}</p></div>`);
      b.push(`<button class="primary" data-action="chooseMortgage" data-space="${sid}" data-redeem="1" ${p.money < space.mortgage ? 'disabled' : ''}>${t('btn.redeemNow', { amount: money(space.mortgage) })}</button>`);
      b.push(`<button data-action="chooseMortgage" data-space="${sid}" data-redeem="0">${t('btn.keepMortgaged', { amount: money(keep) })}</button>`);
      return b.join('');
    }
  }
  if (state.phase === 'cardChoice') {
    const card = findCard(gameCards({ board, cards }), state.pendingCard);
    if (card?.effect.kind === 'choice') {
      b.push(`<div class="offer card-choice">${printCard(card.id)}<p class="hint">${t('card.choose')}</p></div>`);
      card.effect.options.forEach((_, i) => b.push(`<button class="${i === 0 ? 'primary' : ''}" data-action="chooseCard" data-option="${i}"><span aria-hidden="true">${i ? 'B' : 'A'}</span> ${escapeHtml(cardOption(card.id, i))}</button>`));
      return b.join('');
    }
  }
  if (state.phase === 'roll') {
    if (p.inJail) {
      const fine = heroJailFine(state, p.id);
      b.push(`<div class="offer custody">
        <svg viewBox="0 0 64 48" aria-hidden="true">
          <path fill="var(--bg)" stroke="var(--gold)" d="M4 45V18Q32-12 60 18V45Z"/>
          <path fill="none" stroke="var(--muted)" stroke-width="3" d="M14 45V12M23 45V7M32 45V5M41 45V7M50 45V12M5 22H59M5 38H59"/>
          <rect x="25" y="24" width="14" height="13" rx="2" fill="var(--gold)"/>
          <path stroke="var(--wood)" stroke-width="3" d="M32 28v5"/>
        </svg>
        <div><strong>${t('ledger.jail')}</strong>
          <div>${t('decision.attempt', { n: p.jailAttempts + 1, max: MAX_JAIL_ATTEMPTS })}</div>
          <div class="attempts" aria-hidden="true">${Array.from({ length: MAX_JAIL_ATTEMPTS }, (_, i) =>
            `<i class="${i < p.jailAttempts ? 'spent' : ''}"></i>`).join('')}</div>
        </div></div>`);
      // prima la mossa principale, poi le altre affiancate sotto
      b.push(`<button class="primary" data-action="roll">${toolIcon('dice')} ${t('btn.tryDouble')}</button>`);
      b.push(`<button data-action="payJailFine" ${p.money < fine ? 'disabled' : ''}>${t('btn.payFine', { amount: money(fine) })}</button>`);
      if (p.jailCards.length) b.push(`<button data-action="useJailCard">${t('btn.useJailCard')}</button>`);
    } else {
      b.push(`<button class="primary" data-action="roll">${toolIcon('dice')} ${state.extraRoll ? t('btn.rollAgain') : t('btn.roll')}</button>`);
    }
  } else if (state.phase === 'buy') {
    const space = board.spaces[p.position];
    const price = 'price' in space ? heroBuyPrice(state, p.id, space.price) : 0;
    b.push(balancePreview(p.money, p.money - price,
      p.money < price ? t('decision.short', { amount: money(price - p.money) }) : undefined));
    b.push(`<button class="primary" data-action="buy" ${p.money < price ? 'disabled' : ''}>${t('btn.buy', { space: escapeHtml(spaceName(space.id)), amount: money(price) })}</button>`);
    b.push(`<button data-action="decline">${t('btn.decline')}</button>`);
  } else if (state.phase === 'endTurn') {
    if (p.money < 0) {
      b.push(renderDebt(state, p.id));
    } else {
      b.push(`<button class="primary" data-action="endTurn">${t('btn.endTurn')}</button>`);
    }
  }
  if ((state.phase === 'roll' || state.phase === 'endTurn') && state.players.some((o) => o.id !== p.id && !o.bankrupt)) {
    b.push(`<button data-action="openTrade">${toolIcon('trade')} ${t('btn.openTrade')}</button>`);
  }
  if (state.rules?.loans && ['roll', 'buy', 'endTurn'].includes(state.phase)) {
    b.push(renderLoanControls(state, p.id));
  }
  // bancarotta per ultima, sotto lo scambio: chi è nei guai prova prima a salvarsi
  if (state.phase === 'endTurn' && p.money < 0 && liquidationValue(state, { board, cards, rng: Math.random }, p.id) < -p.money) {
    b.push(`<button class="danger" data-action="bankrupt">${t('btn.bankrupt')}</button>`);
  }
  return b.join('');
}

const DIE = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
// Puntini di ogni faccia nella griglia 3×3 del dado (1 = in alto a sinistra, 9 = in basso a destra).
const PIPS: number[][] = [[], [5], [1, 9], [1, 5, 9], [1, 3, 7, 9], [1, 3, 5, 7, 9], [1, 3, 4, 6, 7, 9]];
function die(v: number): string {
  return `<span class="die" data-v="${v}" aria-hidden="true">${PIPS[v].map((n) => `<i class="pip p${n}"></i>`).join('')}</span>`;
}
// Due dadi veri disegnati con il CSS; il lettore di schermo legge i simboli dei dadi.
export function renderDice(state: GameState): string {
  if (!state.lastRoll) return '';
  const [a, b] = state.lastRoll;
  return `<span class="dice">${die(a)}${die(b)}<span class="sr-only">${DIE[a]}${DIE[b]}</span></span>`;
}

function spaceNames(ids: string[]): string {
  return ids.map((id) => escapeHtml(spaceName(id))).join(', ');
}

function sideText(side: TradeSide): string {
  const parts: string[] = [];
  if (side.money) parts.push(money(side.money));
  if (side.spaces.length) parts.push(spaceNames(side.spaces));
  if (side.jailCards) parts.push(`${toolIcon('card')} ${t('trade.jailCardLabel')}${side.jailCards > 1 ? ` ×${side.jailCards}` : ''}`);
  if (side.shares?.length) {
    const names = side.shares.map((gid) => escapeHtml(board.groups.find((g) => g.id === gid)?.name ?? gid));
    parts.push(`${toolIcon('chart')} ${names.join(', ')}`);
  }
  return parts.join(' + ') || t('trade.nothing');
}

function renderTradeOffer(state: GameState): string {
  const tr = state.trade!;
  const from = escapeHtml(state.players[tr.from].name);
  const to = escapeHtml(state.players[tr.to].name);
  return `<div class="offer trade-offer">
    <h4>${tr.counters ? `${t('trade.counterTitle', { from, to })}` : `${toolIcon('trade')} ${t('trade.offerTitle', { from, to })}`}</h4>
    <div class="offer-cols trade-facts">
      <div><strong>${t('trade.recapGive')}</strong><small>${to} → ${from}</small>${sideText(tr.get)}</div>
      <div><strong>${t('trade.recapGet')}</strong><small>${from} → ${to}</small>${sideText(tr.give)}</div>
    </div>
    ${tradeSummaryHtml(state, tr)}
  </div>`;
}

// Pannello del debito: quanto manca, cosa si può vendere o ipotecare e quanto rende.
// La bancarotta compare solo quando nemmeno vendendo tutto si arriva a coprire il debito.
function renderDebt(state: GameState, playerId: number): string {
  const ctx = { board, cards, rng: Math.random };
  const debt = -state.players[playerId].money;
  const available = liquidationValue(state, ctx, playerId);
  const owe = state.creditor === null ? t('debt.oweBank', { amount: money(debt) }) : t('debt.owe', { amount: money(debt), name: escapeHtml(state.players[state.creditor].name) });
  if (available < debt) {
    return `<div class="debt-panel">
      <p class="warning">${owe}</p>
      <p>${t('debt.notEnough', { amount: money(available) })}</p>
      <p class="hint">${t('debt.tryTrade')}</p>
    </div>`;
  }
  const options = debtOptions(state, ctx, playerId)
    .map(({ action, gain }) => {
      if (action.type === 'sellShare' || action.type === 'sellLandmark') {
        const label = action.type === 'sellShare' ? t('debt.sellShare', { group: action.group }) : t('debt.sellLandmark', { group: action.group });
        return `<li><button data-action="${action.type}" data-group="${action.group}">${escapeHtml(label)} <strong>+${money(gain)}</strong></button></li>`;
      }
      const id = 'spaceId' in action ? action.spaceId : '';
      const name = escapeHtml(spaceName(id));
      const label = action.type === 'sell' ? t('debt.sellOn', { space: name }) : t('debt.mortgage', { space: name });
      return `<li><button data-action="${action.type}" data-space="${id}">${label} <strong>+${money(gain)}</strong></button></li>`;
    })
    .join('');
  return `<div class="debt-panel">
    <p class="warning">${owe}</p>
    <p>${t('debt.canRaise', { amount: money(available) })}</p>
    <button class="primary" data-action="coverDebt">${t('btn.coverDebt')}</button>
    <ul class="debt-options">${options}</ul>
  </div>`;
}

// Scala monetaria condivisa. Nessun conto alla rovescia nelle aste senza scadenza.
function bidScale(bid: number, price: number, leader?: string) {
  const scale = Math.max(1, price, bid);
  return `<div class="bid-scale">
    <span>${t('decision.list')}</span><b>${money(price)}</b>
    <i aria-hidden="true" style="--ratio:${price / scale}"></i>
    <span>${leader ? t('auction.highest').replace(/:$/, '') : t('decision.bid')}</span><b>${leader ?? money(bid)}</b>
    <i aria-hidden="true" style="--ratio:${bid / scale}"></i>
  </div>`;
}

function renderAuction(state: GameState): string {
  const a = state.auction!;
  const space = board.spaces.find((s) => s.id === a.spaceId)!;
  if (a.secret) {
    const done = Object.keys(a.sealedBids ?? {}).length;
    return `<div class="offer auction">${gavel}
      <h4>${t('secretAuction.title')} · ${escapeHtml(spaceName(space.id))} ${'price' in space ? `(${t('auction.value', { amount: money(space.price) })})` : ''}</h4>
      <p>${t('secretAuction.progress', { done, all: a.bidders.length })}</p>
      <progress aria-label="${t('secretAuction.title')}" max="${a.bidders.length}" value="${done}"></progress>
    </div>`;
  }
  const minimum = a.highestBid + minRaise(state);
  const bidder = state.players[actingPlayer(state)];
  const leader = a.highestBidder === null ? t('auction.noBid') : t('auction.bidBy', { amount: money(a.highestBid), name: escapeHtml(state.players[a.highestBidder].name) });
  const turn = escapeHtml(state.players[a.bidders[a.turn]].name);
  return `<div class="offer auction">${gavel}
    <h4>${t('auction.title', { space: escapeHtml(spaceName(space.id)) })} ${'price' in space ? `(${t('auction.value', { amount: money(space.price) })})` : ''}</h4>
    ${a.highestBid > 0 && 'price' in space
      ? bidScale(a.highestBid, space.price, leader)
      : `<p class="bid-price">${t('auction.highest')} <strong>${leader}</strong></p>`}
    <div class="auction-amounts"><span>${t('table.minBid')} <b>${money(minimum)}</b></span>
      ${!bidder.isBot && bidder.money >= minimum ? balancePreview(bidder.money, bidder.money - minimum, t('table.balanceIfWon')) : ''}</div>
    <div class="bid-seats" aria-hidden="true">${a.bidders.map((id) => `<span class="${a.highestBidder === id ? 'leading' : ''}">${playerBadge(state,id)}</span>`).join('')}</div>
    <p>${t('turn.of', { name: `<strong>${turn}</strong>` })} · ${t('auction.bidders', { names: a.bidders.map((id) => escapeHtml(state.players[id].name)).join(', ') })}</p>
  </div>`;
}

// Riepilogo fisso in fondo al modulo dello scambio: cosa si dà e cosa si riceve.
export function tradeRecapHtml(d: { give: TradeSide; get: TradeSide }): string {
  return `<span><strong>${t('trade.recapGive')}</strong>${sideText(d.give)}</span><span><strong>${t('trade.recapGet')}</strong>${sideText(d.get)}</span>`;
}

// Modulo per preparare uno scambio: si scelgono il giocatore, le caselle e i soldi.
function financePanel(state:GameState,id:number){
  const p=state.players[id];
  const risk=rentExposure(state,{board,cards},id,3);
  const rate=Math.min(LOAN_INSTALLMENT,p.loan??0);
  return `<details class="finance" data-panel="finance-${id}"><summary>${t('studio.reserve')} · ${money(p.money-rate-risk.expected)}</summary>
    <div><strong>${t('studio.next')}</strong>
    <span>${t('studio.rent')} ≈ ${money(risk.expected)}</span>
    <span>${t('studio.installment')} · ${money(rate)}</span>
    <section data-outlook="${id}"></section>
    <input type="range" min="90" max="240" value="140" aria-label="${t('studio.expand')}" data-resize-finance></div></details>`;
}

export interface TradeDraft {
  to: number;
  give: TradeSide;
  get: TradeSide;
  // risposta a uno scambio ricevuto: chi scrive è il destinatario, e l'altro non si cambia
  counter?: boolean;
}

// Chi completa quale quartiere se lo scambio va in porto: la cosa da guardare prima di accettare.
export function tradeSummaryHtml(state: GameState, offer: { from: number; to: number; give: TradeSide; get: TradeSide }): string {
  const balances=[offer.from,offer.to].map((id,i)=>{
    const give=i?offer.get:offer.give, get=i?offer.give:offer.get;
    const fee=interestOn(state,{board,cards},get.spaces);
    const p=state.players[id];
    return `<div>${escapeHtml(p.name)} · ${money(p.money)} → <b>${money(p.money-give.money+get.money-fee)}</b>${fee?' · '+t('studio.interest')+' '+money(fee):''}</div>`;
  }).join('');
  const comparison=`<div class="trade-delta"><strong>${t('studio.balance')}</strong>${balances}</div>`;
  const done = tradeCompletions(state, { board, cards }, offer);
  if (!done.length) return comparison+`<p class="trade-note">${t('trade.noCompletion')}</p>${tradeVerdictHtml(state, offer)}`;
  return comparison+done
    .map((d) => {
      const g = board.groups.find((x) => x.id === d.group)!;
      return `<p class="trade-note complete" style="--g:${g.color}">${t('trade.completes', { name: `<strong>${escapeHtml(state.players[d.player].name)}</strong>`, group: `<strong>${escapeHtml(g.name)}</strong>` })}</p>`;
    })
    .join('') + tradeVerdictHtml(state, offer);
}

// Parere del banchiere (o del banchiere di turno, se c'è) su uno scambio tra persone:
// guarda se chi lo riceve, ragionando bene, lo accetterebbe.
export function tradeVerdictHtml(state: GameState, offer: { from: number; to: number; give: TradeSide; get: TradeSide }): string {
  const empty = (x: TradeSide) => !x.money && !x.spaces.length && !(x.jailCards ?? 0) && !(x.shares?.length ?? 0);
  if (empty(offer.give) && empty(offer.get)) return '';
  if (state.players[offer.to]?.isBot) return '';
  let verdict: 'fair' | 'unfair';
  try {
    verdict = tradeVerdict(state, { board, cards }, offer);
  } catch {
    return '';
  }
  const banker = state.rules?.bankerRole && state.banker != null ? state.players[state.banker] : null;
  const who = banker ? `${escapeHtml(banker.name)} (${t('banker.badge')})` : t('fair.banker');
  return `<p class="trade-verdict ${verdict}">${toolIcon('trade')} <strong>${who}</strong>: ${t(verdict === 'fair' ? 'fair.fair' : 'fair.unfair', { name: escapeHtml(state.players[offer.to].name) })}</p>`;
}

function tradeableSpaces(state: GameState, owner: number): string[] {
  return Object.entries(state.ownership)
    .filter(([id, o]) => {
      if (o.owner !== owner) return false;
      const sp = board.spaces.find((s) => s.id === id)!;
      if (sp.type !== 'property') return true;
      return board.spaces.every((g) => g.type !== 'property' || g.group !== sp.group || (state.ownership[g.id]?.houses ?? 0) === 0);
    })
    .map(([id]) => id);
}

export function renderTradeEditor(state: GameState, d: TradeDraft, error = ''): string {
  const me = state.players[d.counter && state.trade ? state.trade.to : state.current];
  const others = state.players.filter((o) => o.id !== me.id && !o.bankrupt);
  const list = (owner: number, side: 'give' | 'get') => {
    const ids = tradeableSpaces(state, owner);
    if (!ids.length) return `<p class="hint">${t('trade.noSpaces')}</p>`;
    const chosen = side === 'give' ? d.give.spaces : d.get.spaces;
    // vie raggruppate per quartiere, ognuna come una pastiglia del suo colore da toccare
    const spaces = ids.map((id) => board.spaces.find((s) => s.id === id)!);
    const keys = [...new Set(spaces.map((sp) => (sp.type === 'property' ? sp.group : 'other')))];
    return keys
      .map((key) => {
        const g = board.groups.find((x) => x.id === key);
        const pills = spaces
          .filter((sp) => (sp.type === 'property' ? sp.group : 'other') === key)
          .map((sp) => {
            const c = groupColor(sp) ?? '#8a948d';
            return `<label class="pick pill" style="--g:${c}"><input type="checkbox" data-trade="${side}-space" value="${sp.id}" ${chosen.includes(sp.id) ? 'checked' : ''}>
              <span class="dot" style="background:${c}"></span>${symbolHtml(sp)}<span>${escapeHtml(spaceName(sp.id))}${state.ownership[sp.id].mortgaged ? ` (${t('space.mortgaged')})` : ''}</span></label>`;
          })
          .join('');
        return `<div class="trade-group"><small class="trade-group-name">${g ? escapeHtml(g.name) : t('trade.otherSpaces')}</small><div class="trade-pills">${pills}</div></div>`;
      })
      .join('');
  };
  const extras = (owner: number, side: 'give' | 'get') => {
    const p = state.players[owner];
    const draftSide = side === 'give' ? d.give : d.get;
    const out: string[] = [];
    if (p.jailCards.length > 0) {
      out.push(`<label class="row">${toolIcon('card')} ${t('trade.jailCards', { n: p.jailCards.length })} <input type="number" inputmode="numeric" min="0" max="${p.jailCards.length}" step="1" value="${draftSide.jailCards ?? 0}" data-trade="${side}-jail"></label>`);
    }
    if (state.rules?.shares) {
      const ownedShares: string[] = [];
      for (const g of board.groups) {
        const count = sharesOf(state, g.id).filter((h) => h === owner).length;
        for (let k = 0; k < count; k++) ownedShares.push(g.id);
      }
      if (ownedShares.length) {
        const remaining = [...(draftSide.shares ?? [])];
        const boxes = ownedShares
          .map((gid) => {
            const idx = remaining.indexOf(gid);
            const checked = idx >= 0;
            if (checked) remaining.splice(idx, 1);
            const g = board.groups.find((x) => x.id === gid);
            return `<label class="pick"><input type="checkbox" data-trade="${side}-share" value="${gid}" ${checked ? 'checked' : ''}><span class="dot" style="background:${g?.color ?? '#999'}"></span>${toolIcon('chart')} ${escapeHtml(g?.name ?? gid)}</label>`;
          })
          .join('');
        out.push(`<div class="trade-shares"><small>${t('trade.shares')}</small>${boxes}</div>`);
      }
    }
    return out.join('');
  };
  const other = state.players[d.to];
  return `<form class="trade-editor" id="trade-form">
    <h4>${d.counter ? `${t('trade.counterTo', { name: escapeHtml(other.name) })}` : `${toolIcon('trade')} ${t('trade.proposeTitle')}`}</h4>
    ${d.counter ? `<p class="hint">${t('trade.counterHint')}</p>` : `<label class="row">${t('trade.with')}
      <select data-trade="to">${others.map((o) => `<option value="${o.id}" ${o.id === d.to ? 'selected' : ''}>${o.isBot ? toolIcon('bot') + ' ' : ''}${escapeHtml(o.name)}</option>`).join('')}</select>
    </label>`}
    <div class="trade-cols">
      <fieldset><legend>${t('trade.youGive')}</legend>
        ${list(me.id, 'give')}
        <label class="row">${t('trade.money')} <input type="number" inputmode="numeric" min="0" max="${Math.max(me.money, 0)}" step="10" value="${d.give.money}" data-trade="give-money"></label>
        ${extras(me.id, 'give')}
      </fieldset>
      <fieldset><legend>${t('trade.youAsk', { name: escapeHtml(other.name) })}</legend>
        ${list(other.id, 'get')}
        <label class="row">${t('trade.money')} <input type="number" inputmode="numeric" min="0" max="${Math.max(other.money, 0)}" step="10" value="${d.get.money}" data-trade="get-money"></label>
        ${extras(other.id, 'get')}
      </fieldset>
    </div>
    ${d.counter ? '' : `<button type="button" class="link fair-trade" data-action="fairTrade">${t('fair.button')}</button>
      <button type="button" data-action="compareTrades">${t('studio.compare')}</button>
      <section data-options aria-live="polite"></section>`}
    <div data-trade-summary aria-live="polite">${tradeSummaryHtml(state, { from: me.id, to: d.to, give: d.give, get: d.get })}</div>
    <div class="draft-actions"><button type="button" data-action="saveDraft">${t('studio.draft')}</button>
      <button type="button" data-action="restoreDraft">${t('studio.restore')}</button></div>
    <div class="trade-foot">
      <p class="trade-recap" data-trade-recap aria-live="polite">${tradeRecapHtml(d)}</p>
      ${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}
      <div class="actions">
        <button class="primary" type="submit">${d.counter ? t('btn.sendCounter') : t('btn.propose')}</button>
        <button type="button" data-action="closeTrade">${t('btn.cancel')}</button>
      </div>
    </div>
  </form>`;
}

// Panoramica live della partita: tabella comparativa di patrimoni, liquidità, prestiti, quartieri e stato.
export function renderOverviewModal(state: GameState): string {
  const ctx = { board, cards };
  const rows = state.players
    .map((p) => {
      const props = Object.values(state.ownership).filter((o) => o.owner === p.id).length;
      const groups = completeGroups(state, ctx, p.id);
      const worth = p.bankrupt ? 0 : netWorth(state, ctx, p.id);
      const status = p.bankrupt ? t('overview.bankrupt') : p.inJail ? `${toolIcon('lock')} ${t('overview.inJail')}` : t('overview.active');
      return `<tr class="${p.bankrupt ? 'out' : ''}">
        <td>${playerBadge(state, p.id, 'token')} <strong>${p.isBot ? toolIcon('bot') + ' ' : ''}${escapeHtml(p.name)}</strong></td>
        <td>${money(p.money)}</td>
        ${state.rules?.loans ? `<td>${money(p.loan ?? 0)}</td>` : ''}
        <td><strong>${money(worth)}</strong></td>
        <td>${groups}</td>
        <td>${props}</td>
        <td>${status}</td>
      </tr>`;
    })
    .join('');
  return `<div class="modal-backdrop" data-action="closeModal">
    <div class="info-modal" role="dialog" aria-modal="true" aria-label="${t('overview.title')}" data-modal-box>
      <div class="info-modal-head">
        <h3>${toolIcon('chart')} ${t('overview.title')}</h3>
        <button type="button" class="card-close" data-action="closeModal" aria-label="${t('btn.close')}">${toolIcon('close')}</button>
      </div>
      <div class="overview-wrap">
        <table class="overview-table">
          <thead><tr>
            <th>${t('overview.player')}</th>
            <th>${t('overview.cash')}</th>
            ${state.rules?.loans ? `<th>${t('overview.loan')}</th>` : ''}
            <th>${t('overview.worth')}</th>
            <th>${t('overview.groups')}</th>
            <th>${t('overview.props')}</th>
            <th>${t('overview.status')}</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    </div>
  </div>`;
}

// Legenda delle scorciatoie da tastiera disponibili durante la partita.
export function renderShortcutsModal(): string {
  const rows: [string, MsgKey][] = [
    ['R / Space', 'shortcuts.roll'],
    ['B', 'shortcuts.buy'],
    ['A', 'shortcuts.decline'],
    ['E', 'shortcuts.endTurn'],
    ['T', 'shortcuts.trade'],
    ['O', 'shortcuts.overview'],
    ['C', 'shortcuts.advice'],
    ['?', 'shortcuts.help'],
    ['Esc', 'shortcuts.close'],
  ];
  return `<div class="modal-backdrop" data-action="closeModal">
    <div class="info-modal shortcuts-modal" role="dialog" aria-modal="true" aria-label="${t('shortcuts.title')}" data-modal-box>
      <div class="info-modal-head">
        <h3>⌨️ ${t('shortcuts.title')}</h3>
        <button type="button" class="card-close" data-action="closeModal" aria-label="${t('btn.close')}">${toolIcon('close')}</button>
      </div>
      <ul class="shortcuts-list">
        ${rows.map(([key, msg]) => `<li><kbd>${key}</kbd><span>${t(msg)}</span></li>`).join('')}
      </ul>
    </div>
  </div>`;
}

// "Difficile · Collezionista": livello e carattere di un computer.
export function botLabel(b: BotProfile): string {
  const level = BOT_LEVELS.some((l) => l.id === b.level) ? t(`bot.level.${b.level}` as MsgKey) : '';
  const style = BOT_STYLES.find((x) => x.id === b.style);
  return style && style.id !== 'equilibrato' ? `${level} · ${t(`bot.style.${style.id}` as MsgKey)}` : level;
}

export function botStyleText(style: string): string {
  return BOT_STYLES.some((x) => x.id === style) ? t(`bot.styleText.${style}` as MsgKey) : '';
}
