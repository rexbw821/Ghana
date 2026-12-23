import * as THREE from 'three';
import { EffectComposer } from './lib/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './lib/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from './lib/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from './lib/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from './lib/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from './lib/jsm/postprocessing/OutputPass.js';
import { LIFE, makeMaterials, time, clamp, col } from './kit.js';
import { buildStreets, nearestOn } from './streets.js';
import { buildMosque, mosquePoint } from './mosque.js';
import { buildTown } from './town.js';
import { buildProps, carBag } from './props.js';
import { buildLandmarks, PLACES } from './landmarks.js';
import { createSky, TIMES } from './sky.js';
import { loadSatellite } from './satellite.js';

const $ = id => document.getElementById(id), breathe = () => new Promise(r => setTimeout(r, 20));
const query = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
let ratio = +query.get('scale') || Math.min(devicePixelRatio, 1.5);
renderer.setPixelRatio(ratio);
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.AgXToneMapping;
document.body.prepend(renderer.domElement);
// Windows can take the graphics card away (sleep, long minimise). Painted surfaces do not survive that, so start afresh.
renderer.domElement.addEventListener('webglcontextrestored', () => {
  const last = +sessionStorage.getItem('mosque-restart') || 0;
  if (Date.now() - last > 120000) { sessionStorage.setItem('mosque-restart', Date.now()); location.reload(); } // but never go round in circles
});
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.12, 5000);

// ---- build ----
const say = async t => { $('say').textContent = t; await breathe(); };
const [area, measured, sat] = await Promise.all([fetch('area.json').then(r => r.json()), fetch('measured.json').then(r => r.json()), loadSatellite()]);
await say('Mixing plaster, rust and red dust…');
const mats = makeMaterials(), sky = createSky(scene, renderer);
await say('Laying the roads and the overhead…');
const streets = buildStreets(area, mats, sat); scene.add(streets.group);
await say('Raising the mosque…');
const mosque = buildMosque(mats); scene.add(mosque);
await say('Building the shops and houses…');
const town = buildTown(area, streets, mats, sat.roofColour, measured); scene.add(town.group);
const landmarks = buildLandmarks(town, mats); scene.add(landmarks.group);
await say(LIFE ? 'Bringing people, motorbikes and trees…' : 'Planting trees and wiring the poles…');
const props = buildProps(area, streets, town, mats); scene.add(props.group);

// ---- picture finishing ----
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
composer.setPixelRatio(ratio); composer.setSize(innerWidth, innerHeight);
composer.addPass(new RenderPass(scene, camera));
const ao = new GTAOPass(scene, camera, innerWidth, innerHeight);
ao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.4, thickness: 1.2, scale: 1.25, samples: 12, distanceFallOff: 1, screenSpaceRadius: false });
ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, radiusExponent: 1.5, rings: 2, samples: 12 });
ao.blendIntensity = 0.95;
ao.normalMaterial.side = THREE.DoubleSide;
{ const size = ao.setSize.bind(ao); ao.setSize = (w, h) => size(Math.round(w * 0.62), Math.round(h * 0.62)); } // soft shading does not need every pixel
{ // leaves, wires, paint and sky must not throw contact shadows
  const hidden = [], old = ao._overrideVisibility.bind(ao), back = ao._restoreVisibility.bind(ao);
  ao._overrideVisibility = () => { old(); scene.traverse(o => { if (o.userData.noAO && o.visible) { o.visible = false; hidden.push(o); } }); };
  ao._restoreVisibility = () => { back(); hidden.forEach(o => { o.visible = true; }); hidden.length = 0; };
}
composer.addPass(ao);
// one broken pixel would be smeared over the whole screen by the glow, so clean the picture first
composer.addPass(new ShaderPass(new THREE.ShaderMaterial({ uniforms: { tDiffuse: { value: null } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: 'uniform sampler2D tDiffuse; varying vec2 u; void main(){ vec3 c = texture2D(tDiffuse, u).rgb; if (!(c.r >= 0. && c.g >= 0. && c.b >= 0. && c.r + c.g + c.b < 1e4)) c = vec3(0.); c = min(c, vec3(30.)); float l = dot(c, vec3(.2126, .7152, .0722)); c = max(mix(vec3(l), c, 1.2), 0.); gl_FragColor = vec4(c, 1.); }' })));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.05, 0.5, 1.4));
composer.addPass(new OutputPass());

