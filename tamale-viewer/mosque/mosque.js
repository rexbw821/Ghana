// Tamale Central Mosque, modelled from the user's drone video (bay counts, arches, bands, towers, dome).
// Local axes: x = east along the long side, z = south, y = up. Footprint from OpenStreetMap: 49.8 x 30.2 m.
import * as THREE from 'three';
import { Bag, col, rng, place } from './kit.js';

export const MOSQUE = { x: -0.25, z: -0.1, turn: 0.194, length: 49.8, width: 30.2 };
const L = MOSQUE.length / 2, D = MOSQUE.width / 2;
const WHITE = col('#eceade'), CREAM = col('#dcdcc4'), LIME = col('#62aa39'), LIME2 = col('#8fc53a'), TEAL = col('#1c6b4c');
const DOME = col('#3fbf87'), LEDGE = col('#a08c62'), DARK = col('#0b0d10'), SCREEN = col('#1f4b39'), GATE = col('#1d5c3f'), FRAME = col('#f0f0ee');
const Y1 = 3.6, Y2 = 6.8, Y3 = 9.0, TOP = 10.45, ROOF = 10.05, THICK = 0.38;
const r = rng(41);

// outline of an arch-topped opening; clip flattens the top, like the third-floor windows under the parapet
function archPoints(cx, w, base, spring, rise, clip = 99, n = 22) {
  const pts = [[cx - w / 2, base], [cx + w / 2, base]];
  for (let i = 0; i <= n; i++) {
    const t = i / n * Math.PI;
    pts.push([cx + Math.cos(t) * w / 2, Math.min(spring + Math.sin(t) * rise, clip)]);
  }
  return pts;
}
const archTop = (dx, w, spring, rise, clip = 99) => Math.min(spring + rise * Math.sqrt(Math.max(0, 1 - (2 * dx / w) ** 2)), clip);
const shapeOf = pts => new THREE.Shape(pts.map(p => new THREE.Vector2(...p)));

// a wall face: s runs left to right as seen from outside, y up, z outward
function face(bag, matrix, length, bays) {
  bag.at(matrix);
  const wall = new THREE.Shape([[0, 0], [length, 0], [length, Y3], [0, Y3]].map(p => new THREE.Vector2(...p)));
  const holes = [];
  let s = 0;
  for (const bay of bays) {
    const { w, corner, g } = bay, c = s + w / 2;
    if (!bay.out) {
      const narrow = corner || w < 3.4, ow = corner ? 1.45 : Math.min(w - 0.72, 3.75);
      const third = { w: ow, base: 7.32, spring: narrow ? 8.1 : 7.42, rise: narrow ? 0.7 : 1.95, clip: 8.82 };
      const second = { w: ow, base: 4.28, spring: narrow ? 5.35 : 4.62, rise: narrow ? 0.62 : 1.5 };
      const ground = g === 'plain' ? null : corner ? { w: 1.55, base: 0.75, spring: 2.35, rise: 0.6 }
        : { w: g === 'small' ? 1.9 : ow + 0.12, base: g === 'small' ? 0.9 : 0.12, spring: g === 'small' ? 1.9 : 1.62, rise: g === 'small' ? 0.95 : 1.55 };
      for (const [k, o] of [[3, third], [2, second], [1, ground]]) {
        if (!o) continue;
        const cx = g === 'small' && k === 1 ? c - 0.6 : c;
        const pts = archPoints(cx, o.w, o.base, o.spring, o.rise, o.clip);
        holes.push(pts);
        rim(bag, cx, o);
        if (k > 1 || corner || g === 'window') windowFill(bag, cx, o, k);
        else groundFill(bag, cx, o, g);
      }
      if (g === 'small') bag.get('metal').box(c + 1, 0.1, -0.1, c + 1.9, 2.2, 0.04, col('#d8d9d4'));
    }
    // pilasters: lime at the corners and beside the projecting bay, white between ordinary bays
    const m = bag.get('mosque');
    const side = (x, green) => m.box(x - (green ? 0.24 : 0.15), 0, 0, x + (green ? 0.24 : 0.15), Y3, green ? 0.2 : 0.11, green ? LIME : WHITE, 0.4);
    if (corner) { side(s + (s === 0 ? 0.24 : 0.1), true); side(s + w - (s === 0 ? 0.1 : 0.24), true); }
    else if (s > 0 && !bay.afterCorner && !bay.out) side(s, false);
    s += w;
  }
  wall.holes = holes.map(p => new THREE.Path(p.map(q => new THREE.Vector2(...q))));
  bag.get('mosque').geo(new THREE.ExtrudeGeometry(wall, { depth: THICK, bevelEnabled: false }).translate(0, 0, -THICK), WHITE, null, 0.4);

  // bands and ledges between floors, broken where the bay projects
  const m = bag.get('mosque');
  let x = 0;
  for (const bay of [...bays, null]) {
    if (bay && !bay.out) continue;
    const end = bay ? bays.slice(0, bays.indexOf(bay)).reduce((a, b) => a + b.w, 0) : length;
    m.box(x, Y1 - 0.12, 0, end, Y1 + 0.1, 0.17, CREAM);
    m.box(x, 0, 0, end, 0.42, 0.06, col('#c9cbb6'));
    ledge(bag, x, end, Y2, 0.55);
    if (bay) x = end + bay.w;
  }
}

