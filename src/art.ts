/**
 * All the art, drawn in code at start-up. Everything here is original to this
 * game: Tumble (a pangolin), the Kettlers (clockwork kettles), and the sand monsters and lava crabs.
 */
import type * as Phaser from 'phaser';
import type { Level, LevelInfo } from './sim/level.ts';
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
};

interface Theme {
  soil: string;
  soilDeep: string;
  strata: string;
  stones: [string, string];
  turf: string;
  turfLight: string;
  turfDark: string;
  /** Red, green and blue of the shade on the far side of loops. */
  shade: string;
  /** Sky colours from top to bottom, with their positions. */
  sky: [number, string][];
  far: (c: Ctx, w: number, h: number) => void;
  near: (c: Ctx, w: number, h: number) => void;
}

const THEMES: Record<LevelInfo['id'], Theme> = {
  kettlers: {
    soil: '#4a2c6b',
    soilDeep: '#2a1b45',
    strata: '#5d3a80',
    stones: ['#7a4f9c', '#3b2459'],
    turf: '#2fc6a4',
    turfLight: '#8af0c9',
    turfDark: '#178a7c',
    shade: '42,27,69',
    sky: [[0, '#6a5acd'], [0.45, '#d98bc0'], [0.75, '#ffc59b'], [1, '#ffe3b0']],
    far: drawMesas,
    near: drawLanternTrees,
  },
  dunes: {
    soil: '#96452f',
    soilDeep: '#4a1f2b',
    strata: '#b45f38',
    stones: ['#d08a4e', '#6d2f2b'],
    turf: '#f0bd62',
    turfLight: '#ffe5a0',
    turfDark: '#cc8c3e',
    shade: '74,31,43',
    sky: [[0, '#17758c'], [0.45, '#6fbdb4'], [0.75, '#f3dfa6'], [1, '#ffcf8f']],
    far: drawDunes,
    near: drawBones,
  },
  volcano: {
    soil: '#45283a',
    soilDeep: '#1f1220',
    strata: '#8a2f22',
    stones: ['#ff8a2a', '#5e3a4a'],
    turf: '#7b5868',
    turfLight: '#c9a0a4',
    turfDark: '#5a3c4b',
    shade: '31,18,32',
    sky: [[0, '#2a0f1f'], [0.45, '#6b1a22'], [0.75, '#c2401f'], [1, '#ff9a3c']],
    far: drawCaveWall,
    near: drawRockPillars,
  },
};

/**
 * Where lava pours down the volcano's far wall, within its 1280 px repeat. Two
 * come from high out of view, and one over a ledge.
 */
export const LAVA_FALLS = [
  { x: 230, y: -400, w: 64 },
  { x: 610, y: -400, w: 110 },
  { x: 1010, y: 90, w: 48 },
];
const FALL_FOOT = 330;
export const lavaFallHeight = (y: number): number => FALL_FOOT - y;

type Make = (key: string, w: number, h: number, draw: (c: Ctx) => void) => void;

function maker(scene: Phaser.Scene): { make: Make; sprite: (key: string, size: number, draw: (c: Ctx) => void) => void } {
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
  return { make, sprite };
}

