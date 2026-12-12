/** Account-level progression that persists between runs (localStorage). */

export type TalentId = 'vitality' | 'might' | 'swiftness' | 'resilience' | 'scholar' | 'fortune';
export type TalentRanks = Record<TalentId, number>;

export interface TalentDef {
  id: TalentId;
  name: string;
  max: number;
  /** One plain sentence on what the talent does, shown on its menu card. */
  about: string;
  desc: (rank: number) => string;
}

export const TALENTS: TalentDef[] = [
  { id: 'vitality', name: 'Vitality', max: 5, about: 'Start every run with a bigger health pool.', desc: (r) => `+${r * 5}% max HP` },
  { id: 'might', name: 'Might', max: 5, about: 'Every hit from every weapon lands harder.', desc: (r) => `+${r * 4}% damage` },
  { id: 'swiftness', name: 'Swiftness', max: 5, about: 'Run faster to kite foes and dodge attacks.', desc: (r) => `+${r * 3}% move speed` },
  { id: 'resilience', name: 'Resilience', max: 5, about: 'Armor shaves damage off every hit you take.', desc: (r) => `+${r * 2} armor` },
  { id: 'scholar', name: 'Scholar', max: 5, about: 'Level up sooner and see more upgrade cards.', desc: (r) => `+${r * 6}% XP gain` },
  { id: 'fortune', name: 'Fortune', max: 3, about: 'Reroll a level-up offer you don\'t like.', desc: (r) => `${r} card reroll${r === 1 ? '' : 's'} per run` },
];

export interface Meta {
  accountXp: number;
  talents: TalentRanks;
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
    talents: { vitality: 0, might: 0, swiftness: 0, resilience: 0, scholar: 0, fortune: 0 },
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
    const { tier, ...rest } = m;
    const levels = m.levels ?? (tier && tier > 1 ? { 1: Math.min(5, tier - 1) } : {});
    return { ...d, ...rest, levels, talents: { ...d.talents, ...(m.talents ?? {}) } };
  } catch {
    return d;
  }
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

export function talentPoints(m: Meta): number {
  const spent = Object.values(m.talents).reduce((a, b) => a + b, 0);
  return accountLevel(m.accountXp).level - 1 - spent;
}
