# Plan: biome gear, biome enemies & bosses, more detailed models

Status: draft. Biomes themselves (palette, ground texture, props, icon, two-biome mixes) are **done**,
see `src/biomes.ts`. This plan covers what builds on them. **[call]** = my decision where the request
was silent, **[open]** = needs your answer.

## 0. Where things stand

| Level | Look | Set (existing) |
|---|---|---|
| 1 / 2 | Quarry / Quarry × Meadow | Quarryman’s Iron |
| 3 / 4 | Frost / Frost × Quarry | Frostbound Watch |
| 5 / 6 | Volcanic / Volcanic × Old City | Cinder Rite |
| 7 / 8 | Meadow / Meadow × Elven Wilds | Mossguard |
| 9 / 10 | Elven Wilds / Elven × Abyss | Hollow Hunt |
| 11 / 12 | Old City / Old City × Volcanic | Warlord’s Plate |
| 13 / 14 | Neon Sprawl / Neon × Frost | Stormweaver |
| 15 / 16 | Frost × Abyss / Abyss × Old City | Ravenshot |
| 17 / 18 | Volcanic × Abyss / Old City × Neon | Bloodsworn |
| 19 / 20 | Abyss / Abyss × Volcanic | Abyssal Crown |

## 1. Gear: don't add a second set system

You asked for "separate sets of equipment assigned to their biome". **I advise against adding them
next to the existing 10 sets.** Each level already drops a fixed 3-piece half of a themed set, and
those themes already match the biomes (Frostbound ↔ Frost, Cinder ↔ Volcanic, Mossguard ↔ Meadow…).
A second, parallel family of biome sets would:

- double the set pieces competing for the same drop slot, so it takes twice as long to finish either set;
- make the "which 6 do I wear" decision unreadable (two partial sets = no bonus at all);
- double the balance surface while the per-ilvl growth from `LEVELS_PLAN.md §3` is still being tuned.

**[call] Instead, make the existing sets the biome sets** and give them more mechanics:

1. **Tag each set with a biome** (`SetDef.biome: BiomeId`) and show the biome icon on the set card,
   the item tooltip and the Sets tab. That is the "icy icon" you asked for, at near zero cost.
   Ravenshot and Bloodsworn sit on mixed levels. **[call]** Tag them `frost+abyss` and `volcanic+abyss`, with two icons.
2. **Biome resonance (new mechanic):** while you wear ≥2 pieces of a set, *in its own biome* you get
   a resonance bonus (e.g. +10 % damage, +1 biome effect below). It gives replaying the matching level a
   reason, and it makes mixed levels interesting, since each region of the map favours a different set.
3. **One biome effect per set, on the 4-piece bonus** (today 4-piece is stats only):

| Set | Biome | 4-piece effect (new) |
|---|---|---|
| Quarryman’s Iron | Quarry | Hits knock loose rubble: 15 % chance to stun 0.5 s |
| Frostbound Watch | Frost | Ranged hits chill (−20 % move speed, stacks to freeze) |
| Cinder Rite | Volcanic | Kills leave a burning patch for 2 s |
| Mossguard | Meadow | Standing still 1 s grows a thorn ring (reflect + regen) |
| Hollow Hunt | Elven | Arrows that kill split into 2 homing motes |
| Warlord’s Plate | Old City | Every 4th melee hit is a guaranteed crit "execution" |
| Stormweaver | Neon | Pulses overcharge neon tiles, which arc to nearby foes |
| Ravenshot | Frost × Abyss | Crits mark foes; marked foes take +25 % from all sources |
| Bloodsworn | Volcanic × Abyss | Below 40 % HP: lifesteal doubled, burn aura |
| Abyssal Crown | Abyss | Dodge-step leaves a void rift that pulls foes in |

