/**
 * Momentum (after Megabonk): keep moving and you get faster and hit harder; stop or get hit and it bleeds away.
 * Movement becomes the skill a player shows off, not just walking away from the crowd.
 *
 * A single value 0..1. It builds while walking, jumps on a dash and on landing a flip off a ledge,
 * drains fast when standing still and drops on taking a hit. Duo cards (cards.ts) hook into it.
 */
import type { Player } from './player';

/** Seconds of steady walking from 0 to full. */
export const MOMENTUM_BUILD_TIME = 3;
/** Per second lost while standing still (or rooted). */
export const MOMENTUM_DRAIN = 0.9;
/** Added by a dash / a flip landing. */
export const MOMENTUM_DASH = 0.2;
export const MOMENTUM_FLIP = 0.3;
/** Fraction kept after taking a hit. */
export const MOMENTUM_HIT_KEEP = 0.5;
/** "Full" for the duo cards: at or above this. */
export const MOMENTUM_FULL = 0.95;
/** Damage: +20 % across the meter, plus +10 % on top when full (max +30 %). */
export const MOMENTUM_DMG_LINEAR = 0.2;
export const MOMENTUM_DMG_FULL = 0.1;
/** Move speed bonus at full momentum (+30 %). */
export const MOMENTUM_SPEED = 0.3;

/** Does the hero hold duo card `id`? */
export const hasDuo = (p: Player, id: string): boolean => (p.cardStacks.get(id) ?? 0) > 0;

/**
 * Damage multiplier the hero's hits get from momentum `m` (0..1).
 * 1 = no bonus. Called on every hit the hero lands, so keep it cheap.
 */
export function momentumDamage(m: number): number {
  // Linear part: every bit of movement counts. Bonus at full: the HUD glow means "now you're strong".
  // Not quadratic on purpose: melee gets hit often, and a hit halves momentum.
  return 1 + MOMENTUM_DMG_LINEAR * m + (m >= MOMENTUM_FULL ? MOMENTUM_DMG_FULL : 0);
}

export class Momentum {
  value = 0;
  /** Seconds since the last time it was full; drives the HUD glow. */
  private wasFull = false;

  get full(): boolean {
    return this.value >= MOMENTUM_FULL;
  }

  reset(): void {
    this.value = 0;
    this.wasFull = false;
  }

  /** Called once a frame. `moving`: the hero walked (or dashed) this frame. Returns true the frame it fills up. */
  update(p: Player, dt: number, moving: boolean): boolean {
    const gain = hasDuo(p, 'slip') ? 2 : 1;
    if (moving) this.value = Math.min(1, this.value + (dt / MOMENTUM_BUILD_TIME) * gain);
    else this.value = Math.max(0, this.value - MOMENTUM_DRAIN * dt);
    const filled = this.full && !this.wasFull;
    this.wasFull = this.full;
    return filled;
  }

  add(v: number): void {
    this.value = Math.min(1, this.value + v);
  }

  /** The hero took a hit. Juggernaut keeps its momentum. */
  hurt(p: Player): void {
    if (!hasDuo(p, 'jugg')) this.value *= MOMENTUM_HIT_KEEP;
  }

  speedMul(): number {
    return 1 + MOMENTUM_SPEED * this.value;
  }

  damageMul(): number {
    return momentumDamage(this.value);
  }
}
