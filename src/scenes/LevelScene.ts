import * as Phaser from 'phaser';
import {
  CHUNK_W, LAVA_FALLS, RUN_FRAMES, SPRITE_SCALE, caveRoof, createBackdrop, createCeiling, createSprites, createTerrain,
  lavaFallHeight,
} from '../art.ts';
import { jumpSeen, readPointers, releaseAll, restMouse } from '../input/input.ts';
import { restingX } from '../input/steer.ts';
import { currentDevice, refreshSound, showFinish, showScreen, type Device } from '../page.ts';
import { isUnlocked, unlock } from '../progress.ts';
import { LEVELS, groundY, type Enemy, type LevelInfo } from '../sim/level.ts';
import { DT, World, fireOf, swelling, type GameEvent, type Input } from '../sim/world.ts';
import { soundFor, type Sound } from '../sound.ts';
import { FONT, VIEW_H, VIEW_W } from '../view.ts';

const DEPTH = { lava: 3, hanging: 4, buried: 5, ground: 10, items: 20, hero: 30, front: 40, effects: 45, hud: 100 };

const SPRITES = {
  kettler: { body: 'kettler', mound: 'mound' },
  sandMonster: { body: 'monster', mound: 'mound' },
  lavaCrab: { body: 'crab', mound: 'mound' },
};

type Emitter = Phaser.GameObjects.Particles.ParticleEmitter;
type EmitterConfig = Phaser.Types.GameObjects.Particles.ParticleEmitterConfig;

type Keys = Record<'LEFT' | 'RIGHT' | 'UP' | 'A' | 'D' | 'W' | 'SPACE' | 'R' | 'ENTER' | 'ESC', Phaser.Input.Keyboard.Key>;

const HOW_TO_PLAY: Record<Device, string> = {
  mouse: 'Point left or right to run,  click to jump,  hold to jump higher',
  touch: 'Arrows to run,  button to jump,  hold to jump higher',
};

