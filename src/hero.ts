import * as THREE from 'three';

/**
 * The hero's body: a smooth, faceless, athletic figure (V-shaped chest, long limbs)
 * with two-bone arms that reach for whatever the weapon pose asks them to hold.
 * The same rig is built twice, once for the visible model and once for the
 * see-through-walls silhouette, and both get the same Pose each frame.
 */

/** Upper arm and forearm length. */
const ARM_SEG = 0.235;
/**
 * Hip to knee, and knee to ankle. With the big head, legs need to be about half the hero's
 * height to read as athletic rather than stubby: 0.66 of leg under a ~0.75 torso and head.
 */
export const THIGH = 0.33;
export const SHIN = 0.33;
/** Hip pivot height: a standing leg (knee bent 0.1) plus the 0.04 from ankle to sole. */
export const HIP_Y = 0.7;
/**
 * How far the hips (and so everything above them) sit above the original 0.5 rig.
 * Weapon poses and free-hand targets are authored for that rig and add this on top.
 */
export const UPPER_LIFT = HIP_Y - 0.5;
/** Hip joints sit this far either side of the centreline. */
const HIP_X = 0.085;
/** Shoulder position in the torso group's frame (torso group sits at the hips). */
const SHOULDER = { x: 0.185, y: 0.32 };
/**
 * At full `chest`, the shoulders sit this much further back (−z) and up, and the chest yoke rises
 * toward the collarbones (yokeUp; left mid-chest, it reads as a bust once the torso is upright),
 * slides forward (yokeZ) and tilts its front up (yokeTilt, rad).
 */
const CHEST = { back: 0.035, up: 0.012, yokeUp: 0.03, yokeZ: 0.01, yokeTilt: 0.06 };
/** Rest height of the chest yoke in the torso group's frame. */
const YOKE_Y = 0.28;

const tDir = new THREE.Vector3();
const tPole = new THREE.Vector3();
const tElbow = new THREE.Vector3();
const tHand = new THREE.Vector3();
const tShoulder = new THREE.Vector3();
const tBone = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0);

/**
 * A tapered capsule hanging down from its origin: a ball of radius r1 at the top joint,
 * one of r2 at y = −len, and a cone tangent to both. Every segment's end balls sit exactly
 * on its joints and match the next segment's, so a bent knee or elbow stays one smooth
 * rounded joint instead of two capsules pulling apart.
 */
function limb(r1: number, r2: number, len: number): THREE.LatheGeometry {
  const phi = Math.asin((r1 - r2) / len); // where the cone touches both balls
  const pts: THREE.Vector2[] = [];
  const N = 6;
  for (let i = 0; i <= N; i++) {
    const a = -Math.PI / 2 + (phi + Math.PI / 2) * (i / N);
    pts.push(new THREE.Vector2(Math.max(1e-4, r2 * Math.cos(a)), -len + r2 * Math.sin(a)));
  }
  for (let i = 0; i <= N; i++) {
    const a = phi + (Math.PI / 2 - phi) * (i / N);
    pts.push(new THREE.Vector2(Math.max(1e-4, r1 * Math.cos(a)), r1 * Math.sin(a)));
  }
  return new THREE.LatheGeometry(pts, 14);
}

/** Radii at the hip, knee, ankle, shoulder, elbow and wrist. */
const R = { hip: 0.074, knee: 0.054, ankle: 0.04, shoulder: 0.052, elbow: 0.042, wrist: 0.034 };

