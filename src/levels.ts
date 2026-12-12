/**
 * The 20 levels. A run plays one level: five stages, then it's over. Each level has five
 * difficulties, opened one by one; clearing Easy on a level also opens the next level.
 *
 * Stage contents (elites, bosses) come from one rule in `stagesFor` so the ramp is easy to
 * read and tune; override a level's `stages` by hand where it needs its own character.
 */
import { STAGE_WAVE_TIME, type EnemyKind } from './config';
import type { BiomeId, BiomeMix } from './biomes';
import { PAIR_SLOTS, SETS, type SetDef, type SetSlot } from './sets';

export const DIFFICULTIES = ['Easy', 'Normal', 'Hard', 'Brutal', 'Nightmare'] as const;
/** Depth added per difficulty step: Normal on level 1 plays like Easy on level 5. */
export const DIFFICULTY_DEPTH = 4;

export interface StageDef {
  /** Seconds of mob waves before the bosses come. */
  waveTime: number;
  /** Elites spawned over the waves, spread evenly. */
  elites: number;
  /** Bosses that arrive together when the waves end. Empty = no boss: clear the floor and move on. */
  bosses: EnemyKind[];
}

/** How a level's crowd leans: multipliers on the spitter and bloater spawn weights (grunts fill the rest). */
export interface FoeMix {
  spitter: number;
  bloater: number;
  /** Shown on the Play tab. */
  label: string;
}

/**
 * How many foes a level fields. `size` scales the shared crowd curve (crowdCap); `pack` is how many
 * arrive per spawn burst. Set from the level's biomes, because some biome twists add bodies on
 * their own (meadow grunts come in threes, abyss grunts split) and the count has to absorb that.
 */
export interface Crowd {
  size: number;
  pack: [number, number];
}

const BIOME_CROWD: Record<BiomeId, Crowd> = {
  quarry: { size: 1, pack: [3, 6] },
  meadow: { size: 0.7, pack: [2, 4] }, // each grunt is a pack of three already
  frost: { size: 1, pack: [3, 6] },
  volcanic: { size: 0.9, pack: [3, 5] }, // footprints and lava pools crowd the floor instead
  elven: { size: 1, pack: [3, 6] },
  city: { size: 1, pack: [4, 7] }, // shieldbearers come as a wall
  neon: { size: 0.9, pack: [2, 5] }, // blinkers close distance fast
  abyss: { size: 0.85, pack: [3, 6] }, // grunts split in two
};

/** A mixed level averages its two biomes. */
function crowdFor(mix: BiomeMix): Crowd {
  const a = BIOME_CROWD[mix.a], b = mix.b ? BIOME_CROWD[mix.b] : a;
  return {
    size: (a.size + b.size) / 2,
    pack: [Math.round((a.pack[0] + b.pack[0]) / 2), Math.round((a.pack[1] + b.pack[1]) / 2)],
  };
}

/** Hard ceiling on foes at once at size 1 (keeps the frame rate and the screen readable). */
export const CROWD_MAX = 85;

/**
 * Foes allowed alive at once: grows with how far into the level list the stage is (`levelId` and
 * stage index, never difficulty) and over the stage's waves (`progress` 0 → 1), scaled by the level's size.
 */
export function crowdCap(l: LevelDef, stageIndex: number, progress: number): number {
  const depth = l.id - 1 + stageIndex;
  return Math.round(Math.min(CROWD_MAX, 26 + 3 * depth + 40 * progress) * l.crowd.size);
}

export interface LevelDef {
  /** 1..20 */
  id: number;
  name: string;
  mix: FoeMix;
  crowd: Crowd;
  /** The level's look: one biome, or two mixed by region. */
  biome: BiomeMix;
  stages: StageDef[];
  set: SetDef;
  /** The three set pieces this level drops. */
  setSlots: SetSlot[];
}

const NAMES = [
  'Quarry Gate', 'Broken Steps', 'Frost Hollow', 'Icebound Vault', 'Cinder Path', 'Ember Forge',
  'Moss Cellar', 'Rootdeep', 'Hunter’s Rise', 'Silent Wood', 'Iron Bastion', 'Warlord’s Hall',
  'Storm Spire', 'Thunder Well', 'Raven Cliffs', 'Black Roost', 'Blood Moat', 'Crimson Keep',
  'Abyss Rim', 'The Deep Throne',
];

/**
 * One crowd per level pair, matching its set and setting: the frost and raven levels shoot back,
 * the ember and blood levels rush you with bloaters, the quarry and warlord levels are a brawl.
 */
