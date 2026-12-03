import { requestExpandedMode } from '@devvit/web/client';
import { formatTime, shortDate } from '../shared/game/format';
import * as api from './lib/api';
import { escapeHtml } from './lib/board';
import { createNightScene } from './lib/nightScene';

// The pinned Hall of Fame post in the feed: the top three, and a button for the full board.
const get = (id: string): HTMLElement => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el;
};
const open = get('open');
open.addEventListener('click', (e) => {
  if (api.isLocal()) {
    window.location.href = 'board.html?scope=all';
    return;
  }
  requestExpandedMode(e, 'board');
});

const sceneEl = get('scene');
if (sceneEl instanceof HTMLCanvasElement) {
  const scene = createNightScene(sceneEl, { ghosts: 2, avatar: () => null, seed: 'hall' });
  scene.resize();
  scene.draw(performance.now());
  new ResizeObserver(() => {
    scene.resize();
    scene.draw(performance.now());
  }).observe(sceneEl);
}

const boot = async () => {
  const res = await api.leaderboard('all').catch(() => null);
  open.removeAttribute('disabled');
  if (!res || !res.ok) {
    get('meta').textContent = 'Couldn’t load the times. Open the full board to try again.';
    return;
  }
  get('podium').innerHTML = res.entries.slice(0, 3).map(e => `<li>
    <span class="pos">${e.rank}</span>
    <span class="name">u/${escapeHtml(e.username)}${e.dateKey ? `<small>${e.puzzleNo ? `Night #${e.puzzleNo} · ` : ''}${shortDate(e.dateKey)}${e.late ? ' · late' : ''}</small>` : ''}</span>
    <time>${formatTime(e.lockMs, true)}</time></li>`).join('');
  get('meta').textContent = res.players
    ? `${res.players} ${res.players === 1 ? 'player' : 'players'} ranked. Your best night counts.`
    : 'No times yet. Play tonight’s house to be the first.';
};
void boot();
