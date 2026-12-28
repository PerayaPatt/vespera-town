// The plan of the place: shore, hills, squares, lanes and the ground height at any point.
// Units are metres. The sea is at y = 0, east is +x and south (the open sea) is +z.
import { clamp, lerp, noise, smoothstep } from './util.js';

export const TOWN = { x: 2, z: -58 };                    // rough middle, used to aim the camera
export const PIER = { x: 55, z: -27, turn: -0.42, from: -1, to: 37, half: 2.2, y: 2.44 };   // a little above the quay
export const CATHEDRAL = { x: -67, z: -81, turn: 0.56 };
export const VIEWPOINT = { x: 214, z: -24, y: 47, r: 8 };
export const HILLTOP = { x: -184, z: -16, y: 21, r: 8 };      // above the beach, next to the lighthouse
export const LIGHTHOUSE = { x: -175, z: -11, y: 21, r: 8 };   // see layWestSide()
export const HAMLET = { x: -40, z: -214, r: 10 };
export const SUMMIT = { x: 30, z: -400, y: 90, r: 6 };    // viewpoint on the mountain
export const NORTH = -440;                                // visitors cannot walk further north
const SPOTS = [VIEWPOINT, HILLTOP, HAMLET, SUMMIT];    // round places with level ground

// Turn a local offset (sideways, forward) into a world position.
export const fromFrame = (o, across, along) => [
  o.x + Math.cos(o.turn) * across + Math.sin(o.turn) * along,
  o.z - Math.sin(o.turn) * across + Math.cos(o.turn) * along];
const intoFrame = (o, x, z) => [
  (x - o.x) * Math.cos(o.turn) - (z - o.z) * Math.sin(o.turn),
  (x - o.x) * Math.sin(o.turn) + (z - o.z) * Math.cos(o.turn)];

// ---------- Shapes ----------
export function insidePolygon(points, x, z) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const xi = points[i][0], zi = points[i][1], xj = points[j][0], zj = points[j][1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
export function segmentDistance(x, z, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}
// Distance to the outline: positive inside, negative outside. It is asked for very often, so it measures only the closest side exactly.
export function polygonDepth(points, x, z) {
  let best = Infinity, a = [0, 0], b = a;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const p = points[j], dx = points[i][0] - p[0], dz = points[i][1] - p[1];
    const t = clamp(((x - p[0]) * dx + (z - p[1]) * dz) / (dx * dx + dz * dz), 0, 1), ex = x - p[0] - dx * t, ez = z - p[1] - dz * t;
    if (ex * ex + ez * ez < best) { best = ex * ex + ez * ez; a = p; b = points[i]; }
  }
  const d = points.length ? segmentDistance(x, z, ...a, ...b) : Infinity;
  return insidePolygon(points, x, z) ? d : -d;
}
// Every outline runs the same way round, so "outward" is always (dz, -dx).
function tidy(points) {
  let area = 0;
  points.forEach(([x, z], i) => { const [a, c] = points[(i + 1) % points.length]; area += x * c - a * z; });
  return area > 0 ? points : [...points].reverse();
}

// ---------- Shore ----------
// Straight harbour walls, rocky corners and one deep inlet. The land lies north of this line.
const SHORE = [
  [-1100, -150], [-450, -104], [-318, -92], [-268, -74], [-246, -44], [-222, -36], [-214, -4], [-194, 6], [-183, 24], [-166, 12], [-162, -12], [-146, -26], [-149, -50], [-138, -67], [-127, -58], [-119, -41], [-107, -37], [-103, -19],
  [-91, -11], [-87, 5], [-70, 8], [-65, 21], [-47, 25], [-41, 13], [-30, 12], [-26, -10], [-9, -28], [8, -38],
  [28, -41], [45, -37], [50, -25], [62, -26], [68, -11], [83, -6], [91, -21], [103, -27], [108, -46],
  [121, -58], [131, -76], [157, -85], [172, -68], [165, -44], [178, -22], [173, 4], [193, 12], [203, 36], [230, 29], [237, 7], [263, 0], [257, -31], [283, -54], [330, -94], [450, -104], [1100, -150], [1100, -1300], [-1100, -1300]];
// The east side of the lookout hill, in place of the line from [230, 29] to [1100, -150]: small headlands with a cove and
// a wider bay between them, then wide bays far away. See layEastSide().
const EAST_SIDE = [[243, 25], [255, 17], [257, 4], [268, -3], [281, -3], [291, -12], [292, -27], [299, -42], [312, -50], [325, -47], [333, -38], [345, -40], [354, -52], [358, -70], [370, -86], [388, -95], [406, -96], [417, -86], [430, -88], [438, -98],
  [450, -106], [464, -113], [478, -112], [489, -101], [499, -88], [514, -81], [531, -84], [541, -96], [556, -113], [577, -122], [600, -119], [614, -109], [630, -103], [641, -88], [659, -74], [684, -71], [703, -80], [715, -98], [733, -113],
  [760, -120], [783, -116], [801, -103], [826, -97], [853, -102], [871, -117], [899, -129], [931, -126], [960, -112], [990, -108], [1020, -118]];
const FARM = { x: 238.5, z: -114.4 };                  // the farmhouse behind the hill
const COVES = [[303, -46, 15], [382, -90, 18]];        // x, z, size: here the cliffs give way to a beach
// The west coast up to the inlet at [-138, -67]: far headlands and bays, a sandy beach and the slim point with the
// lighthouse. See layWestSide().
const WEST_SIDE = [[-1100, -104], [-1009.9, -101], [-928.9, -84.8], [-861.4, -81.2], [-807.4, -65], [-766.9, -54.2], [-730.9, -65], [-690.4, -68.6], [-655.3, -54.2], [-628.3, -47], [-604.9, -56], [-579.7, -63.2], [-550.9, -54.2], [-529.3, -43.4], [-505.9, -45.2], [-487.9, -57.8], [-466.3, -61.4], [-448.3, -52.4], [-429.4, -48.8], [-408.7, -57.8],
  [-401.5, -61.4], [-394.3, -65], [-387.1, -69.1], [-379, -73.1], [-365.5, -77.6], [-350.2, -81.2], [-334.9, -81.2], [-320.5, -77.6], [-307, -71.3], [-293.5, -64.1], [-280, -59.6], [-265.6, -56.9], [-251.2, -54.2], [-238.6, -51.5], [-227.8, -48.8], [-218.8, -45.2], [-211.6, -40.7], [-206.2, -35.3], [-202.6, -29], [-200.8, -22.7], [-199, -16], [-199, -7], [-196, 3], [-190, 13], [-182, 21], [-170, 25], [-165, 19], [-164, 9], [-159, -1], [-159, -14], [-154, -27], [-153, -42], [-148, -54]];