const geo = {
  upperArm: limb(R.shoulder, R.elbow, ARM_SEG),
  foreArm: limb(R.elbow, R.wrist, ARM_SEG),
  thigh: limb(R.hip, R.knee, THIGH),
  shin: limb(R.knee, R.ankle, SHIN),
  hand: new THREE.SphereGeometry(0.048, 12, 8),
  /** A rounded shoe lying along +z: heel just behind the ankle ball, toe well ahead of it. */
  foot: new THREE.CapsuleGeometry(0.042, 0.1, 4, 10).rotateX(Math.PI / 2),
  pelvis: new THREE.SphereGeometry(0.115, 16, 10),
  torso: new THREE.CapsuleGeometry(0.14, 0.15, 6, 14),
  head: new THREE.SphereGeometry(0.15, 24, 16),
  neck: new THREE.CapsuleGeometry(0.05, 0.08, 4, 10),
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
  /** Leg swing for walking (rad, + = −x leg swings back); hip 0 gets +stride, hip 1 −stride. */
  stride: number;
  /** Yaw of the hips and legs relative to the root (rad), so they can face the run direction while the root faces the aim. */
  legYaw?: number;
  /** Pitch added to both hips (rad, − = forward), to cancel a lean of the whole root. */
  legPitch?: number;
  /** Per-leg hip pitch added on top of stride (rad, + = back), for gaits that aren't mirror images. */
  hip?: [number, number];
  /** Leg spread sideways (rad). */
  spread: number;
  /** Knee bend per leg (rad, + = shin folds back); index 0 is the −x leg. */
  knees: [number, number];
  /**
   * Proud chest (0..1): shoulders pulled back, chest yoke tilted up and out, and the head held
   * fully level against the hunch instead of drooping with it. 0 = the plain rig.
   */
  chest?: number;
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
  private yoke!: THREE.Mesh;

  constructor(readonly root: THREE.Group, skin: THREE.Material, opts: { crown: boolean; shadows: boolean; renderOrder?: number }) {
    const part = (g: THREE.BufferGeometry, parent: THREE.Object3D, x = 0, y = 0, z = 0, mat = skin) => {
      const m = new THREE.Mesh(g, mat);
      m.position.set(x, y, z);
      m.castShadow = opts.shadows;
      if (opts.renderOrder) m.renderOrder = opts.renderOrder;
      parent.add(m);
      return m;
    };

    // Legs are hip → knee → ankle pivots. Each segment's end balls sit on the pivots, so the
    // thigh and shin share one ball at the knee however far it bends, and the hip ball turns
    // in place inside the pelvis.
    root.add(this.hips);
    for (const side of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(side * HIP_X, HIP_Y, 0);
      part(geo.thigh, hip);
      const knee = new THREE.Group();
      knee.position.set(0, -THIGH, 0);
      hip.add(knee);
      part(geo.shin, knee);
      const ankle = new THREE.Group();
      ankle.position.set(0, -SHIN, 0);
      knee.add(ankle);
      part(geo.foot, ankle, 0, -0.006, 0.045).scale.set(1, 0.8, 1); // sole 0.04 under the ankle
      this.hips.add(hip);
      this.legs.push({ hip, knee, ankle });
    }
    // Wide enough to cap both hip balls, and deep enough that the waist runs into it when the torso hunches.
    part(geo.pelvis, this.hips, 0, HIP_Y + 0.025, 0).scale.set(1.38, 0.88, 0.98);

    // Torso pivots at the hips so twist and hunch bend the whole upper body.
    this.torso.position.set(0, HIP_Y, 0);
    this.torso.rotation.order = 'YXZ';
    root.add(this.torso);
    part(geo.torso, this.torso, 0, 0.2, 0).scale.set(1.2, 1, 0.8);
    this.yoke = part(geo.pelvis, this.torso, 0, YOKE_Y, 0); // shoulder yoke: a broad, V-shaped chest
    this.yoke.scale.set(1.95, 0.7, 1.0);
    part(geo.neck, this.torso, 0, 0.44, 0.01);
    this.head.position.set(0, 0.6, 0.03);
    this.torso.add(this.head);
    part(geo.head, this.head);

    for (const side of [-1, 1]) {
      this.arms.push({ upper: part(geo.upperArm, root), fore: part(geo.foreArm, root), hand: part(geo.hand, root), side });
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
    crown.position.set(0, 0.105, 0);
    crown.scale.setScalar(0.66);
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
    const c = p.chest ?? 0;
    // Keep looking ahead; a proud chest holds the head fully level instead of letting it droop with the hunch.
    this.head.rotation.set(-p.hunch * (0.6 + 0.4 * c) + p.nod, -p.twist * (p.look ?? 0.5), -p.sway * 0.6);
    // − x tilts the yoke's front edge up: chest out, upper back in.
    this.yoke.position.set(0, YOKE_Y + CHEST.yokeUp * c, CHEST.yokeZ * c);
    this.yoke.rotation.x = -CHEST.yokeTilt * c;
    for (let i = 0; i < 2; i++) {
      const leg = this.legs[i];
      const swing = (i === 0 ? p.stride : -p.stride) + (p.legPitch ?? 0) + (p.hip?.[i] ?? 0);
      leg.hip.rotation.set(swing, 0, i === 0 ? -p.spread : p.spread);
      leg.knee.rotation.x = p.knees[i];
      // Near the ground, cancel thigh + shin pitch so the sole lands flat; once the shin folds
      // up behind (a sprint's heel kick) stop cancelling, so the toe points back along it.
      const shin = swing + p.knees[i];
      leg.ankle.rotation.x = -Math.max(-0.75, Math.min(0.75, shin));
    }

    this.torso.updateMatrix();
    for (let i = 0; i < 2; i++) {
      const arm = this.arms[i];
      shoulderLocal(p, arm.side, tShoulder).applyMatrix4(this.torso.matrix);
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

/** Hang a limb() segment from joint a so it points at joint b. */
function bone(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3): void {
  m.position.copy(a);
  m.quaternion.setFromUnitVectors(DOWN, tBone.subVectors(b, a).normalize());
}

/** How far below the hip the sole ends up for a hip pitch and knee bend (rad), in the leg's own plane. */
const tEuler = new THREE.Euler(0, 0, 0, 'YXZ');
/**
 * Where the shoulder on `side` (−1 or +1) sits for pose `p`, in the rig root's frame:
 * the same point solveArm reaches from, so a hand placed relative to it gets a known arm bend.
 */
export function shoulderAt(p: Pose, side: number, out: THREE.Vector3): THREE.Vector3 {
  tEuler.set(p.hunch, p.twist, p.sway);
  shoulderLocal(p, side, out).applyEuler(tEuler);
  out.y += HIP_Y; // the torso group sits at the hips
  return out;
}

/** Shoulder in the torso group's own frame: pulled back and up by the pose's chest. */
function shoulderLocal(p: Pose, side: number, out: THREE.Vector3): THREE.Vector3 {
  const c = p.chest ?? 0;
  return out.set(side * SHOULDER.x, SHOULDER.y + CHEST.up * c, -CHEST.back * c);
}

export function legDrop(hip: number, knee: number): number {
  return THIGH * Math.cos(hip) + SHIN * Math.cos(hip + knee) + 0.04;
}
