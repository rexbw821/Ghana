// The buildings around the mosque. Footprints are real (OpenStreetMap); roofs of the closest ones follow the
// drone video, the rest take their roof colour from the satellite picture. Doors, windows and shop names are invented.
import * as THREE from 'three';
import { AREA, inArea, Bag, col, rng, place, clamp } from './kit.js';
import { nearestOn } from './streets.js';

export const ROOFS = {
  terracotta: '#a4675b', moss: '#8d9f7d', slate: '#7d7f88', rust: '#b17f59', brown: '#6b3c2e', sand: '#c9ae8a', peach: '#cf9d78', olive: '#a39b87', cream: '#d2cbb6', pale: '#c6d4da', paleblue: '#b3cbd9', silver: '#aab4ba', grey: '#8d938e', white: '#dde1e2', red: '#8e2f2c', green: '#2c6b55', blue: '#6f93ad',
};
const WALLS = ['#d8c49c', '#e4dac4', '#cfa779', '#c8b99b', '#dfd3b5', '#b9a88c', '#e0c886', '#c9d0c4', '#d9b79a', '#a9b6a6', '#bfa183', '#e6e0d2'];
const DOORS = ['#2f6b4d', '#1f4f7a', '#7b3a26', '#4b5a5f', '#35735c', '#8a6a3a', '#2a5f86', '#6d2f2a'];
const TRIM = ['#7d3b2a', '#3f7d58', '#2f6c94', '#8e8266', '#c9b037', '#ece6d6'];
// closest neighbours, read off the video: floors, roof, wall colours, hipped or gabled, balcony
const KNOWN = {
  // north of the mosque
  '155694720': { floors: 3, roof: 'red', wall: '#a8957c', walls: ['#2f7d55', '#c9a640', '#cdbfa4'], hip: 1, balcony: 1, gallery: 1, tile: 1, trim: '#c58a92' },
  '155694590': { floors: 1, roof: 'pale', wall: '#a98a68', hip: 1, open: 1, h: 4.2 },
  '155694821': { floors: 1, roof: 'cream', wall: '#c9b04f', hip: 0, patch: 1 },
  '155694817': { floors: 1, roof: 'rust', wall: '#c8b183', hip: 1, patch: 1 },
  '155694598': { floors: 1, roof: 'grey', wall: '#cdb24e', hip: 1, h: 3.8 },
  '155694639': { floors: 1, roof: 'pale', wall: '#d8c9a2', hip: 1 },
  '155694764': { floors: 1, roof: 'silver', wall: '#cdbd98', hip: 1, patch: 1 },
  '155694617': { floors: 1, roof: 'sand', wall: '#cbb48a', hip: 0, patch: 1 },
  // the big yellow L with the pale blue roof, and the white block with the red window band opposite
  '155694629': { floors: 3, roof: 'paleblue', wall: '#d3bd78', hip: 1, trim: '#b39a5c', pitch: 0.26 },
  '155694840': { floors: 3, roof: 'cream', wall: '#e4ddd2', walls: ['#8d8377', '#e4ddd2', '#b8434f'], hip: 1, open: 1, trim: '#efe9df', balcony: 1, pitch: 0.26 },
  '155694814': { clear: [[0.5, 12.4]], clearMin: 20, floors: 3, flat: 1, arch: 1, wall: '#cdb48c', roofc: '#8a7a66', trim: '#a8493a', open: 1 },
  '155694780': { floors: 1, roof: 'sand', wall: '#a88b60', hip: 0, patch: 1 },
  '154064446': { clear: [[0.5, 13.4]], clearMin: 20, floors: 2, roof: 'green', wall: '#86c4dc', hip: 1, trim: '#e8eef0', balcony: 1, pitch: 0.2 },
  '154064623': { floors: 2, flat: 1, wall: '#d9dfe0', roofc: '#cbbfa3', trim: '#3f74b5', open: 1 },
  '154064608': { floors: 2, roof: 'green', second: 'grey', wall: '#b8792c', hip: 0, trim: '#8a4a22', pitch: 0.16 },
  'extra-green': { floors: 3, roof: 'green', wall: '#c99a35', hip: 1, trim: '#9a5426', balcony: 1 },
  '155694752': { clear: [[0.5, 11.4]], clearMin: 18, floors: 2, flat: 1, wall: '#eceff0', walls: ['#eceff0', '#dfe9ee'], roofc: '#8f8172', trim: '#4aa3cf', open: 1 },
  // east, across the forecourt road
  '155694652': { floors: 1, roof: 'rust', wall: '#b39a75', hip: 0, patch: 1, h: 3.2 },
  '155694812': { floors: 1, roof: 'pale', wall: '#c3cdc9', hip: 1, open: 1, h: 4 },
  '155694783': { floors: 1, roof: 'peach', wall: '#c2a983', hip: 1, patch: 2 },
  '155694826': { floors: 1, roof: 'olive', wall: '#b9a57e', hip: 0, h: 3.6, second: 'white' },
  '155694820': { floors: 1, roof: 'peach', wall: '#a5775a', hip: 0, patch: 1 },
  '155694636': { floors: 2, roof: 'red', wall: '#97826d', hip: 1, tile: 1, trim: '#8a7a68', h: 3.6 },
  '155694831': { floors: 2, roof: 'brown', wall: '#b59650', hip: 1, trim: '#8a6f3c', patch: 1 },
  '565410043': { clear: [[0.5, 9]], clearMin: 6, h: 3.4, floors: 1, roof: 'red', wall: '#dccdb0', hip: 1, tile: 1 },
  // the market side to the south: patched and striped sheets
  '155849847': { floors: 1, roof: 'sand', wall: '#c4b08c', hip: 0, patch: 2, second: 'silver' },
  '155849967': { floors: 1, roof: 'olive', wall: '#1f5b40', hip: 0, patch: 1, h: 3.3 },
  '155849942': { floors: 1, roof: 'silver', wall: '#8fa39a', hip: 0, h: 3.6 },
  '155849862': { floors: 1, roof: 'rust', wall: '#b9a27c', hip: 0, patch: 2 },
  '155850065': { floors: 1, roof: 'rust', wall: '#b89f7b', hip: 0, stripes: 1 },
  '155849855': { floors: 1, roof: 'pale', wall: '#a99474', hip: 0, stripes: 1 },
  '155850097': { floors: 1, roof: 'brown', wall: '#b29a78', hip: 1, patch: 2 },
  '155849964': { floors: 1, roof: 'brown', wall: '#a98f6c', hip: 0, patch: 1 },
};
// the wider area, keyed by the last five digits of the map number; shapes and roofs from the satellite picture
const WIDER = {
  '69011': { floors: 2, roof: 'sand', wall: '#dccb9f', hip: 0, h: 3.5, pitch: 0.1, over: 0.3, trim: '#8d7a52', plain: 1 },
  '68992': { floors: 2, flat: 1, wall: '#ddcda2', roofc: '#c9b891', h: 3.2, trim: '#8d7a52', plain: 1 },
  '69097': { floors: 1, roof: 'peach', wall: '#d6c08f', hip: 0, h: 4.6, pitch: 0.13, plain: 1 },
  '68933': { floors: 2, flat: 1, glassy: 1, wall: '#d3d8db', roofc: '#9fa9ad', h: 4.2, trim: '#1d3f8f' },
  '68959': { floors: 2, flat: 1, glassy: 1, wall: '#ece6dc', roofc: '#c4c0b6', h: 3.9, trim: '#a5183c' },
  '68974': { floors: 1, flat: 1, wall: '#ddd3bd', roofc: '#d2cbb8', h: 4, plain: 1 }, '68930': { floors: 2, flat: 1, wall: '#ddd4c0', roofc: '#d5ceb9', plain: 1 },
  '10042': { floors: 1, roof: 'pale', wall: '#cfc7b4', hip: 1, h: 5, pitch: 0.2 }, '69040': { floors: 1, roof: 'white', wall: '#d9d3c4' },
  // market side: long red-roofed stores by the overhead, and the big hall on Telecom Road
  '63701': { floors: 2, roof: 'terracotta', tile: 1, wall: '#d9d0be', hip: 0, open: 1, trim: '#8d5a50', over: 1.1, pitch: 0.36 },
  '51434': { floors: 2, roof: 'terracotta', tile: 1, wall: '#d9d0be', hip: 0, open: 1, trim: '#8d5a50', over: 1.1, pitch: 0.36 },
  '63722': { floors: 2, roof: 'terracotta', tile: 1, wall: '#d3d7d8', hip: 1, over: -0.5, parapet: 1, open: 1, trim: '#e8eaea', frame: '#74283a', pitch: 0.34 },
  '51432': { floors: 2, roof: 'terracotta', tile: 1, wall: '#d3d7d8', hip: 1, over: -0.5, parapet: 1, open: 1, trim: '#e8eaea', frame: '#74283a', pitch: 0.34 },
  '63759': { floors: 2, flat: 1, wall: '#eef0ef', roofc: '#b8a99c', trim: '#dfe2e2', frame: '#2a2f33', plain: 1, solid: 1 },
  '63698': { floors: 1, roof: 'terracotta', tile: 1, wall: '#e2e4da', hip: 1, open: 1, pitch: 0.2, trim: '#1f7a52', clear: [[0.36, 14], [0.72, 16]] },
  // north-east side of Gbewaa High Street
  '64669': { floors: 2, roof: 'white', wall: '#bcdeeb', hip: 0, pitch: 0.08, trim: '#f0f4f5', open: 1, over: 0.4, balcony: 1 }, '64656': { floors: 3, roof: 'terracotta', tile: 1, wall: '#ece4d8', hip: 1, balcony: 1, open: 1, trim: '#f2eee6', arch: 1, pitch: 0.3 },
  '154064621': { floors: 2, roof: 'red', tile: 1, wall: '#d6c3a6', hip: 0 }, '64506': { floors: 2, roof: 'cream', wall: '#dccfaa', hip: 0, pitch: 0.12, open: 1, vents: 1, trim: '#f0ece2' },
  '64651': { floors: 2, roof: 'cream', wall: '#eef0ef', hip: 0, pitch: 0.06, over: 0.4, glassy: 1, trim: '#c8323a' }, '64540': { floors: 1, flat: 1, wall: '#cfc8b8', roofc: '#8a9088' },
  '64434': { clear: [[0.5, 11]], clearMin: 8, floors: 2, roof: 'slate', wall: '#f1f1ec', hip: 1, trim: '#c9ccca', pitch: 0.3, frame: '#26352f' }, '64661': { floors: 2, roof: 'cream', wall: '#d8cbb0', hip: 0 }, '64531': { floors: 2, roof: 'white', wall: '#d9d5ca', hip: 0, pitch: 0.1 },
  '64522': { floors: 1, roof: 'silver', wall: '#b9b7ab', hip: 0, h: 5, pitch: 0.14 }, '64533': { floors: 1, roof: 'sand', wall: '#cbb994', hip: 0, h: 5.5, pitch: 0.16 }, '64673': { floors: 2, roof: 'cream', wall: '#c9ba98', hip: 0, pitch: 0.14 },
  '64550': { floors: 1, roof: 'brown', wall: '#bda37c', hip: 0, h: 4.6, pitch: 0.2 }, '64542': { floors: 1, roof: 'sand', wall: '#c9b48c', hip: 0, h: 4.4, pitch: 0.2 }, '64458': { floors: 1, roof: 'moss', wall: '#cdbd97', hip: 0 },
  '64671': { yard: 1 }, '64475': { yard: 1 }, '553573332': { floors: 1, roof: 'rust', wall: '#bfa57c', hip: 1 }, '553573333': { floors: 1, roof: 'rust', wall: '#bfa57c', hip: 0, patch: 1 },
  '553573330': { floors: 4, roof: 'slate', wall: '#a7a29a', hip: 1, raw: 1, pitch: 0.2, over: 0.2 }, '553573329': { floors: 2, flat: 1, wall: '#8c7c69', roofc: '#5d5148', raw: 1 },
  // banks on the edges: the round GCB with its striped cone roof, NIB and First Atlantic by the market's west gate
  '50272': { floors: 2, cone: 1, glassy: 1, wall: '#f1ecdd', trim: '#e6a51b' }, '63679': { floors: 2, roof: 'cream', wall: '#eceef0', hip: 1, trim: '#27459c', glassy: 1, pitch: 0.2 },
  '07911': { floors: 2, flat: 1, wall: '#e7e5ea', roofc: '#c3bfc6', h: 3.6, trim: '#5a2a78', open: 1, clear: [[0.5, 12]], clearMin: 8 },
  // Bank Road and Melcom
  '50366': { floors: 2, flat: 1, wall: '#d6cbb5', roofc: '#d6c8a6', h: 4.4, trim: '#c0161f', plain: 1 }, '94023': { floors: 2, roof: 'pale', wall: '#e6e8ea', hip: 0, h: 3.9, pitch: 0.12, glassy: 1, trim: '#1f4fa0', over: 0.3 },
  '94024': { floors: 2, roof: 'cream', wall: '#d9d2c2', hip: 0, h: 3.8, pitch: 0.1, open: 1, over: 0.3, balcony: 1 }, '94020': { floors: 1, roof: 'white', wall: '#cbbd9d', hip: 0 },
  '50337': { floors: 2, roof: 'moss', wall: '#dcd6c6', hip: 1, pitch: 0.34, glassy: 1, trim: '#6d6a58' }, '50334': { floors: 1, roof: 'moss', wall: '#d8d0ba', hip: 0, h: 4.2, plain: 1 },
  '50268': { floors: 2, flat: 1, glassy: 1, wall: '#f3f4f1', roofc: '#e6e0cf', trim: '#7fb9c9' }, '50345': { floors: 1, roof: 'white', wall: '#d4ccba', hip: 0, h: 5.4, pitch: 0.12, open: 1 },
  '50311': { floors: 2, roof: 'sand', wall: '#cdb994', hip: 0, balcony: 1, pitch: 0.16 }, '50389': { floors: 2, roof: 'sand', fresh: 1, wall: '#d9cfae', walls: ['#2b78b8', '#d9cfae'], hip: 1, open: 1, trim: '#8e8a78', frame: '#6d4f33', over: 0.9, pitch: 0.2, patch: 1 }, '50392': { floors: 1, roof: 'peach', wall: '#c4ac83', hip: 0 },
  '50374': { floors: 2, roof: 'sand', fresh: 1, wall: '#cfd4cc', walls: ['#2b78b8', '#d4d3bf'], hip: 1, open: 1, trim: '#8e8a78', frame: '#6d4f33', over: 0.9, pitch: 0.2, patch: 1 }, '553573328': { floors: 1, roof: 'silver', wall: '#c4b796', hip: 1 }, '73327': { floors: 1, roof: 'grey', wall: '#c4b796', hip: 1 },
  '59200': { canopy: '#d9571f', tiled: 1 }, '59593': { floors: 1, roof: 'terracotta', tile: 1, wall: '#6f7175', hip: 1, trim: '#d9571f', plain: 1, edge: '#d9571f', over: 0.5 }, '94701': { canopy: '#e2661e' }, '59594': { floors: 1, roof: 'terracotta', tile: 1, wall: '#6f7175', hip: 1, trim: '#d9571f', plain: 1, edge: '#d9571f', over: 0.5 }, '69140': { floors: 1, roof: 'cream', wall: '#d8cba8', hip: 1, pitch: 0.42, vents: 1, trim: '#a08a5c' },
  '59595': { floors: 4, flat: 1, wall: '#a88358', roofc: '#c9bb9b', trim: '#6b4b30', shades: 1, plain: 1, lock: 2.9 },
};
// rows of lock-up stalls inside the Central Market
const isStalls = b => { const m = /^553573(\d{3})$/.exec(b.id); return m && +m[1] >= 335 && +m[1] <= 383 && !(+m[1] >= 352 && +m[1] <= 354); };
// the green-roofed corner block is missing from the map; the measured heights show it
const GREEN = { at: [70, -164], look: { floors: 2, roof: 'green', wall: '#c99a35', hip: 0, trim: '#9a5426', balcony: 1, open: 1, pitch: 0.16 } };
const FRESH = new Set(['moss', 'slate', 'pale', 'paleblue', 'white', 'cream']), PATCHES = ['#5e3227', '#d2bc9a', '#b98156', '#93978f', '#b7c1c6', '#6d3c2c'];
const inPoly = (x, z, p) => {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++)
    if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  return c;
};

