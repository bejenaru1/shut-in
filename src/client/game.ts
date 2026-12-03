import type { BoardEntry, BoardScope, InitResponse, SubmitResponse } from '../shared/api';
import { GADGETS, GHOSTS, GHOST_BLURBS, MODIFIERS, MS_PER_TICK, UNIT, gadgetRange, gadgetPenalty } from '../shared/game/config';
import { applyOp, applyPlan, cloneBoard, openingIndexAt, pieceAt, type Board, type Piece } from '../shared/game/board';
import { centerOf, cellX, cellY, idx } from '../shared/game/grid';
import { formatSeconds, formatTime, prettyDate, shortDate } from '../shared/game/format';
import { createSim, stepSim, type Sim } from '../shared/game/sim';
import {
  bagLeftAfter,
  carriedKinds,
  nightPenalty,
  runNight,
  splitUpstairs,
  validateGround,
  validateUpstairs,
} from '../shared/game/night';
import type { Dir, GadgetKind, GhostKind, Mansion, NightAction, NightPlan, NightResult, PlanOp, Room } from '../shared/game/types';
import * as api from './lib/api';
import {
  EFFECT_LIFE,
  cellFromPoint,
  computeLayout,
  drawGadget,
  drawGhostShape,
  drawPlank,
  drawPiece,
  drawScene,
  drawStatic,
  type Arrow,
  type Effect,
  type Layout,
  type Mark,
  type WaveBadge,
} from './lib/render';
import { toNightPlan } from '../shared/game/validate';
import { previewRoutes } from '../shared/game/path';
import { buildWarmup, modifierFor, puzzleNumber, shiftKey } from '../shared/game/daily';
import { buildDailyMansion, solveMansion } from '../shared/game/solver';
import { isMuted, play, setMuted, type Sfx } from './lib/sound';
import { isMusicOn, setMusicOn, startMusic } from './lib/music';
import { loadAvatar, onAvatar } from './lib/avatar';

type Tool = 'plank' | GadgetKind | 'shove' | 'break' | 'clear';
type Phase = 'loading' | 'plan' | 'night' | 'grab' | 'results';
type Floor = 0 | 1;

const $ = (id: string): HTMLElement => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el;
};

const boardEl = $('board');
if (!(boardEl instanceof HTMLCanvasElement)) throw new Error('#board must be a canvas');
const canvas = boardEl;
const stage = $('stage');
const hud = $('hud');
const hintEl = $('hint');
const banner = $('banner');
const overlay = $('overlay');
const ctx2d = canvas.getContext('2d');

const S = {
  phase: 'loading' as Phase,
  init: null as InitResponse | null,
  floor: 0 as Floor,
  ops: [[], []] as [PlanOp[], PlanOp[]],
  /** Floor-1 plan board (what you built downstairs), used for the bag and grabbing. */
  board1: null as Board | null,
  /** Board currently shown/edited while planning or grabbing. */
  board: null as Board | null,
  grab: [] as number[],
  tool: 'plank' as Tool,
  selected: null as number | null,
  sim: null as Sim | null,
  /** The finished floor-1 sim (kept to show the parlour while grabbing and for loss reasons). */
  sim1: null as Sim | null,
  actions: [[], []] as [NightAction[], NightAction[]],
  speed: 1,
  flashArmed: false,
  effects: [] as Effect[],
  acc: 0,
  last: 0,
  ending: false,
  attemptsStarted: 0,
  lastSubmit: null as SubmitResponse | null,
  lastResult: null as NightResult | null,
  layout: null as Layout | null,
  showRoutes: api.prefs.get('shutin.routes') === 'true',
  ranges: api.prefs.get('shutin.ranges') === 'true',
  arrivals: api.prefs.get('shutin.arrivals') === 'true',
  routeKind: 'wisp' as GhostKind,
  routeOpening: -1,
  inspect: false,
  starting: false,
  saving: false,
  attemptId: '',
  previousBest: null as InitResponse['best'],
  practiceFloor: false,
  breachOpening: -1,
  warmup: false,
  hover: null as { x: number; y: number } | null,
  practice: false,
  replaying: false,
};

const mansion = (): Mansion | null => S.init?.mansion ?? null;
const room = (): Room | null => S.init?.mansion.floors[S.floor] ?? null;

// ---------- hints ----------

let hintTimer = 0;
const hint = (text: string, kind: 'info' | 'error' = 'info', ms = 3200) => {
  hintEl.textContent = text;
  hintEl.classList.toggle('error', kind === 'error');
  hintEl.classList.add('show');
  window.clearTimeout(hintTimer);
  if (ms > 0) hintTimer = window.setTimeout(() => hintEl.classList.remove('show'), ms);
};
const hideHint = () => {
  window.clearTimeout(hintTimer);
  hintEl.classList.remove('show');
};

const TUTORIAL = [
  'Tap a door or window to board it up.',
  'Place two Lanterns so their light overlaps near your chair. Your first goal is to survive.',
  'Carry your Lanterns upstairs after the wave. Try for a faster score once you have survived.',
];
const tutorialStep = () => Number(api.prefs.get('shutin.tutorial') ?? 0);
const advanceTutorial = (from: number) => {
  if (tutorialStep() !== from) return;
  api.prefs.set('shutin.tutorial', String(from + 1));
  const next = TUTORIAL[from + 1];
  if (next) hint(next, 'info', 0);
  else hideHint();
};

// ---------- canvas sizing ----------

const resize = () => {
  const rect = stage.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, rect.width - 16);
  const h = Math.max(1, rect.height);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  ctx2d?.setTransform(dpr, 0, 0, dpr, 0, 0);
  S.layout = computeLayout(w, h);
};

new ResizeObserver(() => {
  resize();
  draw();
}).observe(stage);

// ---------- header ----------

const renderHeader = () => {
  const m = mansion();
  const init = S.init;
  if (!m || !init) return;
  const daily = init === dailyInit;
  $('puzzle').textContent = !S.practice
    ? `${init.local ? 'Local preview · ' : ''}#${m.puzzleNo}`
    : daily && init.archive
      ? 'Archive · unranked'
      : daily && isGuest(init)
        ? `#${m.puzzleNo} · unranked`
        : 'Practice';
  $('date').textContent = prettyDate(m.dateKey);
  $('mod').textContent = MODIFIERS[m.modifier].name;
  $('mod').title = MODIFIERS[m.modifier].blurb;
  const left = Math.max(0, init.maxAttempts - S.attemptsStarted);
  // In unranked modes the label above already says so; don't repeat it here.
  $('tries').textContent = S.practice ? '' : `${left}/${init.maxAttempts} tries`;
};

/** Logged-out viewers can play tonight's house, but the run isn't ranked. */
const isGuest = (init: InitResponse) => !init.local && !init.username;
/** Tonight's house is played unranked on old posts (archive) and when logged out. */
const unrankedDaily = (init: InitResponse) => !!init.archive || isGuest(init);

// ---------- icons ----------

const paintIcon = (el: HTMLCanvasElement, paint: (c: CanvasRenderingContext2D, s: number) => void) => {
  const dpr = window.devicePixelRatio || 1;
  const size = el.clientWidth || 28;
  el.width = Math.round(size * dpr);
  el.height = Math.round(size * dpr);
  const c = el.getContext('2d');
  if (!c) return;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  paint(c, size);
};

const GHOST_ICON: Record<string, GhostKind> = {
  wisp: 'wisp',
  poltergeist: 'poltergeist',
  shade: 'shade',
  banshee: 'banshee',
  twin: 'twin',
  wispling: 'wispling',
  master: 'master',
};

const iconFor = (name: string): ((c: CanvasRenderingContext2D, s: number) => void) => {
  switch (name) {
    case 'plank':
      return (c, s) => drawPlank(c, 0, 0, s, 100);
    case 'lantern':
    case 'bell':
    case 'salt':
      return (c, s) => drawGadget(c, 0, 0, s, name, 0);
    case 'shove':
      return (c, s) => {
        drawPiece(c, s * 0.05, s * 0.1, s * 0.8, { kind: 'dresser', w: 1, h: 1 });
        c.fillStyle = '#ff8f52';
        c.beginPath();
        c.moveTo(s * 0.98, s * 0.5);
        c.lineTo(s * 0.78, s * 0.34);
        c.lineTo(s * 0.78, s * 0.66);
        c.fill();
      };
    case 'break':
      return (c, s) => {
        drawPiece(c, 0, 0, s, { kind: 'chair', w: 1, h: 1 });
        c.strokeStyle = '#ff8f6b';
        c.lineWidth = s * 0.09;
        c.beginPath();
        c.moveTo(s * 0.5, s * 0.1);
        c.lineTo(s * 0.4, s * 0.45);
        c.lineTo(s * 0.6, s * 0.55);
        c.lineTo(s * 0.48, s * 0.92);
        c.stroke();
      };
    case 'clear':
      return (c, s) => {
        c.strokeStyle = '#a6bcb1';
        c.lineWidth = s * 0.1;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(s * 0.25, s * 0.25);
        c.lineTo(s * 0.75, s * 0.75);
        c.moveTo(s * 0.75, s * 0.25);
        c.lineTo(s * 0.25, s * 0.75);
        c.stroke();
      };
    default: {
      const kind = GHOST_ICON[name];
      if (!kind) return () => undefined;
      return (c, s) => drawGhostShape(c, s / 2, s / 2, s, kind, 0);
    }
  }
};

const paintIcons = (root: HTMLElement) => {
  root.querySelectorAll<HTMLCanvasElement>('canvas[data-ico]').forEach((el) => {
    const name = el.dataset.ico ?? '';
    requestAnimationFrame(() => paintIcon(el, iconFor(name)));
  });
};

// ---------- the bag ----------

const carried = (): GadgetKind[] => (S.board1 ? carriedKinds(S.board1, grabCells()) : []);
const grabCells = () => S.grab.map((c) => ({ x: cellX(c), y: cellY(c) }));

/** Plan check for the current floor, including the bag rules. */
const checkPlan = (ops: PlanOp[]) => {
  const m = mansion();
  if (!m) return null;
  if (S.floor === 0) return validateGround(m, ops);
  if (!S.board1) return null;
  return validateUpstairs(m, S.board1, carried(), ops);
};

/** Gadget time for the night so far, given what's planned on the current floor. */
const penaltySoFar = (): number => {
  const m = mansion();
  if (!m || !S.board) return 0;
  if (S.floor === 0) return nightPenalty(m, S.board, [], null);
  if (!S.board1) return 0;
  return nightPenalty(m, S.board1, carried(), S.board);
};

