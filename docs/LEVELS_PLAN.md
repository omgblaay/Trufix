# Plan: levels, per-level difficulties, item sets, weapon tiers

Status: draft, not implemented. Items marked **[call]** are my decisions where the request was silent;
items marked **[open]** need an answer before or during implementation.

## 1. What changes, in one paragraph

Today a run is endless: map after map, 5 stages each (`STAGES_PER_MAP`), a Warden on stages 1–4 and the
Colossus on 5, with one global difficulty ladder (`TIERS`, `meta.tier`) and fully random loot (`rollItem`).
After this change a **run is one level = exactly 5 stages** and ends in victory after stage 5. There are
**20 hand-defined levels**, each with **5 difficulties** unlocked one by one. Each level drops **3 fixed
set items**; levels pair up (1+2, 3+4, …) so each pair completes one **6-piece set**. Clearing a difficulty
lets you raise your **weapon tier**. Set items carry **weapon-type affinities** (melee / ranged / nova gear).

## 2. Data model

### 2.1 `src/levels.ts` (new)

```ts
export type Difficulty = 1 | 2 | 3 | 4 | 5;
export const DIFFICULTIES = ['Easy', 'Normal', 'Hard', 'Brutal', 'Nightmare'];

export interface StageDef {
  waveTime: number;            // seconds of waves before the boss (today: STAGE_WAVE_TIME = 130)
  elites: number;              // exact elite count this stage (replaces ELITE_INTERVAL timer)
  bosses: EnemyKind[];         // [] = no boss, ['warden'], ['warden','warden'], ['colossus'] …
  mix?: Partial<Record<EnemyKind, number>>; // spawn weights; default = today's mix
}

export interface LevelDef {
  id: number;                  // 1..20
  name: string;
  palette: number;             // index into PALETTES
  stages: [StageDef, StageDef, StageDef, StageDef, StageDef];
  setId: SetId;                // = sets[Math.floor((id-1)/2)]
  setSlots: [Slot, Slot, Slot]; // odd level: helm/chest/gloves, even level: boots/amulet/ring  [call]
}
```

Example composition (illustrates the ramp, numbers to tune):

| Level | S1 | S2 | S3 | S4 | S5 |
|---|---|---|---|---|---|
| 1 | 2 elites, no boss | 3 elites, Warden | 3 elites | 4 elites, Warden | 4 elites, Colossus |
| 2 | 3 elites, Warden | 3 elites | 4 elites, Warden | 4 elites, Warden | 5 elites, Colossus |
| … | | | | | |
| 20 | 5 elites, 2 Wardens | 6 elites, Warden | 6 elites, 2 Wardens | 7 elites, 2 Wardens | 8 elites, Colossus + Warden |

**[call]** A stage with no boss ends when the wave clock runs out and the floor is cleared, then the portal opens.
**[call]** Multiple bosses: `this.boss` becomes `this.bosses: Enemy[]`; the boss bar shows the sum (or the
first alive). Portal unseals when all bosses + all foes are dead — the same rule as today.

### 2.2 Level progress in `Meta` (`src/meta.ts`)

```ts
levels: Record<number, number>; // levelId -> highest difficulty cleared (0 = none)
tempers: number;                // weapon-tier tokens, see §5
```

- Difficulty `D` of a level is open if `D === 1` or `levels[id] >= D - 1`. (As requested.)
- **[open]** Level unlock is not specified. **[call]** Level `N+1` Easy opens when level `N` Easy is cleared.
  Without this, all 20 levels are open from the start and the item-set pairing loses its sense of progress.
- Remove `meta.tier` and `TIERS`/`TIER_DEPTH`; migrate: old `meta.tier = t` → treat level 1 as cleared up to
  `min(5, t-1)`. Bump the storage key only if migration gets messy.

## 3. Difficulty scaling (the risky part)

Today `depth = map*5 + stage + 4*(tier-1)` drives HP/damage (`ENEMY_HP_GROWTH = 1.3` per depth, geometric)
and item level. New formula **[call]**:

```
depth = (levelId - 1) + 4 * (difficulty - 1) + stageIndex      // range 0 .. 19+16+4 = 39
ilvl  = depth + 1
```

So level 20 Easy ≈ level 1 Nightmare — later levels and higher difficulties overlap, as tiers do today.

**Problem:** `1.3^39 ≈ 28 000×` enemy HP. Today's curve was tuned for depth ~0–15.

**Decided: flatten the growth** so depth 39 lands where today's depth ~15 lands (the top end players
already reach and that is balanced). Rule: `new = old^(15/39)`.

