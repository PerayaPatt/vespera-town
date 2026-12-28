// Land, trees, rocks, boats and the gulls in the sky.
import * as THREE from 'three';
import { Builder, makeRandom, noise, rgb, shade, lerp, smoothstep, clamp } from './util.js';
import { GRID, NORTH, LANES, SQUARES, PIER, VIEWPOINT, HILLTOP, LIGHTHOUSE, SUMMIT, TOWN, fromFrame, squareAt, terrainHeight, landDistance, pathDistance, isBlocked, solids, isNewLand, addPost, addRocks, laneAt, nearLanes, polygonDepth, sandAt, BEACH_ENDS, KNOLLS, layBackSlope, layEastSide, layWestSide, layKnolls, layTrail, layBeachPath } from './layout.js';

let R = makeRandom(1416831465);               // another number gives other places for the plants
const TAU = Math.PI * 2;

// ---------- Terrain ----------
export function buildTerrain() {
  const R = makeRandom(7);                    // its own numbers, so changes to the ground never move the plants
  const { xs, zs, h } = GRID, n = xs.length, b = new Builder();
  const grass = ['#8fae58', '#7da24f', '#a0b663', '#6f9549'].map(rgb), forest = rgb('#4f7a45');
  const paving = ['#cdbb97', '#c2ae88', '#d6c6a3', '#b9a47e'].map(rgb);
  const rock = rgb('#9b8d7b'), rockDark = rgb('#7f7468'), sand = rgb('#ecd6a2'), wet = rgb('#d3b885'), pale = rgb('#c9c3b8');
  const lightSand = rgb('#f6e7c4'), dryGrass = rgb('#b9b272');
  const mix = (a, c, t) => a.map((v, i) => lerp(v, c[i], t));
  let onBeach = 0;                            // how much of the last coloured face is beach
  const color = (p, q, r) => {
    const cx = (p[0] + q[0] + r[0]) / 3, cy = (p[1] + q[1] + r[1]) / 3, cz = (p[2] + q[2] + r[2]) / 3;
    const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const slope = 1 - Math.abs(ny) / (Math.hypot(nx, ny, nz) || 1);
    const patch = noise(cx * 0.03, cz * 0.03 + 50) * 0.5 + 0.5;
    let c = grass[Math.min(3, Math.floor(patch * 3.6 + R.next() * 0.35))];
    c = mix(c, forest, smoothstep(24, 70, cy) * smoothstep(-200, -300, cz) * 0.85);
    c = mix(c, pale, smoothstep(120, 190, cy + noise(cx * 0.03, cz * 0.03) * 30));
    const green = cx < -350 ? Math.min(1, sandAt(cx, cz, 60) * 3) : 0;           // only grass at the far end of the beach
    c = mix(c, R.chance(0.5) ? rock : rockDark, smoothstep(0.2, 0.36, slope) * (1 - green));
    c = mix(c, sand, smoothstep(1.9, 1.3, cy) * smoothstep(0.3, 0.12, slope));
    // The beach: pale on the dunes, darker at the water, with dry grass where it meets the green.
    const beach = sandAt(cx, cz);
    onBeach = beach && smoothstep(0.25, 0.75, beach + noise(cx * 0.3, cz * 0.3) * (0.6 - beach * 0.5)) * smoothstep(0.3, 0.15, slope);
    if (onBeach) {
      const dry = mix(sand, lightSand, smoothstep(1.2, 3, cy + noise(cx * 0.13, cz * 0.13) * 0.9));
      c = mix(mix(c, dryGrass, smoothstep(0, 0.5, onBeach)), mix(shade(dry, 0.97 + noise(cx * 0.2, cz * 0.2) * 0.05), wet, smoothstep(1, 0.3, cy)), smoothstep(0.3, 1, onBeach));
    }
    // Yards between the houses are earth and stone, with some green left over.
    if (Math.abs(cx) < 125 && cz > -170 && cy > 1.8) {
      const near = pathDistance(cx, cz), yard = noise(cx * 0.13, cz * 0.13 + 30);
      if ((near.path && !near.path.country && near.d < near.path.half + 1.7) || isBlocked(cx, cz, 1)) c = paving[Math.floor((yard + 1) * 1.99 + R.next() * 0.4) % 4];
    }
    return shade(c, 0.95 + 0.09 * R.next());
  };
  // Nudge the corners at random so the ground shows loose facets, not a grid. Beside lanes and squares they stay, or the ground could rise through the paving.
  const last = GRID.farZ.at(-1), corners = new Map();
  const at = (i, j) => {
    const key = j * n + i;
    if (corners.has(key)) return corners.get(key);
    let x = xs[i], z = zs[j], y = h[key];
    if (j > last + 1 && j < zs.length - 1 && i && i < n - 1 && (y > 0.8 || sandAt(x, z))) {
      const step = Math.min(xs[i + 1] - x, x - xs[i - 1]) * 0.36, stepZ = Math.min(step, (zs[j + 1] - z) * 0.36, (z - zs[j - 1]) * 0.36);
      const nx = x + R.range(-step, step), nz = z + R.range(-stepZ, stepZ);
      if (!nearLanes(x, z).some((p) => p.d < p.path.half + 4) && SQUARES.every((s) => polygonDepth(s.outline, x, z) < -4)) { x = nx; z = nz; y = terrainHeight(x, z); }
    }
    corners.set(key, [x, y, z]);
    return corners.get(key);
  };
  const face = (p, q, r, paint) => {
    onBeach = 0;
    const c = paint(p, q, r);
    b.tri(p, q, r, c, -onBeach);
  };
  const cell = (i0, i1, j0, j1, paint = color) => {
    const a = at(i0, j0), c = at(i1, j0), d = at(i0, j1), e = at(i1, j1);
    if (Math.max(a[1], c[1], d[1], e[1]) < -9) return;                         // deep sea floor
    if ([a, c, d, e].every((p) => squareAt(p[0], p[2])) && a[1] < 0) return;   // under the quay
    // Big cells that people can walk on are split the same way as in terrainHeight().
    if ((i0 + j0) % 2 || (j1 <= last && zs[j1] > NORTH)) {
      face(a, d, c, paint);
      face(d, e, c, paint);
    } else {
      face(a, d, e, paint);
      face(a, e, c, paint);
    }
  };
  const { farX, farZ } = GRID;
  const isCut = (i0, i1, j0, j1) => {
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (GRID.cut.has(j * n + i)) return true;
    return false;
  };
  const trail = [];
  for (let j = 1; j < farZ.length; j++) for (let i = 1; i < farX.length; i++) {
    const part = [farX[i - 1], farX[i], farZ[j - 1], farZ[j]];
    if (!isCut(...part)) { cell(...part); continue; }
    const [a, c, d, e] = [at(part[0], part[2]), at(part[1], part[2]), at(part[0], part[3]), at(part[1], part[3])];
    trail.push([part, color(a, d, c), color(d, e, c)]);
  }
  for (let j = farZ.at(-1); j < zs.length - 1; j++) for (let i = 0; i < n - 1; i++) cell(i, i + 1, j, j + 1);
  // Big cells with the mountain trail in them are drawn in small pieces. Beside the trail they keep the colours of the big cell.
  for (const [[i0, i1, j0, j1], upper, lower] of trail) for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
    const first = (xs[i] - xs[i0]) / (xs[i1] - xs[i0]) + (zs[j] - zs[j0]) / (zs[j1] - zs[j0]) < 1;
    cell(i, i + 1, j, j + 1, isCut(i, i + 1, j, j + 1) ? color : () => (first ? upper : lower));
  }
  return b.geometry();
}