/** Characters and objects used throughout the game. */
export function createSprites(scene: Phaser.Scene): void {
  const { make, sprite } = maker(scene);

  sprite('hero-idle', 96, (c) => drawHero(c, null));
  for (let i = 0; i < RUN_FRAMES; i++) {
    sprite(`hero-run${i}`, 96, (c) => drawHero(c, (i / RUN_FRAMES) * Math.PI * 2));
  }
  sprite('hero-ball', 96, drawBall);
  sprite('kettler0', 72, (c) => drawKettler(c, 0));
  sprite('kettler1', 72, (c) => drawKettler(c, 1));
  sprite('monster0', 96, (c) => drawSandMonster(c, 0));
  sprite('monster1', 96, (c) => drawSandMonster(c, 1));
  sprite('mound', 96, drawMound);
  sprite('crab0', 130, (c) => drawLavaCrab(c, 0));
  sprite('crab1', 130, (c) => drawLavaCrab(c, 1));
  sprite('crab-claw', 48, drawClaw);
  sprite('flame0', 80, (c) => drawFlame(c, 0));
  sprite('flame1', 80, (c) => drawFlame(c, 1));
  // A bar 240 long, and a post 240 tall for it to spin on. They get stretched to fit.
  sprite('fire-bar', 256, (c) => {
    shape(c, '#5b5f73', () => c.roundRect(-118, -7, 236, 14, 5), 4);
    c.fillStyle = '#9aa0b8';
    c.fillRect(-112, -4, 224, 3);
    for (const side of [-1, 1]) {
      shape(c, '#3a3d4f', () => c.roundRect(side * 108 - 12, -11, 24, 22, 5), 4);
      c.fillStyle = '#cfd4e6';
      for (const x of [34, 74]) disc(c, side * x, 1, 2.5);
    }
  });
  sprite('fire-post', 256, (c) => {
    shape(c, '#6b4a58', () => {
      c.moveTo(-17, 124);
      c.lineTo(-7, -120);
      c.lineTo(7, -120);
      c.lineTo(17, 124);
      c.closePath();
    }, 4);
  });
  sprite('fire-hub', 48, (c) => {
    shape(c, '#3a3d4f', () => c.arc(0, 0, 16, 0, Math.PI * 2), 4);
    shape(c, '#ffc53d', () => c.arc(0, 0, 7, 0, Math.PI * 2), 3);
  });
  sprite('sun', 200, (c) => {
    c.fillStyle = 'rgba(255,244,200,0.45)';
    disc(c, 0, 0, 92);
    c.fillStyle = '#fff4c8';
    disc(c, 0, 0, 66);
  });
  sprite('checkpoint-off', 120, (c) => drawCheckpoint(c, false));
  sprite('checkpoint-on', 120, (c) => drawCheckpoint(c, true));
  sprite('ring', 44, drawRing);
  sprite('spark', 20, drawSpark);
  sprite('puff', 24, (c) => {
    c.fillStyle = 'rgba(255,240,225,0.8)';
    disc(c, 0, 0, 10);
  });

  sprite('steam', 40, (c) => {
    const g = c.createRadialGradient(0, 0, 2, 0, 0, 18);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.6, 'rgba(240,246,255,0.6)');
    g.addColorStop(1, 'rgba(230,240,255,0)');
    c.fillStyle = g;
    disc(c, 0, 0, 18);
  });

  // What a smashed Kettler falls apart into.
  sprite('kettle-lid', 48, (c) => {
    shape(c, '#d9485f', () => c.roundRect(-17, -3, 34, 8, 3));
    shape(c, '#ffd166', () => c.arc(0, -7, 4.5, 0, Math.PI * 2), 2);
  });
  sprite('kettle-spout', 40, (c) => shape(c, '#8fabc6', () => {
    c.moveTo(12, 10);
    c.lineTo(-13, -5);
    c.lineTo(-6, -11);
    c.lineTo(13, -3);
    c.closePath();
  }));
  sprite('kettle-handle', 40, (c) => {
    for (const [colour, width] of [[C.outline, 7], ['#d9485f', 3]] as const) {
      c.strokeStyle = colour;
      c.lineWidth = width;
      c.beginPath();
      c.arc(-3, 0, 11, -1.6, 1.5);
      c.stroke();
    }
  });
  sprite('kettle-plate', 40, (c) => {
    shape(c, '#9db9d0', () => {
      c.moveTo(-13, -9);
      c.quadraticCurveTo(3, -14, 13, -7);
      c.lineTo(10, 10);
      c.lineTo(1, 5);
      c.lineTo(-9, 11);
      c.closePath();
    });
    c.fillStyle = '#557196';
    disc(c, -7, -4, 2);
    disc(c, 8, -3, 2);
  });
  sprite('kettle-bolt', 16, (c) => {
    shape(c, '#cfe0ec', () => {
      for (let i = 0; i < 6; i++) c.lineTo(Math.cos((i * Math.PI) / 3) * 5.5, Math.sin((i * Math.PI) / 3) * 5.5);
      c.closePath();
    }, 2);
    c.fillStyle = C.outline;
    disc(c, 0, 0, 1.6);
  });

  // Both kinds of spike, 120 long and pointing up. They get stretched to fit.
  for (const [key, low, high, crack] of [
    ['stalagmite', '#5a3546', '#e8c3b0', '#8f5a5f'],
    ['stalactite', '#4a2a3c', '#ffb56b', '#ff7a1f'],
  ] as const) {
    sprite(key, 130, (c) => {
      const rock = c.createLinearGradient(0, 60, 0, -60);
      rock.addColorStop(0, low);
      rock.addColorStop(1, high);
      shape(c, rock, () => {
        c.moveTo(-36, 60);
        c.lineTo(-22, 22);
        c.lineTo(-17, 18);
        c.lineTo(-7, -30);
        c.lineTo(0, -60);
        c.lineTo(8, -22);
        c.lineTo(15, -14);
        c.lineTo(23, 26);
        c.lineTo(36, 60);
        c.closePath();
      }, 4);
      c.strokeStyle = crack;
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(-10, 54);
      c.lineTo(-3, 28);
      c.lineTo(-7, 8);
      c.lineTo(1, -22);
      c.moveTo(-3, 28);
      c.lineTo(10, 14);
      c.stroke();
    });
  }
  sprite('rock-chunk', 32, (c) => drawChunk(c, '#6a4654'));
  sprite('ember', 20, (c) => {
    c.fillStyle = 'rgba(255,122,31,0.5)';
    disc(c, 0, 0, 9);
    c.fillStyle = '#ffd35c';
    disc(c, 0, 0, 5);
  });
  sprite('lava-blob', 40, (c) => {
    c.fillStyle = 'rgba(255,110,30,0.4)';
    disc(c, 0, 0, 17);
    shape(c, '#ff7a1f', () => c.arc(0, 0, 10, 0, Math.PI * 2), 2);
    c.fillStyle = '#ffe07a';
    disc(c, -2, -2, 5);
  });
  sprite('lava-cloud', 64, (c) => {
    const g = c.createRadialGradient(0, 0, 4, 0, 0, 30);
    g.addColorStop(0, 'rgba(255,226,120,0.95)');
    g.addColorStop(0.5, 'rgba(255,110,30,0.8)');
    g.addColorStop(1, 'rgba(120,30,30,0)');
    c.fillStyle = g;
    disc(c, 0, 0, 30);
  });
  // Both of these repeat, so whatever crosses one edge comes back at the other.
  make('lava-fall', 64, 256, (c) => {
    const g = c.createLinearGradient(0, 0, 64, 0);
    for (const [at, colour] of [[0, '#c8321a'], [0.2, '#ff7a1f'], [0.5, '#ffc04a'], [0.8, '#ff7a1f'], [1, '#c8321a']] as const) {
      g.addColorStop(at, colour);
    }
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 256);
    c.lineCap = 'round';
    for (const [x, y, length, width, colour] of [
      [12, 20, 90, 5, '#ffb03c'], [26, 120, 110, 7, '#fff0a0'], [36, 10, 80, 5, '#fff0a0'],
      [46, 150, 100, 6, '#ffd35c'], [55, 60, 70, 4, '#ff9a3c'], [18, 200, 60, 4, '#e2521c'], [41, 100, 40, 4, '#e2521c'],
    ] as const) {
      c.strokeStyle = colour;
      c.lineWidth = width;
      for (const dy of [-256, 0]) {
        c.beginPath();
        c.moveTo(x, y + dy);
        c.lineTo(x, y + dy + length);
        c.stroke();
      }
    }
  });
  make('lava-lake', 256, 164, (c) => {
    const wave = (x: number) => 9 + Math.sin((x / 256) * Math.PI * 4) * 4 + Math.sin((x / 256) * Math.PI * 10) * 2;
    const trace = (dy: number) => {
      c.beginPath();
      for (let x = -8; x <= 264; x += 4) c.lineTo(x, wave(x) + dy);
    };
    const g = c.createLinearGradient(0, 0, 0, 162);
    g.addColorStop(0, '#ff8a2a');
    g.addColorStop(0.4, '#e2521c');
    g.addColorStop(1, '#8a1f1a');
    trace(0);
    c.lineTo(264, 162);
    c.lineTo(-8, 162);
    c.fillStyle = g;
    c.fill();
    trace(1);
    c.strokeStyle = '#ffe07a';
    c.lineWidth = 6;
    c.stroke();
    c.fillStyle = 'rgba(255,192,74,0.6)';
    for (const [x, y, r] of [[40, 40, 16], [130, 62, 22], [205, 36, 12], [90, 100, 14], [200, 110, 18]]) {
      c.beginPath();
      c.ellipse(x, y, r, r * 0.35, 0, 0, Math.PI * 2);
      c.fill();
    }
  });

  // What a smashed sand monster flies apart into.
  sprite('sand-cloud', 64, (c) => {
    const g = c.createRadialGradient(0, 0, 4, 0, 0, 30);
    g.addColorStop(0, 'rgba(255,222,150,0.95)');
    g.addColorStop(0.6, 'rgba(226,157,82,0.7)');
    g.addColorStop(1, 'rgba(200,122,60,0)');
    c.fillStyle = g;
    disc(c, 0, 0, 30);
  });
  sprite('sand-chunk', 32, (c) => drawChunk(c, '#d9913f'));
  sprite('monster-tooth', 24, (c) => shape(c, '#fff0cf', () => {
    c.moveTo(-6, -7);
    c.lineTo(6, -7);
    c.lineTo(0, 9);
    c.closePath();
  }, 2));
  sprite('monster-eye', 24, (c) => {
    shape(c, '#7ff0e0', () => c.arc(0, 0, 8, 0, Math.PI * 2), 2);
    c.fillStyle = C.outline;
    disc(c, -1.5, 1, 3);
  });
  sprite('flash', 128, (c) => {
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 62);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.45, 'rgba(255,233,150,0.9)');
    g.addColorStop(1, 'rgba(255,160,70,0)');
    c.fillStyle = g;
    disc(c, 0, 0, 62);
  });

  sprite('gate-back', 360, drawGateBack);
  sprite('gate-front', 360, drawGateFront);
}

