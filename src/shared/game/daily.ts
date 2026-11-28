import { CARRY, COLS, ROWS, TPS, gadgetLimitFor } from './config';
import { createRng, type Rng } from './rng';
import type {
  Furniture,
  FurnitureKind,
  GhostKind,
  Mansion,
  Modifier,
  Opening,
  OpeningKind,
  Room,
  Spawn,
} from './types';

/** Puzzle #1 is this date (UTC). */
export const EPOCH = '2026-11-22';

const DAY_MS = 86_400_000;

export const dateKeyFor = (d: Date): string => d.toISOString().slice(0, 10);

export const todayKey = (): string => dateKeyFor(new Date());

const parseKey = (key: string): number => Date.parse(`${key}T00:00:00Z`);

export const shiftKey = (key: string, days: number): string =>
  dateKeyFor(new Date(parseKey(key) + days * DAY_MS));

export const puzzleNumber = (key: string): number =>
  Math.round((parseKey(key) - parseKey(EPOCH)) / DAY_MS) + 1;

const WEEK: Modifier[] = [
  'master', // Sunday
  'quiet',
  'powercut',
  'minimalist',
  'poltergeist',
  'moving',
  'shades',
];

export const modifierFor = (key: string): Modifier =>
  WEEK[new Date(parseKey(key)).getUTCDay()] ?? 'quiet';

type Side = 'top' | 'bottom' | 'left' | 'right';
type Cell = { x: number; y: number };

const makeOpening = (side: Side, pos: number, kind: OpeningKind): Opening => {
  switch (side) {
    case 'top':
      return { x: pos, y: 0, kind, ox: 0, oy: -1 };
    case 'bottom':
      return { x: pos, y: ROWS - 1, kind, ox: 0, oy: 1 };
    case 'left':
      return { x: 0, y: pos, kind, ox: -1, oy: 0 };
    case 'right':
      return { x: COLS - 1, y: pos, kind, ox: 1, oy: 0 };
  }
};

const entryOf = (o: Opening): Cell => ({ x: o.x - o.ox, y: o.y - o.oy });

const manhattan = (a: Cell, b: Cell) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

const pickWallOpenings = (
  rng: Rng,
  count: number,
  bed: Cell,
  kinds: (i: number) => OpeningKind
): Opening[] => {
  const sides = rng.shuffle<Side>(['top', 'bottom', 'left', 'right']);
  const out: Opening[] = [];
  for (let tries = 0; out.length < count && tries < 300; tries++) {
    const side = sides[out.length % 4] ?? 'top';
    const pos = side === 'top' || side === 'bottom' ? rng.int(2, COLS - 3) : rng.int(2, ROWS - 3);
    const o = makeOpening(side, pos, kinds(out.length));
    if (manhattan(entryOf(o), bed) < 4) continue;
    if (out.some((p) => manhattan(p, o) < 3)) continue;
    out.push(o);
  }
  return out;
};

type Shape = { kind: FurnitureKind; w: number; h: number };

const PARLOUR: Shape[] = [
  { kind: 'piano', w: 2, h: 2 },
  { kind: 'bookcase', w: 2, h: 1 },
  { kind: 'bookcase', w: 1, h: 2 },
  { kind: 'table', w: 2, h: 2 },
  { kind: 'chair', w: 1, h: 1 },
  { kind: 'chair', w: 1, h: 1 },
  { kind: 'trunk', w: 1, h: 1 },
  { kind: 'dresser', w: 2, h: 1 },
];

const BEDROOM: Shape[] = [
  { kind: 'wardrobe', w: 1, h: 2 },
  { kind: 'wardrobe', w: 2, h: 1 },
  { kind: 'dresser', w: 2, h: 1 },
  { kind: 'trunk', w: 1, h: 1 },
  { kind: 'chair', w: 1, h: 1 },
  { kind: 'bookcase', w: 2, h: 1 },
];