let when = TIMES[query.get('time')] ? query.get('time') : 'morning';
sky.set(when);

// ---- things you can bump into ----
const CELL = 12, cells = new Map(), walls = [...town.walls];
{ const c = [[-24.9, -15.1], [24.9, -15.1], [24.9, 15.1], [-24.9, 15.1]].map(([u, v]) => { const p = mosquePoint(u, v); return [p.x, p.z]; }); c.forEach((p, i) => walls.push([p, c[(i + 1) % 4]])); }
for (const pts of streets.decks) for (let i = 1; i < pts.length; i++) if (pts[i].y < 3.4 && pts[i].y > 0.3) for (const s of [-4.3, 4.3]) {
  const a = pts[i - 1], b = pts[i], l = Math.hypot(b.x - a.x, b.z - a.z), nx = -(b.z - a.z) / l * s, nz = (b.x - a.x) / l * s;
  walls.push([[a.x + nx, a.z + nz], [b.x + nx, b.z + nz]]);
}
const put = (k, w) => { if (!cells.has(k)) cells.set(k, []); cells.get(k).push(w); };
for (const w of walls) { const [a, b] = w; for (let i = Math.floor((Math.min(a[0], b[0]) - 2) / CELL); i <= Math.floor((Math.max(a[0], b[0]) + 2) / CELL); i++) for (let j = Math.floor((Math.min(a[1], b[1]) - 2) / CELL); j <= Math.floor((Math.max(a[1], b[1]) + 2) / CELL); j++) put(i + ',' + j, { a, b }); }
for (const c of [...props.blocks, ...streets.piers]) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) put(Math.floor(c.x / CELL) + i + ',' + (Math.floor(c.z / CELL) + j), c);
function push(p, r) { // slide a round body out of walls; returns how square the hit was
  let hit = 0;
  for (const w of cells.get(Math.floor(p.x / CELL) + ',' + Math.floor(p.z / CELL)) ?? []) {
    let x, z, need = r;
    if (w.a) { const n = nearestOn(p.x, p.z, w.a, w.b); x = w.a[0] + (w.b[0] - w.a[0]) * n.t; z = w.a[1] + (w.b[1] - w.a[1]) * n.t; } else { x = w.x; z = w.z; need = r * 0.8 + w.r; }
    const d = Math.hypot(p.x - x, p.z - z);
    if (d >= need || d < 1e-4) continue;
    p.x = x + (p.x - x) / d * need; p.z = z + (p.z - z) / d * need; hit = Math.max(hit, need - d);
  }
  return hit;
}
const floorAt = (x, z, y) => { const d = streets.deckAt(x, z); return d && Math.abs(d.y - y) < 1.6 ? d.y : 0; };

// ---- the car: the race car's colours on a proper body ----
const car = new THREE.Group(), wheels = [], fronts = [];
{
  const b = carBag({ kind: 'hatch', color: '#c8102e', L: 4.1, wheels: false }), { R, fz, rz, W } = b.info, p = b.get('paint');
  for (const s of [-1, 1]) { p.box(s * (W / 2 + 0.006) - 0.006, 0.62, -0.95, s * (W / 2 + 0.006) + 0.006, 0.7, 0.85, col('#fcd116')); p.box(s * (W / 2 + 0.006) - 0.006, 0.48, -0.85, s * (W / 2 + 0.006) + 0.006, 0.6, 0.8, col('#006b3f')); }
  car.add(b.build(mats));
  const wb = new (b.constructor)(); // one loose wheel, copied four times
  wb.get('matte').geo(new THREE.CylinderGeometry(R, R, 0.2, 24).rotateZ(Math.PI / 2), col('#171615'));
  wb.get('chrome').geo(new THREE.CylinderGeometry(R * 0.62, R * 0.62, 0.22, 18).rotateZ(Math.PI / 2), col('#c3c7c9'));
  for (let i = 0; i < 5; i++) { const a = i * Math.PI * 0.4; wb.get('matte').block(0, Math.cos(a) * R * 0.38, Math.sin(a) * R * 0.38, 0.235, R * 0.2, R * 0.13, col('#3a3b3c'), 0, a); }
  const proto = wb.build(mats);
  for (const x of [-1, 1]) for (const z of [rz, fz]) { const g = new THREE.Group(), w = proto.clone(); g.position.set(x * (W / 2 - 0.12), R, z); g.add(w); car.add(g); wheels.push(w); if (z > 0) fronts.push(g); }
  car.userData.R = R;
}
scene.add(car);
car.visible = LIFE;
const me = { mode: 'walk', pos: new THREE.Vector3(), yaw: 0, pitch: 0, bob: 0 };
const drive = { pos: new THREE.Vector3(56, 0, 6.6), yaw: -1.33, v: 0, slide: 0, orbit: 0, lift: 0 };

