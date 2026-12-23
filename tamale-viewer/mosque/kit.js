// Shared tools: random numbers, surfaces made in code, and a writer that collects geometry per material.
import * as THREE from 'three';

export function rng(seed) {
  const r = () => {
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.range = (a, b) => a + (b - a) * r();
  r.pick = list => list[Math.floor(r() * list.length)];
  return r;
}
// the detailed rectangle, in metres from the mosque (x east, z south): mosque, VRA, banks, market, Melcom
export const AREA = { x0: -345, x1: 252, z0: -628, z1: 215 };
export const inArea = (x, z, m = 0) => x > AREA.x0 + m && x < AREA.x1 - m && z > AREA.z0 + m && z < AREA.z1 - m;
// people, vehicles and the car are switched off while the buildings and roads are being done; add ?life=1 to see them
export const LIFE = new URLSearchParams(location.search).has('life');
export const col = hex => new THREE.Color(hex);
export const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- noise that repeats at the edges
function noiseField(size, freq, octaves, seed, gain = 0.5) {
  const out = new Float32Array(size * size);
  let amp = 1, total = 0;
  for (let o = 0; o < octaves; o++, freq *= 2, amp *= gain) {
    const r = rng(seed + o * 977), g = Float32Array.from({ length: freq * freq }, r);
    total += amp;
    for (let y = 0; y < size; y++) {
      const fy = y / size * freq, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
      const a = (y0 % freq) * freq, b = ((y0 + 1) % freq) * freq;
      for (let x = 0; x < size; x++) {
        const fx = x / size * freq, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
        const i = x0 % freq, j = (x0 + 1) % freq;
        const top = g[a + i] + (g[a + j] - g[a + i]) * sx, bot = g[b + i] + (g[b + j] - g[b + i]) * sx;
        out[y * size + x] += (top + (bot - top) * sy) * amp;
      }
    }
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

function toTexture(data, size, srgb) {
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

// fn(x, y, i) gives [r, g, b, height, roughness]; the bumps come from the height
function surface(size, bump, fn) {
  const c = new Uint8Array(size * size * 4), n = new Uint8Array(size * size * 4), r = new Uint8Array(size * size * 4);
  const h = new Float32Array(size * size);
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    const s = fn(x, y, i);
    c[i * 4] = clamp(s[0], 0, 1) * 255; c[i * 4 + 1] = clamp(s[1], 0, 1) * 255; c[i * 4 + 2] = clamp(s[2], 0, 1) * 255; c[i * 4 + 3] = 255;
    h[i] = s[3];
    r[i * 4 + 1] = clamp(s[4], 0, 1) * 255; r[i * 4 + 3] = 255;
  }
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    const dx = (h[y * size + (x + 1) % size] - h[y * size + (x + size - 1) % size]) * bump;
    const dy = (h[((y + 1) % size) * size + x] - h[((y + size - 1) % size) * size + x]) * bump;
    const l = 1 / Math.hypot(dx, dy, 1);
    n[i * 4] = (-dx * l * 0.5 + 0.5) * 255; n[i * 4 + 1] = (-dy * l * 0.5 + 0.5) * 255; n[i * 4 + 2] = (l * 0.5 + 0.5) * 255; n[i * 4 + 3] = 255;
  }
  return { map: toTexture(c, size, true), normalMap: toTexture(n, size), roughnessMap: toTexture(r, size) };
}

function canvasTexture(w, h, draw, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ---------------------------------------------------------------- weather: dust, streaks, rust
export const NOISE_GLSL = /* glsl */`
  float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
    return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
               mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
  float fb3(vec3 p){ return n3(p)*.55 + n3(p*2.1+7.)*.28 + n3(p*4.3+3.)*.17; }`;
export const time = { value: 0 };

// Every still thing in Tamale carries red laterite dust: heavier near the ground and on ledges.
export function weather(mat, { dust = 0.6, streaks = 0, rust = 0, wind = 0, limbs = false } = {}) {
  mat.onBeforeCompile = s => {
    s.uniforms.uTime = time;
    s.vertexShader = `varying vec3 vWp; varying vec3 vWn; uniform float uTime; ${limbs ? 'attribute vec3 limb; attribute float phase;' : ''}\n` + s.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${limbs ? `{ // limb = (which side, joint height, swing amount)
          float a = sin(uTime * 7. + phase) * limb.x * limb.z * step(.001, abs(phase)), y = transformed.y - limb.y;
          float c = cos(a), sn = sin(a);
          transformed.yz = vec2(limb.y + y * c - transformed.z * sn, transformed.z * c + y * sn); }` : ''}
        ${wind ? `{ vec3 q = (modelMatrix * ${'instanceMatrix'} * vec4(transformed, 1.)).xyz;
          float g = sin(uTime * 1.1 + q.x * .12 + q.z * .1) * .6 + sin(uTime * 2.7 + q.x * .7 + q.y) * .25 + sin(uTime * 6.3 + q.z * 3. + q.y * 2.) * .12;
          transformed.xz += g * ${wind.toFixed(3)} * smoothstep(1.5, 7., transformed.y); }` : ''}
        vec4 wq = vec4(transformed, 1.); vec3 wm = objectNormal;
        #ifdef USE_INSTANCING
          wq = instanceMatrix * wq; wm = mat3(instanceMatrix) * wm;
        #endif
        vWp = (modelMatrix * wq).xyz; vWn = normalize(mat3(modelMatrix) * wm);`);
    s.fragmentShader = `varying vec3 vWp; varying vec3 vWn;\n${NOISE_GLSL}\n` + s.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        { float n = fb3(vWp * 1.3), m = fb3(vWp * .23 + 11.); vec3 vN = gl_FrontFacing ? vWn : -vWn;
          vec3 late = vec3(.33, .19, .115);
          ${rust ? `float ru = smoothstep(.42, .72, fb3(vec3(vWp.x * .55, 0., vWp.z * .55) + 5.) * .75 + n3(vWp * 6.) * .3) * ${rust.toFixed(2)};
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.30, .12, .05) * (.6 + n * .9), ru);
          diffuseColor.rgb *= .78 + m * .45;` : ''}
          ${streaks ? `float st = n3(vec3(vWp.x * 4.2, vWp.y * .28, vWp.z * 4.2)) * n3(vec3(vWp.x * 1.1, vWp.y * .15, vWp.z * 1.1) + 3.);
          diffuseColor.rgb *= 1. - smoothstep(.22, .75, st) * ${streaks.toFixed(2)} * (1. - abs(vN.y));` : ''}
          float low = smoothstep(1.9, .0, vWp.y + (n - .5) * 1.7) * (1. - .6 * abs(vN.y));
          float ledge = smoothstep(.75, 1., vN.y) * smoothstep(.35, .7, m) * .45;
          diffuseColor.rgb = mix(diffuseColor.rgb, late * (.7 + n * .6), clamp(low * .8 + ledge, 0., 1.) * ${dust.toFixed(2)}); }`);
  };
  mat.customProgramCacheKey = () => ['w', dust, streaks, rust, wind, limbs].join();
  return mat;
}

