import type { Player } from "./player";
import {
  spellOptions,
  SPELL_LEVELS,
  SPELL_BY_ID,
  SPELL_CARD_PREFIX,
  type SpellSlot,
} from "./spells";
import {
  WEAPON_MAX_LEVEL,
  WEAPON_MILESTONES,
  WEAPON_LEVEL_DMG,
  WEAPON_LEVEL_SPEED,
  type WeaponId,
} from "./config";

export type Category = "weapon" | "character" | "item";
export type Rarity = "common" | "rare" | "epic";

export interface CardDef {
  id: string;
  name: string;
  category: Category;
  rarity: Rarity;
  maxStacks: number;
  /** If set, only offered when the player's aimed weapon is one of these. */
  weapons?: WeaponId[];
  /**
   * Signed numbers in it (+8%, −15%) are what ONE stack adds; the card screen
   * turns them into running totals ("+8% → +16%").
   */
  desc: string;
  /** Stacks multiply (×1.08 each) rather than add, so totals compound. */
  compound?: boolean;
  /**
   * Duo card (after Hades): offered only once the hero holds DUO_MIN_STACKS of both these cards.
   * Its effect is wired in game.ts / momentum.ts by card id; apply() is usually empty.
   */
  requires?: [string, string];
  apply: (p: Player) => void;
}

/** Stacks of each parent card a duo needs before it can show up. */
export const DUO_MIN_STACKS = 4;

const RANGED: WeaponId[] = [
  "pistols",
  "bow",
  "shotgun",
  "crossbow",
  "fireball",
];
const MELEE: WeaponId[] = ["sword", "pole", "knives", "axe", "hammer"];

/**
 * How many times a card of each rarity can be taken. Cards get this from their
 * rarity; only a card that must stay one-off (Phoenix Feather) sets maxStacks itself.
 */
/**
 * Cards whose max stack unlocks an aura (auras.ts AURA_FOR_CARD) take this many stacks whatever
 * their rarity, and fade from offers as they stack (offerWeight): a max is a run-defining event.
 */
export const AURA_STACKS = 10;
export const AURA_CARDS = new Set(["quick", "fleet", "vamp", "iron", "wis"]);

export const RARITY_MAX_STACKS: Record<Rarity, number> = {
  common: 10,
  rare: 6,
  epic: 2,
};

/** A card as written below: maxStacks is optional and falls back to its rarity's. */
type CardSpec = Omit<CardDef, "maxStacks"> & { maxStacks?: number };