const BEACH = [[-402.4, -53.3], [-392.5, -57.8], [-383.5, -62.3], [-373.6, -65.9], [-361.9, -68.6], [-350.2, -71.3], [-334.9, -71.3], [-321.4, -67.7], [-307.9, -61.4], [-292.6, -54.2], [-266.5, -47], [-250.3, -44.3], [-235.9, -40.7], [-223.3, -38], [-212.5, -32.6], [-207.1, -27.2], [-203.5, -20.9],
  [-199, -23.6], [-201.7, -30.8], [-205.3, -37.1], [-210.7, -44.3], [-217, -51.5], [-226, -62.3], [-236.8, -74], [-250.3, -83.9], [-263.8, -89.3], [-278.2, -93.8], [-292.6, -100.1], [-307, -102.8], [-319.6, -100.1], [-332.2, -95.6], [-344.8, -94.7], [-358.3, -87.5], [-369.1, -82.1], [-378.1, -77.6], [-387.1, -72.2], [-396.1, -67.7], [-404.2, -64.1]];
// At both ends the sand narrows to a strip with more and larger rocks. From the sand to the cliff:
export const BEACH_ENDS = [[[-381.7, -73.1], [-404.2, -61.4]], [[-211.6, -43.4], [-199.9, -23.6]]];
// The high ground of the point. Its ragged western edge is a cliff above the end of the beach.
const BLUFF = [[-178, -82], [-187, -80], [-192, -76], [-197, -70], [-190, -65], [-196, -59], [-194, -56], [-189, -53], [-190, -48], [-197, -43], [-191, -37], [-194, -31], [-198, -26], [-197, -19], [-192, -14], [-183, -14], [-176, -30]];
let shore = SHORE, beach = [];

const bump = (x, z, cx, cz, s) => Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (2 * s * s));
const wobble = (x, z) => noise(x * 0.035, z * 0.035) * 8 + noise(x * 0.11 + 9, z * 0.11) * 2.5;
// Distance from the water: more than 0 on land.
export function landDistance(x, z) {
  return polygonDepth(shore, x, z) + wobble(x, z) * smoothstep(100, 128, Math.abs(x)) * 0.5 * (1 - 0.8 * sandAt(x, z, 12));
}
// 1 on the beach, 0 more than "soft" metres away from it. Nothing east of x = -150 is that near.
export const sandAt = (x, z, soft = 3) => x > -150 ? 0 : smoothstep(-soft, 0, polygonDepth(beach, x, z) + noise(x * 0.07, z * 0.07 + 20) * 3);

// ---------- Hills ----------
// The hill of the town: a high western headland, a ravine down to the harbour and a lower eastern ridge.
function townHill(x, z, d) {
  const rocky = 0.75 + 0.6 * noise(x * 0.08, z * 0.08);
  let h = 1 + 4 * rocky * smoothstep(0, 4.5, d) + 21 * (1 - Math.exp(-Math.max(0, d - 5) / 52));
  h += 10 * bump(x, z, -62, -60, 27) + 8 * bump(x, z, 70, -58, 18) + 4 * bump(x, z, -22, -116, 20);
  const gully = Math.min(segmentDistance(x, z, 15, -52, 23, -94), segmentDistance(x, z, 23, -94, 16, -150));
  h -= 8.5 * Math.exp(-((gully / 14) ** 2)) * smoothstep(6, 30, d) * smoothstep(-190, -130, z);
  return h + noise(x * 0.043 + 5, z * 0.043) * 3.4 * smoothstep(8, 30, d) + noise(x * 0.12, z * 0.12) * 1.3 * smoothstep(5, 16, d);
}

function wildHeight(x, z, inland = landDistance(x, z)) {
  if (inland < 0) return Math.max(-11, inland * 0.32);
  // The two headlands beside the town stand on cliffs.
  const cliff = Math.max(smoothstep(-128, -156, x), smoothstep(152, 172, x)) * smoothstep(-128, -72, z);
  let h = Math.min(inland * 0.13, 2.3) + Math.max(0, inland - 22) * 0.03;
  h += 24 * smoothstep(16, 120, inland) * (0.85 + 0.45 * noise(x * 0.016, z * 0.016 + 11)) * (1 - 0.6 * cliff);
  h += cliff * (9 + 5 * noise(x * 0.05, z * 0.05 + 40)) * smoothstep(0, 9, inland);
  h += 35 * bump(x, z, 216, -30, 34) * smoothstep(2, 26, inland);
  h += 7 * bump(x, z, -186, -30, 34) * smoothstep(2, 26, inland);
  h += noise(x * 0.027 + 3, z * 0.027) * 3.5 * smoothstep(40, 120, inland);
  const town = smoothstep(-150, -114, x) * smoothstep(144, 110, x) * smoothstep(-216, -160, z);
  if (town > 0) h = lerp(h, townHill(x, z, inland), town);

  // Mountains behind the town.
  const back = smoothstep(-235, -600, z);
  const ridge = 1 - Math.abs(noise(x * 0.0052 + 7.3, z * 0.0052 + 1.7));
  const crag = noise(x * 0.019, z * 0.019 + 20) * 22 + noise(x * 0.05, z * 0.05) * 7;
  h += back * (40 + 175 * ridge * ridge + crag);
  h += smoothstep(280, 620, Math.abs(x)) * smoothstep(-90, -330, z) * 60 * ridge;
  return h;
}

