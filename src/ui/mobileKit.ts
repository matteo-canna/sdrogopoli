// Comodità per giocare dal telefono (pezzo di codice a parte: si scarica quando parte una partita).
// - Cantiere: un pulsante "Costruisci" nel pannello del turno apre l'elenco dei tuoi quartieri
//   completi, con + e − per ogni via e "+1 casa a tutto il quartiere" in un tocco. Prima si
//   costruiva solo toccando una casellina del tabellone alla volta, e sul telefono non si capiva.
// - Tasto Indietro: chiude la finestra aperta (scambio, cantiere, scheda, giocatori) invece di
//   uscire dal gioco; a finestre chiuse chiede un secondo tocco prima di lasciare la partita.
// - Schermo acceso: durante la partita il telefono non si spegne mentre giocano gli altri.
import { applyAction, heroBuildCost, HOTEL, ownsWholeGroup, type GameContext, type GameState, type PropertySpace } from '../engine';
import { getLang, groupName, spaceName, type Lang } from '../i18n';
import { balancePreview, escapeHtml, projectedRent } from './view';
import { t } from '../i18n';
import './styles/turn.css';

// Testi nelle tre lingue (qui e non nei cataloghi, per non appesantire l'avvio).
const TEXTS: Record<Lang, Record<string, string>> = {
  it: {
    open: 'Costruisci',
    title: 'Cantiere',
    hint: 'Le case si costruiscono in modo uniforme: prima su ogni via del quartiere, poi la seconda.',
    group: '+1 casa a tutto il quartiere ({amount})',
    step: '+1 a tutte · {amount}',
    add: 'Aggiungi una casa su {name} ({amount})',
    remove: 'Vendi una casa su {name} (+{amount})',
    houses0: 'terreno',
    houses1: '1 casa',
    housesN: '{n} case',
    hotel: 'Palazzo',
    mortgaged: 'Riscatta le ipoteche del quartiere per costruire.',
    done: 'Fatto',
    exit: 'Premi ancora Indietro per uscire. La partita è salvata.',
  },
  en: {
    open: 'Build',
    title: 'Building site',
    hint: 'Houses go up evenly: one on every street of the district, then the second.',
    group: '+1 house on the whole district ({amount})',
    step: '+1 on all · {amount}',
    add: 'Add a house on {name} ({amount})',
    remove: 'Sell a house on {name} (+{amount})',
    houses0: 'land',
    houses1: '1 house',
    housesN: '{n} houses',
    hotel: 'Palace',
    mortgaged: 'Pay off the district’s mortgages to build.',
    done: 'Done',
    exit: 'Press Back again to leave. The game is saved.',
  },
  es: {
    open: 'Construir',
    title: 'Obras',
    hint: 'Las casas se construyen de forma pareja: una en cada calle del barrio, luego la segunda.',
    group: '+1 casa en todo el barrio ({amount})',
    step: '+1 en todas · {amount}',
    add: 'Añadir una casa en {name} ({amount})',
    remove: 'Vender una casa en {name} (+{amount})',
    houses0: 'terreno',
    houses1: '1 casa',
    housesN: '{n} casas',
    hotel: 'Palacio',
    mortgaged: 'Levanta las hipotecas del barrio para construir.',
    done: 'Hecho',
    exit: 'Pulsa Atrás otra vez para salir. La partida está guardada.',
  },
};
export function tx(key: string, p: Record<string, string | number> = {}): string {
  const s = TEXTS[getLang()]?.[key] ?? TEXTS.it[key];
  return s.replace(/\{(\w+)\}/g, (_, k) => String(p[k] ?? ''));
}

// ---------- cantiere ----------

// Si può costruire questa casa adesso? Lo decide il motore, provando la mossa su una copia.
function legal(state: GameState, ctx: GameContext, action: { type: 'build' | 'sell'; spaceId: string }): boolean {
  try {
    applyAction(state, action, ctx);
    return true;
  } catch {
    return false;
  }
}

// Quartieri completi del giocatore di turno.
function myGroups(state: GameState, ctx: GameContext): string[] {
  return ctx.board.groups.map((g) => g.id).filter((id) => ownsWholeGroup(state, ctx, state.current, id));
}

function streets(ctx: GameContext, group: string): PropertySpace[] {
  return ctx.board.spaces.filter((sp): sp is PropertySpace => sp.type === 'property' && sp.group === group);
}

// Il pulsante "Costruisci" compare solo quando c'è almeno una casa che si può costruire.
export function canBuild(state: GameState, ctx: GameContext): boolean {
  if (state.phase !== 'roll' && state.phase !== 'endTurn') return false;
  if (state.trade || state.players[state.current].money < 0) return false;
  return myGroups(state, ctx).some((g) => streets(ctx, g).some((sp) => legal(state, ctx, { type: 'build', spaceId: sp.id })));
}