// Cover a squarish outline (with courtyards) by overlapping rectangles, so each wing gets its own pitched roof.
function wings(poly, holes) {
  let best = 0, turn = 0;
  poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l > best) { best = l; turn = Math.atan2(q[1] - p[1], q[0] - p[0]); } });
  const c = Math.cos(turn), s = Math.sin(turn), rot = p => [p[0] * c + p[1] * s, -p[0] * s + p[1] * c];
  const P = poly.map(rot), H = holes.map(h => h.map(rot));
  const lines = k => {
    const v = [...P, ...H.flat()].map(p => p[k]).sort((a, b) => a - b), out = [];
    for (let i = 0; i < v.length;) { let j = i, t = 0; while (j < v.length && v[j] - v[i] < 1.5) t += v[j++]; out.push(t / (j - i)); i = j; }
    return out;
  };
  const xs = lines(0), ys = lines(1), nx = xs.length - 1, ny = ys.length - 1;
  if (nx < 1 || ny < 1 || nx * ny > 220) return null;
  const inside = [], done = [];
  let cells = 0;
  for (let i = 0; i < nx; i++) { inside[i] = []; done[i] = []; for (let j = 0; j < ny; j++) {
    let hits = 0;
    for (const u of [0.12, 0.5, 0.88]) for (const v of [0.12, 0.5, 0.88]) { const x = xs[i] + (xs[i + 1] - xs[i]) * u, y = ys[j] + (ys[j + 1] - ys[j]) * v; if (inPoly(x, y, P) && !H.some(h => inPoly(x, y, h))) hits++; }
    inside[i][j] = hits > 5; if (inside[i][j]) cells++; } }
  const all = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) if (inside[i][j]) {
    let top = ny;
    for (let a = i; a < nx && inside[a][j]; a++) {
      let b = j; while (b < top && inside[a][b]) b++;
      top = b;
      all.push([i, j, a + 1, b, (xs[a + 1] - xs[i]) * (ys[b] - ys[j])]);
    }
  }
  all.sort((a, b) => b[4] - a[4]);
  const out = [];
  for (const [a, b, d, e] of all) {
    let fresh = 0;
    for (let i = a; i < d; i++) for (let j = b; j < e; j++) if (!done[i][j]) fresh++;
    if (!fresh) continue;
    for (let i = a; i < d; i++) for (let j = b; j < e; j++) if (!done[i][j]) { done[i][j] = true; cells--; }
    out.push({ x0: xs[a], y0: ys[b], x1: xs[d], y1: ys[e] });
    if (!cells || out.length > 7) break;
  }
  return { turn, c, s, rects: out };
}

