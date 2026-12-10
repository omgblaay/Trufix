import * as THREE from 'three';
import { BoxEnemy } from './legacy/enemy_v01';
import { Enemy } from '../enemies';
import type { EnemyKind } from '../config';

export interface EnemyView {
  root: THREE.Group;
  /** Visual height, for camera framing. */
  height: number;
  update(dt: number, moving: boolean): void;
}

const HEIGHT: Record<string, number> = { grunt: 1.0, spitter: 0.8, bloater: 0.9, warden: 2.0, colossus: 2.9 };

export function enemyV01(kind: string): EnemyView {
  const root = new THREE.Group();
  const e = new BoxEnemy(root, kind);
  return { root, height: HEIGHT[kind], update: (dt, moving) => e.update(dt, moving) };
}

/**
 * Today's enemy: the real Enemy class from enemies.ts, driven through its own private
 * animate() (the page has no Game, so behaviour and update() are skipped).
 */
interface EnemyInternals {
  pos: THREE.Vector3;
  t: number;
  animate(dt: number, moving: boolean): void;
}

export function enemyCurrent(kind: string, elite: boolean): EnemyView {
  const e = new Enemy(kind as EnemyKind, 0, 0, 1, 1, 1, new THREE.Quaternion(), elite);
  e.mesh.scale.setScalar(e.size); // skip the spawn pop-in
  const inner = e as unknown as EnemyInternals;
  const root = new THREE.Group();
  root.add(e.mesh);
  return {
    root,
    height: HEIGHT[kind] * e.size,
    update(dt, moving) {
      inner.t += dt;
      // animate() measures real distance covered to drive the gait phase.
      if (moving) inner.pos.z += e.speed * dt;
      inner.animate(dt, moving);
    },
  };
}
