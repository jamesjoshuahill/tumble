import * as Phaser from 'phaser';
import { CHUNK_W, RUN_FRAMES, SPRITE_SCALE, createBackdrop, createSprites, createTerrain } from '../art.ts';
import { isUnlocked, unlock } from '../progress.ts';
import { LEVELS, groundY, type LevelInfo } from '../sim/level.ts';
import { DT, World, type GameEvent, type Input } from '../sim/world.ts';
import { soundFor, type Sound } from '../sound.ts';
import { FONT, VIEW_H, VIEW_W } from '../view.ts';

const DEPTH = { buried: 5, ground: 10, items: 20, hero: 30, front: 40, effects: 45, hud: 100 };

type Keys = Record<'LEFT' | 'RIGHT' | 'UP' | 'A' | 'D' | 'W' | 'SPACE' | 'R' | 'ENTER' | 'ESC', Phaser.Input.Keyboard.Key>;

/** Draws the simulation and feeds it input. No game rules live here. */
export class LevelScene extends Phaser.Scene {
  world!: World;
  private index = 0;
  private info!: LevelInfo;
  private keys!: Keys;
  private hero!: Phaser.GameObjects.Image;
  private ringSprites: Phaser.GameObjects.Image[] = [];
  private enemySprites: Phaser.GameObjects.Image[] = [];
  private mounds: Phaser.GameObjects.Image[] = [];
  private lanterns: Phaser.GameObjects.Image[] = [];
  private notice: Phaser.GameObjects.Text | null = null;
  private far!: Phaser.GameObjects.TileSprite;
  private near!: Phaser.GameObjects.TileSprite;
  private hud!: Phaser.GameObjects.Text;
  private audio!: Sound;
  private spareTime = 0;
  private intro: Phaser.GameObjects.Text[] = [];
  private greeting!: Phaser.GameObjects.Container;
  private lookAhead = 0;
  private runPhase = 0;
  private last = { x: 0, y: 0 };

  constructor() {
    super('level');
  }

  init(data: { index?: number }): void {
    const index = data.index ?? 0;
    this.index = isUnlocked(index) ? index : 0;
    this.info = LEVELS[this.index];
  }

  create(): void {
    this.world = new World(this.info.create());
    this.notice = null;
    this.spareTime = this.lookAhead = this.runPhase = 0;
    const { level, player } = this.world;
    const { id } = this.info;
    createSprites(this);
    createBackdrop(this, id);
    const tops = createTerrain(this, id, level);

    this.add.image(0, 0, `${id}-sky`).setOrigin(0).setDisplaySize(VIEW_W, VIEW_H).setScrollFactor(0);
    if (id === 'dunes') this.add.image(980, 250, 'sun').setScale(SPRITE_SCALE).setScrollFactor(0);
    this.far = this.add.tileSprite(0, VIEW_H - 420, VIEW_W, 420, `${id}-far`).setOrigin(0).setScrollFactor(0);
    this.near = this.add.tileSprite(0, VIEW_H - 360, VIEW_W, 360, `${id}-near`).setOrigin(0).setScrollFactor(0);

    tops.forEach((top, i) => {
      this.add.image(i * CHUNK_W, top, `${id}-ground${i}`).setOrigin(0).setDepth(DEPTH.ground);
    });
    level.tracks.flatMap((t) => t.loops).forEach((loop, i) => {
      // You go in, in front of the left side, and come out behind the right.
      const x = loop.cx + loop.shift / 2;
      this.add.image(x, loop.cy, `${id}-loop${i}-out`).setDepth(DEPTH.ground + 1);
      this.add.image(x, loop.cy, `${id}-loop${i}-in`).setDepth(DEPTH.front);
    });
    const gateY = groundY(level.tracks, level.finishX)! - 150;
    this.add.image(level.finishX, gateY, 'gate-back').setScale(SPRITE_SCALE).setDepth(DEPTH.items);
    this.add.image(level.finishX, gateY, 'gate-front').setScale(SPRITE_SCALE).setDepth(DEPTH.front);

    this.lanterns = level.checkpoints.slice(1).map((x) =>
      this.add.image(x, groundY(level.tracks, x)! - 50, 'checkpoint-off').setScale(SPRITE_SCALE).setDepth(DEPTH.items));

    this.ringSprites = level.rings.map((r) =>
      this.add.image(r.x, r.y, 'ring').setScale(SPRITE_SCALE).setDepth(DEPTH.items));
    this.enemySprites = level.enemies.map((e) =>
      // Sand monsters go behind the ground, so that it hides the buried part.
      this.add.image(e.x, e.y, 'kettler0').setScale(SPRITE_SCALE)
        .setDepth(e.kind === 'sandMonster' ? DEPTH.buried : DEPTH.items));
    this.mounds = level.enemies.map((e) =>
      this.add.image(e.x, e.ground, 'mound').setScale(SPRITE_SCALE).setDepth(DEPTH.items).setVisible(false));
    this.hero = this.add.image(player.x, player.y, 'hero-idle').setScale(SPRITE_SCALE).setDepth(DEPTH.hero);
    this.last = { x: player.x, y: player.y };

    this.hud = this.label(28, 20, '', 28).setAlign('left').setLineSpacing(4);
    this.showIntro();

    this.audio = soundFor(this);
    this.audio.music('level');
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.hushEnemies());

