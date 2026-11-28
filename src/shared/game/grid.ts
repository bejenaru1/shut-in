import { COLS, ROWS, UNIT } from './config';
import type { Dir } from './types';

export const idx = (x: number, y: number): number => y * COLS + x;
export const cellX = (i: number): number => i % COLS;
export const cellY = (i: number): number => Math.floor(i / COLS);

export const inGrid = (x: number, y: number): boolean =>
  x >= 0 && y >= 0 && x < COLS && y < ROWS;

export const isInterior = (x: number, y: number): boolean =>
  x >= 1 && y >= 1 && x <= COLS - 2 && y <= ROWS - 2;

export const centerOf = (i: number): { x: number; y: number } => ({
  x: cellX(i) * UNIT + UNIT / 2,
  y: cellY(i) * UNIT + UNIT / 2,
});

/** Fixed neighbor order (up, right, down, left) keeps the sim deterministic. */
export const DIRS: ReadonlyArray<{ dx: number; dy: number }> = [
  { dx: 0, dy: -1 },
  { dx: 1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: -1, dy: 0 },
];

export const dirDelta = (dir: Dir): { dx: number; dy: number } => {
  switch (dir) {
    case 'up':
      return { dx: 0, dy: -1 };
    case 'down':
      return { dx: 0, dy: 1 };
    case 'left':
      return { dx: -1, dy: 0 };
    case 'right':
      return { dx: 1, dy: 0 };
  }
};

export const dist2 = (ax: number, ay: number, bx: number, by: number) => {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
};
