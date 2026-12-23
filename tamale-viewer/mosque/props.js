// Everything loose on the street: trees, vehicles, riders, people, stalls, poles and wires. All made in code.
import * as THREE from 'three';
import { toCreasedNormals } from './lib/jsm/utils/BufferGeometryUtils.js';
import { AREA, LIFE, inArea, Bag, col, rng, place, weather, lerp } from './kit.js';
import { mosquePoint, MOSQUE } from './mosque.js';
import { smoothPath, lampPost, nearestOn } from './streets.js';

const TAU = Math.PI * 2;
const blank = new THREE.Matrix4().makeScale(0, 0, 0);

// many copies of one model, each moved on its own
class Fleet {
  constructor(bag, mats, count, cast = true) {
    this.count = count;
    this.meshes = bag.parts().map(([name, g]) => {
      const m = new THREE.InstancedMesh(g, mats[name], count);
      m.castShadow = cast && name !== 'glass'; m.receiveShadow = true; m.frustumCulled = false;
      for (let i = 0; i < count; i++) m.setMatrixAt(i, blank);
      return m;
    });
    this.next = 0;
  }
  set(i, m) { for (const q of this.meshes) q.setMatrixAt(i, m); }
  add(m) { if (this.next < this.count) this.set(this.next, m); return this.next++; }
  done() { for (const q of this.meshes) q.instanceMatrix.needsUpdate = true; }
}

// ---------------------------------------------------------------- vehicles (front is +z)
const wheelAt = (bag, x, y, z, R, w, hub = '#b9bdbf') => {
  const t = new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(x, y, z);
  bag.get('matte').geo(new THREE.CylinderGeometry(R, R, w, 20), col('#171615'), t);
  bag.get('matte').geo(new THREE.TorusGeometry(R - 0.045, 0.05, 6, 20).rotateX(Math.PI / 2), col('#201e1c'), t.clone().multiply(new THREE.Matrix4().makeTranslation(0, w / 2, 0)));
  bag.get('chrome').geo(new THREE.CylinderGeometry(R * 0.62, R * 0.62, w + 0.03, 14), col(hub), t);
  for (let i = 0; i < 5; i++) bag.get('matte').block(x, y + Math.cos(i * TAU / 5) * R * 0.38, z + Math.sin(i * TAU / 5) * R * 0.38, w + 0.045, R * 0.2, R * 0.13, col('#3a3b3c'), 0, i * TAU / 5);
};
// round the corners of an outline
function fillet(pts, r) {
  return pts.flatMap((p, i) => {
    const a = pts[(i + pts.length - 1) % pts.length], b = pts[(i + 1) % pts.length], la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    if (la < 0.12 || lb < 0.12) return [p];
    const q = Math.min(r, la * 0.45, lb * 0.45), A = [lerp(p[0], a[0], q / la), lerp(p[1], a[1], q / la)], B = [lerp(p[0], b[0], q / lb), lerp(p[1], b[1], q / lb)];
    return [0, 0.25, 0.5, 0.75, 1].map(t => [0, 1].map(k => (1 - t) ** 2 * A[k] + 2 * t * (1 - t) * p[k] + t * t * B[k]));
  });
}
function profile(bag, mat, pts, width, color, bevel = 0.06, bend = null) { // side outline [z, y] pushed out to a width, with soft edges
  const fine = [];
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.3)); for (let k = 0; k < n; k++) fine.push([lerp(p[0], q[0], k / n), lerp(p[1], q[1], k / n)]); });
  const s = new THREE.Shape(fine.map(p => new THREE.Vector2(p[0], p[1])));
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 10 }).translate(0, 0, -width / 2 + bevel).rotateY(-Math.PI / 2);
  if (bend) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * bend(p.getY(i), p.getZ(i))); }
  bag.get(mat).geo(toCreasedNormals(g, 0.75), color);
}
// arch cut-outs for the wheels along the bottom of a body outline
function bottom(z0, z1, y, wheels, R) {
  const out = [[z0, y]];
  for (const w of wheels) for (let i = 0; i <= 10; i++) { const a = Math.PI - i / 10 * Math.PI; out.push([w + Math.cos(a) * R, y + Math.max(0, Math.sin(a) * R * 1.05 + (0.34 - y) * Math.sin(a))]); }
  out.push([z1, y]);
  return out;
}
export function carBag({ L = 4.3, W = 1.72, kind = 'hatch', color = '#c9ccce', plate = '#f2c81e', wheels = true, roofRack = false }) {
  const bag = new Bag(), c = col(color), h = L / 2, R = kind === 'suv' ? 0.37 : kind === 'van' ? 0.35 : 0.32, fz = h - 0.82, rz = -h + (kind === 'van' ? 1.0 : 0.78);
  const Y = { hatch: [0.92, 1.46], sedan: [0.9, 1.42], suv: [1.08, 1.72], van: [1.12, 2.15] }[kind];
  // cabin as [rear foot, rear top, front top, front foot] along the length
  const C = { hatch: [-h + 0.12, -h + 0.5, 0.35, 1.05], sedan: [-h + 0.75, -h + 1.4, 0.3, 1.0], suv: [-h + 0.1, -h + 0.38, 0.45, 1.1], van: [-h + 0.05, -h + 0.14, 1.05, 1.62] }[kind];
  const nose = kind === 'van' ? 0.95 : Y[0] - 0.14;
  const taper = z => 1 - 0.13 * THREE.MathUtils.smoothstep(Math.abs(z) / h, 0.5, 1.02);
  profile(bag, 'paint', [...bottom(-h, h - 0.04, 0.24, [rz, fz], R + 0.07), ...fillet([[h - 0.04, 0.24], [h + 0.02, 0.5], [h - 0.05, nose - 0.02], [C[3], Y[0]], [C[0], Y[0]], [-h + 0.02, Y[0] - 0.02], [-h - 0.02, 0.5], [-h, 0.24]], 0.14).slice(1, -1)], W, c, 0.09, (y, z) => taper(z) * (1 - 0.05 * THREE.MathUtils.smoothstep(y, 0.6, Y[0])));
  // cabin: painted shell with glass panes laid into each side
  const wl = W / 2 - 0.07, wt = W / 2 - (kind === 'van' ? 0.12 : 0.24), p = bag.get('paint'), g = bag.get('glass'), y0 = Y[0] - 0.02, y1 = Y[1];
  const q = [[C[0], y0, wl], [C[1], y1, wt], [C[2], y1, wt], [C[3], y0, wl]];
  const S = s => q.map(([z, y, x]) => [x * s, y, z]);
  const [r0, r1, f1, f0] = S(1), [R0, R1, F1, F0] = S(-1);
  profile(bag, 'paint', fillet([[C[0], y0 - 0.1], [C[3], y0 - 0.1], [C[3], y0], [C[2], y1], [C[1], y1], [C[0], y0]], 0.2), wl * 2, c, 0.07, (y, z) => taper(z) * lerp(1, wt / wl, THREE.MathUtils.clamp((y - y0) / (y1 - y0), 0, 1)));
  const mixp = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
  const pane = (bl, br, tr, tl, u0, u1, v0, v1, out) => {
    const at = (u, v) => mixp(mixp(bl, br, u), mixp(tl, tr, u), v).map((k, i) => k + out[i]);
    g.quad(at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1), col('#10161a'));
  };
  const sides = kind === 'van' ? [[0.04, 0.3], [0.33, 0.62], [0.65, 0.95]].reverse() : kind === 'suv' ? [[0.05, 0.42], [0.46, 0.76], [0.8, 0.95]] : [[0.06, 0.47], [0.51, 0.93]];
  for (const [a, b] of sides) { pane(f0, r0, r1, f1, a, b, 0.12, 0.84, [0.03, 0, 0]); pane(R0, F0, F1, R1, 1 - b, 1 - a, 0.12, 0.84, [-0.03, 0, 0]); }
  pane(F0, f0, f1, F1, 0.07, 0.93, 0.1, 0.86, [0, 0.045, 0.07]); pane(r0, R0, R1, r1, 0.09, 0.91, 0.16, 0.84, [0, 0.03, -0.078]);
  const m = bag.get('matte'), k = col('#1d1e20'), lens = bag.get('chrome');
  m.box(-W / 2 + 0.06, 0.22, h - 0.06, W / 2 - 0.06, 0.4, h + 0.14, k); m.box(-W / 2 + 0.06, 0.24, -h - 0.15, W / 2 - 0.06, 0.42, -h + 0.05, k);
  m.box(-0.42, nose - 0.24, h - 0.09, 0.42, nose - 0.1, h + 0.08, k);
  for (const s of [-1, 1]) {
    lens.box(s * (W / 2 - 0.3) - 0.17, nose - 0.26, h - 0.12, s * (W / 2 - 0.3) + 0.17, nose - 0.08, h + 0.075, col('#e8ecee'));
    lens.box(s * (W / 2 - 0.23) - 0.11, Y[0] - 0.32, -h - 0.1, s * (W / 2 - 0.23) + 0.11, Y[0] - 0.1, -h + 0.1, col('#c42018'));
    m.box(s * (W / 2 + 0.08) - 0.08, Y[0] + 0.02, C[3] - 0.35, s * (W / 2 + 0.08) + 0.08, Y[0] + 0.15, C[3] - 0.24, k);
    for (const z of [lerp(C[0], C[3], 0.5), C[3] - 0.12]) m.box(s * (W / 2 + 0.001) - 0.006, 0.36, z - 0.006, s * (W / 2 + 0.001) + 0.006, Y[0] - 0.04, z + 0.006, col('#0d0d0d'));
    for (const z of [lerp(C[0], C[3], 0.42), lerp(C[0], C[3], 0.86)]) lens.box(s * (W / 2 + 0.012) - 0.012, Y[0] - 0.17, z - 0.08, s * (W / 2 + 0.012) + 0.012, Y[0] - 0.13, z + 0.08, col('#8f9496'));
  }
  m.box(-0.25, 0.42, h, 0.25, 0.53, h + 0.12, col(plate)); m.box(-0.25, 0.52, -h - 0.115, 0.25, 0.64, -h, col(plate));
  m.box(-W / 2 + 0.2, 0.18, -h + 0.3, W / 2 - 0.2, 0.42, h - 0.3, col('#0c0c0c'));
  if (roofRack) for (let i = 0; i < 4; i++) m.box(-wt, y1 + 0.1, C[1] + 0.2 + i * 0.5, wt, y1 + 0.14, C[1] + 0.25 + i * 0.5, k);
  if (wheels) for (const x of [-1, 1]) for (const z of [rz, fz]) wheelAt(bag, x * (W / 2 - 0.12), R, z, R, 0.2);
  // ends narrower than the middle, like pressed steel
  for (const [n, w] of Object.entries(bag.w)) if (n !== 'paint') for (let i = 0; i < w.p.length; i += 3) if (Math.abs(w.p[i]) < W / 2 - 0.02 || w.p[i + 1] > 0.75) w.p[i] *= taper(w.p[i + 2]);
  bag.info = { R, fz, rz, W };
  return bag;
}
function truckBag(cab, boxC, kind) {
  const bag = new Bag(), c = col(cab), k = col('#1b1b1c'), p = bag.get('paint'), g = bag.get('glass'), m = bag.get('matte');
  const L = kind === 'cargo' ? 8 : 5.4, h = L / 2, W = kind === 'cargo' ? 2.3 : 1.8, R = kind === 'cargo' ? 0.48 : 0.36, top = kind === 'cargo' ? 2.5 : 1.95, cabL = kind === 'cargo' ? 1.9 : 1.55;
  profile(bag, 'paint', [[h - cabL, 0.55], [h, 0.45], [h + 0.02, 1.1], [h - 0.28, top - 0.1], [h - 0.42, top], [h - cabL, top]], W, c, 0.08);
  { const at = y => h + 0.02 - 0.3 * (y - 1.1) / (top - 1.2) + 0.1, y0 = 1.22, y1 = top - 0.2; g.quad([-W / 2 + 0.14, y0, at(y0)], [W / 2 - 0.14, y0, at(y0)], [W / 2 - 0.18, y1, at(y1)], [-W / 2 + 0.18, y1, at(y1)], col('#10161a')); }
  for (const s of [-1, 1]) {
    const x = s * (W / 2 + 0.008), a = [x, 1.15, h - 0.22], b = [x, 1.15, h - cabL + 0.25], C = [x, top - 0.2, h - cabL + 0.25], d = [x, top - 0.2, h - 0.48];
    s > 0 ? g.quad(a, b, C, d, col('#10161a')) : g.quad(b, a, d, C, col('#10161a'));
    bag.get('chrome').box(s * (W / 2 - 0.3) - 0.15, 0.66, h, s * (W / 2 - 0.3) + 0.15, 0.88, h + 0.105, col('#e8ecee'));
    m.box(s * (W / 2 + 0.16) - 0.09, 1.2, h - 0.2, s * (W / 2 + 0.16) + 0.09, 1.6, h - 0.15, k);
  }
  m.box(-W / 2, 0.36, h - 0.05, W / 2, 0.6, h + 0.16, k); m.box(-0.45, 0.45, -h, 0.45, 0.75, h - cabL, k);
  m.box(-0.26, 0.42, h + 0.16, 0.26, 0.54, h + 0.18, col('#f2c81e'));
  const z0 = -h, z1 = h - cabL - 0.12, b = col(boxC);
  if (kind === 'box') { p.box(-W / 2 - 0.05, 0.85, z0, W / 2 + 0.05, 2.75, z1, b); const t = col('#2d64a8'); for (const s of [-1, 1]) p.box(s * (W / 2 + 0.06) - 0.01, 1.2, z0 + 0.3, s * (W / 2 + 0.06) + 0.01, 1.9, z1 - 0.3, t); m.box(-0.01, 0.9, z0 - 0.02, 0.01, 2.7, z0, k); }
  else { // slatted timber body, like the blue truck in the video
    const w = bag.get('wood'); w.box(-W / 2 - 0.1, 0.95, z0, W / 2 + 0.1, 1.12, z1, col('#6b5136'));
    for (const s of [-1, 1]) { for (let i = 0; i < 5; i++) w.box(s * (W / 2 + 0.05) - 0.04, 1.22 + i * 0.32, z0, s * (W / 2 + 0.05) + 0.04, 1.42 + i * 0.32, z1, i % 2 ? col('#d9dad2') : b); for (let z = z0 + 0.05; z < z1; z += 0.75) p.box(s * (W / 2 + 0.12) - 0.03, 0.95, z, s * (W / 2 + 0.12) + 0.03, 2.9, z + 0.09, b); }
    for (let i = 0; i < 5; i++) w.box(-W / 2, 1.22 + i * 0.32, z0 - 0.04, W / 2, 1.42 + i * 0.32, z0 + 0.03, b);
  }
  for (const s of [-1, 1]) { wheelAt(bag, s * (W / 2 - 0.16), R, h - 0.85, R, 0.26); wheelAt(bag, s * (W / 2 - 0.2), R, -h + 1.1, R, 0.42); }
  return bag;
}
function trikeBag(color, cargo) { // the yellow three-wheel taxi, and the cargo "motor king"
  const bag = new Bag(), c = col(color), k = col('#17171a'), p = bag.get('paint'), m = bag.get('matte');
  wheelAt(bag, 0, 0.25, 1.0, 0.25, 0.12); wheelAt(bag, -0.58, 0.25, -0.75, 0.25, 0.14); wheelAt(bag, 0.58, 0.25, -0.75, 0.25, 0.14);
  if (!cargo) {
    profile(bag, 'paint', [[-1.25, 0.3], [0.35, 0.3], [0.62, 0.35], [1.12, 0.62], [1.05, 1.0], [0.92, 1.08], [0.88, 0.55], [0.3, 0.42], [0.25, 0.5], [-0.35, 0.5], [-0.4, 0.95], [-1.2, 0.98]], 1.26, c, 0.05);
    profile(bag, 'cloth', [[-1.25, 0.98], [-1.2, 1.5], [-1.05, 1.68], [0.6, 1.72], [0.78, 1.66], [0.6, 1.62], [-0.98, 1.58], [-1.1, 1.46], [-1.12, 0.98]], 1.28, k, 0.03);
    for (const s of [-1, 1]) { p.box(s * 0.6 - 0.025, 0.95, 0.86, s * 0.6 + 0.025, 1.64, 0.93, c); m.rod([s * 0.61, 0.5, -0.35], [s * 0.61, 1.62, -0.3], 0.022, 0.022, k, 6); m.rod([s * 0.61, 0.95, -0.4], [s * 0.61, 0.95, 0.3], 0.018, 0.018, k, 6); m.box(s * 0.62 - 0.02, 1.0, -1.2, s * 0.62 + 0.02, 1.6, -0.5, k); }
    bag.get('glass').quad([-0.57, 1.05, 1.0], [0.57, 1.05, 1.0], [0.55, 1.62, 0.8], [-0.55, 1.62, 0.8], col('#20292c'));
    m.box(-0.55, 0.55, -1.05, 0.55, 0.72, -0.45, col('#3a2a22')); m.box(-0.55, 0.72, -1.12, 0.55, 1.2, -1.0, col('#3a2a22')); m.box(-0.25, 0.55, 0.0, 0.25, 0.7, 0.35, col('#2a2422'));
  } else {
    p.box(-0.68, 0.55, -1.75, 0.68, 0.62, 0.1, c); for (const s of [-1, 1]) p.box(s * 0.68 - 0.02, 0.6, -1.75, s * 0.68 + 0.02, 0.95, 0.1, c); p.box(-0.68, 0.6, 0.08, 0.68, 1.0, 0.12, c); p.box(-0.68, 0.6, -1.77, 0.68, 0.95, -1.73, c);
    m.box(-0.18, 0.45, 0.15, 0.18, 0.72, 0.7, k); m.rod([0, 0.3, 1.0], [0, 1.05, 0.72], 0.04, 0.03, k); p.box(-0.14, 0.6, 0.55, 0.14, 0.82, 0.85, c);
    m.rod([-0.36, 1.08, 0.62], [0.36, 1.08, 0.62], 0.018, 0.018, k); m.box(-0.12, 0.3, 0.2, 0.12, 0.5, 0.7, col('#55585a'));
    for (let i = 0; i < 9; i++) bag.get('cloth').block((i % 3 - 1) * 0.42, 0.78 + Math.floor(i / 6) * 0.26, -0.3 - Math.floor((i % 6) / 3) * 0.75, 0.4, 0.3, 0.66, col(['#d9d2bf', '#c8b48a', '#e2dccb'][i % 3]), 0.05 * (i % 4));
  }
  for (const s of [-1, 1]) p.box(s * 0.5 - 0.07, 0.62, cargo ? -1.8 : -1.33, s * 0.5 + 0.07, 0.72, cargo ? -1.76 : -1.28, col('#a51a14'));
  m.box(-0.16, 0.42, cargo ? -1.8 : -1.33, 0.16, 0.53, cargo ? -1.76 : -1.28, col('#e9e6da'));
  bag.get('chrome').geo(new THREE.CylinderGeometry(0.09, 0.07, 0.09, 12).rotateX(Math.PI / 2), col('#f0f3f3'), place(0, cargo ? 0.92 : 0.82, cargo ? 0.92 : 1.15));
  return bag;
}

