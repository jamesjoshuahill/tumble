/**
 * All the art, drawn in code at start-up. Everything here is original to this
 * game: Tumble (a pangolin), the Kettler (a clockwork kettle) and Lantern Mesa.
 */
import type * as Phaser from 'phaser';
import type { Level } from './sim/level.ts';
import type { Loop, Track } from './sim/track.ts';
import { VIEW_H } from './view.ts';

type Ctx = CanvasRenderingContext2D;

export const RUN_FRAMES = 8;
export const CHUNK_W = 1024;
/** Characters are drawn at double size and shown at half, to stay smooth. */
export const SPRITE_SCALE = 0.5;
const LOOP_BAND = 30;

const C = {
  outline: '#3a1a2e',
  scale: '#f0703c',
  scaleDark: '#c44a2c',
  scaleLight: '#ff9a5a',
  cream: '#ffe9c9',
  scarf: '#38d6a8',
  scarfDark: '#1fa583',
  soil: '#4a2c6b',
  soilDeep: '#2a1b45',
  strata: '#5d3a80',
  turf: '#2fc6a4',
  turfLight: '#8af0c9',
  turfDark: '#178a7c',
};

export function createArt(scene: Phaser.Scene, level: Level): void {
  const make = (key: string, w: number, h: number, draw: (c: Ctx) => void) => {
    if (scene.textures.exists(key)) return;
    const texture = scene.textures.createCanvas(key, w, h);
    if (!texture) throw new Error(`Could not create texture ${key}`);
    draw(texture.context);
    texture.refresh();
  };
  const sprite = (key: string, size: number, draw: (c: Ctx) => void) =>
    make(key, size * 2, size * 2, (c) => {
      c.scale(2, 2);
      c.translate(size / 2, size / 2);
      c.lineJoin = c.lineCap = 'round';
      draw(c);
    });

  sprite('hero-idle', 96, (c) => drawHero(c, null));
  for (let i = 0; i < RUN_FRAMES; i++) {
    sprite(`hero-run${i}`, 96, (c) => drawHero(c, (i / RUN_FRAMES) * Math.PI * 2));
  }
  sprite('hero-ball', 96, drawBall);
  sprite('kettler0', 72, (c) => drawKettler(c, 0));
  sprite('kettler1', 72, (c) => drawKettler(c, 1));
  sprite('ring', 44, drawRing);
  sprite('spark', 20, drawSpark);
  sprite('puff', 24, (c) => {
    c.fillStyle = 'rgba(255,240,225,0.8)';
    disc(c, 0, 0, 10);
  });

  make('sky', 16, VIEW_H, drawSky);
  // Tiled layers wrap, so an opaque bottom row would show as a line at the top.
  make('far', 1280, 420, (c) => {
    drawMesas(c, 1280, 420);
    c.clearRect(0, 418, 1280, 2);
  });
  make('near', 1600, 360, (c) => {
    drawLanternTrees(c, 1600, 360);
    c.clearRect(0, 358, 1600, 2);
  });
  sprite('gate-back', 360, drawGateBack);
  sprite('gate-front', 360, drawGateFront);

  const height = level.bottom;
  for (let i = 0; i * CHUNK_W < level.width; i++) {
    make(`ground${i}`, CHUNK_W, height, (c) => {
      c.translate(-i * CHUNK_W, 0);
      drawTerrain(c, level, i * CHUNK_W, height);
    });
  }
  const loops = level.tracks.flatMap((track) => track.loops.map((loop) => ({ track, loop })));
  loops.forEach(({ track, loop }, i) => {
    const size = loopTextureSize(loop);
    for (const half of ['in', 'out'] as const) {
      make(`loop${i}-${half}`, size, size, (c) => {
        c.translate(size / 2 - loop.cx - loop.shift / 2, size / 2 - loop.cy);
        drawLoopHalf(c, track, loop, half);
      });
    }
  });
}