function ledge(bag, a, b, y, out) {
  const m = bag.get('mosque');
  m.box(a - out, y - 0.16, 0, b + out, y + 0.1, out, LIME);
  m.box(a - out, y + 0.1, 0, b + out, y + 0.13, out - 0.03, LEDGE);
  m.box(a, y - 0.5, 0, b, y - 0.16, 0.14, LIME);
}

function rim(bag, cx, o) {
  const outer = archPoints(cx, o.w + 0.24, o.base - 0.08, o.spring, o.rise + 0.12, o.clip ? o.clip + 0.1 : 99), s = shapeOf(outer);
  s.holes.push(new THREE.Path(archPoints(cx, o.w, o.base, o.spring, o.rise, o.clip).map(p => new THREE.Vector2(...p))));
  bag.get('mosque').geo(new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false }), FRAME, null, 0.4);
}

// white aluminium windows: upright bars, dark glass, and a dark arch above
function windowFill(bag, cx, o, floor) {
  const n = o.w > 3 ? 5 : o.w > 2.2 ? 4 : 2, step = o.w / n, z = -0.2;
  const transom = floor === 3 ? o.clip - 0.14 : o.spring + o.rise * 0.7, f = bag.get('mosque'), glass = bag.get('glass');
  bag.get('matte').geo(new THREE.ShapeGeometry(shapeOf(archPoints(cx, o.w, o.base, o.spring, o.rise, o.clip))), DARK, new THREE.Matrix4().makeTranslation(0, 0, -0.33));
  const top = x => Math.max(o.base + 0.15, Math.min(transom, archTop(x - cx, o.w, o.spring, o.rise, o.clip) - 0.03));
  for (let i = 0; i <= n; i++) {
    const x = cx - o.w / 2 + i * step, inner = i === 0 ? x + 0.05 : i === n ? x - 0.05 : x;
    f.box(inner - 0.055, o.base, z - 0.06, inner + 0.055, top(inner), z + 0.05, FRAME);
  }
  f.box(cx - o.w / 2, o.base, z - 0.06, cx + o.w / 2, o.base + 0.09, z + 0.07, FRAME);
  const run = Math.max(0, o.w / 2 * Math.sqrt(Math.max(0, 1 - ((transom - o.spring) / o.rise) ** 2)));
  f.box(cx - run, transom - 0.06, z - 0.06, cx + run, transom + 0.03, z + 0.05, FRAME);
  for (let i = 0; i < n; i++) {
    const a = cx - o.w / 2 + i * step + 0.05, b = a + step - 0.1, t = r.range(-0.02, 0.02), y1 = Math.min(top(a), top(b));
    const tone = r() < 0.12 ? col('#4d5a5c') : col('#12181c');
    if (r() < 0.1) continue; // slid open
    glass.quad([a, o.base + 0.09, z + t], [b, o.base + 0.09, z - t], [b, y1, z - t + r.range(-0.012, 0.012)], [a, y1, z + t], tone, 0.3);
    f.box(a, o.base + 0.66, z - 0.02, b, o.base + 0.7, z + 0.03, FRAME);
  }
}

