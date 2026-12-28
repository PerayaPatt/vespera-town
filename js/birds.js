// Small birds in town and in the forest, and gulls that rest by the sea.
// They fly up when a visitor comes close, and land again once the visitor has left.
import * as THREE from 'three';
import { Builder, makeRandom, clamp, lerp, smoothstep } from './util.js';
import { SQUARES, LANES, PIER, squareAt, nearLanes, fromFrame, polygonDepth, laneAt, terrainHeight, pointHeight, sandAt, isBlocked, hitsPost } from './layout.js';

const R = makeRandom(11), TAU = Math.PI * 2;
const FLOCKS = { quay: 3, cathedral: 2, well: 1, terrace: 1, fig: 0 };   // how many flocks each square gets
// How many birds there are at one place. Most are alone or two; now and then there is a crowd.
const CROWD = [1, 1, 2, 3, 5, 9], FEW = [1, 1, 1, 1, 2, 2, 4];

// ---------- Shapes ----------
// A bird is about 1.4 long, looks along +z and stands on y = 0. A wing reaches from 0 along +x.
const KINDS = {
  sparrow: { size: 0.2, back: '#9a6b45', belly: '#e6d6bd', cap: '#7d5236', face: '#d9c3a0', wing: '#6f4a32', beak: '#4a3b30', span: 1.1 },
  robin: { size: 0.2, back: '#8a7350', belly: '#f0e6d2', cap: '#8a7350', face: '#e8743a', wing: '#6e5a40', beak: '#4a3b30', span: 1.1, breast: '#e8743a' },
  tit: { size: 0.18, back: '#7f9a4e', belly: '#f4d64e', cap: '#4f86c6', face: '#ffffff', wing: '#4a78b0', beak: '#3a3a40', span: 1.1 },
  gull: { size: 0.38, back: '#b4bec6', belly: '#ffffff', cap: '#ffffff', face: '#ffffff', wing: '#a9b4bd', beak: '#f0a63c', span: 2, tip: '#3d4348' },
};
function makeBird({ back, belly, cap, face, wing, beak, breast = belly }) {
  const b = new Builder(), forms = [0, 1].map((detail) => new THREE.IcosahedronGeometry(1, detail).attributes.position);
  const ball = (x, y, z, [rx, ry, rz], tilt, paint, form = forms[1]) => {
    const s = Math.sin(tilt), c = Math.cos(tilt), p = (i) => [form.getX(i), form.getY(i), form.getZ(i)];
    const at = ([u, v, w]) => [x + u * rx, y + v * ry * c + w * rz * s, z + w * rz * c - v * ry * s];
    for (let i = 0; i < form.count; i += 3) b.tri(at(p(i)), at(p(i + 1)), at(p(i + 2)), paint((p(i)[1] + p(i + 1)[1] + p(i + 2)[1]) / 3, (p(i)[2] + p(i + 1)[2] + p(i + 2)[2]) / 3));
  };
  ball(0, 0.44, 0, [0.23, 0.24, 0.42], 0.35, (y, z) => (z > 0.45 && y < 0.5 ? breast : y < -0.1 ? belly : back));
  ball(0, 0.76, 0.32, [0.18, 0.18, 0.2], 0, (y, z) => (z > 0 && y < 0.25 ? face : cap));
  for (const s of [-1, 1]) {
    ball(s * 0.19, 0.48, -0.08, [0.06, 0.15, 0.4], 0.3, () => wing, forms[0]);
    b.gem(s * 0.16, 0.81, 0.4, 0.035, '#1d1d22');
    b.column(s * 0.08, 0, 0.02, 0.025, 0.025, 0.26, 3, beak);
  }
  const root = [[-0.05, 0.75, 0.48], [0.05, 0.75, 0.48], [0, 0.81, 0.48]], tip = [0, 0.73, 0.72];
  for (let i = 0; i < 3; i++) b.tri(root[i], root[(i + 1) % 3], tip, beak);
  const tail = [[-0.08, 0.4, -0.3], [0.08, 0.4, -0.3], [0.1, 0.3, -0.82], [-0.1, 0.3, -0.82]];
  b.quad(...tail, wing);
  b.quad(...tail.reverse(), wing);
  return b.geometry();
}
function makeWing({ wing, back, span, tip = wing }) {
  const b = new Builder(), at = (x, front, rear) => [[x * span, 0, front], [x * span, 0, rear]];
  const cuts = [at(0, 0.2, -0.26), at(0.5, 0.26, -0.2), at(0.8, 0.14, -0.2), at(1, -0.12, -0.2)];
  [back, wing, tip].forEach((color, i) => {
    const [[a, d], [c, e]] = [cuts[i], cuts[i + 1]];
    b.quad(a, c, e, d, color);
    b.quad(d, e, c, a, color);
  });
  return b.geometry();
}

