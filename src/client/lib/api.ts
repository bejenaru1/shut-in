import type {
  BoardScope,
  InitResponse,
  LeaderboardResponse,
  TonightResponse,
  RunRecord,
  ShareResponse,
  StartResponse,
  SubmitResponse,
  UpstairsResponse,
} from '../../shared/api';
import { MAX_ATTEMPTS } from '../../shared/game/config';
import { isMansion } from '../../shared/game/validate';
import { todayKey } from '../../shared/game/daily';
import { buildDailyMansion } from '../../shared/game/solver';
import { runNight } from '../../shared/game/night';
import type { NightPlan, PlanOp } from '../../shared/game/types';
import { buildHistograms } from '../../shared/stats';

declare const __SHUTIN_LOCAL_PREVIEW__: boolean;
const localMode = typeof __SHUTIN_LOCAL_PREVIEW__ !== 'undefined' && __SHUTIN_LOCAL_PREVIEW__;

const store = {
  get: (k: string): string | null => {
    try {
      return window.localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  remove: (k: string) => {
    try { window.localStorage.removeItem(k); } catch { /* Storage can be unavailable. */ }
  },
  set: (k: string, v: string) => {
    try {
      window.localStorage.setItem(k, v);
    } catch {
      // storage can be unavailable; the game still works without it
    }
  },
};

const post = async <T>(path: string, body: unknown): Promise<T> => {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`${path} failed: ${res.status}`);
  return res.json() as Promise<T>;
};

const localKey = (d: string, what: string) => `shutin.${d}.${what}`;

const readBest = (raw: string | null): RunRecord | null => {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    if (typeof v !== 'object' || v === null) return null;
    if (!('lockMs' in v) || !('clearMs' in v) || !('penaltyMs' in v) || !('gadgets' in v)) return null;
    const { lockMs, clearMs, penaltyMs, gadgets } = v;
    if (typeof lockMs !== 'number' || typeof clearMs !== 'number') return null;
    if (typeof penaltyMs !== 'number' || typeof gadgets !== 'number') return null;
    return { lockMs, clearMs, penaltyMs, gadgets };
  } catch {
    return null;
  }
};

const localInit = (): InitResponse => {
  const dateKey = todayKey();
  const mansion = buildDailyMansion(dateKey);
  const best = readBest(store.get(localKey(dateKey, 'best')));
  return {
    type: 'init',
    mansion,
    username: null,
    attemptsStarted: Number(store.get(localKey(dateKey, 'started')) ?? 0),
    maxAttempts: MAX_ATTEMPTS,
    best,
    streak: best ? 1 : 0,
    players: best ? 1 : 0,
    yesterday: null,
    local: true,
  };
};

export const init = async (): Promise<InitResponse> => {
  if (localMode) return localInit();
  const res = await fetch('/api/init', { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Room request failed (${res.status})`);
  const data = (await res.json()) as InitResponse;
  if (data?.type !== 'init' || !isMansion(data.mansion)) throw new Error('Invalid daily room');
  return data;
};

/** Local preview: first build stored for a try wins, like on the server. */
const lockLocal = <T>(key: string, value: T): T => {
  const saved = store.get(key);
  if (saved) {
    try {
      return JSON.parse(saved) as T;
    } catch {
      // fall through and overwrite a broken entry
    }
  }
  store.set(key, JSON.stringify(value));
  return value;
};

export const start = async (dateKey: string, attemptId: string, ops: PlanOp[]): Promise<StartResponse> => {
  if (!localMode) return post<StartResponse>('/api/start', { dateKey, attemptId, ops });
  const token = localKey(dateKey, attemptId);
  const locked = lockLocal(`${token}.build1`, ops);
  const reserved = Number(store.get(token));
  if (reserved) return { ok: true, attempt: reserved, attemptsStarted: Number(store.get(localKey(dateKey, 'started'))), ops: locked };
  const started = Number(store.get(localKey(dateKey, 'started')) ?? 0);
  if (started >= MAX_ATTEMPTS) return { ok: false, message: 'No tries left tonight. Come back tomorrow.' };
  store.set(localKey(dateKey, 'started'), String(started + 1));
  store.set(token, String(started + 1));
  return { ok: true, attempt: started + 1, attemptsStarted: started + 1, ops: locked };
};

export const upstairs = async (
  dateKey: string,
  attemptId: string,
  grab: NightPlan['grab'],
  ops: PlanOp[]
): Promise<UpstairsResponse> => {
  if (!localMode) return post<UpstairsResponse>('/api/upstairs', { dateKey, attemptId, grab, ops });
  const locked = lockLocal(`${localKey(dateKey, attemptId)}.build2`, { grab, ops });
  return { ok: true, grab: locked.grab, ops: locked.ops };
};

export const submit = async (
  init: InitResponse,
  plan: NightPlan,
  attemptId: string
): Promise<SubmitResponse> => {
  if (!localMode) return post<SubmitResponse>('/api/submit', { dateKey: init.mansion.dateKey, plan, attemptId });
  const result = runNight(init.mansion, plan);
  if ('error' in result) return { ok: false, message: result.error };
  let best = init.best;
  if (result.status === 'clear' && result.lockMs !== null && (!best || result.lockMs < best.lockMs)) {
    best = { lockMs: result.lockMs, clearMs: result.clearMs, penaltyMs: result.penaltyMs, gadgets: result.gadgets };
    store.set(localKey(init.mansion.dateKey, 'best'), JSON.stringify(best));
  }
  return {
    ok: true,
    result,
    best,
    rank: best ? 1 : null,
    players: best ? 1 : 0,
    hist: buildHistograms(best ? [best] : [], best),
    streak: 1,
    attemptsStarted: Number(store.get(localKey(init.mansion.dateKey, 'started')) ?? 0),
  };
};

export const share = async (dateKey: string, attemptId: string): Promise<ShareResponse> => {
  if (localMode) return { ok: false, message: 'Sharing works once the game runs on Reddit.' };
  return post<ShareResponse>('/api/share', { dateKey, attemptId });
};

export const leaderboard = async (pick?: BoardScope): Promise<LeaderboardResponse> => {
  if (localMode) {
    const scope = pick ?? (new URLSearchParams(location.search).get('scope') === 'all' ? 'all' : 'night');
    // The preview has no other players: show your own best so the screen can be checked.
    const dateKey = todayKey();
    const best = readBest(store.get(localKey(dateKey, 'best')));
    const mine = best ? { rank: 1, username: 'local_player', lockMs: best.lockMs, ...(scope === 'all' ? { dateKey, puzzleNo: buildDailyMansion(dateKey).puzzleNo } : {}) } : null;
    return { ok: true, scope, dateKey, puzzleNo: buildDailyMansion(dateKey).puzzleNo, players: mine ? 1 : 0, entries: mine ? [mine] : [], me: mine };
  }
  const res = await fetch(`/api/leaderboard${pick ? `?scope=${pick}` : ''}`, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Leaderboard request failed (${res.status})`);
  return res.json() as Promise<LeaderboardResponse>;
};

export const tonight = async (): Promise<TonightResponse> => {
  if (localMode) return { ok: false, message: 'Tonight’s post opens on Reddit.' };
  return post<TonightResponse>('/api/tonight', {});
};

export const isLocal = () => localMode;

export const prefs = store;