// pitched roof over one rectangle of the turned frame; returns ridge height
function pitched(bag, mat, rect, frame, y, color, { hip, over, pitch, far, patch = 0, stripes = 0, r = null, edge = null }) {
  const rand = r;
  let { x0, y0, x1, y1 } = rect;
  const flip = y1 - y0 > x1 - x0;
  const W = Math.min(x1 - x0, y1 - y0), rise = (W / 2 + over) * pitch;
  x0 -= over; y0 -= over; x1 += over; y1 += over;
  const to = (a, b, h) => { const [p, q] = flip ? [b, a] : [a, b]; return [p * frame.c - q * frame.s, h, p * frame.s + q * frame.c]; };
  const [a0, a1, b0, b1] = flip ? [y0, y1, x0, x1] : [x0, x1, y0, y1], m = (b0 + b1) / 2, half = (b1 - b0) / 2;
  const in_ = hip ? Math.min(half, (a1 - a0) / 2 - 0.05) : 0, w = bag.get(mat), e = y - over * pitch * 0.4, t = e + rise;
  const us = 1 / 0.92, vs = 1 / 3;
  const slope = (p, q, r, s) => { // eave p-q, ridge r-s; the corrugation runs down the slope
    const l = Math.hypot(q[0] - p[0], q[2] - p[2]), d = Math.hypot(half, rise);
    const ux = (q[0] - p[0]) / l, uz = (q[2] - p[2]) / l, u = v => ((v[0] - p[0]) * ux + (v[2] - p[2]) * uz) * us;
    let nx = -uz * rise, ny = half, nz = ux * rise; const n = Math.hypot(nx, ny, nz);
    // point the normal away from the ridge
    if ((r[0] - p[0]) * nx + (r[2] - p[2]) * nz > 0) { nx = -nx; nz = -nz; }
    nx /= n; ny /= n; nz /= n;
    const pts = [[p, 0], [q, 0], [r, d * vs], [p, 0], [r, d * vs], [s, d * vs]];
    const cr = (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]);
    for (const k of cr > 0 ? [0, 1, 2, 3, 4, 5] : [0, 2, 1, 3, 5, 4]) w.vert(...pts[k][0], nx, ny, nz, u(pts[k][0]), pts[k][1], color);
    if (far || !(patch || stripes)) return;
    // odd sheets nailed over the old ones: x along the eave, v up the slope
    const o = [(p[0] + q[0]) / 2, p[1], (p[2] + q[2]) / 2], ax = r[0] - o[0], az = r[2] - o[2], al = ax * ux + az * uz, up = [ax - al * ux, r[1] - p[1], az - al * uz];
    const sheet = (x0, x1, v0, v1, c, lift) => {
      const at = (x, v) => [p[0] + ux * x + up[0] * v + nx * lift, p[1] + up[1] * v + ny * lift, p[2] + uz * x + up[2] * v + nz * lift], k = [[x0, v0], [x1, v0], [x1, v1], [x0, v1]];
      for (const j of cr > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) w.vert(...at(...k[j]), nx, ny, nz, k[j][0] * us, k[j][1] * d * vs, c);
    };
    if (stripes) { let i = 0; for (let x = in_ + 0.05; x < l - in_ - 0.8;) { const q2 = Math.min(rand.range(0.85, 1.9), l - in_ - x); sheet(x, x + q2, 0.01, 0.99, col(i++ % 2 ? '#d6c09c' : '#5c3024').multiplyScalar(rand.range(0.85, 1.1)), 0.03); x += q2; if (rand() < 0.25) x += 0.9; } return; }
    const count = Math.round(l * d / 11 * patch);
    for (let i = 0; i < count; i++) {
      const v0 = rand() < 0.5 ? 0.01 : rand.range(0.1, 0.55), v1 = Math.min(0.98, v0 + rand.range(0.3, 0.75)), sw = Math.round(rand.range(1, 4.4)) * 0.85, lo = in_ * v1 + 0.05, hi = l - in_ * v1 - sw;
      if (hi > lo) { const x = rand.range(lo, hi); sheet(x, x + sw, v0, v1, col(rand.pick(PATCHES)).multiplyScalar(rand.range(0.85, 1.1)), 0.03 + (i % 4) * 0.007); }
    }
  };
  const R0 = to(a0 + in_, m, t), R1 = to(a1 - in_, m, t);
  slope(to(a0, b0, e), to(a1, b0, e), R1, R0);
  slope(to(a1, b1, e), to(a0, b1, e), R0, R1);
  if (hip) {
    const tri = (p, q, r) => {
      const l = Math.hypot(q[0] - p[0], q[2] - p[2]), ux = (q[0] - p[0]) / l, uz = (q[2] - p[2]) / l;
      let nx = -uz * rise, nz = ux * rise; if ((r[0] - p[0]) * nx + (r[2] - p[2]) * nz > 0) { nx = -nx; nz = -nz; }
      const n = Math.hypot(nx, in_, nz), cr = (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]);
      const v = [[p, 0, 0], [q, l * us, 0], [r, l * us / 2, Math.hypot(in_, rise) * vs]];
      for (const k of cr > 0 ? [0, 1, 2] : [0, 2, 1]) w.vert(...v[k][0], nx / n, in_ / n, nz / n, v[k][1], v[k][2], color);
    };
    tri(to(a1, b0, e), to(a1, b1, e), R1); tri(to(a0, b1, e), to(a0, b0, e), R0);
  }
  if (!far) {
    const capC = color.clone().multiplyScalar(0.8);
    w.rod([R0[0], R0[1] + 0.02, R0[2]], [R1[0], R1[1] + 0.02, R1[2]], 0.09, 0.09, capC, 6);
    if (hip) for (const [p, q] of [[to(a0, b0, e), R0], [to(a0, b1, e), R0], [to(a1, b0, e), R1], [to(a1, b1, e), R1]]) w.rod(p, q, 0.07, 0.07, capC, 5);
    // fascia boards under the eaves
    const f = bag.get('wood'), k = col(edge ?? '#6a5a48'), deepEdge = edge ? 0.42 : 0.17;
    for (const [p, q] of [[to(a0, b0, e), to(a1, b0, e)], [to(a0, b1, e), to(a1, b1, e)], ...(hip ? [[to(a0, b0, e), to(a0, b1, e)], [to(a1, b0, e), to(a1, b1, e)]] : [])]) {
      const l = Math.hypot(q[0] - p[0], q[2] - p[2]);
      f.block((p[0] + q[0]) / 2, e - 0.1, (p[2] + q[2]) / 2, l, deepEdge, 0.05, k, Math.atan2(-(q[2] - p[2]), q[0] - p[0]));
    }
  }
  return { R0, R1, t, e, gable: hip ? null : [[to(a0 + over, b0 + over, y), to(a0 + over, b1 - over, y), to(a0 + over, m, t - over * pitch * 0.2)], [to(a1 - over, b1 - over, y), to(a1 - over, b0 + over, y), to(a1 - over, m, t - over * pitch * 0.2)]] };
}