// ---------------------------------------------------------------- people
// limb = [side, joint height, swing]: lets the walk happen on the graphics card
function person(w, o, pose) {
  const { skin, top, bottom: legs, robe, hat, scarf, s = 1 } = o, sit = pose === 'sit' || pose === 'ride';
  const keep = w.m; w.at((keep ?? new THREE.Matrix4()).clone().multiply(place(0, 0, 0, 0, s)));
  const ball = (x, y, z, a, b, c, q, k = 12) => w.geo(new THREE.SphereGeometry(1, k, k - 3), q, new THREE.Matrix4().makeScale(a, b, c).setPosition(x, y, z));
  const limb = (...v) => { w.extra = v; };
  const hip = sit ? (pose === 'ride' ? 0.88 : 0.5) : 0.92, lean = pose === 'ride' ? 0.12 : 0;
  limb(0, 0, 0);
  for (const q of [-1, 1]) {
    limb(q, hip, robe ? 0.28 : 0.5);
    const x = q * 0.09;
    if (!sit) { w.rod([x, 0.08, 0], [x, 0.5, 0.01], 0.055, 0.07, robe ? skin : legs, 8); w.rod([x, 0.48, 0.01], [x, hip, 0], 0.075, 0.095, legs, 8); w.block(x, 0.045, 0.05, 0.085, 0.07, 0.25, col('#2a1f1a')); }
    else { limb(0, 0, 0); const kx = q * (pose === 'ride' ? 0.2 : 0.12), kz = pose === 'ride' ? 0.36 : 0.42, ky = hip - 0.04, fy = pose === 'ride' ? 0.34 : 0.08; w.rod([x, hip, 0], [kx, ky, kz], 0.095, 0.075, legs, 8); w.rod([kx, ky, kz], [kx, fy, kz - 0.1], 0.075, 0.055, legs, 8); w.block(kx, fy - 0.02, kz - 0.04, 0.09, 0.07, 0.25, col('#2a1f1a')); }
  }
  limb(0, 0, 0);
  const sh = hip + 0.5;
  if (robe && !sit) w.geo(new THREE.CylinderGeometry(0.17, robe === 'long' ? 0.3 : 0.31, robe === 'long' ? sh - 0.12 : sh - 0.5, 16, 3, false), top, new THREE.Matrix4().makeScale(1, 1, 0.8).setPosition(0, robe === 'long' ? (sh + 0.12) / 2 : (sh + 0.5) / 2, 0));
  if (robe && sit) w.geo(new THREE.CylinderGeometry(0.2, 0.3, 0.3, 14), top, new THREE.Matrix4().makeScale(1, 1, 1.1).setPosition(0, hip + 0.02, 0.1));
  ball(0, hip + 0.27, lean * 0.5, 0.175, 0.33, 0.125, top); ball(0, sh - 0.03, lean, 0.215, 0.1, 0.12, top);
  for (const q of [-1, 1]) { // arms
    limb(pose === 'walk' || pose === 'stand' ? -q : 0, sh - 0.03, 0.4);
    const el = pose === 'ride' ? [q * 0.32, sh - 0.27, 0.24] : sit ? [q * 0.27, sh - 0.27, 0.08] : [q * 0.26, sh - 0.29, 0], hand = pose === 'ride' ? [q * 0.33, 1.12, 0.52] : sit ? [q * 0.14, hip + 0.1, 0.32] : [q * 0.25, sh - 0.56, 0.05];
    w.rod([q * 0.2, sh - 0.02, lean], el, 0.06, 0.05, top, 8); w.rod(el, hand, 0.045, 0.033, robe ? top : skin, 8); ball(...hand, 0.042, 0.055, 0.042, skin, 8);
  }
  limb(0, 0, 0);
  w.rod([0, sh + 0.02, lean], [0, sh + 0.13, lean + 0.01], 0.055, 0.05, skin, 8);
  const hy = sh + 0.24;
  ball(0, hy, lean + 0.015, 0.082, 0.118, 0.1, skin); ball(0, hy - 0.01, lean + 0.115, 0.014, 0.022, 0.018, skin, 6);
  if (scarf) { ball(0, hy + 0.015, lean - 0.012, 0.106, 0.133, 0.112, scarf); w.geo(new THREE.CylinderGeometry(0.09, 0.25, 0.32, 14), scarf, new THREE.Matrix4().makeScale(1, 1, 0.75).setPosition(0, sh + 0.02, lean)); ball(0, hy - 0.008, lean + 0.055, 0.066, 0.088, 0.068, skin); }
  else if (hat) w.geo(new THREE.CylinderGeometry(0.083, 0.09, 0.075, 14), hat, place(0, hy + 0.09, lean));
  else ball(0, hy + 0.03, lean - 0.01, 0.087, 0.1, 0.103, col('#0f0c0b'));
  if (o.load && !sit) { w.geo(new THREE.CylinderGeometry(0.29, 0.19, 0.15, 16), col(o.load), place(0, hy + 0.2, lean)); for (let i = 0; i < 6; i++) ball(Math.cos(i) * 0.14, hy + 0.3, lean + Math.sin(i) * 0.14, 0.085, 0.07, 0.085, col(['#b8862f', '#8f9a3a', '#a8432c'][i % 3]), 7); } // carried on the head
  w.at(keep);
}
const SKIN = ['#4a2c1c', '#3a2216', '#5a3724', '#432818'].map(col);
const LOOKS = [
  { top: '#e9e7df', robe: 'long', hat: '#f4f2ea', bottom: '#e9e7df' }, { top: '#3c5c8c', bottom: '#23262e' }, { top: '#7c2f6b', robe: 'long', scarf: '#8e3b7c', bottom: '#7c2f6b' },
  { top: '#c9a94f', robe: 'smock', hat: '#8b2d22', bottom: '#2f2a28' }, { top: '#b0372c', bottom: '#2f3b55' }, { top: '#1e6a64', robe: 'long', scarf: '#e6dcc3', bottom: '#1e6a64', load: '#c9c4b4' },
  { top: '#e8e4d8', bottom: '#4b4236' }, { top: '#2b2b30', robe: 'long', scarf: '#1f1f24', bottom: '#2b2b30' }, { top: '#8fb0cf', robe: 'long', hat: '#dfe6ea', bottom: '#8fb0cf' },
  { top: '#a8642f', robe: 'long', scarf: '#c98a3c', bottom: '#a8642f', load: '#9aa3a6' }, { top: '#4d6b3a', bottom: '#1f1f22' }, { top: '#e9e3d0', robe: 'smock', hat: '#20243a', bottom: '#5a4a3a' },
].map((o, i) => ({ ...o, top: col(o.top), bottom: col(o.bottom), hat: o.hat && col(o.hat), scarf: o.scarf && col(o.scarf), skin: SKIN[i % 4], s: 0.95 + (i * 37 % 10) / 100 }));

