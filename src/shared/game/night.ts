import { MS_PER_TICK, gadgetPenalty } from './config';
import { applyPlan, type Board } from './board';
import { idx } from './grid';
import { runSim } from './sim';
import type { GadgetKind, Mansion, NightPlan, NightResult, PlanOp } from './types';

/**
 * Rules that span the whole night:
 * - Your bag holds `gadgetLimit` gadgets for both floors together.
 * - After surviving downstairs you grab up to `carry` of your placed gadgets.
 * - Upstairs, carried gadgets are free to place again; anything else comes out of the bag.
 */

export type Carried = GadgetKind[];

/** Gadgets still in the bag after the ground floor. */
export const bagLeftAfter = (m: Mansion, board1: Board): number => m.gadgetLimit - board1.gadgets.size;

/** Kinds of the floor-1 gadgets you grabbed. */
export const carriedKinds = (board1: Board, grab: NightPlan['grab']): Carried =>
  grab.flatMap((g) => {
    const k = board1.gadgets.get(idx(g.x, g.y));
    return k ? [k] : [];
  });

/** Splits upstairs gadgets into ones covered by what you carried and new ones from the bag. */
export const splitUpstairs = (kinds: GadgetKind[], carried: Carried): { reused: GadgetKind[]; fresh: GadgetKind[] } => {
  const pool = [...carried];
  const reused: GadgetKind[] = [];
  const fresh: GadgetKind[] = [];
  for (const k of kinds) {
    const i = pool.indexOf(k);
    if (i >= 0) {
      pool.splice(i, 1);
      reused.push(k);
    } else {
      fresh.push(k);
    }
  }
  return { reused, fresh };
};

const penaltyOf = (m: Mansion, kinds: GadgetKind[]) =>
  kinds.reduce((sum, k) => sum + gadgetPenalty(k, m.modifier), 0);

export const validateGround = (m: Mansion, ops: readonly PlanOp[]) => {
  const res = applyPlan(m.floors[0], ops, m.gadgetLimit);
  return res;
};

export const validateGrab = (m: Mansion, board1: Board, grab: NightPlan['grab']): string | null => {
  if (grab.length > m.carry) return `You can only carry ${m.carry} gadgets upstairs.`;
  const seen = new Set<number>();
  for (const g of grab) {
    const c = idx(g.x, g.y);
    if (seen.has(c)) return 'You grabbed the same gadget twice.';
    seen.add(c);
    if (!board1.gadgets.has(c)) return 'There is no gadget there to grab.';
  }
  return null;
};

/** Checks the upstairs plan against the bag and what you carried. */
export const validateUpstairs = (m: Mansion, board1: Board, carried: Carried, ops: readonly PlanOp[]) => {
  const cap = bagLeftAfter(m, board1) + carried.length;
  const res = applyPlan(m.floors[1], ops, cap);
  if (!res.ok) return res;
  const { fresh } = splitUpstairs([...res.board.gadgets.values()], carried);
  const left = bagLeftAfter(m, board1);
  if (fresh.length > left) {
    return {
      ok: false as const,
      board: res.board,
      error:
        left === 0
          ? `Your bag is empty. Upstairs you can only place what you carried (${carried.join(', ') || 'nothing'}).`
          : `Only ${left} new gadget${left === 1 ? '' : 's'} left in your bag. Carried gadgets must match what you grabbed.`,
      index: ops.length - 1,
    };
  }
  return res;
};

/** Gadget time for the whole night. Carried gadgets are only counted once. */
export const nightPenalty = (m: Mansion, board1: Board, carried: Carried, board2: Board | null): number => {
  const ground = penaltyOf(m, [...board1.gadgets.values()]);
  if (!board2) return ground;
  const { fresh } = splitUpstairs([...board2.gadgets.values()], carried);
  return ground + penaltyOf(m, fresh);
};

export const gadgetsUsed = (board1: Board, carried: Carried, board2: Board | null): number =>
  board1.gadgets.size + (board2 ? splitUpstairs([...board2.gadgets.values()], carried).fresh.length : 0);

export type NightCheck = { ok: true } | { ok: false; error: string };

/** Validates a whole submitted night (used by the server before replaying it). */
export const checkNight = (m: Mansion, plan: NightPlan, reachedUpstairs: boolean): NightCheck => {
  const g = validateGround(m, plan.ops[0]);
  if (!g.ok) return { ok: false, error: g.error };
  if (!reachedUpstairs) return { ok: true };
  const grabErr = validateGrab(m, g.board, plan.grab);
  if (grabErr) return { ok: false, error: grabErr };
  const u = validateUpstairs(m, g.board, carriedKinds(g.board, plan.grab), plan.ops[1]);
  if (!u.ok) return { ok: false, error: u.error };
  return { ok: true };
};

/** Replays the whole night. The server trusts only this, never the client's numbers. */
export const runNight = (m: Mansion, plan: NightPlan): NightResult | { error: string } => {
  const g = validateGround(m, plan.ops[0]);
  if (!g.ok) return { error: g.error };
  const first = runSim(m.floors[0], plan.ops[0], plan.actions[0]);
  const base = {
    usedFlash: first.usedFlash,
    repairs: first.repairs,
    rested: first.rested,
    totalGhosts: first.totalGhosts + m.floors[1].waves.reduce((n, w) => n + (w.kind === 'twin' ? 3 : 1), 0),
  };
  if (first.status === 'fail') {
    return {
      ...base,
      status: 'fail',
      floor: 1,
      culprit: first.culprit,
      clearMs: first.clearMs,
      penaltyMs: nightPenalty(m, g.board, [], null),
      lockMs: null,
      gadgets: g.board.gadgets.size,
    };
  }
  const check = checkNight(m, plan, true);
  if (!check.ok) return { error: check.error };
  const carried = carriedKinds(g.board, plan.grab);
  const up = validateUpstairs(m, g.board, carried, plan.ops[1]);
  if (!up.ok) return { error: up.error };
  const second = runSim(m.floors[1], plan.ops[1], plan.actions[1]);
  const clearMs = Math.round((first.endTick + second.endTick) * MS_PER_TICK);
  const penaltyMs = nightPenalty(m, g.board, carried, up.board);
  const clear = second.status === 'clear';
  return {
    status: clear ? 'clear' : 'fail',
    floor: 2,
    culprit: second.culprit,
    clearMs,
    penaltyMs,
    lockMs: clear ? clearMs + penaltyMs : null,
    gadgets: gadgetsUsed(g.board, carried, up.board),
    rested: first.rested + second.rested,
    totalGhosts: base.totalGhosts,
    usedFlash: first.usedFlash || second.usedFlash,
    repairs: first.repairs + second.repairs,
  };
};
