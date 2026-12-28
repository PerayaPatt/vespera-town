// Night lighting. Instead of hundreds of real lamps (slow on phones), every lamp is
// painted once into a "light map" seen from above, and all materials read from it.
import * as THREE from 'three';

const AREA = { x: -205, z: -430, w: 450, d: 505 };
const SIZE = { w: 1024, h: 1151 };
const TOP = 112;           // lamps can stand this high above the sea
const lamps = [];
export const halos = [];   // points of light that get a soft glow around them

// reach: how far the light spreads; tall: how high it climbs up walls.
export function addLamp(x, y, z, { power = 0.8, reach = 8.5, tall = 6.5, halo = 1, lampHeight = 3.4 } = {}) {
  lamps.push({ x, y, z, power, reach, tall });
  if (halo) halos.push({ x, y: y + lampHeight, z, size: halo });
}

export const uniforms = {
  uNight: { value: 0 },                      // 0 = day, 1 = lamps fully on
  uWindows: { value: 0 },                    // share of windows that are lit
  uTime: { value: 0 },
  uHorizon: { value: null },                 // colour of the sky at the horizon, set in sky.js
  uLight: { value: null },
  uArea: { value: new THREE.Vector4(AREA.x, AREA.z, AREA.w, AREA.d) },
};

export function bakeLights() {
  const { w, h } = SIZE, data = new Uint8Array(w * h * 4), best = new Float32Array(w * h), sum = new Float32Array(w * h);
  for (const l of lamps) {
    const px = ((l.x - AREA.x) / AREA.w) * w, pz = ((l.z - AREA.z) / AREA.d) * h;
    const n = Math.ceil((l.reach / AREA.w) * w);
    for (let j = Math.floor(pz) - n; j <= pz + n; j++) {
      for (let i = Math.floor(px) - n; i <= px + n; i++) {
        if (i < 0 || j < 0 || i >= w || j >= h) continue;
        const x = AREA.x + ((i + 0.5) / w) * AREA.w, z = AREA.z + ((j + 0.5) / h) * AREA.d;
        const d = Math.hypot(x - l.x, z - l.z) / l.reach;
        if (d >= 1) continue;
        const v = l.power * (1 - d) ** 2, k = j * w + i;
        sum[k] += v;
        if (v > best[k]) {
          best[k] = v;
          data[k * 4 + 1] = Math.round((l.y / TOP) * 255);
          data[k * 4 + 2] = Math.round((l.tall / 40) * 255);
        }
      }
    }
  }
  for (let k = 0; k < sum.length; k++) {
    data[k * 4] = Math.round(255 * Math.min(1, sum[k]));
    data[k * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, w, h);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  uniforms.uLight.value = tex;
}

const BRICK_SIZE = '1.1, 0.46', BRICK_JOINT = '0.02, 0.05';    // length and height in metres, half a joint as a part of them
// The one material used by the ground, town, trees and boats.
export function makeMaterial(options = {}) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, ...options });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float glow;
        varying float vGlow; varying vec3 vPlace; varying vec3 vFace;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 place = vec4(transformed, 1.0);
        vec3 face = normal;
        #ifdef USE_INSTANCING
          place = instanceMatrix * place;
          face = mat3(instanceMatrix) * face;
        #endif
        vPlace = (modelMatrix * place).xyz;
        vFace = normalize(mat3(modelMatrix) * face);
        vGlow = glow;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uNight, uWindows; uniform vec3 uHorizon; uniform sampler2D uLight; uniform vec4 uArea;
        varying float vGlow; varying vec3 vPlace; varying vec3 vFace;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (vGlow < 0.0) {
          // Sand: ripples made by the wind on the dry part, wet and shiny at the water, and the colour of the evening sky.
          float dry = smoothstep(0.75, 1.3, vPlace.y), wet = smoothstep(0.62, 0.22, vPlace.y + 0.07 * sin(vPlace.x * 0.5) + 0.04 * sin(vPlace.x * 1.7));
          vec2 s = vPlace.xz;
          float wave = dot(s, vec2(-2.6, 8.6)) + 1.5 * sin(s.x * 0.8 + s.y * 0.3) + 0.8 * sin(s.x * 2.1 - s.y * 0.9);
          float patchy = smoothstep(-0.9, 0.6, sin(s.x * 0.13 + 1.5 * sin(s.y * 0.11)) + 0.5 * sin(s.y * 0.23 - s.x * 0.07));
          diffuseColor.rgb *= 1.0 + 0.09 * sin(wave) * (1.0 - smoothstep(0.4, 1.6, fwidth(wave))) * dry * patchy * -vGlow;
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.74, 0.7, 0.66), wet * -vGlow);
          float low = 1.0 - abs(normalize(cameraPosition - vPlace).y);
          totalEmissiveRadiance += uHorizon * -vGlow * (diffuseColor.rgb * uNight * 0.32 + wet * (0.04 + 0.5 * pow(low, 5.0)));
        }
        if (vGlow > 2.5 && abs(vFace.y) < 0.9) {
          // Bricks: rows of blocks along the wall in slightly different tones with pale joints. They fade out far away.
          vec2 at = vec2(dot(vPlace.xz, normalize(vec2(vFace.z, -vFace.x))), vPlace.y) / vec2(${BRICK_SIZE}), wide = fwidth(at);
          float near = 1.0 - smoothstep(0.25, 0.8, max(wide.x, wide.y));
          at.x += 0.5 * mod(floor(at.y), 2.0);
          float tone = fract(sin(dot(floor(at), vec2(12.9898, 78.233))) * 43758.5453);
          vec2 joint = smoothstep(0.5 - vec2(${BRICK_JOINT}) - wide, 0.5 - vec2(${BRICK_JOINT}) + wide * 0.5, abs(fract(at) - 0.5));
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.98, 0.89, 0.8), mix(0.5, tone, near));
          diffuseColor.rgb *= 1.0 - 0.14 * max(joint.x, joint.y) * near;
        }
        if (uNight > 0.0) {
          vec4 lm = texture2D(uLight, (vPlace.xz + vFace.xz * 0.8 - uArea.xy) / uArea.zw);
          float up = vPlace.y - lm.g * ${TOP}.0, tall = max(lm.b * 40.0, 1.0);
          float fade = up < 0.0 ? exp(-up * up * 0.25) : exp(-up * up / (tall * tall));
          totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.6, 0.25) * lm.r * fade * 2.9 * uNight;
        }
        if (vGlow > 2.5) {
        } else if (vGlow > 1.5) {
          totalEmissiveRadiance += vec3(1.0, 0.68, 0.32) * 1.8 * uNight;
        } else if (vGlow > 1.0) {
          totalEmissiveRadiance += diffuseColor.rgb * 0.7 * uNight;
        } else if (vGlow > 0.0) {
          float lit = smoothstep(vGlow, vGlow + 0.03, uWindows);
          vec3 tint = mix(vec3(1.0, 0.46, 0.11), vec3(1.0, 0.68, 0.28), fract(vGlow * 37.0));
          totalEmissiveRadiance += tint * lit * 1.1;
        }`);
  };
  return material;
}

// Soft round glow drawn around each lamp.
export function makeHalos() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(halos.flatMap((p) => [p.x, p.y, p.z]), 3));
  g.setAttribute('size', new THREE.Float32BufferAttribute(halos.map((p) => p.size), 1));
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uNight: uniforms.uNight, uScale: { value: 500 } },
    vertexShader: `attribute float size; uniform float uScale;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        p.xyz *= 1.0 - 0.5 / max(length(p.xyz), 1.0);   // pull forward, keep the screen position
        gl_Position = projectionMatrix * p;
        gl_PointSize = clamp(uScale * size * 2.6 / -p.z, 3.0, 220.0);
      }`,
    fragmentShader: `uniform float uNight;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = pow(max(0.0, 1.0 - d), 2.6);
        gl_FragColor = vec4(vec3(1.0, 0.62, 0.26) * a * 0.75 * uNight, 1.0);
      }`,
  });
  const points = new THREE.Points(g, material);
  points.frustumCulled = false;
  return points;
}
