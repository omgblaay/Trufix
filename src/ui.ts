import { armorTaken, ENEMIES, FREE_REROLLS, type EnemyKind } from './config';
import { LEVELS, DIFFICULTIES, levelOpen, difficultyOpen, levelPower, crowdCap, type LevelClears } from './levels';
import { BIOMES, mixName, type BiomeMix } from './biomes';

/** A level's biome icon; a mix shows both, the second tucked behind the first's corner. */
function biomeBadge(mix: BiomeMix, size: number): string {
  const a = BIOMES[mix.a], b = mix.b ? BIOMES[mix.b] : null;
  return `<span class="biome ${b ? 'mix' : ''}" style="--bs:${size}px" title="${mixName(mix)}">`
    + `<i>${icon(a.icon, a.tint, size)}</i>${b ? `<i>${icon(b.icon, b.tint, size)}</i>` : ''}</span>`;
}
import { WEAPONS, WEAPON_MAX_LEVEL, WEAPON_MILESTONES, weaponLevelDamage, styleOf, type WeaponDef, type WeaponId } from './config';
import { accountLevel, talentPoints, totalTalentPoints, type Meta } from './meta';
import { CHALLENGES, challengeDone, unlockedWeapons, unlockHint, type Records } from './challenges';
import { TREES, NODES, STARTER_WEAPONS, rankOf, spentIn, canLearn, canUnlearn, isReachable, type NodeDef, type Spec, type TreeDef } from './talents';
import { CARDS, WEAPON_UP_PREFIX, spellCardWeapon, type CardDef } from './cards';
import { SPELL_BY_ID } from './spells';
import { icon, type IconName } from './icons';
import { foePortrait } from './foePortraits';
import { BAG_SIZE, baseStats, type Player, type Stats } from './player';
import { SLOTS, SLOT_NAME, AFFIXES, type StatKey, RARITY_COLOR as LOOT_COLOR, POWERS, disenchantYield, upgradeCost, enchantCost, temperCost, setStatus, itemLines, formatStat, tierMult, WEAPON_MAX_TIER, type Cost, compareItems, type Item, type Slot } from './loot';
import { SETS, RESONANCE_DAMAGE, pieceStats, type SetSlot, type Affinity } from './sets';
import { AURA_INFO, AURA_FOR_CARD, AURA_COLOR, type AuraId } from './auras';
import { HeroPreview } from './heroPreview';
import { hpTickScale, applyHpTicks } from './hpTicks';

/** Icon per gear slot; weapons use their own weapon icon. */
const SLOT_GLYPH: Record<Exclude<Slot, 'weapon'>, IconName> = { helm: 'helm', chest: 'armor', gloves: 'fist', boots: 'boot', amulet: 'amulet', ring: 'ring' };
const RARITY_NAME: Record<Item['rarity'], string> = { common: 'Common', magic: 'Magic', rare: 'Rare', legendary: 'Legendary', set: 'Set' };
/** Rarity label for one item; set pieces name their set ("Quarryman’s Iron Set"), not just "Set". */
const rarityName = (it: Item): string => (it.setId !== undefined ? `${SETS[it.setId].name} Set` : RARITY_NAME[it.rarity]);

/** Shared tooltip + right-click menu markup for anything bindInventory() drives. */
const INV_POPUPS = '<div class="inv-tip hidden"></div><div class="inv-menu hidden" role="menu"></div>';

type Wallet = { diamonds: number; metal: number };
const canAfford = (c: Cost | null, w: Wallet) => !!c && w.metal >= c.metal && w.diamonds >= c.diamonds;
const costHtml = (c: Cost) => `${c.metal ? `${icon('metal', '#c9d3e6', 14)}${c.metal}` : ''} ${c.diamonds ? `${icon('diamond', '#7fe9ff', 14)}${c.diamonds}` : ''}`;

export interface InventoryActions {
  equip: (i: number) => void; unequip: (s: Slot) => void;
  discard: (i: number) => void; disenchant: (i: number) => void; close: () => void;
}
export interface ForgeActions {
  upgrade: (it: Item) => void; enchant: (it: Item) => void; temper: (it: Item) => void; craft: () => void;
  craftCost: Cost; craftIlvl: number; craftWeapon: WeaponId;
}

// ─── Camp tabs ───────────────────────────────────────────────
export type MenuTab = 'play' | 'hero' | 'forge' | 'sets' | 'talents';
const MENU_TABS: { id: MenuTab; label: string; icon: IconName }[] = [
  { id: 'play', label: 'Play', icon: 'skull' },
  { id: 'hero', label: 'Hero', icon: 'helm' },
  { id: 'forge', label: 'Forge', icon: 'anvil' },
  { id: 'sets', label: 'Sets', icon: 'amulet' },
  { id: 'talents', label: 'Talents', icon: 'star' },
];

/** "melee damage", "crit chance": an affix's name without a number. */
const AFFIX_LABEL = (k: StatKey) => AFFIXES[k].label;
/** "melee damage" → "Melee damage", for labels that start a line. */
const capFirst = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Set pieces you own (worn or in the bag), best item level per piece. Key: `${setId}:${slot}`. */
function ownedPieces(gear: Record<Slot, Item | null>, bag: Item[]): Map<string, { ilvl: number; worn: boolean }> {
  const out = new Map<string, { ilvl: number; worn: boolean }>();
  const add = (it: Item | null, worn: boolean) => {
    if (!it || it.setId === undefined) return;
    const k = `${it.setId}:${it.slot}`, cur = out.get(k);
    if (!cur || it.ilvl > cur.ilvl || worn) out.set(k, { ilvl: Math.max(it.ilvl, cur?.ilvl ?? 0), worn: worn || !!cur?.worn });
  };
  for (const s of SLOTS) add(gear[s], true);
  for (const it of bag) add(it, false);
  return out;
}

export interface MenuLoadout {
  weapon: WeaponId; gear: Record<Slot, Item | null>; bag: Item[]; stats: Stats; power: number;
  /** A throwaway hero wearing the loadout: the Hero tab's backpack and tooltips read it. */
  player: Player;
  /** Per-level clears, the picked level + difficulty, weapon-tier tokens, and the loadout's average item level. */
  levels: LevelClears; levelId: number; difficulty: number; tempers: number; gearPower: number;
  /** Null when a weapon kind can be used, else how to unlock it. */
  weaponLock: (w: WeaponId) => string | null;
  records: Records;
}
export interface MenuActions {
  start: () => void; talent: (id: string) => void; unlearn: (id: string) => void; pickSpec: (i: number) => void; reset: () => void;
  pickWeapon: (w: WeaponId) => void; equipFromBag: (bagIndex: number) => void;
  pickLevel: (id: number) => void; pickDifficulty: (d: number) => void;
  /** Backpack (Hero tab) and forge (Forge tab) actions. */
  camp: Omit<InventoryActions, 'close'> & { forge: ForgeActions };
}

/** What the camp knows when deciding whether a tab deserves a badge. */
export interface BadgeCtx {
  talentPoints: number;
  bagCount: number;
  bagFull: boolean;
}

/**
 * The little marker on a camp tab: a short string or number to show, or null for none.
 * Badges pull the player toward a tab, so they should only appear when visiting it pays off.
 */
function tabBadge(tab: MenuTab, ctx: BadgeCtx): string | number | null {
  // Only things that need doing: points waiting to be spent, a bag that will start eating drops.
  // No Forge badge: once you have some metal an upgrade is almost always affordable, so it would never go out.
  if (tab === 'talents') return ctx.talentPoints > 0 ? ctx.talentPoints : null;
  if (tab === 'hero') return ctx.bagFull ? 'Full' : null;
  return null;
}

/**
 * The tree a talent preset leans on, shown as its "focus" under the hero on Play,
 * or null when the preset has no clear focus.
 */
function focusTree(spec: Spec): TreeDef | null {
  const points = TREES.map((t) => ({ tree: t, n: spentIn(spec, t.id) }));
  // Placeholder rule: most points wins; a tie for first (or nothing spent) means no focus.
  // TODO(human): decide how ties and narrow leads should read.
  points.sort((a, b) => b.n - a.n);
  return points[0].n > 0 && points[0].n > points[1].n ? points[0].tree : null;
}

/** Key → action, shown in the pause menu. */
const CONTROLS: [string, string][] = [
  ['<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>', 'Move'],
  ['<kbd>Mouse</kbd>', 'Aim'],
  ['<kbd>Hold click</kbd>', 'Attack'],
  ['<kbd>Right click</kbd> <kbd>Q</kbd>', 'Cast spell'],
  ['<kbd>Space</kbd> <kbd>Shift</kbd>', 'Dash'],
  ['<kbd>I</kbd>', 'Inventory'],
  ['<kbd>Esc</kbd> <kbd>P</kbd>', 'Pause'],
  ['Walk into a wall', 'Climb it'],
  ['Walk off a ledge', 'Flip down'],
  ...(import.meta.env.DEV ? [['<kbd>J</kbd> <kbd>K</kbd>', 'Freeze · game master (dev)'] as [string, string]] : []),
];

/** Pixel icon for an item: weapons keep their own colours, armor and jewelry take the rarity colour. */
/** Run summary under the end title: where it ended, stats, account XP and the two buttons. */
export function gameOverHtml(d: GameOverData): string {
  const mins = Math.floor(d.time / 60), secs = Math.floor(d.time % 60).toString().padStart(2, '0');
  const depth = Array.from({ length: d.stages }, (_, i) => `<i class="${i <= d.stage ? 'done' : ''} ${i === d.stages - 1 ? 'final' : ''}"></i>`).join('');
  return `
    <div class="center-stack et-summary">
      <div class="depth"><span>${d.where}</span><span class="stage-pips">${depth}</span></div>
      <div class="stats">
        <span title="Level">${icon('star', '#ffcf5a', 28)}<b>${d.level}</b></span>
        <span title="Kills">${icon('skull', '#d8d2c8', 28)}<b>${d.kills}</b></span>
        <span title="Time">${icon('clock', '#ffcf5a', 28)}<b>${mins}:${secs}</b></span>
      </div>
      <p class="gain">+${d.gained} account XP${d.newPoints > 0 ? `<br><em>Account level ${d.accountLevel}, ${d.newPoints} new talent point${d.newPoints > 1 ? 's' : ''}</em>` : ''}</p>
      <button class="descend" id="retry">${d.won ? 'Play again' : 'Try again'}</button>
      <button class="ghost" id="to-menu">Main menu</button>
    </div>`;
}

export function itemIcon(it: Item, size: number): string {
  return it.slot === 'weapon' && it.weapon ? icon(it.weapon, undefined, size) : icon(SLOT_GLYPH[it.slot as Exclude<Slot, 'weapon'>], LOOT_COLOR[it.rarity], size);
}

/** "Rare Helm", "Legendary Longbow". */
export function itemKind(it: Item): string {
  return `${rarityName(it)} ${it.slot === 'weapon' && it.weapon ? WEAPONS[it.weapon].name : SLOT_NAME[it.slot]}`;
}

/** Required element lookup: fails with the missing id when the page markup is out of date. */
const el = (id: string): HTMLElement => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`UI: #${id} is missing from ${location.pathname}. Is the page markup in sync with index.html?`);
  return node;
};
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

/** Picture + tint for every card and talent. */
const CARD_ICON: Record<string, [IconName, string]> = {
  honed: ['gem', '#ffd166'], quick: ['hourglass', '#ffd166'], reach: ['reach', '#ffb35c'],
  impact: ['fist', '#ff9f43'], split: ['arrows', '#9be564'], pierce: ['arrow', '#9be564'],
  sweep: ['arc', '#dfe7ff'], focus: ['eye', '#ff4fd8'], exec: ['skull', '#ff6b6b'],
  vit: ['heart', '#ff5a4a'], iron: ['shield', '#aab4c8'], fleet: ['boot', '#4cd17a'],
  blink: ['boot', '#8fb4ff'], keen: ['eye', '#ffcf5a'], wis: ['star', '#ffcf5a'],
  vamp: ['drop', '#ff3d5a'], regen: ['heart', '#4cd17a'], lode: ['magnet', '#a8ecff'],
  ember: ['flame', '#ff7a2f'], storm: ['bolt', '#7fe9ff'], thorns: ['shield', '#c792ff'],
  blood: ['drop', '#b8263c'], phoenix: ['feather', '#ff9a3c'], volatile: ['bomb', '#ff7a2f'],
  slip: ['boot', '#7fe9ff'], jugg: ['shield', '#ffd23f'], rush: ['drop', '#ff7a9a'], glass: ['gem', '#ff4fd8'], front: ['bolt', '#ffd23f'],
  frostbite: ['gem', '#9fe3ff'], bulwark: ['shield', '#8fdc8a'], executioner: ['skull', '#ff6b6b'], deadeye: ['eye', '#ffcf5a'],
};
/** Icon and tint per gear stat, for stat lists (set pieces on Play). Reuses the card and talent glyphs. */
const AFFIX_ICON: Record<StatKey, [IconName, string]> = {
  damage: ['fist', '#ff9f43'], attackSpeed: ['hourglass', '#ffd166'], crit: ['eye', '#ffcf5a'], critDmg: ['skull', '#ff6b6b'],
  range: ['reach', '#ffb35c'], maxHp: ['heart', '#ff5a4a'], armor: ['shield', '#aab4c8'], regen: ['heart', '#4cd17a'],
  lifesteal: ['drop', '#ff3d5a'], moveSpeed: ['boot', '#4cd17a'], dashCd: ['boot', '#8fb4ff'], pickup: ['magnet', '#a8ecff'],
  xp: ['star', '#ffcf5a'], meleeDamage: ['sword', '#dfe7ff'], projDamage: ['bow', '#9be564'], novaDamage: ['bolt', '#7fe9ff'],
};
/** Which fighting style an item leans toward. */
function itemAffinity(it: Item): Affinity {
  if (it.setId !== undefined) return SETS[it.setId].affinity;
  if (it.weapon) return weaponAffinity(it.weapon);
  // Other gear: the style damage stat with the biggest roll; none of them means it suits any style.
  let best: Affinity = 'any', top = 0;
  for (const a of it.affixes) {
    const st = STYLE_STAT[a.stat];
    if (st && a.value > top) { best = st; top = a.value; }
  }
  return best;
}
const STYLE_STAT: Partial<Record<StatKey, Affinity>> = { meleeDamage: 'melee', projDamage: 'ranged', novaDamage: 'nova' };
function weaponAffinity(w: WeaponId): Affinity {
  return styleOf(WEAPONS[w]);
}
/**
 * The style worn gear (weapon excluded) leans toward, by piece count, and whether the weapon in
 * hand fights it. Only a clear lead counts: 2+ pieces and more than any other style.
 */
