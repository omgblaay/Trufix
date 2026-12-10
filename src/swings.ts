import { UPPER_LIFT } from './hero';
import type { WeaponId } from './config';

/**
 * Keyframed swings for the war pole, twin knives, maul, axe and ember staff (the greatsword has
 * its own hand-tuned code in player.ts). Each swing is a pure function of t (0 at
 * the click → 1 when the swing is over), so the hit timing can be read off the same curves the
 * animation plays.
 *
 * Coordinates are the authored rig (pivot y without UPPER_LIFT), like the rest of player.ts.
 * Weapons are placed by where the main (+x, index 1) hand holds them, not by the pivot, so the
 * arm reach can be reasoned about directly: the right shoulder sits near (0.185, 0.82, 0.06)
 * and the arm is 0.47 long.
 */

/** A weapon (or knife) transform: pivot position plus yaw/pitch (Euler YXZ, − pitch = tip up). */
export interface Xf { x: number; y: number; z: number; yaw: number; pitch: number }

/** Everything a swing drives for one frame: the weapon and how the body moves with it. */
export interface SwingPose extends Xf {
  /** Torso turn (+ = right shoulder back). Replaces the yaw-driven twist. */
  twist: number;
  /** Extra torso hunch (− = arch back). */
  hunch: number;
  /** Extra knee bend (− = rise up). */
  crouch: number;
  /** Root step along the aim (m). */
  lunge: number;
  /** Leg split (+ = right foot forward). */
  stride: number;
  /** Whole-body spin about the vertical (rad), added to the root yaw. */
  spin: number;
  /** Root lean forward (rad, − = back). */
  lean: number;
  /** Squash (+) / stretch (−) of the whole body. */
  squash: number;
  /** Twin knives only: each knife's grip transform in the pivot frame (index 0 = −x hand). */
  knives: [Xf, Xf];
}

const xf = (): Xf => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0 });
export const newSwingPose = (): SwingPose => ({
  ...xf(), twist: 0, hunch: 0, crouch: 0, lunge: 0, stride: 0, spin: 0, lean: 0, squash: 0, knives: [xf(), xf()],
});

/** Seconds one swing takes, every move of the combo alike (capped at the weapon's cooldown by the caller, so rapid swings never cut each other off). */
export const SWING_TIME: Partial<Record<WeaponId, number>> = {
  pole: 0.3, knives: 0.16, hammer: 0.5, axe: 0.5, fireball: 0.34,
};

// ─── Curves ──────────────────────────────────────────────────
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
/** 0 → 1 as t goes a → b. */
const seg = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
const smooth = (t: number) => t * t * (3 - 2 * t);
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeIn = (t: number) => t * t;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Quadratic Bézier through a, m (at u = ½) and b: a curved path that still hits a known midpoint. */
const thru = (a: number, m: number, b: number, u: number) => {
  const c = 2 * m - (a + b) / 2;
  return (1 - u) * (1 - u) * a + 2 * u * (1 - u) * c + u * u * b;
};

/**
 * Out-and-back envelope for the thrusts: snaps out by `out`, holds until `hold`, then eases home.
 * The light weapons deal damage on the click, so the extension has to land within a frame or two.
 */
const strike = (t: number, out: number, hold: number) =>
  t < out ? easeOut(t / out) : t < hold ? 1 : 1 - smooth(seg(t, hold, 1));

/** A key pose given by the main hand: hand position and blade direction. */
interface Key { hx: number; hy: number; hz: number; yaw: number; pitch: number }

/**
 * Put the pivot so that `grip` (in the pivot's frame) lands on the hand position, with the
 * weapon turned by yaw/pitch (Euler YXZ, as the pivot uses).
 */