const bagText = (): string => {
  const m = mansion();
  if (!m || !S.board) return '';
  if (S.floor === 0) return `Bag <b>${m.gadgetLimit - S.board.gadgets.size}/${m.gadgetLimit}</b>`;
  if (!S.board1) return '';
  const { fresh, reused } = splitUpstairs([...S.board.gadgets.values()], carried());
  const carriedLeft = carried().length - reused.length;
  const bagLeft = bagLeftAfter(m, S.board1) - fresh.length;
  return `Carried <b>${carriedLeft}</b> · Bag <b>${bagLeft}</b>`;
};

// ---------- planning ----------

const rebuildBoard = () => {
  const res = checkPlan(S.ops[S.floor]);
  if (res) S.board = res.board;
};

const tryCommit = (next: PlanOp[], sfx: Sfx = 'place'): boolean => {
  const res = checkPlan(next);
  if (!res) return false;
  if (!res.ok) {
    hint(res.error, 'error');
    play('error');
    return false;
  }
  play(sfx);
  S.ops[S.floor] = next;
  S.board = res.board;
  checkpoint();
  renderPlanHud();
  draw();
  return true;
};

const shoveArrows = (): Arrow[] => {
  const r = room();
  const board = S.board;
  if (!r || !board || S.selected === null) return [];
  const p = board.pieces.find((q) => q.id === S.selected);
  if (!p) return [];
  const cand: Array<{ dir: Dir; x: number; y: number }> = [
    { dir: 'up', x: p.x + Math.floor((p.w - 1) / 2), y: p.y - 1 },
    { dir: 'down', x: p.x + Math.floor((p.w - 1) / 2), y: p.y + p.h },
    { dir: 'left', x: p.x - 1, y: p.y + Math.floor((p.h - 1) / 2) },
    { dir: 'right', x: p.x + p.w, y: p.y + Math.floor((p.h - 1) / 2) },
  ];
  return cand.filter((a) => applyOp(r, cloneBoard(board), { op: 'shove', id: p.id, dir: a.dir }) === null);
};

const gadgetCostLabel = (kind: GadgetKind): string => {
  const m = mansion();
  if (!m) return '';
  if (S.floor === 1 && S.board) {
    const { reused } = splitUpstairs([...S.board.gadgets.values()], carried());
    const pool = [...carried()];
    for (const k of reused) pool.splice(pool.indexOf(k), 1);
    if (pool.includes(kind)) return 'carried';
  }
  return `+${gadgetPenalty(kind, m.modifier) / 1000} s`;
};

type Selection = { type: 'tool'; tool: Tool } | { type: 'tile'; x: number; y: number };
let selection: Selection | null = null;

function renderInspector() {
  const card = $('inspector');
  const r = room();
  const b = S.board;
  card.hidden = true;
  card.replaceChildren();
  if (!selection || !r || !b || S.phase !== 'plan') return;

  let name: string;
  let detail = '';
  let icon: Tool | null = null;
  let arrivals = '';
  let action: { label: string; run: () => void } | undefined;
  if (selection.type === 'tool') {
    const t = selection.tool;
    icon = t;
    if (t === 'lantern' || t === 'bell' || t === 'salt') {
      name = GADGETS[t].name;
      detail = `${gadgetCostLabel(t)} · ${GADGETS[t].blurb}`;
    } else {
      name = TOOLS.find(tool => tool.id === t)?.label ?? t;
      detail = {
        plank: '1 plank · Board a tile or opening',
        shove: `${b.shovesLeft} shoves left · Move furniture one tile`,
        break: 'Free · Turn furniture into planks',
        clear: 'Free · Lift a plank or gadget',
      }[t];
    }
  } else {
    const { x, y } = selection;
    const cell = idx(x, y);
    const kind = b.gadgets.get(cell);
    const piece = pieceAt(b, x, y);
    const opening = openingIndexAt(r, x, y);
    const entry = r.openings[opening];
    if (kind) {
      icon = kind;
      name = GADGETS[kind].name;
      const pool = S.floor === 1 ? carried() : [];
      let reused = false;
      for (const [pos, k] of b.gadgets) {
        const i = pool.indexOf(k);
        if (pos === cell) { reused = i >= 0; break; }
        if (i >= 0) pool.splice(i, 1);
      }
      detail = `${gadgetRange(kind, r.modifier) / UNIT} tiles · ${reused ? 'Carried · +0 s' : '+' + formatSeconds(gadgetPenalty(kind, r.modifier))}`;
      action = { label: 'Remove', run: () => tryCommit(S.ops[S.floor].filter(op => !(op.op === 'gadget' && op.x === x && op.y === y)), 'remove') };
    } else if (piece) {
      name = piece.kind[0]!.toUpperCase() + piece.kind.slice(1);
      detail = `${piece.hp} HP · ${b.shovesLeft} shoves left`;
      action = { label: 'Break', run: () => tryCommit([...S.ops[S.floor], { op: 'break', id: piece.id }], 'break') };
    } else if (entry) {
      name = entry.kind === 'stairs' ? 'Stairwell' : entry.kind === 'door' ? 'Door' : 'Window';
      const kinds = waveBadges()[opening]?.kinds ?? [];
      arrivals = kinds.map(({kind, n}) => `<span><canvas data-ico="${kind}" aria-hidden="true"></canvas>${GHOSTS[kind].name} ×${n}</span>`).join('');
      if (!kinds.length) detail = 'No arrivals this wave';
      const first = r.waves.find(w => w.opening === opening);
      if (first) action = { label: 'Show path', run: () => {
        S.routeKind = first.kind;
        S.routeOpening = opening;
        S.showRoutes = true;
        routeCache = null;
        renderPlanHud();
        draw();
      }};
    } else {
      selection = null;
      return;
    }
  }
  card.hidden = false;
  card.innerHTML = `${icon ? `<span class="item-icon">${itemIcon(icon)}</span>` : ''}
    <div class="item-info"><strong>${name}</strong>
    ${detail ? `<span>${detail}</span>` : ''}
    ${arrivals ? `<div class="item-arrivals">${arrivals}</div>` : ''}</div>
    ${action ? `<button type="button" class="item-action">${action.label}</button>` : ''}
    <button type="button" class="item-close" aria-label="Close inspector">×</button>`;
  const button = card.querySelector<HTMLButtonElement>('.item-action');
  if (button && action) { const run = action.run; button.onclick = () => { if (!S.starting) run(); }; }
  card.querySelector<HTMLButtonElement>('.item-close')!.onclick = () => {
    selection = null;
    S.hover = null;
    renderInspector();
    hud.querySelector<HTMLButtonElement>('[aria-pressed="true"][data-tool]')?.focus({preventScroll:true});
    draw();
  };
  paintIcons(card);
}

const onPlanTap = (x: number, y: number) => {
  const m = mansion();
  const board = S.board;
  if (!m || !board || S.starting) return;
  const c = idx(x, y);
  const ops = S.ops[S.floor];
  if (S.inspect) {
    S.hover = { x, y };
    selection = { type: 'tile', x, y };
    renderInspector();
    hideHint();
    draw();
    return;
  }
  const piece: Piece | undefined = pieceAt(board, x, y);
  switch (S.tool) {
    case 'plank': {
      if (piece || board.gadgets.has(c)) { selection = { type: 'tile', x, y }; renderInspector(); draw(); return; }
      selection = { type: 'tile', x, y };
      if (tryCommit([...ops, { op: 'plank', x, y }])) advanceTutorial(0);
      return;
    }
    case 'lantern':
    case 'bell':
    case 'salt': {
      const existing = board.gadgets.get(c);
      const without = ops.filter((o) => !(o.op === 'gadget' && o.x === x && o.y === y));
      if (existing === S.tool) {
        tryCommit(without, 'remove');
        return;
      }
      selection = { type: 'tile', x, y };
      if (tryCommit([...without, { op: 'gadget', kind: S.tool, x, y }])) {
        if ((S.board?.gadgets.size ?? 0) >= 2) advanceTutorial(1);
      }
      return;
    }
    case 'shove': {
      const arrow = shoveArrows().find((a) => a.x === x && a.y === y);
      if (arrow && S.selected !== null) {
        tryCommit([...ops, { op: 'shove', id: S.selected, dir: arrow.dir }], 'shove');
        draw();
        return;
      }
      selection = piece ? { type: 'tile', x, y } : null;
      renderInspector();
      S.selected = piece && piece.id !== S.selected ? piece.id : null;
      if (piece && S.selected !== null && shoveArrows().length === 0) {
        hint(board.shovesLeft <= 0 ? 'No shoves left.' : 'That piece has no room to move.', 'error');
      }
      draw();
      return;
    }
    case 'break': {
      if (piece) tryCommit([...ops, { op: 'break', id: piece.id }], 'break');
      return;
    }
    case 'clear': {
      if (board.planks.has(c)) {
        tryCommit(ops.filter((o) => !(o.op === 'plank' && o.x === x && o.y === y)), 'remove');
      } else if (board.gadgets.has(c)) {
        tryCommit(ops.filter((o) => !(o.op === 'gadget' && o.x === x && o.y === y)), 'remove');
      } else if (piece) {
        hint('Use Undo to take back furniture moves.');
      }
      return;
    }
  }
};

const TOOLS: Array<{ id: Tool; label: string }> = [
  { id: 'plank', label: 'Plank' },
  { id: 'lantern', label: 'Lantern' },
  { id: 'bell', label: 'Bell' },
  { id: 'salt', label: 'Salt' },
  { id: 'shove', label: 'Shove' },
  { id: 'break', label: 'Break' },
  { id: 'clear', label: 'Clear' },
];

const floorName = (f: Floor) => (f === 0 ? 'Parlour' : 'Bedroom');

const showRegister = () => {
  const r = S.phase === 'grab' ? mansion()?.floors[1] : room();
  const book = $('register') as HTMLDialogElement;
  if (!r || book.open || S.starting) return;
  const arrivals = r.waves.map(({ t, kind, opening }) => {
    const entry = r.openings[opening];
    if (!entry) return '';
    const where = entry.kind === 'stairs' ? 'Stairwell' : `${SIDE(entry.ox, entry.oy)} ${entry.kind}`;
    return `<details><summary>
      <time>${formatTime(t * MS_PER_TICK, true)}</time>
      <canvas data-ico="${kind}" aria-hidden="true"></canvas>
      <span><b>${GHOSTS[kind].name}</b><small>${where}</small></span>
      <span class="register-plus" aria-hidden="true"></span>
    </summary><p>${TIPS[kind]} ${S.phase === 'plan' ? `<button class="btn" data-route="${kind}" data-entry="${opening}">Trace route</button>` : ''}</p></details>`;
  }).join('');
  book.innerHTML = `<header><span>${shortDate(r.dateKey)} · ${floorName(r.floor === 1 ? 0 : 1)}</span>
    <h2 id="register-title">Ghost Register</h2>
    <p>Expected arrivals. Tap a ghost for a tip.</p></header>
    <div class="arrivals" tabindex="0" aria-label="Expected arrivals">${arrivals}</div>
    <form method="dialog"><button class="btn" autofocus>Back to the room</button></form>`;
  book.querySelectorAll<HTMLButtonElement>('[data-route]').forEach(btn => btn.onclick = () => {
    S.routeKind = btn.dataset.route as GhostKind;
    S.routeOpening = Number(btn.dataset.entry);
    S.showRoutes = true;
    routeCache = null;
    book.close();
    renderPlanHud();
    draw();
  });
  book.showModal();
  paintIcons(book);
};

