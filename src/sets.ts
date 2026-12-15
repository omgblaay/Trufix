/**
 * Item sets: ten 6-piece sets, one per pair of levels. The odd level of a pair drops the
 * helm, chest and gloves, the even level the boots, amulet and ring. The weapon is never a
 * set piece: it grows through tiers instead.
 *
 * Every piece has a fixed list of stats (values still roll, by item level) drawn from its
 * set's affinity, and wearing 2 / 4 / 6 pieces of one set adds its bonuses.
 */
import type { PowerId, Slot, StatKey } from './loot';
import type { BiomeMix } from './biomes';
import type { Style } from './config';

export type SetSlot = Exclude<Slot, 'weapon'>;
/** What weapon style a set favours. */
export type Affinity = Style | 'any';

export interface SetBonus {
  stats: { stat: StatKey; value: number }[];
  /** 6 pieces only: a legendary power. */
  power?: PowerId;
}

export interface SetDef {
  id: number;
  name: string;
  affinity: Affinity;
  /** The biome the set belongs to (two for the sets that drop on mixed levels). Shown as its icon. */
  biome: BiomeMix;
  pieces: Record<SetSlot, string>;
  bonuses: { 2: SetBonus; 4: SetBonus; 6: SetBonus };
  /** The 4-piece biome effect (setEffects.ts runs it). */
  effect: string;
}

/**
 * Wearing 2+ pieces of a set inside one of its own biomes "resonates": +10 % damage, and its
 * 4-piece effect already works from 2 pieces. Replaying a set's levels with it on pays off.
 */
export const RESONANCE_DAMAGE = 0.1;

/** 4-piece effects, by set id. */
const EFFECTS = [
  'Melee hits have a 15% chance to stun for 0.5 s',
  'Ranged hits chill; the third chill within 2 s freezes for 1 s',
  'Kills set foes within 1.8 m on fire',
  'Stand still 1 s to take root: regenerate 2% HP/s and reflect 50% of damage taken',
  'Ranged kills loose 2 homing sparks at nearby foes',
  'Every 4th melee hit is a critical execution',
  'Every 3rd arcane hit arcs to 2 nearby foes',
  'Critical hits mark foes for 4 s: marked foes take 25% more damage',
  'Below 40% HP: lifesteal doubled, and foes near you burn',
  'Dashing leaves a void rift that pulls foes in for 2 s',
];

/**
 * Stats a set of this affinity draws from. The first is the style's own damage stat and goes on
 * every piece; the other two per piece rotate through the rest by slot, so the six pieces differ.
 */
const AFFINITY_POOL: Record<Affinity, StatKey[]> = {
  melee: ['meleeDamage', 'lifesteal', 'maxHp', 'critDmg', 'armor'],
  ranged: ['projDamage', 'attackSpeed', 'crit', 'moveSpeed', 'critDmg'],
  nova: ['novaDamage', 'attackSpeed', 'regen', 'maxHp', 'dashCd'],
  any: ['damage', 'crit', 'maxHp', 'lifesteal', 'attackSpeed'],
};
const SET_SLOTS: SetSlot[] = ['helm', 'chest', 'gloves', 'boots', 'amulet', 'ring'];

/** The fixed stat list of one set piece. */
export function pieceStats(set: SetDef, slot: SetSlot): StatKey[] {
  const pool = AFFINITY_POOL[set.affinity], i = SET_SLOTS.indexOf(slot);
  return [pool[0], pool[1 + (i % 4)], pool[1 + ((i + 1) % 4)]];
}

