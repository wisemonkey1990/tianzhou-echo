# 天轴回响 · Echoes of the Sky Axle

An original open-world adventure game that runs in the browser, built with Three.js. Its world (苍垣), characters, story, outfits and UI are all original.

## Features
- An open world you can explore by climbing, gliding, swimming and rolling, with abilities you unlock (织光手甲).
- Trial shrines, enemies, a bow, a village with houses you can enter, and objects you can break.
- A day and night cycle, water reflections, post effects, and cel-shaded rendering.
- Touch controls for phones, including landscape mode.

## Running locally
The game uses ES modules, so serve it from a local web server rather than opening the file directly:

```bash
npx http-server -p 8123 -c-1 .
# open http://localhost:8123/index.html
```

## Credits
See [CREDITS.txt](public/CREDITS.txt):
- Character rig, animations and village kit: Quaternius (CC0).
- Rendering: three.js (MIT).
- Physics: Rapier (Apache-2.0).

3D assets ship as glTF JSON with embedded buffers (`assets/*.json`) so that hosts which won't serve `.glb` files can still load them.