const placeFurniture = (rng: Rng, count: number, catalog: Shape[], keepClear: Cell[], keepNear: Cell[]): Furniture[] => {
  const blocked = new Set<string>();
  const key = (x: number, y: number) => `${x},${y}`;
  for (const c of keepNear) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) blocked.add(key(c.x + dx, c.y + dy));
    }
  }
  for (const c of keepClear) blocked.add(key(c.x, c.y));
  const out: Furniture[] = [];
  let big = 0;
  for (let tries = 0; out.length < count && tries < 400; tries++) {
    const shape = rng.pick(catalog);
    if (shape.w * shape.h >= 4 && big >= 1) continue;
    const x = rng.int(1, COLS - 1 - shape.w);
    const y = rng.int(1, ROWS - 1 - shape.h);
    let ok = true;
    for (let yy = y; yy < y + shape.h && ok; yy++) {
      for (let xx = x; xx < x + shape.w && ok; xx++) {
        if (blocked.has(key(xx, yy))) ok = false;
      }
    }
    if (!ok) continue;
    if (shape.w * shape.h >= 4) big++;
    out.push({ id: out.length + 1, kind: shape.kind, x, y, w: shape.w, h: shape.h });
    // Block the piece plus a one-tile gap around it so the room stays readable.
    for (let yy = y - 1; yy <= y + shape.h; yy++) {
      for (let xx = x - 1; xx <= x + shape.w; xx++) blocked.add(key(xx, yy));
    }
  }
  return out;
};

type Burst = { at: number; kinds: GhostKind[] };

/** Turns bursts of ghosts into a timed spawn list spread over the openings. */
const schedule = (rng: Rng, bursts: Burst[], openings: Opening[], stairsShare = 0): Spawn[] => {
  const spawns: Spawn[] = [];
  const stairsIdx = openings.findIndex((o) => o.kind === 'stairs');
  const wallIdx = openings.flatMap((o, i) => (o.kind === 'stairs' ? [] : [i]));
  for (const b of bursts) {
    const kinds = rng.shuffle([...b.kinds]);
    let next = rng.int(0, Math.max(0, wallIdx.length - 1));
    kinds.forEach((kind, i) => {
      const fromStairs = stairsIdx >= 0 && rng.chance(stairsShare);
      const opening = fromStairs ? stairsIdx : (wallIdx[next++ % wallIdx.length] ?? 0);
      spawns.push({ t: Math.round((b.at + i * 1.3) * TPS), opening, kind });
    });
  }
  return spawns.sort((a, b) => a.t - b.t);
};

const groundWave = (mod: Modifier): Burst[] => {
  const first: GhostKind[] = ['wisp', 'wisp', 'wisp'];
  const second: GhostKind[] = ['wisp', 'shade', 'twin'];
  if (mod === 'quiet') return [{ at: 2, kinds: ['wisp', 'wisp'] }, { at: 12, kinds: ['wisp', 'shade'] }];
  if (mod === 'poltergeist') second.push('poltergeist');
  if (mod === 'shades') first.push('shade', 'shade');
  return [
    { at: 2, kinds: first },
    { at: 13, kinds: second },
  ];
};

const upstairsWave = (mod: Modifier): Burst[] => {
  const a: GhostKind[] = ['wisp', 'wisp', 'banshee'];
  const b: GhostKind[] = ['wisp', 'shade', 'twin'];
  const c: GhostKind[] = ['poltergeist', 'wisp'];
  if (mod === 'quiet') return [{ at: 2, kinds: ['wisp', 'wisp'] }, { at: 13, kinds: ['banshee', 'shade'] }];
  if (mod === 'poltergeist') c.push('poltergeist');
  if (mod === 'shades') b.push('shade', 'shade');
  if (mod === 'master') c.push('master');
  return [
    { at: 2, kinds: a },
    { at: 13, kinds: b },
    { at: 24, kinds: c },
  ];
};

