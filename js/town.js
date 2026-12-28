// Builds the town: squares, lanes, houses, cathedral, harbour and street furniture.
import { ShapeUtils, Vector2 } from 'three';
import { Builder, makeRandom, rgb, shade, lerp, clamp, smoothstep } from './util.js';
import { SQUARES, LANES, laneLift, CATHEDRAL, PIER, VIEWPOINT, LIGHTHOUSE, HAMLET, SUMMIT, TOWN, fromFrame, insidePolygon, squareAt, laneAt, nearLanes, terrainHeight, walkHeight, landDistance, solids, builtHeight, addSolid, addPost, isBlocked, canBuild, willMove } from './layout.js';
import { addLamp, halos } from './lights.js';
import { buildWalls } from './walls.js';

const R = makeRandom(20), R2 = makeRandom(12);      // things added later use the second one, so the rest of the town stays the same
const TAU = Math.PI * 2;

const WALLS = ['#eebb58', '#e58f4c', '#d2654a', '#f4dfb4', '#eeb196', '#f7ead0', '#dd9e6a', '#c55a45', '#f3cf82', '#e8a65c', '#f0c9a8', '#b9c2a0', '#e9d3b0'];
const ROOFS = ['#b9572f', '#c4653a', '#ad4f30', '#cc7445', '#b86440'];
const SHUTTERS = ['#3f6b52', '#2f5a63', '#6b4a35', '#587a4a', '#7c8f8a', '#8a3f32'];
const FLOWERS = ['#e2445c', '#f27ba5', '#ffd35c', '#ffffff', '#c65bd0'];
const STONE = '#cdbb9b', PAVING = '#d3c19d', TRIM = '#f6ead2', IRON = '#2c2f33', WOOD = '#7b5637', GLASS = '#33495a';
const AWNINGS = ['#c9423a', '#2f7d74', '#e0912f', '#3b6ea5'];

const CREAM = rgb('#f7ead0');
let b = new Builder();

// ---------- Ground of the town ----------
// Keep the part of a polygon on one side of a line (a * x + c * z <= d).
function clip(points, a, c, d) {
  const out = [];
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length], dp = a * p[0] + c * p[1] - d, dq = a * q[0] + c * q[1] - d;
    if (dp <= 0) out.push(p);
    if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) out.push([lerp(p[0], q[0], dp / (dp - dq)), lerp(p[1], q[1], dp / (dp - dq))]);
  });
  return out;
}
function squares() {
  SQUARES.forEach(({ y, outline, edges }, n) => {
    // Slabs: cut the outline with a turned grid and give each piece its own tone.
    const turn = [0.5, 0.56, 1.1, 0.25, 0.8][n], c = Math.cos(turn), k = Math.sin(turn), size = 2.4;
    const us = outline.map(([x, z]) => x * c + z * k), vs = outline.map(([x, z]) => -x * k + z * c);
    for (let u = Math.min(...us); u < Math.max(...us); u += size) {
      const strip = clip(clip(outline, c, k, u + size), -c, -k, -u);
      for (let v = Math.min(...vs); v < Math.max(...vs); v += size) {
        const piece = clip(clip(strip, -k, c, v + size), k, -c, -v);
        if (piece.length < 3) continue;
        const color = shade(PAVING, 0.88 + 0.17 * R.next()), at = (i) => [piece[i][0], y, piece[i][1]];
        for (const [i, j, m] of ShapeUtils.triangulateShape(piece.map((p) => new Vector2(...p)), [])) {
          const p = at(i), q = at(j), r = at(m), up = (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]);
          if (up > 0) b.tri(p, q, r, color); else b.tri(p, r, q, color);
        }
      }
    }
    for (const e of edges) {
      const low = e.sea ? -5 : y - 5, color = e.sea ? '#a99a82' : '#bfa883', parts = Math.ceil(e.length / 4);
      for (let i = 0; i < parts; i++) {
        const at = (t, h, o = 0) => [lerp(e.a[0], e.b[0], t) + e.nx * o, h, lerp(e.a[1], e.b[1], t) + e.nz * o], t0 = i / parts, t1 = (i + 1) / parts;
        b.quad(at(t1, low), at(t0, low), at(t0, y), at(t1, y), shade(color, 0.9 + 0.16 * R.next()));
        if (e.sea) b.quad(at(t1, y + 0.02), at(t0, y + 0.02), at(t0, y + 0.02, -0.8), at(t1, y + 0.02, -0.8), '#e6d8ba');
      }
    }
  });
}

// Lanes are paved ribbons; the steep parts become steps.
function lanes(trail = false) {
  LANES.forEach((path, n) => {
    if (path.trail !== trail) return;
    const { samples, half, country } = path, lift = laneLift(path);
    const edge = (s, side, y) => [s.x - s.tz * half * side, y + lift, s.z + s.tx * half * side];
    for (let i = 1; i < samples.length; i++) {
      const p = samples[i - 1], q = samples[i];
      if (squareAt(p.x, p.z) && squareAt(q.x, q.z)) continue;
      // Where lanes meet, the older one keeps its paving. The mountain trail may start on top of a street.
      if (!trail && nearLanes((p.x + q.x) / 2, (p.z + q.z) / 2).some((o) => LANES.indexOf(o.path) < n && o.d < o.path.half - 0.2)) continue;
      const rise = q.y - p.y, steps = !country && Math.abs(rise) / (q.s - p.s) > 0.17 ? Math.max(2, Math.round(Math.abs(rise) / 0.17)) : 0;
      const mix = (t) => ({ x: lerp(p.x, q.x, t), z: lerp(p.z, q.z, t), y: lerp(p.y, q.y, t), tx: lerp(p.tx, q.tx, t), tz: lerp(p.tz, q.tz, t) });
      const parts = steps || 1;
      for (let k = 0; k < parts; k++) {
        const u = mix(k / parts), v = mix((k + 1) / parts), top = Math.max(u.y, v.y), yu = steps ? top : u.y, yv = steps ? top : v.y;
        const cols = country || steps ? 1 : Math.max(1, Math.round(half * 1.1));
        for (let j = 0; j < cols; j++) {
          const s0 = -1 + (2 * j) / cols, s1 = -1 + (2 * (j + 1)) / cols;
          const color = country ? shade('#d9bf90', 0.9 + 0.14 * R.next()) : steps ? shade(k % 2 ? '#d9c9a6' : '#cbb893', 1) : shade('#cfbc96', 0.86 + 0.18 * R.next());
          b.quad(edge(u, s0, yu), edge(u, s1, yu), edge(v, s1, yv), edge(v, s0, yv), color);
        }
        b.quad(edge(u, 1, yu - 0.9), edge(v, 1, yv - 0.9), edge(v, 1, yv), edge(u, 1, yu), STONE);
        b.quad(edge(v, -1, yv - 0.9), edge(u, -1, yu - 0.9), edge(u, -1, yu), edge(v, -1, yv), STONE);
        if (steps) {                          // front of the step, on its lower side
          const e = rise > 0 ? u : v, h = Math.abs(rise) / parts + 0.02, [s0, s1] = rise > 0 ? [-1, 1] : [1, -1];
          b.quad(edge(e, s0, top - h), edge(e, s1, top - h), edge(e, s1, top), edge(e, s0, top), '#b9a57f');
        }
      }
    }
    if (country) {                            // low lanterns along the way
      for (let i = 9; i < samples.length - 6; i += 13) {
        const s = samples[i], [x, , z] = edge(s, i % 2 ? 1 : -1, 0), h = s.y;
        b.column(x, h - 0.4, z, 0.17, 0.13, 1.2, 5, '#8c7b63');
        addPost(x, z, 0.17);
        b.box(x, h + 0.8, z, 0.24, 0.26, 0.24, '#fff0cf', 2);
        b.column(x, h + 1.06, z, 0.24, 0, 0.18, 4, IRON);
        addLamp(x, h, z, { power: 0.6, reach: 6.5, tall: 3, halo: 0.6, lampHeight: 0.95 });
      }
    }
  });
}

