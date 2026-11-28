/** 67000 -> "1:07", 42350 -> "0:42.3" when precise. */
export const formatTime = (ms: number, precise = false): string => {
  const totalTenths = Math.round(ms / 100);
  const mins = Math.floor(totalTenths / 600);
  const secs = Math.floor((totalTenths % 600) / 10);
  const tenths = totalTenths % 10;
  const base = `${mins}:${secs.toString().padStart(2, '0')}`;
  return precise ? `${base}.${tenths}` : base;
};

export const formatSeconds = (ms: number): string => {
  const s = ms / 1000;
  return Number.isInteger(s) ? `${s} s` : `${s.toFixed(1)} s`;
};

export const shortDate = (dateKey: string): string =>
  new Date(`${dateKey}T00:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });

export const prettyDate = (dateKey: string): string =>
  new Date(`${dateKey}T00:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
