import type { Dir, GadgetKind, Mansion, NightAction, NightPlan, PlanOp, Room } from './types';

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

const GADGETS: readonly string[] = ['lantern', 'bell', 'salt'];
const DIRS: readonly string[] = ['up', 'down', 'left', 'right'];

const isGadget = (v: unknown): v is GadgetKind => typeof v === 'string' && GADGETS.includes(v);
const isDir = (v: unknown): v is Dir => typeof v === 'string' && DIRS.includes(v);

export const toPlanOp = (v: unknown): PlanOp | null => {
  if (!isObj(v)) return null;
  switch (v.op) {
    case 'plank':
      return isInt(v.x) && isInt(v.y) ? { op: 'plank', x: v.x, y: v.y } : null;
    case 'gadget':
      return isInt(v.x) && isInt(v.y) && isGadget(v.kind)
        ? { op: 'gadget', kind: v.kind, x: v.x, y: v.y }
        : null;
    case 'shove':
      return isInt(v.id) && isDir(v.dir) ? { op: 'shove', id: v.id, dir: v.dir } : null;
    case 'break':
      return isInt(v.id) ? { op: 'break', id: v.id } : null;
    default:
      return null;
  }
};

export const toPlanOps = (v: unknown, max = 200): PlanOp[] | null => {
  if (!Array.isArray(v) || v.length > max) return null;
  const out: PlanOp[] = [];
  for (const item of v) {
    const op = toPlanOp(item);
    if (!op) return null;
    out.push(op);
  }
  return out;
};

export const toNightActions = (v: unknown, max = 100): NightAction[] | null => {
  if (!Array.isArray(v) || v.length > max) return null;
  const out: NightAction[] = [];
  for (const a of v) {
    if (!isObj(a) || !isInt(a.tick) || !isInt(a.x) || !isInt(a.y)) return null;
    if (a.op !== 'flash' && a.op !== 'repair') return null;
    if (a.tick < 0) return null;
    out.push({ tick: a.tick, op: a.op, x: a.x, y: a.y });
  }
  return out.sort((p, q) => p.tick - q.tick);
};

/** Structural check for a room read back from storage. */
export const isRoom = (v: unknown): v is Room =>
  isObj(v) &&
  typeof v.dateKey === 'string' &&
  isInt(v.puzzleNo) &&
  typeof v.modifier === 'string' &&
  (v.floor === 1 || v.floor === 2) &&
  isObj(v.bed) &&
  Array.isArray(v.openings) &&
  Array.isArray(v.furniture) &&
  Array.isArray(v.waves) &&
  isInt(v.planks) &&
  isInt(v.shoves);

export const isMansion = (v: unknown): v is Mansion =>
  isObj(v) &&
  typeof v.dateKey === 'string' &&
  isInt(v.puzzleNo) &&
  isInt(v.gadgetLimit) &&
  isInt(v.carry) &&
  Array.isArray(v.floors) &&
  v.floors.length === 2 &&
  isRoom(v.floors[0]) &&
  isRoom(v.floors[1]);

/** Parses a submitted night: both floors' builds, the grab, and night actions. */
export const toNightPlan = (v: unknown): NightPlan | null => {
  if (!isObj(v) || !Array.isArray(v.ops) || !Array.isArray(v.actions) || !Array.isArray(v.grab)) return null;
  const ops0 = toPlanOps(v.ops[0]);
  const ops1 = toPlanOps(v.ops[1] ?? []);
  const act0 = toNightActions(v.actions[0]);
  const act1 = toNightActions(v.actions[1] ?? []);
  if (!ops0 || !ops1 || !act0 || !act1 || v.grab.length > 4) return null;
  const grab: NightPlan['grab'] = [];
  for (const g of v.grab) {
    if (!isObj(g) || !isInt(g.x) || !isInt(g.y)) return null;
    grab.push({ x: g.x, y: g.y });
  }
  return { ops: [ops0, ops1], grab, actions: [act0, act1] };
};

export const parseJson = (raw: string | undefined): unknown => {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
};
