import { context } from '@devvit/web/client';

/**
 * The player's Reddit avatar (snoovatar), shown tucked into the bed.
 * Falls back to a drawn sleeper when there is no avatar or it can't load.
 */
let img: HTMLImageElement | null = null;
let ready = false;
const listeners: Array<() => void> = [];

const avatarUrl = (): string | null => {
  try {
    // Local preview can pass ?avatar=<url> to test the bed with an image.
    const fromQuery = new URLSearchParams(window.location.search).get('avatar');
    if (fromQuery) return fromQuery;
  } catch {
    // ignore
  }
  try {
    const url = context.snoovatar;
    return typeof url === 'string' && url.length > 0 ? url : null;
  } catch {
    return null;
  }
};

export const loadAvatar = () => {
  const url = avatarUrl();
  if (!url || img) return;
  const el = new Image();
  el.decoding = 'async';
  el.onload = () => {
    ready = true;
    listeners.forEach((fn) => fn());
  };
  el.onerror = () => {
    img = null;
  };
  el.src = url;
  img = el;
};

export const avatar = (): HTMLImageElement | null => (ready && img ? img : null);

export const onAvatar = (fn: () => void) => {
  listeners.push(fn);
};

export const username = (): string | null => {
  try {
    return context.username ?? null;
  } catch {
    return null;
  }
};