function place(out: Xf, grip: readonly [number, number, number], hx: number, hy: number, hz: number, yaw: number, pitch: number): void {
  const [gx, gy, gz] = grip;
  const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
  const ry = gy * cp - gz * sp, rz0 = gy * sp + gz * cp;
  out.x = hx - (gx * cy + rz0 * sy);
  out.y = hy - ry;
  out.z = hz - (-gx * sy + rz0 * cy);
  out.yaw = yaw;
  out.pitch = pitch;
}

function mixKey(a: Key, b: Key, u: number): Key {
  return { hx: lerp(a.hx, b.hx, u), hy: lerp(a.hy, b.hy, u), hz: lerp(a.hz, b.hz, u), yaw: lerp(a.yaw, b.yaw, u), pitch: lerp(a.pitch, b.pitch, u) };
}

function body(o: SwingPose, twist = 0, hunch = 0, crouch = 0, lunge = 0, stride = 0, lean = 0, squash = 0, spin = 0): void {
  o.twist = twist; o.hunch = hunch; o.crouch = crouch; o.lunge = lunge; o.stride = stride; o.lean = lean; o.squash = squash; o.spin = spin;
}

// ─── War pole: spear thrust ──────────────────────────────────
// Low guard with the left shoulder leading and the tip at the enemy's chest. The thrust turns the
// hips through (left shoulder back) so the rear hand drives the shaft forward; the front hand slides
// along the haft (player.ts places it), and the left foot steps in.
const POLE_GRIP = [0.28, 0, -0.05] as const;
const POLE_GUARD: Key = { hx: 0.2, hy: 0.52, hz: 0.0, yaw: -0.12, pitch: -0.12 };
/**
 * The pole's combo. Every move leaves from and returns to POLE_GUARD, so chaining them never snaps.
 * twist runs guard → extended; the rest are body offsets at full extension.
 */
interface PoleMove { thrust: Key; out: number; hold: number; twist: [number, number]; hunch: number; crouch: number; lunge: number; stride: number; lean: number }
const POLE_MOVES: PoleMove[] = [
  // Mid thrust: the hips turn through and the rear hand drives the shaft at the chest.
  { thrust: { hx: 0.08, hy: 0.62, hz: 0.38, yaw: -0.03, pitch: 0.02 }, out: 0.22, hold: 0.38, twist: [0.45, -0.1], hunch: 0.2, crouch: 0.16, lunge: 0.3, stride: -0.3, lean: 0.12 },
  // Overhand stab: the hands come up beside the head and drive the tip down into the target.
  { thrust: { hx: 0.12, hy: 0.9, hz: 0.32, yaw: -0.05, pitch: 0.34 }, out: 0.22, hold: 0.42, twist: [0.3, -0.2], hunch: 0.34, crouch: 0.06, lunge: 0.2, stride: -0.2, lean: 0.2 },
  // Lunge: a deep step in, low, with the arms fully out. The finisher, so it holds longest.
  { thrust: { hx: 0.04, hy: 0.58, hz: 0.42, yaw: -0.02, pitch: 0.06 }, out: 0.26, hold: 0.5, twist: [0.55, -0.25], hunch: 0.28, crouch: 0.34, lunge: 0.6, stride: -0.55, lean: 0.2 },
];
function pole(t: number, move: number, o: SwingPose): void {
  const m = POLE_MOVES[move % POLE_MOVES.length];
  const e = strike(t, m.out, m.hold);
  const k = mixKey(POLE_GUARD, m.thrust, e);
  place(o, POLE_GRIP, k.hx, k.hy, k.hz, k.yaw, k.pitch);
  body(o, lerp(m.twist[0], m.twist[1], e), m.hunch * e, m.crouch * e, m.lunge * e, m.stride * e, m.lean * e);
}

