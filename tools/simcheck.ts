// Dev-only balance check: builds the mansion for the next N days, solves it,
// replays the solution through the real night rules and prints par times.
// Run with: npx esbuild tools/simcheck.ts --bundle --platform=node --format=esm --outfile=dist/simcheck.mjs && node dist/simcheck.mjs 14
import assert from 'node:assert/strict';
import { runSim } from '../src/shared/game/sim';
import type { PlanOp } from '../src/shared/game/types';
import { buildWarmup, generateMansion, shiftKey, todayKey } from '../src/shared/game/daily';
import { solveMansion } from '../src/shared/game/solver';
import { runNight } from '../src/shared/game/night';
import { applyPlan } from '../src/shared/game/board';
import { cellX, cellY } from '../src/shared/game/grid';
import { formatTime } from '../src/shared/game/format';

const days = Number(process.argv[2] ?? 14);
const start = process.argv[3] ?? todayKey();
const lesson = buildWarmup(start);
const lantern: PlanOp = { op: 'gadget', kind: 'lantern', x: 5, y: 2 };
const lessonOps: PlanOp[] = [lantern, { op: 'shove', id: 1, dir: 'right' }];
assert.equal(runSim(lesson.floors[0], [lantern]).status, 'fail');
const practice = runNight(lesson, {
  ops: [lessonOps, [
    { op: 'break', id: 1 }, { op: 'plank', x: 7, y: 9 }, { op: 'plank', x: 9, y: 7 },
    { op: 'gadget', kind: 'lantern', x: 7, y: 7 },
  ]],
  actions: [[], []], grab: [{ x: 5, y: 2 }],
});
assert.ok('status' in practice && practice.status === 'clear', 'Wardrobe lesson and bedroom must clear');
let shoveSolutions = 0;
let failures = 0;
const usage: Record<string, number> = {};

for (let d = 0; d < days; d++) {
  const key = shiftKey(start, d);
  const t0 = performance.now();
  let line = '';
  let solved = false;
  for (let variant = 0; variant < 8 && !solved; variant++) {
    const m = generateMansion(key, variant);
    const sol = solveMansion(m, 300);
    if (!sol) continue;
    solved = true;
    // grab the carried kinds from the ground-floor board
    const g = applyPlan(m.floors[0], sol.ground.ops);
    const pool = [...sol.carried];
    const grab: Array<{ x: number; y: number }> = [];
    for (const [cell, kind] of g.board.gadgets) {
      const i = pool.indexOf(kind);
      if (i >= 0) {
        pool.splice(i, 1);
        grab.push({ x: cellX(cell), y: cellY(cell) });
      }
    }
    const res = runNight(m, { ops: [sol.ground.ops, sol.upstairs.ops], grab, actions: [[], []] });
    for (const k of [...sol.ground.kinds, ...sol.upstairs.kinds]) usage[k] = (usage[k] ?? 0) + 1;
    const ok = 'status' in res && res.status === 'clear';
    line =
      `${key} v${variant} ${m.modifier.padEnd(12)} bag=${m.gadgetLimit} ghosts=${m.floors[0].waves.length}+${m.floors[1].waves.length} ` +
      `par=${formatTime(sol.lockMs, true)} replay=${ok && 'lockMs' in res && res.lockMs !== null ? formatTime(res.lockMs, true) : 'FAIL'} ` +
      `down=[${sol.ground.kinds}] carry=[${sol.carried}] up=[${sol.upstairs.kinds}]`;
    assert.ok(ok && res.lockMs === sol.lockMs, 'Replay must equal par for ' + key);
    if ([...sol.ground.ops, ...sol.upstairs.ops].some(op => op.op === 'shove')) shoveSolutions++;
  }
  if (!solved) {
    failures++;
    line = `${key} UNSOLVED`;
  }
  console.log(`${line} ${(performance.now() - t0).toFixed(0)}ms`);
}
console.log(failures === 0 ? 'ALL SOLVED' : `${failures} unsolved`);
if (failures) process.exitCode = 1;
console.log('solutions using shoves:', shoveSolutions);
console.log('gadget usage in solver bests:', JSON.stringify(usage));
