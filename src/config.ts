// ─── Rendering ───────────────────────────────────────────────
/** Each game pixel is drawn as PIXEL_SCALE × PIXEL_SCALE screen pixels. */
export const PIXEL_SCALE = 2;
/** World units visible vertically in the orthographic camera. */
export const VIEW_HEIGHT = 14;

// ─── World ───────────────────────────────────────────────────
/** Height of one terrain tier. Entities can step up exactly one tier. */
export const LEVEL_H = 0.85;
export const WALL_H = 2.6;
export const MAP_SIZE = 72;
/** A run is one level: this many stages, then it's over. */
export const STAGES_PER_LEVEL = 5;

// ─── Player movement ─────────────────────────────────────────
export const GRAVITY = 32;
/** Walking off a drop at least this tall (≈ 2 tiers) launches a front flip instead of a plain fall. */
export const FLIP_MIN_DROP = 1.15;
/** Small upward hop on a flip take-off so the spin reads as a leap, not a stumble. */
export const FLIP_HOP_V = 5;
/** How fast the player scales a wall they're pushing into. */
export const CLIMB_SPEED = 4.2;
/** Mobs scale walls too, but slower: the hero can still climb out of reach for a moment. Bosses don't climb. */
export const ENEMY_CLIMB_SPEED = CLIMB_SPEED * 0.45;

// ─── Stage pacing ────────────────────────────────────────────
/**
 * Seconds of mob waves before the stage boss appears. Target: a whole map
 * (5 stages, 4 wardens + the Colossus) takes ~15 minutes, so each stage is
 * ~2:10 of waves + ~40-60 s of boss fight.
 */
export const STAGE_WAVE_TIME = 130;
/** Seconds between elite spawns (first one comes earlier, see ELITE_FIRST). */
export const ELITE_INTERVAL = 28;
export const ELITE_FIRST = 12;
/** Elites are this much tougher than a normal mob of the same kind. */
export const ELITE_HP_MULT = 16;
export const ELITE_DMG_MULT = 1.85;
export const ELITE_SIZE = 1.45;
/**
 * Bosses deal this share of their listed damage. Applies to every boss hit (melee, slams,
 * charges, biome signatures) since they all derive from Enemy.dmg. At 1.0 a Warden charge
 * took ~77 % of a fresh hero's 80 HP; at 0.65 it's ~50 %, so a boss hit hurts but isn't a two-shot.
 */
export const BOSS_DMG_MULT = 0.65;
/** Chance a normal mob drops a coin; elites always drop ELITE_COINS. Coins last one run. */
export const COIN_CHANCE = 0.09;
export const ELITE_COINS = 6;
/** Diamonds are account currency (meta.ts): rare from mobs, sure from elites, a handful from bosses. */
export const DIAMOND_CHANCE = 0.006;
export const ELITE_DIAMONDS = 1;
export const BOSS_DIAMONDS = 3;
/** Coins needed to open the n-th paid chest of a run (0-based). Gets pricier each time. */
export function chestCost(opened: number): number {
  return 10 + 6 * opened;
}
/** Free card rerolls every run starts with (Fortune talent adds more on top). */
export const FREE_REROLLS = 3;
/**
 * Run coins for the n-th bought reroll of a run (0-based, counted after the free ones run out).
 * Starts very cheap and climbs with each use, so rerolling stays a choice, not a reflex.
 */
export function rerollCost(bought: number): number {
  // Triangular: 1, 2, 4, 7, 11, 16… cheap at first, then each step adds one more than the last.
  return 1 + (bought * (bought + 1)) / 2;
}
/** Seconds between ambient chests (first one comes earlier, see CHEST_FIRST). Only these cost coins. */
export const CHEST_INTERVAL = 25;
export const CHEST_FIRST = 12;
/** How many coin-locked chests may wait on the floor at once. */
export const CHEST_MAX = 4;
/**
 * Projectiles fly this far above the shooter's feet. Keep this above LEVEL_H so a
 * shot clears a one-tier ledge but is blocked by taller cliffs or walls.
 */
