import { Track, TrackBuilder } from './track.ts';

export interface Ring {
  x: number;
  y: number;
  taken: boolean;
}

export interface Enemy {
  /**
   * Kettlers walk about. Sand monsters creep along buried, then burst out.
   * Lava crabs scuttle about, and stop now and then to spew lava upwards.
   */
  kind: 'kettler' | 'sandMonster' | 'lavaCrab';
  x: number;
  y: number;
  radius: number;
  /** Height of the ground it lives on. */
  ground: number;
  minX: number;
  maxX: number;
  dir: 1 | -1;
  alive: boolean;
  /** How far out of the ground it is, from 0 (buried) to 1. */
  up: number;
  /** Seconds into its cycle of hiding and bursting out, or walking and spewing. */
  clock: number;
}

/** A bar that spins on a post, with fire at both ends. Only the fire hurts. */
export interface FireBar {
  /** The middle, which it spins about. */
  x: number;
  y: number;
  /** Height of the ground its post stands on. */
  ground: number;
  /** From the middle to either end. */
  half: number;
  angle: number;
  /** Radians per second. Positive is clockwise. */
  spin: number;
}

/** A spike of rock that hurts to touch, even in a ball. */
export interface Spike {
  /** Stalagmites stand on the ground. Stalactites hang, then fall on you. */
  kind: 'stalagmite' | 'stalactite';
  x: number;
  /** The wide end: the ground for a stalagmite, the ceiling for a stalactite. */
  y: number;
  /** Where `y` starts, for putting it back. */
  homeY: number;
  height: number;
  /** Half the width of the wide end. */
  half: number;
  /** A stalactite comes loose when the player is this close, sideways. */
  reach: number;
  state: 'still' | 'loose' | 'falling' | 'gone';
  /** Seconds spent loose. */
  clock: number;
  vy: number;
}

export interface Level {
  tracks: Track[];
  rings: Ring[];
  enemies: Enemy[];
  spikes: Spike[];
  fireBars: FireBar[];
  /** Where the player starts, then where they come back after a fall. */
  checkpoints: number[];
  finishX: number;
  /** The camera and player stay inside this box; below `bottom` is a fall. */
  width: number;
  bottom: number;
  /** Height of the lava at the bottom of the pits, if there is any. */
  lava?: number;
  /** The roof of a cave, from left to right, `CEILING_STEP` apart. Solid to the player. */
  ceiling?: { x: number; y: number }[];
}

const BOTTOM = 1500;

/** Height of the ground at `x`, ignoring loops and platforms. */
export function groundY(tracks: Track[], x: number): number | undefined {
  for (const t of tracks) {
    if (t.kind !== 'ground' || x < t.minX || x > t.maxX) continue;
    for (let i = 0; i < t.points.length - 1; i++) {
      const a = t.points[i];
      const b = t.points[i + 1];
      if (t.loopAt((t.dist[i] + t.dist[i + 1]) / 2)) continue;
      if (x >= a.x && x <= b.x) return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
    }
  }
  return undefined;
}

export const CEILING_STEP = 32;
/** How much higher the roof is over pits, to leave room for leaps off the ramps. */
const PIT_HEADROOM = 110;

/** A bumpy cave roof that keeps a comfortable distance above the ground. */
function makeCeiling(tracks: Track[], width: number): { x: number; y: number }[] {
  const ground: number[] = [];
  let last = 0;
  for (let x = 0; x <= width + CEILING_STEP; x += CEILING_STEP) {
    const y = groundY(tracks, x);
    if (y !== undefined) last = y;
    ground.push(y ?? last - PIT_HEADROOM);
  }
  const window = (values: number[], i: number, reach: number) => values.slice(Math.max(0, i - reach), i + reach + 1);
  const highest = ground.map((_, i) => Math.min(...window(ground, i, 10)));
  return highest.map((_, i) => {
    const near = window(highest, i, 8);
    const smooth = near.reduce((a, b) => a + b, 0) / near.length;
    return { x: i * CEILING_STEP, y: smooth - 350 + Math.sin(i * 0.9) * 12 + Math.sin(i * 0.37) * 16 };
  });
}

/** Tools for putting things on finished ground. */
class Furnisher {
  readonly rings: Ring[] = [];
  readonly enemies: Enemy[] = [];
  readonly spikes: Spike[] = [];
  readonly fireBars: FireBar[] = [];
  readonly tracks: Track[];

  constructor(tracks: Track[]) {
    this.tracks = tracks;
  }