/** Bits that fly up and fall back down. */
const SOLID: EmitterConfig = {
  angle: { min: 200, max: 340 }, speed: { min: 260, max: 780 }, gravityY: 1300,
  lifespan: { min: 900, max: 1500 }, rotate: { start: 0, end: 720 }, alpha: { start: 1, end: 0, ease: 'Expo.easeIn' },
};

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
  private spikeSprites: Phaser.GameObjects.Image[] = [];
  private fireBars: { beam: Phaser.GameObjects.Image; flames: Phaser.GameObjects.Image[] }[] = [];
  private blobSprites: Phaser.GameObjects.Image[] = [];
  private falls: { sprite: Phaser.GameObjects.TileSprite; x: number; y: number }[] = [];
  private lakes: Phaser.GameObjects.TileSprite[] = [];
  private steam!: Emitter;
  private embers!: Emitter;
  /** Seconds until each Kettler's next puff. */
  private puffs: number[] = [];
  private far!: Phaser.GameObjects.TileSprite;
  private near!: Phaser.GameObjects.TileSprite;
  private hud!: Phaser.GameObjects.Text;
  private audio!: Sound;
  private spareTime = 0;
  private intro: Phaser.GameObjects.Text[] = [];
  private howToPlay!: Phaser.GameObjects.Text;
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

    // A little bigger than the view, so shaking the camera doesn't show its edge.
    this.add.image(-20, -20, `${id}-sky`).setOrigin(0).setDisplaySize(VIEW_W + 40, VIEW_H + 40).setScrollFactor(0);
    if (id === 'dunes') this.add.image(980, 250, 'sun').setScale(SPRITE_SCALE).setScrollFactor(0);
    this.far = this.add.tileSprite(0, VIEW_H - 420, VIEW_W, 420, `${id}-far`).setOrigin(0).setScrollFactor(0);
    this.addLavaFalls();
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
    this.addCave();
    const gateY = groundY(level.tracks, level.finishX)! - 150;
    this.add.image(level.finishX, gateY, 'gate-back').setScale(SPRITE_SCALE).setDepth(DEPTH.items);
    this.add.image(level.finishX, gateY, 'gate-front').setScale(SPRITE_SCALE).setDepth(DEPTH.front);

    this.lanterns = level.checkpoints.slice(1).map((x) =>
      this.add.image(x, groundY(level.tracks, x)! - 50, 'checkpoint-off').setScale(SPRITE_SCALE).setDepth(DEPTH.items));

    this.ringSprites = level.rings.map((r) =>
      this.add.image(r.x, r.y, 'ring').setScale(SPRITE_SCALE).setDepth(DEPTH.items));
    this.enemySprites = level.enemies.map((e) =>
      // Sand monsters go behind the ground, so that it hides the buried part.
      this.add.image(e.x, e.y, `${SPRITES[e.kind].body}0`).setScale(SPRITE_SCALE)
        .setDepth(e.kind === 'sandMonster' ? DEPTH.buried : DEPTH.items));
    this.mounds = level.enemies.map((e) =>
      this.add.image(e.x, e.ground, SPRITES[e.kind].mound).setScale(SPRITE_SCALE).setDepth(DEPTH.items).setVisible(false));
    this.steam = this.add.particles(0, 0, 'steam', {
      emitting: false, lifespan: { min: 600, max: 1000 }, speedY: { min: -90, max: -50 }, speedX: { min: -14, max: 14 },
      scale: { start: SPRITE_SCALE * 0.4, end: SPRITE_SCALE * 1.7 }, alpha: { start: 0.85, end: 0 },
    }).setDepth(DEPTH.items);
    this.puffs = level.enemies.map((_, i) => i * 0.13);
    this.embers = this.add.particles(0, 0, 'ember', {
      emitting: false, lifespan: { min: 250, max: 500 }, speed: { min: 5, max: 40 },
      scale: { start: SPRITE_SCALE, end: 0 }, alpha: { start: 0.9, end: 0 },
    }).setDepth(DEPTH.effects);
    this.hero = this.add.image(player.x, player.y, 'hero-idle').setScale(SPRITE_SCALE).setDepth(DEPTH.hero);
    this.last = { x: player.x, y: player.y };

    this.hud = this.label(28, 20, '', 28).setAlign('left').setLineSpacing(4);
    this.showIntro();

    this.audio = soundFor(this);
    this.audio.music(this.info.id === 'volcano' ? 'volcano' : 'level');
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.hushEnemies());

    const keyboard = this.input.keyboard;
    if (!keyboard) throw new Error('Phaser has no keyboard input');
    this.keys = keyboard.addKeys('LEFT,RIGHT,UP,A,D,W,SPACE,R,ENTER,ESC') as Keys;
    for (const name of ['LEFT', 'RIGHT', 'A', 'D'] as const) this.keys[name].on('down', restMouse);
    const soundSwitched = () => this.say(this.audio.muted ? 'Sound off' : 'Sound on');
    keyboard.on('keydown-M', (event: KeyboardEvent) => {
      if (event.repeat) return;
      this.audio.toggleMute();
      soundSwitched();
    });
    showScreen({ audio: this.audio, soundSwitched, restart: () => this.playAgain(), title: () => this.toTitle() });
    // So that the click or tap that got here doesn't also run or jump.
    releaseAll();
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
    refreshSound();
    this.howToPlay.setText(HOW_TO_PLAY[currentDevice()]);
    const { JustDown } = Phaser.Input.Keyboard;
    if (JustDown(keys.ESC)) return this.toTitle();
    if (JustDown(keys.R)) return this.playAgain();
    if (JustDown(keys.ENTER) && world.finished) {
      return this.index + 1 < LEVELS.length ? this.playNext() : this.toTitle();
    }

    const left = keys.LEFT.isDown || keys.A.isDown;
    const right = keys.RIGHT.isDown || keys.D.isDown;
    const pointers = readPointers(restingX(world.player.x, world.level.width));
    const input: Input = {
      move: left && right ? 0 : left ? -1 : right ? 1 : pointers.move,
      jump: keys.SPACE.isDown || keys.UP.isDown || keys.W.isDown || pointers.jump,
    };

    // Fixed steps, then draw part-way between the last two.
    const dt = Math.min(delta / 1000, 0.1);
    this.spareTime += dt;
    while (this.spareTime >= DT) {
      this.last = { x: world.player.x, y: world.player.y };
      for (const event of world.step(input)) this.react(event);
      jumpSeen();
      this.spareTime -= DT;
    }
    this.audio.voice('squeal', world.hear('kettler'));
    this.audio.voice('growl', world.hear(this.info.id === 'volcano' ? 'lavaCrab' : 'sandMonster'));
    this.draw(dt, this.spareTime / DT);
  }

  private playAgain(): void {
    this.scene.restart({ index: this.index });
  }

  private playNext(): void {
    this.scene.restart({ index: this.index + 1 });
  }

  private toTitle(): void {
    this.scene.start('title', { index: this.index });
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
      // A lava crab swells and shakes before it erupts.
      const swell = swelling(e);
      if (e.kind === 'kettler' && e.alive) this.puffSteam(i, dt);
      this.enemySprites[i]
        .setVisible(e.alive)
        .setPosition(e.x + Math.sin(now * 60) * swell * 2, e.y - swell * e.radius * 0.25)
        .setScale(SPRITE_SCALE * (1 + swell * 0.25))
        .setFlipX(e.dir > 0)
        .setTexture(`${SPRITES[e.kind].body}${Math.floor(now * 5) % 2}`);
      // The mound shudders harder just before the monster bursts out.
      const shudder = e.clock > 0.9 ? 3 : 1;
      this.mounds[i]
        .setVisible(e.alive && e.kind === 'sandMonster' && e.up < 0.5)
        .setPosition(e.x + Math.sin(now * 45) * shudder, e.ground + 2)
        .setScale(SPRITE_SCALE, SPRITE_SCALE * (1 + Math.sin(now * 30) * 0.06 * shudder));
    });

    this.drawHazards(now);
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
    for (const { sprite, x: at, y: top } of this.falls) {
      sprite.setPosition(at - (this.far.tilePositionX % 1280), this.far.y + top);
      sprite.tilePositionY -= 150 * dt;
    }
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
        if (e.kind === 'kettler') {
          this.audio.play('smashKettler');
          this.burst('spark', e.x, e.y, 8, 90);
          this.scatterKettle(e);
        } else {
          this.audio.play('smashSandMonster');
          this.explode(e);
        }
        break;
      }
      case 'emerge':
        this.audio.play('roar', this.world.hear(this.world.level.enemies[event.index]));
        break;
      case 'spew': {
        const e = this.world.level.enemies[event.index];
        this.audio.play('spew', this.world.hear(e));
        this.throwOut(e.x, e.y - e.radius, 'ember', 22, {
          angle: { min: 264, max: 276 }, speed: { min: 200, max: 680 }, gravityY: 900,
          lifespan: { min: 400, max: 900 }, scale: { start: SPRITE_SCALE * 1.3, end: 0 },
        });
        break;
      }
      case 'splat':
        this.audio.play('splat', this.world.hear(event));
        this.throwOut(event.x, event.y - 4, 'ember', 8, {
          angle: { min: 200, max: 340 }, speed: { min: 40, max: 180 }, gravityY: 600,
          lifespan: { min: 250, max: 500 }, scale: { start: SPRITE_SCALE, end: 0 },
        });
        break;
      case 'loosen':
        this.audio.play('loosen', this.world.hear(this.hearSpike(event.index)));
        break;
      case 'shatter': {
        const { x } = this.world.level.spikes[event.index];
        this.audio.play('shatter', this.world.hear(this.hearSpike(event.index)));
        this.throwOut(x, event.y - 14, 'rock-chunk', 16, {
          ...SOLID, speed: { min: 120, max: 420 }, scale: { min: SPRITE_SCALE * 0.4, max: SPRITE_SCALE * 1.1 },
        });
        this.throwOut(x, event.y - 6, 'puff', 8, {
          speed: { min: 30, max: 130 }, lifespan: 600, scale: { start: SPRITE_SCALE, end: SPRITE_SCALE * 3 }, alpha: { start: 0.6, end: 0 },
        });
        break;
      }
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
    for (const name of ['squeal', 'growl'] as const) this.audio.voice(name, { volume: 0, pan: 0 });
  }

  /** Blows a sand monster or lava crab to bits. */
  private explode({ x, y, kind }: Enemy): void {
    const lava = kind === 'lavaCrab';
    const flash = this.add.image(x, y, 'flash').setScale(SPRITE_SCALE * 0.6).setDepth(DEPTH.effects + 1);
    this.tweens.add({
      targets: flash, scale: SPRITE_SCALE * 3.4, alpha: 0, duration: 260, ease: 'Cubic.easeOut',
      onComplete: () => flash.destroy(),
    });
    this.throwOut(x, y, lava ? 'lava-cloud' : 'sand-cloud', 18, {
      speed: { min: 40, max: 260 }, lifespan: { min: 500, max: 1000 },
      scale: { start: SPRITE_SCALE, end: SPRITE_SCALE * 3 }, alpha: { start: 0.9, end: 0 },
    });
    this.throwOut(x, y, lava ? 'rock-chunk' : 'sand-chunk', 26, {
      ...SOLID, scale: { min: SPRITE_SCALE * 0.4, max: SPRITE_SCALE * 1.5 },
    });
    if (lava) {
      this.throwOut(x, y, 'ember', 24, { ...SOLID, scale: { start: SPRITE_SCALE * 1.4, end: 0 } });
      this.throwOut(x, y, 'crab-claw', 2, { ...SOLID, scale: SPRITE_SCALE });
    } else {
      this.throwOut(x, y, 'monster-tooth', 7, { ...SOLID, scale: SPRITE_SCALE });
      this.throwOut(x, y, 'monster-eye', 2, { ...SOLID, scale: SPRITE_SCALE * 1.3 });
    }
    this.cameras.main.shake(260, 0.006);
  }

  /** Bursts a Kettler into parts, which bounce along the ground. */
  private scatterKettle({ x, y, ground }: Enemy): void {
    this.throwOut(x, y, 'steam', 14, {
      speed: { min: 30, max: 170 }, lifespan: { min: 500, max: 1000 },
      scale: { start: SPRITE_SCALE, end: SPRITE_SCALE * 2.6 }, alpha: { start: 0.9, end: 0 },
    });
    const parts = { 'kettle-lid': 1, 'kettle-spout': 1, 'kettle-handle': 1, 'kettle-plate': 6, 'kettle-bolt': 12 };
    for (const [part, n] of Object.entries(parts)) {
      this.throwOut(x, y, part, n, {
        ...SOLID, speed: { min: 200, max: 560 }, lifespan: { min: 1300, max: 1900 }, bounce: 0.55, scale: SPRITE_SCALE,
      }).addParticleBounds(x - 2000, ground - 2000, 4000, 1992, false, false, false, true);
    }
  }

  /** Throws out `n` particles, then clears up after them. */
  private throwOut(x: number, y: number, texture: string, n: number, config: EmitterConfig): Emitter {
    const bits = this.add.particles(x, y, texture, { emitting: false, ...config }).setDepth(DEPTH.effects);
    bits.explode(n);
    this.time.delayedCall(2000, () => bits.destroy());
    return bits;
  }

  /** Kettlers puff steam from the spout, faster as they come to the boil near you. */
  private puffSteam(index: number, dt: number): void {
    const e = this.world.level.enemies[index];
    this.puffs[index] -= dt;
    if (this.puffs[index] > 0 || Math.abs(e.x - this.world.player.x) > VIEW_W) return;
    this.puffs[index] = 0.26 - this.world.hear(e).volume * 0.2;
    this.steam.emitParticleAt(e.x + e.dir * 29, e.y - 15);
  }

  private addLavaFalls(): void {
    this.falls = [];
    if (this.info.id !== 'volcano') return;
    for (const { x, y, w } of LAVA_FALLS) {
      // One for each repeat of the wall that can be in view.
      for (const at of [x, x + 1280]) {
        const sprite = this.add.tileSprite(at, 0, w, lavaFallHeight(y), 'lava-fall').setOrigin(0).setScrollFactor(0);
        sprite.tileScaleX = w / 64;
        this.falls.push({ sprite, x: at, y });
      }
    }
  }

  /** The roof, its spikes and the lava in the pits, for levels that have them. */
  private addCave(): void {
    const { level } = this.world;
    const { id } = this.info;
    if (level.ceiling) {
      createCeiling(this, id, level.ceiling).forEach((top, i) => {
        this.add.image(i * CHUNK_W, top, `${id}-ceiling${i}`).setOrigin(0).setDepth(DEPTH.buried);
        this.add.rectangle(i * CHUNK_W, top + 1, CHUNK_W, 2000, caveRoof(id)).setOrigin(0, 1).setDepth(DEPTH.buried);
      });
    }
    this.spikeSprites = level.spikes.map((s) => {
      const hanging = s.kind === 'stalactite';
      return this.add.image(s.x, s.y, s.kind)
        .setOrigin(0.5, 0.96)
        .setScale((s.height / 120) * SPRITE_SCALE)
        .setAngle(hanging ? 180 : 0)
        .setDepth(hanging ? DEPTH.hanging : DEPTH.buried);
    });
    this.fireBars = level.fireBars.map(({ x, y, ground, half }) => {
      const post = this.add.image(x, ground + 6, 'fire-post').setOrigin(0.5, 1).setDepth(DEPTH.buried);
      post.setDisplaySize(256 * SPRITE_SCALE * 2, (ground + 6 - y) * (256 / 244));
      const beam = this.add.image(x, y, 'fire-bar').setScale((half / 120) * SPRITE_SCALE, SPRITE_SCALE).setDepth(DEPTH.items);
      this.add.image(x, y, 'fire-hub').setScale(SPRITE_SCALE).setDepth(DEPTH.items);
      const flames = [0, 1].map(() => this.add.image(x, y, 'flame0').setScale(SPRITE_SCALE).setDepth(DEPTH.effects));
      return { beam, flames };
    });
    this.blobSprites = [];
    this.lakes = [];
    const { lava } = level;
    if (lava === undefined) return;
    const edges = level.tracks.filter((t) => t.kind === 'wall').map((t) => t.minX);
    for (let i = 0; i < edges.length; i += 2) {
      // It reaches a little under the ground on both sides, which hides its ends.
      const width = edges[i + 1] - edges[i] + 40;
      this.lakes.push(this.add.tileSprite(edges[i] - 20, lava - 8, width, 160, 'lava-lake').setOrigin(0).setDepth(DEPTH.lava));
    }
  }

  private drawHazards(now: number): void {
    const { level, blobs } = this.world;
    level.spikes.forEach((s, i) => {
      const shake = s.state === 'loose' ? Math.sin(now * 70) * 4 : 0;
      this.spikeSprites[i].setVisible(s.state !== 'gone').setPosition(s.x + shake, s.y);
    });
    level.fireBars.forEach((bar, i) => {
      const { beam, flames } = this.fireBars[i];
      beam.rotation = bar.angle;
      fireOf(bar).forEach(({ x, y }, end) => {
        flames[end].setPosition(x, y).setTexture(`flame${Math.floor(now * 12 + end) % 2}`);
        if (Math.random() < 0.25) this.embers.emitParticleAt(x, y);
      });
    });
    // These go behind the crabs, so lava falls back into the crater it came from.
    while (this.blobSprites.length < blobs.length) {
      this.blobSprites.push(this.add.image(0, 0, 'lava-blob').setScale(SPRITE_SCALE).setDepth(DEPTH.hanging));
    }
    this.blobSprites.forEach((sprite, i) => {
      const blob = blobs[i];
      sprite.setVisible(blob !== undefined);
      if (!blob) return;
      sprite.setPosition(blob.x, blob.y);
      if (Math.random() < 0.4) this.embers.emitParticleAt(blob.x, blob.y);
    });
    for (const lake of this.lakes) lake.tilePositionX = now * 22;
  }

  /** Where a stalactite sounds from: level with the player, so it is loud enough to be a warning. */
  private hearSpike(index: number): { x: number; y: number } {
    return { x: this.world.level.spikes[index].x, y: this.world.player.y };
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
    this.howToPlay = this.label(VIEW_W / 2, 262, HOW_TO_PLAY[currentDevice()], 26).setOrigin(0.5);
    this.intro = [this.label(VIEW_W / 2, 190, this.info.name, 76).setOrigin(0.5), this.howToPlay];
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
    // The panel has the same counts, and may cover these on a small screen.
    this.hud.setVisible(false);
    showFinish({
      counts: [
        `Time  ${world.time.toFixed(1)} s`,
        `Rings  ${world.rings} / ${rings.length}`,
        `${this.info.enemies}  ${world.defeated} / ${enemies.length}`,
      ],
      news: next ? `${next.name} unlocked!` : 'You finished every level!',
      next: next && (() => this.playNext()),
      again: () => this.playAgain(),
      choose: () => this.toTitle(),
    });
  }
}