export const PROJ_Y = 0.95;

// ─── Difficulty curve ────────────────────────────────────────
/**
 * Depth = (level − 1) + 4 × (difficulty − 1) + stage (levels.ts `baseDepth`), 0..39.
 * Foes grow geometrically with depth because the player's power multiplies too
 * (damage × attack speed × crit × weapon level). A linear curve loses to that by stage 2.
 *
 * Tuned so the deepest run (depth 39) ends where the old endless mode topped out (~depth 15):
 * each rate is old^(15/39). Gear growth per item level in loot.ts was scaled by the same 15/39.
 */
export const ENEMY_HP_GROWTH = 1.12;
/** Kept close to gear growth (flat HP/armor rise ~linearly, plus cards); much slower and armor makes builds untouchable. */
export const ENEMY_DMG_GROWTH = 1.072;
/** Bosses grow a bit faster so a stacked build still has to fight them. */
export const BOSS_HP_GROWTH = 1.13;
/** Item procs and auras grow with depth too, but slower than foes: they help, they can't carry. */
export const PROC_GROWTH = 1.065;

/**
 * Lifesteal can heal at most this share of max HP per second, from every source together
 * (gear, Vampiric, bats, Frenzy). Leech is per enemy hit, so without a cap a cleave into a
 * crowd refilled the bar in a few swings.
 */
export const LEECH_CAP = 0.04;

// ─── Difficulty ──────────────────────────────────────────────
/** Levels and their five difficulties live in levels.ts. Extra account XP per difficulty above Easy. */
export const DIFFICULTY_XP_BONUS = 0.25;

/**
 * Armor vs one hit: share of the hit that gets through. The hit's own size sets how much armor
 * it takes to halve it (2.5 × hit), so deeper, harder hits punch through the same armor more.
 * Never below 25%: armor softens hits, it can't erase them.
 */
export const ARMOR_HIT_K = 2.5;
export const ARMOR_MAX_REDUCTION = 0.75;
export function armorTaken(armor: number, hit: number): number {
  const k = ARMOR_HIT_K * Math.max(1, hit);
  return Math.max(1 - ARMOR_MAX_REDUCTION, k / (k + Math.max(0, armor)));
}

export function depthScale(growth: number, depth: number): number {
  return Math.pow(growth, depth);
}

export interface Palette {
  name: string;
  floor: number;
  high: number;
  top: number;
  wall: number;
  bg: number;
  light: number;
  accent: number;
}

export const PALETTES: Palette[] = [
  { name: 'Grey Quarry', floor: 0x6e6c70, high: 0x8c8a8e, top: 0xa9a7ab, wall: 0x403d45, bg: 0x0e0d12, light: 0xfff1d6, accent: 0x6fe3ff },
  { name: 'Frost Vault', floor: 0x5f6f80, high: 0x7a8ea3, top: 0xa3b8cd, wall: 0x2f3a48, bg: 0x0a0f16, light: 0xd6ecff, accent: 0xaef6ff },
  { name: 'Ember Depths', floor: 0x6e5650, high: 0x8b6b60, top: 0xab887a, wall: 0x3d2a27, bg: 0x140a08, light: 0xffd2a8, accent: 0xff7a2f },
  { name: 'Moss Halls', floor: 0x5c6a55, high: 0x76876c, top: 0x97a988, wall: 0x2f3a2b, bg: 0x0a110a, light: 0xeaffd6, accent: 0xb6ff5c },
];

// ─── Weapons ─────────────────────────────────────────────────
export type WeaponId =
  | 'pistols' | 'sword' | 'pole' | 'knives' | 'bow'
  | 'shotgun' | 'axe' | 'hammer' | 'crossbow' | 'tesla' | 'fireball';
