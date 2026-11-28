import type { GadgetKind, GhostKind, Modifier } from './types';

/** Grid including the one-tile wall ring. Interior is x 1..8, y 1..10. */
export const COLS = 10;
export const ROWS = 12;

export const TPS = 20;
export const MS_PER_TICK = 1000 / TPS;
export const MAX_TICKS = TPS * 240;

/** Positions are integers; one tile = UNIT. */
export const UNIT = 1000;

export const PLANK_HP = 100;
export const PLANK_MAX_HP = 200;
export const FURNITURE_HP_PER_TILE = 300;
export const REPAIR_HP = 100;

export const FLASH_RADIUS = 1500;
export const FLASH_TICKS = 40;

/** Shades with nothing left to do fade after this many ticks of waiting. */
export const SHADE_FADE_TICKS = 100;

export const MAX_ATTEMPTS = 3;

/** Banshee wail: silences gadgets nearby for a moment. */
export const BANSHEE_RANGE = 2000;
export const BANSHEE_SILENCE_TICKS = 30;
export const BANSHEE_COOLDOWN_TICKS = 80;

/** Placed gadgets you can grab and carry upstairs between the two waves. */
export const CARRY = 2;

export const gadgetLimitFor = (modifier: Modifier): number =>
  modifier === 'minimalist' ? 3 : modifier === 'master' ? 5 : 4;

export const GHOST_KINDS: GhostKind[] = ['wisp', 'poltergeist', 'shade', 'banshee', 'twin', 'wispling', 'master'];

export const GHOST_BLURBS: Record<GhostKind, string> = {
  wisp: 'The usual visitor. Breaks barricades.',
  poltergeist: 'Slow and tough. Tears through barricades fast.',
  shade: 'Fast. Glides over furniture, but can’t get past planks.',
  banshee: 'Her wail silences gadgets near her for a moment.',
  twin: 'Two-faced. When laid to rest, splits into two fast Wisplings.',
  wispling: 'Tiny and quick. One hit is enough.',
  master: 'The lord of the house. Very tough, smashes barricades.',
};

export type GhostStats = {
  name: string;
  hp: number;
  /** Units moved per tick. */
  speed: number;
  /** Barricade HP removed per tick. */
  breakPerTick: number;
  overFurniture: boolean;
  canBreakPlanks: boolean;
};

export const GHOSTS: Record<GhostKind, GhostStats> = {
  wisp: {
    name: 'Wisp',
    hp: 3,
    speed: 50,
    breakPerTick: 1,
    overFurniture: false,
    canBreakPlanks: true,
  },
  poltergeist: {
    name: 'Poltergeist',
    hp: 10,
    speed: 30,
    breakPerTick: 3,
    overFurniture: false,
    canBreakPlanks: true,
  },
  shade: {
    name: 'Shade',
    hp: 1,
    speed: 90,
    breakPerTick: 0,
    overFurniture: true,
    canBreakPlanks: false,
  },
  banshee: {
    name: 'Banshee',
    hp: 4,
    speed: 40,
    breakPerTick: 1,
    overFurniture: false,
    canBreakPlanks: true,
  },
  twin: {
    name: 'Twins',
    hp: 5,
    speed: 40,
    breakPerTick: 2,
    overFurniture: false,
    canBreakPlanks: true,
  },
  wispling: {
    name: 'Wispling',
    hp: 1,
    speed: 70,
    breakPerTick: 1,
    overFurniture: false,
    canBreakPlanks: true,
  },
  master: {
    name: 'Master of the House',
    hp: 30,
    speed: 25,
    breakPerTick: 6,
    overFurniture: false,
    canBreakPlanks: true,
  },
};

export type GadgetStats = {
  name: string;
  /** Range in units. */
  range: number;
  damage: number;
  cooldown: number;
  penaltyMs: number;
  blurb: string;
};

export const GADGETS: Record<GadgetKind, GadgetStats> = {
  lantern: {
    name: 'Lantern',
    range: 3000,
    damage: 1,
    cooldown: 14,
    penaltyMs: 15000,
    blurb: 'Steady beam at one ghost',
  },
  bell: {
    name: 'Bell',
    range: 2000,
    damage: 1,
    cooldown: 20,
    penaltyMs: 12000,
    blurb: 'Chimes at every ghost nearby',
  },
  salt: {
    name: 'Salt Bowl',
    range: 2500,
    damage: 0,
    cooldown: 0,
    penaltyMs: 8000,
    blurb: 'Ghosts move and break things at half speed',
  },
};

export const GADGET_ORDER: GadgetKind[] = ['lantern', 'bell', 'salt'];

export type ModifierInfo = { name: string; blurb: string };

export const MODIFIERS: Record<Modifier, ModifierInfo> = {
  quiet: { name: 'Quiet Night', blurb: 'A gentle start to the week.' },
  powercut: { name: 'Power Cut', blurb: 'Lanterns only reach 2 tiles.' },
  minimalist: { name: 'Minimalist', blurb: 'Every gadget costs 1.5× time.' },
  poltergeist: { name: 'Poltergeist Night', blurb: 'Extra Poltergeists.' },
  moving: { name: 'Moving Day', blurb: 'Extra shoves, heavier furniture.' },
  shades: { name: 'Shade Swarm', blurb: 'Lots of fast Shades.' },
  master: {
    name: 'The Master of the House',
    blurb: 'Something big is coming.',
  },
};

export const gadgetRange = (kind: GadgetKind, modifier: Modifier): number =>
  kind === 'lantern' && modifier === 'powercut' ? 2000 : GADGETS[kind].range;

export const gadgetPenalty = (kind: GadgetKind, modifier: Modifier): number =>
  modifier === 'minimalist'
    ? Math.round(GADGETS[kind].penaltyMs * 1.5)
    : GADGETS[kind].penaltyMs;

export const furnitureHp = (tiles: number, modifier: Modifier): number =>
  Math.round(
    tiles * FURNITURE_HP_PER_TILE * (modifier === 'moving' ? 1.5 : 1)
  );
