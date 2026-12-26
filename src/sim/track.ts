/**
 * Terrain is made of tracks: finely sampled, one-sided polylines.
 *
 * A grounded player is stored as a distance along a track, which is what makes
 * loops simple: a loop is just a stretch of track that goes all the way round.
 * The solid side is on the left of the direction of travel, so "up" when the
 * track runs rightwards, and inwards on a loop.
 */

export type TrackKind = 'ground' | 'platform' | 'wall';

export interface Loop {
  /** Where the way in starts to climb. The way out lands `shift` further on. */
  cx: number;
  cy: number;
  r: number;
  shift: number;
  /** Distances along the track where the loop starts, tops out and ends. */
  start: number;
  mid: number;
  end: number;
  /** Set by the simulation: is the player beyond the top of this loop? */
  passed: boolean;
}

export interface Sample {
  x: number;
  y: number;
  /** Unit tangent. */
  tx: number;
  ty: number;
  /** Unit normal, pointing out of the solid. */
  nx: number;
  ny: number;
}

interface Point {
  x: number;
  y: number;
}

const STEP = 8;

export class Track {
  readonly kind: TrackKind;
  readonly points: Point[];
  readonly dist: number[] = [0];
  readonly loops: Loop[] = [];
  readonly minX: number;
  readonly maxX: number;

  constructor(kind: TrackKind, points: Point[]) {
    this.kind = kind;
    this.points = points;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      this.dist.push(this.dist[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
    }
    this.minX = Math.min(...points.map((p) => p.x));
    this.maxX = Math.max(...points.map((p) => p.x));
  }

  get length(): number {
    return this.dist[this.dist.length - 1];
  }

  /** The loop covering distance `s`, if any. */
  loopAt(s: number): Loop | undefined {
    return this.loops.find((l) => s > l.start && s < l.end);
  }

  private segmentAt(s: number): number {
    let lo = 0;
    let hi = this.points.length - 2;
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (this.dist[m] <= s) lo = m;
      else hi = m - 1;
    }
    return lo;
  }

  private vertexTangent(i: number): Point {
    const a = this.points[Math.max(0, i - 1)];
    const b = this.points[Math.min(this.points.length - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    return { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  }

  /** Position and smoothed direction at distance `s`. */
  sample(s: number): Sample {
    const i = this.segmentAt(s);
    const a = this.points[i];
    const b = this.points[i + 1];
    const u = Math.min(1, Math.max(0, (s - this.dist[i]) / (this.dist[i + 1] - this.dist[i])));
    const ta = this.vertexTangent(i);
    const tb = this.vertexTangent(i + 1);
    let tx = ta.x + (tb.x - ta.x) * u;
    let ty = ta.y + (tb.y - ta.y) * u;
    const len = Math.hypot(tx, ty);
    tx /= len;
    ty /= len;
    return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, tx, ty, nx: ty, ny: -tx };
  }
}

/** Draws ground from left to right with a moving cursor. */
export class TrackBuilder {
  readonly tracks: Track[] = [];
  x: number;
  y: number;
  private points: Point[];
  private loops: { cx: number; cy: number; r: number; shift: number; from: number; to: number }[] = [];

  constructor(x: number, y: number) {
    this.x = x;
    this.y = y;
    this.points = [{ x, y }];
  }

  private curve(dx: number, dy: number, ease: (u: number) => number): this {
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / STEP));
    const { x, y } = this;
    for (let i = 1; i <= n; i++) {
      this.points.push({ x: x + (dx * i) / n, y: y + dy * ease(i / n) });
    }
    this.x = x + dx;
    this.y = y + dy;
    return this;
  }

  flat(dx: number): this {
    return this.curve(dx, 0, () => 0);
  }

  /** A smooth slope, level at both ends. Negative `dy` goes up. */
  slope(dx: number, dy: number): this {
    return this.curve(dx, dy, (u) => (1 - Math.cos(Math.PI * u)) / 2);
  }

  /** A ramp that starts level and gets steeper, for launching off. */
  ramp(dx: number, height: number): this {
    return this.curve(dx, -height, (u) => u * u);
  }

  /**
   * A loop that drifts forwards a little as it goes round, so the way out
   * lands just past the way in. More drift makes it taller and narrower.
   */
  loop(r: number): this {
    const shift = r * 0.3;
    const cx = this.x;
    const cy = this.y - r;
    const n = Math.ceil((Math.PI * r) / STEP) * 2;
    const from = this.points.length - 1;
    for (let i = 1; i <= n; i++) {
      const a = (Math.PI * 2 * i) / n;
      this.points.push({ x: cx + r * Math.sin(a) + (shift * i) / n, y: cy + r * Math.cos(a) });
    }
    this.x += shift;
    this.loops.push({ cx, cy, r, shift, from, to: this.points.length - 1 });
    return this;
  }

  /** Ends this piece of ground, and starts the next one across a pit. */
  gap(dx: number, dy: number, floor: number): this {
    const left = { x: this.x, y: this.y };
    this.finish();
    this.x += dx;
    this.y += dy;
    this.points = [{ x: this.x, y: this.y }];
    this.tracks.push(
      new Track('wall', [left, { x: left.x, y: floor }]),
      new Track('wall', [{ x: this.x, y: floor }, { x: this.x, y: this.y }]),
    );
    return this;
  }

  finish(): Track[] {
    const track = new Track('ground', this.points);
    for (const { cx, cy, r, shift, from, to } of this.loops) {
      const start = track.dist[from];
      const end = track.dist[to];
      track.loops.push({ cx, cy, r, shift, start, mid: (start + end) / 2, end, passed: false });
    }
    this.loops = [];
    this.tracks.push(track);
    return this.tracks;
  }
}