// Stone walls where the ground drops or rises beside lanes and squares, wherever no house stands.
// They are planned here as rows of pieces. walls.js joins and draws them at the very end.
const wallRuns = [], doors = [];
function walls() {
  // One row of pieces at x, z, that goes on in the direction tx, tz.
  const finish = (run) => {
    if (!run.length) return;
    const parts = run.map(({ x, z, turn, base, height }) => {
      addSolid(x, z, turn, 1.08, 0.18, 'wall');
      return { base, height, tone: 0.84 + 0.12 * R.next() };
    });
    const end = (o, k) => [o.x + o.tx * k * 1.05, o.z + o.tz * k * 1.05], first = end(run[0], -1);
    wallRuns.push({ parts, points: [first, ...run.map((o, i) => { const [x, z] = end(o, 1), [u, v] = run[i + 1] ? end(run[i + 1], -1) : [x, z]; return [(x + u) / 2, (z + v) / 2]; })] });
    run.length = 0;
  };
  const clear = (x, z, own) => !squareAt(x, z) && !isBlocked(x, z, 0.35) && nearLanes(x, z).every((p) => p.d > p.path.half + (p.path === own ? 0.14 : 0.9));
  // Short scraps of wall look untidy, so beside lanes only longer runs are built.
  const finishLong = (run) => { if (run.length > 2) finish(run); run.length = 0; };
  for (const path of LANES) {
    if (path.country) continue;
    for (const side of [-1, 1]) { const run = []; for (let s = 1.6; s < path.length - 1.5; s += 2.1) {
      const p = laneAt(path, s), mx = -p.tz * side, mz = p.tx * side, o = path.half + 0.22, x = p.x + mx * o, z = p.z + mz * o;
      const out = terrainHeight(p.x + mx * (path.half + 4), p.z + mz * (path.half + 4)) - p.y;
      if (!clear(x, z, path) || !clear(x + p.tx, z + p.tz, path) || !clear(x - p.tx, z - p.tz, path) || (out > -1.5 && out < 2)) { finishLong(run); continue; }
      run.push({ x, z, tx: p.tx, tz: p.tz, turn: Math.atan2(mx, mz), base: p.y, height: out < 0 ? 0.72 : Math.min(2.2, out * 0.6) });
    } finishLong(run); }
  }
  for (const { y, edges } of SQUARES) for (const e of edges) {
    if (e.sea) continue;
    const run = [], tx = (e.b[0] - e.a[0]) / e.length, tz = (e.b[1] - e.a[1]) / e.length;
    for (let s = 1.1; s < e.length - 0.6; s += 2.1) {
      const t = s / e.length, x = lerp(e.a[0], e.b[0], t) + e.nx * 0.2, z = lerp(e.a[1], e.b[1], t) + e.nz * 0.2;
      if (isBlocked(x, z, 0.35) || nearLanes(x, z).some((p) => p.d < p.path.half + 1.1)) { finish(run); continue; }
      const out = terrainHeight(x + e.nx * 5, z + e.nz * 5) - y;
      run.push({ x, z, tx, tz, turn: Math.atan2(e.nx, e.nz), base: y, height: out > 1.6 ? Math.min(2.6, out * 0.7) : 0.72 });
    }
    finish(run);
  }
}

// ---------- Small props ----------
function flowerPot(x, y, z, size = 1) {
  b.column(x, y, z, 0.24 * size, 0.34 * size, 0.5 * size, 6, '#b8623c');
  b.gem(x, y + 0.72 * size, z, 0.42 * size, '#4f8148');
  const c = R.pick(FLOWERS);
  for (let i = 0; i < 5; i++) {
    const a = R.range(0, TAU);
    b.gem(x + Math.cos(a) * 0.28 * size, y + R.range(0.75, 1.05) * size, z + Math.sin(a) * 0.28 * size, 0.12 * size, c);
  }
}
// A pot on the ground. Pots on roof gardens need no collider.
function streetPot(x, y, z, size) {
  flowerPot(x, y, z, size);
  addPost(x, z, 0.34 * size);
}
function lampPost(x, y, z, turn = 0, options) {
  b.at(x, y, z, turn, () => {
    b.column(0, 0, 0, 0.16, 0.1, 0.5, 6, IRON);
    b.column(0, 0.5, 0, 0.06, 0.05, 2.6, 5, IRON);
    b.column(0, 3.1, 0, 0.13, 0.21, 0.5, 4, '#fff0cf', 2);
    b.column(0, 3.6, 0, 0.3, 0, 0.28, 4, IRON);
  });
  addLamp(x, y, z, options);
  addPost(x, z, 0.16);
}
function bench(x, y, z, turn) {
  for (const u of [-0.7, -0.35, 0, 0.35, 0.7]) addPost(...fromFrame({ x, z, turn }, u, 0), 0.27);
  b.at(x, y, z, turn, () => {
    b.box(0, 0.42, 0, 1.9, 0.08, 0.5, WOOD, 0, true);
    b.box(0, 0.62, -0.24, 1.9, 0.36, 0.07, WOOD, 0, true);
    for (const s of [-0.75, 0.75]) b.box(s, 0, 0, 0.1, 0.42, 0.44, IRON);
  });
}
function cafeTable(x, y, z, color) {
  const turn = R.range(0, TAU);
  b.at(x, y, z, turn, () => {
    b.column(0, 0, 0, 0.05, 0.05, 2.5, 5, '#e8dfcc');
    b.column(0, 0.72, 0, 0.55, 0.55, 0.05, 8, '#f4ecd9');
    for (let i = 0; i < 8; i++) {
      const p = (a, r, h) => [Math.sin(a) * r, h, Math.cos(a) * r];
      const a0 = (i / 8) * TAU, a1 = ((i + 1) / 8) * TAU, c = i % 2 ? '#fbf3e0' : color;
      b.tri(p(a0, 1.5, 2.2), p(a1, 1.5, 2.2), [0, 2.8, 0], c);
      b.tri(p(a1, 1.5, 2.2), p(a0, 1.5, 2.2), [0, 2.75, 0], shade(c, 0.75));
    }
    for (const a of [0.4, 2.5, 4.6]) {
      addPost(...fromFrame({ x, z, turn }, Math.sin(a) * 0.95, Math.cos(a) * 0.95), 0.25);
      b.at(Math.sin(a) * 0.95, 0, Math.cos(a) * 0.95, a, () => {
        b.box(0, 0.42, 0, 0.42, 0.06, 0.42, WOOD, 0, true);
        b.box(0, 0.42, 0.2, 0.42, 0.5, 0.05, WOOD, 0, true);
        for (const s of [-0.17, 0.17]) b.box(s, 0, 0, 0.05, 0.42, 0.36, WOOD);
      });
    }
  });
}
// A sagging wire of small bulbs between two points.
function stringLights(p, q, sag = 0.9, bulbs = 12) {
  let old = p;
  for (let i = 1; i <= bulbs; i++) {
    const t = i / bulbs;
    const v = [lerp(p[0], q[0], t), lerp(p[1], q[1], t) - Math.sin(t * Math.PI) * sag, lerp(p[2], q[2], t)];
    b.quad(old, v, [v[0], v[1] + 0.03, v[2]], [old[0], old[1] + 0.03, old[2]], IRON);
    b.quad(v, old, [old[0], old[1] + 0.03, old[2]], [v[0], v[1] + 0.03, v[2]], IRON);
    if (i < bulbs) {
      b.gem(v[0], v[1] - 0.1, v[2], 0.1, '#fff3d6', 2);
      halos.push({ x: v[0], y: v[1] - 0.1, z: v[2], size: 0.32 });
    }
    old = v;
  }
}

