// Sky, sun, moon, clouds and sea, all driven by the hour of the day.
import * as THREE from 'three';
import { makeRandom, clamp, lerp, smoothstep } from './util.js';
import { landDistance, isBlocked, terrainHeight, sandAt, GRID } from './layout.js';
import { uniforms } from './lights.js';

// hour, sky top, horizon, sunlight, sun strength, light from the sky, light from the ground, their strength, sea
const DAY = [
  [0, '#070d26', '#1b2950', '#9db4ff', 0.55, '#4a62a8', '#2a2f4a', 0.75, '#0a1a38'],
  [4.8, '#0d1738', '#33406e', '#9db4ff', 0.45, '#5668a8', '#2f3350', 0.8, '#0f2242'],
  [5.7, '#2c4a86', '#e39a86', '#ffb08a', 0.25, '#8d92c0', '#6a5a5c', 1.1, '#2a4c70'],
  [6.6, '#4a80bd', '#ffc796', '#ffb878', 2.1, '#a8b4d6', '#9a7f66', 1.35, '#2f6d8e'],
  [8.5, '#3b8ad2', '#d8ebee', '#ffe6bd', 3.1, '#c2dcf2', '#a89878', 1.5, '#1c7f9e'],
  [12, '#2b80d2', '#c4e6f4', '#fff6e2', 3.5, '#cbe4f7', '#b0a282', 1.6, '#1586a6'],
  [16, '#3483cc', '#dcebe8', '#ffe9c2', 3.2, '#c4daee', '#ac9a78', 1.5, '#1a7d9c'],
  [17.8, '#4a7dba', '#ffd49a', '#ffbe78', 2.8, '#b4bcd8', '#a08064', 1.6, '#2b6d8a'],
  [18.7, '#4a5fa2', '#ff9c66', '#ff8a4e', 1.7, '#a294c0', '#8a6460', 1.65, '#3a5a80'],
  [19.4, '#33468c', '#e58a80', '#ff8a6a', 0.15, '#8088c4', '#5e5068', 1.45, '#2c4672'],
  [20.2, '#1a3474', '#5f86bc', '#9db4ff', 0.2, '#6a82c8', '#40466a', 1.05, '#17386a'],
  [21.5, '#0b1740', '#2a3f78', '#9db4ff', 0.5, '#5068b4', '#2f3554', 0.85, '#0d2248'],
  [24, '#070d26', '#1b2950', '#9db4ff', 0.55, '#4a62a8', '#2a2f4a', 0.75, '#0a1a38'],
].map(([h, ...v]) => [h, ...v.map((c) => (typeof c === 'string' ? new THREE.Color(c) : c))]);

export const SUNRISE = 6, SUNSET = 19.2;

