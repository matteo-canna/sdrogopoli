import { clearReactions, reaction } from './reactions';
// prima di tutto: gli account (le preferenze lette dagli altri moduli sono quelle dell'account in uso)
import './accountBoot';
import {printCard} from './printCard';
import { prepareDirector, present, stopStage, stageMove, paperHops } from './movePath';
import { PaperView } from './paperView';
import { specGameFrom,recordSpecGame } from '../progression/specializations';
import { tradeVerdict } from '../engine';
import type { Forecast } from '../contracts/cycle2';
import { outlook, alternatives } from './journal';
import { ensureCityRules,usesCityRules } from '../engine';
import { StageSession } from './campaignView';
import { expedition, readStyle } from './expedition';
import { toolIcon, type ToolIconName } from './mapTools';
// Controller dell'interfaccia: collega i clic alle azioni del motore e ridisegna la pagina.
// Le parti più grandi stanno in moduli separati: schermata iniziale (setup.ts), partita salvata
// e "Annulla" (session.ts), turni del computer (bots.ts), suoni (sounds.ts), preferenze (prefs.ts).
import './style.css';
import { board, cards, currentBoard, DEFAULT_BOARD, isLegacyBoard, setBoard } from '../data';
import { botPlans, actingPlayer, applyAction, chooseBotAction, createGame, createScenarioGame, emptyStats, findScenario, openRound, raiseMoney, RuleError, SAVE_VERSION, SEAT_BONUS, type SprintFace, type SeatAction, type Action, type LandmarkId, type Appearance, type GameContext, type GameRules, type GameState, type PlayerSetup, type SaveFile } from '../engine';
import { boardParts, escapeHtml, money, playerBadge, renderBoardBox, renderEvents, spaceLabel, renderDice, renderOverviewModal, renderPlayers, renderShortcutsModal, renderSpaceCard, renderTradeEditor, renderTurnActions, tradeRecapHtml, tradeSummaryHtml, type TradeDraft } from './view';
import type { Board3D } from './three/board3d';
import type { CameraMode } from './three/camera';
import type { SkyMode } from './three/city';
import { webglAvailable } from './webgl';
import { load3d } from './lazy3d';
import { runLoading, translateSplash } from './loading';
import { tutorialTip } from './tutorial';
import { addResult, extractHighlights, renderSummary } from './summary';
import { achievementTitle, EXTRA_COLORS, newlyUnlocked, titleLabel, updateProfile } from './achievements';
import { colorName, playerColor } from './characters';
import { audio, type Sfx } from './audio';
import type { StepPace } from '../contracts/cycle3';
import { KEYS, SKY_LABELS, SPEEDS, loadLeaderboard, loadPreset, loadProgress, loadProgressFor, ownerName, setOwnerName, saveProgressFor, loadSky, loadSpeed, loadTutorial, readPref, saveLeaderboard, saveProgress, saveTutorial, writePref, type Speed } from './prefs';
import { GameSession, randomSeed, rematchSetup } from './session';
import { BotScheduler } from './bots';
import { explainBotAction,reactionReasons,fairTrade,teamName,SECRET_GOAL_BONUS } from '../engine';
import { careerGameKey } from '../progression/career';
import { musicStateFor } from './audioMix';
import { soundFor } from './sounds';
import { refreshBoards, renderSetup, setupLooks, type SetupChoice } from './setup';
import { decodeBoard, linkCode as linkBoardCode, loadCustomBoards, saveCustomBoard } from './boardStore';
import { setupOffline } from './pwa';
import { DESKTOP, setupDesktopLinks } from './platform';
import { reportUrl } from './report';
import { logToText } from './logText';
import { defaultSlotName, deleteSlot, downloadSave, FILE_EXT, listSlots, parseSaveText, saveSlot } from './slots';
import { cleanCode, codeFromHash, openTransport, renderLobby, renderOnlineRematch, tableCode, updateLobby, type LobbyView } from './online';
// il tavolo online (oste e ospite) si scarica solo quando serve
import type { HostRoom, HostSnapshot } from '../net/host';
import { QUICK_SAYS, sayText } from '../net/chat';
import { turnServers } from '../net/turn';
import type { GuestRoom } from '../net/guest';
import { announce, moveAnnouncement } from './announce';
import { changesBetween } from './ledgerLines';
import { operationStyle } from './operationStyle';
import { clearMoveEffects, animateMoney, bigMoments, momentText, moneyChanges, moneyNotices, showMoment, showNotices } from './moments';
import { dailyResult } from './daily';
import { openAtlas, transfer, highlights } from './atlas';
import { Replay, replayStates, REPLAY_SPEEDS, type ReplaySpeed } from './replay';
import { loadLang, boardTitle, getLang, spaceName, t, text, type MsgKey } from '../i18n';
import { resolveLang, applySettings, LANG_EVENT, loadSettings, openSettings } from './settings';
import { bankerAdvice, dangerAlerts, matchLessons, type Lesson } from './advice';
import { commentary } from './commentator';
import { leagueSummaryHtml, loadLeague, recordLeagueGame, saveLeague, type LeagueResult } from './league';
import type { KeyMoment } from '../analysis/match';
import { createTournament, currentTournamentBoard, loadTournament, recordTournamentStage, saveTournament, tournamentStandings, type TournamentState } from './tournament';

// senza "rng": i dadi vengono dal generatore della partita, che parte da un seme casuale.
// "board" cambia col tabellone scelto, quindi il contesto si aggiorna con useBoard().
const ctx: GameContext = { board, cards };

// Sceglie il tabellone (della partita salvata, di quella nuova o l'ultimo usato).
function useBoard(id: string | undefined | null): void {
  ctx.board = setBoard(id);
}
const forecasts = new Map<number, Forecast>();
const paperView = new PaperView();
const app = document.querySelector<HTMLDivElement>('#app')!;

type ViewMode = '3d' | '2d';

const session = new GameSession(ctx);
const journey=new StageSession(session,ctx);
// impostazioni di comodità (testo, movimento, volumi): valgono da subito
const startSettings = loadSettings();
const initialLanguage=resolveLang(startSettings.lang);
audio.setVolumes(startSettings.sfxVolume, startSettings.musicVolume);

// i tabelloni fatti con l'editor, poi l'ultimo tabellone usato; una partita salvata ha il suo,
// e session.load() lo sceglie
loadCustomBoards();
// chi aveva giocato su un tabellone di prima riparte dal tabellone predefinito (quelli vecchi non si scelgono più)
const lastBoard = readPref(KEYS.board);
useBoard(isLegacyBoard(lastBoard) ? DEFAULT_BOARD : lastBoard);
session.load();
journey.restore();
let selected: string | null = null;
let error = '';
let viewMode: ViewMode = webglAvailable() && readPref(KEYS.view) !== '2d' ? '3d' : '2d';
let cameraMode: CameraMode = 'follow';
let skyMode: SkyMode = loadSky();
let board3d: Board3D | null = null;
let speed: Speed = loadSpeed();
// true mentre la pedina si muove nel 3D: il computer aspetta che finisca
let animating = false;
// eventi da mostrare in evidenza: da quando ha agito l'ultima persona
let newsFrom = session.state?.eventCount ?? 0;
let lastActorBot = false;
// scambio che la persona di turno sta preparando
let tradeDraft: TradeDraft | null = null;
let savedDraft:{state:GameState;draft:TradeDraft}|null=null;
let latest:{state:GameState;lines:string[]}|null=null;
// finestra informativa aperta (panoramica live o scorciatoie tastiera)
let activeModal: 'overview' | 'shortcuts' | null = null;
// asta segreta pass-and-play: id del giocatore che ha appena tolto la schermata di privacy
let secretRevealedFor: number | null = null;
// torneo a 3 tappe in corso (null per partite normali)
let activeTournament: TournamentState | null = null;
const tutorial = loadTutorial();
// sul telefono il pannello laterale diventa un cassetto che si apre dalla barra in basso
const phoneQuery = window.matchMedia('(max-width: 900px)');
let drawerOpen = false;
phoneQuery.addEventListener('change', () => {
  drawerOpen = false;
  // il 3D va ricostruito: cambia dove stanno i comandi
  destroy3d();
  if (session.state && !resumeOffered) render();
});
// con una partita salvata, all'avvio si sceglie tra "Continua" e "Nuova partita"
let resumeOffered = !!session.state;

// ---------- tavolo online ----------
// Durante una partita online session.state è lo stato mandato da chi ha creato il tavolo:
// niente salvataggio automatico (resta quello della partita sul dispositivo) e niente "Annulla".
type Online = { role: 'host'; room: HostRoom; code: string } | { role: 'guest'; room: GuestRoom; code: string };
let online: Online | null = null;
let lobbyShown = false;
let lobbyStatus = '';
let onlineName = readPref(KEYS.onlineName) ?? '';
let onlineLook: Appearance = setupLooks[0];

// posto di chi usa questo schermo (null: guarda soltanto)
function mySeat(): number | null {
  if (!online) return null;
  return online.role === 'host' ? online.room.screenSeat() : online.room.seat;
}

// telefoni collegati col QR nella schermata iniziale (pezzo di codice a parte, ./phones)
let phones: typeof import('./phones') | null = null;
// partita sullo stesso schermo con i telefoni (null se non lo è)
function phoneTable(): typeof phones {
  return online?.role === 'host' && online.room.phoneSeats ? phones : null;
}

// salva la partita in corso, tranne quelle online
function persist(): void {
  if (!online) {session.save(); if(journey.active)journey.persist(); rememberLocal();}
}