  ground(x: number): number {
    const y = groundY(this.tracks, x);
    if (y === undefined) throw new Error(`No ground at ${x}`);
    return y;
  }

  readonly platform = (x: number, y: number, w: number): void => {
    const points = [];
    for (let i = 0; i <= w / 10; i++) points.push({ x: x + i * 10, y });
    this.tracks.push(new Track('platform', points));
  };

  /** A row of rings that follows the ground. */
  readonly row = (x: number, n: number, up = 36, gap = 52): void => {
    for (let i = 0; i < n; i++) {
      const rx = x + i * gap;
      this.rings.push({ x: rx, y: this.ground(rx) - up, taken: false });
    }
  };

  /** An arch of rings, `h` high in the middle. */
  readonly arc = (cx: number, baseY: number, n: number, w: number, h: number): void => {
    for (let i = 0; i < n; i++) {
      const u = (i / (n - 1)) * 2 - 1;
      this.rings.push({ x: cx + (u * w) / 2, y: baseY - h * (1 - u * u), taken: false });
    }
  };

  /** Rings round the inside of every loop. */
  readonly ringLoops = (): void => {
    for (const track of this.tracks) {
      for (const { start, end } of track.loops) {
        for (let i = 0; i < 12; i++) {
          const at = track.sample(start + ((end - start) * (i + 1.5)) / 14);
          this.rings.push({ x: at.x + at.nx * 36, y: at.y + at.ny * 36, taken: false });
        }
      }
    }
  };

  /** Enemies roam `range` either side of `x`, which should be level ground. */
  private enemy(kind: Enemy['kind'], radius: number, x: number, range: number): void {
    const ground = this.ground(x);
    const buried = kind === 'sandMonster';
    this.enemies.push({
      kind, x, radius, ground,
      y: ground + (buried ? radius : -radius),
      minX: x - range,
      maxX: x + range,
      dir: -1,
      alive: true,
      up: buried ? 0 : 1,
      // Out of step with each other.
      clock: (this.enemies.length * 0.9) % 1.5,
    });
  }

  readonly kettler = (x: number, range: number): void => this.enemy('kettler', 22, x, range);
  readonly sandMonster = (x: number, range: number): void => this.enemy('sandMonster', 27, x, range);
  readonly lavaCrab = (x: number, range: number): void => this.enemy('lavaCrab', 24, x, range);

  /** The fire just clears the ground, so you can pass while the bar is level. */
  readonly fireBar = (x: number, half: number, spin: number): void => {
    const ground = this.ground(x);
    this.fireBars.push({ x, y: ground - half - 18, ground, half, spin, angle: this.fireBars.length * 0.8 });
  };

  private spike(kind: Spike['kind'], x: number, y: number, height: number, reach: number): void {
    this.spikes.push({ kind, x, y, homeY: y, height, half: height * 0.3, reach, state: 'still', clock: 0, vy: 0 });
  }

  readonly stalagmite = (x: number, height: number): void => this.spike('stalagmite', x, this.ground(x), height, 0);

  /**
   * Hangs from `ceiling`. A `reach` of about 300 catches a slow player, and
   * about 550 one at full speed.
   */
  readonly stalactite = (ceiling: { y: number }[], x: number, height: number, reach: number): void =>
    this.spike('stalactite', x, ceiling[Math.round(x / CEILING_STEP)].y - 8, height, reach);
}

