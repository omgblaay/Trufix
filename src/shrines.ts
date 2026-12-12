/**
 * Charge shrines (after Megabonk), with a cost (after Risk of Rain's Shrine of the Mountain).
 * Stand inside the circle until it fills: you get a free card pick, but every shrine charged this run
 * makes foes tougher. Standing still also bleeds momentum, so charging is a real choice, not free loot.
 */
import * as THREE from 'three';

/** Circle radius, world units. */
export const SHRINE_RADIUS = 2.2;
/** Seconds inside the circle to charge one. */
export const SHRINE_TIME = 4;
/** Charge lost per second while outside (as a fraction of the whole). */
export const SHRINE_DECAY = 0.15;
/** Foe HP and damage added per shrine charged this run. */
export const SHRINE_CURSE = 0.06;
/** When in a stage the shrine shows up (seconds), and how many a stage gets. */
export const SHRINE_FIRST = 20;
export const SHRINES_PER_STAGE = 1;
export const SHRINE_COLOR = 0xc792ff;

export class Shrine {
  readonly group = new THREE.Group();
  /** 0..1 */
  charge = 0;
  done = false;
  private readonly fill: THREE.Mesh;
  private readonly crystal: THREE.Mesh;
  private t = 0;

  constructor(x: number, y: number, z: number) {
    const stone = new THREE.MeshLambertMaterial({ color: 0x55505e });
    const glow = new THREE.MeshBasicMaterial({ color: SHRINE_COLOR });

    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 0.35, 6), stone);
    plinth.position.y = 0.175;
    plinth.castShadow = plinth.receiveShadow = true;
    this.crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.32), glow);
    this.crystal.position.y = 1.05;

    // The circle you stand in, and a fill that sweeps around it as it charges.
    const rim = new THREE.Mesh(
      new THREE.RingGeometry(SHRINE_RADIUS - 0.08, SHRINE_RADIUS, 48),
      new THREE.MeshBasicMaterial({ color: SHRINE_COLOR, transparent: true, opacity: 0.55, depthWrite: false }),
    );
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = 0.04;
    this.fill = new THREE.Mesh(
      new THREE.RingGeometry(SHRINE_RADIUS - 0.35, SHRINE_RADIUS - 0.1, 48, 1, 0, 0.0001),
      new THREE.MeshBasicMaterial({ color: SHRINE_COLOR, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.fill.rotation.x = -Math.PI / 2;
    this.fill.position.y = 0.05;

    this.group.add(plinth, this.crystal, rim, this.fill);
    this.group.position.set(x, y, z);
  }

  get pos(): THREE.Vector3 {
    return this.group.position;
  }

  /** Advances the charge. Returns true on the frame it completes. */
  update(dt: number, inside: boolean): boolean {
    this.t += dt;
    this.crystal.rotation.y += dt * (1.5 + this.charge * 6);
    this.crystal.position.y = 1.05 + Math.sin(this.t * 2.2) * 0.08;
    if (this.done) return false;
    const before = this.charge;
    this.charge = inside ? Math.min(1, this.charge + dt / SHRINE_TIME) : Math.max(0, this.charge - SHRINE_DECAY * dt);
    if (Math.abs(this.charge - before) > 1e-4) {
      this.fill.geometry.dispose();
      this.fill.geometry = new THREE.RingGeometry(SHRINE_RADIUS - 0.35, SHRINE_RADIUS - 0.1, 48, 1, 0, Math.max(0.0001, this.charge * Math.PI * 2));
    }
    if (this.charge >= 1) {
      this.done = true;
      return true;
    }
    return false;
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