// ---------- Trees and rocks ----------
function shapes() {
  const make = (draw) => { const b = new Builder(); draw(b); return b.geometry(); };
  const blob = (b, x, y, z, r, flat, color, seed) => {
    const g = new THREE.IcosahedronGeometry(1, 1).attributes.position;
    const at = (i) => {
      const p = [g.getX(i), g.getY(i), g.getZ(i)];
      const k = r * (1 + 0.16 * noise(p[0] * 2.1 + seed, p[1] * 2.1 + p[2] * 1.7));
      return [x + p[0] * k, y + p[1] * k * flat, z + p[2] * k];
    };
    for (let i = 0; i < g.count; i += 3) b.tri(at(i), at(i + 1), at(i + 2), shade(color, 0.86 + 0.2 * noise(i, seed) + 0.1));
  };
  return {
    cypress: make((b) => {
      b.column(0, -0.5, 0, 0.16, 0.14, 1.2, 5, '#6b4d35');
      b.column(0, 0.5, 0, 0.55, 0.85, 1.6, 7, '#3f6b3c');
      b.column(0, 2.1, 0, 0.85, 0.55, 2.8, 7, '#467544', 0, 0.3);
      b.column(0, 4.9, 0, 0.55, 0, 2.7, 7, '#4f804b');
    }),
    pine: make((b) => {
      b.column(0, -0.5, 0, 0.28, 0.17, 5.2, 6, '#7a573c');
      blob(b, 0, 5.4, 0, 2.7, 0.42, '#5b8a48', 1);
      blob(b, 0.9, 6.1, 0.4, 1.7, 0.45, '#6b9a50', 2);
    }),
    olive: make((b) => {
      b.column(0, -0.4, 0, 0.24, 0.15, 1.7, 5, '#7d6650');
      blob(b, 0, 2.3, 0, 1.45, 0.82, '#8ba566', 3);
      blob(b, 0.75, 1.95, 0.5, 0.95, 0.8, '#7d9a5c', 4);
    }),
    fir: make((b) => {
      b.column(0, -0.8, 0, 0.3, 0.25, 1.8, 5, '#5d4632');
      b.column(0, 0.9, 0, 2, 0, 3.6, 6, '#3f6d41');
      b.column(0, 2.9, 0, 1.5, 0, 3.4, 6, '#4a7a48', 0, 0.5);
    }),
    bush: make((b) => blob(b, 0, 0.35, 0, 0.75, 0.75, '#7a9f52', 5)),
    flower: make((b) => {
      for (let i = 0; i < 6; i++) {
        const a = i * 2.4, r = 0.12 + i * 0.09;
        b.column(Math.sin(a) * r, 0, Math.cos(a) * r, 0.022, 0.012, 0.3, 3, '#a9d07a');
        b.gem(Math.sin(a) * r, 0.33 + (i % 3) * 0.04, Math.cos(a) * r, 0.055, '#ffffff');
      }
    }),
    vine: make((b) => {
      b.box(0, 0, 0, 0.1, 1.2, 0.1, '#7a573c');
      b.box(0, 0.45, 0, 1.7, 0.85, 0.55, '#7fa04c', 0, true);
      b.box(0.3, 1.2, 0, 0.8, 0.25, 0.4, '#8fb058');
    }),
    rock: make((b) => blob(b, 0, 0, 0, 1, 0.75, '#a29482', 6)),
    tuft: make((b) => {                       // beach grass: thin blades that lean outward, seen from both sides
      for (let i = 0; i < 11; i++) {
        const a = i * 2.4, r = 0.05 + i * 0.03, s = Math.sin(a), c = Math.cos(a), lean = 0.15 + (i % 4) * 0.11, tall = 0.75 - (i % 3) * 0.14;
        const p = [s * r + c * 0.06, -0.1, c * r - s * 0.06], q = [s * r - c * 0.06, -0.1, c * r + s * 0.06], tip = [s * (r + lean), tall, c * (r + lean)], green = ['#d0c888', '#9db565', '#b0bb70'][i % 3];
        b.tri(p, q, tip, green);
        b.tri(q, p, tip, green);
      }
    }),
    shell: make((b) => {                      // a small open fan
      const rim = Array.from({ length: 6 }, (_, i) => [Math.sin(i * 0.5 - 1.25), 0.1 + (i % 2) * 0.12, Math.cos(i * 0.5 - 1.25)]);
      for (let i = 0; i < 5; i++) b.tri([0, 0.3, -0.15], rim[i], rim[i + 1], i % 2 ? '#fff3e6' : '#f3cdb8');
    }),
  };
}

