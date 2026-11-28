import { createRng } from '../../shared/game/rng';
import { drawGhostShape } from './render';

/**
 * Side-view animated night scene for the feed post: moon, clouds, stars,
 * layered forest, an old house with one lit window, chimney smoke, fog,
 * fireflies, bats and ghosts drifting toward the house.
 */

type Star = { x: number; y: number; r: number; phase: number };
type Cloud = { x: number; y: number; s: number; speed: number };
type Fly = { x: number; y: number; phase: number; speed: number };
type Pine = { x: number; h: number; w: number; sway: number };

export type SceneOptions = {
  ghosts: number;
  avatar: () => HTMLImageElement | null;
  seed: string;
};

const SKY_TOP = '#13192c';
const SKY_MID = '#354059';
const SKY_LOW = '#ae827d';
const MOON = '#efe6cf';
const HILL = '#14292c';
const PINE_FAR = '#10221f';
const PINE_MID = '#0b1a17';
const GROUND = '#07110e';
const HOUSE = '#1a1214';
const ROOF = '#0f0a0c';
const WINDOW_WARM = '#ffb36b';
const GHOST_TINT = 'rgba(216,240,230,';

export const createNightScene = (canvas: HTMLCanvasElement, opts: SceneOptions) => {
  const c = canvas.getContext('2d');
  const rng = createRng(`scene:${opts.seed}`);
  const still = (() => {
    try {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  })();
  const stars: Star[] = Array.from({ length: 90 }, () => ({
    x: rng.next(),
    y: rng.next() * 0.62,
    r: 0.4 + rng.next() * 1.2,
    phase: rng.next() * Math.PI * 2,
  }));
  const clouds: Cloud[] = Array.from({ length: 4 }, (_, i) => ({
    x: rng.next(),
    y: 0.08 + i * 0.09 + rng.next() * 0.05,
    s: 0.7 + rng.next() * 0.8,
    speed: 0.004 + rng.next() * 0.006,
  }));
  const flies: Fly[] = Array.from({ length: 18 }, () => ({
    x: rng.next(),
    y: 0.7 + rng.next() * 0.25,
    phase: rng.next() * Math.PI * 2,
    speed: 0.5 + rng.next(),
  }));
  const farPines: Pine[] = Array.from({ length: 34 }, (_, i) => ({
    x: i / 33 + (rng.next() - 0.5) * 0.03,
    h: 0.1 + rng.next() * 0.08,
    w: 0.035 + rng.next() * 0.02,
    sway: rng.next() * Math.PI * 2,
  }));
  const midPines: Pine[] = Array.from({ length: 14 }, (_, i) => ({
    x: i / 13 + (rng.next() - 0.5) * 0.05,
    h: 0.2 + rng.next() * 0.14,
    w: 0.07 + rng.next() * 0.04,
    sway: rng.next() * Math.PI * 2,
  }));

  let w = 1;
  let h = 1;
  const resize = () => {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    w = Math.max(1, rect.width);
    h = Math.max(1, rect.height);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    c?.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  const pine = (x: number, base: number, ph: number, pw: number, color: string, lean: number) => {
    if (!c) return;
    c.fillStyle = color;
    c.beginPath();
    const tiers = 4;
    for (let t = 0; t < tiers; t++) {
      const ty = base - (ph * t) / tiers;
      const tw = pw * (1 - t / (tiers + 0.6));
      const top = base - (ph * (t + 1.35)) / tiers;
      c.moveTo(x - tw / 2, ty);
      c.lineTo(x + lean * (t + 1), top);
      c.lineTo(x + tw / 2, ty);
    }
    c.fill();
    c.fillRect(x - pw * 0.05, base - ph * 0.08, pw * 0.1, ph * 0.1);
  };

  const draw = (now: number) => {
    if (!c) return;
    const t = still ? 0 : now / 1000;
    const ground = h * 0.88;

    // sky
    const sky = c.createLinearGradient(0, 0, 0, ground);
    sky.addColorStop(0, SKY_TOP);
    sky.addColorStop(0.55, SKY_MID);
    sky.addColorStop(1, SKY_LOW);
    c.fillStyle = sky;
    c.fillRect(0, 0, w, h);

    // stars
    for (const s of stars) {
      const a = 0.35 + 0.65 * Math.abs(Math.sin(t * 0.8 + s.phase));
      c.fillStyle = `rgba(239,230,207,${a})`;
      c.beginPath();
      c.arc(s.x * w, s.y * ground, s.r, 0, Math.PI * 2);
      c.fill();
    }

    // moon with halo
    const mx = w * 0.74;
    const my = h * 0.23;
    const mr = Math.min(w, h) * 0.115;
    const halo = c.createRadialGradient(mx, my, mr * 0.8, mx, my, mr * 4);
    halo.addColorStop(0, 'rgba(239,230,207,0.28)');
    halo.addColorStop(1, 'rgba(239,230,207,0)');
    c.fillStyle = halo;
    c.fillRect(mx - mr * 4, my - mr * 4, mr * 8, mr * 8);
    c.fillStyle = MOON;
    c.beginPath();
    c.arc(mx, my, mr, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = 'rgba(180,168,140,0.35)';
    for (const [dx, dy, r] of [
      [-0.3, -0.2, 0.18],
      [0.25, 0.1, 0.12],
      [-0.05, 0.35, 0.1],
      [0.35, -0.35, 0.07],
    ] as const) {
      c.beginPath();
      c.arc(mx + dx * mr, my + dy * mr, r * mr, 0, Math.PI * 2);
      c.fill();
    }

    // clouds
    for (const cl of clouds) {
      const x = (((cl.x + t * cl.speed) % 1.4) - 0.2) * w;
      const y = cl.y * h;
      const s = cl.s * Math.min(w, h) * 0.12;
      c.fillStyle = 'rgba(20,38,44,0.85)';
      for (const [dx, dy, r] of [
        [0, 0, 1],
        [0.9, 0.15, 0.75],
        [-0.85, 0.2, 0.7],
        [0.35, -0.35, 0.65],
      ] as const) {
        c.beginPath();
        c.ellipse(x + dx * s, y + dy * s, r * s * 1.4, r * s * 0.7, 0, 0, Math.PI * 2);
        c.fill();
      }
      c.strokeStyle = 'rgba(239,230,207,0.12)';
      c.lineWidth = 1.5;
      c.beginPath();
      c.ellipse(x, y - s * 0.05, s * 1.4, s * 0.7, 0, Math.PI * 1.1, Math.PI * 1.9);
      c.stroke();
    }

    // far hills and pines
    c.fillStyle = HILL;
    c.beginPath();
    c.moveTo(0, ground);
    for (let i = 0; i <= 12; i++) {
      const x = (i / 12) * w;
      c.lineTo(x, ground - h * (0.18 + 0.06 * Math.sin(i * 1.7)));
    }
    c.lineTo(w, ground);
    c.fill();
    for (const p of farPines) {
      pine(p.x * w, ground - h * 0.12, p.h * h, p.w * w, PINE_FAR, 0);
    }

    // house
    const hx = w * 0.38;
    const hs = Math.min(w * 0.74, h * 0.90);
    drawHouse(c, hx, ground, hs, t, opts.avatar());

    // mid pines (sway gently)
    for (const p of midPines) {
      const x = p.x * w;
      if (Math.abs(x - hx) < hs * 0.55) continue;
      const lean = Math.sin(t * 0.6 + p.sway) * w * 0.002;
      pine(x, ground + h * 0.02, p.h * h * 1.6, p.w * w * 1.3, PINE_MID, lean);
    }

    // ground
    c.fillStyle = GROUND;
    c.fillRect(0, ground, w, h - ground);
    c.fillStyle = PINE_MID;
    for (let i = 0; i < 70; i++) {
      const x = (i / 70) * w;
      const gh = 4 + ((i * 37) % 9);
      c.beginPath();
      c.moveTo(x, ground + 1);
      c.lineTo(x + 3 + Math.sin(t + i) * 1.5, ground - gh);
      c.lineTo(x + 6, ground + 1);
      c.fill();
    }

    // ghosts drifting toward the house
    for (let i = 0; i < opts.ghosts; i++) {
      const loop = 14 + i * 3;
      const p = ((t + i * 5.3) % loop) / loop; // 0..1
      const startX = w * 1.05 - (i % 2) * w * 0.1;
      const endX = hx + hs * 0.55;
      const x = startX + (endX - startX) * p;
      const y = ground - h * (0.18 + 0.1 * i) + Math.sin(t * 1.6 + i) * h * 0.025;
      const fade = p < 0.15 ? p / 0.15 : p > 0.85 ? (1 - p) / 0.15 : 1;
      drawGhostShape(c, x, y, Math.min(w, h) * (0.11 - i * 0.012), i === 2 ? 'shade' : 'wisp', now, {
        alpha: 0.75 * fade,
      });
    }

    // fog
    for (let i = 0; i < 4; i++) {
      const fx = (((t * (0.01 + i * 0.004) + i * 0.27) % 1.3) - 0.15) * w;
      const fy = ground - h * 0.02 + i * h * 0.03;
      const fr = w * 0.35;
      const g = c.createRadialGradient(fx, fy, 0, fx, fy, fr);
      g.addColorStop(0, `${GHOST_TINT}0.10)`);
      g.addColorStop(1, `${GHOST_TINT}0)`);
      c.fillStyle = g;
      c.beginPath();
      c.ellipse(fx, fy, fr, fr * 0.22, 0, 0, Math.PI * 2);
      c.fill();
    }

    // fireflies
    for (const f of flies) {
      const blink = Math.max(0, Math.sin(t * f.speed * 2 + f.phase));
      if (blink < 0.05) continue;
      const x = (f.x + Math.sin(t * 0.3 * f.speed + f.phase) * 0.03) * w;
      const y = (f.y + Math.cos(t * 0.4 * f.speed + f.phase) * 0.02) * h;
      const g = c.createRadialGradient(x, y, 0, x, y, 7);
      g.addColorStop(0, `rgba(214,255,122,${0.9 * blink})`);
      g.addColorStop(1, 'rgba(214,255,122,0)');
      c.fillStyle = g;
      c.fillRect(x - 7, y - 7, 14, 14);
    }

    // a couple of bats crossing the moon now and then
    for (let i = 0; i < 2; i++) {
      const p = ((t * 0.05 + i * 0.5) % 1.6) - 0.3;
      if (p < -0.1 || p > 1.1) continue;
      const bx = p * w;
      const by = my + Math.sin(p * 9 + i) * mr * 1.2 + i * mr;
      const flap = Math.sin(t * 14 + i) * 0.6;
      const bs = Math.min(w, h) * 0.018;
      c.strokeStyle = '#05100e';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(bx - bs * 1.6, by - bs * flap);
      c.quadraticCurveTo(bx - bs * 0.6, by + bs * 0.4, bx, by);
      c.quadraticCurveTo(bx + bs * 0.6, by + bs * 0.4, bx + bs * 1.6, by - bs * flap);
      c.stroke();
    }

    // vignette
    const v = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.8);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.55)');
    c.fillStyle = v;
    c.fillRect(0, 0, w, h);
  };

  return { resize, draw, still };
};

/** Crooked old two-storey house; one window lit with the player inside. */
const drawHouse = (
  c: CanvasRenderingContext2D,
  cx: number,
  ground: number,
  s: number,
  t: number,
  avatar: HTMLImageElement | null
) => {
  const bw = s * 0.62;
  const bh = s * 0.5;
  const left = cx - bw / 2;
  const top = ground - bh;
  const lean = s * 0.02;

  // smoke from the chimney
  const chx = left + bw * 0.74;
  const chTop = top - s * 0.3;
  for (let i = 0; i < 6; i++) {
    const p = (t * 0.25 + i / 6) % 1;
    const r = s * (0.03 + p * 0.07);
    c.fillStyle = `rgba(180,190,185,${0.18 * (1 - p)})`;
    c.beginPath();
    c.arc(chx + Math.sin(p * 5 + i) * s * 0.04 + p * s * 0.12, chTop - p * s * 0.45, r, 0, Math.PI * 2);
    c.fill();
  }

  // body (slightly crooked)
  c.fillStyle = HOUSE;
  c.beginPath();
  c.moveTo(left, ground);
  c.lineTo(left + lean, top);
  c.lineTo(left + bw + lean * 0.5, top + s * 0.01);
  c.lineTo(left + bw, ground);
  c.closePath();
  c.fill();
  // siding lines
  c.strokeStyle = 'rgba(255,255,255,0.035)';
  c.lineWidth = 1;
  for (let y = top + s * 0.04; y < ground; y += s * 0.035) {
    c.beginPath();
    c.moveTo(left + 2, y);
    c.lineTo(left + bw - 2, y);
    c.stroke();
  }

  // chimney
  c.fillStyle = ROOF;
  c.fillRect(chx - s * 0.035, chTop, s * 0.07, s * 0.22);

  // roof with overhang
  c.fillStyle = ROOF;
  c.beginPath();
  c.moveTo(left - s * 0.07, top + s * 0.02);
  c.lineTo(cx + lean * 1.5, top - s * 0.34);
  c.lineTo(left + bw + s * 0.07, top + s * 0.03);
  c.closePath();
  c.fill();
  // moonlit roof edge
  c.strokeStyle = 'rgba(239,230,207,0.22)';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(cx + lean * 1.5, top - s * 0.34);
  c.lineTo(left + bw + s * 0.07, top + s * 0.03);
  c.stroke();

  // attic round window (dark, with a faint ghost glow)
  c.fillStyle = '#0a0d10';
  c.beginPath();
  c.arc(cx + lean, top - s * 0.12, s * 0.045, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = `rgba(216,240,230,${0.15 + 0.15 * Math.sin(t * 2)})`;
  c.beginPath();
  c.arc(cx + lean, top - s * 0.12, s * 0.03, 0, Math.PI * 2);
  c.fill();

  // lit window with the player
  const wx = left + bw * 0.2;
  const wy = top + bh * 0.18;
  const ww = s * 0.14;
  const wh = s * 0.15;
  const flicker = 0.85 + 0.15 * Math.sin(t * 9) * Math.sin(t * 3.3);
  const glow = c.createRadialGradient(wx + ww / 2, wy + wh / 2, 0, wx + ww / 2, wy + wh / 2, s * 0.5);
  glow.addColorStop(0, `rgba(255,179,107,${0.35 * flicker})`);
  glow.addColorStop(1, 'rgba(255,179,107,0)');
  c.fillStyle = glow;
  c.fillRect(wx - s * 0.5, wy - s * 0.5, s * 1.1, s * 1.1);
  c.fillStyle = WINDOW_WARM;
  c.fillRect(wx, wy, ww, wh);
  if (avatar) {
    c.save();
    c.beginPath();
    c.rect(wx, wy, ww, wh);
    c.clip();
    const iw = ww * 1.05;
    const ih = (avatar.naturalHeight / Math.max(1, avatar.naturalWidth)) * iw;
    c.globalAlpha = 0.92;
    c.drawImage(avatar, wx + (ww - iw) / 2, wy + wh * 0.18, iw, ih);
    c.restore();
  } else {
    // a silhouette peeking out
    c.fillStyle = '#2a170c';
    c.beginPath();
    c.arc(wx + ww * 0.5, wy + wh * 0.72, ww * 0.2, 0, Math.PI * 2);
    c.fill();
    c.fillRect(wx + ww * 0.22, wy + wh * 0.85, ww * 0.56, wh * 0.2);
  }
  c.strokeStyle = HOUSE;
  c.lineWidth = Math.max(2, s * 0.012);
  c.strokeRect(wx, wy, ww, wh);
  c.beginPath();
  c.moveTo(wx + ww / 2, wy);
  c.lineTo(wx + ww / 2, wy + wh * 0.45);
  c.moveTo(wx, wy + wh * 0.45);
  c.lineTo(wx + ww, wy + wh * 0.45);
  c.stroke();

  // boarded-up window
  const bx = left + bw * 0.62;
  c.fillStyle = '#0a0d10';
  c.fillRect(bx, wy, ww, wh);
  c.fillStyle = '#5a3f2a';
  c.save();
  c.translate(bx + ww / 2, wy + wh / 2);
  for (const a of [-0.55, 0.55]) {
    c.save();
    c.rotate(a);
    c.fillRect(-ww * 0.65, -wh * 0.09, ww * 1.3, wh * 0.18);
    c.restore();
  }
  c.restore();

  // door with light underneath
  const dx = left + bw * 0.43;
  const dw = s * 0.1;
  const dh = s * 0.2;
  c.fillStyle = '#0d0809';
  c.fillRect(dx, ground - dh, dw, dh);
  c.fillStyle = `rgba(255,179,107,${0.6 * flicker})`;
  c.fillRect(dx + 2, ground - 3, dw - 4, 2);
  // steps
  c.fillStyle = '#120c0d';
  c.fillRect(dx - s * 0.02, ground - s * 0.012, dw + s * 0.04, s * 0.012);
};