// a wall from a to b (outside on the right-hand side of travel handled by `matrix`), with recessed openings
function wall(bag, len, y0, y1, openings, color, base) {
  const w = bag.get('plaster'), us = 0.35;
  let s = 0;
  const piece = (a, b, lo, hi) => { if (b - a > 0.01 && hi - lo > 0.01) w.quad([a, lo, 0], [b, lo, 0], [b, hi, 0], [a, hi, 0], color, us, us, a * us, lo * us); };
  for (const o of openings) {
    piece(s, o.a, y0, y1); piece(o.a, o.b, y0, o.lo); piece(o.a, o.b, o.hi, y1);
    const d = -0.2, k = color.clone().multiplyScalar(0.9);
    w.quad([o.a, o.lo, 0], [o.a, o.lo, d], [o.a, o.hi, d], [o.a, o.hi, 0], k, us); w.quad([o.b, o.lo, d], [o.b, o.lo, 0], [o.b, o.hi, 0], [o.b, o.hi, d], k, us);
    w.quad([o.a, o.hi, d], [o.b, o.hi, d], [o.b, o.hi, 0], [o.a, o.hi, 0], k, us); w.quad([o.a, o.lo, 0], [o.b, o.lo, 0], [o.b, o.lo, d], [o.a, o.lo, d], k, us);
    s = o.b;
  }
  piece(s, len, y0, y1);
  if (base) w.box(0, 0, 0, len, 0.35, 0.05, base, us, true);
}

function fillVent(bag, o) { const m = bag.get('matte'); m.quad([o.a, o.lo, -0.15], [o.b, o.lo, -0.15], [o.b, o.hi, -0.15], [o.a, o.hi, -0.15], col('#1c1814')); for (let y = o.lo + 0.12; y < o.hi; y += 0.18) bag.get('plaster').quad([o.a, y, -0.06], [o.b, y, -0.06], [o.b, y + 0.06, -0.02], [o.a, y + 0.06, -0.02], col('#b7a986')); }
// a round head on a square opening, with a raised rim
function archTop(bag, o, wall, trim) {
  const r = (o.b - o.a) / 2, k = place((o.a + o.b) / 2, o.hi - 0.02, 0.012);
  bag.get('matte').geo(new THREE.CircleGeometry(r, 18, 0, Math.PI), col('#17130f'), k);
  bag.get('plaster').geo(new THREE.RingGeometry(r, r + 0.16, 18, 1, 0, Math.PI), trim, place((o.a + o.b) / 2, o.hi - 0.02, 0.04), 0.3);
}
function fillWindow(bag, o, r, trim, frameColour) {
  const z = -0.15, f = bag.get('metal'), w = o.b - o.a, h = o.hi - o.lo, frame = frameColour ? col(frameColour) : r() < 0.5 ? col('#e9e7e0') : col('#5b4632');
  bag.get('plaster').box(o.a - 0.12, o.lo - 0.1, 0, o.b + 0.12, o.lo, 0.12, trim, 0.4);
  if (r() < 0.45) bag.get('plaster').box(o.a - 0.2, o.hi + 0.02, 0, o.b + 0.2, o.hi + 0.12, 0.42, trim, 0.4); // shade slab
  if (r() < 0.5) { // glass louvre blades, the usual Ghana window
    bag.get('matte').quad([o.a, o.lo, -0.19], [o.b, o.lo, -0.19], [o.b, o.hi, -0.19], [o.a, o.hi, -0.19], col('#14110f'));
    const g = bag.get('glass'), n = Math.round(h / 0.2), t = col('#5d6b69');
    for (let i = 0; i < n; i++) { const y = o.lo + i * h / n; g.quad([o.a, y, z + 0.06], [o.b, y, z + 0.06], [o.b, y + 0.175, z - 0.02], [o.a, y + 0.175, z - 0.02], t); }
  } else bag.get('glass').quad([o.a, o.lo, z], [o.b, o.lo, z], [o.b, o.hi, z], [o.a, o.hi, z], col('#141a1d'));
  const n = Math.max(2, Math.round(w / 0.6));
  for (let i = 0; i <= n; i++) { const x = o.a + i * w / n; f.slab(x - 0.03, o.lo, z - 0.03, x + 0.03, o.hi, z + 0.09, frame); }
  f.slab(o.a, o.lo, z - 0.03, o.b, o.lo + 0.06, z + 0.09, frame); f.slab(o.a, o.hi - 0.06, z - 0.03, o.b, o.hi, z + 0.09, frame);
  if (r() < 0.35) for (let x = o.a + 0.1; x < o.b; x += 0.15) f.quad([x - 0.011, o.lo, 0.01], [x + 0.011, o.lo, 0.01], [x + 0.011, o.hi, 0.01], [x - 0.011, o.hi, 0.01], col('#3a3a38')); // burglar bars
}
function fillPane(bag, o, trim) {
  const f = bag.get('metal'), g = bag.get('glass'), z = -0.14, k = col('#3d464c'), n = 2, w = (o.b - o.a) / n;
  for (let i = 0; i < n; i++) g.quad([o.a + i * w, o.lo, z + (i % 2) * 0.006], [o.a + (i + 1) * w, o.lo, z], [o.a + (i + 1) * w, o.hi, z + (i % 2) * 0.01], [o.a + i * w, o.hi, z], col('#1b2a35'));
  for (let i = 0; i <= n; i++) f.slab(o.a + i * w - 0.035, o.lo, z - 0.02, o.a + i * w + 0.035, o.hi, z + 0.08, k);
  for (const y of [o.lo, o.lo + (o.hi - o.lo) * 0.68, o.hi - 0.06]) f.slab(o.a, y, z - 0.02, o.b, y + 0.06, z + 0.08, k);
  bag.get('plaster').box(o.a - 0.14, o.hi + 0.06, 0, o.b + 0.14, o.hi + 0.14, 0.35, trim, 0.4);
}
function rawHole(bag, o) { bag.get('matte').quad([o.a, o.lo, -0.19], [o.b, o.lo, -0.19], [o.b, o.hi, -0.19], [o.a, o.hi, -0.19], col('#1a1715')); } // unfinished: bare openings
function fillDoor(bag, o, r, open) {
  const m = bag.get('metal'), c = col(r.pick(DOORS)), w = o.b - o.a, z = -0.14;
  if (open) { // a shop with its doors folded back: dark inside, stock on shelves
    const d = -1.7, q = bag.get('matte'), inside = col('#2c241d');
    q.quad([o.a, o.lo, d], [o.b, o.lo, d], [o.b, o.hi, d], [o.a, o.hi, d], inside);
    q.quad([o.a, o.lo, -0.2], [o.a, o.lo, d], [o.a, o.hi, d], [o.a, o.hi, -0.2], inside); q.quad([o.b, o.lo, d], [o.b, o.lo, -0.2], [o.b, o.hi, -0.2], [o.b, o.hi, d], inside);
    q.quad([o.a, o.lo + 0.01, -0.2], [o.b, o.lo + 0.01, -0.2], [o.b, o.lo + 0.01, d], [o.a, o.lo + 0.01, d], col('#5b4a3a'));
    q.quad([o.a, o.hi, d], [o.b, o.hi, d], [o.b, o.hi, -0.2], [o.a, o.hi, -0.2], inside);
    for (let k = 0; k < 4; k++) {
      const y = o.lo + 0.45 + k * 0.45;
      bag.get('wood').box(o.a + 0.05, y - 0.03, d, o.b - 0.05, y, d + 0.4, col('#8a6b48'));
      for (let x = o.a + 0.15; x < o.b - 0.15; x += r.range(0.16, 0.36))
        { const t = y + r.range(0.12, 0.34), k = col(r.pick(['#8e3a2c', '#b8923a', '#3b617f', '#4b7257', '#d0cabb', '#6a4a6e', '#a0643a', '#b9b4a6'])).multiplyScalar(0.7); q.quad([x, y, d + 0.3], [x + 0.13, y, d + 0.3], [x + 0.13, t, d + 0.3], [x, t, d + 0.3], k); q.quad([x, t, d + 0.3], [x + 0.13, t, d + 0.3], [x + 0.13, t, d + 0.08], [x, t, d + 0.08], k); }
    }
    for (const [x, s] of [[o.a, 1], [o.b, -1]]) {
      const keep = bag.m;
      bag.at(keep.clone().multiply(place(x, 0, 0.02, s * -1.75)));
      const p = bag.get('metal'), a = Math.min(0, s * w / 2), b = Math.max(0, s * w / 2);
      p.box(a, o.lo + 0.04, -0.02, b, o.hi - 0.04, 0.02, c);
      bag.at(keep);
    }
    return;
  }
  if (w > 2 && r() < 0.35) { // rolled-down shutter
    for (let y = o.lo; y < o.hi - 0.05; y += 0.11) m.quad([o.a, y, z + 0.03], [o.b, y, z + 0.03], [o.b, y + 0.11, z], [o.a, y + 0.11, z], c);
  } else {
    m.box(o.a, o.lo, z - 0.03, o.b, o.hi, z, c);
    const n = w > 1.4 ? 2 : 1, k = c.clone().multiplyScalar(1.25);
    for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) {
      const a = o.a + i * w / n + 0.1, h = (o.hi - o.lo - 0.2) / 3;
      m.slab(a, o.lo + 0.12 + j * h, z, a + w / n - 0.2, o.lo + j * h + h, z + 0.025, k);
    }
    m.box((o.a + o.b) / 2 - 0.02, o.lo, z, (o.a + o.b) / 2 + 0.02, o.hi, z + 0.04, c.clone().multiplyScalar(0.6));
  }
}

