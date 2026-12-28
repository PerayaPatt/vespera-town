// The map: one picture of the real scene from straight above, taken when the page loads.
// It is shown small while walking (north is up) and complete in a popup.
import * as THREE from 'three';
import { clamp } from './util.js';

const LAND = { x: -500, z: -510, w: 925, d: 610 };      // metres covered by the picture
const FULL = { x: -430, z: -430, w: 840, d: 505 };      // the part shown in the popup; #map in index.html has the same shape
const SCALE = 2.2;                                      // pixels per metre
const NEAR = 130;                                       // metres across the small map
const LEFT = ['breakwater', 'square', 'lookout', 'hamlet', 'summit']; // names that stand left of their pin

const $ = (id) => document.getElementById(id);

function takePicture(renderer, scene) {
  const camera = new THREE.OrthographicCamera(-LAND.w / 2, LAND.w / 2, LAND.d / 2, -LAND.d / 2, 1, 1200);
  camera.position.set(LAND.x + LAND.w / 2, 1000, LAND.z + LAND.d / 2);
  camera.up.set(0, 0, -1);
  camera.lookAt(camera.position.x, 0, camera.position.z);
  renderer.setPixelRatio(1);
  renderer.setSize(LAND.w * SCALE, LAND.d * SCALE, false);
  renderer.render(scene, camera);
  const picture = document.createElement('canvas');
  picture.width = LAND.w * SCALE;
  picture.height = LAND.d * SCALE;
  picture.getContext('2d').drawImage(renderer.domElement, 0, 0);
  return picture;
}

// Paint one part of the picture.
function paint(canvas, picture, area) {
  const ratio = Math.min(devicePixelRatio, 2), w = Math.round(canvas.clientWidth * ratio), h = Math.round(canvas.clientHeight * ratio);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const q = canvas.getContext('2d'), k = w / area.w;
  q.fillStyle = '#2b6f9c';
  q.fillRect(0, 0, w, h);
  q.imageSmoothingQuality = 'high';
  q.drawImage(picture, (LAND.x - area.x) * k, (LAND.z - area.z) * k, LAND.w * k, LAND.d * k);
}
// Put something on the popup map at a point of the world.
function place(element, x, z) {
  element.style.left = `${clamp((x - FULL.x) / FULL.w, 0.02, 0.98) * 100}%`;
  element.style.top = `${clamp((z - FULL.z) / FULL.d, 0.02, 0.98) * 100}%`;
}

// places: where each name in the "Go to" menu is. visit(name) takes the visitor there.
export function buildMap(renderer, scene, places, visit) {
  const picture = takePicture(renderer, scene), popup = $('map');
  let last = '';
  for (const button of $('places').children) {
    const name = button.dataset.place, pin = document.createElement('button');
    pin.type = 'button';
    pin.className = LEFT.includes(name) ? `${name} left` : name;
    pin.innerHTML = `<span>${button.textContent}</span>`;
    place(pin, places[name].x, places[name].z);
    pin.addEventListener('click', () => { popup.close(); visit(name); });
    $('pins').append(pin);
  }
  addEventListener('resize', () => popup.open && paint($('full'), picture, FULL));
  popup.addEventListener('click', (e) => { if (e.target === popup || e.target.closest('#shut')) popup.close(); });
  return {
    get isOpen() { return popup.open; },
    open({ x, z, yaw }) {
      popup.showModal();
      paint($('full'), picture, FULL);
      place($('me'), x, z);
      $('me').style.rotate = `${-yaw}rad`;
      // On an upright phone the map is larger than the window: start where the visitor is.
      $('me').scrollIntoView({ block: 'center', inline: 'center' });
    },
    close: () => popup.close(),
    // Called on every frame; draws only when the visitor has moved.
    update({ x, z, yaw }) {
      const now = [x, z, yaw, innerWidth].join();
      if (now === last) return;
      last = now;
      paint($('near'), picture, { x: x - NEAR / 2, z: z - NEAR / 2, w: NEAR });
      $('here').style.rotate = `${-yaw}rad`;
    },
  };
}