function personBag(i, pose) { const b = new Bag(), w = b.get('skin'); w.x = []; person(w, LOOKS[i], pose); return b; }

function bikeBag(color, riders) {
  const bag = new Bag(), c = col(color), k = col('#18181a'), m = bag.get('matte'), p = bag.get('paint'), h = bag.get('chrome');
  for (const z of [-0.62, 0.66]) {
    const t = new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(0, 0.3, z);
    m.geo(new THREE.TorusGeometry(0.255, 0.048, 8, 24), k, t);
    h.geo(new THREE.CylinderGeometry(0.05, 0.05, 0.14, 10).rotateX(Math.PI / 2), col('#a9adb0'), t);
    for (let i = 0; i < 5; i++) h.block(0, 0.3, z, 0.02, 0.44, 0.018, col('#a9adb0'), 0, i * Math.PI / 5);
    m.geo(new THREE.TorusGeometry(0.315, 0.02, 4, 14, 2.2).scale(1, 1, 3.4), z > 0 ? c : k, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(0, 0.3, z).multiply(new THREE.Matrix4().makeRotationZ(0.45)));
  }
  for (const s of [-1, 1]) { h.rod([s * 0.075, 0.3, 0.66], [s * 0.075, 0.92, 0.42], 0.022, 0.026, col('#b9bdbf'), 7); h.rod([s * 0.1, 0.3, -0.62], [s * 0.1, 0.68, -0.48], 0.028, 0.028, col('#8b8f92'), 7); m.rod([s * 0.03, 1.0, 0.4], [s * 0.36, 1.08, 0.28], 0.013, 0.013, k, 6); m.rod([s * 0.3, 1.08, 0.3], [s * 0.36, 1.2, 0.32], 0.006, 0.006, k, 5); m.block(s * 0.37, 1.22, 0.32, 0.085, 0.055, 0.015, k); }
  m.rod([0, 0.35, -0.1], [0, 0.72, 0.38], 0.03, 0.03, k); m.rod([0, 0.35, -0.1], [0, 0.3, -0.62], 0.028, 0.028, k); m.rod([0, 0.7, 0.35], [0, 0.72, -0.6], 0.025, 0.025, k);
  m.box(-0.12, 0.3, -0.12, 0.12, 0.56, 0.26, col('#4a4c4e')); h.geo(new THREE.CylinderGeometry(0.075, 0.075, 0.2, 10).rotateX(-0.4), col('#77797b'), place(0, 0.58, 0.2));
  p.geo(new THREE.SphereGeometry(1, 14, 10), c, new THREE.Matrix4().makeScale(0.135, 0.12, 0.27).setPosition(0, 0.8, 0.14));
  p.box(-0.1, 0.55, -0.42, 0.1, 0.72, -0.12, c); p.block(0, 0.72, -0.66, 0.13, 0.12, 0.28, c, 0, 0.3); m.box(-0.12, 0.76, -0.68, 0.12, 0.86, -0.08, col('#1c1a19'));
  h.rod([0.13, 0.33, 0.12], [0.15, 0.36, -0.72], 0.03, 0.045, col('#a5a9ab'), 9);
  p.block(0, 0.93, 0.5, 0.17, 0.2, 0.12, c, 0, -0.2); h.geo(new THREE.CylinderGeometry(0.075, 0.075, 0.04, 14).rotateX(Math.PI / 2), col('#f3f6f6'), place(0, 0.93, 0.58));
  bag.get('paint').box(-0.05, 0.72, -0.83, 0.05, 0.79, -0.78, col('#9b1712')); m.box(-0.09, 0.52, -0.84, 0.09, 0.62, -0.82, col('#f2c81e'));
  if (!riders.length) m.rod([-0.08, 0.32, 0], [-0.26, 0.02, 0.05], 0.013, 0.013, k, 5);
  const w = riders.length && bag.get('skin');
  if (w) w.x = [];
  riders.forEach((i, n) => { bag.at(place(0, 0, n ? -0.5 : -0.16)); person(bag.get('skin'), { ...LOOKS[i], s: 0.96 }, 'ride'); bag.at(null); });
  return bag;
}

