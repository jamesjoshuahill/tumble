import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SONGS, pitchOf, readBar } from '../src/music.ts';
import { CEILING_STEP, LEVELS } from '../src/sim/level.ts';
import { DT, TUNING, World, type GameEvent, type Input } from '../src/sim/world.ts';

const RIGHT: Input = { move: 1, jump: false };
const IDLE: Input = { move: 0, jump: false };

/** Steps the world until `until` is true, failing after `seconds`. */
function run(w: World, input: (w: World) => Input, until: (w: World) => boolean, seconds: number) {
  const events: GameEvent[] = [];
  for (let t = 0; t < seconds; t += DT) {
    events.push(...w.step(input(w)));
    if (until(w)) return events;
  }
  assert.fail(`not reached in ${seconds}s: x=${w.player.x.toFixed(0)} y=${w.player.y.toFixed(0)}`);
}

function wait(w: World, input: Input, seconds: number) {
  const events: GameEvent[] = [];
  for (let t = 0; t < seconds; t += DT) events.push(...w.step(input));
  return events;
}

/** Puts the player on the ground track at `x` with a given speed. */
function place(w: World, x: number, speed: number) {
  const p = w.player;
  const track = w.level.tracks.find((t) => t.kind === 'ground' && t.minX <= x && t.maxX >= x)!;
  const i = track.points.findIndex((pt, n) => pt.x >= x && !track.loopAt(track.dist[n]));
  p.track = track;
  p.s = track.dist[i];
  p.speed = speed;
  w.step(IDLE);
}

const loopOf = (w: World) => w.level.tracks.flatMap((t) => t.loops)[0];

/** Holds right, and jumps at enemies. */
function bot(w: World): Input {
  const p = w.player;
  const threat = [...w.level.enemies.filter((e) => e.alive), ...w.level.spikes.filter((s) => s.kind === 'stalagmite')]
    .some((e) => e.x > p.x && e.x - p.x < 60 + p.vx * 0.3);
  const track = p.track;
  // On the stepping stones, jump from the edge.
  const edge = track?.kind === 'platform' && track.length - p.s < 40;
  return { move: 1, jump: track ? threat || edge : p.ball };
}

test('running builds up to top speed and coasts to a stop', () => {
  const w = new World();
  wait(w, RIGHT, 0.5);
  assert.ok(w.player.speed > 100 && w.player.speed < 320, 'speed builds gradually');
  const speed = w.player.speed;
  wait(w, IDLE, 0.1);
  assert.ok(w.player.speed > 0 && w.player.speed < speed, 'momentum carries on');
  wait(w, IDLE, 2);
  assert.equal(w.player.speed, 0);
});

test('jump height depends on how long the button is held', () => {
  const height = (hold: number) => {
    const w = new World();
    wait(w, IDLE, 0.2);
    const y0 = w.player.y;
    let top = y0;
    for (let t = 0; t < 1.2; t += DT) {
      w.step({ move: 0, jump: t < hold });
      top = Math.min(top, w.player.y);
    }
    assert.ok(w.player.track, 'landed');
    return y0 - top;
  };
  assert.ok(height(1) > 140);
  assert.ok(height(0.05) < 70);
});

test('slopes speed you up downhill and slow you down uphill', () => {
  const w = new World();
  const hill = 1000;
  place(w, hill + 5, 400);
  wait(w, IDLE, 0.4);
  const up = w.player.speed;
  place(w, hill + 380 + 200 + 5, 400);
  wait(w, IDLE, 0.4);
  assert.ok(up < 400 - TUNING.friction * 0.4, `uphill ${up}`);
  assert.ok(w.player.speed > 400 - TUNING.friction * 0.4, `downhill ${w.player.speed}`);
});

