import { THIGH, SHIN } from './hero';

/**
 * The run cycle. Each leg spends a short slice of the cycle planted and the rest swinging.
 *
 * Stance is solved, not authored: the hips ride one smooth bob (lowest as each foot passes
 * under them, highest mid-flight), the sole slides back at exactly ground speed, and two-bone
 * IK finds the thigh pitch and knee fold that keep it there. So the planted foot never skates
 * or sinks, and the knee cushions each landing on its own.
 *
 * Swing is authored as key poses (a sprint is lopsided: the heel kicks up behind, the knee
 * drives through high, the leg reaches and paws back), joined by a time-aware cubic spline
 * whose first and last pieces leave and meet the IK stance with matching speed, so there is
 * no kink at toe-off or touch-down.
 *
 * t ∈ [0, 1) is one leg's phase: 0 is mid-stance (foot under the hip), and the other leg runs
 * half a cycle behind. hip is thigh pitch (rad, + = back), knee is fold (rad, + = shin back).
 */

/**
 * walkT advance per second at RUN_SPEED (one cycle per 2π): 3.3 steps a second, 1.6 u a step
 * (about 2.5 leg lengths, a fast run's ratio). REACH/PUSH are derived from it below.
 */
export const CADENCE = 10.5;
/** Ground speed the stance is tuned for (the base moveSpeed in player.ts). */
export const RUN_SPEED = 5.4;

/**
 * How a run at `speed` splits into cadence and stride, as fractions of the RUN_SPEED gait. Runners
 * speed up by taking both longer and quicker steps, so each takes the square root of the ratio;
 * their product is the ratio itself, which keeps the planted foot sliding back at ground speed.
 */
export function gaitScale(speed: number): { cadence: number; stride: number } {
  const r = Math.min(1.8, Math.max(0, speed / RUN_SPEED));
  const s = Math.sqrt(r);
  return { cadence: s, stride: s };
}
/** Foot planted from LAND through 0 to TOE_OFF. A longer contact than a sprint reads as weight. */
const LAND = 0.925, TOE_OFF = 0.075;
/**
 * Sole ahead of the hip at touch-down and behind it at toe-off; their sum is the ground covered in
 * stance, sized so the sole slides back at exactly RUN_SPEED.
 */
const REACH = (RUN_SPEED * 2 * Math.PI / CADENCE) * (1 - LAND + TOE_OFF) / 2, PUSH = REACH;
/**
 * Hip-to-sole height as a foot passes under (lowest point), and how much higher the hips float
 * mid-flight. Standing is 0.7; a runner's hips sink only a little at mid-stance (the knee flexes
 * ~0.7 rad there, not the ~1.2 of a crouch-run), so the body rides tall.
 */
const MID_DROP = 0.62, BOB = 0.045;
/** Ankle to sole. */
const SOLE = 0.04;

/** Swing key poses between toe-off and touch-down. */
const SWING: { t: number; hip: number; knee: number }[] = [
  { t: 0.17, hip: 0.5, knee: 0.85 }, // follow-through behind after push-off
  { t: 0.3, hip: 0.3, knee: 1.6 }, // heel lifting up behind
  { t: 0.43, hip: -0.25, knee: 1.75 }, // passing: leg folded, knee coming through
  { t: 0.56, hip: -0.78, knee: 1.35 }, // knee up in front, shin hanging under it
  { t: 0.68, hip: -0.85, knee: 0.8 }, // shin swinging out
  { t: 0.79, hip: -0.68, knee: 0.4 }, // reach: leg out in front
  { t: 0.87, hip: -0.55, knee: 0.36 }, // pawing back to meet the ground moving
];

const out = { hip: 0, knee: 0 };

/** Hip-to-sole height at gait phase t (both legs): lowest at t = 0 and 0.5, as each foot passes under. */
export function hipDrop(t: number): number {
  return MID_DROP + BOB * 0.5 * (1 - Math.cos(4 * Math.PI * t));
}