function createLandOfTheKettlers(): Level {
  // The named x positions are used below to place things.
  const b = new TrackBuilder(-300, 900);
  b.flat(1300);
  const hillA = b.x;
  b.slope(380, -110).flat(200).slope(380, 110);
  const meadow = b.x;
  b.flat(750);
  const climb = b.x;
  b.slope(450, -150).flat(300);
  const drop = b.x;
  b.slope(760, 280).flat(420);
  b.loop(170);
  const loopEnd = b.x;
  b.flat(620);
  const rollers = b.x;
  b.slope(300, -90).slope(300, 90).slope(300, -90).slope(300, 90);
  b.flat(340).loop(150).flat(320);
  const camp = b.x;
  b.flat(700).slope(420, -150).flat(180).slope(560, 200).flat(160).ramp(320, 110);
  const pit = b.x;
  const pitY = b.y;
  b.gap(500, 60, BOTTOM + 200);
  const landing = b.x;
  b.flat(900);
  const steps = b.x;
  b.slope(420, -140).flat(420).slope(420, -140).flat(480);
  const summit = b.x;
  b.slope(1000, 370).flat(420).loop(210).flat(520).loop(170).flat(620);
  const finishX = b.x;
  b.flat(1500);
  const width = finishX + 1100;
  const tracks = b.finish();


  const f = new Furnisher(tracks);
  const { platform, row, arc, ringLoops, kettler } = f;
  // Stepping stones for anyone who reaches the pit too slowly to fly over it.
  platform(pit + 70, pitY + 50, 130);
  platform(pit + 290, pitY + 50, 130);
  // An optional high route over the meadow after the pit.
  platform(landing + 260, f.ground(landing + 260) - 120, 180);
  platform(landing + 520, f.ground(landing + 520) - 230, 220);

  row(520, 5);
  row(hillA + 400, 4);
  arc(meadow + 390, 800, 5, 260, 70);
  row(climb + 480, 4);
  row(drop + 200, 8, 36, 64);
  ringLoops();
  row(loopEnd + 230, 4);
  row(rollers + 200, 5);
  row(rollers + 800, 5);
  row(camp + 760, 6);
  arc(pit + 250, pitY - 20, 7, 420, 90);
  row(landing + 60, 3);
  arc(landing + 350, f.ground(landing + 350) - 156, 3, 100, 0);
  arc(landing + 630, f.ground(landing + 630) - 266, 4, 150, 0);
  row(steps + 450, 5);
  row(summit + 150, 12, 36, 70);

  kettler(meadow + 390, 110);
  kettler(climb + 620, 70);
  kettler(loopEnd + 400, 90);
  kettler(camp + 380, 130);
  kettler(landing + 560, 130);
  kettler(steps + 640, 110);
  kettler(steps + 1500, 120);

  return {
    tracks,
    rings: f.rings,
    enemies: f.enemies,
    spikes: f.spikes,
    fireBars: f.fireBars,
    checkpoints: [160, loopEnd + 230, landing + 80],
    finishX,
    width,
    bottom: BOTTOM,
  };
}

function createDunesOfDoom(): Level {
  const b = new TrackBuilder(-300, 900);
  b.flat(1000).slope(420, -130).slope(420, 130);
  const hollow = b.x;
  b.flat(420).slope(360, -110).slope(360, 110);
  const bones = b.x;
  b.flat(660);
  const climb = b.x;
  b.slope(520, -200).flat(260);
  const drop = b.x;
  b.slope(820, 330).flat(420).loop(190);
  const loopEnd = b.x;
  b.flat(720);
  const waves = b.x;
  for (let i = 0; i < 3; i++) b.slope(340, -110).slope(340, 110);
  const camp = b.x;
  b.flat(560).slope(500, -180).flat(200).slope(640, 240).flat(160).ramp(320, 110);
  const pit = b.x;
  const pitY = b.y;
  b.gap(720, 60, BOTTOM + 200);
  const landing = b.x;
  b.flat(960);
  const steps = b.x;
  b.slope(420, -150).flat(460).slope(420, -150).flat(460).slope(620, 180).flat(200).ramp(300, 90);
  const pit2 = b.x;
  const pit2Y = b.y;
  b.gap(500, 60, BOTTOM + 200);
  const landing2 = b.x;
  b.flat(860).slope(480, -180);
  const summit = b.x;
  b.flat(300);
  const plunge = b.x;
  b.slope(1100, 420).flat(440).loop(210).flat(560).loop(180).flat(520).loop(150).flat(640);
  const finishX = b.x;
  b.flat(1500);

  const f = new Furnisher(b.finish());
  const { platform, row, arc, ringLoops, sandMonster } = f;

  // Stepping stones, for anyone too slow to fly the pits.
  for (const dx of [70, 290, 510]) platform(pit + dx, pitY + 50, 130);
  for (const dx of [70, 290]) platform(pit2 + dx, pit2Y + 50, 130);
  // A high road over the monsters.
  platform(landing + 260, f.ground(landing) - 120, 180);
  platform(landing + 520, f.ground(landing) - 230, 260);

  row(420, 5);
  arc(1120, 730, 5, 300, 30);
  row(hollow + 60, 5);
  arc(bones + 330, f.ground(bones) - 90, 7, 360, 80);
  row(climb + 540, 4);
  row(drop + 200, 9, 36, 64);
  ringLoops();
  row(loopEnd + 260, 3);
  for (let i = 0; i < 3; i++) row(waves + 236 + i * 680, 5);
  row(camp + 1080, 4);
  arc(pit + 360, pitY - 20, 9, 600, 100);
  row(landing + 60, 3);
  arc(landing + 350, f.ground(landing) - 156, 3, 100, 0);
  arc(landing + 650, f.ground(landing) - 266, 5, 190, 0);
  row(steps + 470, 6);
  arc(pit2 + 250, pit2Y - 20, 7, 420, 90);
  row(landing2 + 60, 4);
  row(plunge + 150, 14, 36, 70);

  sandMonster(hollow + 210, 80);
  sandMonster(bones + 330, 130);
  sandMonster(climb + 650, 60);
  sandMonster(loopEnd + 500, 90);
  sandMonster(camp + 200, 90);
  sandMonster(camp + 420, 90);
  sandMonster(landing + 560, 140);
  sandMonster(steps + 650, 120);
  sandMonster(steps + 1520, 120);
  sandMonster(landing2 + 420, 90);
  sandMonster(landing2 + 660, 90);
  sandMonster(summit + 150, 80);

  return {
    tracks: f.tracks,
    rings: f.rings,
    enemies: f.enemies,
    spikes: f.spikes,
    fireBars: f.fireBars,
    checkpoints: [160, loopEnd + 240, landing + 80, landing2 + 80],
    finishX,
    width: finishX + 1100,
    bottom: BOTTOM,
  };
}

