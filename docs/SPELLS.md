# Weapon spells

Every weapon levels **1 → 6** through level-up / chest cards.

| Level | What it gives |
|---|---|
| 2, 4 | +12% damage, attacks 4% faster |
| 3 | stat perk (as before) **+ pick 1 of 3 ACTIVE spells** |
| 5 | stat perk (as before) |
| 6 | **pick 1 of 3 PASSIVE spells** |

Each weapon holds exactly **one active + one passive**, and the choice is final for the run.

**Casting:** the aimed weapon's active goes on **right mouse button**. Auto-weapons cast their active
on their own, whenever it is ready and a foe is in reach. "×N dmg" below means N × the weapon's current hit damage
(levels, cards and talents included), so spells scale with the build.

Status: ✅ implemented · 📝 spec only

---

## ✅ Greatsword (melee, wide arc)
**Active**
- **Skyfall Cleave** (7 s): leap up to 6 u toward the cursor and land a 3 u shockwave, ×3 dmg, heavy knockback.
- **Crescent Wave** (5 s): a 3 u wide wall of force travels 11 u forward and cuts through everything, ×2 dmg.
- **Bladestorm Vow** (12 s): for 3 s you spin in a ring every 0.3 s, ×0.9 dmg per spin.

**Passive**
- **Momentum**: each swing that lands adds +6% dmg (max 10 stacks); the stacks drop after 2 s with no hit.
- **Sunder**: hits apply Sunder, so the foe takes +5% dmg from all sources per stack (max 5, 4 s).
- **Last Stand Edge**: below 40% HP, +30% dmg and each foe hit heals 1% max HP.

## ✅ Longbow (piercing arrows)
**Active**
- **Thornvolley** (8 s): 16 arrows rain onto the cursor area (r 3) over 0.8 s, ×0.9 dmg each.
- **Gale Arrow** (6 s): one huge arrow that pierces everything, ×4 dmg, huge knockback.
- **Vine Snare** (9 s): an arrow that bursts into thorns where it lands, rooting foes in r 2.5 for 2 s.

**Passive**
- **Splitting Tips**: an arrow that kills splits into 2 arrows at ±25°.
- **Steady Draw**: after standing still for 0.4 s, arrows deal +35% dmg.
- **Barbed Heads**: hits make foes bleed 40% of the hit over 3 s.

## ✅ Tesla Coil (nova pulse)
**Active**
- **Ball Lightning** (9 s): a slow orb drifts toward the cursor and zaps foes in r 2.2 every 0.25 s for 4 s.
- **Static Overcharge** (8 s): a pulse with 2.2× radius and ×3 dmg that stuns for 1.2 s.
- **Conductor Step** (6 s): blink up to 6 u toward the cursor. Everything on the path takes ×2, then you pulse on arrival.

**Passive**
- **Arc Jump**: each pulse also chains to 2 extra foes from the farthest one hit.
- **Capacitor**: every 4th pulse is overcharged: +60% radius, ×2 dmg.
- **Grounding Field**: foes hit by pulses are slowed 35% for 1.5 s.

---

## ✅ Twin Pistols
**Active**
- **Bullet Ballet** (9 s): spin and spray 24 shots in a full circle over 1 s, ×1 dmg each, pierce 1.
- **Quickdraw** (7 s): instantly shoot the 6 nearest foes in range; every shot is a guaranteed crit.
- **Flash Roll** (8 s): roll 4 u backwards and drop a flashbang that stuns foes in r 2.5 for 1 s.

**Passive**
- **Hot Barrels**: after 10 straight shots, the next 5 deal +100%.
- **Ricochet Rounds**: each bullet hit bounces once to a foe within 5 u for 60% dmg.
- **Hair Trigger**: each kill cuts the active's cooldown by 0.3 s.

## ✅ War Pole
**Active**
- **Vault Strike** (7 s): vault up to 6 u to the cursor; the landing hits r 2.5 for ×2 with heavy knockback.
- **Sweeping Ring** (8 s): a 360° low sweep (1.2× reach), ×1 dmg, trips foes (stun 1 s).
- **Javelin Hurl** (6 s): throw the pole 16 u; it pierces everything, ×4 dmg.