// Driftwood on the beach. Every piece grows its own bends and branches and follows the sand.
export function buildDriftwood() {
  const b = new Builder(), R = makeRandom(4);
  // A bent limb from x, y, z that gets thinner. rise lifts its far end off the ground.
  const limb = (x, y, z, turn, long, thick, rise) => {
    const rings = [], points = [];
    for (let i = 0; i < 6; i++) {
      const s = Math.sin(turn), c = Math.cos(turn), r = thick * (1 - i * 0.16) * R.range(0.85, 1.1);
      points.push({ x, y, z, r, turn });
      rings.push(Array.from({ length: 6 }, (_, k) => { const a = (k * TAU) / 6; return [x - s * Math.cos(a) * r, y + Math.sin(a) * r, z + c * Math.cos(a) * r]; }));
      x += (c * long) / 5; z += (s * long) / 5;
      y = rise ? y + (rise * long) / 5 : terrainHeight(x, z) + thick * 0.5;
      turn += R.range(-0.3, 0.3);
    }
    for (let i = 1; i < 6; i++) for (let k = 0; k < 6; k++) b.quad(rings[i - 1][k], rings[i][k], rings[i][(k + 1) % 6], rings[i - 1][(k + 1) % 6], k % 2 ? '#d3c5ad' : '#bfae94');
    for (const [ring, order] of [[rings[0], [0, 1]], [rings[5], [1, 0]]]) for (let k = 1; k < 5; k++) b.tri(ring[0], ring[k + order[0]], ring[k + order[1]], '#e2d5bc');
    return points;
  };
  // One long trunk with broken sticks around it, a crooked log near the pines, and two sticks left by the waves.
  for (const [x, z, turn, long, thick, branches] of [[-304, -93, 0.5, 3.8, 0.24, 2], [-300.6, -90.2, 1.9, 1.2, 0.06, 1], [-306.4, -90.6, -0.4, 0.8, 0.045, 0], [-236, -62.5, 2.7, 2.1, 0.15, 3], [-268, -63.6, -0.2, 1.4, 0.07, 1], [-345, -86, 0.3, 0.9, 0.05, 1]]) {
    const trunk = limb(x, terrainHeight(x, z) + thick * 0.5, z, turn, long, thick, 0);
    for (let i = 0; i < branches; i++) {
      const p = trunk[1 + i];
      limb(p.x, p.y, p.z, p.turn + (i % 2 ? 1 : -1) * R.range(0.5, 1), long * R.range(0.3, 0.45), p.r * 0.55, R.range(0.25, 0.9));
    }
    if (thick > 0.1) for (const p of trunk) addPost(p.x, p.z, p.r);
  }
  return b.geometry();
}

