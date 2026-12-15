/**
 * Diablo-style gear for one run: items drop from foes, roll a rarity and random affixes
 * scaled by item level (= depth + 1), and are worn in seven slots. Legendaries add a power
 * (the old item cards: Ember, Storm Coil, Phoenix…), counted into Player.items.
 */
import { WEAPONS, styleOf, type Style, type WeaponId } from './config';
import { SETS, pieceStats, type SetSlot } from './sets';

export type Slot = 'weapon' | 'helm' | 'chest' | 'gloves' | 'boots' | 'amulet' | 'ring';
export const SLOTS: Slot[] = ['weapon', 'helm', 'chest', 'gloves', 'boots', 'amulet', 'ring'];
export const SLOT_NAME: Record<Slot, string> = {
  weapon: 'Weapon', helm: 'Helm', chest: 'Chest', gloves: 'Gloves', boots: 'Boots', amulet: 'Amulet', ring: 'Ring',
};

/** 'set' = a piece of a level's item set (sets.ts): fixed stats, never random. */
export type LootRarity = 'common' | 'magic' | 'rare' | 'legendary' | 'set';
export const LOOT_RARITIES: LootRarity[] = ['common', 'magic', 'rare', 'legendary', 'set'];
export const RARITY_COLOR: Record<LootRarity, string> = {
  common: '#d8dde3', magic: '#6f9bff', rare: '#ffd84a', legendary: '#ff8a2a', set: '#5ee08a',
};
/** Random affixes per rarity, [min, max]. */
const AFFIX_COUNT: Record<LootRarity, [number, number]> = {
  common: [0, 0], magic: [1, 2], rare: [3, 4], legendary: [3, 4], set: [3, 3],
};
/**
 * What disenchanting gives back. Metal is the bulk material and grows with item level;
 * diamonds are the rare part, so only the better rarities (and deep items) return any.
 */
export function disenchantYield(it: Item): { metal: number; diamonds: number } {
  const metal = Math.round(({ common: 2, magic: 4, rare: 8, legendary: 16, set: 12 } as const)[it.rarity] * (1 + 0.06 * (it.ilvl - 1)));
  const diamonds = ({ common: 0, magic: 0, rare: 1, legendary: 3, set: 2 } as const)[it.rarity] + Math.floor(it.ilvl / 25);
  return { metal, diamonds };
}

/** Where an item dropped from; better sources roll better rarities. */
export type LootSource = 'mob' | 'elite' | 'boss';

// ─── Affixes ─────────────────────────────────────────────────
export type StatKey =
  | 'damage' | 'attackSpeed' | 'crit' | 'critDmg' | 'range'
  | 'maxHp' | 'armor' | 'regen' | 'lifesteal'
  | 'moveSpeed' | 'dashCd' | 'pickup' | 'xp'
  /** Damage that only counts for weapons of one attack kind (and auto-weapons of that kind). */
  | 'meleeDamage' | 'projDamage' | 'novaDamage';

interface AffixDef {
  /** Roll range at item level 1. */
  min: number;
  max: number;
  /**
   * Added to the roll per item level, as a fraction of the level-1 value.
   * Flat stats (HP, armor, regen) grow so gear keeps up with deeper foes;
   * percentages grow slowly so they never run away. Item levels reach ~40, so these are
   * 15/39 of the old endless-mode rates (config.ts growth constants).
   */
  growth: number;
  pct: boolean;
  label: string;
  /** Word a magic item takes from its first affix ("Brutal Gauntlets"). */
  prefix: string;
}