// ---------- Squares ----------
// Flat paved places, each with its own outline and height.
const square = (name, y, points) => {
  const outline = tidy(points);
  const edges = outline.map((a, i) => {
    const c = outline[(i + 1) % outline.length], length = Math.hypot(c[0] - a[0], c[1] - a[1]);
    const nx = (c[1] - a[1]) / length, nz = -(c[0] - a[0]) / length;
    const mid = [(a[0] + c[0]) / 2 + nx * 3, (a[1] + c[1]) / 2 + nz * 3];
    return { a, b: c, length, nx, nz, sea: landDistance(...mid) < 0 };
  });
  return { name, y, outline, edges };
};
export const SQUARES = [
  square('quay', 2.4, [[-41, 13], [-30, 12], [-26, -10], [-9, -28], [8, -38], [28, -41], [45, -37], [50, -25], [62, -26],
    [65, -36], [55, -38], [51, -51], [30, -57], [8, -54], [-16, -46], [-30, -26], [-39, -18], [-43, -2]]),
  square('cathedral', 22, [[-91, -79], [-89, -98], [-73, -108], [-55, -102], [-42, -88], [-34, -69], [-37, -54], [-49, -46], [-61, -51], [-70, -58]]),
  square('well', 10, [[-15, -67], [-3, -63], [8, -71], [4, -81], [-9, -83], [-18, -76]]),
  square('terrace', 18, [[55, -55], [66, -50], [76, -57], [71, -68], [58, -66]]),
  square('fig', 9.6, [[16, -87], [27, -84], [34, -92], [28, -102], [17, -98]]),
];
export const squareAt = (x, z) => SQUARES.find((s) => insidePolygon(s.outline, x, z));

// ---------- Lanes ----------
export const LANES = [];
const CELL = 8, cells = new Map();
const cellKey = (x, z) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL);

// Height that a lane has to meet at its end: a square, or another lane.
function joinHeight(x, z) {
  const s = squareAt(x, z);
  if (s) return s.y;
  const near = nearLanes(x, z).sort((p, q) => p.d - q.d)[0];
  return near && near.d < 4 ? near.y : undefined;
}
function lane(name, half, points, { country = false, trail = false, y0, y1, ground = wildHeight } = {}) {
  let list = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]];
    const n = Math.ceil(Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1]) / 1.4);
    for (let j = 0; j < n; j++) {
      const t = j / n;
      // Country paths wind; lanes in town run straight and turn at corners.
      const at = (k) => (country ? 0.5 * (2 * p[1][k] + (p[2][k] - p[0][k]) * t
        + (2 * p[0][k] - 5 * p[1][k] + 4 * p[2][k] - p[3][k]) * t * t
        + (3 * p[1][k] - p[0][k] - 3 * p[2][k] + p[3][k]) * t * t * t) : lerp(p[1][k], p[2][k], t));
      list.push({ x: at(0), z: at(1) });
    }
  }
  const [lx, lz] = points.at(-1);
  list.push({ x: lx, z: lz });
  const near = (i) => list[clamp(i, 0, list.length - 1)];
  if (!country) list = list.map((s, i) => (i && i < list.length - 1 ? { x: (near(i - 1).x + s.x + near(i + 1).x) / 3, z: (near(i - 1).z + s.z + near(i + 1).z) / 3 } : s));

  // Heights follow the hill, meet squares and other lanes exactly, and never get too steep to walk.
  const ys = list.map((s) => Math.max(1.9, ground(s.x, s.z))), n = ys.length;
  const inSquare = list.map((s) => squareAt(s.x, s.z)?.y);
  const fixed = inSquare.map((y, i) => y ?? inSquare[i - 1] ?? inSquare[i + 1]);   // stay level one step past the edge
  // Corners may name their own height; crossings are level with the lane that is already there.
  for (const [px, pz, py] of points) {
    if (py === undefined) continue;
    let best = 0;
    list.forEach((s, i) => { if (Math.hypot(s.x - px, s.z - pz) < Math.hypot(list[best].x - px, list[best].z - pz)) best = i; });
    fixed[best] ??= py;
  }
  list.forEach((s, i) => { fixed[i] ??= nearLanes(s.x, s.z).find((p) => p.d < p.path.half + 0.5)?.y; });
  list.forEach((s, i) => { fixed[i] ??= SPOTS.find((o) => Math.hypot(s.x - o.x, s.z - o.z) < o.r + 5)?.y; });
  fixed[0] ??= y0 ?? joinHeight(points[0][0], points[0][1]);
  fixed[n - 1] ??= y1 ?? joinHeight(lx, lz);
  const gap = (i) => Math.hypot(list[i].x - list[i - 1].x, list[i].z - list[i - 1].z);
  // Split the lane where heights are fixed; each stretch gets the gentlest slope that still fits.
  const along = [0], limit = new Array(n).fill(0.42);
  for (let i = 1; i < n; i++) along[i] = along[i - 1] + gap(i);
  const pins = [...fixed.keys()].filter((i) => fixed[i] !== undefined), stretches = [];
  for (let k = 1; k < pins.length; k++) {
    const [p, q] = [pins[k - 1], pins[k]], m = Math.max(country ? 0.36 : 0.42, (Math.abs(fixed[q] - fixed[p]) / (along[q] - along[p])) * 1.06);
    if (q - p > 1) stretches.push([p, q, m]);
    for (let i = p + 1; i <= q; i++) limit[i] = m;
  }
  const pin = () => fixed.forEach((y, i) => { if (y !== undefined) ys[i] = y; });
  for (let k = 0; k < (country ? 160 : 60); k++) {
    pin();
    const old = [...ys];
    for (let i = 1; i < n - 1; i++) ys[i] = (old[i - 1] + old[i] + old[i + 1]) / 3;
    pin();
    for (const [p, q, m] of stretches) for (let i = p + 1; i < q; i++) {
      const u = m * (along[i] - along[p]), v = m * (along[q] - along[i]);
      ys[i] = clamp(ys[i], Math.max(fixed[p] - u, fixed[q] - v), Math.min(fixed[p] + u, fixed[q] + v));
    }
    for (let i = 1; i < n; i++) if (fixed[i] === undefined) ys[i] = clamp(ys[i], ys[i - 1] - limit[i] * gap(i), ys[i - 1] + limit[i] * gap(i));
    for (let i = n - 2; i >= 0; i--) if (fixed[i] === undefined) ys[i] = clamp(ys[i], ys[i + 1] - limit[i + 1] * gap(i + 1), ys[i + 1] + limit[i + 1] * gap(i + 1));
  }
  const path = { name, half, country, trail, samples: list, length: 0 };
  list.forEach((s, i) => {
    s.y = ys[i];
    const a = near(i - 1), c = near(i + 1), len = Math.hypot(c.x - a.x, c.z - a.z) || 1;
    s.tx = (c.x - a.x) / len; s.tz = (c.z - a.z) / len;
    if (i) path.length += Math.hypot(s.x - a.x, s.z - a.z);
    s.s = path.length;
  });
  for (let i = 1; i < list.length; i++) {
    const key = cellKey((list[i].x + list[i - 1].x) / 2, (list[i].z + list[i - 1].z) / 2);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push([path, i]);
  }
  LANES.push(path);
}
// The closest point of every lane within about 10 m.
export function nearLanes(x, z) {
  const found = new Map();
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    for (const [path, n] of cells.get(cellKey(x + i * CELL, z + j * CELL)) ?? []) {
      const a = path.samples[n - 1], c = path.samples[n], dx = c.x - a.x, dz = c.z - a.z;
      const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1), d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
      if (!found.has(path) || d < found.get(path).d) found.set(path, { path, d, y: lerp(a.y, c.y, t), n });
    }
  }
  return [...found.values()];
}
// The closest street or path. The mountain trail does not count, so the ground colours stay as they are without it.
export const pathDistance = (x, z) => nearLanes(x, z).reduce((best, p) => (p.d < best.d && !p.path.trail ? p : best), { d: 99, y: 0 });
// A point some metres along a lane.
export function laneAt(path, s) {
  let i = 1;
  while (i < path.samples.length - 1 && path.samples[i].s < s) i++;
  const a = path.samples[i - 1], c = path.samples[i], t = clamp((s - a.s) / (c.s - a.s || 1), 0, 1);
  return { x: lerp(a.x, c.x, t), z: lerp(a.z, c.z, t), y: lerp(a.y, c.y, t), tx: c.tx, tz: c.tz };
}