export function buildPlants(material, small) {
  const lists = { cypress: [], pine: [], olive: [], fir: [], bush: [], flower: [], vine: [], rock: [], tuft: [], shell: [] };
  const put = (kind, x, z, size, { y = terrainHeight(x, z) - 0.1, tall = 1, tint = 1, color } = {}) => {
    lists[kind].push({ x, y, z, size, tall, turn: R.range(0, TAU), tint: color ?? [tint, tint, tint] });
  };
  const slopeAt = (x, z) => Math.hypot(terrainHeight(x + 1.5, z) - terrainHeight(x - 1.5, z), terrainHeight(x, z + 1.5) - terrainHeight(x, z - 1.5)) / 3;
  const free = (x, z, gap) => {
    if (squareAt(x, z) || terrainHeight(x, z) < 2.3 || isBlocked(x, z, 1.8)) return false;
    if (Math.hypot(x - VIEWPOINT.x, z - VIEWPOINT.z) < VIEWPOINT.r + 1.7) return false;
    if (Math.hypot(x - HILLTOP.x, z - HILLTOP.z) < 7) return false;
    return pathDistance(x, z).d > gap;
  };
  // The slope below the lookout stays low so the view of the town is open.
  const inView = (x, z) => x < VIEWPOINT.x + 4 && x > 150 && z > -75;

  // Countryside.
  const amount = small ? 0.6 : 1;
  const countryside = (tries, x0, x1, z0, z1, here = () => true) => {
    for (let i = 0; i < tries * amount; i++) {
      const x = R.range(x0, x1), z = R.range(z0, z1);
      if (!here(x, z) || !free(x, z, 3.2) || slopeAt(x, z) > 0.85) continue;
      const wood = noise(x * 0.022, z * 0.022 + 90);
      if (R.next() > 0.22 + smoothstep(-0.15, 0.5, wood)) continue;
      if (inView(x, z) && Math.hypot(x - VIEWPOINT.x, z - VIEWPOINT.z) < 30) continue;
      const kind = inView(x, z) ? 'bush' : wood > 0.25 ? R.pick(['pine', 'olive', 'pine', 'cypress']) : R.pick(['olive', 'olive', 'cypress', 'bush', 'bush']);
      put(kind, x, z, R.range(0.75, 1.35), { tint: R.range(0.85, 1.12) });
    }
  };
  countryside(2600, -255, 295, -262, 30);
  // Rows of cypress beside the paths and behind the houses of the north road.
  for (const [x0, z0, x1, z1] of [[116, -86, 160, -104], [-126, -78, -160, -95], [-24, -160, -32, -186]]) {
    for (let t = 0; t <= 1; t += 0.09) {
      const x = lerp(x0, x1, t), z = lerp(z0, z1, t);
      if (terrainHeight(x, z) > 1.4 && pathDistance(x, z).d > 2.6) put('cypress', x, z, R.range(1, 1.35), { tall: 1.15 });
    }
  }
  for (const a of [0.2, 0.75, 1.3, 1.9]) put('cypress', VIEWPOINT.x + Math.sin(a) * 9.5, VIEWPOINT.z + Math.cos(a) * 9.5, 1.15);
  // Forest on the mountains.
  for (let i = 0; i < 5200 * amount; i++) {
    const x = R.range(-620, 640), z = R.range(-660, -240), y = terrainHeight(x, z);
    if (y < 12 || y > 140 || slopeAt(x, z) > 1.1) continue;
    if (noise(x * 0.012, z * 0.012) < -0.25 + R.next() * 0.3) continue;
    put('fir', x, z, R.range(1.5, 2.7), { tint: R.range(0.8, 1.15) });
  }
  // Trees in the squares, then small gardens between the houses.
  for (const [x, z, kind, size] of [[-86, -91, 'cypress', 1.4], [-82, -101, 'cypress', 1.2], [-66, -104.5, 'cypress', 1.35], [-49, -91, 'pine', 0.8], [-41, -70, 'olive', 1.05], [-55, -51, 'olive', 0.95],
    [-5, -78, 'olive', 1.15], [-15.5, -73.75, 'olive', 0.8], [61, -63, 'pine', 0.75], [72, -58, 'olive', 1], [22, -93, 'olive', 1.35], [-36, 7, 'olive', 1], [-32, -13, 'olive', 0.9], [-19.7, -31, 'olive', 1.1], [22, -49.5, 'olive', 0.95], [43.9, -45.9, 'olive', 1.1]]) {
    if (!isBlocked(x, z, 0.7) && squareAt(x, z)) put(kind, x, z, size, { y: squareAt(x, z).y - 0.05 });
  }
  for (let i = 0; i < 900; i++) {
    const x = R.range(-112, 112), z = R.range(-160, 12);
    if (!free(x, z, 3) || !isBlocked(x, z, 5) || landDistance(x, z) < 5) continue;
    if (R.chance(0.42)) put(R.pick(['cypress', 'olive', 'bush', 'bush', 'cypress', 'olive']), x, z, R.range(0.6, 1.05), { tint: R.range(0.88, 1.12) });
  }

  // Vineyards behind the town.
  for (const [cx, cz, turn, w, d] of [[-84, -216, 0.35, 36, 30], [14, -204, -0.2, 40, 28], [-122, -200, 0.1, 26, 28], [66, -212, -0.1, 34, 26]]) {
    for (let r = -d / 2; r < d / 2; r += 2.5) for (let q = -w / 2; q < w / 2; q += 1.7) {
      const x = cx + q * Math.cos(turn) + r * Math.sin(turn), z = cz - q * Math.sin(turn) + r * Math.cos(turn);
      if (free(x, z, 3)) { put('vine', x, z, 1, { tint: R.range(0.88, 1.1) }); lists.vine.at(-1).turn = turn; }
    }
  }
  // Trees that landed among the vines or on top of another tree move to the nearest free spot.
  const trees = [lists.cypress, lists.pine, lists.olive, lists.bush].flat().filter((t) => !squareAt(t.x, t.z));
  const close = (list, t, x, z, gap) => list.some((o) => o !== t && Math.hypot(o.x - x, o.z - z) < gap);
  const moveAway = (t) => {
    for (let r = 1; r < 30; r++) for (let a = 0; a < TAU; a += TAU / 16) {
      const x = t.x + Math.sin(a) * r, z = t.z + Math.cos(a) * r;
      if (!free(x, z, 3.2) || isBlocked(x, z, 4) || close(lists.vine, t, x, z, 2.5) || close(trees, t, x, z, 2.5)) continue;
      Object.assign(t, { x, z, y: terrainHeight(x, z) - 0.1 });
      return;
    }
  };
  for (const t of trees) if (close(lists.vine, t, t.x, t.z, 1.6) || close(trees, t, t.x, t.z, 0.8)) moveAway(t);

  // Wild flowers along the paths and on the lookout hill.
  const petals = ['#ffd95e', '#f58fb0', '#ffffff', '#b58be0', '#ff8a5c'].map((c) => rgb(c));
  for (let i = 0; i < 4200 * amount; i++) {
    const nearLook = i % 3 === 0;
    const x = nearLook ? VIEWPOINT.x + R.range(-45, 40) : R.range(-215, 250), z = nearLook ? VIEWPOINT.z + R.range(-55, 30) : R.range(-245, -20);
    if (!free(x, z, 1.9)) continue;
    const d = pathDistance(x, z).d;
    if (d > 9 && !nearLook) continue;
    put('flower', x, z, R.range(0.8, 1.5), { y: terrainHeight(x, z) - 0.03, color: R.pick(petals) });
  }
  // Rocks where the cliffs meet the sea, below the quay ends and along the breakwater.
  const shoreRocks = (tries, x0, x1, z0, z1) => {
    for (let i = 0; i < tries; i++) {
      const x = R.range(x0, x1), z = R.range(z0, z1), y = terrainHeight(x, z);
      if (squareAt(x, z) || y < -2.6 || y > 1.6 || slopeAt(x, z) < 0.42) continue;
      put('rock', x, z, R.range(0.8, 2.6), { y: y - 0.2, tint: R.range(0.75, 1.1) });
    }
  };
  shoreRocks(9000, -250, 290, -130, 50);
  // Boulders at the foot of some quay walls, and the breakwater.
  for (const e of SQUARES[0].edges) {
    if (!e.sea || R.chance(0.45) || e.length < 6) continue;
    for (let i = 0; i < e.length * 1.1; i++) {
      const t = R.next(), o = R.range(0.4, 2.2), x = lerp(e.a[0], e.b[0], t) + e.nx * o, z = lerp(e.a[1], e.b[1], t) + e.nz * o;
      if (Math.hypot(x - PIER.x, z - PIER.z) > 6) put('rock', x, z, R.range(0.6, 1.4), { y: R.range(-0.8, 0.1), tint: R.range(0.8, 1.1) });
    }
  }
  const arm = [[-48, 25], [-43, 36], [-30, 44], [-12, 46], [2, 41]];
  for (let i = 0; i < 230; i++) {
    const t = R.next() * (arm.length - 1.001), k = Math.floor(t), f = t - k;
    const x = lerp(arm[k][0], arm[k + 1][0], f) + R.range(-2.6, 2.6), z = lerp(arm[k][1], arm[k + 1][1], f) + R.range(-2.6, 2.6);
    put('rock', x, z, R.range(1, 2.3), { y: R.range(-0.8, 0.9), tint: R.range(0.8, 1.12) });
  }
  // Two more fill the gap between the end of the quay and the headland, so people can cross there.
  put('rock', -41, 13.5, 1.5, { y: 1.2 });
  put('rock', -42.3, 13.7, 1.3, { y: 0.95, tint: 0.9 });

  // The east side of the lookout hill, the west coast and the mountain trail come last.
  // Plants on the trail make way, and so do firs that would hide the town from its viewpoint.
  // Along the trail only a narrow gap opens here and there, so the town shows between the trees.
  const changeLand = (...changes) => {         // the plants go up and down with the ground
    const all = Object.values(lists).flat();
    for (const t of all) t.y -= terrainHeight(t.x, t.z);
    for (const change of changes) change();
    for (const t of all) t.y += terrainHeight(t.x, t.z);
  };
  changeLand(layEastSide, layWestSide, layKnolls, layTrail);
  // The new land has its own numbers, so nothing else changes. The rocks of the old bay go.
  const numbers = R;
  R = makeRandom(8);
  lists.rock = lists.rock.filter((t) => !isNewLand(t.x, t.z) || landDistance(t.x, t.z) < 4);
  countryside(320, 230, 356, -100, 25, isNewLand);
  shoreRocks(2400, 238, 365, -90, 30);
  // The west coast gets new rocks, and a few trees and bushes behind the beach.
  // What stood on the new sand, in the new water, on the new cliff or beside the new place of the lighthouse goes.
  const stays = (x, z) => terrainHeight(x, z) > 2.3 && !sandAt(x, z) && (z < -100 || slopeAt(x, z) < 1) && Math.hypot(x - LIGHTHOUSE.x, z - LIGHTHOUSE.z) > 9;
  lists.rock = lists.rock.filter((t) => t.x > -138);
  for (const kind in lists) lists[kind] = lists[kind].filter((t) => t.x > -138 || stays(t.x, t.z));
  shoreRocks(5000, -440, -138, -130, 40);
  const old = [lists.cypress, lists.pine, lists.olive, lists.bush].flat();
  countryside(480, -415, -200, -150, 0, (x, z) => stays(x, z) && sandAt(x, z, 40) > 0 && !old.some((t) => Math.hypot(t.x - x, t.z - z) < 3));
  // Rocks at both ends of the beach: few and small on the sand, more and larger toward the cliff.
  for (const [a, b] of BEACH_ENDS) for (let i = 0; i < 16; i++) {
    const t = R.next() ** 0.7, x = lerp(a[0], b[0], t) + R.range(-4, 4), z = lerp(a[1], b[1], t) + R.range(-4, 4), y = terrainHeight(x, z);
    if (y > -1 && y < 2.2) put('rock', x, z, R.range(0.4, 0.8) + t * 1.1, { y: y - 0.15, tint: R.range(0.75, 1.1) });
  }
  lists.rock = lists.rock.filter((t) => t.x > -366);   // but none at the far end
  // Big rocks outside the town: some below the hills and crags, the others at random, alone or with smaller ones around them.
  R = makeRandom(9);
  const growing = [lists.cypress, lists.pine, lists.olive, lists.bush, lists.vine].flat();
  for (let i = 0; i < 40; i++) {
    const { x: cx, z: cz, size: far } = KNOLLS[i * 3] ?? { x: R.range(-420, 420), z: R.range(-235, -60), size: 0 };
    const turn = R.range(-1, 1), size = R.range(1.4, 4.2), x = cx + Math.sin(turn) * far, z = cz + Math.cos(turn) * far;
    if (!free(x, z, 10) || isBlocked(x, z, 10) || inView(x, z) || sandAt(x, z, 12) || growing.some((t) => Math.hypot(t.x - x, t.z - z) < size * 1.2 + 2)) continue;
    put('rock', x, z, size, { y: terrainHeight(x, z) - size * 0.1, tint: R.range(0.85, 1.05) });
    for (let n = R.int(0, 5); n > 0; n--) {
      const a = R.range(0, TAU), s = size * R.range(0.2, 0.6), d = size + R.range(-0.4, 1.6), rx = x + Math.sin(a) * d, rz = z + Math.cos(a) * d;
      put('rock', rx, rz, s, { y: terrainHeight(rx, rz) - s * 0.1, tint: R.range(0.8, 1.1) });
    }
  }
  // The beach: grass, flowers and low bushes where the sand ends, shells and pebbles on the sand.
  R = makeRandom(10);
  const isEdge = (x, z) => [0, 1, 2, 3, 4, 5, 6, 7].some((k) => {
    const ex = x + Math.sin(k * TAU / 8) * 7, ez = z + Math.cos(k * TAU / 8) * 7;
    return !sandAt(ex, ez) !== !sandAt(x, z) && terrainHeight(ex, ez) > 1.4;
  });
  const seaPetals = ['#f7a8c4', '#ffffff', '#f58fb0', '#d9b8f0'].map(rgb);
  for (let i = 0; i < 9000 * amount; i++) {
    const x = R.range(-405, -192), z = R.range(-112, -24), y = terrainHeight(x, z), clump = noise(x * 0.16, z * 0.16 + 40), kind = R.next();
    if (!sandAt(x, z, 8) || y < 1.5 || slopeAt(x, z) > 0.5 || !isEdge(x, z) || R.next() > smoothstep(-0.25, 0.45, clump)) continue;
    if (kind < 0.5) for (let n = R.int(1, 4); n > 0; n--) {
      const tx = x + R.range(-0.8, 0.8), tz = z + R.range(-0.8, 0.8);
      put('tuft', tx, tz, R.range(0.7, 1.5), { y: terrainHeight(tx, tz), tint: R.range(0.85, 1.12) });
    }
    else if (kind < 0.62 && clump > 0.1) put('flower', x, z, R.range(1, 1.7), { y: y - 0.03, color: R.pick(seaPetals) });
    else if (kind < 0.635) put('bush', x, z, R.range(0.6, 1), { color: [0.95, 1, 1.05] });
  }
  for (let i = 0; i < 900; i++) {
    const x = R.range(-365, -205), z = R.range(-100, -40), y = terrainHeight(x, z);
    if (!sandAt(x, z) || y < 0.45 || y > 2.2) continue;
    if (y < 1.1) put('shell', x, z, R.range(0.07, 0.13), { y: y + 0.01, tint: R.range(0.85, 1.05) });
    else if (R.chance(0.09)) put('rock', x, z, R.range(0.08, 0.22), { y, tint: R.range(0.9, 1.25) });
  }
  const toTown = Math.atan2(TOWN.x - SUMMIT.x, TOWN.z - SUMMIT.z);
  const gaps = LANES.filter((p) => p.trail).flatMap((p) => Array.from({ length: Math.floor(p.length / 18) }, (_, i) => laneAt(p, 18 * i + 12)));
  changeLand(layBackSlope, layBeachPath);
  // The vineyards beside the paths are planted again, so that every row follows the path. s is measured along the path.
  R = makeRandom(11);
  lists.vine = lists.vine.filter((t) => t.x > -20 && t.x < 41);
  for (const [name, side, from, to, rows] of [['beach path', 1, 27, 62, 9], ['beach path', 1, 67, 90, 8], ['trail to the top road', -1, 92, 128, 9]]) {
    const path = LANES.find((p) => p.name === name);
    for (let r = 0; r < rows; r++) {
      const far = path.half + 3 + r * 2.5, end = to + R.range(-3, 3);
      let last = null;
      for (let s = from + R.range(-3, 3); s < end; s += 0.3) {
        const p = laneAt(path, s), x = p.x - p.tz * side * far, z = p.z + p.tx * side * far;
        if (last && Math.hypot(x - last[0], z - last[1]) < 1.7) continue;
        last = [x, z];
        if (!free(x, z, 3) || isBlocked(x, z, 2.5) || path.samples.some((q) => Math.hypot(q.x - x, q.z - z) < far - 0.4)) continue;
        put('vine', x, z, 1, { tint: R.range(0.88, 1.1) });
        lists.vine.at(-1).turn = Math.atan2(-p.tz, p.tx);
      }
    }
  }
  R = numbers;
  const inGap = (t) => t.z < -188 && gaps.some((g) => {
    const wx = TOWN.x - g.x, wz = TOWN.z - g.z, w = Math.hypot(wx, wz), dx = t.x - g.x, dz = t.z - g.z;
    const on = (dx * wx + dz * wz) / w, off = Math.abs(dx * wz - dz * wx) / w;      // along and beside the line of sight
    return on > 0 && on < 70 && off < 2 + 0.12 * on && t.y + 6.3 * t.size > lerp(g.y + 1.7, 25, on / w);
  });
  const homes = solids.filter((o) => o.moved);
  const inTheWay = (kind, t) => {
    const dx = t.x - SUMMIT.x, dz = t.z - SUMMIT.z, d = Math.hypot(dx, dz), wide = kind === 'fir' ? 2.1 * t.size : kind === 'rock' ? 1.2 * t.size : 1.4;
    if (homes.some((o) => Math.hypot(o.x - t.x, o.z - t.z) < o.reach + wide)) return true;
    if (['cypress', 'pine', 'olive', 'bush', 'rock'].includes(kind) && close(lists.vine, t, t.x, t.z, 2.2)) return true;
    if (d < SUMMIT.r + 1 + wide || nearLanes(t.x, t.z).some((p) => p.path.trail && p.d < p.path.half + wide)) return true;
    if (['fir', 'pine', 'cypress'].includes(kind) && inGap(t)) return true;
    return kind === 'fir' && Math.abs(Math.atan2(dx, dz) - toTown) < 0.6 && t.y + 6.3 * t.size > SUMMIT.y + 1.7 - 0.36 * d;
  };
  for (const kind in lists) lists[kind] = lists[kind].filter((t) => !inTheWay(kind, t));

  // Trunks to bump into. A cypress is leafy down to the ground, so it is wider.
  for (const [kind, r] of [['cypress', 0.7], ['pine', 0.27], ['olive', 0.22], ['fir', 0.3]]) for (const t of lists[kind]) addPost(t.x, t.z, r * t.size);

  const group = new THREE.Group(), forms = shapes();
  const corners = forms.rock.attributes.position.array, faces = [];
  for (let i = 0; i < corners.length; i += 9) faces.push([...corners.slice(i, i + 9)]);
  addRocks(lists.rock, faces);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  for (const [kind, list] of Object.entries(lists)) {
    const mesh = new THREE.InstancedMesh(forms[kind], material, list.length);
    list.forEach((t, i) => {
      m.compose(new THREE.Vector3(t.x, t.y, t.z), q.setFromAxisAngle(up, t.turn), new THREE.Vector3(t.size, t.size * t.tall, t.size));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.setRGB(...t.tint));
    });
    mesh.name = kind;
    mesh.castShadow = !['flower', 'tuft', 'shell'].includes(kind);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return group;
}