| Constant | Old | Old at depth 15 | New | New at depth 39 |
|---|---|---|---|---|
| `ENEMY_HP_GROWTH` | 1.30 | 51× | **1.12** | 83× |
| `ENEMY_DMG_GROWTH` | 1.20 | 15× | **1.072** | 15× |
| `BOSS_HP_GROWTH` | 1.34 | 80× | **1.13** | 118× |
| `PROC_GROWTH` | 1.18 | 12× | **1.065** | 12× |

HP ends a bit higher than today's top on purpose: 40 item levels of gear (vs ~16 today) give more player power.

**Knock-on effects (must be done in the same step, or the game gets far too easy mid-way):**

1. **Gear growth per ilvl must drop too.** Gear grows linearly per ilvl (`AFFIXES[*].growth`, weapon implicit
   `+0.12/ilvl` in `rollImplicit`/`upgradeItem`, armor implicit). Enemies at depth 15 drop from 51× to 5.5×,
   but an ilvl-16 item stays as strong as today → player crushes levels 1–15. Scale every per-ilvl growth by
   roughly `15/39 ≈ 0.4` (e.g. weapon implicit `+0.12 → +0.05`/ilvl, `damage.growth 0.06 → 0.025`), then tune by play.
2. `FORGE_MAX_ILVL 30 → 40`; `disenchantYield`, `upgradeCost`, `craftCost` formulas reach ilvl 40 — check costs stay sane.
3. Stage-to-stage steps get smaller (×1.12 instead of ×1.3 HP per stage). The in-stage ramp
   (`1 + 0.25 * stageProgress`) and the per-stage elite/boss counts in `LevelDef` now carry more of the
   "this stage is harder" feel — that's intended, it's what the level data is for.
4. Weapon tiers (§5) add power on top of gear; budget them inside the 83× ceiling (e.g. tier 10 ≈ ×2.5 damage),
   not on top of it, or the top difficulties become trivial for tempered weapons.

**Balance check (step 4 of §8):** level 1 Easy, level 10 Normal and level 20 Nightmare with a fresh-drop
loadout of the matching ilvl should take roughly the same time-to-kill per mob.

Remove `runPressure`'s 20-minute ramp or shorten it to ~12 min, since a run is now ~12–15 min max.

## 4. Item sets

### 4.1 Definition — `src/sets.ts` (new)

10 sets × 6 pieces. **The weapon is not a set slot** (7 slots − weapon = exactly 6, matching "3 + 3");
the weapon progresses through tiers instead (§5).

```ts
export type Affinity = 'melee' | 'ranged' | 'nova' | 'any';

export interface SetDef {
  id: SetId;
  name: string;                // "Warlord's Iron"
  affinity: Affinity;          // what weapon style the set favours
  pieces: Record<Exclude<Slot,'weapon'>, { name: string; stats: StatKey[] }>; // fixed affix list per piece
  bonuses: { 2: SetBonus; 4: SetBonus; 6: SetBonus }; // [open] see below
}
```

- `Item` gains `setId?: SetId`. A set item has a **fixed name and fixed affix list**; only the values roll,
  scaled by ilvl (reuse `rollAffixValue`). Rarity: always `'rare'` color band, or a new `'set'` rarity (green). **[call]** new `'set'` rarity, so it reads at a glance.
- **[open] Set bonuses:** you didn't ask for 2/4/6-piece bonuses. Without them a "set" is just a themed drop
  list. Recommended: yes, small 2/4 bonuses and a build-defining 6-piece bonus (e.g. a legendary power).

### 4.2 Weapon-type stats ("this gear is better for this weapon")

New affixes in `AFFIXES` that only apply when the aimed weapon matches:

| StatKey | Applies to | Example |
|---|---|---|
| `meleeDamage` | `kind === 'melee'` | +12% melee damage |
| `projDamage` | `kind === 'projectile'` | +12% projectile damage |
| `novaDamage` | `kind === 'nova'` | +12% pulse damage |
| `meleeArc` / `projPierce` / `novaRadius` | same | style-specific utility |

Set pieces draw from their affinity's pool (melee set: `meleeDamage`, `lifesteal`, `armor`, `meleeArc`;
ranged set: `projDamage`, `attackSpeed`, `crit`, `projPierce`…). Tooltip greys out a stat that doesn't apply
to the current weapon, so "wrong" gear is visibly weaker, not secretly weaker.
Spread 10 sets as roughly 4 melee, 3 ranged, 2 nova, 1 any. **[call]**

### 4.3 Drops

- **[call]** Per stage: bosses always drop 1 item of the level's 3 set slots; elites have ~20% to drop one;
  the stage-5 Colossus drops 1 guaranteed + 1 extra. Mobs and chests keep dropping today's random items, so the
  backpack still fills with forge material.