// ---------------------------------------------------------------- trees
function leafTexture(canvasTexture, seed, leaf, tones) {
  const r = rng(seed);
  return canvasTexture(512, 512, (g, W) => {
    g.clearRect(0, 0, W, W);
    for (let i = 0; i < 9; i++) { // twigs
      g.strokeStyle = '#4a3a26'; g.lineWidth = 3; g.beginPath(); g.moveTo(W / 2, W / 2);
      const a = i / 9 * TAU + r(), d = W * 0.4; g.quadraticCurveTo(W / 2 + Math.cos(a + 0.3) * d * 0.5, W / 2 + Math.sin(a + 0.3) * d * 0.5, W / 2 + Math.cos(a) * d, W / 2 + Math.sin(a) * d); g.stroke();
    }
    for (let i = 0; i < 260; i++) {
      const a = r() * TAU, d = Math.sqrt(r()) * W * 0.42, l = leaf[0] * r.range(0.7, 1.2), w = leaf[1] * r.range(0.8, 1.2);
      g.save(); g.translate(W / 2 + Math.cos(a) * d, W / 2 + Math.sin(a) * d); g.rotate(a + r.range(-0.9, 0.9));
      const shade = r.pick(tones); g.fillStyle = shade; g.beginPath(); g.moveTo(-l / 2, 0); g.quadraticCurveTo(0, -w, l / 2, 0); g.quadraticCurveTo(0, w, -l / 2, 0); g.fill();
      g.strokeStyle = 'rgba(210,225,140,.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-l / 2, 0); g.lineTo(l / 2, 0); g.stroke();
      g.restore();
    }
  });
}
function treeModel(seed, { spread, height, trunk, cards, size, droop = 0.5 }) {
  const r = rng(seed), bark = new Bag(), w = bag => bag.get('bark'), tips = [], brown = col('#6b5947');
  const grow = (from, dir, len, rad, depth) => {
    const steps = 3; let p = from.clone(), d = dir.clone();
    for (let i = 0; i < steps; i++) {
      const q = p.clone().addScaledVector(d, len / steps); w(bark).rod(p.toArray(), q.toArray(), rad * (1 - i * 0.2), rad * (1 - (i + 1) * 0.2), brown, depth > 1 ? 9 : 6);
      p = q; d.add(new THREE.Vector3(r.range(-0.22, 0.22), depth ? 0.08 : -0.05, r.range(-0.22, 0.22))).normalize();
    }
    if (depth === 0) return void tips.push(p);
    const n = depth > 1 ? 5 : 3, a0 = r() * TAU;
    for (let i = 0; i < n; i++) { const a = a0 + i / n * TAU + r.range(-0.3, 0.3), t = r.range(0.7, 1.15); grow(p, new THREE.Vector3(Math.cos(a) * t, r.range(0.35, 0.9), Math.sin(a) * t).normalize(), len * r.range(0.6, 0.8), rad * 0.5, depth - 1); }
  };
  grow(new THREE.Vector3(0, -0.2, 0), new THREE.Vector3(r.range(-0.08, 0.08), 1, r.range(-0.08, 0.08)).normalize(), trunk, 0.32, 2);
  // the crown: many small lumps, each a shell of leaf sprays facing outward
  const P = [], N = [], U = [], C = [], c0 = new THREE.Vector3(0, height * 0.62, 0), v = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3(), b = new THREE.Vector3();
  const lumps = [];
  for (let i = 0; i < 26; i++) { const a = r() * TAU, u = r.range(-0.45, 1), q = Math.sqrt(1 - Math.max(0, u) ** 2 * 0.9) * r.range(0.45, 0.8); lumps.push({ p: new THREE.Vector3(Math.cos(a) * spread * q, c0.y + u * height * 0.3, Math.sin(a) * spread * q), s: spread * r.range(0.26, 0.42) }); }
  for (const tip of tips.slice(0, 12)) lumps.push({ p: tip, s: spread * 0.3 });
  for (let i = 0; i < cards; i++) {
    const l = lumps[i % lumps.length], th = r() * TAU, cz = r.range(-0.75, 1), sz = Math.sqrt(1 - cz * cz);
    n.set(Math.cos(th) * sz, cz, Math.sin(th) * sz); v.copy(l.p).addScaledVector(n, l.s * r.range(0.72, 1.05)); v.y -= (1 - cz) * droop * 0.3;
    const out = v.clone().sub(c0).multiply(new THREE.Vector3(1 / spread, 1.6 / height, 1 / spread)), depth = Math.min(1, out.length());
    const nor = n.clone().multiplyScalar(0.7).add(out).normalize(), face = nor.clone().add(new THREE.Vector3(r.range(-0.7, 0.7), r.range(-0.7, 0.7), r.range(-0.7, 0.7))).normalize();
    t.set(r.range(-1, 1), r.range(-1, 1), r.range(-1, 1)).cross(face).normalize(); b.crossVectors(face, t);
    const s = size * r.range(0.7, 1.2), shade = (0.35 + 0.65 * depth ** 1.6) * (0.72 + 0.28 * Math.max(-0.4, nor.y)) * r.range(0.85, 1.12), warm = r.range(0.9, 1.15);
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      P.push(v.x + (t.x * x + b.x * y) * s, v.y + (t.y * x + b.y * y) * s, v.z + (t.z * x + b.z * y) * s); N.push(nor.x, nor.y, nor.z); U.push((x + 1) / 2, (y + 1) / 2); C.push(shade * warm, shade, shade * 0.9);
    }
  }
  const g = new THREE.BufferGeometry();
  for (const [k, a, z] of [['position', P, 3], ['normal', N, 3], ['uv', U, 2], ['color', C, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, z));
  return { leaves: g, bark: bark.parts()[0][1] };
}

function buildTrees(mats, spots, farSpots) {
  const group = new THREE.Group(), sorts = [];
  group.sortBy = p => sorts.forEach(f => f(p));
  const leafMat = (tex, tint) => {
    const m = weather(new THREE.MeshStandardMaterial({ map: tex, color: tint, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.72, envMapIntensity: 0.75 }), { dust: 0, wind: 0.09 });
    const old = m.onBeforeCompile; // leaf normals stay pointing outward on both sides, and light glows through
    m.onBeforeCompile = s => { old(s); s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.;')
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * vec3(.10,.13,.03) * (1. - .5 * normal.y);\n#include <opaque_fragment>'); };
    m.customProgramCacheKey = () => 'leaf';
    return m;
  };
  const neem = leafMat(leafTexture(mats.canvasTexture, 3, [58, 11], ['#4c7a2c', '#5c8c34', '#3d6825', '#6d9a3e', '#48702a']), 0xc8d0b8);
  const mango = leafMat(leafTexture(mats.canvasTexture, 4, [86, 15], ['#2c5a24', '#3a6e2b', '#234a1e', '#4a7c30', '#305f28']), 0xc2ccb6);
  const barkMat = weather(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, map: mats.plaster.map, normalMap: mats.plaster.normalMap }), { dust: 0.5, streaks: 0.6 });
  const kinds = [
    [treeModel(11, { spread: 5.4, height: 9, trunk: 2.7, cards: 5200, size: 0.52 }), mango], [treeModel(12, { spread: 4.2, height: 8.6, trunk: 3.0, cards: 3800, size: 0.44 }), neem],
    [treeModel(13, { spread: 3.0, height: 6, trunk: 2.0, cards: 2600, size: 0.38 }), neem],
  ];
  kinds.forEach(([model, lm], k) => {
    const list = spots.filter(s => s.k === k).map(s => ({ ...s, m: place(s.x, 0, s.z, s.x * 7.1 + s.z, s.s) }));
    if (!list.length) return;
    const a = new THREE.InstancedMesh(model.leaves, lm, list.length), b = new THREE.InstancedMesh(model.bark, barkMat, list.length);
    const mid = treeModel(30 + k, { ...[{ spread: 5.4, height: 9, trunk: 2.7, size: 1.05 }, { spread: 4.2, height: 8.6, trunk: 3.0, size: 0.9 }, { spread: 3.0, height: 6, trunk: 2.0, size: 0.78 }][k], cards: 650 });
    const c = new THREE.InstancedMesh(mid.leaves, lm, list.length), d = new THREE.InstancedMesh(mid.bark, barkMat, list.length);
    a.castShadow = b.castShadow = c.castShadow = b.receiveShadow = a.receiveShadow = true; a.userData.noAO = c.userData.noAO = true;
    for (const q of [a, b, c, d]) { q.frustumCulled = false; group.add(q); }
    sorts.push(p => { let n = 0, o = 0; for (const s of list) { if (Math.hypot(s.x - p.x, s.z - p.z) < 75) { a.setMatrixAt(n, s.m); b.setMatrixAt(n++, s.m); } else { c.setMatrixAt(o, s.m); d.setMatrixAt(o++, s.m); } } a.count = b.count = n; c.count = d.count = o; for (const q of [a, b, c, d]) q.instanceMatrix.needsUpdate = true; });
  });
  // distant crowns: simple, there are hundreds
  const small = treeModel(14, { spread: 4.6, height: 8, trunk: 2.6, cards: 170, size: 1.9 });
  const f = new THREE.InstancedMesh(small.leaves, mango, farSpots.length);
  farSpots.forEach((s, i) => f.setMatrixAt(i, place(s.x, -0.4, s.z, i, s.s)));
  f.userData.noAO = true; f.frustumCulled = false;
  group.add(f);
  return group;
}

// ---------------------------------------------------------------- stalls and street clutter
function umbrella(bag, x, z, R, colors, tilt = 0, h = 2.25) {
  const k = place(x, 0, z).multiply(new THREE.Matrix4().makeRotationZ(tilt)), keep = bag.m;
  bag.at(k); bag.get('metal').rod([0, 0, 0], [0, h + 0.35, 0], 0.022, 0.022, col('#c9c9c4'), 6);
  const c = bag.get('cloth');
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU, b = (i + 1) / 8 * TAU, q = col(colors[i % colors.length]), A = [Math.cos(a) * R, h - 0.25, Math.sin(a) * R], B = [Math.cos(b) * R, h - 0.25, Math.sin(b) * R], m = (a + b) / 2, M = [Math.cos(m) * R * 0.55, h + 0.13, Math.sin(m) * R * 0.55];
    c.tri(B, A, M, q); c.tri(A, [0, h + 0.33, 0], M, q); c.tri([0, h + 0.33, 0], B, M, q); c.quad([A[0], h - 0.42, A[2]], [B[0], h - 0.42, B[2]], B, A, q);
  }
  bag.at(keep);
}
function table(bag, x, z, ry, r, goods) {
  const keep = bag.m; bag.at(place(x, 0, z, ry));
  const w = bag.get('wood'), c = col('#8d6d49');
  w.box(-0.85, 0.7, -0.42, 0.85, 0.76, 0.42, c); for (const i of [-1, 1]) for (const j of [-1, 1]) w.box(i * 0.76 - 0.03, 0, j * 0.34 - 0.03, i * 0.76 + 0.03, 0.7, j * 0.34 + 0.03, c);
  const m = bag.get('matte');
  if (goods === 'fruit') for (let i = 0; i < 5; i++) { const q = col(['#d9661f', '#c4d13a', '#b52a20', '#e0b02c', '#4b8a34'][i]), gx = -0.66 + i * 0.33; m.geo(new THREE.CylinderGeometry(0.15, 0.1, 0.1, 12), col('#7f8f97'), place(gx, 0.81, 0)); for (let j = 0; j < 9; j++) { const a = j * 2.4, d = j < 6 ? 0.09 : 0.04; m.geo(new THREE.SphereGeometry(0.047, 7, 5), q, place(gx + Math.cos(a) * d, 0.88 + (j > 5 ? 0.07 : 0), Math.sin(a) * d)); } }
  else if (goods === 'cloth') for (let i = 0; i < 12; i++) bag.get('cloth').block(-0.68 + (i % 4) * 0.45, 0.8 + Math.floor(i / 4) * 0.08, 0, 0.38, 0.075, 0.6, col(r.pick(['#a33b57', '#2f6ea2', '#d9b13a', '#37845d', '#7a4794', '#d96f2b', '#eee6d4'])), r.range(-0.08, 0.08));
  else for (let i = 0; i < 60; i++) {
    const h = r.range(0.08, 0.2), gx = -0.78 + (i % 15) * 0.111, gz = -0.3 + Math.floor(i / 15) * 0.19, q = col(r.pick(['#8e3a2c', '#b8923a', '#3b617f', '#cfcabb', '#4b7257', '#6d4a2e', '#a3a69f', '#d8d2c0', '#7a2f38'])).multiplyScalar(r.range(0.7, 1.05));
    if (r() < 0.15) continue;
    if (r() < 0.45) m.geo(new THREE.CylinderGeometry(0.036, 0.036, h, 10), q, place(gx, 0.76 + h / 2, gz)); else m.block(gx, 0.76 + h / 2, gz, 0.085, h, 0.07, q, r.range(-0.3, 0.3));
  }
  bag.at(keep);
}
function chair(bag, x, z, ry, color) {
  const keep = bag.m; bag.at(place(x, 0, z, ry)); const p = bag.get('paint'), c = col(color);
  p.box(-0.21, 0.4, -0.2, 0.21, 0.44, 0.22, c); p.block(0, 0.66, -0.22, 0.42, 0.46, 0.03, c, 0, -0.14);
  for (const i of [-1, 1]) { for (const j of [-1, 1]) p.rod([i * 0.21, 0, j * 0.21], [i * 0.18, 0.42, j * 0.18], 0.018, 0.022, c, 5); p.box(i * 0.22 - 0.02, 0.6, -0.2, i * 0.22 + 0.02, 0.63, 0.16, c); }
  bag.at(keep);
}
function kiosk(bag, x, z, ry, color, r) {
  const keep = bag.m; bag.at(place(x, 0, z, ry)); const m = bag.get('metal'), c = col(color), W = 1.2, D = 0.9;
  m.box(-W, 0.15, -D, W, 2.3, -D + 0.05, c); m.box(-W, 0.15, -D, -W + 0.05, 2.3, D, c); m.box(W - 0.05, 0.15, -D, W, 2.3, D, c); m.box(-W, 0.1, -D, W, 0.18, D, c); m.box(-W, 0.15, D - 0.05, W, 1.0, D, c); m.box(-W - 0.1, 2.3, -D - 0.1, W + 0.1, 2.38, D + 0.12, c.clone().multiplyScalar(0.8));
  m.block(0, 2.42, D + 0.42, 2 * W, 0.04, 0.95, c, 0, 0.22); m.box(-W - 0.02, 0.98, D - 0.1, W + 0.02, 1.03, D + 0.22, col('#cfd2cf'));
  const q = bag.get('matte'); q.box(-W + 0.06, 0.2, -D + 0.06, W - 0.06, 2.28, -D + 0.1, col('#241d18'));
  for (let k = 0; k < 3; k++) for (let i = 0; i < 11; i++) q.box(-W + 0.14 + i * 0.205, 1.05 + k * 0.4, -D + 0.12, -W + 0.26 + i * 0.205, 1.05 + k * 0.4 + r.range(0.12, 0.3), -D + 0.28, col(r.pick(['#c7402d', '#e2b32e', '#2f74aa', '#e9e6db', '#3d8e59'])));
  for (const i of [-1, 1]) for (const j of [-1, 1]) q.block(i * (W - 0.1), 0.05, j * (D - 0.1), 0.25, 0.12, 0.25, col('#8c857a'));
  bag.at(keep);
}

