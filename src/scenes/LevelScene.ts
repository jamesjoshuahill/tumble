import * as Phaser from 'phaser';
import { CHUNK_W, RUN_FRAMES, SPRITE_SCALE, createArt } from '../art.ts';
import { groundY } from '../sim/level.ts';
import { DT, World, type GameEvent, type Input } from '../sim/world.ts';
import { VIEW_H, VIEW_W } from '../view.ts';

const FONT = 'ui-rounded, "Avenir Next", "Trebuchet MS", "Segoe UI", sans-serif';
const DEPTH = { back: 0, ground: 10, items: 20, hero: 30, front: 40, effects: 45, hud: 100 };

type Keys = Record<'LEFT' | 'RIGHT' | 'UP' | 'A' | 'D' | 'W' | 'SPACE' | 'R' | 'ENTER', Phaser.Input.Keyboard.Key>;

/** Draws the simulation and feeds it input. No game rules live here. */
export class LevelScene extends Phaser.Scene {
  world!: World;
  private keys!: Keys;
  private hero!: Phaser.GameObjects.Image;
  private ringSprites: Phaser.GameObjects.Image[] = [];
  private enemySprites: Phaser.GameObjects.Image[] = [];
  private far!: Phaser.GameObjects.TileSprite;
  private near!: Phaser.GameObjects.TileSprite;
  private hud!: Phaser.GameObjects.Text;
  private spareTime = 0;
  private intro: Phaser.GameObjects.Text[] = [];
  private greeting!: Phaser.GameObjects.Container;
  private lookAhead = 0;
  private runPhase = 0;
  private last = { x: 0, y: 0 };

  constructor() {
    super('level');
  }

  create(): void {
    this.world = new World();
    this.spareTime = this.lookAhead = this.runPhase = 0;
    const { level, player } = this.world;
    createArt(this, level);

    this.add.image(0, 0, 'sky').setOrigin(0).setDisplaySize(VIEW_W, VIEW_H).setScrollFactor(0);
    this.far = this.add.tileSprite(0, VIEW_H - 420, VIEW_W, 420, 'far').setOrigin(0).setScrollFactor(0);
    this.near = this.add.tileSprite(0, VIEW_H - 360, VIEW_W, 360, 'near').setOrigin(0).setScrollFactor(0);

    for (let i = 0; i * CHUNK_W < level.width; i++) {
      this.add.image(i * CHUNK_W, 0, `ground${i}`).setOrigin(0).setDepth(DEPTH.ground);
    }
    level.tracks.flatMap((t) => t.loops).forEach((loop, i) => {
      // You go in, in front of the left side, and come out behind the right.
      const x = loop.cx + loop.shift / 2;
      this.add.image(x, loop.cy, `loop${i}-out`).setDepth(DEPTH.ground + 1);
      this.add.image(x, loop.cy, `loop${i}-in`).setDepth(DEPTH.front);
    });
    const gateY = groundY(level.tracks, level.finishX)! - 150;
    this.add.image(level.finishX, gateY, 'gate-back').setScale(SPRITE_SCALE).setDepth(DEPTH.items);
    this.add.image(level.finishX, gateY, 'gate-front').setScale(SPRITE_SCALE).setDepth(DEPTH.front);

    this.ringSprites = level.rings.map((r) =>
      this.add.image(r.x, r.y, 'ring').setScale(SPRITE_SCALE).setDepth(DEPTH.items));
    this.enemySprites = level.enemies.map((e) =>
      this.add.image(e.x, e.y, 'kettler0').setScale(SPRITE_SCALE).setDepth(DEPTH.items));
    this.hero = this.add.image(player.x, player.y, 'hero-idle').setScale(SPRITE_SCALE).setDepth(DEPTH.hero);
    this.last = { x: player.x, y: player.y };

    this.hud = this.label(28, 20, '', 28).setAlign('left').setLineSpacing(4);
    this.showIntro();

    const keyboard = this.input.keyboard;
    if (!keyboard) throw new Error('This game needs a keyboard');
    this.keys = keyboard.addKeys('LEFT,RIGHT,UP,A,D,W,SPACE,R,ENTER') as Keys;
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
    const again = JustDown(keys.ENTER) && world.finished;
    if (JustDown(keys.R) || again) {
      this.scene.restart();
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
        .setTexture(`kettler${Math.floor(now * 5) % 2}`);
    });