// ---------- leaderboards ----------

let boardScope: BoardScope = 'night';
const escapeHtml = (v: string) => v.replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`);

const boardRow = (e: BoardEntry, mine: boolean) => {
  const night = e.dateKey ? `<small>${e.puzzleNo ? `Night #${e.puzzleNo} · ` : ''}${shortDate(e.dateKey)}</small>` : '';
  return `<li class="${mine ? 'me' : ''}"${mine ? ' aria-current="true"' : ''}>
    <span class="pos">${e.rank}</span>
    <span class="who"><span class="name">u/${escapeHtml(e.username)}${mine ? ' <em>you</em>' : ''}</span>${night}</span>
    <time>${formatTime(e.lockMs, true)}</time></li>`;
};

/** Tonight's top 50, or the best time each player has set on any night. */
async function showBoard(scope: BoardScope = boardScope) {
  const book = $('leaderboard') as HTMLDialogElement;
  boardScope = scope;
  const tab = (s: BoardScope, label: string) =>
    `<button type="button" data-scope="${s}" aria-pressed="${s === scope}">${label}</button>`;
  book.innerHTML = `<header><span id="board-night">Lockdown Times</span>
    <h2 id="board-title">Leaderboard</h2>
    <div class="board-tabs" role="group" aria-label="Which leaderboard">${tab('night', 'This night')}${tab('all', 'All time')}</div>
    <p id="board-blurb">${scope === 'all' ? 'Each player’s best time on any night. Some nights are harder than others.' : 'The 50 fastest times on this house.'}</p></header>
    <div class="board-list" tabindex="0" aria-label="Leaderboard" aria-busy="true"><p class="board-empty">Loading…</p></div>
    <form method="dialog"><button class="btn">Close</button></form>`;
  book.querySelectorAll<HTMLButtonElement>('[data-scope]').forEach(btn => btn.onclick = () => {
    if (btn.dataset.scope !== boardScope) void showBoard(btn.dataset.scope as BoardScope).then(() => book.querySelector<HTMLButtonElement>(`[data-scope="${boardScope}"]`)?.focus());
  });
  if (!book.open) book.showModal();
  const res = await api.leaderboard(scope).catch(() => null);
  if (boardScope !== scope || !book.open) return;
  const list = book.querySelector<HTMLElement>('.board-list');
  if (!list) return;
  list.removeAttribute('aria-busy');
  if (!res || !res.ok) {
    list.innerHTML = `<p class="board-empty">Couldn’t load the leaderboard. Check your connection.</p>`;
    return;
  }
  if (scope === 'night') $('board-night').textContent = `Night #${res.puzzleNo} · ${shortDate(res.dateKey)}`;
  else $('board-night').textContent = 'Every night so far';
  const me = res.me?.username;
  const inTop = res.entries.some(e => e.username === me);
  list.innerHTML = res.entries.length
    ? `<ol>${res.entries.map(e => boardRow(e, e.username === me)).join('')}
        ${res.me && !inTop ? `<li class="gap" aria-hidden="true">···</li>${boardRow(res.me, true)}` : ''}</ol>
       <p class="board-count">${res.players} ${res.players === 1 ? 'player' : 'players'} ranked</p>`
    : `<p class="board-empty">${scope === 'all' ? 'No times yet.' : 'No one has survived this night yet. Be the first.'}</p>`;
}

// Inventory illustrations share a dark contour so the shapes read on small buttons.
const itemArt: Record<Tool, string> = {
  plank: `<g transform="rotate(-32 16 16)"><path fill="#97603d" d="M3 10l25-1 1 11-25 2z"/><path fill="#daa36c" d="M3 9l25-1v10L3 20z"/><path fill="none" stroke="#925f3e" d="m9 13 12-1m-9 4 8-1"/><g fill="#434858"><circle cx="6.5" cy="14" r="1.3"/><circle cx="25" cy="12" r="1.3"/></g></g>`,
  lantern: `<path fill="none" stroke="#e8bd82" stroke-width="2.6" d="M11 9V7a5 5 0 0 1 10 0v2"/><path fill="#b37344" d="m8 10 4-3h8l4 3-2 3H10z"/><path fill="#ffdb85" d="M10 12h12l2 13-8 3-8-3z"/><path fill="#f18a38" stroke="none" d="M12 23q-1-3 3-8 0 4 2 4l1-2q6 9-3 9z"/><path fill="none" stroke="#79513d" d="m11 13 1 11m9-11-1 11"/><path fill="#c39158" d="m7 24 9 2 9-2-2 5H9z"/>`,
  bell: `<g transform="rotate(18 16 16)"><path fill="#a7654b" d="M14 11V4q2-3 4 0v7z"/><circle cx="16" cy="26" r="3" fill="#eeb972"/><path fill="#d59e48" d="M5 23c6-4 4-12 9-14h4c6 2 4 10 9 14l-1 2H6z"/><path fill="#ffe39a" stroke="none" d="M11 20q2-9 5-9-1 7-2 10z"/><path fill="#795136" d="M5 24q11-3 22 0-11 4-22 0z"/></g>`,
  salt: `<path fill="#bcd5dc" d="m5 15 5-5 3 1 4-6 5 5 2-1 4 6z"/><path fill="#fff6df" stroke="none" d="m9 14 3-3 3 2 3-5 3 4 3 2z"/><path fill="#539c9a" d="M2 15q14 4 28 0-2 12-14 13Q5 27 2 15z"/><path fill="none" stroke="#a8e2c8" d="M4 17q12 4 24 0"/><path fill="#397072" d="m11 26 10-1 1 4H10z"/>`,
  shove: `<path fill="#996345" d="M13 10h14v15H13z"/><path fill="#cf9360" d="m11 8 15-2 3 4-16 2z"/><path fill="#674936" d="m13 25 3-1v4h-3zm11 0 3-1v4h-3z"/><path fill="none" stroke="#d7aa72" d="m16 16 8-1m-8 5 8-1"/><path fill="#b6d6bd" d="M2 14h5v-4l7 8-7 7v-4H2z"/>`,
  break: `<g transform="rotate(36 16 16)"><path fill="#bf8253" d="M14 10h4l1 18q-3 4-6 0z"/><path fill="#99a9af" d="M6 6h12q6 0 8 6l-6-2-3 3h-6v-2H6z"/><path fill="#dfd7b9" d="M5 5h5v8H5z"/></g><path fill="#e7ab65" stroke="none" d="m3 16 4 2-2 2zm1 8 5-3-1 4z"/>`,
  clear: `<g transform="rotate(-32 16 16)"><path fill="#d99d94" d="M4 11q0-2 2-2h19q2 0 2 2v9H4z"/><path fill="#a66c70" d="M4 19h23l-2 4H6z"/><path fill="#f1d9aa" d="M4 11q0-2 2-2h6v11H4z"/></g><path fill="none" stroke="#c7c6ad" d="m18 26 9 0m-6 3h4"/>`,
};
const itemIcon = (tool: Tool) => `<svg class="inventory-art" viewBox="0 0 32 32" aria-hidden="true" stroke="#372a2b" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">${itemArt[tool]}</svg>`;
const planningPaths = {
  "undo": "M8 5 3 10l5 5 M4 10h10a6 6 0 0 1 0 12",
  "book": "M12 6Q8 3 3 4v14q5-1 9 2 4-3 9-2V4q-5-1-9 2z M12 6v14",
  "menu": "M4 6h16 M4 12h16 M4 18h16",
  "flash": "M2 10.5h7v3H2z M9 9.5l5-3v11l-5-3z M17 8l4-2 M17 12h4 M17 16l4 2"
};
const planIcon = (key: keyof typeof planningPaths) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${planningPaths[key]}"/></svg>`;

const options = $('game-options');
const menuButton = $('options-button');
menuButton.innerHTML = planIcon('menu');
$('open-register').innerHTML = planIcon('book') + 'Ghost Register';
function syncOptions() {
  const planning = S.phase === 'plan' && !S.starting;
  $('planning-options').hidden = !planning;
  $('open-register').hidden = !planning && S.phase !== 'grab';
  $('change-carry').hidden = !planning || S.floor !== 1 || S.practiceFloor;
  ($('reset') as HTMLButtonElement).disabled = !S.ops[S.floor].length;
  $('menu-bag').innerHTML = planning ? bagText() : '';
  for (const [id, value] of [['routes', S.showRoutes], ['inspect', S.inspect], ['ranges', S.ranges], ['arrivals', S.arrivals]] as const) {
    ($(id) as HTMLInputElement).checked = value;
  }
}
const placeOptions = () => {
  syncOptions();
  options.style.right = Math.max(8, window.innerWidth - menuButton.getBoundingClientRect().right) + 'px';
};
options.addEventListener('beforetoggle', placeOptions);

// Older browsers (iOS 16 and earlier) have no popover support: open and close the menu by hand.
if (!('popover' in HTMLElement.prototype)) {
  options.classList.add('menu-fallback');
  menuButton.setAttribute('aria-expanded', 'false');
  const setOpen = (open: boolean) => {
    if (open) placeOptions();
    options.classList.toggle('open', open);
    menuButton.setAttribute('aria-expanded', String(open));
  };
  options.showPopover = () => setOpen(true);
  options.hidePopover = () => setOpen(false);
  menuButton.addEventListener('click', (e) => {
    e.stopPropagation();
    setOpen(!options.classList.contains('open'));
  });
  document.addEventListener('click', (e) => {
    if (options.classList.contains('open') && !options.contains(e.target as Node)) setOpen(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && options.classList.contains('open')) {
      setOpen(false);
      menuButton.focus();
    }
  });
}
$('reset').onclick = () => {
  if (S.phase !== 'plan' || S.starting) return;
  S.ops[S.floor] = [];
  S.selected = null;
  selection = null;
  options.hidePopover();
  checkpoint();
  rebuildBoard();
  renderPlanHud();
  draw();
};
$('change-carry').onclick = () => { options.hidePopover(); enterGrab(true); };
$('open-register').onclick = () => { options.hidePopover(); showRegister(); };
$('open-board').onclick = () => { options.hidePopover(); void showBoard(); };
options.addEventListener('change', event => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || S.phase !== 'plan' || S.starting) return;
  switch (input.id) {
    case 'inspect': S.inspect = input.checked; selection = null; S.hover = null; break;
    case 'ranges': S.ranges = input.checked; api.prefs.set('shutin.ranges', String(S.ranges)); break;
    case 'arrivals': S.arrivals = input.checked; api.prefs.set('shutin.arrivals', String(S.arrivals)); break;
    case 'routes':
      S.showRoutes = input.checked;
      S.routeOpening = -1;
      S.routeKind = 'wisp';
      routeCache = null;
      api.prefs.set('shutin.routes', String(S.showRoutes));
      break;
  }
  if (input.id === 'inspect') options.hidePopover();
  renderPlanHud();
  draw();
});