// ---------- ciclo 3 (L8): ripresa sicura ----------
// Una copia della partita in corso nella chiave protetta di src/progression/resume.ts, scritta al
// massimo ogni mezzo secondo e subito quando la scheda si chiude o il telefono si blocca. Serve
// quando il salvataggio di sempre manca o è rovinato, e per riaprire il tavolo con i telefoni.
type ResumeKit = typeof import('../progression/resume');
let resumeKit: ResumeKit | null = null;
let resumeWriter: InstanceType<ResumeKit['ResumeWriter']> | null = null;
let resumeLoading: Promise<ResumeKit | null> | null = null;
let quotaWarned = false;
function localStore(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
function loadResumeKit(): Promise<ResumeKit | null> {
  return (resumeLoading ??= import('../progression/resume').then((kit) => {
    resumeKit = kit;
    resumeWriter = new kit.ResumeWriter(localStore(), {
      onWrite: (r) => {
        if (r.code !== 'quota' || quotaWarned) return;
        quotaWarned = true;
        showNotices([{ k: 'resume.quota' }], 1);
      },
    });
    kit.attachLifecycle(resumeWriter, window, document);
    return kit;
  }).catch(() => null));
}
function rememberLocal(): void {
  const s = session.state;
  if (!resumeKit || !resumeWriter) return;
  // partita chiusa o finita: niente da riprendere
  if (!s || !session.initial || s.phase === 'gameOver') return resumeWriter.clear();
  const stage = journey.active;
  resumeWriter.push(resumeKit.localRecord(stage ? 'campaign' : 'local', currentBoard(), session.initial, session.actions, s, Date.now(), stage ? { stageId: stage.id } : {}));
}
function rememberTable(snap: HostSnapshot): void {
  if (!resumeKit || !resumeWriter || online?.role !== 'host') return;
  if (snap.state.phase === 'gameOver') return resumeWriter.clear();
  resumeWriter.push(resumeKit.tableRecord(online.room.phoneSeats ? 'phones' : 'online', online.code, snap, Date.now()));
}
function forgetResume(): void {
  resumeWriter?.clear();
}
// All'avvio: se il salvataggio di sempre non c'è, si riprende dalla copia (o si riapre il tavolo).
const TABLE_RESUME_MS = 30 * 60 * 1000;
async function restoreFromResume(): Promise<void> {
  const kit = await loadResumeKit();
  if (!kit) return;
  if (session.state || online) {
    // la schermata "Continua" può dire subito a che punto è la partita
    if (resumeOffered && !online) render();
    return;
  }
  const r = kit.readResume(localStore(), ctx);
  const rec = r.data;
  if (!rec || rec.state.phase === 'gameOver') return;
  if (rec.table) {
    const snap = kit.tableSnapshot(rec);
    if (!snap || DESKTOP || Date.now() - rec.savedAt > TABLE_RESUME_MS || !cleanCode(rec.table.code)) return;
    if (usesCityRules(snap.state.rules)) await ensureCityRules();
    void enterTable('host', rec.table.code, snap as HostSnapshot);
    return;
  }
  if (rec.board) useBoard(rec.board);
  if (usesCityRules(rec.state.rules)) await ensureCityRules();
  if (session.state || online) return;
  session.open({ version: SAVE_VERSION, initial: rec.initial, actions: rec.actions, state: rec.state, board: rec.board });
  // il salvataggio di sempre torna subito al suo posto
  session.save();
  newsFrom = rec.state.eventCount ?? 0;
  resumeOffered = true;
  render();
  if (r.code === 'recovered') showNotices([{ k: 'resume.recovered' }], 1);
}

function lobbyView(): LobbyView {
  const o = online!;
  const meId = o.role === 'host' ? 'oste' : o.room.myId;
  const me = o.room.members.find((m) => m.id === meId);
  const locked = o.role === 'guest' && !!me?.byHost;
  return {
    role: o.role,
    code: o.code,
    meId,
    locked,
    name: locked ? me!.name : onlineName,
    look: locked ? (me!.look ?? onlineLook) : onlineLook,
    members: o.room.members,
    computers: o.room.computers,
    boardId: o.room.boardId,
    connected: o.role === 'host' || o.room.connected,
    ready: o.role === 'guest' && o.room.ready,
    status: lobbyStatus,
  };
}

function showLobby(): void {
  destroy3d();
  if (lobbyShown && app.querySelector('.lobby')) {
    updateLobby(app, lobbyView());
    return;
  }
  lobbyShown = true;
  renderLobby(app, lobbyView(), {
    onProfile: (name, look) => {
      onlineName = name;
      onlineLook = look;
      writePref(KEYS.onlineName, name);
      if (online?.role === 'host') online.room.setHostProfile(name, look);
      else if (online) {
        online.room.name = name;
        online.room.look = look;
        online.room.setReady(online.room.ready);
      }
    },
    onComputers: (n) => online?.role === 'host' && online.room.setComputers(n),
    onBoard: (boardId) => {
      if (online?.role !== 'host') return;
      useBoard(boardId);
      online.room.setBoard(currentBoard(), ctx.board);
      render();
    },
    onReady: (ready) => {
      if (online?.role !== 'guest') return;
      online.room.setReady(ready);
      render();
    },
    onStart: (maxRounds, limitSeconds) => {
      if (online?.role !== 'host') return;
      online.room.setTurnLimit(limitSeconds ? limitSeconds * 1000 : null);
      online.room.start({ maxRounds, seatBonus: SEAT_BONUS }, randomSeed());
    },
    onLeave: leaveTable,
    onEditMember: (id) => {
      if (online?.role !== 'host') return;
      const room = online.room;
      const m = room.members.find((x) => x.id === id);
      if (!m) return;
      void import('./seatAdmin').then((mod) =>
        mod.openMemberEditor(m, {
          save: (name, look) => room.editMember(id, { name, look }),
          kick: () => room.kick(id),
        }),
      );
    },
  });
  app.querySelector<HTMLInputElement>('[data-lobby-name]')?.focus();
}

// Stato nuovo arrivato dal tavolo (o calcolato qui, se il tavolo è nostro).
function onTableChange(prev: GameState | null, next: GameState, action: Action | null): void {
  session.state = next;
  // chi ha creato il tavolo tiene una copia nella scheda: ricaricando la pagina il tavolo riprende
  if (online?.role === 'host') {
    const snap = online.room.snapshot();
    if (snap) {
      writeSession(HOST_TABLE, JSON.stringify({ code: online.code, snap }));
      rememberTable(snap);
    }
  }
  // partita appena iniziata (o appena raggiunta): si lascia la sala d'attesa
  if (lobbyShown) {
    lobbyShown = false;
    selected = null;
    error = '';
    newsFrom = next.eventCount ?? 0;
    lastActorBot = false;
  }
  if (prev && action) {
    const mine = actingPlayer(prev) === mySeat();
    // le mie mosse azzerano le notizie; quelle degli altri si accumulano
    if (mine || !lastActorBot) newsFrom = prev.eventCount ?? 0;
    lastActorBot = !mine;
    if (mine) error = '';
    afterMove(prev, next, action, mine);
  }
  render();
}

const HOST_TABLE = 'sdrogopoli-tavolo-oste';
const GUEST_KEY = 'sdrogopoli-chiave-tavolo';

// sessionStorage: vale solo per questa scheda (due schede sono due giocatori diversi)
function readSession(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeSession(key: string, value: string | null): void {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    /* senza memoria della scheda: ricaricando si perde il posto */
  }
}

// chiave di questa scheda per riprendere il posto al tavolo dopo una ricarica
function guestKey(): string {
  let key = readSession(GUEST_KEY);
  if (!key) {
    key = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
    writeSession(GUEST_KEY, key);
  }
  return key;
}

// Testo per chi sta giocando quando non è il mio turno: scollegato o fuori tempo.
function seatNote(seat: number): string {
  if (!online) return '';
  const offline = online.role === 'host' ? online.room.offlineSeats() : online.room.offline;
  const away = online.role === 'host' ? [...online.room.away] : online.room.away;
  if (offline.includes(seat)) return ` · ${toolIcon('muted')} ${t('online.seatOffline')}`;
  if (away.includes(seat)) return ` · ${toolIcon('bot')} ${t('online.seatAway')}`;
  return '';
}

// Reazioni e frasi pronte: pulsanti sotto quelli del turno e fumetti in alto, per tutti al tavolo.
let saysOpen = false;
function saysHtml(): string {
  if (!online || mySeat() === null) return '';
  return `<div class="quick-says">
    <button class="says-toggle" data-action="toggleSays" aria-expanded="${saysOpen}">${t('says.toggle')}</button>
    ${saysOpen ? `<div class="says-list">${QUICK_SAYS.map((q) => `<button data-action="say" data-say="${q.id}">${escapeHtml(sayText(q.id) ?? '')}</button>`).join('')}</div>` : ''}
  </div>`;
}

function showSaid(seat: number, id: string): void {
  const s = session.state;
  const text = sayText(id);
  if (!s || !text || !s.players[seat]) return;
  const p = s.players[seat];
  reaction(text,p.name,playerColor(p));
}

function iAmAway(): boolean {
  const seat = mySeat();
  if (!online || seat === null) return false;
  return online.role === 'host' ? online.room.away.has(seat) : online.room.away.includes(seat);
}

function timeLeft(): number | null {
  return online ? online.room.timeLeft() : null;
}

function clockText(ms: number): string {
  const sec = Math.ceil(ms / 1000);
  return sec >= 60 ? `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}` : `${sec} s`;
}

// Ogni secondo: conto alla rovescia e, per chi ha creato il tavolo, controllo del tempo scaduto.
setInterval(() => {
  if (!online || !session.state) return;
  if (online.role === 'host' && online.room.checkTimer()) return;
  const clock = app.querySelectorAll<HTMLElement>('[data-clock]');
  const left = timeLeft();
  clock.forEach((el) => {
    el.hidden = left === null;
    if (left === null) return;
    el.textContent = `${clockText(left)}`;
    el.classList.toggle('late', left <= 10_000);
  });
}, 1000);

async function enterTable(role: 'host' | 'guest', code: string, restore?: HostSnapshot): Promise<void> {
  bots.cancel();
  destroy3d();
  if (role === 'host') useBoard(restore?.boardId ?? currentBoard());
  // la partita su questo dispositivo resta salvata: si riprende uscendo dal tavolo
  session.clear();
  resumeOffered = false;
  activeTournament = null;
  activeModal = null;
  secretRevealedFor = null;
  lobbyStatus = '';
  lobbyShown = false;
  selected = null;
  tradeDraft = null;
  error = '';
  const name = onlineName || (role === 'host' ? t('online.hostName') : t('online.guestName'));
  let transport;
  let net;
  try {
    // prima il codice del tavolo, poi il canale: così chi entra subito non si perde nessun messaggio
    net = await (role === 'host' ? import('../net/host') : import('../net/guest'));
    transport = await openTransport(code);
  } catch {
    lobbyStatus = t('online.cannotOpen');
    online = null;
    session.load();
    resumeOffered = !!session.state;
    render();
    return;
  }
  if (role === 'host') {
    const room = new (net as typeof import('../net/host')).HostRoom(transport, ctx, name, onlineLook, () => Date.now(), currentBoard());
    online = { role, room, code };
    room.onLobby = () => render();
    room.onChange = onTableChange;
    room.onSaid = showSaid;
    room.onRematch = () => render();
    if (restore) {
      if (restore.phoneSeats) void import('./phones').then((m) => {
        phones = m;
        render();
      });
      room.restore(restore);
      return;
    }
  } else {
    const room = new (net as typeof import('../net/guest')).GuestRoom(transport, name, onlineLook, guestKey());
    online = { role, room, code };
    room.onLobby = () => render();
    room.onChange = onTableChange;
    room.onBoard = (boardId) => {
      useBoard(boardId);
      destroy3d();
      render();
    };
    room.onRematch = () => render();
    room.onError = (reason) => {
      // Ciclo 3 (L10): chiusura per versione diversa, con il consiglio giusto per chi deve ricaricare
      if (room.closedVerdict === 'guestOld') reason = room.closed = t('net.oldVersion');
      else if (room.closedVerdict === 'hostOld') reason = room.closed = t('net.hostOldVersion');
      if (room.closed) lobbyStatus = room.closed;
      if (session.state) error = reason;
      else lobbyStatus = reason;
      audio.play('error');
      render();
    };
    room.onHostLeft = () => {
      // può tornare ricaricando la pagina: si resta al tavolo ad aspettare
      const msg = room.closed || t('online.hostLeft');
      lobbyStatus = msg;
      error = msg;
      render();
    };
    room.onHostBack = () => {
      lobbyStatus = '';
      error = '';
      render();
    };
    room.onPresence = () => render();
    room.onSaid = showSaid;
    room.onSlowDown = (ms) => slowDownNote(ms);
    room.onPrivate = () => render();
    // se dopo un po' nessuno risponde, lo si dice
    setTimeout(() => {
      if (online?.room === room && !room.connected && !room.closed) {
        lobbyStatus = t('online.noAnswer') + (turnServers(import.meta.env).length ? '' : ` ${t('online.sameWifi')}`);
        render();
      }
    }, 15000);
    history.replaceState(null, '', `#tavolo=${code}`);
  }
  render();
}

// Ciclo 3 (L10): troppe reazioni di fila, l'oste chiede di aspettare
function slowDownNote(ms: number): void {
  error = t('net.slowDown', { seconds: Math.max(1, Math.ceil(ms / 1000)) });
  saysOpen = false;
  render();
}

function leaveTable(): void {
  if (!online) return;
  bots.cancel();
  if (online.role === 'host') online.room.close();
  else online.room.leave();
  online = null;
  phones?.forget();
  writeSession(HOST_TABLE, null);
  forgetResume();
  lobbyShown = false;
  lobbyStatus = '';
  error = '';
  selected = null;
  tradeDraft = null;
  destroy3d();
  history.replaceState(null, '', location.pathname + location.search);
  session.clear();
  session.load();
  resumeOffered = !!session.state;
  newsFrom = session.state?.eventCount ?? 0;
  render();
}

window.addEventListener('pagehide', () => {
  if (online?.role === 'host') online.room.close();
  else online?.room.leave();
});

const bots = new BotScheduler(
  () => !startingMatch && !animating && !botThinking && botToPlay(),
  // con la velocità istantanea il computer gioca senza pause
  () => (session.state!.phase === 'roll' ? 900 : 650) / speed.factor,
  () => {
    // online il computer muove tramite il tavolo (anche per chi è scollegato o fuori tempo)
    if (online?.role === 'host') online.room.stepComputer();
    else botMove();
  },
);

// ---------- ciclo 3 (L4): motore in background ----------
// Scelte dei computer, previsione e indice del replay si calcolano in un Web Worker (stesso
// risultato, la pagina non si blocca). Senza Worker il client calcola qui, come prima.
let engineLoad: Promise<import('../analysis/engineClient').EngineClient> | null = null;
function engine() {
  return (engineLoad ??= import('../analysis/engineClient').then((m) => m.createEngineClient()));
}
let botThinking = false;
function botMove(): void {
  const s = session.state!;
  botThinking = true;
  const done = (a: Action | null) => {
    botThinking = false;
    // nel frattempo la partita è cambiata (annulla, nuova partita): si ricomincia da capo
    if (session.state !== s || online) return render();
    act(a ?? chooseBotAction(s, ctx));
  };
  engine()
    .then((e) => e.botAction(s, ctx, { key: 'mossa' }))
    .then(done, (err: unknown) => {
      if ((err as { code?: string })?.code === 'superseded') return;
      done(null);
    });
}

function botToPlay(): boolean {
  const s = session.state;
  if (!s || s.phase === 'gameOver') return false;
  // online il computer lo muove solo chi ha creato il tavolo, anche per chi si è scollegato
  if (online) return online.role === 'host' && online.room.isComputerSeat(actingPlayer(s));
  return !!s.players[actingPlayer(s)].isBot;
}

// Online, tocca a chi sta su questo schermo?
function myTurn(s: GameState): boolean {
  return !online || actingPlayer(s) === mySeat();
}

// ---------- schermata iniziale ----------

function showSetup(): void {
  clearReactions();
  forecasts.clear();
  paperView.reset();
  stopStage(); clearMoveEffects();
  destroy3d();
  const s = session.state;
  const resume = s && resumeOffered
    ? {
        summary: resumeSummary(s),
        onContinue: () => {
          resumeOffered = false;
          render();
        },
      }
    : undefined;
  renderSetup(app, tutorial.on, startGame, resume, {
    list: listSlots(),
    onLoad: (id) => {
      const slot = listSlots().find((x) => x.id === id);
      const file = slot && parseSaveText(JSON.stringify(slot.file), ctx, randomSeed());
      if (file) openFile(file);
    },
    onExport: (id) => {
      const slot = listSlots().find((x) => x.id === id);
      if (slot) downloadSave(slot.name, slot.file);
    },
    onDelete: (id) => deleteSlot(id),
    onImport: async (f) => {
      const file = parseSaveText(await f.text(), ctx, randomSeed());
      if (!file) return false;
      openFile(file);
      return true;
    },
  }, DESKTOP ? undefined : {
    // nella versione per Mac non c'è il gioco online
    onCreate: () => void enterTable('host', tableCode()),
    onJoin: (raw) => {
      const code = cleanCode(raw);
      if (code) void enterTable('guest', code);
      return !!code;
    },
  }, {
    onScenario: (scenarioId, humanName) => startScenario(scenarioId, humanName),
    onStage:(id,name)=>{
      if(!journey.start(id,name,useBoard))return;
      bots.cancel();
      destroy3d();
      activeTournament=null;
      activeModal=null;
      lastSetup=null;
      dailyDay=null;
      handoffSeat=null;
      resumeOffered=false;
      selected=null;
      tradeDraft=null;
      newGoals=[];
      error='';
      newsFrom=session.state?.eventCount??0;
      lastActorBot=false;
      session.save();
      render();
    },
    onStartTournament: (players, rules) => startTournament(players, rules),
    onResumeTournament: () => resumeTournament(),
  });
  if (!resume) void import('./phones').then((m) => {
    phones = m;
    m.mountPhones(app, ctx);
  });
  const preview=app.querySelector<HTMLButtonElement>('[data-gallery]')!;
  preview.hidden=!webglAvailable();
  app.classList.toggle('has-gallery',!preview.hidden);
  async function showGallery(cup:boolean){
    const id=app.querySelector<HTMLInputElement>('[name=board]:checked')?.value;
    if(!cup && (!id || !['lago','alpi','venti'].includes(id))) return;
    try {
      const module=await load3d();
      if(preview.isConnected) module.gallery(id ?? '',cup ? app.querySelector<HTMLProgressElement>('.trophy-progress')! : undefined);
    } catch { audio.play('error'); }
  }
  preview.onclick=()=>void showGallery(false);
  app.querySelector('#goals-slot')!.addEventListener('click',e=>{
    if((e.target as Element).closest('[data-cup]')) void showGallery(true);
  });
}

// Apre una partita salvata con un nome o importata: prende il posto di quella in corso.
function openFile(file: SaveFile): void {
  bots.cancel();
  session.open(file);
  resumeOffered = false;
  selected = null;
  error = '';
  newsFrom = file.state.eventCount ?? 0;
  session.save();
  render();
}

// Due righe sulla partita salvata: chi gioca, a che punto è e chi è in testa.
function resumeSummary(s: GameState): string {
  const alive = s.players.filter((p) => !p.bankrupt);
  const who = s.players.map((p) => `${playerBadge(s, p.id, 'token')} ${escapeHtml(p.name)}`).join(' ');
  const round = s.rules?.maxRounds ? t('round.ofMax', { n: s.round, max: s.rules.maxRounds }) : t('round.n', { n: s.round });
  const name = escapeHtml(s.players[actingPlayer(s)].name);
  // ciclo 3 (L8): il punto esatto in cui si è fermata (asta, scambio, catena...)
  const point = resumeKit ? t(`resume.point.${resumeKit.resumePoint(s, ctx)}` as MsgKey, { name }) : t('turn.of', { name });
  const turn = s.phase === 'gameOver' ? t('game.over') : `${round} · ${point}`;
  return `<p class="resume-players">${who}</p><p class="resume-meta">${turn} · ${alive.length} in gioco</p>`;
}

let lastSetup: SetupChoice | null = null;

let startingMatch=false;
let tableReady:(()=>void)|undefined;
async function startGame(choice: SetupChoice, keepTournament = false): Promise<void> {
  if(startingMatch)return;
  bots.cancel();
  destroy3d();
  lastSetup = choice;
  resumeOffered = false;
  if (!keepTournament) activeTournament = null;
  activeModal = null;
  secretRevealedFor = null;
  handoffSeat = null;
  finalHidden = null;
  // la partita del giorno parte dal seme del giorno: stessi dadi e stesse carte per tutti
  dailyDay = choice.daily ?? null;
  useBoard(choice.boardId);
  writePref(KEYS.board, currentBoard());
  const state = openRound(createGame(choice.players, ctx, choice.rules, choice.seed ?? randomSeed()), ctx);
  // riattivando i consigli si ricomincia da capo
  if (choice.tipsOn && !tutorial.on) tutorial.seen.clear();
  tutorial.on = choice.tipsOn;
  saveTutorial(tutorial);
  selected = null;
  tradeDraft = null;
  error = '';
  newGoals = [];
  newsFrom = 0;
  lastActorBot = false;
  // con dei telefoni seduti la partita la tiene questo schermo come un tavolo online
  const link = phones?.takeSeats(choice.players);
  startingMatch=true;
  let loading:ReturnType<typeof import('./matchLoading').matchLoading>|undefined;
  try {
    // La nuova partita deve essere recuperabile anche durante la presentazione.
    if(!link){
      session.start(state);
      session.save();
    }
    try {
      const {matchLoading}=await import('./matchLoading');
      loading=matchLoading(state,new Set(link?.seats.values()));
      await loading.prepare();
    } catch {
      // La partita resta avviabile se mancano le risorse della presentazione.
      loading?.close();
      loading=undefined;
    }
    const ready=new Promise<void>(resolve=>{tableReady=resolve;});
    if (link) {
      session.clear();
      online = { role: 'host', room: link.room, code: link.code };
      link.room.onLobby = null;
      link.room.onChange = onTableChange;
      link.room.onSaid = showSaid;
      link.room.onRematch = () => render();
      link.room.setBoard(currentBoard(), ctx.board);
      link.room.startLocal(state, link.seats);
    } else {
      render();
    }
    if(loading){
      let timer:number|undefined;
      const timeout=new Promise<false>(resolve=>{timer=window.setTimeout(()=>resolve(false),12000);});
      const built=await Promise.race([ready.then(()=>true),timeout]);
      clearTimeout(timer);
      if(built)await loading.finish();
    }
  } finally {
    tableReady=undefined;
    startingMatch=false;
    loading?.close();
    restoreFocus('');
    bots.schedule();
  }
}

function startScenario(scenarioId: string, humanName: string): void {
  const sc = findScenario(scenarioId);
  if (!sc) return;
  bots.cancel();
  destroy3d();
  activeTournament = null;
  activeModal = null;
  secretRevealedFor = null;
  resumeOffered = false;
  dailyDay = null;
  useBoard(sc.boardId);
  writePref(KEYS.board, currentBoard());
  const players: PlayerSetup[] = [
    { name: humanName, appearance: setupLooks[0] },
    { name: 'Computer 1', isBot: true, appearance: setupLooks[1], bot: { level: 'normale', style: 'collezionista' } },
    { name: 'Computer 2', isBot: true, appearance: setupLooks[2], bot: { level: 'normale', style: 'costruttore' } },
  ];
  const state = createScenarioGame(sc.id, players, ctx, randomSeed());
  session.start(state);
  selected = null;
  tradeDraft = null;
  error = '';
  newGoals = [];
  newsFrom = 0;
  lastActorBot = false;
  session.save();
  render();
}

function launchTournamentStage(tour: TournamentState): void {
  activeTournament = tour;
  saveTournament(tour);
  const boardId = currentTournamentBoard(tour);
  startGame({ players: tour.players, rules: tour.rules, tipsOn: tutorial.on, boardId }, true);
}

function startTournament(players: PlayerSetup[], rules: Partial<GameRules>): void {
  launchTournamentStage(createTournament(players, rules));
}

function resumeTournament(): void {
  const tour = loadTournament();
  if (!tour || tour.completed) return;
  launchTournamentStage(tour);
}

// ---------- partita ----------

function tipHtml(s: GameState): string {
  if (!tutorial.on || tradeDraft) return '';
  const tip = tutorialTip(s, ctx, tutorial.seen);
  if (!tip) return '';
  return `<div class="tip" role="note">
      <h4>${toolIcon('day')} ${escapeHtml(tip.title)}</h4>
      <p>${escapeHtml(tip.text)}</p>
      <div class="tip-buttons">
        <button data-action="tipOk" data-tip="${tip.id}">${t('tip.ok')}</button>
        <button class="link" data-action="tipOff">${t('tip.off')}</button>
      </div>
    </div>`;
}

// Obiettivo della partita, se c'è: quanto manca a chi gioca su questo schermo (o a chi è di turno).
function goalPill(s: GameState): string {
  const r = s.rules;
  if (!r || (!r.goalWorth && !r.goalGroups && !r.goalSide)) return '';
  const parts = [r.goalGroups ? t('goal.groups', { n: r.goalGroups }) : '', r.goalWorth ? `${board.currency.symbol} ${r.goalWorth}` : '', r.goalSide ? t('goal.side') : ''].filter(Boolean);
  return `<span class="pill" title="${t('goal.title')}">${toolIcon('follow')} ${parts.join(` ${t('goal.or')} `)}</span>`;
}

function sprintLabel(face: SprintFace): string {
  return typeof face === 'number' ? `+${face}` : face === 'occasione' ? toolIcon('vault') : toolIcon('istantanea');
}

// Riga del turno: chi gioca, giro, montepremi e ultimo lancio.
function guestWallet(s: GameState) {
  const seat = mySeat();
  if (online?.role !== 'guest' || seat === null || s.phase === 'gameOver') return '';
  const player = s.players[seat];
  if (!player || player.bankrupt) return '';
  const owned = Object.entries(s.ownership).filter(([,deed])=>deed?.owner===seat);
  // ciclo 3 (L7): quello che solo questo telefono sa (offerta chiusa, obiettivo, prestito, carte)
  const priv = online.room.priv?.seat === seat ? online.room.priv : null;
  const mine: string[] = [];
  if (priv?.sealedBid != null) mine.push(t('phone.private.bid', { amount: priv.sealedBid }));
  if (priv?.secretGoal && !priv.secretGoal.done) mine.push(`${t('phone.private.goal')}: ${escapeHtml(t(`goal.${priv.secretGoal.id}` as MsgKey))}`);
  if (priv?.loan) mine.push(`${t('ledger.loan')} ${money(priv.loan)}`);
  if (priv?.jailCards.length) mine.push(`${toolIcon('lock')} × ${priv.jailCards.length}`);
  if (priv?.advice) mine.push(`${t('phone.private.advice')}: ${escapeHtml(text(priv.advice))}`);
  return `<details class="guest-wallet" style="--seat:${playerColor(player)}">
    <summary>${escapeHtml(player.name)} · ${money(player.money)} · ${toolIcon('house')} ${owned.length}</summary>
    ${owned.map(([id])=>`<span>${escapeHtml(spaceName(id))}</span>`).join('')}
    ${mine.length ? `<p class="guest-private"><strong>${t('phone.private.title')}</strong> ${mine.map((x) => `<span>${x}</span>`).join('')}</p>` : ''}
  </details>`;
}

// Il fumetto è decorativo. Le informazioni del turno restano nel testo accessibile.
function turnCall(s: GameState): string {
  const calls = {
    it: ['Si parte!', 'Bis!', 'Affare in vista!', 'Chi offre di più?', 'Che giro!', 'Via coi dadi!', 'In pista!'],
    en: ["Let's go!", 'Encore!', 'Deal time!', 'Any bids?', 'What a ride!', 'Roll away!', 'Game on!'],
    es: ['¡Vamos!', '¡Otra vez!', '¡Qué oferta!', '¿Quién da más?', '¡Qué vuelta!', '¡A tirar!', '¡En marcha!'],
  };
  const n = s.phase === 'auction' ? 3 : s.phase === 'buy' ? 2 : s.phase === 'endTurn' ? 4 :
    s.phase === 'roll' ? (s.extraRoll ? 1 : s.round % 2 ? 0 : 5) : 6;
  return (calls[getLang()] ?? calls.it)[n];
}

function turnHtml(s: GameState): string {
  const id = s.phase === 'gameOver' && s.winner !== null ? s.winner : actingPlayer(s);
  const p = s.players[id];
  const total = s.lastRoll ? s.lastRoll[0] + s.lastRoll[1] : 0;
  return `
    <div class="turn" style="--c:${playerColor(p)}">
      ${playerBadge(s, id)}
      <span class="pop-speaker">${s.phase !== 'gameOver' && !s.trade && !tradeDraft ? `<span aria-hidden="true" class="pop-call">${turnCall(s)}</span>` : ''}<span>${s.phase === 'gameOver' ? `<strong>${t('game.over')}</strong>` : t('turn.of', { name: `<strong>${p.isBot ? toolIcon('bot') + ' ' : ''}${escapeHtml(p.name)}</strong>` })}</span></span>
      ${activeTournament ? `<span class="pill">${toolIcon('trophy')} ${t('tournament.stage', { stage: Math.min(activeTournament.stage + 1, activeTournament.boards.length), total: activeTournament.boards.length, board: boardTitle(currentBoard()) })}</span>` : ''}
      ${s.rules?.demo ? `<span class="pill demo" title="${t('game.demoTitle')}">Demo</span>` : ''}
      <span class="turn-stats"><span>${s.rules?.maxRounds
        ? t('round.ofMax', { n: s.round, max: s.rules.maxRounds })
        : t('round.n', { n: s.round })}</span>
        <span>${t('player.cash')} <b data-turn-money="${id}">${money(p.money)}</b></span></span>
      ${online ? `<span class="pill clock" data-clock aria-label="${t('online.clock')}" ${timeLeft() === null ? 'hidden' : ''}>${clockText(timeLeft() ?? 0)}</span>` : ''}
      ${s.rules?.parkPot ? `<span class="pill" title="${t('game.potTitle')}">${toolIcon('seat')} ${board.currency.symbol} ${s.pot}</span>` : ''}
      ${goalPill(s)}
      ${s.lastRoll ? `<span class="roll">${renderDice(s)}${s.lastSprint ? `<span class="sprint-die" title="${t('game.sprintDie')}">${sprintLabel(s.lastSprint)}</span>` : ''}<span class="roll-total">${total + (typeof s.lastSprint === 'number' ? s.lastSprint : 0)}</span></span>` : ''}
    </div>`;
}

// Pulsanti del turno (o modulo dello scambio), consiglio ed errore: la parte da tenere sempre a portata di dito.
function controlsHtml(s: GameState): string {
  // online, quando tocca a un altro, al posto dei pulsanti si dice chi sta giocando
  const waiting = s.phase !== 'gameOver' && !myTurn(s);
  const actor = actingPlayer(s);
  const actions = waiting
    ? `<div class="actions waiting" data-skip="${t('board3d.skip')}"><p class="wait">${mySeat() === null ? `${t('online.watching')}` : phoneTable()?.waitText(`<strong>${escapeHtml(s.players[actor].name)}</strong>`) ?? t('online.waitTurn', { name: `<strong>${escapeHtml(s.players[actor].name)}</strong>` })}${seatNote(actor)}</p></div>`
    : `${iAmAway() ? `<p class="away-note" role="status">${toolIcon('bot')} ${t('online.awayNote')}</p>` : ''}<div class="actions" data-skip="${t('board3d.skip')}">${buildOpen && kit ? kit.buildPanel(s, ctx, money) : renderTurnActions(s, { secretRevealed: secretRevealedFor === actor, online: !!online }) + (kit && !s.players[actor].isBot ? kit.buildButton(s, ctx) : '')}${undoButton()}</div>`;
  return `
    ${tradeDraft && !waiting ? renderTradeEditor(s, tradeDraft, error) : actions}
    ${!tradeDraft && !waiting && !s.trade && !botToPlay() ? journey.controls(s) : ''}
    ${!tradeDraft && s.phase!=='gameOver' ? planNotes.get(s)??'' : ''}
    ${waiting || (buildOpen && kit) ? '' : helpHtml(s)}
    ${saysHtml()}
    ${error && !(tradeDraft && !waiting) ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ''}
    ${tipHtml(s)}`;
}

// "Dove ho perso": a fine partita il banchiere rivede le scelte di chi gioca su questo schermo.
let lessons: { state: GameState; html: string } | null = null;
// risultato del campionato tra amici per la partita appena finita
let leagueResult: { state: GameState; res: LeagueResult } | null = null;

// Momenti decisivi: i tre momenti che hanno deciso la partita, da rivedere e condividere.
const KEY_MOMENTS = 3;
let keyMoments: { state: GameState; list: KeyMoment[] } | null = null;
function momentLine(m: KeyMoment, s: GameState): string {
  const name = (i: number | undefined) => (i === undefined ? '' : s.players[i]?.name ?? '');
  return t(`km.${m.type}` as MsgKey, {
    round: m.round,
    name: name(m.players[0]),
    other: name(m.players[1]),
    amount: m.amount !== undefined ? money(m.amount) : '',
    ...(m.spaceId ? { space: m.spaceId } : {}),
    ...(m.group ? { group: m.group } : {}),
  });
}
function keyMomentsHtml(s: GameState): string {
  if (!keyMoments || keyMoments.state !== s) return '';
  const list = keyMoments.list;
  return `<section class="summary key-moments" role="region" aria-label="${t('keymoments.title')}">
    <h4>${t('keymoments.button')}</h4>
    ${
      list.length
        ? `<ol class="key-moment-list">${list.map((m) => `<li><span>${escapeHtml(momentLine(m, s))}</span> <button type="button" class="link" data-action="watchMoment" data-move="${m.move}">${t('keymoments.watch')}</button></li>`).join('')}</ol>
           <button type="button" data-action="shareMoments">${t('keymoments.share')}</button> <span class="hint" data-moments-msg role="status"></span>`
        : `<p>${t('keymoments.none')}</p>`
    }
  </section>`;
}
// Analisi della partita e studio del replay: si scaricano la prima volta che servono.
type StudioKit = { studio: typeof import('./studio').studio; analyzeStates: typeof import('../analysis/match').analyzeStates; analyzeMatch: typeof import('../analysis/match').analyzeMatch };
let studioKit: Promise<StudioKit> | null = null;
function loadStudio(): Promise<StudioKit> {
  return (studioKit ??= Promise.all([import('./studio'), import('../analysis/match')]).then(([s, m]) => ({ studio: s.studio, analyzeStates: m.analyzeStates, analyzeMatch: m.analyzeMatch })));
}
function buildKeyMoments({ analyzeStates }: StudioKit): KeyMoment[] {
  const file = session.toFile();
  if (!file) return [];
  return analyzeStates(replayStates(file, ctx), file.actions, ctx, { maxMoments: KEY_MOMENTS }).moments;
}
function lessonHtml(l: Lesson): string {
  const body =
    l.kind === 'rent' && l.rent
      ? `<p>${escapeHtml(text(l.rent))}</p>`
      : `<p>${t('lesson.did', { did: escapeHtml(text(l.did!)) })}</p><p class="lesson-better">${t('lesson.better', { better: escapeHtml(text(l.better!)) })}</p>${l.why.map((w) => `<p class="lesson-why">${escapeHtml(text(w))}</p>`).join('')}`;
  return `<li><strong>${t('lesson.round', { round: l.round })}</strong>${body}</li>`;
}
function buildLessons(s: GameState): string {
  const file = session.toFile();
  if (!file) return '';
  const states = replayStates(file, ctx);
  const seats = mySeats(s);
  const parts = seats.map((seat) => {
    const list = matchLessons(states, file.actions, ctx, seat, t('advice.nothing'));
    const title = t(s.winner === seat ? 'lesson.titleWin' : 'lesson.title');
    return `<h4>${toolIcon('follow')} ${title}${seats.length > 1 ? ` · ${escapeHtml(s.players[seat].name)}` : ''}</h4>${list.length ? `<ol class="lessons">${list.map(lessonHtml).join('')}</ol>` : `<p>${t('lesson.none')}</p>`}`;
  });
  return `<section class="summary lessons-box" role="region" aria-label="${t('lesson.title')}">${parts.join('')}<p class="hint">${t('lesson.hint')}</p></section>`;
}

// Avvisi di pericolo e consiglio del banchiere per chi gioca su questo schermo (mai per i computer).
// Il consiglio si chiede con un tocco (o col tasto C) e vale solo per la mossa di adesso.
let adviceAt: number | null = null;
const planNotes = new WeakMap<GameState, string>();
function explainPlan(prev: GameState, next: GameState, action: Action) {
  const seat = actingPlayer(prev);
  const p = prev.players[seat];
  if (!p?.isBot || p.bot?.plans === false) return;
  const previous = planNotes.get(prev);
  if (previous && (prev.round === next.round || !next.players[next.current]?.isBot)) planNotes.set(next,previous);
  if (action.type !== 'contributeProject' && action.type !== 'chooseChain') return;
  const plan = botPlans(prev,ctx,seat).find(({action:a}) =>
    action.type === 'chooseChain'
      ? a?.type === action.type && a.chainId === action.chainId && a.option === action.option
      : a?.type === action.type && a.projectId === action.projectId && a.amount === action.amount);
  const reason = ['phaseCloses','chainValue','rentBonus','dividend','reserveLow'].find(r=>plan?.reasons.includes(r));
  if (reason) planNotes.set(next, `<aside class="plan-note">${toolIcon('bot')} <strong>${escapeHtml(p.name)}</strong> · ${t(('plan.'+reason) as MsgKey)}</aside>`);
}
function eventNo(s: GameState): number {
  return s.eventCount ?? s.log.length;
}
// Posto della persona che può chiedere aiuto adesso (null se non tocca a una persona).
function helpSeat(s: GameState): number | null {
  if (s.phase === 'gameOver' || tradeDraft || !myTurn(s) || botToPlay()) return null;
  const seat = actingPlayer(s);
  return !s.players[seat] || s.players[seat].isBot ? null : seat;
}
// Sul telefono il consiglio del banchiere è un'icona in alto accanto a "Giocatori":
// la riga in fondo rubava spazio al tabellone.
function adviceIconHtml(s: GameState): string {
  if (helpSeat(s) === null || adviceAt === eventNo(s)) return '';
  return `<button type="button" class="drawer-btn advice-icon" data-action="advice" aria-keyshortcuts="C" aria-label="${t('advice.button')}" title="${t('advice.button')}">${toolIcon('help')}</button>`;
}
function helpHtml(s: GameState): string {
  const seat = helpSeat(s);
  if (seat === null) return '';
  const alerts = loadSettings().alerts === 'on' ? dangerAlerts(s, ctx, seat) : [];
  const advice = adviceAt === eventNo(s) ? bankerAdvice(s, ctx, t('advice.nothing')) : null;
  const alertsHtml = alerts.length
    ? `<ul class="danger-alerts" aria-label="${t('alert.title')}">${alerts.map((a) => `<li>${toolIcon('warning')} ${escapeHtml(text(a))}</li>`).join('')}</ul>`
    : '';
  const adviceHtml = advice
    ? `<div class="advice" role="status">
        <h4>${toolIcon('help')} ${t('advice.title')}</h4>
        <p class="advice-what">${escapeHtml(text(advice.what))}</p>
        ${advice.why.map((w) => `<p class="advice-why">${escapeHtml(text(w))}</p>`).join('')}
        <div class="advice-buttons"><button type="button" class="primary" data-action="adviceDo">${t('advice.do')}</button><button type="button" class="link" data-action="adviceHide">${t('advice.hide')}</button></div>
      </div>`
    : phoneQuery.matches ? '' : `<button type="button" class="link advice-btn" data-action="advice" aria-keyshortcuts="C">${toolIcon('help')} ${t('advice.button')}</button>`;
  return `<div class="table-help">${alertsHtml}${adviceHtml}${secretGoalHtml(s, seat)}</div>`;
}

// Obiettivo segreto di chi gioca adesso: chiuso finché non lo si apre, così gli altri non lo vedono.
function secretGoalHtml(s: GameState, seat: number): string {
  const goal = s.secretGoals?.[seat];
  if (!goal || goal.doneRound !== undefined) return '';
  return `<details class="secret-goal"><summary>${t('secret.title')} <small>${t('secret.show')}</small></summary>
    <p><strong>${escapeHtml(t(`goal.${goal.id}` as MsgKey))}</strong></p>
    <p class="hint">${t('secret.reward', { amount: money(SECRET_GOAL_BONUS) })}</p>
  </details>`;
}

function renderTournamentBanner(): string {
  if (!activeTournament) return '';
  const rows = tournamentStandings(activeTournament);
  const nextBoard = !activeTournament.completed ? boardTitle(currentTournamentBoard(activeTournament)) : '';
  const winner = rows[0];
  return `<section class="tournament-banner">
    <h4>${toolIcon('trophy')} ${t('tournament.standings')}</h4>
    <ol class="tournament-mini">${rows.map((r) => `<li><span>${r.isBot ? toolIcon('bot') + ' ' : ''}${escapeHtml(r.name)}</span><strong>${t('tournament.points', { n: r.points })}</strong></li>`).join('')}</ol>
    ${
      activeTournament.completed
        ? `<p class="winner">${t('tournament.finished', { name: escapeHtml(winner.name), points: winner.points })}</p>`
        : `<button type="button" class="primary" data-action="nextTournamentStage">${toolIcon('normale')} ${t('tournament.nextStage', { board: escapeHtml(nextBoard) })}</button>`
    }
  </section>`;
}

// Notizie, fine partita e registro: si leggono con calma.
// Nel 2D l'evento del quartiere sta al centro del tabellone; nel 3D lì non c'è posto, quindi
// compare nel pannello di fianco.
// ---------- fine partita a tutto schermo ----------
// Il riepilogo (classifica, premi, campionato, momenti, "Dove ho perso") sta in un foglio a tutto
// schermo sopra il tabellone; "Guarda il tabellone" lo chiude e un pulsante nel pannello lo riapre.
let finalBody = '';
let finalHidden: GameState | null = null;
function finalHtml(s: GameState): string {
  if (s.phase !== 'gameOver' || finalHidden === s || !finalBody) return '';
  const w = s.winner === null ? null : s.players[s.winner];
  const title = w ? t(s.rules?.teams ? 'final.teamTitle' : 'final.title', { name: escapeHtml(s.rules?.teams ? teamName(s, w.id) : w.name) }) : t('game.over');
  return `<div class="final-screen" role="dialog" aria-modal="true" aria-labelledby="final-title">
    <div class="final-box" style="--c:${w ? playerColor(w) : 'var(--accent)'}">
      <header class="final-head">
        ${w ? playerBadge(s, w.id) : ''}
        <h2 id="final-title">${title}</h2>
        <button type="button" class="final-close" data-action="finalHide">${t('final.board')}</button>
      </header>
      ${finalBody}
    </div>
  </div>`;
}

// ---------- "Passa il dispositivo a…" ----------
// Con più persone sullo stesso dispositivo, quando tocca a un'altra persona compare una schermata
// col suo nome: chi passa il telefono non lascia in vista obiettivo segreto, consigli e scambi.
let handoffSeat: number | null = null;
function needsHandoff(s: GameState): number | null {
  if (online || s.phase === 'gameOver' || loadSettings().handoff === 'off') return null;
  if (s.players.filter((p) => !p.isBot && !p.bankrupt).length < 2) return null;
  const actor = actingPlayer(s);
  if (s.players[actor]?.isBot) return null;
  // la prima persona di una partita non deve passare niente a nessuno
  if (handoffSeat === null) handoffSeat = actor;
  return handoffSeat === actor ? null : actor;
}
function handoffHtml(s: GameState): string {
  const seat = needsHandoff(s);
  if (seat === null) return '';
  const p = s.players[seat];
  return `<div class="handoff" role="dialog" aria-modal="true" aria-labelledby="handoff-title" style="--c:${playerColor(p)}">
    <div class="handoff-box">
      ${playerBadge(s, seat)}
      <p>${t('handoff.pass')}</p>
      <h2 id="handoff-title">${escapeHtml(p.name)}</h2>
      <p class="hint">${t(s.trade ? 'handoff.trade' : s.phase === 'auction' ? 'handoff.auction' : 'handoff.turn')}</p>
      <button type="button" class="primary" data-action="handoff">${t('handoff.ready', { name: escapeHtml(p.name) })}</button>
    </div>
  </div>`;
}

function infoHtml(s: GameState): string {
  const rematchInfo = online?.room.rematch
    ? online.role === 'host'
      ? {
          accepted: [...online.room.rematch.accepted],
          declined: [...online.room.rematch.declined],
          pending: [...online.room.rematch.pending],
        }
      : online.room.rematch
    : null;
  const onlineRematch = online && s.phase === 'gameOver' ? renderOnlineRematch(s, online.role, mySeat(), rematchInfo) : '';
  finalBody = s.phase === 'gameOver' ? (journey.active ? journey.result : '') + renderSummary(s, ctx, { titles: myTitles(s), unlocked: newGoals, canReplay: !!session.toFile(), canRematch: !online && !activeTournament && !journey.active, boardName: boardTitle(currentBoard()), canLessons: !!session.toFile() && mySeats(s).length > 0 && lessons?.state !== s, canMoments: !!session.toFile() && keyMoments?.state !== s }) + (leagueResult?.state === s ? leagueSummaryHtml(leagueResult.res) : '') + keyMomentsHtml(s) + (lessons?.state === s ? lessons.html : '') + onlineRematch + renderTournamentBanner() : '';
  return `
    ${s.phase === 'gameOver' ? (finalHidden === s ? `<button type="button" class="primary final-show" data-action="finalShow">${toolIcon('trophy')} ${t('final.show')}</button>` : '') : viewMode === '3d' ? renderEvents(s) : ''}
    ${expedition(s, mySeats(s), viewMode === '3d')}
    ${selected ? '' : `<p class="hint">${t('hint.tapSpace')}</p>`}`;
}

function viewButtons(part: 'all' | 'map' | 'extra' = 'all'): string {
  // ogni icona ha sotto il suo nome breve: niente da indovinare (il nome lungo resta per i lettori di schermo)
  const button = (action: string, icon: Parameters<typeof toolIcon>[0], label: string, short: string, pressed?: boolean) =>
    `<button data-action="${action}" aria-label="${label}" title="${label}"${pressed === undefined ? '' : ` aria-pressed="${pressed}"`}>${toolIcon(icon)}<span class="lbl" aria-hidden="true">${short}</span></button>`;
  const follow = cameraMode === 'follow';
  const three = viewMode === '3d';
  const skyLabel = t(SKY_LABELS[skyMode][1]);
  const speedLabel = t(`speed.${speed.id}` as MsgKey);
  const map = [
    three ? button('camera', follow ? 'overview' : 'follow', t(follow ? 'tools.overview' : 'tools.follow'), t(follow ? 'cap.overview' : 'cap.follow')) : '',
    three ? button('sky', skyMode, t('tools.sky', { label: skyLabel }), t('cap.sky')) : '',
    webglAvailable() ? button('toggleView', three ? 'grid' : 'cube', t(three ? 'tools.view2d' : 'tools.view3d'), three ? '2D' : '3D') : '',
    button('speed', speed.id, t('tools.speed', { label: speedLabel }), speedLabel),
    button('openOverview', 'chart', t('overview.title'), t('overview.button')),
    button('settings', 'settings', t('settings.title'), t('cap.settings')),
  ].join('');
  const extra = [
    button('atlas','overview',t('tools.atlas'),t('cap.atlas')),
    three ? button('cinema', 'cinema', t('tools.cinema'), t('cap.cinema')) : '',
    button('openShortcuts', 'keyboard', t('shortcuts.title'), t('shortcuts.button').replace(/^\S+ /, '')),
    button('toggleSfx', audio.sfxOn ? 'sound' : 'muted', t('tools.sfx'), t('tools.sfxShort'), audio.sfxOn),
    button('toggleMusic', 'music', t('tools.music'), t('tools.music'), audio.musicOn),
  ].join('');
  return part === 'map' ? map : part === 'extra' ? extra : map + extra;
}

function render(): void {
  drawScreen();
  kitSync();
}

// Comodità per il telefono (./mobileKit, scaricato alla prima partita): cantiere, tasto Indietro, schermo acceso.
let kit: typeof import('./mobileKit') | null = null;
let buildOpen = false;
const overlayOpen = () => !!(activeModal || selected || buildOpen || tradeDraft || drawerOpen);
function kitSync(): void {
  const s = session.state;
  const playing = !!s && !resumeOffered;
  if (buildOpen && (!s || !kit || !['roll', 'endTurn'].includes(s.phase) || !!s.trade || botToPlay())) buildOpen = false;
  if (playing && !kit) {
    void import('./mobileKit').then((m) => {
      kit = m;
      m.installBack({
        open: overlayOpen,
        inGame: () => !!session.state && !resumeOffered,
        closeTop() {
          if (activeModal) activeModal = null;
          else if (selected) selected = null;
          else if (buildOpen) buildOpen = false;
          else if (tradeDraft) tradeDraft = null;
          else drawerOpen = false;
          render();
        },
      });
      render();
    });
    return;
  }
  kit?.syncBack();
  kit?.keepAwake(playing && s.phase !== 'gameOver');
}

function drawScreen(): void {
  const s = session.state;
  if (!s || resumeOffered) audio.stopScene();
  else {
    audio.setScene(currentBoard());
    audio.setMusicState(musicStateFor(s));
    if(viewMode==='2d')audio.setEnvironment({distance:10,x:0,z:0,rain:0,wind:.25,dayPhase:.5});
  }
  if (online && !s) return showLobby();
  if (!s || resumeOffered) return showSetup();
  prepareDirector();
  const focus = focusKey();
  if (viewMode === '3d') render3d(s);
  else {
    animating = false;
    render2d(s);
  }
  if(viewMode==='2d' || board3d)tableReady?.();
  restoreFocus(focus);
  bots.schedule();
}

// ---------- tastiera (B43): il focus non si perde quando la pagina si ridisegna ----------

// Ultimo modo usato per giocare: con la tastiera il focus segue il pulsante principale.
let usingKeyboard = false;
document.addEventListener('keydown', (e) => {
  if (['Tab', 'Enter', ' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'Escape'].includes(e.key)) usingKeyboard = true;
}, true);
document.addEventListener('pointerdown', () => (usingKeyboard = false), true);

const FOCUS_ATTRS = ['data-action', 'data-space', 'data-group', 'data-landmark', 'data-option', 'data-amount', 'data-say', 'data-tip', 'name', 'id'];

// Un selettore che ritrova "lo stesso" elemento dopo il ridisegno.
function focusKey(): string | null {
  const el = document.activeElement;
  if (!el || el === document.body || !app.contains(el)) return usingKeyboard && el === document.body ? '' : null;
  const parts = FOCUS_ATTRS.filter((a) => el.hasAttribute(a)).map((a) => `[${a}="${CSS.escape(el.getAttribute(a)!)}"]`);
  if (el.matches('.board3d')) return '.board3d';
  return parts.length ? el.tagName.toLowerCase() + parts.join('') : '';
}

function visible(el: Element): el is HTMLElement {
  return el instanceof HTMLElement && el.getClientRects().length > 0 && !(el as HTMLButtonElement).disabled;
}

// key null: il focus era fuori dalla partita e non si tocca. Altrimenti si torna allo stesso elemento
// o, se è sparito (un pulsante del turno appena usato), al pulsante principale del turno.
function restoreFocus(key: string | null): void {
  if (key === null || !usingKeyboard && key === '') return;
  if (document.activeElement && document.activeElement !== document.body && app.contains(document.activeElement)) return;
  const same = key ? [...app.querySelectorAll(key)].find(visible) : undefined;
  const next = same
    ?? [...app.querySelectorAll('.handoff button, .final-screen .final-close, .actions .primary, .actions button, .trade-editor input, .trade-editor button')].find(visible);
  // se non c'è niente da usare (gioca il computer) il focus resta sulla pagina e torna al primo pulsante che compare
  next?.focus({ preventScroll: true });
}

// Frecce sul tabellone: nel 2D si sposta il focus tra le caselle, nel 3D si sceglie la casella.
function moveOnBoard(from: number, key: string): number | null {
  const n = board.spaces.length;
  if (key === 'ArrowRight' || key === 'ArrowDown') return (from + 1) % n;
  if (key === 'ArrowLeft' || key === 'ArrowUp') return (from - 1 + n) % n;
  if (key === 'Home') return 0;
  if (key === 'End') return n - 1;
  return null;
}

app.addEventListener('keydown', (e) => {
  const s = session.state;
  const el = e.target as HTMLElement;
  if (!s || e.altKey || e.ctrlKey || e.metaKey) return;
  const space = el.closest<HTMLElement>('.board [data-space]');
  if (space) {
    const i = moveOnBoard(board.spaces.findIndex((sp) => sp.id === space.dataset.space), e.key);
    if (i === null) return;
    e.preventDefault();
    const nextBtn = app.querySelector<HTMLElement>(`.board [data-space="${board.spaces[i].id}"]`);
    if (!nextBtn) return;
    space.tabIndex = -1;
    nextBtn.tabIndex = 0;
    nextBtn.focus({ preventScroll: true });
    paperView.reveal(nextBtn);
    return;
  }
  if (board3d?.cinema) return;
  if (el.matches('.board3d')) {
    // + e − per avvicinarsi, Maiusc con le frecce per girare, 0 per tornare alla vista proposta
    const view = { '+': () => board3d?.zoomBy(0.85), '=': () => board3d?.zoomBy(0.85), '-': () => board3d?.zoomBy(1 / 0.85), '0': () => board3d?.resetView() }[e.key];
    const turn = e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight');
    if (view || turn) {
      e.preventDefault();
      if (view) view();
      else board3d?.rotateBy(e.key === 'ArrowLeft' ? 0.26 : -0.26);
      return;
    }
    const from = selected ? board.spaces.findIndex((sp) => sp.id === selected) : s.players[s.current].position;
    const i = moveOnBoard(from, e.key);
    if (i === null) return;
    e.preventDefault();
    selectSpace(board.spaces[i].id);
  }
});

// Seleziona una casella (o la deseleziona) e la descrive a voce.
function selectSpace(spaceId: string | null): void {
  if(tradeDraft && spaceId){
    const box=[...app.querySelectorAll<HTMLInputElement>('#trade-form input[data-trade$="-space"]')].find(x=>x.value===spaceId);
    if(box){box.click();return;}
  }
  selected = selected === spaceId ? null : spaceId;
  error = '';
  if (selected && session.state) announce(`${spaceLabel(session.state, board.spaces.findIndex((sp) => sp.id === selected))}. ${t('announce.cardOpen')}`);
  render();
}

function undoButton(): string {
  if (online || !session.canUndo) return '';
  return `<button class="undo" data-action="undo" title="${t('undo.title')}">↩ ${t('btn.cancel')}</button>`;
}

// Struttura della partita, uguale nel 2D e nel 3D: tabellone, pannello laterale e,
// sul telefono, barra delle azioni in basso con il pannello laterale come cassetto.
function gameShell(stage: string, mode: ViewMode): string {
  return `
    <div class="game game${mode} ${drawerOpen ? 'drawer-open' : ''}">
      <div class="stage">
        ${stage}
        <div class="view-buttons overlay"></div>
        <div class="card-slot"></div>
        ${mode==='3d' && currentBoard()==='lago' ? '<button class="lake-photo" data-action="lakePhoto">📷 PNG</button>' : ''}
        ${mode === '3d' ? `<button class="leave-film" data-action="cinema">${toolIcon('backward')} ${t('tools.return')}</button>` : ''}
      </div>
      <aside class="side" aria-label="${t('side.label')}">
        <button class="drawer-close" data-action="drawer">${toolIcon('close')} ${t('btn.close')}</button>
        <div class="view-buttons in-drawer"></div>
        <div class="hud"></div>
        <div class="players-list"></div>
        ${online ? phoneTable()?.footerHtml(online.code) ?? `<p class="saved">${t('online.savedNote', { code: `<strong>${online.code}</strong>` })}</p>` : `<p class="saved">${t('save.auto')}</p>`}
        <details class="game-menu"><summary>${toolIcon('settings')} ${t('game.menu')}</summary>
        ${online ? '' : `<details class="slots-box">
          <summary>${t('save.copyOrExport')}</summary>
          <form class="slot-form" data-slot-form>
            <label for="slot-name">${t('save.name')}</label>
            <div class="slot-row">
              <input id="slot-name" name="slotName" maxlength="60" placeholder="${escapeHtml(defaultSlotName())}" autocomplete="off">
              <button type="submit">${t('save.copy')}</button>
            </div>
          </form>
          <button data-action="exportGame">${t('save.export', { ext: FILE_EXT })}</button>
          <p class="slot-msg" role="status" aria-live="polite"></p>
        </details>`}
        ${!online || online.role === 'host' ? `<button class="link" data-action="manageSeats">${toolIcon('pawn')} ${t('seats.manage')}</button>` : ''}
        <a class="report-link" data-report href="#" target="_blank" rel="noopener">${t('report.link')}</a>
        </details>
        <button class="link quit-link" data-action="quit">${online ? t('online.leave') : t('game.quit')}</button>
        <section class="operations" aria-label="${t('log.title')}">
          <header><strong>${t('log.title')}</strong><button type="button" class="link" data-action="copyLog">${t('log.copy')}</button></header>
          <div class="operation-feedback" aria-hidden="true"></div>
          <ol class="log" reversed tabindex="0" aria-label="${t('table.lastMoves')}"></ol>
        </section>
      </aside>
      <div class="action-bar"></div>
      <div class="modal-slot"></div>
      <div class="final-slot"></div>
      <div class="handoff-slot"></div>
    </div>`;
}

// Riempie i pannelli: sul telefono i comandi vanno nella barra in basso, altrove in cima al pannello laterale.
const openPanels = new Set<string>();
app.addEventListener('toggle', e => {
  const panel = e.target as HTMLDetailsElement;
  const key = panel.dataset.panel;
  if (!key || !panel.isConnected) return;
  if (panel.open) openPanels.add(key);
  else openPanels.delete(key);
  audio.cue(panel.open ? 'panelOpen' : 'panelClose');
}, true);
let compact = readPref(KEYS.compact) === '1';

// Sullo schermo del tavolo con telecomandi nessuna previsione privata.
function forecastSeat(s: GameState): number | null {
  if (s.phase === 'gameOver' || phoneTable() || needsHandoff(s) !== null) return null;
  if (online) return mySeat();
  const seat = actingPlayer(s);
  return s.players[seat]?.isBot ? null : seat;
}

const operationLog = new WeakMap<HTMLOListElement, {
  state: GameState; language: ReturnType<typeof getLang>; newsFrom: number; rows: string;
}>();

function fillPanels(s: GameState): void {
  const phone = phoneQuery.matches;
  const game = app.querySelector<HTMLElement>('.game')!;
  game.classList.toggle('drawer-open', phone && drawerOpen);
  game.classList.toggle('busy', animating);
  const log = game.querySelector<HTMLOListElement>('.operations .log')!;
  const shownLog = operationLog.get(log);
  if (shownLog?.state !== s || shownLog.language !== getLang() || shownLog.newsFrom !== newsFrom) {
    const total = s.eventCount ?? s.log.length;
    const rows = s.log.slice().reverse().map((entry, i) => {
      const { category, icon } = operationStyle(entry);
      return `<li data-operation="${category}"${total - i > newsFrom ? ' class="recent"' : ''}>
        <span class="operation-icon" aria-hidden="true">${toolIcon(icon)}</span><span>${escapeHtml(text(entry))}</span>
        </li>`;
    }).join('');
    if (shownLog?.rows !== rows) {
      const top = log.scrollTop, height = log.scrollHeight;
      log.start = total;
      log.innerHTML = rows;
      if (top > 0) log.scrollTop = top + log.scrollHeight - height;
    }
    operationLog.set(log, { state: s, language: getLang(), newsFrom, rows });
  }
  app.querySelector('.hud')!.innerHTML = phone ? infoHtml(s) : turnHtml(s) + controlsHtml(s) + infoHtml(s);
  app.querySelector('.action-bar')!.innerHTML = phone
    ? `<div class="bar-head">${turnHtml(s)}${adviceIconHtml(s)}<button class="drawer-btn" data-action="drawer" aria-expanded="${drawerOpen}">${toolIcon('pawn')} ${t('side.players')}</button></div>${controlsHtml(s)}${guestWallet(s)}`
    : '';
  const actions = game.querySelector(phone ? '.action-bar > .actions' : '.hud > .actions');
  const primary = actions?.querySelector<HTMLButtonElement>(':scope > button.primary');
  if (primary && actions) {
    const optional = actions.querySelectorAll<HTMLButtonElement>(':scope > button:is([data-action=openTrade],[data-action=openBuild])');
    if (optional.length) {
      const menu = document.createElement('details');
      menu.className = 'turn-more';
      menu.dataset.panel = 'turn-more';
      const summary = document.createElement('summary');
      summary.textContent = t('table.moreActions');
      menu.append(summary, ...optional);
      actions.append(menu);
    }
    // Le fasi con più alternative restano leggibili nel pannello, con il pulsante principale per primo.
    if (!phone && !s.trade && !s.players[s.current].inJail && primary.matches('[data-action=roll],[data-action=endTurn],[data-action=buy]')) {
      const slot = document.createElement('div');
      slot.className = 'actions pop-main';
      slot.dataset.skip = t('board3d.skip');
      slot.append(...actions.querySelectorAll(':scope > .payment-preview'), primary);
      game.querySelector('.hud > .turn')!.append(slot);
    }
  }
  game.classList.toggle('compact-players',compact);
  app.querySelector('.players-list')!.innerHTML = `<button type="button" class="fold-players" data-fold aria-expanded="${!compact}">${t(compact ? 'journey.expanded' : 'journey.compact')}</button>` + renderPlayers(s, forecastSeat(s));
  for (const panel of app.querySelectorAll<HTMLDetailsElement>('details[data-panel]')) panel.open = panel.open || openPanels.has(panel.dataset.panel!);
  board3d?.setStyle(readStyle());
  // sul telefono, nel 2D, i comandi della vista stanno nel cassetto
  const toolsInDrawer = phone && viewMode === '2d';
  app.querySelector('.view-buttons.overlay')!.innerHTML = toolsInDrawer ? '' : viewButtons(phone ? 'map' : 'all');
  app.querySelector('.view-buttons.in-drawer')!.innerHTML = phone ? viewButtons(toolsInDrawer ? 'all' : 'extra') : '';
  const stage = game.querySelector('.stage')!;
  const card = game.querySelector<HTMLElement>('.card-slot')!;
  if (phone && card.parentElement === stage) stage.after(card);
  else if (!phone && card.parentElement !== stage) stage.append(card);
  card.innerHTML = selected ? renderSpaceCard(s, selected) : '';
  const details = card.querySelector<HTMLDetailsElement>('[data-panel]');
  if (details) details.open = openPanels.has(details.dataset.panel!);
  const modalSlot = app.querySelector('.modal-slot');
  if (modalSlot) {
    modalSlot.innerHTML = activeModal === 'overview' ? renderOverviewModal(s) : activeModal === 'shortcuts' ? renderShortcutsModal() : '';
  }
  const finalSlot = app.querySelector('.final-slot');
  if (finalSlot) finalSlot.innerHTML = finalHtml(s);
  for(const b of app.querySelectorAll<HTMLButtonElement>('[data-action=restoreDraft]'))
    b.disabled=savedDraft?.state!==s || !!savedDraft?.draft.counter!==!!tradeDraft?.counter;
  if(latest?.state===s && !s.trade && !s.auction?.secret){
    const box=document.createElement('details');
    box.className='ledger';
    box.innerHTML=`<summary>${t('studio.last')}</summary>${latest.lines.map(line=>`<div>${escapeHtml(line)}</div>`).join('')}`;
    app.querySelector('.players-list')?.append(box);
  }
  const handoffSlot = app.querySelector('.handoff-slot');
  if (handoffSlot) handoffSlot.innerHTML = handoffHtml(s);
  const passing=!!handoffSlot?.innerHTML;
  for(const el of game.querySelectorAll<HTMLElement>('.players-list,.hud,.action-bar,.side')){
    el.inert=passing;
    el.classList.toggle('shielded',passing);
  }
  game.classList.toggle('has-overlay', !!(finalSlot?.innerHTML || handoffSlot?.innerHTML));
}

// Nel 2D la pagina del tavolo resta la stessa tra una mossa e l'altra: si sostituiscono solo le caselle
// cambiate e il centro del tabellone. Ridisegnare tutto a ogni mossa costava molto sui telefoni lenti.
let last2d: { key: string; open: string; cells: string[]; center: string; board: HTMLElement } | null = null;
function render2d(s: GameState): void {
  destroy3d();
  const parts = boardParts(s, selected);
  const key = `${getLang()}|${online?.code ?? ''}|${!!phoneTable()}|${parts.open}`;
  const old = last2d;
  if (old && old.key === key && old.board.isConnected && app.querySelector('.game.game2d')) {
    const tiles = old.board.children;
    parts.cells.forEach((html, i) => {
      if (html !== old.cells[i]) tiles[i]?.insertAdjacentHTML('afterend', html), tiles[i]?.remove();
    });
    if (parts.center !== old.center) old.board.querySelector(':scope > .center')!.outerHTML = parts.center;
    last2d = { ...old, cells: parts.cells, center: parts.center };
  } else {
    app.innerHTML = gameShell(`${parts.open}${parts.cells.join('')}${parts.center}</div>`, '2d');
    const board = app.querySelector<HTMLElement>('.stage > .board')!;
    paperView.mount(board);
    last2d = { key, ...parts, board };
  }
  fillPanels(s);
}

let loading3d = false;
function render3d(s: GameState): void {
  paperView.reset();
  // la scena 3D si crea una sola volta: ridisegniamo solo i pannelli HTML
  if (!board3d) {
    if (!app.querySelector('.game3d .board3d')) app.innerHTML = gameShell(`<div class="board3d" tabindex="0" role="region" aria-label="${t('board3d.label')}"><p class="loading-3d">${t('board3d.loading')}</p></div>`, '3d');
    fillPanels(s);
    if (loading3d) return;
    loading3d = true;
    // three.js si scarica solo la prima volta che serve
    load3d()
      .then(({ Board3D }) => {
        loading3d = false;
        if (!session.state || viewMode !== '3d' || board3d) return;
        create3d(Board3D);
        render();
      })
      .catch(() => {
        // senza rete e senza copia salvata del 3D: si gioca in 2D
        loading3d = false;
        viewMode = '2d';
        render();
      });
    return;
  }
  fillPanels(s);
  board3d.update(s, selected);
}

function create3d(Board3DClass: typeof Board3D): void {
  const box = app.querySelector<HTMLDivElement>('.board3d')!;
  box.innerHTML = '';
  board3d = new Board3DClass(
    box,
    (spaceId) => selectSpace(spaceId),
    (busy) => {
      animating = busy;
      app.querySelector('.game')?.classList.toggle('busy', busy);
      if (!busy) {
        finishMove?.();
        finishMove = null;
        bots.schedule();
      }
    },
    () => {
      // grafica 3D persa: si ricrea la scena con lo stato attuale (la partita non si ferma)
      destroy3d();
      setTimeout(() => {
        if (session.state && viewMode === '3d' && !board3d) render();
      }, 300);
    },
  );
  board3d.quality = loadSettings().quality;
  board3d.onQualityChange = (level, lowered) => {
    // "automatica" è scesa da sola: lo si dice una volta, dove compaiono gli avvisi
    if (lowered) showNotices([{ k: 'settings.qualityLowered', p: { level: t(`settings.quality.${level}` as MsgKey) } }]);
  };
  board3d.cameraMode = cameraMode;
  board3d.skyMode = skyMode;
  board3d.speed = speed.factor;
  if(currentBoard()==='lago')board3d.onFestival=()=>audio.lakeFestival();
  board3d.onEnvironment=env=>audio.setEnvironment(env);
  board3d.onHop = () => audio.play('hop');
}

let finishMove: (() => void) | null = null;
function destroy3d(): void {
  finishMove = null;
  animating = false;
  board3d?.dispose();
  board3d = null;
}

function act(action: Action): void {
  const before = session.state;
  if (!before) return;
  if (online) {
    // quando tocca a un altro non si manda niente (il computer lo muove solo chi ha creato il tavolo)
    if (!myTurn(before) && !botToPlay()) return;
    // online la mossa la controlla e la applica chi ha creato il tavolo; lo stato nuovo arriva in onTableChange
    if (online.role === 'guest') online.room.send(action);
    else {
      const reason = online.room.act(action);
      if (reason) {
        error = t(reason.k, reason.p);
        audio.play('error');
        render();
      }
    }
    return;
  }
  const actorBot = !!before.players[actingPlayer(before)].isBot;
  // le azioni di una persona azzerano le notizie; quelle del computer si accumulano
  if (!actorBot || !lastActorBot) newsFrom = before.eventCount ?? 0;
  lastActorBot = actorBot;
  try {
    const prev = session.apply(action);
    error = '';
    afterMove(prev, session.state!, action, !actorBot);
  } catch (e) {
    if (e instanceof RuleError) {
      error = t(e.key, e.params);
      audio.play('error');
    } else throw e;
  }
  persist();
  render();
}

// Mossa del "giocatore uno" sui posti (seatAdmin.ts): online la applica il tavolo, qui la sessione.
// Restituisce il testo dell'errore, o null.
function seatAction(action: SeatAction): string | null {
  const before = session.state;
  if (!before || online?.role === 'guest') return t('err.notNow');
  if (online) {
    const reason = online.room.admin(action);
    return reason ? t(reason.k, reason.p) : null;
  }
  try {
    const prev = session.apply(action);
    error = '';
    newsFrom = before.eventCount ?? 0;
    afterMove(prev, session.state!, action, true);
  } catch (e) {
    if (e instanceof RuleError) return t(e.key, e.params);
    throw e;
  }
  persist();
  render();
  return null;
}

// Il posto di chi gioca su questo dispositivo, se c'è una sola persona al tavolo.
function soleHuman(s: GameState): number | null {
  const people = s.players.filter((p) => !p.isBot);
  return people.length === 1 ? people[0].id : null;
}

// giorno della partita del giorno in corso (null se è una partita normale)
let dailyDay: string | null = null;

// I posti giocati da una persona su questo dispositivo (online è solo il proprio).
function mySeats(s: GameState): number[] {
  if (online) {
    const seat = mySeat();
    return seat === null ? [] : [seat];
  }
  return s.players.filter((p) => !p.isBot).map((p) => p.id);
}

// Traguardi appena raggiunti (si mostrano nel riepilogo) e profilo aggiornato.
let newGoals: { icon: ToolIconName; title: string; prize: string }[] = [];
function checkGoals(state: GameState): void {
  newGoals = [];
  // con un giocatore tolto a mano la partita non conta per traguardi e carriera
  if (state.players.some((p) => p.left)) return;
  const presetId = loadPreset();
  const seats = mySeats(state);
  // alla prima partita finita il padrone del dispositivo è chi gioca al primo posto da persona
  if (!online && seats.length && ownerName() === null) setOwnerName(state.players[seats[0]].name);
  const file=session.toFile();
  const frames=file && file.state===state ? replayStates(file,ctx):[];
  const bonuses=state.players.map(()=>({auctionsWon:0,fairTrades:0}));
  for(let i=1;i<frames.length;i++){
    const prev=frames[i-1],next=frames[i],auction=prev.auction;
    if(auction && next.auction?.spaceId!==auction.spaceId){
      const owner=next.ownership[auction.spaceId]?.owner;
      if(owner!=null && auction.highestBidder===owner)bonuses[owner].auctionsWon++;
    }
    const trade=prev.trade;
    if(trade && file?.actions[i-1]?.type==='acceptTrade' && tradeVerdict(prev,ctx,trade)==='fair'){
      bonuses[trade.from].fairTrades++;
      bonuses[trade.to].fairTrades++;
    }
  }
  for (const seat of seats) {
    // online il posto è sempre di chi ha il dispositivo; in casa ogni amico ha il suo profilo
    const who = state.players[seat].name;
    const progress = online ? loadProgress() : loadProgressFor(who);
    const base = { state, ctx, seat, stats: state.stats?.[seat] ?? emptyStats(), online: !!online };
    const profile = updateProfile(progress.profile, base, presetId, currentBoard());
    const earned=recordSpecGame(profile.specs,careerGameKey(state,seat),specGameFrom({...base,...bonuses[seat]}));
    profile.specs=earned.specs;
    for(const reward of earned.rewards){
      const [,path,tier]=reward.split('-');
      newGoals.push({icon:'career',title:who,prize:t(('book.'+path) as MsgKey)+' '+tier});
    }
    const last=profile.career?.last;
    if(last && last.key===careerGameKey(state,seat) && !progress.profile.career?.recorded.includes(last.key)){
      newGoals.push({icon:'career',title:state.players[seat].name,prize:`+${last.gain.xp} XP · ${t('career.level')} ${last.gain.levelAfter}`});
    }
    const fresh = newlyUnlocked({ ...base, profile }, progress.unlocked);
    const next = { ...progress, profile, unlocked: [...progress.unlocked, ...fresh.map((a) => a.id)] };
    if (online) saveProgress(next);
    else saveProgressFor(who, next);
    for (const a of fresh) {
      const prize = a.unlock.kind === 'color' ? t('goals.prizeColor', { name: colorName(EXTRA_COLORS[a.unlock.id]) }) : t('goals.prizeTitle', { name: titleLabel(a.unlock.id) });
      newGoals.push({ icon: a.icon, title: achievementTitle(a.id), prize });
    }
  }
  if (newGoals.length) audio.play('win');
}

// Il titolo scelto, accanto al proprio nome nel riepilogo.
function myTitles(s: GameState): Record<number, string> {
  const out: Record<number, string> = {};
  for (const seat of mySeats(s)) {
    const title = (online ? loadProgress() : loadProgressFor(s.players[seat].name)).title;
    if (title) out[seat] = titleLabel(title);
  }
  return out;
}


// ---------- rivedi la partita ----------

let replay: Replay | null = null;

// Finestra con il tabellone 2D che rigioca la partita dal primo lancio.
function openReplay(startAt?: number): void {
  void loadStudio().then((kit) => openReplayWith(kit, startAt));
}
function openReplayWith({ studio, analyzeStates }: StudioKit, startAt?: number): void {
  const file = session.toFile();
  if (!file) return;
  document.querySelector('.replay-dialog')?.remove();
  const dialog = document.createElement('dialog');
  dialog.className = 'replay-dialog';
  dialog.setAttribute('aria-label', t('replay.title'));
  dialog.innerHTML = `
    <div class="replay-board"></div><div class="replay-ticket"></div>
    <div class="replay-bar">
      <button type="button" data-replay="back" aria-label="${t('replay.back')}">${toolIcon('backward')}</button>
      <button type="button" class="primary" data-replay="toggle">${toolIcon('pause')} ${t('replay.pause')}</button>
      <button type="button" data-replay="forward" aria-label="${t('replay.forward')}">${toolIcon('veloce')}</button>
      <input type="range" min="0" max="1000" value="0" data-replay="seek" aria-label="${t('replay.title')}">
      <span class="replay-step" data-replay="step"></span>
      <label class="replay-speed">${t('replay.speed')}
        <select data-replay="speed">${REPLAY_SPEEDS.map((v) => `<option value="${v}" ${v === 2 ? 'selected' : ''}>${v}×</option>`).join('')}</select>
      </label>
      <button type="button" data-replay="close">${t('replay.close')}</button>
    </div>`;
  document.body.append(dialog);
  const boardBox = dialog.querySelector<HTMLElement>('.replay-board')!;
  const seek = dialog.querySelector<HTMLInputElement>('[data-replay=seek]')!;
  const toggle = dialog.querySelector<HTMLButtonElement>('[data-replay=toggle]')!;
  const stepLabel = dialog.querySelector<HTMLElement>('[data-replay=step]')!;
  const draw = (v: { state: GameState; progress: number; done: boolean }) => {
    boardBox.innerHTML = renderBoardBox(v.state, null);
    const previous = frames[Math.round(v.progress * (frames.length - 1))-1];
    const count = (v.state.eventCount ?? 0) - (previous?.eventCount ?? 0);
    const line = count > 0 && v.state.log.slice(-count).find(l=>typeof l==='object' && l.k==='log.draws');
    const card = v.state.pendingCard || (line && typeof line==='object' && line.p?.card);
    dialog.querySelector('.replay-ticket')!.innerHTML = card ? printCard(String(card)) : '';
    seek.value = String(Math.round(v.progress * 1000));
    stepLabel.textContent = t('replay.step', { n: Math.round(v.progress * (replay!.length - 1)) + 1, all: replay!.length });
    toggle.innerHTML = replay!.playing ? `${toolIcon('pause')} ${t('replay.pause')}` : `${toolIcon('normale')} ${t('replay.play')}`;
  };
  const frames = replayStates(file,ctx);
  replay = new Replay(frames,file.actions,draw);
  audio.setPace(replay.speed,true);
  const moments=analyzeStates(frames,file.actions,ctx,{maxMoments:50}).moments;
  const cuts = moments.length ? [...moments].sort((a,b)=>b.score-a.score).slice(0,5).map(m=>m.move+1).sort((a,b)=>a-b) : highlights(frames);
  let timer: ReturnType<typeof setTimeout> | undefined;
  if(frames.length>1){
    const replayContext={board:ctx.board,cards:ctx.cards};
    studio(dialog,replay,frames,moments,ctx,()=>clearTimeout(timer),async()=>(await (await engine()).replayIndex(file,replayContext)).chapters());
  }
  if (cuts.length) {
    const clips = document.createElement('button');
    clips.dataset.replay='clips';
    clips.textContent=t('tools.clips');
    toggle.after(clips);
  }
  function montage(index=0) {
    if (!replay || index>=cuts.length) return;
    replay.seek((cuts[index]-1)/(frames.length-1));
    timer=setTimeout(()=>{
      replay?.seek(cuts[index]/(frames.length-1));
      timer=setTimeout(()=>montage(index+1),1500);
    },650);
  }
  draw(replay.view());
  dialog.addEventListener('click', (e) => {
    const what = (e.target as HTMLElement).closest<HTMLElement>('[data-replay]')?.dataset.replay;
    if (!replay) return;
    if (what) clearTimeout(timer);
    if (what === 'clips') return montage();
    if (what === 'toggle') replay.playing ? replay.pause() : replay.play();
    else if (what === 'back') replay.step(-1);
    else if (what === 'forward') replay.step(1);
    else if (what === 'close') dialog.close();
    else return;
    draw(replay.view());
  });
  dialog.addEventListener('input', (e) => {
    const el = e.target as HTMLInputElement;
    if (!replay) return;
    clearTimeout(timer);
    if (el.dataset.replay === 'seek') replay.seek(Number(el.value) / 1000);
    if (el.dataset.replay === 'speed'){ replay.speed=Number(el.value) as ReplaySpeed;audio.setPace(replay.speed,true); }
  });
  dialog.addEventListener('close', () => {
    clearTimeout(timer);
    audio.setPace(speed.factor);
    document.documentElement.dataset.pace = speed.id;
    replay?.stop();
    replay = null;
    dialog.remove();
  });
  dialog.showModal();
  // dai momenti decisivi: si parte poco prima della mossa e si guarda come va
  if (startAt !== undefined && frames.length > 1) replay.seek(Math.max(0, startAt - 2) / (frames.length - 1));
  replay.play();
  draw(replay.view());
}

// Suoni, dadi, classifica e carta della casella dopo una mossa (fatta qui o arrivata dal tavolo).
function afterMove(prev: GameState, state: GameState, action: Action, mine: boolean): void {
  announce(...moveAnnouncement(prev, state, online ? mySeat() : soleHuman(state)));
  // In 3D i messaggi e le carte aspettano che la pedina sia arrivata.
  stopStage();
  const script = Number.isFinite(speed.factor) ? stageMove(prev, state, action, ctx, speed.id) : undefined;
  if (script) playBeats(script, state, online ? mySeat() : soleHuman(state));
  const changes = moneyChanges(prev, state);
  const lines=changesBetween(prev,state);
  if(lines.length)latest={state,lines};
  explainPlan(prev,state,action);
  const notices = moneyNotices(prev, state).filter(line => line.k === 'log.draws');
  if(prev.phase!=='auction' && state.phase!=='auction' && Number.isFinite(speed.factor)){
    const lines=['groupCompleted','rivalry','protectsCash','buildPlan','tradeProposed','counterOffer'];
    const reason=[...reactionReasons(prev,state,action,ctx),...explainBotAction(prev,action,ctx)]
      .find(r=>lines.includes(r.code) && state.players[r.player]?.isBot);
    if(reason) {
      const sender = state.players[reason.player];
      const phrase = t(('say.'+reason.code) as MsgKey,{name:''}).trim().replace(/^«|»$/g,'');
      reaction(phrase,sender.name,playerColor(sender));
    }
  }
  // il cronista: una frase nei momenti importanti (si spegne dalle impostazioni)
  if (loadSettings().commentator === 'on' && Number.isFinite(speed.factor)) {
    const line = commentary(prev, state, ctx);
    if (line) notices.push(line);
  }
  const moments = bigMoments(prev, state, ctx);
  // la bancarotta è già nel registro; quartieri e palazzi si dicono a parte
  announce(...moments.filter((m) => m.msg.k !== 'moment.bankrupt').map(momentText));
  const showResults = () => {
    if (session.state !== state || !app.querySelector('.game')) return;
    if (!Number.isFinite(speed.factor)) {
      // Il saldo è già definitivo dopo il render. Niente conteggi o code fra turni.
      showNotices(notices, speed.factor);
      return;
    }
    if (script) {

      for (const { beat, skipped } of script.beats) {
        if (skipped) continue;
        if (beat.type !== 'payment' || typeof beat.from !== 'number' || typeof beat.to !== 'number' || !beat.amount) continue;
        transfer(app, [{ seat: beat.from, delta: -beat.amount }, { seat: beat.to, delta: beat.amount }], speed.factor);
      }
    } else transfer(app, changes, speed.factor);
    animateMoney(app, changes, money, (seat) => session.state?.players[seat]?.money ?? 0, speed.factor);
    showNotices(notices, speed.factor);
    const m = moments.at(-1);
    if (m && state.phase !== 'gameOver') showMoment(m, playerColor(state.players[m.seat]), speed.factor);
  };
  setTimeout(() => {
    if(session.state!==state)return;
    if (script) present(script,state);
    if (viewMode === '2d') paperHops(app, prev, state, speed.factor);
    if (board3d?.isBusy) finishMove = showResults;
    else showResults();
  }, 0);
  if (action.type === 'roll') {
    // con le battute il suono dei dadi arriva da playBeats
    if (!script) audio.play('dice');
    if (state.lastRoll) board3d?.showDice(state.lastRoll, prev.current);
  }
  // partita appena finita: il risultato entra nella classifica tra amici
  if (prev.phase !== 'gameOver' && state.phase === 'gameOver') {
    saveLeaderboard(addResult(loadLeaderboard(), state, ctx));
    // campionato tra amici: solo le partite sullo stesso dispositivo con almeno due persone
    if (!online && dailyDay === null && !journey.isChallenge) {
      const res = recordLeagueGame(loadLeague(), state, ctx);
      if (res) saveLeague(res.league);
      leagueResult = res ? { state, res } : null;
    }
    if(!journey.isChallenge)checkGoals(state);
    if (activeTournament && !activeTournament.completed) {
      activeTournament = recordTournamentStage(activeTournament, state, ctx);
      saveTournament(activeTournament);
    }
    // partita del giorno: si ricorda come è andata, per confrontarla con gli amici
    const seat = mySeats(state)[0];
    if (dailyDay !== null && seat !== undefined) writePref(KEYS.daily, JSON.stringify(dailyResult(state, ctx, seat, dailyDay)));
  }
  if (action.type === 'secretBid' || prev.phase !== state.phase) secretRevealedFor = null;
  const sfx = soundFor(prev, state, action);
  // il suono del lancio c'è già: dopo un attimo quello del risultato
  if (sfx && sfx !== 'dice' && (!script || SOLO_SFX.has(sfx))) setTimeout(() => audio.play(sfx,board3d?.sourceAt(state.players[prev.current].position)), action.type === 'roll' ? 450 / speed.factor : 0);
  // dopo il lancio, se la casella di arrivo si può comprare, compare la sua carta
  if (action.type === 'roll' && (mine || !online)) selected = state.phase === 'buy' ? board.spaces[state.players[state.current].position]?.id ?? null : null;
  if (action.type === 'buy' || action.type === 'decline') selected = null;
  if (action.type === 'endTurn' || action.type === 'bankrupt') {
    selected = null;
    tradeDraft = null;
  }
}

// ---------- ciclo 3 (L5-L6): suoni e vibrazioni delle battute ----------
// Con le battute ogni passo della mossa ha il suo suono (dadi, passi, monete, timbro, martelletto...)
// all'istante deciso da paceStep. I suoni di sempre restano solo per ciò che le battute non dicono.
const SOLO_SFX = new Set<Sfx>(['win', 'lastRound', 'groupComplete', 'wheel', 'event', 'secretBid', 'bigRent']);
let haptics: import('./haptics').Haptics | null = null;
void import('./haptics').then((m) => { haptics = m.sharedHaptics(); }).catch(() => undefined);
function playBeats(script: StepPace, state: GameState, seat: number | null): void {
  for (const { beat, at, skipped } of script.beats) {
    if (skipped) continue;
    setTimeout(() => {
      // partita chiusa o cambiata nel frattempo: silenzio
      if (!app.querySelector('.game') || session.state?.seed !== state.seed) return;
      const space = beat.spaces[0] ? board.spaces.findIndex((x) => x.id === beat.spaces[0]) : -1;
      audio.playBeat(beat, space >= 0 ? board3d?.sourceAt(space) : undefined);
      haptics?.forBeat(beat, seat);
    }, at);
  }
}

// Un solo gestore di clic per tutta la pagina.
document.addEventListener('pointerdown',stopStage,{passive:true});
app.addEventListener('click', (e) => {
  if ((e.target as Element).closest('.game.busy .actions[data-skip]')) {
    board3d?.skip();
    return;
  }
  const fold = (e.target as Element).closest<HTMLElement>('[data-fold]');
  if (fold) {
    compact = !compact;
    writePref(KEYS.compact, compact ? '1' : '0');
    fold.closest('.game')?.classList.toggle('compact-players',compact);
    fold.setAttribute('aria-expanded',String(!compact));
    fold.textContent = t(compact ? 'journey.expanded' : 'journey.compact');
    return;
  }
  // l'audio si può attivare solo dopo un gesto dell'utente
  audio.unlock();
  if ((e.target as Element).closest('button.primary, .actions button')) audio.cue('tap');
  // la segnalazione si compila al momento del clic, con le ultime mosse
  const report = (e.target as HTMLElement).closest<HTMLAnchorElement>('[data-report]');
  if (report) {
    report.href = reportUrl(session.state, viewMode);
    return;
  }
  const target = (e.target as HTMLElement).closest<HTMLElement>('[data-action], [data-space]');
  const state = session.state;
  if (!target || !state) return;
  if (target.dataset.action === 'closeModal' && (e.target as HTMLElement).closest('[data-modal-box]') && !(e.target as HTMLElement).closest('.card-close')) return;
  // mentre la pedina si muove le azioni del turno aspettano
  if (target.closest('.game.busy .actions')) return;
  // durante il turno del computer i pulsanti del turno non rispondono
  if (botToPlay() && target.closest('.actions')) return;
  const action = target.dataset.action;
  const spaceId = target.dataset.space;
  if (!action && spaceId) return selectSpace(spaceId);
  switch (action) {
    case 'closeCard':
      selected = null;
      return render();
    case 'openBuild':
    case 'closeBuild':
      buildOpen = action === 'openBuild';
      selected = null;
      error = '';
      return render();
    case 'buildGroup':
      // una casa su ogni via del quartiere che ne ha meno: tante mosse "costruisci", una dopo l'altra
      for (const spaceId of kit?.groupStep(state, ctx, target.dataset.group ?? '') ?? []) {
        act({ type: 'build', spaceId });
        if (error) break;
      }
      return;
    case 'openOverview':
      activeModal = activeModal === 'overview' ? null : 'overview';
      return render();
    case 'openShortcuts':
      activeModal = activeModal === 'shortcuts' ? null : 'shortcuts';
      return render();
    case 'advice':
      adviceAt = eventNo(state);
      return render();
    case 'handoff':
      handoffSeat = actingPlayer(state);
      return render();
    case 'finalHide':
      finalHidden = state;
      return render();
    case 'finalShow':
      finalHidden = null;
      return render();
    case 'keyMoments':
      void loadStudio().then((kit) => {
        if (session.state !== state) return;
        keyMoments = { state, list: buildKeyMoments(kit) };
        render();
        app.querySelector('.key-moments')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      });
      return;
    case 'watchMoment':
      openReplay(Number(target.dataset.move));
      return;
    case 'shareMoments': {
      if (!keyMoments) return;
      const body = `${t('keymoments.shareTitle')}\n${keyMoments.list.map((m) => `• ${momentLine(m, state)}`).join('\n')}`;
      const note = app.querySelector<HTMLElement>('[data-moments-msg]');
      if (navigator.share) void navigator.share({ title: t('keymoments.title'), text: body }).catch(() => undefined);
      else void navigator.clipboard?.writeText(body).then(() => note && (note.textContent = t('keymoments.copied')));
      return;
    }
    case 'compareTrades':
    case 'useAlternative': {
      if(!tradeDraft || tradeDraft.counter || state.trade)return;
      // ciclo 3 (L4): le alternative si calcolano nel motore in background (e il codice arriva solo ora)
      const draft=tradeDraft;
      const index=Number(target.dataset.optionTrade);
      void Promise.all([engine(),import('../analysis/tradeOptions')]).then(async([e,{isAlternativeStale}])=>{
        const options=await e.tradeAlternatives(state,ctx,state.current,{to:draft.to,max:3},{key:'scambio'});
        if(session.state!==state || tradeDraft!==draft)return;
        if(action==='compareTrades'){
          const panel=target.isConnected?target.parentElement?.querySelector('[data-options]'):null;
          if(panel)panel.innerHTML=alternatives(options,state.players.map(p=>p.name),state.current)||t('fair.none');
          return;
        }
        const option=options[index];
        if(!option || isAlternativeStale(option,state,state.current))return;
        const {to,give,get}=structuredClone(option.offer);
        tradeDraft={to,give,get};
        error='';
        render();
      }).catch(()=>undefined);
      return;
    }
    case 'fairTrade': {
      const offer = fairTrade(state, ctx, state.current);
      if (!offer) {
        error = t('fair.none');
        return render();
      }
      tradeDraft = { to: offer.to, give: { ...offer.give, spaces: [...offer.give.spaces] }, get: { ...offer.get, spaces: [...offer.get.spaces] } };
      error = '';
      render();
      announce(t('fair.filled', { name: state.players[offer.to].name }));
      return;
    }
    case 'lessons':
      lessons = { state, html: buildLessons(state) };
      render();
      app.querySelector('.lessons-box')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      return;
    case 'adviceHide':
      adviceAt = null;
      return render();
    case 'adviceDo': {
      if (animating || botToPlay() || !myTurn(state)) return;
      const tip = bankerAdvice(state, ctx);
      adviceAt = null;
      if (tip) act(tip.action);
      else render();
      return;
    }
    case 'closeModal':
      activeModal = null;
      return render();
    case 'drawer':
      drawerOpen = !drawerOpen;
      return render();
    case 'tipOk':
      tutorial.seen.add(target.dataset.tip ?? '');
      saveTutorial(tutorial);
      return render();
    case 'tipOff':
      tutorial.on = false;
      saveTutorial(tutorial);
      return render();
    case 'toggleSfx':
      audio.setSfx(!audio.sfxOn);
      return render();
    case 'share':
      // la carta da condividere si prepara in un pezzo di codice a parte, solo quando serve
      void import('./share').then((m) => m.shareResult(state, ctx)).then((how) => {
        if (how === 'downloaded') showNotices([{ k: 'share.done' }]);
      });
      return;
    case 'replay':
      openReplay();
      return;
    case 'rematch':
      if (online) return;
      startGame(rematchSetup(state, lastSetup ?? { boardId: currentBoard(), rules: state.rules, tipsOn: tutorial.on }, ctx));
      return;
    case 'proposeRematch':
      if (online?.role === 'host') online.room.proposeRematch(randomSeed());
      return;
    case 'acceptRematch':
      if (online?.role === 'guest') online.room.replyRematch(true);
      return;
    case 'declineRematch':
      if (online?.role === 'guest') online.room.replyRematch(false);
      return;
    case 'nextTournamentStage':
      if (activeTournament && !activeTournament.completed) launchTournamentStage(activeTournament);
      return;
    case 'copyChronicle': {
      const content = extractHighlights(state, ctx, boardTitle(currentBoard())).join('\n');
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(content).then(() => showNotices([{ k: 'chronicle.copied' }]), () => {});
      }
      return;
    }
    case 'copyLog': {
      const content = logToText(state, getLang());
      const download = () => {
        const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'registro.txt';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        showNotices([{ k: 'log.downloaded' }]);
      };
      if (navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(content).then(
          () => showNotices([{ k: 'log.copied' }]),
          () => download(),
        );
      } else {
        download();
      }
      return;
    }
    case 'settings': {
      const oldSymbols=loadSettings().symbols;
      openSettings((next) => {
        audio.setVolumes(next.sfxVolume, next.musicVolume);
        if(board3d && next.symbols!==oldSymbols){ destroy3d(); render(); }
        else if (board3d) board3d.quality = next.quality;
      });
      return;
    }
    case 'toggleMusic':
      audio.setMusic(!audio.musicOn);
      return render();
    case 'chainPick':
      if(myTurn(state) && !botToPlay() && target.dataset.chain && (target.dataset.option==='a'||target.dataset.option==='b'))
        act({type:'chooseChain',chainId:target.dataset.chain,option:target.dataset.option});
      return;
    case 'fund': {
      const field=target.closest('.city-work')?.querySelector('input');
      if(myTurn(state) && !botToPlay() && target.dataset.project && field?.reportValidity())
        act({type:'contributeProject',projectId:target.dataset.project,amount:field.valueAsNumber});
      return;
    }
    case 'saveDraft':
      if(tradeDraft) savedDraft={state,draft:structuredClone(tradeDraft)};
      return render();
    case 'restoreDraft':
      if(savedDraft?.state===state && tradeDraft && !!savedDraft.draft.counter===!!tradeDraft.counter){
        tradeDraft=structuredClone(savedDraft.draft);
        render();
      }
      return;
    case 'openTrade': {
      const to = state.players.find((o) => o.id !== state.current && !o.bankrupt)!.id;
      tradeDraft = { to, give: { money: 0, spaces: [] }, get: { money: 0, spaces: [] } };
      error = '';
      return render();
    }
    case 'phonesQr':
      return phones?.showGameQr(online?.code ?? '');
    case 'manageSeats':
      void import('./seatAdmin').then((m) =>
        m.openSeatsPanel({
          state: () => session.state,
          // online il posto di chi ha creato il tavolo resta una persona e resta in gioco
          limits: (seat) => (online?.role === 'host' && !online.room.phoneSeats && seat === online.room.hostSeat ? { control: false, remove: false } : { control: true, remove: true }),
          mine: online ? mySeat() : soleHuman(state),
          apply: seatAction,
        }),
      );
      return;
    case 'toggleSays':
      saysOpen = !saysOpen;
      return render();
    case 'say':
      if (!online) return;
      if (online.role === 'host') online.room.say(online.room.hostSeat, target.dataset.say);
      else if (!online.room.say(target.dataset.say ?? '')) return slowDownNote(online.room.slowUntil - Date.now());
      saysOpen = false;
      return render();
    case 'counterTrade': {
      const tr = state.trade;
      if (!tr) return;
      // si parte dallo scambio ricevuto, girato dal proprio punto di vista
      tradeDraft = {
        to: tr.from,
        give: { money: tr.get.money, spaces: [...tr.get.spaces], ...(tr.get.jailCards ? { jailCards: tr.get.jailCards } : {}), ...(tr.get.shares?.length ? { shares: [...tr.get.shares] } : {}) },
        get: { money: tr.give.money, spaces: [...tr.give.spaces], ...(tr.give.jailCards ? { jailCards: tr.give.jailCards } : {}), ...(tr.give.shares?.length ? { shares: [...tr.give.shares] } : {}) },
        counter: true,
      };
      error = '';
      return render();
    }
    case 'closeTrade':
      tradeDraft = null;
      return render();
    case 'bid':
      return act({ type: 'bid', amount: Number(target.dataset.amount) });
    case 'revealSecretBid':
      secretRevealedFor = actingPlayer(state);
      return render();
    case 'submitSecretBid': {
      const input = target.closest('.secret-bid')?.querySelector<HTMLInputElement>('[data-secret-bid]');
      const amount = Math.max(0, Math.floor(Number(input?.value) || 0));
      secretRevealedFor = null;
      return act({ type: 'secretBid', amount });
    }
    case 'secretPass':
      secretRevealedFor = null;
      return act({ type: 'secretBid', amount: 0 });
    case 'takeLoan':
      return act({ type: 'takeLoan', amount: Number(target.dataset.amount) });
    case 'repayLoan':
      return act({ type: 'repayLoan', amount: Number(target.dataset.amount) });
    case 'chooseCard':
      return act({ type: 'chooseCard', option: Number(target.dataset.option) });
    case 'chooseMortgage':
      return act({ type: 'chooseMortgage', spaceId: String(target.dataset.space), redeem: target.dataset.redeem === '1' });
    case 'pass':
    case 'acceptTrade':
    case 'rejectTrade':
      return act({ type: action });
    case 'toggleView':
      viewMode = viewMode === '3d' ? '2d' : '3d';
      writePref(KEYS.view, viewMode);
      return render();
    case 'sky':
      audio.play('click');
      if (readStyle().climate === 'sunset') writePref(KEYS.climate, 'auto');
      skyMode = skyMode === 'cycle' ? 'day' : skyMode === 'day' ? 'night' : 'cycle';
      writePref(KEYS.sky, skyMode);
      if (board3d) board3d.skyMode = skyMode;
      return render();
    case 'speed':
      speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
      writePref(KEYS.speed, speed.id);
      audio.setPace(speed.factor);
      document.documentElement.dataset.pace = speed.id;
      if (board3d) board3d.speed = speed.factor;
      if (!Number.isFinite(speed.factor)) {
        finishMove = null;
        board3d?.skip();
        stopStage(); clearMoveEffects();
      }
      return render();
    case 'atlas': {
      const file=session.toFile();
      void loadStudio().then(({ analyzeMatch }) => openAtlas(state,selectSpace,file ? analyzeMatch(file,ctx).series : []));
      return;
    }
    case 'lakePhoto': board3d?.saveLakePhoto(); return;
    case 'cinema': {
      audio.play('click');
      if (!board3d) return;
      const active = !board3d.cinema;
      board3d.setCinema(active);
      app.querySelector<HTMLElement>(active ? '.leave-film' : '[data-action="cinema"]:not(.leave-film)')?.focus();
      return;
    }
    case 'camera':
      audio.play('click');
      cameraMode = cameraMode === 'follow' ? 'overview' : 'follow';
      if (board3d) board3d.cameraMode = cameraMode;
      return render();
    case 'newGame':
    case 'quit':
      if (action === 'quit' && !confirmTwice(target)) return;
      if (online) return leaveTable();
      bots.cancel();
      session.clear();
      selected = null;
      error = '';
      persist();
      return render();
    case 'exportGame': {
      const file = session.toFile();
      const input = app.querySelector<HTMLInputElement>('#slot-name');
      if (file) downloadSave(input?.value.trim() || input?.placeholder || 'partita', file);
      return;
    }
    case 'coverDebt':
      if (online) {
        // online si mandano una dopo l'altra le stesse mosse che farebbe il computer
        let s = state;
        const steps: Action[] = [];
        for (let i = 0; i < 200 && s.players[s.current].money < 0; i++) {
          const step = raiseMoney(s, ctx);
          if (!step) break;
          s = applyAction(s, step, ctx);
          steps.push(step);
        }
        steps.forEach(act);
        return;
      }
      newsFrom = state.eventCount ?? 0;
      lastActorBot = false;
      session.coverDebt();
      error = '';
      audio.play('coin');
      persist();
      return render();
    case 'undo':
      if (online || !session.undo()) return;
      latest=null;
      savedDraft=null;
      stopStage(); clearMoveEffects();
      finishMove=null;
      board3d?.skip();
      error = '';
      selected = null;
      persist();
      return render();
    case 'build':
    case 'sell':
    case 'mortgage':
    case 'unmortgage':
      return act({ type: action, spaceId: spaceId! });
    case 'buyShare':
    case 'sellShare':
    case 'sellLandmark':
      return act({ type: action, group: target.dataset.group ?? '' });
    case 'buildLandmark':
      return act({ type: action, group: target.dataset.group ?? '', landmark: (target.dataset.landmark ?? 'fontana') as LandmarkId });
    case 'roll':
    case 'buy':
    case 'decline':
    case 'payJailFine':
    case 'useJailCard':
    case 'endTurn':
      return act({ type: action });
    case 'bankrupt':
      // la bancarotta non si annulla: serve un secondo tocco
      if (!confirmTwice(target)) return;
      return act({ type: action });
  }
});

// Modifiche al modulo dello scambio.
app.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement | HTMLSelectElement;
  if (el.dataset.style === 'finish' || el.dataset.style === 'climate') {
    writePref(KEYS[el.dataset.style], el.value);
    if (el.dataset.style === 'climate') audio.play('event');
    board3d?.setStyle(readStyle());
    return;
  }
  const field = el.dataset.trade;
  if (!field || !tradeDraft || !session.state) return;
  if (field === 'to') {
    tradeDraft = { to: Number(el.value), give: tradeDraft.give, get: { money: 0, spaces: [] } };
    return render();
  }
  if (field === 'give-money' || field === 'get-money') {
    const side = field === 'give-money' ? tradeDraft.give : tradeDraft.get;
    side.money = Math.max(0, Math.floor(Number(el.value) || 0));
    return;
  }
  if (field === 'give-jail' || field === 'get-jail') {
    const side = field === 'give-jail' ? tradeDraft.give : tradeDraft.get;
    const n = Math.max(0, Math.floor(Number(el.value) || 0));
    if (n > 0) side.jailCards = n;
    else delete side.jailCards;
    return;
  }
  if (field === 'give-share' || field === 'get-share') {
    const form = el.closest('form');
    const side = field === 'give-share' ? tradeDraft.give : tradeDraft.get;
    const picked = [...(form?.querySelectorAll<HTMLInputElement>(`input[data-trade="${field}"]:checked`) ?? [])].map((x) => x.value);
    if (picked.length) side.shares = picked;
    else delete side.shares;
    return;
  }
  const side = field === 'give-space' ? tradeDraft.give : tradeDraft.get;
  const id = el.value;
  side.spaces = (el as HTMLInputElement).checked ? [...side.spaces, id] : side.spaces.filter((x) => x !== id);
  refreshTradeSummary();
});

