import { Hono } from 'hono';
import type { OnAppInstallRequest, TriggerResponse, UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { todayKey } from '../../shared/game/daily';
import { createDailyPost } from '../core/daily';

export const menu = new Hono();
export const triggers = new Hono();
export const scheduler = new Hono();

menu.post('/post-create', async (c) => {
  try {
    const post = await createDailyPost(todayKey());
    return c.json<UiResponse>(
      {
        showToast: post.created ? 'Tonight’s room is posted.' : 'Tonight’s room was already posted.',
        navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id.replace('t3_', '')}`,
      },
      200
    );
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<UiResponse>({ showToast: 'Failed to create the post' }, 400);
  }
});

triggers.post('/on-app-install', async (c) => {
  try {
    const input = await c.req.json<OnAppInstallRequest>();
    const post = await createDailyPost(todayKey());
    return c.json<TriggerResponse>(
      { status: 'success', message: `Daily post ${post.id} ready (trigger: ${input.type})` },
      200
    );
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<TriggerResponse>({ status: 'error', message: 'Failed to create post' }, 400);
  }
});

/** Runs every day at 00:00 UTC (see devvit.json). */
scheduler.post('/daily-post', async (c) => {
  try {
    const post = await createDailyPost(todayKey());
    console.log(`Daily post ${post.id} (${post.created ? 'created' : 'already existed'})`);
    return c.json({ status: 'ok' }, 200);
  } catch (error) {
    console.error(`Daily post failed: ${error}`);
    return c.json({ status: 'error' }, 500);
  }
});