/** A level's sky and scrolling background, as `<id>-sky`, `-far` and `-near`. */
export function createBackdrop(scene: Phaser.Scene, id: LevelInfo['id']): void {
  const { make } = maker(scene);
  const theme = THEMES[id];
  make(`${id}-sky`, 16, VIEW_H, (c) => drawSky(c, theme));
  // Tiled layers wrap, so an opaque bottom row would show as a line at the top.
  make(`${id}-far`, 1280, 420, (c) => {
    theme.far(c, 1280, 420);
    c.clearRect(0, 418, 1280, 2);
  });
  make(`${id}-near`, 1600, 360, (c) => {
    theme.near(c, 1600, 360);
    c.clearRect(0, 358, 1600, 2);
  });
}

/**
 * Draws a level's ground, as `<id>-ground<n>` and `<id>-loop<n>-in` or `-out`.
 * Returns the y each ground texture starts at: the sky above isn't stored.
 */
export function createTerrain(scene: Phaser.Scene, id: LevelInfo['id'], level: Level): number[] {
  const { make } = maker(scene);
  const theme = THEMES[id];

  // These are big, so only keep one level's at a time.
  for (const key of scene.textures.getTextureKeys()) {
    if (/-(ground|loop|ceiling)\d/.test(key) && !key.startsWith(id)) scene.textures.remove(key);
  }

  const tops: number[] = [];
  for (let i = 0; i * CHUNK_W < level.width; i++) {
    const left = i * CHUNK_W;
    const heights = level.tracks
      .filter((track) => track.kind !== 'wall')
      .flatMap((track) => track.points.filter((p, n) =>
        !track.loopAt(track.dist[n]) && p.x > left - 20 && p.x < left + CHUNK_W + 20))
      .map((p) => p.y);
    const top = Math.floor(Math.min(level.bottom - 100, ...heights)) - 20;
    tops.push(top);
    make(`${id}-ground${i}`, CHUNK_W, level.bottom - top, (c) => {
      c.translate(-left, -top);
      drawTerrain(c, theme, level, left, level.bottom);
    });
  }
  const loops = level.tracks.flatMap((track) => track.loops.map((loop) => ({ track, loop })));
  loops.forEach(({ track, loop }, i) => {
    const size = loopTextureSize(loop);
    for (const half of ['in', 'out'] as const) {
      make(`${id}-loop${i}-${half}`, size, size, (c) => {
        c.translate(size / 2 - loop.cx - loop.shift / 2, size / 2 - loop.cy);
        drawLoopHalf(c, theme, track, loop, half);
      });
    }
  });
  return tops;
}

