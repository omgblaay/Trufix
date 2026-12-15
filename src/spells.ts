import * as THREE from 'three';
import { LEVEL_H, PROJ_Y, WEAPONS, type WeaponDef, type WeaponId } from './config';
import { BOLT_TRAIL, type Game } from './game';
import type { Enemy } from './enemies';
import type { Player } from './player';

/**
 * Weapon spells. Levelling a weapon to SPELL_LEVELS.active offers 3 active spells, and to
 * SPELL_LEVELS.passive 3 passives. Each weapon keeps one of each for the rest of the run.
 * Actives on the aimed weapon cast on right click / Q. Auto-weapons cast theirs on their own.
 * Spec for every weapon: docs/SPELLS.md.
 */
export type SpellSlot = 'active' | 'passive';
export const SPELL_LEVELS: Record<SpellSlot, number> = { active: 3, passive: 6 };

export interface SpellDef {
  id: string;
  weapon: WeaponId;
  slot: SpellSlot;
  name: string;
  desc: string;
  /** Actives only: seconds between casts. */
  cd?: number;
}

const S = (weapon: WeaponId, slot: SpellSlot, id: string, name: string, desc: string, cd?: number): SpellDef => ({ id, weapon, slot, name, desc, cd });

export const SPELLS: SpellDef[] = [
  // ── Greatsword ──
  S('sword', 'active', 'skyfall', 'Skyfall Cleave', 'Leap toward the cursor and land a 3 u shockwave, ×3 damage.', 7),
  S('sword', 'active', 'crescent', 'Crescent Wave', 'A wide wave of force rolls 11 u forward through everything, ×2 damage.', 5),
  S('sword', 'active', 'bladestorm', 'Bladestorm Vow', 'For 3 s you spin a full circle every 0.3 s.', 12),
  S('sword', 'passive', 'momentum', 'Momentum', 'Each swing that lands: +6% damage (max 10). Fades after 2 s without a hit.'),
  S('sword', 'passive', 'sunder', 'Sunder', 'Hits make foes take +5% damage from everything (max 5 stacks, 4 s).'),
  S('sword', 'passive', 'laststand', 'Last Stand Edge', 'Below 40% HP: +30% damage and every foe hit heals 1% max HP.'),
  // ── Longbow ──
  S('bow', 'active', 'thornvolley', 'Thornvolley', '16 arrows rain on the cursor area over 0.8 s.', 8),
  S('bow', 'active', 'gale', 'Gale Arrow', 'One huge arrow that pierces everything, ×4 damage.', 6),
  S('bow', 'active', 'vinesnare', 'Vine Snare', 'An arrow bursts into thorns where it stops, rooting foes for 2 s.', 9),
  S('bow', 'passive', 'splitting', 'Splitting Tips', 'An arrow that kills splits into two.'),
  S('bow', 'passive', 'steady', 'Steady Draw', 'Stand still for 0.4 s: arrows deal +35% damage.'),
  S('bow', 'passive', 'barbed', 'Barbed Heads', 'Hits bleed foes for 40% of the hit over 3 s.'),
  // ── Tesla ──
  S('tesla', 'active', 'ball', 'Ball Lightning', 'A slow orb drifts to the cursor, zapping foes around it for 4 s.', 9),
  S('tesla', 'active', 'overcharge', 'Static Overcharge', 'A huge pulse, ×3 damage, stuns for 1.2 s.', 8),
  S('tesla', 'active', 'conductor', 'Conductor Step', 'Blink toward the cursor, shocking everything on the way, then pulse.', 6),
  S('tesla', 'passive', 'arcjump', 'Arc Jump', 'Each pulse chains on to 2 more foes.'),
  S('tesla', 'passive', 'capacitor', 'Capacitor', 'Every 4th pulse: +60% radius, ×2 damage.'),
  S('tesla', 'passive', 'grounding', 'Grounding Field', 'Pulses slow foes 35% for 1.5 s.'),
  // ── Twin Pistols ──
  S('pistols', 'active', 'ballet', 'Bullet Ballet', 'Spin and spray 24 shots in a full circle over 1 s.', 9),
  S('pistols', 'active', 'quickdraw', 'Quickdraw', 'Instantly shoot the 6 nearest foes. Every shot crits.', 7),
  S('pistols', 'active', 'flashroll', 'Flash Roll', 'Roll back and drop a flashbang that stuns foes for 1 s.', 8),
  S('pistols', 'passive', 'hotbarrels', 'Hot Barrels', 'After 10 straight shots, the next 5 deal +100%.'),
  S('pistols', 'passive', 'ricochet', 'Ricochet Rounds', 'Bullets bounce once to a nearby foe for 60% damage.'),
  S('pistols', 'passive', 'hairtrigger', 'Hair Trigger', 'Each kill cuts your spell cooldown by 0.3 s.'),
  // ── War Pole ──
  S('pole', 'active', 'vault', 'Vault Strike', 'Vault to the cursor and blast foes away from the landing, ×2.', 7),
  S('pole', 'active', 'sweepring', 'Sweeping Ring', 'A low 360° sweep that trips foes for 1 s.', 8),
  S('pole', 'active', 'javelin', 'Javelin Hurl', 'Hurl the pole: it pierces everything, ×4 damage.', 6),
  S('pole', 'passive', 'keepaway', 'Keep Away', 'Hits with the outer 30% of your reach deal +50%.'),
  S('pole', 'passive', 'rhythm', 'Rhythm', 'Every 3rd thrust strikes twice.'),
  S('pole', 'passive', 'bulwark', 'Bulwark', 'Take 20% less damage from the front while attacking.'),
  // ── Twin Knives ──
  S('knives', 'active', 'shadowstep', 'Shadowstep', 'Appear behind the nearest foe and backstab it, ×5.', 6),
  S('knives', 'active', 'fanofblades', 'Fan of Blades', 'Throw 12 knives in a ring, ×1.5 each.', 6),
  S('knives', 'active', 'frenzy', 'Frenzy', 'For 4 s: +80% attack speed and +5% lifesteal.', 14),
  S('knives', 'passive', 'hemorrhage', 'Hemorrhage', 'Hits stack a bleed, up to 60% of a hit per second.'),
  S('knives', 'passive', 'ambidextrous', 'Ambidextrous', '25% chance to strike again with the off hand.'),
  S('knives', 'passive', 'slipstream', 'Slipstream', 'Each hit cuts the dash cooldown by 0.1 s.'),
  // ── Scattergun ──
  S('shotgun', 'active', 'slug', 'Slug Round', 'One huge slug that pierces everything, ×6, massive knockback.', 6),
  S('shotgun', 'active', 'recoiljump', 'Recoil Jump', 'Blast a 6 u cone ahead, ×2, and get thrown 5 u back.', 7),
  S('shotgun', 'active', 'dragonsbreath', "Dragon's Breath", 'A 6 u cone of fire that sets everything alight.', 8),
  S('shotgun', 'passive', 'pointblank', 'Point Blank', 'Pellets deal +50% within 3 u.'),
  S('shotgun', 'passive', 'buckshot', 'Buckshot', '+3 pellets, wider spread.'),
  S('shotgun', 'passive', 'shellshock', 'Shell Shock', 'A foe hit by 4+ pellets at once is stunned for 0.6 s.'),
  // ── Whirl Axe ──
  S('axe', 'active', 'cyclone', 'Cyclone', 'For 3 s you keep spinning as you move.', 11),
  S('axe', 'active', 'boomerangaxe', 'Boomerang Axe', 'Throw an axe 8 u: it cuts going out and coming back, ×2.', 6),
  S('axe', 'active', 'earthsplitter', 'Earthsplitter', 'A chop that tears an 8 u fissure ahead, ×2.5.', 8),
  S('axe', 'passive', 'bloodspin', 'Bloodspin', 'Each foe a whirl hits heals 0.5 HP.'),
  S('axe', 'passive', 'undertow', 'Undertow', 'Whirls drag foes inward instead of away.'),
  S('axe', 'passive', 'berserker', 'Berserker', '+2% attack speed per foe within 4 u (max 20%).'),
  // ── Thunder Maul ──
  S('hammer', 'active', 'quake', 'Quake', 'Slam the floor: r 5, ×1.5, stuns for 1.5 s.', 9),
  S('hammer', 'active', 'thunderthrow', 'Thunder Throw', 'The maul flies to the cursor, calls lightning, then flies back.', 8),
  S('hammer', 'active', 'anvil', 'Anvil Drop', 'After 0.8 s a giant anvil crushes the cursor area, ×8.', 10),
  S('hammer', 'passive', 'aftershock', 'Aftershock', 'Each blow sends a second shockwave at 40%.'),
  S('hammer', 'passive', 'concuss', 'Concuss', 'Hits stun foes for 0.5 s.'),
  S('hammer', 'passive', 'heavyweight', 'Heavyweight', 'Foes pinned against a wall take +100%.'),
  // ── Repeater ──
  S('crossbow', 'active', 'boltstorm', 'Bolt Storm', 'Fire 20 bolts in 1.5 s.', 9),
  S('crossbow', 'active', 'grapple', 'Grapple Bolt', 'A hooked bolt, ×2, that reels you to where it lands.', 7),
  S('crossbow', 'active', 'payload', 'Explosive Payload', 'Your next 6 shots explode (r 1.5).', 10),
  S('crossbow', 'passive', 'reloadrhythm', 'Reload Rhythm', 'Every 8th shot is heavy: ×3 damage, +3 pierce.'),
  S('crossbow', 'passive', 'serrated', 'Serrated Bolts', 'Bolts slow foes 25% for 1 s.'),
  S('crossbow', 'passive', 'steadyfeed', 'Steady Feed', '+5% attack speed per second of unbroken fire (max 30%).'),
  // ── Ember Staff ──
  S('fireball', 'active', 'meteor', 'Meteor', 'A meteor strikes the cursor after 0.7 s: r 3, ×5, burning ground.', 9),
  S('fireball', 'active', 'flamewall', 'Flame Wall', 'Raise a 6 u wall of fire at the cursor for 4 s.', 10),
  S('fireball', 'active', 'infernoring', 'Inferno Ring', 'A ring of fire rolls out to 4.5 u, ×2, setting foes alight.', 8),
  S('fireball', 'passive', 'kindling', 'Kindling', 'Burning foes take +25% from the staff.'),
  S('fireball', 'passive', 'wildfire', 'Wildfire', 'A burning foe the staff kills spreads its fire nearby.'),
  S('fireball', 'passive', 'combustion', 'Combustion', 'Every 5th fireball: ×2 damage, double blast radius.'),
];

