// Turns roads.bin / roads.json (made by build_roads.py) into the 3D road network.
import * as THREE from 'three';
import { Bag, col, groundTextures, NOISE_GLSL, clamp } from '../mosque/kit.js';
import { lampPost } from '../mosque/streets.js';

export async function loadNetwork() {
  const [d, buf] = await Promise.all([fetch('roads.json').then(r => r.json()), fetch('roads.bin').then(r => r.arrayBuffer())]);
  const part = n => { const q = d.parts[n]; return { v: new Float32Array(buf, q.v[0], q.v[1]), i: q.i && new Uint32Array(buf, q.i[0], q.i[1]) }; };
  const { x0, z0, g, nx, nz } = d.grid, H = part('heights').v;
  // height on the ground triangles: must match height() in build_roads.py
  const height = (x, z) => {
    const fx = (x - x0) / g, fz = (z - z0) / g, i = clamp(Math.floor(fx), 0, nx - 2), j = clamp(Math.floor(fz), 0, nz - 2), u = fx - i, v = fz - j;
    const a = H[j * nx + i], b = H[j * nx + i + 1], c = H[(j + 1) * nx + i], e = H[(j + 1) * nx + i + 1];
    return u >= v ? a + (b - a) * u + (e - b) * v : a + (e - c) * u + (c - a) * v;
  };
  return { d, part, height, H };
}

// a corner's direction comes from the slope of the hill, so light runs smoothly over roads and grass alike
function normals(v, height) {
  const n = new Int16Array(v.length), s = 8;
  for (let i = 0; i < v.length; i += 3) {
    const x = v[i], z = v[i + 2], a = (height(x - s, z) - height(x + s, z)) / (2 * s), b = (height(x, z - s) - height(x, z + s)) / (2 * s), l = 32767 / Math.hypot(a, 1, b);
    n[i] = a * l; n[i + 1] = l; n[i + 2] = b * l;
  }
  return new THREE.BufferAttribute(n, 3, true);
}

const LOOK = { // [colour code, roughness]
  tar: [`vec3 c = mix(tA1, tA2, .45) * vec3(.52, .53, .55) * (.86 + big * .28);
    c = mix(c, vec3(.20, .17, .14), smoothstep(.62, .85, mid) * .16);`, '.86'],
  lot: [`vec3 c = mix(tA1, tA2, .5) * vec3(.80, .77, .71) * (.8 + big * .4); c = mix(c, vec3(.40, .29, .20), smoothstep(.5, .8, mid) * .32);`, '.92'],
  block: [`vec2 q = w * vec2(5., 10.); q.x += step(1., mod(q.y, 2.)) * .5; vec2 f_ = abs(fract(q) - .5); float aw = clamp(length(fwidth(q)) * 1.2, 0., 1.);
    float joint = smoothstep(.40, .47, max(f_.x * .96, f_.y * .9)) * (1. - aw); float tone = mix(h31(vec3(floor(q), 1.)), .5, aw);
    vec3 c = vec3(.47, .425, .375) * (.82 + tone * .26) * (.85 + big * .3) * (1. - joint * .45); c = mix(c, vec3(.36, .27, .19), smoothstep(.5, .85, mid) * .3);`, '.95'],
  slab: [`vec3 c = vec3(.56, .54, .49) * (.84 + big * .3) * (.92 + fine * .12); vec2 f_ = abs(fract(w / 1.8) - .5); float aw = clamp(length(fwidth(w / 1.8)) * 30., 0., 1.);
    c *= 1. - smoothstep(.485, .497, max(f_.x, f_.y)) * .4 * (1. - aw); c = mix(c, vec3(.34, .27, .2), smoothstep(.55, .85, mid) * .28);`, '.92'],
  dirt: [`vec3 c = mix(tD1, tD2, .5) * mix(vec3(.74, .58, .47), vec3(.96, .80, .64), big) * (.85 + mid * .3);`, '.98'],
  drain: [`vec3 c = vec3(.10, .085, .07) * (.7 + fine * .6);`, '.9'],
  water: [`vec3 c = vec3(.10, .115, .075) * (.8 + big * .4);`, '.22'],
  verge: [`float dry = smoothstep(.35, .72, big + (mid - .5) * .35);
    vec3 grass = mix(vec3(.115, .175, .055), vec3(.235, .25, .095), dry) * (.72 + mid * .4 + fine * .22);
    vec3 earth = mix(tD1, tD2, .5) * vec3(.80, .63, .50);
    vec3 c = mix(grass, earth, smoothstep(.60, .74, fb3(vec3(w * .11, 8.)) + (fine - .5) * .14) * .85);`, '.97'],
};

