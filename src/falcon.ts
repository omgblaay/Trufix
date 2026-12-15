import * as THREE from 'three';

/**
 * The Falconer pet (Hunt tree). It spots orbs far beyond the hero's pickup radius, but it
 * has to fly to one to grab it: touching an orb only switches it to "magnet", and the
 * game's normal pickup code then pulls it home to the hero. So the falcon is a scout with
 * travel time, not a bigger magnet.
 */

/** What the falcon needs from a pickup (game.ts owns the real type). */
export interface FalconPrey {
  mesh: THREE.Object3D;
  kind: 'xp' | 'heal' | 'coin' | 'diamond';
  magnet: boolean;
  t: number;
}

/** Spotting range around the hero at rank 1. The hero's own pickup radius is 3.3. */
const REACH = 14;
const SPEED = 12;
/** How close it must get to grab an orb. */
const GRAB = 0.7;
const PERCH_H = 2.3;

export class Falcon {
  readonly mesh = new THREE.Group();
  private readonly wingL: THREE.Mesh;
  private readonly wingR: THREE.Mesh;
  private target: FalconPrey | null = null;
  private time = 0;
  private readonly reach: number;
  private readonly speed: number;

  /** `rank`: Falconer + Swift Wings ranks (1–3). */
  constructor(rank: number, x: number, y: number, z: number) {
    this.reach = REACH * (1 + 0.2 * (rank - 1));
    this.speed = SPEED * (1 + 0.3 * (rank - 1));
    const body = new THREE.MeshLambertMaterial({ color: 0x8a6a45 });
    const wing = new THREE.MeshLambertMaterial({ color: 0x5b4630, side: THREE.DoubleSide });
    const beak = new THREE.MeshLambertMaterial({ color: 0xffcf5a, emissive: 0x3a2400 });
    const torso = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.5, 6), body);
    torso.rotation.x = Math.PI / 2; // point along +z
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), body);
    head.position.z = 0.27;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.12, 4), beak);
    tip.rotation.x = Math.PI / 2;
    tip.position.z = 0.4;
    // Wings hinge at the body: the geometry is shifted so rotating around z flaps from the shoulder.
    const wg = new THREE.PlaneGeometry(0.55, 0.22).rotateX(-Math.PI / 2);
    this.wingL = new THREE.Mesh(wg.clone().translate(0.28, 0, 0), wing);
    this.wingR = new THREE.Mesh(wg.clone().translate(-0.28, 0, 0), wing);
    this.mesh.add(torso, head, tip, this.wingL, this.wingR);
    this.mesh.position.set(x, y + PERCH_H, z);
  }

  /** `home` = hero position (feet). Picks, chases and grabs orbs from `pickups`. */
  update(dt: number, home: THREE.Vector3, homeY: number, pickups: readonly FalconPrey[]): void {
    this.time += dt;
    const pos = this.mesh.position;

    // Drop a target that is gone (collected, stage cleared) or already flying home.
    if (this.target && (this.target.magnet || !pickups.includes(this.target))) this.target = null;
    if (!this.target) this.target = this.pick(home, pickups);

    let tx: number, ty: number, tz: number;
    if (this.target) {
      const o = this.target.mesh.position;
      tx = o.x; ty = o.y + 0.3; tz = o.z;
    } else {
      // Circle above the hero's shoulder while there is nothing to fetch.
      const a = this.time * 1.6;
      tx = home.x + Math.cos(a) * 1.3; ty = homeY + PERCH_H + Math.sin(this.time * 2.3) * 0.15; tz = home.z + Math.sin(a) * 1.3;
    }
    const dx = tx - pos.x, dy = ty - pos.y, dz = tz - pos.z;
    const d = Math.hypot(dx, dy, dz);
    // Chasing: full speed. Perching: ease in so it doesn't jitter around the circle.
    const step = Math.min(d, (this.target ? this.speed : Math.max(3, d * 4)) * dt);
    if (d > 1e-4) {
      pos.x += (dx / d) * step; pos.y += (dy / d) * step; pos.z += (dz / d) * step;
      const yaw = Math.atan2(dx, dz);
      // Shortest turn toward the flight direction.
      const cur = this.mesh.rotation.y;
      const diff = Math.atan2(Math.sin(yaw - cur), Math.cos(yaw - cur));
      this.mesh.rotation.y = cur + diff * Math.min(1, dt * 10);
    }

    if (this.target && Math.hypot(tx - pos.x, tz - pos.z) < GRAB) {
      // Hand it to the normal pickup pull: it flies home to the hero from here.
      this.target.magnet = true;
      this.target.t = 0;
      this.target = null;
    }

    // Flap: fast while chasing, lazy glide while circling.
    const flap = Math.sin(this.time * (this.target ? 22 : 9)) * (this.target ? 0.7 : 0.35);
    this.wingL.rotation.z = flap;
    this.wingR.rotation.z = -flap;
  }

  /** Nearest orb in reach of the hero that is still lying on the ground. Heal orbs are left alone: they'd be wasted at full HP. */
  private pick(home: THREE.Vector3, pickups: readonly FalconPrey[]): FalconPrey | null {
    let best: FalconPrey | null = null, bestD = Infinity;
    const pos = this.mesh.position;
    for (const pk of pickups) {
      if (pk.magnet || pk.kind === 'heal') continue;
      const o = pk.mesh.position;
      if (Math.hypot(o.x - home.x, o.z - home.z) > this.reach) continue;
      const d = Math.hypot(o.x - pos.x, o.z - pos.z);
      if (d < bestD) { bestD = d; best = pk; }
    }
    return best;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.traverse((o) => {
      if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
    });
  }
}
