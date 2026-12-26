import { CEILING_STEP, LEVELS, groundY, type Enemy, type FireBar, type Level, type Spike } from './level.ts';
import type { Sample, Track } from './track.ts';

/** The simulation always advances by this much, whatever the frame rate. */
export const DT = 1 / 120;

/** Units are pixels and seconds. */
export const TUNING = {
  radius: 22,
  accel: 340,
  /** Extra push from a standstill, fading to nothing at `launchSpeed`. */
  launch: 450,
  launchSpeed: 300,
  friction: 340,
  brake: 1700,
  /** Fastest you can get by running on the flat. Slopes can take you past it. */
  topSpeed: 560,
  maxSpeed: 1100,
  /** Loss of speed per second when running faster than topSpeed. */
  overspeedDrag: 50,
  /** How strongly slopes speed you up and slow you down. */
  slope: 650,
  airAccel: 680,
  gravity: 1300,
  jump: 640,
  /** Upward speed left when the jump button is let go early. */
  jumpCut: 260,
  /** Below this speed you drop off walls and ceilings. */
  stickSpeed: 170,
  coyote: 0.08,
  jumpBuffer: 0.1,
  invulnerable: 2,
};

/** A surface at least this upright (normal y) holds you at any speed. */
const STANDABLE_NY = -0.05;
const RING_RADIUS = 18;
const ENEMY_SPEED = 60;
/** A sand monster hides, bursts out, stays up, then sinks: seconds for each. */
const MONSTER = { hide: 1.6, rise: 0.3, stay: 1.3, sink: 0.4 };
/** A lava crab walks, stops to swell up, then spews: seconds for each. */
const CRAB = { walk: 2.6, swell: 0.6, spew: 0.7 };
const CRAB_SPEED = 95;
/** Upward speeds of the blobs in one eruption, evenly spread over its time. */
const SPEW_SPEEDS = [700, 560, 660, 500, 620];
const BLOB = { radius: 9, gravity: 900 };
const FIRE_RADIUS = 13;
/** How long a stalactite shakes before it falls. */
const LOOSE_TIME = 0.4;
/** Sand monsters can hurt, and be hit, once they are this far out. */
const MONSTER_ACTIVE = 0.6;
/** How far away an enemy can be heard. */
const EARSHOT = 480;
const LEFT_EDGE = 30;

export interface Input {
  /** -1 left, 0 none, 1 right. */
  move: -1 | 0 | 1;
  jump: boolean;
}

export type GameEvent =
  | { type: 'jump' }
  | { type: 'ring'; index: number }
  | { type: 'enemy'; index: number }
  /** A sand monster starts to burst out. */
  | { type: 'emerge'; index: number }
  /** A lava crab erupts. */
  | { type: 'spew'; index: number }
  /** A blob of lava lands. */
  | { type: 'splat'; x: number; y: number }
  /** A stalactite comes loose, then hits the ground. */
  | { type: 'loosen'; index: number }
  | { type: 'shatter'; index: number; y: number }
  | { type: 'hurt'; lost: number }
  | { type: 'checkpoint'; index: number }
  | { type: 'respawn' }
  | { type: 'finish' };

export interface Blob {
  x: number;
  y: number;
  vy: number;
}

/** How a sound reaches the player. */
export interface Heard {
  /** From 0 (out of earshot) to 1. */
  volume: number;
  /** From -1 (left) to 1 (right). */
  pan: number;
}

export interface Player {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** The track being stood on, or null in the air. */
  track: Track | null;
  /** Distance and speed along `track`. */
  s: number;
  speed: number;
  /** Direction of the surface underfoot, in radians. */
  angle: number;
  facing: 1 | -1;
  /** Curled up from a jump, which defeats enemies. */
  ball: boolean;
  /** Knocked back: no control until landing. */
  hurt: boolean;
  invulnerable: number;
}

export class World {
  readonly level: Level;
  readonly player: Player;
  /** Lava in the air. */
  blobs: Blob[] = [];
  rings = 0;
  defeated = 0;
  time = 0;
  finished = false;
  private started = false;
  /** Index of the last checkpoint reached. */
  checkpoint = 0;
  private airTime = 0;
  private jumpWanted = 0;
  private jumpHeld = false;
  private canCutJump = false;
  private events: GameEvent[] = [];

  constructor(level: Level = LEVELS[0].create()) {
    this.level = level;
    this.player = {
      x: 0, y: 0, vx: 0, vy: 0, track: null, s: 0, speed: 0, angle: 0,
      facing: 1, ball: false, hurt: false, invulnerable: 0,
    };
    this.placeAt(this.level.checkpoints[0]);
  }

