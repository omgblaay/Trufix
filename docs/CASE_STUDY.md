# Turning an endless browser brawler into a game with goals: progression design for *Trufix*

> **Read this first:** *Trufix* is a personal, self-initiated project. The game is real and playable
> ([to fill: live URL]). **All A/B test results below are simulated.** They show how I would test
> each decision, with realistic sample sizes and statistics, but no real players took part. Each test
> block is labelled `SIMULATED`.

## Overview

*Trufix* is a 3D action game that runs in the browser (TypeScript, Three.js, Vite). It began as an
endless arena: map after map, with difficulty that kept rising. I redesigned it into a structured
progression system: 20 levels, 5 difficulties each, 10 item sets and weapon tiers.

- **Type:** concept / personal project, playable build online
- **My role:** game and UX designer, developer ([to fill: say how you used AI coding tools, if at all])
- **Outcome:** shipped redesign; three key decisions framed as A/B tests with simulated results

## Problem: an endless run gives players nothing to aim for

In the original build a run never ended. The only thing that changed was one global difficulty number.
Loot was fully random, so two runs felt the same and there was no clear answer to "what am I working
toward?". In my own playtests ([to fill: how many people, how you watched them]) players
quit when they died, not when they had reached something.

**Design question:** how do you give a short browser session a clear goal, while still leaving room for
long-term progress?

## Audience

People who play in the browser in short sessions (5–15 min) and know action-RPG conventions:
loot, builds, sets. They don't want to install anything and won't read a tutorial.

## Constraints

- Solo, no budget, no analytics or player panel at the start
- Browser performance: one large Three.js bundle (~685 kB), so all content had to come from data and
  reused assets, not new models per level
- Saves live in `localStorage`, so the new system had to migrate old saves without wiping progress

## Process

### 1. A run became one level of 5 stages, so each session has an end

I replaced the endless loop with a run that **ends in victory after stage 5**. I designed 20 levels
by hand in a data file. Each stage sets its length, number of elites and 0–2 bosses. Every level has
5 difficulties (Easy → Nightmare), and clearing one unlocks the next. Clearing Easy also unlocks the
next level.

*Why:* a finite run turns "I died" into "I almost cleared Level 4", which is a reason to try again.

### 2. Fixed set drops instead of pure randomness

Each level drops 3 fixed pieces of a themed 6-piece set, and two levels make up one set. Bosses
always drop set pieces. Random loot became rarer. Each set got its own 2/4/6-piece bonus, and I made
sure no two sets share a 6-piece power.

*Why:* random loot gives no reason to replay a specific level. A known drop does ("I need the boots
from Level 2").

### 3. I rejected a second, parallel set system

When I added biomes (Frost, Volcanic, Abyss…), the obvious idea was a separate gear family per biome.
I wrote down why I did **not** do it: it would split drops between two systems, halve the speed of
finishing either set, and make "which 6 do I wear" unreadable. Instead I tagged the existing sets with
their biome and gave them a biome-specific 4-piece effect.

*Why:* fewer systems, deeper ones. A good example of a decision that protects readability.

### 4. Shorter early stages and a different crowd per level pair

The first levels had the same 130 s stages as the late game. I shortened them to 95 s (levels 1–2)
and 115 s (levels 3–6). I also gave each level pair its own enemy mix, shown as a label on the
level list, so players know what to expect before they start.

### 5. The camp menu was split into tabs

Play, Hero, Forge, Sets and Talents used to be one long menu. I split it into tabs and moved the
controls into the pause menu.

## Validation: three A/B tests (SIMULATED)

Method for all three: random 50/50 assignment per new player, two-sided test, α = 0.05, power 0.8.
I picked one primary metric and one guardrail before each test. The results are **generated to be
plausible, not measured.**

### Test A: stage length on levels 1–2 `SIMULATED`

| | Control: 130 s | Variant: 95 s |
|---|---|---|
| Players | 1,200 | 1,200 |
| **Cleared Level 1 (Easy) in first session** | 41.0 % | **52.0 %** |
| Guardrail: returned next day (D1) | 22 % | 23 % (n.s.) |

- Difference **+11.0 pp**, 95 % CI [+7.0, +15.0], z ≈ 5.4
- Sample size: baseline 41 % and a minimum detectable effect of 6 pp needed about 1,070 per arm, so 1,200 was enough
- **Decision:** ship 95 s. Players who finish the first level early understand the loop. The D1 guardrail did not drop.

### Test B: guaranteed set drop from bosses `SIMULATED`

| | Control: 15 % chance | Variant: guaranteed |
|---|---|---|
| Players | 900 | 900 |
| **Reached Level 3 within 3 sessions** | 18.0 % | **26.0 %** |
| Guardrail: avg. replays of a cleared level | 1.9 | 1.6 |

- Difference **+8.0 pp**, 95 % CI [+4.2, +11.8]
- **Decision:** ship. The drop in replays is expected, because players no longer grind for one piece.
  I would keep watching it, because if it falls further, the set system loses its pull.

### Test C: tabbed camp menu `SIMULATED`, primary result: no effect

| | Control: one menu | Variant: tabs |
|---|---|---|
| Players | 1,000 | 1,000 |
| **Started a run within 60 s** (primary) | 88.0 % | 87.0 % |
| Opened the Forge in session 1 (secondary) | 31.0 % | 44.0 % |

- Primary: **−1.0 pp, 95 % CI [−3.9, +1.9]: no detectable effect.**
- Secondary: +13 pp, CI [+8.8, +17.2]. It is a secondary metric, so I treat it as a lead, not proof.
- **Decision:** ship the tabs, because they didn't slow anyone down and they make the Forge visible.
  I would not claim they "improved onboarding".

## Results and learnings

- **Shipped:** 20 levels × 5 difficulties, 10 sets with unique powers, weapon tiers, biome
  effects and save migration. Playable at [to fill: URL].
- **Not proven:** the test results are simulated. The next step is a real test.
  I would add a variant flag and event logging to the live build and run Test A again with real players. Even a
  small sample would replace one of the simulated tables with real data.
- **What I learned:**
  - A metric written down before the test (Test C) protects you from calling a null result a win.
  - The strongest design decision was one I *didn't* build (decision 3).
  - Guardrails matter: Test B "won" while weakening the reason to replay.
- **What I would do differently:** add analytics before the redesign, so I'd have a real baseline
  instead of my own playtests.

---

### Visuals to add ([to fill])

1. Before / after: the endless loop vs the level list with difficulty picker (Play tab)
2. The set card with biome icon and 2/4/6 bonuses (Sets tab)
3. A table or diagram of the level ramp (elites and bosses per stage)
4. Camp menu before / after tabs
