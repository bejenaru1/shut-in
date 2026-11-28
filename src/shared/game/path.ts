import { COLS, GHOSTS, ROWS, UNIT } from './config';
import { DIRS, cellX, cellY, idx, inGrid, isInterior } from './grid';
import type { Board } from './board';
import type { GhostKind, Room } from './types';

export const INF = 1e12;
/** Shades can't break planks, but still walk up to them and wait. */
const SHADE_PLANK_COST = 1e7;

export type PathCtx = {
  room: Room;
  board: Board;
  /** cell -> piece index or -1 */
  occ: Int32Array;
  /** cell is an opening */
  opening: Uint8Array;
};

export const makeCtx = (room: Room, board: Board): PathCtx => {
  const occ = new Int32Array(COLS * ROWS).fill(-1);
  board.pieces.forEach((p, i) => {
    for (let y = p.y; y < p.y + p.h; y++) {
      for (let x = p.x; x < p.x + p.w; x++) occ[idx(x, y)] = i;
    }
  });
  const opening = new Uint8Array(COLS * ROWS);
  for (const o of room.openings) opening[idx(o.x, o.y)] = 1;
  return { room, board, occ, opening };
};

/** Ticks a ghost of `kind` needs to enter cell `c`, or INF if impassable. */
export const enterCost = (ctx: PathCtx, c: number, kind: GhostKind): number => {
  const x = cellX(c);
  const y = cellY(c);
  if (!inGrid(x, y)) return INF;
  if (!isInterior(x, y) && (ctx.opening[c] ?? 0) === 0) return INF;
  if (ctx.board.gadgets.has(c)) return INF;
  const stats = GHOSTS[kind];
  let cost = Math.ceil(UNIT / stats.speed);
  const plank = ctx.board.planks.get(c);
  if (plank !== undefined) {
    cost += stats.canBreakPlanks
      ? Math.ceil(plank / stats.breakPerTick)
      : SHADE_PLANK_COST;
  }
  const pi = ctx.occ[c] ?? -1;
  if (pi >= 0 && !stats.overFurniture) {
    const piece = ctx.board.pieces[pi];
    if (piece && piece.hp > 0) cost += Math.ceil(piece.hp / stats.breakPerTick);
  }
  return cost;
};

/** Cost-to-bed field (reverse Dijkstra from the bed). */
export const computeField = (ctx: PathCtx, kind: GhostKind): Float64Array => {
  const n = COLS * ROWS;
  const dist = new Float64Array(n).fill(INF);
  const done = new Uint8Array(n);
  const bed = idx(ctx.room.bed.x, ctx.room.bed.y);
  dist[bed] = 0;
  // Grid is tiny (120 cells): an O(n^2) Dijkstra is simpler and fast enough.
  for (;;) {
    let m = -1;
    let best = INF;
    for (let i = 0; i < n; i++) {
      const d = dist[i] ?? INF;
      if ((done[i] ?? 1) === 0 && d < best) {
        best = d;
        m = i;
      }
    }
    if (m < 0) break;
    done[m] = 1;
    const enterM = m === bed ? 0 : enterCost(ctx, m, kind);
    if (enterM >= INF) continue;
    const mx = cellX(m);
    const my = cellY(m);
    for (const d of DIRS) {
      const cx = mx + d.dx;
      const cy = my + d.dy;
      if (!inGrid(cx, cy)) continue;
      const c = idx(cx, cy);
      const cand = best + (m === bed ? Math.ceil(UNIT / GHOSTS[kind].speed) : enterM);
      if (cand < (dist[c] ?? INF)) dist[c] = cand;
    }
  }
  return dist;
};

/** Cells a ghost of `kind` would walk through from an opening to the bed. */
export const tracePath = (
  ctx: PathCtx,
  field: Float64Array,
  kind: GhostKind,
  start: number
): number[] => {
  const bed = idx(ctx.room.bed.x, ctx.room.bed.y);
  const path = [start];
  let cur = start;
  for (let step = 0; step < 120 && cur !== bed; step++) {
    let best = INF;
    let pick = -1;
    for (const d of DIRS) {
      const nx = cellX(cur) + d.dx;
      const ny = cellY(cur) + d.dy;
      if (!inGrid(nx, ny)) continue;
      const c = idx(nx, ny);
      const enter = enterCost(ctx, c, kind);
      if (enter >= INF) continue;
      const total = enter + (c === bed ? 0 : (field[c] ?? INF));
      if (total < best) {
        best = total;
        pick = c;
      }
    }
    if (pick < 0) break;
    path.push(pick);
    cur = pick;
  }
  return path;
};

/** Predicted routes on the current board, ending where a Shade must wait. */
export const previewRoutes = (room: Room, board: Board, kind: GhostKind = 'wisp'): number[][] => {
  const ctx = makeCtx(room, board);
  const field = computeField(ctx, kind);
  return room.openings.map(o => {
    const route = tracePath(ctx, field, kind, idx(o.x, o.y));
    if (GHOSTS[kind].canBreakPlanks) return route;
    const blocked = route.findIndex(cell => board.planks.has(cell));
    return blocked < 0 ? route : route.slice(0, blocked + 1);
  });
};

/** True when every opening has a breakable route to the bed. */
export const canReachBed = (room: Room, board: Board): boolean => {
  const ctx = makeCtx(room, board);
  const field = computeField(ctx, 'wisp');
  return room.openings.every((o) => (field[idx(o.x, o.y)] ?? INF) < INF);
};