  /** Advances by DT and returns what happened. */
  step(input: Input): GameEvent[] {
    this.events = [];
    const p = this.player;
    if (this.finished) input = { move: 0, jump: false };

    // The clock starts with the player's first move.
    if (input.move !== 0 || input.jump) this.started = true;
    if (this.started && !this.finished) this.time += DT;

    if (input.jump && !this.jumpHeld) this.jumpWanted = TUNING.jumpBuffer;
    else this.jumpWanted = Math.max(0, this.jumpWanted - DT);
    this.jumpHeld = input.jump;

    if (p.invulnerable > 0 && !p.hurt) p.invulnerable -= DT;
    if (input.move !== 0 && !p.hurt) p.facing = input.move;

    this.tryJump();
    if (p.track) this.stepGround(p.track, input);
    else this.stepAir(input);

    this.updateLoops();
    this.stepEnemies();
    this.touchRings();
    this.touchEnemies();
    this.stepBlobs();
    this.stepSpikes();
    this.stepFireBars();
    this.checkProgress();
    return this.events;
  }

  /** How loudly the player hears a place, an enemy, or the loudest enemy of a kind. */
  hear(from: { x: number; y: number } | Enemy | Enemy['kind']): Heard {
    if (typeof from === 'string') {
      return this.level.enemies
        .filter((e) => e.kind === from)
        .map((e) => this.hear(e))
        .reduce((a, b) => (b.volume > a.volume ? b : a), { volume: 0, pan: 0 });
    }
    if (this.finished || ('alive' in from && !from.alive)) return { volume: 0, pan: 0 };
    const dx = from.x - this.player.x;
    const away = Math.hypot(dx, from.y - this.player.y) / EARSHOT;
    return { volume: Math.max(0, 1 - away) ** 2, pan: clamp(dx / EARSHOT, -1, 1) * 0.7 };
  }

  private placeAt(x: number): void {
    const p = this.player;
    p.x = x;
    p.y = groundY(this.level.tracks, x)! - TUNING.radius - 1;
    p.vx = p.vy = p.speed = p.angle = 0;
    p.track = null;
    p.ball = p.hurt = false;
    p.facing = 1;
    this.airTime = 1;
    this.canCutJump = false;
    this.updateLoops();
  }

  private tryJump(): void {
    const p = this.player;
    const grounded = p.track !== null;
    const coyote = !grounded && !p.ball && this.airTime < TUNING.coyote;
    if (this.jumpWanted <= 0 || p.hurt || !(grounded || coyote)) return;
    if (p.track) {
      const at = p.track.sample(p.s);
      p.vx = at.tx * p.speed + at.nx * TUNING.jump;
      p.vy = at.ty * p.speed + at.ny * TUNING.jump;
      p.track = null;
    } else {
      p.vy = Math.min(p.vy, 0) - TUNING.jump;
    }
    p.ball = true;
    this.jumpWanted = 0;
    this.canCutJump = true;
    this.events.push({ type: 'jump' });
  }

  private stepGround(track: Track, input: Input): void {
    const p = this.player;
    const before = track.sample(p.s);

    // Gentle slopes don't drag a standing player downhill.
    if (Math.abs(p.speed) > 20 || Math.abs(before.ty) > 0.45) {
      p.speed += TUNING.slope * before.ty * DT;
    }

    const { move } = input;
    if (move !== 0) {
      const along = p.speed * move;
      if (along < 0) p.speed += move * TUNING.brake * DT;
      else if (along < TUNING.topSpeed) {
        // Not in loops, or you could walk up the side of one.
        const push = track.loopAt(p.s) ? 0 : TUNING.launch * Math.max(0, 1 - along / TUNING.launchSpeed);
        p.speed = move * Math.min(TUNING.topSpeed, along + (TUNING.accel + push) * DT);
      } else p.speed = move * Math.max(TUNING.topSpeed, along - TUNING.overspeedDrag * DT);
    } else {
      const loss = TUNING.friction * (this.finished ? 2 : 1) * DT;
      p.speed = Math.sign(p.speed) * Math.max(0, Math.abs(p.speed) - loss);
    }
    p.speed = clamp(p.speed, -TUNING.maxSpeed, TUNING.maxSpeed);

    p.s += p.speed * DT;
    const offEnd = p.s < 0 || p.s > track.length;
    const at = track.sample(clamp(p.s, 0, track.length));
    this.follow(at);

    if (p.x < LEFT_EDGE && p.speed < 0) {
      p.s -= p.speed * DT;
      p.speed = 0;
      this.follow(track.sample(p.s));
    } else if (offEnd || (at.ny > STANDABLE_NY && Math.abs(p.speed) < TUNING.stickSpeed)) {
      p.track = null;
      p.ball = false;
      this.airTime = 0;
      this.canCutJump = false;
    }
  }

