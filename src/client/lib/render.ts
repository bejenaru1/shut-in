import { COLS, PLANK_MAX_HP, ROWS, UNIT, gadgetRange } from '../../shared/game/config';
import type { Board, Piece } from '../../shared/game/board';
import { cellX, cellY } from '../../shared/game/grid';
import type { GadgetSlot, Ghost } from '../../shared/game/sim';
import type { FurnitureKind, GadgetKind, GhostKind, Room } from '../../shared/game/types';
import { avatar } from './avatar';
import { drawOutdoorLife, staticLayer } from './forest';

export const palette = {
  night: '#0b1020',
  wall: '#1a2035',
  wallLine: '#232b45',
  floorA: '#3a2c26',
  floorB: '#342722',
  floorLine: '#2a1f1b',
  door: '#6e4a2e',
  doorDark: '#4a301c',
  window: '#28406b',
  windowLight: '#7fa6e0',
  plank: '#a87b4f',
  plankDark: '#6b4a2c',
  nail: '#d9d2c3',
  bed: '#7d3b3b',
  bedQuilt: '#b9675a',
  pillow: '#efe6d6',
  candle: '#ffcf7a',
  hpBack: 'rgba(0,0,0,0.55)',
  hpGood: '#9fdf8f',
  hpBad: '#ff8f6b',
  select: '#ffd98a',
};

/** Honour the OS "reduce motion" setting: no bobbing, flicker or scrolling dashes. */
const reduceMotion = (() => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
})();

export type Layout = { size: number; ox: number; oy: number; w: number; h: number };

/** Margin (in tiles) around the house so ghosts waiting outside stay visible. */
const MARGIN = 0.8;

export const computeLayout = (w: number, h: number, margin = MARGIN): Layout => {
  const size = Math.floor(Math.min(w / (COLS + margin * 2), h / (ROWS + margin * 2)));
  return {
    size,
    ox: Math.floor((w - size * COLS) / 2),
    oy: Math.floor((h - size * ROWS) / 2),
    w,
    h,
  };
};

export const cellFromPoint = (l: Layout, px: number, py: number): { x: number; y: number } | null => {
  const x = Math.floor((px - l.ox) / l.size);
  const y = Math.floor((py - l.oy) / l.size);
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return null;
  return { x, y };
};

const rr = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
};

export type Effect =
  | { kind: 'beam'; fx: number; fy: number; tx: number; ty: number; born: number }
  | { kind: 'ring'; x: number; y: number; r: number; born: number; color: string }
  | { kind: 'rest'; x: number; y: number; born: number; ghost: GhostKind }
  | { kind: 'splinter'; x: number; y: number; born: number }
  | { kind: 'flash'; x: number; y: number; born: number }
  | { kind: 'repair'; x: number; y: number; born: number }
  | { kind: 'wail'; x: number; y: number; born: number };

export const EFFECT_LIFE: Record<Effect['kind'], number> = {
  beam: 160,
  ring: 420,
  rest: 900,
  splinter: 600,
  flash: 700,
  repair: 700,
  wail: 800,
};

/** Between waves: a gadget you can grab (on = grabbed). */
export type Mark = { cell: number; on: boolean };

export type Arrow = { x: number; y: number; dir: 'up' | 'down' | 'left' | 'right' };

export type DrawOptions = {
  room: Room;
  board: Board;
  ghosts?: readonly Ghost[] | undefined;
  /** 0..1 interpolation between the previous and current sim tick. */
  alpha?: number;
  effects?: readonly Effect[];
  now: number;
  showRanges?: boolean;
  inspectedCell?: number;
  selectedPiece?: number | null;
  arrows?: readonly Arrow[];
  highlight?: { x: number; y: number; ok: boolean } | null;
  darkness?: number;
  /** Planning preview: cells each opening's ghosts would walk through. */
  routes?: readonly number[][] | undefined;
  /** Planning preview: which ghosts come through each opening tonight. */
  waveBadges?: readonly WaveBadge[] | undefined;
  /** Night: openings with a ghost about to arrive. */
  incoming?: readonly number[] | undefined;
  /** Night: 0..1, how close the nearest ghost is to the bed (red edge glow). */
  danger?: number | undefined;
  /** Desktop hover: a see-through gadget with its range before placing. */
  ghostGadget?: { x: number; y: number; kind: GadgetKind } | null | undefined;
  /** Night: live gadget state (to show ones a Banshee has silenced). */
  gadgetSlots?: readonly GadgetSlot[] | undefined;
  /** Between waves: gadgets you can grab. */
  marks?: readonly Mark[] | undefined;
};

export type WaveBadge = { opening: number; kinds: Array<{ kind: GhostKind; n: number }> };

// ---------- pieces (3/4 view: top surface + visible front face + shadow) ----------

const hpBar = (c: CanvasRenderingContext2D, x: number, y: number, w: number, frac: number) => {
  const h = Math.max(3, w * 0.09);
  c.fillStyle = palette.hpBack;
  rr(c, x, y, w, h, h / 2);
  c.fill();
  c.fillStyle = frac > 0.5 ? palette.hpGood : palette.hpBad;
  rr(c, x, y, w * Math.max(0, Math.min(1, frac)), h, h / 2);
  c.fill();
};

/** The player in bed: their Reddit avatar on the pillow, tucked under a quilt. */
export const drawBed = (c: CanvasRenderingContext2D, px: number, py: number, s: number, now = 0) => {
  const x = px - s * 0.05;
  const y = py - s * 0.12;
  const w = s * 1.1;
  const h = s * 1.18;
  // shadow
  c.fillStyle = 'rgba(0,0,0,0.45)';
  rr(c, x + s * 0.1, y + s * 0.14, w, h, s * 0.12);
  c.fill();
  // frame and headboard
  c.fillStyle = '#3a2218';
  rr(c, x, y, w, h, s * 0.12);
  c.fill();
  c.fillStyle = '#56321f';
  rr(c, x, y, w, h * 0.2, s * 0.1);
  c.fill();
  c.fillStyle = '#2a170f';
  for (const bx of [x + s * 0.04, x + w - s * 0.14]) {
    rr(c, bx, y - s * 0.03, s * 0.1, h * 0.24, s * 0.04);
    c.fill();
  }
  // sheet
  const mx = x + s * 0.09;
  const my = y + h * 0.18;
  const mw = w - s * 0.18;
  const mh = h - h * 0.18 - s * 0.08;
  c.fillStyle = '#e9e1d0';
  rr(c, mx, my, mw, mh, s * 0.07);
  c.fill();
  // pillow
  c.fillStyle = '#f7f1e4';
  rr(c, mx + mw * 0.12, my + s * 0.03, mw * 0.76, mh * 0.3, s * 0.08);
  c.fill();
  c.strokeStyle = 'rgba(120,100,80,0.25)';
  c.lineWidth = 1;
  c.stroke();
  // sleeper
  const img = avatar();
  c.save();
  c.beginPath();
  c.rect(mx, my, mw, mh);
  c.clip();
  if (img) {
    const aw = mw * 0.92;
    const ratio = img.naturalHeight / Math.max(1, img.naturalWidth);
    const ah = aw * ratio;
    c.drawImage(img, mx + (mw - aw) / 2, my + mh * 0.02, aw, ah);
  } else {
    const hx = mx + mw / 2;
    const hy = my + mh * 0.3;
    const hr = mw * 0.2;
    c.fillStyle = '#f0c7a0';
    c.beginPath();
    c.arc(hx, hy, hr, 0, Math.PI * 2);
    c.fill();
    // nightcap
    c.fillStyle = '#3f6f6a';
    c.beginPath();
    c.moveTo(hx - hr * 1.05, hy - hr * 0.1);
    c.quadraticCurveTo(hx, hy - hr * 1.9, hx + hr * 1.6, hy - hr * 1.2);
    c.lineTo(hx + hr * 1.05, hy - hr * 0.1);
    c.closePath();
    c.fill();
    c.fillStyle = '#f3ead7';
    c.beginPath();
    c.arc(hx + hr * 1.6, hy - hr * 1.2, hr * 0.28, 0, Math.PI * 2);
    c.fill();
    // closed eyes
    c.strokeStyle = '#4a2a1a';
    c.lineWidth = Math.max(1, s * 0.02);
    c.beginPath();
    c.arc(hx - hr * 0.38, hy + hr * 0.1, hr * 0.18, 0.1, Math.PI - 0.1);
    c.moveTo(hx + hr * 0.56, hy + hr * 0.1);
    c.arc(hx + hr * 0.38, hy + hr * 0.1, hr * 0.18, 0.1, Math.PI - 0.1);
    c.stroke();
  }
  c.restore();
  // quilt (patchwork) with a folded cream edge
  const qy = my + mh * 0.48;
  const qh = mh * 0.52 + s * 0.04;
  c.fillStyle = '#7a2f3a';
  rr(c, mx - s * 0.03, qy, mw + s * 0.06, qh, s * 0.06);
  c.fill();
  c.save();
  c.beginPath();
  c.rect(mx - s * 0.03, qy, mw + s * 0.06, qh);
  c.clip();
  const patch = s * 0.2;
  const colors = ['#8c3a45', '#6b2833', '#9a5a3a', '#2f5a55'];
  for (let i = 0; i * patch < mw + s * 0.06; i++) {
    for (let j = 0; j * patch < qh; j++) {
      c.fillStyle = colors[(i * 3 + j * 2) % colors.length] ?? '#7a2f3a';
      c.globalAlpha = 0.55;
      c.fillRect(mx - s * 0.03 + i * patch + 1, qy + j * patch + 1, patch - 2, patch - 2);
    }
  }
  c.restore();
  c.fillStyle = '#efe6d4';
  rr(c, mx - s * 0.03, qy - s * 0.02, mw + s * 0.06, s * 0.09, s * 0.04);
  c.fill();
  // breathing: a soft rise of the quilt edge
  const breathe = reduceMotion ? 0 : (Math.sin(now / 900) + 1) * s * 0.01;
  c.fillStyle = 'rgba(255,255,255,0.08)';
  c.fillRect(mx, qy + s * 0.08, mw, breathe + 1);
};