function loopTextureSize(loop: Loop): number {
  return Math.ceil((loop.r + LOOP_BAND + 6) * 2 + loop.shift);
}

function disc(c: Ctx, x: number, y: number, r: number): void {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

function shape(c: Ctx, fill: string | CanvasGradient, path: () => void, line = 2.5): void {
  c.beginPath();
  path();
  c.fillStyle = fill;
  c.fill();
  c.strokeStyle = C.outline;
  c.lineWidth = line;
  c.stroke();
}

/** Tumble, facing right with feet at y = 22. A null phase stands still. */
function drawHero(c: Ctx, phase: number | null): void {
  const running = phase !== null;
  const bob = running ? Math.abs(Math.sin(phase)) * -2.5 : 0;

  const leg = (offset: number, colour: string) => {
    const a = running ? phase + offset : 0;
    const fx = running ? Math.cos(a) * 15 - 1 : offset ? -7 : 6;
    const fy = running ? 18 + Math.min(0, Math.sin(a) * 11) : 18;
    c.strokeStyle = C.outline;
    c.lineWidth = 9;
    const line = () => {
      c.beginPath();
      c.moveTo(-1, 6 + bob);
      c.quadraticCurveTo(fx * 0.6 + 6, 10 + bob, fx, fy - 2);
      c.stroke();
    };
    line();
    c.strokeStyle = colour;
    c.lineWidth = 5;
    line();
    shape(c, colour, () => c.ellipse(fx + 3, fy, 8, 4, 0, 0, Math.PI * 2), 2);
  };

  leg(Math.PI, C.scaleDark);

  c.save();
  c.translate(0, bob);
  if (running) c.rotate(0.18);

  // Tail: overlapping plates that taper away behind.
  for (let i = 5; i >= 0; i--) {
    const wag = running ? Math.sin(phase * 2 - i * 0.6) * i * 0.7 : 0;
    const x = -11 - i * 5.5;
    const y = 2 + (running ? -i * 0.6 : i * 2.1) + wag;
    shape(c, i % 2 ? C.scale : C.scaleDark, () => c.ellipse(x, y, 8 - i * 0.8, 9 - i * 1.25, 0.3, 0, Math.PI * 2), 2);
  }

  // Scarf ends, streaming back.
  const flap = running ? Math.sin(phase * 2) * 3 : 5;
  shape(c, C.scarfDark, () => {
    c.moveTo(0, -13);
    c.quadraticCurveTo(-16, -20 + flap, -30, -14 + flap * 1.6);
    c.lineTo(-26, -7 + flap * 1.6);
    c.quadraticCurveTo(-14, -12 + flap, 0, -7);
    c.closePath();
  }, 2);

  // Body, belly and back plates.
  shape(c, C.scale, () => c.ellipse(-1, 0, 14, 15, 0.15, 0, Math.PI * 2));
  c.fillStyle = C.cream;
  c.beginPath();
  c.ellipse(5, 2, 7.5, 11, 0.1, 0, Math.PI * 2);
  c.fill();
  plates(c, [[-9, -5], [-11, 3], [-4, -8], [-5, 0], [-6, 8]], 5);

  // Head, with a long snout.
  shape(c, C.cream, () => {
    c.moveTo(2, -31);
    c.quadraticCurveTo(17, -32, 20, -22);
    c.quadraticCurveTo(30, -20, 31, -16);
    c.quadraticCurveTo(30, -12, 20, -12);
    c.quadraticCurveTo(8, -8, 0, -13);
    c.closePath();
  });
  shape(c, C.scale, () => {
    c.moveTo(18, -27);
    c.quadraticCurveTo(10, -41, -5, -35);
    c.quadraticCurveTo(-16, -28, -9, -13);
    c.quadraticCurveTo(-2, -9, 3, -14);
    c.quadraticCurveTo(4, -24, 18, -27);
    c.closePath();
  });
  plates(c, [[4, -32], [-4, -30], [-8, -22], [-1, -23]], 4.5);
  c.fillStyle = C.outline;
  disc(c, 30, -16.5, 2.4);
  c.beginPath();
  c.ellipse(13, -21, 3, 4.4, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#fff';
  disc(c, 14, -22.6, 1.4);

  // Scarf round the neck, then the near arm.
  shape(c, C.scarf, () => c.ellipse(3, -10, 12, 4.5, 0.12, 0, Math.PI * 2), 2);
  const swing = running ? Math.cos(phase + Math.PI) * 8 : 1;
  for (const [width, colour] of [[8, C.outline], [4.5, C.scaleLight]] as const) {
    c.strokeStyle = colour;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(-1, -4);
    c.quadraticCurveTo(-3 + swing * 0.4, 5, 5 + swing, running ? 3 : 8);
    c.stroke();
  }
  c.restore();

  leg(0, C.scaleLight);
}

function plates(c: Ctx, at: [number, number][], r: number): void {
  c.strokeStyle = C.scaleDark;
  c.lineWidth = 1.8;
  for (const [x, y] of at) {
    c.beginPath();
    c.arc(x, y, r, 0.2, Math.PI - 0.2);
    c.stroke();
  }
}

/** Curled up: rings of plates with a flash of scarf, so the spin shows. */
function drawBall(c: Ctx): void {
  shape(c, C.scale, () => c.arc(0, 0, 22, 0, Math.PI * 2), 3);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    shape(c, i % 2 ? C.scaleLight : C.scale, () => {
      c.moveTo(Math.cos(a) * 10, Math.sin(a) * 10);
      c.quadraticCurveTo(Math.cos(a + 0.1) * 23, Math.sin(a + 0.1) * 23, Math.cos(a + 0.75) * 20, Math.sin(a + 0.75) * 20);
      c.quadraticCurveTo(Math.cos(a + 0.7) * 12, Math.sin(a + 0.7) * 12, Math.cos(a) * 10, Math.sin(a) * 10);
    }, 1.8);
  }
  shape(c, C.cream, () => c.arc(0, 0, 9, 0, Math.PI * 2), 2);
  c.strokeStyle = C.scarf;
  c.lineWidth = 5;
  c.beginPath();
  c.arc(0, 0, 15.5, -0.5, 0.9);
  c.stroke();
}

/** The Kettler, facing left with feet at y = 22. */
function drawKettler(c: Ctx, step: number): void {
  const steel = c.createLinearGradient(-20, -20, 18, 16);
  steel.addColorStop(0, '#b9d3e6');
  steel.addColorStop(1, '#557196');
  for (const [x, lift] of [[-9, step ? 4 : 0], [9, step ? 0 : 4]]) {
    shape(c, '#33415f', () => c.roundRect(x - 6, 11 - lift, 12, 11, 4), 2);
  }
  // Handle and spout.
  c.strokeStyle = C.outline;
  c.lineWidth = 7;
  c.beginPath();
  c.arc(18, -2, 10, -1.6, 1.5);
  c.stroke();
  c.strokeStyle = '#d9485f';
  c.lineWidth = 3;
  c.stroke();
  shape(c, '#8fabc6', () => {
    c.moveTo(-14, 4);
    c.lineTo(-31, -11);
    c.lineTo(-24, -15);
    c.lineTo(-12, -7);
    c.closePath();
  });
  shape(c, steel, () => {
    c.moveTo(-15, -14);
    c.quadraticCurveTo(-26, 14, -13, 16);
    c.lineTo(13, 16);
    c.quadraticCurveTo(26, 14, 15, -14);
    c.closePath();
  });
  shape(c, '#d9485f', () => c.roundRect(-17, -19, 34, 7, 3));
  shape(c, '#ffd166', () => c.arc(0, -23, 4.5, 0, Math.PI * 2), 2);
  // One angry eye, like a gauge.
  shape(c, '#fff6df', () => c.arc(-6, 0, 8, 0, Math.PI * 2), 2);
  c.fillStyle = '#d9485f';
  disc(c, -9, 1, 3.6);
  c.strokeStyle = C.outline;
  c.lineWidth = 3.5;
  c.beginPath();
  c.moveTo(-15, -6);
  c.lineTo(1, -7);
  c.stroke();
}

function drawRing(c: Ctx): void {
  for (const [width, colour] of [[8, '#9a4d12'], [5, '#ffc53d'], [1.6, '#fff3b8']] as const) {
    c.strokeStyle = colour;
    c.lineWidth = width;
    c.beginPath();
    c.arc(0, 0, 13, 0, Math.PI * 2);
    c.stroke();
  }
}

function drawSpark(c: Ctx): void {
  c.fillStyle = '#fff3b8';
  c.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 ? 2.5 : 9;
    c.lineTo(Math.cos((i * Math.PI) / 4) * r, Math.sin((i * Math.PI) / 4) * r);
  }
  c.fill();
}

