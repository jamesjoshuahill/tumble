import { Track, TrackBuilder } from './track.ts';

export interface Ring {
  x: number;
  y: number;
  taken: boolean;
}

export interface Enemy {
  x: number;
  y: number;
  minX: number;
  maxX: number;
  dir: 1 | -1;
  alive: boolean;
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

export const ENEMY_RADIUS = 22;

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

/** Level 1: Lantern Mesa. */
export function createLevel(): Level {
  const bottom = 1500;
  const rings: Ring[] = [];
  const enemies: Enemy[] = [];

  // Ground. The named x positions are used below to place things.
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
  b.gap(500, 60, bottom + 200);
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

  const platform = (x: number, y: number, w: number) => {
    const points = [];
    for (let i = 0; i <= w / 10; i++) points.push({ x: x + i * 10, y });
    tracks.push(new Track('platform', points));
  };
  // Stepping stones for anyone who reaches the pit too slowly to fly over it.
  platform(pit + 70, pitY + 50, 130);
  platform(pit + 290, pitY + 50, 130);
  // An optional high route over the meadow after the pit.
  platform(landing + 260, groundY(tracks, landing + 260)! - 120, 180);
  platform(landing + 520, groundY(tracks, landing + 520)! - 230, 220);

  // Rings.
  const row = (x: number, n: number, up = 36, gap = 52) => {
    for (let i = 0; i < n; i++) {
      const rx = x + i * gap;
      rings.push({ x: rx, y: groundY(tracks, rx)! - up, taken: false });
    }
  };
  const arc = (cx: number, baseY: number, n: number, w: number, h: number) => {
    for (let i = 0; i < n; i++) {
      const u = (i / (n - 1)) * 2 - 1;
      rings.push({ x: cx + (u * w) / 2, y: baseY - h * (1 - u * u), taken: false });
    }
  };
  row(520, 5);
  row(hillA + 400, 4);
  arc(meadow + 390, 800, 5, 260, 70);
  row(climb + 480, 4);
  row(drop + 200, 8, 36, 64);
  for (const track of tracks) {
    for (const { start, end } of track.loops) {
      for (let i = 0; i < 12; i++) {
        const at = track.sample(start + ((end - start) * (i + 1.5)) / 14);
        rings.push({ x: at.x + at.nx * 36, y: at.y + at.ny * 36, taken: false });
      }
    }
  }
  row(loopEnd + 230, 4);
  row(rollers + 200, 5);
  row(rollers + 800, 5);
  row(camp + 760, 6);
  arc(pit + 250, pitY - 20, 7, 420, 90);
  row(landing + 60, 3);
  arc(landing + 350, groundY(tracks, landing + 350)! - 156, 3, 100, 0);
  arc(landing + 630, groundY(tracks, landing + 630)! - 266, 4, 150, 0);
  row(steps + 450, 5);
  row(summit + 150, 12, 36, 70);

  // Enemies patrol level ground.
  const enemy = (x: number, range: number) => {
    enemies.push({
      x,
      y: groundY(tracks, x)! - ENEMY_RADIUS,
      minX: x - range,
      maxX: x + range,
      dir: -1,
      alive: true,
    });
  };
  enemy(meadow + 390, 110);
  enemy(climb + 620, 70);
  enemy(loopEnd + 400, 90);
  enemy(camp + 380, 130);
  enemy(landing + 560, 130);
  enemy(steps + 640, 110);
  enemy(steps + 1500, 120);

  return {
    tracks,
    rings,
    enemies,
    checkpoints: [160, loopEnd + 230, landing + 80],
    finishX,
    width,
    bottom,
  };
}
