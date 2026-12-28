// The low stone walls beside lanes and squares. town.js plans where they stand. Here their pieces
// become one wall: joined at the corners, closed up to the houses and open in front of the doors.
import { shade } from './util.js';
import { nearLanes, solids, addSolid } from './layout.js';

// A run is one wall: points along it, and between each two points a part with its base, height and tone.
const HALF = 0.18, distance = (p, q) => Math.hypot(q[0] - p[0], q[1] - p[1]);
const ahead = (p, q, t) => { const d = distance(p, q); return [q[0] + ((q[0] - p[0]) / d) * t, q[1] + ((q[1] - p[1]) / d) * t]; };
const along = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
const turned = ({ points, parts }) => ({ points: [...points].reverse(), parts: [...parts].reverse() });
const onLane = ([x, z]) => nearLanes(x, z).some((o) => o.d < o.path.half + 0.05);
const inHouse = ([x, z], r = 0) => solids.some((o) => {
  const dx = x - o.x, dz = z - o.z;
  return o.hw > 1 && o.hd > 1 && Math.abs(dx * o.c - dz * o.s) < o.hw + r && Math.abs(dx * o.s + dz * o.c) < o.hd + r;
});
const isFree = (p, q) => { for (let t = 0; t <= 1; t += 0.1) if (onLane(along(p, q, t)) || inHouse(along(p, q, t))) return false; return true; };

// Where the lines through the last piece of one wall and the first piece of the next one cross.
function corner([ax, az], [bx, bz], [cx, cz], [dx, dz]) {
  const k = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx), t = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / k;
  return Math.abs(k) > 0.3 ? [ax + (bx - ax) * t, az + (bz - az) * t] : null;
}
// Two walls as one, from the end of a to the start of b, or null when something is in between.
function joined(a, b) {
  const p = a.points.at(-1), q = b.points[0], c = corner(a.points.at(-2), p, b.points[1], q);
  const far = distance(p, q), step = Math.abs(a.parts.at(-1).base - b.parts[0].base);
  if (far > 3.6 || step > 1.5) return null;
  if (c && distance(c, p) < 2.6 && distance(c, q) < 2.6 && distance(c, a.points.at(-2)) > 0.4 && distance(c, b.points[1]) > 0.4 && isFree(p, c) && isFree(c, q)) {
    return { far, run: { points: [...a.points.slice(0, -1), c, ...b.points.slice(1)], parts: [...a.parts, ...b.parts] } };
  }
  return isFree(p, q) ? { far, run: { points: [...a.points, ...b.points], parts: [...a.parts, a.parts.at(-1), ...b.parts] } } : null;
}
function joinAll(runs) {
  for (;;) {
    let best = null;
    runs.forEach((a, i) => runs.forEach((b, j) => {
      if (j <= i) return;
      for (const p of [a, turned(a)]) for (const q of [b, turned(b)]) {
        const both = joined(p, q);
        if (both && (!best || both.far < best.far)) best = { ...both, a, b };
      }
    }));
    if (!best) return runs;
    runs = [...runs.filter((o) => o !== best.a && o !== best.b), best.run];
  }
}
// A loose end goes on until it meets a house or another wall, when there is one close by.
function closeEnd(run, runs) {
  const [p, q] = run.points.slice(-2);
  for (let t = 0.1; t < 2.4; t += 0.1) {
    const at = ahead(p, q, t);
    if (onLane(at)) return;
    const meets = inHouse(at, 0.1) || runs.some((o) => o !== run && o.parts.some((_, i) => {
      const [a, c] = [o.points[i], o.points[i + 1]], d = distance(a, c), s = ((at[0] - a[0]) * (c[0] - a[0]) + (at[1] - a[1]) * (c[1] - a[1])) / d;
      return s > 0 && s < d && distance(at, along(a, c, s / d)) < 0.1;
    }));
    if (meets) { run.points[run.points.length - 1] = ahead(p, q, t + 0.1); return; }
  }
}
// Leaves a way open in front of a door.
const isInFront = (door, [x, z], base) => {
  const dx = x - door.x, dz = z - door.z, s = Math.sin(door.turn), c = Math.cos(door.turn), out = dx * s + dz * c;
  return out > -0.3 && out < 3 && Math.abs(dx * c - dz * s) < 1.1 && Math.abs(base - door.y) < 2 && !onLane([door.x + (s * out) / 2, door.z + (c * out) / 2]);
};
function openAtDoors(run, doors) {
  const runs = [];
  let open = null;
  run.parts.forEach((part, i) => {
    const [a, c] = [run.points[i], run.points[i + 1]], n = Math.ceil(distance(a, c) / 0.1);
    let from = 0;
    const add = (t0, t1) => {
      if (t1 <= t0) return;
      open ??= { points: [along(a, c, t0)], parts: [] };
      open.points.push(along(a, c, t1));
      open.parts.push(part);
    };
    for (let k = 0; k < n; k++) if (doors.some((d) => isInFront(d, along(a, c, (k + 0.5) / n), part.base))) {
      add(from, k / n);
      if (open) runs.push(open);
      open = null;
      from = (k + 1) / n;
    }
    add(from, 1);
  });
  return open ? [...runs, open] : runs;
}