// Streets follow the hill, one above the other; stairs climb across them.
lane('ravine', 2.3, [[17, -50], [15, -62], [16, -76], [20, -89]]);
lane('low street west', 1.9, [[-57, 9], [-67, -6], [-63, -20], [-47, -27, 12], [-37, -43], [-30, -57], [-13, -70]]);
lane('low street east', 1.9, [[4, -75], [16, -76], [34, -77], [47, -70], [60, -61]]);
lane('high street west', 1.9, [[-43, -80], [-25, -90, 19.5], [-9, -96, 16], [5, -99], [19, -95]]);
lane('high street east', 1.9, [[31, -94], [40, -96], [55, -89], [71, -83], [88, -86]]);
lane('west street', 1.7, [[-82, -74], [-92, -60], [-86, -42], [-76, -28], [-63, -20]]);
lane('top road', 1.8, [[-72, -104], [-54, -116], [-32, -120], [-11, -122], [8, -127], [22, -122], [43, -118], [62, -111], [82, -108]]);
lane('grand', 2.3, [[-39, -6], [-48, -14], [-46, -28], [-53, -38], [-50, -49]]);
lane('well stair', 1.5, [[-4, -49], [-6, -66]]);
lane('middle stair', 1.5, [[-7, -80], [-9, -96], [-11, -122]]);
lane('north road', 1.9, [[23, -99], [20, -111], [22, -122], [26, -136], [19, -148], [-4, -161], [-14, -184], [HAMLET.x, HAMLET.z]]);
lane('harbour ramp', 1.7, [[58, -35], [70, -34], [82, -41], [84, -54], [73, -60]]);
lane('terrace stair', 1.5, [[67, -64], [69, -84], [65, -111]]);
lane('to the lookout', 1.7, [[82, -42], [97, -44], [106, -60], [118, -80], [138, -92], [166, -98], [190, -90], [208, -74], [207, -55], [227, -43], [VIEWPOINT.x, VIEWPOINT.z]], { country: true, y1: VIEWPOINT.y });
lane('to the lighthouse', 1.6, [[-90, -55], [-104, -60], [-122, -70], [-146, -84], [-168, -90], [-183, -78], [-178, -54], [HILLTOP.x + 1, HILLTOP.z - 1]], { country: true, y1: HILLTOP.y });
HAMLET.y = LANES.find((p) => p.name === 'north road').samples.at(-1).y;

// ---------- Ground ----------
// Natural ground, levelled where squares, lanes and lookouts need it.
function groundHeight(x, z) {
  const inland = landDistance(x, z), quay = SQUARES[0];
  if (insidePolygon(quay.outline, x, z) && inland < 3) return -3;      // hidden under the quay
  const h = wildHeight(x, z, inland);
  return inland < 0 ? h : levelled(x, z, h);
}
function levelled(x, z, h) {
  const quay = SQUARES[0];
  let sum = 0, weight = 0, strength = 0, under = Infinity;
  const pull = (y, gap, far) => {
    if (gap === 0) under = Math.min(under, y);     // below paving: stay under the lowest surface
    const s = smoothstep(far, 0.4, gap);
    if (!s) return;
    const w = (s * s) / (gap + 0.08) ** 2;
    sum += y * w; weight += w; strength = Math.max(strength, s);
  };
  for (const s of SQUARES) {
    const depth = polygonDepth(s.outline, x, z);
    const far = s === quay ? 15 : 7;                                     // gentle ground behind the waterfront
    if (depth > -far - 1) pull(s.y - 0.2, Math.max(0, -depth - 0.6), far);
  }
  for (const p of nearLanes(x, z)) pull(p.y - (p.path.country ? 0.2 : 0.42), Math.max(0, p.d - p.path.half - 1.5), p.path.country ? 5.5 : 4.2);
  if (weight) h = under < Infinity ? under : lerp(h, sum / weight, strength);
  for (const spot of SPOTS) {
    const d = Math.hypot(x - spot.x, z - spot.z);
    if (d < spot.r + 6.5) h = lerp(h, spot.y - 0.15, smoothstep(spot.r + 6.5, spot.r + 0.5, d));
  }
  return h;
}