/** Planted leg at phase t: the sole slides from REACH ahead to PUSH behind (both × stride); IK does the rest. */
function stance(t: number, o: { hip: number; knee: number }, stride = 1): void {
  const s = ((t - LAND + 1) % 1) / (1 - LAND + TOE_OFF); // 0 at touch-down → 1 at toe-off
  const behind = (-REACH + (REACH + PUSH) * s) * stride;
  const down = hipDrop(t) - SOLE;
  const d = Math.min(Math.hypot(behind, down), (THIGH + SHIN) * 0.9999); // hip to ankle; straight if out of reach
  o.knee = Math.PI - Math.acos((THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN));
  const lean = Math.acos(Math.min(1, (THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d)));
  o.hip = Math.atan2(behind, down) - lean; // thigh ahead of the hip-to-ankle line, shin folding back behind it
}

// Swing spline knots, from toe-off to the next touch-down (times unwrapped, so LAND is 0.91, not −0.09).
// End tangents are the stance's own velocity there, so the leg leaves and meets the ground without a jolt.
type Knot = { t: number; hip: number; knee: number; dh: number; dk: number };
function buildKnots(stride: number): Knot[] {
  const a = { hip: 0, knee: 0 }, b = { hip: 0, knee: 0 }, e = 1e-4;
  stance(TOE_OFF, a, stride); stance(TOE_OFF - e, b, stride);
  const first: Knot = { t: TOE_OFF, hip: a.hip, knee: a.knee, dh: (a.hip - b.hip) / e, dk: (a.knee - b.knee) / e };
  stance(LAND, a, stride); stance(LAND + e, b, stride);
  const last: Knot = { t: LAND, hip: a.hip, knee: a.knee, dh: (b.hip - a.hip) / e, dk: (b.knee - a.knee) / e };
  // Swing keys open up with the stride: a longer step swings the thigh further both ways.
  const ks: Knot[] = [first, ...SWING.map((k) => ({ t: k.t, hip: k.hip * (0.4 + 0.6 * stride), knee: k.knee, dh: 0, dk: 0 })), last];
  // Interior tangents from the neighbours, divided by real time between them: uneven key spacing then
  // can't make the leg speed up or slow down abruptly as it passes a key.
  for (let i = 1; i < ks.length - 1; i++) {
    const p = ks[i - 1], n = ks[i + 1], dt = n.t - p.t;
    ks[i].dh = (n.hip - p.hip) / dt;
    ks[i].dk = (n.knee - p.knee) / dt;
  }
  return ks;
}
/** Knot sets by stride, quantised to 0.05 (the speed only takes a handful of values in a run). */
const knotCache = new Map<number, Knot[]>();
function knotsFor(stride: number): Knot[] {
  const q = Math.round(stride * 20) / 20;
  let ks = knotCache.get(q);
  if (!ks) knotCache.set(q, (ks = buildKnots(q)));
  return ks;
}

function hermite(a: number, ma: number, b: number, mb: number, h: number, u: number): number {
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * h * ma + (-2 * u3 + 3 * u2) * b + (u3 - u2) * h * mb;
}

/** Leg pose at phase t for a stride scale (gaitScale). Reuses one result object: read it before sampling the other leg. */
export function sprintLeg(t: number, stride = 1): { hip: number; knee: number } {
  t -= Math.floor(t);
  const q = Math.round(stride * 20) / 20;
  if (t >= LAND || t <= TOE_OFF) {
    stance(t, out, q);
    return out;
  }
  const knots = knotsFor(q);
  let i = 0;
  while (knots[i + 1].t < t) i++;
  const a = knots[i], b = knots[i + 1], h = b.t - a.t, u = (t - a.t) / h;
  out.hip = hermite(a.hip, a.dh, b.hip, b.dh, h, u);
  out.knee = hermite(a.knee, a.dk, b.knee, b.dk, h, u);
  return out;
}

/** Hip height at gait phase t relative to standing (hip-to-sole drop `rest`). */
export function sprintHipOffset(t: number, rest: number): number {
  return hipDrop(t) - rest;
}
