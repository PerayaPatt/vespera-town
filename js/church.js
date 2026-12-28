// The stonework of the cathedral: portals, coloured windows, buttresses, cornices and the ribs of the dome.
// town.js builds the plain body. Every part here is drawn in the frame of the church, or of a wall that faces +z.
import { shade } from './util.js';

const TAU = Math.PI * 2, PALE = '#f8efdc', SAND = '#dcc9a4', ROSE = '#c98f7a', SOFT = '#b9c0b0', LEAD = '#6f9490', GOLD = '#f2c14e', OAK = '#6a4128';
const PANES = ['#2f74a8', '#c64a3e', '#e3ac3c', '#3f9478'];
const STAINED = 1.2;                           // this glow lights a window in its own colour

// The outline of an opening with a round top, from the right foot over the top to the left foot.
const arch = (x, y, w, h) => [[x + w / 2, y], ...Array.from({ length: 9 }, (_, i) => [x + (Math.cos((i / 8) * Math.PI) * w) / 2, y + h + (Math.sin((i / 8) * Math.PI) * w) / 2]), [x - w / 2, y]];
const circle = (x, y, r, n = 16) => Array.from({ length: n + 1 }, (_, i) => [x + Math.cos((i / n) * TAU) * r, y + Math.sin((i / n) * TAU) * r]);
function fill(b, outline, z, color, glow = 0) {
  for (let i = 1; i < outline.length - 1; i++) b.tri([...outline[0], z], [...outline[i], z], [...outline[i + 1], z], color, glow);
}
// A raised band between an inner and an outer outline.
function band(b, inner, outer, z, deep, color) {
  for (let i = 1; i < inner.length; i++) {
    const [p, q, r, s] = [inner[i - 1], inner[i], outer[i], outer[i - 1]], at = (o, k) => [...o, z + k];
    b.quad(at(p, deep), at(s, deep), at(r, deep), at(q, deep), color);
    b.quad(at(s, deep), at(s, 0), at(r, 0), at(r, deep), shade(color, 0.96));
    b.quad(at(p, 0), at(p, deep), at(q, deep), at(q, 0), shade(color, 0.9));
  }
}
const archBand = (b, x, y, z, w, h, wide, deep, color) => band(b, arch(x, y, w, h), arch(x, y, w + wide * 2, h), z, deep, color);
const ring = (b, x, y, z, r, wide, deep, color, n) => band(b, circle(x, y, r, n), circle(x, y, r + wide, n), z, deep, color);
// A straight beam from one point to another, closed on all sides.
function strip(b, [x0, y0], [x1, y1], z, wide, deep, color) {
  const d = Math.hypot(x1 - x0, y1 - y0), u = (-(y1 - y0) / d) * wide / 2, v = ((x1 - x0) / d) * wide / 2;
  const ends = [[x0 + u, y0 + v], [x0 - u, y0 - v], [x1 - u, y1 - v], [x1 + u, y1 + v]], front = ends.map((p) => [...p, z + deep]), back = ends.map((p) => [...p, z]);
  b.quad(...front, color);
  b.quad(...[...back].reverse(), color);
  for (let i = 0; i < 4; i++) { const k = (i + 1) % 4; b.quad(front[i], back[i], back[k], front[k], shade(color, 0.94)); }
}
// The two sloping edges of a gable.
function gable(b, half, y0, y1, z, wide, deep, color) {
  strip(b, [half, y0], [0, y1], z, wide, deep, color);
  strip(b, [0, y1], [-half, y0], z, wide, deep, color);
}
function cross(b, x, y, z, size) {
  b.box(x, y, z, size * 0.14, size, size * 0.14, GOLD);
  b.box(x, y + size * 0.6, z, size * 0.6, size * 0.14, size * 0.14, GOLD, 0, true);
}

