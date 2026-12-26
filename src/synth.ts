/** The two building blocks all the sound is made from: a tone and a burst of noise. */

export interface Tone {
  at: number;
  length: number;
  gain: number;
  /** Pitch in Hz, sliding to `to` if given. */
  from: number;
  to?: number;
  type?: OscillatorType;
  /** Seconds to reach full volume. */
  attack?: number;
  /** Stays at full volume to the end, instead of dying away like a plucked note. */
  hold?: boolean;
}

export interface Noise {
  at: number;
  length: number;
  gain: number;
  filter: BiquadFilterType;
  /** Filter frequency in Hz, sliding to `to` if given. */
  from: number;
  to?: number;
  q?: number;
  attack?: number;
}

const SILENT = 0.0001;
const noises = new WeakMap<BaseAudioContext, AudioBuffer>();

/** Two seconds of white noise, made once for each context. */
export function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  let buffer = noises.get(ctx);
  if (!buffer) {
    buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    noises.set(ctx, buffer);
  }
  return buffer;
}

function envelope(ctx: BaseAudioContext, out: AudioNode, n: Tone | Noise, hold = false): GainNode {
  const { at, length, gain, attack = 0.005 } = n;
  const node = ctx.createGain();
  node.gain.setValueAtTime(SILENT, at);
  node.gain.exponentialRampToValueAtTime(gain, at + attack);
  if (hold) node.gain.setValueAtTime(gain, at + Math.max(attack, length - 0.05));
  node.gain.exponentialRampToValueAtTime(SILENT, at + length);
  node.connect(out);
  return node;
}

function slide(param: AudioParam, n: Tone | Noise): void {
  param.setValueAtTime(n.from, n.at);
  if (n.to) param.exponentialRampToValueAtTime(n.to, n.at + n.length);
}

export function tone(ctx: BaseAudioContext, out: AudioNode, n: Tone): OscillatorNode {
  const osc = ctx.createOscillator();
  osc.type = n.type ?? 'sine';
  slide(osc.frequency, n);
  osc.connect(envelope(ctx, out, n, n.hold));
  osc.start(n.at);
  osc.stop(n.at + n.length);
  return osc;
}

export function noise(ctx: BaseAudioContext, out: AudioNode, n: Noise): void {
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer(ctx);
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = n.filter;
  filter.Q.value = n.q ?? 0.7;
  slide(filter.frequency, n);
  source.connect(filter).connect(envelope(ctx, out, n));
  source.start(n.at);
  source.stop(n.at + n.length);
}