// ---------- Terrain grid ----------
// Fine cells near the town, growing larger toward the horizon.
function axisTown(lo, hi, townLo, townHi, farLo, farHi) {
  const list = [];
  for (let v = lo; v <= hi; v += v > townLo && v < townHi ? 2 : 3.6) list.push(v);
  let step = 3.6, v = list[0];
  while (v > farLo) { step *= 1.16; v -= step; list.unshift(v); }
  step = 3.6; v = list.at(-1);
  while (v < farHi) { step *= 1.16; v += step; list.push(v); }
  return list;
}
export const GRID = { xs: axisTown(-250, 290, -112, 108, -1000, 1000), zs: axisTown(-262, 66, -160, 32, -1000, 90) };
GRID.h = new Float32Array(GRID.xs.length * GRID.zs.length);
GRID.zs.forEach((z, j) => GRID.xs.forEach((x, i) => { GRID.h[j * GRID.xs.length + i] = groundHeight(x, z); }));

// The far mountains use big square cells: pick every line that is at least 17 m from the last one.
const spaced = (list, from, to) => {
  const picked = [from], dir = Math.sign(to - from);
  for (let i = from + dir; i !== to; i += dir) if (Math.abs(list[i] - list[picked.at(-1)]) >= 17) picked.push(i);
  return dir > 0 ? [...picked, to] : [to, ...picked.reverse()];
};
GRID.farZ = spaced(GRID.zs, GRID.zs.findIndex((z) => z > -262.5), 0);
GRID.farX = spaced(GRID.xs, 0, GRID.xs.length - 1);
{
  const { xs, zs, h, farX, farZ } = GRID, n = xs.length;
  for (let b = 1; b < farZ.length; b++) for (let a = 1; a < farX.length; a++) {
    const i0 = farX[a - 1], i1 = farX[a], j0 = farZ[b - 1], j1 = farZ[b];
    const p = h[j0 * n + i0], q = h[j0 * n + i1], r = h[j1 * n + i0], s = h[j1 * n + i1];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const u = (xs[i] - xs[i0]) / (xs[i1] - xs[i0]), v = (zs[j] - zs[j0]) / (zs[j1] - zs[j0]);
      h[j * n + i] = u + v < 1 ? p + (q - p) * u + (r - p) * v : s + (r - s) * (1 - u) + (q - s) * (1 - v);
    }
  }
}

function cellIndex(list, v) {
  let lo = 0, hi = list.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (list[mid] <= v) lo = mid; else hi = mid - 1;
  }
  return lo;
}
// Height of the terrain mesh itself, so feet and trees touch the drawn surface.
export function terrainHeight(x, z) {
  const { xs, zs, h } = GRID, n = xs.length;
  const i = cellIndex(xs, x), j = cellIndex(zs, z);
  const u = clamp((x - xs[i]) / (xs[i + 1] - xs[i]), 0, 1);
  const v = clamp((z - zs[j]) / (zs[j + 1] - zs[j]), 0, 1);
  const a = h[j * n + i], b = h[j * n + i + 1], c = h[(j + 1) * n + i], d = h[(j + 1) * n + i + 1];
  return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}

// More columns and rows where the ground gets finer shapes. The ground itself stays as it is.
function refine(moreX, moreZ) {
  const xs = [...GRID.xs, ...moreX].sort((a, b) => a - b), zs = [...GRID.zs, ...moreZ].sort((a, b) => a - b);
  const h = Float32Array.from(zs.flatMap((z) => xs.map((x) => terrainHeight(x, z))));
  Object.assign(GRID, { xs, zs, h, farX: GRID.farX.map((i) => xs.indexOf(GRID.xs[i])), farZ: GRID.farZ.map((j) => zs.indexOf(GRID.zs[j])) });
}

// ---------- East side of the lookout hill ----------
// It is laid when the town and the plants already have their places, so nothing else has to move.
export const isNewLand = (x, z) => x > 225 && polygonDepth(SHORE, x, z) < 4 && landDistance(x, z) > 0;
export function layEastSide() {
  const at = (x) => SHORE.findIndex((p) => p[0] === x), more = [];
  for (let x = 292, step = 4; x < 1010; x += step, step *= x < 460 ? 1 : 1.08) if (GRID.xs.every((v) => Math.abs(v - x) > 1.5)) more.push(x);
  refine(more, []);
  const { xs, zs, h } = GRID;
  shore = [...SHORE.slice(0, at(237)), ...EAST_SIDE, ...SHORE.slice(at(1100))];
  zs.forEach((z, j) => xs.forEach((x, i) => {
    if (x < 225 || z < -255) return;
    // Further inland nothing changes. Far to the east the whole slope follows the new shore.
    const part = lerp(smoothstep(45, 12, polygonDepth(SHORE, x, z)), 1, smoothstep(440, 490, x)) * smoothstep(-255, -200, z);
    if (!part) return;
    const k = j * xs.length + i, y = groundHeight(x, z), low = Math.max(...COVES.map(([cx, cz, size]) => bump(x, z, cx, cz, size)));
    h[k] = lerp(h[k], y > 0 ? y * (1 - 0.8 * low) : y, part);
  }));
}
// Away from the sea the hill runs out slowly and evenly. The top, the path, the farmhouse and the shore stay as they are.
// It is laid last, so the plants stand where they stood.
export function layBackSlope() {
  const { xs, zs, h } = GRID, path = LANES.find((p) => p.name === 'to the lookout').samples, farmY = terrainHeight(FARM.x, FARM.z);
  zs.forEach((z, j) => xs.forEach((x, i) => {
    if (x < 212 || x > 350 || z > -15 || z < -170) return;
    const from = (o, r) => Math.max(0, Math.hypot(x - o.x, z - o.z) - r), r = from(VIEWPOINT, 0), k = j * xs.length + i;
    let y = Math.min(VIEWPOINT.y - 0.34 * Math.max(0, r - 12), farmY + 0.45 * from(FARM, 9)), aside = Infinity;
    for (const s of path) { y = Math.min(y, s.y + 0.45 * from(s, 4)); aside = Math.min(aside, from(s, 0)); }
    const part = smoothstep(212, 224, x) * smoothstep(-15, -40, z) * smoothstep(12, 20, r) * smoothstep(3, 9, aside) * smoothstep(9, 16, from(FARM, 0)), more = y - h[k];
    h[k] += part * (more > 0 ? more * smoothstep(12, 60, landDistance(x, z)) : Math.max(more, -4) * smoothstep(75, 50, r));
  }));
}