// ---------- Houses ----------
const windowGlow = (numbers = R) => 0.04 + 0.94 * numbers.next();
const STOREY = 2.95;
// How far a window has to move up to stay clear of what is right outside.
// side is the middle of the wall it is in, u its place along that wall, y the height of its sill.
const riseOf = (side, u, y, height = walkHeight) => {
  const outside = [-0.5, 0, 0.5].flatMap((k) => [0.3, 0.8].map((out) => fromFrame(side, u + k, out)));
  return Math.max(0, Math.max(...outside.map(([x, z]) => height(x, z))) + 0.45 - y);
};

function windowFront(x, y, w, h, shutter) {
  b.panel(x, y - 0.1, 0.02, w + 0.24, h + 0.2, TRIM);
  b.panel(x, y, 0.04, w, h, GLASS, windowGlow());
  b.panel(x, y, 0.055, 0.06, h, TRIM);
  b.panel(x, y + h * 0.6, 0.055, w, 0.05, TRIM);
  b.box(x, y - 0.2, 0.1, w + 0.4, 0.1, 0.26, TRIM, 0, true);
  if (shutter) for (const s of [-1, 1]) b.box(x + s * (w * 0.75 + 0.13), y - 0.04, 0.05, w * 0.5, h + 0.08, 0.08, shutter, 0, true);
  if (R.chance(0.2)) {
    b.box(x, y - 0.12, 0.26, w + 0.2, 0.2, 0.26, '#a5573a', 0, true);
    const c = R.pick(FLOWERS);
    for (let i = 0; i < 4; i++) b.gem(x - w / 2 + (i + 0.4) * (w / 3.4), y + 0.17, 0.28 + R.range(-0.05, 0.08), 0.15, i % 2 ? '#5d934f' : c);
  }
}
function windowPlain(x, y, w, h, glow) {
  b.panel(x, y - 0.1, 0.02, w + 0.24, h + 0.2, TRIM);
  b.panel(x, y, 0.04, w, h, GLASS, glow);
}
// Door or shop opening with a rounded top.
function archway(x, w, h, fill, glow = 0) {
  const shape = (r, z, color, g, top) => {
    b.panel(x, 0, z, r * 2, h, color, g);
    for (let i = 0; i < 6; i++) {
      const a0 = (i / 6) * Math.PI, a1 = ((i + 1) / 6) * Math.PI;
      b.tri([x, h, z], [x + Math.cos(a0) * r, h + Math.sin(a0) * r * top, z], [x + Math.cos(a1) * r, h + Math.sin(a1) * r * top, z], color, g);
    }
  };
  shape(w / 2 + 0.18, 0.02, STONE, 0, 1);
  shape(w / 2, 0.045, fill, glow, 1);
}

function shopFront(x, w) {
  archway(x, w, 1.75, GLASS, 0.03 + 0.5 * R.next());
  b.box(x, 0, 0.08, w, 0.6, 0.12, shade(WOOD, 0.9));
  for (const o of [-w / 6, w / 6]) b.panel(x + o, 0.6, 0.06, 0.06, 1.5, '#4a3626');
  b.panel(x, 1.72, 0.065, w, 0.07, '#4a3626');
  for (let i = 0; i < 3; i++) b.gem(x + (i - 1) * w * 0.3, 0.72, 0.1, 0.13, R.pick(FLOWERS));
}

// Tiled slope between an eave edge (a to c) and a ridge edge (d to e), drawn as strips.
function tiles(a, c, e, d, color, strips) {
  const mix = (p, q, t) => [lerp(p[0], q[0], t), lerp(p[1], q[1], t), lerp(p[2], q[2], t)];
  for (let i = 0; i < strips; i++) {
    const t0 = i / strips, t1 = (i + 1) / strips;
    b.quad(mix(a, c, t0), mix(a, c, t1), mix(d, e, t1), mix(d, e, t0), shade(color, (i % 2 ? 0.86 : 1.02) + R.range(-0.04, 0.04)));
  }
}
function roof(w, d, y, kind, wall) {
  const color = R.pick(ROOFS), o = 0.38, l = -w / 2 - o, r = w / 2 + o, f = o, n = -d - o, m = -d / 2;
  const strips = Math.round(w / 0.62);
  if (kind === 'flat') {
    b.box(0, y, m, w + 0.2, 0.18, d + 0.2, TRIM, 0, true);
    for (const [x, z, bw, bd] of [[0, -0.1, w, 0.2], [0, -d + 0.1, w, 0.2], [-w / 2 + 0.1, m, 0.2, d], [w / 2 - 0.1, m, 0.2, d]]) b.box(x, y + 0.18, z, bw, 0.7, bd, wall);
    // Roof garden with a small pergola.
    for (let i = 0; i < 3; i++) flowerPot(-w / 2 + 0.7 + i * (w - 1.4) / 2, y + 0.18, -0.7, 0.9);
    for (const x of [-w / 2 + 0.6, w / 2 - 0.6]) for (const z of [-1.4, -d + 0.8]) b.box(x, y + 0.18, z, 0.12, 2.2, 0.12, WOOD);
    for (let i = 0; i < 7; i++) b.box(0, y + 2.38, -1.4 - i * (d - 2.2) / 6, w - 0.8, 0.1, 0.14, WOOD, 0, true);
    return 0;
  }
  const h = kind === 'side' ? w * 0.3 : d * 0.26;
  b.quad([l, y, n], [r, y, n], [r, y, f], [l, y, f], shade(color, 0.5));
  if (kind === 'side') {                       // gable faces the street
    tiles([l, y, n], [l, y, f], [0, y + h, f], [0, y + h, n], color, Math.round(d / 0.62));
    tiles([r, y, f], [r, y, n], [0, y + h, n], [0, y + h, f], color, Math.round(d / 0.62));
    b.tri([l, y, f], [r, y, f], [0, y + h, f], wall);
    b.tri([r, y, n], [l, y, n], [0, y + h, n], wall);
    b.panel(0, y + h * 0.28, f + 0.02, 0.5, 0.6, GLASS, windowGlow());
  } else {
    const s = kind === 'hip' ? Math.min(w * 0.3, 2.2) : 0;
    tiles([l, y, f], [r, y, f], [r - s, y + h, m], [l + s, y + h, m], color, strips);
    tiles([r, y, n], [l, y, n], [l + s, y + h, m], [r - s, y + h, m], color, strips);
    const c = s ? shade(color, 0.94) : wall;
    b.tri([r, y, f], [r, y, n], [r - s, y + h, m], c);
    b.tri([l, y, n], [l, y, f], [l + s, y + h, m], c);
  }
  const cx = R.range(-w * 0.3, w * 0.3), cz = m + R.range(-1, 1);
  b.box(cx, y, cz, 0.6, h + 0.9, 0.6, shade(wall, 0.95));
  b.box(cx, y + h + 0.9, cz, 0.8, 0.14, 0.8, TRIM, 0, true);
  return h;
}