function createIntoTheVolcano(): Level {
  // Pit edges are kept low, near the lava, so that you can see it as you cross.
  const lava = 1250;
  const b = new TrackBuilder(-300, 900);
  b.flat(1100).slope(420, -120);
  const ledge = b.x;
  b.flat(520).slope(460, 160);
  const cavern = b.x;
  b.flat(980).slope(460, -180);
  const perch = b.x;
  b.flat(320);
  const drop = b.x;
  b.slope(760, 280);
  const forge = b.x;
  b.flat(1120);
  const forgeEnd = b.x;
  b.flat(860);
  const waves = b.x;
  for (let i = 0; i < 2; i++) b.slope(340, -110).slope(340, 110);
  const camp = b.x;
  b.flat(760).slope(420, 70).flat(240).ramp(320, 110);
  const pit = b.x;
  const pitY = b.y;
  b.gap(940, 60, BOTTOM + 200);
  const landing = b.x;
  b.flat(1100);
  const steps = b.x;
  b.slope(420, -160).flat(500).slope(420, -160).flat(560);
  const descent = b.x;
  b.slope(1000, 370).flat(200).ramp(320, 110);
  const pit2 = b.x;
  const pit2Y = b.y;
  b.gap(720, 60, BOTTOM + 200);
  const landing2 = b.x;
  b.flat(980).slope(480, -180);
  const summit = b.x;
  b.flat(480).slope(480, 180).flat(200).ramp(300, 90);
  const pit3 = b.x;
  const pit3Y = b.y;
  b.gap(940, 60, BOTTOM + 200);
  const landing3 = b.x;
  b.flat(900).slope(480, -230);
  const brink = b.x;
  b.flat(340);
  const plunge = b.x;
  b.slope(900, 330);
  const gauntlet = b.x;
  b.flat(1300).slope(420, -140);
  const mound = b.x;
  b.flat(560).slope(420, 140);
  const lastStretch = b.x;
  b.flat(1300);
  const finishX = b.x;
  b.flat(1500);

  const width = finishX + 1100;
  const f = new Furnisher(b.finish());
  const { platform, row, arc, lavaCrab, stalagmite, fireBar } = f;
  const ceiling = makeCeiling(f.tracks, width);
  const stalactite = (x: number, height: number, reach: number) => f.stalactite(ceiling, x, height, reach);

  // Smaller stepping stones, further apart than in the other levels. The first is
  // wider, as you come off the ramp with some speed.
  for (const [x, y, n] of [[pit, pitY, 4], [pit2, pit2Y, 3], [pit3, pit3Y, 4]]) {
    for (let i = 0; i < n; i++) platform(x + 90 + i * 220, y + 50, i ? 100 : 150);
  }

  row(420, 5);
  arc(ledge + 260, f.ground(ledge) - 110, 5, 240, 50);
  arc(cavern + 330, f.ground(cavern) - 120, 5, 180, 40);
  arc(cavern + 700, f.ground(cavern) - 120, 5, 180, 40);
  row(drop + 200, 8, 36, 64);
  row(forge + 230, 4);
  row(forge + 630, 4);
  row(forgeEnd + 240, 4);
  for (let i = 0; i < 2; i++) row(waves + 236 + i * 680, 5);
  row(camp + 60, 4);
  arc(pit + 470, pitY - 20, 11, 800, 110);
  row(landing + 60, 5);
  row(steps + 470, 5);
  row(descent + 200, 9, 36, 70);
  arc(pit2 + 360, pit2Y - 20, 9, 600, 100);
  row(landing2 + 60, 5);
  arc(pit3 + 470, pit3Y - 20, 11, 800, 110);
  row(landing3 + 60, 5);
  row(landing3 + 700, 4);
  row(plunge + 150, 11, 36, 70);
  row(gauntlet + 480, 4);
  row(gauntlet + 900, 4);
  row(mound + 200, 4);
  row(lastStretch + 480, 4);
  row(lastStretch + 900, 6);

  lavaCrab(ledge + 260, 120);
  lavaCrab(cavern + 510, 70);
  lavaCrab(perch + 160, 90);
  lavaCrab(forgeEnd + 640, 110);
  lavaCrab(camp + 330, 80);
  lavaCrab(landing + 480, 70);
  lavaCrab(steps + 1650, 100);
  lavaCrab(landing2 + 440, 70);
  lavaCrab(summit + 240, 120);
  lavaCrab(landing3 + 330, 90);
  lavaCrab(brink + 170, 90);

  stalagmite(cavern + 330, 50);
  stalagmite(camp + 470, 52);
  stalagmite(landing + 660, 54);
  stalagmite(steps + 1440, 54);
  stalagmite(landing2 + 620, 56);

  // Where the other levels have loops, this one has fire. A positive spin sweeps
  // the low fire towards you, which is much harder, so there are few of those.
  fireBar(forge + 330, 105, -1.3);
  fireBar(forge + 730, 115, -1.4);
  fireBar(waves + 340, 100, -1.3);
  fireBar(steps + 680, 110, 1.2);
  fireBar(landing3 + 620, 110, -1.5);
  fireBar(gauntlet + 380, 110, -1.5);
  fireBar(gauntlet + 860, 120, 1.3);
  fireBar(mound + 280, 120, -1.6);
  fireBar(lastStretch + 380, 110, -1.5);
  fireBar(lastStretch + 800, 125, 1.4);

  stalactite(cavern + 120, 84, 300);
  stalactite(cavern + 420, 100, 420);
  stalactite(cavern + 780, 90, 300);
  stalactite(waves + 1020, 100, 540);
  stalactite(camp + 200, 90, 330);
  stalactite(landing + 420, 100, 450);
  stalactite(landing + 760, 90, 300);
  stalactite(descent + 420, 100, 560);
  stalactite(descent + 640, 90, 560);
  stalactite(landing2 + 520, 100, 420);
  stalactite(landing2 + 900, 90, 300);
  stalactite(summit + 380, 100, 400);
  stalactite(landing3 + 430, 90, 300);
  stalactite(plunge + 450, 100, 600);

  return {
    tracks: f.tracks,
    rings: f.rings,
    enemies: f.enemies,
    spikes: f.spikes,
    fireBars: f.fireBars,
    checkpoints: [160, forgeEnd + 230, landing + 80, landing2 + 80, landing3 + 80],
    finishX,
    width,
    bottom: BOTTOM,
    lava,
    ceiling,
  };
}

export interface LevelInfo {
  /** Also names the level's colours and backdrop: see THEMES in art.ts. */
  id: 'kettlers' | 'dunes' | 'volcano';
  name: string;
  /** What its enemies are called, for the score. */
  enemies: string;
  /** Tumble's speech bubble at the start. */
  greeting: string;
  create: () => Level;
}

/** In playing order: finishing one unlocks the next. */
export const LEVELS: LevelInfo[] = [
  {
    id: 'kettlers',
    name: 'Land of the Kettlers',
    enemies: 'Kettlers',
    greeting: "Hi, I'm Tumble!",
    create: createLandOfTheKettlers,
  },
  {
    id: 'dunes',
    name: 'Dunes of Doom',
    enemies: 'Sand monsters',
    greeting: 'Watch the sand!',
    create: createDunesOfDoom,
  },
  {
    id: 'volcano',
    name: 'Into the Volcano',
    enemies: 'Lava crabs',
    greeting: 'Hot hot hot!',
    create: createIntoTheVolcano,
  },
];
