/** Steering by pointing. No Phaser or browser code, so the tests can use it. */
import type { Input } from '../sim/world.ts';
import { VIEW_W } from '../view.ts';

/** Tumble coasts when the pointer is this close to where he would stand. */
const CLOSE = 60;

/**
 * Where across the view the player would stand if the camera didn't look ahead:
 * the middle, or nearer the edge at either end of a level. Steering from where he
 * is drawn would turn him back whenever he slowed and the camera caught up.
 */
export function restingX(playerX: number, levelWidth: number): number {
  const scrollX = Math.min(Math.max(playerX - VIEW_W / 2, 0), levelWidth - VIEW_W);
  return playerX - scrollX;
}

/** Which way to run for a pointer at `pointerX` across the view. */
export function steer(pointerX: number, restingX: number): Input['move'] {
  if (pointerX > restingX + CLOSE) return 1;
  if (pointerX < restingX - CLOSE) return -1;
  return 0;
}