// Origin is the middle of the front wall at street level; the street is toward +z.
function drawHouse(x, y, z, turn, w, d, floors, { shop = false, roofKind, foot = 0.5 } = {}) {
  let lantern, way, height;                   // the lantern, the place of the door and the height of the roof
  const plain = [];                           // the walls with plain windows, see plainWindows()
  const wall = rgb(R.pick(WALLS)).map((v, i) => lerp(v, CREAM[i], 0.2) * R.range(0.93, 1.04)), H = STOREY, top = floors * H + 0.25;
  const shutter = R.chance(0.86) ? R.pick(SHUTTERS) : null;
  const cols = Math.max(2, Math.floor((w - 0.5) / 2.05)), step = w / cols;
  b.at(x, y, z, turn, () => {
    b.box(0, -foot, -d / 2, w, top + foot, d, wall);
    const cellar = foot > 3.6;                // painted storey below street level, on steep ground
    b.box(0, -foot, -d / 2, w + 0.03, 0.65 + foot - (cellar ? H : 0), d + 0.03, shade(STONE, 0.88));
    b.box(0, top - 0.24, -d / 2, w + 0.3, 0.24, d + 0.3, TRIM, 0, true);
    if (R.chance(0.4)) b.box(0, H + 0.05, -d / 2, w + 0.14, 0.14, d + 0.14, TRIM, 0, true);

    const door = R.int(0, cols - 1), aside = -w / 2 + (door + 0.5) * step;
    way = { x: x + aside * Math.cos(turn), y, z: z - aside * Math.sin(turn), turn };
    const middle = (i) => -w / 2 + (i + 0.5) * step;
    // On a sloping street the whole ground floor row moves up a little.
    const up = Math.min(0.65, Math.max(...Array.from({ length: cols }, (_, i) => (i === door ? 0 : riseOf({ x, z, turn }, middle(i), y + 1.05)))));
    for (let i = 0; i < cols; i++) {
      const cx = middle(i);
      if (i === door) archway(cx, 1.15, 1.95, R.pick(['#5a3b28', '#3e5a4e', '#7a3b2c', '#33505c']));
      else if (shop) shopFront(cx, Math.min(1.6, step - 0.5));
      else windowFront(cx, 1.05 + up, 0.8, 1.2, null);
      for (let f = 1; f < floors; f++) {
        windowFront(cx, f * H + 0.85, 0.85, 1.4, shutter);
        if (R.chance(0.09)) {                 // balcony
          b.box(cx, f * H + 0.45, 0.45, 1.8, 0.12, 0.9, STONE, 0, true);
          b.box(cx, f * H + 1.35, 0.87, 1.8, 0.06, 0.05, IRON, 0, true);
          for (let k = 0; k < 7; k++) b.box(cx - 0.87 + k * 0.29, f * H + 0.57, 0.87, 0.04, 0.8, 0.04, IRON);
        }
      }
    }
    if (shop) {                               // striped awning
      const c = R.pick(AWNINGS), n = Math.round(w / 0.55), sw = (w - 0.4) / n, out = 1.5;
      // On a sloping street it hangs higher, so it stays above people's heads.
      const ground = Math.max(...[-w / 2, 0, w / 2].map((u) => walkHeight(...fromFrame({ x, z, turn }, u, out)))) - y;
      const lift = clamp(ground - 0.2, 0, 0.5), y0 = 3.05 + lift, y1 = 2.5 + lift;
      for (let i = 0; i < n; i++) {
        const l = -w / 2 + 0.2 + i * sw, r = l + sw, k = i % 2 ? '#fbf1dc' : c;
        b.quad([l, y1, out], [r, y1, out], [r, y0, 0.05], [l, y0, 0.05], k);
        b.quad([l, y0 - 0.03, 0.05], [r, y0 - 0.03, 0.05], [r, y1 - 0.03, out], [l, y1 - 0.03, out], shade(k, 0.7));
        b.quad([l, y1 - 0.28, out], [r, y1 - 0.28, out], [r, y1, out], [l, y1, out], k);
      }
    }
    for (const [sx, sz, a, len] of [[0, -d, Math.PI, w], [w / 2, -d / 2, Math.PI / 2, d], [-w / 2, -d / 2, -Math.PI / 2, d]]) {
      const [wx, wz] = fromFrame({ x, z, turn }, sx, sz), n = Math.max(1, Math.floor(len / 3.2));
      for (let f = cellar ? -1 : 0; f < floors; f++) {
        plain.push({ side: { x: wx, z: wz, turn: turn + a }, sill: y + f * H + 0.9, gap: len / n, glows: Array.from({ length: n }, () => windowGlow(f ? R : R2)) });
      }
    }
    // Lantern beside the door.
    if (R.chance(0.42)) {
      const lx = -w / 2 + (door + 0.5) * step + 0.95;
      b.box(lx, 2.45, 0.16, 0.2, 0.32, 0.2, '#fff0cf', 2, true);
      b.box(lx, 2.77, 0.12, 0.28, 0.08, 0.3, IRON, 0, true);
      const s = Math.sin(turn), c = Math.cos(turn);
      lantern = [x + lx * c + 0.5 * s, y, z - lx * s + 0.5 * c, { power: 0.5, reach: 5.5, tall: 4, halo: 0.55, lampHeight: 2.6 }];
    }
    height = roof(w, d, top, roofKind ?? R.pick(['gable', 'gable', 'gable', 'hip', 'hip', 'side', 'side', 'flat']), wall);
  });
  return { lantern, way, plain, heights: { eave: y + top, top: y + top + height } };
}
const plainRows = [];
const settle = ({ lantern, way, plain }) => {
  doors.push(way);
  plainRows.push(...plain);
  if (lantern) addLamp(...lantern);
};
// Plain windows on the sides and the back of the houses. They are drawn last, when everything next to them stands.
// A row stays level: it moves up as a whole, and a window without room is left out.
function plainWindows() {
  const height = (x, z) => Math.max(walkHeight(x, z), builtHeight(x, z));
  for (const { side, sill, gap, glows } of plainRows.splice(0)) {
    const row = glows.map((glow, i) => ({ glow, u: (i + 0.5 - glows.length / 2) * gap })).map((o) => ({ ...o, up: riseOf(side, o.u, sill, height) })).filter((o) => o.up < 0.5);
    const up = Math.max(0, ...row.map((o) => o.up));
    b.at(side.x, sill + up, side.z, side.turn, () => row.forEach(({ u, glow }) => windowPlain(u, 0, 0.75, 1.25, glow)));
  }
}
const moved = [];
function house(x, y, z, turn, w, d, floors, options) {
  const cx = x - (Math.sin(turn) * d) / 2, cz = z - (Math.cos(turn) * d) / 2, town = b, moves = willMove(cx, cz);
  if (moves) b = new Builder();               // it only keeps the place for now; movedHouses() draws it
  const drawn = drawHouse(x, y, z, turn, w, d, floors, options);
  b = town;
  addSolid(cx, cz, turn, w / 2, d / 2, 'house', drawn.heights);
  if (moves) moved.push([solids.at(-1), floors, options]);
  else settle(drawn);
}
// Houses that got a new place beside a path, see layBeachPath() in layout.js.
function movedHouses() {
  for (const [o, floors, options] of moved) {
    const ground = (list) => list.map(([i, j]) => terrainHeight(...fromFrame(o, i * o.hw, j * o.hd))), [x, z] = fromFrame(o, 0, o.hd);
    const y = Math.max(...ground([[-1, 1], [0, 1.2], [1, 1]])) + 0.1, low = Math.min(...ground([[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]));
    const drawn = drawHouse(x, y, z, o.turn, o.hw * 2, o.hd * 2, floors, { ...options, foot: y - low + 1 });
    Object.assign(o, drawn.heights);
    settle(drawn);
  }
}

// Build a house if the spot is free and not too steep. x, z is the middle of its front wall.
function tryHouse(x, z, turn, w, d, floors, y, options = {}) {
  const cx = x - (Math.sin(turn) * d) / 2, cz = z - (Math.cos(turn) * d) / 2;
  if (!canBuild(cx, cz, turn, w / 2, d / 2, options.gap)) return false;
  const ground = [[-0.5, 0], [0.5, 0], [-0.5, -1], [0.5, -1], [0, -0.5]].map(([i, j]) => terrainHeight(...fromFrame({ x, z, turn }, i * w, j * d)));
  const low = Math.min(...ground), high = Math.max(...ground);
  if (y - low > 8.5 || high - y > floors * 2.95 - (options.deep ? 0.2 : 1.5)) return false;
  house(x, y, z, turn, w, d, floors, { ...options, foot: Math.max(0.8, y - low + 1) });
  // Some houses grow a lower wing at the side or back.
  if (R.chance(0.13)) {
    const aw = R.range(3, 4.6), ad = R.range(3.6, 5.6), side = R.pick([-1, 1]), back = R.chance(0.35);
    const [ax, az] = back ? fromFrame({ x, z, turn }, R.range(-1, 1), -d + 0.1) : fromFrame({ x, z, turn }, side * (w / 2 + aw / 2 - 0.1), -R.range(0.6, d - ad > 0.8 ? d - ad : 0.8));
    const [mx, mz] = [ax - (Math.sin(turn) * ad) / 2, az - (Math.cos(turn) * ad) / 2];
    if (canBuild(mx, mz, turn, aw / 2, ad / 2, -0.3)) {
      const g = terrainHeight(mx, mz);
      if (Math.abs(g - y) < 3) house(ax, y, az, turn, aw, ad, Math.max(1, floors - R.int(1, 2)), { foot: Math.max(1, y - g + 3), roofKind: R.pick(['gable', 'side', 'hip', 'flat']) });
    }
  }
  return true;
}
// How built-up the town is: 1 in the middle, falling to 0 in the fields.
const crowd = (x, z) => 1 - smoothstep(0.72, 1.4, Math.hypot((x + 4) / 104, (z + 58) / 78));

// Walk along a frontage and build a row: mostly joined and in line, with a gap or a step back now and then.
function frontage(length, spot, { shops, storeys, deep, full = 1 }) {
  let s = R.range(0.2, 1.5), group = R.int(3, 6);
  while (s < length - 3) {
    let w = R.range(5.2, 8.4), built = false;
    const p = spot(s + w / 2);
    if (R.next() < full * (0.08 + crowd(p.x, p.z) * 1.05)) {
      const d = R.range(7, 8.8), back = R.chance(0.8) ? 0.12 : R.range(0.5, 1.5), floors = R.pick(storeys), lean = R.range(-0.035, 0.035);
      for (const [width, set] of [[w, back], [w, 0.12], [5, 0.12], [4.6, 0.9]]) {
        const q = spot(s + width / 2);
        if (tryHouse(q.x + q.mx * set, q.z + q.mz * set, Math.atan2(-q.mx, -q.mz) + lean, width, d, floors, q.y, { shop: set < 0.6 && R.chance(shops), deep })) { w = width; built = true; break; }
      }
    }
    if (!built) { s += 1.2; continue; }
    s += w + 0.05;
    if (--group === 0) { s += R.range(1.6, 4.5); group = R.int(2, 6); }
  }
}
function townHouses() {
  for (const square of SQUARES) for (const e of square.edges) {
    if (e.sea) continue;
    frontage(e.length, (s) => ({ x: lerp(e.a[0], e.b[0], s / e.length), z: lerp(e.a[1], e.b[1], s / e.length), y: square.y, mx: e.nx, mz: e.nz }),
      { shops: square.name === 'quay' ? 0.5 : 0.25, deep: square.name === 'quay', storeys: square.name === 'quay' ? [3, 3, 4, 4] : [2, 3, 3] });
  }
  for (const path of LANES) {
    if (path.country) continue;
    for (const side of [1, -1]) frontage(path.length, (s) => {
      const p = laneAt(path, clamp(s, 0, path.length));
      return { x: p.x - p.tz * side * path.half, z: p.z + p.tx * side * path.half, y: p.y, mx: -p.tz * side, mz: p.tx * side };
    }, { shops: path.name === 'ravine' ? 0.45 : 0.1, storeys: [2, 2, 3, 3, 3, 4], full: /stair|grand/.test(path.name) ? 0.55 : 1 });
  }
}
// A few houses behind the rows, turned like their neighbours, and farmhouses up the hill.
function looseHouses() {
  const nearest = (x, z) => solids.reduce((best, o) => { const d = o.kind === 'house' ? Math.hypot(o.x - x, o.z - z) : 99; return d < best.d ? { d, turn: o.turn } : best; }, { d: 99, turn: 0 });
  const add = (tries, most, [x0, x1, z0, z1], wanted) => {
    for (let i = 0, count = 0; i < tries && count < most; i++) {
      const x = R.range(x0, x1), z = R.range(z0, z1), y = terrainHeight(x, z), home = nearest(x, z);
      if (y < 4 || squareAt(x, z) || !wanted(x, z, home.d)) continue;
      const dx = terrainHeight(x + 3, z) - terrainHeight(x - 3, z), dz = terrainHeight(x, z + 3) - terrainHeight(x, z - 3);
      if (Math.hypot(dx, dz) / 6 > 0.7) continue;
      const turn = home.d < 20 ? home.turn + R.range(-0.12, 0.12) : Math.atan2(-dx, -dz + 1.5);
      if (tryHouse(x, z, turn, R.range(5.4, 8), R.range(6, 8), R.pick([2, 2, 3]), y + 0.15, { gap: 1.2 })) count++;
    }
  };
  add(1200, 12, [-100, 100, -135, 0], (x, z, d) => d > 9 && d < 17 && R.next() < crowd(x, z));
  add(1500, 24, [-140, 140, -205, -20], (x, z, d) => d > 17 && landDistance(x, z) > 10);
}

// ---------- Landmarks ----------
function stripedBox(x, y, z, w, h, d, light, dark, band) {
  for (let i = 0, v = 0; v < h; i++, v += band) b.box(x, y + v, z, w, Math.min(band, h - v), d, i % 2 ? dark : light);
}
function cathedral() {
  const { y } = SQUARES[1], light = '#f5ecda', dark = '#7f9188', lead = '#7fa3a0';
  b.at(CATHEDRAL.x, y, CATHEDRAL.z, CATHEDRAL.turn, () => {
    // Steps, side aisles, nave and crossing.
    b.box(0, 0, 1, 23, 0.3, 36, '#e2d5b8');
    stripedBox(0, 0.3, 0, 20, 7.2, 30, light, dark, 0.9);
    stripedBox(0, 0.3, 0, 11, 13.5, 30.6, light, dark, 0.9);
    stripedBox(0, 0.3, -7, 25, 9.9, 11, light, dark, 0.9);
    const slope = (x0, y0, x1, y1, z0, z1) => (x0 < x1
      ? tiles([x0, y0, z0], [x0, y0, z1], [x1, y1, z1], [x1, y1, z0], '#a8593a', 24)
      : tiles([x0, y0, z1], [x0, y0, z0], [x1, y1, z0], [x1, y1, z1], '#a8593a', 24));
    slope(-10.4, 7.4, -5.4, 9.6, -15.2, 15.2); slope(10.4, 7.4, 5.4, 9.6, -15.2, 15.2);
    slope(-6, 13.7, 0, 17.2, -15.6, 15.2); slope(6, 13.7, 0, 17.2, -15.6, 15.2);
    b.tri([6, 13.7, -15.4], [-6, 13.7, -15.4], [0, 17.2, -15.4], light);
    for (const s of [-1, 1]) {                 // transept roofs
      tiles([s < 0 ? -12.9 : 5, 10.1, -1.2], [s < 0 ? -5 : 12.9, 10.1, -1.2], [s < 0 ? -5 : 12.9, 13, -7], [s < 0 ? -12.9 : 5, 13, -7], '#a8593a', 12);
      tiles([s < 0 ? -5 : 12.9, 10.1, -12.8], [s < 0 ? -12.9 : 5, 10.1, -12.8], [s < 0 ? -12.9 : 5, 13, -7], [s < 0 ? -5 : 12.9, 13, -7], '#a8593a', 12);
      b.at(s * 12.5, 0, -7, s * Math.PI / 2, () => {
        b.tri([-5.6, 10.1, 0.02], [5.6, 10.1, 0.02], [0, 13, 0.02], light);
        b.at(0, 2.5, 0, 0, () => archway(0, 2.2, 4, GLASS, 0.02));
      });
    }
    // Facade with three doors and a rose window.
    b.at(0, 0.3, 15.35, 0, () => {
      const banded = (y0, w, h, zz) => { for (let i = 0; i < Math.round(h / 0.95); i++) { b.panel(0, y0 + i * 0.95, zz, w, 0.7, light); b.panel(0, y0 + i * 0.95 + 0.7, zz, w, 0.25, i % 2 ? '#c98f7a' : '#9fb0a4'); } };
      banded(0, 20.4, 7.6, 0);
      banded(7.6, 11.4, 5.7, 0.02);
      b.tri([-6.3, 13.5, 0.03], [6.3, 13.5, 0.03], [0, 18, 0.03], '#efe2c8');
      b.box(0, 7.4, 0.1, 21, 0.4, 0.5, TRIM, 0, true);
      b.box(0, 13.2, 0.1, 12.6, 0.4, 0.5, TRIM, 0, true);
      for (const px of [-10.2, -5.6, 5.6, 10.2]) {
        const h = Math.abs(px) > 8 ? 8.6 : 14.6;
        stripedBox(px, 0, 0.1, 1, h, 0.9, light, dark, 0.9);
        b.column(px, h, 0.1, 0.75, 0, 2.6, 4, light, 0, Math.PI / 4);
      }
      b.at(0, 0, 0.04, 0, () => archway(0, 2.8, 3.6, '#5a3b28'));
      for (const px of [-7.8, 7.8]) b.at(px, 0, 0.04, 0, () => archway(0, 1.9, 2.8, '#5a3b28'));
      const disc = (r, zz, color, glow) => {
        for (let i = 0; i < 16; i++) {
          const a0 = (i / 16) * TAU, a1 = ((i + 1) / 16) * TAU;
          b.tri([0, 10.3, zz], [Math.cos(a0) * r, 10.3 + Math.sin(a0) * r, zz], [Math.cos(a1) * r, 10.3 + Math.sin(a1) * r, zz], color, glow);
        }
      };
      disc(2.3, 0.05, STONE, 0); disc(1.95, 0.08, '#4b6c8c', 0.01);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI, s = 0.06, c = Math.cos(a), k = Math.sin(a);
        b.quad([-c * 1.95 + k * s, 10.3 - k * 1.95 - c * s, 0.1], [c * 1.95 + k * s, 10.3 + k * 1.95 - c * s, 0.1], [c * 1.95 - k * s, 10.3 + k * 1.95 + c * s, 0.1], [-c * 1.95 - k * s, 10.3 - k * 1.95 + c * s, 0.1], TRIM);
      }
    });
    // Aisle windows.
    for (const s of [-1, 1]) for (const z of [3, 7.5, 12]) b.at(s * 10, 2, z, s * Math.PI / 2, () => archway(0, 1.3, 2.6, GLASS, 0.02));
    // Dome on an eight-sided drum.
    b.column(0, 12, -7, 6.6, 6.6, 6.2, 8, light, 0, Math.PI / 8);
    b.column(0, 18.2, -7, 7, 7, 0.5, 8, TRIM, 0, Math.PI / 8);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      b.at(Math.sin(a) * 6.14, 14, -7 + Math.cos(a) * 6.14, a, () => archway(0, 1.3, 2.1, GLASS, 0.02));
    }
    const rows = 7, segs = 16, pt = (i, j) => {
      const t = (j / rows) * (Math.PI / 2) * 0.94, a = (i / segs) * TAU;
      return [Math.sin(a) * 6.5 * Math.cos(t), 18.7 + 7.6 * Math.sin(t), -7 + Math.cos(a) * 6.5 * Math.cos(t)];
    };
    for (let j = 0; j < rows; j++) for (let i = 0; i < segs; i++) b.quad(pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1), shade(lead, i % 2 ? 0.88 : 1.04));
    b.column(0, 26, -7, 1.05, 1.05, 2.2, 8, light);
    b.column(0, 28.2, -7, 1.35, 0, 2, 8, lead);
    b.gem(0, 30.5, -7, 0.32, '#f2c14e');
  });
  // Striped bell tower beside the church.
  const [tx, tz] = fromFrame(CATHEDRAL, 15.6, 9), [nx, nz] = fromFrame(CATHEDRAL, 0, -7);
  b.at(tx, y, tz, CATHEDRAL.turn, () => {
    stripedBox(0, 0, 0, 5.4, 31.5, 5.4, light, dark, 1.05);
    b.box(0, 31.5, 0, 6.3, 0.6, 6.3, TRIM, 0, true);
    b.column(0, 32.1, 0, 3.9, 0, 5.4, 4, '#a8593a', 0, Math.PI / 4);
    for (const s of [-1, 1]) for (const t of [-1, 1]) b.column(s * 2.7, 32.1, t * 2.7, 0.5, 0, 1.9, 4, light, 0, Math.PI / 4);
    b.gem(0, 37.7, 0, 0.3, '#f2c14e');
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      b.at(Math.sin(a) * 2.7, 0, Math.cos(a) * 2.7, a, () => {
        b.at(0, 25.5, 0, 0, () => { for (const x of [-1.3, 0, 1.3]) archway(x, 0.8, 3, '#3a3f45', 0.03); });
        b.at(0, 18, 0, 0, () => { for (const x of [-0.75, 0.75]) archway(x, 0.8, 2.6, '#3a3f45', 0.03); });
        b.at(0, 11, 0, 0, () => archway(0, 0.8, 2.4, '#3a3f45', 0.03));
      });
    }
  });
  addSolid(CATHEDRAL.x, CATHEDRAL.z, CATHEDRAL.turn, 10.2, 15.5);
  addSolid(nx, nz, CATHEDRAL.turn, 12.6, 5.6);
  addSolid(tx, tz, CATHEDRAL.turn, 2.8, 2.8);
  addLamp(CATHEDRAL.x, y, CATHEDRAL.z, { power: 0.62, reach: 44, tall: 30, halo: 0 });
}
// Slender brick watch tower among the upper houses.
function watchTower() {
  const x = 82, z = -71, turn = 0.35, y = terrainHeight(x, z) - 0.6;
  b.at(x, y, z, turn, () => {
    b.box(0, -2, 0, 4.4, 20, 4.4, '#b5623f');
    b.box(0, 18, 0, 5.8, 1.1, 5.8, TRIM, 0, true);
    b.box(0, 19.1, 0, 5.2, 4.6, 5.2, '#f1e6d0');
    for (let i = 0; i < 4; i++) for (const s of [-1.9, 0, 1.9]) b.at(0, 0, 0, (i * Math.PI) / 2, () => b.box(s, 23.7, 2.2, 0.95, 0.9, 0.7, '#f1e6d0'));
    for (let i = 0; i < 4; i++) b.at(0, 0, 0, (i * Math.PI) / 2, () => {
      b.at(0, 19.4, 2.61, 0, () => archway(0, 1.6, 2.2, '#3a3f45', 0.03));
      for (const h of [5, 11]) b.at(0, h, 2.21, 0, () => archway(0, 0.6, 1.3, '#3a3f45', 0.03));
    });
    b.column(0, 23.7, 0, 0.9, 0.7, 2.6, 6, '#f1e6d0');
    b.column(0, 26.3, 0, 1.1, 0, 1.4, 6, '#7fa3a0');
  });
  addSolid(x, z, turn, 2.3, 2.3);
}
function fountain() {
  const [x, z] = [-43.5, -61], { y } = SQUARES[1];
  b.column(x, y, z, 2.9, 2.9, 0.25, 10, '#e2d5b8');
  b.column(x, y + 0.25, z, 2.3, 2.4, 0.6, 10, STONE);
  b.column(x, y + 0.86, z, 2.1, 2.1, 0.02, 10, '#6db7c4');
  b.column(x, y + 0.8, z, 0.35, 0.25, 1.3, 6, STONE);
  b.column(x, y + 2.1, z, 0.3, 1.05, 0.35, 8, STONE);
  b.column(x, y + 2.46, z, 0.9, 0.9, 0.02, 8, '#6db7c4');
  b.column(x, y + 2.4, z, 0.14, 0, 1, 6, '#d8f1f5');
  addSolid(x, z, 0, 2.5, 2.5);
}

