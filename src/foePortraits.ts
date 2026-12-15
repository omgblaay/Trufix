import * as THREE from 'three';
import { Enemy } from './enemies';
import { ENEMIES, type EnemyKind } from './config';
import type { BiomeId } from './biomes';
import { OutlinePass } from './outline';

/**
 * Small still portraits of enemy models for the Play tab (a level's foes and bosses).
 * One hidden renderer draws each kind once per biome dress, with the run's outline, and the
 * picture is cached as a data URL: the menu rebuilds its HTML on every change, and a live
 * WebGL canvas per foe would cost a context each.
 */
const SIZE = 192; // drawing-buffer pixels per portrait (shown at ~72–96 CSS px)
const cache = new Map<string, string>();
let kit: { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.OrthographicCamera; outline: OutlinePass } | null = null;

function setup(): NonNullable<typeof kit> {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, stencil: true });
  renderer.setPixelRatio(1);
  renderer.setSize(SIZE, SIZE, false);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xc8d8ff, 0x2a2018, 1.4));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(3, 6, 5);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x8fe8ff, 1.2);
  rim.position.set(-4, 3, -3);
  scene.add(rim);
  return { renderer, scene, camera: new THREE.OrthographicCamera(), outline: new OutlinePass() };
}

/** Data URL of `kind` dressed for `biome`, framed to fill the square. */
export function foePortrait(kind: EnemyKind, biome: BiomeId): string {
  const key = `${kind}:${biome}`;
  const hit = cache.get(key);
  if (hit) return hit;
  kit ??= setup();
  const { renderer, scene, camera, outline } = kit;

  const def = ENEMIES[kind];
  // Same downward angle as the game camera; frame the model by its height or width, whichever is larger.
  const half = Math.max(def.height * 0.62, def.radius * 1.5);
  Object.assign(camera, { left: -half, right: half, top: half, bottom: -half, near: 0.1, far: 100 });
  camera.position.set(0, def.height * 0.5 + 9, 13);
  camera.lookAt(0, def.height * 0.5, 0);
  camera.updateProjectionMatrix();

  const foe = new Enemy(kind, 0, 0, 1, 1, 1, camera.quaternion, false, biome);
  foe.mesh.position.set(0, 0, 0);
  foe.mesh.scale.setScalar(1); // a new foe starts shrunk for its spawn pop
  foe.mesh.rotation.y = 0.55; // three-quarter view
  scene.add(foe.mesh);
  renderer.render(scene, camera);
  outline.render(renderer, scene, camera, 3);
  const url = renderer.domElement.toDataURL('image/png');
  scene.remove(foe.mesh);

  cache.set(key, url);
  return url;
}