function buildMismatch(gear: Record<Slot, Item | null>, weapon: WeaponId): { build: Affinity; count: number } | null {
  const n: Record<Affinity, number> = { melee: 0, ranged: 0, nova: 0, any: 0 };
  for (const s of SLOTS) { const it = gear[s]; if (s !== 'weapon' && it) n[itemAffinity(it)]++; }
  const [build, count] = (['melee', 'ranged', 'nova'] as const).map((a) => [a, n[a]] as const).sort((x, y) => y[1] - x[1])[0];
  const runnerUp = (['melee', 'ranged', 'nova'] as const).filter((a) => a !== build).reduce((m, a) => Math.max(m, n[a]), 0);
  if (count < 2 || count === runnerUp || build === weaponAffinity(weapon)) return null;
  return { build, count };
}
/** Warning line when the gear and the weapon pull in different directions. */
function mismatchHtml(gear: Record<Slot, Item | null>, weapon: WeaponId): string {
  const m = buildMismatch(gear, weapon);
  if (!m) return '';
  const want = AFFINITY_BADGE[m.build], have = AFFINITY_BADGE[weaponAffinity(weapon)];
  return `<p class="build-warn" role="note">${icon('skull', '#ffb347', 14)}<span><b>${m.count} ${want.label.toLowerCase()} pieces</b>, but a ${have.label.toLowerCase()} weapon: their style damage is wasted. Pick a ${want.label.toLowerCase()} weapon or swap gear.</span></p>`;
}
const AFFINITY_BADGE: Record<Affinity, { glyph: IconName; tint: string; label: string }> = {
  melee: { glyph: 'sword', tint: '#ff9f43', label: 'Melee' },
  ranged: { glyph: 'bow', tint: '#9be564', label: 'Ranged' },
  nova: { glyph: 'bolt', tint: '#7fe9ff', label: 'Arcane' },
  any: { glyph: 'star', tint: '#aab4c8', label: 'Any style' },
};
/** Small corner badge naming the style an item suits: a plain, uncoloured glyph. */
function affinityBadge(it: Item, size = 13): string {
  const b = AFFINITY_BADGE[itemAffinity(it)];
  return `<span class="aff-badge aff-${itemAffinity(it)}" title="Best for: ${b.label}">${icon(b.glyph, '#c9cfd9', size)}</span>`;
}
/** Backpack style filter order; 'any' reads as Neutral here (it suits every style). */
const AFF_FILTER: readonly Affinity[] = ['melee', 'ranged', 'nova', 'any'];
const affFilterLabel = (a: Affinity) => (a === 'any' ? 'Neutral' : AFFINITY_BADGE[a].label);
/** Toggle group above the Hero tab backpack: All + one button per style, with item counts. */
function affinityFilterHtml(bag: Item[]): string {
  const n: Record<Affinity, number> = { melee: 0, ranged: 0, nova: 0, any: 0 };
  for (const it of bag) n[itemAffinity(it)]++;
  const btn = (a: Affinity | '', label: string, count: number, glyph?: string) =>
    `<button class="aff-filter-btn" data-aff-filter="${a}" aria-pressed="false" ${count || !a ? '' : 'disabled'}>${glyph ?? ''}<span>${label}</span><small>${count}</small></button>`;
  return `<div class="aff-filter" role="group" aria-label="Filter backpack by style">${btn('', 'All', bag.length, icon('chest', '#d9a521', 22))}${AFF_FILTER.map((a) =>
    btn(a, affFilterLabel(a), n[a], icon(AFFINITY_BADGE[a].glyph, AFFINITY_BADGE[a].tint, 14))).join('')}</div>`;
}
/** The same style glyph, huge and faint in the style's colour, as a backpack card's background. */
function affinityMark(it: Item): string {
  const b = AFFINITY_BADGE[itemAffinity(it)];
  return `<span class="aff-mark" aria-hidden="true">${icon(b.glyph, b.tint, 120)}</span>`;
}
/** An item's real stats as icon + value chips: implicit first (weapon power / armor), then affixes. */
function itemStatList(it: Item, ic = 14, compact = false): string {
  // Compact (narrow doll slots): value only, "+3%"; the hover tooltip still names every stat.
  const li = ([g, c]: [IconName, string], t: string) =>
    `<li title="${t}">${icon(g, c, ic)}<span>${compact ? t.split(' ')[0] : t}</span></li>`;
  const out: string[] = [];
  if (it.slot === 'weapon') out.push(li(['fist', '#ff9f43'], `${Math.round(it.implicit * tierMult(it.tier) * 100)}% power`));
  else if (it.implicit) out.push(li(AFFIX_ICON.armor, `${Math.round(it.implicit)} armor`));
  for (const a of it.affixes) out.push(li(AFFIX_ICON[a.stat], formatStat(a.stat, a.value)));
  return `<ul class="item-stats">${out.join('')}</ul>`;
}
/** Icon per talent node. */
const NODE_ICON: Record<string, IconName> = {
  b_edge: 'sword', b_vital: 'heart', b_arc: 'arc', b_skin: 'shield', b_heavy: 'fist', b_reach: 'reach', b_blood: 'drop', b_cap: 'skull',
  h_fletch: 'bow', h_swift: 'boot', h_draw: 'hourglass', h_eye: 'eye', h_falcon: 'feather', h_wings: 'feather', h_broad: 'arrow', h_long: 'skull', h_cap: 'arrows',
  a_kindle: 'fireball', a_scholar: 'star', a_blast: 'bomb', a_fortune: 'gem', a_focus: 'hourglass', a_well: 'drop', a_might: 'fist', a_cap: 'flame',
};
const TALENT_ICON: Record<'vitality' | 'might' | 'swiftness' | 'resilience' | 'scholar' | 'fortune', [IconName, string]> = {
  vitality: ['heart', '#ff5a4a'], might: ['fist', '#ff9f43'], swiftness: ['boot', '#4cd17a'],
  resilience: ['shield', '#aab4c8'], scholar: ['star', '#ffcf5a'], fortune: ['gem', '#ffc84a'],
};
/** Icon, tint and display name for any card id, including `wup:<weapon>` upgrades. */
function cardLook(id: string): { icon: (size: number) => string; tint: string; name: string } {
  if (id.startsWith(WEAPON_UP_PREFIX)) {
    const w = WEAPONS[id.slice(WEAPON_UP_PREFIX.length) as WeaponId];
    return { icon: (s) => icon(w.id, undefined, s), tint: hex(w.color), name: w.name };
  }
  const sw = spellCardWeapon(id);
  if (sw) return { icon: (s) => icon(sw, undefined, s), tint: hex(WEAPONS[sw].color), name: id };
  const [ic, tint] = CARD_ICON[id] ?? ['gem', '#ffffff'];
  return { icon: (s) => icon(ic, tint, s), tint, name: CARDS.find((c) => c.id === id)?.name ?? id };
}
const RARITY_COLOR = { common: '#8d96a8', rare: '#4aa3ff', epic: '#c56bff' } as const;

/** Pixel motif floating up a card whose max unlocks each aura. */
const AURA_MOTIF: Record<AuraId, IconName> = { bats: 'bat', bullets: 'bullet', slow: 'snowflake', aegis: 'shield', runes: 'rune' };
/** Where the motifs sit at the card's foot: left %, bottom px, size px, opacity, drift delay s. */
const MOTIF_SPOTS: [number, number, number, number, number][] = [
  // Kept to the two side columns: the stack pips and the aura tag own the middle of the foot.
  [3, 14, 38, 0.75, 0], [19, 62, 24, 0.45, 1.3], [6, 112, 20, 0.3, 2.6],
  [80, 12, 36, 0.7, 0.6], [68, 66, 26, 0.45, 2.1], [84, 116, 20, 0.3, 1.0],
];

/**
 * Aura cards: a glow rising from the foot of the card into transparency, the aura's motif
 * drifting up through it, and a tag naming what the max stack unlocks.
 */
function auraArt(id: string, have: number, max: number): { fx: string; tag: string; color: string } | null {
  const aura = AURA_FOR_CARD[id];
  if (!aura) return null;
  const color = hex(AURA_COLOR[aura]);
  const motif = AURA_MOTIF[aura];
  const fx = `<span class="aura-fx" aria-hidden="true">${MOTIF_SPOTS.map(([x, y, sz, o, dl]) => `<i style="left:${x}%;bottom:${y}px;--o:${o};animation-delay:-${dl}s">${icon(motif, color, sz)}</i>`).join('')}</span>`;
  const last = have + 1 >= max;
  const tag = `<span class="aura-tag${last ? ' ready' : ''}" title="${AURA_INFO[aura].desc}">${icon(motif, color, 16)}${last ? 'Unlocks' : `Max ${max}`} · ${AURA_INFO[aura].name}</span>`;
  return { fx, tag, color };
}

const STAT_MARKS: { re: RegExp; icon: IconName; color: string }[] = [
  { re: /\+\d+%\s+weapon damage|\+\d+%\s+damage/gi, icon: 'fist', color: '#ff9f43' },
  { re: /attacks?\s+\+?\d+%\s+faster/gi, icon: 'hourglass', color: '#ffd166' },
  { re: /\+\d+%\s+attack speed/gi, icon: 'hourglass', color: '#ffd166' },
  { re: /\+\d+%\s+weapon range/gi, icon: 'reach', color: '#ffb35c' },
  { re: /\+\d+%\s+knockback/gi, icon: 'fist', color: '#ffb35c' },
  { re: /\+\d+%\s+crit chance/gi, icon: 'eye', color: '#ffcf5a' },
  { re: /\+\d+%\s+crit damage/gi, icon: 'skull', color: '#ff6b6b' },
  { re: /\+\d+\s+max HP/gi, icon: 'heart', color: '#ff5a4a' },
  { re: /\+\d+\s+armor/gi, icon: 'shield', color: '#aab4c8' },
  { re: /\+\d+%\s+move speed/gi, icon: 'boot', color: '#4cd17a' },
  { re: /Dash cooldown\s+[−-]\d+%/gi, icon: 'boot', color: '#8fb4ff' },
  { re: /\+\d+%\s+lifesteal/gi, icon: 'drop', color: '#ff3d5a' },
  { re: /\+\d+\s+HP per second/gi, icon: 'heart', color: '#4cd17a' },
  { re: /\+\d+%\s+XP gain/gi, icon: 'star', color: '#ffcf5a' },
  { re: /\+\d+%\s+pickup radius/gi, icon: 'magnet', color: '#a8ecff' },
  { re: /\+\d+\s+projectile(?:s)?(?: per attack)?/gi, icon: 'arrows', color: '#9be564' },
  { re: /pierce\s+\+\d+\s+enemy|Projectiles pierce\s+\+\d+\s+enemy/gi, icon: 'arrow', color: '#9be564' },
  { re: /\+\d+%\s+swing arc/gi, icon: 'arc', color: '#dfe7ff' },
];

/** Heading over the card row: what kind of thing this pick hands out. Mixed offers read as plain upgrades. */
function pickTitle(offer: CardDef[]): string {
  if (offer.every((c) => spellCardWeapon(c.id))) return 'Choose a spell';
  if (offer.every((c) => c.id.startsWith(WEAPON_UP_PREFIX))) return 'Upgrade a weapon';
  return 'Choose an upgrade';
}

/** What the next reroll costs: free ones first, then run coins at a climbing price. */
export interface RerollPrice { free: number; cost: number; coins: number }

/** Reroll is always on screen; when it can't be used it stays visible, greyed, and says why. */
function rerollButton(canReroll: boolean, price: RerollPrice, i: number): string {
  const buy = price.free <= 0;
  const why = !canReroll ? 'Spells can’t be rerolled' : buy && price.coins < price.cost ? 'Not enough coins' : '';
  const tag = buy
    ? `<span class="price">${price.cost} coin${price.cost === 1 ? '' : 's'}</span>`
    : `<span>${price.free} free</span>`;
  return `<button class="ghost${buy ? ' buy' : ''}" id="reroll" style="--i:${i}" ${why ? 'disabled' : ''}>${icon('gem', '#ffc84a', 24)} Reroll <kbd>R</kbd> ${tag}${why ? `<em>${why}</em>` : ''}</button>`;
}

/** Total a signed per-stack value reaches after `n` stacks. */
function stackTotal(v: number, n: number, compound: boolean, sign: string): number {
  if (!compound) return v * n;
  const f = v / 100;
  return sign === '+' ? (Math.pow(1 + f, n) - 1) * 100 : (1 - Math.pow(1 - f, n)) * 100;
}

function fmtNum(v: number): string {
  return String(Math.round(v * 10) / 10);
}

/**
 * Rewrites each signed per-stack number as current → next total, e.g. "+8%" on a
 * card already taken twice reads "+16% → +24%". Untaken cards keep the plain "+8%".
 */
function scaleStackText(text: string, have: number, compound: boolean): string {
  if (have <= 0) return text;
  return text.replace(/([+−])(\d+(?:\.\d+)?)(%?)/g, (_m, sign: string, num: string, pct: string) => {
    const v = Number(num);
    // Compounded totals land on odd decimals (16.64%): whole numbers read better.
    const fmt = (t: number) => (compound ? String(Math.round(t)) : fmtNum(t));
    const cur = `${sign}${fmt(stackTotal(v, have, compound, sign))}${pct}`;
    const next = `${sign}${fmt(stackTotal(v, have + 1, compound, sign))}${pct}`;
    return `<span class="stack-val"><span class="was">${cur}</span><span class="arr">→</span>${next}</span>`;
  });
}

/** How many times this card has been taken. Weapon level-ups count from the weapon's level. */
function stackCount(p: Player, c: CardDef): number {
  if (c.id.startsWith(WEAPON_UP_PREFIX)) {
    const w = p.allWeapons.find((x) => x.id === c.id.slice(WEAPON_UP_PREFIX.length));
    return w ? p.levelOf(w) - 1 : 0;
  }
  return p.cardStacks.get(c.id) ?? 0;
}

function formatCardDesc(desc: string, have = 0, compound = false): string {
  const scale = (t: string) => scaleStackText(t, have, compound);
  type Part = { start: number; end: number; html: string };
  const parts: Part[] = [];
  for (const m of STAT_MARKS) {
    m.re.lastIndex = 0;
    let hit: RegExpExecArray | null;
    while ((hit = m.re.exec(desc))) {
      const start = hit.index;
      const end = start + hit[0].length;
      if (parts.some((p) => start < p.end && end > p.start)) continue;
      parts.push({ start, end, html: `<span class="stat-mark" style="--sc:${m.color}">${icon(m.icon, m.color, 14)}<span>${scale(hit[0])}</span></span>` });
    }
  }
  if (!parts.length) return scale(desc);
  parts.sort((a, b) => a.start - b.start);
  let out = '';
  let pos = 0;
  for (const p of parts) {
    out += scale(desc.slice(pos, p.start)) + p.html;
    pos = p.end;
  }
  out += scale(desc.slice(pos));
  return out;
}

export interface HudData {
  level: number;
  xp: number;
  xpNeed: number;
  /** Level and difficulty, e.g. "3. Frost Hollow · Hard". */
  where: string;
  stage: number;
  stages: number;
  phase: 'clearing' | 'boss' | 'mopping' | 'portal';
  /** Seconds of waves left before the boss. */
  timeLeft: number;
  coins: number;
  /** Account diamonds (persist between runs). */
  diamonds: number;
  /** Account metal (persists; only disenchanting adds it). */
  metal: number;
  chestCost: number;
  /** Auras unlocked by maxed stat cards. */
  auras: AuraId[];
  /** Sets resonating with the region underfoot (set ids). */
  resonance: number[];
  dash: number;
  /** Momentum 0..1 (momentum.ts). */
  momentum: number;
  /** Shrines charged this run: each one makes foes tougher. */
  curses: number;
  /** Aimed weapon's active spell: name, 0..1 readiness, and weapon id for icon; or null before it has one. */
  spell: { name: string; ready: number; weapon: WeaponId } | null;
  /** Active spell cast/channel shown as a centered bar. */
  cast: { name: string; left: number; total: number } | null;
  cards: Map<string, number>;
  /** Held weapons, aimed one first. */
  weapons: { id: WeaponId; level: number }[];
  /** Read for the live numbers in the character sheet. */
  player: Player;
}

export interface EdgePointer {
  /** Screen-space anchor, in CSS pixels. */
  x: number;
  y: number;
  /** Angle pointing toward the target, in radians (0 = right, +y = down). */
  angle: number;
  /** Distance in world units (rounded for display). */
  dist: number;
  kind: 'heal' | 'chest' | 'boss' | 'portal' | 'shrine';
  /** For chests: can the player afford it / is it free. */
  ready?: boolean;
  /** Boss tint: red for normal boss, white for elite-style (used only when kind='boss'). */
  bossTier?: 'boss' | 'elite';
}

type SheetStat = { icon: [IconName, string]; label: string; value: string };

/**
 * Rows of the in-run character sheet, re-read every HUD tick (the DOM is only
 * touched when a formatted value changes, so this can be cheap string work).
 */
function sheetStats(p: Player): SheetStat[] {
  const s = p.stats;
  // TODO(human): choose which stats the sheet shows and how each is formatted.
  return [
    { icon: TALENT_ICON.vitality, label: 'Health', value: `${Math.ceil(p.hp)}/${Math.round(s.maxHp)}` },
    { icon: TALENT_ICON.might, label: 'Damage', value: p.damageOf(p.weapon).toFixed(1) },
  ];
}