export function buildSky(scene, small) {
  const now = { top: new THREE.Color(), horizon: new THREE.Color(), sun: new THREE.Color(), sea: new THREE.Color() };
  const sunDir = new THREE.Vector3(), moonDir = new THREE.Vector3(), lastShadow = new THREE.Vector3();
  const haze = 0.00125;
  uniforms.uHorizon.value = now.horizon;
  scene.fog = new THREE.FogExp2('#ffffff', haze);

  const dome = new THREE.Mesh(new THREE.SphereGeometry(1700, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: now.top }, horizon: { value: now.horizon }, sunColor: { value: now.sun }, sunDir: { value: sunDir }, moonDir: { value: moonDir }, stars: { value: 0 }, day: { value: 1 }, uTime: uniforms.uTime },
    vertexShader: 'varying vec3 dir; void main() { dir = position; gl_Position = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 dir; uniform vec3 top, horizon, sunColor, sunDir, moonDir; uniform float stars, day, uTime;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      void main() {
        vec3 d = normalize(dir);
        float h = max(d.y, 0.0);
        vec3 c = mix(horizon, top, pow(smoothstep(0.0, 0.62, h), 0.62));
        float s = max(dot(d, sunDir), 0.0);
        c += sunColor * (pow(s, 6.0) * 0.16 + pow(s, 48.0) * 0.3) * day;
        c = mix(c, vec3(1.0, 0.95, 0.82) * 1.25, smoothstep(0.99935, 0.9996, s) * day);
        if (stars > 0.0) {
          vec3 cell = floor(d * 170.0), f = fract(d * 170.0) - 0.5;
          float r = hash(cell);
          float star = step(0.9965, r) * smoothstep(0.42, 0.05, length(f)) * (0.65 + 0.35 * sin(uTime * 1.5 + r * 900.0));
          c += star * stars * smoothstep(0.02, 0.25, d.y) * vec3(0.9, 0.95, 1.0);
          float m = dot(d, moonDir);
          c = mix(c, vec3(0.96, 0.95, 0.86), smoothstep(0.99955, 0.9997, m) * stars);
          c += vec3(0.5, 0.6, 0.9) * pow(max(m, 0.0), 260.0) * 0.35 * stars;
        }
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  dome.frustumCulled = false;
  dome.renderOrder = -1;
  scene.add(dome);

  const hemi = new THREE.HemisphereLight('#ffffff', '#888888', 1);
  const sun = new THREE.DirectionalLight('#ffffff', 1);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(small ? 2048 : 4096);
  Object.assign(sun.shadow.camera, { left: -190, right: 190, top: 150, bottom: -150, near: 50, far: 900 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.12;
  sun.target.position.set(45, 10, -80);
  scene.add(hemi, sun, sun.target);

  // Low-poly clouds.
  const R = makeRandom(5), puffs = [];
  for (let i = 0; i < 15; i++) {
    const a = R.range(0, Math.PI * 2), d = R.range(420, 1050), x = Math.cos(a) * d, z = Math.sin(a) * d - 60, y = R.range(150, 280), s = R.range(0.7, 1.4);
    for (let k = 0; k < 6; k++) puffs.push([x + (k - 2.5) * 24 * s + R.range(-6, 6), y + R.range(-3, 7), z + R.range(-14, 14), R.range(15, 30) * s * (1 - Math.abs(k - 2.5) * 0.17)]);
  }
  const cloudMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true, opacity: 0.92 });
  const puffShape = new THREE.IcosahedronGeometry(1, 1), n = puffShape.attributes.position.count, tone = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 3) {
    const up = (puffShape.attributes.position.getY(i) + puffShape.attributes.position.getY(i + 1) + puffShape.attributes.position.getY(i + 2)) / 3;
    tone.fill(0.86 + 0.14 * smoothstep(-0.7, 0.7, up), i * 3, i * 3 + 9);
  }
  puffShape.setAttribute('color', new THREE.BufferAttribute(tone, 3));
  const clouds = new THREE.InstancedMesh(puffShape, cloudMaterial, puffs.length), m = new THREE.Matrix4();
  puffs.forEach(([x, y, z, s], i) => clouds.setMatrixAt(i, m.makeScale(s * 1.25, s * 0.55, s).setPosition(x, y, z)));
  clouds.frustumCulled = false;
  scene.add(clouds);

  const sea = buildSea(now, sunDir, moonDir, scene.fog);
  scene.add(sea);

  // Returns true when shadows need to be drawn again.
  function setHour(hour) {
    let i = 0;
    while (i < DAY.length - 2 && DAY[i + 1][0] <= hour) i++;
    const a = DAY[i], b = DAY[i + 1], t = clamp((hour - a[0]) / (b[0] - a[0]), 0, 1);
    now.top.lerpColors(a[1], b[1], t);
    now.horizon.lerpColors(a[2], b[2], t);
    sun.color.lerpColors(a[3], b[3], t);
    now.sun.copy(sun.color);
    hemi.color.lerpColors(a[5], b[5], t);
    hemi.groundColor.lerpColors(a[6], b[6], t);
    hemi.intensity = lerp(a[7], b[7], t);
    now.sea.lerpColors(a[8], b[8], t);
    scene.fog.color.copy(now.horizon).lerp(now.top, 0.12);

    const arc = ((hour - SUNRISE) / (SUNSET - SUNRISE)) * Math.PI;
    sunDir.set(Math.cos(arc), Math.sin(arc) * 0.95, 0.12 + Math.max(0, Math.sin(arc)) * 0.5).normalize();
    const night = (((hour + 24 - 18.6) % 24) / 11.6) * Math.PI;
    moonDir.set(Math.cos(night) * 0.9, Math.sin(night) * 0.7 + 0.08, 0.55).normalize();
    const isDay = hour > SUNRISE - 0.3 && hour < SUNSET + 0.35;
    const dir = isDay ? sunDir : moonDir;
    // Fade the light while it changes between sun and moon.
    const fade = isDay ? smoothstep(-0.02, 0.12, sunDir.y) : smoothstep(0, 0.2, Math.min(Math.abs(hour - SUNSET - 0.35), 24, hour < 12 ? SUNRISE - 0.3 - hour : 9));
    sun.intensity = lerp(a[4], b[4], t) * fade;
    sun.position.copy(sun.target.position).addScaledVector(dir.clone().setY(Math.max(dir.y, 0.06)), 420);

    const dark = Math.max(smoothstep(18.7, 20, hour), smoothstep(6.4, 5.4, hour));
    dome.material.uniforms.day.value = smoothstep(-0.16, 0.02, sunDir.y);
    dome.material.uniforms.stars.value = Math.max(smoothstep(19.8, 21.3, hour), smoothstep(5.3, 4.2, hour));
    uniforms.uNight.value = dark;
    uniforms.uWindows.value = hour > 12 ? smoothstep(18.2, 20.4, hour) * 0.78 * lerp(1, 0.4, smoothstep(22, 24, hour)) : lerp(0.31, 0.12, smoothstep(0, 3, hour)) * smoothstep(7, 6, hour) + 0.22 * smoothstep(4.8, 5.8, hour) * smoothstep(7.2, 6.3, hour);
    cloudMaterial.color.copy(now.horizon).lerp(new THREE.Color('#ffffff'), 0.62 * smoothstep(0.02, 0.4, sunDir.y)).multiplyScalar(lerp(0.75, 1.02, dome.material.uniforms.day.value));
    if (lastShadow.distanceTo(sun.position) < 1.5) return false;
    lastShadow.copy(sun.position);
    return true;
  }
  const update = (time, camera) => {
    dome.position.copy(camera.position);
    clouds.position.x = Math.sin(time * 0.004) * 60;
  };
  // Even light from everywhere for the map picture: no sun, no shadows, no sky and no haze.
  // Call setHour() afterwards to get the light of the day back.
  const plain = (on) => {
    dome.visible = clouds.visible = !on;
    scene.fog.density = sea.material.uniforms.fogDensity.value = on ? 0 : haze;
    if (!on) return;
    setHour(12);
    sun.intensity = 0;
    hemi.color.set('#ffffff');
    hemi.groundColor.set('#8f8f8f');
    hemi.intensity = 3.4;
  };
  return { setHour, update, plain, sun };
}

