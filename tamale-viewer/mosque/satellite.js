// Streams the same Esri World Imagery layer as the rest of the project (never saved to disk). It is used for
// the ground beyond the detailed square, and to choose a roof colour for buildings the drone video does not show.
import * as THREE from 'three';

const LAT = 9.4018, LON = -0.8411, M = 111320, K = M * Math.cos(LAT * Math.PI / 180);
const SHIFT = { x: 3.5, z: 4 }; // the picture sits a few metres off the map
const tx = (lon, z) => (lon + 180) / 360 * 2 ** z, ty = (lat, z) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** z;
const wx = (x, z) => (x / 2 ** z * 360 - 180 - LON) * K - SHIFT.x, wz = (y, z) => -(Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) * 180 / Math.PI - LAT) * M - SHIFT.z;

async function mosaic(zoom, n, wait, lat = LAT) {
  const c = document.createElement('canvas'); c.width = c.height = n * 256;
  const g = c.getContext('2d', { willReadFrequently: true }), x0 = Math.round(tx(LON, zoom) - n / 2), y0 = Math.round(ty(lat, zoom) - n / 2);
  let ok = 0; const jobs = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) jobs.push(new Promise(done => {
    const im = new Image(); im.crossOrigin = 'anonymous';
    im.onload = () => { g.drawImage(im, i * 256, j * 256); ok++; done(); }; im.onerror = done;
    im.src = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zoom}/${y0 + j}/${x0 + i}`;
  }));
  const all = Promise.all(jobs);
  await Promise.race([all, new Promise(r => setTimeout(r, wait))]);
  const a = wx(x0, zoom), b = wz(y0, zoom);
  return { c, g, all, count: () => ok, box: new THREE.Vector4(a, b, wx(x0 + n, zoom) - a, wz(y0 + n, zoom) - b) };
}

export async function loadSatellite() {
  const [far, near] = await Promise.all([mosaic(16, 8, 9000), mosaic(18, 8, 9000, LAT + 180 / 111320)]);
  const texture = new THREE.CanvasTexture(far.c); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8;
  const on = { value: far.count() ? 1 : 0 };
  far.all.then(() => { on.value = far.count() ? 1 : 0; texture.needsUpdate = true; });
  const px = near.count() ? near.g.getImageData(0, 0, near.c.width, near.c.height).data : null;
  // average colour of a few metres of roof, matched to the nearest kind of roof sheet
  const KINDS = { rust: [186, 142, 100], brown: [122, 88, 70], sand: [205, 184, 150], silver: [170, 184, 176], grey: [146, 152, 134], white: [228, 230, 220], red: [170, 96, 80], green: [96, 128, 104], blue: [130, 158, 172] };
  // look at many points across the roof; the picture was taken at a slant, so tall roofs appear pushed to the north-west
  function roofColour(poly, tall) {
    if (!px) return null;
    const N = near.c.width, xs = poly.map(p => p[0]), zs = poly.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), got = [[], [], []];
    const step = Math.max(0.8, Math.max(x1 - x0, z1 - z0) / 26);
    for (let x = x0 + step / 2; x < x1; x += step) for (let z = z0 + step / 2; z < z1; z += step) {
      let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if ((poly[i][1] > z) !== (poly[j][1] > z) && x < (poly[j][0] - poly[i][0]) * (z - poly[i][1]) / (poly[j][1] - poly[i][1]) + poly[i][0]) c = !c;
      if (!c) continue;
      const u = Math.round((x - 0.38 * tall - near.box.x) / near.box.z * N), v = Math.round((z - 0.34 * tall - near.box.y) / near.box.w * N);
      if (u < 0 || v < 0 || u >= N || v >= N) continue;
      const i = (v * N + u) * 4; if (px[i + 3] > 200) for (let k = 0; k < 3; k++) got[k].push(px[i + k]);
    }
    const n = 1; if (got[0].length < 3) return null;
    const s = got.map(a => a.sort((p, q) => p - q)[Math.floor(a.length * 0.55)]);
    let best = null, bd = 1e9;
    for (const [k, c] of Object.entries(KINDS)) {
      const q = s.map(t => t / n), l = (q[0] + q[1] + q[2]) / 3, L = (c[0] + c[1] + c[2]) / 3, d = ((l - L) * 0.6) ** 2 + ((q[0] - q[2]) - (c[0] - c[2])) ** 2 * 1.4 + ((q[1] - l) - (c[1] - L)) ** 2 * 2;
      if (d < bd) { bd = d; best = k; }
    }
    const l = (s[0] + s[1] + s[2]) / 3, L = KINDS[best].reduce((a, b) => a + b) / 3;
    return { key: best, light: Math.min(1.25, Math.max(0.72, l / L)) };
  }
  return { texture, box: far.box, on, roofColour, live: () => on.value > 0 };
}