**[open]** If you really do want *extra* biome gear on top of this, the version I'd accept is **one biome
trinket slot** (a single new slot, one item per biome, drops from that biome's boss only). That adds
one item, not 8 new sets.

## 2. Enemies: biome variants, not a new roster per biome

8 biomes × 5 kinds = 40 enemy types is too much to build, balance and read. **[call]** Keep the 5
kinds (their roles are clear: brawler / shooter / bomber / boss / final boss) and give each a **biome
variant**: a reskin plus **one** extra mechanic. The player learns 5 roles plus one twist per biome.

| Biome | Grunt | Spitter | Bloater |
|---|---|---|---|
| Quarry | baseline | baseline | baseline |
| Meadow | **Swarmling**: comes in packs of 3, 50 % HP | **Pollen spitter**: shots leave a slowing cloud | **Spore pod**: bursts into 3 swarmlings |
| Frost | **Ice brute**: frontal ice shield, hit from the side | **Frost caster**: shots chill | **Rime bomb**: freezes ground for 3 s (slippery) |
| Volcanic | **Magma brute**: leaves burning footprints | **Lobber**: arcing shots, splash | **Cinder bomb**: burst leaves lava pool 4 s |
| Elven | **Dryad**: roots you on hit (0.6 s) | **Archer**: kites, keeps max range | **Wisp**: blinks next to you before bursting |
| Old City | **Shieldbearer**: blocks frontal projectiles | **Crossbowman**: slow, piercing bolt with tell-line | **Powder keg**: carried by a runner, chain-explodes |
| Neon | **Drone**: hovers, ignores tiers | **Laser turret**: stationary, sweeping beam | **Glitch**: teleports 2× before exploding |
| Abyss | **Hollow**: splits into 2 small ones on death | **Void eye**: shots pull you toward it | **Rift**: on death opens a 2 s void zone |

Mixes spawn each region's variant in its own region; the mix label on the Play tab lists both twists.

### 2.1 Bosses

Each biome gets one **Warden variant** (mid-level boss) and the level's final **Colossus** takes the
biome's colours and one signature attack. **[call]** One new attack per biome, layered on the existing
`WARDEN_KIT`/`COLOSSUS_KIT` (charge, slam, summon, burst), so the AI state machine doesn't need a rewrite:

| Biome | Warden variant | Signature attack |
|---|---|---|
| Quarry | Stone Warden (today) | — |
| Meadow | Thornback | Charge leaves a line of thorns |
| Frost | Glacier Warden | Slam freezes a ring of floor tiles for 4 s |
| Volcanic | Magma Warden | Burst rains 6 lava drops with ground markers |
| Elven | Elder Treant | Summons 3 dryads, roots grow toward you |
| Old City | Iron Captain | Shield wall: frontal immunity, calls 2 shieldbearers |
| Neon | Sentinel Mk.II | Rotating laser sweep, jump or hide behind rock |
| Abyss | Void Herald | Teleports behind you, then a delayed burst |

### 2.2 Counts per level

Today counts come from the `stagesFor` rule plus per-pair `MIXES`. **[call]** Extend `LevelDef` with
a small `crowd` block instead of hand-writing 100 stages:

```ts
crowd: {
  maxAlive: number;       // cap on foes at once (today implicit in spawn pacing)
  packSize: [number, number];
  weights: Partial<Record<EnemyKind, number>>; // replaces FoeMix spitter/bloater multipliers
}
```

| Levels | Max alive | Pack | Elites / stage | Wardens per level | Final |
|---|---|---|---|---|---|
| 1–2 | 18 | 2–3 | 2–3 | 2 | Colossus |
| 3–6 | 24 | 2–4 | 2–4 | 2–3 | Colossus |
| 7–10 | 30 | 3–5 | 3–5 | 3–4 | Colossus |
| 11–14 | 36 | 3–6 | 4–6 | 4–5 | Colossus |
| 15–20 | 42 | 4–7 | 5–7 | 5–6 | Colossus + biome Warden |

**[open]** Is `maxAlive` 42 OK for performance? See §4. Each enemy is ~10 meshes today.

## 3. Terrain mechanics (biome hazards)

This is the step that makes biomes more than paint. It needs a per-cell flag in `World`
(`hazard: Uint8Array`), and each hazard must be **readable at a glance** with the existing tier colours.

| Biome | Hazard | Rule |
|---|---|---|
| Volcanic | Lava cells | Damage over time; the glowing tile variant already marks them |
| Frost | Ice cells | Lower friction (player and foes slide) |
| Meadow | Tall grass | Hides foes inside it from the radar |
| Elven | Groves | Regen while standing in them |
| Old City | Crates | Destructible; drop coins (today crates are decoration only) |
| Neon | Charged plates | Pulse every 3 s, hurt whoever stands on them |
| Abyss | Crumbling tiles | Fall away 1.5 s after first stepped on |

**Risk:** hazards on a random cave map can trap or soft-lock (lava across the only corridor). Hazards
must never go on cells that `keepLargestRegion` needs for connectivity. Run the flow field once with
hazard cells blocked and drop hazards that disconnect the map.

## 4. More detailed models

Today an enemy is 6–12 box `Mesh`es on a pivot rig (`buildMesh` in `enemies.ts`). Each part is a
separate draw call. Adding detail naively (helmets, horns, ice shards, armour plates) at ~20 parts ×
40 foes = **800+ draw calls**, which this renderer will feel.

**[call]** Two rules:

1. **Merge per pivot.** **Done** (`flushParts` in `enemies.ts`). All parts on one pivot are merged into
   one vertex-coloured mesh (plus one for unlit eyes/crowns), cached per kind + elite. The rig and its
   animations are unchanged. **Measured** (42 foes incl. warden + colossus, main + shadow pass):
   964 → 703 enemy draw calls (−27 %). It's less than I first estimated because the rig itself is the floor:
   a biped has ~10 pivots (2 per limb + torso + head), so it can't drop below ~10 meshes.
   **What it does buy:** extra detail on an existing pivot (horns, plates, ice shards) now costs
   **zero** extra draw calls, only triangles.
   **If the crowd caps in §2.2 need more headroom**, the next step is GPU instancing per (kind, pivot):
   one `InstancedMesh` per pivot slot, matrices copied from the rig each frame. That makes the call count
   independent of foe count (~10 per kind), but hit flash / fade then need per-instance attributes. Do it
   only if profiling at 40+ foes shows frame drops, since it's a real refactor.
2. **Biome dressing as data.** A `dress: Record<BiomeId, PartSpec[]>` table per kind (ice shards on
   shoulders, moss on back, neon visor, abyss eye-stalks) so a variant is data, not new code.

Also worth doing in the same pass: emissive accents (eyes, cracks, neon) use `MeshBasicMaterial`
like the world props, and silhouettes need to stay distinct per *role* (grunt = upright, spitter =
four-legged, bloater = round) even with dressing. Players read role from shape before colour.

The hero and weapon models (`hero.ts`, `weaponModels.ts`) are a separate pass. **[open]** Is "models"
about enemies only, or the hero too?

## 5. Order of work

1. ~~Set ↔ biome tags + icons in UI~~ **done**: `SetDef.biome`, icons on the Sets tab, the Play tab set line and item tooltips.
2. ~~Model merge-per-pivot refactor~~ **done**, −27 % enemy draw calls; detail is now free per pivot.
3. Enemy biome variants: ~~reskin + dressing~~ **done** (`src/enemyLooks.ts`). Foes take the biome of the cell
   they spawn on, so mixed levels have mixed crowds. Two rules learned while checking it in-game: the tint
   changes **hue only** (lightness kept), or dark biomes (neon, abyss) swallow dark foes; and **bloaters are
   never tinted**, since orange is how players spot the bomber.
   **Mechanics done** (`src/biomeMechanics.ts`, hazards in `src/hazards.ts`). Final list differs from the §2 table
   where two biomes overlapped. Changes: neon grunt glitch-steps (not a hovering drone); neon spitter fires
   3-shot bursts (not a laser turret); neon bloater blinks sideways; elven wisp is faint until close (not a teleport).
   Shared hooks added: player slow / root / push (dash breaks a root), hostile ground hazards, shot `onHitPlayer`,
   spawn / death / burst hooks, frontal damage multiplier.
   **Open balance questions:** meadow packs triple the grunt count (HP halved, but XP and loot per kill are not);
   abyss splits add 2 kills per grunt. Both need a play test before tuning XP/drops.
   **Known gap:** hazard discs are flat, so on a tier edge part of the disc hides under the higher ground.
4. ~~Biome wardens~~ **done**, for the Colossus too (`biomeMechanics.ts`, Bosses section). Each keeps the charge/slam
   kit and adds one telegraphed signature; names show on the boss bar and banners (Glacier Warden / The Frost Colossus…).
   Thornback trails thorns on charges, Glacier slams leave an ice ring, Magma rains marked lava drops, Treant and
   Iron Captain call helpers (capped at 6 alive; the Captain also takes −60 % from the front), Sentinel fires laser
   lines that rock blocks, Void Herald blinks behind you and slams.
   Fixed on the way: a boss's own summons no longer bring meadow packs (`plainSpawns`).
   **Open:** signature cooldowns (warden 9–11 s, colossus 7–9 s) and damage are first guesses; play-test them.
5. ~~`crowd` block~~ **done** (`levels.ts`: `Crowd`, `BIOME_CROWD`, `crowdCap`). Each biome sets a size factor and a
   pack range (meadow 0.7 / 2–4 because its grunts bring pack-mates; abyss 0.85 for splits; city 4–7 shield walls);
   mixed levels average their two. The spawner re-checks the cap per spawn, and the Play tab shows
   "31–59 foes at once, in packs of 2–4". Measured over 60 s: L1 peak 51, L7 meadow 44, L19 abyss 73.
   Known: the cap can still be passed by a few (meadow +6 seen): pack-mates and elites arrive after the check.
   **Open:** the size factors are first guesses; the old spitter/bloater `mix` weights stay as they were.
6. ~~4-piece biome effects + resonance~~ **done** (`setEffects.ts`, texts in `sets.ts` EFFECTS). Resonance = 2+ pieces
   in one of the set's biomes: +10 % damage and the 4-piece effect from 2 pieces; shown as a buff row and a
   "… resonates" pop-up, and on the Sets tab / tooltips. Deviations from the table above, to reuse existing systems:
   Cinder kills ignite foes within 1.8 m (no ground patch), Hollow Hunt's "motes" and Stormweaver's arcs use
   chain lightning (Stormweaver: every 3rd nova hit, no neon tiles), Abyssal rifts pull via knockback (bosses immune).
   All verified by script (e.g. Warlord 2 crits in 8 melee hits, Ravenshot marked hit 125/100, Frostbound freeze 1 s).
   **Open:** a real dash → rift was not exercised by input, only the rift itself; balance untested in play.
7. Terrain hazards, last, because they interact with everything above.

## 6. Known gaps in the biome step that's already done

- Props (lamps, crates, trees, shards) **don't collide**: you walk through a lamp post. Fine for
  grass and motes, odd for crates. Making crates solid ties into §3 (destructible crates).
- Level names predate biomes: "Storm Spire" is now Neon, "Raven Cliffs" is Frost × Abyss. **[open]** Rename?
- The menu backdrop now previews the selected level's biome, and changing the level rebuilds it
  (~50 ms at map size 72). OK on desktop, not measured on low-end devices.
