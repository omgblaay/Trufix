// FROZEN HISTORICAL SNAPSHOT — reconstructed from Claude Code session logs (see versions/data.ts).
// Do not edit to match the game; it documents how this module looked at that version.
import * as THREE from 'three';

/**
 * The hero's body: a smooth, faceless figure (big round head, capsule limbs)
 * with two-bone arms that reach for whatever the weapon pose asks them to hold.
 * The same rig is built twice, once for the visible model and once for the
 * see-through-walls silhouette, and both get the same Pose each frame.
 */

/** Upper arm and forearm length. */
const ARM_SEG = 0.21;
const LIMB_R = 0.045;
/** Hip to knee, and knee to ankle. */
const THIGH = 0.22;
const SHIN = 0.23;
const HIP_Y = 0.5;
/** Shoulder position in the torso group's frame (torso group sits at the hips). */
const SHOULDER = { x: 0.17, y: 0.32 };

const UP = new THREE.Vector3(0, 1, 0);
const tDir = new THREE.Vector3();
const tPole = new THREE.Vector3();
const tElbow = new THREE.Vector3();
const tHand = new THREE.Vector3();
const tShoulder = new THREE.Vector3();
const tBone = new THREE.Vector3();

const geo = {
  limb: new THREE.CapsuleGeometry(LIMB_R, ARM_SEG, 4, 10),
  thigh: new THREE.CapsuleGeometry(0.064, THIGH - 0.06, 4, 10),
  shin: new THREE.CapsuleGeometry(0.052, SHIN - 0.08, 4, 10),
  hand: new THREE.SphereGeometry(0.056, 12, 8),
  foot: new THREE.SphereGeometry(0.07, 12, 8),
  pelvis: new THREE.SphereGeometry(0.115, 16, 10),
  torso: new THREE.CapsuleGeometry(0.14, 0.15, 6, 14),
  head: new THREE.SphereGeometry(0.2, 24, 16),
};

export interface Pose {
  /** Torso turn (rad) toward where the weapon is going. */
  twist: number;
  /** Torso hunch forward (rad). */
  hunch: number;
  /** Torso side roll (rad), shifting weight onto the stance leg each step. */
  sway: number;
  /** Head nod (rad, + = chin down), bobbing with each footfall. */
  nod: number;
  /** Leg swing for walking (rad, + = left leg forward). */
  stride: number;
  /** Leg spread sideways (rad). */
  spread: number;
  /** Knee bend per leg (rad, + = shin folds back); index 0 is the −x leg. */
  knees: [number, number];
  /** Per-leg thigh pitch from gait_v04 (rad, + = back). Restored: the 15:16 edit that added it is lost from the logs. */
  hip?: [number, number];
  /** Hips' turn under the torso (rad). Restored: used by apply() but its declaration is lost from the logs. */
  legYaw?: number;
  /** How much of the torso twist the head turns back to keep facing ahead (default 0.5). */
  look?: number;
  /** Hand targets in the root's frame; index 0 reaches from the −x shoulder, 1 from +x. */
  hands: [THREE.Vector3, THREE.Vector3];
}

interface Leg {
  hip: THREE.Group;
  knee: THREE.Group;
  ankle: THREE.Group;
}

interface Arm {
  upper: THREE.Mesh;
  fore: THREE.Mesh;
  hand: THREE.Mesh;
  side: number;
}

export class HeroRig {
  readonly torso = new THREE.Group();
  readonly head = new THREE.Group();
  /** Pelvis and legs; turns on its own (legYaw) under the aim-facing torso. */
  readonly hips = new THREE.Group();
  private readonly legs: Leg[] = [];
  private readonly arms: Arm[] = [];
  /** Glowing parts of the crown, animated by `pulse`. */
  private led?: THREE.MeshBasicMaterial;
  private antennaTip?: THREE.Mesh;

