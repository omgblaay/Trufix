/**
 * Weapon talent trees. Three trees, one per weapon family (melee, ranged, arcane), laid out as node graphs.
 * Each family has one starter weapon; the others come from loot and still use their family's tree.
 * Points come from account levels (one each) and are spent per preset: every preset has
 * the full pool, so a player can keep e.g. a deep Hunt build and a split Blade/Arcana build.
 *
 * Nodes are either 'any' (general stats: apply with every weapon) or 'weapon' (apply only
 * when the run's weapon belongs to the tree's family). A node can be learned once any of its
 * parents has a rank; roots have no parents.
 */
import type { WeaponId } from './config';

export type TreeId = 'blade' | 'hunt' | 'arcana';

/** Everything the trees can change, summed over the learned nodes. All bonuses start at 0. */
export interface TalentFx {
  maxHpPct: number;
  armor: number;
  moveSpeedPct: number;
  xpPct: number;
  /** Global damage (all weapons). */
  damagePct: number;
  rerolls: number;
  critChance: number;
  /** Added to the crit multiplier (0.15 = ×2 → ×2.15). */
  critDmg: number;
  regen: number;
  lifesteal: number;
  pickupPct: number;
  /** Weapon-only (the tree's weapon). */
  wDamagePct: number;
  wAttackSpeed: number;
  wRangePct: number;
  wArcPct: number;
  wKnockPct: number;
  wPierce: number;
  wProjectiles: number;
  /** Explosion radius (projectiles) and pulse radius (nova weapons). */
  wExplodePct: number;
  /** Pulse (nova) weapons only: damage, where projectile weapons get an extra shot instead. */
  wNovaDmgPct: number;
  /** Falcon: 0 = none, 1 = has one, more ranks = faster and longer reach. */
  falcon: number;
}

export function emptyFx(): TalentFx {
  return {
    maxHpPct: 0, armor: 0, moveSpeedPct: 0, xpPct: 0, damagePct: 0, rerolls: 0, critChance: 0, critDmg: 0, regen: 0, lifesteal: 0, pickupPct: 0,
    wDamagePct: 0, wAttackSpeed: 0, wRangePct: 0, wArcPct: 0, wKnockPct: 0, wPierce: 0, wProjectiles: 0, wExplodePct: 0, wNovaDmgPct: 0,
    falcon: 0,
  };
}

export interface TreeDef {
  id: TreeId;
  name: string;
  /** The starter weapon (shown on the tree, offered as a basic weapon). */
  weapon: WeaponId;
  /** Every weapon the tree's weapon talents work with; the starter first. */
  weapons: WeaponId[];
  /** Plural label for the family, e.g. "Melee weapons". */
  family: string;
  /** Tree colour (CSS). */
  color: string;
  blurb: string;
}

export const TREES: TreeDef[] = [
  { id: 'blade', name: 'Blade', weapon: 'sword', weapons: ['sword', 'pole', 'knives', 'axe', 'hammer'], family: 'Melee', color: '#dfe7ff', blurb: 'Melee weapons. Toughness and wide, heavy swings.' },
  { id: 'hunt', name: 'Hunt', weapon: 'bow', weapons: ['bow', 'crossbow', 'pistols', 'shotgun'], family: 'Ranged', color: '#9be564', blurb: 'Ranged weapons. Speed, precision and a falcon.' },
  { id: 'arcana', name: 'Arcana', weapon: 'fireball', weapons: ['fireball', 'tesla'], family: 'Arcane', color: '#ff7a2f', blurb: 'Arcane weapons. Bigger blasts, more XP, more choices.' },
];

/** The weapons a run can start with: one per tree. */
export const STARTER_WEAPONS: WeaponId[] = TREES.map((t) => t.weapon);

/** The tree whose weapon talents work with `weapon`. */
export function treeOf(weapon: WeaponId): TreeDef {
  return TREES.find((t) => t.weapons.includes(weapon))!;
}

export interface NodeDef {
  id: string;
  tree: TreeId;
  name: string;
  max: number;
  /** 'any' = works with every weapon; 'weapon' = only with the tree's weapon. */
  scope: 'any' | 'weapon';
  /** Grid position in the tree: col 0–2, row 0 (top) – 5. */
  col: number;
  row: number;
  /** Learnable once any parent has a rank. Empty = root. */
  parents: string[];
  /** What one rank gives, as a sentence (rank count is shown by the UI). */
  desc: (rank: number) => string;
  apply: (fx: TalentFx, rank: number) => void;
  /** Learning this node unlocks a weapon (challenges.ts) for presets that have it. */
  unlocks?: WeaponId;
}