app.addEventListener('submit', (e) => {
  const slotForm = (e.target as HTMLElement).closest<HTMLFormElement>('[data-slot-form]');
  if (slotForm) {
    e.preventDefault();
    const file = session.toFile();
    if (!file) return;
    const input = slotForm.querySelector<HTMLInputElement>('input')!;
    const result = saveSlot(input.value, file);
    const msg = app.querySelector('.slot-msg')!;
    msg.textContent = result.ok ? `${t('save.done', { name: input.value.trim() || input.placeholder })}` : result.reason;
    if (result.ok) {
      input.value = '';
      input.placeholder = defaultSlotName();
    }
    return;
  }
  if ((e.target as HTMLElement).id !== 'trade-form' || !tradeDraft) return;
  e.preventDefault();
  // legge anche i campi soldi e carte prigione non ancora confermati
  const form = e.target as HTMLFormElement;
  for (const input of form.querySelectorAll<HTMLInputElement>('input[type=number]')) {
    const k = input.dataset.trade;
    const val = Math.max(0, Math.floor(Number(input.value) || 0));
    if (k === 'give-money') tradeDraft.give.money = val;
    else if (k === 'get-money') tradeDraft.get.money = val;
    else if (k === 'give-jail') val > 0 ? (tradeDraft.give.jailCards = val) : delete tradeDraft.give.jailCards;
    else if (k === 'get-jail') val > 0 ? (tradeDraft.get.jailCards = val) : delete tradeDraft.get.jailCards;
  }
  const draft = tradeDraft;
  if (draft.counter) act({ type: 'counterTrade', offer: { give: draft.give, get: draft.get } });
  else act({ type: 'proposeTrade', offer: { to: draft.to, give: draft.give, get: draft.get } });
  if (!error) tradeDraft = null;
  render();
});

