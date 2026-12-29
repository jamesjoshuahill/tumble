# Design decisions

Why Tumble's Adventures is the way it is, for anyone (or any agent) changing it.
The README covers running it, the controls and which file does what.

"Asked for" marks what the game's owners requested: don't undo it without asking
them. The rest were choices made while building, and can change for a good reason.

## The game

- **Asked for:** a Sonic-like with momentum, jumping, slopes, loops, rings,
  enemies, a scrolling camera and a finish line, using **original characters and
  art**. Don't bring in Sonic names, characters, art or level designs.
- **Asked for:** the names Tumble's Adventures, Land of the Kettlers (level 1)
  and Dunes of Doom (level 2, a desert with sand monsters).
- **Asked for:** level 3 is inside a volcano and really hard, with monsters that
  spew lava, a few stalagmites (more were too hard), stalactites, and falls of lava in the background. Its
  name, Into the Volcano, was our choice.
- **Asked for:** Tumble introduces himself by name at the start of level 1.
- **Asked for:** the number of enemies defeated shows during play.
- **Asked for:** each level unlocks by finishing the one before.
- **Asked for:** a hit with no rings sends you back to the last checkpoint. With
  rings, a hit costs all of them instead.
- Falling into a pit also goes back to the checkpoint. Going back brings back all
  rings and enemies, and sets both counts to 0. The clock keeps running.
- Checkpoints are visible lantern posts because the first, invisible ones made
  being sent back look like a bug.
- Rings scattered by a hit are only an effect, and can't be collected.

## Simulation and drawing are separate

`src/sim` holds all movement and rules, and must not import Phaser or touch the
page. `LevelScene` reads the world's state, passes in input and reacts to the
events that `World.step` returns. This is what lets the tests play whole levels in
Node in well under a second. Keep new rules in `src/sim`, with tests.

The simulation always advances in steps of 1/120 s, whatever the frame rate, and
the scene draws part-way between the last two. Results are repeatable, so don't
use randomness or real time in `src/sim`.

## Controls

**Asked for:** mouse and touch as well as the keyboard, which works as it always has.

- The mouse steers by which side of a resting place it is on, not which side of
  Tumble. The camera looks up to 260 px ahead at speed, so he slides back across the
  screen as he speeds up. Steering from where he is drawn would send him backwards as
  he slowed. `restingX` is where he would stand without the look-ahead: the middle of
  the view, or nearer the edge at either end of a level. It also stays steady in loops.
- Within 60 px of that place he coasts.
- A still mouse rests when a level starts or a movement key is pressed, and steers
  again once it moves 10 px. Otherwise it would fight the keyboard, or set him off at
  once. Movement keys always win over the mouse.
- A jump is held until a simulation step has seen it, so a click shorter than a frame
  still jumps.
- Phaser reads the keys, and the title's cards. `src/input/input.ts` reads the mouse
  and touch from the page itself, so that the bars beside the picture steer too, and
  running and jumping work together.
- The buttons and panels are HTML, in `index.html`, so they stay a size to tap on a
  small phone. `src/page.ts` runs them, and each scene says what they do. The stage is
  16:9 so that they sit on the picture. The touch controls sit at the window's edges.
- Space and Enter on a button reached with Tab press only that button. `src/page.ts`
  stops them at the body: Phaser's controls listen on the window, but its sound unlock
  listens on the body and must still hear them.
- The loudspeaker is crossed out until sound can start. The click that starts sound
  mustn't mute it as well, so `src/page.ts` notes how things were when the press began.
- The finish panel ignores clicks for half a second, so a last jump can't press it. It
  is near the top to keep the gate in view, or under the picture on an upright phone.
- Wording follows whichever of mouse and touch was used last.

## Movement

Phaser's physics isn't used: its bodies don't suit running round loops.

- Ground is a **track**, a line of points about 8 px apart. On the ground, the
  player is just a distance and a speed along a track. Slopes add or remove speed.
- In the air, the player is a circle tested against every track. Surfaces are
  solid from one side only.
- A step must move less than the player's radius (22 px), or the player could pass
  through the ground. At `maxSpeed` it is about 9 px. Check this before raising
  the speed limit or lengthening the step.
- Platforms only catch feet, so you can jump up through them.
- **Asked for:** setting off is brisk, especially uphill. `launch` adds a push at
  low speed that fades out by `launchSpeed`, so it doesn't change fast running. It
  is off in loops, which still need a run-up.
- All the numbers for feel are in `TUNING` in `src/sim/world.ts`. Level layouts
  depend on them, so run the tests after changing any.

## Loops

A loop is a stretch of ordinary track that goes all the way round, so running
through one needs no special case. Falling and jumping do: only half of a loop is
solid at a time, the way in until the player passes the top, then the way out.
Without this you would hit the way out while trying to go in.

The look took several rounds to settle. **Asked for:**

- Tumble runs **in front of the left side going in**, and so behind the right side
  coming out. The far side is shaded.
- Loops are drawn as **the ground curling up**, not as a separate hoop.
- They are **nearly round**. A tall version that visibly crossed over itself at
  the bottom was tried and rejected as too tall.

`shift` in `TrackBuilder.loop` sets the shape: 0 is a circle, and larger is taller
and narrower. There is no ordinary ground between a loop's start and its end, so
`groundY` returns nothing there. Place things clear of it.

## Finish gate

**Asked for:** Tumble goes *through* the gate, not past it, and the near post is
on the right. So it is two images: the far post behind him, the near post and roof
in front.

## Enemies

