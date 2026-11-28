import { GADGET_ORDER, gadgetPenalty } from './config';
import { applyPlan, initialBoard, isEmptyFloor } from './board';
import { generateMansion, puzzleNumber } from './daily';
import { runNight, splitUpstairs } from './night';
import { createRng, type Rng } from './rng';
import { runSim } from './sim';
import type { Dir, GadgetKind, Mansion, PlanOp, Room } from './types';

export type FloorSolution = { score: number; ops: PlanOp[]; kinds: GadgetKind[] };

type FloorRules = {
  /** Most gadgets this floor may hold. */
  cap: number;
  /** Most gadgets that may come fresh out of the bag (the rest must match `free`). */
  maxNew: number;
  /** Carried gadget kinds that cost no extra time. */
  free: GadgetKind[];
};

const candidateCells = (room: Room): Array<{ x: number; y: number }> => {
  const b = initialBoard(room);
  const out: Array<{ x: number; y: number }> = [];
  for (let y = 1; y <= 10; y++) {
    for (let x = 1; x <= 8; x++) {
      if (!isEmptyFloor(room, b, x, y)) continue;
      const nearBed = Math.max(Math.abs(x - room.bed.x), Math.abs(y - room.bed.y)) <= 3;
      const nearEntry = room.openings.some((o) => Math.abs(o.x - o.ox - x) + Math.abs(o.y - o.oy - y) <= 2);
      if (nearBed || nearEntry) out.push({ x, y });
    }
  }
  return out;
};

const randomPlan = (room: Room, rng: Rng, cells: Array<{ x: number; y: number }>, rules: FloorRules): PlanOp[] => {
  const ops: PlanOp[] = [];
  if (rng.chance(0.3) && room.furniture.length > 0) {
    ops.push({ op: 'break', id: rng.pick(room.furniture).id });
  }
  if (!ops.length && room.furniture.length && rng.chance(0.35)) {
    const piece = rng.pick(room.furniture);
    const dirs = rng.shuffle<Dir>(['up', 'down', 'left', 'right']);
    for (const dir of dirs) {
      const move: PlanOp = { op: 'shove', id: piece.id, dir };
      if (applyPlan(room, [move]).ok) { ops.push(move); break; }
    }
  }
  let planks = applyPlan(room, ops).board.planksLeft;
  for (const o of rng.shuffle([...room.openings])) {
    if (planks <= 0) break;
    if (rng.chance(0.7)) {
      ops.push({ op: 'plank', x: o.x, y: o.y });
      planks--;
    }
  }
  const n = rng.int(1, Math.max(1, rules.cap));
  const used = new Set<string>();
  const freePool = [...rules.free];
  for (let i = 0; i < n; i++) {
    const c = rng.pick(cells);
    const k = `${c.x},${c.y}`;
    if (used.has(k)) continue;
    used.add(k);
    const kind = freePool.length > 0 && rng.chance(0.7) ? (freePool.shift() ?? rng.pick(GADGET_ORDER)) : rng.pick(GADGET_ORDER);
    ops.push({ op: 'gadget', kind, x: c.x, y: c.y });
  }
  return ops;
};

const mutate = (ops: PlanOp[], rng: Rng, cells: Array<{ x: number; y: number }>): PlanOp[] => {
  const next = ops.map((o) => ({ ...o }));
  const gadgetIdx = next.flatMap((o, i) => (o.op === 'gadget' ? [i] : []));
  const r = rng.next();
  if (r < 0.35 && gadgetIdx.length > 0) {
    const i = rng.pick(gadgetIdx);
    const c = rng.pick(cells);
    const op = next[i];
    if (op && op.op === 'gadget') next[i] = { ...op, x: c.x, y: c.y };
  } else if (r < 0.55 && gadgetIdx.length > 0) {
    const i = rng.pick(gadgetIdx);
    const op = next[i];
    if (op && op.op === 'gadget') next[i] = { ...op, kind: rng.pick(GADGET_ORDER) };
  } else if (r < 0.75 && gadgetIdx.length > 1) {
    next.splice(rng.pick(gadgetIdx), 1);
  } else {
    const c = rng.pick(cells);
    next.push({ op: 'gadget', kind: rng.pick(GADGET_ORDER), x: c.x, y: c.y });
  }
  return next;
};