// Aggiorna "chi completa quale quartiere" mentre si prepara lo scambio, senza ridisegnare il modulo.
function refreshTradeSummary(): void {
  const s = session.state;
  if (!s || !tradeDraft) return;
  const me = tradeDraft.counter && s.trade ? s.trade.to : s.current;
  const html = tradeSummaryHtml(s, { from: me, to: tradeDraft.to, give: tradeDraft.give, get: tradeDraft.get });
  app.querySelectorAll('[data-trade-summary]').forEach((el) => (el.innerHTML = html));
  app.querySelectorAll('[data-trade-recap]').forEach((el) => (el.innerHTML = tradeRecapHtml(tradeDraft!)));
}

// Azioni che non si annullano: il primo tocco chiede conferma, il secondo esegue.
function confirmTwice(button: HTMLElement): boolean {
  if (button.dataset.confirm === 'yes') return true;
  button.dataset.confirm = 'yes';
  button.textContent = t('confirm.again');
  return false;
}

// Scorciatoie da tastiera durante la partita: Esc, ?, O e comandi rapidi del turno.
document.addEventListener('keydown', (e) => {
  if(startingMatch)return;
  const s = session.state;
  if (!s || resumeOffered || (online && lobbyShown)) return;
  if (board3d?.cinema) {
    if (e.key === 'Escape') app.querySelector<HTMLButtonElement>('.leave-film')?.click();
    return;
  }
  const tag = (e.target as HTMLElement | null)?.tagName;
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  if (e.key === 'Escape') {
    if (activeModal) activeModal = null;
    else if (tradeDraft) tradeDraft = null;
    else if (selected) selected = null;
    else if (drawerOpen) drawerOpen = false;
    else return;
    render();
    return;
  }
  if (typing || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === '?') {
    e.preventDefault();
    activeModal = activeModal === 'shortcuts' ? null : 'shortcuts';
    render();
    return;
  }
  if (e.key === 'o' || e.key === 'O') {
    e.preventDefault();
    activeModal = activeModal === 'overview' ? null : 'overview';
    render();
    return;
  }
  if (activeModal || tradeDraft || animating || botToPlay() || !myTurn(s) || s.phase === 'gameOver') return;
  const k = e.key.toLowerCase();
  if (k === 'c' && !s.players[actingPlayer(s)].isBot) {
    e.preventDefault();
    adviceAt = adviceAt === eventNo(s) ? null : eventNo(s);
    render();
    return;
  }
  if ((k === 'r' || (e.key === ' ' && tag !== 'BUTTON')) && s.phase === 'roll') {
    e.preventDefault();
    act({ type: 'roll' });
  } else if (k === 'b' && s.phase === 'buy') {
    e.preventDefault();
    act({ type: 'buy' });
  } else if (k === 'a' && s.phase === 'buy') {
    e.preventDefault();
    act({ type: 'decline' });
  } else if (k === 'e' && s.phase === 'endTurn' && s.players[s.current].money >= 0) {
    e.preventDefault();
    act({ type: 'endTurn' });
  } else if (k === 't' && (s.phase === 'roll' || s.phase === 'endTurn') && !s.trade) {
    const other = s.players.find((o) => o.id !== s.current && !o.bankrupt);
    if (other) {
      e.preventDefault();
      tradeDraft = { to: other.id, give: { money: 0, spaces: [] }, get: { money: 0, spaces: [] } };
      render();
    }
  }
});