**Passive**
- **Keep Away**: hits with the outer 30% of the reach deal +50%.
- **Rhythm**: every 3rd thrust strikes twice.
- **Bulwark**: −20% damage taken from foes in front while attacking (always on for an auto-weapon).

## ✅ Twin Knives
**Active**
- **Shadowstep** (6 s): blink behind the nearest foe within 8 u and backstab for ×5.
- **Fan of Blades** (6 s): throw 12 knives in a ring, ×1.5 each, pierce 1, 7 u.
- **Frenzy** (14 s): for 4 s, +80% attack speed and +5% lifesteal on knife hits.

**Passive**
- **Hemorrhage**: each hit stacks a bleed (+12% of the hit per s), up to 60% of a hit per s, 3 s.
- **Ambidextrous**: 25% chance to strike again with the off hand.
- **Slipstream**: each hit cuts the dash cooldown by 0.1 s.

## ✅ Scattergun
**Active**
- **Slug Round** (6 s): one huge slug that pierces everything, ×6, massive knockback.
- **Recoil Jump** (7 s): a 6 u cone blast ahead, ×2, and you get thrown 5 u backwards.
- **Dragon's Breath** (8 s): a 6 u fire cone, ×1 on contact, then burns for 150% over 3 s.

**Passive**
- **Point Blank**: pellets within 3 u deal +50%.
- **Buckshot**: +3 pellets, 40% wider spread.
- **Shell Shock**: a foe hit by 4+ pellets of one blast is stunned for 0.6 s.

## ✅ Whirl Axe
**Active**
- **Cyclone** (11 s): for 3 s you whirl every 0.25 s (×0.8) while moving freely.
- **Boomerang Axe** (6 s): throw an axe 8 u that hits both going out and coming back, ×2.
- **Earthsplitter** (8 s): an 8 u fissure in a line, ×2.5, stun 0.5 s; stops at walls.

**Passive**
- **Bloodspin**: each foe a whirl hits heals 0.5 HP.
- **Undertow**: whirls pull foes inward instead of knocking them away.
- **Berserker**: +2% attack speed per foe within 4 u (max 20%).

## ✅ Thunder Maul
**Active**
- **Quake** (9 s): a slam in r 5, ×1.5, stuns for 1.5 s.
- **Thunder Throw** (8 s): the maul flies to the cursor (×1.5), calls down lightning (r 2.5, ×3), then flies back (×1.5).
- **Anvil Drop** (10 s): after 0.8 s a giant anvil falls on the cursor (×8, r 2).

**Passive**
- **Aftershock**: each blow sends a second shockwave at 40%.
- **Concuss**: hits stun foes for 0.5 s (elites recover faster, bosses ignore it).
- **Heavyweight**: a foe with a wall right behind it takes +100%.

## ✅ Repeater
**Active**
- **Bolt Storm** (9 s): 20 bolts in 1.5 s (aimed: follows the cursor).
- **Grapple Bolt** (7 s): a hooked bolt (×2) that reels you to where it stops.
- **Explosive Payload** (10 s): the next 6 shots explode (r 1.5).

**Passive**
- **Reload Rhythm**: every 8th shot is heavy (×3, pierce +3).
- **Serrated Bolts**: bolts slow foes 25% for 1 s.
- **Steady Feed**: +5% attack speed per second of unbroken fire (max 30%).

## ✅ Ember Staff
**Active**
- **Meteor** (9 s): after 0.7 s a meteor hits the cursor: r 3, ×5, burning ground for 3 s.
- **Flame Wall** (10 s): a 6 u wall of fire across the aim line at the cursor, for 4 s.
- **Inferno Ring** (8 s): a ring of fire rolls out to 4.5 u, ×2, and sets foes alight.

**Passive**
- **Kindling**: burning foes take +25% from the staff.
- **Wildfire**: a burning foe the staff kills spreads its fire to foes within 2.5 u.
- **Combustion**: every 5th fireball deals ×2 with double blast radius.
