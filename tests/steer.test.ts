import assert from 'node:assert/strict';
import { test } from 'node:test';
import { restingX, steer } from '../src/input/steer.ts';
import { DT, World } from '../src/sim/world.ts';
import { VIEW_W } from '../src/view.ts';

const steerWorld = (w: World, pointerX: number) => steer(pointerX, restingX(w.player.x, w.level.width));

test('Tumble runs towards the side the pointer is on, and coasts when it is close', () => {
  assert.equal(steer(900, 640), 1);
  assert.equal(steer(300, 640), -1);
  for (const pointer of [590, 640, 690]) assert.equal(steer(pointer, 640), 0);
});

test('he stands in the middle of the view, or nearer the edge at either end of a level', () => {
  const width = 10000;
  assert.equal(restingX(5000, width), VIEW_W / 2);
  assert.equal(restingX(200, width), 200);
  assert.equal(restingX(width - 200, width), VIEW_W - 200);
});

test('a pointer held to the right carries him through a loop', () => {
  const w = new World();
  w.level.enemies.length = 0;
  const loop = w.level.tracks.flatMap((t) => t.loops)[0];
  let over = false;
  for (let t = 0; t < 20 && w.player.x < loop.cx + loop.shift + loop.r + 50; t += DT) {
    const move = steerWorld(w, 1000);
    assert.equal(move, 1, `at ${w.player.x}`);
    w.step({ move, jump: false });
    if (w.player.track && Math.abs(w.player.angle) > 3) over = true;
  }
  assert.ok(over, 'went over the top');
  assert.ok(w.player.x > loop.cx + loop.shift + loop.r, `came out at ${w.player.x}`);
});

for (const pointer of [60, 450, 600]) {
  test(`he settles by a still pointer at ${pointer} at the start of a level`, () => {
    const w = new World();
    w.level.enemies.length = 0;
    let turns = 0;
    let last = 0;
    for (let t = 0; t < 6; t += DT) {
      const move = steerWorld(w, pointer);
      if (move !== 0 && move !== last) {
        turns++;
        last = move;
      }
      w.step({ move, jump: false });
    }
    assert.ok(w.player.speed === 0, `still going at ${w.player.speed}`);
    assert.ok(Math.abs(restingX(w.player.x, w.level.width) - pointer) <= 60, `stopped at ${w.player.x}`);
    assert.ok(turns <= 2, `changed direction ${turns} times`);
  });
}
