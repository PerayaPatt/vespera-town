// Small shared helpers: seeded random, noise, and a mesh builder.
import * as THREE from 'three';

export function makeRandom(seed) {
  let a = seed;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (lo, hi) => lo + (hi - lo) * next(),
    int: (lo, hi) => Math.floor(lo + (hi - lo + 1) * next()),
    pick: (list) => list[Math.floor(next() * list.length)],
    chance: (p) => next() < p,
  };
}

export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export function smoothstep(a, b, v) {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function hash(x, y) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Smooth value noise in the range -1..1.
export function noise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const top = lerp(hash(ix, iy), hash(ix + 1, iy), u);
  const bottom = lerp(hash(ix, iy + 1), hash(ix + 1, iy + 1), u);
  return lerp(top, bottom, v) * 2 - 1;
}

const colorCache = new Map();
export function rgb(hex) {
  if (typeof hex !== 'string') return hex;
  if (!colorCache.has(hex)) {
    const c = new THREE.Color(hex);
    colorCache.set(hex, [c.r, c.g, c.b]);
  }
  return colorCache.get(hex);
}
export const shade = (color, k) => rgb(color).map((c) => c * k);

// Collects coloured triangles into one geometry, so the whole town needs few draw calls.
// "glow" marks light sources: 0 = none, 0..1 = window, 1..1.5 = coloured window, 2 = lamp, 3 = brick wall (no light). Below 0 it marks sand: -1 = only sand.
export class Builder {
  constructor() {
    this.pos = [];
    this.col = [];
    this.glow = [];
    this.stack = [new THREE.Matrix4()];
  }
  get matrix() { return this.stack[this.stack.length - 1]; }

  // Run draw() in a local frame: moved to x, y, z and turned around the Y axis.
  at(x, y, z, turn, draw) {
    const m = new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z);
    this.stack.push(this.matrix.clone().multiply(m));
    draw();
    this.stack.pop();
  }
  vertex(p, c, glow) {
    const e = this.matrix.elements, [x, y, z] = p;
    this.pos.push(
      e[0] * x + e[4] * y + e[8] * z + e[12],
      e[1] * x + e[5] * y + e[9] * z + e[13],
      e[2] * x + e[6] * y + e[10] * z + e[14]);
    this.col.push(c[0], c[1], c[2]);
    this.glow.push(glow);
  }
  tri(a, b, c, color, glow = 0) {
    const k = rgb(color);
    this.vertex(a, k, glow); this.vertex(b, k, glow); this.vertex(c, k, glow);
  }
  // Corners run counter-clockwise when seen from the front.
  quad(a, b, c, d, color, glow = 0) {
    this.tri(a, b, c, color, glow);
    this.tri(a, c, d, color, glow);
  }
  // Flat rectangle on a wall that faces +z.
  panel(x, y, z, w, h, color, glow = 0) {
    this.quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z], color, glow);
  }
  // Box standing on y, centred on x and z.
  box(x, y, z, w, h, d, color, glow = 0, bottom = false) {
    const l = x - w / 2, r = x + w / 2, n = z - d / 2, f = z + d / 2, t = y + h;
    this.quad([l, y, f], [r, y, f], [r, t, f], [l, t, f], color, glow);
    this.quad([r, y, n], [l, y, n], [l, t, n], [r, t, n], color, glow);
    this.quad([r, y, f], [r, y, n], [r, t, n], [r, t, f], color, glow);
    this.quad([l, y, n], [l, y, f], [l, t, f], [l, t, n], color, glow);
    this.quad([l, t, f], [r, t, f], [r, t, n], [l, t, n], color, glow);
    if (bottom) this.quad([l, y, n], [r, y, n], [r, y, f], [l, y, f], color, glow);
  }
  // Tapered column: r0 at the bottom, r1 at the top.
  column(x, y, z, r0, r1, h, sides, color, glow = 0, turn = 0) {
    for (let i = 0; i < sides; i++) {
      const a = turn + (i / sides) * Math.PI * 2, b = turn + ((i + 1) / sides) * Math.PI * 2;
      const p = (r, ang, yy) => [x + Math.sin(ang) * r, yy, z + Math.cos(ang) * r];
      if (r1 > 0) {
        this.quad(p(r0, a, y), p(r0, b, y), p(r1, b, y + h), p(r1, a, y + h), color, glow);
        this.tri([x, y + h, z], p(r1, a, y + h), p(r1, b, y + h), color, glow);
      } else {
        this.tri(p(r0, a, y), p(r0, b, y), [x, y + h, z], color, glow);
      }
    }
  }
  // Tiny eight-sided gem, used for flowers and light bulbs.
  gem(x, y, z, r, color, glow = 0) {
    const ring = [[r, 0], [0, r], [-r, 0], [0, -r]];
    for (let i = 0; i < 4; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % 4];
      this.tri([x + bx, y, z + bz], [x + ax, y, z + az], [x, y + r, z], color, glow);
      this.tri([x + ax, y, z + az], [x + bx, y, z + bz], [x, y - r, z], color, glow);
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('glow', new THREE.Float32BufferAttribute(this.glow, 1));
    g.computeVertexNormals();
    return g;
  }
}
