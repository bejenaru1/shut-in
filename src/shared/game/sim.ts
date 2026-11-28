import {
  BANSHEE_COOLDOWN_TICKS,
  BANSHEE_RANGE,
  BANSHEE_SILENCE_TICKS,
  GHOST_KINDS,
  FLASH_RADIUS,
  FLASH_TICKS,
  GHOSTS,
  MAX_TICKS,
  MS_PER_TICK,
  PLANK_MAX_HP,
  REPAIR_HP,
  SHADE_FADE_TICKS,
  UNIT,
  GADGETS,
  gadgetRange,
} from './config';
import { applyPlan, totalPenalty, type Board } from './board';
import { DIRS, cellX, cellY, centerOf, dist2, idx, inGrid } from './grid';
import { INF, computeField, enterCost, makeCtx, type PathCtx } from './path';
import type {
  GadgetKind,
  GhostKind,
  NightAction,
  PlanOp,
  Room,
  SimResult,
  SimStatus,
} from './types';

export type Ghost = {
  id: number;
  kind: GhostKind;
  /** Index of the opening it came through. */
  from: number;
  hp: number;
  maxHp: number;
  x: number;
  y: number;
  /** Position at the start of the last tick (for render interpolation). */
  px: number;
  py: number;
  /** Current cell, or -1 while still outside the house. */
  cell: number;
  /** Cell it is heading into, or -1 when it needs to decide. */
  next: number;
  frozen: number;
  waiting: number;
  /** In transit between two cell centers (committed to `next`). */
  moving: boolean;
  attacking: boolean;
  alive: boolean;
  slowed: boolean;
  /** Banshee: ticks until she can wail again. */
  cooldown: number;
};

export type SimEvent =
  | { t: 'shot'; from: number; to: number }
  | { t: 'chime'; cell: number }
  | { t: 'rest'; id: number; x: number; y: number; kind: GhostKind }
  | { t: 'break'; cell: number }
  | { t: 'breakPiece'; id: number }
  | { t: 'spawn'; id: number }
  | { t: 'flash'; x: number; y: number }
  | { t: 'repair'; cell: number }
  | { t: 'reach'; id: number }
  | { t: 'wail'; id: number; x: number; y: number }
  | { t: 'split'; id: number };

export type GadgetSlot = {
  cell: number;
  kind: GadgetKind;
  cooldown: number;
  /** Ticks left silenced by a Banshee. */
  silenced: number;
  x: number;
  y: number;
  range2: number;
};

export type Sim = {
  room: Room;
  board: Board;
  ctx: PathCtx;
  tick: number;
  ghosts: Ghost[];
  spawnIdx: number;
  nextId: number;
  gadgets: GadgetSlot[];
  fields: Record<GhostKind, Float64Array>;
  dirty: boolean;
  status: SimStatus;
  endTick: number;
  events: SimEvent[];
  repairsLeft: number;
  repairs: number;
  flashUsed: boolean;
  penaltyMs: number;
  rested: number;
  /** The ghost that reached the bed, if the night was lost. */
  culprit: number | null;
};

const recompute = (s: Sim) => {
  // Broken pieces are kept (hp 0) until here so ctx.occ indices stay valid mid-tick.
  s.board.pieces = s.board.pieces.filter((p) => p.hp > 0);
  s.ctx = makeCtx(s.room, s.board);
  for (const k of GHOST_KINDS) s.fields[k] = computeField(s.ctx, k);
  s.dirty = false;
};

const emptyFields = (): Record<GhostKind, Float64Array> => ({
  wisp: new Float64Array(0),
  poltergeist: new Float64Array(0),
  shade: new Float64Array(0),
  banshee: new Float64Array(0),
  twin: new Float64Array(0),
  wispling: new Float64Array(0),
  master: new Float64Array(0),
});

const makeGhost = (s: Sim, kind: GhostKind, from: number, x: number, y: number, cell: number, next: number): Ghost => {
  const stats = GHOSTS[kind];
  return {
    id: s.nextId++,
    kind,
    from,
    hp: stats.hp,
    maxHp: stats.hp,
    x,
    y,
    px: x,
    py: y,
    cell,
    next,
    frozen: 0,
    waiting: 0,
    moving: false,
    attacking: false,
    alive: true,
    slowed: false,
    cooldown: kind === 'banshee' ? 20 : 0,
  };
};