const NAMES = ['AL-BARKA CHOP BAR|Rice · TZ · Tuo · Soup', 'ZAACHI FABRICS|Smocks & Kente', 'NORTHERN STAR ELECTRICALS|Fans · Cables · Bulbs', 'SAVANNAH PHONES|Repairs & Accessories', 'WUNI ENTERPRISE|General Goods',
  'DAGBON SMOCKS|Hand woven', 'BABA IDDRISU TAILORING|Kaftan · Jalabia', 'PEACE PHARMACY|Open Daily', 'SHEA GOLD COSMETICS|Pure Shea Butter', 'KALADAN SPARE PARTS|Motor · Tricycle', 'MOBILE MONEY HERE|Send · Receive · Airtime',
  'SISTER AMINA PROVISIONS|Cold Water · Milk · Sugar', 'YAA NAA STREET STORES|Wholesale & Retail', 'HAJIA RAMATU CLOTHING|Veils · Hijab · Lace', 'TAMALE CENTRAL BUTCHERY|Fresh Beef & Guinea Fowl', 'GOOD MORNING BARBERS|Clean Cuts',
  'SALAM ISLAMIC BOOKSHOP|Books · Beads · Mats', 'KUKUO POTTERY|Bowls & Pots', 'ALHAJI SEIDU CEMENT|Cement · Iron Rods', 'FARMERS CHOICE AGRO|Seed · Fertiliser', 'NASARA COLD STORE|Fish · Chicken', 'ZONGO TYRES|Vulcaniser', 'BLESSED HANDS SALON|Braids', 'UNITY ELECTRONICS|TV · Radio · Solar'];
export function signAtlas(canvasTexture) {
  const r = rng(5), looks = [['#0c5c3a', '#fff3c4'], ['#f4c51c', '#1a1a1a'], ['#f2efe6', '#9a1f1b'], ['#0f4c8a', '#ffffff'], ['#b3241d', '#ffffff'], ['#ffffff', '#0d5a34'], ['#e4762a', '#ffffff'], ['#123048', '#f6d14a']];
  return canvasTexture(2048, 1536, g => {
    NAMES.forEach((n, i) => {
      const x = (i % 4) * 512, y = Math.floor(i / 4) * 256, [bg, fg] = looks[(i * 3) % looks.length], [a, b] = n.split('|');
      g.fillStyle = bg; g.fillRect(x, y, 512, 256);
      g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(x + 10, y + 10, 492, 236);
      g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      let size = 76; do { g.font = `800 ${size -= 2}px "Arial Narrow", Arial, sans-serif`; } while (g.measureText(a).width > 455);
      g.fillText(a, x + 256, y + 100);
      g.font = '600 36px Arial, sans-serif'; g.fillText(b, x + 256, y + 182);
      for (let k = 0; k < 160; k++) { g.fillStyle = `rgba(90,50,30,${r() * 0.14})`; g.beginPath(); g.arc(x + r() * 512, y + 256 - r() * r() * 256, r() * 22, 0, 7); g.fill(); } // sun and dust
    });
  });
}

