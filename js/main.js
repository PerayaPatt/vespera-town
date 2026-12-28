// Puts the world together, moves the visitor, and runs the controls.
import * as THREE from 'three';
import { clamp, lerp } from './util.js';
import { TOWN, PIER, VIEWPOINT, LIGHTHOUSE, HAMLET, SUMMIT, NORTH, fromFrame, walkHeight, isBlocked, hitsPost } from './layout.js';
import { uniforms, bakeLights, makeMaterial, makeHalos } from './lights.js';
import { buildTown, buildTrail } from './town.js';
import { buildTerrain, buildPlants, buildDriftwood, buildBoats, buildBirds } from './nature.js';
import { buildFlocks } from './birds.js';
import { buildSky } from './sky.js';
import { buildMap } from './map.js';
import { buildOrbit } from './orbit.js';

const $ = (id) => document.getElementById(id);
const touch = matchMedia('(pointer: coarse)').matches;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const EYE = 1.7, WALK = 4.4, RUN = 9.5, STEP = 0.9;   // STEP: how high a visitor can climb at once

// ---------- Scene ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.12, 3600);
camera.rotation.order = 'YXZ';

const material = makeMaterial();
const solid = (geometry) => {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
};
const town = solid(buildTown());
const plants = buildPlants(material, touch);      // also lays the mountain trail, so the ground is drawn after it
solid(buildTerrain());
const trail = solid(buildTrail());
solid(buildDriftwood());
scene.add(plants);
const boats = buildBoats(material), birds = buildBirds();
const flocks = buildFlocks(material, plants, touch);
scene.add(boats.group, birds.mesh, flocks.group);
bakeLights();
const halos = makeHalos();
scene.add(halos);
const sky = buildSky(scene, touch);

// ---------- Places ----------
const facing = (x, z, tx, tz) => Math.atan2(x - tx, z - tz);
const [pierX, pierZ] = fromFrame(PIER, 0, PIER.to - 2);
const lookD = Math.hypot(TOWN.x - VIEWPOINT.x, TOWN.z - VIEWPOINT.z), lookX = (TOWN.x - VIEWPOINT.x) / lookD, lookZ = (TOWN.z - VIEWPOINT.z) / lookD;
export const PLACES = {
  pier: { x: pierX, z: pierZ, yaw: facing(pierX, pierZ, -14, -60), pitch: 0.12 },
  harbour: { x: 23.5, z: -43.5, yaw: facing(23.5, -43.5, -30, -56), pitch: 0.12 },
  breakwater: { x: -45, z: 17, yaw: facing(-45, 17, -30, 44), pitch: -0.08 },
  square: { x: -46.5, z: -52, yaw: facing(-46.5, -52, -63, -75), pitch: 0.3 },
  lookout: { x: VIEWPOINT.x + lookX * 6.6, z: VIEWPOINT.z + lookZ * 6.6, yaw: facing(VIEWPOINT.x, VIEWPOINT.z, TOWN.x, TOWN.z - 4), pitch: -0.12 },
  lighthouse: { x: LIGHTHOUSE.x + 2, z: LIGHTHOUSE.z - 12, yaw: facing(LIGHTHOUSE.x, LIGHTHOUSE.z, TOWN.x - 30, TOWN.z), pitch: 0 },
  beach: { x: -290, z: -74, yaw: facing(-290, -74, LIGHTHOUSE.x - 15, LIGHTHOUSE.z), pitch: 0.05 },
  summit: { x: SUMMIT.x, z: SUMMIT.z + 5.3, yaw: facing(SUMMIT.x, SUMMIT.z, TOWN.x, TOWN.z), pitch: -0.14 },
  hamlet: { x: HAMLET.x + 3, z: HAMLET.z + 4, yaw: facing(HAMLET.x, HAMLET.z, TOWN.x, TOWN.z), pitch: 0.05 },
};

// ---------- State ----------
const state = { hour: 19.55, auto: false, walking: false, x: PLACES.pier.x, z: PLACES.pier.z, yaw: PLACES.pier.yaw, pitch: PLACES.pier.pitch, eye: 0, time: 0 };
const move = { x: 0, z: 0 }, keys = new Set(), stick = { x: 0, z: 0 };

function setHour(hour) {
  state.hour = ((hour % 24) + 24) % 24;
  if (sky.setHour(state.hour)) renderer.shadowMap.needsUpdate = true;
  const minutes = Math.floor(state.hour * 60 + 0.5) % 1440;
  $('clock').textContent = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  $('hour').value = state.hour;
  $('hour').setAttribute('aria-valuetext', $('clock').textContent);
  birds.material.color.copy(sky.sun.color).lerp(new THREE.Color('#ffffff'), 0.5).multiplyScalar(lerp(1, 0.22, uniforms.uNight.value));
}
function setAuto(on) {
  state.auto = on;
  $('auto').setAttribute('aria-pressed', on);
  $('auto').title = $('auto').ariaLabel = on ? 'Pause time' : 'Let time pass';
}
function goTo(name) {
  Object.assign(state, PLACES[name]);
  state.eye = walkHeight(state.x, state.z) + EYE;
}
function startWalking() {
  state.walking = true;
  orbit.reset();
  document.body.classList.add('walking');
  state.eye = walkHeight(state.x, state.z) + EYE;
}