// ---------- Where they are ----------
// Not in a wall, a chair or a tree, and not where one lane lies on top of another.
const canStand = (x, z, gap) => !isBlocked(x, z, gap) && !hitsPost(x, z)
  && (squareAt(x, z) || nearLanes(x, z).filter((p) => p.d < p.path.half + 0.3).length < 2);
function findFlocks(plants, small) {
  const flocks = [], share = small ? 0.6 : 1;
  const free = (x, z, y, steep) => canStand(x, z, 0.4) && Math.abs(pointHeight(x, z) - y) < steep;
  const add = (birds, reach, height, radius) => birds.length && flocks.push(birds.map((o) => ({
    ...o, reach, height: height * R.range(0.85, 1.2), radius: radius * R.range(0.65, 1.2), size: KINDS[o.kind].size * R.range(0.9, 1.1), yaw: R.range(0, TAU),
    spin: R.chance(0.5) ? 1 : -1, angle: 0, up: 0, start: 0, until: 0, next: R.range(0, 5), phase: R.range(0, TAU),
  })));
  // Some birds on the ground around one point: a few close together, others further off. They hop about there.
  const ground = (kinds, counts, x, z, wide, steep, ...flight) => {
    const birds = [], y = pointHeight(x, z), count = Math.ceil(R.pick(counts) * share), spread = wide * R.range(0.5, 1.3) * Math.sqrt(count);
    for (let i = 0; i < count * 8 && birds.length < count; i++) {
      const turn = R.range(0, TAU), far = spread * R.next() ** 1.6, bx = x + Math.sin(turn) * far, bz = z + Math.cos(turn) * far;
      if (free(bx, bz, y, steep) && birds.every((o) => Math.hypot(o.x - bx, o.z - bz) > 0.28)) birds.push({ kind: R.pick(kinds), x: bx, y: pointHeight(bx, bz), z: bz, hops: steep });
    }
    add(birds, 5, ...flight);
  };
  const apart = (x, z, gap) => flocks.every((f) => Math.hypot(f[0].x - x, f[0].z - z) > gap);

  // Town: sparrows on the squares and in the flat parts of the streets.
  for (const { name, outline } of SQUARES) {
    const xs = outline.map((p) => p[0]), zs = outline.map((p) => p[1]);
    for (let n = 0, tries = 0; n < FLOCKS[name] && tries < 400; tries++) {
      const x = R.range(Math.min(...xs), Math.max(...xs)), z = R.range(Math.min(...zs), Math.max(...zs));
      if (polygonDepth(outline, x, z) < 2.5 || isBlocked(x, z, name === 'cathedral' ? 11 : 1.2) || !apart(x, z, 9)) continue;
      ground(['sparrow'], CROWD, x, z, 1.4, 0.1, ['well', 'cathedral'].includes(name) ? 25 : 18, 7);
      n++;
    }
  }
  for (const path of LANES) if (!path.trail && !path.country) for (let s = R.range(6, 50); s < path.length - 6; s += R.range(6, 45)) {
    const { x, z, tx, tz } = laneAt(path, s), rise = pointHeight(x + tx, z + tz) - pointHeight(x - tx, z - tz);
    if (Math.abs(rise) < 0.12 && apart(x, z, 8)) ground(['sparrow', 'sparrow', 'tit'], FEW, x, z, 1, 0.15, 18, 6);
  }
  // Forest: on the mountain trail and the path to the beach, and on top of the trees along it.
  const trail = [];
  for (const path of LANES) if (path.trail) {
    for (let s = 0; s < path.length; s += 5) trail.push(laneAt(path, s));
    for (let s = R.range(10, 60); s < path.length - 8; s += R.range(12, 110)) {
      const p = laneAt(path, s), aside = R.range(-3, 3), x = p.x - p.tz * aside, z = p.z + p.tx * aside;      // on the path or in the grass
      ground([R.pick(['robin', 'tit'])], FEW, x, z, 1.2, 0.5, isBlocked(x, z, 14) ? 18 : 12, 6);      // higher where a house is near
    }
  }
  const place = new THREE.Matrix4(), tops = { fir: 6.27, cypress: 7.56 };
  for (const kind in tops) {
    const trees = plants.children.find((o) => o.name === kind);
    for (let i = 0; i < trees.count; i++) {
      trees.getMatrixAt(i, place);
      const e = place.elements, x = e[12], z = e[14];
      if (trail.some((p) => Math.hypot(p.x - x, p.z - z) < 13) && R.chance(0.1 * share)) add([{ kind: R.pick(['robin', 'tit']), x, y: e[13] + tops[kind] * e[5], z }], 8, 5, 6);
    }
  }
  // Gulls: on the posts of the pier, on the breakwater, on the edge of the quay and on the wet sand.
  for (let r = PIER.from + 4; r < PIER.to + 1; r += 4.2) for (const s of [-1, 1]) {
    const [x, z] = fromFrame(PIER, s * PIER.half, r);
    if (R.chance(0.22)) add([{ kind: 'gull', x, y: 3.3, z }], 5, r < 12 ? 18 : 9, 10);
  }
  const gulls = (flockCount, counts, height, x0, x1, z0, z1, fits) => {
    for (let n = 0, tries = 0; n < flockCount && tries < 900; tries++) {
      const x = R.range(x0, x1), z = R.range(z0, z1);
      if (!fits(x, z, pointHeight(x, z)) || !apart(x, z, 7)) continue;
      ground(['gull'], counts, x, z, 1.9, 0.25, height, 10);
      n++;
    }
  };
  gulls(3, [1, 1, 2], 9, -48, 2, 24, 48, (x, z, y) => y > 1.2 && terrainHeight(x, z) < 0);
  gulls(2, [1], 21, -41, 64, -45, 12, (x, z) => { const d = polygonDepth(SQUARES[0].outline, x, z); return d > 0.5 && d < 1 && terrainHeight(x, z) < 2 && free(x, z, 2.4, 0.1); });
  gulls(4, [1, 1, 2, 3, 5], 9, -365, -205, -100, -40, (x, z, y) => y > 0.55 && y < 0.95 && sandAt(x, z) > 0.9);
  return flocks;
}