const renderPlanHud = () => {
  const init = S.init;
  const m = mansion();
  const board = S.board;
  if (!init || !m || !board) return;
  const left = init.maxAttempts - S.attemptsStarted;
  const ops = S.ops[S.floor];
  const toolHtml = TOOLS.map((t) => {
    let cost = '';
    if (t.id === 'plank') cost = `${board.planksLeft} left`;
    else if (t.id === 'lantern' || t.id === 'bell' || t.id === 'salt') cost = gadgetCostLabel(t.id);
    else if (t.id === 'shove') cost = `${board.shovesLeft} left`;
    const badge = cost.replace(' left', '').replace(' s', '').replace('carried', '↻');
    return `<button class="tool" data-tool="${t.id}" aria-label="${t.label}${cost ? ', ' + cost : ''}" title="${t.label}" aria-pressed="${!S.inspect && S.tool === t.id}">
      ${itemIcon(t.id)}${badge ? `<small aria-hidden="true">${badge}</small>` : ''}</button>`;
  }).join('');
  const noGadgets = board.gadgets.size === 0;
  const out = left <= 0 && !S.practice && S.floor === 0 && !S.attemptId;
  hud.innerHTML = `
    <div class="tools" role="group" aria-label="Planning tools">${toolHtml}</div>
    <div class="actions planning-actions">
      <button class="btn" id="undo" aria-label="Undo" title="Undo" ${ops.length ? '' : 'disabled'}>${planIcon('undo')}</button>
      <span class="room-name">${floorName(S.floor)}</span>
      ${out ? '<button class="btn primary" id="practice">Practice</button>' :
        `<button class="btn primary" id="lock" ${noGadgets ? 'disabled' : ''}>${noGadgets ? 'Place a gadget' : 'Lock In'}${penaltySoFar() ? ` <span>+${formatSeconds(penaltySoFar())}</span>` : ''}</button>`}
    </div>`;
  hud.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) =>
    b.addEventListener('click', () => {
      const t = TOOLS.find((x) => x.id === b.dataset.tool);
      if (!t) return;
      S.inspect = !S.inspect && selection?.type === 'tool' && selection.tool === t.id;
      S.tool = t.id;
      selection = S.inspect ? null : { type: 'tool', tool: t.id };
      if (!S.inspect) hideHint();
      S.selected = null;
      renderPlanHud();
      draw();
    })
  );
  $('undo').addEventListener('click', () => {
    S.ops[S.floor] = S.ops[S.floor].slice(0, -1);
    checkpoint();
    rebuildBoard();
    S.selected = null;
    renderPlanHud();
    draw();
  });
  document.getElementById('lock')?.addEventListener('click', () => void lockIn());
  document.getElementById('practice')?.addEventListener('click', showPractice);
  renderInspector();
};

/** Starts a fresh night on the ground floor (keeps your last builds to tweak). */
const enterPlan = () => {
  S.attemptId = '';
  S.breachOpening = -1;
  S.phase = 'plan';
  S.floor = 0;
  S.sim = null;
  S.sim1 = null;
  S.lastSubmit = null;
  S.lastResult = null;
  S.grab = [];
  S.effects = [];
  S.ending = false;
  S.actions = [[], []];
  S.replaying = false;
  banner.classList.add('hidden');
  overlay.classList.add('hidden');
  resetFloorCaches();
  rebuildBoard();
  renderHeader();
  renderPlanHud();
  draw();
  const text = S.practiceFloor ? null : TUTORIAL[tutorialStep()];
  if (text) hint(text, 'info', 0);
};

const enterUpstairsPlan = () => {
  S.phase = 'plan';
  S.floor = 1;
  if (S.warmup && S.ops[1].length === 0) {
    // Let the learner reuse the lantern on the same proven quiet bedroom.
    S.ops[1] = [{ op: 'break', id: 1 }, { op: 'plank', x: 7, y: 9 }, { op: 'plank', x: 9, y: 7 }];
  }
  S.sim = null;
  S.effects = [];
  S.ending = false;
  S.selected = null;
  S.tool = 'plank';
  banner.classList.add('hidden');
  resetFloorCaches();
  // Drop upstairs gadgets the new carry no longer covers.
  const res = checkPlan(S.ops[1]);
  if (!res || !res.ok) S.ops[1] = S.ops[1].filter((o) => o.op !== 'gadget');
  rebuildBoard();
  renderHeader();
  renderPlanHud();
  draw();
  checkpoint();
  const c = carried();
  hint(
    S.warmup ? 'The bedroom is boarded. Select Lantern and tap its glowing outline.' : c.length > 0
      ? 'Upstairs. Carried gadgets are free to place. Ghosts come up the stairs too.'
      : 'Upstairs. Ghosts come up the stairs too.',
    'info',
    5000
  );
};

// ---------- night ----------

const lockIn = async () => {
  const m = mansion();
  if (!m) return;
  if (S.phase !== 'plan' || S.starting || !S.board?.gadgets.size) return;
  if (S.floor === 0 && !S.practice) {
    S.starting = true;
    hud.inert = true;
    S.attemptId ||= crypto.randomUUID();
    S.previousBest = S.init?.best ?? null;
    checkpoint('starting');
    const button = document.getElementById('lock') as HTMLButtonElement | null;
    if (button) { button.disabled = true; button.textContent = 'Opening the house…'; }
    const res = await api.start(m.dateKey, S.attemptId, S.ops[0]).catch(() => null);
    S.starting = false;
    hud.inert = false;
    renderPlanHud();
    if (!res) {
      hint('Could not reach the server. Try again.', 'error');
      return;
    }
    if (!res.ok) {
      clearCheckpoint();
      S.attemptId = '';
      hint(res.message, 'error');
      return;
    }
    S.attemptsStarted = res.attemptsStarted;
    // The server keeps the build this try first started with (e.g. after a reload).
    if (JSON.stringify(res.ops) !== JSON.stringify(S.ops[0])) {
      S.ops[0] = res.ops;
      rebuildBoard();
      hint('This try already started with a different setup, so that one is used.', 'info', 4000);
    }
  } else if (S.floor === 1 && !S.practice) {
    S.starting = true;
    hud.inert = true;
    const button = document.getElementById('lock') as HTMLButtonElement | null;
    if (button) { button.disabled = true; button.textContent = 'Climbing the stairs…'; }
    const res = await api.upstairs(m.dateKey, S.attemptId, grabCells(), S.ops[1]).catch(() => null);
    S.starting = false;
    hud.inert = false;
    renderPlanHud();
    if (!res) {
      hint('Could not reach the server. Try again.', 'error');
      return;
    }
    if (!res.ok) {
      hint(res.message, 'error');
      return;
    }
    const sameGrab = JSON.stringify(res.grab) === JSON.stringify(grabCells());
    if (!sameGrab || JSON.stringify(res.ops) !== JSON.stringify(S.ops[1])) {
      S.grab = res.grab.map((g) => idx(g.x, g.y));
      S.ops[1] = res.ops;
      rebuildBoard();
      hint('Wave 2 already started with a different setup, so that one is used.', 'info', 4000);
    }
  }
  startMusic();
  advanceTutorial(2);
  hideHint();
  if (S.floor === 0) S.board1 = S.board;
  startNight(S.floor);
  renderHeader();
  if (!api.prefs.get('shutin.nighthint')) {
    api.prefs.set('shutin.nighthint', '1');
    hint('Tap the flashlight, then a tile, to freeze ghosts once. Tap a plank to repair it.', 'info', 6000);
  }
};

const startNight = (floor: Floor) => {
  const m = mansion();
  if (!m) return;
  const r = m.floors[floor];
  S.floor = floor;
  S.sim = createSim(r, S.ops[floor]);
  S.phase = 'night';
  S.effects = [];
  S.flashArmed = false;
  S.selected = null;
  S.acc = 0;
  S.last = performance.now();
  S.ending = false;
  if (!S.replaying) S.actions[floor] = [];
  checkpoint();
  resetFloorCaches();
  renderNightHud();
  requestAnimationFrame(loop);
};

const ghostsLeft = (s: Sim) => s.ghosts.filter((g) => g.alive).length + (s.room.waves.length - s.spawnIdx);

const renderNightHud = () => {
  const s = S.sim;
  if (!s) return;
  const flashLabel = s.flashUsed ? 'Flashlight used' : S.flashArmed ? 'Flashlight ready, tap a tile' : 'Flashlight';
  hud.innerHTML = `
    <div class="night-row">
      <div class="night-clock"><span class="clock" id="clock">0:00.0</span><span class="small" id="left"></span></div>
      <button class="btn night-icon" id="speed" aria-label="Speed ${S.speed}×, tap to change" title="Speed">${S.speed}×</button>
      ${
        S.replaying
          ? `<button class="btn" id="skip">Skip</button>`
          : `<button class="btn night-icon" id="flash" aria-label="${flashLabel}" title="${flashLabel}" aria-pressed="${S.flashArmed}" ${s.flashUsed ? 'disabled' : ''}>${planIcon('flash')}</button>
             <span class="night-icon spare" role="img" aria-label="${s.repairsLeft} spare plank${s.repairsLeft === 1 ? '' : 's'}" title="Spare planks">${itemIcon('plank')}<small aria-hidden="true">${s.repairsLeft}</small></span>`
      }
    </div>`;
  document.getElementById('skip')?.addEventListener('click', () => endReplay());
  $('speed').addEventListener('click', () => {
    S.speed = S.speed === 1 ? 2 : S.speed === 2 ? 4 : 1;
    renderNightHud();
    $('speed').focus({ preventScroll: true });
  });
  document.getElementById('flash')?.addEventListener('click', () => {
    if (!S.sim || S.sim.flashUsed) return;
    S.flashArmed = !S.flashArmed;
    if (S.flashArmed) hint('Tap a tile to freeze the ghosts near it.', 'info', 2400);
    else hideHint();
    renderNightHud();
    $('flash').focus({ preventScroll: true });
  });
  updateNightStats();
};