export interface GameOverData {
  /** True when the run ended by finishing the level's last stage. */
  won: boolean;
  where: string;
  stage: number;
  stages: number;
  level: number;
  kills: number;
  time: number;
  gained: number;
  accountLevel: number;
  newPoints: number;
}

const pips = (have: number, max: number) =>
  `<span class="pips">${Array.from({ length: max }, (_, i) => `<i class="${i < have ? 'on' : ''}"></i>`).join('')}</span>`;

export class UI {
  private readonly hud = el('hud');
  private readonly menu = el('menu');
  /** The 3D hero on the menu's hero stage. */
  private readonly heroPreview = new HeroPreview();
  /** Active camp tab and the data the menu was last drawn with, so a tab switch can redraw it. */
  private menuTab: MenuTab = 'play';
  private menuArgs: [Meta, MenuLoadout, MenuActions] | null = null;
  private readonly cards = el('cards');
  private readonly pauseEl = el('pause');
  private readonly invEl = el('inventory');
  private readonly bagEl = el('bag');
  private readonly bagText = el('bag-text');
  private bagShown = -1;
  private readonly exitEl = el('exit');
  private readonly banner = el('banner');
  private readonly xpFill = el('xp-fill');
  private readonly xpText = el('xp-text');
  private readonly hpFill = el('hp-fill');
  private readonly hpTrail = el('hp-trail');
  private readonly hpBar = el('hp');
  private readonly hpTicks = el('hp-ticks');
  private readonly hpTicks100 = el('hp-ticks100');
  private readonly hpLvl = el('hp-lvl');
  private readonly hpSpell = el('hp-spell');
  private readonly hpSpellIcon = el('hp-spell-icon');
  private lastXp = 0;
  private lastLevel = 0;
  private lastMaxHp = 0;
  private lastHpBarPx = 0;
  private lastSpellIcon = '';
  /** Actual HP fraction (target for the green fill). */
  private hpTarget = 1;
  /** Animated HP fraction shown by the green fill. */
  private hpDisplay = 1;
  /** Fraction the white "lost HP" marker drains from. */
  private hpTrailFrac = 1;
  /** Seconds before the white lost-HP marker starts draining. */
  private hpLossHold = 0;
  private readonly hpText = el('hp-text');
  private readonly mapText = el('map-text');
  private readonly stagePips = el('stage-pips');
  private readonly foesIcon = el('foes-icon');
  private readonly foesText = el('foes-text');
  private readonly gemsText = el('coins-text');
  private readonly gemsEl = el('coins');
  private readonly diaText = el('diamonds-text');
  private readonly diaEl = el('diamonds');
  private readonly metalText = el('metal-text');
  private readonly metalEl = el('metal');
  private lastMetal = -1;
  private readonly chestPrice = el('chest-price');
  private readonly chestPriceText = el('chest-price-text');
  private readonly chestMark = el('chest-mark');
  private diaInFlight = 0;
  private lastDia = -1;
  private lastGems = -1;
  /** Coins already counted by the game but still flying to the HUD (not shown yet). */
  private gemsInFlight = 0;
  /** XP already granted by the game but still flying to the bar (not shown yet). */
  private xpInFlight = 0;
  /**
   * Own layer placed right after #hud: #numbers sits under #hud (whose top gradient is solid black), which hid
   * the flying pickups. DOM order keeps it above the HUD but below the card/pause screens that come later.
   */
  private readonly flyLayer = (() => {
    const d = document.createElement('div');
    d.id = 'pickup-fly-layer';
    el('hud').insertAdjacentElement('afterend', d);
    return d;
  })();
  private readonly dash = el('dash');
  private readonly dashFill = el('dash-fill');
  private readonly mom = el('momentum');
  private readonly momFill = el('momentum-fill');
  private readonly momText = el('momentum-text');
  private readonly spell = el('spell');
  private readonly pointers = el('pointers');
  private ptrPool: { root: HTMLDivElement; arr: HTMLDivElement; dist: HTMLDivElement; kind: string; ready: boolean }[] = [];
  private readonly spellFill = el('spell-fill');
  private readonly spellName = el('spell-name');
  private readonly castEl = el('cast');
  private readonly castFill = el('cast-fill');
  private readonly castName = el('cast-name');
  private readonly castTime = el('cast-time');
  private readonly sheetStatsEl = el('sheet-stats');
  private readonly sheetWeapons = el('sheet-weapons');
  private readonly sheetBuffs = el('sheet-buffs');
  private statsKey = '';
  private readonly bossEl = el('boss');
  private readonly bossName = el('boss-name');
  private readonly bossFill = el('boss-fill');
  private readonly fadeEl = el('fade');
  private bannerT = 0;
  /** Live toasts, newest last. `t` counts down in game time (paused while a screen covers the HUD). */
  private readonly toastsEl = el('toasts');
  private toastList: { node: HTMLElement; t: number; key?: string; amount: number }[] = [];
  private levelShown = false;
  private itemsKey = '';
  /** Hero tab: backpack shows only this slot's items (set by clicking a worn slot). */
  private bagFilter: Slot | null = null;
  /** Hero tab: backpack shows only items of this fighting style (null = every style). */
  private bagStyle: Affinity | null = null;
  private progressKey = '';

  constructor() {
    addEventListener('keydown', this.onMenuKey);
    el('dash-icon').innerHTML = icon('boot', '#8fb4ff', 30);
    el('coins-icon').innerHTML = icon('coin', '#ffc84a', 28);
    el('chest-icon').innerHTML = icon('chest', '#d9a521', 26);
    el('diamonds-icon').innerHTML = icon('diamond', '#7fe9ff', 24);
    el('metal-icon').innerHTML = icon('metal', '#c9d3e6', 24);
  }

  private hideScreens(): void {
    this.heroPreview.detach();
    for (const s of [this.menu, this.cards, this.pauseEl, this.exitEl]) s.classList.add('hidden');
  }

  showHud(): void {
    this.hideScreens();
    this.hud.classList.remove('hidden');
    this.clearFlights();
    this.itemsKey = this.progressKey = this.statsKey = '\u0000'; // never equal to a real key, forces a redraw
  }

  hideHud(): void {
    this.hud.classList.add('hidden');
  }

  // ─── Menu ──────────────────────────────────────────────────
  /**
   * Main menu (the camp), full screen, split into tabs. One header row (logo, tab buttons,
   * currencies + account) stays on every tab; the start-run footer shows on Play only.
   * `loadout` is what the hero descends with: the weapon kind (a loadout weapon item or the
   * basic one picked in the grid), the worn gear and the stats it all adds up to.
   */
  showMenu(meta: Meta, loadout: MenuLoadout, on: MenuActions): void {
    this.menuArgs = [meta, loadout, on];
    this.hideScreens();
    // A stage banner from a run just left would otherwise fade out over the menu.
    this.bannerT = 0;
    this.banner.classList.add('hidden');
    this.clearToasts();
    this.hud.classList.add('hidden');
    this.menu.classList.remove('hidden');
    const tab = this.menuTab;
    const acc = accountLevel(meta.accountXp);
    const pts = talentPoints(meta);
    const wallet = { diamonds: meta.diamonds, metal: meta.metal };
    const badges = MENU_TABS.map((t) => tabBadge(t.id, {
      talentPoints: pts,
      bagCount: loadout.bag.length,
      bagFull: loadout.bag.length >= BAG_SIZE,
    }));
    const tabs = MENU_TABS.map((t, i) => `
      <button class="menu-tab ${t.id === tab ? 'sel' : ''}" data-tab="${t.id}" role="tab" aria-selected="${t.id === tab}" title="${t.label} (${i + 1})">
        ${icon(t.icon, t.id === tab ? '#ffcf5a' : '#aeb5c2', 20)}<span>${t.label}</span>${badges[i] !== null ? `<i class="tab-badge">${badges[i]}</i>` : ''}
      </button>`).join('');
    const need = levelPower(loadout.levelId, loadout.difficulty);
    const lvl = LEVELS[loadout.levelId - 1];
    const body = tab === 'hero' ? this.heroTab(meta, loadout)
      : tab === 'forge' ? this.forgeTab(loadout, on.camp.forge, wallet, loadout.tempers)
      : tab === 'sets' ? this.setsTab(loadout)
      : tab === 'talents' ? this.talentsTab(meta, pts)
      : this.playTab(meta, loadout);

    // Start-run bar: only on Play, where the level and difficulty it launches are picked.
    const foot = tab !== 'play' ? '' : `
        <footer class="menu-foot">
          <div class="foot-sum">
            <b>${biomeBadge(lvl.biome, 18)} ${lvl.id}. ${lvl.name} · ${DIFFICULTIES[loadout.difficulty - 1]}</b>
            <small>Built for gear power ${need} · yours <em class="${loadout.gearPower + 2 < need ? 'low' : ''}">${loadout.gearPower}</em></small>
          </div>
          <button class="descend" id="start">Start run</button>
        </footer>`;

    this.menu.innerHTML = `
      <div class="menu-wrap">
        <header class="menu-head">
          <h1 class="logo" data-text="Trufix">Trufix</h1>
          <nav class="menu-tabs" role="tablist" aria-label="Camp">${tabs}</nav>
          <div class="menu-meta">
            <a class="menu-log" href="versions.html" target="_blank" rel="noopener" title="Changelog (opens in a new tab)">${icon('clock', '#aeb5c2', 20)}<span>Changelog</span></a>
            <span class="inv-wallet">
              <span class="dia" data-tip="diamonds">${icon('diamond', '#7fe9ff', 18)}${wallet.diamonds}</span>
              <span class="met" data-tip="metal">${icon('metal', '#c9d3e6', 18)}${wallet.metal}</span>
              <span class="tmp" data-tip="tempers">${icon('anvil', '#ffcf5a', 18)}${loadout.tempers}</span>
            </span>
            <div class="account" title="Account level">
              <b>${acc.level}</b>
              <span class="seam small"><i style="width:${(acc.into / acc.need) * 100}%"></i></span>
            </div>
          </div>
        </header>
        <div class="tab-body tab-${tab}" id="tab-body" role="tabpanel">${body}</div>${foot}
      </div>`;

    const tabBody = this.menu.querySelector<HTMLElement>('#tab-body')!;
    // One preview canvas for the whole menu: it moves to whichever tab shows the hero (Hero, Play).
    const heroView = this.menu.querySelector<HTMLElement>('#hero-view');
    if (heroView) this.heroPreview.attach(heroView, loadout.weapon);
    else this.heroPreview.detach();
    if (tab === 'hero') this.bindInventory(tabBody, loadout.player, { ...on.camp, close: () => undefined }, () => null, true);

    // Pickers over the menu (the weapon picker on Hero). One open at a time; focus returns to its button.
    let opener: HTMLElement | null = null;
    const openModal = (id: string, from: HTMLElement) => {
      const m = this.menu.querySelector<HTMLElement>(`#${id}`);
      if (!m) return;
      opener = from;
      m.classList.remove('hidden');
      m.querySelector<HTMLElement>('.sel, button:not([aria-disabled="true"])')?.focus();
    };
    const closeModal = () => {
      this.menu.querySelector('.modal:not(.hidden)')?.classList.add('hidden');
      opener?.focus();
    };
    const openModalEl = () => this.menu.querySelector<HTMLElement>('.modal:not(.hidden)');

    this.menu.onkeydown = (ev) => {
      if (ev.key === 'Escape' && openModalEl()) {
        ev.stopPropagation();
        closeModal();
        return;
      }
      // Difficulty slider: arrow keys step to the next open stop.
      const stop = (ev.target as HTMLElement).closest<HTMLElement>('.ds-stop');
      const dir = ev.key === 'ArrowRight' || ev.key === 'ArrowUp' ? 1 : ev.key === 'ArrowLeft' || ev.key === 'ArrowDown' ? -1 : 0;
      if (!stop || !dir) return;
      ev.preventDefault();
      const all = [...this.menu.querySelectorAll<HTMLElement>('.ds-stop')];
      for (let i = all.indexOf(stop) + dir; i >= 0 && i < all.length; i += dir) {
        if (all[i].getAttribute('aria-disabled') === 'true') continue;
        on.pickDifficulty(Number(all[i].dataset.diff));
        this.menu.querySelector<HTMLElement>('.ds-stop.sel')?.focus();
        return;
      }
    };
    // Right click on a learned talent node takes one rank back.
    this.menu.oncontextmenu = (ev) => {
      const tl = (ev.target as HTMLElement).closest<HTMLElement>('[data-node]');
      if (!tl) return;
      ev.preventDefault();
      if (tl.classList.contains('undo')) on.unlearn(tl.dataset.node!);
    };
    this.menu.onclick = (ev) => {
      const t = ev.target as HTMLElement;
      const tb = t.closest<HTMLElement>('[data-tab]');
      if (tb) return this.setMenuTab(tb.dataset.tab as MenuTab);
      if (t.closest('#start')) return on.start();
      // A click on the dimmed backdrop (outside the box) closes the picker.
      if (t === openModalEl() || t.closest('[data-close-modal]')) return closeModal();
      const om = t.closest<HTMLElement>('[data-open-modal]');
      if (om) return openModal(om.dataset.openModal!, om);
      const bw = t.closest<HTMLElement>('[data-bag-weapon]');
      if (bw) return bw.getAttribute('aria-disabled') === 'true' ? undefined : on.equipFromBag(Number(bw.dataset.bagWeapon));
      const wb = t.closest<HTMLElement>('[data-weapon]');
      if (wb) {
        if (wb.getAttribute('aria-disabled') === 'true') return;
        if (wb.classList.contains('sel')) return closeModal();
        return on.pickWeapon(wb.dataset.weapon as WeaponId);
      }
      const lv = t.closest<HTMLElement>('[data-level]');
      if (lv) return lv.getAttribute('aria-disabled') === 'true' ? undefined : on.pickLevel(Number(lv.dataset.level));
      const df = t.closest<HTMLElement>('[data-diff]');
      if (df) {
        if (df.getAttribute('aria-disabled') === 'true') return;
        if (df.classList.contains('sel')) return closeModal();
        return on.pickDifficulty(Number(df.dataset.diff));
      }
      const tl = t.closest<HTMLElement>('[data-node]');
      if (tl) return tl.classList.contains('can') ? on.talent(tl.dataset.node!) : undefined;
      const sp = t.closest<HTMLElement>('[data-spec]');
      if (sp) return on.pickSpec(Number(sp.dataset.spec));
      if (t.closest('#reset-talents')) return on.reset();
      if (t.closest('#forge-craft')) return on.camp.forge.craft();
      const fg = t.closest<HTMLButtonElement>('[data-forge]');
      if (fg && !fg.disabled) {
        const [kind, ref] = fg.dataset.forge!.split(':');
        const it = ref.startsWith('s') ? loadout.gear[ref.slice(1) as Slot] : loadout.bag[Number(ref)];
        if (!it) return;
        return kind === 'up' ? on.camp.forge.upgrade(it) : kind === 'tmp' ? on.camp.forge.temper(it) : on.camp.forge.enchant(it);
      }
    };
  }

  /** Switches the camp tab and redraws the menu with the data it was last shown with. */
  setMenuTab(tab: MenuTab): void {
    if (tab === this.menuTab || !this.menuArgs) return;
    this.menuTab = tab;
    this.showMenu(...this.menuArgs);
    this.menu.querySelector<HTMLElement>(`[data-tab="${tab}"]`)?.focus();
  }

  /** Number keys switch camp tabs while the menu is up and no dialog covers it. */
  private onMenuKey = (ev: KeyboardEvent): void => {
    if (this.menu.classList.contains('hidden') || !this.invEl.classList.contains('hidden')) return;
    if (this.menu.querySelector('.modal:not(.hidden)')) return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const i = Number(ev.key) - 1;
    if (Number.isInteger(i) && i >= 0 && i < MENU_TABS.length) this.setMenuTab(MENU_TABS[i].id);
  };