test('setting off is brisk, even up the steepest slope', () => {
  const w = new World();
  wait(w, RIGHT, 0.25);
  assert.ok(w.player.speed > 150, `on the flat ${w.player.speed}`);
  // Level 1's steepest: 150 up over 420, met half-way.
  const camp = w.level.tracks[0].loops[1];
  const x = camp.cx + camp.shift + 320 + 700 + 210;
  place(w, x, 0);
  const from = w.player.x;
  wait(w, RIGHT, 0.5);
  assert.ok(w.player.x - from > 40, `uphill ${w.player.x - from}`);
});

test('a running player goes right round every loop, in both directions', () => {
  // The volcano has spinning fire bars instead.
  const loops = { kettlers: 4, dunes: 4, volcano: 0 };
  for (const info of LEVELS) for (let n = 0; n < Math.max(1, loops[info.id] * 2); n++) {
    const dir = n % 2 ? -1 : 1;
    const w = new World(info.create());
    assert.equal(w.level.tracks.flatMap((t) => t.loops).length, loops[info.id]);
    if (!loops[info.id]) continue;
    w.level.enemies.length = w.level.spikes.length = 0;
    const loop = w.level.tracks.flatMap((t) => t.loops)[n >> 1];
    const [entry, exit] = dir > 0 ? [loop.cx, loop.cx + loop.shift] : [loop.cx + loop.shift, loop.cx];
    place(w, entry - dir * 350, dir * 540);
    let upsideDown = false;
    run(w, (w) => {
      if (w.player.track && Math.abs(w.player.angle) > 3) upsideDown = true;
      return { move: dir, jump: false };
    }, (w) => (w.player.x - exit) * dir > loop.r + 20, 4);
    assert.ok(upsideDown, `went over the top of ${info.name} loop ${n >> 1}, direction ${dir}`);
    assert.ok(w.player.track, 'still on the ground');
  }
});

test('a slow player does not get round the loop, and jumping does not skip it', () => {
  const slow = new World();
  const loop = loopOf(slow);
  place(slow, loop.cx - 100, 250);
  wait(slow, IDLE, 4);
  assert.ok(slow.player.x < loop.cx + loop.shift + loop.r);

  const jumper = new World();
  place(jumper, loop.cx - 330, 300);
  let over = false;
  for (let t = 0; t < 3; t += DT) {
    jumper.step({ move: 1, jump: t > 0.2 && t < 0.6 });
    if (jumper.player.track && Math.abs(jumper.player.angle) > 3) over = true;
    if (jumper.player.x > loop.cx + loop.shift + loop.r) assert.ok(over, 'passed without looping');
  }
});

test('touching an enemy costs rings, then sends you back', () => {
  const w = new World();
  const e = w.level.enemies[0];
  w.rings = 7;
  place(w, e.x - 80, 200);
  const hit = run(w, () => RIGHT, (w) => w.rings === 0, 2);
  assert.ok(hit.some((ev) => ev.type === 'hurt' && ev.lost >= 7));
  assert.ok(w.player.invulnerable > 0);

  const bare = new World();
  place(bare, e.x - 40, 200);
  bare.rings = 0;
  const events = wait(bare, RIGHT, 0.5);
  assert.ok(events.some((ev) => ev.type === 'respawn'));
});

test('jumping on an enemy defeats it', () => {
  const w = new World();
  const e = w.level.enemies[0];
  place(w, e.x - 150, 300);
  // A tap, not a full jump, which would sail over.
  const tap = (w: World): Input => ({ move: 1, jump: w.player.track !== null && e.x - w.player.x < 160 });
  const events = run(w, tap, () => !e.alive, 2);
  assert.ok(events.some((ev) => ev.type === 'enemy'));
  assert.ok(!events.some((ev) => ev.type === 'hurt'));
});

test('falling into the pit returns you to a checkpoint', () => {
  const w = new World();
  const pit = w.level.tracks.find((t) => t.kind === 'wall')!;
  w.player.track = null;
  w.player.x = pit.minX + 40;
  w.player.y = pit.points[0].y + 200;
  const events = wait(w, IDLE, 2);
  assert.ok(events.some((ev) => ev.type === 'respawn'));
  assert.ok(w.player.track, 'standing again');
});