export const createSim = (room: Room, ops: readonly PlanOp[]): Sim => {
  const plan = applyPlan(room, ops);
  if (!plan.ok) throw new Error(plan.error);
  const board = plan.board;
  const gadgets: GadgetSlot[] = [...board.gadgets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([cell, kind]) => {
      const c = centerOf(cell);
      const r = gadgetRange(kind, room.modifier);
      return { cell, kind, cooldown: 0, silenced: 0, x: c.x, y: c.y, range2: r * r };
    });
  const ctx = makeCtx(room, board);
  const s: Sim = {
    room,
    board,
    ctx,
    tick: 0,
    ghosts: [],
    spawnIdx: 0,
    nextId: 1,
    gadgets,
    fields: emptyFields(),
    dirty: true,
    status: 'running',
    endTick: 0,
    events: [],
    repairsLeft: board.planksLeft,
    repairs: 0,
    flashUsed: false,
    penaltyMs: totalPenalty(room, board),
    rested: 0,
    culprit: null,
  };
  recompute(s);
  return s;
};

const fieldAt = (s: Sim, kind: GhostKind, cell: number): number =>
  s.fields[kind][cell] ?? INF;

/** Lower = closer to the bed = more dangerous. */
const threat = (s: Sim, g: Ghost): number => {
  const c = g.cell >= 0 ? g.cell : g.next;
  return fieldAt(s, g.kind, c) + (g.cell >= 0 ? 0 : 1e6);
};

const chooseNext = (s: Sim, g: Ghost): number => {
  const cx = cellX(g.cell);
  const cy = cellY(g.cell);
  let best = INF;
  let pick = -1;
  for (const d of DIRS) {
    const nx = cx + d.dx;
    const ny = cy + d.dy;
    if (!inGrid(nx, ny)) continue;
    const c = idx(nx, ny);
    const enter = enterCost(s.ctx, c, g.kind);
    if (enter >= INF) continue;
    const isBed = nx === s.room.bed.x && ny === s.room.bed.y;
    const total = enter + (isBed ? 0 : fieldAt(s, g.kind, c));
    if (total < best) {
      best = total;
      pick = c;
    }
  }
  return pick;
};

const spawnGhosts = (s: Sim) => {
  const waves = s.room.waves;
  for (;;) {
    const w = waves[s.spawnIdx];
    if (!w || w.t > s.tick) break;
    s.spawnIdx++;
    const o = s.room.openings[w.opening];
    if (!o) continue;
    // Stairs have no outward offset: ghosts rise straight out of the stairwell.
    const x = (o.x + o.ox) * UNIT + UNIT / 2;
    const y = (o.y + o.oy) * UNIT + UNIT / 2;
    const g = makeGhost(s, w.kind, w.opening, x, y, -1, idx(o.x, o.y));
    s.ghosts.push(g);
    s.events.push({ t: 'spawn', id: g.id });
  }
};

const applyActions = (s: Sim, actions: readonly NightAction[]) => {
  for (const a of actions) {
    if (a.tick !== s.tick) continue;
    if (a.op === 'flash') {
      if (s.flashUsed) continue;
      s.flashUsed = true;
      const cx = a.x * UNIT + UNIT / 2;
      const cy = a.y * UNIT + UNIT / 2;
      for (const g of s.ghosts) {
        if (g.alive && dist2(g.x, g.y, cx, cy) <= FLASH_RADIUS * FLASH_RADIUS) {
          g.frozen = FLASH_TICKS;
        }
      }
      s.events.push({ t: 'flash', x: a.x, y: a.y });
    } else {
      const c = idx(a.x, a.y);
      const hp = s.board.planks.get(c);
      if (hp === undefined || s.repairsLeft <= 0 || hp >= PLANK_MAX_HP) continue;
      s.board.planks.set(c, Math.min(PLANK_MAX_HP, hp + REPAIR_HP));
      s.repairsLeft--;
      s.repairs++;
      s.dirty = true;
      s.events.push({ t: 'repair', cell: c });
    }
  }
};

