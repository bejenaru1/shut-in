import type { Histograms, RunRecord } from './api';

const PENALTY_STEP = 10_000;
const CLEAR_STEP = 10_000;
const BUCKETS = 8;

const bucket = (ms: number, step: number) => Math.min(BUCKETS - 1, Math.floor(ms / step));

/** Buckets every ranked run of the day into two small histograms. */
export const buildHistograms = (runs: RunRecord[], mine: RunRecord | null): Histograms => {
  const penalty = new Array<number>(BUCKETS).fill(0);
  const clear = new Array<number>(BUCKETS).fill(0);
  for (const r of runs) {
    const p = bucket(r.penaltyMs, PENALTY_STEP);
    const c = bucket(r.clearMs, CLEAR_STEP);
    penalty[p] = (penalty[p] ?? 0) + 1;
    clear[c] = (clear[c] ?? 0) + 1;
  }
  return {
    penaltyStep: PENALTY_STEP,
    clearStep: CLEAR_STEP,
    penalty,
    clear,
    minePenalty: mine ? bucket(mine.penaltyMs, PENALTY_STEP) : null,
    mineClear: mine ? bucket(mine.clearMs, CLEAR_STEP) : null,
  };
};

export const streakTitle = (streak: number): string =>
  streak >= 14 ? 'Dawn' : streak >= 7 ? 'Lighthouse' : streak >= 3 ? 'Lantern' : 'Candle';