  private playTab(meta: Meta, loadout: MenuLoadout): string {
    const clears = loadout.levels;
    const list = LEVELS.map((l) => {
      const open = levelOpen(clears, l.id), done = clears[l.id] ?? 0, sel = l.id === loadout.levelId;
      const pips = DIFFICULTIES.map((_, i) => `<i class="${i < done ? 'on' : ''}"></i>`).join('');
      return `<button class="lvl ${sel ? 'sel' : ''}" data-level="${l.id}" role="radio" aria-checked="${sel}" ${open ? '' : 'aria-disabled="true"'}
          title="${open ? `${l.name}: ${done ? `cleared up to ${DIFFICULTIES[done - 1]}` : 'not cleared yet'}` : `Locked: clear level ${l.id - 1} on Easy`}">
          <span class="lvl-no">${l.id}</span>
          ${biomeBadge(l.biome, 28)}
          <span class="lvl-txt"><b>${open ? l.name : 'Locked'}</b>${open ? `<small>${mixName(l.biome)}</small><small>${l.set.name}</small>` : `<small>Clear level ${l.id - 1} on Easy</small>`}</span>
          <span class="lvl-pips">${open ? pips : '🔒'}</span>
        </button>`;
    }).join('');

    const l = LEVELS[loadout.levelId - 1];
    const d = loadout.difficulty, need = levelPower(l.id, d);
    // Difficulty: a stepped slider, one stop per difficulty. Locked stops stay visible but can't be picked.
    const stops = DIFFICULTIES.map((name, i) => {
      const dd = i + 1, open = difficultyOpen(clears, l.id, dd), pw = levelPower(l.id, dd);
      const cleared = (clears[l.id] ?? 0) >= dd, sel = dd === d;
      // Under-geared by more than 2 item levels: still allowed, just flagged.
      const hard = open && loadout.gearPower + 2 < pw;
      const note = cleared ? 'Cleared' : !open ? `Clear ${DIFFICULTIES[i - 1]} first` : hard ? 'Gear is behind' : '+1 temper';
      return `<button class="ds-stop ${sel ? 'sel' : ''} ${hard ? 'hard' : ''} ${cleared ? 'cleared' : ''} ${dd < d ? 'past' : ''}" data-diff="${dd}" role="radio" aria-checked="${sel}"
          tabindex="${sel ? 0 : -1}" ${open ? '' : 'aria-disabled="true"'} title="${name}: power ${pw}. ${note}">
          <i class="ds-dot">${open ? '' : '🔒'}</i>
          <b>${name}</b><small>Power ${pw}${cleared ? ' ✓' : ''}</small>
        </button>`;
    }).join('');
    const slider = `
      <div class="diff-slider" role="radiogroup" aria-label="Difficulty" style="--n:${DIFFICULTIES.length};--sel:${d - 1}">
        <span class="ds-track" aria-hidden="true"><i class="ds-fill"></i></span>
        ${stops}
      </div>`;

    const owned = ownedPieces(loadout.gear, loadout.bag);
    const cards = l.setSlots.map((s) => {
      const o = owned.get(`${l.set.id}:${s}`);
      return `
      <div class="set-card ${o ? 'owned' : ''}">
        <span class="set-art">${icon(SLOT_GLYPH[s], o ? '#5ee08a' : '#5d7a5b', 56)}</span>
        <b>${l.set.pieces[s]}</b>
        <small>${SLOT_NAME[s]}</small>
        <ul class="set-stats">${pieceStats(l.set, s).map((k) => `<li>${icon(AFFIX_ICON[k][0], o ? AFFIX_ICON[k][1] : '#7d8593', 16)}<span>${capFirst(AFFIX_LABEL(k))}</span></li>`).join('')}</ul>
        <em class="set-own">${o ? `${o.worn ? 'Worn' : 'In backpack'} · ilvl ${o.ilvl}` : 'Not found yet'}</em>
      </div>`;
    }).join('');
    const cleared = clears[l.id] ?? 0;
    const wpn = WEAPONS[loadout.weapon], worn = loadout.gear.weapon;

    // Foes: the three crowd kinds with their rough share of spawns (game.ts pickKind weights past the
    // first stage; the spitter cap makes real spitter counts a little lower), then each boss and its stages.
    const w: [EnemyKind, number][] = [['grunt', 50], ['spitter', 15 * l.mix.spitter], ['bloater', 22 * l.mix.bloater]];
    const wSum = w.reduce((a, [, x]) => a + x, 0);
    const bossStages = new Map<EnemyKind, number[]>();
    l.stages.forEach((st, i) => st.bosses.forEach((k) => bossStages.set(k, [...(bossStages.get(k) ?? []), i + 1])));
    // `pct` (crowd kinds only) sets the card's flex-grow, so each crowd card's width is its share of the crowd.
    const foeCard = (k: EnemyKind, note: string, boss: boolean, pct?: number, main = false) => `
      <figure class="foe ${boss ? 'boss' : ''} ${main ? 'main' : ''}"${pct === undefined ? '' : ` style="flex-grow:${pct}"`} title="${ENEMIES[k].name}: ${boss ? `boss in ${note.toLowerCase()}` : `${note} of the crowd`}">
        <img src="${foePortrait(k, l.biome.a)}" alt="" width="96" height="96">
        ${pct === undefined ? '' : `<span class="foe-pct" aria-hidden="true">${pct}<small>%</small></span>`}
        <figcaption><b>${ENEMIES[k].name.replace(/^The /, '')}</b>${pct === undefined && !boss ? `<small>${note}</small>` : ''}</figcaption>
      </figure>`;
    const crowd = w.map(([k, x]) => { const pct = Math.round((x / wSum) * 100); return foeCard(k, `~${pct}%`, false, pct); }).join('');
    // The stage track shows when each boss comes, so the boss cards no longer repeat it.
    // The last stage's boss is the main boss (its death wins the level, game.ts); earlier ones are minibosses.
    const last = l.stages.length;
    const bosses = [...bossStages].map(([k, st]) => foeCard(k, `${st.length > 1 ? 'Stages' : 'Stage'} ${st.join(', ')}`, true, undefined, st.includes(last))).join('');
    // Stage track: a dot per plain stage, a pill naming the boss(es) where one spawns, joined by a line.
    const bossName = (k: EnemyKind) => ENEMIES[k].name.replace(/^The /, '');
    const track = l.stages.map((st, i) => {
      const tip = `Stage ${i + 1}: ${st.elites} elite${st.elites === 1 ? '' : 's'}${st.bosses.length ? `, boss ${st.bosses.map(bossName).join(' + ')}` : ''}`;
      return st.bosses.length
        ? `<li class="st-pill ${i === last - 1 ? 'main' : ''}" title="${tip}"><span><i class="st-n">${i + 1}</i>${st.bosses.map(bossName).join(' + ')}</span></li>`
        : `<li class="st-dot" title="${tip}"><i class="st-n" aria-hidden="true">${i + 1}</i><span class="sr-only">${tip}</span></li>`;
    }).join('');

    return `
      <div class="play-tab">
        <nav class="lvl-list" role="radiogroup" aria-label="Level">${list}</nav>
        <section class="lvl-detail">
          <header class="lvl-head">
            <div class="lvl-title">${biomeBadge(l.biome, 44)}
              <h3 class="lvl-name"><small>Level ${l.id} · ${mixName(l.biome)}${cleared ? ` · cleared up to ${DIFFICULTIES[cleared - 1]}` : ''}</small>${l.name}</h3>
            </div>
          </header>
          ${slider}
          <div class="lvl-foes">
            <p><b>${l.mix.label}</b> · ${crowdCap(l, 0, 0)}–${crowdCap(l, l.stages.length - 1, 1)} at once · packs of ${l.crowd.pack[0]}–${l.crowd.pack[1]} · ${Math.round(l.stages[0].waveTime / 60 * 10) / 10} min of waves per stage</p>
            <p class="lvl-elites">${l.stages.length} stages · elites per stage <b>${l.stages.map((st) => st.elites).join(' · ')}</b></p>
            <div class="foe-row crowd">${crowd}</div>
            ${bosses ? `<h4 class="foe-sub boss">Bosses</h4><ol class="stage-track" aria-label="Stages">${track}</ol><div class="foe-row bosses">${bosses}</div>` : ''}
          </div>
          <div class="set-line"><h4>${biomeBadge(l.set.biome, 16)} Drops from the ${l.set.name} set <em>${l.set.affinity}</em></h4><div class="set-cards">${cards}</div></div>
        </section>
        <aside class="play-hero" style="--c:${hex(wpn.color)}">
          <div class="hero-view" id="hero-view" title="Drag to turn"></div>
          <button class="play-weapon ${worn ? worn.rarity : ''}" data-tab="hero" style="--r:${worn ? LOOT_COLOR[worn.rarity] : hex(wpn.color)}" title="${worn ? `${worn.name}: ${rarityName(worn)} ${wpn.name}, ilvl ${worn.ilvl}` : `Basic ${wpn.name}`}. Change it on the Hero tab" aria-label="Weapon: ${worn ? worn.name : `Basic ${wpn.name}`}. Open Hero tab">
            <span class="pw-art">${icon(wpn.id, undefined, 64)}</span>
            <span class="pw-tag">${worn ? `${rarityName(worn)} · ilvl ${worn.ilvl}` : 'Basic'}</span>
          </button>
          <div class="play-hero-txt">
            <small>Your hero</small>
            <span>Gear power <em class="${loadout.gearPower + 2 < need ? 'low' : ''}">${loadout.gearPower}</em></span>
          </div>
          ${mismatchHtml(loadout.gear, loadout.weapon)}
          ${this.buildSummary(meta.specs[meta.activeSpec])}
          <button class="ghost play-hero-gear" data-tab="hero">${icon('helm', '#aeb5c2', 16)} Change gear</button>
        </aside>
      </div>`;
  }

  /**
   * The active talent preset under the hero on Play: its name, the tree it leans on (name +
   * that tree's focus line), points per tree, and the talents learned.
   */
  private buildSummary(spec: Spec): string {
    const focus = focusTree(spec);
    const split = TREES.map((t) => {
      const n = spentIn(spec, t.id);
      return `<span class="bs-tree ${t === focus ? 'on' : ''} ${n ? '' : 'none'}" style="--c:${t.color}" title="${t.name}: ${n} point${n === 1 ? '' : 's'}">${icon(t.weapon, undefined, 16)}<b>${n}</b></span>`;
    }).join('');
    const learned = NODES.filter((n) => rankOf(spec, n.id) > 0)
      .sort((a, b) => rankOf(spec, b.id) - rankOf(spec, a.id))
      .map((n) => {
        const t = TREES.find((x) => x.id === n.tree)!, r = rankOf(spec, n.id);
        return `<li style="--c:${t.color}">${icon(n.unlocks ?? NODE_ICON[n.id] ?? 'star', t.color, 14)}<span>${n.name}</span>${n.max > 1 ? `<em>${r}/${n.max}</em>` : ''}</li>`;
      }).join('');
    return `
      <button class="build-sum" data-tab="talents" title="Open Talents" style="--c:${focus?.color ?? '#7d8593'}">
        <span class="bs-head"><small>Talents · ${spec.name}</small><span class="bs-split">${split}</span></span>
        <span class="bs-main">
          <span class="bs-art">${focus ? icon(focus.weapon, undefined, 48) : icon('star', '#4a505b', 48)}</span>
          <span class="bs-txt">
            <b class="bs-name">${focus ? focus.name : 'No focus yet'}</b>
            <span class="bs-focus">${focus ? focus.blurb : spentIn(spec) ? 'Points spread evenly across trees.' : 'No talents learned in this preset.'}</span>
          </span>
        </span>
        ${learned ? `<ul class="bs-nodes">${learned}</ul>` : ''}
      </button>`;
  }

