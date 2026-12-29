/**
 * All the sound, made in code as it is needed. There are no sound files.
 * Phaser supplies the audio output: it starts it on the first key or click, as
 * browsers insist, pauses it when the window loses focus, and does the muting.
 */
import type * as Phaser from 'phaser';
import { SONGS, render, type SongName } from './music.ts';
import type { Heard } from './sim/world.ts';
import { noise, noiseBuffer, tone } from './synth.ts';

type Play = (ctx: AudioContext, out: AudioNode, at: number) => void;

const MUSIC_VOLUME = { title: 0.8, level: 0.6, volcano: 0.42 };

function bell(ctx: AudioContext, out: AudioNode, at: number, pitch: number, gain: number, length = 0.6): void {
  // Partials that aren't whole multiples are what make it sound like metal.
  for (const [ratio, level, ring] of [[1, 1, 1], [2.76, 0.4, 0.5], [5.4, 0.2, 0.25]]) {
    tone(ctx, out, { at, length: length * ring, gain: gain * level, from: pitch * ratio, attack: 0.002 });
  }
}

const EFFECTS = {
  /** Ting. */
  ring: (ctx, out, at) => bell(ctx, out, at, 2100, 0.13),

  /** Boing: a rising note that wobbles like a spring. */
  jump: (ctx, out, at) => {
    const spring = tone(ctx, out, { at, length: 0.42, gain: 0.26, from: 170, to: 430, type: 'triangle' });
    const wobble = ctx.createOscillator();
    const depth = ctx.createGain();
    wobble.frequency.setValueAtTime(26, at);
    depth.gain.setValueAtTime(110, at);
    depth.gain.linearRampToValueAtTime(10, at + 0.42);
    wobble.connect(depth).connect(spring.frequency);
    wobble.start(at);
    wobble.stop(at + 0.42);
  },

  /** A small explosion, then a clatter as bits of kettle bounce about. */
  smashKettler: (ctx, out, at) => {
    noise(ctx, out, { at, length: 0.4, gain: 0.6, filter: 'lowpass', from: 4500, to: 200 });
    tone(ctx, out, { at, length: 0.3, gain: 0.5, from: 190, to: 45 });
    // Bounces get closer together and quieter, as they do when things settle.
    const hits = [
      [0.01, 640], [0.05, 1130], [0.1, 870], [0.19, 1490], [0.25, 520], [0.33, 1240], [0.42, 760],
      [0.5, 1680], [0.57, 980], [0.65, 1350], [0.71, 700], [0.77, 1540], [0.82, 1100], [0.86, 1420],
    ];
    hits.forEach(([start, pitch], i) => {
      const loud = 1 - (i / hits.length) * 0.8;
      bell(ctx, out, at + start, pitch, 0.2 * loud, 0.3);
      noise(ctx, out, { at: at + start, length: 0.05, gain: 0.3 * loud, filter: 'bandpass', from: pitch * 3, q: 1.5 });
    });
  },

  /** A bigger one, with a second thump and a shower of sand. */
  smashSandMonster: (ctx, out, at) => {
    noise(ctx, out, { at, length: 0.75, gain: 0.85, filter: 'lowpass', from: 5000, to: 120 });
    tone(ctx, out, { at, length: 0.55, gain: 0.7, from: 170, to: 34 });
    noise(ctx, out, { at: at + 0.11, length: 0.45, gain: 0.5, filter: 'lowpass', from: 2200, to: 120 });
    noise(ctx, out, { at: at + 0.15, length: 1, gain: 0.11, filter: 'highpass', from: 3500, attack: 0.15 });
  },

  /** A lava crab going off like a little volcano. */
  spew: (ctx, out, at) => {
    noise(ctx, out, { at, length: 0.8, gain: 0.8, filter: 'lowpass', from: 500, to: 1800, attack: 0.04 });
    tone(ctx, out, { at, length: 0.5, gain: 0.5, from: 70, to: 190 });
    [0.05, 0.17, 0.26, 0.4, 0.5].forEach((start, i) =>
      tone(ctx, out, { at: at + start, length: 0.11, gain: 0.22, from: 190 + i * 45, to: 520 + i * 60 }));
  },

  /** Lava landing. */
  splat: (ctx, out, at) => {
    tone(ctx, out, { at, length: 0.12, gain: 0.25, from: 260, to: 90 });
    noise(ctx, out, { at, length: 0.45, gain: 0.12, filter: 'highpass', from: 3000, to: 6000 });
  },

  /** A stalactite cracking loose: the warning to move. */
  loosen: (ctx, out, at) => {
    [0, 0.07, 0.12, 0.22, 0.31].forEach((start, i) =>
      noise(ctx, out, { at: at + start, length: 0.06, gain: 0.7, filter: 'bandpass', from: 1500 - i * 170, q: 2 }));
  },

  shatter: (ctx, out, at) => {
    noise(ctx, out, { at, length: 0.35, gain: 0.8, filter: 'lowpass', from: 3000, to: 250 });
    tone(ctx, out, { at, length: 0.2, gain: 0.5, from: 150, to: 50 });
    [0.08, 0.15, 0.24].forEach((start) =>
      noise(ctx, out, { at: at + start, length: 0.07, gain: 0.3, filter: 'bandpass', from: 1300, q: 1.5 }));
  },

  /** A bump, and rings scattering. */
  hurt: (ctx, out, at) => {
    tone(ctx, out, { at, length: 0.3, gain: 0.25, from: 420, to: 110, type: 'square' });
    [2300, 1900, 2100, 1600, 1400].forEach((pitch, i) => bell(ctx, out, at + 0.05 + i * 0.06, pitch, 0.07, 0.35));
  },

  checkpoint: (ctx, out, at) => {
    [784, 1175].forEach((pitch, i) => bell(ctx, out, at + i * 0.13, pitch, 0.16, 0.9));
  },

  respawn: (ctx, out, at) => {
    [392, 330, 262].forEach((from, i) =>
      tone(ctx, out, { at: at + i * 0.13, length: 0.25, gain: 0.2, from, to: from * 0.9, type: 'triangle' }));
  },

  finish: (ctx, out, at) => {
    const notes = [[0, 523], [0.14, 659], [0.28, 784], [0.42, 1047], [0.7, 880], [0.84, 1047]];
    notes.forEach(([start, from], i) => {
      const length = i === notes.length - 1 ? 1.4 : 0.26;
      tone(ctx, out, { at: at + start, length, gain: 0.1, from, type: 'square' });
      tone(ctx, out, { at: at + start, length, gain: 0.16, from: from / 2, type: 'triangle' });
    });
    for (const from of [523, 659, 784]) {
      tone(ctx, out, { at: at + 0.84, length: 1.6, gain: 0.08, from, type: 'triangle' });
    }
  },

  /** A sand monster bursting out. */
  roar: (ctx, out, at) => {
    const length = 1.1;
    const throat = rasp(ctx, out, 31, at, at + length);
    // Two mouth shapes, opening and closing.
    for (const [low, high, gain] of [[380, 850, 1.5], [1000, 1900, 0.7]]) {
      const mouth = ctx.createBiquadFilter();
      mouth.type = 'bandpass';
      mouth.Q.value = 2;
      mouth.frequency.setValueAtTime(low, at);
      mouth.frequency.exponentialRampToValueAtTime(high, at + length * 0.3);
      mouth.frequency.exponentialRampToValueAtTime(low * 0.8, at + length);
      mouth.connect(throat);
      for (const from of [92, 97]) {
        const osc = tone(ctx, mouth, { at, length, gain, from, type: 'sawtooth', attack: 0.09 });
        osc.frequency.linearRampToValueAtTime(from * 1.5, at + length * 0.3);
        osc.frequency.linearRampToValueAtTime(from * 0.6, at + length);
      }
      noise(ctx, mouth, { at, length, gain: gain * 0.5, filter: 'lowpass', from: 2500, attack: 0.09 });
    }
  },
} satisfies Record<string, Play>;