export const SPELL_BY_ID: Record<string, SpellDef> = Object.fromEntries(SPELLS.map((s) => [s.id, s]));

export function spellOptions(w: WeaponId, slot: SpellSlot): SpellDef[] {
  return SPELLS.filter((s) => s.weapon === w && s.slot === slot);
}

/** Card ids for spell picks are `spl:<spellId>`. */
export const SPELL_CARD_PREFIX = 'spl:';

// ─── Runtime ─────────────────────────────────────────────────

interface Timed { t: number; run: () => void }
interface Wave { x: number; z: number; dx: number; dz: number; left: number; dmg: number; w: WeaponDef; hit: Set<Enemy>; puff: number }
interface Orb { spr: THREE.Sprite; x: number; z: number; tx: number; tz: number; life: number; tick: number; dmg: number; w: WeaponDef }
/** A patch of fire on the floor: a circle (x2, z2 = x, z) or a capsule from (x, z) to (x2, z2), hurting `dps` per second. */
interface Zone { x: number; z: number; x2: number; z2: number; r: number; life: number; tick: number; dps: number; w: WeaponDef; puff: number }
/** Options for a spell projectile; see Spells.shoot. */
interface Shot {
  dmg: number; speed?: number; pierce?: number; range?: number; color?: number; knock?: number;
  geo?: THREE.BufferGeometry; radius?: number; explode?: number; scale?: number;
  onEnd?: (x: number, z: number) => void;
  /** false = counts as a basic hit, so on-hit passives fire (returning stars). */
  spell?: boolean;
}
/** Per-attack tweaks to a projectile weapon's basic shots (Game.fireWeapon reads these). */
export interface ShotMods {
  count: number; fan: number; speed: number; pierce: number; explode: number; explodeMult: number;
  scale?: number;
}

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const FIRE = 0xff7a2f;

export class Spells {
  private timed: Timed[] = [];
  private waves: Wave[] = [];
  private orbs: Orb[] = [];
  private zones: Zone[] = [];
  /** Seconds of buffs still running, per spell id. */
  private buff = new Map<string, number>();
  /** Attack counters for "every Nth attack" passives, per spell id. */
  private count = new Map<string, number>();
  /** Unbroken-fire streak per weapon: consecutive attacks and when the streak began. */
  private streak = new Map<WeaponId, { n: number; last: number; start: number }>();
  // Passive state.
  private momentum = 0;
  private momentumT = 0;
  private momentumHitT = -1;
  private stillT = 0;
  private readonly lastPos = new THREE.Vector3();
  private overcharged = false;
  private farthest: Enemy | null = null;
  private farD = 0;
  private time = 0;
  private stormSpinT = 0;
  // Flags for the attack being fired right now (set in beforeAttack, read while it resolves).
  private hot = false;
  private hotLeft = 0;
  private heavyBolt = false;
  private payloadLeft = 0;
  private payloadShot = false;
  private combust = false;
  /** Pellet hits per foe, for Shell Shock: count and time of the last one. */
  private pellets = new Map<Enemy, { n: number; t: number }>();
  private cycloneTick = 0;
  /** HUD cast/channel bar state. */
  private castName = '';
  private castLeft = 0;
  private castTotal = 0;

  constructor(private g: Game) {}

  get p(): Player { return this.g.player; }

  private has(w: WeaponDef, spell: string): boolean {
    const pick = this.p.spellPicks.get(w.id);
    return pick?.active === spell || pick?.passive === spell;
  }

  /** The held weapon carrying `spell`, if any (for passives that act on the hero, not a weapon). */
  private holder(spell: string): WeaponDef | null {
    return this.p.allWeapons.find((w) => this.has(w, spell)) ?? null;
  }

  private tick(id: string, every: number): boolean {
    const n = (this.count.get(id) ?? 0) + 1;
    this.count.set(id, n);
    return n % every === 0;
  }

  // ─── Hooks called by Game ─────────────────────────────────
  /** Right before a basic attack of `w`: tick per-attack passive state. */
  beforeAttack(w: WeaponDef): void {
    // Fire counts as unbroken while shots keep coming without a pause.
    const st = this.streak.get(w.id) ?? { n: 0, last: -99, start: this.time };
    const window = this.p.cooldownOf(w) * this.cooldownMult(w) * 1.5 + 0.25;
    if (this.time - st.last < window) st.n++; else { st.n = 1; st.start = this.time; }
    st.last = this.time;
    this.streak.set(w.id, st);

    this.overcharged = this.has(w, 'capacitor') && this.tick('capacitor', 4);
    this.hot = false;
    if (this.has(w, 'hotbarrels')) {
      if (this.hotLeft > 0) { this.hot = true; if (--this.hotLeft === 0) st.n = 0; }
      else if (st.n >= 10) { this.hotLeft = 5; st.n = 0; }
    }
    this.heavyBolt = this.has(w, 'reloadrhythm') && this.tick('reloadrhythm', 8);
    this.payloadShot = w.id === 'crossbow' && this.payloadLeft > 0;
    if (this.payloadShot) this.payloadLeft--;
    this.combust = this.has(w, 'combustion') && this.tick('combustion', 5);
    this.farthest = null;
    this.farD = 0;
  }