test('a hit with no rings goes back to the last checkpoint reached', () => {
  const w = new World();
  const reached = w.level.checkpoints[1];
  place(w, reached - 20, 200);
  const lit = wait(w, RIGHT, 0.3);
  assert.ok(lit.some((ev) => ev.type === 'checkpoint' && ev.index === 1));
  const e = w.level.enemies[2]; // The first one after it.
  w.level.rings.length = 0;
  w.rings = 0;
  place(w, e.x - 80, 200);
  const events = run(w, () => RIGHT, () => w.player.x < reached + 5, 1);
  assert.ok(events.some((ev) => ev.type === 'respawn'));
  assert.ok(Math.abs(w.player.x - reached) < 5);
});

test('sand monsters are harmless buried, and hurt once out', () => {
  const w = new World(LEVELS[1].create());
  const e = w.level.enemies[0];
  e.minX = e.maxX = e.x;
  place(w, e.x, 0);
  w.rings = 5;
  run(w, () => IDLE, () => e.up === 0, 3);
  w.player.invulnerable = 0;
  w.player.hurt = false;
  place(w, e.x, 0);
  w.rings = 5;
  const buried = run(w, () => IDLE, () => e.up > 0, 3);
  assert.ok(!buried.some((ev) => ev.type === 'hurt'));
  const out = wait(w, IDLE, 0.4);
  assert.ok(out.some((ev) => ev.type === 'hurt'));
});

test('a sand monster announces each time it bursts out', () => {
  const w = new World(LEVELS[1].create());
  const count = wait(w, IDLE, 7.2).filter((ev) => ev.type === 'emerge' && ev.index === 0).length;
  assert.equal(count, 2);
});

test('enemies are heard only when near, alive and before the finish', () => {
  const w = new World();
  const e = w.level.enemies[0];
  w.level.enemies.length = 1;
  const at = (x: number) => {
    w.player.x = x;
    w.player.y = e.y;
    return w.hear('kettler');
  };
  assert.equal(at(e.x - 600).volume, 0);
  const far = at(e.x - 300);
  const near = at(e.x - 60);
  assert.ok(far.volume > 0 && near.volume > far.volume && near.volume <= 1);
  assert.ok(far.pan > 0 && at(e.x + 300).pan < 0, 'comes from the side it is on');
  assert.equal(w.hear('sandMonster').volume, 0);
  w.finished = true;
  assert.equal(w.hear(e).volume, 0);
  w.finished = false;
  e.alive = false;
  assert.equal(w.hear(e).volume, 0);
});

test('lava crabs stop to spew lava straight up, and it hurts even a ball', () => {
  const w = new World(LEVELS[2].create());
  w.level.spikes.length = w.level.fireBars.length = 0;
  w.level.enemies.length = 1;
  const e = w.level.enemies[0];
  let spews = 0;
  for (let t = 0; t < 3.9 * 3; t += DT) {
    const x = e.x;
    if (w.step(IDLE).some((ev) => ev.type === 'spew')) spews++;
    if (w.blobs.some((b) => b.vy < -490)) assert.equal(e.x, x, 'stands still');
    for (const blob of w.blobs) assert.ok(blob.x > e.minX - 2 && blob.x < e.maxX + 2, 'never flies sideways');
  }
  assert.equal(spews, 3);
  const p = w.player;
  p.track = null;
  p.ball = true;
  p.y -= 100;
  w.rings = 3;
  w.blobs.push({ x: p.x, y: p.y, vy: 0 });
  assert.ok(w.step(IDLE).some((ev) => ev.type === 'hurt'));
});