export const AFFIXES: Record<StatKey, AffixDef> = {
  damage: { min: 0.04, max: 0.08, growth: 0.024, pct: true, label: 'damage', prefix: 'Brutal' },
  attackSpeed: { min: 0.03, max: 0.06, growth: 0.016, pct: true, label: 'attack speed', prefix: 'Swift' },
  crit: { min: 0.02, max: 0.04, growth: 0.016, pct: true, label: 'crit chance', prefix: 'Keen' },
  critDmg: { min: 0.1, max: 0.2, growth: 0.024, pct: true, label: 'crit damage', prefix: 'Savage' },
  range: { min: 0.04, max: 0.08, growth: 0.016, pct: true, label: 'range', prefix: 'Reaching' },
  maxHp: { min: 6, max: 12, growth: 0.12, pct: false, label: 'max HP', prefix: 'Stout' },
  armor: { min: 1, max: 3, growth: 0.12, pct: false, label: 'armor', prefix: 'Warded' },
  regen: { min: 0.3, max: 0.6, growth: 0.12, pct: false, label: 'HP per second', prefix: 'Mending' },
  lifesteal: { min: 0.005, max: 0.012, growth: 0.016, pct: true, label: 'lifesteal', prefix: 'Leeching' },
  moveSpeed: { min: 0.03, max: 0.06, growth: 0.012, pct: true, label: 'move speed', prefix: 'Fleet' },
  dashCd: { min: 0.04, max: 0.08, growth: 0.012, pct: true, label: 'dash cooldown', prefix: 'Nimble' },
  pickup: { min: 0.15, max: 0.3, growth: 0.016, pct: true, label: 'pickup radius', prefix: 'Grasping' },
  xp: { min: 0.04, max: 0.08, growth: 0.016, pct: true, label: 'XP gain', prefix: 'Wise' },
  meleeDamage: { min: 0.06, max: 0.1, growth: 0.024, pct: true, label: 'melee damage', prefix: 'Cleaving' },
  projDamage: { min: 0.06, max: 0.1, growth: 0.024, pct: true, label: 'ranged damage', prefix: 'Deadeye' },
  novaDamage: { min: 0.06, max: 0.1, growth: 0.024, pct: true, label: 'arcane damage', prefix: 'Thundering' },
};

/** The style stat that boosts a weapon of this family (config.ts styleOf). */
export const STYLE_STAT: Record<Style, StatKey> = { melee: 'meleeDamage', ranged: 'projDamage', nova: 'novaDamage' };

/** Which affixes each slot can roll. Jewelry rolls anything. */
const SLOT_AFFIXES: Record<Slot, StatKey[]> = {
  weapon: ['damage', 'attackSpeed', 'crit', 'critDmg', 'range', 'lifesteal'],
  helm: ['maxHp', 'armor', 'crit', 'xp', 'regen'],
  chest: ['maxHp', 'armor', 'regen', 'lifesteal'],
  gloves: ['attackSpeed', 'crit', 'critDmg', 'damage', 'lifesteal'],
  boots: ['moveSpeed', 'dashCd', 'armor', 'maxHp', 'pickup'],
  amulet: Object.keys(AFFIXES) as StatKey[],
  ring: Object.keys(AFFIXES) as StatKey[],
};

/** The three style damage stats. Gear rolls at most one, so an item never pulls two ways. */
const STYLE_KEYS: readonly StatKey[] = ['meleeDamage', 'projDamage', 'novaDamage'];
/** 'style' stands for one style stat, resolved when drawn, so three style keys take one pool place, not three. */
type PoolEntry = StatKey | 'style';

/** Stats an item of `slot` can still gain, given the ones it has. Weapons never roll style (their kind is the style). */
function affixPool(slot: Slot, have: readonly StatKey[], kind?: WeaponId): PoolEntry[] {
  // Shooting range already outreaches the screen, so ranged weapons skip it.
  const skip = (s: StatKey) => s === 'range' && !!kind && WEAPONS[kind].kind === 'projectile';
  const free = SLOT_AFFIXES[slot].filter((s) => !have.includes(s) && !STYLE_KEYS.includes(s) && !skip(s));
  return slot === 'weapon' || have.some((s) => STYLE_KEYS.includes(s)) ? free : [...free, 'style'];
}