/**
 * Draws a cave's roof, as `<id>-ceiling<n>`. Returns the y each texture starts
 * at; above that it is solid `caveRoof` colour.
 */
export function createCeiling(scene: Phaser.Scene, id: LevelInfo['id'], ceiling: { x: number; y: number }[]): number[] {
  const { make } = maker(scene);
  const t = THEMES[id];
  const width = ceiling[ceiling.length - 1].x;
  const tops: number[] = [];
  for (let i = 0; i * CHUNK_W < width; i++) {
    const left = i * CHUNK_W;
    const line = ceiling.filter((p) => p.x > left - 100 && p.x < left + CHUNK_W + 100);
    const top = Math.floor(Math.min(...line.map((p) => p.y))) - 120;
    const height = Math.ceil(Math.max(...line.map((p) => p.y))) - top + 80;
    tops.push(top);
    make(`${id}-ceiling${i}`, CHUNK_W, height, (c) => {
      c.translate(-left, -top);
      c.lineJoin = 'round';
      // Little dark stalactites, which stay put.
      for (const p of line) {
        const k = Math.abs(Math.sin(p.x * 12.9898) * 43758.5453) % 1;
        if (k < 0.35) continue;
        const half = 7 + k * 9;
        shape(c, t.soil, () => {
          c.moveTo(p.x - half, p.y - 14);
          c.lineTo(p.x + k * 4, p.y + 14 + k * 50);
          c.lineTo(p.x + half, p.y - 14);
        }, 3);
      }
      const trace = (dy: number) => {
        c.beginPath();
        for (const p of line) c.lineTo(p.x, p.y + dy);
      };
      trace(0);
      c.lineTo(line[line.length - 1].x, top - 10);
      c.lineTo(line[0].x, top - 10);
      c.closePath();
      c.fillStyle = t.soilDeep;
      c.fill();
      trace(0);
      c.strokeStyle = C.outline;
      c.lineWidth = 5;
      c.stroke();
      trace(-9);
      c.strokeStyle = t.turfDark;
      c.lineWidth = 8;
      c.stroke();
    });
  }
  return tops;
}

export function caveRoof(id: LevelInfo['id']): number {
  return parseInt(THEMES[id].soilDeep.slice(1), 16);
}