/** Builds tonight's two-storey house. `variant` rerolls a layout the solver can't clear. */
export const generateMansion = (dateKey: string, variant = 0): Mansion => {
  const rng = createRng(`shut-in:${dateKey}:${variant}`);
  const modifier = modifierFor(dateKey);
  const puzzleNo = puzzleNumber(dateKey);
  const shoves = modifier === 'moving' ? 6 : 3;

  // --- ground floor: the parlour ---
  const seat = { x: rng.int(3, COLS - 4), y: rng.int(4, ROWS - 5) };
  const groundCount = modifier === 'quiet' ? 2 : 3;
  const groundOpenings = pickWallOpenings(rng, groundCount, seat, (i) => (i === 0 ? 'door' : rng.chance(0.5) ? 'door' : 'window'));
  // The staircase: a corner-ish tile away from the seat and the doors.
  let stairs: Cell = { x: 1, y: 1 };
  for (let tries = 0; tries < 60; tries++) {
    const c = { x: rng.pick([1, 2, COLS - 3, COLS - 2]), y: rng.pick([1, 2, ROWS - 3, ROWS - 2]) };
    if (manhattan(c, seat) < 4) continue;
    if (groundOpenings.some((o) => manhattan(entryOf(o), c) < 2)) continue;
    stairs = c;
    break;
  }
  const ground: Room = {
    dateKey,
    puzzleNo,
    modifier,
    floor: 1,
    bed: seat,
    stairs,
    openings: groundOpenings,
    furniture: placeFurniture(rng, rng.int(4, 5), PARLOUR, [stairs, ...groundOpenings.map(entryOf)], [seat]),
    planks: rng.int(3, 5),
    shoves,
    waves: [],
    par: null,
  };
  ground.waves = schedule(rng, groundWave(modifier), ground.openings);

  // --- upstairs: the bedroom. Ghosts come through windows and up the stairs. ---
  let bed = { x: rng.int(3, COLS - 4), y: rng.int(4, ROWS - 5) };
  for (let tries = 0; tries < 30 && manhattan(bed, stairs) < 5; tries++) {
    bed = { x: rng.int(2, COLS - 3), y: rng.int(2, ROWS - 3) };
  }
  const windows = pickWallOpenings(rng, modifier === 'quiet' ? 1 : 2, bed, () => 'window');
  const stairsOpening: Opening = { x: stairs.x, y: stairs.y, kind: 'stairs', ox: 0, oy: 0 };
  const upOpenings = [...windows, stairsOpening];
  const upstairs: Room = {
    dateKey,
    puzzleNo,
    modifier,
    floor: 2,
    bed,
    stairs: null,
    openings: upOpenings,
    furniture: placeFurniture(rng, rng.int(3, 5), BEDROOM, windows.map(entryOf), [bed, stairs]),
    planks: rng.int(3, 5),
    shoves,
    waves: [],
    par: null,
  };
  upstairs.waves = schedule(rng, upstairsWave(modifier), upOpenings, 0.4);

  return {
    dateKey,
    puzzleNo,
    modifier,
    floors: [ground, upstairs],
    gadgetLimit: gadgetLimitFor(modifier),
    carry: CARRY,
    par: null,
  };
};

/** Fixed furniture lesson with a Quiet Night bedroom for the second wave. */
export const buildWarmup = (dateKey: string): Mansion => {
  const m = generateMansion('2026-11-30');
  const ground = m.floors[0];
  ground.bed = { x: 4, y: 4 };
  ground.stairs = { x: 7, y: 8 };
  ground.openings = [{ x: 4, y: 0, ox: 0, oy: -1, kind: 'door' }];
  ground.furniture = [{ id: 1, x: 3, y: 1, w: 1, h: 1, kind: 'wardrobe' }];
  ground.waves = [40, 48, 56].map(t => ({ t, kind: 'wisp', opening: 0 }));
  m.dateKey = dateKey;
  m.puzzleNo = puzzleNumber(dateKey);
  for (const floor of m.floors) { floor.dateKey = dateKey; floor.puzzleNo = m.puzzleNo; }
  return m;
};
