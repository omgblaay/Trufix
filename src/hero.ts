import * as THREE from 'three';
import { buildBodyGeometry, BONE, BONE_COUNT, type RestJoints } from './heroBody';
import { buildCrown } from './heroCrown';

/**
 * The hero's body: a smooth, faceless, athletic figure (broad chest, long limbs)
 * with two-bone arms that reach for whatever the weapon pose asks them to hold.
 * The skin is one continuous skinned mesh (heroBody.ts), so joints bend as soft
 * fillets instead of capsules crossing each other. The same rig is built twice,
 * once for the visible model and once for the see-through-walls silhouette, and
 * both get the same Pose each frame.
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
/** At full `chest`, the shoulders sit this much further back (−z) and up. */
const CHEST = { back: 0.035, up: 0.012 };

const tDir = new THREE.Vector3();
const tPole = new THREE.Vector3();
const tElbow = new THREE.Vector3();
const tHand = new THREE.Vector3();
const tShoulder = new THREE.Vector3();
const tBone = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0);

/**
 * The pose the skin is modelled in: legs a little apart and arms out in an A, so no two limbs
 * are near enough to fuse when the surface is built or to share skin weights.
 */
function restPose(): Pose {
  return {
    twist: 0, hunch: 0, sway: 0, nod: 0, stride: 0, spread: 0.2, knees: [0.1, 0.1],
    hands: [new THREE.Vector3(-0.4, HIP_Y - 0.06, 0.02), new THREE.Vector3(0.4, HIP_Y - 0.06, 0.02)],
  };
}

/** Shared by every rig: built from the first rig's rest pose, which is the same for all. */
let bodyGeo: THREE.BufferGeometry | null = null;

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
   * Proud chest (0..1): shoulders pulled back and the head held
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
  upper: THREE.Bone;
  fore: THREE.Bone;
  hand: THREE.Bone;
  side: number;
}

export class HeroRig {
  readonly torso = new THREE.Group();
  readonly head = new THREE.Group();
  /** Pelvis and legs; turns on its own (legYaw) under the aim-facing torso. */
  readonly hips = new THREE.Group();
  private readonly legs: Leg[] = [];
  private readonly arms: Arm[] = [];
  private pulseCrown?: (t: number) => void;

  constructor(readonly root: THREE.Group, skin: THREE.Material, opts: { crown: boolean; shadows: boolean; renderOrder?: number }) {
    const bones: THREE.Bone[] = new Array(BONE_COUNT);
    const boneIn = (slot: number, parent: THREE.Object3D) => {
      const b = new THREE.Bone();
      parent.add(b);
      bones[slot] = b;
      return b;
    };

    // Legs are hip → knee → ankle pivots, each carrying the bone its stretch of skin follows.
    root.add(this.hips);
    boneIn(BONE.pelvis, this.hips).position.set(0, HIP_Y, 0);
    for (const [s, side] of [-1, 1].entries()) {
      const hip = new THREE.Group();
      hip.position.set(side * HIP_X, HIP_Y, 0);
      const knee = new THREE.Group();
      knee.position.set(0, -THIGH, 0);
      hip.add(knee);
      const ankle = new THREE.Group();
      ankle.position.set(0, -SHIN, 0);
      knee.add(ankle);
      boneIn(BONE.thigh[s], hip);
      boneIn(BONE.shin[s], knee);
      boneIn(BONE.foot[s], ankle);
      this.hips.add(hip);
      this.legs.push({ hip, knee, ankle });
    }

    // Torso pivots at the hips so twist and hunch bend the whole upper body.
    this.torso.position.set(0, HIP_Y, 0);
    this.torso.rotation.order = 'YXZ';
    root.add(this.torso);
    boneIn(BONE.spine, this.torso);
    this.head.position.set(0, 0.6, 0.03);
    this.torso.add(this.head);
    boneIn(BONE.head, this.head);

    // Arms are solved in the root's frame each frame, so their bones hang off the root.
    for (const [s, side] of [-1, 1].entries()) {
      this.arms.push({ upper: boneIn(BONE.upperArm[s], root), fore: boneIn(BONE.foreArm[s], root), hand: boneIn(BONE.hand[s], root), side });
    }

    // Bind the skin in the rest pose.
    this.apply(restPose());
    root.updateMatrixWorld(true);
    bodyGeo ??= buildBodyGeometry(this.restJoints());
    const body = new THREE.SkinnedMesh(bodyGeo, skin);
    body.castShadow = opts.shadows;
    body.frustumCulled = false; // the bind-pose bounds don't follow flips and lunges
    if (opts.renderOrder) body.renderOrder = opts.renderOrder;
    root.add(body);
    body.updateMatrixWorld(true);
    body.bind(new THREE.Skeleton(bones));

    if (opts.crown) {
      const crown = buildCrown(opts.shadows);
      this.head.add(crown.group);
      this.pulseCrown = crown.pulse;
    }
  }

  /** Joint positions of the current (rest) pose in the root's frame, for building the skin. */
  private restJoints(): RestJoints {
    const inv = this.root.matrixWorld.clone().invert();
    const at = (o: THREE.Object3D) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).applyMatrix4(inv);
    return {
      hipY: HIP_Y,
      hip: this.legs.map((l) => at(l.hip)),
      knee: this.legs.map((l) => at(l.knee)),
      ankle: this.legs.map((l) => at(l.ankle)),
      ankleInv: this.legs.map((l) => inv.clone().multiply(l.ankle.matrixWorld).invert()),
      shoulder: this.arms.map((a) => a.upper.position.clone()),
      elbow: this.arms.map((a) => a.fore.position.clone()),
      hand: this.arms.map((a) => a.hand.position.clone()),
    };
  }

  /** Animate the crown's lights. */
  pulse(t: number): void {
    this.pulseCrown?.(t);
  }

  apply(p: Pose): void {
    this.hips.rotation.y = p.legYaw ?? 0;
    this.torso.rotation.set(p.hunch, p.twist, p.sway);
    const c = p.chest ?? 0;
    // Keep looking ahead; a proud chest holds the head fully level instead of letting it droop with the hunch.
    this.head.rotation.set(-p.hunch * (0.6 + 0.4 * c) + p.nod, -p.twist * (p.look ?? 0.5), -p.sway * 0.6);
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
    arm.hand.quaternion.copy(arm.fore.quaternion);
  }
}

/** Put a bone on joint a, its −y axis pointing at joint b. */
function bone(m: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3): void {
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
