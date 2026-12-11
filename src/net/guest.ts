// Un ospite: si presenta all'oste, aspetta l'inizio, manda le sue mosse e mostra lo stato che riceve.
import { actingPlayer, type Action, type Appearance, type GameState } from '../engine';
import { PROTOCOL_VERSION, type Member, type NetMessage } from './protocol';
import { cleanLook, cleanName, cleanRematchProposal } from './sanitize';
import { sayText } from './chat';
import type { Transport } from './transport';
import { DEFAULT_BOARD } from '../data/boards';
import { it as italian } from '../i18n/it';
import { t, type MsgKey, type Params } from '../i18n';

// Il motivo nella lingua di chi gioca (la chiave arriva dalla rete: si usa solo se è una frase nota).
function reasonText(msg: { reason: string; key?: MsgKey; p?: Params }): string {
  return msg.key && Object.hasOwn(italian, msg.key) ? t(msg.key, msg.p) : String(msg.reason ?? '');
}

export class GuestRoom {
  state: GameState | null = null;
  seat: number | null = null;
  members: Member[] = [];
  // come mi chiama l'oste (per riconoscermi nell'elenco)
  myId = '';
  computers = 0;
  boardId: string = DEFAULT_BOARD;
  ready = false;
  lastError = '';
  // chiuso dall'oste (tavolo pieno, versione diversa, tavolo chiuso)
  closed = '';
  // posti scollegati o mossi dal computer per il tempo scaduto, e tempo per ogni mossa
  offline: number[] = [];
  away: number[] = [];
  limitMs: number | null = null;
  // quando è arrivata l'ultima mossa (per il conto alla rovescia, con l'orologio di questo dispositivo)
  lastMoveAt = 0;
  // proposta di rivincita ricevuta dall'oste a fine partita
  rematch: { accepted: number[]; declined: number[]; pending: number[]; timeoutMs: number; receivedAt: number } | null = null;
  private moves = -1;
  private seq = 0;
  private host: string | null = null;
  onChange: ((prev: GameState | null, next: GameState, action: Action | null) => void) | null = null;
  onLobby: ((members: Member[]) => void) | null = null;
  onError: ((reason: string) => void) | null = null;
  onHostLeft: (() => void) | null = null;
  onPresence: (() => void) | null = null;
  onSaid: ((seat: number, id: string) => void) | null = null;
  onRematch: (() => void) | null = null;
  onBoard: ((boardId: string) => void) | null = null;
  // l'oste è tornato dopo essere uscito
  onHostBack: (() => void) | null = null;
  private hadHost = false;

  constructor(
    private transport: Transport,
    public name: string,
    public look: Appearance | null = null,
    // resta uguale se la pagina si ricarica: con questa si riprende il proprio posto
    private key = '',
    private now: () => number = () => Date.now(),
  ) {
    transport.onPeerJoin((peer) => {
      // ci si presenta a chi entra: risponde solo l'oste
      if (!this.host) transport.send({ t: 'hello', v: PROTOCOL_VERSION, name: this.name, look: this.look, key: this.key || undefined }, peer);
    });
    transport.onPeerLeave((peer) => {
      if (peer !== this.host) return;
      // si resta collegati: se l'oste torna (ricaricando la pagina) ci si ripresenta
      this.host = null;
      this.moves = -1;
      this.onHostLeft?.();
    });
    transport.onMessage((msg, from) => this.receive(msg, from));
  }

  get connected(): boolean {
    return this.host !== null;
  }

  // Millisecondi rimasti a chi è di turno (null: nessun limite, o gioca il computer).
  timeLeft(): number | null {
    const s = this.state;
    if (!s || this.limitMs === null || s.phase === 'gameOver' || !this.host) return null;
    const who = actingPlayer(s);
    if (s.players[who].isBot || this.offline.includes(who) || this.away.includes(who)) return null;
    return Math.max(0, this.lastMoveAt + this.limitMs - this.now());
  }

  private receive(msg: NetMessage, from: string): void {
    // l'oste è chi manda la lista del tavolo o il posto
    if ((msg.t === 'lobby' || msg.t === 'welcome') && !this.host) {
      this.host = from;
      if (this.hadHost) this.onHostBack?.();
      this.hadHost = true;
    }
    if (from !== this.host) return;
    switch (msg.t) {
      case 'lobby':
        // anche quello che manda l'oste finisce nella pagina: nomi e colori si ripuliscono
        this.members = msg.members.map((m, i) => ({ ...m, name: cleanName(m.name, t('setup.playerN', { n: i + 1 })), look: m.look ? cleanLook(m.look, i) : null }));
        if (typeof msg.you === 'string') this.myId = msg.you;
        this.computers = msg.computers;
        this.syncBoard(msg.boardId);
        this.onLobby?.(this.members);
        return;
      case 'welcome':
        this.seat = msg.seat;
        this.syncBoard(msg.boardId);
        return;
      case 'presence':
        this.offline = Array.isArray(msg.offline) ? msg.offline.filter(Number.isInteger) : [];
        this.away = Array.isArray(msg.away) ? msg.away.filter(Number.isInteger) : [];
        this.limitMs = typeof msg.limitMs === 'number' && msg.limitMs > 0 ? msg.limitMs : null;
        this.onPresence?.();
        return;
      case 'state': {
        if (msg.n <= this.moves) return;
        this.syncBoard(msg.boardId);
        const prev = this.state;
        msg.state.players.forEach((p, i) => {
          p.name = cleanName(p.name, t('setup.playerN', { n: i + 1 }));
          if (p.appearance) p.appearance = cleanLook(p.appearance, i);
        });
        this.moves = msg.n;
        if (msg.action || !prev) this.lastMoveAt = this.now();
        if (msg.state.phase !== 'gameOver') this.rematch = null;
        this.state = msg.state;
        this.onChange?.(prev, msg.state, msg.action);
        return;
      }
      case 'rematch': {
        const clean = cleanRematchProposal(msg, this.state?.players.length);
        if (!clean) return;
        this.rematch = { ...clean, receivedAt: this.now() };
        this.onRematch?.();
        return;
      }
      case 'said':
        if (Number.isInteger(msg.seat) && sayText(msg.id) && this.state && msg.seat >= 0 && msg.seat < this.state.players.length) this.onSaid?.(msg.seat, msg.id);
        return;
      case 'rejected':
        this.lastError = reasonText(msg);
        this.onError?.(this.lastError);
        return;
      case 'bye':
        this.closed = reasonText(msg);
        this.onError?.(this.closed);
        return;
    }
  }

  private syncBoard(boardId: string | undefined): void {
    if (typeof boardId !== 'string' || !boardId || boardId === this.boardId) return;
    this.boardId = boardId;
    this.onBoard?.(boardId);
  }

  setReady(ready: boolean): void {
    this.ready = ready;
    if (this.host) this.transport.send({ t: 'ready', ready, name: this.name, look: this.look }, this.host);
  }

  send(action: Action): void {
    if (!this.host) return;
    this.lastError = '';
    this.transport.send({ t: 'action', action, seq: ++this.seq }, this.host);
  }

  say(id: string): void {
    if (this.host && this.seat !== null) this.transport.send({ t: 'say', id }, this.host);
  }

  // Risponde alla proposta di rivincita dell'oste ("Ci sto" / "No, grazie").
  replyRematch(accept: boolean): void {
    if (this.host && this.seat !== null) this.transport.send({ t: 'rematchReply', accept: !!accept }, this.host);
  }

  leave(): void {
    this.transport.leave();
  }
}
