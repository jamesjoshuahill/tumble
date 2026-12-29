import * as Phaser from 'phaser';
import { SPRITE_SCALE, createBackdrop, createSprites } from '../art.ts';
import { currentDevice, refreshSound, showScreen } from '../page.ts';
import { isUnlocked } from '../progress.ts';
import { LEVELS } from '../sim/level.ts';
import { soundFor, type Sound } from '../sound.ts';
import { FONT, VIEW_H, VIEW_W } from '../view.ts';

const CARD = { w: 390, h: 190, y: 560, gap: 24 };
const PICTURES = { kettlers: 'kettler0', dunes: 'monster0', volcano: 'crab0' };

/** The title, and the choice of level. */
export class TitleScene extends Phaser.Scene {
  private selected = 0;
  /** The card a click or tap began on. */
  private pressed: number | null = null;
  private outlines: Phaser.GameObjects.Graphics[] = [];
  private hint!: Phaser.GameObjects.Text;
  private audio!: Sound;
  private soundHint!: Phaser.GameObjects.Text;

  constructor() {
    super('title');
  }

  init(data: { index?: number }): void {
    // Coming in fresh, offer the furthest level reached.
    const reached = LEVELS.filter((_, i) => isUnlocked(i)).length - 1;
    this.selected = data.index ?? reached;
    this.pressed = null;
  }

  create(): void {
    createSprites(this);
    createBackdrop(this, 'kettlers');
    this.add.image(0, 0, 'kettlers-sky').setOrigin(0).setDisplaySize(VIEW_W, VIEW_H);
    this.add.tileSprite(0, 250, VIEW_W, 420, 'kettlers-far').setOrigin(0);
    this.add.tileSprite(0, 370, VIEW_W, 360, 'kettlers-near').setOrigin(0);

    this.text(VIEW_W / 2, 110, "Tumble's Adventures", 92);
    const hero = this.add.image(VIEW_W / 2, 290, 'hero-idle').setScale(SPRITE_SCALE * 2.6);
    this.tweens.add({ targets: hero, y: 280, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    const left = VIEW_W / 2 - ((LEVELS.length - 1) * (CARD.w + CARD.gap)) / 2;
    this.outlines = LEVELS.map((_, i) => this.card(i, left + i * (CARD.w + CARD.gap)));
    this.hint = this.text(VIEW_W / 2, 688, '', 24);
    this.select(this.selected);
    this.audio = soundFor(this);
    this.audio.music('title');
    this.soundHint = this.text(24, 30, '', 20).setOrigin(0, 0.5);
    showScreen({ audio: this.audio });

    this.input.keyboard?.on('keydown', (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (event.code === 'ArrowLeft' || event.code === 'KeyA') this.select(this.selected - 1);
      if (event.code === 'ArrowRight' || event.code === 'KeyD') this.select(this.selected + 1);
      if (event.code === 'KeyM') this.audio.toggleMute();
      if (event.code === 'Enter' || event.code === 'Space') this.play();
    });
    this.cameras.main.fadeIn(250, 42, 27, 69);
  }

  update(): void {
    refreshSound();
    const touch = currentDevice() === 'touch';
    this.soundHint
      .setText(touch ? 'Tap anywhere for sound' : 'Click or press any key for sound')
      .setVisible(this.audio.waiting);
    this.hint.setText(!isUnlocked(this.selected)
      ? 'This level is locked'
      : touch ? 'Tap a level to play' : 'Click a level to play');
  }

  private card(index: number, x: number): Phaser.GameObjects.Graphics {
    const level = LEVELS[index];
    const open = isUnlocked(index);
    const { w, h, y } = CARD;
    this.add.graphics()
      .fillStyle(0x3a1a2e, open ? 0.82 : 0.9)
      .fillRoundedRect(x - w / 2, y - h / 2, w, h, 24);
    const outline = this.add.graphics()
      .lineStyle(6, 0xffc53d)
      .strokeRoundedRect(x - w / 2, y - h / 2, w, h, 24);

    const picture = this.add.image(x, y - 44, PICTURES[level.id]).setScale(SPRITE_SCALE * 1.1);
    if (!open) picture.setTint(0x140a18).setAlpha(0.8);
    this.text(x, y + 28, level.name, 28).setAlpha(open ? 1 : 0.6);
    this.text(x, y + 66, open ? `Level ${index + 1}` : `Finish ${LEVELS[index - 1].name} to unlock`, 17)
      .setAlpha(open ? 0.85 : 0.75);

    this.add.zone(x, y, w, h).setInteractive({ useHandCursor: open })
      .on('pointerover', () => this.select(index))
      .on('pointerdown', () => {
        this.select(index);
        this.pressed = index;
      })
      // On letting go, so that the press doesn't carry into the level as a jump.
      .on('pointerup', () => {
        if (this.pressed === index) this.play();
      });
    return outline;
  }

  private select(index: number): void {
    if (index < 0 || index >= LEVELS.length) return;
    this.selected = index;
    this.outlines.forEach((outline, i) => outline.setVisible(i === index));
  }

  private play(): void {
    if (isUnlocked(this.selected)) this.scene.start('level', { index: this.selected });
  }

  private text(x: number, y: number, text: string, size: number): Phaser.GameObjects.Text {
    return this.add
      .text(x, y, text, { fontFamily: FONT, fontSize: size, fontStyle: 'bold', color: '#fff6df' })
      .setStroke('#3a1a2e', Math.max(5, size / 6))
      .setOrigin(0.5);
  }
}