/** Clock shows the whole night so far: wave 1's time plus the current wave. */
const updateNightStats = () => {
  const s = S.sim;
  if (!s) return;
  const clock = document.getElementById('clock');
  const left = document.getElementById('left');
  const before = S.floor === 1 && S.sim1 ? S.sim1.endTick : 0;
  const ticks = before + (s.status === 'running' ? s.tick : s.endTick);
  if (clock) clock.textContent = formatTime(ticks * MS_PER_TICK, true);
  if (left) left.textContent = `${S.replaying ? 'Replay · ' : ''}${floorName(S.floor)} · ${ghostsLeft(s)} left · +${formatSeconds(penaltyForNight())}`;
};

const penaltyForNight = (): number => {
  const m = mansion();
  if (!m || !S.board1) return 0;
  if (S.floor === 0) return nightPenalty(m, S.board1, [], null);
  const up = S.sim?.room.floor === 2 ? applyPlan(m.floors[1], S.ops[1]).board : null;
  return nightPenalty(m, S.board1, carried(), up);
};

const onNightTap = (x: number, y: number) => {
  const s = S.sim;
  if (!s || s.status !== 'running' || S.replaying) return;
  const acts = S.actions[S.floor];
  if (S.flashArmed && !s.flashUsed) {
    acts.push({ tick: s.tick, op: 'flash', x, y });
    S.flashArmed = false;
    return;
  }
  const hp = s.board.planks.get(idx(x, y));
  if (hp !== undefined) {
    if (s.repairsLeft <= 0) hint('No spare planks. Keep some unplaced next time.', 'error', 2000);
    else if (hp >= 200) hint('That plank is already at full strength.', 'info', 1600);
    else acts.push({ tick: s.tick, op: 'repair', x, y });
  }
};

const handleEvents = (s: Sim, now: number) => {
  let hudDirty = false;
  for (const e of s.events) {
    switch (e.t) {
      case 'shot': {
        const g = s.ghosts.find((q) => q.id === e.to);
        const from = centerOf(e.from);
        if (g) S.effects.push({ kind: 'beam', fx: from.x, fy: from.y, tx: g.x, ty: g.y, born: now });
        play('beam');
        break;
      }
      case 'chime': {
        const at = centerOf(e.cell);
        S.effects.push({ kind: 'ring', x: at.x, y: at.y, r: GADGETS.bell.range, born: now, color: '#f2cf72' });
        play('chime');
        break;
      }
      case 'rest':
        S.effects.push({ kind: 'rest', x: e.x, y: e.y, born: now, ghost: e.kind });
        play('rest');
        break;
      case 'break': {
        const at = centerOf(e.cell);
        S.effects.push({ kind: 'splinter', x: at.x, y: at.y, born: now });
        play('splinter');
        break;
      }
      case 'breakPiece':
        play('splinter');
        break;
      case 'flash':
        S.effects.push({ kind: 'flash', x: e.x, y: e.y, born: now });
        play('flash');
        hudDirty = true;
        break;
      case 'repair':
        S.effects.push({ kind: 'repair', x: e.cell % 10, y: Math.floor(e.cell / 10), born: now });
        play('repair');
        hudDirty = true;
        break;
      case 'wail':
        S.effects.push({ kind: 'wail', x: e.x, y: e.y, born: now });
        play('wail');
        break;
      case 'split':
        play('split');
        break;
      case 'spawn':
      case 'reach':
        break;
    }
  }
  if (hudDirty) renderNightHud();
};

const loop = (now: number) => {
  const s = S.sim;
  if (!s || S.phase !== 'night') return;
  const dt = Math.min(250, now - S.last);
  S.last = now;
  if (s.status === 'running') {
    S.acc += dt * S.speed;
    const acts = S.actions[S.floor];
    const before = Math.floor(s.tick / 20);
    while (S.acc >= MS_PER_TICK && s.status === 'running') {
      stepSim(s, acts.filter((a) => a.tick === s.tick));
      handleEvents(s, now);
      S.acc -= MS_PER_TICK;
    }
    if (Math.floor(s.tick / 20) !== before) checkpoint();
    updateNightStats();
  }
  S.effects = S.effects.filter((e) => now - e.born < EFFECT_LIFE[e.kind]);
  draw(s.status === 'running' ? S.acc / MS_PER_TICK : 1);
  if (s.status !== 'running' && !S.ending) {
    S.ending = true;
    const firstWaveCleared = s.status === 'clear' && S.floor === 0;
    play(s.status === 'clear' ? 'win' : 'lose');
    banner.textContent = firstWaveCleared
      ? 'The parlour holds! Grab what you can.'
      : s.status === 'clear'
        ? 'Dawn breaks. You made it.'
        : S.floor === 0
          ? 'A ghost reached your armchair…'
          : 'A ghost reached your bed…';
    banner.classList.remove('hidden');
    window.setTimeout(() => {
      if (S.phase !== 'night' || S.sim !== s) return; // skipped or restarted meanwhile
      if (S.practiceFloor && !S.replaying) {
        showFloorPracticeResult(s);
      } else if (firstWaveCleared) {
        S.sim1 = s;
        if (S.replaying) {
          banner.classList.add('hidden');
          startNight(1);
        } else {
          enterGrab();
        }
      } else if (S.replaying) {
        endReplay();
      } else {
        void finishNight();
      }
    }, 1500);
  }
  requestAnimationFrame(loop);
};

// ---------- grabbing items between the waves ----------

const enterGrab = (keep = false) => {
  const m = mansion();
  if (!m || !S.sim1) return;
  S.phase = 'grab';
  S.floor = 0;
  S.board = S.sim1.board;
  if (!keep) S.grab = [];
  banner.classList.add('hidden');
  resetFloorCaches();
  renderGrabHud();
  checkpoint();
  draw();
  hint(`Tap up to ${m.carry} gadgets to carry upstairs.`, 'info', 0);
};

const renderGrabHud = () => {
  const m = mansion();
  if (!m || !S.board1) return;
  const kinds = carried();
  const bagLeft = bagLeftAfter(m, S.board1);
  const carryText = kinds.length ? kinds.map((k) => GADGETS[k].name).join(', ') : 'nothing';
  hud.innerHTML = `
    <div class="actions planning-actions">
      <button class="btn" id="peek" aria-label="Ghost Register" title="Ghost Register">${planIcon('book')}</button>
      <span class="room-name grab-status" aria-label="Carrying ${carryText}, ${kinds.length} of ${m.carry}. ${bagLeft} left in your bag.">
        <span>Carry <b>${kinds.length}/${m.carry}</b> · Bag ${bagLeft}</span></span>
      <button class="btn primary" id="upstairs" ${!bagLeft && !kinds.length ? 'disabled' : ''}>${!bagLeft && !kinds.length ? 'Grab a gadget' : 'Head upstairs'}</button>
    </div>`;
  $('peek').onclick = showRegister;
  $('upstairs').addEventListener('click', () => {
    play('stairs');
    hideHint();
    enterUpstairsPlan();
  });
};

const onGrabTap = (x: number, y: number) => {
  const m = mansion();
  if (!m || !S.board1) return;
  const c = idx(x, y);
  if (!S.board1.gadgets.has(c)) {
    hint('Tap one of your gadgets to grab it.', 'info', 1800);
    return;
  }
  const i = S.grab.indexOf(c);
  if (i >= 0) {
    S.grab.splice(i, 1);
    play('remove');
  } else if (S.grab.length >= m.carry) {
    hint(`Your hands are full: you can carry ${m.carry}. Tap one you grabbed to put it back.`, 'error');
    play('error');
    return;
  } else {
    S.grab.push(c);
    play('grab');
  }
  renderGrabHud();
  checkpoint();
  draw();
};

// ---------- replay ----------

const fastForward = (sim: Sim, tick: number, acts: NightAction[]) => {
  while (sim.tick < tick && sim.status === 'running') stepSim(sim, acts.filter(a => a.tick === sim.tick));
};

let beforeReplay: { sim: Sim | null; first: Sim | null; floor: Floor; speed: number } | null = null;
const rememberReplayOrigin = () => { beforeReplay = { sim: S.sim, first: S.sim1, floor: S.floor, speed: S.speed }; };

const startBreach = () => {
  const lost = S.sim;
  if (!lost || lost.status !== 'fail') return;
  rememberReplayOrigin();
  S.breachOpening = lost.ghosts.find(g => g.id === lost.culprit)?.from ?? -1;
  S.replaying = true;
  S.speed = 1;
  overlay.classList.add('hidden');
  banner.classList.add('hidden');
  startNight(S.floor);
  if (S.sim) fastForward(S.sim, Math.max(0, lost.endTick - 5000 / MS_PER_TICK), S.actions[S.floor]);
};

function practiceFailedFloor() {
  if (!S.practice) dailyAttempts = S.attemptsStarted;
  S.practice = true;
  S.practiceFloor = true;
  S.lastSubmit = null;
  S.attemptId = '';
  S.actions[S.floor] = [];
  overlay.classList.add('hidden');
  if (S.floor === 1) enterUpstairsPlan();
  else enterPlan();
  renderHeader();
  hint('Floor practice · unlimited tries', 'info');
}

function showFloorPracticeResult(sim: Sim) {
  S.phase = 'results';
  banner.classList.add('hidden');
  overlay.innerHTML = `<div class="card"><h2>${floorName(S.floor)} ${sim.status === 'clear' ? 'held' : 'fell'}</h2>
    <p>Floor practice · ${formatTime(sim.endTick * MS_PER_TICK, true)}</p>
    ${sim.status === 'fail' ? lossReason(sim) : ''}
    <button class="btn primary" id="drill-again">Practice this floor again</button>
    <button class="btn" id="drill-exit">Back to the daily house</button></div>`;
  overlay.classList.remove('hidden');
  $('drill-again').onclick = practiceFailedFloor;
  $('drill-exit').onclick = backToToday;
}

const startReplay = () => {
  if (!mansion()) return;
  rememberReplayOrigin();
  S.replaying = true;
  S.breachOpening = -1;
  S.speed = 2;
  overlay.classList.add('hidden');
  banner.classList.add('hidden');
  startNight(0);
};

const endReplay = () => {
  if (!S.replaying) return;
  S.replaying = false;
  S.breachOpening = -1;
  if (beforeReplay) {
    S.sim = beforeReplay.sim;
    S.sim1 = beforeReplay.first;
    S.floor = beforeReplay.floor;
    S.speed = beforeReplay.speed;
    beforeReplay = null;
  }
  S.phase = 'results';
  draw();
  banner.classList.add('hidden');
  renderResults(S.lastSubmit, S.lastResult);
};

