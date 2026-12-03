import { context, reddit, redis } from '@devvit/web/server';
import { MODIFIERS } from '../../shared/game/config';
import { todayKey } from '../../shared/game/daily';
import { prettyDate } from '../../shared/game/format';
import { buildDailyMansion } from '../../shared/game/solver';
import type { Mansion } from '../../shared/game/types';
import { isMansion, parseJson } from '../../shared/game/validate';

export const TTL = 60 * 60 * 24 * 32;

export const keys = {
  slot: (d: string, u: string, n: number) => `try:${d}:${u}:${n}`,
  receipt: (d: string, u: string, id: string) => `receipt:${d}:${u}:${id}`,
  /** The ground-floor build a try was started with (fixed once set). */
  groundBuild: (d: string, u: string, id: string) => `build1:${d}:${u}:${id}`,
  /** What was carried and the upstairs build, fixed when wave 2 starts. */
  upstairsBuild: (d: string, u: string, id: string) => `build2:${d}:${u}:${id}`,
  /** Marks a try that was started after its night ended. */
  lateTry: (d: string, u: string, id: string) => `late:${d}:${u}:${id}`,
  hist: (d: string) => `hist:${d}`,
  winningPlan: (d: string, u: string) => `winning-plan:${d}:${u}`,
  mansion: (d: string) => `mansion:${d}`,
  postDate: (postId: string) => `post:${postId}`,
  dailyPost: (d: string) => `dailypost:${d}`,
  sticky: (d: string) => `sticky:${d}`,
  runs: (d: string) => `runs:${d}`,
  board: (d: string) => `lb:${d}`,
  /** Every player's best time on any night. Kept for good, unlike the nightly keys. */
  allTime: 'lb:all',
  /** Which night each all-time best was set on: user -> { dateKey, puzzleNo }. */
  allTimeNight: 'lb:all:night',
  allTimeSeeded: 'lb:all:seeded',
  /** The pinned Hall of Fame post (kept for good). */
  hallPost: 'hallpost',
  bestSetup: (d: string) => `bestsetup:${d}`,
  user: (u: string) => `user:${u}`,
};

const isDateKey = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** The date a post belongs to (post data first, then Redis, then today). */
export const dateKeyForPost = async (): Promise<string> => {
  const fromData = context.postData?.dateKey;
  if (isDateKey(fromData)) return fromData;
  if (context.postId) {
    const stored = await redis.get(keys.postDate(context.postId));
    if (isDateKey(stored)) return stored;
  }
  return todayKey();
};

export const getMansion = async (dateKey: string): Promise<Mansion> => {
  const cached = parseJson(await redis.get(keys.mansion(dateKey)));
  if (isMansion(cached) && typeof cached.par === 'number' && Number.isFinite(cached.par)) return cached;
  const mansion = buildDailyMansion(dateKey);
  await redis.set(keys.mansion(dateKey), JSON.stringify(mansion));
  await redis.expire(keys.mansion(dateKey), TTL);
  return mansion;
};

/** Creates the daily post (once per date) with a pinned comment for shared results. */
export const createDailyPost = async (dateKey = todayKey()) => {
  const existing = await redis.get(keys.dailyPost(dateKey));
  if (existing) return { id: existing, created: false };
  const room = await getMansion(dateKey);
  const mod = MODIFIERS[room.modifier];
  const reserved = await redis.set(`posting:${dateKey}`, "pending", { nx: true, expiration: new Date(Date.now() + 120_000) });
  if (reserved !== "OK") {
    const id = await redis.get(keys.dailyPost(dateKey));
    if (id) return { id, created: false };
    throw new Error("Tonight’s post is being published. Check again shortly.");
  }
  const post = await reddit.submitCustomPost({
    subredditName: context.subredditName,
    title: `Shut-In #${room.puzzleNo} · ${prettyDate(dateKey)} · ${mod.name}`,
    entry: 'default',
    postData: { dateKey },
    textFallback: {
      text: `Shut-In #${room.puzzleNo}: hold the parlour, grab your gadgets, and keep the ghosts from your bed upstairs. ${mod.name}: ${mod.blurb}`,
    },
  });
  const expiration = new Date(Date.now() + TTL * 1000);
  await redis.set(keys.dailyPost(dateKey), post.id, { expiration });
  await redis.set(keys.postDate(post.id), dateKey, { expiration });
  try {
    const sticky = await reddit.submitComment({
      id: post.id,
      text: `Tonight's results go here. Use **Post my result** on the results screen to add yours. Please keep spoilers about the best setup in spoiler tags.`,
    });
    await sticky.distinguish(true);
    await redis.set(keys.sticky(dateKey), sticky.id);
    await redis.expire(keys.sticky(dateKey), TTL);
  } catch (err) {
    console.error('Could not create the pinned comment', err);
  }
  return { id: post.id, created: true };
};

export const isHallPost = () => context.postData?.kind === 'hall';

/** Creates the Hall of Fame post once and pins it. Safe to call again: it only re-pins. */
export const ensureHallPost = async () => {
  const existing = await redis.get(keys.hallPost);
  if (existing) {
    try {
      const post = await reddit.getPostById(existing as `t3_${string}`);
      if (!post.removed) {
        if (!post.stickied) await post.sticky(2);
        return { id: existing, created: false };
      }
    } catch (err) {
      console.error('Hall of Fame post missing, making a new one', err);
    }
  }
  const reserved = await redis.set('posting:hall', 'pending', { nx: true, expiration: new Date(Date.now() + 120_000) });
  if (reserved !== 'OK') throw new Error('The Hall of Fame is being posted. Check again shortly.');
  const post = await reddit.submitCustomPost({
    subredditName: context.subredditName,
    title: 'Shut-In Hall of Fame: the fastest Lockdown Times ever',
    entry: 'hall',
    postData: { kind: 'hall' },
    textFallback: { text: 'The best Lockdown Time each player has set on any night of Shut-In.' },
  });
  await redis.set(keys.hallPost, post.id);
  try {
    await post.sticky(2);
  } catch (err) {
    console.error('Could not pin the Hall of Fame post', err);
  }
  await redis.del('posting:hall');
  return { id: post.id, created: true };
};