// ---------------------------------------------------------------- the materials
export function makeMaterials() {
  const std = (o, w) => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, ...o }); return w ? weather(m, w) : m; };
  const S = 512, a = noiseField(S, 4, 6, 1), b = noiseField(S, 32, 4, 2), f = noiseField(S, 128, 2, 3), w = noiseField(S, 8, 5, 4);

  const plaster = surface(S, 5, (x, y, i) => {
    const v = 0.88 + (a[i] - 0.5) * 0.22 + (f[i] - 0.5) * 0.05;
    return [v, v * 0.995, v * 0.98, b[i] * 0.35 + f[i] * 0.12, 0.86 + a[i] * 0.1];
  });
  // 12 ridges across a sheet 0.92 m wide and 3 m long
  const zinc = surface(S, 7, (x, y, i) => {
    const ridge = Math.cos(x / S * 24 * Math.PI), sheetX = x < 5 ? 0.62 : 1, lap = y < 6 ? 0.55 : 1;
    const stain = 0.8 + (a[i] - 0.5) * 0.45 + (noiseLine(w, x, S) - 0.5) * 0.14, nail = (y % 128 < 3 && x % 85 < 3) ? 0.5 : 1;
    const v = stain * sheetX * lap * nail * (0.88 + ridge * 0.12);
    return [v, v, v, ridge * 0.42 + (y < 6 ? 0.4 : 0) + f[i] * 0.05, 0.52 + a[i] * 0.4];
  });
  const concrete = surface(S, 5, (x, y, i) => {
    const seam = y % 256 < 3 || x % 512 < 3 ? 0.8 : 1, hole = f[i] > 0.93 ? 0.8 : 1;
    const v = (0.86 + (a[i] - 0.5) * 0.4 + (b[i] - 0.5) * 0.08) * seam * hole;
    return [v, v * 0.985, v * 0.95, b[i] * 0.3 + (seam < 1 ? -0.3 : 0) + (hole < 1 ? -0.4 : 0), 0.85];
  });
  const cloth = surface(256, 2, (x, y) => { const v = 0.9 + ((x ^ y) & 1) * 0.08; return [v, v, v, ((x & 2) ^ (y & 2)) * 0.3, 0.9]; });
  for (const t of Object.values(cloth)) t.repeat.set(5, 5);
  const wood = surface(256, 4, (x, y) => {
    const v = 0.75 + (w[((y * 2) % S) * S + (x >> 3)] - 0.5) * 0.9, gap = y % 64 < 2 ? 0.72 : 1;
    return [v * gap, v * gap * 0.95, v * gap * 0.9, gap + v * 0.3, 0.85];
  });
  const roofDeck = canvasTexture(2048, 2048, (g, W) => {
    // the mosque roof as the drone sees it: patched pinkish-cream sheets, flaking and dark in the gaps
    const r = rng(9);
    g.fillStyle = '#b9a698'; g.fillRect(0, 0, W, W);
    const tones = ['#e6d8cc', '#dccbbd', '#efe5db', '#d9bfb0', '#cfb7a6', '#e3cfc5', '#c9b8aa', '#f1ebe4', '#d8c0a2'];
    for (let i = 0; i < 9500; i++) {
      const dark = r() < 0.055;
      g.fillStyle = dark ? r.pick(['#4b4650', '#6b6169', '#5a4a44']) : r.pick(tones);
      g.globalAlpha = dark ? 0.75 : 0.8;
      const s = dark ? r.range(4, 14) : r.range(8, 34), x = r() * W, y = r() * W, t = r() * 6.3;
      for (const [ox, oy] of [[0, 0], [x < 40 ? W : -W, 0], [0, y < 40 ? W : -W]]) {
        g.save(); g.translate(x + ox, y + oy); g.rotate(t); g.beginPath();
        for (let k = 0; k < 5; k++) { const q = k / 5 * 6.283, d = s * (0.5 + ((k * 37 + i) % 10) / 14); g.lineTo(Math.cos(q) * d, Math.sin(q) * d * 0.7); }
        g.fill(); g.restore();
      }
    }
    g.globalAlpha = 1;
  });
  roofDeck.wrapS = roofDeck.wrapT = THREE.RepeatWrapping;

  const m = {
    plaster: std({ ...plaster, normalScale: new THREE.Vector2(0.5, 0.5) }, { dust: 0.75, streaks: 0.5 }),
    mosque: std({ ...plaster, normalScale: new THREE.Vector2(0.3, 0.3) }, { dust: 0.42, streaks: 0.12 }),
    dome: std({ roughness: 0.55 }, { dust: 0.0, streaks: 0.18 }),
    deck: std({ map: roofDeck, roughness: 0.95 }, { dust: 0.12 }),
    zinc: std({ ...zinc, metalness: 0.35, side: THREE.DoubleSide }, { dust: 0.45, rust: 0.6 }),
    newzinc: std({ ...zinc, metalness: 0.3, side: THREE.DoubleSide }, { dust: 0.22, rust: 0.1 }),
    tile: std({ ...zinc, metalness: 0.0, side: THREE.DoubleSide }, { dust: 0.35, rust: 0.12 }),
    concrete: std({ ...concrete }, { dust: 0.6, streaks: 0.75 }),
    metal: std({ roughness: 0.5, metalness: 0.25 }, { dust: 0.6, streaks: 0.35 }),
    glass: std({ roughness: 0.08, metalness: 0.0, envMapIntensity: 1.25 }),
    wood: std({ ...wood }, { dust: 0.5 }),
    cloth: std({ ...cloth, side: THREE.DoubleSide }, { dust: 0.35 }),
    paint: std({ roughness: 0.28, metalness: 0.1, envMapIntensity: 1.1 }),
    matte: std({ roughness: 0.82 }),
    chrome: std({ roughness: 0.22, metalness: 0.95 }),
    skin: std({ roughness: 0.8 }, { dust: 0.0, limbs: true }),
    white: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }),
  };
  m.canvasTexture = canvasTexture;
  m.fields = { S, a, b, f, w };
  return m;
}
const noiseLine = (field, x, S) => field[(37 * S) + x];