export function buildButton(state: GameState, ctx: GameContext): string {
  return canBuild(state, ctx) ? `<button data-action="openBuild">${HOUSE_ICON} ${tx('open')}</button>` : '';
}

const HOUSE_ICON = '<svg viewBox="0 0 24 24" width="1.1em" height="1.1em" aria-hidden="true"><path fill="currentColor" d="M12 3 2 11h3v9h5v-6h4v6h5v-9h3z"/></svg>';

// Le vie su cui va la prossima casa di ogni via del quartiere (quelle con meno case), in ordine.
export function groupStep(state: GameState, ctx: GameContext, group: string): string[] {
  const list = streets(ctx, group);
  const houses = list.map((sp) => state.ownership[sp.id]?.houses ?? 0);
  const min = Math.min(...houses);
  if (min >= HOTEL) return [];
  return list.filter((_, i) => houses[i] === min).map((sp) => sp.id);
}

function housesLabel(n: number): string {
  return n >= HOTEL ? tx('hotel') : n === 0 ? tx('houses0') : n === 1 ? tx('houses1') : tx('housesN', { n });
}

// Il pannello del cantiere, nel posto dei pulsanti del turno.
export function buildPanel(state: GameState, ctx: GameContext, money: (n: number) => string): string {
  const me = state.players[state.current];
  const groups = myGroups(state, ctx).map((gid) => {
    const g = ctx.board.groups.find((x) => x.id === gid)!;
    const list = streets(ctx, gid);
    const mortgaged = list.some((sp) => state.ownership[sp.id]?.mortgaged);
    const step = groupStep(state, ctx, gid);
    const stepCost = step.reduce((sum, id) => sum + heroBuildCost(state, me.id, list.find((sp) => sp.id === id)!.housePrice), 0);
    const stepOk = !mortgaged && step.length > 0 && me.money >= stepCost && legal(state, ctx, { type: 'build', spaceId: step[0] });
    const rows = list.map((sp) => {
      const n = state.ownership[sp.id]?.houses ?? 0;
      const cost = heroBuildCost(state, me.id, sp.housePrice);
      const name = escapeHtml(spaceName(sp.id));
      const pips = Array.from({ length: 4 }, (_, i) => `<i class="${n >= HOTEL ? 'hotel' : i < n ? 'on' : ''}"></i>`).join('');
      const canAdd = legal(state, ctx, { type: 'build', spaceId: sp.id });
      return `<li><span class="bs-name">${name}<small>${housesLabel(n)}</small></span><span class="bs-pips" aria-hidden="true">${pips}</span>
        <button data-action="sell" data-space="${sp.id}" aria-label="${escapeHtml(tx('remove', { name: spaceName(sp.id), amount: money(sp.housePrice / 2) }))}" ${n > 0 && legal(state, ctx, { type: 'sell', spaceId: sp.id }) ? '' : 'disabled'}>−</button>
        <button data-action="build" data-space="${sp.id}" aria-label="${escapeHtml(tx('add', { name: spaceName(sp.id), amount: money(cost) }))}" ${canAdd ? '' : 'disabled'}>+</button>
        ${canAdd ? `<div class="build-impact">${balancePreview(me.money, me.money - cost)}
          <small>${t('table.nextRent')} · ${money(projectedRent(state, ctx, sp.id))}</small></div>` : ''}</li>`;
    }).join('');
    return `<section class="bs-group" style="--g:${g.color}">
      <h4><span class="dot" style="background:${g.color}"></span><span>${escapeHtml(groupName(gid))}</span>
        ${step.length > 1 ? `<button class="bs-step" data-action="buildGroup" data-group="${gid}" aria-label="${escapeHtml(tx('group', { amount: money(stepCost) }))}" ${stepOk ? '' : 'disabled'}>${tx('step', { amount: money(stepCost) })}</button>` : ''}</h4>
      ${stepOk && step.length > 1 ? balancePreview(me.money, me.money - stepCost) : ''}
      ${mortgaged ? `<p class="hint">${tx('mortgaged')}</p>` : ''}
      <ul>${rows}</ul>
    </section>`;
  }).join('');
  return `<div class="offer build-sheet"><h4>${HOUSE_ICON} ${tx('title')}</h4>${groups}<p class="hint">${tx('hint')}</p></div>
    <button class="primary" data-action="closeBuild">${tx('done')}</button>`;
}

// ---------- tasto Indietro ----------

interface BackHooks {
  // c'è una finestra aperta sopra il tavolo?
  open(): boolean;
  // chiude la finestra più in alto e ridisegna
  closeTop(): void;
  // c'è una partita in corso su questa pagina?
  inGame(): boolean;
}
let hooks: BackHooks | null = null;
let pushed = false;
let skipPop = false;
let exitArmed = false;
let exitTimer = 0;

