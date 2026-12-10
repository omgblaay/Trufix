// FROZEN HISTORICAL SNAPSHOT — reconstructed from Claude Code session logs (see versions/data.ts).
// Do not edit to match the game; it documents how this module looked at that version.
import { legDrop } from './hero_v04';

/**
 * A sprint cycle authored as key poses rather than sine waves, because a sprint is
 * lopsided: the foot is on the ground for only a short slice of the cycle, the back
 * shin folds up past horizontal, and the thigh comes through high and reaches forward
 * nearly straight. A sine can't make those shapes.
 *
 * t ∈ [0, 1) is one leg's phase: 0 is mid-stance (foot under the hip), and the other
 * leg runs half a cycle behind. hip is thigh pitch (rad, + = back), knee is fold (rad).
 */
const KEYS: { t: number; hip: number; knee: number }[] = [
  { t: 0.0, hip: -0.05, knee: 0.38 }, // mid-stance, knee soaking up the landing
  { t: 0.1, hip: 0.42, knee: 0.25 }, // toe-off: leg driven straight out behind
  { t: 0.2, hip: 0.55, knee: 1.05 }, // trailing leg, heel starting to lift
  { t: 0.32, hip: 0.25, knee: 2.0 }, // heel kicks up toward the seat
  { t: 0.45, hip: -0.4, knee: 1.75 }, // passing: folded leg, knee driving forward
  { t: 0.6, hip: -0.9, knee: 0.95 }, // knee high, shin unfolding
  { t: 0.72, hip: -0.82, knee: 0.22 }, // reach: leg long and almost straight
  { t: 0.85, hip: -0.48, knee: 0.18 }, // pawing back to meet the ground
  { t: 0.92, hip: -0.32, knee: 0.34 }, // touch-down
];
/** The slice of each leg's cycle with its foot planted (wraps through t = 0). */
const LAND = 0.88, TOE_OFF = 0.1;

const out = { hip: 0, knee: 0 };

/** Sample the cycle with periodic Catmull-Rom, so the poses flow through each other without kinks. */
export function sprintLeg(t: number): { hip: number; knee: number } {
  t -= Math.floor(t);
  const n = KEYS.length;
  let i = n - 1;
  while (KEYS[i].t > t) i--;
  const k0 = KEYS[(i - 1 + n) % n], k1 = KEYS[i], k2 = KEYS[(i + 1) % n], k3 = KEYS[(i + 2) % n];
  const t1 = k1.t, t2 = i + 1 < n ? k2.t : 1;
  const u = (t - t1) / (t2 - t1);
  out.hip = cr(k0.hip, k1.hip, k2.hip, k3.hip, u);
  out.knee = cr(k0.knee, k1.knee, k2.knee, k3.knee, u);
  return out;
}

function cr(a: number, b: number, c: number, d: number, u: number): number {
  const u2 = u * u, u3 = u2 * u;
  return 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (3 * b - a - 3 * c + d) * u3);
}

const dropAt = (t: number) => {
  const l = sprintLeg(t);
  return legDrop(l.hip, l.knee);
};

/**
 * Hip height for leg 0 at phase t (leg 1 at t + 0.5), relative to standing hip height `rest`.
 * While a foot is planted the hips sit exactly where that leg puts them, so the sole
 * stays on the floor. In the air between steps they glide from the toe-off height to the
 * touch-down height on a small hop, so both feet visibly leave the ground.
 */
export function sprintHipOffset(t: number, rest: number, hop: number): number {
  t -= Math.floor(t);
  // Fold to one step: s ∈ [0, 0.5); the planted leg is leg 0 near s = 0, leg 1 near s = 0.5.
  const s = t % 0.5;
  const legT = t < 0.5 ? t : t - 0.5; // phase of whichever leg is landing / pushing off in this half
  if (legT <= TOE_OFF) return dropAt(legT) - rest;
  if (legT >= LAND - 0.5) return dropAt(legT + 0.5) - rest; // the other leg has already touched down
  const from = dropAt(TOE_OFF) - rest, to = dropAt(LAND) - rest;
  const f = (s - TOE_OFF) / (LAND - 0.5 - TOE_OFF);
  return from + (to - from) * f + hop * Math.sin(f * Math.PI);
}
