/** The buttons and panels on top of the picture. Each scene says what they do. */
import type { Sound } from './sound.ts';

/** What the wording and buttons on screen are for. */
export type Device = 'mouse' | 'touch';

export interface Screen {
  audio: Sound;
  /** Called after the loudspeaker is used. */
  soundSwitched?: () => void;
  /** These buttons only show if there is something for them to do. */
  restart?: () => void;
  title?: () => void;
}

export interface Results {
  /** One for each line of the count. */
  counts: string[];
  news: string;
  /** Left out after the last level. */
  next?: () => void;
  again: () => void;
  choose: () => void;
}

/** The finish panel ignores clicks this soon, in milliseconds, so a last jump can't hit a button. */
const FINISH_PAUSE = 500;

const element = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const keyboardButton = element('#keyboard');
const soundButton = element('#sound');

let device: Device = window.matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse';
let screen: Screen | null = null;
let results: Results | null = null;
let finishedAt = 0;
let showKeys = false;
/** Whether sound was still waiting to start when the latest press began. */
let wasWaiting = false;

/** Whichever of mouse and touch was used last. */
export function currentDevice(): Device {
  return device;
}

export function showScreen(next: Screen): void {
  screen = next;
  results = null;
  refresh();
}

export function showFinish(finish: Results): void {
  results = finish;
  finishedAt = performance.now();
  element('#counts').replaceChildren(...finish.counts.map((count) => {
    const line = document.createElement('span');
    line.textContent = count;
    return line;
  }));
  element('#news').textContent = finish.news;
  refresh();
}

/** Keeps the loudspeaker right, however sound was changed. Call on every frame. */
export function refreshSound(): void {
  const on = String(screen !== null && !screen.audio.waiting && !screen.audio.muted);
  if (soundButton.getAttribute('aria-pressed') !== on) soundButton.setAttribute('aria-pressed', on);
}

/** Shows the buttons and panels that go with the screen and the device. */
function refresh(): void {
  const touch = device === 'touch';
  document.body.dataset.device = device;
  element('#restart').hidden = !screen?.restart;
  element('#home').hidden = !screen?.title;
  keyboardButton.hidden = touch;
  keyboardButton.setAttribute('aria-expanded', String(showKeys));
  element('#keys').hidden = touch || !showKeys;
  element('#finished').hidden = !results;
  element('#next').hidden = !results?.next;
  // Only a level has a restart, and only a level is played.
  element('#touch').hidden = !touch || !screen?.restart || results !== null;
  refreshSound();
}

function onClick(selector: string, action: () => void): void {
  element(selector).addEventListener('click', action);
}

onClick('#keyboard', () => {
  showKeys = !showKeys;
  refresh();
});
onClick('#sound', () => {
  if (!screen) return;
  // The press itself starts sound, so it shouldn't mute it too.
  if (wasWaiting) screen.audio.turnOn();
  else screen.audio.toggleMute();
  screen.soundSwitched?.();
});
onClick('#restart', () => screen?.restart?.());
onClick('#home', () => screen?.title?.());

function onFinishClick(selector: string, action: (from: Results) => void): void {
  onClick(selector, () => {
    if (results && performance.now() - finishedAt > FINISH_PAUSE) action(results);
  });
}

onFinishClick('#next', ({ next }) => next?.());
onFinishClick('#again', ({ again }) => again());
onFinishClick('#choose', ({ choose }) => choose());

function noticeDevice(event: PointerEvent): void {
  const used = event.pointerType === 'mouse' ? 'mouse' : 'touch';
  if (used === device) return;
  device = used;
  refresh();
}

window.addEventListener('pointerdown', noticeDevice);
window.addEventListener('pointermove', noticeDevice);

// Heard on the way down, before Phaser starts the sound.
for (const type of ['pointerdown', 'keydown'] as const) {
  window.addEventListener(type, () => { wasWaiting = screen?.audio.waiting ?? false; }, true);
}

// A clicked button doesn't take the focus, and clicking anything takes it from one
// reached with Tab, so that Space goes back to being jump.
window.addEventListener('mousedown', (event) => {
  if (event.target instanceof Element && event.target.closest('button')) event.preventDefault();
  if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
}, true);

// Space and Enter press a button reached with Tab, and nothing else. Phaser listens
// for keys on the window, so stop them at the body, where its sound unlock hears them.
const kept = new Set<string>();
document.body.addEventListener('keydown', (event) => {
  if (!(event.target instanceof HTMLButtonElement)) return;
  if (!['Space', 'Enter', 'NumpadEnter'].includes(event.code)) return;
  kept.add(event.code);
  event.stopPropagation();
});
document.body.addEventListener('keyup', (event) => {
  // One that the game saw go down must also be seen to come up.
  if (kept.delete(event.code)) event.stopPropagation();
});

window.addEventListener('contextmenu', (event) => {
  if (device === 'touch') event.preventDefault();
});

refresh();