  constructor(readonly root: THREE.Group, skin: THREE.Material, opts: { crown: boolean; shadows: boolean; renderOrder?: number }) {
    const part = (g: THREE.BufferGeometry, parent: THREE.Object3D, x = 0, y = 0, z = 0, mat = skin) => {
      const m = new THREE.Mesh(g, mat);
      m.position.set(x, y, z);
      m.castShadow = opts.shadows;
      if (opts.renderOrder) m.renderOrder = opts.renderOrder;
      parent.add(m);
      return m;
    };

    // Legs are hip → knee → ankle pivots; the foot is a flattened sphere pointing forward.
    // The capsules overlap at the knee so the joint stays rounded when it bends.
    root.add(this.hips);
    for (const side of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.08, HIP_Y, 0);
      part(geo.thigh, hip, 0, -THIGH / 2, 0);
      const knee = new THREE.Group();
      knee.position.set(0, -THIGH, 0);
      hip.add(knee);
      part(geo.shin, knee, 0, -SHIN / 2 + 0.01, 0);
      const ankle = new THREE.Group();
      ankle.position.set(0, -SHIN, 0);
      knee.add(ankle);
      part(geo.foot, ankle, 0, -0.01, 0.04).scale.set(0.95, 0.55, 1.6);
      this.hips.add(hip);
      this.legs.push({ hip, knee, ankle });
    }
    part(geo.pelvis, this.hips, 0, HIP_Y + 0.03, 0).scale.set(1.2, 0.8, 0.9);

    // Torso pivots at the hips so twist and hunch bend the whole upper body.
    this.torso.position.set(0, HIP_Y, 0);
    this.torso.rotation.order = 'YXZ';
    root.add(this.torso);
    part(geo.torso, this.torso, 0, 0.2, 0).scale.set(1.12, 1, 0.8);
    part(geo.pelvis, this.torso, 0, 0.27, 0).scale.set(1.75, 0.75, 1.05); // shoulder yoke
    this.head.position.set(0, 0.57, 0.02);
    this.torso.add(this.head);
    part(geo.head, this.head);

    for (const side of [-1, 1]) {
      this.arms.push({ upper: part(geo.limb, root), fore: part(geo.limb, root), hand: part(geo.hand, root), side });
    }