    const keyboard = this.input.keyboard;
    if (!keyboard) throw new Error('This game needs a keyboard');
    this.keys = keyboard.addKeys('LEFT,RIGHT,UP,A,D,W,SPACE,R,ENTER,ESC') as Keys;
    keyboard.on('keydown-M', (event: KeyboardEvent) => {
      if (event.repeat) return;
      this.audio.toggleMute();
      this.say(this.audio.muted ? 'Sound off' : 'Sound on');
    });
    // Otherwise a key held while switching windows would stay down.
    const release = () => keyboard.resetKeys();
    this.game.events.on(Phaser.Core.Events.BLUR, release);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      this.game.events.off(Phaser.Core.Events.BLUR, release));

    const camera = this.cameras.main;
    camera.setBounds(0, 0, level.width, level.bottom - 100);
    camera.centerOn(player.x, player.y - 60);
    camera.fadeIn(250, 42, 27, 69);
  }

  update(_time: number, delta: number): void {
    const { keys, world } = this;
    const { JustDown } = Phaser.Input.Keyboard;
    if (JustDown(keys.ESC)) {
      this.scene.start('title', { index: this.index });
      return;
    }
    if (JustDown(keys.R)) {
      this.scene.restart({ index: this.index });
      return;
    }
    if (JustDown(keys.ENTER) && world.finished) {
      if (this.index + 1 < LEVELS.length) this.scene.restart({ index: this.index + 1 });
      else this.scene.start('title', { index: this.index });
      return;
    }

    const left = keys.LEFT.isDown || keys.A.isDown;
    const right = keys.RIGHT.isDown || keys.D.isDown;
    const input: Input = {
      move: left === right ? 0 : left ? -1 : 1,
      jump: keys.SPACE.isDown || keys.UP.isDown || keys.W.isDown,
    };

    // Fixed steps, then draw part-way between the last two.
    const dt = Math.min(delta / 1000, 0.1);
    this.spareTime += dt;
    while (this.spareTime >= DT) {
      this.last = { x: world.player.x, y: world.player.y };
      for (const event of world.step(input)) this.react(event);
      this.spareTime -= DT;
    }
    this.audio.voice('kettler', world.hear('kettler'));
    this.audio.voice('sandMonster', world.hear('sandMonster'));
    this.draw(dt, this.spareTime / DT);
  }

  private draw(dt: number, blend: number): void {
    const { world, hero } = this;
    const p = world.player;
    const x = Phaser.Math.Linear(this.last.x, p.x, blend);
    const y = Phaser.Math.Linear(this.last.y, p.y, blend);

    hero.setPosition(x, y).setFlipX(p.facing < 0);
    this.greeting.setPosition(x + 60, y - 92);
    hero.setAlpha(p.invulnerable > 0 && Math.floor(p.invulnerable * 12) % 2 ? 0.35 : 1);
    if (p.ball) {
      hero.setTexture('hero-ball');
      hero.rotation += p.facing * (10 + Math.abs(p.vx) * 0.02) * dt;
    } else {
      const speed = p.track ? Math.abs(p.speed) : 200;
      this.runPhase = (this.runPhase + (speed * dt) / 110) % 1;
      hero.setTexture(speed < 12 ? 'hero-idle' : `hero-run${Math.floor(this.runPhase * RUN_FRAMES)}`);
      const wanted = p.hurt ? -p.facing * 0.6 : p.angle;
      hero.rotation = Phaser.Math.Angle.RotateTo(hero.rotation, wanted, 14 * dt);
    }

    const now = this.time.now / 1000;
    world.level.rings.forEach((ring, i) => {
      this.ringSprites[i].setVisible(!ring.taken).setScale(SPRITE_SCALE * Math.cos(now * 3 + ring.x * 0.004), SPRITE_SCALE);
    });
    world.level.enemies.forEach((e, i) => {
      this.enemySprites[i]
        .setVisible(e.alive)
        .setPosition(e.x, e.y)
        .setFlipX(e.dir > 0)
        .setTexture(`${e.kind === 'sandMonster' ? 'monster' : 'kettler'}${Math.floor(now * 5) % 2}`);
      // The mound shudders harder just before the monster bursts out.
      const shudder = e.clock > 1 ? 3 : 1;
      this.mounds[i]
        .setVisible(e.alive && e.kind === 'sandMonster' && e.up < 0.5)
        .setPosition(e.x + Math.sin(now * 45) * shudder, e.ground + 2)
        .setScale(SPRITE_SCALE, SPRITE_SCALE * (1 + Math.sin(now * 30) * 0.06 * shudder));
    });

    this.moveCamera(x, y, dt);

    const m = Math.floor(world.time / 60);
    const s = (world.time % 60).toFixed(1).padStart(4, '0');
    this.hud.setText(`Rings  ${world.rings}\n${this.info.enemies}  ${world.defeated} / ${world.level.enemies.length}\nTime  ${m}:${s}`);
  }

  private moveCamera(x: number, y: number, dt: number): void {
    const camera = this.cameras.main;
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);
    // Look further ahead the faster the player goes, but hold still in loops.
    const p = this.world.player;
    const looping = p.track?.loopAt(p.s) !== undefined;
    if (!looping) {
      const wanted = Phaser.Math.Clamp(p.vx * 0.4, -260, 260);
      this.lookAhead += (wanted - this.lookAhead) * ease(2.5);
    }
    const targetX = x + this.lookAhead - VIEW_W / 2;
    const targetY = y - 60 - VIEW_H / 2;
    camera.scrollX += (targetX - camera.scrollX) * ease(12);
    camera.scrollY += (targetY - camera.scrollY) * ease(p.track ? 9 : 5);
    // Clamp here too, so easing doesn't build up a lag outside the bounds.
    const { width, bottom } = this.world.level;
    camera.scrollX = Phaser.Math.Clamp(camera.scrollX, 0, width - VIEW_W);
    camera.scrollY = Phaser.Math.Clamp(camera.scrollY, 0, bottom - 100 - VIEW_H);

    this.far.tilePositionX = camera.scrollX * 0.12;
    this.near.tilePositionX = camera.scrollX * 0.35;
    this.far.y = VIEW_H - 420 - (camera.scrollY - 500) * 0.08;
    this.near.y = VIEW_H - 310 - (camera.scrollY - 500) * 0.18;
  }

  private react(event: GameEvent): void {
    const p = this.world.player;
    switch (event.type) {
      case 'ring': {
        const ring = this.world.level.rings[event.index];
        this.audio.play('ring');
        this.burst('spark', ring.x, ring.y, 5, 30);
        break;
      }
      case 'enemy': {
        const e = this.world.level.enemies[event.index];
        if (e.kind === 'sandMonster') {
          this.audio.play('smashSandMonster');
          this.explode(e.x, e.y);
        } else {
          this.audio.play('smashKettler');
          this.burst('puff', e.x, e.y, 9, 70);
          this.burst('spark', e.x, e.y, 6, 90);
        }
        break;
      }
      case 'emerge':
        this.audio.play('roar', this.world.hear(this.world.level.enemies[event.index]));
        break;
      case 'hurt':
        this.audio.play('hurt');
        this.burst('ring', p.x, p.y, Math.min(event.lost, 16), 150);
        this.cameras.main.shake(160, 0.006);
        break;
      case 'checkpoint': {
        this.audio.play('checkpoint');
        const lantern = this.lanterns[event.index - 1];
        lantern.setTexture('checkpoint-on');
        this.burst('spark', lantern.x + 12, lantern.y - 26, 8, 60);
        this.say('Checkpoint!');
        break;
      }
      case 'respawn':
        this.audio.play('respawn');
        this.say(this.world.checkpoint > 0 ? 'Back to the checkpoint!' : 'Back to the start!');
        this.last = { x: p.x, y: p.y };
        this.lookAhead = 0;
        this.cameras.main.centerOn(p.x, p.y - 60);
        this.cameras.main.fadeIn(350, 42, 27, 69);
        break;
      case 'finish':
        this.audio.music(null);
        this.audio.play('finish');
        this.showResults();
        break;
      case 'jump':
        this.audio.play('jump');
        break;
    }
  }

  private hushEnemies(): void {
    for (const kind of ['kettler', 'sandMonster'] as const) this.audio.voice(kind, { volume: 0, pan: 0 });
  }

  /** Blows a sand monster to bits. */
  private explode(x: number, y: number): void {
    const flash = this.add.image(x, y, 'flash').setScale(SPRITE_SCALE * 0.6).setDepth(DEPTH.effects + 1);
    this.tweens.add({
      targets: flash, scale: SPRITE_SCALE * 3.4, alpha: 0, duration: 260, ease: 'Cubic.easeOut',
      onComplete: () => flash.destroy(),
    });
    const throwOut = (texture: string, n: number, config: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig) => {
      const bits = this.add.particles(x, y, texture, { emitting: false, ...config }).setDepth(DEPTH.effects);
      bits.explode(n);
      this.time.delayedCall(2000, () => bits.destroy());
    };
    throwOut('sand-cloud', 18, {
      speed: { min: 40, max: 260 }, lifespan: { min: 500, max: 1000 },
      scale: { start: SPRITE_SCALE, end: SPRITE_SCALE * 3 }, alpha: { start: 0.9, end: 0 },
    });
    // Solid bits fly up and fall back down.
    const solid = {
      angle: { min: 200, max: 340 }, speed: { min: 260, max: 780 }, gravityY: 1300,
      lifespan: { min: 900, max: 1500 }, rotate: { start: 0, end: 720 }, alpha: { start: 1, end: 0, ease: 'Expo.easeIn' },
    };
    throwOut('sand-chunk', 26, { ...solid, scale: { min: SPRITE_SCALE * 0.4, max: SPRITE_SCALE * 1.5 } });
    throwOut('monster-tooth', 7, { ...solid, scale: SPRITE_SCALE });
    throwOut('monster-eye', 2, { ...solid, scale: SPRITE_SCALE * 1.3 });
    this.cameras.main.shake(260, 0.006);
  }

  /** Throws `n` images outwards and fades them. */
  private burst(texture: string, x: number, y: number, n: number, reach: number): void {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const d = reach * (0.6 + Math.random() * 0.6);
      const image = this.add.image(x, y, texture).setScale(SPRITE_SCALE).setDepth(DEPTH.effects);
      this.tweens.add({
        targets: image,
        x: x + Math.cos(a) * d,
        y: y + Math.sin(a) * d,
        alpha: 0,
        duration: 350 + reach * 3,
        ease: 'Cubic.easeOut',
        onComplete: () => image.destroy(),
      });
    }
  }

  /** A short message near the top of the screen. */
  private say(text: string): void {
    this.notice?.destroy();
    const notice = this.label(VIEW_W / 2, 150, text, 38).setOrigin(0.5);
    this.notice = notice;
    this.tweens.add({ targets: notice, alpha: 0, delay: 1300, duration: 400 });
  }

  private label(x: number, y: number, text: string, size: number): Phaser.GameObjects.Text {
    return this.add
      .text(x, y, text, { fontFamily: FONT, fontSize: size, fontStyle: 'bold', color: '#fff6df', align: 'center' })
      .setStroke('#3a1a2e', Math.max(5, size / 6))
      .setScrollFactor(0)
      .setDepth(DEPTH.hud);
  }

  private showIntro(): void {
    this.intro = [
      this.label(VIEW_W / 2, 190, this.info.name, 76).setOrigin(0.5),
      this.label(VIEW_W / 2, 262, 'Arrow keys or A / D to run,  Space to jump,  R to restart,  M to mute,  Esc for levels', 26).setOrigin(0.5),
    ];
    // Tumble says hello, in a speech bubble that follows along.
    const bubble = this.add.graphics();
    const words = this.add
      .text(0, 0, this.info.greeting, { fontFamily: FONT, fontSize: 27, fontStyle: 'bold', color: '#3a1a2e' })
      .setOrigin(0.5);
    const w = words.width + 36;
    bubble.fillStyle(0x3a1a2e).fillRoundedRect(-w / 2 - 4, -31, w + 8, 62, 22).fillTriangle(-62, 26, -26, 26, -54, 52);
    bubble.fillStyle(0xfff6df).fillRoundedRect(-w / 2, -27, w, 54, 18).fillTriangle(-56, 22, -33, 22, -51, 44);
    this.greeting = this.add.container(0, 0, [bubble, words]).setDepth(DEPTH.effects);
    this.tweens.add({ targets: [...this.intro, this.greeting], alpha: 0, delay: 4000, duration: 600 });
  }

  private showResults(): void {
    const { world } = this;
    const { rings, enemies } = world.level;
    const next = LEVELS[this.index + 1];
    if (next) unlock(this.index + 1);
    this.notice?.destroy();
    this.notice = null;
    for (const label of this.intro) label.setVisible(false);
    this.greeting.setVisible(false);
    const labels = [
      this.label(VIEW_W / 2, 90, 'Level clear!', 76).setOrigin(0.5),
      this.label(
        VIEW_W / 2,
        210,
        `Time  ${world.time.toFixed(1)} s\nRings  ${world.rings} / ${rings.length}\n${this.info.enemies}  ${world.defeated} / ${enemies.length}`,
        34,
      ).setOrigin(0.5).setLineSpacing(8),
      this.label(VIEW_W / 2, 318, next ? `${next.name} unlocked!  Press Enter to play it` : 'You finished every level!  Press Enter', 26).setOrigin(0.5),
    ];
    for (const label of labels) label.setAlpha(0);
    this.tweens.add({ targets: labels, alpha: 1, duration: 400, delay: 300 });
  }
}
