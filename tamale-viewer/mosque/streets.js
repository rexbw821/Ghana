// Ground, roads, lane paint, drains and the overhead (Tamale Interchange). Road lines come from OpenStreetMap.
import * as THREE from 'three';
import { AREA, inArea, Bag, col, rng, place, groundTextures, NOISE_GLSL, clamp } from './kit.js';

const SX = AREA.x1 - AREA.x0, SZ = AREA.z1 - AREA.z0;
const DECK = 7.4;
const RAMPS = new Set(['1057104474', '1057104473', '1057104466', '1057104467']);
// northbound and southbound decks from south to north, as the map lists them
const DECKS = [['1057104474', '1057104465', '1057104466'], ['1057104467', '1057104468', '1057104473']];
const WIDTH = { trunk: 8.5, trunk_link: 6, primary: 6.4, tertiary: 8.6, unclassified: 7.6, residential: 5.2, service: 4.2 };
const TAR = /trunk|primary|secondary|tertiary|unclassified/;

export function nearestOn(px, pz, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return { t, d: Math.hypot(px - a[0] - dx * t, pz - a[1] - dz * t) };
}

// evenly spaced smooth points along a road
export function smoothPath(points, step = 3) {
  const c = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(p[0], p[2] ?? 0, p[1])), false, 'centripetal');
  const n = Math.max(2, Math.round(c.getLength() / step));
  return c.getSpacedPoints(n);
}

export function deckHeight(z) {
  const s = t => t * t * (3 - 2 * t);
  if (z > 60) return DECK * s(clamp((207 - z) / 147, 0, 1));
  if (z < -556) return DECK * s(clamp((z + 700) / 144, 0, 1)); // it stays up over the market and the north interchange
  return DECK;
}