function drawSky(c: Ctx): void {
  const g = c.createLinearGradient(0, 0, 0, VIEW_H);
  g.addColorStop(0, '#6a5acd');
  g.addColorStop(0.45, '#d98bc0');
  g.addColorStop(0.75, '#ffc59b');
  g.addColorStop(1, '#ffe3b0');
  c.fillStyle = g;
  c.fillRect(0, 0, 16, VIEW_H);
}

/** Flat-topped hills. Repeats sideways every `w` pixels. */
function drawMesas(c: Ctx, w: number, h: number): void {
  const mesa = (x: number, top: number, half: number, colour: string) => {
    c.fillStyle = colour;
    for (const dx of [-w, 0, w]) {
      c.beginPath();
      c.moveTo(x + dx - half - 90, h);
      c.quadraticCurveTo(x + dx - half - 10, top + 90, x + dx - half, top);
      c.lineTo(x + dx + half, top + 6);
      c.quadraticCurveTo(x + dx + half + 14, top + 90, x + dx + half + 100, h);
      c.fill();
    }
  };
  mesa(180, 70, 90, '#c98ac4');
  mesa(620, 20, 60, '#c98ac4');
  mesa(1010, 90, 130, '#c98ac4');
  mesa(400, 160, 130, '#a56fb8');
  mesa(840, 130, 70, '#a56fb8');
  mesa(1230, 180, 90, '#a56fb8');
  c.fillStyle = '#a56fb8';
  c.fillRect(0, h - 60, w, 60);
}

