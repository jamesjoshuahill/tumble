# Tumble's Adventures

A three-level momentum platform game for the browser, made with
[Phaser](https://phaser.io), TypeScript and [Vite](https://vite.dev).

**[Play it online](https://jamesjoshuahill.github.io/tumble/)**, with a mouse, a touch screen or a
keyboard.

You are Tumble, a pangolin in a scarf. Run through each level, get round the
loops, collect rings, bounce on the enemies and reach the lantern gate:

1. **Land of the Kettlers**, home of the clockwork Kettlers.
2. **Dunes of Doom**, a desert where sand monsters creep along under the sand and
   burst out. Finish level 1 to unlock it.
3. **Into the Volcano**, a hard one, with crabs that spew lava, spinning bars of
   fire, falling stalactites and lava in the pits. Finish level 2 to unlock it.

The characters and art are original, and are drawn in code at start-up, so there
are no image files. The music and sound effects are made in code too.

## Run it

You need [Node.js](https://nodejs.org) 22.18 or newer.

```sh
npm install
npm run dev
```

Then open the address it prints, usually <http://localhost:5173>.

## Build it

```sh
npm run build
```

This checks the types and writes the finished site to `dist/`. You can put that
folder on any static web host. It has to be served: opening `index.html` straight
from disk won't work. To try the build locally:

```sh
npm run preview
```

Pushes to `main` publish the site to GitHub Pages, if the tests and build pass.

## Controls

|                  | Mouse                             | Touch                     | Keyboard              |
| ---------------- | --------------------------------- | ------------------------- | --------------------- |
| Run              | Point to the side to run          | Arrows, bottom left       | Left / Right or A / D |
| Jump             | Click                             | Jump button, bottom right | Space, Up or W        |
| Sound on or off  | Loudspeaker, top right            | The same                  | M                     |
| Restart          | Round arrow, top right            | The same                  | R                     |
| Back to title    | House, top right                  | The same                  | Esc                   |
| Choose a level   | Click its card                    | Tap its card              | Left / Right, Enter   |
| After finishing  | Buttons on the panel              | The same                  | Enter to carry on     |

Hold a jump for longer to go higher. Point close to the middle of the screen, or close
to Tumble at either end of a level, to slow down. The keyboard button, top right,
shows the keys while you play. On a phone, turn it sideways for a bigger picture.

## How it plays

- You build up speed gradually. Going downhill makes you faster, uphill slower.
- You need a run-up for the loops. Too slow and you slide back down.
- Jumping curls you into a ball, which defeats enemies.
- A shuddering mound of sand is a sand monster about to burst out. Buried
  monsters can't hurt you or be hit.
- Lava crabs stop and swell just before they spew lava. Lava, fire and spikes hurt
  you even in a ball. Run under a fire bar while it is level. A stalactite shakes before it falls.
- Running into an enemy loses all your rings. With no rings, it sends you back to
  the last checkpoint, as does falling into a pit.
- Checkpoints are lantern posts, which light up as you pass. Going back to one
  resets your rings and brings back every ring and enemy.
- Your browser remembers which levels you have unlocked. To lock them again,
  clear the page's site data.

## Code

The reasons behind the design, and how to add a level, are in
[docs/DESIGN.md](docs/DESIGN.md).

| File                       | What it does                                         |
| -------------------------- | ---------------------------------------------------- |
| `src/sim/world.ts`         | Movement, collisions and rules; feel is in `TUNING`  |
| `src/sim/level.ts`         | The level layouts, and the order they come in       |
| `src/sim/track.ts`         | Ground shapes: slopes, ramps, loops and pits         |
| `src/scenes/LevelScene.ts` | Camera, animation, on-screen text and reading keys   |
| `src/scenes/TitleScene.ts` | Title screen and level choice                        |
| `src/input/input.ts`       | Mouse and touch controls                             |
| `src/input/steer.ts`       | Which way to run for where the mouse points          |
| `src/page.ts`              | Buttons and panels on top of the picture             |
| `index.html`, `src/style.css` | What those buttons and panels are, and their look |
| `src/sound.ts`             | Sound effects, enemy noises and playing the music    |
| `src/music.ts`             | The tunes, as notes                                  |
| `src/synth.ts`             | Tones and noise that all the sound is made from      |
| `src/progress.ts`          | Remembers unlocked levels                            |
| `src/art.ts`               | Draws all the art; each level's colours in `THEMES`  |
| `tests/world.test.ts`      | Plays the simulation without a browser               |
| `tests/steer.test.ts`      | Steers the simulation with a pointer                 |

The simulation in `src/sim` doesn't use Phaser, so the tests can run it directly
in Node:

```sh
npm test
```