  private heroTab(meta: Meta, loadout: MenuLoadout): string {
    const sel = WEAPONS[loadout.weapon];
    const worn = loadout.gear.weapon;
    // Switching to a basic weapon of another kind sends the worn weapon item to the backpack.
    const bagFull = loadout.bag.length >= BAG_SIZE;
    // One group per talent tree (melee / ranged / arcane), starter first; locked ones show how to open them.
    const basicBtn = (w: WeaponDef) => {
        const on = !worn && w.id === loadout.weapon;
        const lock = loadout.weaponLock(w.id);
        const blocked = !!lock || (!!worn && w.id !== worn.weapon && bagFull);
        return `
        <button class="weapon ${on ? 'sel' : ''} ${lock ? 'locked' : ''}" data-weapon="${w.id}" style="--c:${hex(w.color)}" aria-pressed="${on}" aria-label="Basic ${w.name}${lock ? `. Locked: ${lock}` : ''}" ${lock ? `title="Locked: ${lock}"` : ''} ${blocked ? 'aria-disabled="true"' : ''}>
          <span class="t-art art">${icon(w.id, undefined, 48)}</span>
          <b class="name">${w.name}</b>
          ${lock ? `<small class="lock-hint">🔒 ${lock}</small>` : '<small class="w-tag">Common · Basic</small>'}
        </button>`;
    };
    const basics = TREES.map((t) => {
      const ids = [t.weapon, ...t.weapons.filter((id) => id !== t.weapon)];
      return `<h4 class="wm-tree" style="--c:${t.color}">${t.family}</h4><div class="weapons">${ids.map((id) => basicBtn(WEAPONS[id])).join('')}</div>`;
    }).join('');
    const weaponItem = (it: Item, attrs: string, on: boolean) => {
      const lock = loadout.weaponLock(it.weapon!);
      return `
        <button class="weapon owned ${on ? 'sel' : ''} ${lock ? 'locked' : ''}" ${attrs} style="--c:${LOOT_COLOR[it.rarity]}" aria-pressed="${on}" aria-label="${it.name}, ${it.rarity} ${WEAPONS[it.weapon!].name}${lock ? `. Locked: ${lock}` : ''}" ${lock ? `title="Locked: ${lock}" aria-disabled="true"` : ''}>
          <span class="t-art art">${icon(it.weapon!, undefined, 48)}</span>
          <b class="name">${it.name}</b>
          <small>${lock ? `🔒 ${lock}` : `${rarityName(it)} · ilvl ${it.ilvl}`}</small>
        </button>`;
    };
    const owned = [
      ...(worn ? [weaponItem(worn, 'data-close-modal', true)] : []),
      ...loadout.bag.flatMap((it, i) => (it.slot === 'weapon' && it.weapon ? [weaponItem(it, `data-bag-weapon="${i}"`, false)] : [])),
    ].join('');
    const weaponModal = `
      <div class="modal hidden" id="weapon-modal" role="dialog" aria-modal="true" aria-labelledby="wm-title">
        <div class="modal-box">
          <div class="section-row">
            <h2 class="section" id="wm-title">Choose your weapon</h2>
            <button class="reset" data-close-modal aria-label="Close">✕</button>
          </div>
          ${owned ? `<h3 class="sub">Your weapons</h3><div class="weapons">${owned}</div>` : ''}
          <h3 class="sub">Basic weapons</h3>
          ${basics}
          ${worn && bagFull ? '<p class="tip">Backpack full: make room before switching to a basic weapon of another kind.</p>' : ''}
        </div>
      </div>`;

    // Doll slots carry data-slot, so the backpack's handlers give them tooltips; a click filters the backpack to that slot.
    const dollSlot = (sl: Exclude<Slot, 'weapon'>) => {
      const it = loadout.gear[sl];
      const tint = it ? LOOT_COLOR[it.rarity] : 'var(--dim)';
      return `<button class="doll-slot ${it ? it.rarity : 'none'}" data-slot="${sl}" style="--r:${tint}" aria-label="${SLOT_NAME[sl]}: ${it ? it.name : 'empty'}. Show ${SLOT_NAME[sl].toLowerCase()} items in the backpack">
          <span class="doll-ic">${it ? itemIcon(it, 22) + affinityBadge(it) : icon(SLOT_GLYPH[sl], '#6f7680', 22)}</span>
          <span class="doll-txt"><small>${it ? `${rarityName(it)} · ilvl ${it.ilvl}` : SLOT_NAME[sl]}</small><b>${it ? it.name : 'Empty'}</b>${it ? itemStatList(it, 12, true) : ''}</span>
        </button>`;
    };

    const st = loadout.stats;
    // Highlight what the talents (and gear) lift above a bare hero.
    const bare = baseStats();
    const hit = loadout.player.damageOf(sel);
    const rate = 1 / loadout.player.cooldownOf(sel);
    const stat = ([ic, tint]: [IconName, string], label: string, value: string, boosted: boolean) =>
      `<div class="stat ${boosted ? 'up' : ''}"><span>${icon(ic, tint, 18)}${label}</span><b>${value}</b></div>`;
    const TI = TALENT_ICON;
    const statPanel = [
      stat(TI.vitality, 'Health', String(Math.round(st.maxHp)), st.maxHp > bare.maxHp),
      stat(TI.might, 'Damage', hit.toFixed(hit < 10 ? 1 : 0), hit > sel.damage * weaponLevelDamage(1) + 1e-6),
      stat(CARD_ICON.quick, 'Attacks/s', rate.toFixed(1), rate > 1 / sel.cooldown + 1e-6),
      stat(CARD_ICON.ember, 'DPS', Math.round(hit * rate * (sel.kind === 'projectile' ? Math.max(1, loadout.player.projCountOf(sel)) : 1)).toString(), false),
      // Shooting range outreaches the screen, so ranged weapons show pierce instead.
      sel.kind === 'projectile'
        ? stat(CARD_ICON.pierce, 'Pierce', String(loadout.player.pierceOf(sel)), loadout.player.pierceOf(sel) > sel.pierce)
        : stat(CARD_ICON.reach, 'Range', loadout.player.rangeOf(sel).toFixed(1), loadout.player.rangeOf(sel) > sel.range + 1e-6),
      stat(TI.resilience, 'Armor', String(Math.round(st.armor)), st.armor > bare.armor),
      stat(TI.swiftness, 'Speed', st.moveSpeed.toFixed(1), st.moveSpeed > bare.moveSpeed + 1e-6),
      stat(CARD_ICON.keen, 'Crit', `${Math.round(st.critChance * 100)}% ×${+st.critMult.toFixed(2)}`, st.critChance > bare.critChance + 1e-6),
      stat(TI.scholar, 'XP gain', `${Math.round(st.xpMult * 100)}%`, st.xpMult > bare.xpMult + 1e-6),
      stat(TI.fortune, 'Rerolls', String(loadout.player.rerolls), loadout.player.rerolls > FREE_REROLLS),
    ].join('');
    const p = loadout.player;
    const powers = SLOTS.map((s) => p.gear[s]?.power).filter((x): x is NonNullable<typeof x> => !!x);

    return `
      <div class="menu-main">
        <section class="menu-col">
          <div class="section-row"><h2 class="section">Your hero</h2></div>
          <div class="hero-stage" style="--c:${hex(sel.color)}">
            <div class="doll-col">${dollSlot('helm')}${dollSlot('chest')}${dollSlot('gloves')}</div>
            <div class="hero-view" id="hero-view" title="Drag to turn"></div>
            <div class="doll-col right">${dollSlot('amulet')}${dollSlot('ring')}${dollSlot('boots')}</div>
            <button class="weapon-slot ${worn ? worn.rarity : ''}" id="open-weapons" data-open-modal="weapon-modal" style="--r:${worn ? LOOT_COLOR[worn.rarity] : hex(sel.color)}" aria-haspopup="dialog" aria-label="Weapon: ${worn ? worn.name : `Basic ${sel.name}`}. Change weapon">
              <span class="t-art">${icon(sel.id, undefined, 40)}</span>${worn && !worn.basic ? affinityBadge(worn) : ''}
              <span class="doll-txt"><small>Weapon${worn ? ` · ${rarityName(worn)} · ilvl ${worn.ilvl}` : ''}</small><b>${worn ? worn.name : `Basic ${sel.name}`}</b>${worn && !worn.basic ? itemStatList(worn, 12) : ''}</span>
              <span class="t-learn">Change</span>
            </button>
          </div>
          ${mismatchHtml(loadout.gear, loadout.weapon)}
          <p class="blurb" style="--c:${hex(sel.color)}">${sel.blurb}</p>
          <div class="stats-panel" style="--c:${hex(sel.color)}">${statPanel}</div>
          ${powers.length ? `<div class="hero-powers">${powers.map((w) => `<p class="inv-power"><b>${POWERS[w].name}</b> ${POWERS[w].desc}</p>`).join('')}</div>` : ''}
        </section>
        <section class="menu-col inv-pack hero-bag">
          <div class="section-row"><h2 class="section">Backpack</h2><span class="bag-filter" id="bag-filter"></span><span class="points ${bagFull ? 'has' : ''}">${loadout.bag.length} / ${BAG_SIZE}</span></div>
          ${affinityFilterHtml(loadout.bag)}
          <div class="hero-bag-list"><p class="tip bag-none" hidden></p>${this.bagHtml(p, (it) => (it.weapon ? loadout.weaponLock(it.weapon) && `Locked: ${loadout.weaponLock(it.weapon)}` : null))}</div>
          <p class="keys"><kbd>click</kbd> wear <kbd>right click</kbd> disenchant · discard <kbd>click</kbd> worn slot to filter by it</p>
        </section>
      </div>
      ${INV_POPUPS}
      ${weaponModal}`;
  }

  private forgeTab(loadout: MenuLoadout, forge: ForgeActions, wallet: Wallet, tempers: number): string {
    const p = loadout.player;
    const row = (it: Item, ref: string, worn: boolean) => {
      const uc = upgradeCost(it), ec = enchantCost(it), tc = temperCost(it), t = it.tier ?? 1;
      // Weapons grow by tier (tempers), everything else by item level.
      const grow = it.slot === 'weapon'
        ? `<button class="ghost-sm" data-forge="tmp:${ref}" ${tc && tempers >= tc.tempers && canAfford(tc, wallet) ? '' : 'disabled'}>Temper <small>${tc ? `→ tier ${t + 1} · ${icon('anvil', '#ffcf5a', 14)}${tc.tempers} ${costHtml(tc)}` : `tier ${WEAPON_MAX_TIER}, max`}</small></button>`
        : `<button class="ghost-sm" data-forge="up:${ref}" ${canAfford(uc, wallet) ? '' : 'disabled'}>Upgrade <small>${uc ? `→ ilvl ${it.ilvl + 1} · ${costHtml(uc)}` : 'max level'}</small></button>`;
      return `
        <div class="forge-row" style="--r:${LOOT_COLOR[it.rarity]}">
          <span class="inv-ic">${itemIcon(it, 32)}</span>
          <span class="forge-txt">
            <b>${it.name}</b>
            <small><em>${itemKind(it)}</em> · ilvl ${it.ilvl}${it.slot === 'weapon' ? ` · tier ${t}` : ''}${worn ? ' · worn' : ''}</small>
            <span class="forge-lines">${itemLines(it).join(' · ')}</span>
          </span>
          ${grow}
          <button class="ghost-sm" data-forge="ench:${ref}" ${canAfford(ec, wallet) ? '' : 'disabled'}>Enchant <small>${ec ? costHtml(ec) : it.rarity === 'set' ? 'set piece' : 'legendary'}</small></button>
        </div>`;
    };
    const worn = SLOTS.flatMap((s) => { const it = p.gear[s]; return it && !it.basic ? [row(it, `s${s}`, true)] : []; }).join('');
    const bag = p.bag.map((it, i) => row(it, String(i), false)).join('');
    const craftOk = canAfford(forge.craftCost, wallet) && p.bag.length < BAG_SIZE;
    return `
      <section class="forge-tab">
        <div class="forge-craft">
          <span class="t-art">${icon('anvil', '#c9d3e6', 30)}</span>
          <span class="forge-txt"><b>Craft a ${WEAPONS[forge.craftWeapon].name}</b>
            <small>A fresh magic weapon at item level ${forge.craftIlvl}, your deepest stage so far.</small></span>
          <button class="ghost-sm" id="forge-craft" ${craftOk ? '' : 'disabled'}>Craft <small>${costHtml(forge.craftCost)}</small></button>
        </div>
        <div class="section-row"><h2 class="section">Worn</h2></div>
        <div class="forge-list">${worn || '<p class="tip">Nothing worn yet besides the basic weapon.</p>'}</div>
        <div class="section-row"><h2 class="section">Backpack</h2></div>
        <div class="forge-list">${bag || '<p class="tip">Empty. Loot lands here.</p>'}</div>
        <p class="tip">Temper raises a weapon one tier (+15% weapon power each) and costs tempers: one for every first clear of a level on a difficulty. Upgrade raises armor and jewelry one item level; Enchant raises rarity and adds affixes. Disenchant items on the Hero tab (right click).</p>
      </section>`;
  }

  private setsTab(loadout: MenuLoadout): string {
    const owned = ownedPieces(loadout.gear, loadout.bag);
    const worn = SLOTS.map((s) => loadout.gear[s]);
    const panels = SETS.map((set) => {
      const st = setStatus(set.id, worn);
      const first = set.id * 2 + 1;
      const pieces = (Object.keys(set.pieces) as SetSlot[]).map((s) => {
        const o = owned.get(`${set.id}:${s}`);
        return `<div class="set-piece ${o ? 'owned' : ''} ${o?.worn ? 'worn' : ''}" title="${pieceStats(set, s).map((k) => AFFIX_LABEL(k)).join(', ')}">
            ${icon(SLOT_GLYPH[s], o ? '#5ee08a' : '#4b5a4a', 28)}
            <span><b>${set.pieces[s]}</b><small>${o ? `${o.worn ? 'Worn' : 'Owned'} · ilvl ${o.ilvl}` : `Level ${s === 'helm' || s === 'chest' || s === 'gloves' ? first : first + 1}`}</small></span>
          </div>`;
      }).join('');
      const bonuses = st.bonuses.map((b) => `<li class="${b.on ? 'on' : ''}"><b>${b.need}</b>${b.text}</li>`).join('')
        + `<li class="res"><b>${biomeBadge(set.biome, 14)}</b>Resonance, with 2+ pieces in ${mixName(set.biome)}: +${Math.round(RESONANCE_DAMAGE * 100)}% damage and the 4-piece effect</li>`;
      return `
        <section class="set-panel ${st.count ? 'active' : ''}">
          <header><h3>${biomeBadge(set.biome, 20)} ${set.name}</h3><small>${mixName(set.biome)} · ${set.affinity === 'any' ? 'Any weapon' : `${set.affinity === 'ranged' ? 'Ranged' : set.affinity === 'nova' ? 'Arcane' : 'Melee'} weapons`} · levels ${first}–${first + 1}</small><span class="set-count">${st.count}/6</span></header>
          <div class="set-pieces">${pieces}</div>
          <ul class="set-bonuses">${bonuses}</ul>
        </section>`;
    }).join('');
    return `<div class="sets-tab">${panels}</div>`;
  }

  private talentsTab(meta: Meta, pts: number): string {
    const spec = meta.specs[meta.activeSpec];
    const total = totalTalentPoints(meta);
    const specTabs = meta.specs.map((sp, i) => {
      const on = i === meta.activeSpec;
      const split = TREES.map((t) => spentIn(sp, t.id)).join(' / ');
      return `<button class="spec-tab ${on ? 'sel' : ''}" data-spec="${i}" aria-pressed="${on}" title="Blade / Hunt / Arcana points">
          <b>${sp.name}</b><small>${split}</small></button>`;
    }).join('');

    const ROWS = 5;
    const nodeHtml = (n: NodeDef, color: string, family: string) => {
      const r = rankOf(spec, n.id);
      const can = canLearn(spec, n, pts);
      const undo = canUnlearn(spec, n);
      const open = isReachable(spec, n);
      const state = r >= n.max ? 'max' : r > 0 ? 'owned' : open ? 'open' : 'locked';
      const effect = n.desc(Math.max(1, r));
      const scope = n.unlocks ? 'Weapon unlock · this preset only' : n.scope === 'weapon' ? `${family} weapons only` : 'Any weapon';
      const tip = `${n.name} (${r}/${n.max}). ${r ? 'Now' : 'Rank 1'}: ${effect}. ${scope}.${undo ? ' Right click to refund a rank.' : ''}`;
      return `
        <button class="tnode ${state} ${can ? 'can' : ''} ${undo ? 'undo' : ''} sc-${n.scope} ${n.unlocks ? 'unlock' : ''}" data-node="${n.id}"
          style="--c:${color};--x:${n.col};--y:${n.row}" aria-label="${tip}" ${can ? '' : 'aria-disabled="true"'}>
          <span class="tn-ic">${icon(n.unlocks ?? NODE_ICON[n.id] ?? 'star', r > 0 || can ? color : '#6f7680', 22)}<i class="tn-rank">${r}/${n.max}</i></span>
          <span class="tn-name">${n.name}</span>
          <span class="tn-tip" role="presentation"><b>${n.name}</b> <em>${r}/${n.max}</em><br>${effect}<small>${scope}${n.max > 1 ? (r ? ' · current' : ' · at rank 1') : ''}</small></span>
        </button>`;
    };

    const trees = TREES.map((t) => {
      const nodes = NODES.filter((n) => n.tree === t.id);
      // Edges in grid units; the SVG viewBox matches the grid (3 columns × ROWS rows, centres at .5).
      const edges = nodes.flatMap((n) => n.parents.map((pid) => {
        const p = nodes.find((x) => x.id === pid)!;
        const lit = rankOf(spec, pid) > 0 && rankOf(spec, n.id) > 0;
        return `<line x1="${p.col + 0.5}" y1="${p.row + 0.5}" x2="${n.col + 0.5}" y2="${n.row + 0.5}" class="${lit ? 'lit' : rankOf(spec, pid) > 0 ? 'open' : ''}"/>`;
      })).join('');
      return `
        <section class="tree" style="--c:${t.color};--rows:${ROWS}">
          <header class="tree-head">
            <span class="t-art">${icon(t.weapon, undefined, 30)}</span>
            <span><b>${t.name}</b><small>${t.blurb}</small>
              <span class="tree-weapons">${t.weapons.map((id) => `<i title="${WEAPONS[id].name}${id === t.weapon ? ' (starter)' : ''}" class="${id === t.weapon ? 'starter' : ''}">${icon(id, undefined, 16)}</i>`).join('')}</span></span>
            <span class="tree-pts">${spentIn(spec, t.id)}</span>
          </header>
          <div class="tree-grid">
            <svg class="tree-edges" viewBox="0 0 3 ${ROWS}" preserveAspectRatio="none" aria-hidden="true">${edges}</svg>
            ${nodes.map((n) => nodeHtml(n, t.color, t.family)).join('')}
          </div>
        </section>`;
    }).join('');

    return `
      <section class="talents-tab">
        <div class="section-row">
          <h2 class="section">Talents</h2>
          <div class="spec-tabs" role="group" aria-label="Talent presets">${specTabs}</div>
          <span class="points ${pts > 0 ? 'has' : ''}">${pts} / ${total} point${total === 1 ? '' : 's'} free</span>
          <button class="reset" id="reset-talents" title="Refund every point in this preset">↺ Reset</button>
        </div>
        <div class="trees">${trees}</div>
        ${this.unlocksPanel(meta)}
        <p class="tip">Each preset spends the same pool (one point per account level). The run uses the active preset. Weapon talents (square) work with every weapon of their tree's family, starters and looted ones alike; round ones work with any weapon. <kbd>click</kbd> learn <kbd>right click</kbd> refund</p>
      </section>`;
  }

