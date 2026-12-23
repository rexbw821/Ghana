// The named places of the wider area: fronts, signs and roof details. Shapes come from the map and satellite picture.
// Melcom's front and the VRA/NEDCo gate follow photographs; the bank fronts are plausible, not copied from photos.
import * as THREE from 'three';
import { Bag, col, place } from './kit.js';

// [name on the building, last digits of its map number, a point out in the street it faces, background, letters, height, width, how far along the wall]
const SIGNS = [
  ['VRA · NEDCo', '69011', [130, -88], '#f4f6f7', '#14509a', 5.6, 8], ['COMPLAINTS OFFICE', '68992', [164, -76], '#d9c99c', '#4a3a22', 3.1, 5.2],
  ['Stanbic Bank', '68933', [92, -128], '#12338f', '#ffffff', 7.6, 8.5], ['absa', '68959', [186, -58], '#a5183c', '#ffffff', 7.0, 5], ['GT Bank', '565410043', [84, -8], '#e0541e', '#ffffff', 3.1, 4.5],
  ['Fidelity Bank', '94814', [2, -176], '#e98a1c', '#ffffff', 4.0, 7], ['Republic Bank', '64446', [22, -184], '#1366b0', '#ffffff', 4.0, 7],
  ['BANK OF AFRICA', '63698', [-150, -190], '#118650', '#ffffff', 4.3, 8, 0.72], ['Republic Bank', '63698', [-150, -190], '#1366b0', '#ffffff', 4.3, 8, 0.36],
  ['ZENITH BANK', '63759', [-104, -273], '#ffffff', '#c3161c', 6.2, 6.5], ['GCB BANK', '50272', [-104, -585], '#ffffff', '#1c1c1c', 9.35, 7.5], ['NATIONAL INVESTMENT BANK', '63679', [-296, -309], '#f4f6fa', '#27459c', 6.9, 11], ['First Atlantic Bank', '07911', [-314, -247], '#5a2a78', '#ffffff', 5.6, 8],
  ['REGENCY NEM', '63701', [-139, -322], '#f3f1ea', '#1f6b45', 5.9, 5], ['GOLD COAST SECURITIES', '94752', [-84, -140], '#b98a1f', '#ffffff', 4.1, 8.5], ['access', '64434', [-74, -334], '#f6f6f4', '#e0781e', 3.9, 5], ['Standard Chartered', '50268', [-108, -462], '#ffffff', '#0b6fae', 6.4, 8],
  ['BANK OF GHANA', '50337', [52, -462], '#d9d2bd', '#5b4a1c', 9.6, 9], ['ASHFOAM', '94023', [-90, -482], '#1f4fa0', '#ffffff', 6.8, 8], ['SOMOVISION', '64651', [-72, -308], '#c22b2b', '#ffffff', 9.6, 9],
  ['QUALITY FIRST SUPERMARKET', '64656', [-30, -246], '#f2efe6', '#1b7a3c', 3.45, 9], ['FORSMUEL SHOPPING CENTRE', '64669', [0, -216], '#1d3f7a', '#ffffff', 3.45, 8.5], ['QUALITY FIRST', '10042', [116, -78], '#f2efe6', '#1b7a3c', 4.0, 6],
  ['TAMALE CENTRAL MARKET', '51432', [-108, -298], '#0d6b3c', '#ffe9a8', 6.7, 13], ['STC BUS TERMINAL', '32903', [-184, -505], '#e8891c', '#14346e', 3.2, 7], ['ALHASSAN HOTEL', '50311', [94, -500], '#f3efe2', '#7a2f1c', 6.0, 7],
];
// names that float over the places when you want to find your way
export const PLACES = [
  ['Central Mosque', 0, 19, 0], ['VRA / NEDCo office', 146, 11, -103], ['Stanbic Bank', 114, 12, -140], ['Absa Bank', 198, 11, -70], ['GT Bank', 83, 8, -24], ['Fidelity Bank', -14, 14, -160], ['Republic Bank', 39, 11, -193],
  ['GCB Bank', -78, 18, -579], ['National Investment Bank', -308, 15, -304], ['First Atlantic Bank', -308, 11, -226], ['Regency Nem', -138, 10, -313], ['Gold Coast Securities', -67, 13, -145], ['Republic Bank (Telecom Road)', -160, 11, -208],
  ['Bank of Africa', -136, 11, -212], ['Zenith Bank', -116, 11, -274], ['Access Bank', -52, 12, -347], ['Standard Chartered', -89, 11, -452], ['Bank of Ghana', 32, 17, -488], ['Melcom', -46, 15, -477],
  ['Central Market', -195, 11, -310], ['Tamale Interchange (overhead)', -139, 13, -455], ['STC bus station', -196, 8, -496], ['Goil', -108, 9, -508],
];

