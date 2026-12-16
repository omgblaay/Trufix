import * as THREE from 'three';
import { WEAPONS, AUTO_DAMAGE_MULT, WEAPON_MAX_LEVEL, weaponLevelDamage, weaponLevelCooldown, styleOf, FREE_REROLLS, type WeaponDef, type WeaponId } from './config';
import { emptyFx, type TalentFx } from './talents';
import { HeroRig, UPPER_LIFT, HIP_Y, THIGH, SHIN, legDrop, shoulderAt, type Pose } from './hero';
import { sprintLeg, sprintHipOffset, gaitScale, CADENCE } from './gait';
import { SWING_TIME, hasSwing, moveCount, newSwingPose, nextCombo, swingImpact, swingPose, type SwingPose, type Xf } from './swings';
import { buildWeaponModel } from './weaponModels';
import { enableOutline } from './outline';
import { SLOTS, STYLE_STAT, emptyTotals, gearTotals, starterWeapon, type GearTotals, type Item, type Slot } from './loot';

/** Items the backpack holds besides what is worn (see stash.ts). */
export const BAG_SIZE = 48;

export interface Stats {
  maxHp: number;
  armor: number;
  moveSpeed: number;
  lifesteal: number;
  regen: number;
  critChance: number;
  critMult: number;
  pickupRadius: number;
  xpMult: number;
  dashCooldown: number;
  damageMult: number;
}

/** Starting stats for a run, before any level-up cards. Also drives the menu's stat panel. */
export function baseStats(fx: TalentFx = emptyFx()): Stats {
  return {
    maxHp: Math.round(80 * (1 + fx.maxHpPct)),
    armor: fx.armor,
    moveSpeed: 5.4 * (1 + fx.moveSpeedPct),
    lifesteal: 0.003 + fx.lifesteal, // 0.3% of damage dealt comes back as HP
    regen: fx.regen,
    critChance: 0.05 + fx.critChance,
    critMult: 2 + fx.critDmg,
    pickupRadius: 3.3 * (1 + fx.pickupPct),
    xpMult: 1 + fx.xpPct,
    dashCooldown: 1.1,
    damageMult: 1 + fx.damagePct,
  };
}

/**
 * The whole reward for a player level (cards come from chests): a small all-round bump.
 * Lv 1 → 20 (19 level-ups): +95 HP, +38% damage, ×1.21 move speed.
 */
export function applyLevelGrowth(stats: Stats, _newLevel: number): number {
  const hp = 5;
  stats.maxHp += hp;
  stats.damageMult += 0.02;
  stats.moveSpeed *= 1.01;
  return hp;
}

export interface WeaponMods {
  damageMult: number;
  /** Additive attack-speed bonus from cards (0.04 per Quick Hands). Cooldown = base / (1 + this). */
  attackSpeed: number;
  rangeMult: number;
  extraProjectiles: number;
  extraPierce: number;
  arcMult: number;
  knockbackMult: number;
  /** Explosion radius multiplier for the aimed weapon's projectiles. */
  explodeMult: number;
}

export interface Items {
  ember: number;
  storm: number;
  thorns: number;
  phoenix: number;
  bloodthirst: number;
  volatile: number;
  frostbite: number;
  bulwark: number;
  executioner: number;
  deadeye: number;
}

/** A weapon picked up during the run that fires on its own at the nearest foe. */
export interface AutoWeapon {
  def: WeaponDef;
  timer: number;
  alt: number;
  /** Floating model circling the hero (a child of Player.orbit, in world space). */
  model: THREE.Group;
  /** Yaw of the last shot; the model keeps pointing there for aimT seconds. */
  yaw: number;
  aimT: number;
  /** 1 right after a shot → 0: recoil back toward the hero. */
  kick: number;
}

/** Floating auto-weapons are drawn smaller than the held one so they read as companions. */
const ORBIT_SCALE = 0.7;
const vOrb = new THREE.Vector3();

/**
 * Offset from the hero's feet of auto-weapon `i` of `n`, at time `t` seconds.
 * Written into `out` (x/z horizontal, y up).
 */
export function orbitSlot(i: number, n: number, t: number, out: THREE.Vector3): THREE.Vector3 {
  // TODO(human)
  return out.set(0, 1.2, 0);
}

/** Length of the level-up animation on the hero, and how much of it plays before the card pick opens. */
export const LEVEL_FX_TIME = 1.3;
const LEVEL_CARD_DELAY = 0.6;
const LEVEL_RINGS = 3;

export function xpToLevel(level: number): number {
  // Mostly linear: early levels no longer come every few seconds, late ones don't stall.
  // Tuned for ≈ Lv 8 after stage 1, 12 after stage 2, 20 at the end of map 1 (no XP talents).
  return Math.round(30 + 20 * level + 0.8 * level * level);
}

/**
 * Where each hand holds each weapon, in the weapon pivot's frame. Index 0 is
 * the hand on the −x shoulder, 1 the +x shoulder; null = that hand is free.
 * Two-handers have both grips on the handle, so the −x arm reaches across the body.
 */
type Grip = [number, number, number] | null;

/**
 * Long guns are shouldered: this point of each model (pivot frame, roughly
 * the butt of the stock) is set into the shoulder pocket, the barrel runs
 * straight down the aim line, and both hands sit on the gun.
 */
const STOCK: Partial<Record<WeaponId, [number, number, number]>> = {
  shotgun: [0.28, 0, -0.18],
  crossbow: [0.28, 0, 0.02],
};
/** Right shoulder pocket in the hero's frame, a little in front of and below the joint, clear of the head. */
const POCKET = { x: 0.12, y: 0.74, z: 0.02 };
/** Trigger hand and support hand, relative to the stock point. Within arm reach for the bladed stance below. */
const shouldered = ([x, y, z]: [number, number, number]): [Grip, Grip] => [[x, y - 0.06, z + 0.33], [x, y - 0.08, z + 0.12]];

/**
 * Ranged stances. twist blades the torso (+ = left shoulder toward the target),
 * look is how much of that the head turns back to stay on the target.
 */
interface Stance { twist: number; hunch: number; crouch: number; spread: number; look: number }
const RIFLE: Stance = { twist: 0.6, hunch: 0.12, crouch: 0.22, spread: 0.2, look: 0.95 };
const STANCE: Partial<Record<WeaponId, Stance>> = {
  shotgun: RIFLE, crossbow: RIFLE,
  pistols: { twist: 0, hunch: 0.04, crouch: 0.16, spread: 0.22, look: 0.5 }, // square on, both arms straight out in front
  bow: { twist: 1.1, hunch: 0.04, crouch: 0.14, spread: 0.24, look: 0.95 }, // side-on archer
};

/** Bow, in the pivot frame (riser at the origin, held at full extension by the −x hand). */
const BOW_AT = { x: -0.05, y: 0.8, z: 0.57 };
const BOW_TIP = { y: 0.407, z: -0.209 };
/** Draw hand at full draw: string anchored at the cheek. */
const BOW_ANCHOR = new THREE.Vector3(0.08, 0.06, -0.41);
/** Where the hand flies after the release. */
const BOW_FOLLOW = new THREE.Vector3(0.05, 0.03, -0.07);
const BOW_REST = new THREE.Vector3(0, 0, BOW_TIP.z);

/**
 * Gangster pistols: both arms locked straight out in front at shoulder height, guns canted
 * sideways (tops turned inward). The shoulder sits at y 0.82 in this frame (HIP_Y + 0.32 −
 * UPPER_LIFT) and ~0.013 forward under the stance's hunch; the grip goes 0.02 below it and
 * 0.468 out: just inside solveArm's 0.4695 clamp, so the elbow is ~170° and the hand stays on the grip.
 */
const PISTOL_X = 0.19;
const PISTOL_CANT = 1.25;
const PISTOL_AT = { y: 0.8, z: 0.481 };

const GRIPS: Record<WeaponId, [Grip, Grip]> = {
  pistols: [[-PISTOL_X, 0, 0], [PISTOL_X, 0, 0]], // each gun's group origin is its grip
  sword: [null, [0.32, 0, 0.0]], // one-handed: the +x hand on the grip, the other arm free
  pole: [[0.28, 0, 0.4], [0.28, 0, -0.05]],
  knives: [[-0.32, 0, 0.1], [0.32, 0, 0.1]],
  bow: [[0, -0.01, 0], null], // draw hand is animated in updateVisual
  shotgun: shouldered(STOCK.shotgun!),
  axe: [[0.32, 0, 0.12], [0.32, 0, 0.0]], // hands together at the end of the haft, for the whirl
  hammer: [[0.3, 0, 0.25], [0.3, 0, 0.0]],
  crossbow: shouldered(STOCK.crossbow!),
  tesla: [null, [0.3, 0.0, 0.15]],
  fireball: [null, [0.32, 0, 0.02]],
};
/**
 * Where shots leave each ranged weapon, in the weapon pivot's frame (the glowing
 * tip of each model). Pistols are worked out per gun in muzzle(). The bow releases
 * from the nocked arrow.
 */
const MUZZLE: Partial<Record<WeaponId, [number, number, number]>> = {
  bow: [0, 0.06, 0.2], // drawn arrowhead: nock at BOW_ANCHOR (y 0.06, z −0.41) + 0.62 arrow
  shotgun: [0.28, 0.02, 0.81],
  crossbow: [0.28, 0.06, 0.7],
  fireball: [0.32, 0.02, 0.56],
};

/** Heavy weapons are dragged along the ground and swung up from it. Value = grip-to-tip length. */
const HEAVY: Partial<Record<WeaponId, number>> = { sword: 1.12, hammer: 1.27, axe: 1.0 };
/** How fast heavy swings play (swing progress per second); light weapons use 6. */
const HEAVY_RATE = 3.2;
/** Hip-to-sole drop of the standing leg (knee at the idle crouch), the zero for the sprint's hip height. */
const REST_DROP = legDrop(0, 0.1);
/**
 * The greatsword's combo: each sweep's yaw range (from → to), how far the blade rises mid-sweep
 * (lift, rad of pitch) and how far the hand rises with it (rise, m). It opens from the side it is
 * dragged on (right → left), comes back, then finishes with a high diagonal cut down across the front.
 */
