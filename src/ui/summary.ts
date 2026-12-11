// Riepilogo di fine partita (classifica, premi, grafico) e classifica tra amici salvata nel browser.
// Le funzioni che calcolano non usano il DOM, così si possono provare con i test.
import { emptyStats, netWorth, type GameContext, type GameState, type PlayerStats } from '../engine';
import { board } from '../data';
import { playerColor } from './characters';
import { escapeHtml as esc } from './view';
import { t, tn } from '../i18n';

// il simbolo si legge al momento: cambia col tabellone
const SYMBOL = () => board.currency.symbol;

function statsOf(state: GameState, id: number): PlayerStats {
  return state.stats?.[id] ?? emptyStats();
}

// Ordine finale: il vincitore, poi chi è rimasto in gioco per patrimonio, poi chi è fallito più tardi.
export function standings(state: GameState, ctx: GameContext): number[] {
  const worth = (id: number) => (state.players[id].bankrupt ? -1 : netWorth(state, ctx, id));
  return state.players
    .map((p) => p.id)
    .sort((a, b) => {
      if (a === state.winner) return -1;
      if (b === state.winner) return 1;
      const wa = worth(a);
      const wb = worth(b);
      if (wa !== wb) return wb - wa;
      return (statsOf(state, b).bankruptRound ?? 0) - (statsOf(state, a).bankruptRound ?? 0);
    });
}

export interface Award {
  emoji: string;
  title: string;
  playerId: number;
  detail: string;
}

// Guadagno da metà partita alla fine, per chi a metà partita era dietro al primo e non è fallito.
function comebackValue(state: GameState, id: number): number {
  const h = state.history ?? [];
  if (h.length < 3 || state.players[id]?.bankrupt) return 0;
  const mid = h[Math.floor(h.length / 2)] ?? [];
  const end = h[h.length - 1] ?? [];
  const midVal = mid[id] ?? 0;
  if (midVal >= Math.max(0, ...mid)) return 0;
  return Math.max(0, (end[id] ?? 0) - midVal);
}

// Case e palazzi in piedi sulle proprietà del giocatore a fine partita.
function housesOwned(state: GameState, id: number): number {
  return Object.values(state.ownership ?? {}).reduce((sum, o) => (o.owner === id ? sum + o.houses : sum), 0);
}

// Giri giocati: chi fallisce si ferma al giro della bancarotta, chi resta arriva all'ultimo giro.
function touristRounds(state: GameState, id: number): number {
  if (state.round <= 1) return 0;
  return state.players[id]?.bankrupt ? (statsOf(state, id).bankruptRound ?? 0) : state.round;
}

// Somma delle oscillazioni di patrimonio per chi ha avuto almeno una salita e almeno una discesa.
function rollercoasterValue(state: GameState, id: number): number {
  const h = state.history ?? [];
  let up = false;
  let down = false;
  let total = 0;
  for (let i = 1; i < h.length; i++) {
    const d = (h[i][id] ?? 0) - (h[i - 1][id] ?? 0);
    if (d > 0) up = true;
    if (d < 0) down = true;
    total += Math.abs(d);
  }
  return up && down ? total : 0;
}

// Premi simpatici: a chi ha fatto di più in ogni categoria (solo con un vincitore chiaro; al massimo 6).
export function awards(state: GameState): Award[] {
  const defs: { emoji: string; title: string; value: (id: number, s: PlayerStats) => number; detail: (n: number) => string }[] = [
    { emoji: '💰', title: t('award.rent'), value: (_id, s) => s.rentReceived, detail: (n) => t('award.rentText', { amount: `${SYMBOL()} ${n}` }) },
    { emoji: '🏗️', title: t('award.builder'), value: (_id, s) => s.built, detail: (n) => tn('award.builderText', n) },
    { emoji: '🛒', title: t('award.collector'), value: (_id, s) => s.bought, detail: (n) => tn('award.collectorText', n) },
    { emoji: '🤝', title: t('award.trader'), value: (_id, s) => s.trades, detail: (n) => tn('award.traderText', n) },
    { emoji: '🎲', title: t('award.lucky'), value: (_id, s) => s.doubles, detail: (n) => tn('award.luckyText', n) },
    { emoji: '💸', title: t('award.giver'), value: (_id, s) => s.rentPaid + s.taxesPaid, detail: (n) => t('award.giverText', { amount: `${SYMBOL()} ${n}` }) },
    { emoji: '🚓', title: t('award.jail'), value: (_id, s) => s.jailVisits, detail: (n) => tn('award.jailText', n) },
    { emoji: '🚀', title: t('award.comeback'), value: (id) => comebackValue(state, id), detail: (n) => t('award.comebackText', { amount: `${SYMBOL()} ${n}` }) },
    { emoji: '🧱', title: t('award.goldenBrick'), value: (id) => housesOwned(state, id), detail: (n) => tn('award.goldenBrickText', n) },
    { emoji: '🧳', title: t('award.tourist'), value: (id) => touristRounds(state, id), detail: (n) => tn('award.touristText', n) },
    { emoji: '🧾', title: t('award.taxes'), value: (_id, s) => s.taxesPaid, detail: (n) => t('award.taxesText', { amount: `${SYMBOL()} ${n}` }) },
    { emoji: '🎢', title: t('award.rollercoaster'), value: (id) => rollercoasterValue(state, id), detail: (n) => t('award.rollercoasterText', { amount: `${SYMBOL()} ${n}` }) },
  ];
  const valid: { award: Award; gap: number }[] = [];
  for (const d of defs) {
    const scores = state.players.map((p) => ({ id: p.id, v: d.value(p.id, statsOf(state, p.id)) })).sort((a, b) => b.v - a.v);
    const first = scores[0];
    const second = Math.max(0, scores[1]?.v ?? 0);
    if (first && first.v > 0 && first.v > second) {
      valid.push({
        award: { emoji: d.emoji, title: d.title, playerId: first.id, detail: d.detail(first.v) },
        gap: first.v - second,
      });
    }
  }
  const chosen = valid.length > 6 ? [...valid].sort((a, b) => b.gap - a.gap).slice(0, 6) : valid;
  return chosen.map((x) => x.award);
}