const N = (
  tree: TreeId, id: string, name: string, max: number, scope: NodeDef['scope'], col: number, row: number, parents: string[],
  desc: NodeDef['desc'], apply: NodeDef['apply'],
): NodeDef => ({ id, tree, name, max, scope, col, row, parents, desc, apply });

export const NODES: NodeDef[] = [
  // ── Blade (Greatsword) ──
  N('blade', 'b_edge', 'Honed Edge', 3, 'weapon', 1, 0, [], (r) => `+${r * 5}% melee damage`, (f, r) => { f.wDamagePct += 0.05 * r; }),
  N('blade', 'b_vital', 'Vitality', 3, 'any', 0, 1, ['b_edge'], (r) => `+${r * 5}% max HP`, (f, r) => { f.maxHpPct += 0.05 * r; }),
  N('blade', 'b_arc', 'Wide Arc', 2, 'weapon', 2, 1, ['b_edge'], (r) => `+${r * 10}% swing arc`, (f, r) => { f.wArcPct += 0.1 * r; }),
  N('blade', 'b_skin', 'Iron Skin', 3, 'any', 0, 2, ['b_vital'], (r) => `+${r * 2} armor`, (f, r) => { f.armor += 2 * r; }),
  N('blade', 'b_heavy', 'Heavy Swing', 2, 'weapon', 2, 2, ['b_arc'], (r) => `+${r * 20}% knockback`, (f, r) => { f.wKnockPct += 0.2 * r; }),
  N('blade', 'b_reach', 'Long Reach', 2, 'weapon', 1, 2, ['b_edge'], (r) => `+${r * 7}% melee range`, (f, r) => { f.wRangePct += 0.07 * r; }),
  N('blade', 'b_blood', 'Bloodletter', 2, 'any', 0, 3, ['b_skin'], (r) => `+${(r * 0.5).toFixed(1)}% lifesteal`, (f, r) => { f.lifesteal += 0.005 * r; }),
  N('blade', 'b_cap', 'Juggernaut', 1, 'weapon', 1, 4, ['b_reach', 'b_heavy', 'b_blood'], () => '+15% melee damage and +15% swing arc', (f, r) => { f.wDamagePct += 0.15 * r; f.wArcPct += 0.15 * r; }),

  // ── Hunt (Longbow) ──
  N('hunt', 'h_fletch', 'Fletching', 3, 'weapon', 1, 0, [], (r) => `+${r * 5}% ranged damage`, (f, r) => { f.wDamagePct += 0.05 * r; }),
  N('hunt', 'h_swift', 'Swiftness', 3, 'any', 0, 1, ['h_fletch'], (r) => `+${r * 3}% move speed`, (f, r) => { f.moveSpeedPct += 0.03 * r; }),
  N('hunt', 'h_draw', 'Quick Draw', 3, 'weapon', 2, 1, ['h_fletch'], (r) => `+${r * 6}% ranged attack speed`, (f, r) => { f.wAttackSpeed += 0.06 * r; }),
  N('hunt', 'h_eye', 'Keen Eye', 3, 'any', 1, 2, ['h_fletch'], (r) => `+${r * 3}% crit chance`, (f, r) => { f.critChance += 0.03 * r; }),
  N('hunt', 'h_falcon', 'Falconer', 1, 'weapon', 0, 2, ['h_swift'], () => 'A falcon spots orbs far beyond your reach, flies to them and sends them to you', (f, r) => { f.falcon += r; }),
  N('hunt', 'h_wings', 'Swift Wings', 2, 'weapon', 0, 3, ['h_falcon'], (r) => `Falcon flies ${r * 30}% faster and spots orbs ${r * 20}% farther`, (f, r) => { f.falcon += r; }),
  N('hunt', 'h_broad', 'Broadheads', 1, 'weapon', 2, 2, ['h_draw'], () => '+1 pierce', (f, r) => { f.wPierce += r; }),
  N('hunt', 'h_long', 'Deadly Aim', 2, 'any', 1, 3, ['h_eye'], (r) => `+${r * 15}% crit damage`, (f, r) => { f.critDmg += 0.15 * r; }),
  N('hunt', 'h_cap', 'Split Arrow', 1, 'weapon', 2, 4, ['h_broad', 'h_long'], () => '+1 projectile per shot', (f, r) => { f.wProjectiles += r; }),

  // ── Arcana (Ember Staff) ──
  N('arcana', 'a_kindle', 'Kindling', 3, 'weapon', 1, 0, [], (r) => `+${r * 5}% arcane damage`, (f, r) => { f.wDamagePct += 0.05 * r; }),
  N('arcana', 'a_scholar', 'Scholar', 3, 'any', 0, 1, ['a_kindle'], (r) => `+${r * 6}% XP gain`, (f, r) => { f.xpPct += 0.06 * r; }),
  N('arcana', 'a_blast', 'Wide Blast', 2, 'weapon', 2, 1, ['a_kindle'], (r) => `+${r * 15}% explosion and pulse radius`, (f, r) => { f.wExplodePct += 0.15 * r; }),
  N('arcana', 'a_fortune', 'Fortune', 3, 'any', 0, 2, ['a_scholar'], (r) => `${r} card reroll${r === 1 ? '' : 's'} per run`, (f, r) => { f.rerolls += r; }),
  N('arcana', 'a_focus', 'Focus', 3, 'weapon', 1, 2, ['a_kindle'], (r) => `+${r * 6}% arcane attack speed`, (f, r) => { f.wAttackSpeed += 0.06 * r; }),
  N('arcana', 'a_well', 'Mana Well', 2, 'any', 0, 3, ['a_fortune'], (r) => `+${(r * 0.4).toFixed(1)} HP regen/s`, (f, r) => { f.regen += 0.4 * r; }),
  N('arcana', 'a_might', 'Might', 3, 'any', 1, 3, ['a_focus'], (r) => `+${r * 4}% damage with every weapon`, (f, r) => { f.damagePct += 0.04 * r; }),
  N('arcana', 'a_cap', 'Twin Flame', 1, 'weapon', 2, 4, ['a_blast', 'a_might'], () => '+1 fireball per cast; pulse weapons deal +25% damage instead', (f, r) => { f.wProjectiles += r; f.wNovaDmgPct += 0.25 * r; }),
];

