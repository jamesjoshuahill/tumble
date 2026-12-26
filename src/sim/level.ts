import { Track, TrackBuilder } from './track.ts';

export interface Ring {
  x: number;
  y: number;
  taken: boolean;
}

export interface Enemy {
  /** Kettlers walk about. Sand monsters creep along buried, then burst out. */
  kind: 'kettler' | 'sandMonster';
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
  /** Seconds into its cycle of hiding and bursting out. */
  clock: number;
}

export interface Level {
  tracks: Track[];
  rings: Ring[];
  enemies: Enemy[];
  /** Where the player starts, then where they come back after a fall. */
  checkpoints: number[];
  finishX: number;
  /** The camera and player stay inside this box; below `bottom` is a fall. */
  width: number;
  bottom: number;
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

/** Tools for putting things on finished ground. */
class Furnisher {
  readonly rings: Ring[] = [];
  readonly enemies: Enemy[] = [];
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
    checkpoints: [160, loopEnd + 240, landing + 80, landing2 + 80],
    finishX,
    width: finishX + 1100,
    bottom: BOTTOM,
  };
}

export interface LevelInfo {
  /** Also names the level's colours and backdrop: see THEMES in art.ts. */
  id: 'kettlers' | 'dunes';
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
];