/** Draws one stat from the pool. A style draw leans half the time toward the aimed weapon, like weapon drops do. */
function drawAffix(pool: PoolEntry[], rand: Rand, aimed?: WeaponId): StatKey {
  const e = pool.splice(Math.floor(rand() * pool.length), 1)[0];
  if (e !== 'style') return e;
  return aimed && rand() < 0.5 ? STYLE_STAT[styleOf(WEAPONS[aimed])] : STYLE_KEYS[Math.floor(rand() * STYLE_KEYS.length)];
}

// ─── Legendary powers ────────────────────────────────────────
export type PowerId = 'ember' | 'storm' | 'thorns' | 'bloodthirst' | 'phoenix' | 'volatile'
  | 'frostbite' | 'bulwark' | 'executioner' | 'deadeye';
export const POWERS: Record<PowerId, { name: string; desc: string }> = {
  ember: { name: 'Emberheart', desc: '20% chance on hit to ignite the foe for 5 dmg/s' },
  storm: { name: 'Stormcaller', desc: 'Every 10th hit chains lightning to 3 foes for 15 damage' },
  thorns: { name: 'Thornwall', desc: 'Reflect 50% of melee damage taken back at the attacker' },
  bloodthirst: { name: 'Bloodthirst', desc: 'Heal 1.5 HP per kill' },
  phoenix: { name: 'Phoenix', desc: 'Once per run, revive at 50% HP' },
  volatile: { name: 'Volatile', desc: 'Slain foes have a 35% chance to explode for 12 damage' },
  frostbite: { name: 'Frostbite', desc: '25% chance on hit to chill the foe: 40% slower for 2 s' },
  bulwark: { name: 'Bulwark', desc: 'Every 8 s, the next hit you take is blocked' },
  executioner: { name: 'Executioner', desc: '+60% damage to foes below 30% HP' },
  deadeye: { name: 'Deadeye', desc: 'Every 5th hit is a critical hit' },
};
const POWER_IDS = Object.keys(POWERS) as PowerId[];

// ─── Items ───────────────────────────────────────────────────
export interface Affix { stat: StatKey; value: number }

export interface Item {
  uid: number;
  slot: Slot;
  rarity: LootRarity;
  ilvl: number;
  name: string;
  /**
   * The base's own stat. Weapon: damage multiplier for the aimed weapon (1.0 = starter).
   * Helm / chest / gloves / boots: flat armor. Jewelry: 0 (they get an extra affix instead).
   */
  implicit: number;
  affixes: Affix[];
  power?: PowerId;
  /** Weapon items only: which weapon this is. */
  weapon?: WeaponId;
  /** The free plain weapon a run starts with when the loadout has none; never kept in the backpack. */
  basic?: boolean;
  /** Set pieces only: index into SETS. */
  setId?: number;
  /** Weapons only: tier 1..WEAPON_MAX_TIER, raised at the forge with tempers. Missing = 1. */
  tier?: number;
}

const BASES: Record<Exclude<Slot, 'weapon'>, string[]> = {
  helm: ['Leather Cap', 'Iron Helm', 'Great Helm', 'Crowned Visor'],
  chest: ['Padded Jerkin', 'Chain Mail', 'Plate Cuirass', 'Warlord Plate'],
  gloves: ['Cloth Wraps', 'Leather Gloves', 'Iron Gauntlets', 'Warfists'],
  boots: ['Sandals', 'Leather Boots', 'Iron Greaves', 'Striders'],
  amulet: ['Bone Amulet', 'Silver Amulet', 'Gold Talisman', 'Star Pendant'],
  ring: ['Copper Band', 'Silver Ring', 'Gold Signet', 'Void Loop'],
};
const RARE_A = ['Grim', 'Dread', 'Storm', 'Blood', 'Ash', 'Raven', 'Iron', 'Doom', 'Hollow', 'Ember'];
const RARE_B = ['Bite', 'Veil', 'Ward', 'Song', 'Grasp', 'Mark', 'Shroud', 'Edge', 'Coil', 'Heart'];

