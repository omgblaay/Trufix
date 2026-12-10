import * as THREE from 'three';
import { STEP_H, type World } from './world';
import type { Player } from './player';

/** How far ahead (from the hero's edge) a climbable wall starts showing the hint. */
const RANGE = 3.5;
const CHEVRONS = 3;
/** Seconds for one chevron to travel from the bottom of the stack to the top. */
const RISE_PERIOD = 0.9;
/** World-space height the chevrons scroll through. */
const RISE_H = 0.55;

const PROBES: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/**
 * How visible the hint is right now.
 * closeness: 0 at the edge of RANGE, 1 touching the wall. t: seconds since the hint appeared.
 * Returns an opacity multiplier in [0, 1].
 */
function hintAlpha(closeness: number, t: number): number {
  // TODO(human): fade in with closeness and blink faster as the hero gets nearer.
  void t;
  return closeness;
}

/**
 * A stack of upward chevrons that scrolls up and blinks on the face of the nearest
 * climbable wall while the hero walks toward it, so players learn walls can be scaled.
 * Billboards to the camera (the camera is orthographic and fixed, so "up" on screen is world up).
 */
export class ClimbHint {
  readonly group = new THREE.Group();
  private readonly chevrons: THREE.Mesh[] = [];
  private readonly mats: THREE.MeshBasicMaterial[] = [];
  private readonly target = new THREE.Vector3();
  /** Eased 0..1 presence, so the hint never pops in or out. */
  private shown = 0;
  private closeness = 0;
  private t = 0;

  constructor(color = 0xffffff) {
    // One chevron: a "^" made of two slanted bars, built flat in the XY plane.
    const shape = new THREE.Shape();
    const w = 0.22, h = 0.13, th = 0.06;
    shape.moveTo(-w, -h);
    shape.lineTo(0, h);
    shape.lineTo(w, -h);
    shape.lineTo(w - th * 1.4, -h);
    shape.lineTo(0, h - th * 2.2);
    shape.lineTo(-w + th * 1.4, -h);
    shape.closePath();
    const geo = new THREE.ShapeGeometry(shape);
    for (let i = 0; i < CHEVRONS; i++) {
      // depthTest off: the face may sit behind the wall from the camera's side, and the hint must still read.
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthTest: false, depthWrite: false });
      const m = new THREE.Mesh(geo, mat);
      m.renderOrder = 10;
      this.chevrons.push(m);
      this.mats.push(mat);
      this.group.add(m);
    }
    this.group.visible = false;
  }

  /**
   * Nearest climbable wall along the four axes (the only normals movePlayer produces).
   * Returns the gap from the hero's edge to the wall, or Infinity, and writes the face point to `target`.
   */
  private findWall(world: World, p: Player): number {
    const feet = p.y;
    let best = Infinity;
    for (const [dx, dz] of PROBES) {
      for (let d = 0.05; d <= RANGE; d += 0.08) {
        const top = world.bodyTop(p.pos.x + dx * d, p.pos.z + dz * d, p.radius);
        if (top === Infinity) break; // the island's edge: not a wall
        if (top > feet + STEP_H) {
          if (d < best) {
            best = d;
            // bodyTop sees the wall once the hero's edge (radius * 0.85) reaches it.
            const face = d + p.radius * 0.85;
            this.target.set(p.pos.x + dx * face, 0, p.pos.z + dz * face);
          }
          break;
        }
      }
    }
    return best;
  }

  update(dt: number, world: World, p: Player, camera: THREE.Camera): void {
    const gap = p.grounded && !p.climbing && !p.dashing && p.mesh.visible ? this.findWall(world, p) : Infinity;
    const want = gap === Infinity ? 0 : 1;
    if (want) {
      this.closeness = 1 - gap / RANGE;
      // Hold the hint a little in front of the face so it doesn't z-fight into the rock.
      this.group.position.set(this.target.x, p.y + 0.75, this.target.z);
    }
    this.shown += (want - this.shown) * Math.min(1, dt * (want ? 10 : 6));
    if (this.shown < 0.01) {
      this.shown = 0;
      this.t = 0;
      this.group.visible = false;
      return;
    }
    this.t += dt;
    this.group.visible = true;
    this.group.quaternion.copy(camera.quaternion);

    const a = hintAlpha(this.closeness, this.t) * this.shown;
    for (let i = 0; i < CHEVRONS; i++) {
      // Each chevron rides up the stack, fading in at the bottom and out at the top.
      const u = (this.t / RISE_PERIOD + i / CHEVRONS) % 1;
      this.chevrons[i].position.y = u * RISE_H;
      this.mats[i].opacity = a * Math.sin(u * Math.PI);
    }
  }

  hide(): void {
    this.shown = 0;
    this.group.visible = false;
  }

  dispose(): void {
    this.chevrons[0].geometry.dispose();
    for (const m of this.mats) m.dispose();
  }
}