// ---------- Boats ----------
function hull(b, L, W, H, color, trim) {
  // Cross sections from stern to bow; each has a keel, a side and a rim point.
  const cuts = [[-0.5, 0.72, 1], [-0.25, 0.95, 0.95], [0.1, 1, 0.96], [0.35, 0.68, 1.08], [0.5, 0.04, 1.3]];
  const at = ([t, w, h]) => ({ z: t * L, w: (w * W) / 2, h: h * H });
  const c = cuts.map(at);
  for (let i = 0; i < c.length - 1; i++) {
    const p = c[i], q = c[i + 1];
    for (const s of [1, -1]) {
      const v = (o, k, y) => [s * o.w * k, y, o.z];
      const face = (a, d, e, f, col) => (s > 0 ? b.quad(d, a, f, e, col) : b.quad(a, d, e, f, col));
      face(v(p, 0.55, -0.3), v(q, 0.55, -0.3), v(q, 1, q.h * 0.72), v(p, 1, p.h * 0.72), color);
      face(v(p, 1, p.h * 0.72), v(q, 1, q.h * 0.72), v(q, 1.05, q.h), v(p, 1.05, p.h), trim);
      face(v(q, 1, q.h), v(p, 1, p.h), v(p, 0.8, 0.22), v(q, 0.8, 0.22), '#b98d5d');
    }
    b.quad([-p.w * 0.85, 0.24, p.z], [p.w * 0.85, 0.24, p.z], [q.w * 0.85, 0.24, q.z], [-q.w * 0.85, 0.24, q.z], '#a87c50');
    b.quad([p.w * 0.85, 0.24, p.z], [-p.w * 0.85, 0.24, p.z], [-q.w * 0.85, 0.24, q.z], [q.w * 0.85, 0.24, q.z], '#a87c50');
  }
  const s = c[0];
  b.quad([-s.w * 0.55, -0.3, s.z], [s.w * 0.55, -0.3, s.z], [s.w, s.h, s.z], [-s.w, s.h, s.z], color);
  b.quad([s.w * 0.55, -0.3, s.z], [-s.w * 0.55, -0.3, s.z], [-s.w, s.h, s.z], [s.w, s.h, s.z], color);
}
function boatShape(kind, color) {
  const b = new Builder();
  if (kind === 'row') {
    hull(b, 4.6, 1.8, 0.75, color, '#fbf3e2');
    for (const z of [-1.1, 0.2]) b.box(0, 0.5, z, 1.5, 0.08, 0.35, '#c79a66', 0, true);
  } else if (kind === 'fishing') {
    hull(b, 7.6, 2.7, 1.15, color, '#fbf3e2');
    b.box(0, 0.25, -0.9, 1.6, 2, 1.9, '#fbf3e2');
    b.box(0, 1.35, -0.9, 1.64, 0.55, 1.5, '#33495a', 0.02);
    b.box(0, 2.25, -0.9, 1.95, 0.14, 2.3, color, 0, true);
    b.column(0, 2.3, -0.9, 0.06, 0.04, 2.2, 5, '#e9dcc0');
    b.gem(0, 4.6, -0.9, 0.16, '#fff3cf', 2);
  } else {
    hull(b, 8.6, 2.5, 1.1, color, '#fbf3e2');
    b.column(0, 0.2, 0.5, 0.09, 0.05, 10.4, 5, '#8a6644');
    b.box(0, 1.5, -1.8, 0.1, 0.1, 4.4, '#8a6644', 0, true);
    const sail = (p, q, r, col) => { b.tri(p, q, r, col); b.tri(p, r, q, col); };
    sail([0, 1.8, 0.35], [0.55, 1.8, -3.9], [0, 10.2, 0.4], '#fff6e4');
    sail([0, 1.6, 4.1], [0.5, 1.7, 0.9], [0, 9.2, 0.65], '#f8e3c0');
    b.gem(0, 10.8, 0.5, 0.18, '#fff3cf', 2);
  }
  return b.geometry();
}
export function buildBoats(material) {
  const group = new THREE.Group(), boats = [];
  const colors = ['#2f7da0', '#d2493c', '#e0a032', '#3d8c78', '#f1e6d0', '#7a4f9a'];
  const add = (kind, x, z, turn, route) => {
    const mesh = new THREE.Mesh(boatShape(kind, colors[boats.length % colors.length]), material);
    mesh.position.set(x, 0, z);
    mesh.rotation.y = turn;
    group.add(mesh);
    boats.push({ mesh, route, turn, seed: boats.length * 1.7 });
  };
  // Moored on both sides of the pier.
  [8, 14, 20, 26].forEach((r, i) => {
    for (const s of [-1, 1]) {
      const [x, z] = fromFrame(PIER, s * (PIER.half + (i % 2 ? 1.9 : 1.6)), r);
      add((i + (s > 0)) % 2 ? 'row' : 'fishing', x, z, PIER.turn + (s > 0 ? 0 : Math.PI));
    }
  });
  // Resting in the little harbour and in the bay.
  for (const [x, z, t, k] of [[-4, -10, 0.8, 'fishing'], [8, -27, 2, 'row'], [17, -28, 1.4, 'row'], [15, -12, 1.7, 'sail'], [-17, 2, -0.4, 'row'], [33, -29, 0.5, 'fishing'], [-8, 18, 1.2, 'sail'], [2, -22, 2.4, 'row'], [22, -18, 0.2, 'row'], [-22, 16, 2.9, 'fishing'], [124, -38, 0.6, 'row'], [141, -28, 1.9, 'sail'], [146, -60, 2.6, 'row'], [116, -20, -0.7, 'fishing']]) add(k, x, z, t);
  // Sailing slow loops outside the harbour.
  for (const route of [{ x: 112, z: 44, rx: 42, rz: 26, speed: 0.018, phase: 0.4 }, { x: -120, z: 95, rx: 70, rz: 34, speed: -0.014, phase: 2 }, { x: 60, z: 150, rx: 130, rz: 40, speed: 0.012, phase: 4 }, { x: 142, z: -14, rx: 16, rz: 26, speed: -0.022, phase: 1 }]) add('sail', 0, 0, 0, route);
  const update = (time) => {
    for (const { mesh, route, turn, seed } of boats) {
      if (route) {
        const a = route.phase + time * route.speed;
        mesh.position.x = route.x + Math.cos(a) * route.rx;
        mesh.position.z = route.z + Math.sin(a) * route.rz;
        const dx = -Math.sin(a) * route.rx * Math.sign(route.speed), dz = Math.cos(a) * route.rz * Math.sign(route.speed);
        mesh.rotation.y = Math.atan2(dx, dz);
      } else mesh.rotation.y = turn + Math.sin(time * 0.35 + seed) * 0.05;
      mesh.position.y = -0.08 + Math.sin(time * 1.1 + seed) * 0.09;
      mesh.rotation.z = Math.sin(time * 0.9 + seed * 2) * 0.045;
      mesh.rotation.x = Math.sin(time * 0.7 + seed) * 0.03;
    }
  };
  update(0);
  return { group, update };
}