- Duplicates allowed (better rolls / higher ilvl from higher difficulty) — that is the reason to replay.
- **[open]** Should random non-set drops stay at all? Keeping them means set items compete with random rares;
  dropping them makes loot very narrow. Recommended: keep, but lower their rate.

## 5. Weapon tiers

**Decided: token model.** Every **first** clear of a (level, difficulty) grants 1 *Temper*. Forge: tier T→T+1
costs T tempers + metal/diamonds. 100 possible first clears, max tier e.g. 10 → ~55 tempers needed, so you
must play broadly, not just grind one level. (Rejected: a cap equal to the highest difficulty cleared — one
Nightmare clear on level 1 would max it and make the other 19 levels worthless for the weapon.)

- Tempers are account-wide and spent on any weapon, so switching weapons later is not punished twice. **[call]**
- **[open]** Do repeat clears give anything toward tiers (e.g. a fraction of a Temper)? Proposed: no — repeats
  give loot, first clears give tiers.

`Item` (weapon) gains `tier: number` (1 = basic). Tier adds weapon power (e.g. +15% per tier) and at tiers 3/6/9
a weapon-specific perk (reuse `WEAPON_MILESTONES` wording).

**Conflict to resolve:** the forge already raises item level (`upgradeItem`, cap 30) and rarity (`enchantItem`).
Three weapon-power axes (ilvl, rarity, tier) is too many. Recommended: **weapons stop using ilvl upgrades**;
tier replaces it. Armor keeps ilvl upgrades.

## 6. Run flow changes (`src/game.ts`)

1. `startRun(weapon)` → `startRun(levelId, difficulty, weapon)`; drop `mapIndex`.
2. `startStage()` reads `level.stages[stageIndex]`: wave time, elite schedule (spread `elites` evenly over
   `waveTime` instead of `ELITE_INTERVAL`), boss list.
3. `spawnBoss()` → spawns each kind in `stage.bosses`; `onBossKilled` waits for all.
4. `nextStage()`: after stage 5, call new `winRun()` instead of `mapIndex++`: mark `meta.levels[id]`,
   grant a Temper on first clear, show a victory screen (items found, tempers, next unlock), return to menu.
5. `endRun()` (death) unchanged, but scored per level.
6. `depth` getter → §3 formula. Palette from `level.palette`.

## 7. Start menu, split into sections (`src/ui.ts` → `src/menu/*`)

**Today:** one screen (`UI.showMenu`) with the hero column (paper doll, weapon, stats) and the talents
column side by side, the tier row + Descend in the footer. The backpack is a separate inventory screen
(`showInventory`, shared with the in-run `I` screen), and the forge is hidden in that screen's right-click menu.
With levels, sets and weapon tiers added, one screen can't hold it all.

**New:** a camp screen with a tab bar. Header and footer stay on every tab.

```
┌ Hack & Slash ─────────────────── Acc. lvl 12 ▰▰▰▱ · ◆ 34 diamonds · ▣ 210 metal · ✦ 3 tempers ┐
│  [ Play ]  [ Hero ]  [ Forge ]  [ Sets ]  [ Talents • 2 ]                                   │
├──────────────────────────────────────────────────────────────────────────────────────────────┤
│                         (active section, see below)                                          │
├──────────────────────────────────────────────────────────────────────────────────────────────┤
│  Level 7 · Hard  ·  Gear power 14 / built for 13                          [ Descend ]        │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```

| Tab | Contents | Comes from |
|---|---|---|
| **Play** (default) | 4×5 level grid (🔒 / cleared difficulties as pips), selected level: name, difficulty row (Easy…Nightmare, locks), its 3 set slots and which you own, enemy summary (elites / bosses per stage) | new; replaces the tier row |
| **Hero** | paper doll + weapon slot + stats panel **and** the backpack grid next to it | today's hero column + inventory screen |
| **Forge** | weapon tier upgrade (tempers), item level upgrade, enchant, craft, disenchant — pick an item from a list, see cost and result | today's right-click forge menu, moved out |
| **Sets** | the 10 sets: pieces owned / missing, which level drops each, set bonuses, affinity (melee / ranged / nova) | new |
| **Talents** | today's talent column, full width | today's talent column |

**[call]s:**
- **Hero and backpack stay on one tab.** Equipping means looking at the doll and the bag at once; splitting them
  into two tabs would make every gear swap a tab switch.
- The footer always shows the selected level + difficulty and Descend, so you can start a run from any tab.
- Badges on tabs: unspent talent points, new items in the backpack since the last visit, a forge tier upgrade you can afford.
- Keys `1`–`5` switch tabs; `Esc` from a sub-dialog returns to the tab. Last tab is remembered for the session
  (not saved).
- The in-run inventory (`I`) keeps working as today; the Hero tab reuses the same doll/bag rendering instead of
  duplicating it.