// nella versione per Mac i file sono già sul computer: niente service worker
async function boot(){
try { await loadLang(initialLanguage); }
catch { startSettings.lang='it'; }
if(usesCityRules(session.state?.rules))await ensureCityRules();
applySettings(startSettings);
audio.setPace(speed.factor);
document.documentElement.dataset.pace = speed.id;
translateSplash();
if (!DESKTOP) setupOffline();
// app per Mac: già nella schermata di caricamento controlla se su GitHub c'è una versione più nuova
// e, se c'è, la installa da sola e riapre il gioco (la schermata resta finché non ha finito)
const updating = DESKTOP ? import('./desktopUpdate').then((m) => m.updateOnSplash()) : undefined;
setupDesktopLinks();

// lingua cambiata nelle impostazioni: si ridisegna tutto (il 3D rifà le scritte delle caselle)
window.addEventListener(LANG_EVENT, () => {
  if (board3d) destroy3d();
  render();
});

// link di un tabellone (#tabellone=…): si aggiunge ai propri e si sceglie per la prossima partita
const boardLink = linkBoardCode(location.hash);
if (boardLink) {
  history.replaceState(null, '', location.pathname + location.search);
  void decodeBoard(boardLink).then((result) => {
    if (!result.ok) return showNotices([{ k: 'editor.linkBad' }], 1.5);
    const id = saveCustomBoard(result.data);
    writePref(KEYS.board, id);
    // una partita salvata resta sul suo tabellone: quello nuovo è scelto per la prossima
    if (!session.state) useBoard(id);
    refreshBoards(id);
    showNotices([{ k: 'editor.fromLink', p: { name: result.data.title ?? '' } }], 1.5);
  });
}

// link di un tavolo (#tavolo=CODICE): si entra subito
// (nella versione per Mac non c'è il gioco online)
const linkCode = DESKTOP ? null : codeFromHash(location.hash);
// ciclo 3 (L9): link "#trasferisci=<codice>" dal QR di un altro dispositivo: si riceve il profilo
if (!DESKTOP && location.hash.startsWith('#trasferisci=')) {
  void import('./transferView').then((m) => {
    const code = m.transferFromHash();
    history.replaceState(null, '', location.pathname + location.search);
    if (code) void m.openReceiveDialog(code, () => { if (!session.state || resumeOffered) render(); });
  });
}
const savedTable = readSession(HOST_TABLE);
if (linkCode) void enterTable('guest', linkCode);
else if (savedTable) {
  // la pagina di chi ha creato il tavolo si è ricaricata: si riapre lo stesso tavolo
  try {
    const { code, snap } = JSON.parse(savedTable) as { code: string; snap: HostSnapshot };
    if (cleanCode(code) && snap?.state) void enterTable('host', code, snap);
  } catch {
    writeSession(HOST_TABLE, null);
  }
}
window.addEventListener('hashchange', () => {
  const code = DESKTOP ? null : codeFromHash(location.hash);
  if (code && code !== online?.code) {
    if (online) leaveTable();
    void enterTable('guest', code);
  }
});

render();
void (linkCode || savedTable ? loadResumeKit() : restoreFromResume());
void runLoading(viewMode === '3d' ? [{ label: t('board3d.loading'), run: load3d }] : [], updating);
}
void boot();

