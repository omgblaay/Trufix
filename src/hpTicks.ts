/**
 * HP bar tick scale. Two layers of lines over the bar:
 *   minor — short, faint, every `minor` HP
 *   major — full height, darker, every `major` HP (always minor × 10)
 * Steps are powers of ten (10/100, 100/1000, 1000/10000 …). Which pair is used
 * is decided from how many screen pixels one minor step would take on the bar,
 * so the switch point follows the bar's real width (52vw, capped at 600px).
 *
 * Tune it at /hpticks.html (dev only).
 */
export interface TickScale { minor: number; major: number; }

/** HUD bar: smallest gap between two minor lines, in CSS px, before they turn to mush. */
export const MIN_MINOR_GAP_PX = 8;
/**
 * World bars over units (hpbar.ts): same rule, but measured in render pixels
 * (1 render px = PIXEL_SCALE screen px). Their minor lines are 1 render px wide,
 * so 3 means two lines of bar between every mark.
 */
export const WORLD_MIN_MINOR_GAP_RPX = 3;

export function hpTickScale(maxHp: number, barPx: number, minGapPx = MIN_MINOR_GAP_PX): TickScale {
  // HUD hidden (clientWidth 0) → assume the desktop width rather than jumping to a huge step.
  const px = barPx > 0 ? barPx : 600;
  if (!(maxHp > 0)) return { minor: 10, major: 100 };
  // Smallest power of ten whose on-screen gap is wide enough. A loop, not log10,
  // so exact boundaries (e.g. gap == minGapPx) don't wobble on float rounding.
  let minor = 10;
  while ((minor / maxHp) * px < minGapPx) minor *= 10;
  return { minor, major: minor * 10 };
}

/** Writes the two CSS periods (as % of the bar) onto the tick layers. */
export function applyHpTicks(minorEl: HTMLElement, majorEl: HTMLElement, maxHp: number, s: TickScale): void {
  minorEl.style.setProperty('--tick10', `${(s.minor / maxHp) * 100}%`);
  majorEl.style.setProperty('--tick100', `${(s.major / maxHp) * 100}%`);
}
