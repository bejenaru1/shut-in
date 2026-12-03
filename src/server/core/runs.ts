import { context, reddit, redis } from '@devvit/web/server';
import type { BestSetup, BoardEntry, BoardScope, RunRecord } from '../../shared/api';
import { shiftKey } from '../../shared/game/daily';
import { isMansion, parseJson, toNightPlan } from '../../shared/game/validate';
import { streakTitle } from '../../shared/stats';
import { buildHistograms } from '../../shared/stats';
import { MAX_ATTEMPTS } from '../../shared/game/config';
import { keys, TTL } from './daily';

const USER_TTL = 60 * 60 * 24 * 35;

const isRecord = (v: unknown): v is RunRecord =>
  typeof v === 'object' &&
  v !== null &&
  'lockMs' in v &&
  typeof v.lockMs === 'number' &&
  'clearMs' in v &&
  typeof v.clearMs === 'number' &&
  'penaltyMs' in v &&
  typeof v.penaltyMs === 'number' &&
  'gadgets' in v &&
  typeof v.gadgets === 'number' &&
  (!('late' in v) || typeof v.late === 'boolean');

const expires = () => new Date(Date.now() + TTL * 1000);
const slots = async (d: string, u: string) => Promise.all(
  Array.from({ length: MAX_ATTEMPTS }, (_, i) => redis.get(keys.slot(d, u, i + 1)))
);
export const getStarted = async (d: string, u: string) => (await slots(d, u)).filter(Boolean).length;

/** Claims the next free try slot for this id. Retrying with the same id returns the same slot. */
export const reserveAttempt = async (d: string, u: string, id: string) => {
  for (let n = 1; n <= MAX_ATTEMPTS; n++) {
    const key = keys.slot(d, u, n);
    if (await redis.set(key, id, { nx: true, expiration: expires() }) === 'OK' || await redis.get(key) === id) return n;
  }
  return null;
};
export const ownsAttempt = async (d: string, u: string, id: string) => (await slots(d, u)).includes(id);

export const getBest = async (d: string, user: string): Promise<RunRecord | null> => {
  const v = parseJson(await redis.hGet(keys.runs(d), user));
  return isRecord(v) ? v : null;
};

export const allRuns = async (d: string): Promise<RunRecord[]> => {
  const all = await redis.hGetAll(keys.runs(d));
  const out: RunRecord[] = [];
  for (const raw of Object.values(all)) {
    const v = parseJson(raw);
    if (isRecord(v)) out.push(v);
  }
  return out;
};

export const rankOf = async (d: string, user: string) => {
  const rank = await redis.zRank(keys.board(d), user);
  const players = await redis.zCard(keys.board(d));
  return { rank: rank === undefined ? null : rank + 1, players };
};

// Seed buckets once for a day that already has scores from an earlier release.
export const ensureBuckets = async (d: string) => {
  const key = keys.hist(d);
  if (await redis.hGet(key, 'ready')) return;
  const fields: Record<string, string> = { ready: '1' };
  const hist = buildHistograms(await allRuns(d), null);
  for (const axis of ['clear', 'penalty'] as const) {
    hist[axis].forEach((n, i) => { fields[axis + i] = String(n); });
  }
  const tx = await redis.watch(key);
  if (await redis.hGet(key, 'ready')) { await tx.unwatch(); return; }
  await tx.multi();
  await tx.hSet(key, fields);
  await tx.expire(key, TTL);
  await tx.exec();
  if (!await redis.hGet(key, 'ready')) throw new Error('Retry loading daily statistics.');
};

export const dailyHistogram = async (d: string, best: RunRecord | null) => {
  const hist = buildHistograms([], best);
  const fields = await redis.hGetAll(keys.hist(d));
  for (const axis of ['clear', 'penalty'] as const) hist[axis] = hist[axis].map((_, i) => Number(fields[axis + i] ?? 0));
  return hist;
};

export const saveRun = async (d: string, user: string, rec: RunRecord, plan: unknown) => {
  const personal = keys.winningPlan(d, user);
  for (let retry = 0; retry < 6; retry++) {
    const tx = await redis.watch(personal);
    const prev = await getBest(d, user);
    if (prev && prev.lockMs <= rec.lockMs) { await tx.unwatch(); return prev; }
    const before = buildHistograms([], prev);
    const after = buildHistograms([], rec);
    await tx.multi();
    await tx.set(personal, JSON.stringify(plan), { expiration: expires() });
    await tx.hSet(keys.runs(d), { [user]: JSON.stringify(rec) });
    await tx.zAdd(keys.board(d), { member: user, score: rec.lockMs });
    for (const [axis, from, to] of [
      ['clear', before.mineClear, after.mineClear],
      ['penalty', before.minePenalty, after.minePenalty],
    ] as const) {
      if (from === to) continue;
      if (from !== null) await tx.hIncrBy(keys.hist(d), axis + from, -1);
      if (to !== null) await tx.hIncrBy(keys.hist(d), axis + to, 1);
    }
    for (const key of [keys.runs(d), keys.board(d), keys.hist(d)]) await tx.expire(key, TTL);
    if ((await tx.exec()).length) return rec;
  }
  throw new Error('Score update is busy. Retry saving.');
};

export const getStreak = async (user: string): Promise<number> =>
  Number((await redis.hGet(keys.user(user), 'streak')) ?? 0);