app.addEventListener('input',e=>{
  const slider=e.target as HTMLInputElement;
  if (slider.matches('[data-funding]')) {
    const value = money(slider.valueAsNumber);
    slider.closest('label')!.querySelector('output')!.value = value;
    slider.setAttribute('aria-valuetext', value);
  }
  if(slider.matches('[data-resize-finance]')) app.style.setProperty('--finance-height',slider.value+'px');
});

// Una sola simulazione per posto e firma. Cambiare lingua riformatta gli stessi dati.

app.addEventListener('toggle', async event => {
  const panel = event.target;
  const state = session.state;
  if (!state || !(panel instanceof HTMLDetailsElement) || !panel.open || !panel.isConnected) return;
  const slot = panel.querySelector<HTMLElement>('[data-outlook]');
  if (!slot || slot.hasChildNodes()) return;
  const id = Number(slot.dataset.outlook);
  if (id !== forecastSeat(state)) return;
  slot.setAttribute('aria-busy', 'true');
  try {
    const { isForecastStale } = await import('../analysis/forecast');
    if (!slot.isConnected || !panel.open || session.state !== state || id !== forecastSeat(state)) return;
    let value = forecasts.get(id);
    if (!value || isForecastStale(value, state)) {
      // ciclo 3 (L4): la simulazione gira nel motore in background
      value = await (await engine()).forecast(state, ctx, id, {}, { key: 'previsione' });
      forecasts.set(id, value);
      if (!slot.isConnected || !panel.open || session.state !== state) return;
    }
    slot.innerHTML = outlook(value);
  } catch (err) {
    // una richiesta più nuova ha preso il posto di questa: risponde quella
    if ((err as { code?: string })?.code !== 'superseded') slot.textContent = t('ledger.unavailable');
  } finally {
    slot.removeAttribute('aria-busy');
  }
}, true);