  /** Every non-starter weapon: open or not, and how it opens (tree node or challenge with progress). */
  private unlocksPanel(meta: Meta): string {
    const open = unlockedWeapons(meta);
    const rows = (Object.keys(WEAPONS) as WeaponId[]).filter((id) => !STARTER_WEAPONS.includes(id)).map((id) => {
      const w = WEAPONS[id], on = open.has(id);
      const ch = CHALLENGES.find((c) => c.weapon === id);
      let how = unlockHint(id), bar = '';
      if (ch) {
        const done = challengeDone(ch, meta.records);
        const v = Math.min(ch.goal, ch.progress(meta.records));
        bar = `<span class="ul-bar"><i style="width:${(v / ch.goal) * 100}%"></i></span><small class="ul-num">${done ? 'Done' : `${v.toLocaleString()} / ${ch.goal.toLocaleString()}`}</small>`;
      } else {
        how += ' (per preset)';
      }
      return `
        <div class="ul-row ${on ? 'open' : ''}" style="--c:${hex(w.color)}">
          <span class="t-art">${icon(id, undefined, 26)}</span>
          <span class="ul-txt"><b>${w.name}</b><small>${on ? 'Unlocked' : '🔒 ' + how}</small></span>
          <span class="ul-prog">${bar}</span>
        </div>`;
    }).join('');
    return `
      <section class="unlocks-panel">
        <div class="section-row"><h2 class="section">Weapon unlocks</h2><span class="points">${open.size} / ${Object.keys(WEAPONS).length}</span></div>
        <div class="unlocks">${rows}</div>
        <p class="tip">Locked weapons still drop: keep them in the backpack until you open them.</p>
      </section>`;
  }

  /** A weapon just opened by a challenge. */
  toastUnlock(w: WeaponId, how: string): void {
    const def = WEAPONS[w];
    this.pushToast('level', { icon: icon(w, undefined, 30), title: `${def.name} unlocked`, sub: 'Challenge complete', lines: `<span>${how}</span>`, color: hex(def.color) }, 5);
  }

