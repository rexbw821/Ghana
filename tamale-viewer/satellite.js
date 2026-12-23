// Real satellite pictures, painted onto the ground and the rooftops around wherever you are.
// Two layers: a sharp one close by and a soft one far away. Only what you look at is downloaded.
// Imagery: Esri World Imagery. It is streamed, never saved into the project.
import * as THREE from 'three';

const URL = (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
export const CREDIT = 'Satellite: Esri, Maxar, Earthstar Geographics, GIS User Community';
const SPAN = 10; // tiles along each side of a layer

export function satellite(bbox) {
  const [west, south, east, north] = bbox;
  const lon0 = (west + east) / 2, lat0 = (south + north) / 2;
  const M = 111320, K = M * Math.cos(lat0 * Math.PI / 180);
  const tileX = (lon, z) => (lon + 180) / 360 * 2 ** z;
  const tileY = (lat, z) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** z;
  const worldX = (x, z) => (x / 2 ** z * 360 - 180 - lon0) * K;
  const worldZ = (y, z) => -(Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) * 180 / Math.PI - lat0) * M;

  const images = new Map(), queue = [];
  let active = 0;
  function load() {
    while (active < 6 && queue.length) {
      const job = queue.shift();
      active++;
      const img = job.entry.img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => { active--; job.entry.ready = true; job.layer.paint(job.key); load(); };
      img.onerror = () => { active--; images.delete(job.key); load(); };
      img.src = URL(...job.key.split('/'));
    }
  }

  function layer() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SPAN * 256;
    const ctx = canvas.getContext('2d');
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    const self = { texture, box: new THREE.Vector4(1e9, 1e9, 1, 1), z: 0, x: 0, y: 0, dirty: false };

    self.paint = key => {
      const [z, x, y] = key.split('/').map(Number), e = images.get(key);
      if (!e?.ready || z !== self.z || x < self.x || x >= self.x + SPAN || y < self.y || y >= self.y + SPAN) return;
      ctx.drawImage(e.img, (x - self.x) * 256, (y - self.y) * 256);
      self.dirty = true;
    };
    self.centre = (lon, lat, z) => {
      const cx = tileX(lon, z), cy = tileY(lat, z);
      // stay put until the focus gets well off centre
      if (z === self.z && Math.abs(cx - self.x - SPAN / 2) < 1.5 && Math.abs(cy - self.y - SPAN / 2) < 1.5) return;
      self.z = z;
      self.x = Math.round(cx - SPAN / 2);
      self.y = Math.round(cy - SPAN / 2);
      const x0 = worldX(self.x, z), z0 = worldZ(self.y, z);
      self.box.set(x0, z0, worldX(self.x + SPAN, z) - x0, worldZ(self.y + SPAN, z) - z0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      self.dirty = true;
      const wanted = [];
      for (let i = 0; i < SPAN; i++)
        for (let j = 0; j < SPAN; j++) {
          const key = `${z}/${self.x + i}/${self.y + j}`;
          if (images.get(key)?.ready) self.paint(key);
          else if (!images.has(key)) {
            const entry = {};
            images.set(key, entry);
            wanted.push({ key, entry, layer: self, d: Math.hypot(self.x + i + 0.5 - cx, self.y + j + 0.5 - cy) });
          }
        }
      // nearest first
      queue.unshift(...wanted.sort((a, b) => a.d - b.d));
      for (const key of images.keys()) {
        if (images.size <= 700) break;
        if (images.get(key).ready) images.delete(key);
      }
      load();
    };
    return self;
  }

  const near = layer(), far = layer();
  const uniforms = {
    satNear: { value: near.texture }, satNearBox: { value: near.box },
    satFar: { value: far.texture }, satFarBox: { value: far.box },
    satOn: { value: 1 },
  };

  // make a material show the pictures; roofsOnly leaves walls with their own colour
  function paint(material, roofsOnly = false) {
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = 'varying vec3 satPos; varying float satUp;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nsatPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nsatUp = normalize(mat3(modelMatrix) * objectNormal).y;');
      shader.fragmentShader = `varying vec3 satPos; varying float satUp;
        uniform sampler2D satNear, satFar; uniform vec4 satNearBox, satFarBox; uniform float satOn;
        vec4 satAt(sampler2D map, vec4 box) {
          vec2 u = (satPos.xz - box.xy) / box.zw;
          vec4 c = texture2D(map, vec2(u.x, 1.0 - u.y));
          return c * step(0.0, u.x) * step(u.x, 1.0) * step(0.0, u.y) * step(u.y, 1.0);
        }\n` + shader.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
        if (satOn > 0.5${roofsOnly ? ' && satUp > 0.5' : ''}) {
          vec4 n = satAt(satNear, satNearBox), f = satAt(satFar, satFarBox);
          gl_FragColor.rgb = mix(mix(gl_FragColor.rgb, f.rgb, f.a), n.rgb, n.a);
        }`);
    };
    material.customProgramCacheKey = () => 'sat' + roofsOnly;
    return material;
  }

  let last = 0;
  // call every frame with the point being looked at and how far away the camera is
  function update(point, distance) {
    const now = performance.now();
    if (now - last < 300 || !uniforms.satOn.value) return;
    last = now;
    const lon = lon0 + point.x / K, lat = lat0 - point.z / M;
    const z = distance < 700 ? 18 : distance < 1600 ? 17 : distance < 3500 ? 16 : distance < 7000 ? 14 : 13;
    near.centre(lon, lat, z);
    far.centre(lon, lat, Math.max(12, z - 3));
    for (const l of [near, far]) if (l.dirty) { l.texture.needsUpdate = true; l.dirty = false; }
  }

  return { paint, update, uniforms };
}