// ---------- results ----------

const currentPlan = (): NightPlan => ({
  ops: [S.ops[0], S.ops[1]],
  grab: grabCells(),
  actions: [S.actions[0], S.actions[1]],
});

const finishNight = async () => {
  const init = S.init;
  const m = mansion();
  if (!init || !m) return;
  const plan = currentPlan();
  const reachedUpstairs = S.floor === 1;
  if (!reachedUpstairs) {
    plan.ops[1] = [];
    plan.actions[1] = [];
    plan.grab = [];
  }
  const local = runNight(m, plan);
  if (S.saving) return;
  S.saving = true;
  checkpoint('submit');
  const res: SubmitResponse | null = S.practice ? null : await api.submit(init, plan, S.attemptId).catch(() => null);
  S.saving = false;
  if (res && res.ok) {
    clearCheckpoint();
    init.best = res.best;
    init.players = res.players;
    init.streak = res.streak;
    S.attemptsStarted = Math.max(S.attemptsStarted, res.attemptsStarted);
  }
  S.lastSubmit = res;
  S.lastResult = 'error' in local ? null : local;
  S.phase = 'results';
  banner.classList.add('hidden');
  renderHeader();
  renderResults(res, S.lastResult);
};

const histHtml = (title: string, counts: number[], mine: number | null, step: number) => {
  const max = Math.max(1, ...counts);
  const bars = counts
    .map((n, i) => `<div class="bar ${i === mine ? 'mine' : ''}" style="height:${Math.max(3, (n / max) * 100)}%" title="${n}"></div>`)
    .join('');
  return `<div class="hist"><h3>${title}</h3><div class="bars">${bars}</div>
    <div class="axis"><span>0 s</span><span>${(step * counts.length) / 1000} s+</span></div></div>`;
};

const renderResults = (res: SubmitResponse | null, localResult: NightResult | null) => {
  const init = S.init;
  const m = mansion();
  const result = res && res.ok ? res.result : localResult;
  if (!init || !m || !result) return;
  const left = init.maxAttempts - S.attemptsStarted;
  const clear = result.status === 'clear';
  const badges: string[] = [];
  if (clear && !result.usedFlash) badges.push('No flashlight');
  if (clear && result.repairs === 0) badges.push('No repairs');
  if (clear && m.par !== null && result.lockMs !== null && result.lockMs <= m.par) badges.push('Beat par');
  if (clear && result.gadgets <= 2) badges.push('Light packer');
  const rankLine = S.practice
    ? init === dailyInit && isGuest(init)
      ? `<p class="small">Not ranked because you’re not logged in. Log in to Reddit to get a rank, a streak and flair.</p>`
      : `<p class="small">Practice run on ${prettyDate(m.dateKey)} · not ranked</p>`
    : res && res.ok && res.rank !== null
      ? `<div class="rank"><span>Rank <b>#${res.rank}</b> of ${res.players}</span><span>Streak <b>${res.streak}</b></span></div>`
      : res && res.ok
        ? `<div class="rank"><span>${res.players} ranked tonight</span><span>Streak <b>${res.streak}</b></span></div>`
        : `<p class="small">Couldn’t save this run. Check your connection.</p>`;
  const prev = S.previousBest;
  const delta = (value: number, baseline: number) => value === baseline ? 'unchanged' : formatSeconds(Math.abs(value - baseline)) + (value < baseline ? ' less' : ' more');
  const comparison = !S.practice && clear && prev
    ? result.penaltyMs === prev.penaltyMs && result.clearMs === prev.clearMs ? 'Same as your previous best.' : `Against your previous best: ${delta(result.penaltyMs, prev.penaltyMs)} gadget time, ${delta(result.clearMs, prev.clearMs)} clearing time.`
    : clear && !S.practice ? 'Fewer gadgets or a quicker night will lower your time.' : '';
  const pending = !S.practice && !res?.ok;
  const best = res && res.ok ? res.best : init.best;
  const hist = res && res.ok ? res.hist : null;
  const lostSim = S.sim && S.sim.status === 'fail' ? S.sim : null;
  overlay.innerHTML = `
    <div class="card" role="dialog" aria-label="Results">
      <h2>${clear ? 'You survived the night' : result.floor === 1 ? 'The parlour fell' : 'They got upstairs'}</h2>
      ${
        clear && result.lockMs !== null
          ? `<div class="big-time">${formatTime(result.lockMs, true)}</div>`
          : `<div class="breakdown">Wave ${result.floor} of 2 · lasted ${formatTime(result.clearMs, true)} · ${result.rested} of ${result.totalGhosts} ghosts laid to rest</div>${lostSim ? lossReason(lostSim) : ''}`
      }
      ${rankLine}
      ${comparison ? `<p class="small">${comparison}</p>` : ''}
      <div class="actions">
        ${
          pending ? `<button class="btn primary" id="retry-save">Retry saving this run</button>` : S.practice
            ? `<button class="btn primary" id="again">Try again</button>
               <button class="btn" id="practice-more">Practice another night</button>
               <button class="btn" id="today">Back to tonight’s house</button>`
            : `${left > 0 ? `<button class="btn primary" id="again">Try again · ${left} left</button>` : `<p class="small">That was your last try. A new house opens at midnight UTC.</p>`}
        ${res?.ok && !api.isLocal() ? `<button class="btn" id="share">Post my result as a comment</button><p class="small">Posts a comment from your account with your time only.</p>` : ''}
        ${left <= 0 ? `<button class="btn primary" id="practice-more">Practice past nights</button>` : ''}`
        }
        ${!clear && !pending ? `<button class="btn" id="breach">Watch the breach</button><button class="btn" id="floor-practice">Practice this floor</button>` : ''}
        <button class="btn" id="replay">Watch replay</button>
        <button class="btn" id="results-board">Leaderboard</button>
      </div>
      <details class="result-details">
        <summary>Details</summary>
        ${clear && result.lockMs !== null ? `<div class="breakdown">${formatTime(result.clearMs, true)} for both waves + ${formatSeconds(result.penaltyMs)} gadgets<br>${result.gadgets} gadget${result.gadgets === 1 ? '' : 's'} out of your bag</div>` : ''}
        ${badges.length ? `<div class="badges">${badges.map((b) => `<span class="badge">${b}</span>`).join('')}</div>` : ''}
        ${best ? `<p class="small">Your best tonight: ${formatTime(best.lockMs, true)}${m.par !== null ? ` · Par ${formatTime(m.par, true)}` : ''}</p>` : ''}
        ${
          hist && (res && res.ok ? res.players : 0) >= 5
            ? `<div class="hists">${histHtml('Gadget time', hist.penalty, hist.minePenalty, hist.penaltyStep)}${histHtml('Clear time', hist.clear, hist.mineClear, hist.clearStep)}</div>`
            : ''
        }
      ${init.yesterday ? `<div class="yesterday"><figure><canvas id="yday"></canvas><figcaption>Parlour</figcaption></figure><figure><canvas id="yday-up"></canvas><figcaption>Bedroom</figcaption></figure><p><b>Yesterday’s best house</b><br>u/${init.yesterday.username} · ${formatTime(init.yesterday.lockMs, true)}</p></div>` : ''}
      </details>
    </div>`;
  overlay.classList.remove('hidden');
  document.getElementById('breach')?.addEventListener('click', startBreach);
  document.getElementById('floor-practice')?.addEventListener('click', practiceFailedFloor);
  document.getElementById('retry-save')?.addEventListener('click', e => {
    (e.currentTarget as HTMLButtonElement).disabled = true;
    void finishNight();
  });
  document.getElementById('again')?.addEventListener('click', () => enterPlan());
  document.getElementById('practice-more')?.addEventListener('click', showPractice);
  document.getElementById('today')?.addEventListener('click', backToToday);
  document.getElementById('replay')?.addEventListener('click', startReplay);
  document.getElementById('results-board')?.addEventListener('click', () => void showBoard('night'));
  const shareBtn = document.getElementById('share');
  shareBtn?.addEventListener('click', async () => {
    shareBtn.setAttribute('disabled', '');
    const r = await api.share(m.dateKey, S.attemptId).catch(() => ({ ok: false, message: 'Could not post.' }));
    if (!r.ok) shareBtn.removeAttribute('disabled');
    shareBtn.textContent = r.ok ? 'Posted ✓' : r.message;
  });
  const details = overlay.querySelector<HTMLDetailsElement>('.result-details');
  if (details && details.children.length === 1) details.remove();
  const yday = document.getElementById('yday');
  if (details && init.yesterday && yday instanceof HTMLCanvasElement) {
    const y = init.yesterday;
    const ground = y.mansion.floors[0];
    const up = $('yday-up') as HTMLCanvasElement;
    // Closed details have no size, so draw yesterday's house when they open.
    details.addEventListener('toggle', () => {
      if (!details.open) return;
      drawStatic(up, y.mansion.floors[1], applyPlan(y.mansion.floors[1], y.plan.ops[1]).board);
      drawStatic(yday, ground, applyPlan(ground, y.plan.ops[0]).board);
    });
  }
};

// ---------- help ----------

const showHelp = () => {
  const m = mansion();
  if (!m || S.starting || S.saving || (S.phase === 'night' && !S.replaying)) return;
  const mod = MODIFIERS[m.modifier];
  const row = (ico: string, title: string, text: string) =>
    `<div class="legend-row"><canvas data-ico="${ico}"></canvas><div><b>${title}</b>${text}</div></div>`;
  const ghostRow = (k: GhostKind) => row(k, GHOSTS[k].name, GHOST_BLURBS[k]);
  overlay.innerHTML = `
    <div class="card" role="dialog" aria-label="How to play">
      <h2>How to survive</h2>
      <p><b>Two waves.</b> Hold the parlour downstairs first. If you make it, grab up to ${m.carry} of your gadgets and head up to the bedroom for the second wave. Ghosts come up the stairs too.</p>
      <p><b>Your bag</b> holds ${m.gadgetLimit} gadgets for the whole night. Carried gadgets cost no extra time upstairs.</p>
      <p><b>Lockdown Time</b> = time for both waves + time for each gadget. Lower is better.</p>
      <div class="legend">
        ${row('plank', 'Plank', 'Board up an opening, a tile, or the stairs. Ghosts must break through.')}
        ${row('lantern', `Lantern · +${gadgetPenalty('lantern', m.modifier) / 1000} s`, GADGETS.lantern.blurb + '.')}
        ${row('bell', `Bell · +${gadgetPenalty('bell', m.modifier) / 1000} s`, GADGETS.bell.blurb + '.')}
        ${row('salt', `Salt Bowl · +${gadgetPenalty('salt', m.modifier) / 1000} s`, GADGETS.salt.blurb + '.')}
        ${ghostRow('wisp')}
        ${ghostRow('poltergeist')}
        ${ghostRow('shade')}
        ${ghostRow('banshee')}
        ${ghostRow('twin')}
      </div>
      <p><b>${S.practice ? 'This night' : 'Tonight'}: ${mod.name}.</b> ${mod.blurb}</p>
      <p>Music: <button class="link" id="music-toggle">${isMusicOn() ? 'on' : 'off'}</button> · Want more? <button class="link" id="help-practice">Practice past nights</button>.</p>
      <button class="btn primary" id="close-help">Got it</button>
    </div>`;
  document.getElementById('help-practice')?.addEventListener('click', showPractice);
  document.getElementById('music-toggle')?.addEventListener('click', (e) => {
    setMusicOn(!isMusicOn());
    api.prefs.set('shutin.music', isMusicOn() ? '1' : '0');
    if (e.currentTarget instanceof HTMLElement) e.currentTarget.textContent = isMusicOn() ? 'on' : 'off';
  });
  overlay.classList.remove('hidden');
  paintIcons(overlay);
  $('close-help').addEventListener('click', () => {
    overlay.classList.add('hidden');
    if (S.phase === 'results' && S.practiceFloor && S.sim) showFloorPracticeResult(S.sim);
    else if (S.phase === 'results') renderResults(S.lastSubmit, S.lastResult);
  });
};