let nextUid = 1;

/** After loading saved items: new uids continue past the highest one, so they never collide. */
export function syncUids(items: Iterable<Item | null>): void {
  for (const it of items) if (it && it.uid >= nextUid) nextUid = it.uid + 1;
}

type Rand = () => number;
const between = (r: Rand, a: number, b: number) => a + r() * (b - a);
const pick = <T>(r: Rand, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];

/** Base tier (0..3) grows with item level, so names and armor climb as you go deeper: 1–8, 9–16, 17–24, 25+. */
function tier(ilvl: number): number {
  return Math.min(3, Math.floor((ilvl - 1) / 8));
}

/** Weapon power gained per item level (1.0 at ilvl 1). */
const WEAPON_POWER_PER_ILVL = 0.05;
/** Average armor a body piece of this item level rolls (the roll is ±20% around it). */
function armorAt(ilvl: number): number {
  return (1 + tier(ilvl)) * 1.25 + 0.12 * ilvl;
}

/**
 * Picks a rarity for a drop. `rand()` returns a float in [0, 1).
 * Deeper drops and tougher sources should lean toward better rarities.
 */
export function rollRarity(source: LootSource, ilvl: number, rand: Rand): LootRarity {
  // TODO(human): replace with weighted odds per source that shift toward rare/legendary as ilvl grows.
  // Placeholder: fixed odds that ignore depth.
  const x = rand();
  if (source === 'boss') return x < 0.25 ? 'legendary' : 'rare';
  if (source === 'elite') return x < 0.07 ? 'legendary' : x < 0.35 ? 'rare' : 'magic';
  return x < 0.01 ? 'legendary' : x < 0.08 ? 'rare' : x < 0.4 ? 'magic' : 'common';
}

function rollAffixValue(stat: StatKey, ilvl: number, rand: Rand): number {
  const a = AFFIXES[stat];
  const v = between(rand, a.min, a.max) * (1 + a.growth * (ilvl - 1));
  // Flat HP and armor read as whole numbers; regen keeps one decimal.
  return stat === 'maxHp' || stat === 'armor' ? Math.max(1, Math.round(v)) : stat === 'regen' ? Math.round(v * 10) / 10 : v;
}

function rollImplicit(slot: Slot, ilvl: number, rand: Rand): number {
  if (slot === 'weapon') return 1 + WEAPON_POWER_PER_ILVL * (ilvl - 1) + between(rand, 0, 0.1);
  if (slot === 'amulet' || slot === 'ring') return 0;
  return Math.max(1, Math.round(armorAt(ilvl) * between(rand, 0.8, 1.2)));
}

/**
 * Rolls a fresh item. `weapon` is the run's aimed weapon: half the weapon drops are that kind
 * (usable right away), the rest any kind (for a later loadout).
 */
export function rollItem(source: LootSource, ilvl: number, weapon: WeaponId, rand: Rand, opts: { slot?: Slot; rarity?: LootRarity; kind?: WeaponId } = {}): Item {
  const slot = opts.slot ?? pick(rand, SLOTS);
  const kind = slot === 'weapon' ? (opts.kind ?? (rand() < 0.5 ? weapon : pick(rand, Object.keys(WEAPONS) as WeaponId[]))) : undefined;
  const rarity = opts.rarity ?? rollRarity(source, ilvl, rand);
  const [lo, hi] = AFFIX_COUNT[rarity];
  let count = lo + Math.floor(rand() * (hi - lo + 1));
  if (count > 0 && (slot === 'amulet' || slot === 'ring')) count++;
  const pool = affixPool(slot, [], kind);
  const affixes: Affix[] = [];
  while (affixes.length < count && pool.length) {
    const stat = drawAffix(pool, rand, weapon);
    affixes.push({ stat, value: rollAffixValue(stat, ilvl, rand) });
  }
  const power = rarity === 'legendary' ? pick(rand, POWER_IDS) : undefined;
  const base = kind ? WEAPONS[kind].name : BASES[slot as Exclude<Slot, 'weapon'>][tier(ilvl)];
  const name =
    rarity === 'legendary' ? `${POWERS[power!].name} ${base}`
    : rarity === 'rare' ? `${pick(rand, RARE_A)} ${pick(rand, RARE_B)}`
    : rarity === 'magic' && affixes.length ? `${AFFIXES[affixes[0].stat].prefix} ${base}`
    : base;
  return { uid: nextUid++, slot, rarity, ilvl, name, implicit: rollImplicit(slot, ilvl, rand), affixes, power, weapon: kind };
}

