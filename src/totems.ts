import * as THREE from 'three';
import type { Player } from './player';

/** Seconds between totem spawns (first one comes a little sooner). */
export const TOTEM_INTERVAL = 24;
export const TOTEM_FIRST = 14;
/** Most totems standing on a stage at once. */
export const TOTEM_MAX = 2;
/** Horizontal pickup reach, world units. */
export const TOTEM_REACH = 0.85;
/** Totem colour, shared with the radar so the dot matches the object. */
export const TOTEM_COLOR = 0x5cff8a;

/**
 * How much one totem heals.
 * @param p the player picking it up (p.hp, p.stats.maxHp are useful here)
 */
export function totemHeal(p: Player): number {
  // TODO(human): decide how much a healing totem restores.
  return p.stats.maxHp * 0.3;
}

export class Totem {
  readonly group = new THREE.Group();
  private readonly cross = new THREE.Group();
  private readonly beam: THREE.Mesh;
  private t = Math.random() * 6;

  constructor(x: number, y: number, z: number) {
    const stone = new THREE.MeshLambertMaterial({ color: 0x6e6a62 });
    const glow = new THREE.MeshBasicMaterial({ color: TOTEM_COLOR });

    const base = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.5), stone);
    base.position.y = 0.09;
    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.8, 0.18), stone);
    pole.position.y = 0.58;
    for (const m of [base, pole]) { m.castShadow = true; m.receiveShadow = true; }

    // Floating green cross: the universal "health" sign, readable at pixel scale.
    this.cross.position.y = 1.25;
    this.cross.add(
      new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 0.12), glow),
      new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.12), glow),
    );

    // Faint column of light so totems can be spotted across a busy screen.
    this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.4, 3, 8, 1, true),
      new THREE.MeshBasicMaterial({ color: TOTEM_COLOR, transparent: true, opacity: 0.14, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.beam.position.y = 1.5;

    this.group.add(base, pole, this.cross, this.beam);
    this.group.position.set(x, y, z);
  }

  get pos(): THREE.Vector3 {
    return this.group.position;
  }

  update(dt: number): void {
    this.t += dt;
    this.cross.rotation.y += dt * 1.8;
    this.cross.position.y = 1.25 + Math.sin(this.t * 2.5) * 0.08;
    (this.beam.material as THREE.MeshBasicMaterial).opacity = 0.1 + (Math.sin(this.t * 3) * 0.5 + 0.5) * 0.08;
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }
}
