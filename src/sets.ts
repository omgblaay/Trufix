/**
 * Item sets: ten 6-piece sets, one per pair of levels. The odd level of a pair drops the
 * helm, chest and gloves, the even level the boots, amulet and ring. The weapon is never a
 * set piece: it grows through tiers instead.
 *
 * Every piece has a fixed list of stats (values still roll, by item level) drawn from its
 * set's affinity, and wearing 2 / 4 / 6 pieces of one set adds its bonuses.
 */
import type { PowerId, Slot, StatKey } from './loot';

export type SetSlot = Exclude<Slot, 'weapon'>;
/** What weapon style a set favours. */
export type Affinity = 'melee' | 'ranged' | 'nova' | 'any';

export interface SetBonus {
  stats: { stat: StatKey; value: number }[];
  /** 6 pieces only: a legendary power. */
  power?: PowerId;
}

export interface SetDef {
  id: number;
  name: string;
  affinity: Affinity;
  pieces: Record<SetSlot, string>;
  bonuses: { 2: SetBonus; 4: SetBonus; 6: SetBonus };
}

/**
 * Stats a set of this affinity draws from. The first is the style's own damage stat and goes on
 * every piece; the other two per piece rotate through the rest by slot, so the six pieces differ.
 */
const AFFINITY_POOL: Record<Affinity, StatKey[]> = {
  melee: ['meleeDamage', 'lifesteal', 'maxHp', 'critDmg', 'armor'],
  ranged: ['projDamage', 'attackSpeed', 'crit', 'moveSpeed', 'range'],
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

const set = (id: number, name: string, affinity: Affinity, power: PowerId, p: [string, string, string, string, string, string]): SetDef => ({
  id, name, affinity,
  pieces: { helm: p[0], chest: p[1], gloves: p[2], boots: p[3], amulet: p[4], ring: p[5] },
  bonuses: BONUSES[affinity](power),
});

export const SETS: SetDef[] = [
  set(0, 'Quarryman’s Iron', 'melee', 'thorns', ['Quarry Helm', 'Slab Cuirass', 'Pick Grips', 'Rubble Treads', 'Plumb Amulet', 'Chisel Band']),
  set(1, 'Frostbound Watch', 'ranged', 'frostbite', ['Rime Hood', 'Glacier Coat', 'Icetouch Gloves', 'Drift Boots', 'Hoarfrost Locket', 'Shard Loop']),
  set(2, 'Cinder Rite', 'nova', 'ember', ['Ash Crown', 'Kiln Robe', 'Ember Wraps', 'Coal Striders', 'Pyre Talisman', 'Spark Ring']),
  set(3, 'Mossguard', 'melee', 'bulwark', ['Bark Helm', 'Rootweave Mail', 'Thorn Gauntlets', 'Loam Greaves', 'Seed Pendant', 'Vine Ring']),
  set(4, 'Hollow Hunt', 'ranged', 'volatile', ['Hunter’s Cowl', 'Stalker Leathers', 'Fletcher Gloves', 'Silent Boots', 'Fang Necklace', 'Quarry Mark']),
  set(5, 'Warlord’s Plate', 'melee', 'executioner', ['Warlord Visor', 'Warlord Plate', 'Warlord Fists', 'Warlord Sabatons', 'Warlord Seal', 'Warlord Signet']),
  set(6, 'Stormweaver', 'nova', 'storm', ['Storm Circlet', 'Thunder Vestment', 'Arc Gloves', 'Gale Boots', 'Conduit Amulet', 'Static Coil']),
  set(7, 'Ravenshot', 'ranged', 'deadeye', ['Raven Mask', 'Feathered Brigandine', 'Talon Grips', 'Shadow Step', 'Raven Eye', 'Black Quill Ring']),
  set(8, 'Bloodsworn', 'any', 'bloodthirst', ['Crimson Helm', 'Blood Mail', 'Leech Gauntlets', 'Sanguine Boots', 'Heart Amulet', 'Vein Band']),
  set(9, 'Abyssal Crown', 'any', 'phoenix', ['Abyssal Crown', 'Void Carapace', 'Null Grasp', 'Deepwalk Boots', 'Star Pendant', 'Event Ring']),
];