// ---------- West coast ----------
// It is laid at the same time as the east side, for the same reason.
export function layWestSide() {
  const more = [];
  for (let x = -254, step = 4; x > -1010; x -= step, step *= x > -420 ? 1.01 : 1.08) if (GRID.xs.every((v) => Math.abs(v - x) > 1.5)) more.push(x);
  refine(more, []);
  const { xs, zs, h } = GRID;
  shore = [...WEST_SIDE, ...shore.slice(shore.findIndex((p) => p[0] === -138))];
  beach = BEACH;
  SPOTS.push(LIGHTHOUSE);
  lane('along the point', 1.6, [[HILLTOP.x + 1, HILLTOP.z - 1], [-181, -12.5], [LIGHTHOUSE.x - 1, LIGHTHOUSE.z]], { country: true, trail: true, y1: LIGHTHOUSE.y });
  zs.forEach((z, j) => xs.forEach((x, i) => {
    if (x > -118 || z < -255) return;
    const inland = landDistance(x, z), behind = Math.max(0, -polygonDepth(beach, x, z)), k = j * xs.length + i;
    // Behind the beach and the point, only the ground near the coast changes. Further west the whole slope follows the new shore.
    const near = lerp(smoothstep(60, 35, Math.min(inland, behind)), 1, smoothstep(-290, -344, x));
    const part = near * smoothstep(-118, -128, x) * smoothstep(-255, -200, z);
    if (!part) return;
    let y;
    if (inland < 0) y = Math.max(-11, Math.max(inland, -4) * 0.32 + Math.min(0, inland + 4) * lerp(0.32, 0.12, smoothstep(40, 10, behind)));
    else {
      // Sand rises slowly from the water to low dunes. The hill begins behind them, with an easy slope.
      const sandy = polygonDepth(beach, x, z), dunes = smoothstep(9, 18, inland) * smoothstep(0, 5, sandy) * (0.35 * noise(x * 0.17, z * 0.17 + 5) + smoothstep(18, 8, sandy) * (0.6 + 0.6 * noise(x * 0.08 + 3, z * 0.08)));
      const sand = (2.6 + 0.5 * noise(x * 0.07, z * 0.07) + behind * 0.04) * (1 - Math.exp(-inland / 14)) * smoothstep(42, 18, behind) + dunes;
      y = Math.max(sand, wildHeight(x, z, Math.min(inland, behind * lerp(0.45, 1, smoothstep(10, 45, behind)))));
      y += 4 * bump(x, z, -407, -71, 8) * smoothstep(0, 5, inland);
      const top = lerp(17, 20.5, smoothstep(-80, -25, z)) + noise(x * 0.1, z * 0.1);
      y = levelled(x, z, lerp(y, Math.max(y, top), smoothstep(-2.5, 2.5, polygonDepth(BLUFF, x, z) + noise(x * 0.2, z * 0.2) * 3)));
    }
    h[k] = lerp(h[k], y, part);
  }));
}

// ---------- Raised ground ----------
// Hills and crags here and there outside the town, no two alike. They are laid with the coasts.
// front, back: 1 is a rock face, 2 runs out slowly as grass. The front looks to the sea, or to "turn" from there.
export const KNOLLS = [
  { x: -448, z: -172, size: 24, high: 12, long: 1.5, turn: 0.4, front: 2, back: 2 },                 // wide grassy hill
  { x: -338, z: -152, size: 7, high: 5, long: 4.2, turn: -0.45, front: 1, back: 2 },                 // long low ridge
  { x: -276, z: -196, size: 14, high: 15, long: 1.1, turn: 0.8, front: 1, back: 1.1, rough: 0.8 },   // tall crag
  { x: -163, z: -134, size: 11, high: 3, long: 1.3, turn: 0, front: 2, back: 2 },                    // low mound
  { x: -176, z: -214, size: 8, high: 6, long: 1.6, turn: -0.9, front: 1, back: 1.3, rough: 0.8 },    // small crag
  { x: 174, z: -150, size: 5, high: 2.8, long: 2.6, turn: 0.6, front: 1, back: 1.8 },                // rocky step
  { x: 204, z: -196, size: 15, high: 8, long: 1, turn: 0.3, front: 1, back: 1.9 },                   // bluff
  { x: 282, z: -150, size: 15, high: 4.5, long: 1.2, turn: 0, front: 1.8, back: 2 },                 // mound with a crag on its shoulder
  { x: 290, z: -158, size: 5, high: 5.5, long: 1.2, turn: 0.5, front: 1, back: 1, rough: 0.5 },
  { x: 338, z: -180, size: 18, high: 7, long: 1.3, turn: -0.3, front: 1, back: 2 },                  // two steps
  { x: 345, z: -196, size: 11, high: 7, long: 1.5, turn: 0.35, front: 1, back: 2 },
  { x: 456, z: -176, size: 17, high: 17, long: 1.7, turn: -0.6, front: 1, back: 1.6, rough: 0.5 }];  // big crag
