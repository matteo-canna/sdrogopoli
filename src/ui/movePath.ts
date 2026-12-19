import type { Action, GameContext, GameState } from '../engine';
import { motionReduced } from './motion';

import type { PaceSpeed, StepPace } from '../contracts/cycle3';

let director: typeof import('../engine/beats') | undefined;
let timing: typeof import('../engine/pace') | undefined;
let stage: typeof import('./direction') | undefined;
let stop: (()=>void) | undefined;
export function stopStage(){ stop?.(); stop=undefined; }
export function present(script:StepPace,state:GameState){
  stopStage();
  stop=stage?.direct(script,state);
}
export function major(state:GameState){
  return scripts.get(state)?.beats.some(b=>!b.skipped && b.beat.weight==='big') ?? false;
}
let loading = false;
export function prepareDirector() {
  if (loading) return;
  loading = true;
  void import('./direction').then(m=>{stage=m}).catch(()=>{loading=false});
  void Promise.all([import('../engine/beats'), import('../engine/pace')]).then(([beats, pace]) => {
    director = beats;
    timing = pace;
  }).catch(() => { loading = false; });
}

// Le due viste leggono gli stessi passi, senza scrivere nel salvataggio.
const scripts = new WeakMap<GameState, StepPace>();
export function stageMove(prev: GameState, next: GameState, action: Action, ctx: GameContext, speed: PaceSpeed) {
  if (!director || !timing) return;
  const beats = director.describeStep(prev, next, action, ctx);
  const script = timing.paceStep(beats, {
    speed, reducedMotion: motionReduced(), onlyBots: next.players.every(p => p.isBot || p.bankrupt),
  });
  scripts.set(next, script);
  return script;
}

function legs(state: GameState, seat: number) {
  return scripts.get(state)?.beats.filter(({ beat }) => beat.type === 'move' && beat.players[0] === seat);
}

export function travelMs(state: GameState, seat: number): number {
  return legs(state, seat)?.reduce((total, leg) => total + leg.ms, 0) ?? 0;
}

export function route(state: GameState, seat: number, from: number, to: number, size: number, jailed: boolean): number[] {
  const script = legs(state, seat)?.flatMap(({ beat }) => beat.path ?? []);
  if (script?.length && script.at(-1) === to) return script;
  if (jailed) return [to];
  const back = (from - to + size) % size;
  const n = back <= 3 ? -back : size - back;
  return Array.from({ length: Math.abs(n) }, (_, i) => (from + Math.sign(n) * (i + 1) + size) % size);
}

// Il movimento parte dalla casella precedente e finisce esattamente sul posto
// assegnato alla pedina, anche se la destinazione è già occupata.
export function paperHops(root: HTMLElement, prev: GameState, next: GameState, pace: number) {
  if (!Number.isFinite(pace) || motionReduced()) return;
  const board = root.querySelector<HTMLElement>('.game2d .stage > .board');
  if (!board) return;
  const moved = next.players.filter(p => p.position !== prev.players[p.id]?.position && !p.bankrupt);
  if (!moved.length) return;
  const cells = board.querySelectorAll<HTMLElement>(':scope > .space');
  const scale = board.getBoundingClientRect().width / board.offsetWidth;
  for (const p of moved) {
    const pawn = board.querySelector<HTMLElement>(`[data-pawn="${p.id}"]`);
    const from = prev.players[p.id]?.position;
    if (!pawn || from === undefined || !scale) continue;
    const steps = route(next, p.id, from, p.position, cells.length, p.inJail);
    if (!steps.length) continue;
    const dest = pawn.getBoundingClientRect();
    const points = [from, ...steps].map((index, i) => {
      if (i === steps.length) return [0, 0];
      const rect = cells[index].getBoundingClientRect();
      return [(rect.x - dest.x + (rect.width - dest.width) / 2) / scale,
        (rect.y - dest.y + (rect.height - dest.height) / 2) / scale];
    });
    const frames: Keyframe[] = [];
    const lift = dest.height / scale * (p.inJail ? 1.8 : .48);
    for (let i = 0; i < steps.length; i++) {
      const [x, y] = points[i];
      const [xx, yy] = points[i + 1];
      for (let j = 0; j < 6; j++) {
        const u = j / 6;
        frames.push({ translate: `${x + (xx - x) * u}px ${y + (yy - y) * u - 4 * u * (1 - u) * lift}px` });
      }
    }
    frames.push({ translate: '0px 0px' });
    const tile = cells[p.position];
    tile.classList.add('landing', 'in-transit');
    const duration = travelMs(next, p.id) || Math.min(1350, p.inJail ? 550 : steps.length * 170) / pace;
    const delay = legs(next, p.id)?.[0]?.at ?? 0;
    const animation = pawn.animate(frames, { duration, delay, fill: 'backwards' });
    const highlight = steps.map((index, i) => cells[index].animate(
      [{ boxShadow: 'inset 0 0 0 2px #fff3bf' }, { boxShadow: 'inset 0 0 16px 3px #ffd363' }, { boxShadow: 'none' }],
      { delay: delay + duration * (i + 1) / steps.length, duration: 260 / pace },
    ));
    const pointer = new AbortController();
    const arrived = () => {
      pointer.abort();
      tile.classList.remove('landing', 'in-transit');
      tile.animate(
        [{ boxShadow: 'inset 0 0 0 4px #fff3bf, inset 0 0 17px #ffd363' }, { boxShadow: 'none' }],
        { duration: 540 / pace, easing: 'ease-out' },
      );
    };
    animation.onfinish = arrived;
    animation.oncancel = () => {
      highlight.forEach(light => light.cancel());
      pointer.abort();
      tile.classList.remove('landing', 'in-transit');
    };
    board.addEventListener('pointerdown', () => animation.cancel(), { once: true, signal: pointer.signal });
  }
}
