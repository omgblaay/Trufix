/** Account-level progression that persists between runs (localStorage). */

import { defaultRecords, type Records } from './challenges';
import { defaultSpecs, spentIn, SPEC_COUNT, NODE_BY_ID, type Spec } from './talents';

export interface Meta {
  accountXp: number;
  /** Talent presets (talents.ts). Each one has the whole point pool. */
  specs: Spec[];
  activeSpec: number;
  /** Challenge counters (challenges.ts). */
  records: Records;
  bestDepth: number;
  runs: number;
  /** Highest difficulty cleared per level id (levels.ts). Clearing Easy on a level opens the next level. */
  levels: Record<number, number>;
  /** Weapon-tier tokens: one per first clear of a level on a difficulty. Spent at the forge. */
  tempers: number;
  /** Account currencies: diamonds drop in runs and come from disenchanting; metal only from disenchanting. Both feed the forge. */
  diamonds: number;
  metal: number;
}

const KEY = 'trufix.meta.v1';
/** Key from before the rename to Trufix: read once so old saves carry over, removed on the next save. */
const OLD_KEY = 'hacknslash.meta.v1';

function defaults(): Meta {
  return {
    accountXp: 0,
    specs: defaultSpecs(),
    activeSpec: 0,
    records: defaultRecords(),
    bestDepth: 0,
    runs: 0,
    levels: {},
    tempers: 0,
    diamonds: 0,
    metal: 0,
  };
}

export function loadMeta(): Meta {
  const d = defaults();
  try {
    const raw = localStorage.getItem(KEY) ?? localStorage.getItem(OLD_KEY);
    if (!raw) return d;
    const m = JSON.parse(raw) as Partial<Meta> & { tier?: number };
    // Old saves had one global tier ladder instead of levels. Each tier above Novice meant a Colossus
    // kill on the tier below, so carry it over as level 1 cleared that far (no tempers: those are new).
    // The flat talents (pre-trees) are dropped: their points come back, since the pool is counted from account level.
    const { tier, talents: _oldTalents, ...rest } = m as typeof m & { talents?: unknown };
    const levels = m.levels ?? (tier && tier > 1 ? { 1: Math.min(5, tier - 1) } : {});
    const specs = defaultSpecs().map((def, i) => {
      const s = m.specs?.[i];
      if (!s) return def;
      // Forget nodes that no longer exist.
      const nodes = Object.fromEntries(Object.entries(s.nodes ?? {}).filter(([id, r]) => NODE_BY_ID[id] && r > 0).map(([id, r]) => [id, Math.min(r, NODE_BY_ID[id].max)]));
      return { name: s.name || def.name, nodes };
    });
    const activeSpec = Math.min(SPEC_COUNT - 1, Math.max(0, m.activeSpec ?? 0));
    const r = m.records;
    const records: Records = r
      ? { ...d.records, ...r, kills: { ...d.records.kills, ...r.kills }, clears: { ...d.records.clears, ...r.clears }, feats: [...(r.feats ?? [])] }
      : seedRecords(levels);
    return { ...d, ...rest, levels, specs, activeSpec, records };
  } catch {
    return d;
  }
}

/**
 * One-time migration for saves from before challenges: level clears were recorded without the
 * weapon, so every family gets credit for the highest level cleared (only once, when the save
 * has no records yet, so later clears still count per family).
 */
function seedRecords(levels: Record<number, number>): Records {
  const r = defaultRecords();
  const top = Math.max(0, ...Object.entries(levels).filter(([, d]) => d > 0).map(([id]) => Number(id)));
  r.clears = { blade: top, hunt: top, arcana: top };
  return r;
}

export function saveMeta(m: Meta): void {
  localStorage.setItem(KEY, JSON.stringify(m));
  localStorage.removeItem(OLD_KEY);
}

export function xpForAccountLevel(level: number): number {
  return Math.round(80 * Math.pow(level, 1.5));
}

export function accountLevel(xp: number): { level: number; into: number; need: number } {
  let level = 1;
  let rem = xp;
  while (rem >= xpForAccountLevel(level)) {
    rem -= xpForAccountLevel(level);
    level++;
  }
  return { level, into: rem, need: xpForAccountLevel(level) };
}

/** Points earned so far: one per account level. Every preset gets all of them. */
export function totalTalentPoints(m: Meta): number {
  return accountLevel(m.accountXp).level - 1;
}

export function activeSpec(m: Meta): Spec {
  return m.specs[m.activeSpec];
}

/** Unspent points in the active preset. */
export function talentPoints(m: Meta): number {
  return totalTalentPoints(m) - spentIn(activeSpec(m));
}