// ================================================================
export function buildProps(area, streets, town, mats) {
  const group = new THREE.Group(), bag = new Bag(), r = rng(4242), blocks = [];
  const M = (u, v, ry = 0) => { const p = mosquePoint(u, v); return place(p.x, 0, p.z, MOSQUE.turn + ry); };
  const W = (u, v) => mosquePoint(u, v);

  // ---- umbrellas and traders at the south-east corner, exactly where the drone shows them ----
  const cream = ['#e4dcc6', '#d6ccb2'];
  [[30.3, 13.6, 1.35, cream], [32.6, 11.6, 1.3, ['#d9d2bd']], [33.0, 14.4, 1.45, cream], [30.6, 16.2, 1.3, ['#eceae2', '#dcd8cb']], [33.4, 9.2, 1.25, ['#e6dc9e', '#e9e4c8']], [33.9, 6.6, 1.35, ['#dfe6ea', '#7fb2d6']], [31.4, 9.3, 1.2, cream]].forEach(([u, v, R, c], i) => {
    const p = W(u, v); umbrella(bag, p.x, p.z, R, c, r.range(-0.08, 0.08), r.range(2.1, 2.4)); table(bag, p.x + 0.3, p.z, r() * 6, r, ['fruit', 'cloth', 'mixed'][i % 3]); chair(bag, p.x - 0.8, p.z - 0.5, r() * 6, r.pick(['#2f6fb0', '#b5352b', '#e9e7e0', '#3d8f5c']));
  });
  // blue metal shade with traders on the south wall
  {
    bag.at(M(-19.5, 17.4)); const z = bag.get('zinc'), w = bag.get('wood');
    z.quad([-3.4, 2.35, 1.7], [3.4, 2.35, 1.7], [3.4, 2.9, -1.4], [-3.4, 2.9, -1.4], col('#2f6db3'), 1.08, 0.33);
    for (const x of [-3.3, 0, 3.3]) { w.box(x - 0.05, 0, 1.5, x + 0.05, 2.36, 1.6, col('#6a543e')); w.box(x - 0.05, 0, -1.3, x + 0.05, 2.85, -1.2, col('#6a543e')); }
    bag.at(null);
    for (let i = 0; i < 3; i++) { const p = W(-21.7 + i * 2.2, 17.6); table(bag, p.x, p.z, MOSQUE.turn, r, ['mixed', 'cloth', 'fruit'][i]); }
  }
  // the kiosk corner across the junction: small tree, yellow and cream parasols, red booth
  for (const [x, z, R, c] of [[46.6, 6.2, 1.5, ['#e8c25a', '#e2b64a']], [44.6, 2.6, 1.2, ['#e6dcc4']], [49.4, 7.4, 1.3, ['#d8d2c0', '#c65a3a']], [45.2, -1.2, 1.3, ['#e9e6dc', '#b9c7cf']], [43.2, 21.6, 1.35, ['#f2c414']], [47.0, 20.8, 1.35, ['#f2c414']], [-52, 26, 1.3, ['#b5352b', '#e9e4d4']], [11, 32.0, 1.2, ['#3a78b5', '#e9e4d4']]]) { umbrella(bag, x, z, R, c, r.range(-0.1, 0.1)); table(bag, x + 0.2, z + 0.2, r() * 6, r, r.pick(['fruit', 'mixed', 'cloth'])); chair(bag, x - 0.9, z, r() * 6, r.pick(['#2f6fb0', '#b5352b', '#e9e7e0'])); }
  for (const [x, z, a, c] of [[48.4, 3.2, -2.4, '#c4301f'], [-13.5, 33.2, Math.PI, '#1f5d9c'], [17.5, 26.6, Math.PI - 0.25, '#e8b91c'], [-56, 24.6, 0, '#2c7a52'], [58, 17.6, Math.PI - 0.24, '#2a6fae'], [16.6, -30, Math.PI / 2 + 0.32, '#dd7a22']]) { kiosk(bag, x, z, a, c, r); blocks.push({ x, z, r: 1.4 }); }
  // sachet-water stacks beside the big shed, and trucks
  for (let i = 0; i < 150; i++) { const a = i % 15, b = Math.floor(i / 15) % 2, h = Math.floor(i / 30); if (h > 3 && a > 9) continue; const k = place(15.1 + a * 0.18 + b * 0.5 + r.range(-0.04, 0.04), 0.14 + h * 0.23, -40 + a * 0.55 + r.range(-0.04, 0.04), 0.32 + r.range(-0.2, 0.2)).multiply(new THREE.Matrix4().makeScale(0.29, 0.15, 0.31)); bag.get('paint').geo(new THREE.SphereGeometry(1, 8, 6), col(r.pick(['#3aa7c9', '#53b9d6', '#a9d3df', '#2f97bb', '#cfe2e6'])), k); }
  // ---- more of what the drone sees around the mosque ----
  // little stubs along the forecourt edge
  for (let i = 0; i < 24; i++) { const z = -19 + i * 1.15, x = 40.8 + (z - 12.5) * 0.3297 - 4.75; if (z < 7) bag.get('concrete').block(x, 0.14, z, 0.16, 0.28, 0.16, col('#9c9284'), 0.3); }
  // canopies beside the big shed: faded pink, then blue; blue sheets under the yellow building
  const canopy = (x, z, ry, w, d, c) => {
    bag.at(place(x, 0, z, ry)); const q = bag.get('cloth'), k = col(c), W2 = w / 2, D2 = d / 2;
    q.quad([-W2, 2.2, D2], [W2, 2.2, D2], [W2, 2.75, 0], [-W2, 2.75, 0], k); q.quad([W2, 2.2, -D2], [-W2, 2.2, -D2], [-W2, 2.75, 0], [W2, 2.75, 0], k);
    q.quad([-W2, 1.95, D2], [W2, 1.95, D2], [W2, 2.2, D2], [-W2, 2.2, D2], k); q.tri([W2, 2.2, D2], [W2, 2.2, -D2], [W2, 2.75, 0], k); q.tri([-W2, 2.2, -D2], [-W2, 2.2, D2], [-W2, 2.75, 0], k);
    for (const i of [-1, 1]) for (const j of [-1, 1]) bag.get('metal').rod([i * W2, 0, j * D2], [i * W2, 2.2, j * D2], 0.03, 0.03, col('#8b8f90'), 6);
    bag.at(null); table(bag, x, z, ry, r, 'mixed'); blocks.push({ x, z, r: w * 0.45 });
  };
  canopy(14.4, -45.5, 1.89, 4.2, 2.6, '#b8707a'); canopy(10.6, -56.5, 1.89, 3.4, 3, '#2a4aa0');
  for (const [x, z] of [[8.2, -97], [9.6, -93], [11.2, -89]]) canopy(x, z, 1.25, 3.6, 2.4, '#1f52a8');
  for (const [x, z] of [[55, 0.4], [60.5, -0.8]]) canopy(x, z, 0.24, 4.4, 2.2, '#2f69ad');
  // the pale blue glazed lean-to, black tank and red roof board across the road
  bag.at(place(29.3, 0, -43.7, 1.89)); { const m = bag.get('metal'), k = col('#d7e4e8'), b = col('#6fb3c6'); m.box(-3.6, 0, -1.1, 3.6, 0.9, 1.1, b); bag.get('glass').box(-3.55, 0.9, -1.05, 3.55, 2.3, 1.05, col('#7fa9b4')); for (let i = 0; i <= 6; i++) { m.box(-3.62 + i * 1.2, 0.9, 1.04, -3.56 + i * 1.2, 2.35, 1.1, k); m.box(-3.62 + i * 1.2, 2.32, -1.1, -3.56 + i * 1.2, 2.4, 1.1, k); } m.box(-3.65, 2.3, -1.15, 3.65, 2.36, 1.15, b); m.box(-3.65, 2.34, -0.04, 3.65, 2.41, 0.04, k); } bag.at(null); blocks.push({ x: 28.6, z: -43.5, r: 2 });
  bag.get('matte').geo(new THREE.CylinderGeometry(1.1, 1.12, 2.3, 24), col('#141517'), place(38.6, 1.25, -28.2)); bag.get('matte').geo(new THREE.SphereGeometry(1.1, 24, 6, 0, 6.3, 0, 1.57).scale(1, 0.32, 1), col('#141517'), place(38.6, 2.38, -28.2)); blocks.push({ x: 38.6, z: -28.2, r: 1.2 });
  bag.get('metal').block(40.4, 4.2, -18.4, 0.1, 0.8, 6.4, col('#8e1c1a'), 0.33);
  // walled corner yard behind the small tree
  { const a = [43.2, -7.4], b = [50.6, -0.6], n = 1; for (let i = 0; i < n; i++) { const l = Math.hypot(b[0] - a[0], b[1] - a[1]), ry = Math.atan2(-(b[1] - a[1]), b[0] - a[0]), x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2; bag.get('plaster').block(x, 1.1, z, l, 2.2, 0.22, col('#b7a683'), ry); bag.get('newzinc').block(x, 2.26, z, l + 0.2, 0.08, 1.3, col('#cfc9b8'), ry, 0.06); } for (let t = 0; t <= 1; t += 0.12) blocks.push({ x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, r: 0.4 }); }
  // the red and white roofed shed under the mango trees
  bag.at(place(-13, 0, 55.5, 0.25)); { const w = bag.get('wood'), z = bag.get('newzinc'); w.box(-1.9, 0, -1.5, 1.9, 2.2, 1.5, col('#8a7354')); z.quad([-2.3, 2.25, 2.1], [0.7, 2.25, 2.1], [0.7, 2.8, -2], [-2.3, 2.8, -2], col('#9c2c3e'), 1.08, 0.33); z.quad([0.7, 2.25, 2.1], [2.3, 2.25, 2.1], [2.3, 2.8, -2], [0.7, 2.8, -2], col('#e3e4e2'), 1.08, 0.33); } bag.at(null); blocks.push({ x: -13, z: 55.5, r: 2 });
  // two coaches in the VVIP bus yard
  if (LIFE) for (const [x, z] of [[-15, -104], [-14.2, -100.4]]) {
    bag.at(place(x, 0, z, Math.PI / 2 + 0.2)); const c = col('#e9ebea'), p = bag.get('paint'), g = bag.get('glass');
    profile(bag, 'paint', fillet([[-6, 0.4], [6, 0.4], [6.1, 1.4], [5.75, 3.35], [-5.95, 3.4]], 0.35), 2.5, c, 0.1);
    for (const s of [-1, 1]) { const X = s * 1.262, q = [[X, 1.7, s > 0 ? 5.3 : -5.5], [X, 1.7, s > 0 ? -5.5 : 5.3], [X, 2.85, s > 0 ? -5.5 : 5.3], [X, 2.85, s > 0 ? 5.3 : -5.5]]; g.quad(...q, col('#11171b')); p.box(s * 1.255 - 0.012, 0.95, -5.6, s * 1.255 + 0.012, 1.25, 5.4, col('#2a3f86')); for (const z2 of [-3.6, 3.9]) wheelAt(bag, s * 1.08, 0.5, z2, 0.5, 0.3); }
    g.quad([-1.1, 1.5, 6.22], [1.1, 1.5, 6.22], [1.05, 3.0, 5.95], [-1.05, 3.0, 5.95], col('#11171b')); bag.at(null);
    for (const t of [-4.5, -1.5, 1.5, 4.5]) blocks.push({ x: x + Math.cos(0.2) * t, z: z - Math.sin(0.2) * t, r: 1.5 });
  }
  // advertising boards by the market end of the overhead, and the telephone mast on the skyline
  for (const [x, z, c, c2] of [[-60, -192, '#efeae6', '#c22a6b'], [-50, -196, '#d9782a', '#f3e6c8']]) { const m = bag.get('metal'); for (const s of [-2.6, 2.6]) m.rod([x + s, 0, z], [x + s, 8, z], 0.12, 0.12, col('#6d7172')); m.box(x - 4, 5, z - 0.1, x + 4, 9.4, z + 0.12, col(c)); m.box(x - 3.2, 6.2, z + 0.12, x - 0.4, 8.6, z + 0.15, col(c2)); m.box(x + 0.4, 6.6, z + 0.12, x + 3.2, 7, z + 0.15, col(c2)); }
  { const m = bag.get('metal'), X = -240, Z = -400, H = 68, k = col('#b9674f'), at = (i, j, y) => { const w = 3.2 * (1 - y / H * 0.82); return [X + i * w, y, Z + j * w]; }, C = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; for (let y = 0; y < H - 1; y += 5.6) for (let c = 0; c < 4; c++) { const a = C[c], b = C[(c + 1) % 4], t = Math.min(H, y + 5.6), q = y / 5.6 % 2 < 1 ? k : col('#e3e0da'); m.rod(at(...a, y), at(...a, t), 0.16, 0.16, q, 4); m.rod(at(...a, y), at(...b, t), 0.08, 0.08, q, 4); m.rod(at(...b, y), at(...a, t), 0.08, 0.08, q, 4); } }
  // yards between the market houses: water cans, basins, washing lines, firewood, scrap
  const cans = ['#e0b51e', '#e0b51e', '#d9a315', '#2f6fb0'];
  for (let i = 0, n = 0; i < 2600 && n < 130; i++) {
    const x = r.range(-16, 105), z = r.range(24, 120);
    if (town.occupied(x, z, 0.7) || streets.onRoad(x, z, 2.6) || streets.deckAt(x, z)) continue;
    n++; const k = r();
    if (k < 0.35) for (let j = 0; j < 2 + r() * 5; j++) { const X = x + r.range(-0.7, 0.7), Z = z + r.range(-0.7, 0.7), c = col(r.pick(cans)); bag.get('paint').block(X, 0.2, Z, 0.24, 0.4, 0.17, c, r() * 3); bag.get('paint').block(X, 0.43, Z, 0.1, 0.06, 0.06, c); }
    else if (k < 0.55) for (let j = 0; j < 3; j++) bag.get('metal').geo(new THREE.CylinderGeometry(0.34, 0.24, 0.2, 16), col(r.pick(['#8d9698', '#4d5254', '#b23a2c', '#5e8f4a'])), place(x + j * 0.62, 0.1, z + r.range(-0.4, 0.4)));
    else if (k < 0.72) { const a = r() * 3, ux = Math.cos(a), uz = -Math.sin(a), l = 4; if (town.occupied(x + ux * l, z + uz * l, 0.3)) continue; for (const t of [0, l]) bag.get('wood').rod([x + ux * t, 0, z + uz * t], [x + ux * t, 1.9, z + uz * t], 0.035, 0.03, col('#6b5842'), 5); for (let t = 0.3; t < l - 0.5; t += r.range(0.55, 0.8)) { const h = r.range(0.5, 0.95); bag.get('cloth').block(x + ux * (t + 0.25), 1.82 - h / 2, z + uz * (t + 0.25), 0.48, h, 0.02, col(r.pick(['#8c2456', '#2f3f86', '#c9c3b4', '#a8342b', '#3f7c6b', '#d7a63a', '#5b2f6d'])), a); } }
    else if (k < 0.86) for (let j = 0; j < 9; j++) bag.get('wood').rod([x + r.range(-0.4, 0.4), 0.06 + j * 0.03, z + r.range(-0.4, 0.4)], [x + 1.2 + r.range(-0.3, 0.3), 0.08 + j * 0.03, z + r.range(-0.7, 0.7)], 0.045, 0.03, col('#5a4633'), 5);
    else for (let j = 0; j < 3; j++) bag.get('matte').geo(new THREE.TorusGeometry(0.29, 0.1, 7, 16).rotateX(Math.PI / 2), col('#1b1a19'), place(x + r.range(-0.7, 0.7), 0.1, z + r.range(-0.7, 0.7)));
  }
  // shop goods on the pavement, benches, crates
  for (const s of town.shops) {
    if (Math.max(Math.abs(s.x), Math.abs(s.z)) > 150) continue;
    const ux = Math.cos(s.ry), uz = -Math.sin(s.ry);
    for (let t = -s.len / 2 + 0.8; t < s.len / 2 - 0.6; t += r.range(1.6, 3.8)) {
      const x = s.x + ux * t, z = s.z + uz * t, k = r();
      if (streets.onRoad(x, z, 0.4)) continue;
      if (k < 0.3) table(bag, x, z, s.ry + r.range(-0.15, 0.15), r, r.pick(['fruit', 'mixed', 'cloth', 'mixed']));
      else if (k < 0.42) chair(bag, x, z, s.ry + r.range(-0.6, 0.6), r.pick(['#2f6fb0', '#b5352b', '#e9e7e0', '#3d8f5c']));
      else if (k < 0.52) for (let i = 0; i < 6; i++) bag.get('cloth').block(x + (i % 2) * 0.6, 0.14 + Math.floor(i / 2) * 0.24, z, 0.56, 0.26, 0.85, col(r.pick(['#d9d0b8', '#cdbb90', '#e8e4d6'])), s.ry + r.range(-0.1, 0.1)); // sacks
      else if (k < 0.6) for (let i = 0; i < 4; i++) bag.get('matte').geo(new THREE.TorusGeometry(0.29, 0.11, 8, 18).rotateX(Math.PI / 2), col('#1a1918'), place(x, 0.11 + i * 0.21, z));
      else if (k < 0.68) for (let i = 0; i < 3; i++) bag.get('paint').geo(new THREE.CylinderGeometry(0.17, 0.13, 0.33, 14), col(r.pick(['#c23a2b', '#2d73b4', '#e4bb2c', '#3f9561'])), place(x + i * 0.42, 0.17, z + r.range(-0.2, 0.2)));
    }
  }

  // ---- parked and moving vehicles ----
  const fleets = {}, make = (name, b, n) => { const f = fleets[name] = new Fleet(b, mats, n); f.meshes.forEach(m => group.add(m)); return f; };
  const carKinds = [['silver', { kind: 'sedan', color: '#a9afb3' }], ['teal', { kind: 'hatch', color: '#2f6a66' }], ['white', { kind: 'suv', color: '#e4e5e2', L: 4.5 }], ['black', { kind: 'suv', color: '#17181b', L: 4.6 }], ['taxi', { kind: 'hatch', color: '#c9cdd0', L: 4.0 }], ['van', { kind: 'van', color: '#e9e9e4', L: 5.0, W: 1.85 }], ['red', { kind: 'hatch', color: '#8e1f1a', L: 3.9 }], ['yellowvan', { kind: 'van', color: '#e0ab1c', L: 5.2, W: 1.9 }]];
  for (const [n, o] of carKinds) make(n, carBag(o), 14);
  make('box', truckBag('#e6e6e2', '#e2e4e2', 'box'), 6); make('cargo', truckBag('#2b4f86', '#2d5f9e', 'cargo'), 4);
  make('trike', trikeBag('#e3a81a'), 40); make('trikeB', trikeBag('#254f93'), 20); make('king', trikeBag('#b02a22', true), 12);
  const bikeNames = [];
  [['#b3201b', [1]], ['#1f3f86', [6]], ['#1a1a1c', [10]], ['#b3201b', [4]], ['#1a1a1c', [3]], ['#7c1f1b', [6, 5]], ['#1f3f86', [1, 9]]].forEach(([c, rd], i) => { make('bike' + i, bikeBag(c, rd), 14); bikeNames.push('bike' + i); });
  ['#9c1f1a', '#1f3f86', '#1a1a1c', '#5a5d60', '#6b1a17'].forEach((c, i) => make('pbike' + i, bikeBag(c, []), 60));
  const park = (n, m) => { fleets[n].add(m); if (!LIFE) return; const e = m.elements; blocks.push({ x: e[12], z: e[14], r: /bike/.test(n) ? 0.5 : 1.25 }); };
  // the forecourt, front (east) side, noses to the wall, as filmed
  for (const [n, u, v, a] of [['van', 29.4, 1.2, 0.08], ['teal', 29.0, -3.0, 0.1], ['silver', 29.1, -6.0, 0.16]]) park(n, M(u, v, -Math.PI / 2 + a));
  park('trike', M(28.6, -8.7, -1.3)); park('trike', M(28.6, 5.2, -1.9)); park('white', M(22.5, -18.2, 0.1));
  for (let i = 0; i < 6; i++) park('pbike' + i % 5, M(27.4 + r.range(-0.2, 0.2), 7 + i * 0.85, -Math.PI / 2 + r.range(-0.25, 0.25)));
  for (let i = 0; i < 9; i++) park('pbike' + i % 5, M(-9 + i * 0.95 + (i > 4 ? 14 : 0), 16.6, Math.PI + 0.35 + r.range(-0.2, 0.2)));
  // along the streets
  const sideOf = (id, side, gap) => { const q = streets.byId[id], p = smoothPath(q.p, 1), w = streets.flat.find(f => f.id === id).w / 2 + gap; return p.map((v, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z); return { x: v.x - (b.z - a.z) / l * side * w, z: v.z + (b.x - a.x) / l * side * w, ry: Math.atan2(b.x - a.x, b.z - a.z) }; }); };
  const clear = (x, z, pad) => !streets.onRoad(x, z, -0.3) && !town.occupied(x, z, pad) && !blocks.some(b => Math.hypot(b.x - x, b.z - z) < b.r + pad);
  for (const [id, side] of [['1057112741', 1], ['4827377', 1], ['4827377', -1], ['4845707', 1], ['4845707', -1], ['4830919', 1], ['4845664', 1]]) {
    const p = sideOf(id, side, 2.4);
    for (let i = 4; i < p.length - 4;) {
      const q = p[i], k = r();
      if (Math.max(Math.abs(q.x), Math.abs(q.z)) > 165) { i += 5; continue; }
      if (k < 0.38) { const n = 2 + Math.floor(r() * 5); for (let j = 0; j < n && i < p.length; j++, i++) if (clear(p[i].x, p[i].z, 0.45)) park('pbike' + Math.floor(r() * 5), place(p[i].x, 0, p[i].z, p[i].ry + side * 1.25 + r.range(-0.2, 0.2))); i += 2; }
      else if (k < 0.6) { if (clear(q.x, q.z, 1.5)) park(r.pick(['silver', 'teal', 'white', 'black', 'taxi', 'van', 'red']), place(q.x, 0, q.z, q.ry + (side > 0 ? 0 : Math.PI) + r.range(-0.06, 0.06))); i += 7; }
      else if (k < 0.75) { if (clear(q.x, q.z, 1)) park(r.pick(['trike', 'trikeB', 'king']), place(q.x, 0, q.z, q.ry + r.range(-0.2, 0.2))); i += 5; }
      else i += 4;
    }
  }
  park('box', place(20.6, 0, -32.5, 0.32 + Math.PI)); park('box', place(18.6, 0, -39.4, 0.32));

  // moving traffic keeps right, as in Ghana
  const R = id => streets.byId[id].p, rev = p => [...p].reverse();
  const south = [...rev(R('4845707')).filter(p => p[0] < -60)].reverse(), routes = [];
  const eastWest = [...south, [-52, 33.5], [-43, 41], [-33, 43.6], [-23.5, 40], [-16, 29.5], [40.8, 12.5], [113.6, -5.4], [144.3, -11.7], [185, -21]];
  const westEast = [[185, -21], [144.3, -11.7], [113.6, -5.4], [40.8, 12.5], [-14, 26.5], [-22, 21], [-33, 16.4], [-44, 19], [-50, 27], [-62, 31.7], ...rev(south)];
  routes.push({ p: eastWest, off: 2.0, n: 15, v: 7 }, { p: westEast, off: 2.0, n: 15, v: 7 });
  const e = R('4827377');
  routes.push({ p: [...rev(e), [37, 2], [44, 15], [60, 7.8], [113.6, -5.4], [185, -21]], off: 1.9, n: 7, v: 5.5 }, { p: [[185, -21], [113.6, -5.4], [52, 9.6], [41, 8], ...e.slice(1)], off: 1.9, n: 7, v: 5.5 });
  routes.push({ p: [...R('4845664'), [-46, 32], [-40, 40], ...R('1057112740').slice(1)], off: 0, n: 7, v: 7 }, { p: [...R('1057112742'), [-23, 26], ...R('4830919')], off: 0, n: 7, v: 7 });
  for (const d of streets.decks) routes.push({ deck: d, off: 1.9, n: 5, v: 13 }, { deck: d, off: -1.9, n: 5, v: 15 });
  // the two decks run opposite ways
  const movers = [];
  routes.forEach((q, qi) => {
    let pts = q.deck ?? smoothPath(q.p, 2);
    const path = pts.map((p, i) => { const a = pts[Math.max(0, i - 2)], b = pts[Math.min(pts.length - 1, i + 2)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; return new THREE.Vector3(p.x - (b.z - a.z) / l * q.off, p.y, p.z + (b.x - a.x) / l * q.off); });
    const len = [0]; for (let i = 1; i < path.length; i++) len.push(len[i - 1] + path[i].distanceTo(path[i - 1]));
    const total = len.at(-1);
    for (let i = 0; i < q.n; i++) {
      const k = r(), name = q.deck ? (k < 0.4 ? r.pick(bikeNames) : r.pick(['silver', 'white', 'black', 'taxi', 'van', 'box'])) : k < 0.6 ? r.pick(bikeNames) : k < 0.82 ? r.pick(['trike', 'trike', 'trikeB', 'king']) : r.pick(['taxi', 'silver', 'white', 'red', 'black', 'yellowvan', 'cargo']);
      const f = fleets[name], id = f.next++;
      if (id >= f.count) continue;
      const bike = /bike/.test(name);
      movers.push({ f, id, path, len, total, d: (i + r.range(0.1, 0.7)) / q.n * total, v: q.v * r.range(0.8, 1.2) * (bike ? 1.2 : 1), now: q.v, side: bike ? r.range(-0.4, 1.0) : 0, size: bike ? 1.3 : 2.6, at: 1, pos: new THREE.Vector3(), wait: 0, bike, route: qi });
    }
  });

  // ---- people ----
  const walkers = [], N = LOOKS.length;
  const stand = LOOKS.map((_, i) => personBag(i, 'stand').parts()[0][1]), sit = LOOKS.map((_, i) => personBag(i, 'sit').parts()[0][1]);
  const crowd = (geo, n) => { const g = geo.clone(), m = new THREE.InstancedMesh(g, mats.skin, n), ph = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); g.setAttribute('phase', ph); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.next = 0; for (let i = 0; i < n; i++) m.setMatrixAt(i, blank); group.add(m); return m; };
  const stood = stand.map(g => crowd(g, 26)), sat = sit.map(g => crowd(g, 14)), walk = stand.map(g => crowd(g, 9));
  const put = (list, m) => { const q = list[Math.floor(r() * N)]; if (q.next < q.count) q.setMatrixAt(q.next++, m); };
  const near = (x, z, n, d) => { for (let i = 0; i < n; i++) { const a = r() * TAU, px = x + Math.cos(a) * d * r.range(0.6, 1.2), pz = z + Math.sin(a) * d * r.range(0.6, 1.2); if (!town.occupied(px, pz, 0.35) && !blocks.some(b => Math.hypot(b.x - px, b.z - pz) < b.r + 0.25)) put(r() < 0.35 ? sat : stood, place(px, 0, pz, Math.atan2(x - px, z - pz) + r.range(-0.4, 0.4))); } };
  for (const [u, v] of [[30.5, 14], [33, 12], [33.4, 8], [31, 10]]) { const p = W(u, v); near(p.x, p.z, 3, 1.5); }
  for (let i = 0; i < 9; i++) { const p = W(-23 + i * 5.3, 16.2); near(p.x, p.z, 1 + (i % 3 === 0 ? 2 : 0), 1); }
  for (let i = 0; i < 5; i++) { const p = W(26.8, -12 + i * 5); near(p.x, p.z, 2, 0.8); }
  for (const [x, z] of [[47, 4], [45, 8], [17.5, 28], [-13, 31.4], [-54, 27], [58, 19.5], [15, -34], [44, 22]]) near(x, z, 4, 1.8);
  for (const s of town.shops) if (Math.hypot(s.x, s.z) < 130 && r() < 0.75) near(s.x, s.z, 1 + Math.floor(r() * 3), 1.3);
  for (const [id, side, gap] of [['1057112741', -1, 1.6], ['1057112741', 1, 2.9], ['4827377', 1, 2.4], ['4827377', -1, 2.9], ['4845707', 1, 2.6], ['4830919', 1, 2.6]]) {
    const p = sideOf(id, side, gap), len = p.length;
    for (let i = 0; i < 14; i++) { const q = walk[walkers.length % N]; if (q.next >= q.count) break; const k = q.next++; walkers.push({ q, k, p, d: r() * len, v: r.range(0.95, 1.5) * (r() < 0.5 ? 1 : -1), o: r.range(-0.7, 0.7) }); q.geometry.attributes.phase.setX(k, r.range(0.5, 6)); }
  }
  [...stood, ...sat].forEach(q => { q.instanceMatrix.needsUpdate = true; });

  // ---- poles, wires, street lamps, signs ----
  const wire = [], pole = (x, z, h, ry) => { bag.get('wood').rod([x, 0, z], [x, h, z], 0.15, 0.1, col('#75695b'), 8); bag.get('wood').block(x, h - 0.5, z, 1.7, 0.12, 0.12, col('#6a5c4c'), ry); for (const s of [-0.75, 0, 0.75]) bag.get('paint').geo(new THREE.CylinderGeometry(0.045, 0.06, 0.16, 8), col('#7a4a34'), place(x + Math.cos(ry) * s, h - 0.36, z - Math.sin(ry) * s)); blocks.push({ x, z, r: 0.35 }); };
  for (const [id, side, gap, every] of [['1057112741', 1, 2.6, 26], ['4827377', -1, 3.0, 27], ['4845707', -1, 2.6, 28], ['152283498', 1, 2.6, 34], ['152283498', -1, 2.6, 34], ['4827385', 1, 2.6, 30], ['4827385', -1, 2.6, 30], ['167791945', 1, 2.4, 30], ['4827381', -1, 2.4, 30], ['170295046', 1, 2.6, 32], ['170295046', -1, 2.6, 32], ['154064682', 1, 2, 30], ['4830918', 1, 2.4, 32]]) {
    const p = sideOf(id, side, gap); let last = null;
    for (let i = 6; i < p.length - 2; i += every) {
      const { x, z, ry } = p[i]; if (streets.deckAt(x, z) || streets.onRoad(x, z, 0.3) || town.occupied(x, z, 0.3) || !inArea(x, z)) { last = null; continue; }
      pole(x, z, 8.6, ry); const now = [-0.75, 0, 0.75].map(s => new THREE.Vector3(x + Math.cos(ry) * s, 8.32, z - Math.sin(ry) * s));
      if (last) for (let k = 0; k < 3; k++) for (let j = 0; j < 14; j++) for (const t of [j / 14, (j + 1) / 14]) { const q = last[k].clone().lerp(now[k], t); wire.push(q.x, q.y - Math.sin(t * Math.PI) * 0.75, q.z); }
      // service drops to a roof
      for (let k = 0; k < 2; k++) { const a = r() * TAU, d = r.range(8, 15), hx = x + Math.cos(a) * d, hz = z + Math.sin(a) * d; if (town.occupied(hx, hz)) for (let j = 0; j < 8; j++) for (const t of [j / 8, (j + 1) / 8]) wire.push(lerp(x, hx, t), lerp(8.2, 3.6, t) - Math.sin(t * Math.PI) * 0.5, lerp(z, hz, t)); }
      last = now;
    }
  }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
  const wires = new THREE.LineSegments(wg, new THREE.LineBasicMaterial({ color: 0x1c1a19, transparent: true, opacity: 0.8 })); wires.userData.noAO = true; group.add(wires);
  for (const [u, v, a] of [[-12, 16.4, -Math.PI / 2], [12, 16.4, -Math.PI / 2], [28.2, 14.6, -Math.PI / 4], [29, -15, 0]]) { const p = W(u, v); lampPost(bag, p.x, 0, p.z, MOSQUE.turn + a, 7.5, 1); blocks.push({ x: p.x, z: p.z, r: 0.3 }); }

  // ---- trees ----
  const spots = [{ x: -11.5, z: 40.5, k: 0, s: 1.05 }, { x: -9, z: 47, k: 0, s: 0.85 }, { x: 45.5, z: 1.8, k: 2, s: 0.8 }, { x: 47, z: -60, k: 1, s: 1.1 }, { x: 75, z: 11.5, k: 2, s: 1 }, { x: 82, z: -36, k: 1, s: 1 }, { x: -53, z: -74, k: 1, s: 0.8 }, { x: -84, z: -56, k: 0, s: 0.8 },
    // seen on the satellite picture
    ...[[14, -508, 0, 1], [40, -470, 1, 0.8], [8, -455, 1, 0.7], [92, -452, 0, 1.2], [104, -436, 0, 1.1], [84, -424, 0, 1.1], [102, -412, 0, 1], [118, -404, 1, 1], [62, -455, 1, 0.9], [118, -486, 0, 1], [20, -536, 0, 1], [36, -528, 1, 1], [-52, -432, 1, 0.9], [-74, -440, 1, 0.8], [-52, -372, 0, 0.8], [-64, -366, 1, 0.8], [-85, -250, 0, 1],
      [-262, -276, 0, 1], [-250, -270, 0, 0.9], [-192, -331, 0, 1], [-182, -326, 1, 0.9], [-296, -345, 0, 1.1], [104, -172, 0, 1.2], [112, -186, 0, 1], [172, -172, 0, 1.3], [152, -158, 0, 1], [128, -160, 1, 1], [96, -296, 1, 1.1], [100, -308, 1, 1], [212, -150, 1, 0.9], [238, -170, 1, 1], [-58, -76, 1, 0.9], [66, -404, 1, 1], [78, -520, 1, 1], [30, -512, 1, 0.9]].map(([x, z, k, s]) => ({ x, z, k, s }))].filter((s, i) => i < 8 || (!town.occupied(s.x, s.z, 0.6) && !streets.onRoad(s.x, s.z, 1)));
  for (let i = 0; i < 6000 && spots.length < 170; i++) { const x = r.range(AREA.x0 + 10, AREA.x1 - 10), z = r.range(AREA.z0 + 10, AREA.z1 - 10); if (x < -120 && z < -240 && z > -420) continue; /* no trees among the market stalls */ if (Math.hypot(x, z) > 58 && !town.occupied(x, z, 1.1) && !streets.onRoad(x, z, 2) && !streets.flat.some(q => q.tar && q.p.some((p, k) => k && nearestOn(x, z, q.p[k - 1], p).d < q.w / 2 + 15)) && !streets.deckAt(x, z) && !spots.some(s => Math.hypot(s.x - x, s.z - z) < 13)) spots.push({ x, z, k: Math.floor(r() * 3), s: r.range(0.65, 1.1) }); }
  for (const s of spots) blocks.push({ x: s.x, z: s.z, r: 0.5 });
  const farSpots = [];
  for (let i = 0; i < 16000 && farSpots.length < 3200; i++) { const a = r() * TAU, d = 175 + r() ** 0.8 * 1700, x = Math.cos(a) * d, z = Math.sin(a) * d - 150; if (inArea(x, z)) continue; if (x < 120 && d > 380 && r() < 0.55) continue; /* the thick green belt lies to the east */ if (d > 900 || (!town.occupied(x, z, 1) && !streets.onRoad(x, z, 2))) farSpots.push({ x, z, s: r.range(0.6, 1.25) * (x > 120 ? 1.3 : 1) }); }
  const trees = buildTrees(mats, spots, farSpots); trees.sortBy({ x: 0, z: 0 }); group.add(trees);

  bag.at(null);
  group.add(bag.build(mats));
  Object.values(fleets).forEach(f => f.done());

  // draw only the copies that are used
  Object.values(fleets).forEach(f => f.meshes.forEach(m => { m.count = Math.min(f.count, f.next); }));
  [...stood, ...sat, ...walk].forEach(m => { m.count = m.next; });

  // ---- movement ----
  const mat = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), tmp = new THREE.Vector3(), eu = new THREE.Euler(0, 0, 0, 'YXZ');
  const seek = (m, d) => { let i = m.at; if (m.len[i - 1] > d) i = 1; while (i < m.len.length - 1 && m.len[i] < d) i++; m.at = i; return i; };
  let sortAt = null;
  function update(dt, player, eye) {
    if (eye && (!sortAt || Math.hypot(sortAt.x - eye.x, sortAt.z - eye.z) > 12)) { sortAt = { x: eye.x, z: eye.z }; trees.sortBy(eye); }
    if (!LIFE) return;
    for (const m of movers) {
      const i = seek(m, m.d), a = m.path[i - 1], b = m.path[i], t = (m.d - m.len[i - 1]) / (m.len[i] - m.len[i - 1] || 1);
      dir.subVectors(b, a).normalize(); m.dx = dir.x; m.dz = dir.z;
      m.pos.lerpVectors(a, b, t); m.pos.x -= dir.z * m.side; m.pos.z += dir.x * m.side;
      m.yaw = m.yaw === undefined ? Math.atan2(dir.x, dir.z) : m.yaw + Math.atan2(Math.sin(Math.atan2(dir.x, dir.z) - m.yaw), Math.cos(Math.atan2(dir.x, dir.z) - m.yaw)) * Math.min(1, dt * 6);
      m.slope = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
    }
    for (const m of movers) { // brake for whatever is close ahead, but never wait for ever
      let want = m.v;
      const look = (x, y, z, size) => { const ex = x - m.pos.x, ez = z - m.pos.z, f = ex * m.dx + ez * m.dz, s = Math.abs(ex * m.dz - ez * m.dx); if (f > 0.2 && f < m.size + size + m.now * 0.7 && s < 1.15 && Math.abs(y - m.pos.y) < 2) want = Math.min(want, Math.max(0, (f - m.size - size) * 1.2)); };
      if (m.wait < 2.5) for (const o of movers) if (o !== m && Math.abs(o.pos.x - m.pos.x) < 14 && Math.abs(o.pos.z - m.pos.z) < 14) look(o.pos.x, o.pos.y, o.pos.z, o.size * 0.6);
      if (player) look(player.x, player.y, player.z, 1.4);
      m.now += THREE.MathUtils.clamp(want - m.now, -12 * dt, 3.5 * dt);
      m.wait = m.now < 0.3 ? m.wait + dt : Math.max(0, m.wait - dt * 0.8);
      m.d += m.now * dt; if (m.d >= m.total) { m.d = 0; m.at = 1; m.yaw = undefined; }
      eu.set(-m.slope, m.yaw ?? 0, 0); q.setFromEuler(eu); m.f.set(m.id, mat.compose(m.pos, q, one));
    }
    for (const w of walkers) {
      const n = w.p.length - 1; w.d += w.v * dt; if (w.d >= n || w.d < 0) { w.v = -w.v; w.d = THREE.MathUtils.clamp(w.d, 0, n - 0.01); }
      const i = Math.floor(w.d), a = w.p[i], b = w.p[Math.min(n, i + 1)], t = w.d - i, x = lerp(a.x, b.x, t), z = lerp(a.z, b.z, t), ry = a.ry + (w.v < 0 ? Math.PI : 0);
      q.setFromAxisAngle(up, ry); tmp.set(x + Math.cos(a.ry) * w.o, 0, z - Math.sin(a.ry) * w.o);
      w.q.setMatrixAt(w.k, mat.compose(tmp, q, one));
    }
    walk.forEach(m => { m.instanceMatrix.needsUpdate = true; });
    Object.values(fleets).forEach(f => f.done());
  }
  update(0.01);
  if (!LIFE) { Object.values(fleets).forEach(f => f.meshes.forEach(m => { m.visible = false; })); [...stood, ...sat, ...walk].forEach(m => { m.visible = false; }); }
  return { group, blocks, update, movers };
}