// ─── Twin knives: alternating cross-cuts ─────────────────────
// One hand cocks high and outside, then cuts down and across the front to low inside (the slash
// effect in game.ts draws the same diagonal), while the other hand chambers back to the chest.
const KNIFE_GUARD = (sx: number): Key => ({ hx: sx * 0.17, hy: 0.64, hz: 0.24, yaw: -sx * 0.25, pitch: -0.55 });
const KNIFE_COCK = (sx: number): Key => ({ hx: sx * 0.34, hy: 0.9, hz: 0.14, yaw: sx * 0.5, pitch: -1.2 });
const KNIFE_MID = (sx: number): Key => ({ hx: sx * 0.06, hy: 0.72, hz: 0.5, yaw: -sx * 0.2, pitch: -0.1 });
const KNIFE_END = (sx: number): Key => ({ hx: -sx * 0.18, hy: 0.5, hz: 0.34, yaw: -sx * 0.9, pitch: 0.45 });
const KNIFE_CHAMBER = (sx: number): Key => ({ hx: sx * 0.15, hy: 0.66, hz: 0.12, yaw: -sx * 0.4, pitch: -0.8 });
function setKnife(o: Xf, k: Key): void {
  o.x = k.hx; o.y = k.hy; o.z = k.hz; o.yaw = k.yaw; o.pitch = k.pitch;
}
/** Twin stab: both blades driven straight out at chest height, tips level. */
const KNIFE_STAB = (sx: number): Key => ({ hx: sx * 0.1, hy: 0.7, hz: 0.5, yaw: -sx * 0.08, pitch: -0.12 });
function knives(t: number, move: number, o: SwingPose): void {
  o.x = 0; o.y = 0; o.z = 0; o.yaw = 0; o.pitch = 0;
  if (move % 3 === 2) {
    // Finisher: both hands punch out together and hold a beat, the body dropping in behind them.
    const e = strike(t, 0.25, 0.5);
    setKnife(o.knives[0], mixKey(KNIFE_GUARD(-1), KNIFE_STAB(-1), e));
    setKnife(o.knives[1], mixKey(KNIFE_GUARD(1), KNIFE_STAB(1), e));
    body(o, 0, 0.2 * e, 0.14 * e, 0.18 * e, -0.12 * e, 0.14 * e, 0.06 * e);
    return;
  }
  // Move 0: the right (+x) hand cuts right → left; move 1: the left hand cuts back.
  const active = move % 3 === 0 ? 1 : 0;
  const sx = active === 0 ? -1 : 1;
  const cock = smooth(seg(t, 0, 0.15)), cut = smooth(seg(t, 0.15, 0.45)), home = smooth(seg(t, 0.45, 1));
  let k: Key;
  if (t < 0.15) k = mixKey(KNIFE_GUARD(sx), KNIFE_COCK(sx), cock);
  else if (t < 0.45) {
    const a = KNIFE_COCK(sx), m = KNIFE_MID(sx), b = KNIFE_END(sx);
    k = { hx: thru(a.hx, m.hx, b.hx, cut), hy: thru(a.hy, m.hy, b.hy, cut), hz: thru(a.hz, m.hz, b.hz, cut), yaw: thru(a.yaw, m.yaw, b.yaw, cut), pitch: thru(a.pitch, m.pitch, b.pitch, cut) };
  } else k = mixKey(KNIFE_END(sx), KNIFE_GUARD(sx), home);
  setKnife(o.knives[active], k);
  // The off hand pulls back while the other cuts, and comes back out with it.
  const ch = Math.sin(Math.PI * seg(t, 0, 0.8));
  setKnife(o.knives[1 - active], mixKey(KNIFE_GUARD(-sx), KNIFE_CHAMBER(-sx), ch));
  // Shoulder of the cutting hand goes back on the cock, then drives through.
  const drive = Math.sin(Math.PI * seg(t, 0.15, 0.8));
  body(o, sx * (0.2 * cock * (1 - cut) - 0.45 * drive), 0.12 * drive, 0.12 * drive, 0.1 * drive, 0, 0.1 * drive);
}