// Back to the opening shot. The visitor keeps their place in town for later.
function leaveTown() {
  state.walking = false;
  keys.clear();
  stick.x = stick.z = move.x = move.z = 0;
  if (document.pointerLockElement) document.exitPointerLock();
  orbit.reset();
  document.body.classList.remove('walking');
  $('places').hidden = true;
  $('start').textContent = 'Keep walking';
}
const firstView = () => (state.walking ? leaveTown() : orbit.back());

// ---------- Walking ----------
// A step is allowed when the ground ahead is dry, not blocked and not a cliff.
function canStep(x, z, y, distance) {
  if (x < -403 || x > 356 || z < NORTH) return false;
  const next = walkHeight(x, z);
  return next > 0.35 && Math.abs(next - y) < STEP + 0.95 * distance && !isBlocked(x, z) && !hitsPost(x, z);
}
const key = (...names) => names.some((n) => keys.has(n));
const keySide = () => key('KeyD', 'ArrowRight') - key('KeyA', 'ArrowLeft');
const keyAhead = () => key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown');
const isFast = () => key('ShiftLeft', 'ShiftRight');
function walk(dt) {
  let side = keySide() + stick.x, ahead = keyAhead() + stick.z;
  const size = Math.hypot(side, ahead);
  if (size > 1) { side /= size; ahead /= size; }
  const speed = isFast() || Math.hypot(stick.x, stick.z) > 0.96 ? RUN : WALK;
  const s = Math.sin(state.yaw), c = Math.cos(state.yaw), ease = 1 - Math.exp(-dt * 10);
  move.x += ((side * c - ahead * s) * speed - move.x) * ease;
  move.z += ((-side * s - ahead * c) * speed - move.z) * ease;

  const dist = Math.hypot(move.x, move.z) * dt;
  if (dist > 0.0005) {
    const y = walkHeight(state.x, state.z), dir = Math.atan2(move.x, move.z);
    // Slide along walls: try straight on, then turn away little by little.
    for (const turn of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.35, -1.35]) {
      const a = dir + turn, d = dist * Math.cos(turn), sx = Math.sin(a), sz = Math.cos(a);
      if (canStep(state.x + sx * d, state.z + sz * d, y, d) && canStep(state.x + sx * (d + 0.4), state.z + sz * (d + 0.4), y, d + 0.4)) {
        state.x += sx * d; state.z += sz * d;
        break;
      }
    }
  }
  const target = walkHeight(state.x, state.z) + EYE;
  state.eye += (target - state.eye) * (1 - Math.exp(-dt * 12));
}

// ---------- Input ----------
const view = $('view');
const orbit = buildOrbit(camera, view, [town.geometry, trail.geometry], plants, calm, () => !state.walking);
const look = (dx, dy, k) => {
  state.yaw -= dx * k;
  state.pitch = clamp(state.pitch - dy * k, -1.4, 1.4);
};
const isLocked = () => document.pointerLockElement === view;
async function lockPointer() {
  if (touch || !view.requestPointerLock) return;
  try { await view.requestPointerLock(); } catch { /* dragging still works */ }
}
function openMap() {
  const wasLocked = isLocked();
  keys.clear();
  stick.x = stick.z = 0;
  $('places').hidden = true;
  if (wasLocked) document.exitPointerLock();
  map.open(state);
  $('map').addEventListener('close', () => { if (wasLocked) lockPointer(); }, { once: true });
}
addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'KeyB' && !map.isOpen) return firstView();
  if (state.walking && e.code === 'KeyM' && !e.repeat) return map.isOpen ? map.close() : openMap();
  if (map.isOpen) return;
  if (e.target.id === 'hour' && e.code.startsWith('Arrow')) return;
  if (/^(Arrow|Key[WASD]$)/.test(e.code)) e.preventDefault();
  keys.add(e.code);
  if (state.walking && e.code === 'KeyF' && !e.repeat) setAuto(!state.auto);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
document.addEventListener('mousemove', (e) => { if (isLocked()) look(e.movementX, e.movementY, 0.0021); });
view.addEventListener('wheel', (e) => { e.preventDefault(); if (state.walking) setHour(state.hour + clamp(e.deltaY, -120, 120) * 0.0015); }, { passive: false });

