// Scelta della pedina nella schermata iniziale: una finestra (dialog) che si apre sopra la pagina,
// con la figurina grande, le 20 pedine illustrate come tessere da toccare e il colore.
// In alto si passa da un giocatore all'altro senza chiudere.
import type { Appearance } from '../engine';
import { DEMO_MAX_PLAYERS } from '../engine';
import { t } from '../i18n';
import { loadProgress, KEYS, readPref, writePref } from './prefs';
import { unlockedColors } from './achievements';
import { CHARACTERS, COLOR_CHOICES, characterDef, characterImg, colorName, defaultAppearance, inkOn, knownCharacter } from './characters';
import { escapeHtml } from './view';

// aspetto scelto per ciascuno dei posti (ricordato per la prossima partita)
export const setupLooks: Appearance[] = loadLooks();

function loadLooks(): Appearance[] {
  let saved: Partial<Appearance>[] = [];
  try {
    saved = JSON.parse(readPref(KEYS.looks) ?? '[]');
  } catch {
    /* preferenza rovinata: si riparte da quelle predefinite */
  }
  return Array.from({ length: DEMO_MAX_PLAYERS }, (_, i) => {
    const look = { ...defaultAppearance(i), ...(Array.isArray(saved) ? saved[i] : {}) };
    // una pedina che non c'è più (cavalieri, robot, statuette…) torna a quella illustrata del posto, col suo colore
    if (!knownCharacter(look.character)) return { ...defaultAppearance(i), color: look.color };
    return look;
  });
}

// Come la finestra chiede alla schermata i posti in gioco e i loro nomi.
export interface PickerHost {
  // posti visibili, nell'ordine
  seats: () => number[];
  // nome scritto (o quello proposto) del posto i
  nameOf: (i: number) => string;
  // l'aspetto del posto i è cambiato: la schermata ridisegna quel che mostra
  onChange: (i: number) => void;
}

let host: PickerHost | null = null;
let editingSeat: number | null = null;

function dialogEl(): HTMLDialogElement | null {
  return document.querySelector<HTMLDialogElement>('.look-dialog');
}

// Pulsante rotondo con la pedina, usato nei posti e nella finestra.
export function avatarHtml(look: Appearance): string {
  return `<span class="avatar" style="--c:${look.color}" aria-hidden="true">${characterImg(look.character)}</span>`;
}

// Scheletro della finestra: si mette una volta nella pagina, il contenuto si riempie all'apertura.
export function pickerDialogHtml(): string {
  return `<dialog class="look-dialog" aria-labelledby="look-title">
      <div class="look-editor">
        <header class="look-head">
          <h2 id="look-title">${t('look.title')}</h2>
          <button type="button" class="look-close" data-look-close aria-label="${t('look.close')}">✕</button>
          <div class="look-seats" role="group" aria-label="${t('look.seats')}"></div>
        </header>
        <div class="look-body">
          <div class="look-stage">
            <div class="look-preview" id="look-preview"></div>
            <p class="look-caption" aria-live="polite"></p>
          </div>
          <div class="look-controls"></div>
        </div>
        <footer class="look-foot">
          <button type="button" data-look-random aria-label="${t('look.randomLabel')}">🎲 ${t('look.random')}</button>
          <button type="button" class="primary" data-look-done>${t('btn.done')}</button>
        </footer>
      </div>
    </dialog>`;
}

function seatsHtml(): string {
  if (!host) return '';
  return host
    .seats()
    .map((i) => `<button type="button" class="look-seat" data-look-seat="${i}" aria-pressed="${i === editingSeat}">${avatarHtml(setupLooks[i])}<span>${escapeHtml(host!.nameOf(i))}</span></button>`)
    .join('');
}

// Colori disponibili e, per ciascuno, chi lo sta già usando (tra i posti in gioco).
function colorsHtml(look: Appearance): string {
  const seats = host?.seats() ?? [];
  const all = [...COLOR_CHOICES, ...unlockedColors(loadProgress().unlocked).map((c) => c.hex)];
  return all
    .map((col) => {
      const owner = seats.find((j) => j !== editingSeat && setupLooks[j].color === col);
      const label = owner === undefined ? colorName(col) : t('look.takenBy', { color: colorName(col), name: host!.nameOf(owner) });
      const mark = owner === undefined ? '' : `<span class="swatch-owner" style="color:${inkOn(col)}" aria-hidden="true">${characterImg(setupLooks[owner].character)}</span>`;
      return `<button type="button" class="swatch" role="radio" aria-checked="${col === look.color}" data-color="${col}" style="background:${col}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">${mark}</button>`;
    })
    .join('');
}

function controlsHtml(look: Appearance): string {
  return `
    <section class="look-section">
      <h3 id="lbl-piece">${t('look.piece')}</h3>
      <div class="look-grid" role="radiogroup" aria-labelledby="lbl-piece">
        ${CHARACTERS.map((c) => `<button type="button" class="look-tile" role="radio" aria-checked="${c.id === look.character}" data-character="${c.id}">${characterImg(c.id, 'tile-img')}<span class="tile-name">${c.label}</span></button>`).join('')}
      </div>
    </section>
    <section class="look-section">
      <h3 id="lbl-color">${t('look.color')}</h3>
      <div class="look-group swatches" role="radiogroup" aria-labelledby="lbl-color">${colorsHtml(look)}</div>
      <p class="hint">${t('look.swapHint')}</p>
    </section>`;
}