const scoreFloor = (room: Room, ops: PlanOp[], rules: FloorRules): { score: number; kinds: GadgetKind[] } | null => {
  const plan = applyPlan(room, ops, rules.cap);
  if (!plan.ok) return null;
  const kinds = [...plan.board.gadgets.values()];
  const { fresh } = splitUpstairs(kinds, rules.free);
  if (fresh.length > rules.maxNew) return null;
  const res = runSim(room, ops);
  if (res.status !== 'clear') return null;
  const penalty = fresh.reduce((s, k) => s + gadgetPenalty(k, room.modifier), 0);
  return { score: res.clearMs + penalty, kinds };
};

/** Random search + hill climbing for a good (not necessarily optimal) floor build. */
export const solveFloor = (room: Room, rules: FloorRules, budget = 300, tag = ''): FloorSolution | null => {
  const rng = createRng(`solver:${room.dateKey}:${room.floor}:${tag}`);
  const cells = candidateCells(room);
  if (cells.length === 0) return null;
  let best: FloorSolution | null = null;
  const explore = Math.floor(budget * 0.5);
  for (let i = 0; i < budget; i++) {
    const ops: PlanOp[] = i < explore || !best ? randomPlan(room, rng, cells, rules) : mutate(best.ops, rng, cells);
    const s = scoreFloor(room, ops, rules);
    if (s && (!best || s.score < best.score)) best = { score: s.score, ops, kinds: s.kinds };
  }
  return best;
};

export type MansionSolution = { lockMs: number; ground: FloorSolution; upstairs: FloorSolution; carried: GadgetKind[] };

export const solveMansion = (m: Mansion, budget = 300): MansionSolution | null => {
  const ground = solveFloor(m.floors[0], { cap: m.gadgetLimit - 1, maxNew: m.gadgetLimit - 1, free: [] }, budget);
  if (!ground) return null;
  // Start with the biggest savings, then compare other legal pairs.
  const carried = [...ground.kinds]
    .sort((a, b) => gadgetPenalty(b, m.modifier) - gadgetPenalty(a, m.modifier))
    .slice(0, m.carry);
  const left = m.gadgetLimit - ground.kinds.length;
  const choices = new Map<string, GadgetKind[]>();
  const add = (kinds: GadgetKind[]) => choices.set([...kinds].sort().join(','), kinds);
  add(carried);
  if (ground.kinds.length > m.carry && m.carry === 2) {
    ground.kinds.forEach((a, i) => ground.kinds.slice(i + 1).forEach(b => add([a, b])));
  }
  let best: MansionSolution | null = null;
  let first = true;
  for (const free of choices.values()) {
    const upstairs = solveFloor(m.floors[1], { cap: left + free.length, maxNew: left, free }, first ? budget : Math.floor(budget / choices.size));
    first = false;
    if (upstairs && (!best || upstairs.score < best.upstairs.score)) {
      best = { lockMs: ground.score + upstairs.score, ground, upstairs, carried: free };
    }
  }
  return best;
};

/** Tonight's mansion with its par set. Rerolls layouts the solver can't clear. */
export const buildDailyMansion = (dateKey: string, budget = 300): Mansion => {
  for (let variant = 0; variant < 8; variant++) {
    const m = generateMansion(dateKey, variant);
    const sol = solveMansion(m, budget);
    if (sol) return { ...m, par: sol.lockMs };
  }
  // This Quiet Night has a simple clear using one lantern carried upstairs.
  // Replay the reference build so future tuning cannot silently invalidate it.
  const fallback = generateMansion('2026-11-30');
  const puzzleNo = puzzleNumber(dateKey);
  Object.assign(fallback, { dateKey, puzzleNo });
  for (const floor of fallback.floors) Object.assign(floor, { dateKey, puzzleNo });
  const result = runNight(fallback, {
    ops: [
      [{ op: 'plank', x: 2, y: 0 }, { op: 'gadget', kind: 'lantern', x: 6, y: 5 }],
      [
        { op: 'break', id: 1 },
        { op: 'plank', x: 7, y: 9 },
        { op: 'plank', x: 9, y: 7 },
        { op: 'gadget', kind: 'lantern', x: 7, y: 7 },
      ],
    ],
    grab: [{ x: 6, y: 5 }],
    actions: [[], []],
  });
  if ('error' in result || result.status !== 'clear' || result.lockMs === null) {
    throw new Error('The fallback house failed its reference replay.');
  }
  return { ...fallback, par: result.lockMs };
};