const pointers = new Map();
view.addEventListener('pointerdown', (e) => {
  $('places').hidden = true;
  if (!state.walking || isLocked()) return;
  const useStick = e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.45 && e.clientY > innerHeight / 2 && ![...pointers.values()].some((p) => p.stick);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, stick: useStick, moved: 0 });
  try { view.setPointerCapture(e.pointerId); } catch { /* optional */ }
  if (useStick) {
    $('stick').style.translate = `${e.clientX}px ${e.clientY}px`;
    $('stick').classList.add('on');
  }
});
view.addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId);
  if (!p || isLocked()) return;
  if (p.stick) {
    const dx = (e.clientX - p.x0) / 52, dy = (e.clientY - p.y0) / 52, k = Math.max(1, Math.hypot(dx, dy));
    stick.x = dx / k; stick.z = -dy / k;
    $('knob').style.translate = `${stick.x * 40}px ${-stick.z * 40}px`;
  } else {
    p.moved += Math.abs(e.clientX - p.x) + Math.abs(e.clientY - p.y);
    look(e.clientX - p.x, e.clientY - p.y, e.pointerType === 'mouse' ? 0.0032 : 0.0052);
  }
  p.x = e.clientX; p.y = e.clientY;
});
const release = (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  pointers.delete(e.pointerId);
  if (p.stick) {
    stick.x = stick.z = 0;
    $('stick').classList.remove('on');
    $('knob').style.translate = '0 0';
  } else if (e.type === 'pointerup' && e.pointerType === 'mouse' && p.moved < 5) lockPointer();
};
view.addEventListener('pointerup', release);
view.addEventListener('pointercancel', release);
document.addEventListener('pointerlockchange', () => document.body.classList.toggle('locked', isLocked()));

$('hour').addEventListener('input', (e) => { setAuto(false); setHour(Math.min(23.99, +e.target.value)); });
$('auto').addEventListener('click', () => setAuto(!state.auto));
$('go').addEventListener('click', () => { $('places').hidden = !$('places').hidden; });
$('places').addEventListener('click', (e) => {
  const name = e.target.closest('button')?.dataset.place;
  if (!name) return;
  goTo(name);
  if (!state.walking) startWalking();
  $('places').hidden = true;
});
$('mini').addEventListener('click', openMap);
$('back').addEventListener('click', firstView);
$('start').addEventListener('click', () => { startWalking(); lockPointer(); });

// ---------- Loop ----------
let ratio = Math.min(devicePixelRatio, touch ? 1.6 : 2);
function resize() {
  const w = view.parentElement.clientWidth, h = view.parentElement.clientHeight;
  renderer.setPixelRatio(ratio);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w < h ? 74 : 62;
  camera.updateProjectionMatrix();
  halos.material.uniforms.uScale.value = (h * ratio) / (2 * Math.tan((camera.fov * Math.PI) / 360));
}
new ResizeObserver(resize).observe(view.parentElement);

function step(dt) {
  if (!calm || state.walking) state.time += dt;
  if (state.walking) {
    const turn = (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0);
    if (turn) { setAuto(false); setHour(state.hour + turn * dt * 1.6); }
    walk(dt);
    camera.position.set(state.x, state.eye, state.z);
    camera.rotation.set(state.pitch, state.yaw, 0);
    map.update(state);
  } else {
    const pace = isFast() ? 2 : 1;
    orbit.update(state.time, dt, keySide() * pace, keyAhead() * pace);
  }
  if (state.auto) setHour(state.hour + dt * 0.12);
  uniforms.uTime.value = state.time;
  boats.update(state.time);
  birds.update(state.time);
  flocks.update(calm && !state.walking ? 0 : dt, state.walking ? { x: state.x, y: state.eye, z: state.z } : null, camera.position);
  sky.update(state.time, camera);
}

// Lower the resolution a little when a device cannot keep up.
let slow = 0, frames = 0;
function watchSpeed(ms) {
  slow += ms;
  if (++frames < 50) return;
  if (slow / frames > 30 && ratio > 0.8) { ratio = Math.max(0.8, ratio * 0.82); resize(); }
  slow = frames = 0;
}
let last = performance.now();
function loop(now) {
  if (city.paused) return;
  requestAnimationFrame(loop);
  const ms = Math.max(0, now - last);      // the first frame may carry a time from before the start
  last = now;
  if (ms < 250) watchSpeed(ms);
  step(Math.min(ms / 1000, 0.05));
  renderer.render(scene, camera);
}

// The map has no time of day: it is drawn without sun, shadows and sky. begin() brings them back.
sky.plain(true);
birds.mesh.visible = flocks.group.visible = false;
const map = buildMap(renderer, scene, PLACES, goTo);
sky.plain(false);
birds.mesh.visible = flocks.group.visible = true;

function begin() {
  resize();
  setHour(state.hour);
  renderer.shadowMap.needsUpdate = true;
  setAuto(state.auto);
  step(0);
  document.body.classList.add('ready');
  last = performance.now();
  requestAnimationFrame(loop);
}
// Handy in the browser console: city.goTo('lookout'), city.setHour(20)
export const city = { state, keys, setHour, goTo, startWalking, step, camera, renderer, scene, flocks, paused: false, draw: () => renderer.render(scene, camera) };
window.city = city;
begin();
