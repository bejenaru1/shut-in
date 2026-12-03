import { requestExpandedMode } from '@devvit/web/client';
import { MODIFIERS } from '../shared/game/config';
import { formatTime, prettyDate } from '../shared/game/format';
import * as api from './lib/api';
import { goToTonight } from './lib/board';
import { avatar, loadAvatar } from './lib/avatar';
import { createNightScene } from './lib/nightScene';

const get = (id: string): HTMLElement => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el;
};

const sceneEl = get('scene');
const play = get('play');

let retry = false;
let archive = false;
play.addEventListener('click', (e) => {
  if (retry) {
    void boot();
    return;
  }
  if (archive) {
    void goToTonight().then((err) => { if (err) get('meta').textContent = err; });
    return;
  }
  if (api.isLocal()) {
    window.location.href = 'game.html';
    return;
  }
  requestExpandedMode(e, 'game');
});

get('open-board').addEventListener('click', (e) => {
  if (api.isLocal()) {
    window.location.href = archive ? 'game.html' : 'board.html';
    return;
  }
  requestExpandedMode(e, archive ? 'game' : 'board');
});

// Start the scene right away; the room info fills in when it arrives.
loadAvatar();
if (sceneEl instanceof HTMLCanvasElement) {
  const scene = createNightScene(sceneEl, { ghosts: 3, avatar, seed: 'splash' });
  scene.resize();
  new ResizeObserver(() => {
    scene.resize();
    scene.draw(performance.now());
  }).observe(sceneEl);
  let visible = true;
  new IntersectionObserver((entries) => {
    visible = entries.some((e) => e.isIntersecting);
  }).observe(sceneEl);
  let last = 0;
  const frame = (now: number) => {
    if (!scene.still) requestAnimationFrame(frame);
    if (!visible || document.hidden || now - last < 33) return;
    last = now;
    scene.draw(now);
  };
  requestAnimationFrame(frame);
}

const boot = async () => {
  play.setAttribute('disabled', '');
  get('eyebrow').textContent = 'Opening tonight’s house…';
  const label = play.querySelector('.play-label');
  const init = await api.init().catch(() => null);
  retry = !init;
  if (!init) {
    get('eyebrow').textContent = 'Couldn’t load tonight’s house.';
    get('meta').textContent = 'Your tries are safe. Check your connection and try again.';
    if (label) label.textContent = 'Try again';
    play.removeAttribute('disabled');
    return;
  }
  if (label) label.textContent = 'Play tonight’s house';
  const m = init.mansion;
  const mod = MODIFIERS[m.modifier];
  get('eyebrow').textContent = `Night #${m.puzzleNo} · ${prettyDate(m.dateKey)}`;
  get('mod').innerHTML = `<b>${mod.name}</b><span>${mod.blurb}</span>`;
  const left = Math.max(0, init.maxAttempts - init.attemptsStarted);
  const ghosts = m.floors[0].waves.length + m.floors[1].waves.length;
  const parts = [`2 waves · ${ghosts} ghosts`, `${m.gadgetLimit} gadgets in your bag`];
  const guest = !init.local && !init.username;
  if (guest) parts.push('log in to rank your run');
  else if (init.best) parts.push(`your best ${formatTime(init.best.lockMs, true)}`);
  else parts.push(`${left} of ${init.maxAttempts} tries left`);
  if (init.players > 0) parts.push(`${init.players} survived`);
  if (init.leader) parts.push(`fastest: u/${init.leader.username}, ${formatTime(init.leader.lockMs, true)}`);
  if (init.streak > 1) parts.push(`${init.streak}-night streak`);
  get('meta').textContent = parts.join(' · ');
  play.removeAttribute('disabled');
  if (init.local) get('meta').textContent = `Local preview · ${parts.join(' · ')}`;
  if (init.archive && label) {
    // Old post: send players to tonight's ranked house first, keep practice as the second choice.
    archive = true;
    label.textContent = 'Play tonight’s ranked house';
    get('open-board').textContent = 'Practice this night';
    get('meta').textContent = 'This night is over. Runs on this post are practice and aren’t saved.';
  } else if (label && left === 0 && !guest) label.textContent = 'Open practice';
};

void boot();