export function buildTown(area, streets, mats, roofColour, measured) {
  const cells = new Map(), farBag = new Bag(), r = rng(2024), CELL = 95;
  let bag = null; // the block being written: near blocks get full detail, and a plain twin for when you are far away
  const cellOf = (x, z) => { const k = Math.floor(x / CELL) + ',' + Math.floor(z / CELL); if (!cells.has(k)) cells.set(k, { x: (Math.floor(x / CELL) + 0.5) * CELL, z: (Math.floor(z / CELL) + 0.5) * CELL, hi: new Bag(), lo: new Bag() }); return cells.get(k); };
  const walls = [], shops = [], solids = [], signs = [];
  const roadsNear = streets.flat.filter(q => q.k !== 'service');
  // measured.json holds, for each building, the small shift that puts its outline on the measured shape, and its height;
  // plus buildings that stand there but are not on the map (see measure.py)
  const moved = b => { const e = measured.b[b.id], [dx, dz] = e?.d ?? [0, 0], f = p => [p[0] + dx, p[1] + dz]; return { ...b, p: b.p.map(f), h: b.h?.map(h => h.map(f)), m: e }; };
  const gone = b => measured.b[b.id]?.cover < 0.15 && Math.abs(b.p.reduce((s, a, i) => { const c = b.p[(i + 1) % b.p.length]; return s + a[0] * c[1] - c[0] * a[1]; }, 0) / 2) > 90 && !WIDER[b.id.slice(-5)];
  const extra = measured.extra.map((e, i) => { const x = e.p.reduce((s, p) => s + p[0], 0) / 4, z = e.p.reduce((s, p) => s + p[1], 0) / 4, green = Math.hypot(x - GREEN.at[0], z - GREEN.at[1]) < 14; return { id: green ? 'green-corner' : 'extra-' + i, p: e.p, m: { h: e.h }, look: green ? GREEN.look : undefined }; });
  const all = [...area.buildings.filter(b => b.n !== 'Central Mosque' && !gone(b)).map(moved), ...extra], sizes = new Map();
  const boxes = all.map(b => { const x = b.p.map(p => p[0]), z = b.p.map(p => p[1]); return [Math.min(...x), Math.min(...z), Math.max(...x), Math.max(...z)]; });
  const areaOf = p => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2);
  const underDeck = (x, z) => streets.decks.some(pts => pts.some(q => Math.hypot(q.x - x, q.z - z) < 5.5));

  const emit = (b, index, far, target) => {
    const cx = b.p.reduce((a, p) => a + p[0], 0) / b.p.length, cz = b.p.reduce((a, p) => a + p[1], 0) / b.p.length;
    const near = inArea(cx, cz, 8), dist = Math.hypot(cx, cz), A = areaOf(b.p);
    bag = target;
    const R = rng(index * 7919 + 13), known = b.look ?? KNOWN[b.id] ?? WIDER[b.id] ?? WIDER[b.id.slice(-5)] ?? {};
    const tall = b.m?.h ?? 4, seen = roofColour?.(b.p, tall);
    const roofKey = known.roof ?? seen?.key ?? R.pick(['rust', 'brown', 'sand', 'silver', 'grey', 'sand', 'rust', 'white']);
    const roofC = col(ROOFS[roofKey]).multiplyScalar(known.roof || !seen ? R.range(0.92, 1.06) : seen.light);
    // wall height from the measured height, less about half of the pitched roof; the 1.08 comes from the mosque, whose height is known
    const slope = known.flat ? 0 : (Math.min(Math.sqrt(A), 14) / 2 + 0.5) * (known.pitch ?? 0.28) * 0.5, aim = clamp(tall * 1.08 - slope, 2.4, 17), each = aim / (known.floors ?? 99);
    const floors = known.lock ? known.floors : each > 2.45 && each < 6.5 ? known.floors : Math.max(1, Math.round(aim / 3.5)), storey = known.lock ?? aim / floors;
    const H = floors * storey; sizes.set(b.id, { H, floors, storey });
    const wallC = col(known.wall ?? R.pick(WALLS)).multiplyScalar(R.range(0.88, 1.03)), trim = col(known.trim ?? R.pick(TRIM));
    const out = target, holes = b.h ?? [];
    if (known.canopy) { canopy(b, out, known.canopy, known.tiled, far, R); return; }
    if (known.yard) { yardWall(b, out, far); return; }
    if (isStalls(b)) { stalls(b, out, R, far); return; }

    // roofs
    const frame = wings(b.p, holes), hip = known.hip ?? (A > 130 ? R() < 0.6 : R() < 0.25), over = known.over ?? (far && !near ? 0.4 : known.balcony ? 1.6 : A < 40 ? 0.35 : 0.6);
    const roofMat = known.tile ? 'tile' : known.fresh || FRESH.has(roofKey) ? 'newzinc' : 'zinc', market = near && cz > 20 && cx > -20;
    const patchy = known.patch ?? (known.roof || FRESH.has(roofKey) ? 0 : R() < (market ? 0.75 : 0.45) ? 1 : 0), stripes = known.stripes ?? (market && !known.roof && R() < 0.1);
    let peak = H;
    if (known.cone) { // pie slices of red sheet, dark and light in turn
      const rad = Math.max(...b.p.map(p => Math.hypot(p[0] - cx, p[1] - cz))) + 0.95, w = out.get('tile');
      for (let i = 0; i < 22; i++) { const a = i / 22 * Math.PI * 2, e = (i + 1) / 22 * Math.PI * 2; w.tri([cx + Math.cos(e) * rad, H - 0.25, cz + Math.sin(e) * rad], [cx + Math.cos(a) * rad, H - 0.25, cz + Math.sin(a) * rad], [cx, H + 3.3, cz], col(i % 2 ? '#a4493c' : '#cc8372'), 1); }
      out.get('metal').geo(new THREE.CylinderGeometry(rad, rad, 0.22, 44, 1, true), col('#e9e4d6'), place(cx, H - 0.3, cz));
    } else if (frame && !known.flat) for (const rect of frame.rects) {
      const W = Math.min(rect.x1 - rect.x0, rect.y1 - rect.y0);
      if (W < 2.1 && frame.rects.length > 1) continue;
      const eave = rect === frame.rects[0] ? over : Math.min(over, W * 0.3);
      const later = rect !== frame.rects[0], patch = later && known.second ? col(ROOFS[known.second]) : !far && !known.roof && R() < 0.3 ? col(ROOFS[R.pick(['rust', 'brown', 'silver', 'sand'])]) : roofC;
      const got = pitched(out, roofMat, rect, frame, H, patch, { hip: hip && W > 4, over: eave, edge: known.edge, pitch: known.pitch ?? (known.tile ? 0.42 : W > 12 ? 0.24 : 0.3), far, patch: patchy, stripes: stripes && !(hip && W > 4), r: R });
      peak = Math.max(peak, got.t);
      if (got.gable) for (const [p, q, t] of got.gable) { out.get('plaster').tri(p, q, t, wallC, 0.35); out.get('plaster').tri(q, p, t, wallC, 0.35); }
      if (!far && A > 25 && R() < 0.5) { // old tyres and stones hold the sheets down
        const n = (market ? 3 : 1) + Math.floor(R() * (market ? 9 : 4));
        for (let i = 0; i < n; i++) {
          const t = R(), side = R.range(-0.5, 0.5), x = got.R0[0] + (got.R1[0] - got.R0[0]) * t, z = got.R0[2] + (got.R1[2] - got.R0[2]) * t;
          const nx = -(got.R1[2] - got.R0[2]), nz = got.R1[0] - got.R0[0], l = Math.hypot(nx, nz);
          if (l < 0.5) continue;
          const off = side * W * 0.7, y = got.t - Math.abs(off) * (known.tile ? 0.42 : W > 12 ? 0.24 : 0.3);
          bag.get('matte').geo(new THREE.TorusGeometry(0.26, 0.09, 5, 11).rotateX(Math.PI / 2 - 0.2), col('#1b1a19'), place(x + nx / l * off, y + 0.1, z + nz / l * off));
        }
      }
    }
    { // a lid under the pitched roofs, for corners they do not reach
      const s = new THREE.Shape(b.p.map(p => new THREE.Vector2(p[0], -p[1]))); s.holes = holes.map(h => new THREE.Path(h.map(p => new THREE.Vector2(p[0], -p[1])))); out.get(known.flat ? 'concrete' : 'zinc').geo(new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2), known.flat ? col(known.roofc) : roofC, place(0, H + 0.03, 0), known.flat ? 0.2 : 1); }

    // how far each building stands from its nearest road: shops face the street even across a wide verge
    const toRoad = (x, z) => { let d = 99; for (const q of roadsNear) for (let k = 1; k < q.p.length; k++) d = Math.min(d, nearestOn(x, z, q.p[k - 1], q.p[k]).d - q.w / 2); return d; };
    const nearest = far ? 0 : Math.min(...b.p.map((p, i) => { const q = b.p[(i + 1) % b.p.length]; return toRoad((p[0] + q[0]) / 2, (p[1] + q[1]) / 2); }));
    // walls, outside edges and courtyard edges
    const rings = [[b.p, false], ...holes.map(h => [h, true])];
    for (const [ring, court] of rings) {
      const n = ring.length;
      let signed = 0; ring.forEach((p, i) => { const q = ring[(i + 1) % n]; signed += p[0] * q[1] - q[0] * p[1]; });
      const pts = (signed > 0) !== court ? [...ring].reverse() : ring;
      for (let i = 0; i < n; i++) {
        const a = pts[i], c = pts[(i + 1) % n], len = Math.hypot(c[0] - a[0], c[1] - a[1]);
        if (len < 0.15) continue;
        if (!court && !far) walls.push([a, c]);
        const m = place(a[0], 0, a[1], Math.atan2(-(c[1] - a[1]), c[0] - a[0]));
        out.at(m);
        if (known.flat || known.parapet) { const w = out.get('plaster'); w.box(0, H, -0.22, len, H + 0.75, 0.04, known.trim && !known.plain ? trim : wallC, 0.35, true); w.box(-0.04, H + 0.75, -0.28, len + 0.04, H + 0.83, 0.1, col('#cfc8b8')); }
        if (far) { out.get('plaster').quad([0, 0, 0], [len, 0, 0], [len, H, 0], [0, H, 0], wallC, 0.35); if (known.glassy && len > 4) for (let f = 0; f < floors; f++) out.get('glass').quad([0.5, f * storey + 0.5, 0.03], [len - 0.5, f * storey + 0.5, 0.03], [len - 0.5, (f + 1) * storey - 0.5, 0.03], [0.5, (f + 1) * storey - 0.5, 0.03], col('#1b2a35')); else if (len > 5 && (near || dist < 420)) for (let s = 1.4; s < len - 1.4; s += 3.4) for (let f = 0; f < floors; f++) out.get('matte').quad([s, f * storey + 0.9, 0.03], [s + 1.1, f * storey + 0.9, 0.03], [s + 1.1, f * storey + 2.1, 0.03], [s, f * storey + 2.1, 0.03], col('#241d19')); continue; }
        // outward direction, what is it facing?
        const ox = (a[1] - c[1]) / len, oz = (c[0] - a[0]) / len, mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2;
        const px = mx + ox * 1.4, pz = mz + oz * 1.4;
        const blocked = all.some((q, k) => k !== index && px > boxes[k][0] && px < boxes[k][2] && pz > boxes[k][1] && pz < boxes[k][3] && inPoly(px, pz, q.p));
        const road = court ? 99 : toRoad(mx + ox * 3, mz + oz * 3);
        const street = (road < 8.5 || (known.open && road < Math.min(38, nearest + 1))) && len > 2.6 && !blocked && !court;
        for (let f = 0; f < floors; f++) {
          const y = f * storey, list = [], c2 = known.walls?.[f] ? col(known.walls[f]) : wallC;
          const up = known.gallery && f > 0 && !court;
          if (known.glassy && !blocked && len > 3) { // shop-window walls: tall panes between slim piers
            const k = Math.max(1, Math.round(len / 2.7)), step = len / k;
            for (let j = 0; j < k; j++) list.push({ a: j * step + 0.18, b: (j + 1) * step - 0.18, lo: y + (f ? 0.7 : 0.35), hi: y + storey - 0.6, pane: true });
          } else if ((!blocked || up) && len > 1.7) {
            const wide = street && f === 0, unit = wide ? 3.3 : street ? 2.9 : 3.8, k = Math.max(1, Math.floor(len / unit)), step = len / k;
            for (let j = 0; j < k; j++) {
              const mid = (j + 0.5) * step;
              if (known.vents && (f || !wide)) { for (let t = mid - step / 2 + 0.35; t < mid + step / 2 - 0.5; t += 0.95) list.push({ a: t, b: t + 0.6, lo: y + storey - 1.15, hi: y + storey - 0.45, vent: true }); }
              else if (wide) { const w = Math.min(known.open ? 2.7 : 2.2, step - 0.6); list.push({ a: mid - w / 2, b: mid + w / 2, lo: 0.12, hi: Math.min(2.5, storey - 0.4), door: true, open: known.open || (!known.plain && R() < 0.42) }); }
              else if (f === 0 && !street && (j === 1 || (k === 1 && R() < 0.5)) && R() < 0.75) list.push({ a: mid - 0.46, b: mid + 0.46, lo: 0.08, hi: 2.15, door: true });
              else if (street || R() < 0.72) { const w = Math.min(street ? 1.6 : 1.15, step - 0.5); if (w > 0.5) list.push({ a: mid - w / 2, b: mid + w / 2, lo: y + 0.95, hi: y + Math.min(2.25, storey - 0.35) }); }
            }
          }
          const kept = s => !known.clear || len < (known.clearMin ?? 40) || !known.clear.some(([t, w]) => Math.abs(s - t * len) < w / 2); // room for the bank branches
          for (let j = list.length - 1; j >= 0; j--) if (!kept(list[j].a) || !kept(list[j].b)) list.splice(j, 1);
          wall(out, len, y, y + storey, list, c2, f === 0 ? trim.clone().multiplyScalar(0.7) : null);
          for (const o of list) o.pane ? fillPane(out, o, trim) : known.raw ? rawHole(out, o) : o.vent ? fillVent(out, o) : o.door ? fillDoor(out, o, R, o.open) : fillWindow(out, o, R, trim, known.frame);
          if (known.arch === f && !court) for (const o of list) if (!o.door) archTop(out, o, c2, trim);
          if (known.shades && !court) { const w = out.get('plaster'); w.box(-0.1, y + storey - 0.55, 0, len + 0.1, y + storey - 0.1, 0.95, col('#7a5636'), 0.4); w.box(-0.1, y + 0.5, 0, len + 0.1, y + 0.78, 0.7, col('#c2a077'), 0.4); }
          if (f > 0) out.get('plaster').box(-0.05, y - 0.12, 0, len + 0.05, y + 0.1, 0.1, trim, 0.4);
          if ((street || up) && f > 0 && known.balcony && len > 6) { // balcony with a rail
            out.get('plaster').box(0, y - 0.14, 0, len, y + 0.02, 1.35, trim, 0.4);
            const q = out.get('metal'), rail = trim.clone().multiplyScalar(0.8);
            q.box(0, y + 0.92, 1.26, len, y + 1.0, 1.34, rail); q.box(0, y + 0.1, 1.28, len, y + 0.14, 1.32, rail);
            for (let s = 0; s <= len; s += 0.18) { q.quad([s, y + 0.1, 1.31], [s + 0.026, y + 0.1, 1.31], [s + 0.026, y + 0.95, 1.31], [s, y + 0.95, 1.31], rail); q.quad([s + 0.026, y + 0.1, 1.29], [s, y + 0.1, 1.29], [s, y + 0.95, 1.29], [s + 0.026, y + 0.95, 1.29], rail); }
            for (let s = 0; s <= len + 0.01; s += len / Math.max(1, Math.round(len / 3.6))) out.get('plaster').box(clamp(s - 0.14, 0, len - 0.28), y, 1.1, clamp(s + 0.14, 0.28, len), y + storey - (f === floors - 1 ? 0.22 : 0), 1.36, trim, 0.4);
          }
        }
        if (street && !known.plain && !known.glassy && !known.raw) {
          shops.push({ x: mx + ox * 2.1, z: mz + oz * 2.1, ry: Math.atan2(ox, oz), len, road, index });
          // name boards and lean-to shades
          for (let s = 0.4; s + 2.6 < len; s += R.range(3.3, 7)) if (R() < 0.7 && !(known.clear && len >= (known.clearMin ?? 40) && known.clear.some(([t, w]) => Math.abs(s + 1.3 - t * len) < w / 2 + 1.4))) signs.push({ m: m.clone().multiply(place(s + 1.3, Math.min(storey, 3.1) - 0.18, 0.12)), k: Math.floor(R() * NAMES.length) });
          if (!known.clear && (floors === 1 || R() < 0.6)) if (R() < 0.68 && len > 3) {
            const d = R.range(1.4, 2.2), ac = col(ROOFS[R.pick(['rust', 'silver', 'sand', 'blue', 'brown', 'green'])]), y = Math.min(2.75, storey - 0.12);
            out.get('zinc').quad([-0.1, y - 0.42, d], [len + 0.1, y - 0.42, d], [len + 0.1, y, 0.02], [-0.1, y, 0.02], ac, 1 / 0.92, 1 / 3);
            const w = out.get('wood'), pc = col('#7a624a');
            w.box(0, y - 0.52, d - 0.12, len, y - 0.44, d - 0.04, pc);
            for (let s = 0.1; s <= len; s += (len - 0.2) / Math.max(1, Math.round(len / 3))) w.box(s - 0.045, 0, d - 0.13, s + 0.045, y - 0.46, d - 0.04, pc);
          }
        }
      }
    }
    out.at(null);
    if (!far && market && A > 30 && R() < 0.6) { // dishes on the market roofs
      const q = b.p[Math.floor(R() * b.p.length)], x = q[0] + (cx - q[0]) * 0.15, z = q[1] + (cz - q[1]) * 0.15, m = bag.get('metal');
      m.geo(new THREE.SphereGeometry(0.62, 16, 6, 0, 6.3, 0, 0.8).rotateX(-0.9), col('#dcdcd6'), place(x, H + 0.95, z, 0.9)); m.rod([x, H - 0.4, z], [x, H + 1.15, z], 0.035, 0.035, col('#7b7b78'), 5);
    }
    // black water tank on a stand, satellite dish
    if (!far && A > 90 && !known.glassy && R() < 0.4) {
      const p = b.p[0], q = b.p[Math.floor(b.p.length / 2)], x = p[0] + (cx - p[0]) * 0.22, z = p[1] + (cz - p[1]) * 0.22, y = H + 0.4;
      if (floors > 1) {
        const w = bag.get('matte');
        w.geo(new THREE.CylinderGeometry(0.75, 0.78, 1.45, 20), col('#17181a'), place(x, y + 1.9, z)); w.geo(new THREE.SphereGeometry(0.75, 20, 6, 0, 6.3, 0, 1.57).scale(1, 0.35, 1), col('#17181a'), place(x, y + 2.62, z));
        for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) bag.get('metal').rod([x + i * 0.6, y - 0.6, z + j * 0.6], [x + i * 0.6, y + 1.18, z + j * 0.6], 0.05, 0.05, col('#5a5148'), 5);
      } else {
        const g = new THREE.SphereGeometry(0.75, 16, 6, 0, 6.3, 0, 0.75).rotateX(1.0);
        bag.get('metal').geo(g, col('#c9c9c4'), place(q[0], H + 0.9, q[1], 0.6)); bag.get('metal').rod([q[0], H - 0.3, q[1]], [q[0], H + 1.2, q[1]], 0.04, 0.04, col('#777'), 5);
      }
    }
  };
  // one tin-roofed lock-up after another, back to back, no two sheets alike
  function stalls(b, out, R, far) {
    const f = wings(b.p, []); if (!f) return;
    const q = f.rects[0], flip = q.y1 - q.y0 > q.x1 - q.x0, [a0, a1, b0, b1] = flip ? [q.y0, q.y1, q.x0, q.x1] : [q.x0, q.x1, q.y0, q.y1], deep = b1 - b0, rows = Math.max(1, Math.round(deep / 4.2)), d = deep / rows;
    const to = (a, c) => { const [p, r2] = flip ? [c, a] : [a, c]; return [p * f.c - r2 * f.s, p * f.s + r2 * f.c]; };
    for (let j = 0; j < rows; j++) for (let a = a0; a < a1 - 1.2;) {
      const w = Math.min(R.range(2.1, 3.9), a1 - a), c0 = b0 + j * d + (j % 2 ? 0 : 0.75), c1 = b0 + (j + 1) * d - (j % 2 ? 0.75 : 0), front = j % 2 ? 1 : -1; // odd rows open one way, even rows the other
      const [x, z] = to(a + w / 2, (c0 + c1) / 2), [px, pz] = to(a + w / 2 + 1, (c0 + c1) / 2), h = R.range(2.6, 3.5), wall = col(R.pick(['#b7a27c', '#8f6f4c', '#4d7a63', '#4a6f8f', '#a98f66', '#7d8480', '#9a5b43'])).multiplyScalar(R.range(0.8, 1.05));
      const base = place(x, 0, z, Math.atan2(-(pz - z), px - x));
      const dep = c1 - c0, k = flip ? -front : front; out.at(base);
      const W = w / 2 - 0.03, D2 = dep / 2 - 0.05, m = out.get('plaster');
      if (far) m.box(-W, 0, -D2, W, h, D2, wall, 0.35, true);
      else { m.box(-W, 0, -D2, W, h, D2 - 0.02, wall, 0.35, true); if (R() < 0.45) { const g = out.get('matte'); g.box(-W + 0.12, 0.3, k * D2 - 0.03, W - 0.12, 2.05, k * D2 + 0.03, col('#1d1712')); out.get('wood').box(-W + 0.1, 0.78, k * D2 - (k < 0 ? 0.6 : 0), W - 0.1, 0.84, k * D2 + (k > 0 ? 0.6 : 0), col('#8d6d49')); for (let i = 0; i < 5; i++) g.block(-W + 0.4 + i * (w - 0.8) / 4, 0.95, k * (D2 + 0.28), 0.26, R.range(0.12, 0.3), 0.3, col(R.pick(['#8e3a2c', '#b8923a', '#4b7257', '#c9c0aa', '#7a4a6e', '#a0643a']))); } else fillDoor(out.at(base.clone().multiply(place(0, 0, k * (D2 + 0.12), k < 0 ? Math.PI : 0))), { a: -W + 0.3, b: W - 0.3, lo: 0.1, hi: 2.05 }, R, false); }
      out.at(base);
      const roof = col(ROOFS[R.pick(['rust', 'sand', 'sand', 'silver', 'grey', 'white', 'brown', 'olive', 'cream', 'peach'])]).multiplyScalar(R.range(0.85, 1.1)), hf = h + 0.12, hb = h + R.range(0.35, 0.7), ov = R.range(0.5, 1.1);
      const F = k * (D2 + ov), B = -k * (D2 + 0.1), z2 = out.get(R() < 0.3 ? 'newzinc' : 'zinc');
      k > 0 ? z2.quad([-W - 0.1, hf - 0.1, F], [W + 0.1, hf - 0.1, F], [W + 0.1, hb, B], [-W - 0.1, hb, B], roof, 1 / 0.92, 1 / 3) : z2.quad([W + 0.1, hf - 0.1, F], [-W - 0.1, hf - 0.1, F], [-W - 0.1, hb, B], [W + 0.1, hb, B], roof, 1 / 0.92, 1 / 3);
      a += w;
    }
    out.at(null);
    if (!far) for (let j = 0; j < rows; j++) { const lo = b0 + j * d + (j % 2 ? 0 : 0.8), hi = b0 + (j + 1) * d - (j % 2 ? 0.8 : 0), c = [to(a0, lo), to(a1, lo), to(a1, hi), to(a0, hi)]; c.forEach((p, i) => walls.push([p, c[(i + 1) % 4]])); }
  }
  function yardWall(b, out, far) { b.p.forEach((a, i) => { const c = b.p[(i + 1) % b.p.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]); out.at(place(a[0], 0, a[1], Math.atan2(-(c[1] - a[1]), c[0] - a[0]))); const w = out.get('plaster'); w.box(0, 0, -0.1, l, 2.1, 0.1, col('#b3a283'), 0.35); if (!far) for (let s = 0; s <= l; s += 3.2) w.box(s - 0.15, 0, -0.15, s + 0.15, 2.3, 0.15, col('#a3927a'), 0.35); if (!far) walls.push([a, c]); }); out.at(null); }
  function canopy(b, out, color, tiled, far, R) { // filling-station roof
    if (tiled) { // pitched tiled roofs on posts, with a deep coloured edge, as filmed
      const fr = wings(b.p, []); for (const q of fr.rects) {
        pitched(out, 'tile', q, fr, 4.7, col(ROOFS.terracotta), { hip: true, over: 0.7, pitch: 0.3, far, edge: color, r: R });
        const to = (a, c) => [a * fr.c - c * fr.s, a * fr.s + c * fr.c], ix = Math.min(2, (q.x1 - q.x0) / 4), iy = Math.min(2, (q.y1 - q.y0) / 4);
        for (const [a, c] of [[q.x0 + ix, q.y0 + iy], [q.x1 - ix, q.y0 + iy], [q.x1 - ix, q.y1 - iy], [q.x0 + ix, q.y1 - iy]]) { const [x, z] = to(a, c); out.get('plaster').block(x, 2.35, z, 0.42, 4.7, 0.42, col('#77787c'), -fr.turn); out.get('plaster').block(x, 4.5, z, 0.7, 0.3, 0.7, col(color), -fr.turn); }
        const [px, pz] = to((q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2); out.get('concrete').block(px, 0.09, pz, 3.2, 0.18, 1.1, col('#b9b2a4'), -fr.turn); for (const s of [-0.9, 0.9]) out.get('paint').block(px + Math.cos(fr.turn) * s, 1, pz + Math.sin(fr.turn) * s, 0.6, 1.7, 0.6, col('#c9ccce'), -fr.turn);
      }
      return;
    }
    const f = wings(b.p, []).rects[0], w = wings(b.p, []), cx = (f.x0 + f.x1) / 2, cy = (f.y0 + f.y1) / 2; out.at(place(cx * w.c - cy * w.s, 0, cx * w.s + cy * w.c, -w.turn));
    const X = (f.x1 - f.x0) / 2, Y = (f.y1 - f.y0) / 2, p = out.get('paint'); p.box(-X, 4.9, -Y, X, 5.65, Y, col(color)); p.box(-X - 0.02, 5.1, -Y - 0.02, X + 0.02, 5.25, Y + 0.02, col('#f3efe6')); out.get('plaster').box(-X + 0.1, 4.86, -Y + 0.1, X - 0.1, 4.92, Y - 0.1, col('#ece8de'));
    for (const i of [-0.6, 0.6]) for (const j of [-0.6, 0.6]) out.get('plaster').box(i * X - 0.2, 0, j * Y - 0.2, i * X + 0.2, 4.9, j * Y + 0.2, col('#ddd8cc'));
    for (const i of [-0.6, 0.6]) { out.get('concrete').box(i * X - 0.6, 0, -1.6, i * X + 0.6, 0.18, 1.6, col('#b9b2a4')); for (const j of [-0.8, 0.8]) p.box(i * X - 0.3, 0.18, j - 0.35, i * X + 0.3, 1.8, j + 0.35, col(color)); } out.at(null);
  }
  all.forEach((b, index) => {
    const x = b.p.reduce((a, p) => a + p[0], 0) / b.p.length, z = b.p.reduce((a, p) => a + p[1], 0) / b.p.length;
    if (underDeck(x, z)) return;
    if (!inArea(x, z, 8)) return void emit(b, index, true, farBag);
    const c = cellOf(x, z);
    emit(b, index, false, c.hi); emit(b, index, true, c.lo);
  });

  const group = new THREE.Group();
  for (const c of cells.values()) { c.hi = c.hi.build(mats); c.lo = c.lo.build(mats, { cast: false }); group.add(c.hi, c.lo); }
  group.add(farBag.build(mats, { cast: false }));
  // full detail close by, plain shapes further off
  const update = p => { for (const c of cells.values()) { const d = Math.hypot(Math.max(Math.abs(c.x - p.x) - CELL / 2, 0), Math.max(Math.abs(c.z - p.z) - CELL / 2, 0)) + Math.max(0, p.y - 40) * 0.8, on = d < (c.hi.visible ? 175 : 160); c.hi.visible = on; c.lo.visible = !on; } };

  // signboards share one picture
  const atlas = signAtlas(mats.canvasTexture), pos = [], nor = [], uv = [], v = new THREE.Vector3();
  const plate = new Bag();
  for (const { m, k } of signs) {
    const u0 = (k % 4) / 4, v1 = 1 - Math.floor(k / 4) / 6, w = 1.25, h = 0.31;
    for (const [x, y, a, b] of [[-w, -h, 0, 0], [w, -h, 1, 0], [w, h, 1, 1], [-w, -h, 0, 0], [w, h, 1, 1], [-w, h, 0, 1]]) {
      v.set(x, y, 0.075).applyMatrix4(m); pos.push(v.x, v.y, v.z);
      v.set(0, 0, 1).transformDirection(m); nor.push(v.x, v.y, v.z);
      uv.push(u0 + 0.004 + a * 0.242, v1 - 1 / 6 + 0.003 + b * (1 / 6 - 0.006));
    }
    plate.at(m).get('wood').box(-w - 0.03, -h - 0.03, 0, w + 0.03, h + 0.03, 0.07, col('#5a4a3a'));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const sm = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.6 }));
  sm.receiveShadow = true;
  group.add(sm, plate.build(mats));
  const occupied = (x, z, pad = 0) => all.some((b, i) => x > boxes[i][0] - pad && x < boxes[i][2] + pad && z > boxes[i][1] - pad && z < boxes[i][3] + pad && (inPoly(x, z, b.p) || (pad && b.p.some((p, k) => nearestOn(x, z, p, b.p[(k + 1) % b.p.length]).d < pad))));
  const byEnd = id => { // only inside the detailed area, and never a guess between two
    const hit = all.filter(b => b.id.endsWith(id) && inArea(b.p[0][0], b.p[0][1])); if (hit.length > 1) console.warn('map number', id, 'fits', hit.length, 'buildings'); return hit[0]; };
  const look = id => KNOWN[byEnd(id)?.id] ?? WIDER[id] ?? {};
  return { group, walls, shops, occupied, atlas, update, byEnd, look, all, size: id => sizes.get(byEnd(id)?.id), shift: id => measured.b[byEnd(id)?.id]?.d ?? [0, 0] };
}