// ---- places to look from: x, y, z, then the point to look at ----
const VIEWS = [
  ['Street corner', 46.5, 1.7, 15.5, 14, 7.5, 2], ['Along the south wall', -20, 1.7, 23.5, 20, 5, 13.5], ['From the forecourt road', 36, 1.7, -19, 18, 6.5, 2],
  ['Drone, as in the video', 62, 34, 46, 2, 5, 0], ['On the overhead', -31.6, 9.1, 21, -4, 11.5, -6],
  ['VRA / NEDCo office', 128, 1.7, -78, 158, 4, -92], ['Stanbic and the high street', 74, 1.7, -112, 118, 5, -140], ['Central Market', -96, 26, -236, -190, 0, -330], ['Melcom', -80, 1.7, -505, -50, 5.5, -488], ['Whole area from above', 150, 150, 120, -60, 0, -250], ['GCB Bank', -121, 1.7, -574, -84, 6, -580], ['National Investment Bank', -284, 1.7, -322, -303, 5, -306],
];
function look(i) {
  const [, x, y, z, a, b, c] = VIEWS[i];
  me.pos.set(x, y, z); me.mode = y > 5 && i !== 4 ? 'fly' : 'walk';
  me.yaw = Math.atan2(-(a - x), -(c - z)); me.pitch = Math.atan2(b - y, Math.hypot(a - x, c - z));
  hud();
}
VIEWS.forEach((v, i) => { const b = document.createElement('button'); b.textContent = i < 10 ? `${(i + 1) % 10}  ${v[0]}` : v[0]; b.onclick = () => { look(i); b.blur(); }; $('views').append(b); });
function hud() {
  $('hud').innerHTML = `<b>${{ walk: 'Walking', fly: 'Flying', car: 'Driving' }[me.mode]}</b>. ${me.mode === 'fly' ? 'E up, Q down, F to walk' : me.mode === 'car' ? 'C to get out, Space to drift' : LIFE ? 'F to fly, C for the car' : 'F to fly'}. N: names. T: ${TIMES[when].label.toLowerCase()}. H hides this.`;
}

// ---- keys and mouse ----
const keys = new Set(), held = (...k) => k.some(c => keys.has(c)), dom = renderer.domElement;
let playing = false;
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || !playing) return;
  if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.repeat) return;
  if (e.code === 'KeyF' && me.mode !== 'car') { me.mode = me.mode === 'fly' ? 'walk' : 'fly'; if (me.mode === 'walk') { const d = streets.deckAt(me.pos.x, me.pos.z); me.pos.y = (d && me.pos.y > d.y + 0.8 ? d.y : 0) + 1.7; } hud(); }
  if (e.code === 'KeyN') document.body.classList.toggle('nonames');
  if (e.code === 'KeyC' && LIFE) {
    if (me.mode === 'car') { me.mode = 'walk'; me.pos.set(drive.pos.x + Math.cos(drive.yaw) * 1.8, drive.pos.y + 1.7, drive.pos.z - Math.sin(drive.yaw) * 1.8); me.yaw = drive.yaw + Math.PI; me.pitch = 0; drive.v = 0; }
    else { me.mode = 'car'; drive.orbit = 0; snap = true; }
    hud();
  }
  if (e.code === 'KeyT') { const n = Object.keys(TIMES); when = n[(n.indexOf(when) + 1) % n.length]; sky.set(when); hud(); }
  if (e.code === 'KeyH') document.body.classList.toggle('hide');
  if (/^Digit\d$/.test(e.code)) look((+e.code[5] + 9) % 10);
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
dom.addEventListener('click', () => { if (playing) dom.requestPointerLock?.()?.catch?.(() => {}); });
let dragging = false;
dom.addEventListener('pointerdown', () => { dragging = true; }); addEventListener('pointerup', () => { dragging = false; });
addEventListener('mousemove', e => {
  if (!playing || (document.pointerLockElement !== dom && !dragging)) return;
  if (me.mode === 'car') { drive.orbit -= e.movementX * 0.003; drive.lift = clamp(drive.lift + e.movementY * 0.002, -0.25, 1.1); return; }
  me.yaw -= e.movementX * 0.0022; me.pitch = clamp(me.pitch - e.movementY * 0.0022, -1.5, 1.5);
});
$('go').onclick = () => { playing = true; $('start').classList.add('gone'); for (const k of ['hud', 'views', 'fps']) $(k).hidden = false; $('go').blur(); hud(); dom.requestPointerLock?.()?.catch?.(() => {}); };
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); });

