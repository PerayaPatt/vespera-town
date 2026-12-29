// The town seen from outside.
// Mouse: drag or press WASD to move over it, drag with the middle button to turn it, scroll to zoom.
// Touchpad: two fingers turn it, pinch to zoom.
// Touch: one finger moves over it, two fingers turn it and zoom.
// When nobody touches anything for a while, it glides back to the first view.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './util.js';
import { TOWN, terrainHeight } from './layout.js';

const REST = 60;                       // seconds without input before the first view comes back
const BACK = 4;                        // seconds it takes to get there
const NEAREST = 60, FARTHEST = 340;    // metres from the point that the camera looks at
const STEEPEST = 1.4;                  // how far the view can tilt, in radians
const LOOK = { west: -240, east: 240, north: -320, south: 80 };       // where that point can be
const LAND = { west: -372, east: 384, north: -432, south: 324 };      // where the camera can be

// Height of the hills, houses and trees for every few metres. It is widened and smoothed,
// so the camera glides over things instead of through them.
function buildSkyline(buildings, plants) {
  const CELL = 6, X = LAND.west, Z = LAND.north, W = (LAND.east - X) / CELL, D = (LAND.south - Z) / CELL, wide = 3;
  let tops = new Float32Array(W * D);
  const raise = (x0, x1, z0, z1, y) => {
    for (let j = Math.max(0, Math.floor((z0 - Z) / CELL)); j <= Math.min(D - 1, Math.floor((z1 - Z) / CELL)); j++) {
      for (let i = Math.max(0, Math.floor((x0 - X) / CELL)); i <= Math.min(W - 1, Math.floor((x1 - X) / CELL)); i++) tops[j * W + i] = Math.max(tops[j * W + i], y);
    }
  };
  for (let x = X; x < X + W * CELL; x += 3) for (let z = Z; z < Z + D * CELL; z += 3) raise(x, x, z, z, terrainHeight(x, z));
  for (const { attributes: { position: { array: p } } } of buildings) for (let i = 0; i < p.length; i += 9) {
    raise(Math.min(p[i], p[i + 3], p[i + 6]), Math.max(p[i], p[i + 3], p[i + 6]), Math.min(p[i + 2], p[i + 5], p[i + 8]), Math.max(p[i + 2], p[i + 5], p[i + 8]), Math.max(p[i + 1], p[i + 4], p[i + 7]));
  }
  const m = new THREE.Matrix4(), box = new THREE.Box3();
  for (const mesh of plants.children) {
    mesh.geometry.computeBoundingBox();
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      box.copy(mesh.geometry.boundingBox).applyMatrix4(m);
      raise(box.min.x, box.max.x, box.min.z, box.max.z, box.max.y);
    }
  }
  const around = (join, end) => {
    const old = tops;
    tops = old.map((_, k) => {
      const i = k % W, j = (k / W) | 0;
      let v = 0, n = 0;
      for (let b = Math.max(0, j - wide); b <= Math.min(D - 1, j + wide); b++) for (let a = Math.max(0, i - wide); a <= Math.min(W - 1, i + wide); a++) { v = join(v, old[b * W + a]); n++; }
      return end(v, n);
    });
  };
  around(Math.max, (v) => v);
  around((v, y) => v + y, (v, n) => v / n);
  return (x, z) => {
    const u = clamp((x - X) / CELL - 0.5, 0, W - 1.001), v = clamp((z - Z) / CELL - 0.5, 0, D - 1.001), i = u | 0, j = v | 0, k = j * W + i;
    return lerp(lerp(tops[k], tops[k + 1], u - i), lerp(tops[k + W], tops[k + W + 1], u - i), v - j);
  };
}

