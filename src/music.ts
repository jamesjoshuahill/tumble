/**
 * The tunes, written out as notes and rendered to a loop when the game starts.
 * All are original to this game.
 */
import { noise, tone } from './synth.ts';

export type SongName = 'title' | 'level' | 'volcano';

export interface Song {
  /** Beats per minute, with four beats to the bar. */
  tempo: number;
  /** How late the off-beat eighth notes come, as a fraction of an eighth. */
  swing: number;
  /** One chord for each bar, lowest note first. */
  chords: string[];
  /** Eight eighth notes for each bar: a note, `-` to hold it, or `.` for a rest. */
  tune: string[];
  band: (play: Band) => void;
}

/** One bar's worth of what an arrangement needs. */
interface Band {
  ctx: BaseAudioContext;
  out: AudioNode;
  chord: number[];
  notes: { pitch: number; at: number; length: number }[];
  /** The time of an eighth note in this bar; halves are allowed. */
  when: (eighth: number) => number;
  eighth: number;
}

export const SONGS: Record<SongName, Song> = {
  // Unhurried and warm, for choosing a level.
  title: {
    tempo: 86,
    swing: 0.28,
    chords: [
      'F2 A3 C4 E4', 'E2 G3 B3 D4', 'D2 F3 A3 C4', 'C2 G3 B3 E4',
      'F2 A3 C4 E4', 'E2 G3 B3 D4', 'D2 A3 C4 F4', 'G2 F3 B3 D4',
    ],
    tune: [
      'C5 - . A4 C5 - E5 -', 'D5 - - B4 G4 - . .', 'A4 - . F4 A4 - C5 -', 'B4 - G4 - E4 - - .',
      'C5 - . A4 C5 - E5 -', 'G5 - - E5 D5 - B4 -', 'C5 - D5 C5 A4 - F4 -', 'G4 - - - . . B4 -',
    ],
    band: ({ ctx, out, chord, notes, when, eighth }) => {
      const [root, ...upper] = chord;
      for (const [at, gain] of [[0, 0.06], [4.5, 0.04]]) {
        upper.forEach((from, i) => {
          const start = when(at) + i * 0.015;
          tone(ctx, out, { at: start, length: eighth * 4, gain, from, attack: 0.02 });
          tone(ctx, out, { at: start, length: eighth * 1.5, gain: gain * 0.3, from: from * 2, attack: 0.01 });
        });
      }
      for (const [at, length] of [[0, 3], [3, 1], [4, 3]]) {
        tone(ctx, out, { at: when(at), length: eighth * length, gain: 0.2, from: root, type: 'triangle', attack: 0.02 });
      }
      for (const { pitch, at, length } of notes) {
        tone(ctx, out, { at, length: length + 0.35, gain: 0.13, from: pitch, type: 'triangle', attack: 0.012 });
        tone(ctx, out, { at, length: 0.18, gain: 0.035, from: pitch * 3 });
      }
      for (const at of [0, 4]) tone(ctx, out, { at: when(at), length: 0.16, gain: 0.25, from: 110, to: 45 });
      for (const at of [2, 6]) noise(ctx, out, { at: when(at), length: 0.09, gain: 0.05, filter: 'bandpass', from: 1700, q: 2 });
      for (let i = 0; i < 8; i++) {
        noise(ctx, out, { at: when(i), length: 0.05, gain: i % 2 ? 0.035 : 0.018, filter: 'highpass', from: 7000 });
      }
    },
  },

  // Driving bass and drums, for running.
  level: {
    tempo: 158,
    swing: 0,
    chords: [
      'A2 A3 C4 E4', 'F2 A3 C4 F4', 'C3 G3 C4 E4', 'G2 G3 B3 D4',
      'A2 A3 C4 E4', 'F2 A3 C4 F4', 'G2 G3 B3 D4', 'E2 G#3 B3 E4',
      'F2 A3 C4 F4', 'G2 B3 D4 G4', 'E2 G3 B3 E4', 'A2 A3 C4 E4',
      'F2 A3 C4 F4', 'G2 B3 D4 G4', 'A2 A3 C4 E4', 'E2 G#3 B3 D4',
    ],
    tune: [
      'A4 . A4 C5 E5 - D5 C5', 'D5 - C5 A4 F4 - A4 C5', 'E5 . E5 G5 E5 - D5 C5', 'D5 - - B4 G4 - A4 B4',
      'C5 . C5 E5 A5 - G5 E5', 'F5 - E5 C5 A4 - C5 F5', 'G5 - F5 D5 B4 - D5 G5', 'E5 - - - G#4 B4 D5 E5',
      'A5 - - F5 C5 - F5 A5', 'B5 - - G5 D5 - G5 B5', 'G5 . G5 . E5 G5 B5 G5', 'A5 - - - E5 - C5 -',
      'F5 . F5 . A5 F5 C5 F5', 'G5 . G5 . B5 G5 D5 G5', 'A5 - E5 - C5 - E5 -', 'B4 - E5 - G#5 - B5 -',
    ],
    band: ({ ctx, out, chord, notes, when, eighth }) => {
      const [root, ...upper] = chord;
      for (let i = 0; i < 8; i++) {
        const from = i % 2 ? root * 2 : root;
        tone(ctx, out, { at: when(i), length: eighth * 0.9, gain: 0.2, from, type: 'triangle' });
        tone(ctx, out, { at: when(i), length: eighth * 0.6, gain: 0.035, from, type: 'sawtooth' });
      }
      for (let i = 0; i < 16; i++) {
        tone(ctx, out, { at: when(i / 2), length: eighth * 0.45, gain: 0.022, from: upper[i % 3] * 2, type: 'square' });
      }
      for (const { pitch, at, length } of notes) {
        // Two voices very slightly apart sound fuller than one.
        for (const from of [pitch, pitch * 1.006]) {
          tone(ctx, out, { at, length: length * 0.95, gain: 0.045, from, type: 'square', attack: 0.008, hold: true });
        }
      }
      for (const at of [0, 3, 4]) tone(ctx, out, { at: when(at), length: 0.17, gain: 0.42, from: 170, to: 45 });
      for (const at of [2, 6]) {
        noise(ctx, out, { at: when(at), length: 0.15, gain: 0.17, filter: 'highpass', from: 1500 });
        tone(ctx, out, { at: when(at), length: 0.1, gain: 0.14, from: 240, to: 150, type: 'triangle' });
      }
      for (let i = 0; i < 8; i++) {
        noise(ctx, out, { at: when(i), length: i % 2 ? 0.09 : 0.04, gain: 0.045, filter: 'highpass', from: 8000 });
      }
    },
  },

  // Creeping and tense, for the volcano. The bass slides down by semitones in the
  // second half, and the tune keeps leaning on notes that clash with it.
  volcano: {
    tempo: 126,
    swing: 0,
    chords: [
      'E2 E3 G3 B3', 'E2 E3 G3 A#3', 'F2 F3 A3 B3', 'E2 E3 G3 A#3',
      'E2 E3 G3 B3', 'D#2 F#3 A3 C4', 'F2 F3 A3 B3', 'B1 D#3 A3 C4',
      'E2 G3 B3 D#4', 'D#2 F#3 A3 C4', 'D2 F3 G#3 B3', 'C#2 E3 G3 A#3',
      'C2 E3 F#3 A#3', 'F2 F3 A3 B3', 'A#1 E3 G3 C#4', 'B1 D#3 A3 C4',
    ],
    tune: [
      'E4 - F4 E4 - - B3 -', 'E4 - F4 E4 - - A#3 -', 'F4 - - E4 B3 - - -', '. . A#3 B3 A#3 - - -',
      'E4 - F4 E4 - - G4 -', 'F#4 - - - C5 - B4 A4', 'B4 - - A4 F4 - - -', 'D#4 - - - . . C5 -',
      'B4 - - - D#5 - B4 -', 'C5 - - A4 F#4 - - -', 'B4 - - G#4 F4 - - -', 'A#4 - - G4 E4 - - -',
      'F#4 - E4 - A#4 - - -', 'B4 - C5 B4 F4 - - -', 'C#5 - - - G4 - A#4 -', 'A4 - C5 - D#5 - - -',
    ],
    band: ({ ctx, out, chord, notes, when, eighth }) => {
      const [root, ...upper] = chord;
      const bar = eighth * 8;
      // Two low notes slightly apart, which throb against each other.
      for (const from of [root * 2, root * 2.03]) {
        tone(ctx, out, { at: when(0), length: bar, gain: 0.035, from, type: 'sawtooth', attack: 0.15, hold: true });
      }
      // A stalking bass that stops short.
      for (const at of [0, 1, 3, 4, 6]) {
        tone(ctx, out, { at: when(at), length: eighth * 0.8, gain: 0.22, from: root * 2, type: 'triangle' });
        tone(ctx, out, { at: when(at), length: eighth * 0.5, gain: 0.05, from: root * 2, type: 'square' });
      }
      // Shivering strings.
      for (let i = 0; i < 16; i++) {
        const gain = 0.008 + 0.012 * (i / 16);
        tone(ctx, out, { at: when(i / 2), length: eighth * 0.4, gain, from: upper[i % 3] * 4, type: 'sawtooth', attack: 0.02 });
      }
      // A ghostly, wavering tune.
      for (const { pitch, at, length } of notes) {
        const voice = tone(ctx, out, { at, length: length + 0.12, gain: 0.13, from: pitch, attack: 0.05, hold: true });
        const reed = tone(ctx, out, { at, length: length + 0.05, gain: 0.05, from: pitch, type: 'triangle', attack: 0.04, hold: true });
        const waver = ctx.createOscillator();
        const depth = ctx.createGain();
        waver.frequency.value = 5.5;
        depth.gain.value = pitch * 0.014;
        waver.connect(depth);
        depth.connect(voice.frequency);
        depth.connect(reed.frequency);
        waver.start(at);
        waver.stop(at + length + 0.12);
      }
      // A heartbeat, then a clank from somewhere deep in the rock.
      for (const [at, gain] of [[0, 0.5], [1, 0.32], [4, 0.5], [5, 0.32]]) {
        tone(ctx, out, { at: when(at), length: 0.22, gain, from: 120, to: 42 });
      }
      for (const [ratio, gain] of [[1, 0.05], [2.76, 0.03], [5.4, 0.015]]) {
        tone(ctx, out, { at: when(6), length: 0.5, gain, from: 311 * ratio, attack: 0.002 });
      }
      noise(ctx, out, { at: when(6), length: 0.25, gain: 0.09, filter: 'bandpass', from: 900, q: 1.5 });
      for (const at of [2, 3, 7]) noise(ctx, out, { at: when(at), length: 0.05, gain: 0.03, filter: 'highpass', from: 6000 });
    },
  },
};