  /** Multiplier on a basic attack's damage from passives. */
  damageMult(w: WeaponDef): number {
    let m = 1;
    if (this.has(w, 'momentum')) m *= 1 + 0.06 * this.momentum;
    if (this.has(w, 'laststand') && this.p.hp < this.p.stats.maxHp * 0.4) m *= 1.3;
    if (this.has(w, 'steady') && this.stillT >= 0.4) m *= 1.35;
    if (w.id === 'tesla' && this.overcharged) m *= 2;
    if (w.id === 'pistols' && this.hot) m *= 2;
    if (w.id === 'crossbow' && this.heavyBolt) m *= 3;
    if (w.id === 'fireball' && this.combust) m *= 2;
    return m;
  }

  rangeMult(w: WeaponDef): number {
    return w.id === 'tesla' && this.overcharged ? 1.6 : 1;
  }

  /** Multiplier on `w`'s time between attacks (below 1 = faster). */
  cooldownMult(w: WeaponDef): number {
    let speed = 1;
    if (this.has(w, 'frenzy') && (this.buff.get('frenzy') ?? 0) > 0) speed += 0.8;
    if (this.has(w, 'berserker')) speed += Math.min(0.2, 0.02 * this.foesNear(this.p.pos.x, this.p.pos.z, 4).length);
    if (this.has(w, 'steadyfeed')) {
      const st = this.streak.get(w.id);
      if (st && st.n > 1 && this.time - st.last < this.p.cooldownOf(w) * 1.5 + 0.25) speed += Math.min(0.3, 0.05 * (this.time - st.start));
    }
    return 1 / speed;
  }

  /** Per-attack changes to a projectile weapon's basic shots. */
  shotMods(w: WeaponDef): ShotMods {
    const m: ShotMods = { count: 0, fan: 1, speed: 1, pierce: 0, explode: 0, explodeMult: 1 };
    if (this.has(w, 'buckshot')) { m.count += 3; m.fan *= 1.4; }
    if (w.id === 'crossbow' && this.heavyBolt) { m.pierce += 3; m.scale = 1.7; }
    if (w.id === 'crossbow' && this.payloadShot) m.explode = 1.5;
    if (w.id === 'fireball' && this.combust) { m.explodeMult *= 2; m.scale = 1.8; }
    return m;
  }

  /** Multiplier on one basic hit of `w` on `e`, applied before crits. */
  hitMult(e: Enemy, w: WeaponDef): number {
    const p = this.p;
    let m = 1;
    const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z, d = Math.hypot(dx, dz);
    if (this.has(w, 'pointblank') && d - e.radius < 3) m *= 1.5;
    if (this.has(w, 'keepaway') && d - e.radius > p.rangeOf(w) * 0.7) m *= 1.5;
    if (this.has(w, 'kindling') && e.burnT > 0) m *= 1.25;
    if (this.has(w, 'heavyweight') && d > 1e-3) {
      // Something solid right behind the foe, on the far side from the hero.
      const bx = e.pos.x + (dx / d) * (e.radius + 0.5), bz = e.pos.z + (dz / d) * (e.radius + 0.5);
      if (this.g.world.topAt(bx, bz) > e.y + LEVEL_H * 0.5) m *= 2;
    }
    return m;
  }

  /** The hero is about to take `amount` from `source`. Returns what is left (0 = blocked). */
  playerHurt(amount: number, source: Enemy | null): number {
    const p = this.p;
    const bw = this.holder('bulwark');
    if (bw && source && (bw !== p.weapon || p.attackHeld)) {
      const dx = source.pos.x - p.pos.x, dz = source.pos.z - p.pos.z;
      if (dx * p.aim.x + dz * p.aim.z > 0) amount *= 0.8;
    }
    return amount;
  }

  /** After a basic attack: passives that act on the whole attack. */
  afterAttack(w: WeaponDef, ax: number, az: number, dmg: number, range: number): void {
    const g = this.g, p = this.p;
    if (this.farthest && this.has(w, 'arcjump')) g.chainLightning(this.farthest, 2, dmg * 0.7);
    if (this.overcharged && w.id === 'tesla') g.fx.pulse(p.pos.x, p.y + 0.08, p.pos.z, range, 0xffffff, 0.35);

    // Melee follow-ups: a second strike shortly after the first.
    const again = (this.has(w, 'rhythm') && this.tick('rhythm', 3))
      || (this.has(w, 'ambidextrous') && g.rng.chance(0.25));
    if (again) this.later(0.1, () => this.strike(w, ax, az, range, p.arcOf(w), dmg));
    if (this.has(w, 'aftershock')) {
      this.later(0.22, () => {
        const x = p.pos.x + ax * range * 0.6, z = p.pos.z + az * range * 0.6;
        this.circle(x, z, range * 0.85, dmg * 0.4, w, 3);
        g.fx.ring(x, p.y + 0.05, z, range * 0.85, w.color, 0.3);
      });
    }
  }

