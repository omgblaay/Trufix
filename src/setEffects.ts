/**
 * Set biome effects (the 4-piece line of every set) and biome resonance.
 *
 * Resonance: 2+ pieces of a set, standing in one of that set's biomes → +10 % damage and the
 * set's 4-piece effect from 2 pieces. On a mixed level it switches on and off as you cross regions.
 *
 * Game calls in from damageEnemy (dmgMul, sureCrit, leechMul, onHit, onKill), damagePlayer
 * (onHurt) and the play loop (update). Effects read the weapon kind from DamageOpts.src.
 */
import * as THREE from 'three';
import type { DamageOpts, Game } from './game';
import type { Enemy } from './enemies';
import { SETS, RESONANCE_DAMAGE } from './sets';
import { SLOTS } from './loot';
import { styleOf, type Style } from './config';

/** Set ids, for readable checks. */
const QUARRY = 0, FROST = 1, CINDER = 2, MOSS = 3, HOLLOW = 4, WARLORD = 5, STORM = 6, RAVEN = 7, BLOOD = 8, ABYSS = 9;

const v = new THREE.Vector3();

/** The weapon family a hit came from; spells and other sources have none. */
function kindOf(o: DamageOpts): Style | null {
  if (!o.src || o.spell) return null;
  return styleOf(o.src);
}

interface Rift { x: number; y: number; z: number; t: number; fx: number }

export class SetEffects {
  /** Pieces worn, by set id. */
  readonly counts: number[] = SETS.map(() => 0);
  /** Resonating sets, by id. */
  readonly resonant: boolean[] = SETS.map(() => false);
  /** Whose 4-piece effect is live (4 pieces, or 2 while resonating). */
  readonly on: boolean[] = SETS.map(() => false);

  private clock = 0;
  private warlordN = 0;
  private stormN = 0;
  private stillT = 0;
  private lastX = 0;
  private lastZ = 0;
  private wasDashing = false;
  private pulseT = 0;
  private rifts: Rift[] = [];
  /** Per foe: frost chill stacks and when Ravenshot's mark runs out. */
  private frost = new WeakMap<Enemy, { n: number; until: number }>();
  private mark = new WeakMap<Enemy, number>();

  get anyResonant(): boolean {
    return this.resonant.some(Boolean);
  }

  /** Rooted by Mossguard: still long enough with the effect on. */
  get rooted(): boolean {
    return this.on[MOSS] && this.stillT >= 1;
  }

  clear(): void {
    this.rifts = [];
    this.stillT = 0;
  }

  update(g: Game, dt: number): void {
    const p = g.player;
    this.clock += dt;

    // Counts and resonance, from what is worn and the region underfoot.
    this.counts.fill(0);
    for (const s of SLOTS) { const id = p.gear[s]?.setId; if (id !== undefined) this.counts[id]++; }
    const w = g.world, cx = Math.floor(p.pos.x), cz = Math.floor(p.pos.z);
    const here = w.inBounds(cx, cz) ? w.biomeAt(w.idx(cx, cz)).id : null;
    const was = this.anyResonant;
    for (let i = 0; i < SETS.length; i++) {
      const b = SETS[i].biome, n = this.counts[i];
      this.resonant[i] = n >= 2 && (here === b.a || here === b.b);
      this.on[i] = n >= 4 || this.resonant[i];
    }
    if (!was && this.anyResonant) {
      const id = this.resonant.indexOf(true);
      g.fx.number(v.set(p.pos.x, p.y + 2, p.pos.z), `${SETS[id].name} resonates`, '#9ff0ff');
      g.fx.ring(p.pos.x, p.y, p.pos.z, 1.2, 0x9ff0ff, 0.4);
    }

    // Mossguard: standing still takes root.
    const moved = Math.hypot(p.pos.x - this.lastX, p.pos.z - this.lastZ);
    this.lastX = p.pos.x; this.lastZ = p.pos.z;
    const rootedBefore = this.rooted;
    this.stillT = moved < 0.002 && !p.dashing ? this.stillT + dt : 0;
    if (this.rooted) {
      p.heal(p.stats.maxHp * 0.02 * dt);
      if (!rootedBefore) g.fx.ring(p.pos.x, p.y, p.pos.z, 1, 0x7cd64a, 0.4);
    }

    // Bloodsworn: low HP sets nearby foes burning.
    this.pulseT -= dt;
    if (this.pulseT <= 0) {
      this.pulseT = 0.5;
      if (this.on[BLOOD] && p.hp < p.stats.maxHp * 0.4) {
        g.fx.ring(p.pos.x, p.y, p.pos.z, 2.2, 0xff3b3b, 0.3);
        for (const e of g.enemies) {
          if (e.dead || Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) > 2.2) continue;
          e.burnT = Math.max(e.burnT, 1);
          e.burnDps = Math.max(e.burnDps, 6 * p.stats.damageMult * g.procScale);
        }
      }
    }