/** Set pieces roll their stats a little above a rare's, since you can't pick which affixes they have. */
const SET_STAT_MULT = 1.15;

/** A set piece: fixed name and stat list from sets.ts, values rolled for `ilvl`. */
export function rollSetItem(setId: number, slot: SetSlot, ilvl: number, rand: Rand): Item {
  const set = SETS[setId];
  const affixes = pieceStats(set, slot).map((stat) => {
    const v = rollAffixValue(stat, ilvl, rand) * SET_STAT_MULT;
    return { stat, value: stat === 'maxHp' || stat === 'armor' ? Math.round(v) : stat === 'regen' ? Math.round(v * 10) / 10 : v };
  });
  return { uid: nextUid++, slot, rarity: 'set', ilvl, name: set.pieces[slot], implicit: rollImplicit(slot, ilvl, rand), affixes, setId };
}

/** The weapon every run starts with: plain, power 1.0, so the old balance is the floor. */
export function starterWeapon(weapon: WeaponId): Item {
  return { uid: nextUid++, slot: 'weapon', rarity: 'common', ilvl: 1, name: `Basic ${WEAPONS[weapon].name}`, implicit: 1, affixes: [], weapon, basic: true };
}

// ─── Totals ──────────────────────────────────────────────────
export type GearTotals = Record<StatKey, number> & { weaponPower: number; powers: Record<PowerId, number> };

export function emptyTotals(): GearTotals {
  const t = Object.fromEntries(Object.keys(AFFIXES).map((k) => [k, 0])) as Record<StatKey, number>;
  return { ...t, weaponPower: 1, powers: Object.fromEntries(POWER_IDS.map((k) => [k, 0])) as Record<PowerId, number> };
}

/** Sums everything a set of worn items gives, set bonuses included. */
export function gearTotals(items: Iterable<Item | null>): GearTotals {
  const t = emptyTotals();
  const sets = new Map<number, number>();
  for (const it of items) {
    if (!it) continue;
    if (it.slot === 'weapon') t.weaponPower = it.implicit * tierMult(it.tier);
    else t.armor += it.implicit;
    for (const a of it.affixes) t[a.stat] += a.value;
    if (it.power) t.powers[it.power]++;
    if (it.setId !== undefined) sets.set(it.setId, (sets.get(it.setId) ?? 0) + 1);
  }
  for (const [id, n] of sets) {
    for (const need of [2, 4, 6] as const) {
      if (n < need) continue;
      const b = SETS[id].bonuses[need];
      for (const a of b.stats) t[a.stat] += a.value;
      if (b.power) t.powers[b.power]++;
    }
  }
  return t;
}

/** How many pieces of a set are worn, and each bonus line with whether it is active. For tooltips. */
export function setStatus(setId: number, worn: Iterable<Item | null>): { name: string; count: number; bonuses: { need: number; text: string; on: boolean }[] } {
  const set = SETS[setId];
  let count = 0;
  for (const it of worn) if (it?.setId === setId) count++;
  const bonuses = ([2, 4, 6] as const).map((need) => {
    const b = set.bonuses[need];
    const parts = b.stats.map((a) => formatStat(a.stat, a.value));
    if (b.power) parts.push(POWERS[b.power].name);
    if (need === 4) parts.push(set.effect);
    return { need, text: parts.join(', '), on: count >= need };
  });
  return { name: set.name, count, bonuses };
}