// ─── Thunder maul: overhead slam ─────────────────────────────
// Haul it up off the floor over the right shoulder, rise and arch back, hang for a beat at the top,
// then bring it down (accelerating) into the floor in front while dropping into a deep crouch.
const HAMMER_GRIP = [0.3, 0, 0] as const;
const HAMMER_HEAD = 1.05;
const HAMMER_RAISE = 0.38, HAMMER_HANG = 0.46, HAMMER_HIT = 0.62;
const HAMMER_TOP: Key = { hx: 0.04, hy: 1.08, hz: 0.0, yaw: 0.15, pitch: -2.55 };
const HAMMER_DOWN_Y = 0.48;
/** Pitch that puts the hammer head (half-height 0.15) on the floor with the hand at height y. */
const HAMMER_FLOOR = Math.asin((HAMMER_DOWN_Y + UPPER_LIFT - 0.15) / HAMMER_HEAD);
/**
 * Body numbers for the overhead slams. rise: knee bend at the top (− = up on the toes); arch: torso
 * bent back at the top; drop/lunge/squash: the crouch, step and squash at impact.
 */
interface SlamBody { rise: number; arch: number; drop: number; lunge: number; squash: number }
const SLAM: SlamBody = { rise: -0.05, arch: -0.22, drop: 0.45, lunge: 0.12, squash: 0.12 };
/** Finisher: up on the toes and stretched tall at the top, then a step in and a much deeper drop. */
const LEAP_SLAM: SlamBody = { rise: -0.3, arch: -0.32, drop: 0.65, lunge: 0.42, squash: 0.24 };

function hammer(t: number, move: number, o: SwingPose, from: Xf): void {
  const m = move % 3;
  if (m === 1) return hammerSweep(t, o, from);
  slam(t, m === 2 ? LEAP_SLAM : SLAM, o, from);
}

function slam(t: number, s: SlamBody, o: SwingPose, from: Xf): void {
  const stretch = -0.04 + s.rise * 0.2;
  if (t < HAMMER_RAISE) {
    // Pivot straight from wherever the maul was (usually the drag) to the top.
    const u = smooth(t / HAMMER_RAISE);
    const top = o; // reuse as scratch
    place(top, HAMMER_GRIP, HAMMER_TOP.hx, HAMMER_TOP.hy, HAMMER_TOP.hz, HAMMER_TOP.yaw, HAMMER_TOP.pitch);
    o.x = lerp(from.x, top.x, u); o.y = lerp(from.y, top.y, u); o.z = lerp(from.z, top.z, u);
    o.yaw = lerp(from.yaw, top.yaw, u); o.pitch = lerp(from.pitch, top.pitch, u);
    body(o, 0.15 * u, s.arch * u, s.rise * u, 0, 0, -0.12 * u, stretch * u);
    return;
  }
  if (t < HAMMER_HANG) {
    // Hang at the top, still creeping back: the anticipation that sells the weight.
    const u = seg(t, HAMMER_RAISE, HAMMER_HANG);
    place(o, HAMMER_GRIP, HAMMER_TOP.hx, HAMMER_TOP.hy + 0.02 * u, HAMMER_TOP.hz - 0.03 * u, HAMMER_TOP.yaw, HAMMER_TOP.pitch - 0.15 * u);
    body(o, 0.15, s.arch - 0.05 * u, s.rise, 0, 0, -0.12 - 0.03 * u, stretch);
    return;
  }
  if (t < HAMMER_HIT) {
    // The slam: ease-in so it falls faster and faster.
    const u = easeIn(seg(t, HAMMER_HANG, HAMMER_HIT));
    const hy = thru(HAMMER_TOP.hy + 0.02, 1.0, HAMMER_DOWN_Y, u);
    const hz = thru(HAMMER_TOP.hz - 0.03, 0.38, 0.34, u);
    place(o, HAMMER_GRIP, lerp(0.04, 0.05, u), hy, hz, lerp(0.15, 0.05, u), lerp(HAMMER_TOP.pitch - 0.15, HAMMER_FLOOR, u));
    body(o, lerp(0.15, 0, u), lerp(s.arch - 0.05, 0.55, u), lerp(s.rise, s.drop, u), s.lunge * u, -0.25 * u, lerp(-0.15, 0.3, u), lerp(stretch, s.squash, u));
    return;
  }
  // Impact: the head bounces a hair, then the body comes back up out of the crouch.
  const u = seg(t, HAMMER_HIT, 1);
  const bounce = Math.sin(Math.PI * seg(t, HAMMER_HIT, 0.76)) * 0.12;
  place(o, HAMMER_GRIP, 0.05, HAMMER_DOWN_Y + bounce * 0.3, 0.34, 0.05, HAMMER_FLOOR - bounce);
  const r = 1 - smooth(u);
  body(o, 0, 0.55 * r, s.drop * r, s.lunge * r, -0.25 * r, 0.3 * r, s.squash * Math.exp(-u * 10) * r);
}

