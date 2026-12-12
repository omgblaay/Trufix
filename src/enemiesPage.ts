import * as THREE from 'three';
import { Enemy } from './enemies';
import { BIOMES, type BiomeId } from './biomes';
import { ENEMIES, type EnemyKind } from './config';

/**
 * Dev page (/enemies.html): every enemy kind lined up in one biome's dress, slowly turning,
 * so model detail can be judged side by side. Not part of the build.
 * Query: ?biome=frost&elite=1&yaw=0.6&pixel=3 (pixel: render-pixel size, like the game).
 */
const q = new URLSearchParams(location.search);
const biome = (q.get('biome') ?? 'quarry') as BiomeId;
const elite = q.get('elite') === '1';
const fixedYaw = q.has('yaw') ? Number(q.get('yaw')) : null;
const pixel = Number(q.get('pixel') ?? 1);

const bar = document.getElementById('bar')!;
for (const id of Object.keys(BIOMES) as BiomeId[]) {
  const a = document.createElement('a');
  a.textContent = BIOMES[id].name;
  a.href = `?biome=${id}${elite ? '&elite=1' : ''}`;
  a.style.cssText = `color:${id === biome ? '#fff' : '#8a9a92'};padding:4px 8px;background:#0008;border-radius:4px;text-decoration:none`;
  bar.append(a);
}

const renderer = new THREE.WebGLRenderer({ antialias: pixel === 1 });
renderer.setPixelRatio(pixel === 1 ? devicePixelRatio : 1 / pixel);
renderer.setSize(innerWidth, innerHeight);
renderer.domElement.style.imageRendering = 'pixelated';
renderer.shadowMap.enabled = true;
document.body.append(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2a2e34);
scene.add(new THREE.HemisphereLight(0xc8d8ff, 0x2a2018, 1.3));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(6, 12, 8);
sun.castShadow = true;
sun.shadow.camera.left = sun.shadow.camera.bottom = -10;
sun.shadow.camera.right = sun.shadow.camera.top = 10;
scene.add(sun);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 20), new THREE.MeshLambertMaterial({ color: 0x4a4740 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

// Same view as the game: an orthographic camera looking down at ~35°.
const camera = new THREE.OrthographicCamera();
const BASE_H = 5.2;
function fit(): void {
  const asp = innerWidth / innerHeight;
  const VIEW_H = Math.max(BASE_H, (q.has('x') ? 5 : 11.5) / asp);
  Object.assign(camera, { left: -VIEW_H * asp / 2, right: VIEW_H * asp / 2, top: VIEW_H / 2, bottom: -VIEW_H / 2, near: 0.1, far: 100 });
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
}
const cx = q.has('x') ? Number(q.get('x')) : 0;
camera.position.set(cx, 9, 13);
camera.lookAt(cx, 1.1, 0);
fit();
addEventListener('resize', fit);

const kinds = Object.keys(ENEMIES) as EnemyKind[];
const xs = [-4.6, -3.3, -2, 0.1, 3.4];
const foes = kinds.map((k, i) => {
  const e = new Enemy(k, xs[i], 0, 1, 1, 1, camera.quaternion, elite, biome);
  e.mesh.scale.setScalar(1);
  e.mesh.position.set(xs[i], 0, 0);
  e.mesh.traverse((o) => { if (o instanceof THREE.Mesh && o.castShadow) o.receiveShadow = true; });
  scene.add(e.mesh);
  return e;
});

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const t = clock.getElapsedTime();
  for (const e of foes) e.mesh.rotation.y = fixedYaw ?? Math.sin(t * 0.6) * 1.2;
  renderer.render(scene, camera);
});