export function layKnolls() {
  const { xs, zs, h } = GRID;
  for (const k of KNOLLS) {
    const s = Math.sin(k.turn), c = Math.cos(k.turn);
    zs.forEach((z, j) => xs.forEach((x, i) => {
      const dx = x - k.x, dz = z - k.z, across = (dx * c - dz * s) / (k.size * k.long), ahead = (dx * s + dz * c) / k.size, d = Math.hypot(across, ahead);
      if (d > 2.5) return;
      const wide = lerp(k.back, k.front, smoothstep(-0.5, 0.35, ahead / (d || 1))), edge = d + noise(x * 0.08, z * 0.08 + 60) * 0.45;
      h[j * xs.length + i] += k.high * smoothstep(wide, 1 - wide / 2, edge) * (1 + (k.rough ?? 0) * noise(x * 0.17, z * 0.17 + 30)) * smoothstep(-262, -246, z);
    }));
  }
}

// ---------- Mountain trail ----------
// It is laid when the town and the plants already have their places, so nothing else has to move.
GRID.cut = new Set();                                  // grid points that the trail has changed
export function layTrail() {
  const options = { country: true, trail: true, ground: terrainHeight, y1: SUMMIT.y };
  lane('mountain trail', 1.6, [[-38.7, -212.5], [-44, -228], [-60, -242], [-73, -261], [-77, -284], [-67, -304], [-45, -318], [-20, -328], [8, -334], [17, -343], [4, -351], [-20, -357], [-28, -372], [-10, -386], [SUMMIT.x, SUMMIT.z]], options);
  lane('trail to the top road', 1.6, [[81.7, -109.4], [84.5, -120], [84.5, -136], [83, -156], [87, -177], [78, -196], [73, -216], [67, -238], [70, -260], [80, -278], [95, -293], [96, -309], [84, -321], [84, -336], [98, -356], [100, -378], [80, -396], [56, -402], [SUMMIT.x, SUMMIT.z]], options);
  // The big cells of the mountain get extra rows, so the trail can be cut into them.
  const more = [];
  for (let z = -264; z > NORTH; z -= 2) more.push(z);
  refine([], more);
  const { xs, zs, h, cut } = GRID;
  zs.forEach((z, j) => xs.forEach((x, i) => {
    const k = j * xs.length + i;
    if (Math.hypot(x - SUMMIT.x, z - SUMMIT.z) > SUMMIT.r + 6.5 && !nearLanes(x, z).some((p) => p.path.trail && p.d < p.path.half + 7)) return;
    if (!isBlocked(x, z, 0.8)) h[k] = levelled(x, z, h[k]);      // the ground at houses stays as it is
    cut.add(k);
  }));
}

// ---------- Path to the beach ----------
// From the vineyards, round the back of the beach, to the path to the lighthouse. It is laid last of all, so nothing else has to move.
// Houses behind the town that take a place beside a path and face it: from x, z to x, z.
const MOVED = [
  [-47.8, -199, -48.2, -202.4], [-56.3, -220.3, -57.5, -218], [-33.3, -230.4, -35, -229.5], [-85, -197.6, -86.3, -194.7],
  [-130, -194.8, -130.6, -188.3], [-128.3, -159.8, -135.6, -166.1], [-169.4, -171.2, -164.6, -169.5], [-216.7, -142.2, -207.8, -135.8],
  [92.2, -117.8, 92.4, -117.8], [95, -134, 93, -134], [94.1, -156.4, 92.2, -156.5], [103.6, -178.2, 96.8, -178],
  [73.9, -135.8, 75.6, -136], [61.7, -158, 72.6, -155], [69.1, -172.2, 76, -172.5], [64.5, -192.2, 71.5, -189]];
export const willMove = (x, z) => MOVED.some(([fx, fz]) => Math.hypot(fx - x, fz - z) < 0.3);
export function layBeachPath() {
  lane('beach path', 1.6, [[-40, -213], [-54, -210], [-70, -206.5], [-88, -203], [-104, -197], [-118, -187], [-134, -176], [-152, -168], [-168, -158], [-182, -146], [-195, -136], [-206, -125], [-214, -113],
    [-218, -102], [-215, -93.5], [-206, -91], [-196, -93], [-184, -94.5], [-172, -89.4]], { country: true, trail: true, ground: terrainHeight });
  const left = [];                                     // where houses stood before
  for (const [fx, fz, x, z] of MOVED) {
    const home = solids.find((o) => o.kind === 'house' && Math.hypot(o.x - fx, o.z - fz) < 0.3);
    const [near] = LANES.flatMap((p) => p.samples).sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z));
    const turn = Math.atan2(near.x - x, near.z - z);
    left.push({ ...home });
    Object.assign(home, { x, z, turn, s: Math.sin(turn), c: Math.cos(turn), moved: true });
  }
  const { xs, zs, h } = GRID, stood = (x, z) => left.some((o) => Math.hypot(x - o.x, z - o.z) < o.reach + 1);
  zs.forEach((z, j) => xs.forEach((x, i) => {
    const near = nearLanes(x, z).filter((p) => p.path.trail && p.d < p.path.half + 7);
    if (near.some((p) => p.path === LANES.at(-1) || stood(x, z)) && !isBlocked(x, z, 0.8)) h[j * xs.length + i] = levelled(x, z, h[j * xs.length + i]);
  }));
}