export function installBack(h: BackHooks): void {
  if (hooks) return;
  hooks = h;
  addEventListener('popstate', () => {
    if (skipPop) {
      skipPop = false;
      return;
    }
    pushed = false;
    if (!hooks) return;
    if (hooks.open()) hooks.closeTop();
    else if (hooks.inGame()) {
      // a finestre chiuse il primo Indietro avvisa, il secondo (entro qualche secondo) lascia la pagina
      exitArmed = true;
      toast(tx('exit'));
      clearTimeout(exitTimer);
      exitTimer = window.setTimeout(() => {
        exitArmed = false;
        syncBack();
      }, 3500);
      return;
    }
    syncBack();
  });
  syncBack();
}

// Da chiamare dopo ogni disegno: tiene una voce nella cronologia finché c'è qualcosa da chiudere.
export function syncBack(): void {
  if (!hooks) return;
  const want = hooks.open() || (hooks.inGame() && !exitArmed);
  if (want && !pushed) {
    history.pushState({ gf: 1 }, '');
    pushed = true;
  } else if (!want && pushed) {
    // chiusa dall'interfaccia: si toglie la voce senza reagire al ritorno
    pushed = false;
    skipPop = true;
    history.back();
  }
}

function toast(text: string): void {
  let el = document.getElementById('back-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'back-toast';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  el.textContent = text;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
}

// ---------- schermo acceso ----------

type Sentinel = { release(): Promise<void>; addEventListener(t: 'release', f: () => void): void };
let lock: Sentinel | null = null;
let asking = false;
let awake = false;

export function keepAwake(on: boolean): void {
  awake = on;
  const wl = (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<Sentinel> } }).wakeLock;
  if (!wl) return;
  if (on && !lock && !asking && document.visibilityState === 'visible') {
    asking = true;
    wl.request('screen').then((l) => {
      asking = false;
      lock = l;
      l.addEventListener('release', () => (lock = null));
      if (!awake) void l.release();
    }, () => (asking = false));
  } else if (!on && lock) {
    void lock.release();
    lock = null;
  }
}
// il sistema toglie il blocco quando la pagina va in secondo piano: al ritorno si richiede
document.addEventListener('visibilitychange', () => keepAwake(awake));

// ---------- stile ----------
const st = document.createElement('style');
st.textContent = `
.build-sheet { container-type: inline-size; }
.build-sheet h4 { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 0 0 4px; }
.build-sheet > .hint { margin: 0; font-size: .85em; opacity: .85; }
.bs-group { border-left: 4px solid var(--g); padding: 4px 0 8px 10px; margin-bottom: 8px; }
.bs-group h4 { gap: 8px; } .bs-group h4 > span:not(.dot) { flex: 1 1 auto; min-width: 0; }
.bs-group h4 .dot { width: 12px; height: 12px; border-radius: 50%; display: inline-block; }
.bs-group ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.bs-group li { display: grid; grid-template-columns: minmax(0, 1fr) auto 44px 44px; align-items: center; gap: 6px; }
.bs-group li button { min-height: 44px; min-width: 44px; padding: 0; font-size: 1.35em; font-weight: 800; }
.bs-name { display: grid; line-height: 1.2; min-width: 0; overflow-wrap: break-word; hyphens: auto; }
.bs-name small { opacity: .75; }
.bs-pips { display: inline-flex; gap: 3px; }
.bs-pips i { width: 9px; height: 11px; border-radius: 2px; border: 1px solid currentColor; opacity: .45; }
.bs-pips i.on { background: #3fae5a; border-color: #3fae5a; opacity: 1; }
.bs-pips i.hotel { background: #d2413a; border-color: #d2413a; opacity: 1; }
.bs-step { flex: 0 0 auto; min-height: 44px; padding: 0 12px; font-size: .9em; }
@container (width < 320px) { .bs-pips { display: none; } .bs-group li { grid-template-columns: minmax(0, 1fr) 44px 44px; } }
#back-toast { position: fixed; left: 50%; bottom: calc(24px + env(safe-area-inset-bottom)); z-index: 400; max-width: min(92vw, 420px);
  transform: translate(-50%, 20px); opacity: 0; pointer-events: none; padding: 10px 16px; border-radius: 12px;
  background: #1d1a17; color: #fff; box-shadow: 0 6px 24px rgba(0,0,0,.35); text-align: center; transition: opacity .2s, transform .2s; }
#back-toast.show { animation: back-toast 3.2s ease both; }
@keyframes back-toast { 0% { opacity: 0; transform: translate(-50%, 20px); } 8%, 85% { opacity: 1; transform: translate(-50%, 0); } 100% { opacity: 0; transform: translate(-50%, 20px); } }`;
document.head.append(st);
