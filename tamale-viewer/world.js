// Builds the 3D city from city.json. Shared by the map page and the game.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { satellite } from './satellite.js';

const DECK = 6, SLOPE = 0.05;
export const WIDTH = { trunk: 14, trunk_link: 7, primary: 11, secondary: 10, tertiary: 8, residential: 6, unclassified: 6,
  runway: 45, taxiway: 18 };
export const flat = color => new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });

export function ribbon(points, width, lift) {
  const pos = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const side = new THREE.Vector3(b.z - a.z, 0, a.x - b.x).setLength(width / 2);
    // stretch a little so that bends have no gaps
    const run = b.clone().sub(a).setLength(Math.min(width / 4, a.distanceTo(b)));
    const s = a.clone().sub(run), e = b.clone().add(run);
    const q = [s.clone().add(side), s.clone().sub(side), e.clone().add(side), e.clone().sub(side)];
    for (const j of [0, 1, 2, 2, 1, 3]) pos.push(q[j].x, q[j].y + lift, q[j].z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

export async function buildWorld(scene) {
  const data = await (await fetch('city.json')).json();
  const [west, south, east, north] = data.bbox;
  const lon0 = (west + east) / 2, lat0 = (south + north) / 2;
  const M = 111320, K = M * Math.cos(lat0 * Math.PI / 180);
  // metres from the centre; x = east, z = south
  const local = ([lon, lat]) => new THREE.Vector2((lon - lon0) * K, -(lat - lat0) * M);

  scene.background = new THREE.Color(0xb9cbd8);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7560, 1.7));
  const sun = new THREE.DirectionalLight(0xfff2dd, 1.6);
  sun.position.set(300, 500, 200);
  scene.add(sun);

  const sat = satellite(data.bbox);
  const drawn = []; // flat map colours that the satellite pictures replace
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(40000, 60000), sat.paint(flat(0xb08a68)));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.3;
  scene.add(ground);

  // meshes are cut into squares so that only what is in view gets drawn
  function addByArea(items, material, replaced = false) {
    const squares = new Map();
    for (const g of items) {
      const p = g.attributes.position;
      const key = `${Math.floor(p.getX(0) / 600)},${Math.floor(p.getZ(0) / 600)}`;
      if (!squares.has(key)) squares.set(key, []);
      squares.get(key).push(g);
    }
    for (const list of squares.values()) {
      const mesh = new THREE.Mesh(mergeGeometries(list), material);
      scene.add(mesh);
      if (replaced) drawn.push(mesh);
      list.forEach(g => g.dispose());
    }
  }

  function extrude(ring, depth) {
    const shape = new THREE.Shape(ring.slice(0, -1).map(p => { const v = local(p); return new THREE.Vector2(v.x, -v.y); }));
    const g = depth ? new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }) : new THREE.ShapeGeometry(shape);
    g.rotateX(-Math.PI / 2);
    return g;
  }

  // ---- green places and water ----
  for (const [kind, color, y] of [['green', 0x6f8f4a, -0.1], ['water', 0x5d8ca8, 0]])
    addByArea(data.areas.filter(a => a.k === kind).map(a => extrude(a.p, 0).translate(0, y, 0)), flat(color), true);

  // ---- roads, with the overhead bridges raised ----
  const height = new Map(), neighbours = new Map();
  for (const road of data.roads)
    road.ids.forEach((id, i) => {
      if (!i) return;
      const prev = road.ids[i - 1], d = local(road.p[i]).distanceTo(local(road.p[i - 1]));
      for (const [a, b] of [[id, prev], [prev, id]]) {
        if (!neighbours.has(a)) neighbours.set(a, []);
        neighbours.get(a).push({ id: b, d, k: road.k });
      }
    });
  // each bridge ramps back down along roads of the same kind
  const todo = data.roads.filter(r => r.b).flatMap(r => r.ids.map(id => ({ id, h: DECK, k: r.k })));
  for (let i = 0; i < todo.length; i++) {
    const { id, h, k } = todo[i];
    if ((height.get(id) ?? 0) >= h) continue;
    height.set(id, h);
    for (const n of neighbours.get(id) ?? [])
      if (n.k === k && h - n.d * SLOPE > 0) todo.push({ id: n.id, h: h - n.d * SLOPE, k });
  }
  const point = (lonlat, id) => { const v = local(lonlat); return new THREE.Vector3(v.x, height.get(id) ?? 0, v.y); };

  const paved = [], dirt = [], raised = [], deck = [], pillars = [], lines = [], segments = [];
  for (const road of data.roads) {
    const pts = road.p.map((p, i) => point(p, road.ids[i]));
    const width = WIDTH[road.k] ?? 3;
    const big = /trunk|primary|secondary|tertiary|runway|taxiway/.test(road.k);
    (road.b ? raised : big ? paved : dirt).push(ribbon(pts, width, big ? 0.25 : 0.12));
    for (let i = 1; i < pts.length; i++) segments.push({ a: pts[i - 1], b: pts[i], width });
    if (big) {
      // broken white line down the middle
      let along = 0;
      for (let i = 1; i < pts.length; i++) {
        const length = pts[i - 1].distanceTo(pts[i]);
        for (let d = 8 - (along % 8); d + 3 < length; d += 8)
          lines.push(ribbon([pts[i - 1].clone().lerp(pts[i], d / length), pts[i - 1].clone().lerp(pts[i], (d + 3) / length)], 0.25, 0.3));
        along += length;
      }
    }
    if (road.b) {
      deck.push(ribbon(pts, width + 2, -0.5));
      for (const p of pts) if (p.y > 2)
        pillars.push(new THREE.CylinderGeometry(0.8, 0.8, p.y, 8).translate(p.x, p.y / 2 - 0.5, p.z));
    }
  }
  const tarmac = flat(0x4a4a4c), markings = [];
  addByArea(paved, tarmac, true);
  addByArea(dirt, flat(0x8d5f45), true);
  const before = drawn.length;
  addByArea(lines, flat(0xe9e6dc), true);
  markings.push(...drawn.slice(before));
  addByArea(raised, sat.paint(flat(0x4a4a4c)));
  addByArea(deck, flat(0xc9c4ba));
  addByArea(pillars, flat(0xc9c4ba));

  // ---- buildings ----
  const walls = [0xd9c6a5, 0xe8e2d4, 0xc9a98a, 0xbfb7aa, 0xd8cdb8].map(c => new THREE.Color(c));
  const green = new THREE.Color(0x2e8b6a);
  addByArea(data.buildings.map((b, i) => {
    const h = b.l ? b.l * 3.2 : b.s === 'mosque' ? 8 : 3 + (i % 5) * 0.3;
    const g = extrude(b.p, h), c = b.s === 'mosque' ? green : walls[i % walls.length];
    const n = g.attributes.position.count, colours = new Float32Array(n * 3);
    for (let j = 0; j < n; j++) c.toArray(colours, j * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    return g;
  }), sat.paint(new THREE.MeshLambertMaterial({ vertexColors: true }), true));

  // keepRoads leaves see-through tarmac and lane lines on main roads, so a driver can read them
  function showSatellite(on, keepRoads = false) {
    sat.uniforms.satOn.value = on ? 1 : 0;
    const keep = on && keepRoads;
    for (const mesh of drawn) mesh.visible = !on || (keep && (mesh.material === tarmac || markings.includes(mesh)));
    tarmac.transparent = keep;
    tarmac.opacity = keep ? 0.65 : 1;
    // paint each screen pixel once, so overlapping road pieces don't stack darker
    tarmac.stencilWrite = keep;
    tarmac.stencilRef = 1;
    tarmac.stencilFunc = THREE.NotEqualStencilFunc;
    tarmac.stencilZPass = THREE.ReplaceStencilOp;
    tarmac.needsUpdate = true;
  }
  showSatellite(true);

  // ---- the route ----
  const byId = new Map();
  for (const road of data.roads) road.ids.forEach((id, i) => byId.set(id, road.p[i]));
  const route = data.route.map(id => point(byId.get(id), id));
  const lengths = [0];
  for (let i = 1; i < route.length; i++) lengths.push(lengths[i - 1] + route[i].distanceTo(route[i - 1]));
  function along(d) {
    let lo = 1, hi = route.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (lengths[mid] < d) lo = mid + 1; else hi = mid; }
    const t = THREE.MathUtils.clamp((d - lengths[lo - 1]) / (lengths[lo] - lengths[lo - 1] || 1), 0, 1);
    return route[lo - 1].clone().lerp(route[lo], t);
  }

  return { data, local, route, along, total: lengths.at(-1), segments, sat, showSatellite };
}