// A coloured window: panes in rows, a bar in the middle and a stone frame.
function stainedWindow(b, x, y, z, w, h, frame = 0.2) {
  fill(b, arch(x, y, w, h), z + 0.03, PANES[0], STAINED);
  const rows = Math.max(2, Math.round(h / 0.8)), tall = h / rows;
  for (let i = 0; i < rows; i++) for (const s of [-1, 1]) b.panel(x + (s * w) / 4, y + i * tall, z + 0.04, w / 2, tall, PANES[(i + (s > 0 ? 1 : 3)) % 4], STAINED);
  b.panel(x, y, z + 0.06, 0.07, h + w / 2, PALE);
  for (let i = 1; i <= rows; i++) b.panel(x, y + i * tall - 0.03, z + 0.05, w, 0.06, PALE);
  archBand(b, x, y, z, w, h, frame, 0.16, PALE);
  b.box(x, y - 0.2, z + 0.12, w + frame * 3, 0.2, 0.36, PALE, 0, true);
}
// A door set back behind a stack of arches, with a picture of a star above it and a small gable on top.
function portal(b, x, w, h, arches) {
  const n = arches.length, edge = w + 2 * arches.reduce((sum, a) => sum + a[0], 0), top = h + edge * 0.88 + 0.1, half = top - h - 0.35;
  for (const s of [-1, 1]) {
    b.panel(x + (s * w) / 4, 0, 0.05, w / 2 - 0.05, h, OAK);
    for (let i = 0; i < 3; i++) b.panel(x + (s * w) / 4, 0.4 + (i * h) / 3, 0.06, w / 2 - 0.3, h / 3 - 0.3, shade(OAK, 1.25));
    b.gem(x + s * 0.16, h * 0.42, 0.1, 0.07, GOLD);
  }
  b.panel(x, 0, 0.045, w, h, '#2e2019');
  fill(b, arch(x, h, w, 0), 0.05, '#34608a', STAINED);
  b.gem(x, h + w * 0.2, 0.1, w * 0.12, GOLD);
  b.box(x, h - 0.12, 0.1, w, 0.24, 0.16, PALE, 0, true);
  let wide = w;
  arches.forEach(([step, color], i) => { archBand(b, x, 0, 0, wide, h, step, 0.14 + (0.4 * (i + 1)) / n, color); wide += step * 2; });
  b.at(x, 0, 0, 0, () => {
    b.tri([-half, h + 0.35, 0.03], [half, h + 0.35, 0.03], [0, top, 0.03], ROSE);
    gable(b, half, h + 0.35, top, 0, 0.3, 0.55, PALE);
  });
  b.gem(x, top + 0.3, 0.3, 0.26, GOLD);
}
// A row of small blind arches on a ledge.
function arcade(b, x0, x1, y, n) {
  const step = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const x = x0 + (i + 0.5) * step, w = step * 0.6;
    fill(b, arch(x, y, w, 0.85), 0.05, '#66776f');
    archBand(b, x, y, 0.03, w, 0.85, step * 0.17, 0.16, PALE);
  }
  b.box((x0 + x1) / 2, y - 0.16, 0.12, x1 - x0, 0.16, 0.34, PALE, 0, true);
}
// A cornice on small stone blocks, from x0 to x1.
function cornice(b, x0, x1, y) {
  b.box((x0 + x1) / 2, y, 0.14, x1 - x0, 0.26, 0.42, PALE, 0, true);
  const n = Math.round((x1 - x0) / 0.85);
  for (let i = 0; i < n; i++) b.box(x0 + ((i + 0.5) * (x1 - x0)) / n, y - 0.28, 0.1, 0.3, 0.28, 0.24, SAND, 0, true);
}
// A pillar against the wall that gets thinner in two steps, with a point on top when tip is given.
function buttress(b, x, h, wide, deep, tip) {
  for (let i = 0, y = 0; y < h * 0.62; i++, y += 0.9) b.box(x, y, deep / 2, wide, Math.min(0.9, h * 0.62 - y), deep, i % 2 ? SOFT : PALE);
  b.box(x, h * 0.62, deep * 0.52, wide + 0.12, 0.16, deep + 0.1, PALE, 0, true);
  b.box(x, h * 0.62 + 0.16, deep * 0.3, wide * 0.8, h * 0.38 - 0.16, deep * 0.6, PALE);
  if (tip) { b.column(x, h, deep * 0.3, wide * 0.62, 0, tip, 4, PALE, 0, Math.PI / 4); b.gem(x, h + tip, deep * 0.3, 0.13, GOLD); }
  else b.box(x, h, deep * 0.32, wide, 0.16, deep * 0.72, SAND, 0, true);
}