/**
 * One number for how strong a loadout is: the average item level over all seven slots.
 * Empty slots count as 0, so filling them matters as much as upgrading.
 */
export function gearPower(gear: Record<Slot, Item | null>): number {
  return Math.round(SLOTS.reduce((a, s) => a + (gear[s]?.ilvl ?? 0), 0) / SLOTS.length * 10) / 10;
}

/** "+6% damage", "+12 max HP", "−5% dash cooldown". */
export function formatStat(stat: StatKey, v: number): string {
  const a = AFFIXES[stat];
  // dashCd stores the reduction, so a positive value reads as "−8% dash cooldown".
  const sign = (stat === 'dashCd') === (v >= 0) ? '−' : '+';
  const n = Math.abs(v);
  const num = a.pct ? `${(n * 100).toFixed(n < 0.02 ? 1 : 0)}%` : n < 2 ? n.toFixed(1) : String(Math.round(n));
  return `${sign}${num} ${a.label}`;
}

/** Lines describing an item's stats, in display order. */
export function itemLines(it: Item): string[] {
  const out: string[] = [];
  if (it.slot === 'weapon') {
    out.push(`${Math.round(it.implicit * tierMult(it.tier) * 100)}% weapon power`);
    if ((it.tier ?? 1) > 1) out.push(`Tier ${it.tier} (+${Math.round((tierMult(it.tier) - 1) * 100)}%)`);
  }
  else if (it.implicit) out.push(`${Math.round(it.implicit)} armor`);
  for (const a of it.affixes) out.push(formatStat(a.stat, a.value));
  return out;
}

/** Stat-by-stat difference if `cand` replaced `cur` (cur may be empty). Only the stats that change. */
export function compareItems(cand: Item, cur: Item | null): { label: string; delta: number; better: boolean }[] {
  const a = gearTotals([cand]), b = gearTotals([cur]);
  const out: { label: string; delta: number; better: boolean }[] = [];
  if (cand.slot === 'weapon') {
    const d = a.weaponPower - (cur ? b.weaponPower : 1);
    if (Math.abs(d) > 1e-6) out.push({ label: `${d > 0 ? '+' : '−'}${Math.round(Math.abs(d) * 100)}% weapon power`, delta: d, better: d > 0 });
  }
  for (const k of Object.keys(AFFIXES) as StatKey[]) {
    const d = a[k] - b[k];
    if (Math.abs(d) < 1e-6) continue;
    out.push({ label: formatStat(k, d), delta: d, better: d > 0 });
  }
  return out;
}

// ─── Forge (camp only): spends metal + diamonds ──────────────
export interface Cost { metal: number; diamonds: number }

/** Items stop gaining levels at the forge here; deeper drops can still roll higher. */
export const FORGE_MAX_ILVL = 40;
const NEXT_RARITY: Partial<Record<LootRarity, LootRarity>> = { common: 'magic', magic: 'rare', rare: 'legendary' };

export function upgradeCost(it: Item): Cost | null {
  // Weapons grow by tier instead (temperCost): two axes for one weapon was one too many.
  if (it.slot === 'weapon' || it.ilvl >= FORGE_MAX_ILVL) return null;
  // An item level is worth less than it used to (growth ×15/39), so a step costs about that much less too.
  return { metal: Math.round(6 + 1.2 * it.ilvl), diamonds: 1 + Math.floor(it.ilvl / 10) };
}