const CARD_SPECS: CardSpec[] = [
  // ── Weapon ──
  {
    id: "honed",
    name: "Honed Edge",
    category: "weapon",
    rarity: "common",
    desc: "+6% weapon damage",
    apply: (p) => {
      p.mods.damageMult += 0.06;
    },
  },
  {
    id: "quick",
    name: "Quick Hands",
    category: "weapon",
    rarity: "rare",
    desc: "+4% attack speed",
    apply: (p) => {
      p.mods.attackSpeed += 0.04;
    },
  },
  {
    id: "reach",
    name: "Long Reach",
    category: "weapon",
    rarity: "common",
    weapons: [...MELEE, "tesla"],
    desc: "+8% weapon range",
    apply: (p) => {
      p.mods.rangeMult += 0.08;
    },
  },
  {
    id: "impact",
    name: "Heavy Impact",
    category: "weapon",
    rarity: "common",
    desc: "+25% knockback, +3% damage",
    apply: (p) => {
      p.mods.knockbackMult += 0.25;
      p.mods.damageMult += 0.03;
    },
  },
  {
    id: "split",
    name: "Split Shot",
    category: "weapon",
    rarity: "rare",
    maxStacks: 3,
    weapons: RANGED,
    desc: "+1 projectile per attack",
    apply: (p) => {
      p.mods.extraProjectiles += 1;
    },
  },
  {
    id: "pierce",
    name: "Piercing Tips",
    category: "weapon",
    rarity: "rare",
    maxStacks: 3,
    weapons: RANGED,
    desc: "Projectiles pierce +1 enemy",
    apply: (p) => {
      p.mods.extraPierce += 1;
    },
  },
  {
    id: "sweep",
    name: "Wide Sweep",
    category: "weapon",
    rarity: "rare",
    weapons: MELEE,
    desc: "+12% swing arc",
    apply: (p) => {
      p.mods.arcMult += 0.12;
    },
  },
  {
    id: "exec",
    name: "Executioner",
    category: "weapon",
    rarity: "epic",
    desc: "+5% crit chance, +25% crit damage",
    apply: (p) => {
      p.stats.critChance += 0.05;
      p.stats.critMult += 0.25;
    },
  },
  // ── Character ──
  {
    id: "vit",
    name: "Vitality",
    category: "character",
    rarity: "common",
    desc: "+10 max HP",
    apply: (p) => {
      p.stats.maxHp += 10;
      p.heal(10);
    },
  },
  {
    id: "iron",
    name: "Iron Skin",
    category: "character",
    rarity: "common",
    desc: "+2 armor",
    apply: (p) => {
      p.stats.armor += 2;
    },
  },
  {
    id: "fleet",
    name: "Fleet Foot",
    category: "character",
    rarity: "rare",
    compound: true,
    desc: "+4% move speed",
    apply: (p) => {
      p.stats.moveSpeed *= 1.04;
    },
  },
  {
    id: "blink",
    name: "Blink Step",
    category: "character",
    rarity: "common",
    compound: true,
    desc: "Dash cooldown −8%",
    apply: (p) => {
      p.stats.dashCooldown *= 0.92;
    },
  },
  {
    id: "keen",
    name: "Keen Eye",
    category: "character",
    rarity: "common",
    desc: "+2.5% crit chance",
    apply: (p) => {
      p.stats.critChance += 0.025;
    },
  },
  {
    id: "wis",
    name: "Wisdom",
    category: "character",
    rarity: "common",
    desc: "+6% XP gain",
    apply: (p) => {
      p.stats.xpMult += 0.06;
    },
  },
  {
    id: "vamp",
    name: "Vampiric",
    category: "character",
    rarity: "rare",
    desc: "+1.5% lifesteal",
    apply: (p) => {
      p.stats.lifesteal += 0.015;
    },
  },
  {
    id: "regen",
    name: "Regeneration",
    category: "character",
    rarity: "rare",
    desc: "+0.5 HP per second",
    apply: (p) => {
      p.stats.regen += 0.5;
    },
  },
  // Items are gear now (loot.ts): their old effects live on as legendary powers.
  // ── Duo (two cards fuse; most of them pay off at full momentum, see momentum.ts) ──
  {
    id: "slip",
    name: "Slipstream",
    category: "character",
    rarity: "epic",
    requires: ["fleet", "blink"],
    desc: "Momentum builds 2× faster. A dash at full momentum refunds half its cooldown",
    apply: () => {},
  },
  {
    id: "jugg",
    name: "Juggernaut",
    category: "character",
    rarity: "epic",
    requires: ["iron", "vit"],
    desc: "Hits no longer drain momentum. Up to +8 armor with momentum",
    apply: () => {},
  },
  {
    id: "rush",
    name: "Blood Rush",
    category: "character",
    rarity: "epic",
    requires: ["vamp", "regen"],
    desc: "At full momentum, lifesteal ×2 and +2 HP per second",
    apply: () => {},
  },
  {
    id: "glass",
    name: "Glass Edge",
    category: "weapon",
    rarity: "epic",
    requires: ["keen", "honed"],
    desc: "At full momentum, crits deal +60% more damage",
    apply: () => {},
  },
  {
    id: "front",
    name: "Stormfront",
    category: "weapon",
    rarity: "epic",
    requires: ["quick", "reach"],
    desc: "At full momentum, +25% attack speed",
    apply: () => {},
  },
];

export const CARDS: CardDef[] = CARD_SPECS.map((c) => ({
  ...c,
  maxStacks:
    c.maxStacks ??
    (AURA_CARDS.has(c.id) ? AURA_STACKS : RARITY_MAX_STACKS[c.rarity]),
}));

export const RARITY_WEIGHT: Record<Rarity, number> = {
  common: 60,
  rare: 30,
  epic: 10,
};

/** Cards the player could still take: not maxed, and valid for their aimed weapon. */
export function availableCards(p: Player): CardDef[] {
  return CARDS.filter(
    (c) =>
      (p.cardStacks.get(c.id) ?? 0) < c.maxStacks &&
      (!c.weapons || c.weapons.includes(p.weapon.id)) &&
      (!c.requires ||
        c.requires.every((r) => (p.cardStacks.get(r) ?? 0) >= DUO_MIN_STACKS)),
  );
}