// calm: the visitor prefers less motion. active(): is this view on screen now?
export function buildOrbit(camera, view, buildings, plants, calm, active) {
  const skyline = buildSkyline(buildings, plants);
  const middle = new THREE.Vector3(), spot = new THREE.Vector3(), fingers = new Map();
  let mode = 'first';                       // 'first', 'free' or 'back'
  // turn and tilt in radians, far in metres, and x, y, z of the point that the camera looks at
  let pose = {}, goal = {}, start = {};
  let way = 0, touched = 0;

  const poseOf = (from, { x, y, z }) => {
    const dx = from.x - x, dy = from.y - y, dz = from.z - z, far = Math.hypot(dx, dy, dz);
    return { turn: Math.atan2(dx, dz), tilt: Math.asin(dy / far), far, x, y, z };
  };
  const setMode = (next) => {
    mode = next;
    document.body.classList.toggle('exploring', mode !== 'first');
  };
  // Take over from wherever the camera is now.
  const grab = () => {
    setMode('free');
    pose = poseOf(camera.position, pose);
    goal = { ...pose };
  };
  // Distant views stay higher up, so that the hills do not hide the town.
  const aim = (turn, tilt, zoom) => {
    goal.turn += turn;
    goal.far = clamp(goal.far * zoom, NEAREST, FARTHEST);
    goal.tilt = clamp(goal.tilt + tilt, lerp(-0.05, 0.25, smoothstep(170, 270, goal.far)), STEEPEST);
  };
  // Move over the town: metres to the right and ahead, as the camera sees it.
  const slide = (right, ahead) => {
    const s = Math.sin(pose.turn), c = Math.cos(pose.turn);
    goal.x = clamp(goal.x + right * c - ahead * s, LOOK.west, LOOK.east);
    goal.z = clamp(goal.z - right * s - ahead * c, LOOK.north, LOOK.south);
    goal.y = Math.max(middle.y, terrainHeight(goal.x, goal.z) + 4);
  };

  // Any input anywhere on the page counts as interest.
  for (const type of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'input']) addEventListener(type, () => { touched = performance.now(); }, { passive: true });

  // Over roofs and hills the camera is lifted: go on from the height that is seen, so turning works at once.
  const level = () => { goal.tilt = Math.max(goal.tilt, poseOf(camera.position, pose).tilt); };

  // Two fingers on a touchpad arrive as wheel events as well, in small uneven steps, and a pinch has ctrlKey set.
  // A mouse wheel goes in notches of 120, which some browsers divide by the scale of the screen.
  const notched = (e) => e.deltaMode || [1, devicePixelRatio].some((k) => {
    const n = (e.wheelDelta * k) / 120;
    return Math.abs(n) > 0.9 && Math.abs(n - Math.round(n)) < 0.03;
  });
  let padUntil = 0;
  view.addEventListener('wheel', (e) => {
    if (!active()) return;
    if (mode !== 'free') grab();
    const pad = e.timeStamp < padUntil;
    if (e.ctrlKey || (notched(e) && !pad)) return aim(0, 0, Math.exp(clamp(e.deltaY * (e.deltaMode ? 30 : e.ctrlKey ? 8 : 1), -150, 150) * 0.0014));
    if (!pad) level();
    padUntil = e.timeStamp + 200;
    aim(e.deltaX * 0.003, -e.deltaY * 0.0025, 1);
  }, { passive: true });
  // Safari has its own events for a pinch on a touchpad. Fingers on a screen are handled below.
  let pinch = 1;
  for (const type of ['gesturestart', 'gesturechange']) view.addEventListener(type, (e) => {
    e.preventDefault();
    if (type === 'gesturechange' && active() && !fingers.size) {
      if (mode !== 'free') grab();
      aim(0, 0, pinch / e.scale);
    }
    pinch = e.scale;
  });
  view.addEventListener('pointerdown', (e) => {
    if (!active()) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, turns: e.button === 1 });
    if (mode === 'free') level();
    try { view.setPointerCapture(e.pointerId); } catch { /* optional */ }
  });
  // How far apart two fingers are, and the direction from one to the other.
  const pair = () => {
    const [a, b] = fingers.values(), x = b.x - a.x, y = b.y - a.y;
    return { wide: Math.max(20, Math.hypot(x, y)), angle: Math.atan2(y, x) };
  };
  view.addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId);
    if (!f || !active()) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y, count = fingers.size, before = count > 1 && pair();
    if (mode !== 'free') {
      if (Math.hypot(dx, dy) < 5) return;       // a click, not a drag
      grab();
    }
    f.x = e.clientX; f.y = e.clientY;
    if (count > 1) {
      // Drag both fingers or twist them to turn, pinch to zoom.
      const now = pair(), twist = now.angle - before.angle;
      return aim(Math.atan2(Math.sin(twist), Math.cos(twist)) - (dx * 0.005) / count, (dy * 0.004) / count, before.wide / now.wide);
    }
    if (f.turns) return aim(-dx * 0.005, dy * 0.004, 1);
    // The ground follows the hand.
    const metres = (2 * pose.far * Math.tan((camera.fov * Math.PI) / 360)) / view.clientHeight;
    slide(-dx * metres, (dy * metres) / Math.max(0.35, Math.sin(pose.tilt)));
  });
  view.addEventListener('contextmenu', (e) => { if (active()) e.preventDefault(); });
  view.addEventListener('mousedown', (e) => { if (e.button === 1) e.preventDefault(); });       // no automatic scrolling
  for (const type of ['pointerup', 'pointercancel']) view.addEventListener(type, (e) => fingers.delete(e.pointerId));

  return {
    // Glide back to the first view.
    back() {
      if (mode !== 'free') return;
      setMode('back');
      start = { ...pose };
      way = calm ? 1 : 0;
    },
    // Show the first view at once.
    reset() {
      fingers.clear();
      setMode('first');
    },
    // side and ahead come from the keys: -1, 0 or 1, or more to go faster.
    update(time, dt, side = 0, ahead = 0) {
      // First view: drift slowly over the bay.
      const tall = camera.aspect < 1, a = 0.27 + Math.sin(time * 0.05) * 0.2, r = tall ? 200 : 158;
      middle.set(TOWN.x + 6, tall ? 14 : 23, TOWN.z);
      const first = poseOf(spot.set(TOWN.x + Math.sin(a) * r, 17, TOWN.z + Math.cos(a) * r), middle);
      if (side || ahead) {
        if (mode !== 'free') grab();
        slide(side * pose.far * 0.45 * dt, ahead * pose.far * 0.45 * dt);
      }
      if (mode === 'free' && performance.now() - touched > REST * 1000) this.back();
      if (mode === 'free') {
        const ease = calm ? 1 : 1 - Math.exp(-dt * 9);
        for (const k in pose) pose[k] += (goal[k] - pose[k]) * ease;
      } else {
        way = Math.min(1, way + dt / BACK);
        const t = mode === 'back' ? smoothstep(0, 1, way) : 1;
        start.turn = first.turn + Math.atan2(Math.sin(start.turn - first.turn), Math.cos(start.turn - first.turn));   // the short way round
        for (const k in first) pose[k] = t < 1 ? lerp(start[k], first[k], t) : first[k];
        if (mode === 'back' && t === 1) setMode('first');
      }
      // Where the land ends, the camera comes closer instead of leaving it.
      const s = Math.sin(pose.turn), c = Math.cos(pose.turn);
      const room = Math.min((s > 0 ? LAND.east - pose.x : pose.x - LAND.west) / Math.abs(s), (c > 0 ? LAND.south - pose.z : pose.z - LAND.north) / Math.abs(c));
      const flat = Math.min(Math.cos(pose.tilt) * pose.far, room), x = pose.x + s * flat, z = pose.z + c * flat;
      camera.position.set(x, Math.max(pose.y + Math.tan(pose.tilt) * flat, skyline(x, z) + 4), z);
      camera.lookAt(pose.x, pose.y, pose.z);
    },
  };
}