// ground-floor arches: green mesh above a breeze-block rail, or gates and open doors onto the verandah
function groundFill(bag, cx, o, kind) {
  const m = bag.get('metal'), z = -0.24, a = cx - o.w / 2, b = cx + o.w / 2, y = x => archTop(x - cx, o.w, o.spring, o.rise) - 0.02;
  const bars = (x0, x1, from) => {
    for (let x = x0; x <= x1 + 0.01; x += 0.14) if (y(x) > from + 0.05) m.box(x - 0.014, from, z - 0.014, x + 0.014, y(x), z + 0.014, SCREEN);
    for (let h = from + 0.05; h < o.spring + o.rise; h += 0.34) {
      const half = h <= o.spring ? o.w / 2 : o.w / 2 * Math.sqrt(1 - ((h - o.spring) / o.rise) ** 2);
      m.box(Math.max(x0, cx - half), h - 0.018, z - 0.02, Math.min(x1, cx + half), h + 0.018, z + 0.02, GATE);
    }
  };
  const rail = (x0, x1) => {
    const w = bag.get('mosque'), T = 1.02;
    for (const h of [o.base, o.base + 0.42, T]) w.box(x0, h - 0.05, z, x1, h + 0.06, z + 0.17, FRAME);
    for (let x = x0; x <= x1; x += 0.21) w.box(x - 0.035, o.base, z + 0.02, x + 0.035, T, z + 0.15, WHITE);
  };
  if (kind === 'screen' || kind === 'small') { if (kind === 'screen') rail(a, b); bars(a, b, kind === 'small' ? o.base : 1.05); return; }
  const half = 0.85;
  rail(a, cx - half); rail(cx + half, b);
  bars(a, cx - half, 1.05); bars(cx + half, b, 1.05);
  for (const x of [cx - half, cx + half]) m.box(x - 0.05, o.base, z - 0.05, x + 0.05, 2.45, z + 0.05, GATE);
  m.box(cx - half, 2.38, z - 0.05, cx + half, 2.47, z + 0.05, GATE);
  for (let x = cx - half; x <= cx + half; x += 0.14) m.box(x - 0.014, 2.47, z - 0.014, x + 0.014, y(x), z + 0.014, SCREEN);
  for (const side of [-1, 1]) {
    const open = kind === 'door' ? 1.35 : 0, hinge = cx + side * half;
    const keep = bag.m;
    bag.at(keep.clone().multiply(place(hinge, 0, z, side * open)));
    const p = bag.get('metal'), w = -side * (half - 0.03), lo = Math.min(0, w), hi = Math.max(0, w);
    p.box(lo, o.base + 0.04, -0.02, hi, 2.36, 0.02, GATE);
    for (let k = 0; k < 3; k++) p.box(lo + 0.1, 0.35 + k * 0.68, 0.02, hi - 0.1, 0.9 + k * 0.68, 0.035, col('#2a7853'));
    bag.at(keep);
  }
}

// speaker horns and flood lamps along the parapet
function horn(bag, x, y, z, ry) {
  const k = place(x, y, z, ry).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
  bag.get('metal').geo(new THREE.CylinderGeometry(0.27, 0.06, 0.42, 14, 1, true), col('#8d9290'), k);
  bag.get('matte').geo(new THREE.CylinderGeometry(0.1, 0.1, 0.3, 10).translate(0, -0.3, 0), col('#5b605e'), k);
}