// Short scraps look untidy, unless they fill the space between two houses.
function isWorthIt({ points }) {
  const length = points.slice(1).reduce((sum, p, i) => sum + distance(points[i], p), 0);
  return length > 3.2 || (length > 0.5 && inHouse(points[0], 0.15) && inHouse(points.at(-1), 0.15));
}

function draw(b, { points, parts }) {
  const normals = parts.map((_, i) => { const [p, q] = [points[i], points[i + 1]], d = distance(p, q); return [(p[1] - q[1]) / d, (q[0] - p[0]) / d]; });
  // Both sides of the wall at a point. In a corner they lie on the line between the two directions.
  const side = (i, half) => {
    const m = normals[Math.max(0, i - 1)], n = normals[Math.min(i, parts.length - 1)], k = half / Math.max(0.35, 1 + m[0] * n[0] + m[1] * n[1]);
    return [points[i][0] + (m[0] + n[0]) * k, points[i][1] + (m[1] + n[1]) * k];
  };
  parts.forEach(({ base, height, tone }, i) => {
    const block = (half, y0, y1, color) => {
      const at = ([x, z], y) => [x, y, z], [r0, r1, l1, l0] = [side(i, half), side(i + 1, half), side(i + 1, -half), side(i, -half)];
      for (const [p, q] of [[r0, r1], [r1, l1], [l1, l0], [l0, r0]]) b.quad(at(p, y0), at(q, y0), at(q, y1), at(p, y1), color);
      b.quad(at(r0, y1), at(r1, y1), at(l1, y1), at(l0, y1), color);
      b.quad(at(l0, y0), at(l1, y0), at(r1, y0), at(r0, y0), color);
    };
    block(HALF, base - 1.2, base + height, shade('#cdbb9b', tone));
    block(HALF + 0.06, base + height, base + height + 0.12, '#e4d7bb');
    const [p, q] = [points[i], points[i + 1]];
    addSolid((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, Math.atan2(p[1] - q[1], q[0] - p[0]), distance(p, q) / 2, HALF, 'wall', { top: base + height + 0.12 });
  });
}
// The planned pieces keep the places of the walls until everything else stands. Then the real walls take over.
export function buildWalls(b, planned, doors) {
  for (let i = solids.length - 1; i >= 0; i--) if (solids[i].kind === 'wall') solids.splice(i, 1);
  let runs = joinAll(planned);
  for (const run of runs) for (let k = 0; k < 2; k++) {
    closeEnd(run, runs);
    Object.assign(run, turned(run));
  }
  runs = runs.flatMap((run) => openAtDoors(run, doors)).filter(isWorthIt);
  runs.forEach((run) => draw(b, run));
  return runs;
}