function drawChunk(c: Ctx, colour: string): void {
  shape(c, colour, () => {
    c.moveTo(-11, -4);
    c.lineTo(-3, -11);
    c.lineTo(9, -7);
    c.lineTo(11, 5);
    c.lineTo(1, 11);
    c.lineTo(-9, 7);
    c.closePath();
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

/**
 * Curled up: rings of plates with a flash of scarf, so the spin shows. The snout
 * and tail poke out past the 22 px he collides with, so he isn't a plain circle.
 */
function drawBall(c: Ctx): void {
  // Tail: plates that taper away behind, following the curl.
  for (let i = 5; i >= 0; i--) {
    const a = 2.75 + i * 0.2;
    const r = 19 + i * 2.6;
    shape(c, i % 2 ? C.scale : C.scaleDark, () =>
      c.ellipse(Math.cos(a) * r, Math.sin(a) * r, 8 - i * 0.8, 8.5 - i * 1.1, a, 0, Math.PI * 2), 2);
  }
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

  // Head, tucked in with the snout sticking out ahead.
  c.save();
  c.rotate(-0.75);
  c.translate(17, 0);
  c.rotate(0.6);
  shape(c, C.cream, () => {
    c.moveTo(-5, -8);
    c.quadraticCurveTo(6, -10, 9, -3);
    c.quadraticCurveTo(17, -2, 18, 2);
    c.quadraticCurveTo(17, 6, 8, 6);
    c.quadraticCurveTo(0, 9, -6, 6);
    c.closePath();
  }, 2.2);
  shape(c, C.scale, () => {
    c.moveTo(7, -6);
    c.quadraticCurveTo(0, -15, -9, -9);
    c.quadraticCurveTo(-14, 0, -7, 8);
    c.quadraticCurveTo(-2, 2, -1, -3);
    c.closePath();
  }, 2.2);
  c.fillStyle = C.outline;
  disc(c, 17, 1.6, 2.2);
  c.beginPath();
  c.ellipse(4, -1.5, 2.2, 3.2, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#fff';
  disc(c, 4.7, -2.7, 1);
  c.restore();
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

/**
 * A lava crab: its shell is a little volcano. Feet at y = 24, and the crater's
 * rim at about y = -26, which is where the lava comes out.
 */
function drawLavaCrab(c: Ctx, step: number): void {
  // Six bent legs, taking turns.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const lift = (i + step + (side > 0 ? 1 : 0)) % 2 ? 5 : 0;
      const hip = side * (12 + i * 8);
      const leg = () => {
        c.beginPath();
        c.moveTo(hip, 8);
        c.lineTo(side * (22 + i * 11), 3 - lift + i * 2);
        c.lineTo(side * (25 + i * 11), 23 - lift);
        c.stroke();
      };
      c.strokeStyle = C.outline;
      c.lineWidth = 8;
      leg();
      c.strokeStyle = '#e23b3b';
      c.lineWidth = 4;
      leg();
    }
  }
  // Big pincers, held up either side of the shell.
  for (const side of [-1, 1]) {
    const nod = (step ? 3 : -2) * side;
    c.strokeStyle = C.outline;
    c.lineWidth = 11;
    c.beginPath();
    c.moveTo(side * 26, 6);
    c.quadraticCurveTo(side * 44, 4, side * 42, -10 + nod);
    c.stroke();
    c.strokeStyle = '#c42a35';
    c.lineWidth = 6;
    c.stroke();
    c.save();
    c.translate(side * 42, -18 + nod);
    c.scale(side, 1);
    drawClaw(c);
    c.restore();
  }
  // The shell: cool grey rock, so that it stands out from the cave.
  const rock = c.createLinearGradient(-30, -26, 30, 14);
  rock.addColorStop(0, '#b9c3d9');
  rock.addColorStop(1, '#505b80');
  shape(c, rock, () => {
    c.moveTo(-37, 13);
    c.quadraticCurveTo(-22, 2, -15, -25);
    c.lineTo(15, -25);
    c.quadraticCurveTo(22, 2, 37, 13);
    c.quadraticCurveTo(0, 21, -37, 13);
    c.closePath();
  }, 3);
  // Lava running down from the crater.
  c.strokeStyle = '#ff8a2a';
  c.lineWidth = 5;
  for (const [x, dx, y] of [[-9, -6, -6], [1, 1, -15], [10, 5, -9]]) {
    c.beginPath();
    c.moveTo(x, -23);
    c.lineTo(x + dx, y);
    c.stroke();
  }
  shape(c, '#ff7a1f', () => c.ellipse(0, -26, 16, 5.5, 0, 0, Math.PI * 2), 3);
  c.fillStyle = '#ffe07a';
  c.beginPath();
  c.ellipse(step ? 3 : -3, -26, 8, 2.6, 0, 0, Math.PI * 2);
  c.fill();
  // A red face peeping out below, with eyes on stalks.
  shape(c, '#e23b3b', () => c.ellipse(-4, 13, 19, 9, 0, 0, Math.PI * 2));
  for (const [x, y] of [[-13, -3], [5, -5]]) {
    c.strokeStyle = C.outline;
    c.lineWidth = 7;
    c.beginPath();
    c.moveTo(x + 2, 9);
    c.lineTo(x, y);
    c.stroke();
    c.strokeStyle = '#e23b3b';
    c.lineWidth = 3;
    c.stroke();
    shape(c, '#fff6df', () => c.arc(x, y, 7, 0, Math.PI * 2), 2.5);
    c.fillStyle = C.outline;
    disc(c, x - 2, y + 0.5, 3);
  }
  c.strokeStyle = C.outline;
  c.lineWidth = 2.5;
  c.beginPath();
  c.moveTo(-15, 13);
  for (const [x, y] of [[-11, 16], [-7, 13], [-3, 16], [1, 13], [5, 16]]) c.lineTo(x, y);
  c.stroke();
}

/** An open pincer, pointing up. */
function drawClaw(c: Ctx): void {
  shape(c, '#e23b3b', () => {
    c.moveTo(-6, 8);
    c.quadraticCurveTo(-16, -6, -6, -18);
    c.quadraticCurveTo(-6, -8, 1, -4);
    c.quadraticCurveTo(4, -10, 11, -17);
    c.quadraticCurveTo(16, -2, 7, 8);
    c.closePath();
  }, 3);
}

/** One flicker of a flame, burning upwards from y = 12. */
function drawFlame(c: Ctx, step: number): void {
  const lean = step ? 4 : -4;
  for (const [size, colour] of [[1, '#e2421c'], [0.72, '#ff8a2a'], [0.42, '#ffe07a']] as const) {
    c.fillStyle = colour;
    c.beginPath();
    c.moveTo(0, 14);
    c.bezierCurveTo(-22 * size, 14, -19 * size, -6 * size, -7 * size, -14 * size);
    c.quadraticCurveTo(-5 * size, -6 * size, -1, -8 * size);
    c.quadraticCurveTo(-2, -20 * size, lean * size, -34 * size);
    c.quadraticCurveTo(6 * size, -16 * size, 13 * size, -12 * size);
    c.bezierCurveTo(22 * size, 0, 19 * size, 14, 0, 14);
    c.fill();
  }
}

/** A sand monster, facing left. The ground is at y = 27; it rises from below. */
function drawSandMonster(c: Ctx, step: number): void {
  const sand = c.createLinearGradient(0, -40, 0, 40);
  sand.addColorStop(0, '#e9a552');
  sand.addColorStop(1, '#a9582f');
  const wave = step ? 5 : -3;
  // Clawed arms, thrown up.
  for (const side of [-1, 1]) {
    shape(c, '#c87a3c', () => {
      c.moveTo(side * 16, 6);
      c.quadraticCurveTo(side * 34, 4, side * 32, -14 + side * wave);
      for (const [dx, dy] of [[9, -7], [3, -1], [1, -11], [-3, -2], [-7, -8]]) {
        c.lineTo(side * (33 + dx), -14 + side * wave + dy);
      }
      c.quadraticCurveTo(side * 23, -6, side * 14, -8);
      c.closePath();
    });
  }
  // A lumpy body with a ridge of spikes.
  shape(c, sand, () => {
    c.moveTo(-25, 44);
    c.quadraticCurveTo(-30, -4, -17, -20);
    c.lineTo(-14, -32);
    c.lineTo(-6, -26);
    c.lineTo(1, -38);
    c.lineTo(7, -27);
    c.lineTo(16, -32);
    c.lineTo(18, -19);
    c.quadraticCurveTo(30, -4, 25, 44);
    c.closePath();
  });
  c.strokeStyle = 'rgba(110,47,43,0.5)';
  c.lineWidth = 2;
  for (const y of [20, 28]) {
    c.beginPath();
    c.moveTo(-22, y);
    c.quadraticCurveTo(0, y + 7, 22, y);
    c.stroke();
  }
  // Glowing eyes under a heavy brow.
  for (const [x, r] of [[-11, 5.5], [6, 5.5]]) {
    shape(c, '#7ff0e0', () => c.arc(x, -11, r, 0, Math.PI * 2), 2);
    c.fillStyle = C.outline;
    disc(c, x - 1.5, -10, 2);
  }
  c.strokeStyle = C.outline;
  c.lineWidth = 3.5;
  c.beginPath();
  c.moveTo(-19, -19);
  c.lineTo(-5, -14);
  c.moveTo(14, -19);
  c.lineTo(0, -14);
  c.stroke();
  // Mouth, with teeth top and bottom.
  shape(c, '#4a1f2b', () => c.ellipse(-3, 7, 16, 9, 0, 0, Math.PI * 2));
  c.fillStyle = '#fff0cf';
  for (const x of [-13, -6, 1, 8]) {
    c.beginPath();
    c.moveTo(x - 3.5, x === -13 || x === 8 ? 2 : 0);
    c.lineTo(x + 3, x === -13 || x === 8 ? 2 : 0);
    c.lineTo(x, 7);
    c.fill();
  }
  for (const x of [-9, -2, 5]) {
    c.beginPath();
    c.moveTo(x - 3, 14.5);
    c.lineTo(x + 3, 14.5);
    c.lineTo(x, 9);
    c.fill();
  }
}

/** The bulge a buried monster makes, sitting on y = 0. */
function drawMound(c: Ctx): void {
  shape(c, '#d9913f', () => {
    c.moveTo(-34, 1);
    c.quadraticCurveTo(-20, -2, -12, -11);
    c.quadraticCurveTo(0, -20, 12, -11);
    c.quadraticCurveTo(20, -2, 34, 1);
    c.closePath();
  });
  c.strokeStyle = '#7a3a2b';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(-9, -5);
  c.lineTo(-2, -9);
  c.lineTo(2, -4);
  c.lineTo(9, -7);
  c.stroke();
}

/** A lantern on a post, standing on y = 50. It lights when reached. */
function drawCheckpoint(c: Ctx, lit: boolean): void {
  c.strokeStyle = C.outline;
  c.lineWidth = 10;
  const post = () => {
    c.beginPath();
    c.moveTo(-8, 50);
    c.lineTo(-8, -40);
    c.quadraticCurveTo(-6, -50, 12, -46);
    c.stroke();
  };
  post();
  c.strokeStyle = '#8c4a3a';
  c.lineWidth = 5;
  post();
  if (lit) {
    c.fillStyle = 'rgba(255,214,120,0.45)';
    disc(c, 12, -26, 26);
  }
  shape(c, lit ? '#ffe08a' : '#77708c', () => c.ellipse(12, -27, 11, 14, 0, 0, Math.PI * 2), 3);
  shape(c, '#d9485f', () => c.roundRect(4, -45, 16, 6, 2), 2);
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

function drawSky(c: Ctx, t: Theme): void {
  const g = c.createLinearGradient(0, 0, 0, VIEW_H);
  for (const [at, colour] of t.sky) g.addColorStop(at, colour);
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

/** Smooth dunes. Repeats sideways every `w` pixels. */
function drawDunes(c: Ctx, w: number, h: number): void {
  const ridge = (base: number, size: number, waves: number, shift: number, colour: string) => {
    c.fillStyle = colour;
    c.beginPath();
    c.moveTo(0, h);
    for (let x = 0; x <= w; x += 8) {
      // Pointed crests, like wind-blown sand.
      const u = (((x / w) * waves + shift) % 1 + 1) % 1;
      const rise = u < 0.65 ? Math.sin((u / 0.65) * (Math.PI / 2)) ** 2 : (1 - (u - 0.65) / 0.35) ** 1.6;
      c.lineTo(x, base - rise * size);
    }
    c.lineTo(w, h);
    c.fill();
  };
  ridge(280, 130, 2, 0.2, '#e8b878');
  ridge(330, 110, 3, 0.55, '#d99b62');
}

/** Giant ribs and cactuses in the sand. Repeats sideways every `w` pixels. */
function drawBones(c: Ctx, w: number, h: number): void {
  const wave = (x: number) =>
    h - 100 + Math.sin((x / w) * Math.PI * 4) * 26 + Math.sin((x / w) * Math.PI * 6) * 12;
  c.lineCap = 'round';
  for (const [x, size] of [[300, 150], [1130, 190]]) {
    for (let i = 0; i < 5; i++) {
      const bx = x + i * size * 0.32;
      const tall = size * (1 - Math.abs(i - 2) * 0.14);
      c.strokeStyle = '#dcb98c';
      c.lineWidth = 15 - i;
      c.beginPath();
      c.moveTo(bx, wave(bx) + 20);
      c.bezierCurveTo(bx - 46, wave(bx) - tall * 0.5, bx - 10, wave(bx) - tall, bx + 46, wave(bx) - tall * 0.95);
      c.stroke();
    }
  }
  c.strokeStyle = '#8f6148';
  for (const [x, size] of [[90, 110], [720, 150], [880, 90], [1530, 80]]) {
    const y = wave(x);
    c.lineWidth = size * 0.2;
    c.beginPath();
    c.moveTo(x, y + 20);
    c.lineTo(x, y - size);
    c.stroke();
    c.lineWidth = size * 0.14;
    for (const [side, at] of [[-1, 0.45], [1, 0.62]]) {
      c.beginPath();
      c.moveTo(x, y - size * at);
      c.quadraticCurveTo(x + side * size * 0.34, y - size * at, x + side * size * 0.34, y - size * (at + 0.3));
      c.stroke();
    }
  }
  c.fillStyle = '#c17e4c';
  c.beginPath();
  c.moveTo(0, h);
  for (let x = 0; x <= w; x += 8) c.lineTo(x, wave(x));
  c.lineTo(w, h);
  c.fill();
}

/**
 * The far side of the volcano, lit by the lava that pours down it. The falls
 * themselves move, so LevelScene adds them. Repeats every `w` pixels.
 */
function drawCaveWall(c: Ctx, w: number, h: number): void {
  c.fillStyle = '#5c1c26';
  c.beginPath();
  c.moveTo(0, h);
  for (let x = 0; x <= w; x += 8) {
    c.lineTo(x, 24 + Math.sin((x / w) * Math.PI * 6) * 18 + Math.sin((x / w) * Math.PI * 14) * 10);
  }
  c.lineTo(w, h);
  c.fill();
  // Ledges of darker rock.
  c.fillStyle = '#481522';
  for (const [x, y, half] of [[330, 130, 90], [800, 90, 120], [860, 230, 80], [380, 260, 70], [1190, 170, 70], [60, 240, 50]]) {
    c.beginPath();
    c.moveTo(x - half, y);
    c.lineTo(x + half, y - 8);
    c.lineTo(x + half * 0.6, y + 26);
    c.lineTo(x - half * 0.5, y + 40);
    c.fill();
  }
  const glow = (x: number, y: number, r: number, strength: number) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,140,50,${strength})`);
    g.addColorStop(1, 'rgba(255,90,30,0)');
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  };
  // Only light the rock, not the air above it.
  c.globalCompositeOperation = 'source-atop';
  for (const fall of LAVA_FALLS) {
    const x = fall.x + fall.w / 2;
    // A lip for it to pour over, and light on the rock beside it.
    for (const y of [Math.max(fall.y, 0) + 60, 190]) glow(x, y, 90 + fall.w, 0.4);
    c.fillStyle = '#36101b';
    c.beginPath();
    c.ellipse(x, fall.y + 4, fall.w * 0.75, 13, 0, 0, Math.PI * 2);
    c.fill();
    glow(x, FALL_FOOT, 150 + fall.w, 0.8);
  }
  c.globalCompositeOperation = 'source-over';
  c.fillStyle = '#ff7a1f';
  c.fillRect(0, FALL_FOOT, w, h - FALL_FOOT);
  c.fillStyle = '#ffc04a';
  c.fillRect(0, FALL_FOOT, w, 5);
}

/** Dark pillars and spikes of rock. Repeats sideways every `w` pixels. */
function drawRockPillars(c: Ctx, w: number, h: number): void {
  const wave = (x: number) =>
    h - 96 + Math.sin((x / w) * Math.PI * 4) * 22 + Math.sin((x / w) * Math.PI * 12) * 9;
  c.fillStyle = '#34121f';
  for (const [x, tall, half] of [[130, 150, 34], [205, 90, 24], [480, 200, 44], [560, 110, 26], [820, 130, 30], [1090, 190, 46], [1180, 100, 28], [1430, 160, 36]]) {
    const y = wave(x);
    c.beginPath();
    c.moveTo(x - half, y + 24);
    c.lineTo(x - half * 0.45, y - tall * 0.5);
    c.lineTo(x, y - tall);
    c.lineTo(x + half * 0.4, y - tall * 0.42);
    c.lineTo(x + half, y + 24);
    c.fill();
  }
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

function drawTerrain(c: Ctx, t: Theme, level: Level, left: number, bottom: number): void {
  c.lineJoin = 'round';
  const right = left + CHUNK_W;
  for (const track of level.tracks) {
    if (track.kind === 'wall' || track.maxX < left - 20 || track.minX > right + 20) continue;

    if (track.kind === 'platform') {
      const { minX, maxX } = track;
      const y = track.points[0].y;
      shape(c, t.strata, () => {
        c.moveTo(minX, y + 4);
        c.lineTo(maxX, y + 4);
        c.quadraticCurveTo(maxX - 20, y + 30, (minX + maxX) / 2, y + 36);
        c.quadraticCurveTo(minX + 20, y + 30, minX, y + 4);
      }, 3);
      shape(c, t.turf, () => c.roundRect(minX - 3, y, maxX - minX + 6, 12, 6), 3);
      c.fillStyle = t.turfLight;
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
      soil.addColorStop(0, t.soil);
      soil.addColorStop(1, t.soilDeep);
      c.fillStyle = soil;
      c.fillRect(left, 0, CHUNK_W, bottom);

      // Bands of rock that follow the surface, with a few buried stones.
      c.strokeStyle = t.strata;
      for (const [dy, width] of [[70, 16], [130, 9], [210, 22], [320, 12]]) {
        trace(dy);
        c.lineWidth = width;
        c.stroke();
      }
      for (let x = Math.floor(left / 90) * 90 - 90; x < right + 90; x += 90) {
        const k = Math.abs(Math.sin(x * 12.9898) * 43758.5453) % 1;
        const near = line.find((p) => p.x >= x);
        if (!near) continue;
        c.fillStyle = t.stones[k > 0.5 ? 0 : 1];
        c.beginPath();
        c.ellipse(x + k * 60, near.y + 45 + k * 230, 7 + k * 9, 5 + k * 5, k, 0, Math.PI * 2);
        c.fill();
      }

      // Turf, thick at the top with a scalloped lower edge.
      c.fillStyle = t.turfDark;
      line.forEach((p, i) => {
        if (i % 3 === 0 && p.x > left - 30 && p.x < right + 30) disc(c, p.x, p.y + 16, 14);
      });
      trace(0);
      c.strokeStyle = t.turf;
      c.lineWidth = 36;
      c.stroke();
      trace(0);
      c.strokeStyle = t.turfLight;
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
function drawLoopHalf(c: Ctx, t: Theme, track: Track, loop: Loop, half: 'in' | 'out'): void {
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
  line(LOOP_BAND / 2, LOOP_BAND + 4, t.soil);
  c.fillStyle = t.turfDark;
  for (let s = from; s <= to; s += 24) {
    const at = track.sample(s);
    disc(c, at.x - at.nx * 9, at.y - at.ny * 9, 10);
  }
  line(0, 24, t.turf);
  line(0, 10, t.turfLight);
  if (half === 'out') {
    const shade = c.createLinearGradient(0, loop.cy - loop.r, 0, ground);
    shade.addColorStop(0, `rgba(${t.shade},0)`);
    shade.addColorStop(0.6, `rgba(${t.shade},0.45)`);
    shade.addColorStop(1, `rgba(${t.shade},0.45)`);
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