// Side sweep: haul the maul back past the right hip, hang, then swing it flat across the front at
// waist height, the torso unwinding into it, and let the weight carry it round to the left.
const HS_RAISE = 0.32, HS_HANG = 0.4, HS_END = 0.62;
const HS_COCK: Key = { hx: 0.3, hy: 0.72, hz: -0.06, yaw: 2.2, pitch: -0.25 };
const HS_MID: Key = { hx: 0.1, hy: 0.66, hz: 0.42, yaw: 0, pitch: -0.1 };
const HS_DONE: Key = { hx: -0.06, hy: 0.6, hz: 0.3, yaw: -1.0, pitch: 0.1 };
function hammerSweep(t: number, o: SwingPose, from: Xf): void {
  if (t < HS_RAISE) {
    const u = smooth(t / HS_RAISE);
    place(o, HAMMER_GRIP, HS_COCK.hx, HS_COCK.hy, HS_COCK.hz, HS_COCK.yaw, HS_COCK.pitch);
    o.x = lerp(from.x, o.x, u); o.y = lerp(from.y, o.y, u); o.z = lerp(from.z, o.z, u);
    o.yaw = lerp(from.yaw, o.yaw, u); o.pitch = lerp(from.pitch, o.pitch, u);
    body(o, 0.55 * u, -0.08 * u, 0.12 * u, 0, 0.1 * u, -0.05 * u);
    return;
  }
  if (t < HS_HANG) {
    const u = seg(t, HS_RAISE, HS_HANG);
    place(o, HAMMER_GRIP, HS_COCK.hx, HS_COCK.hy, HS_COCK.hz - 0.03 * u, HS_COCK.yaw + 0.1 * u, HS_COCK.pitch);
    body(o, 0.55 + 0.08 * u, -0.08, 0.12, 0, 0.1, -0.05);
    return;
  }
  if (t < HS_END) {
    // Ease-in like the slam: the head gathers speed as it comes round.
    const u = easeIn(seg(t, HS_HANG, HS_END));
    const a = HS_COCK, m = HS_MID, b = HS_DONE;
    place(o, HAMMER_GRIP, thru(a.hx, m.hx, b.hx, u), thru(a.hy, m.hy, b.hy, u), thru(a.hz - 0.03, m.hz, b.hz, u),
      lerp(a.yaw + 0.1, b.yaw, u), thru(a.pitch, m.pitch, b.pitch, u));
    body(o, lerp(0.63, -0.55, u), lerp(-0.08, 0.2, u), lerp(0.12, 0.32, u), 0.15 * u, lerp(0.1, -0.25, u), lerp(-0.05, 0.15, u), 0.06 * u);
    return;
  }
  // Follow through: the head sags toward the floor on the left while the body comes back up.
  const u = smooth(seg(t, HS_END, 1)), r = 1 - u;
  place(o, HAMMER_GRIP, HS_DONE.hx, lerp(HS_DONE.hy, HAMMER_DOWN_Y, u), HS_DONE.hz, HS_DONE.yaw - 0.2 * u, lerp(HS_DONE.pitch, 0.6, u));
  body(o, -0.55 * r, 0.2 * r, 0.32 * r, 0.15 * r, -0.25 * r, 0.15 * r);
}