// Grafico a linee del patrimonio giro per giro (SVG, si adatta alla larghezza).
function chartSvg(state: GameState): string {
  const h = state.history ?? [];
  if (h.length < 2) return '';
  const W = 300;
  const H = 140;
  const pad = 6;
  const max = Math.max(1, ...h.flat());
  const x = (i: number) => pad + (i / (h.length - 1)) * (W - pad * 2);
  const y = (v: number) => H - pad - (v / max) * (H - pad * 2);
  const lines = state.players
    .map((p) => {
      const pts = h.map((row, i) => `${x(i).toFixed(1)},${y(row[p.id] ?? 0).toFixed(1)}`).join(' ');
      return `<polyline points="${pts}" fill="none" stroke="${playerColor(p)}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
    })
    .join('');
  return `<figure class="chart">
      <figcaption>${t('chart.caption')}</figcaption>
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${t('chart.label', { n: h.length - 1 })}">
        <line x1="${pad}" y1="${H - pad}" x2="${W - pad}" y2="${H - pad}" class="axis"/>
        ${lines}
      </svg>
      <div class="chart-scale"><span>${t('chart.start')}</span><span>${t('chart.max', { amount: `${SYMBOL()} ${max}` })}</span><span>${t('chart.end')}</span></div>
    </figure>`;
}

// Cronaca dei momenti salienti della partita (puro: usata anche per la copia negli appunti).
export function extractHighlights(state: GameState, ctx: GameContext, boardName?: string): string[] {
  const lines: string[] = [];
  if (boardName) lines.push(t('chronicle.turns', { board: boardName, rounds: state.round }));
  if (state.winner !== null && state.players[state.winner]) {
    const w = state.players[state.winner];
    lines.push(t('chronicle.winner', { name: w.name, rounds: state.round, worth: `${SYMBOL()} ${netWorth(state, ctx, w.id)}` }));
  }
  const topRent = state.players
    .map((p) => ({ p, v: statsOf(state, p.id).rentReceived }))
    .sort((a, b) => b.v - a.v)[0];
  if (topRent && topRent.v > 0) lines.push(t('chronicle.topRent', { name: topRent.p.name, amount: `${SYMBOL()} ${topRent.v}` }));
  const topBuilder = state.players
    .map((p) => ({ p, v: statsOf(state, p.id).built }))
    .sort((a, b) => b.v - a.v)[0];
  if (topBuilder && topBuilder.v > 0) lines.push(t('chronicle.topBuilder', { name: topBuilder.p.name, n: topBuilder.v }));
  const bankrupts = state.players
    .filter((p) => p.bankrupt)
    .map((p) => ({ p, round: statsOf(state, p.id).bankruptRound ?? state.round }))
    .sort((a, b) => a.round - b.round);
  for (const b of bankrupts) lines.push(t('chronicle.bankrupt', { name: b.p.name, round: b.round }));
  const totalTrades = Math.floor(state.players.reduce((sum, p) => sum + statsOf(state, p.id).trades, 0) / 2);
  if (totalTrades > 0) lines.push(t('chronicle.trades', { n: totalTrades }));
  if (!lines.length) lines.push(t('chronicle.empty'));
  return lines;
}

export function renderChronicle(state: GameState, ctx: GameContext, boardName?: string): string {
  const items = extractHighlights(state, ctx, boardName);
  return `<div class="chronicle">
      <h4>📰 ${t('chronicle.title')}</h4>
      <ul class="chronicle-list">${items.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>
      <button type="button" data-action="copyChronicle">${t('chronicle.copy')}</button>
    </div>`;
}

// `extra`: il titolo scelto da chi gioca qui (per posto) e i traguardi appena raggiunti.
export function renderSummary(
  state: GameState,
  ctx: GameContext,
  extra?: { titles?: Record<number, string>; unlocked?: { icon: string; title: string; prize: string }[]; canReplay?: boolean; canRematch?: boolean; boardName?: string },
): string {
  // medaglie per i primi tre, poi la posizione (fino all'8°)
  const medals = ['🥇', '🥈', '🥉'];
  const order = standings(state, ctx);
  const rows = order
    .map((id, rank) => {
      const p = state.players[id];
      const st = statsOf(state, id);
      const what = p.bankrupt ? t('summary.bankruptAt', { n: st.bankruptRound ?? '?' }) : t('summary.worth', { amount: `${SYMBOL()} ${netWorth(state, ctx, id)}` });
      return `<li><span class="medal">${medals[rank] ?? `${rank + 1}°`}</span><span class="token" style="background:${playerColor(p)}"></span>
        <strong>${p.isBot ? '🤖 ' : ''}${esc(p.name)}</strong>${extra?.titles?.[id] ? `<span class="player-title">${esc(extra.titles[id])}</span>` : ''}<span class="what">${what}</span></li>`;
    })
    .join('');
  const prizes = awards(state)
    .map((a) => `<li><span class="award-emoji">${a.emoji}</span><div><strong>${a.title}</strong>: ${esc(state.players[a.playerId].name)}<br><small>${a.detail}</small></div></li>`)
    .join('');
  const showRematch = extra?.canRematch !== false;
  return `<section class="summary">
      <h4>${t('summary.title')} · ${tn('summary.rounds', state.round)}</h4>
      <ol class="standings">${rows}</ol>
      ${chartSvg(state)}
      ${prizes ? `<h4>${t('summary.awards')}</h4><ul class="awards">${prizes}</ul>` : ''}
      ${renderChronicle(state, ctx, extra?.boardName)}
      ${
        extra?.unlocked?.length
          ? `<h4>🎖️ ${t(extra.unlocked.length === 1 ? 'goals.new' : 'goals.newMany')}</h4><ul class="awards new-goals">${extra.unlocked
              .map((u) => `<li><span class="award-emoji">${u.icon}</span><div><strong>${esc(u.title)}</strong><br><small>${esc(u.prize)}</small></div></li>`)
              .join('')}</ul>`
          : ''
      }
      <div class="summary-actions">
        ${showRematch ? `<button type="button" class="primary" data-action="rematch">${t('summary.rematch')}</button>` : ''}
        <button type="button" data-action="share">${t('share.button')}</button>
        ${extra?.canReplay ? `<button type="button" data-action="replay">${t('replay.button')}</button>` : ''}
      </div>
    </section>`;
}

// ---------- classifica tra amici ----------

export interface LeaderEntry {
  name: string;
  isBot: boolean;
  played: number;
  wins: number;
  // miglior patrimonio a fine partita
  best: number;
}

// Aggiunge il risultato di una partita finita alla classifica (restituisce una nuova lista).
export function addResult(entries: LeaderEntry[], state: GameState, ctx: GameContext): LeaderEntry[] {
  const next = entries.map((e) => ({ ...e }));
  for (const p of state.players) {
    const key = p.name.trim().toLowerCase();
    let e = next.find((x) => x.name.trim().toLowerCase() === key && x.isBot === p.isBot);
    if (!e) {
      e = { name: p.name.trim(), isBot: p.isBot, played: 0, wins: 0, best: 0 };
      next.push(e);
    }
    e.played++;
    if (p.id === state.winner) e.wins++;
    if (!p.bankrupt) e.best = Math.max(e.best, netWorth(state, ctx, p.id));
  }
  return sortLeaderboard(next);
}

export function sortLeaderboard(entries: LeaderEntry[]): LeaderEntry[] {
  return [...entries].sort((a, b) => b.wins - a.wins || b.wins / b.played - a.wins / a.played || b.best - a.best);
}

export function renderLeaderboard(entries: LeaderEntry[]): string {
  if (!entries.length) return '';
  const rows = entries
    .slice(0, 10)
    .map(
      (e, i) => `<tr><td>${i + 1}</td><td>${e.isBot ? '🤖 ' : ''}${esc(e.name)}</td><td>${e.wins}</td><td>${e.played}</td><td>${SYMBOL()} ${e.best}</td></tr>`,
    )
    .join('');
  return `<details class="leaderboard">
      <summary>🏆 ${t('leader.title')}</summary>
      <table>
        <thead><tr><th>#</th><th>${t('leader.name')}</th><th>${t('leader.wins')}</th><th>${t('leader.games')}</th><th>${t('leader.best')}</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <button type="button" class="link" data-reset-leaderboard>${t('leader.reset')}</button>
    </details>`;
}