export type EffectName = keyof typeof EFFECTS;

/** Flutters whatever is played through it `rate` times a second. */
function rasp(ctx: AudioContext, out: AudioNode, rate: number, from: number, until?: number): AudioNode {
  const node = ctx.createGain();
  node.gain.value = 0.55;
  const flutter = ctx.createOscillator();
  const depth = ctx.createGain();
  flutter.type = 'sawtooth';
  flutter.frequency.value = rate;
  depth.gain.value = 0.45;
  flutter.connect(depth).connect(node.gain);
  flutter.start(from);
  if (until !== undefined) flutter.stop(until);
  node.connect(out);
  return node;
}

function drone(ctx: AudioContext, out: AudioNode, type: OscillatorType, pitch: number, level: number): OscillatorNode {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = pitch;
  gain.gain.value = level;
  osc.connect(gain).connect(out);
  osc.start();
  return osc;
}

function hiss(ctx: AudioContext, out: AudioNode, frequency: number, q: number, level: number): void {
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer(ctx);
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  filter.Q.value = q;
  const gain = ctx.createGain();
  gain.gain.value = level;
  source.connect(filter).connect(gain).connect(out);
  source.start();
}

/** A sound that never stops, turned up as its enemy comes near. */
class Voice {
  private readonly ctx: AudioContext;
  private readonly volume: GainNode;
  private readonly side: StereoPannerNode;
  /** Pitches to raise as the enemy gets nearer, in cents. */
  private readonly rising: AudioParam[];

  constructor(ctx: AudioContext, out: AudioNode, build: (out: AudioNode) => AudioParam[]) {
    this.ctx = ctx;
    this.volume = ctx.createGain();
    this.volume.gain.value = 0;
    this.side = ctx.createStereoPanner();
    this.rising = build(this.volume);
    this.volume.connect(this.side).connect(out);
  }

