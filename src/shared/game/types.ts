export type GhostKind = 'wisp' | 'poltergeist' | 'shade' | 'banshee' | 'twin' | 'wispling' | 'master';
export type GadgetKind = 'lantern' | 'bell' | 'salt';
export type Dir = 'up' | 'down' | 'left' | 'right';
/** 'stairs' is an opening inside the upstairs room, where ghosts come up from below. */
export type OpeningKind = 'door' | 'window' | 'stairs';
export type FurnitureKind =
  | 'wardrobe'
  | 'bookcase'
  | 'dresser'
  | 'chair'
  | 'piano'
  | 'table'
  | 'trunk';

export type Modifier =
  | 'quiet'
  | 'powercut'
  | 'minimalist'
  | 'poltergeist'
  | 'moving'
  | 'shades'
  | 'master';

/** A door or window set into the outer wall. (x, y) is the wall cell. */
export type Opening = {
  x: number;
  y: number;
  kind: OpeningKind;
  /** Outward direction: the ghost spawns one tile beyond the opening. */
  ox: number;
  oy: number;
};

export type Furniture = {
  id: number;
  kind: FurnitureKind;
  x: number;
  y: number;
  w: number;
  h: number;
};

export type Spawn = {
  /** Sim tick at which the ghost appears. */
  t: number;
  /** Index into room.openings. */
  opening: number;
  kind: GhostKind;
};

export type Room = {
  dateKey: string;
  puzzleNo: number;
  modifier: Modifier;
  /** 1 = ground-floor parlour (you're in an armchair), 2 = upstairs bedroom. */
  floor: 1 | 2;
  /** Where you sit (floor 1) or sleep (floor 2). Ghosts must not reach it. */
  bed: { x: number; y: number };
  /** Floor 1 only: the staircase up. Ghosts can walk over it, but you can't build on it. */
  stairs: { x: number; y: number } | null;
  openings: Opening[];
  furniture: Furniture[];
  planks: number;
  shoves: number;
  waves: Spawn[];
  /** Best Lockdown Time (ms) the solver found, or null if not computed. */
  par: number | null;
};

export type PlanOp =
  | { op: 'plank'; x: number; y: number }
  | { op: 'gadget'; kind: GadgetKind; x: number; y: number }
  | { op: 'shove'; id: number; dir: Dir }
  | { op: 'break'; id: number };

export type NightAction = {
  tick: number;
  op: 'flash' | 'repair';
  x: number;
  y: number;
};

/** The whole night: a parlour downstairs and a bedroom upstairs, one wave each. */
export type Mansion = {
  dateKey: string;
  puzzleNo: number;
  modifier: Modifier;
  floors: [Room, Room];
  /** Gadgets in your bag for the whole night. */
  gadgetLimit: number;
  /** How many placed gadgets you can grab and carry upstairs. */
  carry: number;
  /** Best Lockdown Time (ms) the solver found, or null. */
  par: number | null;
};

export type NightPlan = {
  ops: [PlanOp[], PlanOp[]];
  /** Floor-1 cells of the gadgets you grabbed to carry upstairs. */
  grab: Array<{ x: number; y: number }>;
  actions: [NightAction[], NightAction[]];
};

export type NightResult = {
  culprit?: GhostKind | undefined;
  status: 'clear' | 'fail';
  /** The floor you were on when the night ended. */
  floor: 1 | 2;
  clearMs: number;
  penaltyMs: number;
  lockMs: number | null;
  /** Gadgets taken out of the bag (carried ones count once). */
  gadgets: number;
  rested: number;
  totalGhosts: number;
  usedFlash: boolean;
  repairs: number;
};

export type SimStatus = 'running' | 'clear' | 'fail';

export type SimResult = {
  culprit?: GhostKind | undefined;
  status: 'clear' | 'fail';
  /** Tick at which the night ended (clear or fail). */
  endTick: number;
  clearMs: number;
  penaltyMs: number;
  /** Clear time + penalties. Null when the run failed. */
  lockMs: number | null;
  gadgets: number;
  rested: number;
  totalGhosts: number;
  usedFlash: boolean;
  repairs: number;
};