interface SwordMove { from: number; to: number; lift: number; rise: number }
const SWORD_MOVES: SwordMove[] = [
  { from: 2.3, to: -1.3, lift: 0.6, rise: 0 },
  { from: -1.3, to: 2.3, lift: 0.6, rise: 0 },
  { from: 1.5, to: -0.5, lift: 1.5, rise: 0.22 },
];
/** Share of the swing the sweep takes. */
const SWORD_SPAN = 0.4;
/**
 * After the sweep the greatsword is too heavy to hold up: over SWORD_FALL more of the swing it
 * drops (accelerating, like it's falling) until the tip slams into the floor on the side it was
 * swung to, the hand sagging from SWORD_SWING_Y to SWORD_SLAM_Y under the weight.
 */
const SWORD_FALL = 0.14, SWORD_SLAM_Y = 0.5;
/**
 * The body taking the blade's weight when it slams down: knees buckle (crouch, rad), the chest
 * is yanked down after the blade (hunch) and toward its side (sway), head nods at the impact.
 * Knees and sway are eased poses, so the jolt is laid on after easing and removed the next frame.
 * Snaps in over IN seconds, then recovers with rate OUT (1/s).
 */
const SWORD_JOLT = { crouch: 0.45, hunch: 0.28, sway: 0.14, nod: 0.12, in: 0.05, out: 6 };
/** Grip offset along the pivot's x for the sword (see GRIPS). */
const SWORD_GRIP_X = 0.32;
/** Right shoulder (authored rig, before the torso twist; hunch carries it a little forward) and swing reach. */
const SWORD_SHOULDER = { x: 0.185, y: 0.82, z: 0.06 };
/** How far out from the shoulder the hand travels in a swing: just short of the 0.47 arm, so the arm is nearly straight. */
const SWORD_REACH = 0.4;
/** Hand height in a swing: a little below the shoulder, so the arm sweeps level rather than flapping up. */
const SWORD_SWING_Y = 0.64;
const swingArm: [number, number, number] = [0, 0, 0];
/**
 * How far the torso turns (radians, + = left shoulder back) when the greatsword's blade points
 * at `yaw` (0 = straight ahead, + = toward the hero's right, wrapped to (−π, π]). The sweep runs
 * from −1.3 to 2.3 and back. Both the drawn torso and swordArm's shoulder use this, so the hand's
 * arc stays centred on the shoulder the body actually puts there.
 */
function swingTwist(yaw: number): number {
  // TODO(human): how much of the blade's turn the body follows, and where it stops.
  return Math.max(-0.7, Math.min(0.7, yaw * 0.3));
}
/**
 * Weapon pivot (x, y, z) for a sword swing at blade yaw `yaw`. The swing turns about the right
 * shoulder, not the body's centre: the hand rides an arc SWORD_REACH out from the shoulder in the
 * blade's direction, so shoulder, straight arm and blade form one long lever. The shoulder is
 * turned by the same twist updateVisual gives the torso for this yaw.
 */
function swordArm(yaw: number): [number, number, number] {
  const tw = swingTwist(wrapAngle(yaw));
  const hx = SWORD_SHOULDER.x * Math.cos(tw) + SWORD_REACH * Math.sin(yaw);
  const hz = SWORD_SHOULDER.z - SWORD_SHOULDER.x * Math.sin(tw) + SWORD_REACH * Math.cos(yaw);
  // The grip sits SWORD_GRIP_X along the pivot's x, so back that off to place the pivot.
  swingArm[0] = hx - SWORD_GRIP_X * Math.cos(yaw);
  swingArm[1] = SWORD_SWING_Y;
  swingArm[2] = hz + SWORD_GRIP_X * Math.sin(yaw);
  return swingArm;
}
/**
 * Greatsword carry, barbarian style: one hand low by the right hip, arm hanging nearly
 * straight, blade dragged behind and out to the right with the tip scraping the floor.
 * hand is the grip in the authored rig; pitch tilts the blade down just enough to reach the floor.
 */
const SWORD_HAND = { x: 0.215, y: 0.385, z: -0.12 };
/**
 * While dragging, the grip hangs this far from the right shoulder (rig root frame): straight down
 * and a little back, 0.465 of the 0.47 arm, so the elbow stays all but locked under the weight.
 */
const SWORD_HANG = new THREE.Vector3(0.03, -0.423, -0.191);
/**
 * Barbarian brace while the greatsword drags at rest (faded in as the swing twist dies away):
 * upper body upright and proud (hunch cancels most of the heavy-weapon lean; chest pushes the
 * chest out, pulls the shoulders back and holds the head level), feet planted in a firm
 * half-crouch, left foot lunged ahead. hip folds the thighs forward so the shins stay under the knees.
 * chin is extra head pitch (− = up) on top of the rig's own hunch compensation.
 */
const SWORD_BRACE = { hunch: -0.13, twist: 0.38, sway: 0.04, spread: 0.08, crouch: 0.22, lunge: 0.34, chin: 0, chest: 1 };
/**
 * Step heave while walking with the dragged greatsword: on each push-off the chest drives
 * forward a little (hunch), and the sword arm swings back about the shoulder (tug, rad)
 * as if the blade's weight held the hand behind. Rises fast over RISE of the step, settles slowly.
 */
const SWORD_HEAVE = { hunch: 0.09, chin: 0.03, tug: 0.44, rise: 0.25 };
const vTugAxis = new THREE.Vector3(1, 0, 0);
const SWORD_REST = { yaw: Math.PI - 0.55, pitch: Math.asin((SWORD_HAND.y + UPPER_LIFT) / HEAVY.sword!), hand: SWORD_HAND };

const easeOut = (t: number) => 1 - (1 - t) ** 3;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const vGrip = new THREE.Vector3();
const vNock = new THREE.Vector3();
const vSeg = new THREE.Vector3();
const vTip = new THREE.Vector3();
const vClimb = new THREE.Vector3();
const vHang = new THREE.Vector3();
const vOff = new THREE.Vector3();
/** Greatsword off-hand counterweight in a swing: horizontal reach and drop from the left shoulder (0.40 of the 0.47 arm). */
const OFF_REACH = 0.36, OFF_DROP = -0.18;
/** How fast the off-hand moves into and out of its swing pose (1/s): ~0.1 s, not one frame. */
const OFF_FOLLOW = 30;
/** Interpolate between two angles the short way round. */
const lerpAngle = (a: number, b: number, t: number) => {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + d * t;
};
/** Wrap an angle into (−π, π]. */
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Share of a climbing limb's cycle spent snapping up to the next hold; the rest is the pull. */
const CLIMB_REACH = 0.28;
/**
 * Height of a climbing limb over its cycle (`u` in turns): a quick eased reach from the
 * bottom of the pull (0) up to the next hold (1), then a steady pull back down as the body
 * rises past it, matching the constant climb speed.
 */
function climbLift(u: number): number {
  u -= Math.floor(u);
  return u < CLIMB_REACH ? smooth(u / CLIMB_REACH) : 1 - (u - CLIMB_REACH) / (1 - CLIMB_REACH);
}

/** Stretch a unit-length (along z) box between a and b. */
function span(m: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3): void {
  vSeg.subVectors(b, a);
  m.position.addVectors(a, b).multiplyScalar(0.5);
  m.scale.z = Math.max(0.001, vSeg.length());
  m.quaternion.setFromUnitVectors(Z_AXIS, vSeg.normalize());
}

const geoCache = new Map<string, THREE.BoxGeometry>();
function box(w: number, h: number, d: number): THREE.BoxGeometry {
  const k = `${w},${h},${d}`;
  let g = geoCache.get(k);
  if (!g) geoCache.set(k, (g = new THREE.BoxGeometry(w, h, d)));
  return g;
}

/** Height above the feet the flip spins around (the hips). */
const FLIP_PIVOT = HIP_Y;
const vFlip = new THREE.Vector3();

/**
 * Shape of the flip over its airtime: maps t (0 at take-off → 1 at landing)
 * to the fraction of the full forward turn done so far (0 → 1).
 */
function flipCurve(t: number): number {
  // Eases in off the take-off, whips through the tuck, and eases out. The turn is done by
  // FLIP_OPEN of the airtime, so the body is upright and opened out before the feet land
  // instead of still rotating into the floor.
  const u = Math.min(1, Math.max(0, t / FLIP_OPEN));
  return u * u * u * (u * (6 * u - 15) + 10); // smootherstep: zero speed and acceleration at both ends
}
/** Share of the airtime the flip's turn takes; the rest is spent upright, reaching for the floor. */
const FLIP_OPEN = 0.82;
/** How fast the drawn body turns to the aim (1/s): a 180° flick is mostly done in ~0.12 s. */
const BODY_TURN = 22;
/** Fastest the drawn body turns (rad/s): 180° in ~0.18 s. */
const BODY_TURN_MAX = 18;