export function groundTextures() {
  const S = 1024, a = noiseField(S, 6, 7, 21), g = noiseField(S, 170, 2, 22), c = noiseField(S, 512, 1, 23), p = noiseField(S, 40, 3, 24);
  const asphalt = surface(S, 6, (x, y, i) => {
    const stone = c[i] > 0.8 ? 0.13 : c[i] < 0.12 ? -0.09 : 0, crack = Math.abs(a[i] - 0.5) < 0.0035 && p[i] > 0.45 ? 0.45 : 1;
    const v = (0.40 + (a[i] - 0.5) * 0.16 + stone + (g[i] - 0.5) * 0.08) * crack;
    return [v * 1.03, v, v * 0.96, c[i] * 0.22 + g[i] * 0.15 + (crack < 1 ? -0.4 : 0), 0.84 + a[i] * 0.1];
  });
  const dirt = surface(S, 7, (x, y, i) => {
    const pebble = smooth(0.66, 0.8, g[i]) * smooth(0.45, 0.6, p[i]);
    const v = 0.72 + (a[i] - 0.5) * 0.4 + (c[i] - 0.5) * 0.13 + (p[i] - 0.5) * 0.16;
    return [v * (1 - pebble * 0.12), v * (0.75 + pebble * 0.12), v * (0.59 + pebble * 0.18), p[i] * 0.5 + g[i] * 0.22 + pebble * 0.5, 0.95];
  });
  return { asphalt, dirt };
}