    this.moveCamera(x, y, dt);

    const m = Math.floor(world.time / 60);
    const s = (world.time % 60).toFixed(1).padStart(4, '0');
    this.hud.setText(`Rings  ${world.rings}\nKettlers  ${world.defeated} / ${world.level.enemies.length}\nTime  ${m}:${s}`);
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
        this.burst('spark', ring.x, ring.y, 5, 30);
        break;
      }
      case 'enemy': {
        const e = this.world.level.enemies[event.index];
        this.burst('puff', e.x, e.y, 9, 70);
        this.burst('spark', e.x, e.y, 6, 90);
        break;
      }
      case 'hurt':
        this.burst('ring', p.x, p.y, Math.min(event.lost, 16), 150);
        this.cameras.main.shake(160, 0.006);
        break;
      case 'respawn':
        this.last = { x: p.x, y: p.y };
        this.lookAhead = 0;
        this.cameras.main.centerOn(p.x, p.y - 60);
        this.cameras.main.fadeIn(350, 42, 27, 69);
        break;
      case 'finish':
        this.showResults();
        break;
      case 'jump':
        break;
    }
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

  private label(x: number, y: number, text: string, size: number): Phaser.GameObjects.Text {
    return this.add
      .text(x, y, text, { fontFamily: FONT, fontSize: size, fontStyle: 'bold', color: '#fff6df', align: 'center' })
      .setStroke('#3a1a2e', Math.max(5, size / 6))
      .setScrollFactor(0)
      .setDepth(DEPTH.hud);
  }

  private showIntro(): void {
    this.intro = [
      this.label(VIEW_W / 2, 190, 'Lantern Mesa', 76).setOrigin(0.5),
      this.label(VIEW_W / 2, 262, 'Arrow keys or A / D to run,  Space to jump,  R to restart', 26).setOrigin(0.5),
    ];
    // Tumble says hello, in a speech bubble that follows along.
    const bubble = this.add.graphics();
    bubble.fillStyle(0x3a1a2e).fillRoundedRect(-123, -31, 246, 62, 22).fillTriangle(-62, 26, -26, 26, -54, 52);
    bubble.fillStyle(0xfff6df).fillRoundedRect(-119, -27, 238, 54, 18).fillTriangle(-56, 22, -33, 22, -51, 44);
    const words = this.add
      .text(0, 0, "Hi, I'm Tumble!", { fontFamily: FONT, fontSize: 27, fontStyle: 'bold', color: '#3a1a2e' })
      .setOrigin(0.5);
    this.greeting = this.add.container(0, 0, [bubble, words]).setDepth(DEPTH.effects);
    this.tweens.add({ targets: [...this.intro, this.greeting], alpha: 0, delay: 4000, duration: 600 });
  }

  private showResults(): void {
    const { world } = this;
    const { rings, enemies } = world.level;
    for (const label of this.intro) label.setVisible(false);
    this.greeting.setVisible(false);
    const labels = [
      this.label(VIEW_W / 2, 90, 'Level clear!', 76).setOrigin(0.5),
      this.label(
        VIEW_W / 2,
        210,
        `Time  ${world.time.toFixed(1)} s\nRings  ${world.rings} / ${rings.length}\nKettlers  ${world.defeated} / ${enemies.length}`,
        34,
      ).setOrigin(0.5).setLineSpacing(8),
      this.label(VIEW_W / 2, 318, 'Press Enter to play again', 26).setOrigin(0.5),
    ];
    for (const label of labels) label.setAlpha(0);
    this.tweens.add({ targets: labels, alpha: 1, duration: 400, delay: 300 });
  }
}
