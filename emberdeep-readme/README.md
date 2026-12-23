<div align="center">

# 🔥 EMBERDEEP

**An isometric 3D cave descent, played in your browser.**

*The mountain is hollow, and something far below keeps the embers lit.*

![three.js](https://img.shields.io/badge/three.js-0.170.0-000000?logo=threedotjs&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-vanilla-F7DF1E?logo=javascript&logoColor=black)
![No build step](https://img.shields.io/badge/build_step-none-3fb950)

<img src="docs/screenshots/title.jpg" alt="EMBERDEEP title screen" width="100%">

</div>

---

Lantern in hand, you explore, fight, trade and descend. On each floor, hunt down the **Ember Warden**, take the **Ember Key** and open the way down. On every fifth depth, the **Hollow King** is waiting.

## 🗺️ The five strata

<table>
<tr>
<td width="50%"><img src="docs/screenshots/mouth.jpg" alt="The Mouth"><br><b>I · The Mouth</b><br>Roots pry the cave open, and daylight still reaches this far.</td>
<td width="50%"><img src="docs/screenshots/crystal.jpg" alt="The Crystal Veins"><br><b>II · The Crystal Veins</b><br>Rock that rings like glass, edged in frost.</td>
</tr>
<tr>
<td><img src="docs/screenshots/flooded.jpg" alt="The Flooded Halls"><br><b>III · The Flooded Halls</b><br>Someone built these halls. The water found them anyway.</td>
<td><img src="docs/screenshots/ember.jpg" alt="The Ember Reach"><br><b>IV · The Ember Reach</b><br>The rock is warm. Below it, something still burns.</td>
</tr>
<tr>
<td><img src="docs/screenshots/throne.jpg" alt="The Hollow Throne"><br><b>V · The Hollow Throne</b><br>Halls of whatever ruled here before it had a name.</td>
<td><img src="docs/screenshots/lava.jpg" alt="Exploring beside a lava pool"><br><b>Below the Throne</b><br>The strata repeat under new names, darker and harder.</td>
</tr>
</table>

## ⚔️ Features

- **Generated floors** with natural caves, rectangular halls, hazards and traps.
- **12 kinds of creature plus 2 bosses**, with telegraphed attacks you can dodge or dash through.
- **A three-swing combo** ending in a heavy strike, and an invulnerable dash.
- **18 pieces of gear and 11 relics** that unlock as you go deeper.
- **Checkpoints** saved in your browser at every new depth.

## 🕯️ The Wickwright

A pedlar camps by the way in on every floor. Spend **coin** on provisions and gear, and **white shards** on relics.

<img src="docs/screenshots/shop.jpg" alt="The Wickwright's shop" width="100%">

## 🎒 Your satchel

See what you carry and how much is still hidden below.

<img src="docs/screenshots/satchel.jpg" alt="Inventory screen" width="100%">

## 🎮 Controls

| Input | Action |
|---|---|
| `W` `A` `S` `D` / arrows | Move |
| Mouse | Aim |
| Left click / `Space` | Attack |
| `Shift` / right click | Dash |
| `F` · `G` · `H` | Potion · Fire Flask · Frost Vial |
| `E` | Trade at the Wickwright's stall |
| `I` | Open the satchel |
| `Q` · `E` | Turn the camera |
| Mouse wheel | Zoom |
| `M` | Sound |

## 🚀 Run it locally

There is nothing to install or build.

```bash
git clone https://github.com/Qoder-thaha/Deep_vibe.git
cd Deep_vibe/emberdeep
python -m http.server 8000
```

Then open <http://localhost:8000>. You need an internet connection for three.js, which loads from a CDN.

**Explore a specific floor:** add `?depth=4` or `?seed=7&depth=4` to the address. These links do not touch your saved checkpoint.

## 🧱 Project layout

```text
emberdeep/
├── index.html      # page, HUD, shop and satchel markup
├── css/style.css   # interface styling
└── js/
    ├── game.js     # main loop, player, combat, camera, UI
    ├── dungeon.js  # floor generation
    ├── build.js    # turns a floor into 3D geometry
    ├── models.js   # characters and creatures
    ├── foes.js     # enemy behaviour
    ├── content.js  # biomes, creatures, items, difficulty
    ├── vfx.js      # visual effects
    ├── audio.js    # sound
    ├── save.js     # checkpoints and records
    └── util.js     # shared helpers
```
