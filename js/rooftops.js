// What people keep on their flat roofs. The origin is the middle of the floor; hw and hd are half its width and depth.
// The street is toward +z, where the flower pots stand, so the things here keep to the middle and the back.
import { Builder, shade } from './util.js';

const WOOD = '#7b5637', PALE = '#f6ead2', IRON = '#2c2f33', LEAVES = ['#6b8f4a', '#7fa04c', '#5d8148'];
const CLOTH = ['#ffffff', '#f3e3c3', '#c9544a', '#3b6ea5', '#e0a13f', '#7fa9a0'];

// Beams on posts over a part of the roof, sometimes with a vine on them.
function pergola(b, R, hw, hd) {
  const side = R.pick([-1, 1]), w = Math.max(1.5, hw * R.range(0.55, 0.95) - 0.4), x = side * (hw - 0.5 - w), back = -hd + 0.6, front = Math.max(back + 2, hd * R.range(-0.2, 0.45)), color = R.pick([WOOD, '#96704a', PALE]);
  for (const px of [x - w, x + w]) for (const z of [back, front]) b.box(px, 0, z, 0.12, 2.2, 0.12, color);
  for (const px of [x - w, x + w]) b.box(px, 2.2, (back + front) / 2, 0.12, 0.12, front - back + 0.5, color, 0, true);
  const n = Math.round((front - back) / 0.7), vine = R.chance(0.6);
  for (let i = 0; i <= n; i++) b.box(x, 2.32, back + (i * (front - back)) / n, w * 2 + 0.5, 0.08, 0.1, color, 0, true);
  if (vine) for (let i = 0; i < 9; i++) b.box(x + R.range(-w, w), 2.36, R.range(back, front), R.range(0.7, 1.5), R.range(0.16, 0.34), R.range(0.6, 1.1), R.pick(LEAVES), 0, true);
}
// Two or three lines with washing.
function laundry(b, R, hw, hd) {
  const lines = hd > 3.2 ? 3 : 2, w = hw - 0.6;
  for (let k = 0; k < lines; k++) {
    const z = -hd + 0.8 + (k * (hd * 1.25)) / lines;
    for (const x of [-w, w]) b.box(x, 0, z, 0.08, 1.9, 0.08, IRON);
    b.box(0, 1.82, z, w * 2, 0.025, 0.025, IRON, 0, true);
    for (let x = -w + 0.3; x < w - 0.8;) {
      const wide = R.range(0.45, 1.3), long = R.range(0.5, 1.15);
      if (R.chance(0.8) && x + wide < w) b.box(x + wide / 2, 1.83 - long, z, wide, long, 0.05, R.pick(CLOTH), 0, true);
      x += wide + R.range(0.1, 0.5);
    }
  }
}
// A parasol, two deck chairs and a small table.
function terrace(b, R, hw, hd) {
  const color = R.pick(['#c9423a', '#2f7d74', '#e0912f', '#3b6ea5']), side = R.pick([-1, 1]), x = side * hw * 0.3, z = -hd * 0.3;
  b.at(x, 0, z, R.range(0, 1), () => {
    b.column(0, 0, 0, 0.05, 0.05, 2.4, 5, PALE);
    for (let i = 0; i < 8; i++) {
      const at = (k, r, y) => [Math.sin((k * Math.PI) / 4) * r, y, Math.cos((k * Math.PI) / 4) * r], c = i % 2 ? '#fbf3e0' : color;
      b.tri(at(i, 1.35, 2.1), at(i + 1, 1.35, 2.1), [0, 2.65, 0], c);
      b.tri(at(i + 1, 1.35, 2.1), at(i, 1.35, 2.1), [0, 2.6, 0], shade(c, 0.75));
    }
  });
  for (const [dx, turn] of [[-0.75, 0.12], [0.75, -0.1]]) b.at(x + dx, 0, z + 0.3, turn, () => {
    b.box(0, 0.28, 0.25, 0.62, 0.08, 1.25, color, 0, true);
    b.quad([-0.31, 0.36, -0.35], [0.31, 0.36, -0.35], [0.31, 0.95, -0.8], [-0.31, 0.95, -0.8], color);
    b.quad([0.31, 0.3, -0.38], [-0.31, 0.3, -0.38], [-0.31, 0.9, -0.84], [0.31, 0.9, -0.84], shade(color, 0.7));
    for (const lx of [-0.27, 0.27]) for (const lz of [-0.3, 0.8]) b.box(lx, 0, lz, 0.05, 0.3, 0.05, WOOD);
  });
  b.column(x - side * 1.9, 0, z, 0.35, 0.35, 0.55, 8, PALE);
}
// The top of the stairs: a small room with a tiled roof, and a water tank beside it.
function stairRoom(b, R, hw, hd, wall, tile) {
  const side = R.pick([-1, 1]), w = Math.min(2.4, hw), d = Math.min(2.4, hd), x = side * (hw - 0.2 - w / 2), z = -hd + 0.2 + d / 2, l = x - w / 2 - 0.2, r = x + w / 2 + 0.2, n = z - d / 2 - 0.1, f = z + d / 2 + 0.25;
  b.box(x, 0, z, w, 2.25, d, wall);
  b.quad([l, 2.2, f], [r, 2.2, f], [r, 2.95, n], [l, 2.95, n], tile);
  b.quad([r, 2.12, f], [l, 2.12, f], [l, 2.87, n], [r, 2.87, n], shade(tile, 0.5));
  b.quad([l, 2.12, f], [r, 2.12, f], [r, 2.2, f], [l, 2.2, f], tile);
  for (const [px, s] of [[x - w / 2, -1], [x + w / 2, 1]]) { const p = [[px, 2.25, z + d / 2], [px, 2.25, z - d / 2], [px, 2.85, z - d / 2]]; b.tri(...(s > 0 ? p : [p[1], p[0], p[2]]), wall); }
  b.quad([x + w / 2, 2.25, z - d / 2], [x - w / 2, 2.25, z - d / 2], [x - w / 2, 2.85, z - d / 2], [x + w / 2, 2.85, z - d / 2], wall);
  b.panel(x, 0, z + d / 2 + 0.03, 0.85, 1.85, R.pick(['#3e5a4e', '#5a3b28', '#33505c']));
  const tx = -side * (hw - 1), tz = -hd + 1;
  for (const s of [-0.3, 0.3]) for (const t of [-0.3, 0.3]) b.box(tx + s, 0, tz + t, 0.08, 0.5, 0.08, IRON);
  b.column(tx, 0.5, tz, 0.5, 0.5, 0.95, 8, R.pick(['#e9e4d6', '#5f8fa8', '#b8623c']));
  b.column(tx, 1.45, tz, 0.54, 0, 0.2, 8, '#d9d3c2');
}
// Beds with vegetables and a lemon tree.
function garden(b, R, hw, hd) {
  const rows = hd > 3 ? 3 : 2, side = R.pick([-1, 1]), w = hw * 1.05;
  for (let k = 0; k < rows; k++) {
    const z = -hd + 0.75 + k * 1.35, x = -side * (hw - 0.45 - w / 2), color = LEAVES[k % 3];
    b.box(x, 0, z, w, 0.38, 0.75, WOOD);
    b.box(x, 0.38, z, w - 0.12, 0.05, 0.63, '#5b4331');
    for (let i = 0.3; i < w - 0.2; i += 0.42) b.gem(x - w / 2 + i, 0.55, z + R.range(-0.12, 0.12), R.range(0.17, 0.3), shade(color, R.range(0.85, 1.15)));
  }
  const tx = side * (hw - 1.1), tz = -hd + 1.4;
  b.column(tx, 0, tz, 0.36, 0.48, 0.6, 8, '#b8623c');
  b.column(tx, 0.6, tz, 0.07, 0.05, 0.9, 5, WOOD);
  b.gem(tx, 1.95, tz, 0.8, LEAVES[0]);
  for (let i = 0; i < 7; i++) { const a = i * 2.4; b.gem(tx + Math.sin(a) * 0.45, 1.75 + (i % 3) * 0.22, tz + Math.cos(a) * 0.45, 0.1, '#f4c53d'); }
}