// ─── Whirl axe: full-body spins ──────────────────────────────
// Coil, then the whole hero spins a full turn with both hands together at the end of the haft and
// the head flung out, and follows through. Three variations: a flat spin to the right (the blade's
// yaw runs downward), a backhand spin the other way, and a rising spin that starts low and ends
// with the axe swept up high.
const AXE_GRIP = [0.32, 0, 0] as const;
const AXE_COIL = 0.25, AXE_SPIN_END = 0.8;
/** turn: body spin over the move (rad, − = clockwise from above). Crouch runs coil → spin. */
interface AxeMove { coil: Key; out: Key; follow: Key; turn: number; coilTwist: number; outTwist: number; coilCrouch: number; spinCrouch: number }
const AXE_MOVES: AxeMove[] = [
  {
    coil: { hx: 0.3, hy: 0.58, hz: 0.0, yaw: 2.1, pitch: 0.12 },
    out: { hx: 0.12, hy: 0.6, hz: 0.34, yaw: 1.0, pitch: 0.08 },
    follow: { hx: 0.02, hy: 0.56, hz: 0.36, yaw: 0.3, pitch: 0.12 },
    turn: -Math.PI * 2, coilTwist: 0.6, outTwist: -0.2, coilCrouch: 0.25, spinCrouch: 0.25,
  },
  // Backhand: the axe wound across the chest to the left, then a full turn the other way.
  {
    coil: { hx: -0.04, hy: 0.6, hz: 0.26, yaw: -1.7, pitch: 0.12 },
    out: { hx: 0.22, hy: 0.6, hz: 0.32, yaw: -0.8, pitch: 0.08 },
    follow: { hx: 0.24, hy: 0.56, hz: 0.3, yaw: -0.25, pitch: 0.12 },
    turn: Math.PI * 2, coilTwist: -0.55, outTwist: 0.25, coilCrouch: 0.25, spinCrouch: 0.25,
  },
  // Rising: sink deep with the head low behind, then stand up through the turn, the blade climbing.
  {
    coil: { hx: 0.3, hy: 0.48, hz: 0.0, yaw: 2.1, pitch: 0.3 },
    out: { hx: 0.12, hy: 0.8, hz: 0.3, yaw: 1.0, pitch: -0.35 },
    follow: { hx: 0.04, hy: 0.84, hz: 0.28, yaw: 0.3, pitch: -0.45 },
    turn: -Math.PI * 2, coilTwist: 0.6, outTwist: -0.2, coilCrouch: 0.48, spinCrouch: -0.12,
  },
];
function axe(t: number, move: number, o: SwingPose, from: Xf): void {
  const m = AXE_MOVES[move % AXE_MOVES.length];
  if (t < AXE_COIL) {
    const u = smooth(t / AXE_COIL);
    place(o, AXE_GRIP, m.coil.hx, m.coil.hy, m.coil.hz, m.coil.yaw, m.coil.pitch);
    o.x = lerp(from.x, o.x, u); o.y = lerp(from.y, o.y, u); o.z = lerp(from.z, o.z, u);
    o.yaw = lerp(from.yaw, o.yaw, u); o.pitch = lerp(from.pitch, o.pitch, u);
    body(o, m.coilTwist * u, 0.15 * u, m.coilCrouch * u, 0, 0, 0.05 * u);
    return;
  }
  if (t < AXE_SPIN_END) {
    // The arms whip the axe out over the first part of the turn while the torso unwinds.
    const whip = easeOut(seg(t, AXE_COIL, AXE_COIL + 0.2));
    const k = mixKey(m.coil, m.out, whip);
    place(o, AXE_GRIP, k.hx, k.hy, k.hz, k.yaw, k.pitch);
    const spin = m.turn * smooth(seg(t, AXE_COIL, AXE_SPIN_END));
    body(o, lerp(m.coilTwist, m.outTwist, whip), 0.12, lerp(m.coilCrouch, m.spinCrouch, whip), 0, 0, 0.05, 0, spin);
    return;
  }
  const u = smooth(seg(t, AXE_SPIN_END, 1));
  const k = mixKey(m.out, m.follow, u);
  place(o, AXE_GRIP, k.hx, k.hy, k.hz, k.yaw, k.pitch);
  const r = 1 - u;
  body(o, m.outTwist * r, 0.12 * r, m.spinCrouch * r, 0, 0, 0.05 * r, 0, m.turn);
}