/** nova = damage pulse in a circle around the player, no aiming needed. */
export type AttackKind = 'projectile' | 'melee' | 'nova';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  blurb: string;
  kind: AttackKind;
  damage: number;
  /** Seconds between attacks. */
  cooldown: number;
  range: number;
  /** Melee swing arc in radians. */
  arc: number;
  projSpeed: number;
  projCount: number;
  /** Random angular jitter in radians. */
  spread: number;
  pierce: number;
  knockback: number;
  color: number;
  /** Projectiles only: blast radius on impact (0 = no explosion). */
  explode?: number;
  /** Weapon family, when it differs from what the attack kind implies (see styleOf). */
  style?: Style;
}

/**
 * Weapon family: what gear style damage, set bonuses and item badges treat the weapon as.
 * 'nova' is the arcane family (shown as "Arcane"). It follows the attack kind except where a weapon
 * says otherwise: the Ember Staff fires projectiles but is an arcane weapon (talents.ts Arcana tree).
 */
export type Style = 'melee' | 'ranged' | 'nova';
export function styleOf(w: WeaponDef): Style {
  return w.style ?? (w.kind === 'projectile' ? 'ranged' : w.kind);
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  pistols: { id: 'pistols', name: 'Twin Pistols', blurb: 'Rapid alternating shots. Low damage, relentless rate.', kind: 'projectile', damage: 8, cooldown: 0.15, range: 13, arc: 0, projSpeed: 24, projCount: 1, spread: 0.06, pierce: 1, knockback: 0.6, color: 0xffd166 },
  sword: { id: 'sword', name: 'Greatsword', blurb: 'Wide, heavy arcs that hit everything in front of you.', kind: 'melee', damage: 20, cooldown: 0.5, range: 1.8, arc: 2.1, projSpeed: 0, projCount: 0, spread: 0, pierce: 0, knockback: 4.5, color: 0xdfe7ff },
  pole: { id: 'pole', name: 'War Pole', blurb: 'Long, narrow thrusts that keep foes at bay.', kind: 'melee', damage: 18, cooldown: 0.6, range: 2.7, arc: 0.8, projSpeed: 0, projCount: 0, spread: 0, pierce: 0, knockback: 7, color: 0xd9a35f },
  knives: { id: 'knives', name: 'Twin Knives', blurb: 'A flurry of close stabs. Live in their face.', kind: 'melee', damage: 8, cooldown: 0.17, range: 1.4, arc: 1.5, projSpeed: 0, projCount: 0, spread: 0, pierce: 0, knockback: 1, color: 0xb0f0ff },
  bow: { id: 'bow', name: 'Longbow', blurb: 'Slow, heavy arrows that pierce through lines of enemies.', kind: 'projectile', damage: 26, cooldown: 0.75, range: 18, arc: 0, projSpeed: 30, projCount: 1, spread: 0, pierce: 2, knockback: 3, color: 0x9be564 },
  shotgun: { id: 'shotgun', name: 'Scattergun', blurb: 'A short-range fan of pellets. Devastating up close.', kind: 'projectile', damage: 7, cooldown: 0.7, range: 8, arc: 0, projSpeed: 22, projCount: 6, spread: 0.08, pierce: 0, knockback: 2.5, color: 0xff9f43 },
  axe: { id: 'axe', name: 'Whirl Axe', blurb: 'Full spins that cut everything around you.', kind: 'melee', damage: 17, cooldown: 0.75, range: 1.9, arc: Math.PI * 2, projSpeed: 0, projCount: 0, spread: 0, pierce: 0, knockback: 3.5, color: 0xff6b6b },
  hammer: { id: 'hammer', name: 'Thunder Maul', blurb: 'Slow, crushing blows that send foes flying.', kind: 'melee', damage: 36, cooldown: 1.1, range: 2.1, arc: 1.6, projSpeed: 0, projCount: 0, spread: 0, pierce: 0, knockback: 9, color: 0xffe066 },
  crossbow: { id: 'crossbow', name: 'Repeater', blurb: 'Heavy bolts at a measured pace that punch through one foe.', kind: 'projectile', damage: 19, cooldown: 0.55, range: 15, arc: 0, projSpeed: 28, projCount: 1, spread: 0.03, pierce: 1, knockback: 1.5, color: 0xc9a46b },
  tesla: { id: 'tesla', name: 'Tesla Coil', blurb: 'Pulses lightning in a ring around you. No aiming.', kind: 'nova', damage: 14, cooldown: 0.9, range: 3.4, arc: 0, projSpeed: 0, projCount: 0, spread: 0, pierce: 0, knockback: 3, color: 0x7fe9ff },
  fireball: { id: 'fireball', name: 'Ember Staff', blurb: 'Lobs a molten fireball that bursts into flame on impact.', kind: 'projectile', damage: 20, cooldown: 0.9, range: 14, arc: 0, projSpeed: 15, projCount: 1, spread: 0.02, pierce: 0, knockback: 3.5, color: 0xff7a2f, explode: 1.8, style: 'nova' },
};