// ---------- Harbour ----------
function harbour() {
  b.at(PIER.x, 0, PIER.z, PIER.turn, () => {
    for (let r = PIER.from; r < PIER.to; r += 0.55) b.box(0, PIER.y - 0.16, r, PIER.half * 2, 0.16, 0.5, shade('#a07a52', 0.82 + 0.28 * R.next()), 0, true);
    for (let r = PIER.from + 4; r < PIER.to + 1; r += 4.2) for (const s of [-1, 1]) {
      b.column(s * PIER.half, -5, r, 0.2, 0.18, 8.3, 6, '#6a4a30');
      addPost(...fromFrame(PIER, s * PIER.half, r), 0.2);
    }
    for (const s of [-1, 1]) b.box(s * (PIER.half - 0.2), PIER.y - 0.42, (PIER.from + PIER.to) / 2, 0.25, 0.26, PIER.to - PIER.from, '#6a4a30', 0, true);
  });
  for (const [r, side] of [[6, 1], [17, -1], [28, 1], [36, -1]]) {
    const [x, z] = fromFrame(PIER, side * 1.9, r);
    lampPost(x, PIER.y, z, 0, { reach: 9 });
  }
  const { y, edges } = SQUARES[0];
  for (const e of edges) {
    if (!e.sea) continue;
    const turn = Math.atan2(e.nx, e.nz), at = (s, inside) => [e.a[0] + ((e.b[0] - e.a[0]) * s) / e.length - e.nx * inside, e.a[1] + ((e.b[1] - e.a[1]) * s) / e.length - e.nz * inside];
    const free = (x, z) => Math.hypot(x - PIER.x, z - PIER.z) > 4.5;
    for (let s = 1.2; s < e.length; s += 3.3) {
      const [x, z] = at(s, 0.45);
      if (!free(x, z)) continue;
      b.column(x, y, z, 0.2, 0.26, 0.55, 6, '#4b4f55');
      addPost(x, z, 0.26);
    }
    for (let s = Math.min(4, e.length / 2); s < e.length - 1; s += 12) {
      const [x, z] = at(s, 1.15), [bx, bz] = at(s + 3.4, 2);
      if (free(x, z)) lampPost(x, y, z, turn, { reach: 11, power: 0.9, tall: 6 });
      if (s + 5 < e.length && R.chance(0.7) && free(bx, bz)) bench(bx, y, bz, turn);
    }
  }
}

