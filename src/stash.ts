/**
 * The account's gear between runs (localStorage), like a Minecraft Dungeons camp:
 * the loadout you descend with and the backpack everything you pick up lands in.
 * Nothing is lost on death: whatever you carried out of a run stays yours.
 */
import { WEAPONS, type WeaponId } from './config';
import { SLOTS, syncUids, type Item, type Slot } from './loot';
import { BAG_SIZE } from './player';

export interface Stash {
  /** Worn between runs. weapon null = the basic weapon picked in the menu grid. */
  gear: Record<Slot, Item | null>;
  backpack: Item[];
}

const KEY = 'trufix.stash.v1';
/** Key from before the rename to Trufix: read once so old saves carry over, removed on the next save. */
const OLD_KEY = 'hacknslash.stash.v1';

export function emptyGear(): Record<Slot, Item | null> {
  return { weapon: null, helm: null, chest: null, gloves: null, boots: null, amulet: null, ring: null };
}

/** Loose shape check: drops anything a schema change made unreadable instead of crashing the menu. */
function valid(it: unknown): it is Item {
  const i = it as Item;
  return !!i && typeof i.uid === 'number' && SLOTS.includes(i.slot) && Array.isArray(i.affixes)
    && (i.slot !== 'weapon' || (!!i.weapon && i.weapon in WEAPONS));
}

export function loadStash(): Stash {
  const s: Stash = { gear: emptyGear(), backpack: [] };
  try {
    const raw = localStorage.getItem(KEY) ?? localStorage.getItem(OLD_KEY);
    if (raw) {
      const d = JSON.parse(raw) as Partial<Stash>;
      for (const slot of SLOTS) {
        const it = d.gear?.[slot];
        if (valid(it) && it.slot === slot && !it.basic) s.gear[slot] = it;
      }
      s.backpack = (d.backpack ?? []).filter(valid).slice(0, BAG_SIZE);
    }
  } catch { /* corrupt save: start empty */ }
  syncUids([...Object.values(s.gear), ...s.backpack]);
  return s;
}

export function saveStash(s: Stash): void {
  localStorage.setItem(KEY, JSON.stringify(s));
  localStorage.removeItem(OLD_KEY);
}

/** Weapon kind the loadout descends with. */
export function loadoutWeapon(s: Stash, basic: WeaponId): WeaponId {
  return s.gear.weapon?.weapon ?? basic;
}