// Bare beams over the whole floor.
function arbour(b, hw, hd) {
  for (const x of [-hw + 0.4, hw - 0.4]) for (const z of [-hd + 0.6, hd - 1.2]) b.box(x, 0, z, 0.12, 2.2, 0.12, WOOD);
  for (let i = 0; i < 7; i++) b.box(0, 2.2, hd - 1.2 - (i * (hd * 2 - 1.8)) / 6, hw * 2 - 0.4, 0.1, 0.14, WOOD, 0, true);
}

const KINDS = [pergola, laundry, terrace, stairRoom, garden], INSTEAD = [arbour, 'empty', null, 'empty', arbour], seen = [0, 0, 0, 0, 0];
let last = 0;
// Never the same as on the flat roof before. Most gardens and parasols make way for bare beams or an empty floor;
// they are still drawn aside, because that keeps the random numbers of the rest of the town. Returns true for an empty floor.
export function drawRooftop(b, R, hw, hd, wall, tile) {
  last = (last + R.int(1, KINDS.length - 1)) % KINDS.length;
  const draw = KINDS[last], instead = draw === garden || draw === terrace ? INSTEAD[(last + seen[last]++) % INSTEAD.length] : null;
  draw(instead ? new Builder() : b, R, hw, hd, wall, tile);
  if (instead === arbour) arbour(b, hw, hd);
  return instead === 'empty';
}
