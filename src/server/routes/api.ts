import { Hono } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import type {
  InitResponse,
  LeaderboardResponse,
  TonightResponse,
  ShareResponse,
  StartResponse,
  SubmitResponse,
  UpstairsResponse,
} from '../../shared/api';
import { GHOSTS, MAX_ATTEMPTS } from '../../shared/game/config';
import { formatSeconds, formatTime } from '../../shared/game/format';
import { carriedKinds, runNight, validateGrab, validateGround, validateUpstairs } from '../../shared/game/night';
import type { NightPlan, PlanOp } from '../../shared/game/types';
import { parseJson, toNightPlan, toPlanOps } from '../../shared/game/validate';
import { todayKey } from '../../shared/game/daily';
import { createDailyPost, dateKeyForPost, getMansion, isHallPost, keys, TTL } from '../core/daily';
import {
  dailyHistogram,
  ensureBuckets,
  ownsAttempt,
  reserveAttempt,
  getBest,
  getStarted,
  getStreak,
  getYesterdayBest,
  rankOf,
  readBoard,
  saveAllTime,
  saveRun,
  seedAllTime,
  touchStreak,
} from '../core/runs';

export const api = new Hono();

const body = async (c: { req: { json: () => Promise<unknown> } }): Promise<Record<string, unknown>> => {
  try {
    const v = await c.req.json();
    return typeof v === 'object' && v !== null && !Array.isArray(v) ? { ...v } : {};
  } catch {
    return {};
  }
};

const attemptId = (v: unknown): string | null =>
  typeof v === 'string' && /^[a-zA-Z0-9-]{8,64}$/.test(v) ? v : null;

api.get('/init', async (c) => {
  const dateKey = await dateKeyForPost();
  const mansion = await getMansion(dateKey);
  const user = context.username ?? null;
  const [started, best, streak, players, yesterday, [top]] = await Promise.all([
    user ? getStarted(dateKey, user) : Promise.resolve(0),
    user ? getBest(dateKey, user) : Promise.resolve(null),
    user ? getStreak(user) : Promise.resolve(0),
    redis.zCard(keys.board(dateKey)),
    getYesterdayBest(dateKey),
    redis.zRange(keys.board(dateKey), 0, 0),
  ]);
  return c.json<InitResponse>({
    type: 'init',
    mansion,
    username: user,
    attemptsStarted: started,
    maxAttempts: MAX_ATTEMPTS,
    best,
    streak,
    players,
    yesterday,
    leader: top ? { username: top.member, lockMs: top.score } : null,
    local: false,
    scope: context.postId ?? context.subredditName,
    archive: dateKey !== todayKey(),
  });
});

/**
 * Stores a build once (first write wins) and returns whatever is stored.
 * Retrying with the same build is harmless; a different build gets the original back.
 */
const lockBuild = async (key: string, value: string): Promise<string | null> => {
  await redis.set(key, value, { nx: true, expiration: new Date(Date.now() + TTL * 1000) });
  return (await redis.get(key)) ?? null;
};

api.post('/start', async (c) => {
  const user = context.username;
  if (!user) return c.json<StartResponse>({ ok: false, message: 'Log in to play ranked. You can still play unranked.' });
  const dateKey = await dateKeyForPost();
  // Old posts are playable and ranked too; their times are marked late.
  const late = dateKey < todayKey();
  if (dateKey > todayKey()) return c.json<StartResponse>({ ok: false, message: 'This house isn’t open yet.' });
  const req = await body(c);
  const id = attemptId(req.attemptId);
  if (!id) return c.json<StartResponse>({ ok: false, message: 'Reopen the game to start a recoverable try.' });
  const ops = toPlanOps(req.ops);
  if (!ops) return c.json<StartResponse>({ ok: false, message: 'That setup could not be read.' });
  const mansion = await getMansion(dateKey);
  const ground = validateGround(mansion, ops);
  if (!ground.ok) return c.json<StartResponse>({ ok: false, message: ground.error });
  const next = await reserveAttempt(dateKey, user, id);
  if (!next) return c.json<StartResponse>({ ok: false, message: 'No tries left tonight. Come back tomorrow.' });
  if (late) await redis.set(keys.lateTry(dateKey, user, id), '1', { expiration: new Date(Date.now() + TTL * 1000) });
  // Lock the ground-floor build now, so it can't be changed after watching the night.
  const locked = toPlanOps(parseJson((await lockBuild(keys.groundBuild(dateKey, user, id), JSON.stringify(ops))) ?? undefined));
  if (!locked) throw new Error('Retry starting this try.');
  return c.json<StartResponse>({ ok: true, attempt: next, attemptsStarted: await getStarted(dateKey, user), ops: locked });
});