/** 2 and 4 pieces: percentages, so they matter the same on level 1 and level 20. 6 pieces: a power + more style damage. */
const BONUSES: Record<Affinity, (power: PowerId) => SetDef['bonuses']> = {
  melee: (power) => ({
    2: { stats: [{ stat: 'meleeDamage', value: 0.12 }] },
    4: { stats: [{ stat: 'critDmg', value: 0.3 }, { stat: 'lifesteal', value: 0.01 }] },
    6: { stats: [{ stat: 'meleeDamage', value: 0.2 }], power },
  }),
  ranged: (power) => ({
    2: { stats: [{ stat: 'projDamage', value: 0.12 }] },
    4: { stats: [{ stat: 'attackSpeed', value: 0.1 }, { stat: 'crit', value: 0.05 }] },
    6: { stats: [{ stat: 'projDamage', value: 0.2 }], power },
  }),
  nova: (power) => ({
    2: { stats: [{ stat: 'novaDamage', value: 0.12 }] },
    4: { stats: [{ stat: 'attackSpeed', value: 0.1 }, { stat: 'range', value: 0.1 }] },
    6: { stats: [{ stat: 'novaDamage', value: 0.2 }], power },
  }),
  any: (power) => ({
    2: { stats: [{ stat: 'damage', value: 0.08 }] },
    4: { stats: [{ stat: 'crit', value: 0.05 }, { stat: 'critDmg', value: 0.25 }] },
    6: { stats: [{ stat: 'damage', value: 0.12 }], power },
  }),
};

/** The three slots each level of a pair drops: first level, second level. */
export const PAIR_SLOTS: [SetSlot[], SetSlot[]] = [['helm', 'chest', 'gloves'], ['boots', 'amulet', 'ring']];

const set = (id: number, name: string, affinity: Affinity, power: PowerId, biome: BiomeMix, p: [string, string, string, string, string, string]): SetDef => ({
  id, name, affinity, biome,
  pieces: { helm: p[0], chest: p[1], gloves: p[2], boots: p[3], amulet: p[4], ring: p[5] },
  bonuses: BONUSES[affinity](power),
  effect: EFFECTS[id],
});

export const SETS: SetDef[] = [
  set(0, 'Quarryman’s Iron', 'melee', 'thorns', { a: 'quarry' }, ['Quarry Helm', 'Slab Cuirass', 'Pick Grips', 'Rubble Treads', 'Plumb Amulet', 'Chisel Band']),
  set(1, 'Frostbound Watch', 'ranged', 'frostbite', { a: 'frost' }, ['Rime Hood', 'Glacier Coat', 'Icetouch Gloves', 'Drift Boots', 'Hoarfrost Locket', 'Shard Loop']),
  set(2, 'Cinder Rite', 'nova', 'ember', { a: 'volcanic' }, ['Ash Crown', 'Kiln Robe', 'Ember Wraps', 'Coal Striders', 'Pyre Talisman', 'Spark Ring']),
  set(3, 'Mossguard', 'melee', 'bulwark', { a: 'meadow' }, ['Bark Helm', 'Rootweave Mail', 'Thorn Gauntlets', 'Loam Greaves', 'Seed Pendant', 'Vine Ring']),
  set(4, 'Hollow Hunt', 'ranged', 'volatile', { a: 'elven' }, ['Hunter’s Cowl', 'Stalker Leathers', 'Fletcher Gloves', 'Silent Boots', 'Fang Necklace', 'Quarry Mark']),
  set(5, 'Warlord’s Plate', 'melee', 'executioner', { a: 'city' }, ['Warlord Visor', 'Warlord Plate', 'Warlord Fists', 'Warlord Sabatons', 'Warlord Seal', 'Warlord Signet']),
  set(6, 'Stormweaver', 'nova', 'storm', { a: 'neon' }, ['Storm Circlet', 'Thunder Vestment', 'Arc Gloves', 'Gale Boots', 'Conduit Amulet', 'Static Coil']),
  set(7, 'Ravenshot', 'ranged', 'deadeye', { a: 'frost', b: 'abyss' }, ['Raven Mask', 'Feathered Brigandine', 'Talon Grips', 'Shadow Step', 'Raven Eye', 'Black Quill Ring']),
  set(8, 'Bloodsworn', 'any', 'bloodthirst', { a: 'volcanic', b: 'abyss' }, ['Crimson Helm', 'Blood Mail', 'Leech Gauntlets', 'Sanguine Boots', 'Heart Amulet', 'Vein Band']),
  set(9, 'Abyssal Crown', 'any', 'phoenix', { a: 'abyss' }, ['Abyssal Crown', 'Void Carapace', 'Null Grasp', 'Deepwalk Boots', 'Star Pendant', 'Event Ring']),
];
