import type { BoardEntry, BoardScope, LeaderboardResponse } from '../../shared/api';
import { formatTime, shortDate } from '../../shared/game/format';
import { navigateToPost } from '@devvit/web/client';
import { todayKey } from '../../shared/game/daily';
import * as api from './api';

export const escapeHtml = (v: string) => v.replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`);

export const boardRow = (e: BoardEntry, mine: boolean) => {
  const night = e.dateKey ? `<small>${e.puzzleNo ? `Night #${e.puzzleNo} · ` : ''}${shortDate(e.dateKey)}</small>` : '';
  return `<li class="${mine ? 'me' : ''}"${mine ? ' aria-current="true"' : ''}>
    <span class="pos">${e.rank}</span>
    <span class="who"><span class="name">u/${escapeHtml(e.username)}${mine ? ' <em>you</em>' : ''}${e.late ? ' <em class="late" title="Set after the night ended">late</em>' : ''}</span>${night}</span>
    <time>${formatTime(e.lockMs, true)}</time></li>`;
};

/** Opens today's daily post. Returns a message to show if that failed. */
export const goToTonight = async (): Promise<string | null> => {
  if (api.isLocal()) {
    window.location.href = 'game.html';
    return null;
  }
  const res = await api.tonight().catch(() => null);
  if (!res || !res.ok) return res?.message ?? 'Couldn’t open tonight’s post. Check your connection.';
  navigateToPost(res.postId);
  return null;
};

/** A button that leaves an old post for tonight's ranked one. */
export const wireTonightButton = (btn: HTMLElement | null, onError?: (msg: string) => void) => {
  btn?.addEventListener('click', async () => {
    btn.setAttribute('disabled', '');
    const err = await goToTonight();
    btn.removeAttribute('disabled');
    if (err) (onError ?? ((m: string) => { btn.textContent = m; }))(err);
  });
};

const blurb = (scope: BoardScope) => scope === 'all'
  ? 'Each player’s best time on any night. Some nights are harder than others.'
  : 'The 50 fastest times on this house.';

/**
 * Renders a leaderboard with "This night" and "All time" tabs into `root`.
 * With no scope, the server picks: All time on the Hall of Fame post, This night elsewhere.
 */
export async function mountBoard(root: HTMLElement, scope: BoardScope | undefined, opts: { title?: string; footer?: string } = {}) {
  root.dataset.scope = scope ?? '';
  const tab = (s: BoardScope, label: string) =>
    `<button type="button" data-scope="${s}" aria-pressed="${s === scope}">${label}</button>`;
  root.innerHTML = `<header><span class="board-night">Lockdown Times</span>
    <h2 id="board-title">${opts.title ?? 'Leaderboard'}</h2>
    <div class="board-tabs" role="group" aria-label="Which leaderboard">${tab('night', 'This night')}${tab('all', 'All time')}</div>
    <p class="board-blurb">${scope ? blurb(scope) : ''}</p></header>
    <div class="board-list" tabindex="0" aria-label="Leaderboard" aria-busy="true"><p class="board-empty">Loading…</p></div>
    ${opts.footer ?? ''}`;
  root.querySelectorAll<HTMLButtonElement>('[data-scope]').forEach(btn => btn.onclick = () => {
    const next = btn.dataset.scope as BoardScope;
    if (next === root.dataset.scope) return;
    void mountBoard(root, next, opts).then(() => root.querySelector<HTMLButtonElement>(`[data-scope="${next}"]`)?.focus());
  });
  const res: LeaderboardResponse | null = await api.leaderboard(scope).catch(() => null);
  if (root.dataset.scope !== (scope ?? '')) return;
  const list = root.querySelector<HTMLElement>('.board-list');
  const label = root.querySelector<HTMLElement>('.board-night');
  if (!list || !label) return;
  list.removeAttribute('aria-busy');
  if (!res || !res.ok) {
    list.innerHTML = `<p class="board-empty">Couldn’t load the leaderboard. Check your connection.</p>`;
    return;
  }
  if (!scope) {
    // The server chose the tab: mark it now.
    root.dataset.scope = res.scope;
    root.querySelectorAll<HTMLButtonElement>('[data-scope]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.scope === res.scope)));
    const p = root.querySelector('.board-blurb');
    if (p) p.textContent = blurb(res.scope);
  }
  label.textContent = res.scope === 'night' ? `Night #${res.puzzleNo} · ${shortDate(res.dateKey)}` : 'Every night so far';
  const me = res.me?.username;
  const inTop = res.entries.some(e => e.username === me);
  list.innerHTML = res.entries.length
    ? `<ol>${res.entries.map(e => boardRow(e, e.username === me)).join('')}
        ${res.me && !inTop ? `<li class="gap" aria-hidden="true">···</li>${boardRow(res.me, true)}` : ''}</ol>
       <p class="board-count">${res.players} ${res.players === 1 ? 'player' : 'players'} ranked</p>`
    : `<p class="board-empty">${res.scope === 'all' ? 'No times yet.' : 'No one has survived this night yet. Be the first.'}</p>`;
  if (res.scope === 'night' && res.dateKey !== todayKey()) {
    // An old post: late times still go on this board.
    list.insertAdjacentHTML('beforeend', `<div class="board-old"><p>This night is over. Times set now still count, tagged late.</p>
      <button type="button" class="btn board-tonight">Go to tonight’s house</button></div>`);
    wireTonightButton(list.querySelector('.board-tonight'));
  }
}
