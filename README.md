# Vespera Town

A small low-poly seaside town you can walk through in the browser, from day to night.
Built with [Three.js](https://threejs.org). Everything is static: no build step and no server code.

![Top view of the town](map.jpg)

## Controls

| | Computer | Phone |
|---|---|---|
| Walk | WASD or arrow keys, Shift to run | Drag on the lower left, further to run |
| Look | Mouse (Esc frees it) | Drag anywhere else |
| Time of day | Slider, Q / E or mouse wheel | Slider |
| Let time pass | Play button or F | Play button |
| Full map, click a place to go there | M or click the small map | Tap the small map |
| Back to the first view | "First view" button or B | "First view" button |
| Move over the town, before you walk in | Drag, WASD or arrow keys, Shift to go faster | Drag with one finger |
| Turn the town | Drag with the middle button, or two fingers on a touchpad | Drag or twist with two fingers |
| Zoom | Mouse wheel, or pinch on a touchpad | Pinch |

## Install it as an app

Open https://perayapatt.github.io/vespera-town/ and then:

- **Chrome or Edge, computer or Android:** press "Install app" on the first view.
- **iPhone or iPad:** in Safari, press Share, then "Add to Home Screen".

The app opens without the browser bars. After the first visit the town also opens without internet, as an app or in the browser.

## Run it on your computer

The code uses JavaScript modules, so opening `index.html` directly will not work.
Start a small local server in this folder:

```
python -m http.server 8000
```

Then open http://localhost:8000. No internet connection is needed: Three.js and the fonts are in `lib/`.

## Files

| File | What it does |
|---|---|
| `index.html` | Page, styles and buttons |
| `js/main.js` | Scene setup, walking, input and the main loop |
| `js/layout.js` | Town plan: shore, hills, squares, streets, ground height and what blocks the way |
| `js/town.js` | Houses, cathedral, harbour, lamps and cafes |
| `js/nature.js` | Terrain, trees, rocks, boats and the gulls in the sky |
| `js/walls.js` | Stone walls beside lanes and squares, joined at the corners and open at the doors |
| `js/rooftops.js` | What people keep on flat roofs: beams, vines, washing and stair rooms, and a few with nothing |
| `js/church.js` | Stonework of the cathedral: portals, coloured windows, buttresses and the ribs of the dome |
| `js/birds.js` | Small birds in town and forest, and gulls by the sea, that fly up when you come close |
| `js/sky.js` | Sky, sun, moon, clouds and sea |
| `js/lights.js` | Night lighting |
| `js/map.js` | Small map and full map |
| `js/orbit.js` | First view, and turning, moving over and zooming the whole town |
| `js/app.js` | "Install app" button, and which files to keep for use without internet |
| `js/util.js` | Random numbers, noise and the mesh builder |
| `sw.js` | Opens the town from the kept files when there is no internet |
| `manifest.json`, `icons/` | Name, colours and icon of the app |
| `lib/` | Three.js 0.187.0 (minified by jsDelivr) and the fonts Figtree and Marcellus, with their licences |

## Easy things to change

- Starting time: `hour` in `state`, in `js/main.js`
- How high a step the visitor can climb: `STEP` (in metres), in `js/main.js`
- How long the town waits before it goes back to the first view: `REST` (in seconds), in `js/orbit.js`
- Streets: the `lane(...)` lines in `js/layout.js`
- Squares: the `square(...)` lines in `js/layout.js`
- House, roof and shutter colours: the lists at the top of `js/town.js`
- A different arrangement of houses: the number in `makeRandom(20)` in `js/town.js`
