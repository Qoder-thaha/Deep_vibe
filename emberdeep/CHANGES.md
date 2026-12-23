# EMBERDEEP - changes in this build

## 1. Collisions (js/dungeon.js, js/build.js, js/game.js)
- Colliders now fit the meshes. Before, every prop was a single circle: coffins, carts, crates, the Wickwright's
  stall and the throne were boxes you could walk into, and stalagmites only had one circle for a cluster of spikes.
  Colliders can now be circles or oriented boxes (`D.box`), turned the same way the mesh is turned:
  coffin, stall, throne, cart, crate and column are boxes; pillars, crystals, basalt, ice spikes etc. are circles
  sized to what is drawn; each stalagmite spike has its own circle; the pit-prop frame has two post colliders so the
  doorway between the posts is walkable.
- The player is moved through rock and props together, in short steps (`D.moveCircle` / `D.resolve`). Props used to be
  checked once, after movement and with a smaller radius, so a dash could cross a prop and being pushed off a prop could
  leave you inside a wall. Rock has the last word, and if the body ever ends up in rock it goes back to its last clear spot.
- Rock collision does two passes, which removes the snagging on inside corners.
- Smashed urns no longer leave an invisible point collider; urns now also stop creatures; projectiles stop on scenery.
- Because accurate colliders can pinch a passage the tile-based generator thought was open, the generator now checks
  that the gate, vault, waystone, stall, chests and keys are reachable by a body of the real size, and removes the loose
  decoration nearest any pinch (`D.ensureClearance`, deterministic per seed, ~10 ms).

## 2. The Wickwright's shop and the satchel (css/style.css, js/content.js, js/game.js)
- Descriptions were forced onto one line and clipped with an ellipsis. They now wrap in full, shelves scroll on their
  own, the header/footer wrap, long toasts are width-limited, and every ware has a tooltip with its full description.
- Every item description was rewritten to say exactly what it does (numbers, per-level effects, key to press).

## 3. Enemy AI (js/game.js, js/foes.js)
- Navigation: creatures walk the straight line only when it is clear for their whole width; otherwise they follow the
  flow field and aim at the furthest tile they can walk to directly (smooth corners). Previously, within 5 tiles they
  walked straight at you even through a wall corner.
- They look ahead and slide round walls/props instead of pushing into them, and a creature that wanted to move and did
  not is detected and sent round the other way.
- Pack tactics: only 2 close-in fighters (3 from depth 6) attack at once; the rest circle at a distance and wait for a slot.
- Awareness: noticing you, being hurt, or the sound of a swing alerts creatures nearby, so packs wake together.
- Leading shots: spider spit, acolyte orbs, rat pounces and imp charges aim where you are going, not where you are.
- Ember Bats now circle, flare as a warning, dive, and flutter off instead of nipping continuously.
- Shellbacks can only walk the way they face (so circling them works), slimes hop round corners, wraiths and the King are otherwise as before.

## 4. Rock between the camera and the adventurer (js/game.js, js/build.js)
- The see-through "window" (dither/discard shader) is gone entirely: nothing is cut away or faded any more.
- The camera now tilts ONLY when the adventurer is completely hidden from it (every part of the body, feet to head and
  side to side, is behind rock). While any part can be seen it does nothing. When the whole body is hidden it lifts toward a more
  top-down angle, only as far as needed for the chest and head to be seen, after a short delay (0.15 s), and eases back
  down once the adventurer has been in view for half a second (`pitchNeeded` / `updateCamera`).
  It reads the real heights of the rock mesh (js/build.js stores the grid it builds the rock from as `lvl.rockHeights`) instead of
  estimating them, and measures from where the camera really is. A sight line must clear the rock by 0.3 to count as seeing the body.
  Movement keys and mouse aim are unaffected (they depend on the camera's turn, not its tilt). Q/E and the wheel work as before.

## 5. Coins and collectibles (js/game.js, js/models.js)
- Coins used to rock about a fixed world axis, so they looked slanted after turning the camera. Coins now stand on edge and
  spin about the vertical; other pickups stand upright too. Both faces of the coin are stamped.
- Pickups float higher (lowest point about a third of a unit above the floor, with a gentle bob; above the water over pools).
- They come to rest at least 0.42 from rock and scenery, where possible in a spot the rock does not hide from any of the four
  camera turns. Drops that bounce to the foot of a wall drift out to such a spot.

## 6. Shop abilities
- Every item was bought through the shop and its effect measured in a headless run of the game.
- Fixed: with the Ember Charm, burns did no damage while you kept hitting, because each hit restarted the timer.
- Fixed: Undying Wick left you on half a heart if that was all you had; it now leaves one full heart.
- Fixed: Storm Thread's lightning was blunted by a Shellback's shell, against what the code intended.