/** Trees hung with lanterns. Repeats sideways every `w` pixels. */
function drawLanternTrees(c: Ctx, w: number, h: number): void {
  const wave = (x: number) =>
    h - 110 + Math.sin((x / w) * Math.PI * 4) * 28 + Math.sin((x / w) * Math.PI * 10) * 10;
  const trees: [number, number][] = [[140, 150], [420, 200], [690, 130], [960, 210], [1220, 160], [1450, 185]];
  for (const [x, size] of trees) {
    const y = wave(x);
    c.strokeStyle = '#6b4596';
    c.lineWidth = 14;
    c.beginPath();
    c.moveTo(x, y + 20);
    c.quadraticCurveTo(x + 14, y - size * 0.4, x, y - size * 0.7);
    c.stroke();
    c.fillStyle = '#7b52a6';
    for (const [dx, dy, r] of [[-38, 0, 34], [36, 4, 32], [0, -20, 42]]) disc(c, x + dx, y - size * 0.75 + dy, r);
    for (const [dx, drop] of [[-44, 44], [30, 56]]) {
      const ly = y - size * 0.75 + drop;
      c.strokeStyle = '#6b4596';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(x + dx, ly - 24);
      c.lineTo(x + dx, ly);
      c.stroke();
      c.fillStyle = 'rgba(255,214,120,0.25)';
      disc(c, x + dx, ly + 6, 20);
      c.fillStyle = '#ffdf8f';
      disc(c, x + dx, ly + 6, 8);
    }
  }
  c.fillStyle = '#7b52a6';
  c.beginPath();
  c.moveTo(0, h);
  for (let x = 0; x <= w; x += 8) c.lineTo(x, wave(x));
  c.lineTo(w, h);
  c.fill();
}