    if (opts.crown) this.buildCrown(opts.shadows);
  }

  /**
   * A medieval crown with modern parts: gold band and points with old-world
   * gems, plus an LED strip, a hexagonal screen as the centre jewel and a
   * little antenna with a blinking tip. Worn slightly askew.
   */
  private buildCrown(shadows: boolean): void {
    const crown = new THREE.Group();
    crown.position.set(0, 0.145, 0);
    crown.scale.setScalar(0.87);
    crown.rotation.set(-0.08, 0, 0.14);
    this.head.add(crown);
    const gold = new THREE.MeshLambertMaterial({ color: 0xe8b830, emissive: 0x3a2400, side: THREE.DoubleSide });
    const ruby = new THREE.MeshLambertMaterial({ color: 0xd0213a, emissive: 0x300008 });
    const steel = new THREE.MeshLambertMaterial({ color: 0x40444f });
    this.led = new THREE.MeshBasicMaterial({ color: 0x5ff2ff });
    const add = (g: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(g, mat);
      m.position.set(x, y, z);
      m.castShadow = shadows;
      crown.add(m);
      return m;
    };

    add(new THREE.CylinderGeometry(0.155, 0.145, 0.075, 20, 1, true), gold, 0, 0, 0);
    // The modern bit: an LED strip around the band and a dark steel lower rim.
    add(new THREE.TorusGeometry(0.157, 0.009, 4, 28), this.led, 0, 0.004, 0).rotation.x = Math.PI / 2;
    add(new THREE.TorusGeometry(0.147, 0.012, 4, 28), steel, 0, -0.036, 0).rotation.x = Math.PI / 2;

    // Five gold points; the front one is replaced by the screen jewel.
    const point = new THREE.ConeGeometry(0.034, 0.11, 4);
    const ball = new THREE.SphereGeometry(0.018, 8, 6);
    for (let i = 1; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const x = Math.sin(a) * 0.15, z = Math.cos(a) * 0.15;
      add(point, gold, x, 0.09, z);
      add(ball, i % 2 ? ruby : gold, x, 0.15, z);
    }
    // Centre jewel: a hexagonal screen instead of a gem.
    const screen = add(new THREE.CylinderGeometry(0.042, 0.042, 0.012, 6), this.led, 0, 0.02, 0.158);
    screen.rotation.x = Math.PI / 2;
    add(new THREE.CylinderGeometry(0.052, 0.052, 0.008, 6), steel, 0, 0.02, 0.152).rotation.x = Math.PI / 2;
    add(new THREE.ConeGeometry(0.045, 0.16, 4), gold, 0, 0.11, 0.15);

    // Side antenna with a blinking tip.
    add(new THREE.CylinderGeometry(0.007, 0.007, 0.17, 5), steel, 0.13, 0.11, -0.06).rotation.z = -0.25;
    this.antennaTip = add(new THREE.SphereGeometry(0.02, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff4040 }), 0.155, 0.2, -0.06);
  }

  /** Animate the crown's lights. */
  pulse(t: number): void {
    if (this.led) this.led.color.setHSL(0.52, 1, 0.55 + Math.sin(t * 4) * 0.15);
    if (this.antennaTip) this.antennaTip.visible = Math.sin(t * 6) > -0.2;
  }

  apply(p: Pose): void {
    this.hips.rotation.y = p.legYaw ?? 0;
    this.torso.rotation.set(p.hunch, p.twist, p.sway);
    this.head.rotation.set(-p.hunch * 0.6 + p.nod, -p.twist * (p.look ?? 0.5), -p.sway * 0.6); // keep looking ahead
    for (let i = 0; i < 2; i++) {
      const leg = this.legs[i];
      const swing = (i === 0 ? p.stride : -p.stride) + (p.hip?.[i] ?? 0);
      leg.hip.rotation.set(swing, 0, i === 0 ? -p.spread : p.spread);
      leg.knee.rotation.x = p.knees[i];
      // Mostly cancel thigh + shin pitch so the sole stays near flat on the ground.
      leg.ankle.rotation.x = -(swing + p.knees[i]) * 0.8;
    }

    this.torso.updateMatrix();
    for (let i = 0; i < 2; i++) {
      const arm = this.arms[i];
      tShoulder.set(arm.side * SHOULDER.x, SHOULDER.y, 0).applyMatrix4(this.torso.matrix);
      this.solveArm(arm, tShoulder, p.hands[i]);
    }
  }

  /**
   * Two-bone IK: put the hand on `target` (or as close as the arm reaches),
   * with the elbow bending outward, down and back, like a real arm.
   */
  private solveArm(arm: Arm, s: THREE.Vector3, target: THREE.Vector3): void {
    tDir.subVectors(target, s);
    const len = Math.min(Math.max(tDir.length(), 0.06), ARM_SEG * 2 * 0.999);
    tDir.normalize();
    const h = Math.sqrt(ARM_SEG * ARM_SEG - (len / 2) * (len / 2));
    tPole.set(arm.side, -0.7, -0.6);
    tPole.addScaledVector(tDir, -tPole.dot(tDir)).normalize();
    tElbow.copy(s).addScaledVector(tDir, len / 2).addScaledVector(tPole, h);
    tHand.copy(s).addScaledVector(tDir, len);
    bone(arm.upper, s, tElbow);
    bone(arm.fore, tElbow, tHand);
    arm.hand.position.copy(tHand);
  }
}

function bone(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3): void {
  m.position.addVectors(a, b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, tBone.subVectors(b, a).normalize());
}

/** Hip-to-sole height for a leg at (hip, knee); gait_v04 imports it. Same formula as today's hero.ts, v0.4 limb lengths. */
export function legDrop(hip: number, knee: number): number {
  return THIGH * Math.cos(hip) + SHIN * Math.cos(hip + knee) + 0.04;
}