const fireGadgets = (s: Sim) => {
  for (const gd of s.gadgets) {
    if (gd.silenced > 0) {
      gd.silenced--;
      continue;
    }
    if (gd.kind === 'salt') continue;
    if (gd.cooldown > 0) {
      gd.cooldown--;
      continue;
    }
    const inRange = s.ghosts.filter(
      (g) => g.alive && dist2(g.x, g.y, gd.x, gd.y) <= gd.range2
    );
    if (inRange.length === 0) continue;
    const stats = GADGETS[gd.kind];
    if (gd.kind === 'lantern') {
      let target = inRange[0];
      for (const g of inRange) {
        if (!target) break;
        const tg = threat(s, g);
        const tt = threat(s, target);
        if (tg < tt || (tg === tt && g.id < target.id)) target = g;
      }
      if (!target) continue;
      target.hp -= stats.damage;
      s.events.push({ t: 'shot', from: gd.cell, to: target.id });
    } else {
      for (const g of inRange) g.hp -= stats.damage;
      s.events.push({ t: 'chime', cell: gd.cell });
    }
    gd.cooldown = stats.cooldown;
  }
  for (const g of s.ghosts) {
    if (g.alive && g.hp <= 0) restGhost(s, g);
  }
};

const restGhost = (s: Sim, g: Ghost) => {
  g.alive = false;
  s.rested++;
  s.events.push({ t: 'rest', id: g.id, x: g.x, y: g.y, kind: g.kind });
  if (g.kind === 'twin') {
    // The Twins come apart into two quick Wisplings that carry on the same way.
    for (let i = 0; i < 2; i++) {
      const w = makeGhost(s, 'wispling', g.from, g.x, g.y, g.cell, g.next);
      w.moving = g.moving;
      w.frozen = i * 6; // a small stagger so they don't overlap exactly
      s.ghosts.push(w);
    }
    s.events.push({ t: 'split', id: g.id });
  }
};

/** Banshees inside the house wail when gadgets are near, silencing them. */
const banshees = (s: Sim) => {
  for (const g of s.ghosts) {
    if (!g.alive || g.kind !== 'banshee' || g.cell < 0 || g.frozen > 0) continue;
    if (g.cooldown > 0) {
      g.cooldown--;
      continue;
    }
    const near = s.gadgets.filter((gd) => dist2(g.x, g.y, gd.x, gd.y) <= BANSHEE_RANGE * BANSHEE_RANGE);
    if (near.length === 0) continue;
    for (const gd of near) gd.silenced = Math.max(gd.silenced, BANSHEE_SILENCE_TICKS);
    g.cooldown = BANSHEE_COOLDOWN_TICKS;
    s.events.push({ t: 'wail', id: g.id, x: g.x, y: g.y });
  }
};

const isSlowed = (s: Sim, g: Ghost): boolean =>
  s.gadgets.some(
    (gd) => gd.kind === 'salt' && gd.silenced === 0 && dist2(g.x, g.y, gd.x, gd.y) <= gd.range2
  );

/** Returns true if the cell blocks this ghost right now. */
const blockedBy = (s: Sim, g: Ghost, c: number): 'plank' | 'piece' | null => {
  if (s.board.planks.has(c)) return 'plank';
  const pi = s.ctx.occ[c] ?? -1;
  const piece = s.board.pieces[pi];
  if (piece && piece.hp > 0 && !GHOSTS[g.kind].overFurniture) return 'piece';
  return null;
};