/** Auto-firing weapons the player can add during a run. */
export const MAX_AUTO_WEAPONS = 2;
/** Player levels at which a new auto-weapon is offered (one per entry). */
export const WEAPON_UNLOCK_LEVELS = [5, 10];
/** Auto-weapons hit softer than the one you aim yourself. */
export const AUTO_DAMAGE_MULT = 0.6;

// ─── Weapon levels ───────────────────────────────────────────
/** Every weapon starts at level 1 and can be upgraded to this level through level-up cards. */
export const WEAPON_MAX_LEVEL = 6;

/** Damage gained per weapon level, and attack speed gained per level. Shown on upgrade cards. */
export const WEAPON_LEVEL_DMG = 0.12;
export const WEAPON_LEVEL_SPEED = 0.04;

/** Damage multiplier at a weapon level: 0.8 at Lv1, 1.4 at Lv6. */
export function weaponLevelDamage(level: number): number {
  return 0.8 + WEAPON_LEVEL_DMG * (level - 1);
}

/** Cooldown multiplier at a weapon level: 4% faster per level, 0.8 at Lv6. */
export function weaponLevelCooldown(level: number): number {
  return 1 - WEAPON_LEVEL_SPEED * (level - 1);
}

/** Extra perks unlocked at levels 3 and 5, by attack kind. */
export const WEAPON_MILESTONES: Record<AttackKind, Record<3 | 5, string>> = {
  projectile: { 3: '+1 projectile', 5: '+1 pierce' },
  melee: { 3: '+20% swing arc', 5: '+15% range' },
  nova: { 3: '+20% pulse radius', 5: '+20% pulse radius' },
};

// ─── Enemies ─────────────────────────────────────────────────
export type EnemyKind = 'grunt' | 'spitter' | 'bloater' | 'warden' | 'colossus';

export interface EnemyDef {
  kind: EnemyKind;
  name: string;
  hp: number;
  speed: number;
  damage: number;
  radius: number;
  /** Visual height, used for damage-number placement. */
  height: number;
  xp: number;
  color: number;
  attackCd: number;
  boss: boolean;
}

export const ENEMIES: Record<EnemyKind, EnemyDef> = {
  grunt: { kind: 'grunt', name: 'Grunt', hp: 32, speed: 3.1, damage: 15, radius: 0.38, height: 1.0, xp: 3, color: 0xa0522d, attackCd: 0.85, boss: false },
  spitter: { kind: 'spitter', name: 'Spitter', hp: 22, speed: 2.6, damage: 11, radius: 0.36, height: 0.8, xp: 4, color: 0x6abe30, attackCd: 1.9, boss: false },
  bloater: { kind: 'bloater', name: 'Bloater', hp: 16, speed: 4.4, damage: 36, radius: 0.42, height: 0.9, xp: 3, color: 0xff8c1a, attackCd: 0, boss: false },
  warden: { kind: 'warden', name: 'Stone Warden', hp: 950, speed: 2.8, damage: 28, radius: 0.9, height: 2.0, xp: 40, color: 0x8e44ad, attackCd: 1.2, boss: true },
  colossus: { kind: 'colossus', name: 'The Colossus', hp: 2800, speed: 2.4, damage: 38, radius: 1.3, height: 2.9, xp: 150, color: 0x3a3742, attackCd: 1.25, boss: true },
};