  // ─── HUD ───────────────────────────────────────────────────
  updateHud(d: HudData): void {
    // Hold back XP still flying to the bar, so it fills when each orb lands.
    const xp = Math.max(0, d.xp - this.xpInFlight);
    const xpFrac = Math.min(1, xp / d.xpNeed);
    // Level-up: snap the bar back to empty instead of animating it backwards across the whole width.
    if (d.level !== this.lastLevel) {
      this.xpFill.style.transition = 'none';
      this.xpFill.style.width = `${xpFrac * 100}%`;
      void this.xpFill.offsetWidth; // commit the jump before transitions come back
      this.xpFill.style.transition = '';
    } else if (xp > this.lastXp + 1e-6) {
      this.xpFill.classList.remove('gain');
      void this.xpFill.offsetWidth; // restart the pulse
      this.xpFill.classList.add('gain');
    }
    this.lastXp = xp;
    this.lastLevel = d.level;
    this.xpFill.style.width = `${xpFrac * 100}%`;
    this.xpText.textContent = `${Math.floor(xp)} / ${Math.ceil(d.xpNeed)} XP`;
    const p = d.player;
    this.hpLvl.textContent = String(d.level);
    const hpFrac = Math.min(1, Math.max(0, p.hp / p.stats.maxHp));
    // Bar width follows the viewport (52vw), so re-pick the scale on resize too.
    const barPx = this.hpBar.clientWidth;
    if (p.stats.maxHp !== this.lastMaxHp || barPx !== this.lastHpBarPx) {
      this.lastMaxHp = p.stats.maxHp;
      this.lastHpBarPx = barPx;
      applyHpTicks(this.hpTicks, this.hpTicks100, p.stats.maxHp, hpTickScale(p.stats.maxHp, barPx));
    }
    // Damage: green drains smoothly; white marks the lost chunk then drains after a short delay.
    if (hpFrac < this.hpTarget - 1e-4) {
      this.hpTrailFrac = Math.max(this.hpTrailFrac, this.hpDisplay);
      this.hpLossHold = 0.35;
    } else if (hpFrac > this.hpTarget + 1e-4) {
      // Healing: catch up immediately; don't leave a ghost above real HP.
      this.hpDisplay = hpFrac;
      this.hpTrailFrac = Math.min(this.hpTrailFrac, hpFrac);
      this.hpLossHold = 0;
    }
    this.hpTarget = hpFrac;
    this.hpText.textContent = `${Math.max(0, Math.ceil(p.hp))} / ${Math.round(p.stats.maxHp)}`;
    this.dashFill.style.width = `${Math.min(1, d.dash) * 100}%`;
    this.dash.classList.toggle('ready', d.dash >= 1);
    this.momFill.style.width = `${Math.min(1, d.momentum) * 100}%`;
    this.mom.classList.toggle('full', d.momentum >= 0.95);
    const curse = d.curses ? ` · curse ×${d.curses}` : '';
    const momLabel = `${Math.round(d.momentum * 100)}%${curse}`;
    if (this.momText.textContent !== momLabel) this.momText.textContent = momLabel;
    // Spell CD circle above HP: shows spell icon + cooldown sweep.
    const readyFrac = d.spell ? Math.max(0, Math.min(1, d.spell.ready)) : 0;
    const spellIconKey = d.spell?.weapon ?? '';
    if (spellIconKey !== this.lastSpellIcon) {
      this.lastSpellIcon = spellIconKey;
      this.hpSpellIcon.innerHTML = spellIconKey
        ? icon(spellIconKey as WeaponId, undefined, 22)
        : icon('star', '#9a96a3', 20);
    }
    this.hpSpell.style.setProperty('--p', `${readyFrac * 360}deg`);
    this.hpSpell.classList.toggle('ready', !!d.spell && readyFrac >= 1);
    this.hpSpell.classList.toggle('empty', !d.spell);
    this.hpSpell.title = d.spell ? `${d.spell.name} (RMB / Q)` : 'No spell yet';
    this.spell.classList.toggle('hidden', !d.spell);
    if (d.spell) {
      this.spellFill.style.width = `${d.spell.ready * 100}%`;
      this.spell.classList.toggle('ready', d.spell.ready >= 1);
      if (this.spellName.textContent !== d.spell.name) this.spellName.textContent = d.spell.name;
    }

    // Cast/channel bar (used for Bladestorm etc.). 30% from bottom per request.
    const casting = d.cast && d.cast.total > 0 && d.cast.left > 0;
    this.castEl.classList.toggle('hidden', !casting);
    if (casting && d.cast) {
      const frac = 1 - Math.min(1, Math.max(0, d.cast.left / d.cast.total));
      this.castFill.style.width = `${frac * 100}%`;
      if (this.castName.textContent !== d.cast.name) this.castName.textContent = d.cast.name;
      this.castTime.textContent = `${d.cast.left.toFixed(1)}s`;
    }

    const pk = `${d.where}|${d.stage}|${d.phase}`;
    if (pk !== this.progressKey) {
      this.progressKey = pk;
      this.mapText.textContent = d.where;
      this.stagePips.innerHTML = Array.from({ length: d.stages }, (_, i) => {
        const cls = i < d.stage || (i === d.stage && d.phase === 'portal') ? 'done' : i === d.stage ? 'now' : '';
        return `<i class="${cls} ${i === d.stages - 1 ? 'final' : ''}"></i>`;
      }).join('');
      this.foesIcon.innerHTML =
        d.phase === 'portal' ? icon('portal', '#a8ecff', 34)
          : d.phase === 'boss' || d.phase === 'mopping' ? icon('skull', '#ff5a4a', 34)
          : icon('hourglass', '#d8d2c8', 34);
    }
    const t = Math.ceil(d.timeLeft);
    this.foesText.textContent = d.phase === 'clearing' ? `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
      : d.phase === 'mopping' ? 'Clear!'
      : '';
    // Hold back coins/diamonds that are still flying, so the counter ticks up when each one lands.
    const dia = Math.max(0, d.diamonds - this.diaInFlight);
    this.diaText.textContent = String(dia);
    if (dia > this.lastDia && this.lastDia >= 0) {
      this.diaEl.classList.remove('gem-pop');
      void this.diaEl.offsetWidth;
      this.diaEl.classList.add('gem-pop');
    }
    this.lastDia = dia;
    // Metal never flies in (it only comes from disenchanting in the bag), so it shows as-is.
    this.metalText.textContent = String(d.metal);
    if (d.metal > this.lastMetal && this.lastMetal >= 0) {
      this.metalEl.classList.remove('gem-pop');
      void this.metalEl.offsetWidth;
      this.metalEl.classList.add('gem-pop');
    }
    this.lastMetal = d.metal;
    const gems = Math.max(0, d.coins - this.gemsInFlight);
    // Affordability follows the shown count, so the ✓ flips when the last coin lands, not while it's still flying.
    const canOpen = gems >= d.chestCost;
    this.gemsText.textContent = String(gems);
    this.chestPriceText.textContent = String(d.chestCost);
    if (this.chestPrice.classList.contains('ok') !== canOpen) {
      this.chestPrice.classList.toggle('ok', canOpen);
      this.chestPrice.classList.toggle('no', !canOpen);
      this.chestMark.textContent = canOpen ? '✓' : '✗';
    }
    this.chestPrice.title = canOpen ? `You can open a chest (${d.chestCost} coins)` : `${d.chestCost - gems} more coins to open a chest`;
    if (gems > this.lastGems && this.lastGems >= 0) {
      this.gemsEl.classList.remove('gem-pop');
      void this.gemsEl.offsetWidth; // restart animation
      this.gemsEl.classList.add('gem-pop');
    }
    this.lastGems = gems;

    const rows = sheetStats(d.player);
    const sk = rows.map((r) => r.value).join('|');
    if (sk !== this.statsKey) {
      this.statsKey = sk;
      this.sheetStatsEl.innerHTML = rows
        .map((r) => `<div class="s-row">${icon(r.icon[0], r.icon[1], 20)}<span>${r.label}</span><b>${r.value}</b></div>`)
        .join('');
    }

    const picks = (id: WeaponId) => Object.values(d.player.spellPicks.get(id) ?? {}).map((sid) => SPELL_BY_ID[sid].name);
    const key = [...d.cards].map(([k, v]) => k + v).join() + d.weapons.map((w) => w.id + w.level + picks(w.id).join()).join() + d.auras.join() + '|' + d.resonance.join();
    if (key !== this.itemsKey) {
      this.itemsKey = key;
      this.sheetWeapons.innerHTML = d.weapons
        .map((w, i) => {
          const def = WEAPONS[w.id];
          const max = w.level >= WEAPON_MAX_LEVEL;
          const perks = ([3, 5] as const).filter((m) => w.level >= m).map((m) => WEAPON_MILESTONES[def.kind][m]).join(', ');
          return `<div class="s-row wpn ${max ? 'max' : ''}" style="--c:${hex(def.color)}" title="${def.name}${perks ? ` · ${perks}` : ''}${picks(w.id).length ? ` · ${picks(w.id).join(', ')}` : ''}">${icon(w.id, undefined, 22)}<span>${def.name} <em>${i === 0 ? 'aimed' : 'auto'}</em></span><span class="pips" style="--c:${hex(def.color)};flex:none">${Array.from({ length: WEAPON_MAX_LEVEL }, (_, j) => `<i class="${j < w.level ? 'on' : ''}"></i>`).join('')}</span></div>`;
        })
        .join('');
      const auras = d.auras.map((a) => `<div class="s-row aura" title="${AURA_INFO[a].desc}">${icon(AURA_MOTIF[a], hex(AURA_COLOR[a]), 20)}<span>${AURA_INFO[a].name}</span><b>Aura</b></div>`);
      const cards = [...d.cards]
        .filter(([id]) => !id.startsWith(WEAPON_UP_PREFIX))
        .map(([id, n]) => {
          const look = cardLook(id);
          const def = CARDS.find((c) => c.id === id);
          const max = def !== undefined && n >= def.maxStacks;
          return `<div class="s-row ${max ? 'max' : ''}" title="${def?.desc ?? ''}">${look.icon(20)}<span>${look.name}</span><b>${max ? 'MAX' : `${n}/${def?.maxStacks ?? n}`}</b></div>`;
        });
      const res = d.resonance.map((id) => `<div class="s-row aura" title="+${Math.round(RESONANCE_DAMAGE * 100)}% damage; 4-piece effect active: ${SETS[id].effect}">${biomeBadge(SETS[id].biome, 20)}<span>${SETS[id].name}</span><b>Resonance</b></div>`);
      const buffs = [...res, ...auras, ...cards];
      this.sheetBuffs.innerHTML = buffs.length ? buffs.join('') : '<div class="s-empty">None yet</div>';
    }
  }

  /**
   * Flies a pickup from a screen point (px) to its HUD spot: coins / diamonds to their visible counter, XP orbs to
   * the end of the XP bar's fill. The HUD only shows the value once it lands (see gemsInFlight / xpInFlight).
   */
  flyPickup(kind: 'coin' | 'diamond' | 'xp', x: number, y: number, value: number): void {
    // XP drops on every kill; past this many on screen, extra orbs count straight away without flying.
    if (this.flyLayer.childElementCount >= UI.MAX_FLYING) return;
    const target = (): [number, number] | null => {
      if (kind !== 'xp') {
        const r = (kind === 'coin' ? [this.gemsEl] : [this.diaEl])
          .map((e) => e.querySelector('span')!.getBoundingClientRect())
          .find((rr) => rr.width > 0);
        return r ? [r.left + r.width / 2, r.top + r.height / 2] : null;
      }
      const fill = this.xpFill.getBoundingClientRect();
      return fill.height > 0 ? [fill.right, fill.top + fill.height / 2] : null;
    };
    const t0 = target();
    if (!t0) return;
    const [tx, ty] = t0;
    const node = document.createElement('div');
    node.className = `pickup-fly ${kind}`;
    if (kind === 'coin') node.innerHTML = icon('coin', '#ffc84a', 28);
    else if (kind === 'diamond') node.innerHTML = icon('diamond', '#7fe9ff', 28);
    this.flyLayer.appendChild(node);
    if (kind === 'coin') this.gemsInFlight += value; else if (kind === 'diamond') this.diaInFlight += value; else this.xpInFlight += value;
    // Pop up and grow above the player, hold there (gently bobbing) so it reads, then glide in to the HUD.
    // Sizes below are tuned for a ~900px-tall window; a landscape phone is under half that, and the fixed-px
    // pop (28px icon × 2.4) covered the hero. k shrinks size and travel together; the HUD on phones is zoomed
    // to 0.62 too, so the glide still lands at roughly icon size.
    const k = Math.min(1, Math.max(0.45, innerHeight / 900));
    const riseX = x + (Math.random() - 0.5) * 70 * k;
    const riseY = y - (70 + Math.random() * 30) * k;
    // XP orbs are tiny sparks: they only swell a little during the hold; diamonds get the big showy pop.
    const big = (kind === 'xp' ? 0.5 : 1) * k;
    const at = (px: number, py: number, sc: number, rot: number): Keyframe =>
      ({ transform: `translate(${px}px, ${py}px) translate(-50%, -50%) scale(${sc}) rotate(${rot}deg)` });
    const anim = node.animate([
      // Pop: ease-out with a little overshoot (~0.35s).
      { ...at(x, y, 0.3 * k, 0), opacity: 0, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.25)' },
      // Hold (~1.1s): stays big, bobs up and back down.
      { ...at(riseX, riseY, 2.4 * big, -10), opacity: 1, offset: 0.15, easing: 'ease-in-out' },
      { ...at(riseX, riseY - 10 * k, 2.25 * big, 6), opacity: 1, offset: 0.38, easing: 'ease-in-out' },
      { ...at(riseX, riseY, 2.3 * big, -4), opacity: 1, offset: 0.62, easing: 'cubic-bezier(0.55, 0, 0.25, 1)' },
      // Glide (~0.9s): ease in-out to the HUD, shrinking to icon size.
      { ...at(tx, ty, Math.max(k, 0.62), 0), opacity: 1 },
    ], { duration: 2300 + Math.random() * 200, delay: Math.random() * 150, fill: 'backwards' });
    // Re-aim when the glide starts: the HUD may have moved and the XP fill grown during the hold. The orb is
    // still at the hold point, so only the glide's end changes and nothing jumps.
    const { delay = 0, duration = 0 } = anim.effect!.getTiming() as { delay: number; duration: number };
    const retarget = setTimeout(() => {
      const t1 = target();
      if (!t1 || anim.playState !== 'running') return;
      const frames = (anim.effect as KeyframeEffect).getKeyframes();
      frames[frames.length - 1] = { ...frames[frames.length - 1], ...at(t1[0], t1[1], Math.max(k, 0.62), 0) };
      (anim.effect as KeyframeEffect).setKeyframes(frames);
    }, delay + duration * 0.6);
    const land = (): void => {
      clearTimeout(retarget);
      node.remove();
      if (kind === 'coin') this.gemsInFlight = Math.max(0, this.gemsInFlight - value);
      else if (kind === 'diamond') this.diaInFlight = Math.max(0, this.diaInFlight - value);
      else this.xpInFlight = Math.max(0, this.xpInFlight - value);
    };
    anim.onfinish = land;
    anim.oncancel = land;
  }

  private static readonly MAX_FLYING = 40;

  /** Drops any pickups still in flight (new run / leaving the HUD), so the HUD values are exact again. */
  private clearFlights(): void {
    for (const n of this.flyLayer.querySelectorAll('.pickup-fly')) n.getAnimations().forEach((a) => a.cancel());
    this.gemsInFlight = 0;
    this.diaInFlight = 0;
    this.xpInFlight = 0;
  }

  setBoss(name: string | null, frac: number): void {
    this.bossEl.classList.toggle('hidden', name === null);
    if (name) {
      this.bossName.textContent = name;
      this.bossFill.style.width = `${frac * 100}%`;
    }
  }

  showBanner(title: string, sub: string, dur = 2.6): void {
    el('banner-title').textContent = title;
    el('banner-sub').textContent = sub;
    this.banner.classList.remove('hidden', 'show');
    void this.banner.offsetWidth; // restart CSS animation
    this.banner.classList.add('show');
    this.bannerT = dur;
  }

  // ─── Toasts ────────────────────────────────────────────────
  private static readonly MAX_TOASTS = 3;
  private static readonly TOAST_TIME = 3.4;

  /** Gear walked over: name in its rarity colour, kind, where it went and its stat lines. */
  toastItem(it: Item, equipped: boolean): void {
    const lines = itemLines(it).slice(0, 4).map((l) => `<span>${l}</span>`);
    if (it.power) lines.push(`<span class="pow">${POWERS[it.power].name}</span>`);
    this.pushToast('item', {
      color: LOOT_COLOR[it.rarity],
      icon: itemIcon(it, 32),
      title: it.name,
      sub: `${itemKind(it)} · ${equipped ? 'equipped' : 'to bag'}`,
      lines: lines.join(''),
    }, it.rarity === 'common' ? 2.6 : UI.TOAST_TIME);
  }

  /**
   * Health orb taken. Orbs come in bursts, so a heal toast that is still up absorbs the next one
   * (running total, timer refreshed) instead of stacking a column of "+8 health".
   */
  toastHeal(amount: number, hp: number, maxHp: number): void {
    const live = this.toastList.find((x) => x.key === 'heal' && !x.node.classList.contains('out'));
    if (amount < 0.5 && !live) return; // orb taken at full health: nothing to report
    const total = Math.round((live?.amount ?? 0) + amount);
    const title = `+${total} health`;
    const sub = `${Math.ceil(hp)} / ${Math.round(maxHp)} HP`;
    if (live) {
      live.amount += amount;
      live.t = 2.2;
      const tt = live.node.querySelector<HTMLElement>('.t-title')!;
      tt.textContent = title;
      tt.dataset.text = title;
      live.node.querySelector('.t-sub')!.textContent = sub;
      live.node.classList.remove('bump');
      void live.node.offsetWidth;
      live.node.classList.add('bump');
      return;
    }
    this.pushToast('heal', { icon: icon('heart', '#5cff8a', 28), title, sub }, 2.2, 'heal', amount);
  }

  toastLevel(level: number, hpGain: number): void {
    this.pushToast('level', {
      icon: icon('star', '#ffd23f', 30),
      title: `Level ${level}`,
      sub: 'Level up',
      lines: hpGain > 0 ? `<span>+${Math.round(hpGain)} max HP, filled</span>` : '',
    });
  }

  private pushToast(kind: 'item' | 'heal' | 'level', c: { icon: string; title: string; sub: string; lines?: string; color?: string }, dur = UI.TOAST_TIME, key?: string, amount = 0): void {
    const node = document.createElement('div');
    node.className = `toast ${kind}`;
    if (c.color) node.style.setProperty('--c', c.color);
    node.innerHTML = `<span class="t-ic">${c.icon}</span><b class="t-title"></b><span class="t-sub"></span>${c.lines ? `<span class="t-lines">${c.lines}</span>` : ''}`;
    // textContent (not innerHTML) for names: item names are generated, but keep them out of the markup parser anyway.
    const tt = node.querySelector<HTMLElement>('.t-title')!;
    tt.textContent = c.title;
    tt.dataset.text = c.title;
    node.querySelector('.t-sub')!.textContent = c.sub;
    this.toastsEl.appendChild(node);
    this.toastList.push({ node, t: dur, key, amount });
    // Too many at once: retire the oldest early rather than letting the column run down the screen.
    const live = this.toastList.filter((x) => !x.node.classList.contains('out'));
    for (const x of live.slice(0, Math.max(0, live.length - UI.MAX_TOASTS))) this.retireToast(x);
  }

  private retireToast(x: { node: HTMLElement; t: number }): void {
    if (x.node.classList.contains('out')) return;
    x.node.style.setProperty('--h', `${x.node.offsetHeight}px`); // lets the exit collapse its own height
    x.node.classList.add('out');
    x.t = 0.35;
  }

  private tickToasts(dt: number): void {
    if (!this.toastList.length) return;
    // Hold while a full screen covers the HUD, so nothing expires unseen behind the inventory or cards.
    const covered = !this.invEl.classList.contains('hidden') || !this.pauseEl.classList.contains('hidden') || !this.cards.classList.contains('hidden');
    if (covered) return;
    for (const x of [...this.toastList]) {
      x.t -= dt;
      if (x.t > 0) continue;
      if (!x.node.classList.contains('out')) this.retireToast(x);
      else { x.node.remove(); this.toastList.splice(this.toastList.indexOf(x), 1); }
    }
  }

  clearToasts(): void {
    for (const x of this.toastList) x.node.remove();
    this.toastList = [];
  }

  // ─── Edge pointers (off-screen targets) ────────────────────
  updatePointers(list: readonly EdgePointer[]): void {
    while (this.ptrPool.length < list.length) {
      const root = document.createElement('div');
      root.className = 'edge-arrow';
      const arr = document.createElement('div');
      arr.className = 'arr';
      const dist = document.createElement('div');
      dist.className = 'dist';
      root.append(arr, dist);
      this.pointers.appendChild(root);
      this.ptrPool.push({ root, arr, dist, kind: '', ready: false });
    }
    for (let i = 0; i < this.ptrPool.length; i++) {
      const slot = this.ptrPool[i];
      const d = list[i];
      if (!d) { slot.root.style.display = 'none'; continue; }
      slot.root.style.display = '';
      // The list arrives in paint order; pin it, since pooled slots don't move in the DOM.
      slot.root.style.zIndex = String(i + 1);

      let color: string;
      let iconName: IconName;
      if (d.kind === 'heal') {
        color = '#4ab86a'; // same green family as HP bar
        iconName = 'plus';
      } else if (d.kind === 'boss') {
        // Red for real boss, white for elite-marker usage (future-proof; currently bosses are red).
        color = d.bossTier === 'elite' ? '#f2f2f2' : '#ff5a4a';
        iconName = 'skull';
      } else if (d.kind === 'shrine') {
        color = '#c792ff'; // matches the radar's shrine blip
        iconName = 'star';
      } else if (d.kind === 'portal') {
        color = '#7fe9ff'; // matches the radar's portal blip
        iconName = 'portal';
      } else {
        color = d.ready ? '#ffd23f' : '#ffc84a';
        iconName = 'chest';
      }

      const ready = d.ready === true;
      slot.root.style.setProperty('--c', color);
      slot.root.style.transform = `translate(${d.x.toFixed(1)}px,${d.y.toFixed(1)}px)`;
      slot.arr.style.transform = '';
      slot.dist.textContent = `${d.dist}`;
      // Re-render icon when type or visual state changes.
      const keyKind = `${d.kind}:${d.bossTier ?? ''}:${ready ? 1 : 0}` as EdgePointer['kind'];
      if (slot.kind !== keyKind) {
        slot.arr.innerHTML = icon(iconName, color, 34);
        slot.kind = keyKind;
        slot.ready = ready;
      }
      const cls = `edge-arrow ${d.kind}`;
      if (slot.root.className !== cls) slot.root.className = cls;
    }
  }

  clearPointers(): void {
    for (const p of this.ptrPool) p.root.style.display = 'none';
  }

  /** Fade to black, run `mid` while covered, then fade back in. */
  async transition(mid: () => void): Promise<void> {
    const el = this.fadeEl;
    el.classList.remove('hidden', 'out');
    el.classList.add('in');
    await this.waitAnim(el);
    mid();
    // let a frame render the new state under the cover
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
    el.classList.remove('in');
    el.classList.add('out');
    await this.waitAnim(el);
    el.classList.add('hidden');
    el.classList.remove('out');
  }

  private waitAnim(el: HTMLElement): Promise<void> {
    return new Promise((resolve) => {
      const done = () => { el.removeEventListener('animationend', done); resolve(); };
      el.addEventListener('animationend', done, { once: true });
      setTimeout(done, 800); // safety fallback
    });
  }

  // ─── Level-up cards ────────────────────────────────────────
  showCards(offer: CardDef[], p: Player, onPick: (i: number) => void, onReroll: () => void, weaponPick = false, title?: string, canReroll = true, price: RerollPrice = { free: p.rerolls, cost: 0, coins: 0 }): void {
    this.banner.classList.add('hidden'); // don't let a stage banner bleed through the cards
    this.bannerT = 0;
    // Fade the veil in only when the screen opens, not on reroll or the follow-up spell pick.
    this.cards.classList.toggle('enter', this.cards.classList.contains('hidden'));
    this.cards.classList.remove('hidden');
    if (!title) this.levelShown = true; // survives the follow-up spell pick, so the HUD still pops after it
    this.cards.innerHTML = `
      <div class="cards-wrap">
        ${title === 'Chest'
          ? `<p class="lvl-up chest">${icon('chest', '#ffb35c', 44)}</p>
        <h2 class="pick-title chest">Chest</h2>
        <p class="pick-sub">${pickTitle(offer)}</p>`
          : title
            ? `<p class="lvl-up"><b>${title}</b></p>
        <h2 class="pick-title">${pickTitle(offer)}</h2>`
            : `<p class="lvl-up">Level <b>${p.level}</b></p>
        <h2 class="pick-title">Level up</h2>
        <p class="pick-sub">${pickTitle(offer)}</p>`}
        ${weaponPick ? `<p class="weapon-pick">New weapon · auto-fires at the nearest foe (${p.autoWeapons.length + 1} of 2)</p>` : ''}
        <div class="card-row">
          ${offer
            .map((c, i) => {
              const look = cardLook(c.id);
              const st = p.cardStacks.get(c.id) ?? 0;
              const art = auraArt(c.id, st, c.maxStacks);
              return `
            <button class="card ${c.rarity}${art ? ' aura' : ''}" data-pick="${i}" style="--c:${look.tint};--r:${RARITY_COLOR[c.rarity]};--i:${i}${art ? `;--a:${art.color}` : ''}">
              ${art?.fx ?? ''}
              <kbd>${i + 1}</kbd>
              <span class="rarity">${c.rarity}</span>
              <span class="art">${look.icon(124)}</span>
              <b>${c.name}</b>
              <p>${formatCardDesc(c.desc, stackCount(p, c), !!c.compound)}</p>
              ${art?.tag ?? ''}
              ${c.maxStacks > 1 ? pips(st, c.maxStacks) : '<span class="pips unique">once</span>'}
            </button>`;
            })
            .join('')}
        </div>
        ${rerollButton(canReroll, price, offer.length)}
      </div>`;
    this.cards.onclick = (ev) => {
      const t = ev.target as HTMLElement;
      const b = t.closest<HTMLElement>('[data-pick]');
      if (b) onPick(Number(b.dataset.pick));
      else if (t.closest('#reroll')) onReroll();
    };
  }

  hideCards(): void {
    this.cards.classList.add('hidden');
    if (this.levelShown) this.popLevel();
    this.levelShown = false;
  }

  /** Replays the HUD level pop (restarting the CSS animation). */
  popLevel(): void {
    this.hpLvl.classList.remove('pop');
    void this.hpLvl.offsetWidth;
    this.hpLvl.classList.add('pop');
  }

  // ─── Pause / game over ─────────────────────────────────────
  showPause(onResume: () => void, onAbandon: () => void): void {
    this.pauseEl.classList.remove('hidden');
    this.pauseEl.innerHTML = `
      <div class="center-stack">
        <h2>Paused</h2>
        <div class="glow-rule"></div>
        <dl class="controls" aria-label="Controls">${CONTROLS.map(([k, what]) => `<dt>${k}</dt><dd>${what}</dd>`).join('')}</dl>
        <button class="descend" id="resume">Resume</button>
        <button class="ghost" id="abandon">Abandon run</button>
      </div>`;
    this.pauseEl.onclick = (ev) => {
      const t = ev.target as HTMLElement;
      if (t.closest('#resume')) onResume();
      else if (t.closest('#abandon')) onAbandon();
    };
    el('resume').focus();
  }

  hidePause(): void {
    this.pauseEl.classList.add('hidden');
  }

  // ─── Inventory ─────────────────────────────────────────────
  /** Bag counter on the HUD; cheap to call every frame. */
  setBag(n: number): void {
    if (n === this.bagShown) return;
    this.bagShown = n;
    this.bagText.textContent = `${n}/${BAG_SIZE}`;
    this.bagEl.classList.toggle('full', n >= BAG_SIZE);
  }

  /** A pickup went into the bag: bump the counter so the player notices. */
  flashBag(n: number): void {
    this.setBag(n);
    this.bagEl.classList.remove('flash');
    void this.bagEl.offsetWidth; // restart the animation
    this.bagEl.classList.add('flash');
  }

  /** One item cell. `attrs` carries data-bag / data-slot, which the inventory handlers key on. */
  private invCell(it: Item | null, attrs: string, empty: string, locked: (it: Item) => string | null, ic = 30): string {
    return it
      ? `<button class="inv-cell ${it.rarity} ${attrs.startsWith('data-bag') && locked(it) ? 'locked' : ''}" ${attrs} data-aff="${itemAffinity(it)}" style="--r:${LOOT_COLOR[it.rarity]}">
          ${affinityMark(it)}<span class="inv-ic">${itemIcon(it, ic)}</span>${affinityBadge(it, 18)}
          <span class="inv-txt"><b>${it.name}</b><small><em>${rarityName(it)}</em></small><small>${it.slot === 'weapon' && it.weapon ? WEAPONS[it.weapon].name : SLOT_NAME[it.slot]} · ilvl ${it.ilvl}</small>${itemStatList(it)}</span>
        </button>`
      : `<div class="inv-cell empty" ${attrs}><small>${empty}</small></div>`;
  }

  /**
   * Backpack grouped by slot, highest item level first inside a group (then rarity). Cells keep the
   * item's real bag index, so equip / salvage still address p.bag directly.
   */
  private bagHtml(p: Player, locked: (it: Item) => string | null): string {
    const RANK: Record<string, number> = { legendary: 0, rare: 1, magic: 2, common: 3 };
    const groups = SLOTS.map((s) => ({
      s,
      idx: p.bag.map((_, i) => i).filter((i) => p.bag[i].slot === s).sort((a, b) => {
        const x = p.bag[a], y = p.bag[b];
        return y.ilvl - x.ilvl || RANK[x.rarity] - RANK[y.rarity] || (x.weapon ?? '').localeCompare(y.weapon ?? '');
      }),
    })).filter((g) => g.idx.length);
    return groups.length
      ? groups.map((g) => `<h4 class="inv-group" data-group="${g.s}">${icon(g.s === 'weapon' ? 'sword' : SLOT_GLYPH[g.s], '#8b93a7', 18)}<b>${g.s === 'weapon' ? 'Weapons' : SLOT_NAME[g.s]}</b><span>${g.idx.length}</span></h4>
          <div class="inv-bag" data-group="${g.s}">${g.idx.map((i) => this.invCell(p.bag[i], `data-bag="${i}"`, '', locked, 42)).join('')}</div>`).join('')
      : '<p class="tip">Empty. Loot lands here.</p>';
  }

  /** The in-run inventory (I): worn gear, backpack, stats. In camp the same bag lives on the Hero tab. */
  showInventory(
    p: Player,
    on: InventoryActions,
    /** This run's coins and the account currencies. */
    wallet: { coins: number; diamonds: number; metal: number },
    /** Why a bag item can't be worn right now (null = it can). */
    locked: (it: Item) => string | null = () => null,
    /** A typical foe hit at this depth, to show what armor actually takes off. */
    refHit = 10,
  ): void {
    this.setBag(p.bag.length);
    const doll = SLOTS.map((s) => this.invCell(p.gear[s], `data-slot="${s}"`, SLOT_NAME[s], locked)).join('');
    const st = p.stats;
    const pct = (v: number) => `${Math.round(v * 100)}%`;
    const rows: [string, string][] = [
      ['Weapon power', pct(p.weaponPower)],
      ['Damage', pct(st.damageMult * p.mods.damageMult * (1 + p.styleBonus(p.weapon)))],
      ['Attack speed', `+${pct(p.mods.attackSpeed)}`],
      ['Crit', `${pct(st.critChance)} · ×${st.critMult.toFixed(1)}`],
      ['Max HP', String(Math.round(st.maxHp))],
      ['Armor', `${Math.round(st.armor)} (−${pct(1 - armorTaken(st.armor, refHit))} vs ${Math.round(refHit)} hit)`],
      ['Regen', `${st.regen.toFixed(1)}/s`],
      ['Lifesteal', `${(st.lifesteal * 100).toFixed(1)}%`],
      ['Move speed', st.moveSpeed.toFixed(1)],
    ];
    const powers = SLOTS.map((s) => p.gear[s]?.power).filter((x): x is NonNullable<typeof x> => !!x);
    this.invEl.innerHTML = `
      <div class="inv">
        <header class="inv-head"><h2>Inventory</h2>
          <span class="inv-wallet">
            <span class="coin" data-tip="coins">${icon('coin', '#ffc84a', 18)}${wallet.coins}</span>
            <span class="dia" data-tip="diamonds">${icon('diamond', '#7fe9ff', 18)}${wallet.diamonds}</span>
            <span class="met" data-tip="metal">${icon('metal', '#c9d3e6', 18)}${wallet.metal}</span>
          </span></header>
        <div class="glow-rule"></div>
        <div class="inv-body">
          <section><h3>Worn</h3><div class="inv-doll">${doll}</div></section>
          <section class="inv-pack"><h3>Backpack ${p.bag.length}/${BAG_SIZE}</h3>${this.bagHtml(p, locked)}</section>
          <section class="inv-stats"><h3>Stats</h3>
            ${rows.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('')}
            ${powers.length ? `<h3>Powers</h3>${powers.map((w) => `<p class="inv-power"><b>${POWERS[w].name}</b> ${POWERS[w].desc}</p>`).join('')}` : ''}
          </section>
        </div>
        <p class="keys"><kbd>click</kbd> bag item to wear it <kbd>right click</kbd> disenchant · discard <kbd>click</kbd> worn item to take it off <kbd>I</kbd> close</p>
        <button class="ghost" id="inv-close">Back to the fight</button>
      </div>
      ${INV_POPUPS}`;
    this.invEl.classList.remove('hidden');
    this.bindInventory(this.invEl, p, on, locked, false);
  }

  /**
   * Show only the backpack groups of `this.bagFilter` on the Hero tab, mark the chosen doll slot
   * and fill the header chip (slot name, clear, take off). Pure DOM, so the hero preview stays put.
   */
  private applyBagFilter(host: HTMLElement, p: Player): void {
    const f = this.bagFilter, a = this.bagStyle;
    // Style filter hides single cards; a slot group with nothing left (or the wrong slot) hides whole.
    const visible = new Map<string, number>();
    host.querySelectorAll<HTMLElement>('.hero-bag-list .inv-bag').forEach((g) => {
      let n = 0;
      g.querySelectorAll<HTMLElement>('[data-aff]').forEach((c) => { c.hidden = !!a && c.dataset.aff !== a; if (!c.hidden) n++; });
      visible.set(g.dataset.group!, (!f || g.dataset.group === f) ? n : 0);
    });
    let shown = 0;
    host.querySelectorAll<HTMLElement>('.hero-bag-list [data-group]').forEach((g) => {
      const n = visible.get(g.dataset.group!) ?? 0;
      g.hidden = n === 0;
      if (g.classList.contains('inv-bag')) { if (n) shown++; }
      else { const c = g.querySelector('span'); if (c) c.textContent = String(n); }
    });
    host.querySelectorAll<HTMLButtonElement>('[data-aff-filter]').forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.affFilter || null) === a)));
    host.querySelectorAll<HTMLElement>('.doll-slot[data-slot]').forEach((d) => d.classList.toggle('sel', d.dataset.slot === f));
    const none = host.querySelector<HTMLElement>('.bag-none');
    if (none) {
      none.hidden = !(f || a) || shown > 0;
      const what = [a && affFilterLabel(a).toLowerCase(), f && SLOT_NAME[f].toLowerCase()].filter(Boolean).join(' ');
      none.textContent = `No ${what} items in the backpack.`;
    }
    const chip = host.querySelector<HTMLElement>('#bag-filter');
    if (chip) chip.innerHTML = f
      ? `<button class="ghost-sm" data-filter-clear title="Show everything">${SLOT_NAME[f]} ×</button>${p.gear[f] ? `<button class="ghost-sm" data-takeoff="${f}">Take off</button>` : ''}`
      : '';
  }

  /**
   * Click / right-click / hover behaviour for any element holding item cells (data-bag, data-slot)
   * and the INV_POPUPS tooltip + action menu: the in-run inventory and the camp's Hero tab.
   */
  private bindInventory(host: HTMLElement, p: Player, on: InventoryActions, locked: (it: Item) => string | null, camp: boolean): void {
    if (camp) this.applyBagFilter(host, p);
    const tip = host.querySelector<HTMLElement>('.inv-tip')!;
    const menu = host.querySelector<HTMLElement>('.inv-menu')!;
    const itemAt = (t: HTMLElement): { it: Item; worn: boolean } | null => {
      const b = t.closest<HTMLElement>('[data-bag]'), w = t.closest<HTMLElement>('[data-slot]');
      if (b) return { it: p.bag[Number(b.dataset.bag)], worn: false };
      if (w && p.gear[w.dataset.slot as Slot]) return { it: p.gear[w.dataset.slot as Slot]!, worn: true };
      return null;
    };
    const closeMenu = () => { menu.classList.add('hidden'); menu.innerHTML = ''; };
    host.onclick = (ev) => {
      const t = ev.target as HTMLElement;
      const act = t.closest<HTMLButtonElement>('[data-act]');
      if (act) {
        if (act.disabled) return;
        const [kind, ref] = act.dataset.act!.split(':');
        closeMenu();
        if (!p.bag[Number(ref)]) return;
        if (kind === 'dis') on.disenchant(Number(ref));
        else if (kind === 'del') on.discard(Number(ref));
        return;
      }
      if (!menu.classList.contains('hidden')) { closeMenu(); if (t.closest('.inv-menu')) return; }
      if (t.closest('#inv-close')) return on.close();
      if (t.closest('[data-filter-clear]')) { this.bagFilter = null; return this.applyBagFilter(host, p); }
      const af = t.closest<HTMLButtonElement>('[data-aff-filter]');
      if (af) {
        const v = (af.dataset.affFilter || null) as Affinity | null;
        this.bagStyle = this.bagStyle === v ? null : v; // clicking the active style again shows everything
        return this.applyBagFilter(host, p);
      }
      const off = t.closest<HTMLElement>('[data-takeoff]');
      if (off) return on.unequip(off.dataset.takeoff as Slot);
      const b = t.closest<HTMLElement>('[data-bag]'), w = t.closest<HTMLElement>('[data-slot]');
      // Camp: a worn slot filters the backpack to its own kind (click again for everything).
      if (camp && w) {
        const s = w.dataset.slot as Slot;
        this.bagFilter = this.bagFilter === s ? null : s;
        return this.applyBagFilter(host, p);
      }
      if (b) { if (!locked(p.bag[Number(b.dataset.bag)])) on.equip(Number(b.dataset.bag)); }
      else if (w && p.gear[w.dataset.slot as Slot]) on.unequip(w.dataset.slot as Slot);
    };
    // Right click on a bag item: disenchant or discard. The forge has its own tab in camp.
    host.oncontextmenu = (ev) => {
      const t = ev.target as HTMLElement;
      const b = t.closest<HTMLElement>('[data-bag]');
      if (!b) { closeMenu(); return; }
      ev.preventDefault();
      const it = p.bag[Number(b.dataset.bag)];
      const ref = b.dataset.bag!;
      tip.classList.add('hidden');
      menu.style.setProperty('--r', LOOT_COLOR[it.rarity]);
      menu.innerHTML = `<b>${it.name}</b>
        <button data-act="dis:${ref}">Disenchant <small>+${costHtml(disenchantYield(it))}</small></button>
        <button class="danger" data-act="del:${ref}">Discard <small>gone for good</small></button>`;
      menu.classList.remove('hidden');
      const x = Math.min(ev.clientX + 4, innerWidth - menu.offsetWidth - 8);
      const yy = Math.min(ev.clientY + 4, innerHeight - menu.offsetHeight - 8);
      menu.style.transform = `translate(${x}px, ${yy}px)`;
    };
    host.onmouseleave = () => tip.classList.add('hidden');
    host.onmousemove = (ev) => {
      if (!menu.classList.contains('hidden')) { tip.classList.add('hidden'); return; }
      const hit = itemAt(ev.target as HTMLElement);
      if (!hit) { tip.classList.add('hidden'); return; }
      const { it, worn } = hit;
      const cmp = worn ? [] : compareItems(it, p.gear[it.slot]);
      tip.style.setProperty('--r', LOOT_COLOR[it.rarity]);
      tip.innerHTML = `
        <div class="tip-head"><span class="tip-ic">${itemIcon(it, 40)}</span>
          <span><b class="tip-name">${it.name}</b><span class="tip-kind">${itemKind(it)}</span><small>Item level ${it.ilvl}</small></span></div>
        ${itemLines(it).map((l) => `<div>${l}</div>`).join('')}
        ${it.power ? `<p class="inv-power"><b>${POWERS[it.power].name}</b> ${POWERS[it.power].desc}</p>` : ''}
        ${it.setId !== undefined ? (() => {
          const st = setStatus(it.setId, SLOTS.map((s) => p.gear[s]));
          return `<h4 class="tip-set">${biomeBadge(SETS[it.setId].biome, 14)} ${st.name} · ${st.count}/6 worn</h4>${st.bonuses.map((b) => `<div class="tip-bonus ${b.on ? 'on' : ''}">(${b.need}) ${b.text}</div>`).join('')}<div class="tip-bonus">In ${mixName(SETS[it.setId].biome)}, 2 pieces resonate: +${Math.round(RESONANCE_DAMAGE * 100)}% damage and the 4-piece effect</div>`;
        })() : ''}
        ${worn ? `<small class="tip-act">click to take off${camp && !it.basic ? ' · Forge tab: upgrade, enchant' : ''}</small>` : `
          <h4>vs. worn ${SLOT_NAME[it.slot].toLowerCase()}</h4>
          ${cmp.length ? cmp.map((c) => `<div class="${c.better ? 'up' : 'down'}">${c.label}</div>`).join('') : '<div>no stat change</div>'}
          ${p.gear[it.slot]?.power ? `<div class="down">loses ${POWERS[p.gear[it.slot]!.power!].name}</div>` : ''}
          ${locked(it) ? `<div class="down">${locked(it)}</div>` : ''}
          <small class="tip-act">${locked(it) ? '' : 'click to wear · '}right click: disenchant, discard</small>`}`;
      tip.classList.remove('hidden');
      const x = Math.min(ev.clientX + 18, innerWidth - tip.offsetWidth - 8);
      const y = Math.min(ev.clientY + 12, innerHeight - tip.offsetHeight - 8);
      tip.style.transform = `translate(${x}px, ${y}px)`;
    };
  }

  hideInventory(): void {
    this.invEl.classList.add('hidden');
    this.invEl.innerHTML = '';
  }

  // ─── Exit confirmation (browser back) ────────────────────
  showExit(onCancel: () => void, onExit: () => void): void {
    this.exitEl.classList.remove('hidden');
    this.exitEl.innerHTML = `
      <div class="center-stack">
        <h2>Leave the run?</h2>
        <div class="glow-rule"></div>
        <p class="tip">Your progress in this run will be lost.</p>
        <button class="descend" id="exit-cancel">Keep playing</button>
        <button class="ghost" id="exit-confirm">Exit to menu</button>
      </div>`;
    this.exitEl.onclick = (ev) => {
      const t = ev.target as HTMLElement;
      if (t.closest('#exit-cancel')) onCancel();
      else if (t.closest('#exit-confirm')) onExit();
    };
    el('exit-cancel').focus();
  }

  hideExit(): void {
    this.exitEl.classList.add('hidden');
  }

  /** Fills the end-title panel (endTitle.ts) with the run summary; the VICTORY/DEFEAT word is the heading. */
  showGameOver(host: HTMLElement, d: GameOverData, onRetry: () => void, onMenu: () => void): void {
    host.innerHTML = gameOverHtml(d);
    host.onclick = (ev) => {
      const t = ev.target as HTMLElement;
      if (t.closest('#retry')) onRetry();
      else if (t.closest('#to-menu')) onMenu();
    };
    host.querySelector<HTMLButtonElement>('#retry')?.focus({ preventScroll: true });
  }

  update(dt: number): void {
    if (this.bannerT > 0) {
      this.bannerT -= dt;
      if (this.bannerT <= 0) this.banner.classList.add('hidden');
    }
    this.tickToasts(dt);
    // Drain the green fill smoothly toward real HP (no jump on hit).
    if (this.hpDisplay > this.hpTarget + 1e-4) {
      const step = Math.max(0.25 * dt, (this.hpDisplay - this.hpTarget) * dt * 6);
      this.hpDisplay = Math.max(this.hpTarget, this.hpDisplay - step);
    } else {
      this.hpDisplay = this.hpTarget;
    }
    // White "lost HP" chunk lingers, then drains toward the current fill.
    if (this.hpTrailFrac > this.hpDisplay + 1e-4) {
      if (this.hpLossHold > 0) this.hpLossHold = Math.max(0, this.hpLossHold - dt);
      else {
        const step = Math.max(0.18 * dt, (this.hpTrailFrac - this.hpDisplay) * dt * 4);
        this.hpTrailFrac = Math.max(this.hpDisplay, this.hpTrailFrac - step);
      }
    } else {
      this.hpTrailFrac = this.hpDisplay;
    }
    this.hpFill.style.width = `${this.hpDisplay * 100}%`;
    this.hpTrail.style.width = `${this.hpTrailFrac * 100}%`;
  }
}