// Cafe terraces: two short rows of tables with bulbs strung above them.
function cafes() {
  for (const [x, z, turn, columns, color] of [[-34.5, -5, 1.45, 3, 2], [-15.5, -37, 0.75, 3, 0], [6, -47.5, 0.32, 3, 1], [31, -49, -0.22, 3, 3], [-62, -56.5, 0.62, 2, 0], [-5, -72, 0.4, 2, 2], [66, -60, -0.4, 2, 1]]) {
    const place = squareAt(x, z), at = (u, v) => fromFrame({ x, z, turn }, u, v);
    if (!place) continue;
    for (let i = 0; i < columns; i++) for (const row of [-1.8, 1.8]) {
      const [tx, tz] = at((i - (columns - 1) / 2) * 3.7 + R.range(-0.3, 0.3), row + R.range(-0.3, 0.3));
      if (!insidePolygon(place.outline, tx, tz) || isBlocked(tx, tz, 1.4) || nearLanes(tx, tz).some((p) => p.d < p.path.half + 1.3)) continue;
      cafeTable(tx, place.y, tz, AWNINGS[color]);
      addSolid(tx, tz, 0, 0.45, 0.45);
    }
    const wide = columns * 1.85 + 0.4, posts = [[-wide, -3.7], [wide, -3.7], [wide, 3.7], [-wide, 3.7]].map(([u, v]) => at(u, v));
    if (!posts.every(([px, pz]) => insidePolygon(place.outline, px, pz))) continue;
    posts.forEach(([px, pz], i) => {
      const [qx, qz] = posts[(i + 1) % 4];
      b.column(px, place.y, pz, 0.07, 0.05, 4.6, 5, IRON);
      addPost(px, pz, 0.07);
      stringLights([px, place.y + 4.6, pz], [qx, place.y + 4.6, qz], 0.6, 9);
    });
  }
}