const MIXES: FoeMix[] = [
  { spitter: 0.6, bloater: 0.6, label: 'Mostly grunts' },
  { spitter: 2, bloater: 0.5, label: 'Spitters keep their distance' },
  { spitter: 0.6, bloater: 2, label: 'Bloaters rush and burst' },
  { spitter: 1, bloater: 1, label: 'A mixed crowd' },
  { spitter: 1.6, bloater: 0.8, label: 'Ranged packs in the trees' },
  { spitter: 0.5, bloater: 1, label: 'A wall of grunts' },
  { spitter: 1.4, bloater: 1.4, label: 'Fire from range, bombs up close' },
  { spitter: 2.2, bloater: 0.6, label: 'Spitters on every ledge' },
  { spitter: 0.8, bloater: 2.2, label: 'Swarms of bloaters' },
  { spitter: 1.5, bloater: 1.5, label: 'Everything at once' },
];

/**
 * One look per level. Pairs share a home biome; a mix on the second level of a pair either
 * leads into the next pair's biome (2, 8, 14) or blends in a darker one late in the list.
 */
const LOOKS: BiomeMix[] = [
  { a: 'quarry' }, { a: 'quarry', b: 'meadow' },
  { a: 'frost' }, { a: 'frost', b: 'quarry' },
  { a: 'volcanic' }, { a: 'volcanic', b: 'city' },
  { a: 'meadow' }, { a: 'meadow', b: 'elven' },
  { a: 'elven' }, { a: 'elven', b: 'abyss' },
  { a: 'city' }, { a: 'city', b: 'volcanic' },
  { a: 'neon' }, { a: 'neon', b: 'frost' },
  { a: 'frost', b: 'abyss' }, { a: 'abyss', b: 'city' },
  { a: 'volcanic', b: 'abyss' }, { a: 'city', b: 'neon' },
  { a: 'abyss' }, { a: 'abyss', b: 'volcanic' },
];

/**
 * Seconds of waves per stage: the first levels are short so a first run is ~8 minutes,
 * the full 130 s from level 7 on.
 */
function waveTimeFor(i: number): number {
  return i < 2 ? 95 : i < 6 ? 115 : STAGE_WAVE_TIME;
}

/** Bosses per stage for level index `i` (0-based): wardens grow in number, the Colossus closes every level. */
function stagesFor(i: number): StageDef[] {
  const wardens = [i >= 10 ? 1 : 0, 1 + (i >= 8 ? 1 : 0), i >= 5 ? 1 : 0, 1 + (i >= 12 ? 1 : 0)];
  return [0, 1, 2, 3, 4].map((s) => ({
    waveTime: waveTimeFor(i),
    elites: 2 + Math.floor(i / 4) + Math.floor(s / 2),
    bosses: s === 4
      ? (i >= 15 ? ['colossus', 'warden'] : ['colossus'])
      : Array.from({ length: wardens[s] }, () => 'warden' as EnemyKind),
  }));
}

export const LEVELS: LevelDef[] = NAMES.map((name, i) => ({
  id: i + 1,
  name,
  mix: MIXES[Math.floor(i / 2)],
  biome: LOOKS[i],
  crowd: crowdFor(LOOKS[i]),
  stages: stagesFor(i),
  set: SETS[Math.floor(i / 2)],
  setSlots: PAIR_SLOTS[i % 2],
}));

/** Highest difficulty cleared per level id (missing = none). */
export type LevelClears = Record<number, number>;

export function levelOpen(clears: LevelClears, id: number): boolean {
  return id === 1 || (clears[id - 1] ?? 0) >= 1;
}

export function difficultyOpen(clears: LevelClears, id: number, d: number): boolean {
  return levelOpen(clears, id) && d >= 1 && d <= DIFFICULTIES.length && (clears[id] ?? 0) >= d - 1;
}

/** The difficulty worth playing next on a level: the first one not cleared yet (or the top one). */
export function nextDifficulty(clears: LevelClears, id: number): number {
  return Math.min(DIFFICULTIES.length, (clears[id] ?? 0) + 1);
}

/** Depth of a level's first stage: drives enemy scaling and item level. */
export function baseDepth(id: number, d: number): number {
  return (id - 1) + DIFFICULTY_DEPTH * (d - 1);
}

/** Item level the first stage drops: the gear power a level + difficulty is built for. */
export function levelPower(id: number, d: number): number {
  return baseDepth(id, d) + 1;
}