  set({ volume, pan }: Heard): void {
    const now = this.ctx.currentTime;
    this.volume.gain.setTargetAtTime(volume, now, 0.06);
    this.side.pan.setTargetAtTime(pan, now, 0.06);
    for (const detune of this.rising) detune.setTargetAtTime(volume * 700, now, 0.15);
  }
}

/** A kettle coming to the boil. */
function squeal(ctx: AudioContext, out: AudioNode): AudioParam[] {
  const whistles = [drone(ctx, out, 'sine', 1650, 0.07), drone(ctx, out, 'sine', 1674, 0.05), drone(ctx, out, 'triangle', 3300, 0.014)];
  const warble = ctx.createOscillator();
  const depth = ctx.createGain();
  warble.frequency.value = 9;
  depth.gain.value = 28;
  warble.connect(depth);
  for (const whistle of whistles) depth.connect(whistle.frequency);
  warble.start();
  hiss(ctx, out, 4200, 1, 0.05);
  return whistles.map((w) => w.detune);
}

function growl(ctx: AudioContext, out: AudioNode): AudioParam[] {
  const throat = ctx.createBiquadFilter();
  throat.type = 'bandpass';
  throat.frequency.value = 330;
  throat.Q.value = 1.2;
  // Small speakers can't play the lowest part, so leave it out and lift the rest.
  const thin = ctx.createBiquadFilter();
  thin.type = 'highpass';
  thin.frequency.value = 170;
  throat.connect(thin).connect(rasp(ctx, out, 19, ctx.currentTime));
  drone(ctx, throat, 'sawtooth', 58, 0.7);
  drone(ctx, throat, 'sawtooth', 61.5, 0.7);
  hiss(ctx, throat, 300, 0.7, 0.5);
  return [];
}

export class Sound {
  private readonly manager: Phaser.Sound.BaseSoundManager;
  private readonly ctx: AudioContext | null = null;
  private readonly out!: AudioNode;
  private readonly voices: { squeal: Voice; growl: Voice } | null = null;
  private readonly songs = new Map<SongName, Promise<AudioBuffer>>();
  private wanted: SongName | null = null;
  private playing: { source: AudioBufferSourceNode; volume: GainNode } | null = null;

  constructor(manager: Phaser.Sound.BaseSoundManager) {
    this.manager = manager;
    // Without Web Audio the game still plays, silently.
    if (!('context' in manager)) return;
    const { context, destination } = manager as Phaser.Sound.WebAudioSoundManager;
    this.ctx = context;
    // Keeps many sounds at once from distorting.
    const limiter = context.createDynamicsCompressor();
    limiter.connect(destination);
    this.out = limiter;
    this.voices = {
      squeal: new Voice(context, limiter, (out) => squeal(context, out)),
      growl: new Voice(context, limiter, (out) => growl(context, out)),
    };
    for (const name of Object.keys(SONGS) as SongName[]) this.songs.set(name, render(SONGS[name]));
  }

  /** Browsers keep sound off until the first key or click. */
  get waiting(): boolean {
    return this.ctx !== null && this.ctx.state !== 'running';
  }

  get muted(): boolean {
    return this.manager.mute;
  }

  toggleMute(): void {
    // The key that turns sound on shouldn't mute it too.
    if (!this.waiting) this.manager.mute = !this.manager.mute;
  }

  /** For a press that may also be the one that lets sound start. */
  turnOn(): void {
    this.manager.mute = false;
    if (this.waiting) void this.ctx?.resume();
  }

  play(name: EffectName, { volume, pan }: Heard = { volume: 1, pan: 0 }): void {
    const { ctx } = this;
    // While paused the clock stands still, so sounds would pile up and all play at once.
    if (!ctx || this.waiting || volume <= 0) return;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    const side = ctx.createStereoPanner();
    side.pan.value = pan;
    gain.connect(side).connect(this.out);
    EFFECTS[name](ctx, gain, ctx.currentTime);
  }

  /** Sets how loud the nearest enemy of a kind is. */
  voice(name: 'squeal' | 'growl', heard: Heard): void {
    this.voices?.[name].set(heard);
  }

  /** Fades to a song, or to silence. Does nothing if it is already playing. */
  music(name: SongName | null): void {
    const { ctx } = this;
    if (!ctx || name === this.wanted) return;
    this.wanted = name;
    if (this.playing) {
      const { source, volume } = this.playing;
      volume.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
      source.stop(ctx.currentTime + 0.8);
      this.playing = null;
    }
    if (!name) return;
    void this.songs.get(name)!.then((buffer) => {
      if (this.wanted !== name || this.playing) return;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const volume = ctx.createGain();
      volume.gain.value = MUSIC_VOLUME[name];
      source.connect(volume).connect(this.out);
      source.start();
      this.playing = { source, volume };
    });
  }
}

let sound: Sound | null = null;

/** The game's one `Sound`, shared so that music carries on between scenes. */
export function soundFor(scene: Phaser.Scene): Sound {
  return (sound ??= new Sound(scene.sound));
}