// A place for a lamp at the edge of a lane. Where another lane crosses, it moves aside.
function lampSpot(path, s, side) {
  const o = path.half - 0.28;
  const spots = [[0, side], [0, -side], [3, side], [-3, side], [5, side], [-5, side]].map(([along, k]) => {
    const p = laneAt(path, s + along);
    return { x: p.x - p.tz * k * o, y: p.y, z: p.z + p.tx * k * o, turn: Math.atan2(p.tx, p.tz) };
  });
  return spots.find((q) => nearLanes(q.x, q.z).every((p) => p.path === path || p.d > p.path.half - 0.6)) ?? spots[0];
}
function streetLife() {
  for (const path of LANES) {
    if (path.country) continue;
    let side = 1;
    for (let s = 3; s < path.length - 1; s += path.half > 1.4 ? R.range(9, 13) : 15) {
      const p = laneAt(path, s);
      side = -side;
      if (squareAt(p.x, p.z)) continue;
      const lamp = lampSpot(path, s, side);
      lampPost(lamp.x, lamp.y, lamp.z, lamp.turn, { reach: 9.5, power: 0.85 * (0.45 + 0.55 * crowd(p.x, p.z)) });
    }
    // Pots by the walls, and bulbs between facing houses.
    for (let s = 1; s < path.length; s += R.range(5, 11)) {
      const p = laneAt(path, s), k = R.pick([-1, 1]), o = path.half - 0.25, x = p.x - p.tz * k * o, z = p.z + p.tx * k * o;
      if (!squareAt(x, z) && isBlocked(x, z, 0.9)) streetPot(x, p.y, z, R.range(0.6, 0.9));
    }
    for (let s = 5; s < path.length; s += R.range(8, 14)) {
      const p = laneAt(path, s), ends = [-1, 1].map((k) => {         // both ends hang on the wall of a house
        const y = p.y + R.range(4.4, 5.2);
        for (let o = path.half; o < path.half + 3.5; o += 0.1) {
          const x = p.x - p.tz * k * o, z = p.z + p.tx * k * o;
          if (builtHeight(x, z, 'eave') > y + 0.3) return [x, y, z];
        }
      });
      if (path.half > 1.4 && ends.every(Boolean)) stringLights(...ends, 0.5, 8);
    }
  }
  for (const [x, z] of [[-83, -76], [-84, -100], [-53, -96], [-38, -66], [-52, -51], [-66, -59], [-12, -71], [2, -77], [60, -58], [72, -60], [18, -92], [28, -97]]) lampPost(x, squareAt(x, z).y, z, 0, { reach: 10 });
  // Benches follow the wall next to them and look out over it. The one by the well has the wall behind it.
  for (const [x, z, turn] of [[-36.85, -61.4, 1.373], [-37.51, -58.06, 1.373], [-39.88, -53.64, 0.588], [-7, -80, -0.153], [59.17, -54.53, -0.427], [62.26, -53.13, -0.427], [24.94, -85.9, -0.266]]) bench(x, squareAt(x, z).y, z, turn);
  for (const [x, z] of [[6, -72], [-13, -76], [60.5, -64.5], [73, -63], [18, -96], [31, -92], [-87, -84], [-46, -89]]) streetPot(x, squareAt(x, z).y, z, 1.4);
}