export function buildNetwork(net, mats) {
  const { d, part, height } = net, group = new THREE.Group(), tex = groundTextures();
  const photo = { map: { value: null }, box: { value: new THREE.Vector4(0, 0, 1, 1) }, road: { value: 0 }, land: { value: 0 } };
  const surface = (kind, extra = {}) => {
    const m = new THREE.MeshStandardMaterial({ roughness: 1, ...extra }), [code, rough] = LOOK[kind], tar = kind === 'tar' || kind === 'lot';
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { tA: { value: tex.asphalt.map }, tD: { value: tex.dirt.map }, tN: { value: tar ? tex.asphalt.normalMap : tex.dirt.normalMap }, tS: photo.map, sBox: photo.box, sOn: kind === 'verge' ? photo.land : photo.road });
      s.vertexShader = 'varying vec3 vWp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz;');
      s.fragmentShader = `varying vec3 vWp; uniform sampler2D tA, tD, tN, tS; uniform vec4 sBox; uniform float sOn;\n${NOISE_GLSL}\n` + s.fragmentShader
        .replace('#include <color_fragment>', `{ vec2 w = vWp.xz;
          float big = fb3(vec3(w * .045, 1.)), mid = fb3(vec3(w * .4, 4.)), fine = n3(vec3(w * 3.1, 2.));
          vec3 tA1 = texture2D(tA, w / 2.3).rgb, tA2 = texture2D(tA, w.yx / 7.1 + .37).rgb, tD1 = texture2D(tD, w / 3.1).rgb, tD2 = texture2D(tD, w.yx / 11.3 + .21).rgb;
          ${code}
          vec2 q_ = (w - sBox.xy) / sBox.zw; float in_ = step(0., q_.x) * step(q_.x, 1.) * step(0., q_.y) * step(q_.y, 1.);
          if (sOn > 0.) { vec4 s_ = texture2D(tS, vec2(q_.x, 1. - q_.y)); c = mix(c, s_.rgb * 1.1, sOn * in_ * s_.a); }
          diffuseColor.rgb = c; }`)
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor = ${rough};`)
        .replace('#include <normal_fragment_maps>', `{ float near_ = 1. - smoothstep(12., 60., length(vViewPosition)); vec3 t = texture2D(tN, vWp.xz / ${tar ? '2.3' : '3.1'}).xyz * 2. - 1.;
          normal = normalize(normal + mat3(viewMatrix) * vec3(t.x, 0., t.y) * near_ * ${{ water: '.05', block: '.12', slab: '.1' }[kind] ?? (tar ? '.4' : '.7')}); }`);
    };
    m.customProgramCacheKey = () => 'knust-' + kind;
    return m;
  };
  const meshOf = (v, i, mat, name) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(v, 3)); g.setAttribute('normal', normals(v, height)); if (i) g.setIndex(new THREE.BufferAttribute(i, 1));
    if (!i || i.length < 9000) { const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.name = name; group.add(m); return m; }
    // share out the triangles by 500 m squares, so that only what you see is drawn
    const all = new THREE.Group(), cells = new Map(); all.name = name;
    for (let k = 0; k < i.length; k += 3) { const a = i[k] * 3, key = Math.floor(v[a] / 500) + ',' + Math.floor(v[a + 2] / 500); let c = cells.get(key); if (!c) cells.set(key, c = []); c.push(i[k], i[k + 1], i[k + 2]); }
    const box = new THREE.Box3(), p = new THREE.Vector3();
    for (const c of cells.values()) {
      const h = new THREE.BufferGeometry(); h.setAttribute('position', g.attributes.position); h.setAttribute('normal', g.attributes.normal); h.setIndex(c);
      box.makeEmpty(); for (const k of c) box.expandByPoint(p.set(v[k * 3], v[k * 3 + 1], v[k * 3 + 2])); h.boundingBox = box.clone(); h.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const m = new THREE.Mesh(h, mat); m.receiveShadow = true; all.add(m);
    }
    group.add(all); return all;
  };
  const surf = Object.fromEntries(Object.keys(LOOK).map(k => [k, surface(k)]));
  for (const k of ['tar', 'lot', 'block', 'slab', 'dirt', 'drain', 'water', 'verge']) { const p = part(k); if (p.i?.length) meshOf(p.v, p.i, surf[k], k); }

  // ---- the open ground, in pieces so that only what you see is drawn ----
  const { x0, z0, g: G, nx, nz } = d.grid, cut = part('cut').v, STEP = 64;
  for (let j0 = 0; j0 < nz - 1; j0 += STEP) for (let i0 = 0; i0 < nx - 1; i0 += STEP) {
    const w = Math.min(STEP, nx - 1 - i0), h = Math.min(STEP, nz - 1 - j0), v = new Float32Array((w + 1) * (h + 1) * 3), idx = [];
    for (let j = 0, k = 0; j <= h; j++) for (let i = 0; i <= w; i++) { v[k++] = x0 + (i0 + i) * G; v[k++] = net.H[(j0 + j) * nx + i0 + i]; v[k++] = z0 + (j0 + j) * G; }
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (!cut[(j0 + j) * (nx - 1) + i0 + i]) { const a = j * (w + 1) + i, b = a + 1, c = a + w + 1, e = c + 1; idx.push(a, e, b, a, c, e); }
    if (idx.length) meshOf(v, new Uint32Array(idx), surf.verge, 'ground');
  }

  // ---- paint, worn ----
  const paintMat = new THREE.MeshStandardMaterial({ color: 0xe9e5d8, roughness: .8, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  paintMat.onBeforeCompile = s => {
    s.vertexShader = 'varying vec3 vWp;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = transformed;');
    s.fragmentShader = `varying vec3 vWp;\n${NOISE_GLSL}\n` + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.a = .88 * smoothstep(.16, .52, fb3(vec3(vWp.xz * 1.7, 3.)) * .6 + n3(vec3(vWp.xz * 9., 1.)) * .4);');
  };
  const paints = ['paint', 'deckpaint'].map(k => { const p = part(k); if (!p.i?.length) return null; const m = meshOf(p.v, p.i, paintMat, k); m.position.y = .006; m.traverse(o => { o.renderOrder = 2; }); return m; }).filter(Boolean);

  // ---- kerbs: concrete, with the black and white blocks where the drive video shows them ----
  { const all = part('kerb').v, cells = new Map(); for (let k = 0; k < all.length; k += 13) { const key = Math.floor(all[k] / 500) + ',' + Math.floor(all[k + 2] / 500); if (!cells.has(key)) cells.set(key, []); cells.get(key).push(k); }
    const kerbMat = new THREE.MeshStandardMaterial({ roughness: .9, side: THREE.DoubleSide });
    for (const own of cells.values()) { const n = own.length, F = [[-.06, -.06], [.025, .13], [.05, .15], [.2, .15], [.22, -.06]], pos = new Float32Array(n * 4 * 18), nor = new Float32Array(n * 4 * 18), uv = new Float32Array(n * 4 * 12); let p = 0, q = 0;
    for (let s = 0; s < n; s++) {
      const [ax, ay, az, anx, anz, bx, by, bz, bnx, bnz, run, L, painted] = all.subarray(own[s], own[s] + 13);
      for (let f = 0; f < 4; f++) {
        const [o0, h0] = F[f], [o1, h1] = F[f + 1], l = Math.hypot(o1 - o0, h1 - h0), no = -(h1 - h0) / l, ny = (o1 - o0) / l;
        const A = [ax + anx * o0, ay + h0, az + anz * o0, anx, anz, run], B = [bx + bnx * o0, by + h0, bz + bnz * o0, bnx, bnz, run + L], C = [bx + bnx * o1, by + h1, bz + bnz * o1, bnx, bnz, run + L], D = [ax + anx * o1, ay + h1, az + anz * o1, anx, anz, run];
        for (const c of [A, C, B, A, D, C]) { pos[p] = c[0]; pos[p + 1] = c[1]; pos[p + 2] = c[2]; nor[p] = c[3] * no; nor[p + 1] = ny; nor[p + 2] = c[4] * no; p += 3; uv[q++] = c[5]; uv[q++] = painted; }
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const mesh = new THREE.Mesh(g, kerbMat); mesh.name = 'kerbs'; mesh.receiveShadow = true; group.add(mesh); }
    kerbMat.onBeforeCompile = s => {
      s.vertexShader = 'varying vec3 vWp; varying vec2 vK;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = transformed; vK = uv;');
      s.fragmentShader = `varying vec3 vWp; varying vec2 vK;\n${NOISE_GLSL}\n` + s.fragmentShader.replace('#include <color_fragment>', `{ float a = fb3(vWp * 1.4), b = n3(vWp * 7.);
        vec3 c = vec3(.50, .48, .43) * (.75 + a * .45); float aw = clamp(fwidth(vK.x) * 1.4, 0., 1.);
        c *= 1. - (1. - smoothstep(.0, .03 + aw * .1, abs(fract(vK.x) - .5))) * .35 * (1. - aw);
        vec3 bw = mix(mix(vec3(.035), vec3(.80, .79, .75), step(.5, fract(vK.x / 2.))), vec3(.36), aw);
        c = mix(c, bw, vK.y * smoothstep(.2, .45, a * .6 + b * .4)); c = mix(c, vec3(.33, .21, .14), smoothstep(.5, .85, a) * .35); diffuseColor.rgb = c; }`);
    };
  }

  // ---- things that stand up: bridge, rails, humps, lamps, bus stops ----
  const plain = { metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .55, metalness: .3 }), concrete: new THREE.MeshStandardMaterial({ map: mats.concrete.map, normalMap: mats.concrete.normalMap, vertexColors: true, roughness: .9, side: THREE.DoubleSide }), matte: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, side: THREE.DoubleSide }) };
  const bag = new Bag(), conc = col('#b9b1a2'), decks = [];
  const side = (P, i, s) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; return [P[i][0] - (b[2] - a[2]) / l * s, P[i][2] + (b[0] - a[0]) / l * s]; };
  { const p = part('deck'); if (p.i?.length) { meshOf(p.v, p.i, surf.tar, 'deck').traverse(o => { o.castShadow = true; }); } }
  for (const { w, p } of d.deck) {
    decks.push({ w, p }); const c = bag.get('concrete'), W = w / 2;
    const shell = [[W, .02], [W + .15, .95], [W + .4, .95], [W + .5, -.35], [W - .3, -1.15], [-W + .3, -1.15], [-W - .5, -.35], [-W - .4, .95], [-W - .15, .95], [-W, .02]];
    for (let i = 1; i < p.length; i++) for (let k = 0; k < shell.length - 1; k++) {
      const at = (j, [o, h]) => { const q = side(p, j, o); return [q[0], p[j][1] + h, q[1]]; };
      c.quad(at(i - 1, shell[k]), at(i, shell[k]), at(i, shell[k + 1]), at(i - 1, shell[k + 1]), conc, .25);
    }
  }
  for (const [x, y, z, top] of d.piers) if (top - y > 2.5) for (const o of [-2.4, 2.4]) bag.get('concrete').rod([x + o * .2, y - .3, z + o], [x + o * .2, top - 1.1, z + o], .5, .5, conc, 18);
  const railing = (p, h = 1, color = '#8f9a96') => { const m = bag.get('metal'), c = col(color); for (let i = 0; i < p.length; i++) { const [x, y, z] = p[i]; m.rod([x, y, z], [x, y + h, z], .04, .04, c, 5); if (i) for (const k of [.5, 1]) m.rod([p[i - 1][0], p[i - 1][1] + h * k, p[i - 1][2]], [x, y + h * k, z], .03, .03, c, 5); } };
  for (const r of d.rails) railing(r);
  for (const f of d.footbridge) { // the footbridge over the highway: level across the road, sloping down at both ends
    let run = [0]; for (let i = 1; i < f.length; i++) run.push(run[i - 1] + Math.hypot(f[i][0] - f[i - 1][0], f[i][2] - f[i - 1][2]));
    const L = run.at(-1), top = Math.max(...f.map(q => q[1])) + 5.7, p = f.map((q, i) => { const e = clamp(Math.min(run[i], L - run[i]) / 38, 0, 1); return [q[0], q[1] + (top - q[1]) * e, q[2]]; }), c = bag.get('concrete');
    for (let i = 1; i < p.length; i++) { const at = (j, o, h) => { const q = side(p, j, o); return [q[0], p[j][1] + h, q[1]]; }; for (const [a, b, h, k] of [[-1.3, 1.3, 0, 0], [1.3, 1.3, 0, -.35], [1.3, -1.3, -.35, -.35], [-1.3, -1.3, -.35, 0]]) c.quad(at(i - 1, a, h), at(i, a, h), at(i, b, k), at(i - 1, b, k), conc, .3); if (i % 5 === 0 && p[i][1] - f[i][1] > 2) c.rod([f[i][0], f[i][1] - .2, f[i][2]], [p[i][0], p[i][1] - .3, p[i][2]], .28, .28, conc, 10); }
    for (const s of [-1.2, 1.2]) railing(p.map((q, i) => { const e = side(p, i, s); return [e[0], q[1], e[1]]; }), 1.1, '#2f6f55');
  }
  for (const [x, z, a, w] of d.bumps) { // speed hump: a low rounded ridge with worn white arrows of paint
    const m = bag.get('matte'), c = Math.cos(a), s = Math.sin(a), P = [[-1, 0], [-.6, .055], [-.2, .085], [.2, .085], [.6, .055], [1, 0]], at = ([u, h], o) => { const X = x + c * u - s * o, Z = z + s * u + c * o; return [X, height(X, Z) + h + .008, Z]; };
    const n = Math.round(w / .8); for (let i = 0; i < n; i++) for (let k = 0; k < 5; k++) { const o = -w / 2 + i * w / n, e = o + w / n; m.quad(at(P[k], e), at(P[k + 1], e), at(P[k + 1], o), at(P[k], o), col(i % 2 && k !== 2 ? '#c9c4b4' : '#45464a')); }
  }
  for (const [x, y, z, ry] of d.stops) { const m = bag.get('metal'), t = bag.get('matte'); m.rod([x, y, z], [x, y + 2.5, z], .035, .035, col('#8d9593'), 6); t.block(x, y + 2.35, z, .5, .5, .04, col('#1f4fa3'), ry + Math.PI / 2); t.block(x, y + 2.35, z, .3, .2, .06, col('#f2f2ee'), ry + Math.PI / 2); }
  const still = bag.build(plain); group.add(still);

  const inst = (make, all) => { const cells = {}; for (const l of all) (cells[Math.floor(l[0] / 500) + ',' + Math.floor(l[2] / 500)] ??= []).push(l); for (const list of Object.values(cells)) stand(make, list); };
  const stand = (make, list) => { const b = new Bag(); make(b); for (const [name, geo] of b.parts()) { const m = new THREE.InstancedMesh(geo, plain[name], list.length), q = new THREE.Matrix4(); list.forEach(([x, y, z, ry], i) => m.setMatrixAt(i, q.makeRotationY(ry).setPosition(x, y, z))); m.castShadow = true; m.computeBoundingSphere(); group.add(m); } };
  const solar = d.lamps.filter(l => l[4]), grid = d.lamps.filter(l => !l[4]);
  if (grid.length) inst(b => lampPost(b, 0, 0, 0, 0, 7.6, 1), grid);
  if (solar.length) inst(b => { lampPost(b, 0, 0, 0, 0, 7, 1); b.get('matte').block(0, 7.35, 0, 1.5, .05, .8, col('#16213a'), 0, 0, .25); }, solar);

  // ---- where the buildings will stand ----
  const pts = [];
  for (const p of d.buildings) for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6)); for (let k = 0; k < n; k++) for (const t of [k / n, (k + 1) / n]) { const x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; pts.push(x, height(x, z) + .35, z); } }
  const plots = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)), new THREE.LineBasicMaterial({ color: 0xffd34d })); plots.visible = false; plots.userData.noAO = true; group.add(plots);

  // the highway bridge under a point, or null
  function deckAt(x, z) {
    for (const { w, p } of decks) for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i], dx = b[0] - a[0], dz = b[2] - a[2], t = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1), 0, 1); if (Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t) < w / 2 + .4) return a[1] + (b[1] - a[1]) * t; }
    return null;
  }
  return { group, photo, plots, paints, deckAt };
}