// Chiave per ritrovare, dopo aver ridisegnato, il controllo che aveva il focus.
const KEY_ATTRS = ['data-character', 'data-color', 'data-look-seat'];
function focusKey(el: Element | null): string | null {
  if (!el) return null;
  const attr = KEY_ATTRS.find((a) => el.hasAttribute(a));
  return attr ? `[${attr}="${el.getAttribute(attr)}"]` : null;
}

// Ridisegna la finestra (scelte e posti) tenendo il punto in cui si era e il focus.
function render(): void {
  const dlg = dialogEl();
  if (!dlg || editingSeat === null) return;
  const look = setupLooks[editingSeat];
  const def = characterDef(look.character);
  const body = dlg.querySelector<HTMLElement>('.look-body')!;
  const controls = dlg.querySelector<HTMLElement>('.look-controls')!;
  const top = body.scrollTop;
  const innerTop = controls.scrollTop;
  const key = focusKey(dlg.contains(document.activeElement) ? document.activeElement : null);
  dlg.style.setProperty('--c', look.color);
  dlg.querySelector('#look-title')!.textContent = host ? `${t('look.title')} · ${host.nameOf(editingSeat)}` : t('look.title');
  dlg.querySelector('.look-seats')!.innerHTML = seatsHtml();
  dlg.querySelector('.look-caption')!.innerHTML = `<strong>${escapeHtml(def.label)}</strong> · ${escapeHtml(colorName(look.color))}`;
  controls.innerHTML = controlsHtml(look);
  body.scrollTop = top;
  controls.scrollTop = innerTop;
  if (key) dlg.querySelector<HTMLElement>(key)?.focus();
  showPreview();
}

// Anteprima: la figurina grande su un piedistallo del colore del giocatore.
function showPreview(): void {
  const dlg = dialogEl();
  if (!dlg || editingSeat === null) return;
  const box = dlg.querySelector<HTMLElement>('#look-preview')!;
  box.innerHTML = `<span class="look-figure"><span class="look-plinth"></span>${characterImg(setupLooks[editingSeat].character, 'look-figure-img')}</span>`;
}

function save(): void {
  writePref(KEYS.looks, JSON.stringify(setupLooks));
}

function setLook(change: Partial<Appearance>): void {
  if (editingSeat === null) return;
  const seat = editingSeat;
  const look = { ...setupLooks[seat], ...change };
  // colore già usato da un altro: i due giocatori se lo scambiano
  if (change.color) {
    const other = setupLooks.findIndex((l, j) => j !== seat && l.color === change.color);
    if (other >= 0) {
      setupLooks[other] = { ...setupLooks[other], color: setupLooks[seat].color };
      host?.onChange(other);
    }
  }
  setupLooks[seat] = look;
  save();
  host?.onChange(seat);
  render();
}

// Una pedina a caso (il colore resta).
function randomLook(): void {
  const current = editingSeat === null ? '' : setupLooks[editingSeat].character;
  const others = CHARACTERS.filter((c) => c.id !== current);
  setLook({ character: others[Math.floor(Math.random() * others.length)].id });
}

function switchSeat(seat: number): void {
  editingSeat = seat;
  render();
}

// Collega la finestra alla schermata: va chiamata dopo aver messo pickerDialogHtml() nella pagina.
export function initPicker(h: PickerHost): void {
  host = h;
  editingSeat = null;
  const dlg = dialogEl();
  if (!dlg) return;
  dlg.addEventListener('click', (e) => {
    // tocco sullo sfondo scuro fuori dalla finestra: si chiude
    if (e.target === dlg) {
      dlg.close();
      return;
    }
    const b = (e.target as HTMLElement).closest<HTMLElement>('button');
    if (!b) return;
    if (b.hasAttribute('data-look-done') || b.hasAttribute('data-look-close')) dlg.close();
    else if (b.hasAttribute('data-look-random')) randomLook();
    else if (b.dataset.lookSeat) switchSeat(Number(b.dataset.lookSeat));
    else if (b.dataset.character) setLook({ character: b.dataset.character });
    else if (b.dataset.color) setLook({ color: b.dataset.color });
  });
  // nei gruppi di scelte (pedine, colori, finiture…) le frecce passano all'opzione vicina e la scelgono
  dlg.addEventListener('keydown', (e) => {
    const el = e.target as HTMLElement;
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    const group = el.closest('[role=radiogroup]');
    if (!step || el.getAttribute('role') !== 'radio' || !group) return;
    e.preventDefault();
    const options = [...group.querySelectorAll<HTMLElement>('[role=radio]')];
    const next = options[(options.indexOf(el) + step + options.length) % options.length];
    next.focus();
    next.click();
  });
  dlg.addEventListener('close', () => {
    const seat = editingSeat;
    editingSeat = null;
    dlg.querySelector('#look-preview')!.innerHTML = '';
    // il focus torna sulla pedina del posto che si stava modificando
    if (seat !== null) document.querySelector<HTMLElement>(`[data-look="${seat}"]`)?.focus();
  });
}

export function openPicker(seat: number): void {
  const dlg = dialogEl();
  if (!dlg) return;
  editingSeat = seat;
  if (!dlg.open) dlg.showModal();
  dlg.querySelector<HTMLElement>('.look-body')!.scrollTop = 0;
  render();
  // il focus va sulla pedina scelta, così con la tastiera si parte da lì
  dlg.querySelector<HTMLElement>('.look-tile[aria-checked=true]')?.focus({ preventScroll: true });
}

export function closePicker(): void {
  const dlg = dialogEl();
  if (dlg?.open) dlg.close();
}