api.post('/upstairs', async (c) => {
  const user = context.username;
  if (!user) return c.json<UpstairsResponse>({ ok: false, message: 'Log in to play ranked.' });
  const dateKey = await dateKeyForPost();
  const req = await body(c);
  const id = attemptId(req.attemptId);
  if (!id || !(await ownsAttempt(dateKey, user, id))) {
    return c.json<UpstairsResponse>({ ok: false, message: 'This try could not be found.' });
  }
  const ground = toPlanOps(parseJson(await redis.get(keys.groundBuild(dateKey, user, id)) ?? undefined));
  const ops = toPlanOps(req.ops);
  const grab = toNightPlan({ ops: [[], []], actions: [[], []], grab: req.grab })?.grab ?? null;
  if (!ground || !ops || !grab) return c.json<UpstairsResponse>({ ok: false, message: 'That setup could not be read.' });
  const mansion = await getMansion(dateKey);
  const g = validateGround(mansion, ground);
  if (!g.ok) return c.json<UpstairsResponse>({ ok: false, message: g.error });
  const grabErr = validateGrab(mansion, g.board, grab);
  if (grabErr) return c.json<UpstairsResponse>({ ok: false, message: grabErr });
  const up = validateUpstairs(mansion, g.board, carriedKinds(g.board, grab), ops);
  if (!up.ok) return c.json<UpstairsResponse>({ ok: false, message: up.error });
  const locked = readUpstairs((await lockBuild(keys.upstairsBuild(dateKey, user, id), JSON.stringify({ grab, ops }))) ?? undefined);
  if (!locked) throw new Error('Retry heading upstairs.');
  return c.json<UpstairsResponse>({ ok: true, grab: locked.grab, ops: locked.ops });
});

/** Parses a stored `{ grab, ops }` upstairs build. */
const readUpstairs = (raw: string | undefined): { grab: NightPlan['grab']; ops: PlanOp[] } | null => {
  const v = parseJson(raw);
  if (!v || typeof v !== 'object' || !('grab' in v) || !('ops' in v)) return null;
  const p = toNightPlan({ ops: [[], v.ops], actions: [[], []], grab: v.grab });
  return p ? { grab: p.grab, ops: p.ops[1] } : null;
};

api.post('/submit', async (c) => {
  const user = context.username;
  if (!user) return c.json<SubmitResponse>({ ok: false, message: 'Log in to save your result.' });
  const dateKey = await dateKeyForPost();
  const req = await body(c);
  let plan = toNightPlan(req.plan);
  if (!plan) return c.json<SubmitResponse>({ ok: false, message: 'That run could not be read.' });

  const id = attemptId(req.attemptId);
  if (!id || !(await ownsAttempt(dateKey, user, id))) {
    return c.json<SubmitResponse>({ ok: false, message: 'This try could not be found.' });
  }
  // Builds always come from what was locked in when the try started and when it
  // went upstairs; only the night actions (flashlight, repairs) come from this request.
  const ground = toPlanOps(parseJson((await redis.get(keys.groundBuild(dateKey, user, id))) ?? undefined));
  if (!ground) return c.json<SubmitResponse>({ ok: false, message: 'This try wasn’t started properly. Start a new try.' });
  const upstairs = readUpstairs((await redis.get(keys.upstairsBuild(dateKey, user, id))) ?? undefined);
  plan = { ops: [ground, upstairs?.ops ?? []], grab: upstairs?.grab ?? [], actions: plan.actions };
  const mansion = await getMansion(dateKey);
  const key = keys.receipt(dateKey, user, id);
  const existing = await redis.get(key);
  if (existing) plan = toNightPlan(JSON.parse(existing)) ?? plan;
  let result = runNight(mansion, plan);
  if ('error' in result) return c.json<SubmitResponse>({ ok: false, message: result.error });
  if (!existing && await redis.set(key, JSON.stringify(plan), { nx: true, expiration: new Date(Date.now() + TTL * 1000) }) !== 'OK') {
    const saved = await redis.get(key);
    plan = saved ? toNightPlan(JSON.parse(saved)) : null;
    if (!plan) throw new Error('Retry submitting the saved try.');
    result = runNight(mansion, plan);
    if ('error' in result) throw new Error(result.error);
  }
  await ensureBuckets(dateKey);
  const started = await getStarted(dateKey, user);
  let best = await getBest(dateKey, user);
  if (result.status === 'clear' && result.lockMs !== null) {
    best = await saveRun(
      dateKey,
      user,
      {
        lockMs: result.lockMs,
        clearMs: result.clearMs,
        penaltyMs: result.penaltyMs,
        gadgets: result.gadgets,
        ...((await redis.get(keys.lateTry(dateKey, user, id))) ? { late: true } : {}),
      },
      plan
    );
    if (best) await saveAllTime(user, best.lockMs, dateKey, mansion.puzzleNo, !!best.late);
  }
  const streak = dateKey === todayKey() ? await touchStreak(dateKey, user) : await getStreak(user);
  const [{ rank, players }, hist] = await Promise.all([rankOf(dateKey, user), dailyHistogram(dateKey, best)]);
  return c.json<SubmitResponse>({
    ok: true,
    result,
    best,
    rank,
    players,
    hist,
    streak,
    attemptsStarted: started,
  });
});