/** A one-rank node that only unlocks `weapon`. */
const U = (tree: TreeId, id: string, name: string, weapon: WeaponId, col: number, row: number, parent: string): NodeDef => ({
  ...N(tree, id, name, 1, 'any', col, row, [parent], () => `Unlocks the ${name}: wear it and start runs with it`, () => {}),
  unlocks: weapon,
});

NODES.push(
  U('blade', 'b_pole', 'War Pole', 'pole', 2, 3, 'b_heavy'),
  U('blade', 'b_hammer', 'Thunder Maul', 'hammer', 0, 4, 'b_blood'),
  U('hunt', 'h_repeater', 'Repeater', 'crossbow', 1, 4, 'h_long'),
  U('arcana', 'a_tesla', 'Tesla Coil', 'tesla', 1, 4, 'a_might'),
);

export const NODE_BY_ID: Record<string, NodeDef> = Object.fromEntries(NODES.map((n) => [n.id, n]));

// ─── Presets ─────────────────────────────────────────────────
export type NodeRanks = Record<string, number>;

export interface Spec {
  name: string;
  nodes: NodeRanks;
}

export const SPEC_COUNT = 3;

export function defaultSpecs(): Spec[] {
  return Array.from({ length: SPEC_COUNT }, (_, i) => ({ name: `Build ${i + 1}`, nodes: {} }));
}

export function spentIn(spec: Spec, tree?: TreeId): number {
  let s = 0;
  for (const [id, r] of Object.entries(spec.nodes)) if (!tree || NODE_BY_ID[id]?.tree === tree) s += r;
  return s;
}

export function rankOf(spec: Spec, id: string): number {
  return spec.nodes[id] ?? 0;
}

/** Reachable: a root, or any parent has a rank. */
export function isReachable(spec: Spec, n: NodeDef): boolean {
  return n.parents.length === 0 || n.parents.some((p) => rankOf(spec, p) > 0);
}

export function canLearn(spec: Spec, n: NodeDef, freePoints: number): boolean {
  return freePoints > 0 && rankOf(spec, n.id) < n.max && isReachable(spec, n);
}

/**
 * A rank can be taken back unless that leaves a learned node with no learned parent
 * (only matters when this is the last rank).
 */
export function canUnlearn(spec: Spec, n: NodeDef): boolean {
  const r = rankOf(spec, n.id);
  if (r <= 0) return false;
  if (r > 1) return true;
  const after: Spec = { ...spec, nodes: { ...spec.nodes, [n.id]: 0 } };
  return NODES.every((c) => rankOf(after, c.id) === 0 || isReachable(after, c));
}

/** Sums a preset's nodes for a run with `weapon`: 'weapon' nodes count only for their tree's weapon. */
export function talentFx(spec: Spec, weapon: WeaponId): TalentFx {
  const fx = emptyFx();
  for (const n of NODES) {
    const r = rankOf(spec, n.id);
    if (r <= 0) continue;
    if (n.scope === 'weapon' && treeOf(weapon).id !== n.tree) continue;
    n.apply(fx, r);
  }
  return fx;
}