  /** A basic attack of `w` hit `e` (spell damage doesn't come through here). */
  onHit(e: Enemy, w: WeaponDef, dmg: number, dealt: number): void {
    const p = this.p, g = this.g;
    if (this.has(w, 'momentum') && this.time - this.momentumHitT > 0.05) {
      this.momentum = Math.min(10, this.momentum + 1);
      this.momentumHitT = this.time;
    }
    if (this.has(w, 'momentum')) this.momentumT = 2;
    if (this.has(w, 'sunder')) { e.sunder = Math.min(5, e.sunder + 1); e.sunderT = 4; }
    if (this.has(w, 'laststand') && p.hp < p.stats.maxHp * 0.4) p.heal(p.stats.maxHp * 0.01);
    if (this.has(w, 'barbed')) this.bleed(e, (dmg * 0.4) / 3);
    if (this.has(w, 'grounding')) this.chill(e, 1.5, 0.65);
    if (w.kind === 'nova') {
      const d = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z);
      if (d >= this.farD) { this.farD = d; this.farthest = e; }
    }
    if (this.has(w, 'ricochet')) {
      const o = this.nearest(e.pos.x, e.pos.z, 5, e);
      if (o) {
        const dx = o.pos.x - e.pos.x, dz = o.pos.z - e.pos.z, d = Math.hypot(dx, dz) || 1;
        this.shoot(w, e.pos.x + (dx / d) * (e.radius + 0.2), e.pos.z + (dz / d) * (e.radius + 0.2), dx / d, dz / d, { dmg: dmg * 0.6, range: d + 1, geo: g.geoBolt, radius: 0.15 });
      }
    }
    if (this.has(w, 'shellshock')) {
      const s = this.pellets.get(e);
      const n = s && this.time - s.t < 0.15 ? s.n + 1 : 1;
      this.pellets.set(e, { n, t: this.time });
      if (n === 4) { e.stunT = Math.max(e.stunT, 0.6); g.fx.ring(e.pos.x, e.y + 0.05, e.pos.z, e.radius + 0.4, 0xffffff, 0.25, false); }
    }
    if (this.has(w, 'hemorrhage')) {
      // Each hit stacks on top of the bleed already running, up to 60% of a hit per second.
      e.burnT = 3;
      e.burnDps = Math.min(e.burnDps + dmg * 0.12, Math.max(e.burnDps, dmg * 0.6));
    }
    if (this.has(w, 'slipstream')) p.dashCd -= 0.1;
    if (this.has(w, 'frenzy') && (this.buff.get('frenzy') ?? 0) > 0) g.leech(dealt, 0.05);
    if (this.has(w, 'bloodspin')) p.heal(0.5);
    if (this.has(w, 'undertow')) {
      const dx = p.pos.x - e.pos.x, dz = p.pos.z - e.pos.z, d = Math.hypot(dx, dz);
      if (d > 0.9) e.knock.set((dx / d) * 4.5, 0, (dz / d) * 4.5); // replaces the outward shove
    }
    if (this.has(w, 'concuss')) e.stunT = Math.max(e.stunT, 0.5);
    if (this.has(w, 'serrated')) this.chill(e, 1, 0.75);
  }

  /** A basic attack of `w` killed `e`, travelling along (dirX, dirZ). */
  onKill(e: Enemy, w: WeaponDef, dirX: number, dirZ: number): void {
    const g = this.g, p = this.p;
    if (this.has(w, 'splitting')) {
      const base = Math.atan2(dirX, dirZ);
      for (const s of [-1, 1]) {
        const a = base + s * 0.44;
        g.spawnProjectile(e.pos.x, e.y + PROJ_Y, e.pos.z, Math.sin(a), Math.cos(a), w.projSpeed, p.damageOf(w) * 0.7, true, 1, 9, w.color, 2,
          g.geoArrow, 0.15, 0, 0, null, e.y + PROJ_Y, { src: w, spell: true });
      }
    }
    if (this.has(w, 'hairtrigger')) this.cutCooldown(w, 0.3);
    if (this.has(w, 'wildfire') && e.burnT > 0) {
      const dps = Math.max(e.burnDps, p.damageOf(w) * 0.3);
      for (const o of this.foesNear(e.pos.x, e.pos.z, 2.5)) {
        if (o === e) continue;
        this.bleed(o, dps);
        g.fx.line(v1.set(e.pos.x, e.y + 0.5, e.pos.z).clone(), v2.set(o.pos.x, o.y + 0.5, o.pos.z).clone(), FIRE, 0.07, 0.2);
      }
      g.fx.burst(v1.set(e.pos.x, e.y + 0.5, e.pos.z), FIRE, 16, 4, 0.5);
    }
  }

  // ─── Casting ─────────────────────────────────────────────
  cooldownLeft(w: WeaponDef): number {
    return this.p.spellCd.get(w.id) ?? 0;
  }

  castHud(): { name: string; left: number; total: number } | null {
    if (this.castLeft <= 0 || this.castTotal <= 0) return null;
    return { name: this.castName, left: this.castLeft, total: this.castTotal };
  }

  private startCast(name: string, total: number): void {
    this.castName = name;
    this.castLeft = total;
    this.castTotal = total;
  }

  private cutCooldown(w: WeaponDef, s: number): void {
    const cd = this.p.spellCd.get(w.id);
    if (cd) this.p.spellCd.set(w.id, Math.max(0, cd - s));
  }

  /**
   * Casts `w`'s active toward (tx, tz). `auto` = an auto-weapon casting on its own:
   * spells that move the hero stay in place then, so you're never yanked around.
   */
  cast(w: WeaponDef, tx: number, tz: number, auto: boolean): boolean {
    const id = this.p.spellPicks.get(w.id)?.active;
    const def = id ? SPELL_BY_ID[id] : undefined;
    if (!def || this.cooldownLeft(w) > 0 || this.p.dashing) return false;
    const g = this.g, p = this.p, fx = g.fx;
    const ox = p.pos.x, oz = p.pos.z;
    let ax = tx - ox, az = tz - oz;
    const dist = Math.hypot(ax, az);
    if (dist < 1e-3) { ax = p.aim.x; az = p.aim.z; } else { ax /= dist; az /= dist; }
    const dmg = p.damageOf(w);
    const range = p.rangeOf(w);
    const yaw = Math.atan2(ax, az);
    /** Aimed weapons track the cursor through a channel; auto-weapons keep their first target. */
    const aimNow = (): [number, number] => (auto || w !== p.weapon ? [ax, az] : [p.aim.x, p.aim.z]);

    switch (def.id) {
      // ── Greatsword ──
      case 'skyfall': {
        const t = auto ? 0 : this.dashTo(ax, az, Math.min(6, dist), 17);
        this.later(t, () => {
          this.circle(p.pos.x, p.pos.z, 3, dmg * 3, w, 8);
          fx.slam(p.pos.x, p.y, p.pos.z, 3, w.color);
          fx.ring(p.pos.x, p.y + 0.05, p.pos.z, 3.2, 0xffffff, 0.4);
          g.addShake(0.6);
        });
        break;
      }
      case 'crescent':
        this.waves.push({ x: ox, z: oz, dx: ax, dz: az, left: 11, dmg: dmg * 2, w, hit: new Set(), puff: 0 });
        g.addShake(0.2);
        break;
      case 'bladestorm':
        this.buff.set('bladestorm', 3);
        this.stormSpinT = 0;
        break;
      // ── Longbow ──
      case 'thornvolley':
        for (let i = 0; i < 16; i++) {
          this.later(i * 0.05, () => {
            const a = g.rng.range(0, Math.PI * 2), r = Math.sqrt(g.rng.next()) * 3;
            const x = tx + Math.cos(a) * r, z = tz + Math.sin(a) * r, y = g.world.floorY(x, z);
            fx.line(v1.set(x + 0.6, y + 7, z + 0.6).clone(), v2.set(x, y + 0.1, z).clone(), w.color, 0.05, 0.12);
            fx.sparks(v1.set(x, y + 0.1, z), 0, 0, w.color, 4, 3, 0.25, 0.6);
            this.circle(x, z, 0.8, dmg * 0.9, w, 1);
          });
        }
        break;
      case 'gale':
        g.spawnProjectile(ox + ax * 0.4, p.y + PROJ_Y, oz + az * 0.4, ax, az, w.projSpeed * 1.2, dmg * 4, true, 999, range * 1.3, 0xd8ffb0, 12,
          g.geoArrow, 0.5, 0, 1, null, p.y + PROJ_Y, { src: w, spell: true, scale: 2.4 });
        g.addShake(0.3);
        break;
      case 'vinesnare':
        this.shoot(w, ox + ax * 0.4, oz + az * 0.4, ax, az, {
          dmg, range: Math.min(range, Math.max(2, dist)), geo: g.geoArrow,
          onEnd: (x, z) => {
            const y = g.world.floorY(x, z);
            fx.ring(x, y + 0.05, z, 2.5, 0x5fbf3a, 0.6);
            fx.burst(v1.set(x, y + 0.3, z), 0x3f8f2a, 26, 3, 0.7);
            for (const e of this.foesNear(x, z, 2.5)) { e.stunT = Math.max(e.stunT, 2); this.hurt(e, dmg, 0, 0, w); }
          },
        });
        break;
      // ── Tesla ──
      case 'ball': {
        const spr = fx.halo(w.color, 1.6, 0.95);
        spr.position.set(ox, p.y + 0.9, oz);
        g.scene.add(spr);
        this.orbs.push({ spr, x: ox, z: oz, tx, tz, life: 4, tick: 0, dmg: dmg * 0.6, w });
        break;
      }
      case 'overcharge': {
        const r = range * 2.2;
        for (const e of this.foesNear(ox, oz, r)) {
          e.stunT = Math.max(e.stunT, 1.2);
          fx.lightning(v1.set(ox, p.y + 0.8, oz).clone(), v2.set(e.pos.x, e.y + 0.5, e.pos.z).clone(), w.color, { width: 0.07, arms: 3, life: 0.3 });
        }
        this.circle(ox, oz, r, dmg * 3, w, 5);
        fx.pulse(ox, p.y + 0.05, oz, r, w.color, 0.45);
        fx.ring(ox, p.y + 0.05, oz, r, 0xffffff, 0.35);
        g.addShake(0.5);
        break;
      }
      case 'conductor': {
        const t = auto ? 0 : this.dashTo(ax, az, Math.min(6, dist), 30);
        this.later(t, () => {
          const ex = p.pos.x, ez = p.pos.z;
          const lx = ex - ox, lz = ez - oz, len = Math.hypot(lx, lz);
          if (len > 0.1) this.lineHit(ox, oz, lx / len, lz / len, len, 0.9, dmg * 2, w, 3);
          fx.lightning(v1.set(ox, p.y + 0.6, oz).clone(), v2.set(ex, p.y + 0.6, ez).clone(), w.color, { width: 0.12, arms: 5, life: 0.35, flickers: 4 });
          this.circle(ex, ez, range, dmg, w, 3);
          fx.pulse(ex, p.y + 0.05, ez, range, w.color, 0.3);
        });
        break;
      }
      // ── Twin Pistols ──
      case 'ballet':
        for (let i = 0; i < 24; i++) {
          this.later(i / 24, () => {
            const a = yaw + (i / 24) * Math.PI * 2;
            p.aim.set(Math.sin(a), 0, Math.cos(a));
            this.shoot(w, p.pos.x, p.pos.z, Math.sin(a), Math.cos(a), { dmg, range, geo: g.geoBolt, radius: 0.15, pierce: 1 });
          });
        }
        this.startCast(def.name, 1);
        break;
      case 'quickdraw': {
        const foes = this.foesNear(ox, oz, range).sort((a, b) =>
          Math.hypot(a.pos.x - ox, a.pos.z - oz) - Math.hypot(b.pos.x - ox, b.pos.z - oz)).slice(0, 6);
        if (!foes.length) return false;
        foes.forEach((e, i) => this.later(i * 0.04, () => {
          if (!e.active) return;
          const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z, d = Math.hypot(dx, dz) || 1;
          fx.line(v1.set(p.pos.x, p.y + PROJ_Y, p.pos.z).clone(), v2.set(e.pos.x, e.y + 0.6, e.pos.z).clone(), w.color, 0.05, 0.12);
          this.hurt(e, dmg, dx / d, dz / d, w, 2, true);
        }));
        break;
      }
      case 'flashroll':
        if (!auto) this.dashTo(-ax, -az, 4, 22);
        for (const e of this.foesNear(ox, oz, 2.5)) e.stunT = Math.max(e.stunT, 1);
        fx.burst(v1.set(ox, p.y + 0.5, oz), 0xffffff, 30, 6, 0.4, 1.4);
        fx.ring(ox, p.y + 0.05, oz, 2.5, 0xffffff, 0.35);
        break;
      // ── War Pole ──
      case 'vault': {
        const t = auto ? 0 : this.dashTo(ax, az, Math.min(6, dist), 20);
        this.later(t, () => {
          this.circle(p.pos.x, p.pos.z, 2.5, dmg * 2, w, 9);
          fx.slam(p.pos.x, p.y, p.pos.z, 2.5, w.color);
          g.addShake(0.4);
        });
        break;
      }
      case 'sweepring': {
        const r = range * 1.2;
        for (const e of this.foesNear(ox, oz, r)) e.stunT = Math.max(e.stunT, 1);
        this.circle(ox, oz, r, dmg, w, 2);
        fx.slash({ x: ox, y: p.y + 0.25, z: oz, yaw, arc: Math.PI * 2, r0: 0.4, r1: r, dir: 1, color: w.color, dur: 0.3, tail: 0.9, sparkle: 10 });
        break;
      }
      case 'javelin':
        this.shoot(w, ox + ax * 0.4, oz + az * 0.4, ax, az, { dmg: dmg * 4, speed: 26, pierce: 999, range: 16, geo: g.geoArrow, radius: 0.35, scale: 3, knock: 5 });
        g.addShake(0.2);
        break;
      // ── Twin Knives ──
      case 'shadowstep': {
        const e = this.nearest(ox, oz, auto ? 2.5 : 8);
        if (!e) return false;
        const dx = e.pos.x - ox, dz = e.pos.z - oz, d = Math.hypot(dx, dz) || 1;
        const t = auto ? 0 : this.dashTo(dx / d, dz / d, d + e.radius + 0.6, 45);
        fx.burst(v1.set(ox, p.y + 0.6, oz), 0x404060, 16, 3, 0.4);
        this.later(t, () => {
          if (!e.active) return;
          if (!auto) p.aim.set(-dx / d, 0, -dz / d);
          this.hurt(e, dmg * 5, dx / d, dz / d, w, 3);
          fx.slash({ x: p.pos.x, y: p.y + 0.7, z: p.pos.z, yaw: Math.atan2(-dx, -dz), arc: 1.4, r0: 0.3, r1: 1.6, dir: 1, color: w.color, dur: 0.16 });
        });
        break;
      }
      case 'fanofblades':
        for (let i = 0; i < 12; i++) {
          const a = yaw + (i / 12) * Math.PI * 2;
          this.shoot(w, ox, oz, Math.sin(a), Math.cos(a), { dmg: dmg * 1.5, speed: 20, pierce: 1, range: 7, geo: g.geoBolt, radius: 0.18 });
        }
        break;
      case 'frenzy':
        this.buff.set('frenzy', 4);
        this.startCast(def.name, 4);
        fx.ring(ox, p.y + 0.05, oz, 1.5, 0xff4060, 0.4);
        break;
      // ── Scattergun ──
      case 'slug':
        this.shoot(w, ox + ax * 0.4, oz + az * 0.4, ax, az, { dmg: dmg * 6, speed: 30, pierce: 999, range: range * 1.6, geo: g.geoOrb, radius: 0.35, scale: 1.8, knock: 12 });
        g.addShake(0.4);
        break;
      case 'recoiljump':
        this.cone(ox, oz, ax, az, 6, 1.2, dmg * 2, w, 6);
        this.coneFx(ox, oz, ax, az, 6, 1.2, w.color);
        if (!auto) this.dashTo(-ax, -az, 5, 20);
        g.addShake(0.45);
        break;
      case 'dragonsbreath':
        for (const e of this.cone(ox, oz, ax, az, 6, 1.0, dmg, w, 1)) this.bleed(e, (dmg * 1.5) / 3);
        this.coneFx(ox, oz, ax, az, 6, 1.0, FIRE);
        break;
      // ── Whirl Axe ──
      case 'cyclone':
        this.buff.set('cyclone', 3);
        this.cycloneTick = 0;
        this.startCast(def.name, 3);
        break;
      case 'boomerangaxe':
        this.shoot(w, ox, oz, ax, az, {
          dmg: dmg * 2, speed: 14, pierce: 999, range: 8, geo: g.geoOrb, radius: 0.5, scale: 2.2, knock: 2,
          onEnd: (x, z) => this.flyBack(w, x, z, { dmg: dmg * 2, speed: 14, pierce: 999, geo: g.geoOrb, radius: 0.5, scale: 2.2, knock: 2 }),
        });
        break;
      case 'earthsplitter': {
        let blocked = false; // the fissure stops at the first wall
        for (let i = 1; i <= 8; i++) {
          this.later(i * 0.035, () => {
            const x = ox + ax * i, z = oz + az * i;
            if (blocked || (blocked = g.world.topAt(x, z) > p.y + PROJ_Y)) return;
            for (const e of this.foesNear(x, z, 1)) e.stunT = Math.max(e.stunT, 0.5);
            this.circle(x, z, 1, dmg * 2.5, w, 2);
            fx.slam(x, g.world.floorY(x, z), z, 0.9, w.color);
          });
        }
        g.addShake(0.35);
        break;
      }
      // ── Thunder Maul ──
      case 'quake':
        for (const e of this.foesNear(ox, oz, 5)) e.stunT = Math.max(e.stunT, 1.5);
        this.circle(ox, oz, 5, dmg * 1.5, w, 4);
        fx.slam(ox, p.y, oz, 5, w.color);
        fx.ring(ox, p.y + 0.05, oz, 5, 0xffffff, 0.45);
        g.addShake(0.7);
        break;
      case 'thunderthrow': {
        const strike = (x: number, z: number) => {
          const y = g.world.floorY(x, z);
          fx.lightning(v1.set(x + 0.4, y + 8, z + 0.4).clone(), v2.set(x, y + 0.1, z).clone(), w.color, { width: 0.18, arms: 6, life: 0.35, flickers: 4 });
          this.circle(x, z, 2.5, dmg * 3, w, 4);
          fx.pulse(x, y + 0.05, z, 2.5, w.color, 0.35);
          g.addShake(0.4);
          this.flyBack(w, x, z, { dmg: dmg * 1.5, speed: 16, pierce: 999, geo: g.geoOrb, radius: 0.45, scale: 2 });
        };
        this.shoot(w, ox, oz, ax, az, { dmg: dmg * 1.5, speed: 16, pierce: 999, range: Math.min(12, Math.max(2, dist)), geo: g.geoOrb, radius: 0.45, scale: 2, onEnd: strike });
        break;
      }
      case 'anvil': {
        const r = Math.min(dist, 9), x = ox + ax * r, z = oz + az * r, y = g.world.floorY(x, z);
        fx.telegraphCircle(x, y, z, 2, 0.8);
        this.later(0.8, () => {
          this.circle(x, z, 2, dmg * 8, w, 6);
          fx.slam(x, y, z, 2.2, 0xbfc4cc);
          fx.burst(v1.set(x, y + 0.4, z), 0x8a8f99, 30, 6, 0.6, 1.5);
          g.addShake(0.8);
        });
        break;
      }
      // ── Repeater ──
      case 'boltstorm':
        for (let i = 0; i < 20; i++) {
          this.later(i * 0.075, () => {
            const [bx, bz] = aimNow(), a = Math.atan2(bx, bz) + g.rng.range(-0.08, 0.08);
            // ×0.7 keeps the volley near its old total now that base bolts hit harder.
            this.shoot(w, p.pos.x, p.pos.z, Math.sin(a), Math.cos(a), { dmg: dmg * 0.7, range, pierce: 1, geo: g.geoArrow });
          });
        }
        this.startCast(def.name, 1.5);
        break;
      case 'grapple':
        this.shoot(w, ox + ax * 0.4, oz + az * 0.4, ax, az, {
          dmg: dmg * 2, speed: 34, range: 12, geo: g.geoArrow, radius: 0.2, knock: 0,
          onEnd: (x, z) => {
            fx.line(v1.set(p.pos.x, p.y + PROJ_Y, p.pos.z).clone(), v2.set(x, p.y + PROJ_Y, z).clone(), 0xd8c8a0, 0.04, 0.2);
            if (auto) return;
            const dx = x - p.pos.x, dz = z - p.pos.z, d = Math.hypot(dx, dz);
            if (d > 1.2) this.dashTo(dx / d, dz / d, d - 0.8, 28);
          },
        });
        break;
      case 'payload':
        this.payloadLeft = 6;
        fx.ring(ox, p.y + 0.05, oz, 1.2, 0xffa040, 0.35);
        break;
      // ── Ember Staff ──
      case 'meteor': {
        const r = Math.min(dist, range), x = ox + ax * r, z = oz + az * r, y = g.world.floorY(x, z);
        fx.telegraphCircle(x, y, z, 3, 0.7);
        this.later(0.7, () => {
          fx.line(v1.set(x + 2, y + 9, z + 2).clone(), v2.set(x, y + 0.2, z).clone(), FIRE, 0.4, 0.2);
          g.explode(x, y, z, 3, dmg * 5, false);
          this.fire(x, z, 2.5, 3, dmg * 0.4, w);
          g.addShake(0.6);
        });
        break;
      }
      case 'flamewall': {
        const r = Math.min(dist, range), cx = ox + ax * r, cz = oz + az * r;
        // Runs across the aim line, centred on the cursor.
        this.fire(cx - az * 3, cz + ax * 3, 0.7, 4, dmg * 0.8, w, cx + az * 3, cz - ax * 3);
        break;
      }
      case 'infernoring': {
        const hit = new Set<Enemy>();
        for (let i = 1; i <= 6; i++) {
          this.later(i * 0.06, () => {
            const r = i * 0.75;
            for (const e of this.foesNear(ox, oz, r)) {
              if (hit.has(e)) continue;
              hit.add(e);
              const dx = e.pos.x - ox, dz = e.pos.z - oz, d = Math.hypot(dx, dz) || 1;
              this.hurt(e, dmg * 2, dx / d, dz / d, w, 4);
              this.bleed(e, dmg * 0.3);
            }
            fx.ring(ox, p.y + 0.05, oz, r, FIRE, 0.25, i === 6);
          });
        }
        break;
      }
      default:
        return false;
    }
    p.spellCd.set(w.id, def.cd ?? 5);
    fx.burst(v1.set(p.pos.x, p.y + 1.0, p.pos.z), w.color, 14, 3, 0.4);
    return true;
  }

  // ─── Update ──────────────────────────────────────────────
  /** Runs after Auras.update, so the slows set here aren't reset in the same frame. */
  update(dt: number): void {
    const g = this.g, p = this.p;
    this.time += dt;
    for (const [id, cd] of p.spellCd) if (cd > 0) p.spellCd.set(id, Math.max(0, cd - dt));
    for (const [id, t] of this.buff) this.buff.set(id, t - dt);
    if (this.castName && this.castName !== 'Bladestorm Vow') this.castLeft -= dt;

    // Auto-weapons cast whenever a foe is close enough to be worth it.
    for (const aw of p.autoWeapons) {
      const w = aw.def;
      if (!p.spellPicks.get(w.id)?.active || this.cooldownLeft(w) > 0) continue;
      const e = this.nearest(p.pos.x, p.pos.z, Math.max(5, p.rangeOf(w)));
      if (e) this.cast(w, e.pos.x, e.pos.z, true);
    }

    for (let i = this.timed.length - 1; i >= 0; i--) {
      const t = this.timed[i];
      if ((t.t -= dt) <= 0) { this.timed.splice(i, 1); t.run(); }
    }

    // Momentum fades; Steady Draw counts time standing still.
    if ((this.momentumT -= dt) <= 0) this.momentum = 0;
    const moved = Math.hypot(p.pos.x - this.lastPos.x, p.pos.z - this.lastPos.z) > 0.02;
    this.stillT = moved ? 0 : this.stillT + dt;
    this.lastPos.copy(p.pos);

    this.updateBladestorm(dt);
    this.updateCyclone(dt);

    for (let i = this.waves.length - 1; i >= 0; i--) {
      const wv = this.waves[i];
      const step = 16 * dt;
      wv.x += wv.dx * step; wv.z += wv.dz * step; wv.left -= step;
      for (const e of g.enemies) {
        if (!e.active || wv.hit.has(e) || Math.abs(e.y - p.y) > LEVEL_H * 1.5) continue;
        const rx = e.pos.x - wv.x, rz = e.pos.z - wv.z;
        if (Math.abs(rx * wv.dx + rz * wv.dz) > 0.7 + e.radius || Math.abs(rx * wv.dz - rz * wv.dx) > 1.6 + e.radius) continue;
        wv.hit.add(e);
        this.hurt(e, wv.dmg, wv.dx, wv.dz, wv.w, 5);
      }
      if ((wv.puff -= dt) <= 0) {
        wv.puff = 0.05;
        g.fx.slash({ x: wv.x - wv.dx * 1.2, y: p.y + 0.5, z: wv.z - wv.dz * 1.2, yaw: Math.atan2(wv.dx, wv.dz), arc: 1.7, r0: 1.0, r1: 1.7, dir: 1, color: wv.w.color, dur: 0.14 });
      }
      if (wv.left <= 0 || g.world.topAt(wv.x, wv.z) > p.y + PROJ_Y) this.waves.splice(i, 1);
    }

    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i];
      o.life -= dt;
      const dx = o.tx - o.x, dz = o.tz - o.z, d = Math.hypot(dx, dz);
      if (d > 0.1) { const s = Math.min(d, 3 * dt); o.x += (dx / d) * s; o.z += (dz / d) * s; }
      const y = g.world.floorY(o.x, o.z) + 0.9;
      o.spr.position.set(o.x, y + Math.sin(o.life * 9) * 0.1, o.z);
      if ((o.tick -= dt) <= 0) {
        o.tick = 0.25;
        for (const e of this.foesNear(o.x, o.z, 2.2)) {
          g.fx.lightning(v1.set(o.x, y, o.z).clone(), v2.set(e.pos.x, e.y + 0.5, e.pos.z).clone(), o.w.color, { width: 0.05, arms: 2, life: 0.15, flickers: 2 });
          this.hurt(e, o.dmg, 0, 0, o.w);
        }
      }
      if (o.life <= 0) { g.scene.remove(o.spr); g.fx.burst(v1.set(o.x, y, o.z), o.w.color, 16, 4, 0.4); this.orbs.splice(i, 1); }
    }

    this.updateZones(dt);
    if (this.pellets.size > 64) for (const [e, s] of this.pellets) if (this.time - s.t > 0.5) this.pellets.delete(e);

    // Spell slows: Auras reset e.slow to 1 every frame before this runs.
    for (const e of g.enemies) if (e.chillT > 0) { e.chillT -= dt; e.slow = Math.min(e.slow, e.chillMul); }
  }

  /** Bladestorm: 3 s channel of full 360° spins around the hero. */
  private updateBladestorm(dt: number): void {
    const g = this.g, p = this.p;
    const storm = this.buff.get('bladestorm') ?? 0;
    if (storm <= 0) {
      this.stormSpinT = 0;
      if (this.castName === 'Bladestorm Vow') { this.castLeft = 0; this.castTotal = 0; this.castName = ''; }
      return;
    }
    const w = WEAPONS.sword;
    const r = p.rangeOf(w);
    const spinDur = 0.5; // 6 full circles over 3 seconds
    const dmg = p.damageOf(w) * 0.9;
    const prev = this.stormSpinT;
    this.stormSpinT += dt;
    if (this.castName !== 'Bladestorm Vow') this.startCast('Bladestorm Vow', 3);
    this.castLeft = Math.max(0, storm);

    const yaw = (this.stormSpinT / spinDur) * Math.PI * 2;
    p.aim.set(Math.sin(yaw), 0, Math.cos(yaw));
    p.mesh.rotation.y = yaw;

    if (prev === 0 || Math.floor(this.stormSpinT / spinDur) !== Math.floor(prev / spinDur)) {
      g.fx.slash({ x: p.pos.x, y: p.y + 0.72, z: p.pos.z, yaw, arc: Math.PI * 2, r0: 0.45, r1: r, dir: 1, color: w.color, dur: spinDur * 0.95, tail: 0.92, sparkle: 10, flare: 0.45 });
      g.fx.slash({ x: p.pos.x, y: p.y + 0.52, z: p.pos.z, yaw: yaw + Math.PI * 0.5, arc: Math.PI * 2, r0: 0.35, r1: r * 0.9, dir: 1, color: 0xfff2bf, dur: spinDur * 0.9, tail: 0.9, sparkle: 6, flare: 0.25 });
      g.fx.ring(p.pos.x, p.y + 0.06, p.pos.z, r, 0xffe38a, 0.22, false);
      g.addShake(0.1);
    }
    // 8 hits per circle (every 45°) so the sweep actually connects.
    const prevStep = Math.floor((prev / spinDur) * 8), curStep = Math.floor((this.stormSpinT / spinDur) * 8);
    for (let i = prevStep; i < curStep; i++) {
      const a = (i / 8) * Math.PI * 2;
      this.circle(p.pos.x, p.pos.z, r, dmg, w, 2.8);
      g.fx.slash({ x: p.pos.x, y: p.y + 0.62, z: p.pos.z, yaw: a, arc: Math.PI * 0.55, r0: 0.5, r1: r, dir: 1, color: w.color, dur: 0.12, tail: 0.8, sparkle: 3 });
    }
    if (Math.random() < dt * 28) {
      const tx = p.pos.x + Math.sin(yaw) * r * 0.7, tz = p.pos.z + Math.cos(yaw) * r * 0.7;
      g.fx.sparks(v1.set(tx, p.y + 0.25, tz), -Math.cos(yaw), Math.sin(yaw), w.color, 1, 2.6, 0.2, 0.7);
    }
  }

  /** Cyclone: whirl hits around the hero every 0.25 s while they keep walking. */
  private updateCyclone(dt: number): void {
    if ((this.buff.get('cyclone') ?? 0) <= 0) return;
    const p = this.p, w = WEAPONS.axe, r = p.rangeOf(w);
    if ((this.cycloneTick -= dt) > 0) return;
    this.cycloneTick = 0.25;
    this.circle(p.pos.x, p.pos.z, r, p.damageOf(w) * 0.8, w, 2);
    const yaw = this.time * 25;
    this.g.fx.slash({ x: p.pos.x, y: p.y + 0.6, z: p.pos.z, yaw, arc: Math.PI * 2, r0: 0.4, r1: r, dir: 1, color: w.color, dur: 0.24, tail: 0.9, sparkle: 4 });
  }

  private updateZones(dt: number): void {
    const g = this.g;
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const zn = this.zones[i];
      zn.life -= dt;
      const lx = zn.x2 - zn.x, lz = zn.z2 - zn.z, len = Math.hypot(lx, lz);
      const inside = this.foesNear((zn.x + zn.x2) / 2, (zn.z + zn.z2) / 2, len / 2 + zn.r).filter((e) => this.segDist(e, zn) < zn.r + e.radius);
      if ((zn.tick -= dt) <= 0) {
        zn.tick = 0.25;
        for (const e of inside) this.hurt(e, zn.dps * 0.25, 0, 0, zn.w);
      }
      if ((zn.puff -= dt) <= 0) {
        zn.puff = 0.04;
        const t = g.rng.next(), a = g.rng.range(0, Math.PI * 2), r = Math.sqrt(g.rng.next()) * zn.r;
        const x = zn.x + lx * t + Math.cos(a) * r, z = zn.z + lz * t + Math.sin(a) * r, y = g.world.floorY(x, z);
        g.fx.glow(v1.set(x, y + 0.15, z), g.rng.chance(0.5) ? FIRE : 0xffc46b, 0.6, 0.45, 0.8, 0.8);
      }
      if (zn.life <= 0) this.zones.splice(i, 1);
    }
  }

  reset(): void {
    for (const o of this.orbs) this.g.scene.remove(o.spr);
    this.timed = []; this.waves = []; this.orbs = []; this.zones = [];
    this.buff.clear(); this.count.clear(); this.streak.clear(); this.pellets.clear();
    this.momentum = this.stillT = this.hotLeft = this.payloadLeft = 0;
    this.stormSpinT = 0;
    this.castName = '';
    this.castLeft = 0;
    this.castTotal = 0;
  }

  // ─── Helpers ─────────────────────────────────────────────
  private later(t: number, run: () => void): void {
    if (t <= 0) run(); else this.timed.push({ t, run });
  }

  private hurt(e: Enemy, dmg: number, dx: number, dz: number, w: WeaponDef, knock = 0, crit = false): void {
    this.g.damageEnemy(e, dmg, dx, dz, { knock, color: '#' + w.color.toString(16).padStart(6, '0'), src: w, spell: true, crit });
  }

  chill(e: Enemy, t: number, mul: number): void {
    // Overlapping slows keep the strongest one still running.
    e.chillMul = e.chillT > 0 ? Math.min(e.chillMul, mul) : mul;
    e.chillT = Math.max(e.chillT, t);
  }

  /** Damage over time for 3 s; a stronger one replaces a weaker one. Shares the burn timer. */
  private bleed(e: Enemy, dps: number): void {
    e.burnT = 3;
    e.burnDps = Math.max(e.burnDps, dps);
  }

  /** Ride the dash movement toward (ax, az) for `d` units, so walls still stop it. Returns its duration. */
  private dashTo(ax: number, az: number, d: number, speed: number): number {
    const p = this.p;
    if (d <= 0.3) return 0;
    p.dashDir.set(ax, 0, az);
    p.dashSpeed = speed;
    p.dashTimer = d / speed;
    p.invuln = Math.max(p.invuln, p.dashTimer + 0.15);
    return p.dashTimer;
  }

  private fire(x: number, z: number, r: number, life: number, dps: number, w: WeaponDef, x2 = x, z2 = z): void {
    this.zones.push({ x, z, x2, z2, r, life, tick: 0, dps, w, puff: 0 });
  }

  /** Distance from `e` to a zone's centre line. */
  private segDist(e: Enemy, zn: Zone): number {
    const lx = zn.x2 - zn.x, lz = zn.z2 - zn.z, l2 = lx * lx + lz * lz;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((e.pos.x - zn.x) * lx + (e.pos.z - zn.z) * lz) / l2)) : 0;
    return Math.hypot(e.pos.x - (zn.x + lx * t), e.pos.z - (zn.z + lz * t));
  }

  private foesNear(x: number, z: number, r: number): Enemy[] {
    const y = this.p.y;
    return this.g.enemies.filter((e) => e.active && Math.abs(e.y - y) <= LEVEL_H * 1.5 && Math.hypot(e.pos.x - x, e.pos.z - z) < r + e.radius);
  }

  private circle(x: number, z: number, r: number, dmg: number, w: WeaponDef, knock: number): void {
    for (const e of this.foesNear(x, z, r)) {
      const dx = e.pos.x - x, dz = e.pos.z - z, d = Math.hypot(dx, dz) || 1;
      this.hurt(e, dmg, dx / d, dz / d, w, knock);
    }
  }

  /** Hits foes within `r` of (x, z) and inside an `arc`-wide wedge facing (ax, az). Returns them. */
  private cone(x: number, z: number, ax: number, az: number, r: number, arc: number, dmg: number, w: WeaponDef, knock: number): Enemy[] {
    const cosHalf = Math.cos(arc / 2);
    const hit = this.foesNear(x, z, r).filter((e) => {
      const dx = e.pos.x - x, dz = e.pos.z - z, d = Math.hypot(dx, dz) || 1e-4;
      return d < e.radius + 0.4 || (dx * ax + dz * az) / d >= cosHalf;
    });
    for (const e of hit) {
      const dx = e.pos.x - x, dz = e.pos.z - z, d = Math.hypot(dx, dz) || 1;
      this.hurt(e, dmg, dx / d, dz / d, w, knock);
    }
    return hit;
  }

  private coneFx(x: number, z: number, ax: number, az: number, r: number, arc: number, color: number): void {
    const g = this.g, y = this.p.y + 0.7;
    for (let i = 0; i < 26; i++) {
      const a = Math.atan2(ax, az) + g.rng.range(-arc / 2, arc / 2), d = g.rng.range(0.6, r);
      g.fx.glow(v1.set(x + Math.sin(a) * d, y, z + Math.cos(a) * d), color, 0.7 + d * 0.12, 0.35, 0.8, 1);
    }
    g.fx.sparks(v1.set(x + ax * 0.6, y, z + az * 0.6), ax, az, color, 14, 10, 0.3, 1);
  }

  /** A spell melee swing: the same wedge a basic swing hits, without on-hit passives. */
  private strike(w: WeaponDef, ax: number, az: number, range: number, arc: number, dmg: number): void {
    const p = this.p;
    this.cone(p.pos.x, p.pos.z, ax, az, range, arc, dmg, w, w.knockback * 0.5);
    if (arc < 1) this.g.fx.thrust(p.pos.x, p.y + 0.8, p.pos.z, ax, az, 0.3, range, 0.2, w.color, 0.14);
    else this.g.fx.slash({ x: p.pos.x, y: p.y + 0.7, z: p.pos.z, yaw: Math.atan2(ax, az), arc, r0: 0.4, r1: range, dir: -1, color: w.color, dur: 0.16 });
  }

  /** Hits foes along a segment from (x, z). */
  private lineHit(x: number, z: number, ax: number, az: number, len: number, width: number, dmg: number, w: WeaponDef, knock: number): void {
    for (const e of this.foesNear(x + ax * len / 2, z + az * len / 2, len / 2 + width)) {
      const dx = e.pos.x - x, dz = e.pos.z - z, t = dx * ax + dz * az;
      if (t < -e.radius || t > len + e.radius || Math.abs(dx * az - dz * ax) > e.radius + width) continue;
      this.hurt(e, dmg, ax, az, w, knock);
    }
  }

  /** Spawns a spell projectile at cruise height. */
  private shoot(w: WeaponDef, x: number, z: number, ax: number, az: number, o: Shot): void {
    const g = this.g, y = this.p.y + PROJ_Y;
    g.spawnProjectile(x, y, z, ax, az, o.speed ?? (w.projSpeed || 18), o.dmg, true, o.pierce ?? 0, o.range ?? 10, o.color ?? w.color, o.knock ?? 1,
      o.geo ?? g.geoOrb, o.radius ?? 0.18, o.explode ?? 0, 0, BOLT_TRAIL, y, { src: w, spell: o.spell ?? true, onEnd: o.onEnd, scale: o.scale });
  }

  /** A returning throw: flies from (x, z) back to the hero (a fresh shot, so it can hit the same foes again). */
  private flyBack(w: WeaponDef, x: number, z: number, o: Shot): void {
    const p = this.p, dx = p.pos.x - x, dz = p.pos.z - z, d = Math.hypot(dx, dz);
    if (d < 0.6) return;
    this.shoot(w, x, z, dx / d, dz / d, { ...o, range: d, onEnd: undefined });
  }

  private nearest(x: number, z: number, r: number, not?: Enemy): Enemy | null {
    let best: Enemy | null = null, bd = r;
    for (const e of this.g.enemies) {
      if (!e.active || e === not) continue;
      const d = Math.hypot(e.pos.x - x, e.pos.z - z) - e.radius;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }
}

if (import.meta.hot) {
  import.meta.hot.accept((mod) => {
    const s = (window as unknown as { game?: { spells?: Spells } }).game?.spells;
    if (s && mod?.Spells) Object.setPrototypeOf(s, mod.Spells.prototype);
  });
}