export function buildStreets(area, mats, sat) {
  const group = new THREE.Group(), bag = new Bag(), r = rng(77);
  const byId = Object.fromEntries(area.roads.map(q => [q.id, q]));
  const flat = area.roads.filter(q => !q.b && !RAMPS.has(q.id) && q.k !== 'footway' && q.k !== 'path')
    .map(q => ({ ...q, w: WIDTH[q.k] ?? 4, tar: TAR.test(q.k) }));

  // ---- a picture that tells the ground where tarmac, packed dirt and grime are ----
  const P = 4096, K = P / SX, PZ = Math.round(SZ * K), cv = document.createElement('canvas');
  cv.width = P; cv.height = PZ;
  const g = cv.getContext('2d'), X = x => (x - AREA.x0) * K, Zp = z => (z - AREA.z0) * K;
  g.fillStyle = '#000'; g.fillRect(0, 0, P, PZ);
  g.lineCap = g.lineJoin = 'round';
  const line = (pts, w) => { g.lineWidth = w * K; g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](X(p[0]), Zp(p[1]))); g.stroke(); };
  g.globalCompositeOperation = 'lighter';
  g.filter = 'blur(9px)';
  g.strokeStyle = '#00ff00';
  for (const q of flat) if (!q.tar) line(q.p, q.w);
  g.strokeStyle = '#0000ff';
  for (const b of area.buildings) if (inArea(b.p[0][0], b.p[0][1])) line([...b.p, b.p[0]], 0.9);
  g.filter = 'blur(5px)';
  g.strokeStyle = '#ff0000';
  for (const q of flat) if (q.tar) line(q.p, q.w);
  g.filter = 'none';
  const mask = new THREE.CanvasTexture(cv);
  mask.anisotropy = 8; mask.flipY = false;

  // soft shade on the ground beneath the overhead
  const sc = document.createElement('canvas'); sc.width = 1024; sc.height = Math.round(1024 * SZ / SX);
  const sg = sc.getContext('2d'), sk = 1024 / SX; sg.fillStyle = '#000'; sg.fillRect(0, 0, 1024, sc.height);
  sg.filter = 'blur(7px)'; sg.strokeStyle = '#fff'; sg.lineWidth = 9 * sk;
  for (const ids of DECKS) for (const id of ids) { sg.beginPath(); byId[id].p.forEach((p, i) => sg[i ? 'lineTo' : 'moveTo']((p[0] - AREA.x0) * sk, (p[1] - AREA.z0) * sk)); sg.stroke(); }
  const shade = new THREE.CanvasTexture(sc); shade.flipY = false;

  const tex = groundTextures();
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, {
      mask: { value: mask }, shadeMap: { value: shade }, tA: { value: tex.asphalt.map }, tAn: { value: tex.asphalt.normalMap },
      tD: { value: tex.dirt.map }, tDn: { value: tex.dirt.normalMap }, tS: { value: sat.texture }, satBox: { value: sat.box }, satOn: sat.on,
    });
    s.vertexShader = 'varying vec3 vWp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = `varying vec3 vWp; uniform sampler2D shadeMap, mask, tA, tAn, tD, tDn, tS; uniform vec4 satBox; uniform float satOn; float gTar, gRough;\n${NOISE_GLSL}\n` + s.fragmentShader
      .replace('#include <color_fragment>', `
        vec2 w = vWp.xz, lo_ = vec2(${AREA.x0.toFixed(1)}, ${AREA.z0.toFixed(1)}), hi_ = vec2(${AREA.x1.toFixed(1)}, ${AREA.z1.toFixed(1)}), uvA = (w - lo_) / (hi_ - lo_);
        vec4 k = texture2D(mask, uvA);
        float big = fb3(vec3(w * .045, 1.)), mid = fb3(vec3(w * .4, 4.)), fine = n3(vec3(w * 3.1, 2.));
        // broken edges: sand creeps over the tarmac
        gTar = smoothstep(.40, .56, k.r + (mid - .5) * .42 + (fine - .5) * .16);
        vec3 a1 = texture2D(tA, w / 2.3).rgb, a2 = texture2D(tA, w.yx / 7.1 + .37).rgb;
        vec3 tar = mix(a1, a2, .4) * vec3(.70, .64, .57) * (.8 + big * .4);
        float inner = smoothstep(.55, 1., k.r);
        tar = mix(tar, vec3(.33, .215, .145), clamp((1. - inner) * .75 + smoothstep(.45, .8, mid) * .16, 0., .85) * (.55 + big * .5));
        tar *= 1. - smoothstep(.76, .9, n3(vec3(w * 1.6, 9.))) * .16 * inner;               // oil spots
        vec3 d1 = texture2D(tD, w / 3.1).rgb, d2 = texture2D(tD, w.yx / 11.3 + .21).rgb;
        vec3 dirt = mix(d1, d2, .5) * mix(vec3(.50, .44, .365), vec3(.71, .645, .54), smoothstep(.3, .75, big)) * (.85 + mid * .3);
        dirt = mix(dirt, dirt * vec3(1.12, 1.08, 1.02), k.g * .6);
        dirt *= 1. - k.b * .38;
        dirt = mix(dirt, vec3(.21, .15, .11) * (.6 + fine), smoothstep(.62, .75, fb3(vec3(w * .85, 7.))) * .4);
        vec3 c = mix(dirt, tar, gTar);
        c *= mix(vec3(1.), vec3(.60, .54, .48), texture2D(shadeMap, uvA).r);
        // beyond the detailed square the ground is the streamed satellite picture
        vec2 e_ = min(w - lo_, hi_ - w); float edge = smoothstep(38., 3., min(e_.x, e_.y) + (mid - .5) * 26.);
        if (edge > 0.) {
          vec2 q = (w - satBox.xy) / satBox.zw; vec3 far = vec3(.36, .27, .19) * (.8 + big * .4);
          float got = satOn * step(0., q.x) * step(q.x, 1.) * step(0., q.y) * step(q.y, 1.);
          vec4 sc = texture2D(tS, vec2(q.x, 1. - q.y));
          float fade = smoothstep(1800., 1300., length(w));
          far = mix(far, sc.rgb * 1.05, got * sc.a * fade);
          c = mix(c, far, edge); gTar *= 1. - edge;
        }
        diffuseColor.rgb = c;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.97, .8, gTar);')
      .replace('#include <normal_fragment_maps>', `
        { vec2 w = vWp.xz; float near_ = 1. - smoothstep(20., 90., length(vViewPosition));
          vec3 n1 = texture2D(tDn, w / 3.1).xyz * 2. - 1., n2 = texture2D(tAn, w / 2.3).xyz * 2. - 1.;
          vec3 t = mix(n1 * vec3(1.1, 1.1, 1.), n2 * vec3(.55, .55, 1.), gTar);
          t.xy *= near_;
          normal = normalize((viewMatrix * vec4(normalize(vec3(t.x, 1., t.y)), 0.)).xyz); }`);
  };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000, 1, 1).rotateX(-Math.PI / 2), mat);
  ground.receiveShadow = true;
  ground.name = 'ground';
  group.add(ground);

  // ---- lane paint, worn thin ----
  const paint = [], paintUv = [];
  const covered = (x, z, self) => flat.some(q => q !== self && q.tar && q.p.some((p, i) => i && nearestOn(x, z, q.p[i - 1], p).d < q.w / 2 + 0.7));
  const strip = (a, b, w, y = 0.012, ya = 0, yb = ya) => {
    const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, nx = -dz / l * w / 2, nz = dx / l * w / 2;
    for (const [p, h, s] of [[a, ya, 1], [b, yb, 1], [b, yb, -1], [a, ya, 1], [b, yb, -1], [a, ya, -1]]) paint.push(p.x + nx * s, h + y, p.z + nz * s);
  };
  const offset = (pts, i, d) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: pts[i].x - (b.z - a.z) / l * d, z: pts[i].z + (b.x - a.x) / l * d, y: pts[i].y };
  };
  for (const q of flat) {
    if (!q.tar || !q.p.some(p => inArea(p[0], p[1]))) continue;
    const pts = smoothPath(q.p, 1.5), e = q.w / 2 - 0.35;
    for (let i = 1; i < pts.length; i++) {
      if (!inArea(pts[i].x, pts[i].z, 14)) continue;
      for (const s of [-e, e]) { const a = offset(pts, i - 1, s), b = offset(pts, i, s); if (!covered(b.x, b.z, q) && !covered(a.x, a.z, q)) strip(a, b, 0.13); }
      if (!q.one && i % 4 < 2 && !covered(pts[i].x, pts[i].z, q)) strip(pts[i - 1], pts[i], 0.13);
    }
  }
  // the zebra crossing by the mosque's south-west side, seen in the drone video
  for (let i = 0; i < 9; i++) {
    const t = (i - 4) * 0.92, dx = 0.969, dz = -0.247, cx = -4.5, cz = 24.0;
    strip({ x: cx - dz * t - dx * 1.5, z: cz + dx * t - dz * 1.5 }, { x: cx - dz * t + dx * 1.5, z: cz + dx * t + dz * 1.5 }, 0.46);
  }
  const wornMat = (color, op) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.8, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false });
    m.onBeforeCompile = s => {
      s.vertexShader = 'varying vec3 vWp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = transformed;');
      s.fragmentShader = `varying vec3 vWp;\n${NOISE_GLSL}\n` + s.fragmentShader.replace('#include <color_fragment>',
        `diffuseColor.a = ${op} * smoothstep(.22, .6, fb3(vec3(vWp.xz * 1.7, 3.)) * .6 + n3(vec3(vWp.xz * 9., 1.)) * .4);`);
    };
    return m;
  };

  // ---- open concrete drains with crossing slabs, along the two mosque streets ----
  const drains = [];
  const drain = (id, side, from, to, gap = 1.25, zmax = 999) => {
    const q = flat.find(f => f.id === id), pts = smoothPath(q.p, 1.25), c = bag.get('concrete'), dark = bag.get('matte');
    const grey = col('#a79f92');
    for (let i = 1; i < pts.length; i++) {
      const a = offset(pts, i - 1, side * (q.w / 2 + gap)), b = offset(pts, i, side * (q.w / 2 + gap));
      if (a.x < from || a.x > to || a.z > zmax || covered(a.x, a.z, q) || covered(b.x, b.z, q)) continue;
      const l = Math.hypot(b.x - a.x, b.z - a.z), ry = Math.atan2(-(b.z - a.z), b.x - a.x), x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
      const nx = Math.sin(ry), nz = Math.cos(ry);
      for (const s of [-1, 1]) c.block(x + nx * s * 0.42, 0.05, z + nz * s * 0.42, l + 0.02, 0.24, 0.14, grey, ry);
      dark.block(x, 0.012, z, l + 0.02, 0.02, 0.72, col('#1a1410'), ry);
      if (r() < 0.62) c.block(x, 0.15, z, r.range(0.5, 1.1), 0.09, 0.98, grey.clone().multiplyScalar(r.range(0.7, 1.05)), ry + r.range(-0.05, 0.05), 0, r.range(-0.03, 0.03));
      drains.push([x, z]);
    }
  };
  drain('1057112741', 1, -14, 140); drain('1057112741', -1, 48, 110);
  drain('4827377', -1, 0, 60, 1.25, -56); drain('4827377', 1, -10, 24, 0.9);
  drain('4845707', 1, -160, -52); drain('4845707', -1, -160, -58);
  // the wider area: drains on both outer edges of the main streets, skipped where another road or a wall is in the way
  const boxed = area.buildings.map(b => [Math.min(...b.p.map(p => p[0])), Math.min(...b.p.map(p => p[1])), Math.max(...b.p.map(p => p[0])), Math.max(...b.p.map(p => p[1])), b.p]);
  const inside = (x, z) => boxed.some(([a, b, c, d, p]) => { if (x < a || x > c || z < b || z > d) return false; let k = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) k = !k; return k; });
  const crossed = (x, z, self) => flat.some(q => q !== self && q.p.some((p, i) => i && nearestOn(x, z, q.p[i - 1], p).d < q.w / 2 + 0.6));
  const grey2 = col('#a79f92'), dc = new Bag(), dug = [];
  for (const id of ['4830913', '152283498', '8153517', '316037699', '167791945', '4827385', '4827381', '170295046', '337514581', '490948003', '4830918', '4845664', '4830919', '1057104475', '1057104476']) {
    const q = flat.find(f => f.id === id); if (!q) continue;
    const pts = smoothPath(q.p, 2.5);
    for (const side of [-1, 1]) for (let i = 1; i < pts.length; i++) {
      const a = offset(pts, i - 1, side * (q.w / 2 + 1.1)), b = offset(pts, i, side * (q.w / 2 + 1.1)), x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
      if (!inArea(x, z, 12) || Math.sin(i * 0.31 + side) > 0.86 || crossed(a.x, a.z, q) || crossed(b.x, b.z, q) || inside(x, z) || dug.some(e => e[2] !== id + side && Math.abs(e[0] - x) < 2.6 && Math.abs(e[1] - z) < 2.6)) continue;
      dug.push([x, z, id + side]);
      const l = Math.hypot(b.x - a.x, b.z - a.z), ry = Math.atan2(-(b.z - a.z), b.x - a.x), nx = Math.sin(ry), nz = Math.cos(ry), c = dc.get('concrete');
      for (const s of [-1, 1]) c.block(x + nx * s * 0.42, 0.05, z + nz * s * 0.42, l + 0.03, 0.24, 0.14, grey2, ry);
      dc.get('matte').block(x, 0.012, z, l + 0.03, 0.02, 0.72, col('#1a1410'), ry);
      for (const t of [-0.6, 0.6]) if (r() < 0.5) c.block(x + Math.cos(ry) * t, 0.15, z - Math.sin(ry) * t, r.range(0.6, 1.1), 0.09, 0.98, grey2.clone().multiplyScalar(r.range(0.72, 1.05)), ry);
    }
  }
  // raised strip between the two halves of the high streets
  for (const [ia, ib] of [['4830913', '152283498'], ['8153517', '316037699'], ['1057104475', '1057104476']]) {
    const A2 = smoothPath(byId[ia].p, 2.5), B2 = smoothPath(byId[ib].p, 2.5), other = flat.filter(q => q.id !== ia && q.id !== ib);
    let prev = null, n = 0;
    for (const a of A2) {
      let near = B2[0], best = 1e9; for (const b of B2) { const d = (b.x - a.x) ** 2 + (b.z - a.z) ** 2; if (d < best) { best = d; near = b; } }
      const gap = Math.sqrt(best), now = { x: (a.x + near.x) / 2, z: (a.z + near.z) / 2 }, ok = gap > 5 && gap < 24 && inArea(now.x, now.z, 10) && ++n % 34 > 3 && !other.some(q => q.p.some((p, i) => i && nearestOn(now.x, now.z, q.p[i - 1], p).d < q.w / 2 + 1)) && !(ia === '1057104475' && gap > 26);
      if (ok && prev) { const l = Math.hypot(now.x - prev.x, now.z - prev.z), ry = Math.atan2(-(now.z - prev.z), now.x - prev.x), w = Math.max(0.9, gap - 8.6), x = (now.x + prev.x) / 2, z = (now.z + prev.z) / 2; if (l < 6) { dc.get('concrete').block(x, 0.06, z, l + 0.05, 0.3, w, col('#b9b0a2'), ry); dc.get('matte').block(x, 0.2, z, l + 0.05, 0.06, w - 0.36, col('#7d5f47'), ry); } }
      prev = ok ? now : null;
    }
  }
  group.add(dc.build(mats));

  // ---- the overhead ----
  const join = ids => ids.flatMap((id, n) => byId[id].p.slice(n ? 1 : 0)).filter(Boolean);
  const decks = DECKS.map(join).map(p => {
    const pts = smoothPath(p, 3);
    pts.forEach(q => { q.y = deckHeight(q.z); });
    return pts;
  });
  const W = 3.85, conc = col('#c3b59d'), pale = col('#d8cbb3'), tarC = col('#aeaba6');
  for (const [di, pts] of decks.entries()) {
    const c = bag.get('concrete'), top = bag.get('asphaltDeck');
    // outline across the deck, listed anticlockwise when looking along the road: [offset, height]
    const shell = [[W, 1.0], [W + 0.3, 1.0], [W + 0.42, -0.02], [W + 0.42, -0.42], [W - 0.2, -0.62], [2.4, -0.7], [2.0, -1.7], [-2.0, -1.7], [-2.4, -0.7], [-W + 0.2, -0.62], [-W - 0.42, -0.42], [-W - 0.42, -0.02], [-W - 0.3, 1.0], [-W, 1.0], [-W + 0.12, 0]];
    const at = (i, [d, h]) => { const o = offset(pts, i, d); return [o.x, o.y + h, o.z]; };
    let run = 0;
    for (let i = 1; i < pts.length; i++) {
      const low = Math.max(pts[i].y, pts[i - 1].y), l = pts[i].distanceTo(pts[i - 1]);
      for (let k = 0; k < shell.length - 1; k++) {
        let A = shell[k], B = shell[k + 1];
        if (low < 3.4 && k >= 3 && k <= 9) continue; // the ramp stands on filled ground, not on beams
        c.quad(at(i - 1, A), at(i, A), at(i, B), at(i - 1, B), k === 1 || k === 0 ? pale : conc, 0.25, 0.25, run * 0.25);
      }
      c.quad(at(i - 1, [W - 0.12, 0]), at(i, [W - 0.12, 0]), at(i, [W, 1]), at(i - 1, [W, 1]), pale, 0.25, 0.25, run * 0.25);
      top.quad(at(i - 1, [-W + 0.1, 0]), at(i - 1, [W - 0.1, 0]), at(i, [W - 0.1, 0]), at(i, [-W + 0.1, 0]), tarC, 0.3);
      if (low < 3.4) for (const s of [1, -1]) { // retaining wall
        const e = s * (W + 0.42), a = at(i - 1, [e, 0]), b = at(i, [e, 0]), a0 = [a[0], 0, a[2]], b0 = [b[0], 0, b[2]];
        s > 0 ? c.quad(a, b, b0, a0, conc, 0.25) : c.quad(a0, b0, b, a, conc, 0.25);
      }
      if (i % 5 < 2) strip(pts[i - 1], pts[i], 0.14, 0.02, pts[i - 1].y, pts[i].y);
      for (const s of [-3.35, 3.35]) { const a = offset(pts, i - 1, s), b = offset(pts, i, s); strip(a, b, 0.13, 0.02, a.y, b.y); }
      run += l;
    }
  }
  // the drawn winding of the shell depends on the road's direction, so show both faces
  // piers: a cross-beam under both decks on two round columns, never in a road
  const piers = [], A = decks[0], B = decks[1];
  let last = 0;
  for (let i = 2, run = 0; i < A.length - 2; i++) {
    run += A[i].distanceTo(A[i - 1]);
    if (A[i].y < 4.2 || run - last < 23) continue;
    let near = B[0]; for (const q of B) if (q.distanceToSquared(A[i]) < near.distanceToSquared(A[i])) near = q;
    const mid = { x: (A[i].x + near.x) / 2, z: (A[i].z + near.z) / 2 }, span = Math.hypot(A[i].x - near.x, A[i].z - near.z);
    const ry = Math.atan2(-(near.z - A[i].z), near.x - A[i].x), ux = Math.cos(ry), uz = -Math.sin(ry);
    const feet = [-1, 1].map(s => ({ x: mid.x + ux * s * (span / 2 - 0.4), z: mid.z + uz * s * (span / 2 - 0.4) }));
    if (feet.some(f => flat.some(q => q.tar && q.p.some((p, j) => j && nearestOn(f.x, f.z, q.p[j - 1], p).d < q.w / 2 + 0.8)))) continue;
    last = run;
    const c = bag.get('concrete'), h = A[i].y - 1.7;
    c.block(mid.x, h - 0.65, mid.z, span + 6.4, 1.3, 1.9, conc, ry);
    for (const f of feet) {
      c.geo(new THREE.CylinderGeometry(0.85, 0.85, h - 1.2, 24), conc, place(f.x, (h - 1.2) / 2, f.z), 2);
      c.block(f.x, 0.12, f.z, 2.6, 0.5, 2.6, conc, ry);
      piers.push({ x: f.x, z: f.z, r: 1.35 });
    }
  }
  // tall double-arm lamps between the two decks
  const lamps = [];
  for (let i = 4, run = 0; i < A.length - 4; i++) {
    run += A[i].distanceTo(A[i - 1]);
    if (run < 30 || A[i].y < 1.5) continue;
    run = 0;
    let near = B[0]; for (const q of B) if (q.distanceToSquared(A[i]) < near.distanceToSquared(A[i])) near = q;
    const x = (A[i].x + near.x) / 2, z = (A[i].z + near.z) / 2, y = A[i].y, ry = Math.atan2(-(near.z - A[i].z), near.x - A[i].x);
    lampPost(bag, x, y, z, ry, 9.5, 2);
    lamps.push([x, y + 9.4, z]);
  }

  bag.at(null);
  const deckMat = new THREE.MeshStandardMaterial({ map: tex.asphalt.map, normalMap: tex.asphalt.normalMap, vertexColors: true, roughness: 0.85, side: THREE.DoubleSide, color: 0xcfc6bd });
  const conc2 = mats.concrete.clone();
  conc2.onBeforeCompile = mats.concrete.onBeforeCompile; conc2.customProgramCacheKey = mats.concrete.customProgramCacheKey;
  conc2.side = THREE.DoubleSide;
  group.add(bag.build({ ...mats, concrete: conc2, asphaltDeck: deckMat }));
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.Float32BufferAttribute(paint, 3));
  pg.setAttribute('normal', new THREE.Float32BufferAttribute(paint.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  const lines = new THREE.Mesh(pg, wornMat(0xe6dfcf, '.8'));
  lines.material.side = THREE.DoubleSide;
  lines.receiveShadow = true;
  lines.userData.noAO = true;
  group.add(lines);

  const onRoad = (x, z, pad = 0) => flat.some(q => q.p.some((p, i) => i && nearestOn(x, z, q.p[i - 1], p).d < q.w / 2 + pad));
  // height of the overhead under a point, or null
  function deckAt(x, z) {
    for (const pts of decks) for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      if (Math.abs(a.x - x) > 9 || Math.abs(a.z - z) > 9) continue;
      const n = nearestOn(x, z, [a.x, a.z], [b.x, b.z]);
      if (n.d < W + 0.5) return { y: a.y + (b.y - a.y) * n.t, edge: n.d };
    }
    return null;
  }
  return { group, flat, byId, decks, piers, drains, lamps, onRoad, deckAt, ground };
}

export function lampPost(bag, x, y, z, ry, h, arms = 1) {
  const m = bag.get('metal'), steel = col('#aeb4b3'), ux = Math.cos(ry), uz = -Math.sin(ry);
  m.rod([x, y, z], [x, y + h, z], 0.11, 0.065, steel, 9);
  m.block(x, y + 0.2, z, 0.34, 0.4, 0.34, steel, ry);
  for (const s of arms === 2 ? [-1, 1] : [1]) {
    m.rod([x, y + h - 0.1, z], [x + ux * s * 1.7, y + h + 0.35, z + uz * s * 1.7], 0.045, 0.035, steel, 6);
    m.block(x + ux * s * 2.0, y + h + 0.4, z + uz * s * 2.0, 0.75, 0.1, 0.24, col('#4fae97'), ry, 0, s * 0.15);
  }
}