function crescent(bag, y, s, ry) {
  const outer = new THREE.Shape(), R = 0.5, n = 28, pts = [];
  for (let i = 0; i <= n; i++) { const t = Math.PI / 2 + 0.42 + i / n * (Math.PI * 2 - 0.84); pts.push(new THREE.Vector2(Math.cos(t) * R, Math.sin(t) * R + R)); }
  for (let i = n; i >= 0; i--) { const t = Math.PI / 2 + 0.5 + i / n * (Math.PI * 2 - 1.0); pts.push(new THREE.Vector2(Math.cos(t) * R * 0.78, Math.sin(t) * R * 0.78 + R * 1.17)); }
  outer.setFromPoints(pts);
  const g = new THREE.ExtrudeGeometry(outer, { depth: 0.07, bevelEnabled: false }).translate(0, 0, -0.035);
  bag.get('metal').geo(g, col('#e9ecea'), place(0, y, 0, ry, s));
}
function finial(bag, base, y, s) {
  bag.at(base);
  const m = bag.get('metal'), ball = (yy, q) => m.geo(new THREE.SphereGeometry(q * s, 14, 10), col('#e9ecea'), place(0, yy, 0));
  m.geo(new THREE.CylinderGeometry(0.05 * s, 0.07 * s, 1.9 * s, 8), col('#dfe4e0'), place(0, y + 0.8 * s, 0));
  ball(y + 0.3 * s, 0.24); ball(y + 0.72 * s, 0.19); ball(y + 1.05 * s, 0.14);
  crescent(bag, y + 1.3 * s, s * 0.95, Math.PI / 2 - 0.2);
}

function louvre(bag, h, w) { // the zig-zag green vents
  const d = bag.get('matte'), m = bag.get('mosque'), n = Math.round(h / 0.27);
  d.box(-w / 2, 0, -0.02, w / 2, h, 0.03, col('#2f5a34'));
  for (let i = 0; i < n; i++) m.block((i % 2 ? 1 : -1) * w * 0.07, (i + 0.5) * h / n, 0.05, w * 0.95, 0.12, 0.08, LIME, 0, 0, (i % 2 ? 1 : -1) * 0.3);
}

function tower(bag, root, x, z) {
  const base = root.clone().multiply(place(x, ROOF - 0.1, z));
  bag.at(base);
  const m = bag.get('mosque'), R = 1.5;
  m.box(-1.7, 0, -1.7, 1.7, 2.75, 1.7, WHITE, 0.4, true);
  for (let k = 0; k < 4; k++) { // little window on each side
    bag.at(base.clone().multiply(place(0, 0, 0, k * Math.PI / 2)).multiply(place(0, 0.75, 1.7)));
    bag.get('mosque').box(-0.4, -0.06, 0, 0.4, 1.36, 0.05, LIME2);
    bag.at(bag.m.clone().multiply(place(0, 0, 0.04)));
    louvre(bag, 1.3, 0.6);
  }
  bag.at(base);
  const g = bag.get('mosque');
  g.box(-2.05, 2.75, -2.05, 2.05, 3.05, 2.05, col('#8dbb48'));
  // balcony with a row of little balusters
  for (let k = 0; k < 4; k++) {
    bag.at(base.clone().multiply(place(0, 3.05, 0, k * Math.PI / 2)));
    const q = bag.get('mosque');
    q.box(-2.08, 0.4, 1.94, 2.08, 0.5, 2.08, CREAM);
    for (let i = 0; i <= 14; i++) q.box(-2.02 + i * 0.289 - 0.05, 0, 1.96, -2.02 + i * 0.289 + 0.05, 0.4, 2.06, WHITE);
  }
  bag.at(base);
  const ringAt = (y, rr) => {
    m.geo(new THREE.CylinderGeometry(rr, rr - 0.28, 0.22, 36), col('#c3cc92'), place(0, y, 0));
    m.geo(new THREE.CylinderGeometry(rr - 0.02, rr - 0.02, 0.05, 36), LEDGE, place(0, y + 0.13, 0));
  };
  m.geo(new THREE.CylinderGeometry(R, R + 0.04, 7, 40, 1, true), WHITE, place(0, 6.5, 0), 3);
  ringAt(6.35, R + 0.5); ringAt(9.95, R + 0.52);
  for (const [y, h] of [[3.55, 2.35], [6.9, 2.6]])
    for (let k = 0; k < 6; k++) {
      bag.at(base.clone().multiply(place(0, y, 0, k * Math.PI / 3 + 0.3)).multiply(place(0, 0, R)));
      louvre(bag, h, 0.42);
    }
  bag.at(base);
  // small dome, a little wider than its neck
  const pts = [];
  for (let i = 0; i <= 18; i++) { const t = i / 18; const a = t * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(0.001, Math.cos(a) * 1.55 * (1 + 0.09 * Math.sin(a * 2))), Math.sin(a) * 1.95 + (t > 0.9 ? (t - 0.9) * 1.6 : 0))); }
  bag.get('dome').geo(new THREE.LatheGeometry(pts, 40), DOME, place(0, 10.1, 0));
  finial(bag, base, 12.15, 1);
}