test('fire bars hurt, but every one can be run past with good timing', () => {
  const { fireBars } = LEVELS[2].create();
  assert.ok(fireBars.length > 4);
  fireBars.forEach((_, i) => {
    let clean = 0;
    const tries = 24;
    for (let n = 0; n < tries; n++) {
      const w = new World(LEVELS[2].create());
      const bar = w.level.fireBars[i];
      w.level.enemies.length = w.level.spikes.length = 0;
      w.level.fireBars.splice(0, Infinity, bar);
      bar.angle = (n / tries) * Math.PI;
      place(w, bar.x - bar.half - 100, 250);
      w.rings = 3;
      if (!wait(w, RIGHT, 1.2).some((ev) => ev.type === 'hurt')) clean++;
    }
    assert.ok(clean > tries * 0.2 && clean < tries * 0.9, `bar ${i}: ${clean} of ${tries} clean`);
  });
});

test('stalagmites hurt, but can be jumped', () => {
  const w = new World(LEVELS[2].create());
  const spike = w.level.spikes[0];
  w.level.spikes.length = 1;
  w.level.enemies.length = 0;
  const start = () => {
    place(w, spike.x - 200, 300);
    w.rings = 3;
  };
  start();
  const jump = (w: World): Input => ({ move: 1, jump: w.player.x > spike.x - 110 && w.player.x < spike.x });
  const over = run(w, jump, (w) => w.player.x > spike.x + 100, 2);
  assert.ok(!over.some((ev) => ev.type === 'hurt'));
  start();
  assert.ok(wait(w, RIGHT, 1).some((ev) => ev.type === 'hurt'));
});

test('stalactites shake, fall on you, and come back with the checkpoint', () => {
  const w = new World(LEVELS[2].create());
  const spike = w.level.spikes.find((s) => s.kind === 'stalactite')!;
  w.level.spikes.splice(0, Infinity, spike);
  w.level.enemies.length = 0;
  const state = () => spike.state;
  wait(w, IDLE, 1);
  assert.equal(state(), 'still');
  place(w, spike.x, 0);
  w.rings = 3;
  wait(w, IDLE, 0.3);
  assert.ok(state() === 'loose' && spike.y === spike.homeY, 'gives a warning');
  const fell = wait(w, IDLE, 1.5);
  assert.ok(fell.some((ev) => ev.type === 'hurt') && fell.some((ev) => ev.type === 'shatter'));
  assert.equal(state(), 'gone');
  w.player.track = null;
  w.player.x = 200;
  w.player.y = w.level.lava! + 1;
  assert.ok(w.step(IDLE).some((ev) => ev.type === 'respawn'), 'lava is deadly');
  assert.ok(state() === 'still' && spike.y === spike.homeY);
});

test('the cave roof is solid, but clear of fast leaps over the pits', () => {
  const w = new World(LEVELS[2].create());
  const { level, player: p } = w;
  level.enemies.length = level.spikes.length = level.fireBars.length = 0;
  const roof = level.ceiling!;
  const headroom = () => {
    const i = Math.floor(p.x / CEILING_STEP);
    const along = p.x / CEILING_STEP - i;
    return p.y - (roof[i].y + (roof[i + 1].y - roof[i].y) * along) - TUNING.radius;
  };
  for (let x = 200; x < level.finishX - 500; x += 170) {
    p.track = null;
    p.x = x;
    p.y = roof[Math.round(x / CEILING_STEP)].y + 80;
    p.vx = 500;
    p.vy = -1000;
    for (let t = 0; t < 0.4; t += DT) {
      w.step(RIGHT);
      assert.ok(headroom() > -1, `through the roof at ${p.x}`);
    }
  }
  const edges = level.tracks.filter((t) => t.kind === 'wall').map((t) => t.minX);
  for (let i = 0; i < edges.length; i += 2) {
    place(w, edges[i] - 60, 850);
    let least = Infinity;
    run(w, () => ({ move: 1, jump: true }), () => {
      least = Math.min(least, headroom());
      return p.x > edges[i] + 700;
    }, 2);
    assert.ok(least > 0, `bumped over the pit at ${edges[i]}`);
  }
});

