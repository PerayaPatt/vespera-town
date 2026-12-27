# Vespera Town

A small low-poly seaside town you can walk through in the browser, from day to night.
Built with [Three.js](https://threejs.org). Everything is static: no build step and no server code.

![Top view of the town](map.jpg)

## Controls

| | Computer | Phone |
|---|---|---|
| Walk | WASD or arrow keys, Shift to run | Drag on the left side, further to run |
| Look | Mouse (Esc frees it) | Drag on the right side |
| Time of day | Slider, Q / E or mouse wheel | Slider |
| Let time pass | Play button or F | Play button |
| Full map, click a place to go there | M or click the small map | Tap the small map |
| Back to the first view | "First view" button or B | "First view" button |
| Turn and zoom the whole town, before you walk in | Drag, mouse wheel | Drag, pinch |

## Run it on your computer

The code uses JavaScript modules, so opening `index.html` directly will not work.
Start a small local server in this folder:

```
python -m http.server 8000
```

Then open http://localhost:8000. An internet connection is needed, because Three.js and the fonts load from a CDN.

## Files

| File | What it does |
|---|---|
| `index.html` | Page, styles, buttons and the Three.js version |
| `js/main.js` | Scene setup, walking, input and the main loop |
| `js/layout.js` | Town plan: shore, hills, squares, streets, ground height and what blocks the way |
| `js/town.js` | Houses, cathedral, harbour, lamps and cafes |
| `js/nature.js` | Terrain, trees, rocks, boats and birds |
| `js/sky.js` | Sky, sun, moon, clouds and sea |
| `js/lights.js` | Night lighting |
| `js/map.js` | Small map and full map |
| `js/orbit.js` | First view, turning and zooming the whole town |
| `js/util.js` | Random numbers, noise and the mesh builder |

## Easy things to change

- Starting time: `hour` in `state`, in `js/main.js`
- How high a step the visitor can climb: `STEP` (in metres), in `js/main.js`
- How long the town waits before it goes back to the first view: `REST` (in seconds), in `js/orbit.js`
- Streets: the `lane(...)` lines in `js/layout.js`
- Squares: the `square(...)` lines in `js/layout.js`
- House, roof and shutter colours: the lists at the top of `js/town.js`
- A different arrangement of houses: the number in `makeRandom(20)` in `js/town.js`
