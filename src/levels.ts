/**
 * The 20 levels. A run plays one level: five stages, then it's over. Each level has five
 * difficulties, opened one by one; clearing Easy on a level also opens the next level.
 *
 * Stage contents (elites, bosses) come from one rule in `stagesFor` so the ramp is easy to
 * read and tune; override a level's `stages` by hand where it needs its own character.
 */
import { PALETTES, STAGE_WAVE_TIME, type EnemyKind } from './config';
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

export interface LevelDef {
  /** 1..20 */
  id: number;
  name: string;
  mix: FoeMix;
  /** Index into PALETTES. */
  palette: number;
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
  palette: Math.floor(i / 2) % PALETTES.length,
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
