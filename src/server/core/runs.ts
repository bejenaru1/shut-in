import { context, reddit, redis } from '@devvit/web/server';
import type { BestSetup, RunRecord } from '../../shared/api';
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
  typeof v.gadgets === 'number';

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