    // Abyssal Crown: a dash opens a rift where it began.
    if (p.dashing && !this.wasDashing && this.on[ABYSS]) this.rifts.push({ x: p.pos.x, y: p.y, z: p.pos.z, t: 2, fx: 0 });
    this.wasDashing = p.dashing;
    for (let i = this.rifts.length - 1; i >= 0; i--) {
      const r = this.rifts[i];
      if ((r.t -= dt) <= 0) { this.rifts.splice(i, 1); continue; }
      if ((r.fx -= dt) <= 0) { r.fx = 0.25; g.fx.ring(r.x, r.y, r.z, 2.6, 0x9a3dff, 0.3); }
      for (const e of g.enemies) {
        if (e.dead || e.def.boss) continue;
        const dx = r.x - e.pos.x, dz = r.z - e.pos.z, d = Math.hypot(dx, dz);
        if (d > 2.6 || d < 0.3) continue;
        // knock decays ~9/s, so this settles at ~2.8 u/s inward.
        e.knock.x += (dx / d) * 25 * dt;
        e.knock.z += (dz / d) * 25 * dt;
      }
    }
  }

  /** Damage multiplier on a hit: resonance, Ravenshot's mark. */
  dmgMul(e: Enemy): number {
    let m = this.anyResonant ? 1 + RESONANCE_DAMAGE : 1;
    if ((this.mark.get(e) ?? 0) > this.clock) m *= 1.25;
    return m;
  }

  /** Warlord: every 4th melee weapon hit always crits. */
  sureCrit(o: DamageOpts): boolean {
    return this.on[WARLORD] && !o.noProc && !o.noCrit && kindOf(o) === 'melee' && ++this.warlordN % 4 === 0;
  }

  /** Bloodsworn: lifesteal ×2 below 40 % HP. */
  leechMul(g: Game): number {
    return this.on[BLOOD] && g.player.hp < g.player.stats.maxHp * 0.4 ? 2 : 1;
  }

  /** After a proc-able hit lands (the foe may already be dead). */
  onHit(g: Game, e: Enemy, crit: boolean, o: DamageOpts): void {
    const kind = kindOf(o), p = g.player;
    if (this.on[QUARRY] && kind === 'melee' && !e.dead && g.rng.chance(0.15)) {
      e.stunT = Math.max(e.stunT, e.def.boss ? 0.15 : 0.5);
      g.fx.burst(v.set(e.pos.x, e.y + 0.3, e.pos.z), 0x9a8f80, 6, 3, 0.4);
    }
    if (this.on[FROST] && kind === 'ranged' && !e.dead) {
      const f = this.frost.get(e);
      const n = f && f.until > this.clock ? f.n + 1 : 1;
      this.frost.set(e, { n: n >= 3 ? 0 : n, until: this.clock + 2 });
      g.spells.chill(e, 2, e.def.boss ? 0.9 : 0.8);
      if (n >= 3) {
        e.stunT = Math.max(e.stunT, e.def.boss ? 0.25 : 1);
        g.fx.ring(e.pos.x, e.y + 0.05, e.pos.z, e.radius + 0.4, 0xbfefff, 0.35);
      }
    }
    if (this.on[STORM] && kind === 'nova' && ++this.stormN % 3 === 0) {
      g.chainLightning(e, 2, 10 * p.stats.damageMult * g.procScale);
    }
    if (this.on[RAVEN] && crit && !e.dead) {
      if ((this.mark.get(e) ?? 0) <= this.clock) g.fx.number(v.set(e.pos.x, e.y + e.height + 0.5, e.pos.z), 'Marked', '#c9a0ff');
      this.mark.set(e, this.clock + 4);
    }
  }

  /** The hero's hit killed `e`. */
  onKill(g: Game, e: Enemy, o: DamageOpts): void {
    const p = g.player;
    if (this.on[CINDER]) {
      g.fx.ring(e.pos.x, e.y, e.pos.z, 1.8, 0xff6a1f, 0.3);
      for (const o2 of g.enemies) {
        if (o2.dead || o2 === e || Math.hypot(o2.pos.x - e.pos.x, o2.pos.z - e.pos.z) > 1.8) continue;
        o2.burnT = Math.max(o2.burnT, 3);
        o2.burnDps = Math.max(o2.burnDps, 5 * p.stats.damageMult * g.procScale);
      }
    }
    if (this.on[HOLLOW] && kindOf(o) === 'ranged') g.chainLightning(e, 2, 12 * p.stats.damageMult * g.procScale);
  }

  /** The hero took `amount` from `source` (after blocks). */
  onHurt(g: Game, amount: number, source: Enemy | null): void {
    if (this.rooted && source && !source.dead) {
      g.damageEnemy(source, amount * 0.5, 0, 0, { noProc: true, noCrit: true, color: '#7cd64a' });
    }
  }
}