// ---------- Birds ----------
export function buildBirds() {
  const flocks = [[70, 28, 30, 34], [-50, 45, 26, 40], [135, -40, 24, 30], [0, -80, 66, 74]];
  const birds = flocks.flatMap(([x, z, y, r], f) => Array.from({ length: f === 3 ? 5 : 7 }, (_, i) => ({
    x, z, y: y + R.range(-5, 6), r: r * R.range(0.55, 1.1), speed: (f % 2 ? -1 : 1) * R.range(0.14, 0.24), phase: R.range(0, TAU) * 0.6 + i * 0.2, beat: R.range(5, 8),
  })));
  const pos = new Float32Array(birds.length * 6 * 9), col = new Float32Array(pos.length);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const white = rgb('#ffffff'), grey = rgb('#b9c2c9'), dark = rgb('#4b5157'), beak = rgb('#f0a63c');
  birds.forEach((_, n) => [beak, white, grey, dark, grey, dark].forEach((c, t) => { for (let v = 0; v < 3; v++) col.set(c, (n * 18 + t * 3 + v) * 3); }));
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  const update = (time) => {
    let k = 0;
    for (const o of birds) {
      const a = o.phase + time * o.speed, s = Math.sign(o.speed);
      const x = o.x + Math.cos(a) * o.r, z = o.z + Math.sin(a) * o.r, y = o.y + Math.sin(time * 0.4 + o.phase * 3) * 3;
      const fx = -Math.sin(a) * s, fz = Math.cos(a) * s;             // flying direction
      const glide = clamp(Math.sin(time * 0.5 + o.phase * 5) * 2, 0, 1);
      const flap = lerp(0.12, Math.sin(time * o.beat + o.phase), glide) * 0.75;
      const put = (f, side, up) => { pos[k++] = x + fx * f - fz * side; pos[k++] = y + up; pos[k++] = z + fz * f + fx * side; };
      put(0.75, 0, 0); put(0.5, 0.08, 0); put(0.5, -0.08, 0);
      put(0.55, 0, 0.05); put(-0.7, 0.16, 0); put(-0.7, -0.16, 0);
      for (const w of [1, -1]) {
        put(0.3, 0, 0.05); put(-0.25, 0, 0.05); put(0.1, w * 0.8, flap * 0.6);
        put(0.2, w * 0.75, flap * 0.58); put(-0.12, w * 0.75, flap * 0.55); put(-0.25, w * 1.6, flap * 0.8);
      }
    }
    g.attributes.position.needsUpdate = true;
  };
  update(0);
  return { mesh, update, material };
}