// ---------- Walking surface ----------
// Round floors that stand a little above the ground: the two lookouts and the foot of the lighthouse.
const FLOORS = [[VIEWPOINT, VIEWPOINT.r], [LIGHTHOUSE, 4.9], [SUMMIT, SUMMIT.r]];
// The wide step around the cathedral.
const onChurchStep = (x, z) => {
  const [across, along] = intoFrame(CATHEDRAL, x, z);
  return Math.abs(across) < 11.5 && Math.abs(along - 1) < 18;
};
function floorHeight(x, z) {
  for (const [o, r] of FLOORS) if (Math.hypot(x - o.x, z - o.z) < r) return o.y + 0.15;
  const s = squareAt(x, z);
  if (s) return s.name === 'cathedral' && onChurchStep(x, z) ? s.y + 0.3 : s.y;
  // Where lanes meet, the older one keeps its paving. Near its edge the floor slopes to the other lane.
  const [a, c] = nearLanes(x, z).filter((p) => p.d < p.path.half + 0.05).sort((p, q) => LANES.indexOf(p.path) - LANES.indexOf(q.path));
  const inside = (p, width) => clamp((p.path.half - p.d) / width, 0, 1);
  if (a) return c ? lerp(c.y, a.y, Math.max(inside(a, 0.8), 1 - inside(c, 0.5))) : a.y;
  const [across, along] = intoFrame(PIER, x, z);
  if (along > PIER.from && along < PIER.to && Math.abs(across) < PIER.half) return PIER.y;
  return terrainHeight(x, z);
}
// Rocks are drawn by nature.js. Their tops are floors too, so people can climb over them.
const rocks = new Map();
let rockFaces = [];                                    // triangles of the one rock shape, for size 1
export function addRocks(list, faces) {
  rockFaces = faces;
  for (const r of list) {
    const key = cellKey(r.x, r.z);
    if (!rocks.has(key)) rocks.set(key, []);
    rocks.get(key).push({ ...r, s: Math.sin(r.turn), c: Math.cos(r.turn) });
  }
}
// Height of a triangle straight above (x, z), or -Infinity beside it.
function faceHeight([ax, ay, az, bx, by, bz, cx, cy, cz], x, z) {
  const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
  const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
  return Math.min(u, v, 1 - u - v) < -1e-6 ? -Infinity : ay * u + by * v + cy * (1 - u - v);
}
// Feet need more room than a point, so small gaps between rocks are stepped over.
const FEET = [[0, 0], ...[0, 1, 2, 3, 4, 5].map((i) => [Math.sin(i * Math.PI / 3) * 0.4, Math.cos(i * Math.PI / 3) * 0.4])];
function rockHeight(x, z, feet = FEET) {
  let top = -Infinity;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const r of rocks.get(cellKey(x + i * CELL, z + j * CELL)) ?? []) {
    for (const [a, c] of feet) {
      const dx = (x + a - r.x) / r.size, dz = (z + c - r.z) / r.size;
      if (Math.hypot(dx, dz) > 1.2) continue;
      for (const face of rockFaces) top = Math.max(top, r.y + r.size * faceHeight(face, dx * r.c - dz * r.s, dx * r.s + dz * r.c));
    }
  }
  return top;
}
export const walkHeight = (x, z) => Math.max(floorHeight(x, z), rockHeight(x, z));
// How far the paving of a lane lies above the plan, so that lanes never flicker where they meet.
export const laneLift = (path) => (path.trail ? 0.07 : 0.02) + LANES.indexOf(path) * 0.004;
// What is drawn at this very point, for the small feet of birds.
export function pointHeight(x, z) {
  const [lane] = squareAt(x, z) ? [] : nearLanes(x, z).filter((p) => p.d < p.path.half).sort((p, q) => LANES.indexOf(p.path) - LANES.indexOf(q.path));
  return Math.max(floorHeight(x, z) + (lane ? laneLift(lane.path) : 0), rockHeight(x, z, [[0, 0]]));
}

// ---------- Solid things ----------
export const solids = [];
// Box collider with its own rotation; hw and hd are half sizes.
export function addSolid(x, z, turn, hw, hd, kind = '', heights = {}) {
  solids.push({ x, z, turn, s: Math.sin(turn), c: Math.cos(turn), hw, hd, reach: Math.hypot(hw, hd) + 0.5, kind, ...heights });
}
// The highest house or stone wall at a point. key is 'top', or 'eave' for the height where the roof of a house starts.
export function builtHeight(x, z, key = 'top') {
  let y = -Infinity;
  for (const o of solids) {
    const dx = x - o.x, dz = z - o.z;
    if (o[key] > y && Math.abs(dx * o.c - dz * o.s) < o.hw && Math.abs(dx * o.s + dz * o.c) < o.hd) y = o[key];
  }
  return y;
}
export function isBlocked(x, z, radius = 0.35) {
  for (const o of solids) {
    const dx = x - o.x, dz = z - o.z, far = o.reach + radius;
    if (Math.abs(dx) > far || Math.abs(dz) > far) continue;
    if (Math.abs(dx * o.c - dz * o.s) < o.hw + radius && Math.abs(dx * o.s + dz * o.c) < o.hd + radius) return true;
  }
  return false;
}
// Small round things people bump into: posts, pots, chairs and tree trunks.
// They are kept apart from `solids`, which also decides where things get built.
export const posts = new Map();
export function addPost(x, z, r) {
  const key = cellKey(x, z);
  if (!posts.has(key)) posts.set(key, []);
  posts.get(key).push({ x, z, r });
}
export function hitsPost(x, z) {
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    for (const o of posts.get(cellKey(x + i * CELL, z + j * CELL)) ?? []) if (Math.hypot(x - o.x, z - o.z) < o.r + 0.3) return true;
  }
  return false;
}
const corners = (o, grow = 0) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => fromFrame(o, i * (o.hw + grow), j * (o.hd + grow)));
// Can a building stand here? It may touch its neighbours but not lanes, squares or the shore.
export function canBuild(x, z, turn, hw, hd, gap = -0.35) {
  const box = { x, z, turn, s: Math.sin(turn), c: Math.cos(turn), hw: hw + gap, hd: hd + gap, reach: Math.hypot(hw, hd) };
  for (const o of solids) {
    if (Math.hypot(o.x - x, o.z - z) > o.reach + box.reach + gap) continue;
    // Two boxes are apart when one of their four side directions separates them.
    const apart = [box, o].some((q) => [[q.c, -q.s], [q.s, q.c]].some(([ax, az]) => {
      const size = (p) => Math.abs(p.c * ax - p.s * az) * p.hw + Math.abs(p.s * ax + p.c * az) * p.hd;
      return Math.abs((o.x - x) * ax + (o.z - z) * az) > size(box) + size(o);
    }));
    if (!apart) return false;
  }
  const probe = [];
  for (let i = -1; i <= 1.001; i += 0.25) for (let j = -1; j <= 1.001; j += 0.25) probe.push(fromFrame({ x, z, turn }, i * hw, j * hd));
  return probe.every(([px, pz]) => !squareAt(px, pz) && nearLanes(px, pz).every((p) => p.d > p.path.half + 0.08))
    && corners({ x, z, turn, hw, hd }).every(([px, pz]) => landDistance(px, pz) > 1.2);
}