/** The pitch in Hz of a note such as `A4` or `G#3`. */
export function pitchOf(name: string): number {
  const match = /^([A-G])(#?)(\d)$/.exec(name);
  if (!match) throw new Error(`Not a note: ${name}`);
  const step = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[match[1]]! + (match[2] ? 1 : 0);
  return 440 * 2 ** ((step - 9) / 12 + Number(match[3]) - 4);
}

/** Turns a bar of the tune into notes, timed in eighths from the start of the bar. */
export function readBar(bar: string): { pitch: number; start: number; steps: number }[] {
  const notes: { pitch: number; start: number; steps: number }[] = [];
  bar.split(' ').forEach((token, start) => {
    if (token === '-') notes[notes.length - 1].steps++;
    else if (token !== '.') notes.push({ pitch: pitchOf(token), start, steps: 1 });
  });
  return notes;
}

/**
 * Renders a song to a buffer that repeats without a seam: notes still ringing at
 * the end carry on over the beginning. Bars are rendered one by one and mixed,
 * because a whole song's worth of notes in one go takes several times as long.
 */
export async function render(song: Song): Promise<AudioBuffer> {
  const rate = 32000;
  const eighth = 30 / song.tempo;
  const barSamples = Math.round(8 * eighth * rate);
  const loop = new AudioBuffer({ length: barSamples * song.chords.length, sampleRate: rate });
  const mix = loop.getChannelData(0);
  for (const [bar, chord] of song.chords.entries()) {
    // A second bar's length leaves room for the last notes to die away.
    const ctx = new OfflineAudioContext(1, barSamples * 2, rate);
    const when = (n: number) => (n + (n % 2 === 1 ? song.swing : 0)) * eighth;
    song.band({
      ctx, out: ctx.destination, when, eighth,
      chord: chord.split(' ').map(pitchOf),
      notes: readBar(song.tune[bar]).map(({ pitch, start, steps }) => ({
        pitch, at: when(start), length: when(start + steps) - when(start),
      })),
    });
    const sound = (await ctx.startRendering()).getChannelData(0);
    for (let i = 0; i < sound.length; i++) mix[(bar * barSamples + i) % mix.length] += sound[i];
  }
  return loop;
}
