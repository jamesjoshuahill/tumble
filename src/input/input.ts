/** The mouse and touch controls. Phaser reads the keyboard, in the scenes. */
import type { Input } from '../sim/world.ts';
import { VIEW_W } from '../view.ts';
import { steer } from './steer.ts';

/** A resting mouse steers again once it has moved this far, in CSS pixels. */
const WAKE_DISTANCE = 10;

interface Point {
  x: number;
  y: number;
}

const stage = document.querySelector<HTMLElement>('#stage')!;
const pad = document.querySelector<HTMLElement>('#pad')!;
const jumpPad = document.querySelector<HTMLElement>('#jump')!;

/** Where the mouse is in the window, or null when it is outside or over a button. */
let mouse: Point | null = null;
/** Where the mouse was left, while it isn't steering. */
let restingAt: Point | null = null;
let mouseDown = false;
let mouseJump = false;

/** The fingers on the touch controls. */
let padPointer: number | null = null;
let padDirection: Input['move'] = 0;
let jumpPointer: number | null = null;

/** A press of jump that the simulation hasn't seen yet. It may already be over. */
let jumpWaiting = false;

/** What the mouse and touch ask for now. `standingAt` is from `restingX`. */
export function readPointers(standingAt: number): Input {
  let move = padDirection;
  if (move === 0 && mouse && !restingAt) {
    const { left, width } = stage.getBoundingClientRect();
    move = steer(((mouse.x - left) * VIEW_W) / width, standingAt);
  }
  return { move, jump: mouseJump || jumpPointer !== null || jumpWaiting };
}

/** Call once a simulation step has had the input, so that a quick press counts once. */
export function jumpSeen(): void {
  jumpWaiting = false;
}

/**
 * Stops the mouse steering until it moves. Otherwise a still one would fight the
 * keyboard, or set Tumble off as soon as a level starts.
 */
export function restMouse(): void {
  // Over a button or outside, the next place it is seen counts.
  restingAt = mouse ?? { x: NaN, y: NaN };
}

/** Lets go of everything, and leaves the mouse resting where it is. */
export function releaseAll(): void {
  mouseJump = false;
  releasePad();
  releaseJump();
  jumpWaiting = false;
  restMouse();
}

function followMouse(event: PointerEvent): void {
  if (event.pointerType !== 'mouse') return;
  const { clientX: x, clientY: y, target } = event;
  const overButton = target instanceof Element && target.closest('button') !== null;
  const inside = x >= 0 && y >= 0 && x < window.innerWidth && y < window.innerHeight;
  mouse = inside && !overButton ? { x, y } : null;

  if (mouse && restingAt) {
    if (Number.isNaN(restingAt.x)) restingAt = mouse;
    else if (Math.hypot(x - restingAt.x, y - restingAt.y) > WAKE_DISTANCE) restingAt = null;
  }

  // A second mouse button going down or up arrives as a move, so look at which are down.
  const down = (event.buttons & 1) === 1;
  if (down && !mouseDown && mouse) mouseJump = jumpWaiting = true;
  if (!down) mouseJump = false;
  mouseDown = down;
}

function slidePad(event: PointerEvent): void {
  if (event.pointerId !== padPointer) return;
  const { left, width } = pad.getBoundingClientRect();
  padDirection = event.clientX < left + width / 2 ? -1 : 1;
  pad.dataset.direction = padDirection === -1 ? 'left' : 'right';
}

function releasePad(): void {
  padPointer = null;
  padDirection = 0;
  delete pad.dataset.direction;
}

function releaseJump(): void {
  jumpPointer = null;
  delete jumpPad.dataset.held;
}

for (const type of ['pointerdown', 'pointermove', 'pointerup'] as const) {
  window.addEventListener(type, followMouse);
}
document.documentElement.addEventListener('pointerleave', (event) => {
  if (event.pointerType === 'mouse') mouse = null;
});

pad.addEventListener('pointerdown', (event) => {
  // The newest finger wins.
  padPointer = event.pointerId;
  pad.setPointerCapture(event.pointerId);
  slidePad(event);
});
pad.addEventListener('pointermove', slidePad);

jumpPad.addEventListener('pointerdown', (event) => {
  jumpPointer = event.pointerId;
  jumpPad.setPointerCapture(event.pointerId);
  jumpPad.dataset.held = '';
  jumpWaiting = true;
});

for (const type of ['pointerup', 'pointercancel'] as const) {
  window.addEventListener(type, (event) => {
    if (event.pointerId === padPointer) releasePad();
    if (event.pointerId === jumpPointer) releaseJump();
  });
}
window.addEventListener('blur', releaseAll);

for (const control of [pad, jumpPad]) {
  // Keeps iOS from starting a text selection or its magnifier under a held thumb.
  control.addEventListener('touchstart', (event) => event.preventDefault(), { passive: false });
}