- **Kettlers** walk back and forth.
- **Sand monsters** creep along buried, then burst out. Buried, they can't hurt or
  be hit. The mound always shows where they are, so a hit never feels unfair.
- **Asked for:** Kettlers puff steam, faster as you get near, and smash with a big
  clatter of metal: the lid, spout, handle and plates bounce along the ground.
- **Asked for:** smashed sand monsters explode more than Kettlers do: a flash, sand
  clouds, and chunks, teeth and eyes that fly up and fall.
- **Lava crabs** scuttle about, stop and swell, then spew. **Asked for:** they spew
  only **upwards**, and look like nothing else in the game. The first version, a sand
  monster with lava on it that threw blobs sideways, was rejected. The lava hurts
  even a ball, so the safe moment to smash one is while it walks.
- Any jump defeats an enemy, whichever side you hit it from. So does landing on
  one from above without jumping.

## Volcano hazards

- **Asked for:** no loops in this level. Spinning bars with fire on each end take
  their place. Only the fire hurts, so you can run under while the bar is level.
- A fire bar with a positive `spin` sweeps its low end towards you, which is far
  harder: about one blind run in four gets past, against more than half. A test
  checks that every bar can be passed.
- Spikes hurt whatever Tumble is doing, but the test for touching them is a little
  smaller than they look. A spike can't be smashed.
- A stalactite shakes and cracks for 0.4 s before it falls. Its `reach` sets how
  close you must be: about 300 px catches a slow player, about 550 a fast one. The
  ones that fall are lighter, with glowing cracks. The small dark ones are scenery.
- **Asked for:** Tumble can't go up past the cave roof. It is solid, and he slides
  along it. It arches higher over the pits (`PIT_HEADROOM`), so that fast leaps off
  the ramps aren't cut short.
- Lava in the pits works like any other pit. Pit edges are kept low in the level so
  that the lava is in view as you cross.
- Going back to a checkpoint puts stalactites back and clears lava from the air.

## Art

All art is drawn on canvases in `src/art.ts` at start-up; there are no image
files. A level's colours and backdrop are its entry in `THEMES`.

- **Asked for:** Tumble's head and tail show a bit when he spins, so that he isn't a
  perfect circle. This is only drawn: he still collides as one.
- Characters are drawn at double size and shown at half, to stay smooth.
- Ground is pre-drawn in 1024 px wide textures. Filling such long shapes on every
  frame would be slow. The textures are large, so only one level's are kept.
- The lava falls are the one part of a backdrop that moves. LevelScene keeps them
  lined up with the far wall, using `LAVA_FALLS`.
- Sand monsters sit behind the ground image, which hides the buried part.
- Backdrop layers repeat sideways, so one-off things like the sun go in as separate
  images. The bottom rows are left clear, or WebGL shows a line at the top.

## Sound

**Asked for:**

- A mini explosion for smashing an enemy, a ting for a ring and a boing for a jump.
- Chill, fun music on the title screen, more exciting music in the levels, and
  scarier music in the volcano.
- Kettlers squeal like a boiling kettle when you are near. Sand monsters growl
  and roar.

Like the art, all sound is original and made in code; there are no sound files.

- `src/music.ts` holds the tunes as written-out notes, and renders each to a
  repeating buffer at start-up. `src/sound.ts` has the effects and enemy voices.
- How loud an enemy is comes from `World.hear`, so it can be tested. Enemies fall
  silent at the finish. A sand monster roars on the `emerge` event.
- There is one squeal and one growl, following the loudest enemy of each kind. One
  for each enemy would be a din.
- Phaser owns the audio output, and handles muting and pausing when the window
  loses focus. Browsers allow no sound before the first key, click or tap, so the
  title screen asks for one.
- Small speakers can't play much below 150 Hz, so sounds that matter need
  something higher in them.

## Adding a level

1. Write a `create…` function in `src/sim/level.ts`, using `TrackBuilder` for the
   ground and `Furnisher` for everything on it.
2. Add it to `LEVELS`. The order there is the playing and unlocking order.
3. Add its `id` to `LevelInfo`, `THEMES` in `src/art.ts` and `PICTURES` in
   `src/scenes/TitleScene.ts`. The type checker points out
   any you miss.
4. Check the title screen: its cards are in one row, which three levels fill.
5. Run the tests. Some loop over `LEVELS`, and expect four loops in each level but
   the volcano, and six pits in all, so update those numbers if yours differs.

What has worked for layouts:

- Leave at least 300 px of flat ground before a loop for a run-up, and put loops
  after a downhill where you can.
- Give every pit stepping stones, so slow players can cross. Fast ones fly over.
- Put checkpoints after loops and pits, on level ground clear of a loop's sides.
- Put enemies on level ground: they don't follow slopes.

## Saved progress

The browser's local storage holds the highest unlocked level under
`tumbles-adventures.unlocked`, as a position in `LEVELS`. Inserting or reordering
levels changes what existing players have unlocked.

## Checking changes

- `npm test` and `npm run build` must both pass.
- Look at the game as well. The tests can't see drawing, and most of the changes
  asked for so far were about how things look.
- Check it with WebGL, which players get: `game.renderer.type` is 2, not 1. Phaser falls back to Canvas in some
  headless browsers, and that hid a WebGL-only drawing fault.
- Listen to it too. The tests only check that the tunes are written out properly.
- In dev, `window.game` is the Phaser game, for driving it from a script.

`node_modules` holds programs for one operating system. If the folder is shared
between a Mac and a Linux container, run `npm ci` after switching.

## Not done yet

There is no gamepad control. Muting isn't remembered between visits.