// ---------- Movement ----------
export function buildFlocks(material, plants, small) {
  const flocks = findFlocks(plants, small), group = new THREE.Group(), meshes = {};
  for (const kind in KINDS) {
    const count = flocks.flat().filter((o) => o.kind === kind).length;
    const mesh = (geometry, most) => {
      const m = new THREE.InstancedMesh(geometry, material, most);
      m.receiveShadow = true;
      m.frustumCulled = false;
      group.add(m);
      return m;
    };
    meshes[kind] = { body: mesh(makeBird(KINDS[kind]), count), wings: mesh(makeWing(KINDS[kind]), count * 2) };
  }

  const whole = new THREE.Matrix4(), wing = new THREE.Matrix4(), turn = new THREE.Quaternion(), euler = new THREE.Euler(0, 0, 0, 'YXZ'), at = new THREE.Vector3(), scale = new THREE.Vector3();
  let clock = 0;

  // On the ground: wait, look around, peck and hop to a place close by.
  function rest(o) {
    if (clock > o.next) {
      o.next = clock + R.range(0.8, 4.5);
      o.pecks = R.chance(0.5);
      if (!o.hops) o.yaw += R.range(-1, 1);
      else {
        const far = o.kind === 'gull' ? 0.5 : 0.3, yaw = R.range(0, TAU), x = o.x + Math.sin(yaw) * far, z = o.z + Math.cos(yaw) * far, y = pointHeight(x, z);
        o.home ??= [o.x, o.z];
        if (Math.hypot(x - o.home[0], z - o.home[1]) < 1.2 && Math.abs(y - o.y) < o.hops * 0.5 && canStand(x, z, 0.25)) {
          o.from = [o.x, o.y, o.z];
          Object.assign(o, { x, y, z, yaw, hopAt: clock });
        }
      }
    }
    const hop = clamp((clock - (o.hopAt ?? -9)) / 0.28, 0, 1), [fx, fy, fz] = hop < 1 ? o.from : [o.x, o.y, o.z];
    at.set(lerp(fx, o.x, hop), lerp(fy, o.y, hop) + Math.sin(hop * Math.PI) * 0.07, lerp(fz, o.z, hop));
    const peck = o.pecks && o.hops ? Math.max(0, Math.sin((o.next - clock) * 9)) * smoothstep(0, 0.3, o.next - clock) * (o.next - clock < 1.4 ? 0.75 : 0) : 0;
    euler.set(peck, o.yaw, 0);
  }
  // In the air: straight up first, clear of the roofs, then in circles above the resting place.
  function fly(o, dt) {
    const wide = smoothstep(0.2, 1, o.up) * o.radius, high = smoothstep(0, 0.85, o.up) * o.height, speed = o.kind === 'gull' ? 6 : 7;
    o.angle += (o.spin * speed * dt) / o.radius;
    const x = o.x + Math.cos(o.angle) * wide, z = o.z + Math.sin(o.angle) * wide, y = o.y + high + Math.sin(clock * 1.3 + o.phase) * 0.5 * o.up;
    const [px, py, pz] = o.last ?? [o.x, o.y, o.z], dx = x - px, dy = y - py, dz = z - pz, flat = Math.hypot(dx, dz);
    if (dt > 0 && flat > 0.002) o.yaw = Math.atan2(dx, dz);
    if (dt > 0) o.pitch = clamp(-Math.atan2(dy, flat + 0.02), -0.7, 0.5);
    o.last = [x, y, z];
    at.set(x, y, z);
    euler.set(o.pitch ?? 0, o.yaw, -o.spin * 0.35 * smoothstep(0.7, 1, o.up));
  }
  function draw(o) {
    const { body, wings } = meshes[o.kind];
    whole.compose(at, turn.setFromEuler(euler), scale.setScalar(o.size));
    body.setMatrixAt(body.count++, whole);
    const gull = o.kind === 'gull', glide = o.up < 1 ? 1 : gull ? smoothstep(-0.2, 0.4, Math.sin(clock * 0.8 + o.phase)) : smoothstep(-0.7, -0.4, Math.sin(clock * 5 + o.phase));
    const flap = lerp(0.12, Math.sin(clock * (gull ? 11 : 34) + o.phase) * 0.8 + 0.1, glide), open = Math.min(1, o.up * 9);
    for (const s of [0, 1]) {
      const side = s ? -1 : 1;
      wing.compose(at.set(side * 0.17, 0.56, 0.06), turn.setFromEuler(euler.set(0, 0, side * flap)), scale.set(side * open, open, open));
      if (open) wings.setMatrixAt(wings.count++, wing.premultiply(whole));
    }
  }

  // "visitor" is where the eyes of the visitor are, or null in the first view.
  function update(dt, visitor, camera) {
    clock += dt;
    for (const mesh of group.children) mesh.count = 0;
    for (const flock of flocks) {
      const gap = visitor ? Math.min(...flock.map((o) => Math.hypot(o.x - visitor.x, o.y + 1.5 - visitor.y, o.z - visitor.z))) : 99, { reach } = flock[0];
      for (const o of flock) {
        if (gap < reach && o.until < clock) {
          o.start = clock + R.range(0, 0.45);
          o.until = clock + R.range(9, 15);
          if (o.up === 0) o.angle = Math.atan2(o.z - visitor.z, o.x - visitor.x) + R.range(-0.7, 0.7);
        } else if (gap < reach + 4 && o.up > 0) o.until = Math.max(o.until, clock + R.range(1, 4));      // not yet: somebody is still there
        const away = clock > o.start && clock < o.until;
        o.up = clamp(o.up + (away ? 7 : -4.5) * dt / (o.height + 2), 0, 1);
        if (o.up === 0) o.last = null;
        if (Math.hypot(o.x - camera.x, o.y - camera.y, o.z - camera.z) > (o.kind === 'gull' ? 130 : 80)) continue;      // too small to see from there
        if (o.up > 0) fly(o, dt);
        else rest(o);
        draw(o);
      }
    }
    for (const mesh of group.children) mesh.instanceMatrix.needsUpdate = mesh.count > 0;
  }
  return { group, update, flocks };
}
