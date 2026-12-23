// Sky, clouds, sunlight and haze for three times of day.
import * as THREE from 'three';
import { NOISE_GLSL } from './kit.js';

export const TIMES = {
  morning: { label: 'Morning', az: 122, el: 40, sun: 0xfff0d6, power: 6.2, zenith: 0x2f6cb4, mid: 0x7fb0dc, horizon: 0xe9e6db, haze: 0xdad9d0, density: 0.00042, cloud: 0.50, env: 0.72, exposure: 1.02 },
  noon: { label: 'Midday', az: 330, el: 70, sun: 0xfffaf0, power: 5.6, zenith: 0x2a68b6, mid: 0x74a9dc, horizon: 0xd2dbe2, haze: 0xc9d2d8, density: 0.0004, cloud: 0.44, env: 0.8, exposure: 0.96 },
  evening: { label: 'Harmattan evening', az: 246, el: 13, sun: 0xffb872, power: 5.6, zenith: 0x5f7fa6, mid: 0xc4b7a2, horizon: 0xefc08a, haze: 0xdcb389, density: 0.0014, cloud: 0.6, env: 0.85, exposure: 1.12 },
};

export function createSky(scene, renderer) {
  const U = { uTime: { value: 0 }, sunDir: { value: new THREE.Vector3() }, zenith: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, sunCol: { value: new THREE.Color() }, cover: { value: 0.5 }, disc: { value: 1 } };
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: U,
    vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 d; uniform float uTime, cover, disc; uniform vec3 sunDir, zenith, mid, horizon, sunCol;\n${NOISE_GLSL}
      float puff(vec2 p){ float f = 0., a = .5; vec3 q = vec3(p, uTime * .006); for (int i = 0; i < 6; i++){ f += a * n3(q); q = q * 2.03 + vec3(1.7, 9.2, .4); a *= .5; } return f; }
      void main(){
        vec3 v = normalize(d); float h = max(v.y, 0.);
        vec3 c = mix(horizon, mid, smoothstep(0., .22, h)); c = mix(c, zenith, smoothstep(.12, .85, h));
        float s = max(dot(v, sunDir), 0.);
        c += sunCol * (pow(s, 12.) * .10 + pow(s, 90.) * .22);
        if (v.y > .012) {
          vec2 p = v.xz / (v.y + .10) * 1.8 + vec2(uTime * .004, 0.);
          float t = 1. - cover, a = puff(p), dens = smoothstep(t, t + .17, a);
          float lit = clamp((a - puff(p + sunDir.xz * .16)) * 3.4 + .62, 0., 1.);
          vec3 cl = mix(mix(zenith, vec3(.62, .64, .68), .75) * .8, vec3(1.02, 1., .97) * mix(vec3(1.), sunCol, .45) * 1.12, lit);
          cl = mix(cl, horizon, smoothstep(.22, .02, h) * .7);
          float wisp = smoothstep(.45, .8, puff(p * vec2(.35, 1.3) + 20.)) * .22;
          c = mix(c, vec3(1.) * mix(vec3(1.), sunCol, .3), wisp * smoothstep(.05, .3, h));
          c = mix(c, cl, dens * smoothstep(.012, .09, v.y) * .94);
        }
        c += sunCol * smoothstep(.99985, .99995, dot(v, sunDir)) * 30. * disc;
        if (v.y < 0.) c = mix(horizon, vec3(.20, .155, .12), smoothstep(0., -.12, v.y) * (1. - disc));
        gl_FragColor = vec4(c, 1.);
      }` });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), material);
  dome.frustumCulled = false; dome.renderOrder = -1000; dome.userData.noAO = true; dome.userData.sky = true;
  scene.add(dome);

  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const R = 92, cam = sun.shadow.camera;
  Object.assign(cam, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 420 });
  sun.shadow.bias = -0.00025; sun.shadow.normalBias = 0.045; sun.shadow.radius = 2.2;
  scene.add(sun, sun.target);
  const fill = new THREE.HemisphereLight(0xffffff, 0x9a6a48, 0.25);
  scene.add(fill);
  scene.fog = new THREE.FogExp2(0xffffff, 0.0006);

  const pmrem = new THREE.PMREMGenerator(renderer);
  let env = null;
  function set(name) {
    const t = TIMES[name], a = THREE.MathUtils.degToRad(t.az), e = THREE.MathUtils.degToRad(t.el);
    U.sunDir.value.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); // az is a compass bearing; north is -z
    U.zenith.value.set(t.zenith); U.mid.value.set(t.mid); U.horizon.value.set(t.horizon); U.sunCol.value.set(t.sun); U.cover.value = t.cloud;
    sun.color.set(t.sun); sun.intensity = t.power;
    scene.fog.color.set(t.haze); scene.fog.density = t.density;
    renderer.toneMappingExposure = t.exposure;
    // light from the sky and from the red ground
    const tmp = new THREE.Scene(), ball = new THREE.Mesh(dome.geometry, material);
    U.disc.value = 0; tmp.add(ball);
    const rt = pmrem.fromScene(tmp, 0, 0.1, 1000);
    U.disc.value = 1;
    env?.dispose(); env = rt; scene.environment = rt.texture; scene.environmentIntensity = t.env;
  }
  const right = new THREE.Vector3(), up = new THREE.Vector3(), f = new THREE.Vector3();
  function follow(focus, time) {
    U.uTime.value = time;
    // keep the shadow map still on its own pixel grid, so edges do not crawl
    const d = U.sunDir.value, texel = 2 * R / 4096;
    right.set(0, 1, 0).cross(d).normalize(); up.crossVectors(d, right);
    const x = Math.round(focus.dot(right) / texel) * texel, y = Math.round(focus.dot(up) / texel) * texel, z = focus.dot(d);
    f.set(0, 0, 0).addScaledVector(right, x).addScaledVector(up, y).addScaledVector(d, z);
    sun.target.position.copy(f); sun.position.copy(f).addScaledVector(d, 210);
  }
  return { set, follow, sun, dome, dir: U.sunDir.value };
}