  /** Puts a grounded player on the surface, and keeps vx and vy in step. */
  private follow(at: Sample): void {
    const p = this.player;
    p.x = at.x + at.nx * TUNING.radius;
    p.y = at.y + at.ny * TUNING.radius;
    p.vx = at.tx * p.speed;
    p.vy = at.ty * p.speed;
    p.angle = Math.atan2(at.ty, at.tx);
  }

  private stepAir(input: Input): void {
    const p = this.player;
    this.airTime += DT;
    if (!p.hurt && input.move !== 0) {
      const along = p.vx * input.move;
      if (along < TUNING.topSpeed) {
        p.vx = input.move * Math.min(TUNING.topSpeed, along + TUNING.airAccel * DT);
      }
    }
    if (this.canCutJump && !input.jump && p.vy < -TUNING.jumpCut) p.vy = -TUNING.jumpCut;
    p.vy = Math.min(p.vy + TUNING.gravity * DT, TUNING.maxSpeed);
    p.x += p.vx * DT;
    p.y += p.vy * DT;
    p.angle = 0;
    if (p.x < LEFT_EDGE) {
      p.x = LEFT_EDGE;
      p.vx = Math.max(0, p.vx);
    }
    this.bumpRoof();
    this.collide();
  }

  /** Keeps the player below a cave's roof, sliding along it. */
  private bumpRoof(): void {
    const { ceiling } = this.level;
    if (!ceiling) return;
    const p = this.player;
    const i = clamp(Math.floor(p.x / CEILING_STEP), 0, ceiling.length - 2);
    const a = ceiling[i];
    const b = ceiling[i + 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    // The normal points down, out of the rock.
    const nx = -(b.y - a.y) / len;
    const ny = (b.x - a.x) / len;
    const depth = TUNING.radius - ((p.x - a.x) * nx + (p.y - a.y) * ny);
    if (depth <= 0) return;
    p.x += nx * depth;
    p.y += ny * depth;
    const into = Math.min(0, p.vx * nx + p.vy * ny);
    p.vx -= into * nx;
    p.vy -= into * ny;
  }

  /**
   * Finds the deepest surface the airborne player is touching, then lands on
   * it or slides off it. A step moves less than the player's radius, so the
   * player's centre can't get past a surface unnoticed.
   */
  private collide(): void {
    const p = this.player;
    const R = TUNING.radius;
    let best: { track: Track; s: number; nx: number; ny: number; depth: number } | null = null;

    for (const track of this.level.tracks) {
      if (p.x < track.minX - R || p.x > track.maxX + R) continue;
      // Platforms only catch feet, so you can jump up through them.
      const deepest = track.kind === 'platform' ? 12 : R;
      for (let i = 0; i < track.points.length - 1; i++) {
        const a = track.points[i];
        const b = track.points[i + 1];
        const len = track.dist[i + 1] - track.dist[i];
        const tx = (b.x - a.x) / len;
        const ty = (b.y - a.y) / len;
        const dx = p.x - a.x;
        const dy = p.y - a.y;
        const along = dx * tx + dy * ty;
        if (along < -1 || along > len + 1) continue;
        const depth = R - (dx * ty - dy * tx);
        if (depth <= 0 || depth > deepest || (best && depth <= best.depth)) continue;
        if (p.vx * ty - p.vy * tx >= 0) continue; // Moving away.
        // Only one half of a loop is solid at a time: the way in until the
        // player is over the top, then the way out.
        const s = track.dist[i] + clamp(along, 0, len);
        const loop = track.loopAt(track.dist[i] + len / 2);
        if (loop && loop.passed !== track.dist[i] + len / 2 > loop.mid) continue;
        best = { track, s, nx: ty, ny: -tx, depth };
      }
    }
    if (!best) return;

    p.x += best.nx * best.depth;
    p.y += best.ny * best.depth;
    const speed = p.vx * -best.ny + p.vy * best.nx;
    const sticks = best.ny < STANDABLE_NY || Math.abs(speed) >= TUNING.stickSpeed;
    if (best.track.kind !== 'wall' && sticks) {
      p.track = best.track;
      p.s = best.s;
      p.speed = p.hurt ? 0 : speed;
      p.ball = p.hurt = false;
      this.follow(best.track.sample(p.s));
    } else {
      const into = p.vx * best.nx + p.vy * best.ny;
      p.vx -= into * best.nx;
      p.vy -= into * best.ny;
    }
  }

  private updateLoops(): void {
    const p = this.player;
    for (const track of this.level.tracks) {
      for (const loop of track.loops) {
        if (p.track === track) loop.passed = p.s >= loop.mid;
        else if (p.x < loop.cx - loop.r - TUNING.radius) loop.passed = false;
        else if (p.x > loop.cx + loop.shift + loop.r + TUNING.radius) loop.passed = true;
      }
    }
  }

  private stepEnemies(): void {
    this.level.enemies.forEach((e, index) => {
      if (!e.alive) return;
      if (e.kind === 'lavaCrab' && this.stepCrab(e, index)) return;
      if (e.kind === 'sandMonster') {
        e.clock = (e.clock + DT) % (MONSTER.hide + MONSTER.rise + MONSTER.stay + MONSTER.sink);
        const buried = e.up === 0;
        const out = e.clock - MONSTER.hide;
        const sinking = out - MONSTER.rise - MONSTER.stay;
        e.up = clamp(sinking > 0 ? 1 - sinking / MONSTER.sink : out / MONSTER.rise, 0, 1);
        e.y = e.ground + e.radius * (1 - 2 * e.up);
        if (buried && e.up > 0) this.events.push({ type: 'emerge', index });
        if (e.up > 0) return; // It only moves about while buried.
      }
      e.x += e.dir * (e.kind === 'lavaCrab' ? CRAB_SPEED : ENEMY_SPEED) * DT;
      if (e.x <= e.minX) e.dir = 1;
      else if (e.x >= e.maxX) e.dir = -1;
    });
  }

  /** Runs a crab's cycle. Returns whether it is standing still to spew. */
  private stepCrab(e: Enemy, index: number): boolean {
    const spewing = (clock: number) => Math.floor(((clock - CRAB.walk - CRAB.swell) / CRAB.spew) * SPEW_SPEEDS.length);
    const before = spewing(e.clock);
    e.clock += DT;
    const n = spewing(e.clock);
    if (n > before && n >= 0 && n < SPEW_SPEEDS.length) {
      this.blobs.push({ x: e.x, y: e.y - e.radius, vy: -SPEW_SPEEDS[n] });
      if (n === 0) this.events.push({ type: 'spew', index });
    }
    e.clock %= CRAB.walk + CRAB.swell + CRAB.spew;
    return e.clock > CRAB.walk;
  }

  private stepBlobs(): void {
    const p = this.player;
    const { tracks, lava, bottom } = this.level;
    const flying = this.blobs;
    this.blobs = [];
    for (const blob of flying) {
      blob.vy += BLOB.gravity * DT;
      blob.y += blob.vy * DT;
      if (Math.hypot(blob.x - p.x, blob.y - p.y) < TUNING.radius + BLOB.radius && this.harm(blob.x)) {
        // Going back to the checkpoint clears all the lava.
        if (!p.hurt) return;
        continue;
      }
      const floor = groundY(tracks, blob.x) ?? lava ?? bottom;
      if (blob.vy > 0 && blob.y > floor) this.events.push({ type: 'splat', x: blob.x, y: floor });
      else this.blobs.push(blob);
    }
  }

  private stepSpikes(): void {
    const p = this.player;
    for (const [index, spike] of this.level.spikes.entries()) {
      if (spike.state === 'gone') continue;
      if (spike.kind === 'stalactite') {
        if (spike.state === 'still' && !this.finished && Math.abs(p.x - spike.x) < spike.reach) {
          spike.state = 'loose';
          this.events.push({ type: 'loosen', index });
        } else if (spike.state === 'loose') {
          spike.clock += DT;
          if (spike.clock > LOOSE_TIME) spike.state = 'falling';
        } else if (spike.state === 'falling') {
          spike.vy += TUNING.gravity * DT;
          spike.y += spike.vy * DT;
          const floor = groundY(this.level.tracks, spike.x) ?? this.level.bottom;
          if (spike.y + spike.height > floor) {
            spike.state = 'gone';
            this.events.push({ type: 'shatter', index, y: floor });
            continue;
          }
        }
      }
      if (touchesSpike(p, spike) && this.harm(spike.x) && !p.hurt) return;
    }
  }

  private stepFireBars(): void {
    const p = this.player;
    for (const bar of this.level.fireBars) {
      bar.angle = (bar.angle + bar.spin * DT) % (Math.PI * 2);
      for (const fire of fireOf(bar)) {
        if (Math.hypot(fire.x - p.x, fire.y - p.y) < TUNING.radius + FIRE_RADIUS) this.harm(fire.x);
      }
    }
  }

  private touchRings(): void {
    const p = this.player;
    if (p.hurt) return;
    this.level.rings.forEach((ring, index) => {
      if (ring.taken || Math.hypot(ring.x - p.x, ring.y - p.y) > TUNING.radius + RING_RADIUS) return;
      ring.taken = true;
      this.rings++;
      this.events.push({ type: 'ring', index });
    });
  }

  private touchEnemies(): void {
    const p = this.player;
    if (this.finished) return;
    this.level.enemies.forEach((e, index) => {
      if (!e.alive || p.hurt || e.up < MONSTER_ACTIVE) return;
      if (Math.hypot(e.x - p.x, e.y - p.y) > TUNING.radius + e.radius) return;
      const stomp = !p.track && p.vy > 0 && p.y < e.y - 8;
      if (p.ball || stomp) {
        e.alive = false;
        this.defeated++;
        if (p.vy > 0) p.vy = -Math.max(380, p.vy * 0.8);
        this.canCutJump = true;
        this.events.push({ type: 'enemy', index });
      } else this.harm(e.x);
    });
  }

  /** Hurts the player, unless they are safe for now. Returns whether it did. */
  private harm(fromX: number): boolean {
    const p = this.player;
    if (this.finished || p.hurt || p.invulnerable > 0) return false;
    this.hurt(fromX);
    return true;
  }

  private hurt(fromX: number): void {
    const p = this.player;
    if (this.rings === 0) {
      this.respawn();
      return;
    }
    this.events.push({ type: 'hurt', lost: this.rings });
    this.rings = 0;
    p.track = null;
    p.ball = false;
    p.hurt = true;
    p.invulnerable = TUNING.invulnerable;
    p.vx = p.x < fromX ? -240 : 240;
    p.vy = -420;
    this.canCutJump = false;
  }

  private respawn(): void {
    this.rings = 0;
    for (const r of this.level.rings) r.taken = false;
    for (const e of this.level.enemies) e.alive = true;
    for (const spike of this.level.spikes) {
      spike.state = 'still';
      spike.y = spike.homeY;
      spike.clock = spike.vy = 0;
    }
    this.blobs = [];
    this.defeated = 0;
    this.player.invulnerable = TUNING.invulnerable;
    this.placeAt(this.level.checkpoints[this.checkpoint]);
    this.events.push({ type: 'respawn' });
  }

  private checkProgress(): void {
    const p = this.player;
    const { checkpoints, finishX, bottom, width } = this.level;
    if (p.y > (this.level.lava ?? bottom)) {
      this.respawn();
      return;
    }
    p.x = Math.min(p.x, width);
    if (p.track && checkpoints[this.checkpoint + 1] <= p.x) {
      this.checkpoint++;
      this.events.push({ type: 'checkpoint', index: this.checkpoint });
    }
    if (!this.finished && p.x >= finishX) {
      this.finished = true;
      this.events.push({ type: 'finish' });
    }
  }
}

/** How swollen a lava crab is: rises to 1, then stays there while it spews. */
export function swelling(e: Enemy): number {
  return e.kind === 'lavaCrab' ? clamp((e.clock - CRAB.walk) / CRAB.swell, 0, 1) : 0;
}

/** Where the fire is at each end of a bar. */
export function fireOf({ x, y, half, angle }: FireBar): { x: number; y: number }[] {
  const dx = Math.cos(angle) * half;
  const dy = Math.sin(angle) * half;
  return [{ x: x + dx, y: y + dy }, { x: x - dx, y: y - dy }];
}

/** Tests circles that shrink towards the tip, which is a little forgiving. */
function touchesSpike(p: Player, { kind, x, y, height, half }: Spike): boolean {
  const towardsTip = kind === 'stalagmite' ? -1 : 1;
  for (let u = 0.1; u <= 0.9; u += 0.2) {
    const reach = TUNING.radius + half * (1 - u) * 0.8;
    if (Math.hypot(p.x - x, p.y - (y + towardsTip * height * u)) < reach) return true;
  }
  return false;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