export class Player {
  readonly radius = 0.32;
  readonly pos = new THREE.Vector3();
  y = 0;
  /** Vertical speed; gravity pulls it down unless grounded or climbing. */
  vy = 0;
  grounded = true;
  /** Pressed against a wall taller than a step and scaling it. */
  climbing = false;
  /** Outward normal of the wall being climbed (unit, on x or z). */
  readonly wallNormal = new THREE.Vector3();
  /** Seconds into the current ledge flip, or −1 when not flipping. */
  private flipT = -1;
  /** How long the flip takes: the predicted airtime, shortened if we land early. */
  private flipDur = 1;
  /** World yaw the flip travels along; the body faces it for the whole spin. */
  private flipYaw = 0;
  readonly aim = new THREE.Vector3(0, 0, 1);
  /** Visible model. */
  readonly mesh = new THREE.Group();
  /** Ghost drawn only where the player is hidden behind terrain. */
  readonly silhouette = new THREE.Group();
  readonly weapon: WeaponDef;
  readonly stats: Stats;
  readonly mods: WeaponMods;
  readonly items: Items;
  readonly cardStacks = new Map<string, number>();
  /** Worn gear, one item per slot. */
  readonly gear: Record<Slot, Item | null> = { weapon: null, helm: null, chest: null, gloves: null, boots: null, amulet: null, ring: null };
  /** Carried, not worn. The game points this at the account backpack, so pickups persist. */
  bag: Item[] = [];
  /** What the worn gear currently adds to stats/mods/items, so a gear change can take it back out exactly. */
  private gearApplied: GearTotals = emptyTotals();
  readonly autoWeapons: AutoWeapon[] = [];
  /** World-space parent of the auto-weapon models; kept out of `mesh` so they don't spin, flip or squash with the hero. */
  readonly orbit = new THREE.Group();
  /** Level of every weapon held, 1..WEAPON_MAX_LEVEL. */
  readonly weaponLevels = new Map<WeaponId, number>();
  /** Spells chosen per weapon (see spells.ts); final for the run. */
  readonly spellPicks = new Map<WeaponId, { active?: string; passive?: string }>();
  /** Seconds until each weapon's active spell is ready again. */
  readonly spellCd = new Map<WeaponId, number>();
  hp: number;
  level = 1;
  xp = 0;
  attackTimer = 0;
  dashTimer = 0;
  /** Units per second while dashing; spells that ride the dash (leaps, blinks) raise it. */
  dashSpeed = 17;
  dashCd = 0;
  invuln = 0;
  hurtFlash = 0;
  /** Seconds left of the level-up glow (celebrateLevel), counting down from LEVEL_FX_TIME. */
  private levelT = 0;
  /** Golden column and rising rings of the level-up; a child of `orbit`, so it stays upright through flips. */
  private readonly levelFx = new THREE.Group();
  private readonly levelBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.5, 0.62, 2.8, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  );
  private readonly levelRings: THREE.Mesh[] = [];
  readonly dashDir = new THREE.Vector3();
  hitCount = 0;
  hitCountDeadeye = 0;
  alt = 0;
  phoenixUsed = false;
  /** Bulwark: seconds until the next hit is blocked again (≤ 0 = ready). */
  bulwarkCd = 0;
  /** Free rerolls left this run. */
  rerolls: number;
  /** Rerolls bought with coins this run; drives the next one's price. */
  boughtRerolls = 0;

  private readonly bodyMat = new THREE.MeshLambertMaterial({ color: 0xeed58c });
  private readonly weaponPivot = new THREE.Group();
  private rig!: HeroRig;
  private silRig!: HeroRig;
  private readonly pose: Pose = { twist: 0, hunch: 0, sway: 0, nod: 0, stride: 0, legPitch: 0, hip: [0, 0], spread: 0.12, knees: [0.1, 0.1], hands: [new THREE.Vector3(), new THREE.Vector3()] };
  private swingT = 0;
  /** Keyframed melee swings (swings.ts): this frame's pose, null when the weapon isn't posed by it. */
  private readonly sp = newSwingPose();
  private live: SwingPose | null = null;
  /** Where the weapon pivot was when the current swing started, so windups lift it from there. */
  private readonly swingFrom: Xf = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };
  /** Twin knives: one group per knife, origin on the grip, so each hand can cut on its own. */
  private knifeGroups?: [THREE.Group, THREE.Group];
  /** Bow only: 0 right after a release → 1 at full draw again. */
  private drawT = 1;
  private bowString?: [THREE.Mesh, THREE.Mesh];
  private nockedArrow?: THREE.Object3D;
  private walkT = 0;
  /** World yaw the hips and legs face; eased toward the run direction while the torso keeps the aim. */
  private legWorldYaw = 0;
  /** 1 = legs face the run direction, −1 = legs face away from it and backpedal. */
  private legDir = 1;
  /** 0 = standing, 1 = full run; eased so gait amplitudes fade in and out instead of popping. */
  private run = 0;
  /** Smoothed ground speed actually covered (u/s), measured from pos; drives cadence and stride. */
  private groundSpeed = 0;
  private readonly lastPos = new THREE.Vector3(NaN, 0, 0);
  private time = 0;
  /** Phase of the hand-over-hand climb cycle. */
  private climbT = 0;
  /** 0 = walking pose, 1 = full climbing pose; eased so the switch never pops. */
  private climbBlend = 0;
  /** Smoothed lean (pitch forward/back, roll sideways) in the player's local frame. */
  private leanX = 0;
  private leanZ = 0;
  /** Smoothed weapon pivot pose (yaw, pitch, height) for the heavy weapons' slow return to the ground. */
  private wYaw = 0;
  private wPitch = 0;
  private wY = 0.6;
  private wX = 0;
  private wZ = 0.06;
  /** How much the weapon's yaw winds the torso (0..1); the sword lets go of it at rest. */
  private twistW = 1;
  /** Torso twist of the last sword swing or guard, held while twistW fades it after the swing. */
  private swingTw = 0;
  /** Off-hand counterweight angle (swordOffHand), held like swingTw once the swing lets go of the blade. */
  private offPhi = -Math.PI / 2;
  /** Off-hand's own share of the swing pose: twistW snaps to 1 on a swing, the free hand gets there over a few frames. */
  private offW = 0;
  /**
   * World yaw the body is drawn facing: follows the aim quickly but never in one frame. Running
   * past the cursor swings the aim through ~180° in a frame, which snapped the upper body round.
   */
  private bodyYaw = NaN;
  /** Current step heave (0..1, scaled by walking and the sword brace); see SWORD_HEAVE. */
  private heave = 0;
  /** Sword slam bookkeeping: done = this swing's blade has hit the floor; pending = not yet reported. */
  private slamDone = false;
  private slamPending = false;
  /** Seconds since the last slam (Infinity = none yet), and the knee bend the jolt added last frame. */
  private joltT = Infinity;
  private joltKnee = 0;
  private joltSway = 0;
  /** Which move of the held weapon's combo the current swing is (−1 before the first). */
  combo = -1;
  /** this.time when the last swing started, for resetting the combo after a pause. */
  private lastSwingAt = -Infinity;
  /** Attack button held this frame (set by the game). */
  attackHeld = false;
  /**
   * Sword only: the button has stayed down since a swing, so the blade waits where that
   * swing ended instead of going back to the drag, and the next swing comes back from there.
   */
  private guard = false;

  /** Talent effects this run started with (the falcon reads them). */
  readonly talents: TalentFx;

  constructor(weaponId: WeaponId, fx: TalentFx = emptyFx()) {
    this.weapon = WEAPONS[weaponId];
    this.talents = fx;
    this.stats = baseStats(fx);
    // Weapon-scoped talent nodes only reach this fx when weaponId is their tree's weapon (talentFx).
    this.mods = {
      damageMult: 1, attackSpeed: 0, rangeMult: 1,
      extraProjectiles: fx.wProjectiles, extraPierce: fx.wPierce, arcMult: 1 + fx.wArcPct, knockbackMult: 1 + fx.wKnockPct,
      explodeMult: 1 + fx.wExplodePct,
    };
    this.items = { ember: 0, storm: 0, thorns: 0, phoenix: 0, bloodthirst: 0, volatile: 0, frostbite: 0, bulwark: 0, executioner: 0, deadeye: 0 };
    this.hp = this.stats.maxHp;
    this.weaponLevels.set(weaponId, 1);
    this.rerolls = FREE_REROLLS + fx.rerolls;
    this.gear.weapon = starterWeapon(weaponId);
    this.build();
  }

  /**
   * Puts on a saved loadout. A weapon item only counts if it is this run's weapon kind;
   * otherwise the basic weapon stays.
   */
  loadGear(gear: Record<Slot, Item | null>): void {
    for (const s of SLOTS) {
      const it = gear[s];
      if (s === 'weapon') { if (it && it.weapon === this.weapon.id) this.gear.weapon = it; }
      else this.gear[s] = it;
    }
    this.applyGear();
  }

  /** Damage multiplier from the worn weapon item (1 = the starter). */
  get weaponPower(): number {
    return this.gearApplied.weaponPower;
  }

  /**
   * Puts `item` on and returns what it replaced (null if the slot was empty).
   * Callers decide where the old item goes (bag, ground).
   */
  equip(item: Item): Item | null {
    const old = this.gear[item.slot];
    this.gear[item.slot] = item;
    this.applyGear();
    return old;
  }

  /** Takes the item off its slot (the weapon slot can't be emptied). */
  unequip(slot: Slot): Item | null {
    if (slot === 'weapon') return null;
    const old = this.gear[slot];
    this.gear[slot] = null;
    this.applyGear();
    return old;
  }

  /**
   * Swaps the old gear totals for the new ones. Additive stats subtract and add;
   * multiplicative ones (move speed, pickup radius, dash cooldown) divide and multiply,
   * so cards taken in between stay exactly as they were.
   */
  private applyGear(): void {
    const o = this.gearApplied, n = gearTotals(SLOTS.map((s) => this.gear[s]));
    const st = this.stats, m = this.mods;
    st.damageMult += n.damage - o.damage;
    m.attackSpeed += n.attackSpeed - o.attackSpeed;
    st.critChance += n.crit - o.crit;
    st.critMult += n.critDmg - o.critDmg;
    m.rangeMult += n.range - o.range;
    st.armor += n.armor - o.armor;
    st.regen += n.regen - o.regen;
    st.lifesteal += n.lifesteal - o.lifesteal;
    st.xpMult += n.xp - o.xp;
    st.moveSpeed *= (1 + n.moveSpeed) / (1 + o.moveSpeed);
    st.pickupRadius *= (1 + n.pickup) / (1 + o.pickup);
    st.dashCooldown *= (1 - n.dashCd) / (1 - o.dashCd);
    const dHp = n.maxHp - o.maxHp;
    st.maxHp += dHp;
    // Gained max HP comes filled; lost max HP only clips what is over the new cap.
    this.hp = Math.max(1, Math.min(st.maxHp, this.hp + Math.max(0, dHp)));
    for (const k of Object.keys(n.powers) as (keyof typeof n.powers)[]) this.items[k] += n.powers[k] - o.powers[k];
    this.gearApplied = n;
  }

  levelOf(w: WeaponDef): number {
    return this.weaponLevels.get(w.id) ?? 1;
  }

  /**
   * Global cards (damage, attack speed, range, knockback) boost every weapon.
   * Shape cards (Split Shot, Piercing Tips, Wide Sweep, Focusing Lens) only
   * touch the aimed weapon: auto-weapons grow through their own levels instead,
   * otherwise one Split Shot would also turn a 6-pellet Scattergun into 7.
   */
  damageOf(w: WeaponDef): number {
    const auto = w === this.weapon ? 1 : AUTO_DAMAGE_MULT;
    const power = w === this.weapon ? this.weaponPower * (1 + this.talents.wDamagePct + (w.kind === 'nova' ? this.talents.wNovaDmgPct : 0)) : 1;
    return w.damage * this.mods.damageMult * this.stats.damageMult * weaponLevelDamage(this.levelOf(w)) * auto * power * (1 + this.styleBonus(w));
  }

  /** Gear damage that only counts for one weapon family (melee / ranged / arcane), e.g. from a melee set. */
  styleBonus(w: WeaponDef): number {
    return this.gearApplied[STYLE_STAT[styleOf(w)]];
  }
  cooldownOf(w: WeaponDef): number {
    const talent = w === this.weapon ? this.talents.wAttackSpeed : 0;
    return w.cooldown / (1 + this.mods.attackSpeed + talent) * weaponLevelCooldown(this.levelOf(w));
  }
  rangeOf(w: WeaponDef): number {
    const L = this.levelOf(w);
    let bonus = 0;
    if ((w.kind === 'melee' && L >= 5)) bonus += 0.15;
    if (w.kind === 'nova') bonus += (L >= 3 ? 0.2 : 0) + (L >= 5 ? 0.2 : 0);
    if (w === this.weapon) bonus += this.talents.wRangePct + (w.kind === 'nova' ? this.talents.wExplodePct : 0);
    return w.range * this.mods.rangeMult * (1 + bonus);
  }
  projCountOf(w: WeaponDef): number {
    const lvl = this.levelOf(w) >= 3 ? 1 : 0;
    return w.projCount + (w === this.weapon ? this.mods.extraProjectiles : 0) + lvl;
  }
  pierceOf(w: WeaponDef): number {
    const lvl = this.levelOf(w) >= 5 ? 1 : 0;
    return w.pierce + (w === this.weapon ? this.mods.extraPierce : 0) + lvl;
  }
  arcOf(w: WeaponDef): number {
    const lvl = this.levelOf(w) >= 3 ? 1.2 : 1;
    return Math.min(Math.PI * 2, w.arc * (w === this.weapon ? this.mods.arcMult : 1) * lvl);
  }

  /** Held weapons in slot order: aimed weapon first, then auto-weapons. */
  get allWeapons(): WeaponDef[] {
    return [this.weapon, ...this.autoWeapons.map((a) => a.def)];
  }

  /** Starts the level-up animation: golden glow, a springy stretch, a light column and rising rings. */
  celebrateLevel(): void {
    this.levelT = LEVEL_FX_TIME;
  }

  /** True while the level-up animation is in its opening beat; the card screen waits for it. */
  get celebrating(): boolean {
    return this.levelT > LEVEL_FX_TIME - LEVEL_CARD_DELAY;
  }

  private updateLevelFx(dt: number): void {
    this.levelT = Math.max(0, this.levelT - dt);
    this.levelFx.visible = this.levelT > 0;
    if (!this.levelFx.visible) return;
    const u = 1 - this.levelT / LEVEL_FX_TIME; // 0 → 1 over the animation
    this.levelFx.position.set(this.pos.x, this.y, this.pos.z);
    // Column: shoots up fast, holds, thins and fades.
    const rise = Math.min(1, u / 0.15);
    this.levelBeam.scale.set(1 - 0.6 * u, rise, 1 - 0.6 * u);
    this.levelBeam.position.y = 1.4 * rise;
    (this.levelBeam.material as THREE.MeshBasicMaterial).opacity = 0.45 * rise * (1 - u) ** 1.5;
    this.levelBeam.rotation.y += dt * 3;
    // Rings: staggered, each climbs from the feet past the head, widening as it fades.
    this.levelRings.forEach((r, i) => {
      const t = Math.min(1, Math.max(0, (u - i * 0.12) / 0.6));
      r.visible = t > 0 && t < 1;
      r.position.y = 0.05 + t * 2.4;
      r.scale.setScalar(0.8 + t * 0.9);
      (r.material as THREE.MeshBasicMaterial).opacity = 0.9 * Math.sin(t * Math.PI);
    });
  }

  levelUpWeapon(id: WeaponId): void {
    if (!this.owns(id)) return;
    this.weaponLevels.set(id, Math.min(WEAPON_MAX_LEVEL, (this.weaponLevels.get(id) ?? 1) + 1));
  }
  get cooldown(): number {
    return this.cooldownOf(this.weapon);
  }

  owns(id: WeaponId): boolean {
    return this.weapon.id === id || this.autoWeapons.some((a) => a.def.id === id);
  }

  addAutoWeapon(id: WeaponId): void {
    if (this.owns(id)) return;
    const def = WEAPONS[id];
    const model = new THREE.Group();
    model.rotation.order = 'YXZ';
    buildWeaponModel(id, def.color, model, { x: 0.12, cant: 0 });
    model.scale.setScalar(ORBIT_SCALE);
    this.orbit.add(model);
    this.autoWeapons.push({ def, timer: 0.3, alt: 0, model, yaw: 0, aimT: 0, kick: 0 });
    this.weaponLevels.set(id, 1);
  }

  removeAutoWeapon(id: WeaponId): void {
    const i = this.autoWeapons.findIndex((a) => a.def.id === id);
    if (i < 0) return;
    this.orbit.remove(this.autoWeapons[i].model);
    this.autoWeapons.splice(i, 1);
    this.weaponLevels.delete(id);
  }

  /** An auto-weapon just fired along (dx, dz): turn it there and kick it back. */
  autoFired(aw: AutoWeapon, dx: number, dz: number): void {
    aw.yaw = Math.atan2(dx, dz);
    aw.aimT = 0.6;
    aw.kick = 1;
  }

  /** Places the auto-weapons on their orbit; they point outward, or at their last target right after firing. */
  private updateOrbit(dt: number): void {
    const n = this.autoWeapons.length;
    for (let i = 0; i < n; i++) {
      const aw = this.autoWeapons[i], m = aw.model;
      orbitSlot(i, n, this.time, vOrb);
      aw.aimT = Math.max(0, aw.aimT - dt);
      aw.kick = Math.max(0, aw.kick - dt * 6);
      const want = aw.aimT > 0 ? aw.yaw : Math.atan2(vOrb.x, vOrb.z);
      const d = Math.atan2(Math.sin(want - m.rotation.y), Math.cos(want - m.rotation.y));
      m.rotation.y += d * Math.min(1, dt * 14);
      const back = aw.kick * 0.15;
      m.position.set(
        this.pos.x + vOrb.x - Math.sin(m.rotation.y) * back,
        this.y + vOrb.y,
        this.pos.z + vOrb.z - Math.cos(m.rotation.y) * back,
      );
    }
  }
  get dashing(): boolean {
    return this.dashTimer > 0;
  }

  get flipping(): boolean {
    return this.flipT >= 0;
  }

  /** Begin a front flip heading along `yaw`, timed to finish after `airtime` seconds. */
  startFlip(yaw: number, airtime: number): void {
    this.flipT = 0;
    this.flipYaw = yaw;
    this.flipDur = Math.max(0.25, airtime);
  }

  /** Touched down: whatever is left of the spin plays out over a few frames instead of snapping. */
  landFlip(): void {
    if (this.flipping) this.flipDur = Math.min(this.flipDur, this.flipT + 0.08);
  }

  endFlip(): void {
    this.flipT = -1;
  }

  heal(n: number): void {
    this.hp = Math.min(this.stats.maxHp, this.hp + n);
  }


  swing(): void {
    this.swingT = 1;
    this.slamDone = false;
    this.drawT = 0;
    // Step through the weapon's combo (starting over after a pause).
    const id = this.weapon.id;
    const late = this.time - this.lastSwingAt - this.cooldown;
    this.combo = nextCombo(this.combo, id === 'sword' ? SWORD_MOVES.length : moveCount(id), late);
    this.lastSwingAt = this.time;
    const f = this.swingFrom;
    f.x = this.wX; f.y = this.wY; f.z = this.wZ; f.yaw = this.wYaw; f.pitch = this.wPitch;
  }

  /** Seconds one keyframed swing (swings.ts) takes; never longer than the cooldown, so swings don't cut each other off. */
  /** The greatsword move being (or last) swung. */
  private get swordMove(): SwordMove {
    return SWORD_MOVES[Math.max(0, this.combo) % SWORD_MOVES.length];
  }

  private get swingDur(): number {
    const s = SWING_TIME[this.weapon.id];
    if (s !== undefined) return Math.min(s, this.cooldown * 0.95);
    return 1 / 6;
  }

  private build(): void {
    // Ghost drawn where the hero is behind terrain. It must be opaque and drawn
    // before the hero (renderOrder 1 vs 2): transparent materials always render
    // after opaque ones, and then the hero's own body counts as "terrain" and
    // its arms glow blue through its torso.
    const silMat = new THREE.MeshBasicMaterial({ color: 0x4f86b8, depthFunc: THREE.GreaterDepth, depthWrite: false });
    this.rig = new HeroRig(this.mesh, this.bodyMat, { crown: true, shadows: true });
    this.silRig = new HeroRig(this.silhouette, silMat, { crown: false, shadows: false });

    this.levelBeam.position.y = 1.4;
    this.levelFx.add(this.levelBeam);
    const ringGeo = new THREE.RingGeometry(0.55, 0.72, 28);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < LEVEL_RINGS; i++) {
      const r = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xfff0a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      this.levelRings.push(r);
      this.levelFx.add(r);
    }
    this.levelFx.visible = false;
    this.orbit.add(this.levelFx);

    this.weaponPivot.rotation.order = 'YXZ';
    this.mesh.add(this.weaponPivot);
    // Yaw first, then pitch/roll, so the lean happens in the direction the hero faces.
    this.mesh.rotation.order = 'YXZ';
    this.silhouette.rotation.order = 'YXZ';
    this.buildWeapon();
    this.mesh.traverse((o) => { o.renderOrder = 2; });
    enableOutline(this.mesh);
    this.silhouette.traverse((o) => { o.renderOrder = 1; });
    const heavy = HEAVY[this.weapon.id];
    if (heavy) [this.wYaw, this.wPitch, this.wY] = [2.5, Math.asin(0.42 / heavy), 0.42];
    if (this.weapon.id === 'sword') {
      const h = SWORD_REST.hand;
      [this.wYaw, this.wPitch, this.wY] = [SWORD_REST.yaw, SWORD_REST.pitch, h.y];
      this.wX = h.x - SWORD_GRIP_X * Math.cos(SWORD_REST.yaw);
      this.wZ = h.z + SWORD_GRIP_X * Math.sin(SWORD_REST.yaw);
    }
  }

  /**
   * Seconds from the click until the swing visually lands, worked out from
   * the same curves `poseWeapon` animates with: the maul when it meets the
   * floor, the sword and axe when the blade crosses the front (yaw 0).
   * 0 for weapons that hit instantly. Call after `swing()`, which picks the combo move.
   */
  /** Dragged weapon whose damage waits for the swing to land. */
  get heavy(): boolean {
    return HEAVY[this.weapon.id] !== undefined;
  }

  impactDelay(): number {
    const id = this.weapon.id;
    // easeOut(x) = e  ⇒  x = 1 − ∛(1 − e)
    const unease = (e: number) => 1 - Math.cbrt(1 - e);
    let t = 0;
    if (hasSwing(id)) return swingImpact(id, this.combo) * this.swingDur;
    if (id === 'sword') {
      const { from, to } = this.swordMove;
      t = SWORD_SPAN * unease(from / (from - to));
    }
    return t / HEAVY_RATE;
  }

  /** World position of a dragged weapon's tip while it scrapes the floor, for sparks. */
  /**
   * World position of the held weapon's muzzle, for shots to start from.
   * side picks the pistol the same way the game offsets alternating shots
   * (+1 = the gun on the hero's −x side). False for weapons with no muzzle, and while climbing
   * (the weapon is shrunk away then).
   */
  muzzle(out: THREE.Vector3, side = 1): boolean {
    if (this.climbing) return false;
    const id = this.weapon.id;
    if (id === 'pistols') {
      // The glow tip (0, 0.09, 0.27) of a gun rolled by ±PISTOL_CANT about z, at x = ±PISTOL_X.
      const s = -side;
      out.set(s * (PISTOL_X - 0.09 * Math.sin(PISTOL_CANT)), 0.09 * Math.cos(PISTOL_CANT), 0.27);
    } else {
      const m = MUZZLE[id];
      if (!m) return false;
      out.set(m[0], m[1], m[2]);
    }
    this.weaponPivot.updateMatrix();
    out.applyMatrix4(this.weaponPivot.matrix);
    this.mesh.updateMatrix();
    out.applyMatrix4(this.mesh.matrix);
    return true;
  }

  dragTip(out: THREE.Vector3): boolean {
    const len = HEAVY[this.weapon.id];
    if (!len || this.swingT > 0 || this.wY > 0.45) return false;
    out.set(GRIPS[this.weapon.id][1]![0], 0, len);
    this.weaponPivot.updateMatrix();
    out.applyMatrix4(this.weaponPivot.matrix);
    this.mesh.updateMatrix();
    return !!out.applyMatrix4(this.mesh.matrix);
  }

  private buildWeapon(): void {
    const parts = buildWeaponModel(this.weapon.id, this.weapon.color, this.weaponPivot, { x: PISTOL_X, cant: PISTOL_CANT });
    this.bowString = parts.bowString;
    this.nockedArrow = parts.nockedArrow;
    this.knifeGroups = parts.knifeGroups;
  }

  /** (mx, mz) is the movement direction this frame, zero when standing still. */
  updateVisual(dt: number, moving: boolean, mx = 0, mz = 0): void {
    const ax = this.aim.x, az = this.aim.z;
    const id = this.weapon.id;
    const heavy = HEAVY[id];
    this.time += dt;
    this.updateOrbit(dt);
    // Heavy swings play out slower so you can see the weight.
    this.swingT = Math.max(0, this.swingT - dt * (hasSwing(id) ? 1 / this.swingDur : heavy ? HEAVY_RATE : 6));
    // Keyframed melee weapons (swings.ts) pose the weapon and the body together: always for the
    // light ones (t = 1 is their guard), only mid-swing for the dragged ones.
    const sp = hasSwing(id) && (this.swingT > 0 || !heavy) ? this.sp : null;
    if (sp) swingPose(id, 1 - this.swingT, this.combo, this.swingFrom, sp);
    this.live = sp;
    // Guard starts with a swing and lasts while the button stays down; letting go drops back to the drag.
    this.guard = id === 'sword' && this.attackHeld && (this.guard || this.swingT > 0);
    const melee = this.weapon.kind === 'melee';
    // Ease-out curve: snaps forward on the hit, settles slowly.
    const k = this.swingT * this.swingT;

    // Movement in the hero's own frame: forward along aim, sideways to its right.
    const fwd = mx * ax + mz * az, side = mx * az - mz * ax;
    let tx = 0.16 * fwd, tz = -0.16 * side;
    if (this.dashing) tx += 0.35;
    tx += sp ? sp.lean : melee ? 0.3 * k : -0.18 * k; // melee leans into the swing, guns recoil back
    if (this.hurtFlash > 0) tx -= 0.3 * (this.hurtFlash / 0.25);
    const ease = 1 - Math.exp(-dt * 10);
    this.leanX += (tx - this.leanX) * ease;
    this.leanZ += (tz - this.leanZ) * ease;

    // Legs face where we run, not where we aim. Running more than ~90° away from the aim,
    // they turn back toward the aim side and backpedal instead of twisting the hips around;
    // the ±0.35 rad band keeps strafing near 90° from flipping between the two every frame.
    const aimTarget = Math.atan2(ax, az);
    if (Number.isNaN(this.bodyYaw)) this.bodyYaw = aimTarget;
    // Eased, and capped at BODY_TURN_MAX so a flick reads as a fast turn, not a one-frame snap.
    const turn = wrapAngle(aimTarget - this.bodyYaw) * (1 - Math.exp(-dt * BODY_TURN));
    const cap = BODY_TURN_MAX * dt;
    this.bodyYaw = wrapAngle(this.bodyYaw + Math.max(-cap, Math.min(cap, turn)));
    const aimYaw = this.bodyYaw;
    let legTarget = aimYaw;
    if (moving && (mx !== 0 || mz !== 0)) {
      const moveYaw = Math.atan2(mx, mz);
      const rel = wrapAngle(moveYaw - aimYaw);
      this.legDir = Math.abs(rel) > Math.PI / 2 + 0.35 * this.legDir ? -1 : 1;
      legTarget = this.legDir > 0 ? moveYaw : moveYaw + Math.PI;
    }
    // Ease in the aim's frame, without wrapping: on a backpedal flip the target jumps by exactly π,
    // and a shortest-angle lerp would pick a side by rounding, sometimes swinging the hips round
    // behind the hero (legYaw crossing ±π, which snaps the torso's share of it ~85° in a frame).
    // Kept in (−π, π] of the aim, the hips always swing through the front.
    const legRel = wrapAngle(this.legWorldYaw - aimYaw);
    this.legWorldYaw = aimYaw + lerp(legRel, wrapAngle(legTarget - aimYaw), 1 - Math.exp(-dt * 10));

    // Legs follow the ground really covered, not the input: speed buffs lengthen and quicken the
    // stride, a wall stops it, and the planted foot always slides back at the speed the body moves.
    // Dashes and flips have their own poses, so they don't count (and their speed would be absurd).
    const moved = Number.isNaN(this.lastPos.x) ? 0 : Math.hypot(this.pos.x - this.lastPos.x, this.pos.z - this.lastPos.z);
    this.lastPos.copy(this.pos);
    const measured = dt > 0 && moved < 1 && !this.dashing && !this.flipping ? moved / dt : this.groundSpeed;
    this.groundSpeed += ((moving ? measured : 0) - this.groundSpeed) * (1 - Math.exp(-dt * 12));
    const gs = gaitScale(this.groundSpeed);
    this.walkT += moving ? dt * CADENCE * gs.cadence * this.legDir : 0;
    // Blocked (pushing into a wall) the legs settle instead of running in place.
    this.run += ((moving ? Math.min(1, gs.stride / 0.6) : 0) - this.run) * (1 - Math.exp(-dt * 7));
    // Heavy weapons weigh the upper body down (sway, lean, bob); the legs keep the full stride,
    // since shrinking them would make the planted foot skate.
    const run = this.run * (heavy ? 0.82 : 1);
    const ph = this.walkT;
    // Climb blend: everything below mixes the walk pose into the climb pose by b.
    // Linear step (smooth() below eases the ends): grab in 0.15 s, let go over 0.22 s.
    this.climbBlend = this.climbing
      ? Math.min(1, this.climbBlend + dt / 0.15)
      : Math.max(0, this.climbBlend - dt / 0.22);
    const b = smooth(this.climbBlend);
    if (this.climbing) this.climbT += dt * 1.3; // hand-over-hand cycles per second

    // One sprint cycle per 2π of walkT; leg 1 runs half a cycle behind leg 0.
    const gt = ph / (Math.PI * 2);
    // Hips ride on whichever foot is planted and hop between steps, so the soles meet the floor.
    const bob = (this.run * sprintHipOffset(gt, REST_DROP) // same weight as the leg IK, or the planted sole sinks
      + (1 - this.run) * Math.sin(this.time * 2.2) * 0.008) * (1 - b);
    const lunge = sp ? sp.lunge : melee ? 0.15 * k : -0.06 * k;
    this.mesh.position.set(this.pos.x + ax * lunge, this.y + bob, this.pos.z + az * lunge);
    // Climbing: turn to face the wall (against its outward normal) and lean in to hug it.
    // wallNormal keeps its last value after letting go, so the blend back out has a target.
    this.mesh.position.addScaledVector(this.wallNormal, -0.06 * b);
    // Hanging off the holds: the hips swing a little toward the hand that's reaching.
    const cs = (climbLift(this.climbT) - climbLift(this.climbT + 0.5)) * b;
    this.mesh.position.x += this.wallNormal.z * 0.04 * cs;
    this.mesh.position.z -= this.wallNormal.x * 0.04 * cs;
    this.mesh.position.y -= 0.04 * b;
    const wallYaw = Math.atan2(-this.wallNormal.x, -this.wallNormal.z);
    let rootYaw = lerpAngle(aimYaw, wallYaw, b);
    let pitch = lerp(this.leanX, 0.1, b), roll = this.leanZ * (1 - b);
    if (this.flipping) {
      this.flipT += dt;
      const t = Math.min(1, this.flipT / this.flipDur);
      // Face the way we're flying and spin a full turn forward around the hips.
      rootYaw = this.flipYaw;
      pitch = Math.PI * 2 * flipCurve(t);
      roll = 0;
      if (t >= 1) this.endFlip();
    }
    // The axe whirl turns the whole hero (legs too: legYaw below is taken from the unspun rootYaw).
    this.mesh.rotation.set(pitch, rootYaw + (sp && !this.flipping ? sp.spin : 0), roll);
    if (this.flipping) {
      // The model's origin is at the feet; shift it so the spin pivots on the hips.
      vFlip.set(0, FLIP_PIVOT, 0).applyEuler(this.mesh.rotation);
      this.mesh.position.y += FLIP_PIVOT;
      this.mesh.position.sub(vFlip);
    }
    // The weapon shrinks away as the hands go to the wall, instead of blinking out.
    this.weaponPivot.visible = b < 0.98;
    this.weaponPivot.scale.setScalar(Math.max(0.001, 1 - b));
    // Squash on the impact frame, stretch while dashing.
    let sq = this.dashing ? -0.1 : sp ? sp.squash : 0.08 * k;
    // Level-up: a quick crouch, then a springy stretch upward that settles (damped sine).
    if (this.levelT > 0) {
      const u = 1 - this.levelT / LEVEL_FX_TIME;
      sq += 0.22 * Math.sin(u * Math.PI * 3) * Math.exp(-u * 4);
    }
    this.mesh.scale.set(1 + sq * 0.6, 1 - sq, 1 + sq * 0.6);
    this.silhouette.position.copy(this.mesh.position);
    this.silhouette.rotation.copy(this.mesh.rotation);
    this.silhouette.scale.copy(this.mesh.scale);

    this.poseWeapon(dt, k, moving);

    // Body follows the weapon: torso turns with it, legs brace wider on big swings.
    const p = this.pose;
    // The run legs come from gait.ts through p.hip (planted foot solved by IK, swing from key poses); stride is the climb's.
    // Sword brace weight (see brace()): full while the blade drags, gone in a swing or on a wall.
    const braceW = id === 'sword' ? (1 - this.twistW) * (1 - b) : 0;
    p.stride += (-SWORD_BRACE.lunge * braceW * (1 - this.run) - p.stride) * Math.min(1, dt * 20);
    // The sword's carry points the blade back without winding the body, so its twist fades out
    // between swings (at the same rate the blade settles) instead of staying turned 0.7 rad.
    // It snaps back on when a swing starts: the swing is only ~0.13 s, and a torso still easing
    // in would leave the blade sweeping through the body.
    if (id !== 'sword' || this.swingT > 0 || this.guard) this.twistW = 1;
    else this.twistW *= Math.exp(-dt * 6);
    // Read the twist off the blade only while it is under the swing's control. Settling back to the
    // carry, the blade goes round behind the hero, and swingTwist's ±π wrap would flip the torso
    // from −0.7 to +0.7 in one frame; instead the swing's last twist just fades out with twistW.
    if (id === 'sword' && (this.swingT > 0 || this.guard)) this.swingTw = swingTwist(wrapAngle(this.wYaw));
    p.twist = sp ? sp.twist : this.twistW * (id === 'sword' ? this.swingTw : swingTwist(wrapAngle(this.wYaw)));
    p.hunch = (heavy && this.swingT === 0 ? 0.18 : 0.06) + (sp ? sp.hunch : melee ? 0.2 * k : 0);
    p.chest = 0; // brace() sets it while the greatsword drags
    p.spread = 0.12 + (melee ? 0.22 * k : 0) + (heavy ? 0.06 : 0);
    // Weight shift: roll over the planted leg and nod on each footfall, like a bendy block rig.
    const sway = Math.cos(ph) * (heavy ? 0.12 : 0.085) * run + SWORD_BRACE.sway * braceW * (1 - this.run);
    p.sway -= this.joltSway; // laid on after easing by slamJolt; don't let it pile up
    p.sway += (sway - p.sway) * Math.min(1, dt * 10);
    p.nod = run * (0.03 + Math.abs(Math.sin(ph - 0.3)) * 0.075) + (1 - this.run) * Math.sin(this.time * 2.2) * 0.02;
    const stance = STANCE[id];
    p.look = stance ? stance.look : 0.5;
    if (stance) {
      p.twist = stance.twist;
      p.hunch = stance.hunch;
      p.spread = stance.spread;
    }
    // The wide spread is a standing brace. Runners put each foot down near the centreline, so
    // fade it to a slight inward angle (hips sit ±0.085 apart, 0.66-long legs → feet ~±0.04).
    // A melee swing mid-run still widens the base a little.
    p.spread = lerp(p.spread, -0.07, run) + (melee ? 0.1 * k * run : 0);
    // Shoulders counter-rotate against the hips (−x shoulder forward while the −x leg is back);
    // aimed stances hold the weapon, so they only get a hint of it.
    // The dragged greatsword counts as held too: its arm is locked to the blade, so a full
    // sprinter's counter-swing would wrench the whole upper body ±20° every step.
    p.twist += Math.sin(ph) * run * (stance ? 0.07 : lerp(0.38, 0.07, braceW));
    // Runner's lean from the hips (pitching the whole root would swing the legs back with it),
    // rocking further forward on each heavy push-off.
    p.hunch += run * (0.16 + 0.085 * Math.abs(Math.sin(ph - 0.25)));
    // Hips turn toward the run direction under the aim-facing root (squared to the wall when climbing).
    const legYaw = wrapAngle(this.legWorldYaw - rootYaw) * (1 - b);
    p.legYaw = legYaw;
    // The spine takes a share of that turn so the body winds from the hips up into the aim.
    p.twist += legYaw * 0.25;
    // The root lean tips the legs back too; pitch both hips forward to keep the stride centred.
    // The lean is in the aim frame, so take the part of it that lies along the turned legs.
    p.legPitch = -(this.leanX * Math.cos(legYaw) - this.leanZ * Math.sin(legYaw)) * (1 - b);

    // Legs: the sprint key poses, faded in by run, plus a crouch on heavy/melee impacts.
    // The gait's own knee already carries the stance cushion, so the crouch fades out as we run.
    const crouch = (stance ? stance.crouch : 0.1 + (sp ? sp.crouch : melee ? (heavy ? 0.3 : 0.18) * k : 0)) * (1 - 0.6 * run)
      + SWORD_BRACE.crouch * braceW * (1 - this.run);
    // sprintLeg reuses one result object, so read each leg out before sampling the next.
    let g = sprintLeg(gt, gs.stride);
    const bend0 = crouch + this.run * g.knee;
    p.hip![0] = this.run * g.hip * (1 - b); // set directly, not eased: easing would lag the planted foot
    g = sprintLeg(gt + 0.5, gs.stride);
    const bend1 = crouch + this.run * g.knee;
    p.hip![1] = this.run * g.hip * (1 - b);
    // Ease knees only for the non-gait part (impact crouches); while running they track the
    // gait exactly, or the planted foot would lag behind the hips and lift off the floor.
    const kr = Math.min(1, dt * 20);
    // The slam jolt is laid on top after easing; take last frame's back off so it doesn't pile up.
    p.knees[0] -= this.joltKnee; p.knees[1] -= this.joltKnee;
    p.knees[0] = lerp(p.knees[0] + (bend0 - p.knees[0]) * kr, bend0, this.run);
    p.knees[1] = lerp(p.knees[1] + (bend1 - p.knees[1]) * kr, bend1, this.run);
    if (!this.grounded && !this.climbing) {
      // Airborne tuck; balled up tight while flipping.
      p.knees[0] = Math.max(p.knees[0], this.flipping ? 1.6 : 0.7);
      p.knees[1] = Math.max(p.knees[1], this.flipping ? 1.6 : 0.5);
    }
    if (b > 0) {
      // Freerunner's climb: upright and tight to the wall, legs close together. Each foot
      // steps up into the wall just after the opposite hand snaps to its hold, then the knee
      // straightens to push while that hand pulls; the other leg hangs nearly straight.
      const t = this.climbT;
      const s = climbLift(t) - climbLift(t + 0.5); // +1: the −x hand is the high one
      p.stride = lerp(p.stride, 0, b);
      for (let i = 0; i < 2; i++) {
        const l = climbLift(t + (i === 0 ? 0.5 : 0) - 0.06);
        p.hip![i] = lerp(p.hip![i], -0.2 - 1.05 * l, b);
        p.knees[i] = lerp(p.knees[i], 0.3 + 1.55 * l, b);
      }
      p.twist = lerp(p.twist, 0.08 * s, b);
      p.hunch = lerp(p.hunch, 0.06, b);
      p.spread = lerp(p.spread, 0.1, b);
      p.sway = lerp(p.sway, 0.1 * s, b);
      p.nod = lerp(p.nod, -0.35, b); // eyes up on the next hold
    }

    // One heave per step: two steps a cycle, peaking at toe-off (gait t 0.1), starting at touch-down.
    // Floored, not %: backpedalling runs walkT (and gt) negative, and a negative % fed smooth()
    // a large negative input whose cubic exploded, pitching the torso through full forward turns.
    const v = 2 * gt + SWORD_HEAVE.rise / 2, u = v - Math.floor(v), R = SWORD_HEAVE.rise;
    const pulse = u < R ? smooth(u / R) : 1 - smooth((u - R) / (1 - R));
    this.heave = pulse * braceW * this.run;
    if (braceW > 0) this.brace(p, braceW, run);
    this.slamJolt(p, dt, b);
    if (sp) this.swingLegs(p, sp, b);

    // Hands: on their grips, or swinging freely opposite the legs.
    this.hangSword(p);
    this.weaponPivot.updateMatrix();
    const grips = GRIPS[id];
    for (let h = 0; h < 2; h++) {
      const g = grips[h];
      if (id === 'knives') {
        const kf = this.sp.knives[h];
        p.hands[h].set(kf.x, kf.y, kf.z).applyMatrix4(this.weaponPivot.matrix);
      } else if (g) {
        p.hands[h].set(g[0], g[1], g[2]).applyMatrix4(this.weaponPivot.matrix);
        if (id === 'pole' && h === 0) this.slideGrip(p, p.hands[0]);
      } else if (id === 'bow') {
        p.hands[h].copy(this.bowDrawHand(dt)).applyMatrix4(this.weaponPivot.matrix);
      } else if (id === 'sword') {
        this.swordOffHand(p, p.hands[h], dt);
      } else {
        // Sprinter's arms, elbows locked near 90°: each fist drives up to chin height as its own
        // leg trails behind (a = +1), and back past the hip as that leg reaches (a = −1).
        const a = Math.max(-1, Math.min(1, (p.hip![h] / Math.max(0.01, this.run) + 0.18) / 0.62));
        const sx = h === 0 ? -1 : 1;
        // The hunch carries the shoulders forward over the hips; keep the fists in front with them.
        const lean = 0.32 * Math.sin(p.hunch);
        vClimb.set(sx * (0.17 + Math.max(0, -a) * 0.05), 0.6 + UPPER_LIFT + Math.max(0, a) * 0.26 - Math.max(0, -a) * 0.04,
          lean + 0.04 + a * 0.3);
        p.hands[h].set(sx * 0.24, 0.5 + UPPER_LIFT, Math.sin(this.time * 2.2) * 0.02).lerp(vClimb, this.run);
        // These targets are authored square to the hips; turn them with the torso so a wound-up
        // torso doesn't drag the fist across the chest (the shoulder twists, the target didn't).
        p.hands[h].applyAxisAngle(Y_AXIS, p.twist);
      }
      if (b > 0) {
        // Hand over hand: snap the arm straight up to the next hold (arcing off the wall so
        // it doesn't drag through it), then pull it down to the chest as the body rises.
        let u = this.climbT + (h === 0 ? 0 : 0.5);
        u -= Math.floor(u);
        const l = climbLift(u), arc = u < CLIMB_REACH ? Math.sin(Math.PI * u / CLIMB_REACH) : 0;
        const sx = h === 0 ? -1 : 1;
        p.hands[h].lerp(vClimb.set(sx * (0.27 - 0.1 * l), 0.78 + UPPER_LIFT + 0.64 * l, 0.3 - 0.12 * arc), b);
      }
    }
    this.rig.apply(p);
    this.silRig.apply(p);
    this.rig.pulse(this.time);

    this.hurtFlash = Math.max(0, this.hurtFlash - dt);
    this.updateLevelFx(dt);
    // Hurt reads red; the level-up glow adds gold on top (fades out over its last 70%).
    const glow = this.levelT > 0 ? Math.min(1, (this.levelT / LEVEL_FX_TIME) / 0.7) * 0.55 : 0;
    this.bodyMat.emissive.setRGB(this.hurtFlash * 4 + glow, glow * 0.8, glow * 0.2);
    // Blink while invulnerable after a hit (not while dashing).
    this.mesh.visible = this.dashing || this.invuln <= 0 || Math.floor(this.invuln * 20) % 2 === 0;
  }

  /**
   * The bow's draw cycle, in the pivot frame, played between shots:
   * release follow-through → reach forward and nock → draw back to the cheek.
   * Moves the string and the nocked arrow to match and returns the draw hand's target.
   */
  private bowDrawHand(dt: number): THREE.Vector3 {
    this.drawT = Math.min(1, this.drawT + dt / Math.max(0.2, this.cooldown * 0.75));
    const t = this.drawT;
    const hand = vGrip;
    if (t < 0.25) {
      // Follow-through: the hand keeps going back past the ear after the string leaves the fingers.
      hand.copy(BOW_ANCHOR).addScaledVector(BOW_FOLLOW, Math.sin((t / 0.25) * Math.PI * 0.5));
    } else if (t < 0.5) {
      // Reach forward to the string.
      hand.copy(BOW_ANCHOR).add(BOW_FOLLOW).lerp(vNock.copy(BOW_REST).setX(0.03), smooth((t - 0.25) / 0.25));
    } else {
      // Draw: string comes back with the hand.
      hand.copy(BOW_REST).setX(0.03).lerp(BOW_ANCHOR, smooth((t - 0.5) / 0.5));
    }
    // String: straight between the tips until the hand takes it, then a V to the fingers.
    if (t < 0.5) vNock.copy(BOW_REST); else vNock.copy(hand).setX(0);
    if (this.bowString) {
      span(this.bowString[0], vTip.set(0, BOW_TIP.y, BOW_TIP.z), vNock);
      span(this.bowString[1], vTip.set(0, -BOW_TIP.y, BOW_TIP.z), vNock);
    }
    if (this.nockedArrow) {
      this.nockedArrow.visible = t >= 0.45;
      this.nockedArrow.position.copy(vNock);
    }
    return hand;
  }

  /**
   * Places the weapon pivot. Heavy weapons rest with the tip on the floor
   * behind the hero and are swung up from there; after a swing they sink back
   * slowly, which is what sells the weight. Everything else is held in front.
   */
  private poseWeapon(dt: number, k: number, moving: boolean): void {
    const id = this.weapon.id;
    const heavy = HEAVY[id];
    const wp = this.weaponPivot;
    let yaw = 0, pitch = 0, y = 0.6, z = 0.06, x = 0;
    let direct = false; // true = set the pose this frame, false = ease toward it

    const sp = this.live;
    if (sp) {
      ({ x, y, z, yaw, pitch } = sp);
      direct = true;
      if (this.knifeGroups) {
        for (let h = 0; h < 2; h++) {
          const kf = sp.knives[h], g = this.knifeGroups[h];
          g.position.set(kf.x, kf.y, kf.z);
          g.rotation.set(kf.pitch, kf.yaw, 0);
        }
      }
    } else if (heavy) {
      const t = 1 - this.swingT; // 0 → 1 over the swing
      // The sword stays posed through its fall and a beat on the floor (frames step ~0.05 of t,
      // so the window must outlast the fall or the slam could be skipped).
      const swinging = this.swingT > 0 && t < (id === 'sword' ? SWORD_SPAN + SWORD_FALL + 0.1 : 0.55);
      if (swinging) {
        direct = true;
        {
          // Greatsword: wide sweep up off the floor and across (see SWORD_MOVES).
          const e = easeOut(Math.min(1, t / SWORD_SPAN));
          const m = this.swordMove;
          yaw = lerp(m.from, m.to, e);
          pitch = lerp(0.3, 0.15, e) - m.lift * Math.sin(e * Math.PI);
          [x, y, z] = swordArm(yaw);
          y += m.rise * Math.sin(e * Math.PI);
          // Then it drops: ease-in (t²) so it falls faster and faster into the floor.
          const f = Math.max(0, Math.min(1, (t - SWORD_SPAN) / SWORD_FALL)) ** 2;
          if (f > 0) {
            y = lerp(SWORD_SWING_Y, SWORD_SLAM_Y, f);
            pitch = lerp(pitch, this.swordFloorPitch(yaw, y), f);
          }
          if (f >= 1 && !this.slamDone) { this.slamDone = true; this.slamPending = true; this.joltT = 0; }
        }
      } else if (id === 'sword' && this.guard) {
        // Guard: hold the last swing's end pose (the same numbers the swing finishes on, at e = 1).
        // That's the blade lying where it slammed down.
        yaw = this.swordMove.to;
        [x, y, z] = swordArm(yaw);
        y = SWORD_SLAM_Y;
        pitch = this.swordFloorPitch(yaw, y);
      } else if (id === 'sword') {
        // Drag: grip by the right hip, tip scraping the floor behind, wobbling side to side as it catches.
        // The pivot is placed so the grip (SWORD_GRIP_X along its x) lands on SWORD_REST.hand.
        const h = SWORD_REST.hand;
        yaw = SWORD_REST.yaw + (moving ? Math.sin(this.walkT * 0.5) * 0.06 : 0);
        pitch = SWORD_REST.pitch;
        y = h.y;
        x = h.x - SWORD_GRIP_X * Math.cos(yaw);
        z = h.z + SWORD_GRIP_X * Math.sin(yaw);
      } else {
        // Drag: tip on the floor behind, a little wobble as it scrapes along.
        yaw = 2.5 + (moving ? Math.sin(this.walkT * 0.5) * 0.06 : 0);
        // Tip on the floor: the pivot sits UPPER_LIFT higher than y, so tilt to cover that too.
        pitch = Math.asin((0.42 + UPPER_LIFT) / heavy);
        y = 0.42;
        z = -0.04;
      }
    } else if (this.weapon.kind === 'nova') {
      pitch = -0.35;
      y = 0.62 + 0.12 * k;
    } else if (STOCK[id]) {
      // Shouldered: stock in the pocket, barrel level on the aim line. Recoil drives back into the shoulder.
      const s = STOCK[id]!;
      x = POCKET.x - s[0];
      y = POCKET.y - s[1];
      z = POCKET.z - s[2] - 0.07 * k;
      pitch = -0.22 * k;
    } else if (id === 'pistols') {
      // Arms locked straight out in front, guns on their sides; each shot snaps the muzzles up
      // and kicks the hands back a touch (the elbows give briefly, then lock out again).
      x = 0; y = PISTOL_AT.y; z = PISTOL_AT.z - 0.05 * k;
      pitch = -0.35 * k;
    } else if (id === 'bow') {
      x = BOW_AT.x; y = BOW_AT.y; z = BOW_AT.z - 0.02 * k;
      pitch = -0.04 * k;
    } else {
      // Thrown weapons: recoil back and kick up.
      z = 0.08 - 0.18 * k;
      pitch = -0.35 * k;
      y = 0.62;
    }
    // Ranged stances keep the weapon steady while walking; everything else bobs a little.
    if (!heavy && moving) y += Math.sin(this.walkT * 2) * (STANCE[id] ? 0.01 : 0.024);

    if (direct) {
      this.wYaw = yaw; this.wPitch = pitch; this.wY = y; this.wX = x; this.wZ = z;
    } else {
      // Heavy weapons fall back to the floor slowly; light ones snap.
      const r = 1 - Math.exp(-dt * (heavy ? 6 : 30));
      // Unwrap so the axe doesn't spin back the long way after a full turn.
      while (this.wYaw - yaw > Math.PI) this.wYaw -= Math.PI * 2;
      while (yaw - this.wYaw > Math.PI) this.wYaw += Math.PI * 2;
      this.wYaw += (yaw - this.wYaw) * r;
      this.wPitch += (pitch - this.wPitch) * r;
      this.wY += (y - this.wY) * r;
      this.wX += (x - this.wX) * r;
      this.wZ += (z - this.wZ) * r;
    }
    wp.position.set(this.wX, this.wY + UPPER_LIFT, this.wZ);
    wp.rotation.set(this.wPitch, this.wYaw, 0);
  }

  /**
   * Plant the feet under a keyframed swing's crouch and step (swings.ts): fold the thighs forward
   * by half of the extra knee bend so the shins stay upright, split the legs for the lunge, and
   * drop the root by however much that shortens them. Standing only: the run's gait keeps its own
   * feet down.
   */
  private swingLegs(p: Pose, sp: SwingPose, b: number): void {
    const w = (1 - this.run) * (1 - b);
    if (w <= 0 || !this.grounded) return;
    const base = 0.1, st = sp.stride * w;
    p.hip![0] += -Math.max(0, p.knees[0] - base) * w / 2 + st;
    p.hip![1] += -Math.max(0, p.knees[1] - base) * w / 2 - st;
    const after = (legDrop(p.hip![0], p.knees[0]) + legDrop(p.hip![1], p.knees[1])) / 2;
    // Knees at the base bend put the soles on the floor; drop by however much shorter the legs are now.
    const drop = (legDrop(0, base) - after) * w * Math.cos(p.spread);
    this.mesh.position.y -= drop;
    this.silhouette.position.y -= drop;
  }

  /**
   * War pole: the front (−x) hand slides along the haft to stay within reach of its shoulder,
   * the way a spear thrust is driven by the rear hand while the front hand only guides.
   */
  private slideGrip(p: Pose, out: THREE.Vector3): void {
    const m = this.weaponPivot.matrix;
    const a = vGrip.set(0.28, 0, -0.05).applyMatrix4(m);
    const dir = vTip.set(0.28, 0, 1).applyMatrix4(m).sub(a).normalize();
    const s = shoulderAt(p, -1, vOff);
    const along = Math.max(0.18, Math.min(0.55, vClimb.subVectors(s, a).dot(dir) + 0.28));
    out.copy(a).addScaledVector(dir, along);
  }

  /**
   * Lean into the dragged greatsword (SWORD_BRACE). The chest lean and shoulder roll stay on
   * while running; the wide, low crouch is a standing pose and gives way to the gait. The root
   * drops by however much the crouch and spread shorten the legs, so the soles stay on the floor.
   */
  /** The arm leads the attack: it is fully out before the legs are, and comes back last. */
  private brace(p: Pose, w: number, run: number): void {
    // The knees and sway already got their share in updateVisual (they're eased, so adding here would pile up).
    const B = SWORD_BRACE, still = w * (1 - this.run);
    p.hunch += B.hunch * w + SWORD_HEAVE.hunch * this.heave;
    p.nod += B.chin * w + SWORD_HEAVE.chin * this.heave;
    p.twist += B.twist * w;
    p.chest = B.chest * w;
    const cr = B.crouch * still, sp = B.spread * still;
    p.spread += sp;
    p.hip![0] -= cr / 2; p.hip![1] -= cr / 2;
    const base = 0.1 * (1 - 0.6 * run); // the plain crouch updateVisual already gave the knees
    // Average of the forward and trailing leg, so neither foot ends up far off the floor.
    const legs = (legDrop(-cr / 2 + p.stride, base + cr) + legDrop(-cr / 2 - p.stride, base + cr)) / 2;
    const drop = legDrop(0, base) * Math.cos(p.spread - sp) - legs * Math.cos(p.spread);
    this.mesh.position.y -= drop;
    this.silhouette.position.y -= drop;
  }

  /**
   * The body buckling under the greatsword as it slams into the floor (SWORD_JOLT). The knee bend
   * is laid straight onto the eased knees (and taken off again next frame in updateVisual), the
   * thighs fold forward by half of it so the shins stay upright, and the root drops by however
   * much that shortens the legs, so the soles stay planted while the hero sinks.
   */
  private slamJolt(p: Pose, dt: number, b: number): void {
    this.joltT += dt;
    const J = SWORD_JOLT, t = this.joltT;
    const j = (t < J.in ? smooth(t / J.in) : Math.exp(-(t - J.in) * J.out))
      * (this.weapon.id === 'sword' && this.grounded ? 1 - b : 0);
    this.joltKnee = 0;
    this.joltSway = 0;
    if (!(j > 0.002)) return;
    // Lean into the blade: it lies on the −x side when sin(yaw) < 0, and + sway rolls toward −x.
    const side = -Math.sign(Math.sin(this.wYaw));
    p.hunch += J.hunch * j;
    p.nod += J.nod * j;
    this.joltSway = J.sway * j * side;
    p.sway += this.joltSway;
    const jc = J.crouch * j;
    const k0 = (p.knees[0] + p.knees[1]) / 2, h0 = (p.hip![0] + p.hip![1]) / 2;
    p.knees[0] += jc; p.knees[1] += jc;
    p.hip![0] -= jc / 2; p.hip![1] -= jc / 2;
    this.joltKnee = jc;
    const drop = (legDrop(h0, k0) - legDrop(h0 - jc / 2, k0 + jc)) * Math.cos(p.spread);
    this.mesh.position.y -= drop;
    this.silhouette.position.y -= drop;
  }

  /**
   * Blade pitch that puts the greatsword's tip on the floor with the grip at height `y` (authored
   * rig) and the blade pointing at `yaw`. The root's lean tilts the blade with it, so take that back out.
   */
  private swordFloorPitch(yaw: number, y: number): number {
    return Math.asin(Math.min(1, (y + UPPER_LIFT) / HEAVY.sword!))
      - this.leanX * Math.cos(yaw) + this.leanZ * Math.sin(yaw);
  }

  /**
   * True once per sword swing, on the frame its tip slams into the floor; `out` gets the tip's
   * world position for the impact effects. Call after updateVisual.
   */
  consumeSlam(out: THREE.Vector3): boolean {
    if (!this.slamPending) return false;
    this.slamPending = false;
    out.set(SWORD_GRIP_X, 0, HEAVY.sword!);
    this.weaponPivot.updateMatrix();
    out.applyMatrix4(this.weaponPivot.matrix);
    this.mesh.updateMatrix();
    out.applyMatrix4(this.mesh.matrix);
    return true;
  }

  /** Where the greatsword's free (−x) hand goes: loose at the side while dragging, counterbalancing in a swing. */
  private swordOffHand(p: Pose, out: THREE.Vector3, dt: number): void {
    // Drag: the arm hangs loose a little out from the hip (balancing the weight on the right)
    // and swings gently opposite the left leg, nothing like the sprinter's chin-high pump.
    const a = Math.max(-1, Math.min(1, (p.hip![0] / Math.max(0.01, this.run) + 0.18) / 0.62)) * this.run;
    // The hand rides up a little at both ends of the swing (pendulum arc), more on the way forward,
    // so the wider swing bends the elbow instead of locking the arm straight.
    shoulderAt(p, -1, out).add(vOff.set(-0.08, -0.4 + Math.abs(a) * 0.06 + Math.max(0, a) * 0.04, 0.04 + a * 0.26));
    this.offW += (this.twistW - this.offW) * (1 - Math.exp(-dt * OFF_FOLLOW));
    const w = this.offW;
    if (w <= 0.001) return;
    // Swing and guard: the free arm counter-rotates against the blade, like a tennis forehand.
    // As the blade sweeps from front-left (−1.3) to back-right (2.3) the hand goes from out
    // front-left to back-left, and the reverse on the backhand. It never crosses the body.
    // Read off the blade only while the swing drives it: settling back, the blade passes ±π
    // behind the hero, where the wrap would throw the hand to the other side in one frame.
    if (this.swingT > 0 || this.guard) this.offPhi = -Math.PI / 2 - 0.5 * (wrapAngle(this.wYaw) - 0.5);
    const phi = this.offPhi;
    shoulderAt(p, -1, vOff).add(vClimb.set(OFF_REACH * Math.sin(phi), OFF_DROP, OFF_REACH * Math.cos(phi)));
    out.lerp(vOff, w);
  }

  /**
   * Dragged greatsword, once the body's pose is final: hang the grip from where the right shoulder
   * actually is (after hunch, twist and the hips turning into the run), so the arm stays locked
   * straight however the body moves, then tip the blade so its point stays on the floor. Done
   * after easing, or the tip lags each step. Fades in as the swing's torso twist dies away.
   */
  private hangSword(p: Pose): void {
    if (this.weapon.id !== 'sword' || this.swingT > 0 || this.guard) return;
    const w = 1 - this.twistW;
    if (w <= 0) return;
    const wp = this.weaponPivot;
    // The heave swings the arm back about the shoulder (+x rotation takes the hanging hand toward −z,
    // behind; same length, so the elbow stays locked).
    vOff.copy(SWORD_HANG).applyAxisAngle(vTugAxis, SWORD_HEAVE.tug * this.heave);
    shoulderAt(p, 1, vHang).add(vOff);
    // The hip bob raises the grip and the root's forward lean tips the trailing blade up.
    const gripH = vHang.y + (this.mesh.position.y - this.y);
    const floorPitch = Math.asin(Math.min(1, Math.max(0, gripH) / HEAVY.sword!))
      - this.leanX * Math.cos(this.wYaw) + this.leanZ * Math.sin(this.wYaw);
    wp.rotation.x = lerp(this.wPitch, floorPitch, w);
    wp.updateMatrix();
    vGrip.set(SWORD_GRIP_X, 0, 0).applyMatrix4(wp.matrix);
    wp.position.addScaledVector(vHang.sub(vGrip), w);
  }
}

if (import.meta.hot) {
  import.meta.hot.accept((mod) => {
    const p = (window as unknown as { game?: { player?: Player } }).game?.player;
    if (p && mod?.Player) Object.setPrototypeOf(p, mod.Player.prototype);
  });
}