export function buildMosque(mats) {
  const bag = new Bag(), I = new THREE.Matrix4();
  const corner = { w: 2.9, corner: true }, row = (list, w) => list.map((g, i) => ({ w, g, afterCorner: !i }));
  const south = [corner, ...row(['gate', 'gate', 'screen', 'door', 'screen', 'gate', 'gate', 'screen', 'door', 'screen', 'gate'], 4), corner];
  const north = [corner, ...row(['screen', 'screen', 'door', 'screen', 'gate', 'gate', 'screen', 'door', 'screen', 'gate', 'screen'], 4), corner];
  const wEach = (MOSQUE.width - 5.8) / 7;
  const west = [corner, ...row(['screen', 'gate', 'screen', 'door', 'screen', 'gate', 'screen'], wEach), corner];
  const east = [corner, { w: 4.3, g: 'door', afterCorner: true }, { w: 4.3, g: 'small' }, { w: 3.2, g: 'window' }, { w: 3.2, out: true, g: 'window' },
    { w: 4.7, g: 'gate', afterCorner: true }, { w: 4.7, g: 'screen' }, corner];
  const at = (x, z, ry) => place(x, 0, z, ry);
  face(bag, at(-L, D, 0), 2 * L, south);
  face(bag, at(L, D, Math.PI / 2), 2 * D, east);
  face(bag, at(L, -D, Math.PI), 2 * L, north);
  face(bag, at(-L, -D, -Math.PI / 2), 2 * D, west);

  // the projecting bay on the east (prayer-direction) side
  bag.at(at(L, D - 14.7, Math.PI / 2)); // starts after 2.9 + 4.3 + 4.3 + 3.2
  {
    const m = bag.get('mosque'), w = 3.2, out = 0.95;
    m.box(0.02, 0, -0.4, 0.4, Y3, out, LIME); m.box(w - 0.4, 0, -0.4, w - 0.02, Y3, out, LIME);
    const wall = new THREE.Shape([[0.4, 0], [w - 0.4, 0], [w - 0.4, Y3], [0.4, Y3]].map(p => new THREE.Vector2(...p)));
    const keep = bag.m;
    bag.at(keep.clone().multiply(place(0, 0, out - 0.08)));
    for (const [k, o] of [[1, { w: 1.9, base: 0.8, spring: 2.2, rise: 0.75 }], [2, { w: 1.9, base: 4.28, spring: 5.35, rise: 0.75 }], [3, { w: 1.9, base: 7.32, spring: 8.0, rise: 0.8, clip: 8.82 }]]) {
      wall.holes.push(new THREE.Path(archPoints(w / 2, o.w, o.base, o.spring, o.rise, o.clip).map(p => new THREE.Vector2(...p))));
      rim(bag, w / 2, o); windowFill(bag, w / 2, o, k);
    }
    bag.get('mosque').geo(new THREE.ExtrudeGeometry(wall, { depth: THICK, bevelEnabled: false }).translate(0, 0, -THICK), WHITE, null, 0.4);
    bag.at(keep);
    const q = bag.get('mosque');
    q.box(-0.35, Y2 - 0.16, 0, w + 0.35, Y2 + 0.1, out + 0.45, LIME); q.box(-0.35, Y2 + 0.1, 0, w + 0.35, Y2 + 0.13, out + 0.42, LEDGE);
    q.box(-0.1, Y1 - 0.2, 0, w + 0.1, Y1 + 0.15, out + 0.12, LIME);
    q.box(-0.35, Y3, -0.5, w + 0.35, TOP, out + 0.36, LIME); q.box(-0.38, TOP, -0.5, w + 0.38, TOP + 0.06, out + 0.4, TEAL);
  }

  // parapet and roof
  bag.at(I);
  const m = bag.get('mosque'), o = 0.36, P = (x0, z0, x1, z1) => {
    m.box(x0, Y3, z0, x1, TOP, z1, LIME, 0.4); m.box(x0 - 0.04, TOP, z0 - 0.04, x1 + 0.04, TOP + 0.07, z1 + 0.04, TEAL);
  };
  P(-L - o, D - 0.05, L + o, D + o); P(-L - o, -D - o, L + o, -D + 0.05); P(L - 0.05, -D, L + o, D); P(-L - o, -D, -L + 0.05, D);
  bag.get('deck').quad([-L, ROOF, D], [L, ROOF, D], [L, ROOF, -D], [-L, ROOF, -D], col('#ffffff'), 1 / 16);
  // floors behind the windows so that nobody can see through the building, and the shaded verandah
  const inner = bag.get('matte'), dim = col('#4b4c43');
  inner.box(-L + 3.2, 0, -D + 3.2, L - 3.2, Y1, D - 3.2, dim);
  inner.box(-L + 0.3, Y1 - 0.3, -D + 0.3, L - 0.3, Y1 - 0.1, D - 0.3, col('#3a3b35'));
  bag.get('mosque').box(-L + 0.2, 0, -D + 0.2, L - 0.2, 0.12, D - 0.2, col('#a39c8c'));
  for (let i = 0; i < 12; i++) for (const s of [-1, 1]) { // inner columns
    inner.box(-L + 2.7 + i * 4, 0, s * (D - 2.9) - 0.2, -L + 3.1 + i * 4, Y1, s * (D - 2.9) + 0.2, col('#6a6b5e'));
  }
  // flood lamps and speaker horns
  for (let i = 0; i < 12; i++) for (const s of [-1, 1]) {
    const x = -L + 2.9 + i * 4;
    bag.get('metal').rod([x, TOP - 0.5, s * (D + o)], [x, TOP - 0.42, s * (D + o + 0.3)], 0.03, 0.03, col('#38423c'));
    bag.get('metal').block(x, TOP - 0.4, s * (D + o + 0.36), 0.26, 0.2, 0.12, col('#d9dccb'), 0, s * 0.5);
  }
  for (const [x, z, a] of [[L + 0.2, D + 0.2, 0.8], [L + 0.2, D + 0.2, 0], [L + 0.2, -D - 0.2, 2.3], [L + 0.2, -D - 0.2, 1.6], [-L - 0.2, D + 0.2, -0.8], [-L - 0.2, -D - 0.2, -2.3]])
    horn(bag, x, TOP + 0.35, z, a);
  // downpipes with their stains
  for (const x of [-L + 10.9, -L + 26.9, L - 6.9]) for (const s of [-1, 1]) bag.get('metal').rod([x + 0.25, 0.3, s * (D + 0.18)], [x + 0.25, Y3, s * (D + 0.18)], 0.055, 0.055, col('#b9bbae'));

  // stair heads on the roof
  for (const z of [D - 1.75, -D + 1.75]) {
    const b = bag.get('mosque');
    b.box(2, ROOF, z - 1.25, 5.3, ROOF + 2.35, z + 1.25, WHITE, 0.4);
    b.box(1.6, ROOF + 2.35, z - 1.6, 5.7, ROOF + 2.5, z + 1.6, col('#8b6a4a'));
    bag.get('metal').box(5.3, ROOF + 0.05, z - 0.5, 5.36, ROOF + 2.05, z + 0.5, col('#2f9a5b'));
  }

  // ---- the great dome ----
  const at0 = place(10.6, ROOF, 0);
  bag.at(at0);
  const d = bag.get('mosque'), R = 5.75;
  d.geo(new THREE.CylinderGeometry(R, R, 3.7, 72, 1, true), WHITE, place(0, 1.85, 0), 8);
  d.geo(new THREE.CylinderGeometry(R + 0.06, R + 0.1, 0.3, 72), CREAM, place(0, 0.15, 0));
  d.geo(new THREE.CylinderGeometry(R + 0.72, R + 0.45, 0.2, 72), CREAM, place(0, 3.75, 0));
  d.geo(new THREE.CylinderGeometry(R + 0.72, R + 0.72, 0.05, 72), LEDGE, place(0, 3.87, 0));
  for (let g = 0; g < 8; g++) for (const k of [-1, 0, 1]) {
    const door = g === 0 && k === 0;
    bag.at(at0.clone().multiply(place(0, 0, 0, g * Math.PI / 4 + k * 0.17)).multiply(place(0, door ? 0.35 : 1.9, R)));
    bag.get('mosque').box(-0.3, -0.05, -0.05, 0.3, (door ? 2.7 : 1.15) + 0.05, 0.04, col('#e4e6d4'));
    bag.at(bag.m.clone().multiply(place(0, 0, 0.03)));
    louvre(bag, door ? 2.7 : 1.15, 0.42);
  }
  bag.at(at0);
  const prof = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40, a = t * Math.PI / 2;
    prof.push(new THREE.Vector2(Math.max(0.001, 5.92 * Math.cos(a) ** 0.94 * (1 + 0.045 * Math.sin(a * 2))), 6.0 * Math.sin(a) + 0.55 * t ** 9));
  }
  const domeGeo = new THREE.LatheGeometry(prof, 96), p = domeGeo.attributes.position;
  for (let i = 0; i < p.count; i++) { // hand-plastered: faint rings and panels
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), q = 1 + 0.0035 * Math.sin(y * 7.5) + 0.0025 * Math.cos(Math.atan2(z, x) * 16);
    p.setXYZ(i, x * q, y, z * q);
  }
  domeGeo.computeVertexNormals();
  bag.get('dome').geo(domeGeo, DOME, place(0, 3.88, 0));
  // climbing rungs up one side
  for (let i = 1; i < 34; i++) {
    const v = prof[i + 1], ang = 0.35;
    bag.get('metal').block(Math.sin(ang) * (v.x + 0.1), v.y + 3.88, Math.cos(ang) * (v.x + 0.1), 0.34, 0.03, 0.12, col('#2f9e6c'), ang);
  }
  bag.get('metal').geo(new THREE.CylinderGeometry(0.16, 0.22, 1.5, 14), col('#2f9e6c'), place(0, 10.9, 0));
  finial(bag, at0, 11.5, 1.45);

  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) tower(bag, I, x * (L - 1.75), z * (D - 1.75));

  bag.at(null);
  const group = bag.build(mats);
  group.position.set(MOSQUE.x, 0, MOSQUE.z);
  group.rotation.y = MOSQUE.turn;
  return group;
}
// mosque coordinates -> world
export function mosquePoint(u, v) {
  const c = Math.cos(MOSQUE.turn), s = Math.sin(MOSQUE.turn);
  return { x: MOSQUE.x + u * c + v * s, z: MOSQUE.z - u * s + v * c };
}