$('help').addEventListener('click', () => { options.hidePopover(); showHelp(); });

// ---------- practice ----------

let dailyInit: InitResponse | null = null;
let dailyAttempts = 0;

function showPractice() {
  if (!S.practice && S.attemptId && (S.phase !== 'results' || !S.lastSubmit?.ok)) { hint('Finish and save this try before starting practice.'); return; }
  const daily = dailyInit;
  if (!daily) return;
  const today = daily.mansion.dateKey;
  const rows = Array.from({ length: 7 }, (_, i) => shiftKey(today, -(i + 1)))
    .map((key) => {
      const mod = MODIFIERS[modifierFor(key)];
      const no = puzzleNumber(key);
      return `<button class="btn practice-row" data-key="${key}">
        <span>${no >= 1 ? `#${no} · ` : ''}${shortDate(key)}</span><span class="muted">${mod.name}</span></button>`;
    })
    .join('');
  overlay.innerHTML = `
    <div class="card" role="dialog" aria-label="Practice past nights">
      <h2>Practice past nights</h2>
      <p class="small">Replay any of the last seven houses as often as you like. Practice runs don’t use your tries and aren’t ranked.</p>
      <div class="practice-list">${rows}</div>
      <button class="btn" id="practice-close">${S.practice ? 'Back to tonight’s house' : 'Close'}</button>
    </div>`;
  overlay.classList.remove('hidden');
  overlay.querySelectorAll<HTMLButtonElement>('[data-key]').forEach((b) =>
    b.addEventListener('click', () => {
      const key = b.dataset.key;
      if (key) startPractice(key);
    })
  );
  $('practice-close').addEventListener('click', () => {
    if (S.practice) backToToday();
    else if (S.phase === 'results') renderResults(S.lastSubmit, S.lastResult);
    else overlay.classList.add('hidden');
  });
}

function showWelcome() {
  const daily = dailyInit;
  if (!daily) return;
  const today = daily.mansion.dateKey;
  const warmup = Array.from({ length: 7 }, (_, i) => shiftKey(today, -(i + 1))).find((k) => modifierFor(k) === 'quiet');
  const row = (ico: string, text: string) => `<div class="legend-row"><canvas data-ico="${ico}"></canvas><div>${text}</div></div>`;
  overlay.innerHTML = `
    <div class="card welcome" role="dialog" aria-label="Welcome">
      <h2>Shut-In</h2>
      <div class="legend">
        ${row('wisp', 'Tonight, ghosts come for you in an old two-storey house.')}
        ${row('plank', 'Board up the parlour and survive the first wave from your armchair.')}
        ${row('lantern', `Then grab up to ${daily.mansion.carry} gadgets and hold the bedroom upstairs. Get both floors through the night.`)}
      </div>
      ${warmup ? `<button class="btn primary" id="w-warm">Warm up on an easy night</button>` : ''}
      <button class="btn" id="w-play">Play tonight’s house</button>
      <p class="small">Warm-ups are unranked and don’t use your ${daily.maxAttempts} tries.</p>
    </div>`;
  overlay.classList.remove('hidden');
  paintIcons(overlay);
  const done = () => api.prefs.set('shutin.welcomed', '1');
  $('w-play').addEventListener('click', () => {
    done();
    startMusic();
    overlay.classList.add('hidden');
  });
  document.getElementById('w-warm')?.addEventListener('click', () => {
    done();
    startMusic();
    if (warmup) startPractice(warmup, true);
  });
}

function startPractice(dateKey: string, warmup = false) {
  const daily = dailyInit;
  if (!daily) return;
  hint('Setting up the house…', 'info', 0);
  window.setTimeout(() => {
    const m = warmup ? buildWarmup(dateKey) : buildDailyMansion(dateKey);
    S.warmup = warmup;
    if (!S.practice) dailyAttempts = S.attemptsStarted;
    S.practiceFloor = false;
    S.practice = true;
    S.init = { ...daily, mansion: m, attemptsStarted: 0, maxAttempts: 99, best: null, yesterday: null };
    S.attemptsStarted = 0;
    S.ops = [[], []];
    S.board1 = null;
    if (warmup) S.ops[0] = [{ op: 'gadget', kind: 'lantern', x: 5, y: 2 }];
    enterPlan();
    if (warmup) {
      S.tool = 'shove';
      S.selected = 1;
      renderPlanHud();
      draw();
      hint('Shove the wardrobe right, in front of the door. The Lantern can reach ghosts held there.', 'info', 0);
      return;
    }
    hint(`Practice: ${prettyDate(dateKey)}. Not ranked.`, 'info', 2400);
  }, 30);
}

function backToToday() {
  if (!dailyInit) return;
  S.practiceFloor = false;
  S.warmup = false;
  S.practice = unrankedDaily(dailyInit);
  S.init = dailyInit;
  S.attemptsStarted = dailyAttempts;
  S.previousBest = null;
  S.ops = [[], []];
  S.board1 = null;
  enterPlan();
}

function resetFloorCaches() {
  options.hidePopover();
  selection = null;
  renderInspector();
  S.selected = null;
  S.hover = null;
  S.inspect = false;
  S.routeKind = 'wisp';
  S.routeOpening = -1;
  badgeCache = null;
  routeCache = null;
}

// ---------- sound controls ----------

const SPEAKER_ON =
  '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>';
const SPEAKER_OFF =
  '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9l6 6M22 9l-6 6" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/></svg>';

const renderMute = () => {
  const btn = $('mute');
  btn.innerHTML = (isMuted() ? SPEAKER_OFF : SPEAKER_ON) + (isMuted() ? 'Sound off' : 'Sound on');
  btn.setAttribute('aria-label', isMuted() ? 'Turn sound on' : 'Turn sound off');
  btn.setAttribute('aria-pressed', String(isMuted()));
};

setMuted(api.prefs.get('shutin.muted') === '1');
setMusicOn(api.prefs.get('shutin.music') !== '0');
renderMute();
$('mute').addEventListener('click', () => {
  setMuted(!isMuted());
  api.prefs.set('shutin.muted', isMuted() ? '1' : '0');
  renderMute();
  if (!isMuted()) startMusic();
  play('place');
});

// Music starts on the first tap anywhere (browsers block audio before that).
window.addEventListener('pointerdown', () => startMusic(), { once: true });

// ---------- drawing ----------

function draw(alpha = 1) {
  const m = mansion();
  const l = S.layout;
  if (!m || !l || !ctx2d) return;
  const r = m.floors[S.floor];
  const now = performance.now();
  const board = S.phase === 'night' || S.phase === 'results' ? (S.sim?.board ?? S.board) : S.board;
  if (!board) return;
  drawScene(ctx2d, l, {
    room: r,
    board,
    ghosts: S.sim && (S.phase === 'night' || S.phase === 'results') ? S.sim.ghosts : undefined,
    gadgetSlots: S.sim && S.phase === 'night' ? S.sim.gadgets : undefined,
    alpha,
    effects: S.effects,
    now,
    showRanges: S.phase === 'plan' && S.ranges,
    inspectedCell: selection?.type === 'tile' ? idx(selection.x, selection.y) : -1,
    selectedPiece: S.selected,
    arrows: S.phase === 'plan' && S.tool === 'shove' ? shoveArrows() : [],
    darkness: S.phase === 'plan' || S.phase === 'grab' ? 0.18 : 0.42,
    routes: S.phase === 'plan' && S.showRoutes ? routesFor(board) : undefined,
    waveBadges: S.phase === 'plan' && S.arrivals ? waveBadges() : undefined,
    incoming: S.phase === 'night' && S.sim ? (S.breachOpening >= 0 ? [S.breachOpening] : incoming(S.sim)) : undefined,
    danger: S.phase === 'night' && S.sim ? danger(S.sim) : 0,
    marks: S.phase === 'grab' ? grabMarks(board) : undefined,
    ...(S.phase === 'plan' && S.inspect && selection?.type === 'tile'
      ? { highlight: { x: selection.x, y: selection.y, ok: true } }
      : S.phase === 'plan' ? hoverPreview(board) : {}),
    ...(S.warmup && S.phase === 'plan' && S.floor === 1 && !board.gadgets.size && !S.hover
      ? { ghostGadget: { x: 7, y: 7, kind: 'lantern' as const } } : {}),
  });
}

const grabMarks = (board: Board): Mark[] =>
  [...board.gadgets.keys()].map((cell) => ({ cell, on: S.grab.includes(cell) }));

const hoverPreview = (
  board: Board
): { highlight: { x: number; y: number; ok: boolean } | null; ghostGadget: { x: number; y: number; kind: GadgetKind } | null } => {
  const r = room();
  const h = S.hover;
  if (!r || !h) return { highlight: null, ghostGadget: null };
  const { x, y } = h;
  const c = idx(x, y);
  const piece = pieceAt(board, x, y);
  let ok = false;
  let ghostGadget: { x: number; y: number; kind: GadgetKind } | null = null;
  switch (S.tool) {
    case 'plank':
      ok = applyOp(r, cloneBoard(board), { op: 'plank', x, y }) === null;
      break;
    case 'lantern':
    case 'bell':
    case 'salt': {
      const existing = board.gadgets.get(c);
      ok = existing !== undefined || applyOp(r, cloneBoard(board), { op: 'gadget', kind: S.tool, x, y }) === null;
      if (ok && existing !== S.tool) ghostGadget = { x, y, kind: S.tool };
      break;
    }
    case 'shove':
      ok = piece !== undefined || shoveArrows().some((a) => a.x === x && a.y === y);
      break;
    case 'break':
      ok = piece !== undefined;
      break;
    case 'clear':
      ok = board.planks.has(c) || board.gadgets.has(c);
      break;
  }
  const inside = (x >= 1 && x <= 8 && y >= 1 && y <= 10) || openingIndexAt(r, x, y) >= 0;
  return { highlight: inside ? { x, y, ok } : null, ghostGadget };
};