const moveGhost = (s: Sim, g: Ghost) => {
  g.px = g.x;
  g.py = g.y;
  g.attacking = false;
  if (g.frozen > 0) {
    g.frozen--;
    return;
  }
  const stats = GHOSTS[g.kind];
  if (g.next < 0) {
    g.next = chooseNext(s, g);
    if (g.next < 0) {
      g.waiting++;
      return;
    }
  }
  const target = centerOf(g.next);
  if (!g.moving) {
    const block = blockedBy(s, g, g.next);
    if (block) {
      const canBreak =
        block === 'plank' ? stats.canBreakPlanks : stats.breakPerTick > 0;
      if (!canBreak) {
        g.waiting++;
        return;
      }
      g.waiting = 0;
      g.attacking = true;
      g.slowed = isSlowed(s, g);
      // Salt halves breaking speed too: slowed ghosts only chew on even ticks.
      if (g.slowed && s.tick % 2 === 1) return;
      if (block === 'plank') {
        const hp = (s.board.planks.get(g.next) ?? 0) - stats.breakPerTick;
        if (hp <= 0) {
          s.board.planks.delete(g.next);
          s.events.push({ t: 'break', cell: g.next });
          s.dirty = true;
        } else {
          s.board.planks.set(g.next, hp);
        }
      } else {
        const pi = s.ctx.occ[g.next] ?? -1;
        const piece = s.board.pieces[pi];
        if (piece && piece.hp > 0) {
          piece.hp -= stats.breakPerTick;
          if (piece.hp <= 0) {
            piece.hp = 0;
            s.events.push({ t: 'breakPiece', id: piece.id });
            s.dirty = true;
          }
        }
      }
      return;
    }
  }
  g.waiting = 0;
  g.moving = true;
  g.slowed = isSlowed(s, g);
  const speed = g.slowed ? Math.floor(stats.speed / 2) : stats.speed;
  const dx = target.x - g.x;
  const dy = target.y - g.y;
  const len = Math.abs(dx) + Math.abs(dy);
  if (len <= speed) {
    g.x = target.x;
    g.y = target.y;
    g.cell = g.next;
    g.next = -1;
    g.moving = false;
    if (cellX(g.cell) === s.room.bed.x && cellY(g.cell) === s.room.bed.y) {
      s.events.push({ t: 'reach', id: g.id });
      s.culprit = g.id;
      s.status = 'fail';
      s.endTick = s.tick + 1;
    }
    return;
  }
  // Movement is always along one axis between neighboring cell centers.
  g.x += Math.sign(dx) * Math.min(speed, Math.abs(dx));
  g.y += Math.sign(dy) * Math.min(speed, Math.abs(dy));
};

const fadeIdleShades = (s: Sim) => {
  if (s.spawnIdx < s.room.waves.length) return;
  const alive = s.ghosts.filter((g) => g.alive);
  if (alive.length === 0) return;
  if (!alive.every((g) => g.kind === 'shade' && g.waiting >= SHADE_FADE_TICKS)) return;
  for (const g of alive) restGhost(s, g);
};

/** Advances the night by one tick. */
export const stepSim = (s: Sim, actions: readonly NightAction[] = []) => {
  if (s.status !== 'running') return;
  s.events = [];
  applyActions(s, actions);
  spawnGhosts(s);
  if (s.dirty) {
    recompute(s);
    for (const g of s.ghosts) {
      if (g.alive && g.cell >= 0 && !g.moving) g.next = -1;
    }
  }
  banshees(s);
  fireGadgets(s);
  // Iterate by index: Twins can add Wisplings while we loop.
  for (let i = 0; i < s.ghosts.length; i++) {
    const g = s.ghosts[i];
    if (!g || !g.alive) continue;
    moveGhost(s, g);
    if (s.status !== 'running') return;
  }
  fadeIdleShades(s);
  s.tick++;
  if (s.spawnIdx >= s.room.waves.length && s.ghosts.every((g) => !g.alive)) {
    s.status = 'clear';
    s.endTick = s.tick;
    return;
  }
  if (s.tick >= MAX_TICKS) {
    s.status = 'fail';
    s.endTick = s.tick;
  }
};

/** Ghosts that will need laying to rest, counting the Wisplings the Twins split into. */
export const totalGhosts = (room: Room): number =>
  room.waves.reduce((n, w) => n + (w.kind === 'twin' ? 3 : 1), 0);

export const resultOf = (s: Sim): SimResult => {
  const clear = s.status === 'clear';
  const clearMs = Math.round(s.endTick * MS_PER_TICK);
  return {
    status: clear ? 'clear' : 'fail',
    endTick: s.endTick,
    culprit: clear ? undefined : s.ghosts.find(g => g.id === s.culprit)?.kind,
    clearMs,
    penaltyMs: s.penaltyMs,
    lockMs: clear ? clearMs + s.penaltyMs : null,
    gadgets: s.gadgets.length,
    rested: s.rested,
    totalGhosts: totalGhosts(s.room),
    usedFlash: s.flashUsed,
    repairs: s.repairs,
  };
};

/** Runs a full night headlessly (used by the server and the solver). */
export const runSim = (
  room: Room,
  ops: readonly PlanOp[],
  actions: readonly NightAction[] = []
): SimResult => {
  const s = createSim(room, ops);
  const byTick = new Map<number, NightAction[]>();
  for (const a of actions) {
    const list = byTick.get(a.tick) ?? [];
    list.push(a);
    byTick.set(a.tick, list);
  }
  while (s.status === 'running') stepSim(s, byTick.get(s.tick) ?? []);
  return resultOf(s);
};