// ---- movement ----
const vel = new THREE.Vector3(), want = new THREE.Vector3(), eye = new THREE.Vector3(), aim = new THREE.Vector3();
let snap = true;
function moveMe(dt) {
  const f = held('KeyW', 'ArrowUp') - held('KeyS', 'ArrowDown'), s = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft'), fly = me.mode === 'fly', fast = held('ShiftLeft', 'ShiftRight');
  const cp = fly ? Math.cos(me.pitch) : 1;
  want.set(-Math.sin(me.yaw) * f * cp + Math.cos(me.yaw) * s, fly ? Math.sin(me.pitch) * f + held('KeyE') - held('KeyQ') : 0, -Math.cos(me.yaw) * f * cp - Math.sin(me.yaw) * s);
  if (want.lengthSq() > 1) want.normalize();
  vel.lerp(want.multiplyScalar(fly ? (fast ? 42 : 14) : fast ? 5.6 : 2.4), 1 - Math.exp(-dt * (fly ? 4 : 10)));
  me.pos.addScaledVector(vel, dt);
  if (fly) { me.pos.y = clamp(me.pos.y, 0.4, 400); camera.position.copy(me.pos); }
  else {
    const y0 = me.pos.y - 1.7; if (y0 < 3) push(me.pos, 0.35);
    else { const d = streets.deckAt(me.pos.x, me.pos.z); if (!d || d.edge > 3.5) me.pos.addScaledVector(vel, -dt); }
    me.pos.y = floorAt(me.pos.x, me.pos.z, y0) + 1.7;
    me.bob += Math.hypot(vel.x, vel.z) * dt; camera.position.copy(me.pos); camera.position.y += Math.sin(me.bob * 4.2) * 0.022 * Math.min(1, vel.length() / 2);
  }
  camera.rotation.set(me.pitch, me.yaw, 0, 'YXZ');
}
function moveCar(dt, active) { // same feel as the race: sharp in town, gentle when fast
  const gas = active && held('KeyW', 'ArrowUp'), brake = active && held('KeyS', 'ArrowDown'), turn = active ? held('KeyA', 'ArrowLeft') - held('KeyD', 'ArrowRight') : 0, drift = active && held('Space');
  const road = streets.onRoad(drive.pos.x, drive.pos.z, 1) || drive.pos.y > 0.2, top = road ? 30 : 11; let v = drive.v;
  if (gas) v += (v < 0 ? 24 : 10 * Math.max(0, 1 - v / top)) * dt;
  if (brake) v -= (v > 0 ? 24 : 7) * dt;
  v -= v * (gas ? 0.05 : active ? 0.5 : 3) * dt; if (v > top) v = Math.max(top, v - 20 * dt); v = Math.max(v, -7);
  drive.yaw += turn * Math.min(Math.abs(v) / 6, 1) * (drift ? 2.5 : 1.75) / (1 + Math.abs(v) / 45) * Math.sign(v) * dt;
  drive.slide = THREE.MathUtils.damp(drive.slide, drift ? -turn * Math.min(Math.abs(v) / 60, 0.35) : 0, 4, dt);
  const a = drive.yaw + drive.slide, p = drive.pos.clone(), old = p.clone(); p.x += Math.sin(a) * v * dt; p.z += Math.cos(a) * v * dt;
  if (p.y > 3) { const d = streets.deckAt(p.x, p.z); if (!d || d.edge > 2.8) { p.copy(old); v *= 0.6; } }
  else if (push(p, 1.0) > 0.02) v *= Math.exp(-dt * 9);
  const h = floorAt(p.x, p.z, p.y); p.y = h;
  const ahead = floorAt(p.x + Math.sin(a) * 1.4, p.z + Math.cos(a) * 1.4, h), tilt = h || ahead ? Math.atan2(ahead - h, 1.4) : 0;
  drive.pos.copy(p); drive.v = v;
  car.position.copy(p); car.rotation.set(-tilt, drive.yaw, clamp(turn * v * 0.0016, -0.05, 0.05), 'YXZ');
  for (const w of wheels) w.rotation.x += v * dt / car.userData.R; for (const f of fronts) f.rotation.y = THREE.MathUtils.damp(f.rotation.y, turn * 0.45, 12, dt);
  if (!active) return;
  if (!dragging && Math.abs(v) > 2) { drive.orbit = THREE.MathUtils.damp(drive.orbit, 0, 1.2, dt); }
  const c = drive.yaw + drive.orbit, dist = 6.2 + Math.abs(v) * 0.05;
  eye.set(p.x - Math.sin(c) * dist * Math.cos(drive.lift), p.y + 2.1 + Math.sin(drive.lift) * dist, p.z - Math.cos(c) * dist * Math.cos(drive.lift)); aim.set(p.x + Math.sin(c) * 2, p.y + 1.15, p.z + Math.cos(c) * 2);
  camera.position.lerp(eye, snap ? 1 : 1 - Math.exp(-dt * 8)); snap = false; camera.position.y = Math.max(camera.position.y, p.y + 0.5); camera.lookAt(aim);
}

