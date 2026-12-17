# 天轴回响 · Echoes of the Sky Axle

[简体中文](README.md) | English

An original open-world adventure game that runs in the browser, built with Three.js. Its world (苍垣), characters, story, outfits and UI are all original.

## Features
- An open world you can explore by climbing, gliding, swimming and rolling, with abilities you unlock (织光手甲).
- Trial shrines, enemies, a bow, a village with houses you can enter, and objects you can break.
- Elements: fire spreads through wood and dry grass and its heat rises as an updraft you can glide on; ice freezes foes (a hit shatters the ice for double damage); a gust shoves loose crates and fans flames.
- A second chapter (地脉之章) with 砚秋, who studies the earth's veins: wake three 萤根, then beat 渊瞳 in the dark layer (shoot its eye when it opens, strike while it is down). Side quests from 铁弦 (take two camps, then beat 岩冠巨像, whose crown is its weak point) and 鸣姨 (find three bell shards on the sky islands). Two companions follow you and help in fights: 砾 throws stones and charges on G (breaks 星籽 rocks), 翎 slices with wind and raises an updraft on G. Swap them in the quest tab.
- 15 weapons that wear down and break (the starter blade never does), dropped by foes and found in sky-island chests. Fuse a material onto a blade (雾傀角, 雾晶, 赤焰椒, 霜莲, 金叶草) for damage, toughness or an element, or onto arrows for fire, ice, shock and wind shots.
- 缀合: grab loose planks, logs and crates with the gauntlet, move and turn them in the air, and bond them together to build bridges and steps.
- A wider world, built in zones only as you come near: 21 trials (new kinds: pressure plates, burnable barricades and latches, duels), the 云阙 sky-island chain above the south-west coast, 30 星籽 to find (stone stacks, mossy rocks, rings between islands), fortified camps whose foes fight as a squad (one wakes the rest, only two swing at once, the others circle), and 地脉暗层: a dark cavern under the ground, reached through chasms, where waking 萤根 roots pushes the darkness back.
- A day and night cycle, water reflections, post effects, and cel-shaded rendering.
- Weather that moves in fronts and differs by region: clear, cloudy, rain, thunderstorms and mist on the plains, snow on 霜脊山, blowing sand over 赤砂原, never rain above the clouds. A cloud deck painted into the sky thickens with the weather. Rain puts fires out and stops dry grass catching, makes rock slippery to climb, and the wind carries you while gliding. In a storm lightning strikes around you: a crackle on the ground warns of a strike close by, and it hurts foes and lights grass and wood even in the rain.
- Music that follows where you are and what is happening (village, forest, lake, desert, mountain, sky, underground, night, rain, storm, fights and bosses) and fades between pieces, over beds of rain, wind, birds and crickets. A chime marks each new region.
- Map pins in five colours (tap the map to place one, tap it to remove it), shown on the compass; a zoomed map view; the forecast under the map; the time and weather on the HUD; separate music and effects volume, and weather effects can be turned off for slower phones.
- Touch controls for phones, including landscape mode.

## Development
Requires Node.js 20+.

```bash
npm install
npm run dev          # http://localhost:8123/index.html, hot reload
npm run build        # production build in dist/ (static files, relative paths)
npm run preview      # serve dist/ on http://localhost:8124
npm test             # unit tests + lint + smoke test + touch test + story playthrough (uses an installed Chrome or Edge)
npm test -- --dist   # same, against the production build
```

