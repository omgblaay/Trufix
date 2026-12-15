/**
 * Weapon unlocks. The three starters are always open. Four weapons open through a node in
 * their talent tree (per preset: refund the node and the weapon locks again), four through
 * account challenges (permanent: records only grow).
 * Locked weapons still drop as loot; they just can't be worn or picked to start a run.
 */
import type { WeaponId } from './config';
import type { Meta } from './meta';
import { NODES, STARTER_WEAPONS, TREES, rankOf, type TreeId } from './talents';

/** Account-wide counters the challenges read. Counted by the run's aimed weapon family. */
export interface Records {
  kills: Record<TreeId, number>;
  /** Highest level id cleared (any difficulty) per family. */
  clears: Record<TreeId, number>;
  /** XP orbs picked up, any weapon. */
  orbs: number;
  /** One-off feats, by id. */
  feats: string[];
}

export function defaultRecords(): Records {
  return { kills: { blade: 0, hunt: 0, arcana: 0 }, clears: { blade: 0, hunt: 0, arcana: 0 }, orbs: 0, feats: [] };
}

/** Feat id: a boss stage cleared without taking a hit, with a ranged weapon. */
export const FEAT_FLAWLESS_RANGED = 'flawless-ranged';

export interface ChallengeDef {
  weapon: WeaponId;
  kind: 'kills' | 'clear' | 'feat' | 'collect';
  desc: string;
  goal: number;
  progress: (r: Records) => number;
}

export const CHALLENGES: ChallengeDef[] = [
  { weapon: 'knives', kind: 'kills', desc: 'Slay 400 foes with a melee weapon', goal: 400, progress: (r) => r.kills.blade },
  { weapon: 'axe', kind: 'clear', desc: 'Clear level 2 (any difficulty) with a melee weapon', goal: 2, progress: (r) => r.clears.blade },
  { weapon: 'pistols', kind: 'feat', desc: 'Clear a boss stage without getting hit, with a ranged weapon', goal: 1, progress: (r) => (r.feats.includes(FEAT_FLAWLESS_RANGED) ? 1 : 0) },
  { weapon: 'shotgun', kind: 'collect', desc: 'Collect 1,500 XP orbs', goal: 1500, progress: (r) => r.orbs },
];

export function challengeDone(c: ChallengeDef, r: Records): boolean {
  return c.progress(r) >= c.goal;
}

/** Weapons the active preset may use: starters, finished challenges, learned unlock nodes. */
export function unlockedWeapons(m: Meta): Set<WeaponId> {
  const out = new Set<WeaponId>(STARTER_WEAPONS);
  for (const c of CHALLENGES) if (challengeDone(c, m.records)) out.add(c.weapon);
  const spec = m.specs[m.activeSpec];
  for (const n of NODES) if (n.unlocks && rankOf(spec, n.id) > 0) out.add(n.unlocks);
  return out;
}

/** How a weapon opens, for the UI. Null for starters. */
export function unlockSource(w: WeaponId): { node: (typeof NODES)[number] } | { challenge: ChallengeDef } | null {
  if (STARTER_WEAPONS.includes(w)) return null;
  const node = NODES.find((n) => n.unlocks === w);
  if (node) return { node };
  const challenge = CHALLENGES.find((c) => c.weapon === w);
  return challenge ? { challenge } : null;
}

/** One line on how to open a locked weapon. */
export function unlockHint(w: WeaponId): string {
  const s = unlockSource(w);
  if (!s) return '';
  if ('node' in s) return `Learn ${s.node.name} in the ${TREES.find((t) => t.id === s.node.tree)!.name} tree`;
  return s.challenge.desc;
}