function buildSea(now, sunDir, moonDir, fog) {
  // Fine near the coast and finest at the beach, coarse far away. "deep" stores the water depth, "clear" is 1 at the beach.
  const xs = GRID.xs.filter((x, i) => i % 2 === 0 || (x > -420 && x < -190)), zs = [...GRID.zs.filter((z) => z > -190 && z < 66)].filter((_, i) => i % 2 === 0);
  let step = 7.2;
  while (zs.at(-1) < 1500) { step *= 1.14; zs.push(zs.at(-1) + step); }
  xs.unshift(-1600); xs.push(1600);
  const pos = [], deep = [], clear = [], index = [];
  zs.forEach((z, j) => xs.forEach((x, i) => {
    const column = GRID.xs.indexOf(x) / 2 + 1, jitter = (k) => (Math.abs(x) < 290 && z < 100 ? Math.sin(column * 12.9 + j * 78.2 + k) * 1.9 : 0);
    const px = x + jitter(0), pz = z + jitter(2);
    pos.push(px, 0, pz);
    deep.push(pz > 88 ? 11 : -terrainHeight(px, pz));
    clear.push(sandAt(px, pz, 70));
    if (i && j) {
      const a = (j - 1) * xs.length + i - 1, b = a + 1, c = j * xs.length + i - 1, d = c + 1;
      index.push(a, c, b, b, c, d);
    }
  }));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('deep', new THREE.Float32BufferAttribute(deep, 1));
  g.setAttribute('clear', new THREE.Float32BufferAttribute(clear, 1));
  g.setIndex(index);
  // What reflections see: for every 10 m of shore, six points going inland (z, height, houses there?).
  const inland = [0, 13, 26, 42, 60, 80], scan = new Float32Array(24 * 6 * 4);
  for (let k = 0; k < 24; k++) {
    const x = -115 + k * 10;
    let shore = 40;
    while (shore > -110 && landDistance(x, shore) < 0) shore -= 1;
    inland.forEach((back, row) => {
      const z = shore - back - 1, homes = [-6, -3, 0, 3, 6].filter((o) => isBlocked(x + o, z, 4)).length / 5;
      scan.set([z, Math.max(2.4, terrainHeight(x, z)), row ? homes : Math.abs(x) < 70 ? 1 : 0, 1], (row * 24 + k) * 4);
    });
  }
  const fronts = new THREE.DataTexture(scan, 24, 6, THREE.RGBAFormat, THREE.FloatType);
  fronts.needsUpdate = true;
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: uniforms.uTime, uNight: uniforms.uNight, uWindows: uniforms.uWindows,
      sea: { value: now.sea }, top: { value: now.top }, horizon: { value: now.horizon }, sunColor: { value: now.sun },
      sunDir: { value: sunDir }, moonDir: { value: moonDir }, fogColor: { value: fog.color }, fogDensity: { value: fog.density },
      front: { value: fronts },
    },
    vertexShader: `attribute float deep, clear; uniform float uTime; varying vec3 place; varying float vDeep, vClear;
      void main() {
        vec3 p = position;
        float k = smoothstep(0.0, 4.0, deep) * 0.24;
        p.y += k * (sin(p.x * 0.21 + uTime * 0.9) + sin(p.z * 0.27 - uTime * 0.7 + p.x * 0.09) + 0.6 * sin((p.x + p.z) * 0.43 + uTime * 1.3)) - 0.12;
        // At the beach the water slowly runs up the sand and back.
        float swash = clear * smoothstep(2.5, 0.0, deep) * (0.09 * sin(uTime * 0.75 + p.x * 0.05 + 2.2 * sin(p.x * 0.09)) + 0.06 * sin(uTime * 0.47 - p.x * 0.13) + 0.05);
        p.y += swash;
        place = p; vDeep = deep + swash; vClear = clear;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `varying vec3 place; varying float vDeep, vClear;
      uniform float uTime, uNight, uWindows, fogDensity; uniform sampler2D front;
      uniform vec3 sea, top, horizon, sunColor, sunDir, moonDir, fogColor;
      float hash(float n) { return fract(sin(n * 91.345) * 47453.5453); }
      vec3 frontAt(int row, float x) {
        float t = clamp((x + 115.0) / 10.0, 0.0, 22.99); int k = int(t);
        return mix(texelFetch(front, ivec2(k, row), 0).xyz, texelFetch(front, ivec2(k + 1, row), 0).xyz, fract(t));
      }
      // Where a reflected ray meets the town, return the colour of what stands there.
      vec4 townLight(vec3 o, vec3 d) {
        vec3 sum = vec3(0.0); float cover = 0.0;
        if (d.z > -0.08) return vec4(0.0);
        for (int i = 0; i < 6; i++) {
          float t = (frontAt(i, o.x).x - o.z) / d.z;
          for (int j = 0; j < 3; j++) t = mix(t, (frontAt(i, o.x + d.x * t).x - o.z) / d.z, 0.7);
          if (t < 0.0) continue;
          vec3 hit = o + d * t;
          vec3 there = frontAt(i, hit.x);
          float edge = there.z * smoothstep(118.0, 104.0, abs(hit.x)) * smoothstep(-0.08, -0.25, d.z);
          float up = hit.y - there.y;
          float n = (hit.x + 200.0) / (i == 0 ? 12.0 : 6.8), id = floor(n);
          float tall = i == 0 ? 4.5 : (i == 5 ? 17.0 : 10.5);
          float inside = smoothstep(-0.6, 0.6, up) * smoothstep(tall + 1.0, tall - 1.0, up);
          if (i > 0) cover = max(cover, inside * edge);
          float lamp = i == 0 ? smoothstep(0.5, 0.0, abs(n - id - 0.5)) * 2.2 : (0.25 + step(hash(id + float(i) * 17.0), uWindows + 0.15) * 1.1) * exp(-up * 0.16);
          sum += inside * edge * lamp * mix(vec3(1.0, 0.42, 0.1), vec3(1.0, 0.62, 0.24), hash(id));
        }
        return vec4(sum, cover);
      }
      float cell(vec2 q) {                      // a random number for a whole-number place, the same on every graphics card
        ivec2 i = ivec2(q); uint n = uint(i.x) * 1597334673u ^ uint(i.y) * 3812015801u;
        n = (n ^ (n >> 15u)) * 2246822519u;
        return float((n ^ (n >> 13u)) >> 8u) / 16777216.0;
      }
      float smoothNoise(vec2 q) {               // 0 to 1
        vec2 i = floor(q), f = fract(q); f *= f * (3.0 - 2.0 * f);
        return mix(mix(cell(i), cell(i + vec2(1.0, 0.0)), f.x), mix(cell(i + vec2(0.0, 1.0)), cell(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      // White water at the beach. Each wave is made of pieces of different length that come at different times,
      // roll in, spread out and break up into a net of bubbles.
      float beachFoam(vec2 p, float dist) {
        float t = uTime, along = dot(p, vec2(0.95, 0.3));
        vec2 q = p + vec2(smoothNoise(p * 0.7 + t * 0.12), smoothNoise(p * 0.7 + 9.0 - t * 0.1)) * 1.6;
        float net = 1.0 - abs(2.0 * smoothNoise(q * 1.1) - 1.0), fine = smoothNoise(q * 3.1);
        float bubbles = mix(smoothstep(0.55, 0.9, net * 0.8 + fine * 0.3), 0.35, smoothstep(25.0, 90.0, dist));
        float roll = vDeep * 0.5 + t * 0.07 + 0.8 * smoothNoise(vec2(along * 0.04, t * 0.015)) + 0.25 * smoothNoise(vec2(along * 0.17, 3.0 + t * 0.03)) + fine * 0.04;
        float wave = fract(roll), id = floor(roll);
        float here = smoothstep(0.36, 0.6, smoothNoise(vec2(along * 0.075 + id * 17.3, id * 5.7)));      // which stretches of the shore this wave has
        float wide = 0.08 + 0.2 * smoothNoise(vec2(along * 0.21 + id * 7.1, id * 3.3));
        float front = smoothstep(0.0, 0.07, wave) * smoothstep(wide + 0.06, wide * 0.4, wave) * (0.7 + 0.4 * smoothstep(0.2, 0.6, fine + net * 0.3));
        float trail = smoothstep(0.03, wide, wave) * smoothstep(0.8, wide, wave) * bubbles;
        float edge = 0.5 + 2.4 * smoothNoise(vec2(along * 0.24, t * 0.11)) * smoothNoise(vec2(along * 0.05 + 40.0, t * 0.07)) + 0.2 * fine;
        edge = mix(edge, 0.8, smoothstep(200.0, 500.0, dist));      // an even edge on the map
        float rim = smoothstep(edge, edge * 0.7, vDeep) * mix(0.95, bubbles, smoothstep(edge * 0.3, edge, vDeep) * 0.5);
        float left = smoothstep(0.42, 0.7, smoothNoise(p * 0.13 + vec2(t * 0.03, -t * 0.02))) * smoothstep(2.0, 0.4, vDeep) * bubbles * 0.9;     // patches that older waves left
        return max(max(rim, left), max(front, trail * 0.95) * here * smoothstep(2.6, 1.2, vDeep));
      }
      void main() {
        vec3 view = normalize(place - cameraPosition);
        float dist = length(place - cameraPosition);
        vec3 flatN = normalize(cross(dFdx(place), dFdy(place)));
        if (flatN.y < 0.0) flatN = -flatN;
        // Small ripples on top of the big facets.
        vec2 p = place.xz; float w = uTime;
        vec2 ripple = vec2(sin(p.x * 1.3 + w * 1.4 + sin(p.y * 0.7)), sin(p.y * 1.7 - w * 1.1 + sin(p.x * 0.9))) * 0.5 + vec2(sin(p.y * 3.1 + w * 2.0), sin(p.x * 2.7 - w * 1.8)) * 0.3;
        vec3 n = normalize(vec3(flatN.x * 0.4, 1.0, flatN.z * 0.4) + vec3(ripple.x * 0.45, 0.0, ripple.y) * 0.06 / (1.0 + dist * 0.004));
        vec3 r = reflect(view, n); r.y = abs(r.y) + 0.01;
        float fresnel = 0.06 + 0.8 * pow(1.0 - max(dot(-view, n), 0.0), 4.0);

        float shallow = exp(-max(vDeep, 0.0) * 0.42);
        vec3 lightNow = mix(vec3(0.5), horizon, 0.7);
        vec3 body = mix(sea, vec3(0.16, 0.62, 0.6) * (0.25 + lightNow * 0.75) * (1.0 - uNight * 0.8), shallow * 0.75);
        // Clear water over sand: pale at the edge, then turquoise, then the blue of the sea, with a moving net of light.
        float near = max(vDeep, 0.0);
        vec3 sandy = mix(vec3(0.6, 0.8, 0.62), vec3(0.13, 0.62, 0.6), smoothstep(0.0, 1.1, near));
        sandy = mix(sandy, vec3(0.03, 0.4, 0.54), smoothstep(0.9, 3.4, near)) * (0.25 + lightNow * 0.75) * (1.0 - uNight * 0.8);
        float net = sin(p.x * 1.1 + 1.3 * sin(p.y * 1.3 + w * 0.9)) * sin(p.y * 1.2 + 1.3 * sin(p.x * 0.9 - w * 0.7));
        sandy *= 1.0 + 0.5 * pow(1.0 - abs(net), 6.0) * smoothstep(0.1, 0.6, near) * exp(-dist * 0.025) * (1.0 - uNight);
        float clearly = vClear * smoothstep(6.5, 1.5, near);
        body = mix(body, sandy, clearly);
        fresnel *= 1.0 - 0.45 * clearly;
        body *= 0.9 + 0.55 * (flatN.x * 0.6 + flatN.z * 0.8) + 0.05;
        vec3 sky = mix(horizon, top, pow(smoothstep(0.0, 0.62, r.y), 0.62));
        vec4 lights = place.z > -60.0 ? townLight(place, r) : vec4(0.0);
        sky = mix(sky, vec3(0.72, 0.42, 0.26) * (sunColor * 0.45 + 0.2) * (1.0 - uNight * 0.85), lights.a * 0.55);
        vec3 c = mix(body, sky, fresnel);
        c += lights.rgb * uNight * (0.12 + fresnel) * 0.55;
        float day = 1.0 - uNight;
        // Seen from high above, the glitter of the sun and the moon would be one bright patch.
        float glitter = 1.0 - 0.9 * smoothstep(0.3, 0.7, -view.y) * smoothstep(60.0, 160.0, dist);
        c += sunColor * pow(max(dot(r, normalize(sunDir)), 0.0), 220.0) * 1.6 * glitter * day * step(0.0, sunDir.y);
        c += vec3(0.7, 0.8, 1.0) * pow(max(dot(r, moonDir), 0.0), 160.0) * 0.55 * glitter * uNight;

        float edge = vDeep + 0.35 * sin(p.x * 0.55 + p.y * 0.4 + w * 0.8) + 0.2 * sin(p.x * 1.7 - p.y * 1.3 + w);
        float foam = smoothstep(0.75, 0.45, edge) * 0.8 + smoothstep(0.16, 0.0, abs(edge - 1.35)) * 0.15;
        if (vClear > 0.2 && vDeep < 4.0) foam = mix(foam, beachFoam(p, dist), smoothstep(0.2, 0.7, vClear));
        c = mix(c, (horizon * 0.5 + 0.5) * mix(1.0, 0.35, uNight), clamp(foam, 0.0, 0.85 + 0.1 * vClear));

        float f = fogDensity * dist;
        c = mix(c, fogColor, 1.0 - exp(-f * f));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  return mesh;
}