let routeCache: { board: Board; routes: number[][] } | null = null;
const routesFor = (board: Board): number[][] => {
  const r = room();
  if (!r) return [];
  if (routeCache?.board !== board) routeCache = { board, routes: previewRoutes(r, board, S.routeKind).map((path, i) => S.routeOpening < 0 || i === S.routeOpening ? path : []) };
  return routeCache.routes;
};

let badgeCache: WaveBadge[] | null = null;
const BADGE_ORDER: GhostKind[] = ['wisp', 'shade', 'banshee', 'twin', 'poltergeist', 'master'];
const waveBadges = (): WaveBadge[] => {
  const r = room();
  if (!r) return [];
  if (badgeCache) return badgeCache;
  badgeCache = r.openings.map((_, i) => {
    const counts = new Map<GhostKind, number>();
    for (const w of r.waves) if (w.opening === i) counts.set(w.kind, (counts.get(w.kind) ?? 0) + 1);
    return { opening: i, kinds: BADGE_ORDER.flatMap((kind) => (counts.get(kind) ? [{ kind, n: counts.get(kind) ?? 0 }] : [])) };
  });
  return badgeCache;
};

const danger = (s: Sim): number => {
  const bed = centerOf(idx(s.room.bed.x, s.room.bed.y));
  let nearest = Infinity;
  for (const g of s.ghosts) {
    if (!g.alive || g.cell < 0) continue;
    nearest = Math.min(nearest, Math.hypot(g.x - bed.x, g.y - bed.y) / UNIT);
  }
  return Math.max(0, Math.min(1, (2.5 - nearest) / 1.5));
};

const SIDE = (ox: number, oy: number) => (oy < 0 ? 'top' : oy > 0 ? 'bottom' : ox < 0 ? 'left' : 'right');

const TIPS: Record<GhostKind, string> = {
  wisp: 'Try covering its path with a Lantern or a Bell.',
  poltergeist: 'Poltergeists tear through barricades fast. A Salt Bowl halves that.',
  shade: 'Shades glide over furniture but can’t get past planks.',
  banshee: 'Her wail silences gadgets nearby. Spread your gadgets out, or hit her before she gets close.',
  twin: 'When the Twins fall they split in two. Keep a gadget covering where they go down.',
  wispling: 'Wisplings are fast but fragile. A Bell near the bed catches them.',
  master: 'The Master is tough. Overlap two gadgets on its path, and slow it with salt.',
};

const lossReason = (s: Sim): string => {
  const g = s.ghosts.find((q) => q.id === s.culprit);
  if (!g) return '';
  const op = s.room.openings[g.from];
  const where = !op ? '' : op.kind === 'stairs' ? ' up the stairs' : ` through the ${SIDE(op.ox, op.oy)} ${op.kind}`;
  return `<p class="reason">A ${GHOSTS[g.kind].name} got in${where}. ${TIPS[g.kind]}</p>`;
};

const incoming = (s: Sim): number[] => {
  const soon = new Set<number>();
  for (let i = s.spawnIdx; i < s.room.waves.length; i++) {
    const w = s.room.waves[i];
    if (!w || w.t > s.tick + 30) break;
    soon.add(w.opening);
  }
  return [...soon];
};

const idle = () => {
  if (S.phase === 'plan' || S.phase === 'grab') draw();
  window.setTimeout(() => requestAnimationFrame(idle), 80);
};

canvas.addEventListener('click', (ev) => {
  const l = S.layout;
  if (!l) return;
  const rect = canvas.getBoundingClientRect();
  const cell = cellFromPoint(l, ev.clientX - rect.left, ev.clientY - rect.top);
  if (!cell) return;
  if (S.phase === 'plan') onPlanTap(cell.x, cell.y);
  else if (S.phase === 'night') onNightTap(cell.x, cell.y);
  else if (S.phase === 'grab') onGrabTap(cell.x, cell.y);
});

canvas.addEventListener('pointermove', (ev) => {
  if (ev.pointerType !== 'mouse' || S.phase !== 'plan' || !S.layout) return;
  const rect = canvas.getBoundingClientRect();
  const cell = cellFromPoint(S.layout, ev.clientX - rect.left, ev.clientY - rect.top);
  if (cell?.x === S.hover?.x && cell?.y === S.hover?.y) return;
  S.hover = cell;
  canvas.style.cursor = cell ? 'pointer' : 'default';
  draw();
});

canvas.addEventListener('pointerleave', () => {
  if (!S.inspect) S.hover = null;
  draw();
});

// Checkpoint the input log. Rebuilding the sim from it also restores damage,
// inventory and ghost positions without persisting mutable simulation objects.
const draftKey = () => ['shutin.try', dailyInit?.scope ?? 'preview', dailyInit?.username ?? 'guest', dailyInit?.mansion.dateKey].join('.');
const tabAttempt = () => {
  try { return sessionStorage.getItem(draftKey()); } catch { return null; }
};
const clearCheckpoint = () => {
  if (!S.attemptId) return;
  api.prefs.remove(draftKey() + '.' + S.attemptId);
  if (api.prefs.get(draftKey()) === S.attemptId) api.prefs.remove(draftKey());
  try { sessionStorage.removeItem(draftKey()); } catch { /* Local pointer still works. */ }
};
let restoring = false;
function checkpoint(phase: string = S.phase) {
  if (restoring || !S.attemptId || S.practice || S.replaying || !dailyInit || phase === 'results') return;
  if (S.saving) phase = 'submit';
  if (S.starting || (phase === 'plan' && S.floor === 0)) phase = 'starting';
  if (tabAttempt() !== S.attemptId) {
    try { sessionStorage.setItem(draftKey(), S.attemptId); } catch { /* Fall back to latest draft. */ }
  }
  api.prefs.set(draftKey(), S.attemptId);
  api.prefs.set(draftKey() + '.' + S.attemptId, JSON.stringify({ id: S.attemptId, floor: S.floor, phase,
    tick: S.sim?.tick ?? 0, plan: currentPlan(), previousBest: S.previousBest }));
}

function restoreCheckpoint(): boolean {
  const id = tabAttempt() ?? api.prefs.get(draftKey());
  const raw = id ? api.prefs.get(draftKey() + '.' + id) : null;
  const m = mansion();
  if (!raw || !m) return false;
  restoring = true;
  try {
    const draft = JSON.parse(raw);
    const plan = toNightPlan(draft.plan);
    if (!plan || typeof draft.id !== 'string' || !['starting','plan','night','grab','submit'].includes(draft.phase) ||
      ![0,1].includes(draft.floor) || !Number.isInteger(draft.tick) || draft.tick < 0) return false;
    S.practice = false;
    S.attemptId = draft.id;
    S.previousBest = draft.previousBest ?? null;
    S.ops = plan.ops;
    S.actions = plan.actions;
    S.grab = plan.grab.map(g => idx(g.x, g.y));
    const ground = validateGround(m, plan.ops[0]);
    if (!ground.ok) return false;
    S.board1 = ground.board;
    S.floor = draft.floor;
    if (S.floor === 1 || draft.phase === 'grab') {
      S.sim1 = createSim(m.floors[0], plan.ops[0]);
      fastForward(S.sim1, Infinity, plan.actions[0]);
    }
    rebuildBoard();
    if (draft.phase === 'starting') {
      renderPlanHud();
      void lockIn();
    } else if (draft.phase === 'grab') enterGrab(true);
    else if (draft.phase === 'plan') enterUpstairsPlan();
    else if (draft.phase === 'submit') {
      S.sim = createSim(m.floors[S.floor], plan.ops[S.floor]);
      fastForward(S.sim, Infinity, plan.actions[S.floor]);
      S.phase = 'results';
      void finishNight();
    } else {
      const actions = [...plan.actions[S.floor]];
      startNight(S.floor);
      S.actions[S.floor] = actions;
      if (S.sim) fastForward(S.sim, draft.tick, actions);
    }
    renderHeader();
    return true;
  } catch {
    clearCheckpoint();
    return false;
  } finally {
    restoring = false;
  }
}
window.addEventListener('pagehide', () => checkpoint());
document.addEventListener('visibilitychange', () => { if (document.hidden) checkpoint(); });

// ---------- boot ----------

const boot = async () => {
  const init = await api.init().catch(() => null);
  if (!init) {
    overlay.innerHTML = `<div class="card" role="alert"><h2>Couldn’t load tonight’s house</h2>
      <p>Your tries are safe. Check your connection and try again.</p>
      <button class="btn primary" id="retry-room">Try again</button></div>`;
    overlay.classList.remove('hidden');
    const retry = $('retry-room') as HTMLButtonElement;
    retry.onclick = () => {
      retry.disabled = true;
      retry.textContent = 'Opening…';
      void boot();
    };
    return;
  }
  overlay.classList.add('hidden');
  loadAvatar();
  onAvatar(() => draw());
  S.init = init;
  dailyInit = init;
  S.practice = unrankedDaily(init);
  dailyAttempts = init.attemptsStarted;
  S.attemptsStarted = init.attemptsStarted;
  resize();
  enterPlan();
  idle();
  if (!restoreCheckpoint() && !api.prefs.get('shutin.welcomed') && !init.archive) showWelcome();
  else if (isGuest(init) && !init.archive) hint('You’re not logged in. You can play tonight’s house, but it won’t be ranked.', 'info', 5000);
  // Local preview only: a hook for automated testing. Never present on Reddit.
  if (init.local) {
    Object.assign(window, {
      shutinDebug: {
        S,
        tap: (x: number, y: number) => tapCell(x, y),
        lockIn,
        /** Loads the solver's build for both floors (testing only). */
        useSolver: () => {
          const m = mansion();
          const sol = m ? solveMansion(m) : null;
          if (!sol) return false;
          S.ops = [sol.ground.ops, sol.upstairs.ops];
          rebuildBoard();
          renderPlanHud();
          draw();
          return sol.carried;
        },
      },
    });
  }
};

const tapCell = (x: number, y: number) => {
  if (S.phase === 'plan') onPlanTap(x, y);
  else if (S.phase === 'night') onNightTap(x, y);
  else if (S.phase === 'grab') onGrabTap(x, y);
};

void boot();