// ─── Ember wand: three sweeping casts ────────────────────────
// Three sword-like arcs, cycled on each attack: forehand sweep, backhand sweep and an overhead
// chop. The fireball leaves as the glowing head crosses the aim line at FB_HIT.
const WAND_GRIP = [0.32, 0, 0.02] as const;
const FB_WIND = 0.2, FB_HIT = 0.4, FB_FOLLOW = 0.62;
const WAND_REST: Key = { hx: 0.18, hy: 0.62, hz: 0.2, yaw: 0.55, pitch: -0.2 };
interface WandMove { cock: Key; mid: Key; end: Key; wind: number; drive: number }
const WAND_MOVES: WandMove[] = [
  // Forehand: cock back over the right shoulder, sweep across to the left.
  {
    cock: { hx: 0.34, hy: 0.76, hz: 0.02, yaw: 1.65, pitch: -0.4 },
    mid: { hx: 0.04, hy: 0.66, hz: 0.42, yaw: 0, pitch: -0.02 },
    end: { hx: -0.08, hy: 0.58, hz: 0.3, yaw: -0.95, pitch: 0.18 },
    wind: 0.52, drive: -0.48,
  },
  // Backhand: chamber across the chest, cut back to the right.
  {
    cock: { hx: -0.02, hy: 0.72, hz: 0.18, yaw: -1.25, pitch: -0.45 },
    mid: { hx: 0.12, hy: 0.64, hz: 0.42, yaw: 0, pitch: -0.02 },
    end: { hx: 0.3, hy: 0.58, hz: 0.28, yaw: 1.05, pitch: 0.18 },
    wind: -0.5, drive: 0.46,
  },
  // Overhead: raise it high, then chop down through the centre.
  {
    cock: { hx: 0.28, hy: 0.94, hz: 0, yaw: 0.55, pitch: -1.45 },
    mid: { hx: 0.1, hy: 0.72, hz: 0.4, yaw: 0.05, pitch: -0.18 },
    end: { hx: 0, hy: 0.5, hz: 0.3, yaw: -0.4, pitch: 0.55 },
    wind: 0.35, drive: -0.4,
  },
];
function fireball(t: number, move: number, o: SwingPose): void {
  const m = WAND_MOVES[move % WAND_MOVES.length];
  let k: Key;
  if (t < FB_WIND) k = mixKey(WAND_REST, m.cock, smooth(t / FB_WIND));
  else if (t < FB_HIT) k = mixKey(m.cock, m.mid, easeOut(seg(t, FB_WIND, FB_HIT)));
  else if (t < FB_FOLLOW) k = mixKey(m.mid, m.end, easeOut(seg(t, FB_HIT, FB_FOLLOW)));
  else k = mixKey(m.end, WAND_REST, smooth(seg(t, FB_FOLLOW, 1)));
  place(o, WAND_GRIP, k.hx, k.hy, k.hz, k.yaw, k.pitch);
  // The torso winds back with the wand, then drives the sweep through and settles.
  const wind = smooth(seg(t, 0, FB_WIND)) * (1 - smooth(seg(t, FB_WIND, FB_HIT)));
  const drive = smooth(seg(t, FB_WIND, FB_HIT)) * (1 - smooth(seg(t, FB_FOLLOW, 1)));
  body(o, m.wind * wind + m.drive * drive, 0.07 * wind + 0.12 * drive, 0.1 * wind + 0.08 * drive,
    0.1 * drive, 0.1 * wind - 0.06 * drive, 0.07 * drive);
}

