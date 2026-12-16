/**
 * Charge shrines (after Megabonk), with a cost (after Risk of Rain's Shrine of the Mountain).
 * Stand inside the circle until it fills: you get a free card pick, but every shrine charged this run
 * makes foes tougher. Standing still also bleeds momentum, so charging is a real choice, not free loot.
 */
import * as THREE from 'three';
import { bandTexture } from './fx';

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

/** Inner edge of the charge band; the band runs out to the rim. */
const FILL_IN = SHRINE_RADIUS - 0.7;

/** The charge band swept `charge` (0..1) of the way round. RingGeometry's uv is planar over its outer radius. */
function fillGeo(charge: number): THREE.BufferGeometry {
  return new THREE.RingGeometry(FILL_IN, SHRINE_RADIUS * 0.97, 64, 1, 0, Math.max(0.0001, charge * Math.PI * 2));
}

let areaTex: THREE.Texture | null = null;
/** Almost nothing in the middle, a haze toward the edge, one thin bright rim. */
const shrineAreaTex = () => (areaTex ??= bandTexture([[0, 0], [0.45, 0.04], [0.8, 0.16], [0.93, 0.3], [0.955, 0.2], [0.975, 0.85], [0.993, 0.7], [1, 0]]));
let fillTex: THREE.Texture | null = null;
/** Across the charge band (radius relative to the band's outer edge): fades in from inside, brightest just short of the rim. */
const shrineFillTex = () => (fillTex ??= bandTexture([[0, 0], [(FILL_IN / (SHRINE_RADIUS * 0.97)), 0], [0.9, 0.35], [0.97, 0.75], [1, 0.55]]));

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

    // The circle you stand in: a faint gradient floor with one thin rim. The charge sweeps
    // around just inside the rim as a soft band that fades toward the centre.
    const area = new THREE.Mesh(
      new THREE.CircleGeometry(SHRINE_RADIUS, 64),
      new THREE.MeshBasicMaterial({ map: shrineAreaTex(), color: SHRINE_COLOR, transparent: true, opacity: 0.9, depthWrite: false }),
    );
    area.rotation.x = -Math.PI / 2;
    area.position.y = 0.04;
    this.fill = new THREE.Mesh(
      fillGeo(0),
      new THREE.MeshBasicMaterial({ map: shrineFillTex(), color: SHRINE_COLOR, transparent: true, opacity: 1, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.fill.rotation.x = -Math.PI / 2;
    this.fill.position.y = 0.05;

    this.group.add(plinth, this.crystal, area, this.fill);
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
      this.fill.geometry = fillGeo(this.charge);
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