// ---------- Outside the walls ----------
// Round stone floor with benches and lamps that face the town.
function viewFloor({ x, y, z, r }) {
  const t = y + 0.15, toTown = Math.atan2(TOWN.x - x, TOWN.z - z);
  b.column(x, y - 4, z, r + 0.5, r, 4.15, 18, '#c7b48f');
  b.column(x, t, z, r - 1.2, r - 1.2, 0.03, 18, '#dccba6');
  b.column(x, t, z, 2.2, 2.2, 0.05, 12, '#b9a27a');
  for (const o of [-0.32, 0.32]) bench(x + Math.sin(toTown + o) * 4.4, t, z + Math.cos(toTown + o) * 4.4, toTown);
  for (const o of [-1.75, 1.75]) lampPost(x + Math.sin(toTown + o) * (r - 1.1), t, z + Math.cos(toTown + o) * (r - 1.1), 0, { reach: 9, power: 0.6 });
  return { t, toTown };
}
function lookout() {
  const { x, z } = VIEWPOINT, { t, toTown } = viewFloor(VIEWPOINT);
  // Vine pergola behind the benches.
  const pergola = { x: x - Math.sin(toTown) * 3.6, z: z - Math.cos(toTown) * 3.6, turn: toTown };
  b.at(pergola.x, t, pergola.z, toTown, () => {
    for (const px of [-2.6, 2.6]) for (const pz of [-1.4, 1.4]) {
      b.box(px, 0, pz, 0.3, 2.7, 0.3, '#efe3c8');
      addPost(...fromFrame(pergola, px, pz), 0.2);
    }
    for (const pz of [-1.4, 1.4]) b.box(0, 2.7, pz, 6.2, 0.18, 0.2, WOOD, 0, true);
    for (let i = 0; i < 9; i++) b.box(-2.8 + i * 0.7, 2.88, 0, 0.12, 0.14, 3.8, WOOD, 0, true);
    for (let i = 0; i < 26; i++) b.gem(R.range(-3, 3), 3.05 + R.range(-0.25, 0.2), R.range(-1.7, 1.7), R.range(0.25, 0.5), R.pick(['#5d934f', '#4c7f45', '#74a657', '#c65bd0']));
  });
}
function lighthouse() {
  const { x, z } = LIGHTHOUSE, y = LIGHTHOUSE.y - 0.25;   // its foot is one low step above the grass
  b.column(x, y - 3, z, 5.4, 5, 3.4, 12, STONE);
  for (let i = 0; i < 6; i++) b.column(x, y + 0.4 + i * 2.6, z, lerp(2.7, 1.8, i / 6), lerp(2.7, 1.8, (i + 1) / 6), 2.6, 12, i % 2 ? '#d2493c' : '#faf3e4');
  b.column(x, y + 16, z, 2.7, 2.7, 0.3, 12, IRON);
  b.column(x, y + 16.3, z, 1.3, 1.3, 2, 8, '#fff3cf', 2);
  b.column(x, y + 18.3, z, 1.9, 0, 1.6, 8, '#d2493c');
  b.at(x, y + 0.4, z + 2.72, 0, () => archway(0, 1.1, 1.8, '#5a3b28'));
  addSolid(x, z, 0, 2.6, 2.6);
  addLamp(x, y, z, { power: 0.55, reach: 13, tall: 14, halo: 5, lampHeight: 17.3 });
}
function farms() {
  const { x, z } = HAMLET;
  const list = [[x - 13, z - 5, 1.2], [x + 6, z - 13, -0.2], [x - 6, z + 12, 2.6]];
  for (const [fx, fz, turn] of list) house(fx, terrainHeight(fx, fz) + 0.1, fz, turn, R.range(7, 9.5), 7, 2, { roofKind: 'gable', foot: 3 });
  // Lonely farmhouses on the hillsides.
  for (const [fx, fz, turn] of [[104, -226, 0.2], [158, -186, -0.4], [-112, -222, 0.5], [-168, -168, 0.4], [44, -248, 0], [-214, -140, 0.9], [236, -112, -0.8]]) {
    house(fx, terrainHeight(fx, fz) + 0.2, fz, turn, R.range(7, 9.5), 7, 2, { roofKind: R.pick(['gable', 'hip']), foot: 5 });
  }
}
// Drawn last, after layWestSide(), layTrail() and layBeachPath() in layout.js.
export function buildTrail() {
  b = new Builder();
  lanes(true);
  viewFloor(SUMMIT);
  lighthouse();
  movedHouses();
  buildWalls(b, wallRuns, doors);
  plainWindows();
  return b.geometry();
}
export function buildTown() {
  cathedral(); watchTower(); fountain();
  townHouses(); looseHouses(); farms();
  squares(); lanes(); cafes(); walls();
  harbour(); streetLife(); lookout();
  return b.geometry();
}