`tests/unit.mjs` checks the pure rules in plain Node, no browser: element states (`src/sim/elements.js`)
and the save format with its v1 → v2 migration (`src/game/save-format.js`).
`tests/lint.mjs` fails if a local variable shadows a module import (a local `const S` once
captured the shared-state reads `S.x` and froze the game on the first attack).
`tests/touch.mjs` plays a phone (touch buttons, rotation) and a touchscreen laptop (mouse and
touch switching). `npm test` boots the game, plays through the key flows (new game, attack and bow, shrine, menus, cooking) and
compares a fingerprint of the generated world with `tests/fingerprint.json`. The world is built
from a seeded random sequence, so a changed fingerprint means world generation changed. If that
was intended, run `npm test -- --update` and commit the new fingerprint.
`tests/story.mjs` plays the main story from a new game to the ending: it talks to 墨衡, clears the
four trials (reloading the page halfway and continuing from the save), rides the 天风之柱 updraft
and glides onto 天轴之冠, defeats 蚀心, and checks that the ending plays and the finished save loads.
Run it alone with `node tests/story.mjs [--dist]`.
On pull requests, CI also builds the base branch and compares GL calls per frame, draw calls, shader
programs and gzipped JS size (`tests/perf-compare.mjs`); a clear increase fails the check.
`node tests/screenshot.mjs [out.png]` saves a screenshot of the hero running through the village.

## Project layout
```
index.html            page, HUD and menus (markup + CSS)
src/main.js           entry: imports every module in world-building order, runs the main loop
src/core/             util (seeded random, noise, S shared state, fn late-bound calls),
                      renderer, state (player/quest/day state), hud, particles, audio
src/sim/              pure game rules with no three.js or DOM (elements; gear: weapons, wear,
                      fusing; atlas: the stage-2 world's data; squad: camp tactics; story: stage-3 quests,
                      bosses and companions; weather: fronts, climates, lightning and music
                      pieces), unit tested in Node
src/world/            terrain, sky, water, grass, colliders, things (registry of every physical
                      object), vegetation, structures (houses), breakables, points of interest,
                      updrafts, sky islands, shrines, props, physics, elemental (element runtime),
                      timber (loose planks and logs for 缀合); zones (lazy building), frontier
                      (stage-2 trials, sky chain, chasms, camps, 星籽) and darklayer (地脉暗层),
                      which load after game/shrine-flow
src/player/           player, input, camera, locomotion, animation
src/combat/           enemies, arrows, abilities (织光手甲), boss 蚀心
src/game/             NPCs, items & cooking, shrine flow, day/night, save (v2 format, migrates
                      v1 saves on load), title/story flow,
                      quality, touch controls; quests (stage 3: new people, side quests,
                      岩冠巨像 and 渊瞳, companions) and weather (stage 4: rain, snow, sand,
                      lightning, light, fog and the music piece), which load last
src/ui/               HUD rendering, menus, map
src/render/           procedural models, glTF loading, skinned characters, village kit, post effects
vendor/               three.js r170 + addons, Rapier (bundled copies)
public/assets/        glTF models (JSON with embedded buffers)
tests/                unit, lint, smoke, touch and story tests; perf (+ CI comparison), profile and
                      screenshot helpers
```

Modules are evaluated in the order `src/main.js` imports them, which is the order the world is
built in. A module may import only from modules earlier in that list. When an earlier module has
to call into a later one, the later module registers the function on `fn` (see `src/core/util.js`)
and the caller uses `fn.name(...)`. Values that several modules write live on `S`.

3D assets ship as glTF JSON with embedded buffers (`public/assets/*.json`) so that hosts which won't
serve `.glb` files can still load them.

## Credits
See [public/CREDITS.txt](public/CREDITS.txt):
- Character rig, animations and village kit: Quaternius (CC0).
- Rendering: three.js (MIT).
- Physics: Rapier (Apache-2.0).

## Deployment

Live site: https://tianzhou.lightos.wiki/ — deployed on Cloudflare as a static-assets-only Worker `tianzhou`, configured in `cloudflare.config.ts`.

```
npm run build
npx cf deploy ./dist --force
```

Cache headers live in `public/_headers`: `js/` is cached immutably for a year; everything else revalidates with the origin.
After deploying, verify the phone controls: `node tests/touch.mjs --url=https://tianzhou.lightos.wiki/ --gpu`.

The old address https://43.143.236.182/tianzhou/ was retired on 2026-12-16 and now 301-redirects to the new domain. Saves live in the browser's localStorage, scoped per domain, so progress on the old address does not carry over automatically.