/** Downstairs you sit in a wingback armchair, avatar and all, with a blanket on your lap. */
export const drawArmchair = (c: CanvasRenderingContext2D, px: number, py: number, s: number, now = 0) => {
  const x = px - s * 0.06;
  const y = py - s * 0.1;
  const w = s * 1.12;
  const h = s * 1.14;
  c.fillStyle = 'rgba(0,0,0,0.45)';
  rr(c, x + s * 0.12, y + s * 0.16, w, h, s * 0.18);
  c.fill();
  // wingback and arms
  c.fillStyle = '#2f5a55';
  rr(c, x, y, w, h, s * 0.2);
  c.fill();
  c.fillStyle = '#244a46';
  rr(c, x + s * 0.06, y + s * 0.04, w - s * 0.12, h * 0.36, s * 0.16);
  c.fill();
  // tufted buttons on the back
  c.fillStyle = 'rgba(255,255,255,0.18)';
  for (let i = 0; i < 3; i++) {
    c.beginPath();
    c.arc(x + w * (0.3 + i * 0.2), y + h * 0.18, s * 0.025, 0, Math.PI * 2);
    c.fill();
  }
  // seat
  const sx = x + s * 0.2;
  const sy = y + h * 0.34;
  const sw = w - s * 0.4;
  const sh = h * 0.58;
  c.fillStyle = '#3a6d67';
  rr(c, sx, sy, sw, sh, s * 0.1);
  c.fill();
  // the sitter
  const img = avatar();
  c.save();
  c.beginPath();
  c.rect(x, y - s * 0.1, w, h * 0.8);
  c.clip();
  if (img) {
    const aw = sw * 1.05;
    const ah = aw * (img.naturalHeight / Math.max(1, img.naturalWidth));
    c.drawImage(img, sx + (sw - aw) / 2, sy - sh * 0.38, aw, ah);
  } else {
    const hx = sx + sw / 2;
    const hy = sy + sh * 0.12;
    const hr = sw * 0.24;
    c.fillStyle = '#f0c7a0';
    c.beginPath();
    c.arc(hx, hy, hr, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#7a2f3a';
    c.beginPath();
    c.moveTo(hx - hr * 1.05, hy - hr * 0.1);
    c.quadraticCurveTo(hx, hy - hr * 1.9, hx + hr * 1.6, hy - hr * 1.1);
    c.lineTo(hx + hr * 1.05, hy - hr * 0.1);
    c.closePath();
    c.fill();
    c.fillStyle = '#4a2a1a';
    c.fillRect(hx - hr * 0.45, hy, hr * 0.18, hr * 0.18);
    c.fillRect(hx + hr * 0.27, hy, hr * 0.18, hr * 0.18);
  }
  c.restore();
  // arms over the sitter, then a blanket on the lap
  c.fillStyle = '#2f5a55';
  rr(c, x, y + h * 0.3, s * 0.22, h * 0.68, s * 0.1);
  c.fill();
  rr(c, x + w - s * 0.22, y + h * 0.3, s * 0.22, h * 0.68, s * 0.1);
  c.fill();
  c.fillStyle = '#9a5a3a';
  rr(c, sx - s * 0.02, sy + sh * 0.5, sw + s * 0.04, sh * 0.5, s * 0.06);
  c.fill();
  c.strokeStyle = 'rgba(255,230,190,0.35)';
  c.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    c.beginPath();
    c.moveTo(sx + (sw * i) / 4, sy + sh * 0.5);
    c.lineTo(sx + (sw * i) / 4, sy + sh);
    c.stroke();
  }
  // a steaming cup on the arm
  c.fillStyle = '#efe6d4';
  c.fillRect(x + w - s * 0.17, y + h * 0.42, s * 0.12, s * 0.12);
  if (!reduceMotion) {
    c.strokeStyle = 'rgba(255,255,255,0.3)';
    c.beginPath();
    const sway = Math.sin(now / 400) * s * 0.02;
    c.moveTo(x + w - s * 0.11, y + h * 0.4);
    c.quadraticCurveTo(x + w - s * 0.06 + sway, y + h * 0.33, x + w - s * 0.11, y + h * 0.26);
    c.stroke();
  }
};

type Look = { top: string; face: string; edge: string; tall: boolean };

const LOOKS: Record<FurnitureKind, Look> = {
  wardrobe: { top: '#5f3d27', face: '#4a2e1d', edge: '#7d5636', tall: true },
  bookcase: { top: '#553622', face: '#3b2416', edge: '#74502f', tall: true },
  dresser: { top: '#7a5132', face: '#5c3b24', edge: '#946a45', tall: false },
  chair: { top: '#6b4a34', face: '#4c3323', edge: '#87603f', tall: false },
  piano: { top: '#18151b', face: '#0e0c10', edge: '#3a3440', tall: false },
  table: { top: '#6a462c', face: '#4b301e', edge: '#8a6340', tall: false },
  trunk: { top: '#5a3f2a', face: '#3f2b1c', edge: '#78573b', tall: false },
};

