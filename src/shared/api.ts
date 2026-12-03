import type { Mansion, NightPlan, NightResult, PlanOp } from './game/types';

export type RunRecord = {
  lockMs: number;
  clearMs: number;
  penaltyMs: number;
  gadgets: number;
  /** Set when the try was started after its night ended (on an old post). */
  late?: boolean;
};

export type BestSetup = {
  mansion: Mansion;
  plan: NightPlan;
  lockMs: number;
  username: string;
};

export type Histograms = {
  /** Bucket width in ms. */
  penaltyStep: number;
  clearStep: number;
  penalty: number[];
  clear: number[];
  /** The viewer's bucket indexes, if they have a ranked run. */
  minePenalty: number | null;
  mineClear: number | null;
};

export type InitResponse = {
  type: 'init';
  archive?: boolean;
  scope?: string;
  mansion: Mansion;
  username: string | null;
  attemptsStarted: number;
  maxAttempts: number;
  best: RunRecord | null;
  streak: number;
  players: number;
  yesterday: BestSetup | null;
  /** Tonight's fastest player, for the feed card. */
  leader?: { username: string; lockMs: number } | null;
  /** True when running outside Reddit (local preview). */
  local: boolean;
};

/**
 * Starting a try locks in the ground-floor build. If this try was already started
 * with a different build (e.g. after a reload), `ops` is the build the server kept.
 */
export type StartRequest = { dateKey: string; attemptId: string; ops: PlanOp[] };
export type StartResponse =
  | { ok: true; attempt: number; attemptsStarted: number; ops: PlanOp[] }
  | { ok: false; message: string };

/** Facing wave 2 locks in what you carried and the upstairs build. */
export type UpstairsRequest = { dateKey: string; attemptId: string; grab: NightPlan['grab']; ops: PlanOp[] };
export type UpstairsResponse =
  | { ok: true; grab: NightPlan['grab']; ops: PlanOp[] }
  | { ok: false; message: string };

export type SubmitRequest = { attemptId: string; dateKey: string; plan: NightPlan };

export type SubmitResponse =
  | {
      ok: true;
      result: NightResult;
      best: RunRecord | null;
      rank: number | null;
      players: number;
      hist: Histograms;
      streak: number;
      attemptsStarted: number;
    }
  | { ok: false; message: string };

export type ShareRequest = { dateKey: string; attemptId: string };
export type ShareResponse = { ok: boolean; message: string };

/** One row of a leaderboard. All-time rows also say which night the time was set on. */
export type BoardEntry = { rank: number; username: string; lockMs: number; dateKey?: string; puzzleNo?: number; late?: boolean };
export type BoardScope = 'night' | 'all';
export type LeaderboardResponse =
  | { ok: true; scope: BoardScope; dateKey: string; puzzleNo: number; players: number; entries: BoardEntry[]; me: BoardEntry | null }
  | { ok: false; message: string };

/** Today's daily post, made if it doesn't exist yet. Old posts link here so runs can be ranked. */
export type TonightResponse = { ok: true; postId: `t3_${string}` } | { ok: false; message: string };
