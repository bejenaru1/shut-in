import { COLS, ROWS } from '../../shared/game/config';
import { createRng, type Rng } from '../../shared/game/rng';
import type { Room } from '../../shared/game/types';
import type { Layout } from './render';

/**
 * The parts of the room that never change during a night: the forest outside,
 * the house walls and its shadow, floorboards, rugs, doors and windows.
 * Drawn once into an offscreen canvas and reused every frame.
 */

const CHERRY = ['#5a2f28', '#532a24', '#4d2721', '#603430', '#572d27'];

type Tree = { x: number; y: number; r: number; seed: number };

const cache = new Map<string, HTMLCanvasElement>();

export const staticLayer = (l: Layout, room: Room, dpr: number): HTMLCanvasElement => {
  const key = `${room.dateKey}:${room.puzzleNo}:${room.floor}:${room.bed.x},${room.bed.y}:${l.w}x${l.h}:${l.size}:${dpr}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(l.w * dpr));
  canvas.height = Math.max(1, Math.round(l.h * dpr));
  const c = canvas.getContext('2d');
  if (c) {
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const rng = createRng(`decor:${room.dateKey}:${room.puzzleNo}:${room.floor}`);
    drawGround(c, l, rng);
    drawPaths(c, l, room);
    drawTrees(c, l, room, rng);
    drawHouseShadow(c, l);
    if (room.floor === 1) drawParquet(c, l);
    else drawFloor(c, l, rng, CHERRY);
    drawRugs(c, l, room);
    drawWindowLight(c, l, room);
    if (room.stairs) drawStairsUp(c, l, room.stairs.x, room.stairs.y);
    drawWallShade(c, l);
    drawWalls(c, l);
    drawOpenings(c, l, room);
  }
  if (cache.size > 4) {
    const first = cache.keys().next().value;
    if (first !== undefined) cache.delete(first);
  }
  cache.set(key, canvas);
  return canvas;
};

const houseRect = (l: Layout) => ({ x: l.ox, y: l.oy, w: l.size * COLS, h: l.size * ROWS });

// ---------- outside ----------

const drawGround = (c: CanvasRenderingContext2D, l: Layout, rng: Rng) => {
  const g = c.createRadialGradient(l.w / 2, l.h / 2, 0, l.w / 2, l.h / 2, Math.max(l.w, l.h) * 0.7);
  g.addColorStop(0, '#1d3126');
  g.addColorStop(1, '#0a150f');
  c.fillStyle = g;
  c.fillRect(0, 0, l.w, l.h);
  // grass texture
  const n = Math.round((l.w * l.h) / 90);
  for (let i = 0; i < n; i++) {
    const x = rng.next() * l.w;
    const y = rng.next() * l.h;
    c.fillStyle = rng.chance(0.5) ? 'rgba(52,92,64,0.35)' : 'rgba(5,14,9,0.4)';
    c.fillRect(x, y, 1.5, 3 + rng.next() * 3);
  }
  // a few flowers and pebbles
  for (let i = 0; i < n / 40; i++) {
    const x = rng.next() * l.w;
    const y = rng.next() * l.h;
    c.fillStyle = rng.pick(['rgba(200,190,230,0.6)', 'rgba(240,220,160,0.55)', 'rgba(120,130,125,0.6)']);
    c.beginPath();
    c.arc(x, y, 1.3 + rng.next(), 0, Math.PI * 2);
    c.fill();
  }
};

const pathPoints = (l: Layout, room: Room) =>
  room.openings
    .filter((o) => o.kind === 'door')
    .map((o) => {
      const s = l.size;
      const sx = l.ox + (o.x + 0.5) * s + o.ox * s * 0.5;
      const sy = l.oy + (o.y + 0.5) * s + o.oy * s * 0.5;
      const far = Math.max(l.w, l.h);
      return { sx, sy, ex: sx + o.ox * far, ey: sy + o.oy * far, ox: o.ox, oy: o.oy };
    });

const drawPaths = (c: CanvasRenderingContext2D, l: Layout, room: Room) => {
  const s = l.size;
  for (const p of pathPoints(l, room)) {
    const wob = (t: number) => Math.sin(t * 0.08) * s * 0.35;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    for (const [width, color] of [
      [s * 0.9, '#2a231b'],
      [s * 0.7, '#3d3226'],
    ] as const) {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.beginPath();
      c.moveTo(p.sx, p.sy);
      for (let d = 0; d < Math.max(l.w, l.h); d += s * 0.5) {
        const x = p.sx + p.ox * d + (p.oy !== 0 ? wob(d) : 0);
        const y = p.sy + p.oy * d + (p.ox !== 0 ? wob(d) : 0);
        c.lineTo(x, y);
      }
      c.stroke();
    }
    // stepping stones
    c.fillStyle = 'rgba(150,150,140,0.35)';
    for (let d = s * 0.9; d < Math.max(l.w, l.h); d += s * 0.75) {
      const x = p.sx + p.ox * d + (p.oy !== 0 ? wob(d) : 0);
      const y = p.sy + p.oy * d + (p.ox !== 0 ? wob(d) : 0);
      c.beginPath();
      c.ellipse(x, y, s * 0.18, s * 0.13, d, 0, Math.PI * 2);
      c.fill();
    }
  }
};

const nearPath = (l: Layout, room: Room, x: number, y: number, pad: number) =>
  pathPoints(l, room).some((p) => {
    if (p.ox !== 0) return Math.abs(y - p.sy) < pad && Math.sign(x - p.sx) === p.ox;
    return Math.abs(x - p.sx) < pad && Math.sign(y - p.sy) === p.oy;
  });

const drawTrees = (c: CanvasRenderingContext2D, l: Layout, room: Room, rng: Rng) => {
  const s = l.size;
  const h = houseRect(l);
  const clear = s * 1.15; // keep a ring around the house free for ghosts
  const trees: Tree[] = [];
  const step = s * 1.25;
  for (let y = -step; y < l.h + step; y += step) {
    for (let x = -step; x < l.w + step; x += step) {
      const tx = x + (rng.next() - 0.5) * step * 0.9;
      const ty = y + (rng.next() - 0.5) * step * 0.9;
      const r = s * (0.55 + rng.next() * 0.55);
      const inHouse =
        tx > h.x - clear - r * 0.4 &&
        tx < h.x + h.w + clear + r * 0.4 &&
        ty > h.y - clear - r * 0.4 &&
        ty < h.y + h.h + clear + r * 0.4;
      if (inHouse || nearPath(l, room, tx, ty, s * 0.9 + r * 0.6)) continue;
      if (rng.chance(0.12)) continue;
      trees.push({ x: tx, y: ty, r, seed: rng.next() });
    }
  }
  // bushes hugging the walls, away from openings
  for (let i = 0; i < 10; i++) {
    const side = rng.int(0, 3);
    const along = rng.next();
    const x = side < 2 ? h.x + along * h.w : side === 2 ? h.x - s * 0.55 : h.x + h.w + s * 0.55;
    const y = side >= 2 ? h.y + along * h.h : side === 0 ? h.y - s * 0.55 : h.y + h.h + s * 0.55;
    const blocked = room.openings.some((o) => {
      const ox = l.ox + (o.x + 0.5) * s;
      const oy = l.oy + (o.y + 0.5) * s;
      return Math.hypot(ox - x, oy - y) < s * 1.6;
    });
    if (!blocked) trees.push({ x, y, r: s * (0.28 + rng.next() * 0.15), seed: rng.next() });
  }
  trees.sort((a, b) => a.y - b.y);
  for (const t of trees) drawTree(c, t);
};

const drawTree = (c: CanvasRenderingContext2D, t: Tree) => {
  const rng = createRng(Math.floor(t.seed * 1e9));
  // shadow cast down-right (moon is up-left)
  c.fillStyle = 'rgba(0,0,0,0.38)';
  c.beginPath();
  c.ellipse(t.x + t.r * 0.35, t.y + t.r * 0.45, t.r * 1.05, t.r * 0.9, 0, 0, Math.PI * 2);
  c.fill();
  const lobes = 6;
  const layers: Array<[string, number, number]> = [
    ['#0c2219', 1, 0],
    ['#143526', 0.82, -0.12],
    ['#1d4a33', 0.58, -0.25],
  ];
  for (const [color, scale, shift] of layers) {
    c.fillStyle = color;
    c.beginPath();
    for (let i = 0; i < lobes; i++) {
      const a = (i / lobes) * Math.PI * 2 + t.seed * 6;
      const lr = t.r * scale * (0.5 + rng.next() * 0.2);
      const lx = t.x + Math.cos(a) * t.r * scale * 0.5 + shift * t.r;
      const ly = t.y + Math.sin(a) * t.r * scale * 0.5 + shift * t.r;
      c.moveTo(lx + lr, ly);
      c.arc(lx, ly, lr, 0, Math.PI * 2);
    }
    c.fill();
  }
  // moonlit highlight
  c.fillStyle = 'rgba(160,210,180,0.12)';
  c.beginPath();
  c.arc(t.x - t.r * 0.35, t.y - t.r * 0.38, t.r * 0.3, 0, Math.PI * 2);
  c.fill();
};

const drawHouseShadow = (c: CanvasRenderingContext2D, l: Layout) => {
  const h = houseRect(l);
  const s = l.size;
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.7)';
  c.shadowBlur = s * 0.8;
  c.shadowOffsetX = s * 0.3;
  c.shadowOffsetY = s * 0.4;
  c.fillStyle = '#000';
  c.fillRect(h.x, h.y, h.w, h.h);
  c.restore();
};

// ---------- inside ----------

const drawFloor = (c: CanvasRenderingContext2D, l: Layout, rng: Rng, wood: string[]) => {
  const s = l.size;
  const x0 = l.ox + s;
  const y0 = l.oy + s;
  const w = s * (COLS - 2);
  const h = s * (ROWS - 2);
  c.save();
  c.beginPath();
  c.rect(x0, y0, w, h);
  c.clip();
  const bh = s / 3;
  for (let y = y0; y < y0 + h; y += bh) {
    let x = x0 - rng.next() * s * 2;
    while (x < x0 + w) {
      const len = s * (1.6 + rng.next() * 2.2);
      c.fillStyle = rng.pick(wood);
      c.fillRect(x, y, len, bh);
      // grain
      c.strokeStyle = 'rgba(30,16,8,0.22)';
      c.lineWidth = 0.7;
      for (let g = 0; g < 2; g++) {
        const gy = y + bh * (0.3 + rng.next() * 0.4);
        c.beginPath();
        c.moveTo(x + 2, gy);
        c.bezierCurveTo(x + len * 0.3, gy + 1.2, x + len * 0.6, gy - 1.2, x + len - 2, gy);
        c.stroke();
      }
      // subtle top highlight and seams
      c.fillStyle = 'rgba(255,220,180,0.05)';
      c.fillRect(x, y, len, 1);
      c.fillStyle = 'rgba(20,10,5,0.55)';
      c.fillRect(x + len - 1, y, 1, bh);
      x += len;
    }
    c.fillStyle = 'rgba(20,10,5,0.45)';
    c.fillRect(x0, y + bh - 1, w, 1);
  }
  c.restore();
};

// Square parquet panels mark the build grid in the parlour. The bedroom
// keeps its long cherry boards. Both surfaces are baked into the room cache.
const drawParquet = (c: CanvasRenderingContext2D, l: Layout) => {
  const s = l.size;
  if (s < 3) return;
  c.save();
  const oak = ['#74513b', '#694934', '#78563e', '#70513b'];
  for (let row = 1; row < ROWS - 1; row++) {
    for (let col = 1; col < COLS - 1; col++) {
      c.save();
      c.translate(l.ox + (col + 0.5) * s, l.oy + (row + 0.5) * s);
      if ((row + col) % 2) c.rotate(Math.PI / 2);
      const step = s / 4;
      for (let i = 0; i < 4; i++) {
        const y = -s / 2 + i * step;
        c.fillStyle = oak[(i + row * 3 + col) % 4] ?? '#70513b';
        c.fillRect(-s / 2 + 0.5, y + 0.5, s - 1, step - 0.5);
        c.strokeStyle = 'rgba(52,29,20,.20)';
        c.lineWidth = 0.7;
        c.beginPath();
        c.moveTo(-s * 0.44, y + step * 0.53);
        c.quadraticCurveTo(s * 0.08, y + step * 0.20, s * 0.42, y + step * 0.62);
        c.stroke();
      }
      c.restore();
    }
  }
  c.restore();
};

const drawRug = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, s: number, base: string, trim: string) => {
  c.fillStyle = 'rgba(0,0,0,0.25)';
  c.fillRect(x + s * 0.05, y + s * 0.06, w, h);
  c.fillStyle = base;
  c.fillRect(x, y, w, h);
  c.strokeStyle = trim;
  c.lineWidth = Math.max(1.5, s * 0.06);
  c.strokeRect(x + s * 0.15, y + s * 0.15, w - s * 0.3, h - s * 0.3);
  c.lineWidth = Math.max(1, s * 0.025);
  c.strokeRect(x + s * 0.27, y + s * 0.27, w - s * 0.54, h - s * 0.54);
  // diamond motif
  c.beginPath();
  const cx = x + w / 2;
  const cy = y + h / 2;
  c.moveTo(cx, y + s * 0.4);
  c.lineTo(x + w - s * 0.4, cy);
  c.lineTo(cx, y + h - s * 0.4);
  c.lineTo(x + s * 0.4, cy);
  c.closePath();
  c.stroke();
  // fringe
  c.strokeStyle = 'rgba(230,210,170,0.5)';
  c.lineWidth = 1;
  for (let fx = x + 2; fx < x + w - 1; fx += 3) {
    c.beginPath();
    c.moveTo(fx, y);
    c.lineTo(fx, y - s * 0.06);
    c.moveTo(fx, y + h);
    c.lineTo(fx, y + h + s * 0.06);
    c.stroke();
  }
};

const drawRugs = (c: CanvasRenderingContext2D, l: Layout, room: Room) => {
  const s = l.size;
  // a big rug under the bed
  const rx = Math.max(1, room.bed.x - 1);
  const ry = Math.max(1, room.bed.y - 1);
  const rw = Math.min(COLS - 1 - rx, 3);
  const rh = Math.min(ROWS - 1 - ry, 3);
  const upstairs = room.floor === 2;
  drawRug(
    c,
    l.ox + rx * s + s * 0.1,
    l.oy + ry * s + s * 0.1,
    rw * s - s * 0.2,
    rh * s - s * 0.2,
    s,
    upstairs ? '#1f3d4a' : '#5a1e2a',
    upstairs ? '#b7c9a8' : '#c4944a'
  );
  // a runner by the first door
  const door = room.openings.find((o) => o.kind === 'door');
  if (door) {
    const ex = door.x - door.ox;
    const ey = door.y - door.oy;
    const horiz = door.oy === 0;
    const len = 2;
    const x = horiz ? (door.ox < 0 ? ex : ex - len + 1) : ex;
    const y = horiz ? ey : door.oy < 0 ? ey : ey - len + 1;
    const w = horiz ? len : 1;
    const h = horiz ? 1 : len;
    drawRug(c, l.ox + x * s + s * 0.12, l.oy + y * s + s * 0.12, w * s - s * 0.24, h * s - s * 0.24, s * 0.7, '#1e3b3a', '#9fbfa8');
  }
};

// Project the four window panes across the floor, beneath furniture and route markers.
const drawWindowLight = (c: CanvasRenderingContext2D, l: Layout, room: Room) => {
  const s = l.size;
  if (s <= 0) return;
  c.save();
  c.beginPath();
  c.rect(l.ox + s, l.oy + s, (COLS - 2) * s, (ROWS - 2) * s);
  c.clip();
  for (const o of room.openings) {
    if (o.kind !== 'window') continue;
    c.save();
    c.translate(l.ox + (o.x + 0.5 - o.ox * 0.5) * s, l.oy + (o.y + 0.5 - o.oy * 0.5) * s);
    c.transform(-o.oy, o.ox, -o.ox - o.oy * 0.18, -o.oy + o.ox * 0.18, 0, 0);
    const reach = (room.floor === 2 ? 3.1 : 2.2) * s;
    const light = c.createLinearGradient(0, 0, 0, reach);
    light.addColorStop(0, room.floor === 2 ? 'rgba(163,203,255,.35)' : 'rgba(255,217,153,.28)');
    light.addColorStop(1, 'rgba(171,204,236,0)');
    c.fillStyle = light;
    for (const x of [-0.4, 0.04]) {
      c.fillRect(x * s, 0, 0.36 * s, reach * 0.39);
      c.fillRect(x * s, reach * 0.43, 0.36 * s, reach * 0.57);
    }
    c.restore();
  }
  c.restore();
};

/** Ambient shadow where the floor meets the walls. */
const drawWallShade = (c: CanvasRenderingContext2D, l: Layout) => {
  const s = l.size;
  const x0 = l.ox + s;
  const y0 = l.oy + s;
  const w = s * (COLS - 2);
  const h = s * (ROWS - 2);
  const d = s * 0.45;
  const edges: Array<[number, number, number, number, number, number, number, number]> = [
    [x0, y0, x0, y0 + d, x0, y0, w, d],
    [x0, y0 + h, x0, y0 + h - d, x0, y0 + h - d, w, d],
    [x0, y0, x0 + d, y0, x0, y0, d, h],
    [x0 + w, y0, x0 + w - d, y0, x0 + w - d, y0, d, h],
  ];
  for (const [ax, ay, bx, by, rx, ry, rw, rh] of edges) {
    const g = c.createLinearGradient(ax, ay, bx, by);
    g.addColorStop(0, 'rgba(0,0,0,0.5)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(rx, ry, rw, rh);
  }
};

const drawWalls = (c: CanvasRenderingContext2D, l: Layout) => {
  const s = l.size;
  const h = houseRect(l);
  c.save();
  c.beginPath();
  c.rect(h.x, h.y, h.w, h.h);
  c.rect(h.x + s, h.y + s, h.w - 2 * s, h.h - 2 * s);
  c.clip('evenodd');
  // Two staggered courses run along each face. The room cache holds the
  // mortar, chipped edges and mineral flecks across animation frames.
  c.fillStyle = '#303032';
  c.fillRect(h.x, h.y, h.w, h.h);
  const stones = ['#66625c', '#5a5958', '#646361', '#605c57', '#585759'];
  const rng = createRng('foundation');
  const origins = [
    [h.x, h.y, 0, COLS], [h.x + h.w, h.y, Math.PI / 2, ROWS],
    [h.x + h.w, h.y + h.h, Math.PI, COLS], [h.x, h.y + h.h, -Math.PI / 2, ROWS],
  ];
  for (const [x, y, angle, length] of origins as [number, number, number, number][]) {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.scale(s, s);
    for (let course = 0; course < 2; course++) {
      const top = 0.08 + course * 0.43;
      const first = course === 0 ? 0 : -0.56;
      for (let start = first; start < length; start += 1.16) {
        const left = Math.max(0, start + 0.025);
        const right = Math.min(length, start + 1.13);
        if (right - left < 0.08) continue;
        const bottom = top + 0.39;
        c.fillStyle = rng.pick(stones);
        c.beginPath();
        c.moveTo(left + 0.055, top); c.lineTo(right - 0.06, top);
        c.lineTo(right, top + 0.055); c.lineTo(right - 0.015, bottom - 0.035);
        c.lineTo(right - 0.065, bottom); c.lineTo(left, bottom - 0.02);
        c.lineTo(left, top + 0.06); c.closePath(); c.fill();
        c.fillStyle = 'rgba(222,216,190,.25)';
        c.fillRect(left + 0.065, top + 0.012, right - left - 0.13, 0.024);
        c.fillStyle = 'rgba(27,25,31,.33)';
        c.fillRect(left + 0.035, bottom - 0.045, right - left - 0.09, 0.04);
        for (let j = 0; j < 5; j++) {
          c.fillStyle = j % 2 ? '#ffffff12' : '#1b192221';
          c.fillRect(left + rng.next() * (right - left - 0.07), top + 0.07 + rng.next() * 0.21, 0.045, 0.022);
        }
      }
    }
    c.restore();
  }
  c.restore();
  // corner posts
  c.fillStyle = '#3a2b24';
  for (const [x, y] of [
    [0, 0],
    [COLS - 1, 0],
    [0, ROWS - 1],
    [COLS - 1, ROWS - 1],
  ] as const) {
    c.fillRect(h.x + x * s + s * 0.08, h.y + y * s + s * 0.08, s * 0.84, s * 0.84);
    c.strokeStyle = '#5a463a';
    c.lineWidth = 1;
    c.strokeRect(h.x + x * s + s * 0.08, h.y + y * s + s * 0.08, s * 0.84, s * 0.84);
  }
  // moonlit outer rim (top-left) and inner edge
  c.strokeStyle = 'rgba(200,230,215,0.18)';
  c.lineWidth = 1.5;
  c.beginPath();
  c.moveTo(h.x, h.y + h.h);
  c.lineTo(h.x, h.y);
  c.lineTo(h.x + h.w, h.y);
  c.stroke();
  c.strokeStyle = 'rgba(0,0,0,0.6)';
  c.strokeRect(h.x + s, h.y + s, h.w - 2 * s, h.h - 2 * s);
};

const drawOpenings = (c: CanvasRenderingContext2D, l: Layout, room: Room) => {
  const s = l.size;
  for (const o of room.openings) {
    const horiz = o.oy !== 0;
    const px = l.ox + o.x * s;
    const py = l.oy + o.y * s;
    if (o.kind === 'stairs') {
      drawStairwell(c, px, py, s);
    } else if (o.kind === 'door') {
      c.save();
      c.translate(px + s / 2, py + s / 2);
      c.rotate(Math.atan2(o.ox, -o.oy));
      c.scale(s / 32, s / 32);
      c.translate(-16, -16);
      // An arched casing and light sill distinguish an opening at board scale.
      const arch = (left: number, right: number, base: number, crown: number) => {
        const shoulder = crown + (right - left) * 0.32;
        c.beginPath(); c.moveTo(left, base); c.lineTo(left, shoulder);
        c.bezierCurveTo(left, crown - 2, right, crown - 2, right, shoulder);
        c.lineTo(right, base); c.closePath(); c.fill();
      };
      c.fillStyle = '#33232a'; arch(1, 31, 31, 1);
      c.fillStyle = '#c49a68'; arch(3, 29, 30, 3);
      const oak = c.createLinearGradient(5, 5, 26, 25);
      oak.addColorStop(0, '#b67c4b'); oak.addColorStop(0.5, '#895437'); oak.addColorStop(1, '#68432f');
      c.fillStyle = oak; arch(5, 27, 29, 5);
      for (const y of [11, 20]) {
        for (const x of [8, 17]) {
          c.fillStyle = '#593824'; c.fillRect(x, y, 7, 7);
          c.fillStyle = '#b88051'; c.fillRect(x + 1, y + 1, 5, 5);
          c.fillStyle = '#835638'; c.fillRect(x + 1, y + 2, 4, 4);
        }
      }
      c.fillStyle = '#493832'; c.fillRect(23, 15, 3, 6);
      c.fillStyle = '#ffda85'; c.beginPath(); c.arc(24, 17, 1.65, 0, Math.PI * 2); c.fill();
      c.fillStyle = '#cfb084'; c.fillRect(2, 29, 28, 2);
      c.restore();
    } else {
      c.fillStyle = '#16100c';
      c.fillRect(px + s * 0.06, py + s * 0.06, s * 0.88, s * 0.88);
      const g = c.createLinearGradient(px, py, px + s, py + s);
      g.addColorStop(0, '#9fc3d8');
      g.addColorStop(0.5, '#4f7591');
      g.addColorStop(1, '#2a4256');
      c.fillStyle = g;
      c.fillRect(px + s * 0.16, py + s * 0.16, s * 0.68, s * 0.68);
      c.fillStyle = '#16100c';
      c.fillRect(px + s * 0.47, py + s * 0.16, s * 0.06, s * 0.68);
      c.fillRect(px + s * 0.16, py + s * 0.47, s * 0.68, s * 0.06);
      // reflection
      c.fillStyle = 'rgba(255,255,255,0.25)';
      c.beginPath();
      c.moveTo(px + s * 0.2, py + s * 0.42);
      c.lineTo(px + s * 0.42, py + s * 0.2);
      c.lineTo(px + s * 0.42, py + s * 0.28);
      c.lineTo(px + s * 0.28, py + s * 0.42);
      c.fill();
      // curtains gathered on the room side of the window
      const ex = px - o.ox * s;
      const ey = py - o.oy * s;
      const depth = s * 0.16;
      c.fillStyle = '#2f5a55';
      if (horiz) {
        const y = o.oy < 0 ? ey : ey + s - depth;
        c.fillRect(ex + s * 0.02, y, s * 0.22, depth);
        c.fillRect(ex + s * 0.76, y, s * 0.22, depth);
      } else {
        const x = o.ox < 0 ? ex : ex + s - depth;
        c.fillRect(x, ey + s * 0.02, depth, s * 0.22);
        c.fillRect(x, ey + s * 0.76, depth, s * 0.22);
      }
    }
  }
};

/** Upstairs: the top of the staircase, a dark well with steps going down. */
const drawStairwell = (c: CanvasRenderingContext2D, px: number, py: number, s: number) => {
  c.fillStyle = '#0a0708';
  c.fillRect(px + s * 0.04, py + s * 0.04, s * 0.92, s * 0.92);
  for (let i = 0; i < 5; i++) {
    const shade = 90 - i * 16;
    c.fillStyle = `rgb(${shade},${Math.round(shade * 0.68)},${Math.round(shade * 0.48)})`;
    c.fillRect(px + s * 0.08, py + s * 0.08 + i * s * 0.17, s * 0.84, s * 0.12);
  }
  // banister rails
  c.fillStyle = '#3a2418';
  c.fillRect(px, py, s * 0.07, s);
  c.fillRect(px + s * 0.93, py, s * 0.07, s);
  c.strokeStyle = 'rgba(0,0,0,0.6)';
  c.lineWidth = 1;
  c.strokeRect(px + s * 0.04, py + s * 0.04, s * 0.92, s * 0.92);
};

/** Downstairs: the foot of the staircase going up (you'll climb it after wave 1). */
const drawStairsUp = (c: CanvasRenderingContext2D, l: Layout, x: number, y: number) => {
  const s = l.size;
  const px = l.ox + x * s;
  const py = l.oy + y * s;
  c.fillStyle = 'rgba(0,0,0,0.4)';
  c.fillRect(px + s * 0.1, py + s * 0.14, s, s);
  for (let i = 0; i < 5; i++) {
    const light = 70 + i * 14;
    c.fillStyle = `rgb(${light},${Math.round(light * 0.66)},${Math.round(light * 0.45)})`;
    c.fillRect(px + s * 0.04, py + s * 0.04 + i * s * 0.185, s * 0.92, s * 0.17);
    c.fillStyle = 'rgba(0,0,0,0.35)';
    c.fillRect(px + s * 0.04, py + s * 0.04 + i * s * 0.185 + s * 0.15, s * 0.92, s * 0.025);
  }
  c.fillStyle = '#7a2f3a';
  c.fillRect(px + s * 0.3, py + s * 0.04, s * 0.4, s * 0.92);
  c.fillStyle = '#3a2418';
  c.fillRect(px, py, s * 0.07, s);
  c.fillRect(px + s * 0.93, py, s * 0.07, s);
  // a little "up" arrow worn into the runner
  c.fillStyle = 'rgba(243,234,215,0.45)';
  c.beginPath();
  c.moveTo(px + s * 0.5, py + s * 0.2);
  c.lineTo(px + s * 0.38, py + s * 0.36);
  c.lineTo(px + s * 0.62, py + s * 0.36);
  c.fill();
};

// ---------- animated outdoor life ----------

type Firefly = { x: number; y: number; phase: number; speed: number };
let flies: Firefly[] = [];
let fliesKey = '';

/** Fireflies and drifting fog outside the house. Cheap enough to draw every frame. */
export const drawOutdoorLife = (c: CanvasRenderingContext2D, l: Layout, room: Room, now: number, still: boolean) => {
  const h = houseRect(l);
  const key = `${room.dateKey}:${l.w}x${l.h}`;
  if (key !== fliesKey) {
    fliesKey = key;
    const rng = createRng(`flies:${key}`);
    flies = [];
    for (let i = 0; i < 40 && flies.length < 22; i++) {
      const x = rng.next() * l.w;
      const y = rng.next() * l.h;
      if (x > h.x - 4 && x < h.x + h.w + 4 && y > h.y - 4 && y < h.y + h.h + 4) continue;
      flies.push({ x, y, phase: rng.next() * Math.PI * 2, speed: 0.6 + rng.next() });
    }
  }
  const t = still ? 0 : now / 1000;
  // fog banks drifting across the clearing
  for (let i = 0; i < 3; i++) {
    const fx = ((((t * 0.012 * (i + 1) + i * 0.37) % 1.4) - 0.2) * l.w);
    const fy = l.h * (0.2 + i * 0.3);
    const r = Math.max(l.w, l.h) * 0.35;
    const g = c.createRadialGradient(fx, fy, 0, fx, fy, r);
    g.addColorStop(0, 'rgba(190,220,205,0.07)');
    g.addColorStop(1, 'rgba(190,220,205,0)');
    c.fillStyle = g;
    c.beginPath();
    c.ellipse(fx, fy, r, r * 0.4, 0, 0, Math.PI * 2);
    c.fill();
  }
  for (const f of flies) {
    const blink = Math.max(0, Math.sin(t * f.speed * 1.7 + f.phase));
    if (blink < 0.05) continue;
    const x = f.x + Math.sin(t * 0.4 * f.speed + f.phase) * l.size * 0.6;
    const y = f.y + Math.cos(t * 0.5 * f.speed + f.phase) * l.size * 0.4;
    const r = l.size * 0.22;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(214,255,122,${0.85 * blink})`);
    g.addColorStop(1, 'rgba(214,255,122,0)');
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
};