function board(text, bg, fg, w, h) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 * h / w);
  const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  let s = c.height * 0.72; do g.font = `700 ${s -= 2}px "Segoe UI", Arial, sans-serif`; while (g.measureText(text).width > 960);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 512, c.height * 0.53);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 }));
  m.receiveShadow = true;
  return m;
}

function letter(ch, fg) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.font = '900 250px "Arial Black", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fg; g.save(); g.translate(128, 138); g.scale(Math.min(1, 236 / g.measureText(ch).width), 1); g.fillText(ch, 0, 0); g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return new THREE.Mesh(new THREE.PlaneGeometry(1.08, 1.12), new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, roughness: 0.35, metalness: 0.3 }));
}

export function buildLandmarks(town, mats) {
  const group = new THREE.Group(), bag = new Bag();
  // the wall of a building that faces a point in the street, as a frame: x along the wall, z outward
  function wallTo(id, [px, pz]) {
    const b = town.byEnd(id); if (!b) return null;
    let s = 0; b.p.forEach((p, i) => { const q = b.p[(i + 1) % b.p.length]; s += p[0] * q[1] - q[0] * p[1]; });
    const pts = s > 0 ? [...b.p].reverse() : b.p; let best = null;
    pts.forEach((a, i) => {
      const c = pts[(i + 1) % pts.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (l < 3.5) return;
      const mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2, nx = (a[1] - c[1]) / l, nz = (c[0] - a[0]) / l, d = Math.hypot(px - mx, pz - mz), face = ((px - mx) * nx + (pz - mz) * nz) / d;
      const score = d - face * 30 - Math.min(l, 14); if (!best || score < best.score) best = { score, l, m: place(a[0], 0, a[1], Math.atan2(-(c[1] - a[1]), c[0] - a[0])) };
    });
    return best;
  }
  const off0 = id => town.shift(id);
  for (const [text, id, to, bg, fg, y, want, at = 0.5] of SIGNS) {
    const w = wallTo(id, to); if (!w) { console.warn('no building for', text); continue; }
    const H = town.size(id)?.H ?? 6; const yy = y >= 5.5 ? H - 0.75 : Math.min(y, H - 0.7);
    const round = id === '50272', width = round ? want : Math.min(want, w.l - 0.6), h = Math.min(1.5, width / 5.2) + 0.25, m = w.m.clone().multiply(place(w.l * at, yy, town.look(id).balcony ? 1.62 : id === '63698' ? 0.5 : id === '565410043' ? 1.72 : round ? 0.95 : 0.42)), s = board(text, bg, fg, width, h);
    s.applyMatrix4(m); group.add(s);
    bag.at(m).get('metal').box(-width / 2 - 0.05, -h / 2 - 0.05, -0.4, width / 2 + 0.05, h / 2 + 0.05, -0.02, col('#5d6264'));
  }

  // a bank branch let into a longer building: pale wall, coloured fascia and posts, glass doors (Bank of Africa follows its photograph)
  const branch = (id, to, at, w, c, wall = '#ecebe4', most = 4.75) => { const z0 = town.size(id) ?? { floors: 1, H: 5, storey: 5 }, top = Math.min(most, z0.floors > 1 ? z0.storey - 0.12 : z0.H - 0.15);
    const f = wallTo(id, to); if (!f) return; bag.at(f.m.clone().multiply(place(f.l * at - w / 2, 0, 0))); const p = bag.get('mosque'), k = col(c), g = bag.get('glass');
    p.box(0, 0, 0, w, top, 0.12, col(wall)); const fy = Math.max(2.55, Math.min(3.35, top - 0.42)); p.box(-0.1, fy, 0, w + 0.1, Math.min(top, fy + 0.4), top < 4 ? 1.28 : 1.5, k); p.box(-0.1, 0, 0, w + 0.1, 0.16, 1.9, col('#b9ab96'));
    for (let i = 0; i <= 5; i++) p.box(i * (w - 0.3) / 5, 0.16, top < 4 ? 0.95 : 1.15, i * (w - 0.3) / 5 + 0.3, fy + 0.05, top < 4 ? 1.25 : 1.45, k);
    for (let i = 0; i < 5; i++) { const a = i * (w - 0.3) / 5 + 0.5, b = (i + 1) * (w - 0.3) / 5 - 0.2; g.quad([a, i === 2 ? 0.2 : 0.95, 0.14], [b, i === 2 ? 0.2 : 0.95, 0.14], [b, 2.45, 0.14], [a, 2.45, 0.14], col('#18222a')); for (const y of [i === 2 ? 0.2 : 0.95, 2.41]) bag.get('metal').box(a, y, 0.12, b, y + 0.07, 0.2, col('#e7e7e3')); for (const x of [a, (a + b) / 2, b]) bag.get('metal').box(x - 0.03, i === 2 ? 0.2 : 0.95, 0.12, x + 0.03, 2.45, 0.2, col('#e7e7e3')); }
    bag.at(null);
  };
  branch('63698', [-150, -190], 0.72, 14, '#118650'); branch('63698', [-150, -190], 0.36, 12, '#1366b0');
  branch('94814', [2, -176], 0.5, 11, '#e98a1c', '#f1eee6', 3.05); branch('64446', [22, -184], 0.5, 12, '#1366b0', '#e9eef2', 3.02); branch('64434', [-74, -334], 0.5, 9.6, '#e0781e', '#f0efeb', 3.1);
  branch('94752', [-84, -140], 0.5, 10, '#b98a1f', '#efece2', 3.02); branch('565410043', [84, -8], 0.5, 7.6, '#e0541e', '#efece6', 3.1); branch('07911', [-314, -247], 0.5, 10.5, '#5a2a78', '#ece9f0', 3.4);
  // glass-fronted banks: a proper way in, with a coloured porch, lit double doors, handles and two steps
  const porch = (id, to, c) => {
    const f = wallTo(id, to); if (!f) return; const w = Math.min(4.4, f.l - 0.4); bag.at(f.m.clone().multiply(place(f.l / 2 - w / 2, 0, 0)).multiply(new THREE.Matrix4().makeScale(1, Math.min(1, ((town.size(id)?.storey ?? 3.6) - 0.1) / 3.5), 1))); const p = bag.get('mosque'), m = bag.get('metal'), k = col(c), steel = col('#d9dcdd');
    p.box(0, 0, 0, 0.35, 3.25, 1.5, k); p.box(w - 0.35, 0, 0, w, 3.25, 1.5, k); p.box(-0.15, 3.0, 0, w + 0.15, 3.45, 1.9, k); p.box(-0.3, 0, 0, w + 0.3, 0.3, 2.1, col('#bdb3a2')); p.box(-0.5, 0, 2.1, w + 0.5, 0.15, 2.6, col('#b0a695'));
    bag.get('glass').quad([0.35, 0.3, 0.12], [w - 0.35, 0.3, 0.12], [w - 0.35, 3.0, 0.12], [0.35, 3.0, 0.12], col('#3c5560'));
    for (const x of [0.38, w * 0.27, w / 2, w * 0.73, w - 0.42]) m.box(x - 0.035, 0.3, 0.1, x + 0.035, 3.0, 0.2, steel); m.box(0.35, 2.45, 0.1, w - 0.35, 2.53, 0.2, steel); for (const s of [-1, 1]) m.rod([w / 2 + s * 0.16, 1.05, 0.27], [w / 2 + s * 0.16, 1.75, 0.27], 0.022, 0.022, col('#f2f4f4'));
    bag.at(null);
  };
  porch('68933', [92, -128], '#12338f'); porch('68959', [186, -58], '#a5183c'); porch('63759', [-104, -273], '#c3161c'); porch('50268', [-108, -462], '#2f8fb5'); porch('50337', [52, -462], '#7c745c'); porch('63679', [-296, -309], '#27459c'); porch('50272', [-104, -585], '#e6a51b');
  // GCB's tall roadside sign, white over yellow
  bag.at(place(-120, 0, -588, Math.PI / 2)); { const m = bag.get('paint'); m.box(-0.9, 0, -0.2, 0.9, 3.4, 0.2, col('#f0b21d')); m.box(-0.9, 3.4, -0.2, 0.9, 6.4, 0.2, col('#f5f5f1')); } bag.at(null);
  for (const s of [1, -1]) { const t = board('GCB', '#f5f5f1', '#1c1c1c', 1.6, 0.8); t.applyMatrix4(place(-120 + s * 0.22, 4.6, -588, s * Math.PI / 2)); group.add(t); }

  // ---- Melcom, from the photograph: a tall gabled red front, cream band, a lower shuttered shop wing on the left,
  // a red block standing forward on the right, blue canopies and broad steps up to a raised apron ----
  const front = wallTo('50366', [-66, -500]);
  if (front) {
    const L = front.l, a = 4.9, b = L - 0.2, c = (a + b) / 2, H = Math.max(9, (town.size('50366')?.H ?? 7.6) + 0.9), mid = a + 7.85, red = col('#c3161d'), cream = col('#ddd4c2'), navy = col('#24406f'), F = 0.9;
    bag.at(front.m); const w = bag.get('mosque'), m = bag.get('metal'), k = bag.get('matte');
    const face = new THREE.Shape([[a, 4.2], [b, 4.2], [b, H], [c, H + 1.0], [a, H]].map(p => new THREE.Vector2(...p)));
    w.geo(new THREE.ExtrudeGeometry(face, { depth: 0.45, bevelEnabled: false }).translate(0, 0, 0.1), red, null, 0.4);
    for (let i = 0; i < 5; i++) k.box(a + 1.6 + i * (b - a - 3.2) / 4 - 0.22, H - 0.75, 0.5, a + 1.6 + i * (b - a - 3.2) / 4 + 0.22, H - 0.5, 0.57, col('#e9e2d6')); // the small square holes along the top
    w.box(a + 3.3, 4.2, 0.5, b - 3.0, 5.75, 0.6, cream);
    // dark entrance hall behind red posts; EXIT and ENTRANCE side by side
    k.quad([a, F, 0.14], [b, F, 0.14], [b, 4.2, 0.14], [a, 4.2, 0.14], col('#17120f'));
    for (const x of [a + 0.25, a + 3.3, c - 1.9, c + 1.9, b - 3.1]) w.box(x - 0.24, F, 0.1, x + 0.24, 4.2, 0.62, red);
    for (const [p, q] of [[a + 0.5, a + 3.05], [c - 1.6, c - 0.05], [c + 0.05, c + 1.6]]) { const n = 3; for (let i = 0; i < n; i++) bag.get('glass').quad([p + i * (q - p) / n + 0.03, F, 0.3], [p + (i + 1) * (q - p) / n - 0.03, F, 0.3], [p + (i + 1) * (q - p) / n - 0.03, 3.5, 0.3], [p + i * (q - p) / n + 0.03, 3.5, 0.3], col('#28333a')); m.box(p, 3.5, 0.26, q, 3.6, 0.36, col('#cfd2d3')); }
    for (const [t, x] of [['EXIT', c - 0.85], ['ENTRANCE', c + 0.85]]) { const q = board(t, '#a5131a', '#ffffff', 1.5, 0.36); q.applyMatrix4(front.m.clone().multiply(place(x, 3.85, 0.4))); group.add(q); }
    // left wing: white banner over red-framed roller shutters
    w.box(0, 0, 0.05, a, 6.1, 0.5, red); w.box(0.15, 4.5, 0.5, a - 0.15, 5.95, 0.58, col('#f0efec'));
    for (const [p, q] of [[0.35, 2.35], [2.6, 4.6]]) for (let y = F; y < 3.8; y += 0.12) m.quad([p, y, 0.56], [q, y, 0.56], [q, y + 0.12, 0.51], [p, y + 0.12, 0.51], col('#a9aaa8'));
    // right-hand block standing forward
    w.box(b - 2.9, 0, 0.1, b + 0.2, 5.5, 3.6, red); for (let y = F; y < 3.7; y += 0.12) m.quad([b - 2.92, y, 0.8], [b - 2.92, y, 3.2], [b - 2.97, y + 0.12, 3.2], [b - 2.97, y + 0.12, 0.8], col('#a9aaa8'));
    // blue canopies, the middle one hung with red and white cloth
    for (const [p, q, d] of [[-0.1, a + 3.4, 2.5], [b - 6.2, b - 2.9, 2.5], [a + 3.4, b - 6.2, 1.5]]) { m.quad([p, 3.6, d], [q, 3.6, d], [q, 4.3, 0.6], [p, 4.3, 0.6], navy); m.quad([q, 3.6, d], [p, 3.6, d], [p, 4.26, 0.6], [q, 4.26, 0.6], navy); m.box(p, 3.46, d - 0.03, q, 3.62, d, col('#d8dadd')); }
    for (let i = 0; i < 10; i++) { const p = a + 3.4 + i * (b - a - 9.6) / 10, q = p + (b - a - 9.6) / 10; bag.get('cloth').quad([p, 3.15 + Math.sin(i * 1.05) * 0.08, 1.54], [q, 3.15 + Math.sin((i + 1) * 1.05) * 0.08, 1.54], [q, 3.46, 1.52], [p, 3.46, 1.52], col(i % 2 ? '#c3161d' : '#ecebe8')); }
    // apron and steps
    w.box(-0.3, 0, 0.1, L + 0.3, F, 5.2, col('#b79f82')); for (let i = 0; i < 5; i++) w.box(c - 5.6, 0, 5.2 + i * 0.36, c + 4.6, F - (i + 1) * 0.15, 5.2 + (i + 1) * 0.36, col('#c9b496'));
    // advertising panels: the photograph's sizes and colours, no copied adverts
    for (const [x, y, p, q, z] of [[a + 2.35, 7.75, 4.6, 1.6, '#4d4068'], [b - 2.85, 8.3, 5.2, 1.65, '#ece9ec'], [a + 1.72, 5.85, 3.3, 1.95, '#5b93c9'], [b - 4.75, 6.4, 1.3, 2.0, '#2d3035'], [b - 3.3, 6.4, 1.3, 2.0, '#c5c9cd'], [b - 1.85, 6.4, 1.3, 2.0, '#42566e']]) m.box(x - p / 2, y - q / 2, 0.55, x + p / 2, y + q / 2, 0.68, col(z));
    // big silver letters on blue sides
    [...'MELCOM'].forEach((ch, i) => { const q = letter(ch, '#c5cad2'); q.applyMatrix4(front.m.clone().multiply(place(mid - 2.7 + i * 1.08, 6.62, 0.85))); group.add(q); m.box(mid - 2.7 + i * 1.08 - 0.47, 6.1, 0.55, mid - 2.7 + i * 1.08 + 0.47, 7.15, 0.72, col('#2c4a86')); });
    m.box(mid - 2.4, 4.45, 0.55, mid + 2.6, 5.4, 0.66, col('#2f8fd0'));
    bag.at(null);
  }
  // the blue pyramid roof on Melcom's south corner
  bag.get('newzinc').geo(new THREE.ConeGeometry(12.6, 3.6, 4).rotateY(Math.PI / 4), col('#7f97ae'), place(-57.6 + off0('50366')[0], (town.size('50366')?.H ?? 7.6) + 1.6, -458.6 + off0('50366')[1], 0.83), 8);
  // ---- VRA / NEDCo: gate between the two cream blocks, blue lean-to, panelled upper wall ----
  bag.at(place(158.9 + off0('69011')[0], 0, -84.2 + off0('69011')[1], -0.29)); {
    const m = bag.get('metal'), k = col('#5a3526'), leaf = (a, b, z) => { m.box(a, 1.95, z - 0.04, b, 2.03, z + 0.04, k); m.box(a, 0.12, z - 0.04, b, 0.2, z + 0.04, k); for (let x = a; x <= b; x += 0.17) m.box(x - 0.018, 0.12, z - 0.02, x + 0.018, 2.0, z + 0.02, k); };
    leaf(-0.6, 3.0, 0.5); leaf(5.4, 9.2, 0.5); for (const x of [-0.7, 9.3]) bag.get('plaster').box(x - 0.25, 0, 0.2, x + 0.25, 2.4, 0.75, col('#d6c69a'));
  } bag.at(null);
  const vra = wallTo('69011', [168, -92]); if (vra) { bag.at(vra.m); bag.get('newzinc').quad([0.3, 3.0, 1.6], [vra.l - 0.3, 3.0, 1.6], [vra.l - 0.3, 3.55, 0.02], [0.3, 3.55, 0.02], col('#2f55a0'), 1.08, 0.33); bag.at(null); }
  const off = wallTo('68992', [164, -76]); if (off) { bag.at(off.m); const z0 = town.size('68992'); for (let x = 0.2; x < off.l; x += 1.25) bag.get('plaster').box(x - 0.04, z0.storey + 0.12, 0, x + 0.04, z0.H + 0.6, 0.07, col('#b9a878')); bag.get('plaster').box(-0.1, z0.storey - 0.08, 0, off.l + 0.1, z0.storey + 0.1, 0.7, col('#8d7a52')); bag.at(null); }
  // ---- solar roofs seen from above on Absa and the red-roofed supermarket block ----
  const panels = (x, z, y, ry, nx, nz, sx, sz, tilt = 0) => { for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { bag.at(place(x, y, z, ry).multiply(new THREE.Matrix4().makeRotationX(tilt))); const a = (i - (nx - 1) / 2) * (sx + 0.06), b = (j - (nz - 1) / 2) * (sz + 0.06); bag.get('glass').box(a - sx / 2, 0, b - sz / 2, a + sx / 2, 0.05, b + sz / 2, col('#101a33')); bag.get('metal').box(a - sx / 2 - 0.02, -0.03, b - sz / 2 - 0.02, a + sx / 2 + 0.02, 0.02, b + sz / 2 + 0.02, col('#aeb4b8')); } bag.at(null); };
  for (const [u, v] of [[-5.2, -3.2], [5.2, -3.2], [-5.2, 3.2], [5.2, 3.2]]) { const t = 0.698, c = Math.cos(t), s = Math.sin(t); panels(198 + off0('68959')[0] + u * c - v * s, -69.7 + off0('68959')[1] + u * s + v * c, town.size('68959').H + 0.45, -t, 4, 3, 2, 1.6); }
  // white raised roof along the big hall on Telecom Road
  bag.at(place(-154.2 + off0('63698')[0], town.size('63698').H + 0.9, -219.5 + off0('63698')[1], 0.29)); { const w = bag.get('newzinc'), p = col('#e6e6e0'); w.quad([-18, 1.1, 5], [18, 1.1, 5], [18, 3, 0], [-18, 3, 0], p, 1.08, 0.33); w.quad([18, 1.1, -5], [-18, 1.1, -5], [-18, 3, 0], [18, 3, 0], p, 1.08, 0.33); bag.get('plaster').box(-17.6, 0, -4.6, 17.6, 1.2, 4.6, col('#cbbb98')); bag.get('plaster').tri([17.6, 1.1, 4.6], [17.6, 1.1, -4.6], [17.6, 2.9, 0], col('#cbbb98')); bag.get('plaster').tri([-17.6, 1.1, -4.6], [-17.6, 1.1, 4.6], [-17.6, 2.9, 0], col('#cbbb98')); } bag.at(null);
  // compound walls: Bank of Ghana along Bank Road, with a gate
  for (const line of [[[-9, -441], [9.6, -438.5], [28, -453.2]], [[34, -457.9], [56, -475.5], [50, -485]]]) for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); bag.at(place(a[0], 0, a[1], Math.atan2(-(b[1] - a[1]), b[0] - a[0])));
    const w = bag.get('plaster'); w.box(0, 0, -0.12, l, 1.9, 0.12, col('#ddd6c4')); w.box(0, 1.9, -0.18, l, 1.98, 0.18, col('#8b7f66')); for (let s = 0; s <= l; s += 3) { w.box(s - 0.18, 0, -0.18, s + 0.18, 2.5, 0.18, col('#cfc6b0')); } for (let s = 0.2; s < l; s += 0.2) bag.get('metal').box(s - 0.012, 1.98, -0.012, s + 0.012, 2.6, 0.012, col('#2f3432'));
    town.walls.push([a, b]);
  }
  bag.at(null);
  group.add(bag.build(mats));
  return { group };
}
