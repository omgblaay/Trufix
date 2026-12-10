import * as THREE from 'three';
import { VOID_H, type World } from './world';

/**
 * A disc drawn straight down under an entity, on whatever surface is directly
 * below it. The sun's shadow falls at an angle and the camera is orthographic,
 * so without this a hero on a ledge and a hero on the floor behind it look the
 * same. The disc pins the body to one cell; while airborne it shrinks and fades
 * and a thin drop line joins feet to ground, so falls read as falls.
 */
export class GroundMark {
  readonly group = new THREE.Group();
  private readonly disc: THREE.Mesh;
  private readonly ring: THREE.Mesh;
  private readonly line: THREE.Mesh;
  private readonly discMat: THREE.MeshBasicMaterial;
  private readonly ringMat: THREE.MeshBasicMaterial;
  private readonly lineMat: THREE.MeshBasicMaterial;

  /** dropLine: false for walkers that only ever step between tiers (they'd flash it on every step down). */
  constructor(radius: number, ringColor: number, private readonly dropLine = true) {
    const flat = (g: THREE.BufferGeometry) => g.rotateX(-Math.PI / 2);
    // Drawn after the terrain and never written to depth, so it sits on top of the
    // floor caps without z-fighting but is still hidden behind cliffs in front of it.
    const over = { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
    this.discMat = new THREE.MeshBasicMaterial({ color: 0x000000, opacity: 0.5, ...over });
    this.ringMat = new THREE.MeshBasicMaterial({ color: ringColor, opacity: 0.95, ...over });
    this.lineMat = new THREE.MeshBasicMaterial({ color: ringColor, opacity: 0, transparent: true, depthWrite: false });
    this.disc = new THREE.Mesh(flat(new THREE.CircleGeometry(radius, 20)), this.discMat);
    this.ring = new THREE.Mesh(flat(new THREE.RingGeometry(radius * 0.95, radius * 1.3, 24)), this.ringMat);
    this.line = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1, 0.04), this.lineMat);
    this.disc.renderOrder = this.ring.renderOrder = 2;
    this.group.add(this.disc, this.ring, this.line);
  }

  /** feetY: the entity's current height; the mark goes to the terrain top under (x, z). */
  update(world: World, x: number, z: number, feetY: number): void {
    const ground = world.topAt(x, z);
    if (ground === VOID_H) { this.group.visible = false; return; }
    this.group.visible = true;
    const air = Math.max(0, feetY - ground);
    const k = 1 / (1 + air * 0.6); // shrink with height so a high jump reads at a glance
    this.disc.position.set(x, ground + 0.01, z);
    this.ring.position.copy(this.disc.position);
    this.disc.scale.setScalar(k);
    this.ring.scale.setScalar(k);
    this.discMat.opacity = 0.5 * k;
    this.ringMat.opacity = 0.95 * k;
    const showLine = this.dropLine && air > 0.35;
    this.line.visible = showLine;
    if (showLine) {
      this.line.scale.y = air;
      this.line.position.set(x, ground + air / 2, z);
      this.lineMat.opacity = Math.min(0.5, (air - 0.35) * 0.8);
    }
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