api.get('/leaderboard', async (c) => {
  // With no scope asked for, the Hall of Fame post opens on all time and daily posts on tonight.
  const asked = c.req.query('scope');
  const scope = asked === 'all' || (!asked && isHallPost()) ? 'all' : 'night';
  const dateKey = await dateKeyForPost();
  const mansion = await getMansion(dateKey);
  if (scope === 'all') await seedAllTime(todayKey());
  const board = await readBoard(scope, dateKey, context.username ?? null);
  return c.json<LeaderboardResponse>({ ok: true, scope, dateKey, puzzleNo: mansion.puzzleNo, ...board });
});

api.post('/tonight', async (c) => {
  try {
    const post = await createDailyPost(todayKey());
    return c.json<TonightResponse>({ ok: true, postId: post.id as `t3_${string}` });
  } catch (err) {
    console.error('tonight post failed', err);
    return c.json<TonightResponse>({ ok: false, message: 'Couldn’t find tonight’s post. Check the subreddit.' });
  }
});

api.post('/share', async (c) => {
  const user = context.username;
  if (!user) return c.json<ShareResponse>({ ok: false, message: 'Log in to post your result.' });
  const dateKey = await dateKeyForPost();
  const room = await getMansion(dateKey);
  const id = attemptId((await body(c)).attemptId);
  const saved = id ? await redis.get(keys.receipt(dateKey, user, id)) : null;
  const plan = saved ? toNightPlan(JSON.parse(saved)) : null;
  const run = plan ? runNight(room, plan) : null;
  const best = await getBest(dateKey, user);
  if (!best && (!run || 'error' in run)) return c.json<ShareResponse>({ ok: false, message: 'Survive the night first.' });
  const { rank, players } = await rankOf(dateKey, user);
  const streak = await getStreak(user);
  const text = run && !('error' in run) ? (run.status === 'clear' ?
    `Shut-In #${room.puzzleNo} · Both floors held · ${formatTime(run.lockMs ?? 0, true)} Lockdown Time` :
    `Shut-In #${room.puzzleNo} · ${run.floor === 2 ? 'Held the parlour · fell upstairs' : 'The parlour fell'}${run.culprit ? ` to ${GHOSTS[run.culprit].name}` : ''} · ${run.rested} ghosts laid to rest`) : best ?
    `Shut-In #${room.puzzleNo}: survived with a Lockdown Time of **${formatTime(best.lockMs, true)}** ` +
    `(${formatTime(best.clearMs, true)} clear + ${formatSeconds(best.penaltyMs)} for ${best.gadgets} gadget${best.gadgets === 1 ? '' : 's'})` +
    (best.late ? ' (late)' : '') +
    (rank ? ` · #${rank} of ${players}` : '') +
    (streak > 1 ? ` · ${streak}-night streak` : '') : 'Played Shut-In.';
  try {
    const stickyId = await redis.get(keys.sticky(dateKey));
    const parent = stickyId && stickyId.startsWith('t1_') ? stickyId : context.postId;
    if (!parent || !(parent.startsWith('t1_') || parent.startsWith('t3_'))) {
      return c.json<ShareResponse>({ ok: false, message: 'Could not find the post to comment on.' });
    }
    await reddit.submitComment({
      id: parent.startsWith('t1_') ? `t1_${parent.slice(3)}` : `t3_${parent.slice(3)}`,
      text,
      runAs: 'USER',
    });
    return c.json<ShareResponse>({ ok: true, message: 'Posted to the comments.' });
  } catch (err) {
    console.error('share failed', err);
    return c.json<ShareResponse>({ ok: false, message: 'Could not post the comment.' });
  }
});