/** Counts a play for today; consecutive days build the streak. */
export const touchStreak = async (d: string, user: string): Promise<number> => {
  const key = keys.user(user);
  let streak = 0;
  let committed = false;
  for (let retry = 0; retry < 6; retry++) {
    const tx = await redis.watch(key);
    const [last, count] = await Promise.all([redis.hGet(key, 'last'), getStreak(user)]);
    if (last && last >= d) { await tx.unwatch(); return count; }
    streak = last === shiftKey(d, -1) ? count + 1 : 1;
    await tx.multi();
    await tx.hSet(key, { last: d, streak: String(streak) });
    await tx.expire(key, USER_TTL);
    if ((await tx.exec()).length) { committed = true; break; }
  }
  if (!committed) throw new Error('Retry saving the streak.');
  try {
    await reddit.setUserFlair({
      subredditName: context.subredditName,
      username: user,
      text: `${streakTitle(streak)} · ${streak}-night streak`,
    });
  } catch (err) {
    console.error('Could not set flair', err);
  }
  return streak;
};

export const getYesterdayBest = async (d: string): Promise<BestSetup | null> => {
  const y = shiftKey(d, -1);
  const [leader] = await redis.zRange(keys.board(y), 0, 0);
  const savedPlan = leader ? toNightPlan(parseJson(await redis.get(keys.winningPlan(y, leader.member)))) : null;
  const raw = leader && savedPlan ? { username: leader.member, lockMs: leader.score, plan: savedPlan } : parseJson(await redis.get(keys.bestSetup(y)));
  const mansion = parseJson(await redis.get(keys.mansion(y)));
  if (!raw || typeof raw !== 'object' || !isMansion(mansion)) return null;
  if (!('plan' in raw) || !('lockMs' in raw) || !('username' in raw)) return null;
  const plan = toNightPlan(raw.plan);
  if (!plan || typeof raw.lockMs !== 'number' || typeof raw.username !== 'string') return null;
  return { mansion, plan, lockMs: raw.lockMs, username: raw.username };
};

// ---------- leaderboards ----------

export const BOARD_SIZE = 50;

/** Records a player's time on the all-time board if it beats their best on any night. */
export const saveAllTime = async (user: string, lockMs: number, dateKey: string, puzzleNo: number, late = false) => {
  for (let retry = 0; retry < 6; retry++) {
    const tx = await redis.watch(keys.allTimeNight);
    const current = await redis.zScore(keys.allTime, user);
    if (current !== undefined && current <= lockMs) { await tx.unwatch(); return; }
    await tx.multi();
    await tx.zAdd(keys.allTime, { member: user, score: lockMs });
    await tx.hSet(keys.allTimeNight, { [user]: JSON.stringify({ dateKey, puzzleNo, ...(late ? { late } : {}) }) });
    if ((await tx.exec()).length) return;
  }
  throw new Error('Retry saving the all-time board.');
};

/** Fills the all-time board once from the nightly boards still in Redis (about a month). */
export const seedAllTime = async (today: string) => {
  if (await redis.get(keys.allTimeSeeded)) return;
  const reserved = await redis.set(keys.allTimeSeeded, 'pending', { nx: true, expiration: new Date(Date.now() + 120_000) });
  if (reserved !== 'OK') return;
  for (let i = 0; i <= 32; i++) {
    const d = shiftKey(today, -i);
    const rows = await redis.zRange(keys.board(d), 0, -1);
    if (!rows.length) continue;
    const mansion = parseJson(await redis.get(keys.mansion(d)));
    const puzzleNo = isMansion(mansion) ? mansion.puzzleNo : 0;
    for (const row of rows) await saveAllTime(row.member, row.score, d, puzzleNo, !!(await getBest(d, row.member))?.late);
  }
  await redis.set(keys.allTimeSeeded, 'done');
};

const readNight = (raw: string | null | undefined): { dateKey?: string; puzzleNo?: number; late?: boolean } => {
  const v = parseJson(raw ?? undefined);
  if (!v || typeof v !== 'object') return {};
  const dateKey = 'dateKey' in v && typeof v.dateKey === 'string' ? v.dateKey : undefined;
  const puzzleNo = 'puzzleNo' in v && typeof v.puzzleNo === 'number' && v.puzzleNo > 0 ? v.puzzleNo : undefined;
  return { dateKey, puzzleNo, ...('late' in v && v.late === true ? { late: true } : {}) };
};

/** The top of a board plus the viewer's own row. */
export const readBoard = async (scope: BoardScope, dateKey: string, user: string | null) => {
  const key = scope === 'all' ? keys.allTime : keys.board(dateKey);
  const [rows, players, myRank, myScore] = await Promise.all([
    redis.zRange(key, 0, BOARD_SIZE - 1),
    redis.zCard(key),
    user ? redis.zRank(key, user) : Promise.resolve(undefined),
    user ? redis.zScore(key, user) : Promise.resolve(undefined),
  ]);
  const entries: BoardEntry[] = rows.map((r, i) => ({ rank: i + 1, username: r.member, lockMs: r.score }));
  const me: BoardEntry | null = user && myRank !== undefined && myScore !== undefined
    ? { rank: myRank + 1, username: user, lockMs: myScore }
    : null;
  const rowsOut = [...entries, ...(me ? [me] : [])];
  const names = rowsOut.map(e => e.username);
  if (names.length && scope === 'all') {
    const nights = await redis.hMGet(keys.allTimeNight, names);
    for (const [i, e] of rowsOut.entries()) Object.assign(e, readNight(nights[i]));
  } else if (names.length) {
    // Tag times set after the night ended.
    const runs = await redis.hMGet(keys.runs(dateKey), names);
    for (const [i, e] of rowsOut.entries()) {
      const run = parseJson(runs[i] ?? undefined);
      if (isRecord(run) && run.late) e.late = true;
    }
  }
  return { entries, players, me };
};
