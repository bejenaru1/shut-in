import {
  COLS,
  PLANK_HP,
  PLANK_MAX_HP,
  ROWS,
  furnitureHp,
  gadgetPenalty,
} from './config';
import { dirDelta, idx, isInterior } from './grid';
import { canReachBed } from './path';
import type {
  FurnitureKind,
  GadgetKind,
  PlanOp,
  Room,
} from './types';

export type Piece = {
  id: number;
  kind: FurnitureKind;
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
};

export type Board = {
  pieces: Piece[];
  /** cell -> plank HP */
  planks: Map<number, number>;
  /** cell -> gadget */
  gadgets: Map<number, GadgetKind>;
  planksLeft: number;
  shovesLeft: number;
  /** Most gadgets this floor may hold (set by the night rules). */
  gadgetCap: number;
};

export const initialBoard = (room: Room, gadgetCap = 99): Board => ({
  pieces: room.furniture.map((f) => {
    const hp = furnitureHp(f.w * f.h, room.modifier);
    return { ...f, hp, maxHp: hp };
  }),
  planks: new Map(),
  gadgets: new Map(),
  planksLeft: room.planks,
  shovesLeft: room.shoves,
  gadgetCap,
});

export const cloneBoard = (b: Board): Board => ({
  pieces: b.pieces.map((p) => ({ ...p })),
  planks: new Map(b.planks),
  gadgets: new Map(b.gadgets),
  planksLeft: b.planksLeft,
  shovesLeft: b.shovesLeft,
  gadgetCap: b.gadgetCap,
});

export const pieceCovers = (p: Piece, x: number, y: number): boolean =>
  x >= p.x && x < p.x + p.w && y >= p.y && y < p.y + p.h;

export const pieceAt = (b: Board, x: number, y: number): Piece | undefined =>
  b.pieces.find((p) => pieceCovers(p, x, y));

/** cell -> piece index, or -1. */
export const occupancy = (b: Board): Int32Array => {
  const occ = new Int32Array(COLS * ROWS).fill(-1);
  b.pieces.forEach((p, i) => {
    for (let y = p.y; y < p.y + p.h; y++) {
      for (let x = p.x; x < p.x + p.w; x++) occ[idx(x, y)] = i;
    }
  });
  return occ;
};

export const openingIndexAt = (room: Room, x: number, y: number): number =>
  room.openings.findIndex((o) => o.x === x && o.y === y);

const isBed = (room: Room, x: number, y: number) =>
  room.bed.x === x && room.bed.y === y;

/** The downstairs staircase: kept clear because you'll need it. */
export const isStairs = (room: Room, x: number, y: number) =>
  room.stairs !== null && room.stairs.x === x && room.stairs.y === y;

/** Empty interior floor: no bed, stairs, furniture, plank or gadget. */
export const isEmptyFloor = (
  room: Room,
  b: Board,
  x: number,
  y: number
): boolean =>
  isInterior(x, y) &&
  !isBed(room, x, y) &&
  !isStairs(room, x, y) &&
  openingIndexAt(room, x, y) < 0 &&
  !pieceAt(b, x, y) &&
  !b.planks.has(idx(x, y)) &&
  !b.gadgets.has(idx(x, y));

export const shoveCost = (p: Piece): number => (p.w * p.h >= 4 ? 2 : 1);

/** Applies one op, mutating the board. Returns an error message or null. */
export const applyOp = (room: Room, b: Board, op: PlanOp): string | null => {
  switch (op.op) {
    case 'plank': {
      const { x, y } = op;
      const c = idx(x, y);
      const isOpening = openingIndexAt(room, x, y) >= 0;
      if (!isOpening && !isInterior(x, y)) return 'You can only board up the room.';
      if (isBed(room, x, y)) return room.floor === 1 ? 'That’s your armchair.' : 'That’s your bed.';
      if (isStairs(room, x, y)) return 'Keep the stairs clear. You’ll need them to get upstairs.';
      if (pieceAt(b, x, y)) return 'There is furniture there.';
      if (b.gadgets.has(c)) return 'There is a gadget there.';
      if (b.planksLeft <= 0) return 'No planks left. Break some furniture for more.';
      const existing = b.planks.get(c) ?? 0;
      if (existing >= PLANK_MAX_HP) return 'That spot is already double-boarded.';
      b.planks.set(c, existing + PLANK_HP);
      b.planksLeft -= 1;
      return null;
    }
    case 'gadget': {
      const { x, y } = op;
      if (!isEmptyFloor(room, b, x, y)) return 'Gadgets need an empty floor tile.';
      if (b.gadgets.size >= b.gadgetCap) return 'Your bag is empty. No gadgets left for this floor.';
      b.gadgets.set(idx(x, y), op.kind);
      return null;
    }
    case 'shove': {
      const p = b.pieces.find((q) => q.id === op.id);
      if (!p) return 'That furniture is gone.';
      const cost = shoveCost(p);
      if (b.shovesLeft < cost) return cost > 1 ? 'Big pieces need 2 shoves.' : 'No shoves left.';
      const { dx, dy } = dirDelta(op.dir);
      const nx = p.x + dx;
      const ny = p.y + dy;
      for (let y = ny; y < ny + p.h; y++) {
        for (let x = nx; x < nx + p.w; x++) {
          if (pieceCovers(p, x, y)) continue;
          if (!isEmptyFloor(room, b, x, y)) return 'Something is in the way.';
        }
      }
      p.x = nx;
      p.y = ny;
      b.shovesLeft -= cost;
      return null;
    }
    case 'break': {
      const i = b.pieces.findIndex((q) => q.id === op.id);
      const p = b.pieces[i];
      if (!p) return 'That furniture is gone.';
      b.pieces.splice(i, 1);
      b.planksLeft += p.w * p.h;
      return null;
    }
  }
};

export type PlanResult =
  | { ok: true; board: Board }
  | { ok: false; board: Board; error: string; index: number };

export const SEALED_ERROR =
  'Ghosts need something they can break through. Gadgets can’t be broken, so don’t wall the bed in with them.';

/** Replays a whole plan from the starting room and validates it. */
export const applyPlan = (room: Room, ops: readonly PlanOp[], gadgetCap = 99): PlanResult => {
  const board = initialBoard(room, gadgetCap);
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    if (!op) continue;
    const err = applyOp(room, board, op);
    if (err) return { ok: false, board, error: err, index: i };
  }
  if (!canReachBed(room, board)) {
    return { ok: false, board, error: SEALED_ERROR, index: ops.length - 1 };
  }
  return { ok: true, board };
};

export const totalPenalty = (room: Room, b: Board): number => {
  let total = 0;
  for (const kind of b.gadgets.values()) total += gadgetPenalty(kind, room.modifier);
  return total;
};
