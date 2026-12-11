// Schermata di caricamento: è già nella pagina (index.html) e si vede prima ancora che parta il codice.
// Qui si caricano in anticipo i personaggi 3D, si aggiorna la barra e poi la schermata sparisce.
import { loadingTips } from './intro';
import { t } from '../i18n';

// Tempo minimo, così la schermata si apprezza senza lampeggiare, e massimo, così non resta mai bloccata.
const MIN_MS = 1450;
const MAX_MS = 12000;

export interface LoadingTask {
  label: string;
  run: () => Promise<unknown>;
}

function wait(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

// Esegue i compiti in parallelo aggiornando la barra; un errore non ferma il gioco
// (per esempio senza personaggi 3D restano le pedine semplici).
export async function runLoading(tasks: LoadingTask[]): Promise<void> {
  const splash = document.querySelector<HTMLElement>('#splash');
  if (!splash) return;
  const bar = splash.querySelector<HTMLElement>('.splash-bar span');
  const status = splash.querySelector<HTMLElement>('.splash-status');
  const pctEl = splash.querySelector<HTMLElement>('.splash-pct');
  const tip = splash.querySelector<HTMLElement>('.splash-tip');
  const started = performance.now();
  // un passo in più per il codice del gioco, che a questo punto è già arrivato
  const total = tasks.length + 1;
  let done = 1;
  const update = (label: string) => {
    const pct = Math.round((done / total) * 100);
    splash.classList.add('determinate');
    if (bar) bar.style.width = `${pct}%`;
    if (pctEl) pctEl.textContent = `${pct}%`;
    splash.querySelector('.splash-bar')?.setAttribute('aria-valuenow', String(pct));
    if (status) status.textContent = label;
  };
  update(tasks.length ? t('loading.characters') : t('loading.ready'));
  const LOADING_TIPS = loadingTips();

  let tipIndex = Math.floor(Math.random() * LOADING_TIPS.length);
  const showTip = (animate = false) => {
    if (!tip) return;
    const next = `💡 ${LOADING_TIPS[tipIndex++ % LOADING_TIPS.length]}`;
    if (!animate) {
      tip.textContent = next;
      return;
    }
    tip.classList.add('fading');
    setTimeout(() => {
      tip.textContent = next;
      tip.classList.remove('fading');
    }, 200);
  };
  showTip(false);
  const tipTimer = setInterval(() => showTip(true), 3500);

  const all = Promise.all(
    tasks.map((task) =>
      task.run().then(
        () => {
          done++;
          update(done === total ? t('loading.ready') : task.label);
        },
        () => {
          done++;
          update(task.label);
        },
      ),
    ),
  );
  await Promise.race([all, wait(MAX_MS)]);
  const elapsed = performance.now() - started;
  if (elapsed < MIN_MS) await wait(MIN_MS - elapsed);
  clearInterval(tipTimer);
  hideSplash();
}

// La schermata è scritta in italiano in index.html: con un'altra lingua si traduce appena parte il codice.
export function translateSplash(): void {
  const splash = document.querySelector<HTMLElement>('#splash');
  if (!splash) return;
  const set = (sel: string, text: string) => {
    const el = splash.querySelector(sel);
    if (el) el.textContent = text;
  };
  set('.splash-sub', t('splash.sub'));
  set('.splash-status', t('splash.loading'));
  splash.querySelector('.splash-bar')?.setAttribute('aria-label', t('splash.bar'));
}

// Fa sparire la schermata con una dissolvenza e poi la toglie dalla pagina.
export function hideSplash(): void {
  const splash = document.querySelector<HTMLElement>('#splash');
  if (!splash || splash.classList.contains('hide')) return;
  splash.classList.add('hide');
  splash.setAttribute('aria-busy', 'false');
  setTimeout(() => splash.remove(), 450);
}