// ---- frame loop ----
const focus = new THREE.Vector3(), fwd = new THREE.Vector3();
let last = performance.now(), frames = 0, mark = last, fps = 0, slow = 0;
function step(dt) {
  time.value += dt;
  if (me.mode !== 'car') moveMe(dt);
  moveCar(dt, me.mode === 'car');
  props.update(dt, me.mode === 'fly' ? drive.pos : me.mode === 'car' ? drive.pos : { x: me.pos.x, y: me.pos.y - 1.7, z: me.pos.z }, camera.position);
  town.update(camera.position);
  camera.getWorldDirection(fwd); // centre the shadows a little ahead of where you look
  focus.copy(camera.position).addScaledVector(fwd, me.mode === 'fly' ? clamp(camera.position.y * 1.7, 20, 90) : 42); focus.y = 0;
  sky.follow(focus, time.value);
}
// names over the places, only when they are in front of you and not too far
const tags = PLACES.map(([name, x, y, z]) => { const e = document.createElement('div'); e.className = 'tag'; e.textContent = name; document.body.append(e); return { e, p: new THREE.Vector3(x, y, z) }; }), onScreen = new THREE.Vector3();
function names() {
  for (const t of tags) {
    const d = t.p.distanceTo(camera.position); onScreen.copy(t.p).project(camera);
    const show = playing && d < 420 && onScreen.z < 1 && Math.abs(onScreen.x) < 1 && Math.abs(onScreen.y) < 1;
    t.e.style.display = show ? '' : 'none';
    if (show) { t.e.style.transform = `translate(-50%,-100%) translate(${(onScreen.x * 0.5 + 0.5) * innerWidth}px,${(0.5 - onScreen.y * 0.5) * innerHeight}px)`; t.e.style.opacity = clamp(1.25 - d / 420, 0.35, 1); }
  }
}
function render() { composer.render(); names(); }
look(0);
if (query.has('view')) look(clamp(query.get('view') - 1, 0, VIEWS.length - 1));
step(0.016); render();
$('go').disabled = false; $('go').textContent = 'Walk in'; $('go').focus();
$('say').textContent = sat.live() ? 'The mosque, the VRA office, the banks, the Central Market and Melcom. Buildings and roads first: people and vehicles are put away for now.' : 'No internet, so the far ground is plain earth. Everything near the mosque is here.';
renderer.setAnimationLoop(() => {
  const now = performance.now(), dt = Math.min((now - last) / 1000, 0.05); last = now;
  if (window.world.hold) return;
  step(dt); render();
  if (++frames && now - mark > 500) { fps = Math.round(frames * 1000 / (now - mark)); frames = 0; mark = now; $('fps').textContent = fps + ' frames a second';
    // keep it smooth: draw a little less sharply when the card cannot keep up
    slow = fps < 48 && !document.hidden && document.hasFocus() ? slow + 1 : 0;
    if (slow > 4 && !query.has('scale') && ratio > 0.8) { ratio *= 0.87; slow = 0; renderer.setPixelRatio(ratio); composer.setPixelRatio(ratio); }
  }
});
window.world = { scene, camera, renderer, composer, ao, sky, me, drive, look, step, render, props, streets, town, mats, get fps() { return fps; }, setTime(n) { when = n; sky.set(n); hud(); }, play() { $('go').click(); } };
window.ready = true;