export const drawPiece = (c: CanvasRenderingContext2D, px: number, py: number, s: number, p: Pick<Piece, 'kind' | 'w' | 'h'>) => {
  const look = LOOKS[p.kind];
  const ins = s * 0.07;
  const x = px + ins;
  const y = py + ins;
  const w = p.w * s - ins * 2;
  const h = p.h * s - ins * 2;
  const face = Math.min(h * (look.tall ? 0.42 : 0.26), s * (look.tall ? 0.5 : 0.22));
  const r = s * 0.08;
  // cast shadow, down-right
  c.fillStyle = 'rgba(0,0,0,0.42)';
  rr(c, x + s * (look.tall ? 0.2 : 0.1), y + s * (look.tall ? 0.24 : 0.12), w, h, r);
  c.fill();
  // body: front face first, top surface over it
  c.fillStyle = look.face;
  rr(c, x, y, w, h, r);
  c.fill();
  const th = h - face;
  c.fillStyle = look.top;
  rr(c, x, y, w, th, r);
  c.fill();
  // moonlit top edge
  c.strokeStyle = look.edge;
  c.lineWidth = Math.max(1, s * 0.035);
  c.beginPath();
  c.moveTo(x + r, y + 1);
  c.lineTo(x + w - r, y + 1);
  c.stroke();
  const fx = x;
  const fy = y + th;
  c.save();
  switch (p.kind) {
    case 'wardrobe': {
      // crown moulding on top, two doors on the face
      c.strokeStyle = 'rgba(0,0,0,0.35)';
      c.lineWidth = 1;
      c.strokeRect(x + s * 0.08, y + s * 0.08, w - s * 0.16, th - s * 0.16);
      c.fillStyle = 'rgba(0,0,0,0.25)';
      c.fillRect(fx + w / 2 - 0.5, fy, 1, face);
      c.fillStyle = '#d8b46a';
      c.beginPath();
      c.arc(fx + w / 2 - s * 0.07, fy + face * 0.5, s * 0.035, 0, Math.PI * 2);
      c.arc(fx + w / 2 + s * 0.07, fy + face * 0.5, s * 0.035, 0, Math.PI * 2);
      c.fill();
      break;
    }
    case 'bookcase': {
      const spines = ['#8c3a45', '#2f5a55', '#9a7a3a', '#4a4f7a', '#6b8a4a', '#a05a3a'];
      const rows = 2;
      for (let rI = 0; rI < rows; rI++) {
        const ry = fy + (face / rows) * rI + 2;
        const rh = face / rows - 3;
        let bx = fx + s * 0.05;
        let k = rI * 3;
        while (bx < fx + w - s * 0.08) {
          const bw = s * (0.06 + ((k * 7) % 4) * 0.015);
          c.fillStyle = spines[k % spines.length] ?? '#888';
          c.fillRect(bx, ry + (k % 3) * 1, bw - 1, rh - (k % 3) * 1);
          bx += bw;
          k++;
        }
        c.fillStyle = 'rgba(0,0,0,0.4)';
        c.fillRect(fx, ry + rh, w, 1.5);
      }
      break;
    }
    case 'dresser': {
      c.fillStyle = 'rgba(0,0,0,0.3)';
      c.fillRect(fx + s * 0.04, fy + face / 2, w - s * 0.08, 1);
      c.fillStyle = '#d8b46a';
      for (const kx of [0.3, 0.7]) {
        c.beginPath();
        c.arc(fx + w * kx, fy + face * 0.28, s * 0.025, 0, Math.PI * 2);
        c.arc(fx + w * kx, fy + face * 0.76, s * 0.025, 0, Math.PI * 2);
        c.fill();
      }
      // a lace doily and a little framed photo on top
      c.fillStyle = 'rgba(240,232,215,0.7)';
      c.beginPath();
      c.ellipse(x + w * 0.35, y + th * 0.5, w * 0.16, th * 0.3, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#c9a25a';
      c.fillRect(x + w * 0.66, y + th * 0.25, s * 0.16, th * 0.5);
      c.fillStyle = '#2b3a3a';
      c.fillRect(x + w * 0.66 + 2, y + th * 0.25 + 2, s * 0.16 - 4, th * 0.5 - 4);
      break;
    }
    case 'chair': {
      // backrest along the top, cushion on the seat
      c.fillStyle = look.face;
      rr(c, x + s * 0.06, y + s * 0.02, w - s * 0.12, th * 0.3, s * 0.04);
      c.fill();
      c.fillStyle = '#7a2f3a';
      rr(c, x + s * 0.12, y + th * 0.38, w - s * 0.24, th * 0.52, s * 0.06);
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.12)';
      c.fillRect(x + s * 0.16, y + th * 0.42, w - s * 0.32, 1.5);
      break;
    }
    case 'piano': {
      // lacquer shine on top, keys on the face
      const g = c.createLinearGradient(x, y, x + w, y + th);
      g.addColorStop(0, 'rgba(255,255,255,0.14)');
      g.addColorStop(0.4, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      rr(c, x, y, w, th, r);
      c.fill();
      c.fillStyle = '#f1ece2';
      c.fillRect(fx + s * 0.06, fy + face * 0.2, w - s * 0.12, face * 0.7);
      c.fillStyle = '#111';
      const keys = Math.round((w - s * 0.12) / (s * 0.1));
      for (let k = 1; k < keys; k++) {
        if (k % 7 === 3 || k % 7 === 0) continue;
        c.fillRect(fx + s * 0.06 + ((w - s * 0.12) * k) / keys - 1.5, fy + face * 0.2, 3, face * 0.4);
      }
      // candelabra
      c.fillStyle = '#f2e6c8';
      for (const cx of [0.3, 0.5, 0.7]) c.fillRect(x + w * cx - 1, y + th * 0.3, 2, th * 0.25);
      break;
    }
    case 'table': {
      c.fillStyle = 'rgba(240,232,215,0.85)';
      c.beginPath();
      c.ellipse(x + w / 2, y + th / 2, w * 0.36, th * 0.36, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#f2e6c8';
      c.fillRect(x + w / 2 - s * 0.04, y + th / 2 - s * 0.14, s * 0.08, s * 0.16);
      c.fillStyle = palette.candle;
      c.beginPath();
      c.ellipse(x + w / 2, y + th / 2 - s * 0.19, s * 0.035, s * 0.06, 0, 0, Math.PI * 2);
      c.fill();
      break;
    }
    case 'trunk': {
      c.fillStyle = '#2a1d13';
      c.fillRect(x + w * 0.22, y, w * 0.1, h);
      c.fillRect(x + w * 0.68, y, w * 0.1, h);
      c.fillStyle = '#c9a25a';
      c.fillRect(x + w / 2 - s * 0.06, fy - s * 0.04, s * 0.12, s * 0.1);
      break;
    }
  }
  c.restore();
};

export const drawPlank = (c: CanvasRenderingContext2D, px: number, py: number, s: number, hp: number) => {
  const boards = hp > PLANK_MAX_HP / 2 ? 3 : 2;
  const crack = hp < 60;
  c.save();
  c.translate(px + s / 2, py + s / 2);
  const angles = boards === 3 ? [-0.6, 0.6, 0] : [-0.6, 0.6];
  for (const a of angles) {
    c.save();
    c.rotate(a);
    c.fillStyle = 'rgba(0,0,0,0.4)';
    c.fillRect(-s * 0.48, -s * 0.11 + s * 0.04, s * 0.96, s * 0.22);
    c.fillStyle = palette.plank;
    c.fillRect(-s * 0.48, -s * 0.11, s * 0.96, s * 0.22);
    c.fillStyle = palette.plankDark;
    c.fillRect(-s * 0.48, s * 0.05, s * 0.96, s * 0.06);
    c.fillStyle = palette.nail;
    c.fillRect(-s * 0.4, -s * 0.03, s * 0.05, s * 0.05);
    c.fillRect(s * 0.35, -s * 0.03, s * 0.05, s * 0.05);
    if (crack) {
      c.strokeStyle = '#2a1a10';
      c.lineWidth = Math.max(1, s * 0.03);
      c.beginPath();
      c.moveTo(-s * 0.05, -s * 0.11);
      c.lineTo(s * 0.02, 0);
      c.lineTo(-s * 0.03, s * 0.11);
      c.stroke();
    }
    c.restore();
  }
  c.restore();
};

export const drawGadget = (c: CanvasRenderingContext2D, px: number, py: number, s: number, kind: GadgetKind, now = 0) => {
  const cx = px + s / 2;
  const cy = py + s / 2;
  if (kind === 'lantern') {
    const flicker = reduceMotion ? 1 : 0.85 + 0.15 * Math.sin(now / 130 + px);
    const glow = c.createRadialGradient(cx, cy, 0, cx, cy, s * 0.7);
    glow.addColorStop(0, `rgba(255,200,110,${0.55 * flicker})`);
    glow.addColorStop(1, 'rgba(255,200,110,0)');
    c.fillStyle = glow;
    c.fillRect(px - s * 0.2, py - s * 0.2, s * 1.4, s * 1.4);
    c.fillStyle = '#2b2b33';
    rr(c, cx - s * 0.2, cy - s * 0.24, s * 0.4, s * 0.5, s * 0.06);
    c.fill();
    c.fillStyle = palette.candle;
    rr(c, cx - s * 0.14, cy - s * 0.17, s * 0.28, s * 0.36, s * 0.04);
    c.fill();
    c.fillStyle = '#2b2b33';
    c.fillRect(cx - s * 0.02, cy - s * 0.17, s * 0.04, s * 0.36);
    c.strokeStyle = '#2b2b33';
    c.lineWidth = Math.max(1, s * 0.05);
    c.beginPath();
    c.arc(cx, cy - s * 0.27, s * 0.09, Math.PI, 0);
    c.stroke();
  } else if (kind === 'bell') {
    c.fillStyle = 'rgba(0,0,0,0.35)';
    c.beginPath();
    c.ellipse(cx, cy + s * 0.3, s * 0.26, s * 0.07, 0, 0, Math.PI * 2);
    c.fill();
    const g = c.createLinearGradient(cx - s * 0.25, 0, cx + s * 0.25, 0);
    g.addColorStop(0, '#9a7428');
    g.addColorStop(0.5, '#f2cf72');
    g.addColorStop(1, '#8a6420');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(cx - s * 0.27, cy + s * 0.22);
    c.quadraticCurveTo(cx - s * 0.2, cy - s * 0.3, cx, cy - s * 0.3);
    c.quadraticCurveTo(cx + s * 0.2, cy - s * 0.3, cx + s * 0.27, cy + s * 0.22);
    c.closePath();
    c.fill();
    c.fillStyle = '#6a4c16';
    c.beginPath();
    c.arc(cx, cy + s * 0.26, s * 0.06, 0, Math.PI * 2);
    c.fill();
    c.fillRect(cx - s * 0.03, cy - s * 0.38, s * 0.06, s * 0.1);
  } else {
    c.fillStyle = 'rgba(0,0,0,0.35)';
    c.beginPath();
    c.ellipse(cx, cy + s * 0.2, s * 0.3, s * 0.08, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#4b5d7a';
    c.beginPath();
    c.ellipse(cx, cy, s * 0.3, s * 0.14, 0, 0, Math.PI);
    c.lineTo(cx - s * 0.3, cy);
    c.fill();
    c.beginPath();
    c.moveTo(cx - s * 0.3, cy);
    c.quadraticCurveTo(cx, cy + s * 0.42, cx + s * 0.3, cy);
    c.fill();
    c.fillStyle = '#f4f1ea';
    c.beginPath();
    c.ellipse(cx, cy, s * 0.26, s * 0.1, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#d9d4c8';
    for (let i = 0; i < 5; i++) {
      c.fillRect(cx - s * 0.16 + i * s * 0.08, cy - s * 0.02 + ((i * 7) % 3) * s * 0.02, s * 0.03, s * 0.03);
    }
  }
};

// ---------- ghosts ----------

type GhostLook = { body: string; under: string; eye: string; glow: string; scale: number; alpha: number };

export const GHOST_LOOK: Record<GhostKind, GhostLook> = {
  wisp: { body: '#e8f1ff', under: '#b4c8ee', eye: '#1b2440', glow: '200,225,255', scale: 0.62, alpha: 0.9 },
  poltergeist: { body: '#c8f6d2', under: '#86cf9a', eye: '#10301c', glow: '170,240,190', scale: 0.78, alpha: 0.9 },
  shade: { body: '#3f2c62', under: '#1f1533', eye: '#ffe27a', glow: '130,90,210', scale: 0.56, alpha: 0.93 },
  banshee: { body: '#efe4ff', under: '#b6a0e4', eye: '#2a1240', glow: '210,180,255', scale: 0.7, alpha: 0.9 },
  twin: { body: '#d2f2ec', under: '#f1c4d8', eye: '#1e2a2a', glow: '225,225,245', scale: 0.82, alpha: 0.9 },
  wispling: { body: '#f6fbff', under: '#cfe4ff', eye: '#1b2440', glow: '225,240,255', scale: 0.4, alpha: 0.95 },
  master: { body: '#f6f1ff', under: '#c9bce3', eye: '#3a1840', glow: '230,215,255', scale: 1.0, alpha: 0.95 },
};

export type GhostOpts = {
  frozen?: boolean;
  alpha?: number;
  attacking?: boolean;
  /** Movement direction, so eyes look where it's going and tails trail behind. */
  dx?: number;
  dy?: number;
  id?: number;
};

const bodyPath = (c: CanvasRenderingContext2D, x: number, y: number, r: number, t: number, wide = 1) => {
  const rw = r * wide;
  c.beginPath();
  c.moveTo(x - rw, y - r * 0.15);
  c.bezierCurveTo(x - rw, y - r * 1.45, x + rw, y - r * 1.45, x + rw, y - r * 0.15);
  const bottom = y + r * 0.85;
  c.lineTo(x + rw, bottom);
  const waves = wide > 1 ? 4 : 3;
  for (let i = waves; i > 0; i--) {
    const x1 = x - rw + ((i - 0.5) * 2 * rw) / waves;
    const x2 = x - rw + ((i - 1) * 2 * rw) / waves;
    c.quadraticCurveTo(x1, bottom + r * 0.3 * Math.sin(t / 140 + i), x2, bottom);
  }
  c.closePath();
};

const eyes = (
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  lx: number,
  ly: number,
  blink: boolean,
  gap = 0.35
) => {
  c.fillStyle = color;
  c.strokeStyle = color;
  for (const side of [-1, 1]) {
    const ex = x + side * r * gap + lx * r * 0.12;
    const ey = y - r * 0.22 + ly * r * 0.1;
    if (blink) {
      c.lineWidth = Math.max(1, r * 0.08);
      c.beginPath();
      c.moveTo(ex - r * 0.12, ey);
      c.lineTo(ex + r * 0.12, ey);
      c.stroke();
    } else {
      c.beginPath();
      c.ellipse(ex, ey, r * 0.13, r * 0.2, 0, 0, Math.PI * 2);
      c.fill();
      // a little catch-light
      c.save();
      c.fillStyle = 'rgba(255,255,255,0.7)';
      c.beginPath();
      c.arc(ex - r * 0.04, ey - r * 0.07, r * 0.04, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
  }
};

export const drawGhostShape = (
  c: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number,
  kind: GhostKind,
  now: number,
  opts: GhostOpts = {}
) => {
  const look = GHOST_LOOK[kind];
  const r = (s * look.scale) / 2;
  const t = reduceMotion ? 0 : now;
  const seed = (opts.id ?? 0) * 1.7;
  const bob = Math.sin(t / 260 + seed + cx * 0.05) * s * 0.04;
  const shake = opts.attacking && !reduceMotion ? Math.sin(t / 30) * s * 0.03 : 0;
  const x = cx + shake;
  const y = cy + bob;
  const mvx = opts.dx ?? 0;
  const mvy = opts.dy ?? 0;
  const len = Math.hypot(mvx, mvy);
  const lx = len > 0 ? mvx / len : 0;
  const ly = len > 0 ? mvy / len : 0;
  const blink = !reduceMotion && (t / 1000 + seed) % 4.2 < 0.13;
  const body = opts.frozen ? '#c6ecff' : look.body;
  const under = opts.frozen ? '#7fc4f0' : look.under;

  c.save();
  c.globalAlpha = (opts.alpha ?? 1) * look.alpha;

  // aura
  const aura = c.createRadialGradient(x, y, 0, x, y, r * 2.3);
  aura.addColorStop(0, `rgba(${look.glow},0.35)`);
  aura.addColorStop(1, `rgba(${look.glow},0)`);
  c.fillStyle = aura;
  c.fillRect(x - r * 2.3, y - r * 2.3, r * 4.6, r * 4.6);

  // --- behind the body ---
  if (kind === 'wisp' || kind === 'wispling') {
    // a trailing tail of mist, opposite to where it's heading
    const tx = len > 0 ? -lx : 0;
    const ty = len > 0 ? -ly : 1;
    for (let i = 3; i >= 1; i--) {
      c.globalAlpha = (opts.alpha ?? 1) * look.alpha * (0.5 - i * 0.12);
      c.fillStyle = body;
      c.beginPath();
      c.arc(x + tx * r * 0.55 * i, y + r * 0.35 + ty * r * 0.45 * i, r * (0.6 - i * 0.12), 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = (opts.alpha ?? 1) * look.alpha;
  }
  if (kind === 'shade') {
    // curling smoke
    for (let i = 0; i < 5; i++) {
      const p = ((t / 900 + i / 5 + seed) % 1 + 1) % 1;
      c.fillStyle = `rgba(40,25,70,${0.5 * (1 - p)})`;
      c.beginPath();
      c.arc(x + Math.sin(i * 2.4 + t / 400) * r * 0.8, y + r * 0.6 - p * r * 1.8, r * (0.25 + p * 0.3), 0, Math.PI * 2);
      c.fill();
    }
  }
  if (kind === 'banshee') {
    // long flowing hair
    c.strokeStyle = under;
    c.lineCap = 'round';
    c.lineWidth = Math.max(1.5, r * 0.2);
    for (let i = -2; i <= 2; i++) {
      const sway = Math.sin(t / 300 + i) * r * 0.25;
      c.beginPath();
      c.moveTo(x + i * r * 0.32, y - r * 0.95);
      c.quadraticCurveTo(x + i * r * 0.55 + sway, y, x + i * r * 0.45 + sway * 1.6, y + r * 1.15);
      c.stroke();
    }
  }

  // --- body ---
  const fill = c.createLinearGradient(x, y - r, x, y + r);
  fill.addColorStop(0, body);
  fill.addColorStop(1, under);
  if (kind === 'twin') {
    // two-toned: mint on the left, rose on the right
    bodyPath(c, x, y, r, t, 1.15);
    c.save();
    c.clip();
    c.fillStyle = opts.frozen ? body : '#cdeee7';
    c.fillRect(x - r * 1.3, y - r * 1.6, r * 1.3, r * 3.2);
    c.fillStyle = opts.frozen ? body : '#f3cadc';
    c.fillRect(x, y - r * 1.6, r * 1.3, r * 3.2);
    c.strokeStyle = 'rgba(60,40,60,0.35)';
    c.lineWidth = Math.max(1, r * 0.05);
    c.setLineDash([r * 0.12, r * 0.1]);
    c.beginPath();
    c.moveTo(x, y - r * 1.2);
    c.lineTo(x, y + r);
    c.stroke();
    c.restore();
  } else {
    c.fillStyle = fill;
    bodyPath(c, x, y, r, t);
    c.fill();
  }
  // soft highlight on the head
  c.fillStyle = 'rgba(255,255,255,0.22)';
  c.beginPath();
  c.ellipse(x - r * 0.35, y - r * 0.7, r * 0.25, r * 0.15, -0.5, 0, Math.PI * 2);
  c.fill();

  // --- face ---
  switch (kind) {
    case 'twin':
      eyes(c, x - r * 0.55, y, r * 0.75, look.eye, lx, ly, blink, 0.3);
      eyes(c, x + r * 0.55, y, r * 0.75, look.eye, lx, ly, !blink && (t / 1000 + seed) % 3.3 < 0.13, 0.3);
      break;
    case 'shade': {
      // narrow glowing eyes
      const glow = c.createRadialGradient(x, y - r * 0.2, 0, x, y - r * 0.2, r);
      glow.addColorStop(0, 'rgba(255,226,122,0.4)');
      glow.addColorStop(1, 'rgba(255,226,122,0)');
      c.fillStyle = glow;
      c.fillRect(x - r, y - r * 1.2, r * 2, r * 2);
      c.fillStyle = look.eye;
      for (const side of [-1, 1]) {
        c.beginPath();
        c.ellipse(x + side * r * 0.32 + lx * r * 0.1, y - r * 0.2 + ly * r * 0.08, r * 0.16, r * 0.07, side * 0.35, 0, Math.PI * 2);
        c.fill();
      }
      break;
    }
    default:
      eyes(c, x, y, r, look.eye, lx, ly, blink);
  }
  c.fillStyle = look.eye;
  if (kind === 'banshee') {
    // the wail: a wide open mouth
    const open = opts.attacking ? 0.32 : 0.2 + 0.06 * Math.sin(t / 200);
    c.beginPath();
    c.ellipse(x, y + r * 0.22, r * 0.17, r * open, 0, 0, Math.PI * 2);
    c.fill();
  } else if (kind === 'poltergeist') {
    // mischievous grin and brows
    c.lineWidth = Math.max(1, r * 0.08);
    c.strokeStyle = look.eye;
    c.beginPath();
    c.arc(x, y + r * 0.08, r * 0.3, 0.2, Math.PI - 0.2);
    c.stroke();
    c.beginPath();
    c.moveTo(x - r * 0.55, y - r * 0.5);
    c.lineTo(x - r * 0.2, y - r * 0.4);
    c.moveTo(x + r * 0.55, y - r * 0.5);
    c.lineTo(x + r * 0.2, y - r * 0.4);
    c.stroke();
  } else if (kind === 'master') {
    c.beginPath();
    c.ellipse(x, y + r * 0.22, r * 0.14, r * 0.1, 0, 0, Math.PI * 2);
    c.fill();
  } else if (kind !== 'shade' && kind !== 'twin') {
    c.beginPath();
    c.ellipse(x, y + r * 0.18, r * 0.07, r * 0.09, 0, 0, Math.PI * 2);
    c.fill();
  }

  // --- in front ---
  if (kind === 'poltergeist') {
    // household things orbiting it
    const items = ['book', 'plate', 'cup'] as const;
    items.forEach((it, i) => {
      const a = t / 650 + (i * Math.PI * 2) / 3 + seed;
      const ox = x + Math.cos(a) * r * 1.35;
      const oy = y + Math.sin(a) * r * 0.75 - r * 0.1;
      c.save();
      c.translate(ox, oy);
      c.rotate(a * 1.5);
      if (it === 'book') {
        c.fillStyle = '#8c3a45';
        c.fillRect(-r * 0.2, -r * 0.14, r * 0.4, r * 0.28);
        c.fillStyle = '#efe6d4';
        c.fillRect(-r * 0.16, -r * 0.1, r * 0.04, r * 0.2);
      } else if (it === 'plate') {
        c.fillStyle = '#f2efe8';
        c.beginPath();
        c.ellipse(0, 0, r * 0.2, r * 0.12, 0, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = '#6a8fb0';
        c.lineWidth = 1;
        c.stroke();
      } else {
        c.fillStyle = '#d8b46a';
        c.fillRect(-r * 0.1, -r * 0.12, r * 0.2, r * 0.22);
      }
      c.restore();
    });
  }
  if (kind === 'wispling') {
    c.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 3; i++) {
      const a = t / 300 + i * 2.1;
      c.fillRect(x + Math.cos(a) * r * 1.4, y + Math.sin(a) * r * 1.4, 1.5, 1.5);
    }
  }
  if (kind === 'master') {
    // crown
    c.fillStyle = '#e8c35a';
    c.beginPath();
    c.moveTo(x - r * 0.5, y - r * 1.05);
    c.lineTo(x - r * 0.3, y - r * 1.45);
    c.lineTo(x, y - r * 1.12);
    c.lineTo(x + r * 0.3, y - r * 1.45);
    c.lineTo(x + r * 0.5, y - r * 1.05);
    c.closePath();
    c.fill();
    // rattling chains
    c.strokeStyle = 'rgba(150,150,160,0.9)';
    c.lineWidth = Math.max(1, r * 0.05);
    for (const side of [-1, 1]) {
      const swing = Math.sin(t / 350 + side) * r * 0.15;
      for (let k = 0; k < 4; k++) {
        c.beginPath();
        c.ellipse(x + side * r * 0.75 + swing * (k / 3), y + r * (0.2 + k * 0.22), r * 0.07, r * 0.1, 0, 0, Math.PI * 2);
        c.stroke();
      }
    }
  }
  c.restore();
};

// ---------- full scene ----------

export const drawScene = (c: CanvasRenderingContext2D, l: Layout, o: DrawOptions) => {
  const s = l.size;
  const { room, board } = o;
  // Cached: forest, house walls, floor, rugs, doors and windows.
  const dpr = c.getTransform().a || 1;
  c.drawImage(staticLayer(l, room, dpr), 0, 0, l.w, l.h);
  drawOutdoorLife(c, l, room, o.now, reduceMotion);

  if (o.showRanges || (o.inspectedCell ?? -1) >= 0) {
    for (const [cell, kind] of board.gadgets) {
      if (!o.showRanges && o.inspectedCell !== cell) continue;
      const r = (gadgetRange(kind, room.modifier) / UNIT) * s;
      const cx = l.ox + cellX(cell) * s + s / 2;
      const cy = l.oy + cellY(cell) * s + s / 2;
      c.fillStyle =
        kind === 'lantern' ? 'rgba(255,200,110,0.07)' : kind === 'bell' ? 'rgba(242,207,114,0.09)' : 'rgba(220,230,255,0.08)';
      c.strokeStyle =
        kind === 'lantern' ? 'rgba(255,200,110,0.4)' : kind === 'bell' ? 'rgba(242,207,114,0.45)' : 'rgba(220,230,255,0.4)';
      if (cell === o.inspectedCell) c.strokeStyle = '#ffe19e';
      c.lineWidth = Math.max(1, s * (cell === o.inspectedCell ? 0.065 : 0.03));
      c.setLineDash([s * 0.12, s * 0.1]);
      c.beginPath();
      c.arc(cx, cy, r, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.setLineDash([]);
    }
  }

  if (room.floor === 1) drawArmchair(c, l.ox + room.bed.x * s, l.oy + room.bed.y * s, s, o.now);
  else drawBed(c, l.ox + room.bed.x * s, l.oy + room.bed.y * s, s, o.now);

  for (const p of board.pieces) {
    if (p.hp <= 0) continue;
    const px = l.ox + p.x * s;
    const py = l.oy + p.y * s;
    drawPiece(c, px, py, s, p);
    if (p.hp < p.maxHp) hpBar(c, px + s * 0.15, py + s * 0.1, p.w * s - s * 0.3, p.hp / p.maxHp);
    if (o.selectedPiece === p.id) {
      c.strokeStyle = palette.select;
      c.lineWidth = Math.max(2, s * 0.06);
      c.setLineDash([s * 0.15, s * 0.1]);
      c.strokeRect(px + 2, py + 2, p.w * s - 4, p.h * s - 4);
      c.setLineDash([]);
    }
  }

  for (const [cell, hp] of board.planks) {
    const px = l.ox + cellX(cell) * s;
    const py = l.oy + cellY(cell) * s;
    drawPlank(c, px, py, s, hp);
    if (o.ghosts && hp % 100 !== 0) hpBar(c, px + s * 0.15, py + s * 0.04, s * 0.7, hp / PLANK_MAX_HP);
  }

  if (o.routes) drawRoutes(c, l, room, o.routes, o.now);

  for (const [cell, kind] of board.gadgets) {
    drawGadget(c, l.ox + cellX(cell) * s, l.oy + cellY(cell) * s, s, kind, o.now);
  }

  // Gadgets a Banshee has silenced: dimmed, with a little muted mark.
  if (o.gadgetSlots) {
    for (const g of o.gadgetSlots) {
      if (g.silenced <= 0) continue;
      const px = l.ox + cellX(g.cell) * s;
      const py = l.oy + cellY(g.cell) * s;
      c.fillStyle = 'rgba(40,20,70,0.55)';
      c.beginPath();
      c.arc(px + s / 2, py + s / 2, s * 0.42, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#d9c2ff';
      c.lineWidth = Math.max(1.5, s * 0.06);
      c.beginPath();
      for (let i = 0; i < 3; i++) {
        const wx = px + s * (0.3 + i * 0.2);
        c.moveTo(wx, py + s * 0.05);
        c.quadraticCurveTo(wx + s * 0.06, py - s * 0.06, wx, py - s * 0.16);
      }
      c.stroke();
    }
  }

  if (o.marks) {
    for (const m of o.marks) {
      const cx = l.ox + cellX(m.cell) * s + s / 2;
      const cy = l.oy + cellY(m.cell) * s + s / 2;
      const pulse = reduceMotion ? 1 : 0.75 + 0.25 * Math.sin(o.now / 220);
      c.lineWidth = Math.max(2, s * 0.07);
      if (m.on) {
        c.strokeStyle = '#ff8f52';
        c.fillStyle = 'rgba(255,143,82,0.18)';
        c.beginPath();
        c.arc(cx, cy, s * 0.48, 0, Math.PI * 2);
        c.fill();
        c.stroke();
        // a satchel tag: "in your hands"
        c.fillStyle = '#ff8f52';
        c.beginPath();
        c.arc(cx + s * 0.34, cy - s * 0.34, s * 0.17, 0, Math.PI * 2);
        c.fill();
        c.strokeStyle = '#2a0f05';
        c.lineWidth = Math.max(1.5, s * 0.05);
        c.beginPath();
        c.moveTo(cx + s * 0.26, cy - s * 0.34);
        c.lineTo(cx + s * 0.32, cy - s * 0.27);
        c.lineTo(cx + s * 0.43, cy - s * 0.42);
        c.stroke();
      } else {
        c.strokeStyle = `rgba(243,234,215,${0.55 * pulse})`;
        c.setLineDash([s * 0.12, s * 0.09]);
        c.beginPath();
        c.arc(cx, cy, s * 0.48, 0, Math.PI * 2);
        c.stroke();
        c.setLineDash([]);
      }
    }
  }

  if (o.incoming) {
    for (const i of o.incoming) {
      const op = room.openings[i];
      if (!op) continue;
      const cx = l.ox + op.x * s + s / 2;
      const cy = l.oy + op.y * s + s / 2;
      const pulse = 0.5 + 0.5 * Math.sin(o.now / 90);
      const g = c.createRadialGradient(cx, cy, 0, cx, cy, s * 1.1);
      g.addColorStop(0, `rgba(190,215,255,${0.25 + 0.35 * pulse})`);
      g.addColorStop(1, 'rgba(190,215,255,0)');
      c.fillStyle = g;
      c.fillRect(cx - s * 1.1, cy - s * 1.1, s * 2.2, s * 2.2);
    }
  }

  if (o.arrows) {
    for (const a of o.arrows) drawArrow(c, l.ox + a.x * s, l.oy + a.y * s, s, a.dir, o.now);
  }

  if (o.ghostGadget) {
    const gg = o.ghostGadget;
    const r = (gadgetRange(gg.kind, room.modifier) / UNIT) * s;
    const cx = l.ox + gg.x * s + s / 2;
    const cy = l.oy + gg.y * s + s / 2;
    c.save();
    c.strokeStyle = 'rgba(255,230,160,0.55)';
    c.fillStyle = 'rgba(255,230,160,0.06)';
    c.lineWidth = Math.max(1, s * 0.03);
    c.setLineDash([s * 0.12, s * 0.1]);
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.setLineDash([]);
    c.globalAlpha = 0.55;
    drawGadget(c, l.ox + gg.x * s, l.oy + gg.y * s, s, gg.kind, o.now);
    c.restore();
  }

  if (o.highlight) {
    c.strokeStyle = o.highlight.ok ? 'rgba(255,230,160,0.9)' : 'rgba(255,120,100,0.9)';
    c.lineWidth = Math.max(2, s * 0.05);
    c.strokeRect(l.ox + o.highlight.x * s + 2, l.oy + o.highlight.y * s + 2, s - 4, s - 4);
  }

  // darkness with light around lanterns and the bed
  const dark = o.darkness ?? 0;
  if (dark > 0) drawDarkness(c, l, o, dark);

  if (o.ghosts) {
    const a = o.alpha ?? 1;
    for (const g of o.ghosts) {
      if (!g.alive) continue;
      const gx = g.px + (g.x - g.px) * a;
      const gy = g.py + (g.y - g.py) * a;
      const cx = l.ox + (gx / UNIT) * s;
      const cy = l.oy + (gy / UNIT) * s;
      // soft shadow on the floor under the floating ghost
      c.fillStyle = 'rgba(0,0,0,0.32)';
      c.beginPath();
      c.ellipse(cx + s * 0.06, cy + s * 0.42, s * 0.24, s * 0.07, 0, 0, Math.PI * 2);
      c.fill();
      drawGhostShape(c, cx, cy, s, g.kind, o.now, {
        frozen: g.frozen > 0,
        attacking: g.attacking,
        dx: g.x - g.px,
        dy: g.y - g.py,
        id: g.id,
      });
      if (g.hp < g.maxHp) hpBar(c, cx - s * 0.3, cy - s * 0.62, s * 0.6, g.hp / g.maxHp);
    }
  }

  if (o.waveBadges) drawWaveBadges(c, l, room, o.waveBadges, o.now);

  if (o.danger && o.danger > 0) {
    const pulse = reduceMotion ? 1 : 0.75 + 0.25 * Math.sin(o.now / 140);
    const cx = l.w / 2;
    const cy = l.h / 2;
    const g = c.createRadialGradient(cx, cy, Math.min(l.w, l.h) * 0.35, cx, cy, Math.max(l.w, l.h) * 0.75);
    g.addColorStop(0, 'rgba(200,30,40,0)');
    g.addColorStop(1, `rgba(200,30,40,${0.45 * o.danger * pulse})`);
    c.fillStyle = g;
    c.fillRect(0, 0, l.w, l.h);
  }

  if (o.effects) drawEffects(c, l, o.effects, o.now);
};

const drawRoutes = (c: CanvasRenderingContext2D, l: Layout, room: Room, routes: readonly number[][], now: number) => {
  const s = l.size;
  const pt = (cell: number) => ({ x: l.ox + cellX(cell) * s + s / 2, y: l.oy + cellY(cell) * s + s / 2 });
  c.save();
  c.strokeStyle = 'rgba(190,215,255,0.5)';
  c.lineWidth = Math.max(2, s * 0.07);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.setLineDash([s * 0.12, s * 0.16]);
  c.lineDashOffset = reduceMotion ? 0 : -now / 40;
  routes.forEach((path, i) => {
    const op = room.openings[i];
    if (!op || path.length < 2) return;
    c.beginPath();
    const first = pt(path[0] ?? 0);
    c.moveTo(first.x + op.ox * s * 0.9, first.y + op.oy * s * 0.9);
    for (let k = 0; k < path.length - 1; k++) {
      const p = pt(path[k] ?? 0);
      c.lineTo(p.x, p.y);
    }
    // stop short of the bed so the line points at it
    const a = pt(path[path.length - 2] ?? 0);
    const b = pt(path[path.length - 1] ?? 0);
    c.lineTo(a.x + (b.x - a.x) * 0.55, a.y + (b.y - a.y) * 0.55);
    c.stroke();
  });
  c.restore();
};

const drawWaveBadges = (c: CanvasRenderingContext2D, l: Layout, room: Room, badges: readonly WaveBadge[], now: number) => {
  const s = l.size;
  const icon = s * 0.5;
  for (const b of badges) {
    const op = room.openings[b.opening];
    if (!op || b.kinds.length === 0) continue;
    const vertical = op.ox !== 0;
    const itemW = icon * 1.75;
    const total = b.kinds.length;
    const w = vertical ? icon * 1.65 : itemW * total;
    const h = vertical ? icon * 1.25 * total : icon * 1.3;
    const stairs = op.kind === 'stairs';
    const cx = l.ox + op.x * s + s / 2 + op.ox * s * 0.78;
    const cy = l.oy + op.y * s + s / 2 + (stairs ? -s * 0.72 : op.oy * s * 0.78);
    c.fillStyle = 'rgba(10,14,28,0.85)';
    c.strokeStyle = 'rgba(190,215,255,0.35)';
    c.lineWidth = 1;
    rr(c, cx - w / 2, cy - h / 2, w, h, icon * 0.4);
    c.fill();
    c.stroke();
    b.kinds.forEach((k, i) => {
      const ix = vertical ? cx - icon * 0.3 : cx - w / 2 + itemW * i + itemW * 0.32;
      const iy = vertical ? cy - h / 2 + icon * 1.25 * i + icon * 0.5 : cy;
      // Same visual size for every kind inside a badge.
      drawGhostShape(c, ix, iy - icon * 0.05, (icon * 0.78) / GHOST_LOOK[k.kind].scale, k.kind, now);
      c.fillStyle = '#ece6da';
      c.font = `700 ${Math.round(icon * 0.62)}px system-ui, sans-serif`;
      c.textAlign = 'left';
      c.textBaseline = 'middle';
      if (vertical) {
        c.fillText(`${k.n}`, ix + icon * 0.42, iy);
      } else {
        c.fillText(`${k.n}`, ix + icon * 0.42, iy);
      }
    });
  }
};

let darkCanvas: HTMLCanvasElement | null = null;

const drawDarkness = (c: CanvasRenderingContext2D, l: Layout, o: DrawOptions, amount: number) => {
  const dpr = c.getTransform().a || 1;
  const w = Math.ceil(l.w * dpr);
  const h = Math.ceil(l.h * dpr);
  if (!darkCanvas) darkCanvas = document.createElement('canvas');
  if (darkCanvas.width !== w || darkCanvas.height !== h) {
    darkCanvas.width = w;
    darkCanvas.height = h;
  }
  const d = darkCanvas.getContext('2d');
  if (!d) return;
  d.setTransform(dpr, 0, 0, dpr, 0, 0);
  d.globalCompositeOperation = 'source-over';
  d.clearRect(0, 0, l.w, l.h);
  d.fillStyle = `rgba(3,10,12,${amount})`;
  d.fillRect(0, 0, l.w, l.h);
  d.globalCompositeOperation = 'destination-out';
  const s = l.size;
  const light = (cx: number, cy: number, r: number, strength: number) => {
    const g = d.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `rgba(0,0,0,${strength})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    d.fillStyle = g;
    d.fillRect(cx - r, cy - r, r * 2, r * 2);
  };
  light(l.ox + o.room.bed.x * s + s / 2, l.oy + o.room.bed.y * s + s / 2, s * 2.2, 0.8);
  for (const [cell, kind] of o.board.gadgets) {
    const cx = l.ox + cellX(cell) * s + s / 2;
    const cy = l.oy + cellY(cell) * s + s / 2;
    const r = kind === 'lantern' ? (gadgetRange(kind, o.room.modifier) / UNIT + 0.6) * s : s * 1.4;
    light(cx, cy, r, kind === 'lantern' ? 0.95 : 0.6);
  }
  for (const op of o.room.openings) {
    if (op.kind !== 'window') continue;
    light(l.ox + (op.x - op.ox) * s + s / 2, l.oy + (op.y - op.oy) * s + s / 2, s * 1.5, 0.5);
  }
  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.drawImage(darkCanvas, 0, 0);
  c.restore();
  // Warm lamplight and cool moonlight tint on top of the darkness.
  c.save();
  c.globalCompositeOperation = 'lighter';
  const tint = (cx: number, cy: number, r: number, rgb: string, a: number) => {
    const g = c.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `rgba(${rgb},${a})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = g;
    c.fillRect(cx - r, cy - r, r * 2, r * 2);
  };
  tint(l.ox + o.room.bed.x * s + s / 2, l.oy + o.room.bed.y * s + s / 2, s * 1.8, '255,150,80', 0.1);
  for (const [cell, kind] of o.board.gadgets) {
    if (kind !== 'lantern') continue;
    tint(l.ox + cellX(cell) * s + s / 2, l.oy + cellY(cell) * s + s / 2, s * 2.4, '255,160,80', 0.12);
  }
  for (const op of o.room.openings) {
    if (op.kind !== 'window') continue;
    tint(l.ox + (op.x - op.ox) * s + s / 2, l.oy + (op.y - op.oy) * s + s / 2, s * 1.6, '140,190,230', 0.08);
  }
  c.restore();
};

const drawArrow = (c: CanvasRenderingContext2D, px: number, py: number, s: number, dir: Arrow['dir'], now: number) => {
  const pulse = 0.75 + 0.25 * Math.sin(now / 200);
  c.save();
  c.translate(px + s / 2, py + s / 2);
  c.rotate({ up: -Math.PI / 2, right: 0, down: Math.PI / 2, left: Math.PI }[dir]);
  c.globalAlpha = pulse;
  c.fillStyle = 'rgba(20,16,10,0.6)';
  c.beginPath();
  c.arc(0, 0, s * 0.36, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = palette.select;
  c.beginPath();
  c.moveTo(s * 0.22, 0);
  c.lineTo(-s * 0.1, -s * 0.2);
  c.lineTo(-s * 0.1, s * 0.2);
  c.closePath();
  c.fill();
  c.restore();
};

const drawEffects = (c: CanvasRenderingContext2D, l: Layout, effects: readonly Effect[], now: number) => {
  const s = l.size;
  for (const e of effects) {
    const t = (now - e.born) / EFFECT_LIFE[e.kind];
    if (t < 0 || t > 1) continue;
    c.save();
    switch (e.kind) {
      case 'beam': {
        c.globalAlpha = 1 - t;
        c.strokeStyle = '#ffd98a';
        c.lineWidth = Math.max(2, s * 0.08);
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(l.ox + (e.fx / UNIT) * s, l.oy + (e.fy / UNIT) * s);
        c.lineTo(l.ox + (e.tx / UNIT) * s, l.oy + (e.ty / UNIT) * s);
        c.stroke();
        break;
      }
      case 'ring': {
        c.globalAlpha = 1 - t;
        c.strokeStyle = e.color;
        c.lineWidth = Math.max(2, s * 0.06);
        c.beginPath();
        c.arc(l.ox + (e.x / UNIT) * s, l.oy + (e.y / UNIT) * s, (e.r / UNIT) * s * (0.3 + 0.7 * t), 0, Math.PI * 2);
        c.stroke();
        break;
      }
      case 'rest': {
        const cx = l.ox + (e.x / UNIT) * s;
        const cy = l.oy + (e.y / UNIT) * s - t * s * 0.8;
        drawGhostShape(c, cx, cy, s * (1 - t * 0.4), e.ghost, now, { alpha: 1 - t });
        c.fillStyle = `rgba(255,240,200,${1 - t})`;
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + t * 2;
          c.fillRect(cx + Math.cos(a) * s * 0.5 * t, cy + Math.sin(a) * s * 0.5 * t, s * 0.06, s * 0.06);
        }
        break;
      }
      case 'splinter': {
        c.fillStyle = `rgba(168,123,79,${1 - t})`;
        const cx = l.ox + (e.x / UNIT) * s;
        const cy = l.oy + (e.y / UNIT) * s;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          c.fillRect(cx + Math.cos(a) * s * 0.6 * t, cy + Math.sin(a) * s * 0.6 * t + t * t * s * 0.4, s * 0.12, s * 0.05);
        }
        break;
      }
      case 'flash': {
        const cx = l.ox + e.x * s + s / 2;
        const cy = l.oy + e.y * s + s / 2;
        const g = c.createRadialGradient(cx, cy, 0, cx, cy, s * 1.8);
        g.addColorStop(0, `rgba(255,255,240,${0.9 * (1 - t)})`);
        g.addColorStop(1, 'rgba(255,255,240,0)');
        c.fillStyle = g;
        c.fillRect(cx - s * 1.8, cy - s * 1.8, s * 3.6, s * 3.6);
        break;
      }
      case 'repair': {
        c.globalAlpha = 1 - t;
        c.fillStyle = palette.hpGood;
        c.font = `bold ${Math.round(s * 0.4)}px system-ui, sans-serif`;
        c.textAlign = 'center';
        c.fillText('+100', l.ox + e.x * s + s / 2, l.oy + e.y * s + s * 0.2 - t * s * 0.4);
        break;
      }
      case 'wail': {
        // jagged violet sound rings spreading from the Banshee
        const cx = l.ox + (e.x / UNIT) * s;
        const cy = l.oy + (e.y / UNIT) * s;
        c.strokeStyle = `rgba(210,180,255,${0.9 * (1 - t)})`;
        c.lineWidth = Math.max(1.5, s * 0.05);
        for (let k = 0; k < 2; k++) {
          const rad = s * (0.5 + (t + k * 0.25) * 1.6);
          c.beginPath();
          for (let a = 0; a <= 24; a++) {
            const ang = (a / 24) * Math.PI * 2;
            const jag = rad * (1 + (a % 2 ? 0.07 : -0.07));
            const px = cx + Math.cos(ang) * jag;
            const py = cy + Math.sin(ang) * jag;
            if (a === 0) c.moveTo(px, py);
            else c.lineTo(px, py);
          }
          c.stroke();
        }
        break;
      }
    }
    c.restore();
  }
};

/** Draws a whole room (no ghosts) into a canvas element sized by CSS. */
export const drawStatic = (canvas: HTMLCanvasElement, room: Room, board: Board, now = 0) => {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.max(1, Math.round(rect.width * dpr));
  canvas.height = Math.max(1, Math.round(rect.height * dpr));
  const c = canvas.getContext('2d');
  if (!c) return;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const l = computeLayout(rect.width, rect.height);
  drawScene(c, l, { room, board, now, showRanges: false, darkness: 0.25 });
};