/** Duo cards the hero has unlocked but not taken yet. */
export function availableDuos(p: Player): CardDef[] {
  return availableCards(p).filter((c) => c.requires);
}

/** Card ids for weapon upgrades are `wup:<weaponId>`. */
export const WEAPON_UP_PREFIX = "wup:";

/** One upgrade card per held weapon that is below max level. */
export function weaponUpgradeCards(p: Player): CardDef[] {
  return p.allWeapons
    .filter((w) => p.levelOf(w) < WEAPON_MAX_LEVEL)
    .map((w) => {
      const next = p.levelOf(w) + 1;
      const perk =
        next === 3 || next === 5 ? `, ${WEAPON_MILESTONES[w.kind][next]}` : "";
      const slot = (["active", "passive"] as const).find(
        (s) => SPELL_LEVELS[s] === next && spellOptions(w.id, s).length,
      );
      const spell = slot
        ? `. Choose a${slot === "active" ? "n active" : " passive"} spell`
        : "";
      return {
        id: WEAPON_UP_PREFIX + w.id,
        name: `${w.name} Lv ${next}`,
        category: "weapon" as const,
        rarity:
          next === WEAPON_MAX_LEVEL ? ("epic" as const) : ("rare" as const),
        maxStacks: WEAPON_MAX_LEVEL - 1,
        desc: `+${Math.round(WEAPON_LEVEL_DMG * 100)}% damage, attacks +${Math.round(WEAPON_LEVEL_SPEED * 100)}% faster${perk}${spell}`,
        apply: (pl: Player) => pl.levelUpWeapon(w.id),
      };
    });
}

export function takeCard(p: Player, card: CardDef): void {
  card.apply(p);
  p.cardStacks.set(card.id, (p.cardStacks.get(card.id) ?? 0) + 1);
}

/**
 * How likely a card is to be offered, relative to the others in the pool.
 * `have` is how many stacks the hero already holds of it.
 */
export function offerWeight(c: CardDef, have: number): number {
  const base = RARITY_WEIGHT[c.rarity];
  if (!AURA_CARDS.has(c.id)) return base;
  // Each stack taken cuts the odds by 15%: ~23% of base at 9 stacks, never 0, so the aura stays reachable.
  return base * 0.85 ** have;
}

/**
 * Pick `count` distinct cards from `pool` for an offer, each draw weighted by offerWeight.
 * `rand()` returns a float in [0, 1).
 */
export function rollCardOffer(
  pool: CardDef[],
  count: number,
  rand: () => number,
  p: Player,
): CardDef[] {
  const bag = pool.map((c) => ({
    c,
    w: Math.max(0, offerWeight(c, p.cardStacks.get(c.id) ?? 0)),
  }));
  const out: CardDef[] = [];
  while (out.length < count && bag.length) {
    const total = bag.reduce((t, b) => t + b.w, 0);
    let r = rand() * total,
      i = 0;
    // Zero total (every weight 0): fall back to a plain uniform pick rather than an empty offer.
    if (total <= 0) i = Math.floor(rand() * bag.length);
    else while (i < bag.length - 1 && (r -= bag[i].w) >= 0) i++;
    out.push(bag.splice(i, 1)[0].c);
  }
  return out;
}

/**
 * The spell picks a weapon earns on reaching `level` (empty when that level grants none,
 * the weapon has no spells yet, or that slot is already filled).
 */
export function spellCards(p: Player, w: WeaponId, level: number): CardDef[] {
  const slot = (Object.keys(SPELL_LEVELS) as SpellSlot[]).find(
    (s) => SPELL_LEVELS[s] === level,
  );
  if (!slot || p.spellPicks.get(w)?.[slot]) return [];
  return spellOptions(w, slot).map((s) => ({
    id: SPELL_CARD_PREFIX + s.id,
    name: s.name,
    category: "weapon" as const,
    rarity: slot === "active" ? ("epic" as const) : ("rare" as const),
    maxStacks: 1,
    desc: s.cd ? `${s.desc} (${s.cd}s)` : s.desc,
    apply: (pl: Player) =>
      pl.spellPicks.set(w, { ...pl.spellPicks.get(w), [slot]: s.id }),
  }));
}

/** Weapon a spell card belongs to. */
export function spellCardWeapon(id: string): WeaponId | null {
  return id.startsWith(SPELL_CARD_PREFIX)
    ? (SPELL_BY_ID[id.slice(SPELL_CARD_PREFIX.length)]?.weapon ?? null)
    : null;
}