// A small round window with eight coloured panes.
function oculus(b, y, z, r) {
  const at = (i) => [Math.cos((i / 8) * TAU) * r, y + Math.sin((i / 8) * TAU) * r, z];
  for (let i = 0; i < 8; i++) b.tri([0, y, z], at(i), at(i + 1), PANES[i % 4], STAINED);
  fill(b, circle(0, y, r * 0.38, 8), z + 0.02, PANES[2], STAINED);
  ring(b, 0, y, z, r * 0.36, 0.07, 0.05, PALE, 8);
  ring(b, 0, y, z - 0.03, r - 0.03, 0.2, 0.24, ROSE);
}
function roseWindow(b, y) {
  const n = 12, at = (i, r) => [Math.cos((i / n) * TAU) * r, y + Math.sin((i / n) * TAU) * r];
  for (let i = 0; i < n; i++) {
    const [p, q] = [at(i, 2), at(i + 1, 2)];
    b.tri([0, y, 0.05], [...p, 0.05], [...q, 0.05], PANES[i % 4], STAINED);
    fill(b, circle(...at(i + 0.5, 1.62), 0.26, 8), 0.07, PANES[(i + 2) % 4], STAINED);
    ring(b, ...at(i + 0.5, 1.62), 0.05, 0.24, 0.07, 0.05, PALE, 8);
    strip(b, at(i, 0.5), at(i, 2), 0.05, 0.09, 0.07, PALE);
  }
  fill(b, circle(0, y, 0.5, 12), 0.08, PANES[2], STAINED);
  ring(b, 0, y, 0.05, 0.46, 0.13, 0.12, PALE, 12);
  ring(b, 0, y, 0, 2, 0.3, 0.42, PALE, 24);
  ring(b, 0, y, 0, 2.3, 0.22, 0.24, ROSE, 24);
}
function front(b) {
  portal(b, 0, 2.6, 3.4, [[0.22, SAND], [0.22, ROSE], [0.26, PALE]]);
  for (const x of [-7.8, 7.8]) portal(b, x, 1.7, 2.6, [[0.17, ROSE], [0.2, PALE]]);
  for (const s of [-1, 1]) {
    arcade(b, s < 0 ? -9.6 : 6.2, s < 0 ? -6.2 : 9.6, 5.85, 4);
    arcade(b, s < 0 ? -5 : 2.4, s < 0 ? -2.4 : 5, 5.85, 3);
    stainedWindow(b, s * 3.85, 8.8, 0.02, 0.9, 2.6);
  }
  roseWindow(b, 10.45);
  // The big gable with a round window.
  b.tri([6.3, 13.5, -0.05], [-6.3, 13.5, -0.05], [0, 18, -0.05], SAND);       // its back, seen from the mountain
  gable(b, 6.2, 13.6, 18.1, -0.1, 0.4, 0.6, PALE);
  oculus(b, 15.3, 0.06, 0.75);
  for (const s of [-1, 1]) for (const t of [0.28, 0.52, 0.76]) b.gem(s * 6.2 * (1 - t), 13.95 + 4.5 * t, 0.2, 0.2, PALE);
  cross(b, 0, 18.1, 0.25, 1.7);
  for (const [x, h] of [[-10.2, 11.2], [-5.6, 17.2], [5.6, 17.2], [10.2, 11.2]]) b.gem(x, h, 0.1, 0.17, GOLD);
}

export function decorateDome(b, z) {
  const spot = (a, r, y) => [Math.sin(a) * r, y, z + Math.cos(a) * r];
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU, corner = a + TAU / 16;
    b.at(...spot(a, 6.12, 0), a, () => { if (k) stainedWindow(b, 0, 14.15, 0, 1.3, 1.95); cornice(b, -2.5, 2.5, 17.7); });     // the roof of the nave covers the front one
    b.column(...spot(corner, 6.6, 12), 0.34, 0.3, 6.2, 6, SAND);
    // A stone rib that follows the curve of the dome up to the lantern.
    for (let j = 0; j < 7; j++) {
      const at = (i, side) => { const t = (i / 7) * (Math.PI / 2) * 0.94, r = 6.62 * Math.cos(t), w = (0.26 - i * 0.018) * side; return [Math.sin(corner) * r + Math.cos(corner) * w, 18.72 + 7.72 * Math.sin(t), z + Math.cos(corner) * r - Math.sin(corner) * w]; };
      b.quad(at(j, -1), at(j, 1), at(j + 1, 1), at(j + 1, -1), PALE);
    }
    b.at(...spot(a, 0.97, 0), a, () => { fill(b, arch(0, 26.4, 0.42, 1.1), 0.02, PANES[2], STAINED); });
    b.column(...spot(a, 1.35, 25.9), 0.09, 0.09, 0.75, 4, PALE);
  }
  b.column(0, 25.75, z, 1.55, 1.55, 0.2, 8, SAND);
  b.column(0, 28.1, z, 1.1, 1.4, 0.22, 8, PALE);
  b.gem(0, 30.4, z, 0.4, GOLD);
  cross(b, 0, 30.6, z, 1.5);
}

