// WASD / arrow keys fly, E and Q go up and down, Shift goes faster.
import * as THREE from 'three';

const KEYS = { KeyW: [0, 0, 1], ArrowUp: [0, 0, 1], KeyS: [0, 0, -1], ArrowDown: [0, 0, -1],
  KeyA: [-1, 0, 0], ArrowLeft: [-1, 0, 0], KeyD: [1, 0, 0], ArrowRight: [1, 0, 0],
  KeyE: [0, 1, 0], KeyQ: [0, -1, 0] };

export function fly(camera, controls, { onStart, onStop } = {}) {
  // drag turns the view, right-drag slides it
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
  const held = new Set();
  let fast = false, last = performance.now();
  addEventListener('keydown', e => {
    fast = e.shiftKey;
    if (!KEYS[e.code] || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    if (!held.size) onStart?.();
    held.add(e.code);
  });
  addEventListener('keyup', e => {
    fast = e.shiftKey;
    if (held.delete(e.code) && !held.size) onStop?.();
  });
  addEventListener('blur', () => held.clear());

  const forward = new THREE.Vector3(), right = new THREE.Vector3(), step = new THREE.Vector3();
  return function update() {
    const now = performance.now(), dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (!held.size) return;
    camera.getWorldDirection(forward).setY(0).normalize();
    right.crossVectors(forward, camera.up).normalize();
    step.set(0, 0, 0);
    for (const code of held) {
      const [x, y, z] = KEYS[code];
      step.addScaledVector(right, x).addScaledVector(forward, z).y += y;
    }
    // higher up moves faster, close to the ground moves slower
    const speed = Math.max(40, camera.position.distanceTo(controls.target) * 0.8) * (fast ? 3 : 1);
    step.normalize().multiplyScalar(speed * dt);
    step.y = Math.max(step.y, -controls.target.y);
    camera.position.add(step);
    controls.target.add(step);
  };
}