type SwingFn = (t: number, move: number, out: SwingPose, from: Xf) => void;
const SWINGS: Partial<Record<WeaponId, SwingFn>> = { pole, knives, hammer, axe, fireball };

/** How many moves each keyframed weapon's combo has (the greatsword's live in player.ts). */
const MOVES: Partial<Record<WeaponId, number>> = {
  pole: POLE_MOVES.length, knives: 3, hammer: 3, axe: AXE_MOVES.length, fireball: WAND_MOVES.length,
};
export const moveCount = (id: WeaponId) => MOVES[id] ?? 1;

/** Seconds of hesitation (past the point the next attack was ready) after which a combo starts over. */
export const COMBO_RESET = 0.5;

/**
 * Which move of a combo the next attack plays. prev is the move just played (−1 before the
 * first swing), count the weapon's number of moves, and late how long after the weapon was
 * ready again this attack came (≤ 0 while the button is held). Measuring from "ready" rather
 * than from the last click keeps the window fair for slow weapons: the maul's 1.1 s cooldown
 * would otherwise eat a flat window whole. After the finisher it loops back to the opener.
 */
export function nextCombo(prev: number, count: number, late: number): number {
  if (prev < 0 || late > COMBO_RESET) return 0;
  return (prev + 1) % count;
}

/** True for the weapons animated here. */
export const hasSwing = (id: WeaponId) => SWINGS[id] !== undefined;

/**
 * Pose at swing time t (0..1) of combo move `move`. `from` is where the weapon pivot was when the
 * swing started, so the heavy windups lift it from wherever it actually was. Light weapons at
 * t = 1 are in guard (the same guard for every move, so a combo never snaps between moves).
 */
export function swingPose(id: WeaponId, t: number, move: number, from: Xf, out: SwingPose): void {
  SWINGS[id]!(Math.min(1, t), Math.max(0, move), out, from);
}

/** Fraction of the swing at which move `move` lands (0 for moves that hit on the click). */
export function swingImpact(id: WeaponId, move: number): number {
  const m = IMPACT[id];
  return m ? m[Math.max(0, move) % m.length] : 0;
}

/**
 * First t at which `test` holds for the pose, scanning from t0: where a blade first crosses the
 * front, read off the same curves the animation plays.
 */
function firstPose(fn: SwingFn, move: number, t0: number, test: (o: SwingPose) => boolean, fallback: number): number {
  const o = newSwingPose(), from = xf();
  for (let t = t0; t <= 1; t += 0.001) {
    fn(t, move, o, from);
    if (test(o)) return t;
  }
  return fallback;
}
/** The spinning axe lands when body spin + arm yaw crosses 0 (either way round). */
const axeImpact = (move: number) => {
  const first = AXE_MOVES[move].coil.yaw;
  return firstPose(axe, move, AXE_COIL, (o) => Math.sign(o.spin + o.yaw) !== Math.sign(first), AXE_SPIN_END);
};

const IMPACT: Partial<Record<WeaponId, number[]>> = {
  hammer: [HAMMER_HIT, firstPose(hammer, 1, HS_HANG, (o) => o.yaw <= 0, HS_END), HAMMER_HIT],
  axe: AXE_MOVES.map((_, i) => axeImpact(i)),
  fireball: WAND_MOVES.map(() => FB_HIT),
};