// The end wall of an arm of the church, with three windows and a gable.
function armEnd(b) {
  stainedWindow(b, 0, 2.5, 0, 2, 4, 0.3);
  for (const x of [-3.2, 3.2]) stainedWindow(b, x, 3, 0, 0.9, 2.8);
  for (const x of [-5.1, 5.1]) b.at(0, 0.3, 0, 0, () => buttress(b, x, 10, 0.9, 0.6, 2));
  cornice(b, -4.6, 4.6, 9.75);
  gable(b, 5.7, 10.1, 13.1, 0.02, 0.34, 0.4, PALE);
  oculus(b, 11.15, 0.05, 0.6);
  cross(b, 0, 13.1, 0.2, 1.2);
}

// Buttresses along the sides, in the frame of the church. People bump into them.
export const BUTTRESSES = [-1, 1].flatMap((s) => [0.4, 5.25, 9.75, 14.4].map((z) => [s * 10.3, z]));
export function decorateChurch(b) {
  b.at(0, 0.3, 15.35, 0, () => front(b));
  for (const s of [-1, 1]) {
    b.at(s * 10, 0.3, 0, (s * Math.PI) / 2, () => {              // aisles: x runs along the church here
      for (const z of [3, 7.5, 12]) stainedWindow(b, -s * z, 1.9, 0, 1.3, 2.6);
      for (const z of [0.4, 5.25, 9.75, 14.4]) buttress(b, -s * z, 7, 0.75, 0.7);
      cornice(b, s < 0 ? -1 : -15, s < 0 ? 15 : 1, 6.9);
    });
    b.at(s * 5.5, 0, 0, (s * Math.PI) / 2, () => {               // the nave above the aisle roofs
      for (const z of [2.5, 6, 9.5, 13]) stainedWindow(b, -s * z, 10.7, 0, 0.8, 1.5, 0.15);
      cornice(b, s < 0 ? -0.5 : -15, s < 0 ? 15 : 0.5, 13.3);
    });
    b.at(s * 9.6, 0, -12.5, Math.PI, () => stainedWindow(b, 0, 2.9, 0, 1.3, 3.6));
  }
  for (const [x, z, turn] of [[12.5, -7, Math.PI / 2], [-12.5, -7, -Math.PI / 2], [0, -15.3, Math.PI]]) b.at(x, 0, z, turn, () => armEnd(b));
  // The crossing: a cornice on every side, a small point on every corner, and cornices along the side arms.
  for (let i = 0; i < 4; i++) b.at(0, 0, -7, (i * Math.PI) / 2, () => {
    b.at(0, 0, 6.6, 0, () => cornice(b, -6.6, 6.6, 13.54));
    if (i % 2 === 0) b.at(0, 0, 5.5, 0, () => { cornice(b, -12.5, -6.6, 9.75); cornice(b, 6.6, 12.5, 9.75); });
    b.column(6.2, 14.05, 6.2, 0.5, 0.45, 0.35, 4, PALE, 0, Math.PI / 4);
    b.column(6.2, 14.4, 6.2, 0.45, 0, 1.1, 4, PALE, 0, Math.PI / 4);
    b.gem(6.2, 15.5, 6.2, 0.11, GOLD);
  });
}

export function decorateTower(b) {
  for (let i = 0; i < 4; i++) b.at(0, 0, 0, (i * Math.PI) / 2, () => b.at(0, 0, 2.7, 0, () => {
    for (const x of [-2.4, 2.4]) b.box(x, 0, 0, 0.62, 31.5, 0.24, PALE);
    for (const [y, xs, w, h] of [[25.5, [-1.3, 0, 1.3], 0.8, 3], [18, [-0.75, 0.75], 0.8, 2.6], [11, [0], 0.8, 2.4]]) {
      for (const x of xs) archBand(b, x, y, 0.03, w, h, 0.2, 0.2, PALE);
      b.box(0, y - 0.45, 0.1, 4.2, 0.25, 0.4, PALE, 0, true);
    }
    for (const x of [-1.3, 0, 1.3]) { b.column(x, 27.3, 0.14, 0.27, 0.12, 0.6, 6, '#c9a04a'); b.gem(x, 27.28, 0.14, 0.09, '#8a6a30'); }
    for (const y of [10, 17, 24.4]) cornice(b, -2.8, 2.8, y);
    cornice(b, -3, 3, 31.25);
    for (let x = -2; x <= 2; x += 0.8) b.box(x, 32.1, 0.2, 0.22, 0.7, 0.22, PALE);
    b.box(0, 32.8, 0.2, 5, 0.16, 0.32, PALE, 0, true);
  }));
  cross(b, 0, 37.7, 0, 1.6);
}