/** The track's surface, carrying straight on under any loops. */
function surface(track: Track): { x: number; y: number }[] {
  const line: { x: number; y: number }[] = [];
  track.points.forEach((p, i) => {
    if (track.loopAt(track.dist[i])) return;
    const last = line[line.length - 1];
    if (last) for (let x = last.x + 8; x < p.x - 8; x += 8) line.push({ x, y: p.y });
    line.push(p);
  });
  return line;
}

function drawTerrain(c: Ctx, level: Level, left: number, bottom: number): void {
  c.lineJoin = 'round';
  const right = left + CHUNK_W;
  for (const track of level.tracks) {
    if (track.kind === 'wall' || track.maxX < left - 20 || track.minX > right + 20) continue;

    if (track.kind === 'platform') {
      const { minX, maxX } = track;
      const y = track.points[0].y;
      shape(c, C.strata, () => {
        c.moveTo(minX, y + 4);
        c.lineTo(maxX, y + 4);
        c.quadraticCurveTo(maxX - 20, y + 30, (minX + maxX) / 2, y + 36);
        c.quadraticCurveTo(minX + 20, y + 30, minX, y + 4);
      }, 3);
      shape(c, C.turf, () => c.roundRect(minX - 3, y, maxX - minX + 6, 12, 6), 3);
      c.fillStyle = C.turfLight;
      c.fillRect(minX + 4, y + 2, maxX - minX - 8, 3);
      continue;
    }

    {
      const line = surface(track);
      const trace = (dy: number) => {
        c.beginPath();
        for (const p of line) c.lineTo(p.x, p.y + dy);
      };
      const start = line[0];
      const end = line[line.length - 1];
      c.save();
      trace(0);
      c.lineTo(end.x, bottom);
      c.lineTo(start.x, bottom);
      c.closePath();
      c.clip();

      const soil = c.createLinearGradient(0, 500, 0, bottom);
      soil.addColorStop(0, C.soil);
      soil.addColorStop(1, C.soilDeep);
      c.fillStyle = soil;
      c.fillRect(left, 0, CHUNK_W, bottom);

      // Bands of rock that follow the surface, with a few buried stones.
      c.strokeStyle = C.strata;
      for (const [dy, width] of [[70, 16], [130, 9], [210, 22], [320, 12]]) {
        trace(dy);
        c.lineWidth = width;
        c.stroke();
      }
      for (let x = Math.floor(left / 90) * 90 - 90; x < right + 90; x += 90) {
        const k = Math.abs(Math.sin(x * 12.9898) * 43758.5453) % 1;
        const near = line.find((p) => p.x >= x);
        if (!near) continue;
        c.fillStyle = k > 0.5 ? '#7a4f9c' : '#3b2459';
        c.beginPath();
        c.ellipse(x + k * 60, near.y + 45 + k * 230, 7 + k * 9, 5 + k * 5, k, 0, Math.PI * 2);
        c.fill();
      }

      // Turf, thick at the top with a scalloped lower edge.
      c.fillStyle = C.turfDark;
      line.forEach((p, i) => {
        if (i % 3 === 0 && p.x > left - 30 && p.x < right + 30) disc(c, p.x, p.y + 16, 14);
      });
      trace(0);
      c.strokeStyle = C.turf;
      c.lineWidth = 36;
      c.stroke();
      trace(0);
      c.strokeStyle = C.turfLight;
      c.lineWidth = 10;
      c.stroke();
      c.restore();
    }
  }
}