// ---------------------------------------------------------------- writer
const V = () => new THREE.Vector3();
const e1 = V(), e2 = V(), nn = V(), tmp = V(), nm = new THREE.Matrix3();
export class Writer {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.m = null; this.extra = null; }
  vert(x, y, z, nx, ny, nz, u, v, c) {
    if (this.m) {
      tmp.set(x, y, z).applyMatrix4(this.m); this.p.push(tmp.x, tmp.y, tmp.z);
      tmp.set(nx, ny, nz).applyMatrix3(nm).normalize(); this.n.push(tmp.x, tmp.y, tmp.z);
    } else { this.p.push(x, y, z); this.n.push(nx, ny, nz); }
    this.u.push(u, v); this.c.push(c.r, c.g, c.b);
    if (this.extra) this.x.push(...this.extra);
  }
  // corners go anticlockwise as seen from outside; uv is in metres unless scaled
  quad(a, b, c, d, color, us = 1, vs = us, u0 = 0, v0 = 0) {
    e1.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); e2.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    const w = e1.length() * us, h = e2.length() * vs;
    nn.crossVectors(e1, e2).normalize();
    const { x, y, z } = nn;
    const A = [a, u0, v0], B = [b, u0 + w, v0], C = [c, u0 + w, v0 + h], D = [d, u0, v0 + h];
    for (const [q, u, v] of [A, B, C, A, C, D]) this.vert(q[0], q[1], q[2], x, y, z, u, v, color);
  }
  tri(a, b, c, color, us = 1) {
    e1.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); e2.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    nn.crossVectors(e1, e2).normalize();
    const { x, y, z } = nn, w = e1.length();
    this.vert(...a, x, y, z, 0, 0, color); this.vert(...b, x, y, z, w * us, 0, color); this.vert(...c, x, y, z, w * us / 2, e2.length() * us, color);
  }
  box(x0, y0, z0, x1, y1, z1, color, us = 0.5, skipBottom = false) {
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], color, us);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], color, us);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], color, us);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], color, us);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], color, us);
    if (!skipBottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], color, us);
  }
  // a box whose back and underside nobody will see
  slab(x0, y0, z0, x1, y1, z1, color, us = 0.5) {
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], color, us);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], color, us);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], color, us);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], color, us);
  }
  // box given by centre and size, with an optional turn
  block(x, y, z, sx, sy, sz, color, ry = 0, rx = 0, rz = 0, us = 0.5) {
    const keep = this.m, k = new THREE.Matrix4().compose(V().set(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V().set(1, 1, 1));
    this.at(keep ? keep.clone().multiply(k) : k);
    this.box(-sx / 2, -sy / 2, -sz / 2, sx / 2, sy / 2, sz / 2, color, us);
    this.at(keep);
  }
  at(m) { this.m = m; if (m) nm.getNormalMatrix(m); return this; }
  geo(g, color, matrix, us = 1) {
    const keep = this.m, h = g.index ? g.toNonIndexed() : g;
    if (matrix) this.at(keep ? keep.clone().multiply(matrix) : matrix);
    const p = h.attributes.position, n = h.attributes.normal, u = h.attributes.uv;
    for (let i = 0; i < p.count; i++)
      this.vert(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), u ? u.getX(i) * us : 0, u ? u.getY(i) * us : 0, color);
    this.at(keep);
  }
  // round bar between two points
  rod(a, b, r0, r1, color, sides = 7) {
    const A = V().set(...a), B = V().set(...b), d = B.clone().sub(A), l = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(V().set(0, 1, 0), d.normalize());
    this.geo(new THREE.CylinderGeometry(r1, r0, l, sides), color, new THREE.Matrix4().compose(A.lerp(B, 0.5), q, V().set(1, 1, 1)), 1);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    // small number types: the wider area has millions of corners
    const n = new Int16Array(this.n.length), c = new Uint16Array(this.c.length);
    for (let i = 0; i < n.length; i++) { n[i] = Math.round(clamp(this.n[i], -1, 1) * 32767); c[i] = Math.round(clamp(this.c[i], 0, 1) * 65535); }
    g.setAttribute('normal', new THREE.BufferAttribute(n, 3, true));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.BufferAttribute(c, 3, true));
    if (this.x) g.setAttribute('limb', new THREE.Float32BufferAttribute(this.x, 3));
    this.p = this.n = this.u = this.c = null;
    return g;
  }
}
// one writer per material name
export class Bag {
  constructor() { this.w = {}; this.m = null; }
  get(name) { const w = this.w[name] ??= new Writer(); if (w.m !== this.m) w.at(this.m); return w; }
  at(m) { this.m = m; for (const w of Object.values(this.w)) w.at(m); return this; }
  build(mats, { cast = true, receive = true } = {}) {
    const group = new THREE.Group();
    for (const [name, w] of Object.entries(this.w)) {
      if (!w.p.length) continue;
      const geo = w.geometry(); geo.computeBoundingSphere();
      for (const a of Object.values(geo.attributes)) a.onUpload(function () { this.array = null; }); // the graphics card has its own copy
      const mesh = new THREE.Mesh(geo, mats[name]);
      mesh.castShadow = cast && name !== 'glass';
      mesh.receiveShadow = receive;
      mesh.name = name;
      group.add(mesh);
    }
    return group;
  }
  parts() { return Object.entries(this.w).filter(([, w]) => w.p.length).map(([name, w]) => [name, w.geometry()]); }
}
export const place = (x, y, z, ry = 0, s = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(s, s, s));
