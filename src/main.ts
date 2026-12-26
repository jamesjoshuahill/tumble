import * as Phaser from 'phaser';
import { VIEW_H, VIEW_W } from './view.ts';
import { LevelScene } from './scenes/LevelScene.ts';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: VIEW_W,
  height: VIEW_H,
  backgroundColor: '#2a1b45',
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [LevelScene],
});

// Handy in the browser console, and for driving the game in dev.
if (import.meta.env.DEV) Object.assign(window, { game });