**Code:** `showMenu` is ~200 lines of one template inside a 1 229-line `ui.ts`. Split into `src/menu/`:
`camp.ts` (shell: header, tabs, footer, routing), `play.ts`, `hero.ts`, `forge.ts`, `sets.ts`, `talents.ts`,
each exporting `render(state) → html` and `onClick(target) → handled`. `UI` holds `activeTab`; re-render only the
active section on change.

## 8. Implementation order

0. **Menu split into tabs — done.** Play (today's tiers as cards), Hero (doll + stats + backpack), Forge
   (craft, upgrade, enchant; moved out of the right-click menu), Talents. Keys `1`–`4`, `I` opens Hero.
   Deviations: no Sets tab yet (an empty tab is worse than none; it arrives with sets), and the tabs stay as
   methods in `ui.ts` instead of `src/menu/*` because they share many helpers there — split later if it grows.
1. **Done.** `levels.ts` (20 levels, stage contents from one rule in `stagesFor`, unlock helpers) and
   `sets.ts` (10 sets, piece names + affinity only; stats come in step 5).
2. **Done.** `meta.levels` + `meta.tempers`; `meta.tier`, `TIERS`, `TIER_DEPTH`, `tierPower` removed. Old saves:
   tier T becomes "level 1 cleared up to T−1". Level N+1 opens on clearing level N on Easy.
3. **Done.** A run is one level, 5 stages, then a "Level cleared" screen (endless maps are gone). Elites per stage
   are spread evenly over the waves; stages can have 0, 1 or 2 bosses sharing one bar. The clear (and its temper)
   is recorded when the last stage's floor is empty, before the portal. Play tab already has the level grid,
   difficulty row, stage list and the level's 3 set pieces (part of step 8).
4. **Done.** Growth 1.12 / 1.072 / 1.13 / 1.065; every per-ilvl gear growth ×0.4 (affixes, weapon power
   +0.05/ilvl, armor via `armorAt`, base tiers every 8 ilvl); forge max ilvl 40; upgrade, craft and disenchant
   scaled down to match. Endpoint check: depth 39 gear (weapon ×2.95, armor ~9.8, +51 HP) ≈ old depth-15 gear;
   enemy HP 83× vs old 51×, the gap left for weapon tiers. Forged armor stays fractional (shown rounded).
   Not yet played for feel: level 1 Easy is gentler than old map 1 (HP ×1.57 by stage 5 instead of ×2.86).
5. **Done.** Rarity `'set'` (green). Each piece: fixed name + 3 fixed stats from its set's affinity pool
   (`pieceStats`), values rolled by ilvl ×1.15. New stats `meleeDamage` / `projDamage` / `novaDamage` count only
   for weapons of that attack kind (`Player.styleBonus`, applied in `damageOf`). Set bonuses: 2 pc style damage
   +12%, 4 pc two secondary stats, 6 pc +20% style damage and a legendary power. Set pieces can't be enchanted.
6. **Done.** Every boss drops one of the level's 3 set pieces; the Colossus also drops a legendary; elites 20% set
   piece, else 20% random item (was 35%); mobs 0.2% (was 0.3%).
7. **Done.** `Item.tier` 1–10, +15% weapon power per tier (×2.35 at 10). Temper T→T+1: T tempers + 15T metal + T
   diamonds. Weapons no longer take item-level upgrades. Repeat clears give no tempers.
8. **Done.** Play tab: level list left, details right, difficulty in a dialog, large set cards with stats and
   "Worn / In backpack / Not found yet". Sets tab: all 10 sets, owned pieces, 2/4/6 bonuses lit when active.
   Forge tab: Temper on weapons. Item tooltips show set name, pieces worn and bonuses.
9. **Partly done.** Each level pair has its own crowd (`MIXES` in levels.ts: spitter-heavy frost/raven levels,
   bloater-heavy ember/blood levels…, shown on the Play tab) and early levels have shorter stages (95 s on
   levels 1–2, 115 s on 3–6, 130 s after). **Still open, needs real play:** the difficulty curve
   (level 1 Easy, level 10 Normal, level 20 Nightmare), drop rates and temper costs. Each set now has its own 6-piece power
   (new: Frostbite, Bulwark, Executioner, Deadeye).

## 9. Open questions (summary)

All answered by going with the proposals (the user said "continue"):
1. Levels unlock: previous level's Easy clear. **Built.**
2. Set bonuses at 2/4/6 pieces: yes. **Built.**
3. Weapon tiers: tokens from first clears; repeat clears give none. **Built.**
4. Random non-set drops: kept, rarer. **Built.**
5. Scaling: flattened growth, gear scaled to match. **Built.**
6. Endless mode: removed; a run is one level.
