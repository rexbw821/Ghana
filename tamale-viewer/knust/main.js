import * as THREE from 'three';
import { EffectComposer } from '../mosque/lib/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from '../mosque/lib/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from '../mosque/lib/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from '../mosque/lib/jsm/postprocessing/OutputPass.js';
import { makeMaterials, clamp } from '../mosque/kit.js';
import { createSky, TIMES } from '../mosque/sky.js';
import { loadNetwork, buildNetwork } from './network.js';

const $ = id => document.getElementById(id), query = new URLSearchParams(location.search), breathe = () => new Promise(r => setTimeout(r, 20));
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
let ratio = +query.get('scale') || Math.min(devicePixelRatio, 1.5);
renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.AgXToneMapping;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, .25, 9000);

const net = await loadNetwork(), { d, height } = net;
$('say').textContent = 'Laying tar, kerbs and paths on the hills…'; await breathe();
const sky = createSky(scene, renderer), roads = buildNetwork(net, makeMaterials());
scene.add(roads.group);
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
composer.setPixelRatio(ratio); composer.setSize(innerWidth, innerHeight); composer.addPass(new RenderPass(scene, camera)); 
composer.addPass(new ShaderPass(new THREE.ShaderMaterial({ uniforms: { tDiffuse: { value: null } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 u; void main(){ vec3 c = texture2D(tDiffuse, u).rgb; float l = dot(c, vec3(.2126, .7152, .0722)); c = max(mix(vec3(l), c, 1.3), 0.); c = pow(c, vec3(1.14)); gl_FragColor = vec4(c, 1.); }' })));
composer.addPass(new OutputPass());
let when = TIMES[query.get('time')] ? query.get('time') : 'morning';
const setTime = n => { when = n; sky.set(n); scene.fog.density *= .32; }; setTime(when); // a whole campus needs a longer view than one street

// ---- places ----
const [LAT, LON] = d.origin, KX = 111320 * Math.cos(LAT * Math.PI / 180), at = (lat, lon) => [(lon - LON) * KX, (LAT - lat) * 111320];
// name, mode, standing at, looking at, height above the ground (flying)
const VIEWS = [
  ['Main entrance roundabout', 'drive', [6.68535, -1.57062], [6.68480, -1.57050]], ['Under the highway', 'drive', [6.68618, -1.57086], [6.68690, -1.57128]], ['Ahemfo Avenue', 'drive', [6.68330, -1.56990], [6.68180, -1.57005]],
  ['Conti Roundabout', 'fly', [6.67805, -1.57125], [6.67868, -1.57086], 38], ['Administration Roundabout', 'fly', [6.67465, -1.57150], [6.67516, -1.57087], 34], ['Duncanson Road', 'drive', [6.67514, -1.57010], [6.67512, -1.56850]],
  ['College of Engineering car park', 'fly', [6.67190, -1.56540], [6.67300, -1.56520], 45], ['Ayeduase Gate', 'drive', [6.67590, -1.56445], [6.67567, -1.56375]], ['P.V. Obeng Avenue', 'drive', [6.66900, -1.56755], [6.66700, -1.56710]], ['Whole campus', 'fly', [6.6560, -1.5700], [6.6760, -1.5670], 1500],
];
const EYE = { walk: 1.7, drive: 1.35 }, me = { mode: 'drive', pos: new THREE.Vector3(), yaw: 0, pitch: 0 }, vel = new THREE.Vector3();
const floor = (x, z, y) => { const g = height(x, z), k = roads.deckAt(x, z); return k !== null && y > (g + k) / 2 + 1 ? k : g; };
// the nearest point on the middle of a main road, so that a drive never starts in the grass
function onRoad(x, z) {
  let best = 45, q = [x, z];
  for (const r of d.centre) if (/trunk|tertiary|unclassified/.test(r.k)) for (let i = 1; i < r.p.length; i++) { const [a, b] = r.p[i - 1], [c, e] = r.p[i], dx = c - a, dz = e - b, t = clamp(((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1), 0, 1), l = Math.hypot(x - a - dx * t, z - b - dz * t); if (l < best) { best = l; q = [a + dx * t, b + dz * t]; } }
  return q;
}
function look(i) {
  const [, mode, a, b, up] = VIEWS[i], [x, z] = mode === 'drive' ? onRoad(...at(...a)) : at(...a), [u, w] = mode === 'drive' ? onRoad(...at(...b)) : at(...b); me.mode = mode; vel.set(0, 0, 0);
  me.pos.set(x, height(x, z) + (up ?? EYE[mode]), z);
  me.yaw = Math.atan2(-(u - x), -(w - z)); me.pitch = Math.atan2(height(u, w) + (up ? 0 : EYE[mode] - .3) - me.pos.y, Math.hypot(u - x, w - z)); if (!up) me.pitch = clamp(me.pitch, -.12, .12); hud();
}
VIEWS.forEach((v, i) => { const b = document.createElement('button'); b.textContent = `${(i + 1) % 10}  ${v[0]}`; b.onclick = () => { look(i); b.blur(); }; $('views').append(b); });
const PHOTO = ['off', 'under the roads', 'photo only']; let photo = 0;
function hud() { $('hud').innerHTML = `<b>${{ walk: 'Walking', fly: 'Flying', drive: 'Driving' }[me.mode]}</b>${here ? ' on <b>' + here + '</b>' : ''}. C drive, F fly, G walk. P satellite photo: ${PHOTO[photo]}. B building plots, N names, T ${TIMES[when].label.toLowerCase()}, H hide.`; }

// ---- satellite photo for checking the roads: streamed when asked for, never saved ----
let photoJob = null;
function loadPhoto() {
  return photoJob ??= (async () => {
    const m = lo => lo * Math.PI / 180 * 6378137, y = la => 6378137 * Math.asinh(Math.tan(la * Math.PI / 180)), [W, S, E, N] = [-1.590, 6.6615, -1.532, 6.6955], NX = 4, NY = 3, w = Math.min(6144, renderer.capabilities.maxTextureSize), h = Math.round(w * (y(N) - y(S)) / (m(E) - m(W)));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; let ok = 0;
    const [x0, z0] = at(N, W), [x1, z1] = at(S, E); roads.photo.map.value = t; roads.photo.box.value.set(x0, z0, x1 - x0, z1 - z0);
    await Promise.all(Array.from({ length: NX * NY }, (_, k) => new Promise(done => {
      const i = k % NX, j = Math.floor(k / NX), sx = (m(E) - m(W)) / NX, sy = (y(N) - y(S)) / NY, im = new Image(); im.crossOrigin = 'anonymous';
      im.onload = () => { g.drawImage(im, i * w / NX, j * h / NY, w / NX, h / NY); ok++; t.needsUpdate = true; done(); }; im.onerror = done;
      im.src = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/export?bbox=${m(W) + sx * i},${y(N) - sy * (j + 1)},${m(W) + sx * (i + 1)},${y(N) - sy * j}&bboxSR=3857&imageSR=3857&size=${Math.round(w / NX)},${Math.round(h / NY)}&format=jpg&f=image`;
    })));
    if (!ok) { photoJob = null; roads.photo.map.value = null; } return ok > 0;
  })();
}
async function setPhoto(n) {
  photo = n; roads.photo.land.value = n ? 1 : 0; roads.photo.road.value = n === 2 ? 1 : 0; roads.paints.forEach(p => { p.visible = n !== 2; }); $('esri').hidden = !n; hud();
  if (n && !photoJob) { $('hud').textContent = 'Fetching the satellite photo, piece by piece…'; const got = await loadPhoto(); if (got) hud(); else { await setPhoto(0); $('hud').textContent = 'The satellite photo needs internet. Press P to try again.'; } }
}

// ---- small map ----
const map = $('map'), mg = map.getContext('2d'), base = document.createElement('canvas');
const bx = d.campus.map(p => p[0]), bz = d.campus.map(p => p[1]), M = { x: Math.min(...bx) - 120, z: Math.min(...bz) - 120, w: Math.max(...bx) - Math.min(...bx) + 240, h: Math.max(...bz) - Math.min(...bz) + 240 }, MS = 840 / M.w;
map.width = base.width = 840; map.height = base.height = Math.round(M.h * MS); map.style.height = 280 * M.h / M.w + 'px';
{ const g = base.getContext('2d'), line = p => { g.beginPath(); p.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo']((x - M.x) * MS, (z - M.z) * MS)); g.stroke(); };
  g.lineJoin = g.lineCap = 'round'; g.strokeStyle = 'rgba(242,194,48,.75)'; g.lineWidth = 2; g.setLineDash([9, 7]); line(d.campus); g.setLineDash([]);
  for (const [ks, c, w] of [[['service', 'track', 'residential'], '#8b978c', 1.3], [['unclassified', 'tertiary', 'secondary', 'trunk_link'], '#f4f1e4', 3], [['trunk'], '#f0a24a', 4]]) { g.strokeStyle = c; g.lineWidth = w; for (const r of d.centre) if (ks.includes(r.k)) line(r.p); } }
map.onclick = e => { const r = map.getBoundingClientRect(), x = M.x + (e.clientX - r.left) / r.width * M.w, z = M.z + (e.clientY - r.top) / r.height * M.h; me.pos.set(x, me.mode === 'fly' ? Math.max(me.pos.y, height(x, z) + 30) : height(x, z) + EYE[me.mode], z); };
function drawMap() { mg.clearRect(0, 0, map.width, map.height); mg.drawImage(base, 0, 0); mg.save(); mg.translate((me.pos.x - M.x) * MS, (me.pos.z - M.z) * MS); mg.rotate(-me.yaw); mg.fillStyle = '#ff5136'; mg.strokeStyle = '#fff'; mg.lineWidth = 3; mg.beginPath(); mg.moveTo(0, -20); mg.lineTo(12, 13); mg.lineTo(0, 6); mg.lineTo(-12, 13); mg.closePath(); mg.fill(); mg.stroke(); mg.restore(); }
let here = '';
function whereAmI() { let best = 9, n = ''; for (const r of d.centre) if (r.n) for (let i = 1; i < r.p.length; i++) { const a = r.p[i - 1], b = r.p[i], dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((me.pos.x - a[0]) * dx + (me.pos.z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1), q = Math.hypot(me.pos.x - a[0] - dx * t, me.pos.z - a[1] - dz * t); if (q < best) { best = q; n = r.n; } } if (n !== here) { here = n; if (playing) hud(); } }

// ---- keys and mouse ----
const keys = new Set(), held = (...k) => k.some(c => keys.has(c)), dom = renderer.domElement; let playing = false, dragging = false;
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || !playing) return;
  if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
  keys.add(e.code); if (e.repeat) return;
  const mode = { KeyC: 'drive', KeyF: 'fly', KeyG: 'walk' }[e.code];
  if (mode) { me.mode = mode; if (mode === 'fly') me.pos.y += 6; hud(); }
  if (e.code === 'KeyN') document.body.classList.toggle('nonames');
  if (e.code === 'KeyH') document.body.classList.toggle('hide');
  if (e.code === 'KeyB') roads.plots.visible = !roads.plots.visible;
  if (e.code === 'KeyP') setPhoto((photo + 1) % 3);
  if (e.code === 'KeyT') { const n = Object.keys(TIMES); setTime(n[(n.indexOf(when) + 1) % n.length]); hud(); }
  if (/^Digit\d$/.test(e.code)) look((+e.code[5] + 9) % 10);
});
addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
dom.addEventListener('click', () => { if (playing) dom.requestPointerLock?.()?.catch?.(() => {}); });
dom.addEventListener('pointerdown', () => { dragging = true; }); addEventListener('pointerup', () => { dragging = false; });
addEventListener('mousemove', e => { if (!playing || (document.pointerLockElement !== dom && !dragging)) return; me.yaw -= e.movementX * .0022; me.pitch = clamp(me.pitch - e.movementY * .0022, -1.5, 1.5); });
$('go').onclick = () => { playing = true; $('start').classList.add('gone'); for (const k of ['hud', 'views', 'fps', 'map']) $(k).hidden = false; $('go').blur(); hud(); };
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); });

// ---- movement ----
const want = new THREE.Vector3(), focus = new THREE.Vector3(), fwd = new THREE.Vector3(); let t = 0;
function step(dt) {
  t += dt; const fly = me.mode === 'fly', fast = held('ShiftLeft', 'ShiftRight'), turn = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft'), go = held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown'), cp = fly ? Math.cos(me.pitch) : 1, low = height(me.pos.x, me.pos.z);
  let slide = turn; if (me.mode === 'drive') { me.yaw -= turn * dt * 1.15 * Math.min(1, vel.length() / 5) * (go < 0 ? -1 : 1); slide = 0; }
  want.set(-Math.sin(me.yaw) * go * cp + Math.cos(me.yaw) * slide, fly ? Math.sin(me.pitch) * go + held('KeyE') - held('KeyQ') : 0, -Math.cos(me.yaw) * go * cp - Math.sin(me.yaw) * slide);
  if (want.lengthSq() > 1) want.normalize();
  const speed = fly ? clamp((me.pos.y - low) * .9, 14, 420) * (fast ? 3 : 1) : me.mode === 'drive' ? (fast ? 26 : 12) : fast ? 6 : 2.4;
  vel.lerp(want.multiplyScalar(speed), 1 - Math.exp(-dt * (me.mode === 'drive' ? 1.6 : fly ? 4 : 10))); me.pos.addScaledVector(vel, dt);
  me.pos.x = clamp(me.pos.x, d.grid.x0 + 20, d.grid.x0 + (d.grid.nx - 3) * d.grid.g); me.pos.z = clamp(me.pos.z, d.grid.z0 + 20, d.grid.z0 + (d.grid.nz - 3) * d.grid.g);
  if (fly) me.pos.y = clamp(me.pos.y, height(me.pos.x, me.pos.z) + .5, 3500); else { const y = floor(me.pos.x, me.pos.z, me.pos.y) + EYE[me.mode]; me.pos.y += (y - me.pos.y) * (Math.abs(y - me.pos.y) > 3 ? 1 : 1 - Math.exp(-dt * 14)); }
  camera.position.copy(me.pos); camera.rotation.set(me.pitch, me.yaw, 0, 'YXZ');
  const up = me.pos.y - low, near = up > 60 ? 2 : .25; if (camera.near !== near) { camera.near = near; camera.updateProjectionMatrix(); } // keeps far roads from flickering
  camera.getWorldDirection(fwd); focus.copy(camera.position).addScaledVector(fwd, fly ? clamp(up * 1.6, 20, 90) : 45); focus.y = height(focus.x, focus.z); sky.follow(focus, t); sky.sun.castShadow = up < 250;
}
const tags = d.labels.map(([n, x, y, z, main]) => { const e = document.createElement('div'); e.className = 'tag'; e.textContent = n; document.body.append(e); return { e, main, p: new THREE.Vector3(x, y + 4.5, z) }; }), scr = new THREE.Vector3();
function names() {
  const up = me.pos.y - height(me.pos.x, me.pos.z), reach = 330 + up * 2.6, put = [];
  for (const g of tags.map(g => (g.q = g.p.distanceTo(camera.position), g)).sort((a, b) => b.main - a.main || a.q - b.q)) {
    scr.copy(g.p).project(camera); const x = (scr.x * .5 + .5) * innerWidth, y = (.5 - scr.y * .5) * innerHeight;
    const show = playing && g.q < reach && (g.main || up < 500) && scr.z < 1 && Math.abs(scr.x) < 1 && Math.abs(scr.y) < 1 && !put.some(p => Math.abs(p[0] - x) < 130 && Math.abs(p[1] - y) < 24);
    g.e.style.display = show ? '' : 'none'; if (show) { put.push([x, y]); g.e.style.transform = `translate(-50%,-100%) translate(${x}px,${y}px)`; }
  }
}
function render() { composer.render(); names(); }
look(query.has('view') ? clamp(query.get('view') - 1, 0, VIEWS.length - 1) : 0); step(.016); render(); drawMap();
const s = d.stats; $('go').disabled = false; $('go').textContent = 'Start driving'; $('go').focus();
$('say').textContent = `${s.roadsKm} km of roads and ${s.pathsKm} km of paths, with ${s.lamps} street lamps, at their real positions. Roads only for now: buildings and trees come next.`;
let last = performance.now(), frames = 0, mark = last, fps = 0, slow = 0;
renderer.setAnimationLoop(() => {
  const now = performance.now(), dt = Math.min((now - last) / 1000, .05); last = now; if (window.world.hold) return;
  step(dt); render(); frames++;
  if (now - mark > 500) { fps = Math.round(frames * 1000 / (now - mark)); frames = 0; mark = now; $('fps').textContent = fps + ' frames a second'; whereAmI(); drawMap();
    slow = fps < 48 && !document.hidden && document.hasFocus() ? slow + 1 : 0; if (slow > 4 && !query.has('scale') && ratio > .8) { ratio *= .87; slow = 0; renderer.setPixelRatio(ratio); composer.setPixelRatio(ratio); } }
});
window.world = { scene, camera, renderer, me, roads, net, look, step, render, setPhoto, setTime, at, get fps() { return fps; }, play() { $('go').click(); } };
window.ready = true;