test('nothing dangerous is by a checkpoint, and lava is below all ground', () => {
  for (const { create } of LEVELS) {
    const level = create();
    for (const x of level.checkpoints) {
      for (const e of level.enemies) assert.ok(x < e.minX - 60 || x > e.maxX + 60);
      for (const b of level.fireBars) assert.ok(Math.abs(x - b.x) > b.half + 150);
      for (const s of level.spikes) assert.ok(Math.abs(x - s.x) > 150);
    }
    const ground = level.tracks.filter((t) => t.kind !== 'wall').flatMap((t) => t.points.map((p) => p.y));
    if (level.lava) assert.ok(Math.max(...ground) < level.lava - 50);
  }
});

test('every song has a full bar of tune for each chord', () => {
  assert.equal(Math.round(pitchOf('A4')), 440);
  assert.equal(Math.round(pitchOf('C4')), 262);
  for (const [name, song] of Object.entries(SONGS)) {
    assert.equal(song.tune.length, song.chords.length, name);
    for (const chord of song.chords) assert.equal(chord.split(' ').map(pitchOf).length, 4, chord);
    for (const bar of song.tune) {
      assert.equal(bar.split(' ').length, 8, bar);
      readBar(bar);
    }
  }
});

test('every pit can be crossed slowly, using the platforms', () => {
  const pits = LEVELS.flatMap((info) => {
    const walls = info.create().tracks.filter((t) => t.kind === 'wall').map((t) => t.minX);
    return walls.flatMap((x, i) => (i % 2 ? [] : [{ info, left: x, right: walls[i + 1] }]));
  });
  assert.equal(pits.length, 6);
  for (const { info, left, right } of pits) {
  const w = new World(info.create());
  w.level.enemies.length = w.level.spikes.length = w.level.fireBars.length = 0;
  const stones = w.level.tracks.filter((t) => t.kind === 'platform' && t.minX > left && t.maxX < right);
  // From rest at the foot of the ramp, run up and off the end.
  place(w, left - 400, 0);
  run(w, () => RIGHT, (w) => w.player.track === null, 5);
  for (const target of [...stones, { minX: right, maxX: right + 200 }]) {
    const centre = Math.min((target.minX + target.maxX) / 2, target.minX + 60);
    // A deliberate hop: steer to the middle, land, stop.
    const steer = (jump: boolean) => (w: World): Input => {
      const p = w.player;
      const ahead = centre - (p.x + p.vx * 0.22);
      return { move: Math.abs(ahead) < 6 ? 0 : ahead > 0 ? 1 : -1, jump };
    };
    if (w.player.track) w.step(steer(true)(w));
    run(w, steer(true), (w) => w.player.track !== null, 3);
    assert.ok(w.player.x > target.minX - 5 && w.player.x < target.maxX + 5, `landed at ${w.player.x}, wanted ${target.minX}`);
    // Brake and settle near the middle before the next hop.
    run(w, steer(false), (w) => Math.abs(w.player.speed) < 40 && Math.abs(w.player.x - centre) < 40, 3);
  }
  }
});

for (const info of LEVELS) test(`${info.name} can be finished`, () => {
  const w = new World(info.create());
  const events = run(w, bot, (w) => w.finished, 90);
  const count = (type: GameEvent['type']) => events.filter((e) => e.type === type).length;
  console.log(`${info.name}: finished in ${w.time.toFixed(1)}s, ${w.rings}/${w.level.rings.length} rings, ` +
    `${w.defeated} enemies, hurt ${count('hurt')}, respawned ${count('respawn')}`);
  // The volcano is meant to be hard, so the simple-minded bot may need a few goes.
  assert.ok(count('respawn') <= (info.id === 'volcano' ? 6 : 0), `sent back ${count('respawn')} times`);
  wait(w, RIGHT, 4);
  assert.equal(w.player.speed, 0, 'comes to rest after the line');
  assert.ok(w.player.x < w.level.width);
});