/**
 * Half of a loop, drawn as ground that curls up and over: 'in' is the climb on
 * the right, 'out' the way down on the left, which is further away.
 */
function drawLoopHalf(c: Ctx, track: Track, loop: Loop, half: 'in' | 'out'): void {
  // The far half starts early, so the near one covers the join at the top.
  const [from, to] = half === 'in' ? [loop.start, loop.mid] : [loop.mid - 12, loop.end];
  const steps = 80;
  // The surface, moved `depth` into the ground.
  const trace = (depth: number, reverse = false) => {
    for (let i = 0; i <= steps; i++) {
      const at = track.sample(from + ((to - from) * (reverse ? steps - i : i)) / steps);
      c.lineTo(at.x - at.nx * depth, at.y - at.ny * depth);
    }
  };
  const line = (depth: number, width: number, colour: string) => {
    c.beginPath();
    trace(depth);
    c.strokeStyle = colour;
    c.lineWidth = width;
    c.stroke();
  };

  // Rise out of the ground: nothing shows below its surface.
  const ground = loop.cy + loop.r;
  const reach = loop.r * 2 + loop.shift + LOOP_BAND * 2;
  c.beginPath();
  c.rect(loop.cx - reach, ground - reach, reach * 2, reach + 1);
  c.clip();

  c.save();
  c.beginPath();
  trace(0);
  trace(LOOP_BAND, true);
  c.closePath();
  c.clip();
  line(LOOP_BAND / 2, LOOP_BAND + 4, C.soil);
  c.fillStyle = C.turfDark;
  for (let s = from; s <= to; s += 24) {
    const at = track.sample(s);
    disc(c, at.x - at.nx * 9, at.y - at.ny * 9, 10);
  }
  line(0, 24, C.turf);
  line(0, 10, C.turfLight);
  if (half === 'out') {
    const shade = c.createLinearGradient(0, loop.cy - loop.r, 0, ground);
    shade.addColorStop(0, 'rgba(42,27,69,0)');
    shade.addColorStop(0.6, 'rgba(42,27,69,0.45)');
    shade.addColorStop(1, 'rgba(42,27,69,0.45)');
    c.fillStyle = shade;
    c.fillRect(loop.cx - reach, ground - reach, reach * 2, reach);
  }
  c.restore();
  line(LOOP_BAND, 3, C.outline);
}

/**
 * The finish: a tall lantern arch across the path, seen at an angle, so the
 * player runs between its posts. Ground level is at y = 150. This part goes
 * behind the player: the far post, on the left, and the lanterns.
 */
function drawGateBack(c: Ctx): void {
  c.scale(-1, 1);
  shape(c, '#6e3a35', () => c.roundRect(37, -96, 14, 242, 4), 4);
  shape(c, '#d99a2b', () => c.roundRect(33, 128, 22, 20, 4), 4);
  for (const [x, y] of [[-20, -44], [6, -50], [30, -56]]) {
    c.fillStyle = 'rgba(255,214,120,0.35)';
    disc(c, x, y, 24);
    c.strokeStyle = C.outline;
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x, y - 36);
    c.lineTo(x, y - 12);
    c.stroke();
    shape(c, '#ffdf8f', () => c.ellipse(x, y, 9, 13, 0, 0, Math.PI * 2), 3);
  }
}

/** The near post, on the right, and the roof, which go in front of the player. */
function drawGateFront(c: Ctx): void {
  c.scale(-1, 1);
  shape(c, '#8c4a3a', () => c.roundRect(-54, -76, 20, 244, 5), 4);
  shape(c, '#ffc53d', () => c.roundRect(-59, 144, 30, 28, 4), 4);
  shape(c, '#d9485f', () => {
    c.moveTo(-88, -58);
    c.quadraticCurveTo(0, -108, 74, -92);
    c.lineTo(66, -116);
    c.quadraticCurveTo(-8, -140, -76, -92);
    c.closePath();
  }, 4);
}
