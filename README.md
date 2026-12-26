# Tumble

The first playable level of a momentum platform game for the browser, made with
[Phaser](https://phaser.io), TypeScript and [Vite](https://vite.dev).

You are Tumble, a pangolin in a scarf. Run through Lantern Mesa, get round
four loops, collect rings, bounce on the clockwork Kettlers and reach the lantern
gate. The characters and art are original, and are drawn in code at start-up, so
there are no image files.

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

## Controls

| Key                   | Action                               |
| --------------------- | ------------------------------------ |
| Left / Right or A / D | Run                                  |
| Space, Up or W        | Jump (hold for a higher jump)        |
| R                     | Restart the level                    |
| Enter                 | Play again, after finishing          |

## How it plays

- You build up speed gradually. Going downhill makes you faster, uphill slower.
- You need a run-up for the loops. Too slow and you slide back down.
- Jumping curls you into a ball, which defeats Kettlers.
- Running into a Kettler loses all your rings. With no rings, it sends you back
  to the last checkpoint, as does falling into the pit.
- Checkpoints aren't marked. They are the start, just after the first loop, and
  just after the pit. Going back to one resets your rings and brings back every ring
  and Kettler.

## Code

| File                       | What it does                                         |
| -------------------------- | ---------------------------------------------------- |
| `src/sim/world.ts`         | Movement, collisions and rules; feel is in `TUNING`  |
| `src/sim/level.ts`         | The level layout: ground, rings, enemies, finish     |
| `src/sim/track.ts`         | Ground shapes: slopes, ramps, loops and pits         |
| `src/scenes/LevelScene.ts` | Input, camera, animation and on-screen text          |
| `src/art.ts`               | Draws all the art                                    |
| `tests/world.test.ts`      | Plays the simulation without a browser               |

The simulation in `src/sim` doesn't use Phaser, so the tests can run it directly
in Node:

```sh
npm test
```