/** +1 item level: the implicit and every affix grow exactly as a fresh drop one level deeper would. */
export function upgradeItem(it: Item): void {
  const from = it.ilvl, to = from + 1;
  for (const a of it.affixes) {
    const g = AFFIXES[a.stat].growth;
    const v = a.value * (1 + g * (to - 1)) / (1 + g * (from - 1));
    a.value = a.stat === 'maxHp' || a.stat === 'armor' ? Math.max(a.value + 1, Math.round(v)) : a.stat === 'regen' ? Math.round(v * 10) / 10 : v;
  }
  if (it.slot === 'weapon') it.implicit += WEAPON_POWER_PER_ILVL;
  // Armor keeps its roll and grows with the average, so a forged item tracks a fresh drop of the same level.
  // Left unrounded: rounding every step would freeze small values (1 × 1.09 rounds back to 1). Shown rounded.
  else if (it.slot !== 'amulet' && it.slot !== 'ring') it.implicit *= armorAt(to) / armorAt(from);
  it.ilvl = to;
}

// ─── Weapon tiers (tempers from first clears) ────────────────
export const WEAPON_MAX_TIER = 10;
/** Weapon power multiplier per tier: ×1 at tier 1, ×2.35 at tier 10 (the room left at the top of the curve). */
export function tierMult(tier = 1): number {
  return 1 + 0.15 * (tier - 1);
}
export interface TemperCost extends Cost { tempers: number }
/** Tier T → T+1 costs T tempers plus some metal and diamonds. Null when it can't be tempered. */
export function temperCost(it: Item): TemperCost | null {
  const t = it.tier ?? 1;
  if (it.slot !== 'weapon' || it.basic || t >= WEAPON_MAX_TIER) return null;
  return { tempers: t, metal: 15 * t, diamonds: t };
}
export function temperItem(it: Item): void {
  it.tier = Math.min(WEAPON_MAX_TIER, (it.tier ?? 1) + 1);
}

export function enchantCost(it: Item): Cost | null {
  const next = NEXT_RARITY[it.rarity];
  if (!next) return null;
  return { metal: 10, diamonds: ({ magic: 3, rare: 8, legendary: 20 } as const)[next as 'magic' | 'rare' | 'legendary'] };
}

/** One rarity step up: adds affixes up to the new rarity's minimum, a legendary also gains a power. */
export function enchantItem(it: Item, rand: Rand): void {
  const next = NEXT_RARITY[it.rarity];
  if (!next) return;
  it.rarity = next;
  let want = AFFIX_COUNT[next][0] + (it.slot === 'amulet' || it.slot === 'ring' ? 1 : 0);
  if (next === 'magic') want = Math.max(want, 1);
  const pool = affixPool(it.slot, it.affixes.map((a) => a.stat), it.weapon);
  while (it.affixes.length < want && pool.length) {
    const stat = drawAffix(pool, rand);
    it.affixes.push({ stat, value: rollAffixValue(stat, it.ilvl, rand) });
  }
  const base = it.slot === 'weapon' ? WEAPONS[it.weapon!].name : BASES[it.slot as Exclude<Slot, 'weapon'>][tier(it.ilvl)];
  if (next === 'legendary') {
    it.power = pick(rand, POWER_IDS);
    it.name = `${POWERS[it.power].name} ${base}`;
  } else if (next === 'rare') it.name = `${pick(rand, RARE_A)} ${pick(rand, RARE_B)}`;
  else it.name = `${AFFIXES[it.affixes[0].stat].prefix} ${base}`;
}

/** Crafting forges a fresh magic weapon at your best depth, so it is never worse than what you can find. */
export function craftCost(ilvl: number): Cost {
  return { metal: Math.round(20 + 1.6 * ilvl), diamonds: 3 + Math.floor(ilvl / 8) };
}
export function craftWeapon(weapon: WeaponId, ilvl: number, rand: Rand): Item {
  return rollItem('mob', ilvl, weapon, rand, { slot: 'weapon', rarity: 'magic', kind: weapon });
}
