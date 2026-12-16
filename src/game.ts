import * as THREE from 'three';
import { DIFFICULTY_XP_BONUS } from './config';
import { LEVELS, DIFFICULTIES, levelOpen, difficultyOpen, nextDifficulty, baseDepth, crowdCap, type LevelDef, type StageDef } from './levels';
import { PIXEL_SCALE, VIEW_HEIGHT, LEVEL_H, MAP_SIZE, STAGES_PER_LEVEL, PROJ_Y, ENEMIES, WEAPONS } from './config';
import { BIOMES, mixBiomes, type Biome } from './biomes';
import { Hazards } from './hazards';
import { SetEffects } from './setEffects';
import * as Mech from './biomeMechanics';
import { GRAVITY, CLIMB_SPEED, FLIP_MIN_DROP, FLIP_HOP_V } from './config';
import { ENEMY_HP_GROWTH, ENEMY_DMG_GROWTH, BOSS_HP_GROWTH, PROC_GROWTH, LEECH_CAP, depthScale, armorTaken } from './config';
import { ELITE_FIRST, COIN_CHANCE, ELITE_COINS, DIAMOND_CHANCE, ELITE_DIAMONDS, BOSS_DIAMONDS, WEAPON_MAX_LEVEL, chestCost, rerollCost, CHEST_INTERVAL, CHEST_FIRST, CHEST_MAX } from './config';
import { Auras, AURA_FOR_CARD, AURA_INFO, type AuraId } from './auras';
import type { WeaponId, EnemyKind, WeaponDef } from './config';
import { World, STEP_H } from './world';
import { Player, xpToLevel, applyLevelGrowth, BAG_SIZE, type AutoWeapon } from './player';
import { rollItem, rollSetItem, temperCost, temperItem, gearPower, RARITY_COLOR, disenchantYield, upgradeCost, upgradeItem, enchantCost, enchantItem, craftCost, craftWeapon, type Cost, SLOTS, type Item, type LootSource, type Slot } from './loot';
import { SETS } from './sets';
import { loadStash, saveStash, loadoutWeapon, type Stash } from './stash';
import { Enemy } from './enemies';
import { Input } from './input';
import { Fx } from './fx';
import { UI, itemIcon, itemKind, type EdgePointer, type RerollPrice } from './ui';
import { Rng } from './rng';
import { HpBar } from './hpbar';
import { availableCards, availableDuos, rollCardOffer, takeCard, weaponUpgradeCards, type CardDef } from './cards';
import { Momentum, hasDuo, MOMENTUM_DASH, MOMENTUM_FLIP } from './momentum';
import { Shrine, SHRINE_RADIUS, SHRINE_CURSE, SHRINE_FIRST, SHRINES_PER_STAGE, SHRINE_COLOR } from './shrines';
import { Totem, totemHeal, TOTEM_INTERVAL, TOTEM_FIRST, TOTEM_MAX, TOTEM_REACH, TOTEM_COLOR } from './totems';
import { Radar, type RadarBlip } from './radar';
import { GHOST_LAYER } from './enemies';
import { OutlinePass } from './outline';
import { loadMeta, saveMeta, accountLevel, talentPoints, activeSpec, type Meta } from './meta';
import { Falcon } from './falcon';
import { CHALLENGES, FEAT_FLAWLESS_RANGED, challengeDone, unlockedWeapons, unlockHint } from './challenges';
import { treeOf, talentFx, canLearn, canUnlearn, NODE_BY_ID, SPEC_COUNT } from './talents';

const CHEST_GHOST_LAYER = 2;
/** Chests the player can't afford yet: same see-through pass, but grey. */
const LOCKED_CHEST_GHOST_LAYER = 3;
import { CARDS, spellCards, spellCardWeapon, WEAPON_UP_PREFIX } from './cards';
import { Spells, SPELL_BY_ID } from './spells';
import { ClimbHint } from './climbHint';
import { GroundMark } from './groundMark';
import { AimLine } from './aimLine';
import { HoverTip, type WorldTarget, type Tip } from './hoverTip';
import { playEndTitle, cancelEndTitle } from './endTitle';
import { GameMaster, type GmHost, type GmAction } from './gm';

/** 'gm' = game master panel open: the world is paused like 'paused'. */
type State = 'menu' | 'playing' | 'levelup' | 'paused' | 'dead' | 'gm' | 'exit' | 'inventory';

interface Projectile {
  mesh: THREE.Mesh;
  vx: number;
  vz: number;
  dmg: number;
  friendly: boolean;
  pierce: number;
  life: number;
  radius: number;
  hit: Set<Enemy>;
  knock: number;
  color: number;
  /** Blast radius when a friendly projectile hits something; 0 = none. */
  explode: number;
  /** Impact weight 0..1 for screen feedback; 0 for auto-weapons and enemy shots. */
  heft: number;
  /** Glow trail look, or null for a bare projectile. */
  style: TrailStyle | null;
  /** Distance left until the next trail puff. */
  trail: number;
  /** Cruise height. Shots fired from a raised muzzle start above it and settle down to it. */
  flyY: number;
  /** Height change per unit travelled until the shot reaches flyY. */
  settle: number;
  /** Weapon that fired it, so on-hit spell passives know their source. */
  src?: WeaponDef;
  /** Fired by a spell: its hits don't trigger on-hit passives. */
  spell?: boolean;
  /** Called where the shot stops (hit, wall or end of range). */
  onEnd?: (x: number, z: number) => void;
  /** Hostile shots: called when the shot hits the hero. */
  onHitPlayer?: () => void;
}

/** Optional extras for spawnProjectile. */
export interface ProjectileExtra {
  src?: WeaponDef;
  spell?: boolean;
  onEnd?: (x: number, z: number) => void;
  onHitPlayer?: () => void;
  /** Mesh scale, for oversized spell shots. */
  scale?: number;
}

/** Distance over which a shot from a raised muzzle settles to the cruise height (PROJ_Y). */
const MUZZLE_SETTLE = 2.5;

/** Extra hit radius for the hero's shots, so near-misses on the edge of a foe still connect. */
const FRIENDLY_HIT_PAD = 0.1;

/** How a projectile glows and what it leaves behind. Distances are world units. */
export interface TrailStyle {
  /** Distance between trail puffs: lower = denser trail. Spacing by distance, not time, keeps fast and slow shots looking alike. */
  spacing: number;
  size: number;
  life: number;
  opacity: number;
  /** Chance per puff of also throwing a small, faster-drifting ember. */
  ember: number;
  /** Outer coloured halo size (0 = none) and opacity, plus a white core size (0 = none). */
  halo: number;
  haloOpacity: number;
  core: number;
  /** Tumble the mesh in flight. */
  spin: number;
}

const ENEMY_TRAIL: TrailStyle = { spacing: 0.12, size: 0.9, life: 0.5, opacity: 0.25, ember: 0.35, halo: 2.2, haloOpacity: 0.4, core: 0.7, spin: 1 };
export const BOLT_TRAIL: TrailStyle = { spacing: 0.28, size: 0.5, life: 0.16, opacity: 0.3, ember: 0.08, halo: 1.0, haloOpacity: 0.35, core: 0, spin: 0 };
/** Per-weapon trails; any projectile weapon not listed uses BOLT_TRAIL. */
const WEAPON_TRAIL: Partial<Record<string, TrailStyle>> = {
  bow: { spacing: 0.22, size: 0.4, life: 0.3, opacity: 0.3, ember: 0.05, halo: 0.9, haloOpacity: 0.3, core: 0, spin: 0 },
  crossbow: { spacing: 0.25, size: 0.4, life: 0.22, opacity: 0.28, ember: 0.05, halo: 0.8, haloOpacity: 0.3, core: 0, spin: 0 },
  shotgun: { spacing: 0.3, size: 0.4, life: 0.12, opacity: 0.3, ember: 0.12, halo: 0.8, haloOpacity: 0.3, core: 0, spin: 0 },
  fireball: { spacing: 0.1, size: 0.95, life: 0.4, opacity: 0.4, ember: 0.85, halo: 2.2, haloOpacity: 0.55, core: 0.9, spin: 0 },
};

/** Enemy shots fly at this fraction of the speed their shooter asks for: readable, dodgeable. */
const ENEMY_SHOT_SPEED = 0.45;

type PickupKind = 'xp' | 'heal' | 'coin' | 'diamond';

interface Pickup {
  mesh: THREE.Mesh;
  kind: PickupKind;
  value: number;
  t: number;
  magnet: boolean;
}

/** A piece of gear lying on the floor, with its name floating above it. */
interface GroundItem {
  item: Item;
  mesh: THREE.Group;
  label: HTMLDivElement;
  t: number;
  /** Bag was full when the player walked over it; the hint shows once per visit. */
  warned: boolean;
}

/**
 * Gear drop odds. A stage has ~300 mobs, 2-8 elites and 0-2 bosses. The level's set pieces are
 * the main reward (every boss, some elites); random items still drop, but rarer, as forge material
 * and the odd lucky legendary.
 */
const MOB_ITEM_CHANCE = 0.002;
const ELITE_ITEM_CHANCE = 0.2;
const ELITE_SET_CHANCE = 0.2;

interface Chest {
  mesh: THREE.Group;
  lid: THREE.Object3D;
  t: number;
  /** Boss/elite loot: walks open for free. Only ambient chests charge coins. */
  free: boolean;
  /** True while the player stands on it without enough coins (so the hint shows once per visit). */
  warned: boolean;
  label: HTMLDivElement;
  /** Hop clock: only runs while the chest can be opened; reset to 0 when it unlocks. */
  hopT: number;
  /** Can't afford it: sits still and grey. */
  locked: boolean;
  gold: THREE.MeshLambertMaterial;
  trim: THREE.MeshBasicMaterial;
}

export interface DamageOpts {
  noCrit?: boolean;
  noProc?: boolean;
  knock?: number;
  color?: string;
  /** Impact weight 0..1 (heavier = more shake/freeze). Omit for damage-over-time and procs. */
  heft?: number;
  /** Weapon behind the hit; with spell unset, it triggers that weapon's on-hit passives. */
  src?: WeaponDef;
  spell?: boolean;
  /** Always crits (spells like Quickdraw and Pinpoint). */
  crit?: boolean;
  /** Came from a projectile: frontal shields (city grunts) stop these. */
  ranged?: boolean;
}

/** Per-mob XP multiplier for non-boss kills, scaled down because stages spawn ~300 mobs. */
const CROWD_XP_FACTOR = 0.85;
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const ndc = new THREE.Vector2();
/** Stick aim has no cursor distance: spells aimed with a stick land this far ahead. */
const STICK_REACH = 6;

export class Game implements GmHost {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  private readonly camOffset = new THREE.Vector3(20, 24, 20);
  private readonly camRight = new THREE.Vector3();
  private readonly camUp = new THREE.Vector3();
  private readonly sun = new THREE.DirectionalLight(0xffffff, 2.2);
  private readonly hemi = new THREE.HemisphereLight(0xc8d8ff, 0x2a2018, 1.3);
  private readonly raycaster = new THREE.Raycaster();
  private readonly hoverTip = new HoverTip();
  private readonly aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private renderH = 1;
  /** World units visible vertically right now: VIEW_HEIGHT on desktop, less on short (phone) screens. */
  private viewH = VIEW_HEIGHT;
  /** Same query as the phone HUD block in style.css; keep the two in sync. */
  private readonly phoneHud = matchMedia('(pointer: coarse) and (max-height: 540px)');
  private readonly playerBar = new HpBar(2.2, [0xa6f07a, 0x2f8f2a], this.camera.quaternion);
  private readonly spellPip = (() => {
    const pip = document.createElement('span');
    pip.className = 'spell-pip empty';
    this.playerBar.attachSide(pip);
    return pip;
  })();
  private readonly levelPip = (() => {
    const pip = document.createElement('span');
    pip.className = 'lvl-pip';
    pip.style.setProperty('--p', '0deg');
    const num = document.createElement('span');
    num.className = 'lvl-pip-num';
    num.textContent = '1';
    pip.appendChild(num);
    this.playerBar.attachLeft(pip);
    return pip;
  })();
  private readonly levelNum = this.levelPip.firstElementChild as HTMLSpanElement;

  readonly input: Input;
  readonly ui = new UI();
  readonly fx: Fx;
  private meta: Meta = loadMeta();
  readonly rng = new Rng((Date.now() ^ 0x5eed) >>> 0);

  world!: World;
  player!: Player;
  enemies: Enemy[] = [];
  private projectiles: Projectile[] = [];
  /** Heavy-weapon blows waiting for the swing animation to reach the target. */
  private pendingHits: { t: number; w: WeaponDef }[] = [];
  private pickups: Pickup[] = [];
  /** Falconer talent pet; null without the talent. */
  private falcon: Falcon | null = null;
  private state: State = 'menu';
  /** State to return to when the exit confirmation is dismissed. */
  private exitFrom: State = 'playing';
  /** True while a run owns a history entry that traps the browser back button. */
  private backGuard = false;
  /** Account gear: the loadout and the backpack (stash.ts). */
  private readonly stash: Stash = loadStash();
  /** Basic weapon picked in the menu grid; a loadout weapon item overrides its kind. */
  private weaponId: WeaponId = loadoutWeapon(this.stash, 'sword');
  /** Level and difficulty of the current (or next) run. Defaults to the furthest open level, next uncleared difficulty. */
  private levelId = Math.max(...LEVELS.filter((l) => levelOpen(this.meta.levels, l.id)).map((l) => l.id));
  private difficulty = nextDifficulty(this.meta.levels, this.levelId);
  /** Banner text for the level-clear moment (set when the last stage's floor is cleared). */
  private clearNote: string | null = null;
  /** Set when the last stage's final boss dies: the level is won even before the portal. */
  private victory = false;
  /** Elites spawned so far this stage; the next one is due at eliteAt(eliteSpawned). */
  private eliteSpawned = 0;
  private stageIndex = 0;
  private phase: 'clearing' | 'boss' | 'mopping' | 'portal' = 'clearing';
  /** Seconds spent in the current stage's wave phase. */
  private stageT = 0;
  private spawnTimer = 0;
  private chestTimer = 0;
  /** Run currency: opens ambient chests, gone when the run ends. Diamonds and metal live in meta. */
  private coins = 0;
  private chestsOpened = 0;
  private chests: Chest[] = [];
  private groundItems: GroundItem[] = [];
  private totems: Totem[] = [];
  private totemTimer = 0;
  /** Charge shrines on this stage, and the clock and quota for the next one. */
  private shrines: Shrine[] = [];
  private shrineTimer = 0;
  private shrinesLeft = 0;
  /** Momentum: builds while moving, pays out in speed and damage (momentum.ts). */
  readonly momentum = new Momentum();
  private radar!: Radar;
  private readonly blips: RadarBlip[] = [];
  /**
   * Second pass for foes hidden behind terrain. Draws only where depth says a
   * wall is in front (GreaterDepth) and where no foe was drawn in the main pass
   * (stencil 0), so a foe's own arm behind its torso does not glow through.
   * It writes stencil 1 itself, so overlapping parts are blended only once.
   */
  private readonly ghostMat = new THREE.MeshBasicMaterial({
    color: 0xff5a4a, transparent: true, opacity: 0.55,
    depthFunc: THREE.GreaterDepth, depthWrite: false,
    stencilWrite: true, stencilRef: 1, stencilFunc: THREE.GreaterStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
  });
  /** Same occlusion pass for chests, tinted gold so loot reads behind walls. */
  private readonly chestGhostMat = new THREE.MeshBasicMaterial({
    color: 0xffd23f, transparent: true, opacity: 0.6,
    depthFunc: THREE.GreaterDepth, depthWrite: false,
    stencilWrite: true, stencilRef: 1, stencilFunc: THREE.GreaterStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
  });
  /** Same again for locked chests, in grey to match their body. */
  private readonly lockedChestGhostMat = new THREE.MeshBasicMaterial({
    color: 0x9a968f, transparent: true, opacity: 0.6,
    depthFunc: THREE.GreaterDepth, depthWrite: false,
    stencilWrite: true, stencilRef: 1, stencilFunc: THREE.GreaterStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
  });
  private readonly outline = new OutlinePass();
  readonly auras = new Auras();
  /** Blinking up-arrows on a wall the hero is walking toward: it can be climbed. */
  private readonly climbHint = new ClimbHint();
  /** Disc on the surface straight under the hero: shows which level they're on. */
  private readonly groundMark = new GroundMark(0.42, 0xfff1d6);
  /** Faint dashed guide from the hero to the cursor, brightening toward it. */
  private readonly aimLine = new AimLine();
  readonly spells = new Spells(this);
  /** Set 4-piece biome effects and resonance. */
  readonly setFx = new SetEffects();
  /** Ground point under the cursor, where aimed spells land. */
  private readonly aimPoint = new THREE.Vector3();
  /** What the open card screen was opened for: a level-up or a chest. */
  private offerSource: 'level' | 'chest' | 'spell' = 'level';
  /** Bosses of the current stage still alive. The stage's boss phase ends when this empties. */
  private bosses: Enemy[] = [];
  private portal: THREE.Group | null = null;
  /** The portal appears (sealed) with the boss and unseals once the boss and every foe are dead. */
  private portalOpen = false;
  /** Set once the player stands clear of the open portal, so it fires on entering, not on standing in it. */
  private portalArmed = false;
  /** Fractional motes owed to the portal's drain effect, carried between frames. */
  private portalDrainAcc = 0;
  private hpScale = 1;
  /** Lifesteal HP still allowed right now; refills at LEECH_CAP × max HP per second, banks up to one second. */
  private leechBudget = 0;
  private bossHpScale = 1;
  /** Multiplier for item procs and auras at the current depth (see PROC_GROWTH). */
  procScale = 1;
  private dmgScale = 1;
  private speedScale = 1;
  private xpScale = 1;
  private shakeAmt = 0;
  /** Seconds of freeze left (hitstop). The world stops; the camera keeps shaking. */
  private hitstop = 0;
  /** Blocks back-to-back freezes so fast weapons don't stutter. */
  private hitstopCd = 0;
  /** Smoothed point the camera follows (player + look-ahead). */
  private readonly camFocus = new THREE.Vector3();
  /** Short directional nudge in the direction of a hit. */
  private readonly camKick = new THREE.Vector3();
  private readonly moveLead = new THREE.Vector3();
  private zoom = 1;
  private zoomPunch = 0;
  /** Boss-kill cinematic: remaining seconds of slow-mo + zoom-in. */
  private bossSlowmoT = 0;
  private transitioning = false;
  private pendingLevelUps = 0;
  private offer: CardDef[] = [];
  private run = { kills: 0, xp: 0, time: 0, stagesCleared: 0, curses: 0 };
  /** Challenges already finished, so a finish is announced once (challenges.ts). */
  private doneChallenges = new Set(CHALLENGES.filter((c) => challengeDone(c, this.meta.records)).map((c) => c.weapon));
  /** Took a hit since this stage began (the flawless-stage feat). */
  private stageHit = false;
  private menuT = 0;
  private deadT = 0;
  private last = performance.now();
  /** Debug (J): enemies, hostile shots and stage clocks stop; the player still moves and fights. */
  gmFrozen = false;
  /** Debug: the player takes no damage. */
  gmGod = false;
  /** Only built in dev (and never on the showcase page); production builds drop gm.ts entirely. */
  private gm: GameMaster | null = null;
  /** Showcase page: no waves, stage clock or level-ups; foes are training dummies. */
  readonly lab: boolean;
  /** Showcase: dummies refill instead of dying. */
  labImmortal = true;
  /** Showcase: attack continuously without holding the mouse. */
  labAuto = false;

  readonly geoBolt = new THREE.BoxGeometry(0.1, 0.1, 0.4);
  readonly geoArrow = new THREE.BoxGeometry(0.06, 0.06, 0.75);
  readonly geoOrb = new THREE.BoxGeometry(0.26, 0.26, 0.26);
  readonly geoFireball = new THREE.IcosahedronGeometry(0.18, 1);
  private readonly geoXp = new THREE.OctahedronGeometry(0.075);
  private readonly geoHeal = new THREE.BoxGeometry(0.28, 0.28, 0.28);
  private readonly geoGem = new THREE.OctahedronGeometry(0.17, 0);
  private readonly geoCoin = new THREE.CylinderGeometry(0.16, 0.16, 0.05, 14).rotateX(Math.PI / 2);
  private readonly matCache = new Map<number, THREE.MeshBasicMaterial>();

  constructor(opts: { lab?: boolean } = {}) {
    this.lab = opts.lab ?? false;
    if (import.meta.env.DEV && !this.lab) this.gm = new GameMaster(this, () => this.updateHud(), () => this.closeGm());
    const canvas = document.getElementById('game') as HTMLCanvasElement;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap; // filtered edges; blur width set by sun.shadow.radius
    this.input = new Input(canvas);
    this.fx = new Fx(this.scene, document.getElementById('numbers')!);
    this.fx.ground = (x, z) => (this.world ? this.world.topAt(x, z) : -Infinity);

    // Fixed camera orientation; only its position moves.
    this.camera.position.copy(this.camOffset);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
    this.camRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    this.camUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const rl = Math.hypot(this.camRight.x, this.camRight.z);
    this.radar = new Radar(document.getElementById('radar') as HTMLCanvasElement, this.camRight.x / rl, this.camRight.z / rl);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -26; sc.right = 26; sc.top = 26; sc.bottom = -26; sc.near = 1; sc.far = 90;
    this.sun.shadow.bias = -0.001;
    this.sun.shadow.radius = 3;      // penumbra blur, in shadow-map texels
    this.sun.shadow.intensity = 0.8; // let some light through so shadows aren't pitch-dark
    this.scene.add(this.sun, this.sun.target, this.hemi, this.playerBar.group, this.auras.group, this.climbHint.group, this.groundMark.group, this.aimLine.mesh);
    this.playerBar.group.visible = false;
    this.playerBar.group.quaternion.copy(this.camera.quaternion); // field was built before lookAt

    addEventListener('resize', () => this.resize());
    this.resize();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing' && !this.lab) this.pause();
    });
    addEventListener('popstate', this.onBack);

    this.buildMenuWorld();
    if (this.lab) {
      this.startRun('sword');
      this.gmGod = true;
      this.gmFrozen = true;
    } else this.showMenu();
    requestAnimationFrame(this.frame);
  }

  // ─── Loop ──────────────────────────────────────────────────
  private frame = (now: number): void => {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.input.poll();
    this.update(dt);
    HpBar.layout(this.camera);
    this.layoutChestLabels();
    this.layoutLootLabels();
    this.renderer.render(this.scene, this.camera);
    this.outline.render(this.renderer, this.scene, this.camera);
    if (this.enemies.length || this.chests.length) this.renderGhosts();
    this.input.endFrame();
    requestAnimationFrame(this.frame);
  };

  private update(dt: number): void {
    switch (this.state) {
      case 'menu': {
        this.menuT += dt;
        this.world.update(dt);
        if (this.input.consume('i')) this.ui.setMenuTab('hero'); // the in-run inventory key opens the backpack here too
        const c = this.world.n / 2;
        this.updateCamera(dt, v1.set(c + Math.cos(this.menuT * 0.1) * 8, 0, c + Math.sin(this.menuT * 0.1) * 8));
        break;
      }
      case 'playing': {
        this.hitstopCd -= dt;
        if (this.bossSlowmoT > 0) this.bossSlowmoT = Math.max(0, this.bossSlowmoT - dt);
        if (this.hitstop > 0) {
          this.hitstop -= dt;
          this.updateCamera(dt, null);
          break;
        }
        if (this.transitioning) {
          this.updateCamera(dt, null);
          break;
        }
        if (this.input.consume('escape') || this.input.consume('p')) { this.pause(); break; }
        if (this.input.consume('i') || this.input.consume('tab')) { this.openInventory(); break; }
        // Debug tools: import.meta.env.DEV is a compile-time constant, so builds drop these branches.
        if (import.meta.env.DEV && this.gm && this.input.consume('k')) { this.openGm(); break; }
        if (import.meta.env.DEV && this.gm && this.input.consume('j')) this.gmFrozen = !this.gmFrozen;
        const sdt = this.bossSlowmoT > 0 ? dt * 0.3 : dt; // boss-kill slowdown, resets when timer ends
        if (!this.gmFrozen) this.run.time += sdt; // run time drives difficulty, so it stops too
        this.updatePlayer(sdt);
        this.groundMark.update(this.world, this.player.pos.x, this.player.pos.z, this.player.y);
        this.climbHint.update(sdt, this.world, this.player, this.camera);
        this.world.updateFlow(this.player.pos.x, this.player.pos.z);
        this.world.update(sdt);
        if (!this.gmFrozen) this.hazards.update(sdt, this);
        this.setFx.update(this, sdt);
        this.slowT = Math.max(0, this.slowT - sdt);
        this.rootT = Math.max(0, this.rootT - sdt);
        if (this.slowT <= 0) this.slowMul = 1;
        for (const e of this.enemies) {
          if (e.dead) e.stepDeath(sdt, this);
          else if (this.gmFrozen) e.frozenUpdate(sdt, this);
          else e.update(sdt, this);
        }
        this.enemies = this.enemies.filter((e) => !e.removed);
        this.updatePendingHits(sdt);
        this.updateProjectiles(sdt);
        this.updatePickups(sdt);
        this.falcon?.update(sdt, this.player.pos, this.player.y, this.pickups);
        this.updateGroundItems(sdt);
        this.auras.update(sdt, this);
        this.spells.update(sdt);
        this.updateChests(sdt);
        if (!this.lab) {
          this.updateTotems(sdt);
          this.updateShrines(sdt);
          this.updateStage(sdt);
        }
        this.updateCamera(dt, this.cameraTarget());
        this.updateHud();
        this.updateRadar(dt);
        this.fx.update(sdt, this.camera);
        if (this.pendingLevelUps > 0 && this.state === 'playing' && !this.player.celebrating) this.openLevelUp();
        break;
      }
      case 'levelup':
        for (let i = 1; i <= 3; i++) if (this.input.consume(String(i))) this.pickCard(i - 1);
        if (this.input.consume('r')) this.reroll();
        break;
      case 'inventory':
        if (this.input.consume('escape') || this.input.consume('back') || this.input.consume('i') || this.input.consume('tab')) this.closeInventory();
        break;
      case 'paused':
        if (this.input.consume('escape') || this.input.consume('back') || this.input.consume('p')) this.resume();
        break;
      case 'exit':
        if (this.input.consume('escape') || this.input.consume('back')) this.closeExit();
        break;
      case 'gm':
        if (this.input.consume('k') || this.input.consume('escape')) this.closeGm();
        break;
      case 'dead':
        this.deadT += dt;
        this.fx.update(dt, this.camera);
        break;
    }
    // Only updatePlayer redraws the guide, so any overlay (death, pause, cards, GM, exit) leaves it hidden.
    if (this.state !== 'playing') this.aimLine.hide();
    const mouse = this.input.aimDevice === 'mouse' && !this.input.touch;
    if (this.state === 'playing' && mouse) this.updateHoverTip(dt);
    else if ((this.state === 'menu' || this.state === 'inventory') && mouse) this.hoverTip.updateScreens(dt, this.input.mouseX, this.input.mouseY);
    else this.hoverTip.hide();
    this.input.touch?.setVisible(this.state === 'playing');
    this.ui.update(dt);
    this.gm?.syncBadge(this.state === 'playing' || this.state === 'gm');
  }

  /** Redraws occluded silhouettes: foes in red, chests in gold (grey while locked). */
  private renderGhosts(): void {
    const r = this.renderer, cam = this.camera, scene = this.scene;
    const bg = scene.background;
    r.autoClear = false;
    r.shadowMap.autoUpdate = false; // the main pass already drew this frame's shadows
    scene.background = null;

    scene.overrideMaterial = this.ghostMat;
    cam.layers.set(GHOST_LAYER);
    r.render(scene, cam);

    if (this.chests.length) {
      scene.overrideMaterial = this.chestGhostMat;
      cam.layers.set(CHEST_GHOST_LAYER);
      r.render(scene, cam);
      scene.overrideMaterial = this.lockedChestGhostMat;
      cam.layers.set(LOCKED_CHEST_GHOST_LAYER);
      r.render(scene, cam);
    }

    cam.layers.set(0);
    scene.overrideMaterial = null;
    scene.background = bg;
    r.shadowMap.autoUpdate = true;
    r.autoClear = true;
  }

  private resize(): void {
    const w = innerWidth, h = innerHeight;
    const rw = Math.max(1, Math.round(w / PIXEL_SCALE));
    this.renderH = Math.max(1, Math.round(h / PIXEL_SCALE));
    this.renderer.setSize(rw, this.renderH, false);
    const aspect = w / h;
    // VIEW_HEIGHT is tuned for ~800+ CSS px of height. A landscape phone (~390px) showing the same 14 units
    // draws the hero at a third of the size, so short screens show proportionally less world, down to 78% (60% felt cramped on a phone).
    this.viewH = VIEW_HEIGHT * Math.min(1, Math.max(0.78, h / 800));
    this.camera.left = (-this.viewH * aspect) / 2;
    this.camera.right = (this.viewH * aspect) / 2;
    this.camera.top = this.viewH / 2;
    this.camera.bottom = -this.viewH / 2;
    this.camera.updateProjectionMatrix();
    HpBar.setPixelSize(this.viewH / this.renderH);
    // CSS px per world unit: DOM pinned to world objects (bar badges) sizes itself from this.
    document.documentElement.style.setProperty('--wu', `${h / this.viewH}px`);
  }

  /**
   * Centers the camera on `target`, snapped to whole game pixels along the
   * camera's screen axes. Without the snap, static terrain re-rasterizes
   * slightly differently every frame and the pixel art "swims".
   */
  /**
   * Where the camera wants to be: the player, pushed ahead toward the mouse
   * and in the direction of travel so you see more of what you're heading into.
   */
  private cameraTarget(): THREE.Vector3 {
    const p = this.player;
    return v2.set(p.pos.x, p.y, p.pos.z).addScaledVector(p.aim, 1.3).add(this.moveLead);
  }

  /**
   * Smoothly follows `target` (null = hold, used during hitstop), adds kick,
   * zoom punch and shake, then snaps to whole game pixels along the camera's
   * screen axes. Without the snap, static terrain re-rasterizes slightly
   * differently every frame and the pixel art "swims".
   */
  private updateCamera(dt: number, target: THREE.Vector3 | null, instant = false): void {
    if (target) {
      if (instant) this.camFocus.copy(target);
      else this.camFocus.lerp(target, 1 - Math.exp(-dt * 7));
    }
    this.camKick.multiplyScalar(Math.exp(-dt * 14));
    this.zoomPunch *= Math.exp(-dt * 12);
    const bossKillZoom = this.bossSlowmoT > 0 ? 1.06 : 1;
    const baseZoom = this.state === 'menu' ? 1 : this.phase === 'boss' ? 0.88 : bossKillZoom;
    this.zoom += (baseZoom - this.zoom) * (1 - Math.exp(-dt * 2));
    const z = this.zoom + this.zoomPunch;
    if (Math.abs(this.camera.zoom - z) > 1e-4) {
      this.camera.zoom = z;
      this.camera.updateProjectionMatrix();
    }

    const focus = v3.copy(this.camFocus).add(this.camKick);
    const wpp = this.viewH / (this.renderH * z); // world units per game pixel
    const r = focus.dot(this.camRight), u = focus.dot(this.camUp);
    const sr = Math.round(r / wpp) * wpp - r;
    const su = Math.round(u / wpp) * wpp - u;
    const snapped = focus.addScaledVector(this.camRight, sr).addScaledVector(this.camUp, su);
    this.sun.target.position.copy(snapped);
    this.sun.position.copy(snapped).add(new THREE.Vector3(-10, 22, 6));
    this.camera.position.copy(snapped).add(this.camOffset);
    if (this.shakeAmt > 0) {
      // Squared so small shakes stay subtle and big ones really kick.
      const s = this.shakeAmt * this.shakeAmt * 0.7;
      this.camera.position.addScaledVector(this.camRight, (Math.random() - 0.5) * s).addScaledVector(this.camUp, (Math.random() - 0.5) * s);
      this.shakeAmt = Math.max(0, this.shakeAmt - dt * 3);
    }
  }

  addShake(a: number): void {
    this.shakeAmt = Math.min(1, this.shakeAmt + a);
  }

  /**
   * Screen feedback for one hit. Shake uses max() rather than +=, so a sweep
   * touching ten foes reads as one hit, not ten. Freeze (hitstop) triggers only
   * on crits and is rate-limited by a cooldown so rapid crits don't stutter.
   */
  private impact(heft: number, crit: boolean, dirX: number, dirZ: number): void {
    const h = Math.min(1, heft + (crit ? 0.3 : 0));
    this.shakeAmt = Math.max(this.shakeAmt, 0.15 + 0.55 * h);
    this.camKick.x += dirX * 0.1 * h;
    this.camKick.z += dirZ * 0.1 * h;
    if (crit && this.hitstopCd <= 0) {
      this.hitstop = Math.max(this.hitstop, 0.04 + 0.06 * h);
      this.hitstopCd = 0.35;
      this.zoomPunch = Math.max(this.zoomPunch, 0.035 * h);
    }
  }

  // ─── Screens / flow ────────────────────────────────────────
  private buildMenuWorld(): void {
    this.groundMark.group.visible = false;
    this.aimLine.hide();
    this.climbHint.hide();
    if (this.world) { this.scene.remove(this.world.group); this.world.dispose(); }
    // The camp backdrop is the selected level's biome, so picking a level previews its look.
    this.world = new World(MAP_SIZE, this.rng.int(1, 1e9), mixBiomes(this.level.biome));
    this.scene.add(this.world.group);
    this.applyBiomeLight(this.world.biomes[0]);
  }

  private applyBiomeLight(b: Biome): void {
    this.scene.background = new THREE.Color(b.bg);
    this.sun.color.set(b.light);
    this.hemi.color.set(b.sky);
    this.hemi.groundColor.set(b.ground);
  }

  private showMenu(): void {
    this.state = 'menu';
    const cp = this.campPlayer();
    const st = this.stash, bag = st.backpack;
    const after = () => { saveStash(st); this.showMenu(); };
    this.ui.showMenu(
      this.meta,
      {
        weapon: cp.weapon.id, gear: st.gear, bag, stats: cp.stats, power: cp.weaponPower, player: cp, weaponLock: (w) => this.weaponLock(w), records: this.meta.records,
        levels: this.meta.levels, levelId: this.levelId, difficulty: this.difficulty, tempers: this.meta.tempers, gearPower: gearPower(cp.gear),
      },
      {
        start: () => this.startRun(this.runWeapon()),
        talent: (id) => this.spendTalent(id),
        unlearn: (id) => this.unlearnTalent(id),
        pickSpec: (i) => { if (i >= 0 && i < SPEC_COUNT) { this.meta.activeSpec = i; saveMeta(this.meta); this.showMenu(); } },
        reset: () => { activeSpec(this.meta).nodes = {}; saveMeta(this.meta); this.showMenu(); },
        pickWeapon: (w) => this.pickBasicWeapon(w),
        pickLevel: (id) => {
          if (!levelOpen(this.meta.levels, id)) return;
          if (id !== this.levelId) { this.levelId = id; this.difficulty = nextDifficulty(this.meta.levels, id); this.buildMenuWorld(); }
          this.showMenu();
        },
        pickDifficulty: (d) => { if (difficultyOpen(this.meta.levels, this.levelId, d)) { this.difficulty = d; this.showMenu(); } },
        equipFromBag: (i) => { this.equipFromBag(i); this.showMenu(); },
        camp: {
          equip: (i) => { this.equipFromBag(i); this.showMenu(); },
          unequip: (slot) => {
            const old = st.gear[slot];
            if (!old || bag.length >= BAG_SIZE) return;
            bag.push(old);
            st.gear[slot] = null;
            after();
          },
          discard: (i) => { bag.splice(i, 1); after(); },
          disenchant: (i) => {
            const it = bag[i];
            if (!it) return;
            bag.splice(i, 1);
            this.addCurrency(disenchantYield(it));
            after();
          },
          forge: {
            upgrade: (it) => { if (this.pay(upgradeCost(it))) { upgradeItem(it); after(); } },
            enchant: (it) => { if (this.pay(enchantCost(it))) { enchantItem(it, () => this.rng.next()); after(); } },
            temper: (it) => {
              const c = temperCost(it);
              if (!c || this.meta.tempers < c.tempers || !this.pay(c)) return;
              this.meta.tempers -= c.tempers;
              saveMeta(this.meta);
              temperItem(it);
              after();
            },
            craft: () => {
              if (bag.length >= BAG_SIZE || !this.pay(craftCost(this.craftIlvl))) return;
              bag.push(craftWeapon(this.weaponId, this.craftIlvl, () => this.rng.next()));
              after();
            },
            craftCost: craftCost(this.craftIlvl),
            craftIlvl: this.craftIlvl,
            craftWeapon: this.weaponId,
          },
        },
      },
    );
  }

  /**
   * A throwaway hero wearing the saved loadout, so the menu and the camp backpack show
   * the exact stats a run would start with. Never added to the scene.
   */
  private campPlayer(): Player {
    const w = this.runWeapon();
    const p = new Player(w, this.fxFor(w));
    p.bag = this.stash.backpack;
    p.loadGear(this.stash.gear);
    return p;
  }

  /** Grid pick: a basic weapon of that kind. A loadout weapon of another kind goes back to the backpack. */
  private pickBasicWeapon(w: WeaponId): void {
    if (!this.isUnlocked(w)) return;
    const cur = this.stash.gear.weapon;
    if (cur && cur.weapon !== w) {
      if (this.stash.backpack.length >= BAG_SIZE) return; // nowhere to put it
      this.stash.backpack.push(cur);
      this.stash.gear.weapon = null;
      saveStash(this.stash);
    }
    this.weaponId = w;
    this.showMenu();
  }

  /** Crafted weapons come out at the deepest stage you've reached, so crafting keeps pace with drops. */
  private get craftIlvl(): number {
    return Math.max(1, this.meta.bestDepth);
  }

  /** Adds account currency and saves right away: diamonds picked up mid-run survive a death or a closed tab. */
  private addCurrency(c: Cost): void {
    this.meta.metal += c.metal;
    this.meta.diamonds += c.diamonds;
    saveMeta(this.meta);
  }

  /** Spends a forge cost if affordable (null = not possible, e.g. max level). Saves. */
  private pay(c: Cost | null): boolean {
    if (!c || this.meta.metal < c.metal || this.meta.diamonds < c.diamonds) return false;
    this.meta.metal -= c.metal;
    this.meta.diamonds -= c.diamonds;
    saveMeta(this.meta);
    return true;
  }

  /** Wears backpack item `i`; whatever that slot held takes its place in the backpack. Saves. */
  private equipFromBag(i: number): void {
    const st = this.stash, bag = st.backpack;
    const it = bag[i];
    if (!it || (it.weapon && !this.isUnlocked(it.weapon))) return;
    bag.splice(i, 1);
    const old = st.gear[it.slot];
    st.gear[it.slot] = it;
    if (old) bag.splice(i, 0, old);
    if (it.weapon) this.weaponId = it.weapon;
    saveStash(st);
  }

  /** Copies the run's worn gear back to the loadout and saves; the backpack is shared already. */
  private syncStash(): void {
    if (this.lab || !this.player) return;
    for (const s of SLOTS) {
      const it = this.player.gear[s];
      this.stash.gear[s] = it && !it.basic ? it : null;
    }
    saveStash(this.stash);
  }

  private spendTalent(id: string): void {
    const spec = activeSpec(this.meta), def = NODE_BY_ID[id];
    if (!def || !canLearn(spec, def, talentPoints(this.meta))) return;
    spec.nodes[id] = (spec.nodes[id] ?? 0) + 1;
    saveMeta(this.meta);
    this.showMenu();
  }

  private unlearnTalent(id: string): void {
    const spec = activeSpec(this.meta), def = NODE_BY_ID[id];
    if (!def || !canUnlearn(spec, def)) return;
    spec.nodes[id]--;
    if (spec.nodes[id] <= 0) delete spec.nodes[id];
    saveMeta(this.meta);
    this.showMenu();
  }

  isUnlocked(w: WeaponId): boolean {
    return unlockedWeapons(this.meta).has(w);
  }

  /** Null when `w` can be used, else how to unlock it (menu labels). */
  weaponLock(w: WeaponId): string | null {
    return this.isUnlocked(w) ? null : unlockHint(w);
  }

  /**
   * The weapon a run starts with. A worn weapon that is locked (e.g. its unlock node is not in
   * this preset) goes back to the backpack if there is room; either way the run falls back to
   * an unlocked basic weapon.
   */
  private runWeapon(): WeaponId {
    const st = this.stash, worn = st.gear.weapon;
    if (worn?.weapon && !this.isUnlocked(worn.weapon) && st.backpack.length < BAG_SIZE) {
      st.backpack.push(worn);
      st.gear.weapon = null;
      saveStash(st);
    }
    const w = loadoutWeapon(st, this.weaponId);
    if (this.isUnlocked(w)) return w;
    if (!this.isUnlocked(this.weaponId)) this.weaponId = 'sword';
    return this.weaponId;
  }

  /** Announces and saves any challenge that has just been finished. */
  private checkChallenges(): void {
    for (const c of CHALLENGES) {
      if (this.doneChallenges.has(c.weapon) || !challengeDone(c, this.meta.records)) continue;
      this.doneChallenges.add(c.weapon);
      saveMeta(this.meta);
      this.ui.toastUnlock(c.weapon, c.desc);
    }
  }

  /** Puts the Falconer pet next to the hero if this run's talents have it (and drops an old one). */
  private spawnFalcon(): void {
    this.falcon?.dispose();
    this.falcon = null;
    const rank = this.player.talents.falcon;
    if (rank <= 0) return;
    this.falcon = new Falcon(rank, this.player.pos.x, this.player.y, this.player.pos.z);
    this.scene.add(this.falcon.mesh);
  }

  /** The active preset's talents, summed for a run with `weapon`. */
  private fxFor(weapon: WeaponId) {
    return talentFx(activeSpec(this.meta), weapon);
  }

  private startRun(weaponId: WeaponId): void {
    this.weaponId = weaponId;
    this.clearEntities();
    if (this.player) this.scene.remove(this.player.mesh, this.player.silhouette, this.player.orbit);
    this.player = new Player(weaponId, this.fxFor(weaponId));
    this.spawnFalcon();
    if (!this.lab) {
      this.player.bag = this.stash.backpack;
      this.player.loadGear(this.stash.gear);
    }
    this.addPlayerMesh();
    this.playerBar.group.visible = true;
    this.stageIndex = 0;
    this.run = { kills: 0, xp: 0, time: 0, stagesCleared: 0, curses: 0 };
    this.clearNote = null;
    this.victory = false;
    cancelEndTitle();
    this.pendingLevelUps = 0;
    this.coins = 0;
    this.chestsOpened = 0;
    this.auras.clear();
    this.auras.group.visible = true;
    this.ui.showHud();
    this.startStage();
    this.state = 'playing';
    if (!this.lab) this.guardBack();
  }

  private addPlayerMesh(): void {
    this.scene.add(this.player.mesh, this.player.silhouette, this.player.orbit);
    // The hero also marks stencil, so foes standing behind them don't glow red over their body.
    this.player.mesh.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const m = o.material as THREE.Material;
      m.stencilWrite = true; m.stencilRef = 1; m.stencilFunc = THREE.AlwaysStencilFunc; m.stencilZPass = THREE.ReplaceStencilOp;
    });
  }

  private startStage(): void {
    this.clearEntities();
    this.stageHit = false;
    const prev = this.world;
    if (prev) this.scene.remove(prev.group);
    const s = this.stageIndex, lvl = this.level;
    // Progress through the level list, in steps of four levels: worlds grow and foes speed up a little.
    const m = Math.floor((lvl.id - 1) / 4);
    this.world = new World(MAP_SIZE + Math.min(m * 2, 8) + s, this.rng.int(1, 1e9), mixBiomes(lvl.biome));
    this.scene.add(this.world.group);
    this.applyBiomeLight(this.world.biomes[0]);
    if (prev) {
      // Three.js frees a WebGL program once no material uses it. Bind the new world's materials
      // first, while the old ones still hold the shared programs, so the stage doesn't recompile them.
      this.renderer.compile(this.scene, this.camera);
      prev.dispose();
    }

    this.player.pos.copy(this.world.spawn);
    this.player.y = this.world.spawn.y;
    this.player.vy = 0;
    this.player.grounded = true;
    this.player.climbing = false;
    this.player.endFlip();
    this.hitstop = 0;
    this.hitstopCd = 0;
    this.bossSlowmoT = 0;
    this.zoom = 1;
    this.zoomPunch = 0;
    this.camKick.set(0, 0, 0);
    this.moveLead.set(0, 0, 0);
    this.updateCamera(0, this.cameraTarget(), true);
    this.world.updateFlow(this.player.pos.x, this.player.pos.z);

    const depth = this.depth;
    this.hpScale = depthScale(ENEMY_HP_GROWTH, depth);
    this.bossHpScale = depthScale(BOSS_HP_GROWTH, depth);
    this.dmgScale = depthScale(ENEMY_DMG_GROWTH, depth);
    this.procScale = depthScale(PROC_GROWTH, depth);
    this.speedScale = Math.min(1.25, 1 + 0.02 * s + 0.05 * m);
    this.xpScale = 1 + 0.15 * s + 0.6 * m;
    this.stageT = 0;
    this.spawnTimer = 1.2;
    this.eliteSpawned = 0;
    this.chestTimer = CHEST_FIRST;
    this.totemTimer = TOTEM_FIRST;
    this.shrineTimer = SHRINE_FIRST;
    this.shrinesLeft = SHRINES_PER_STAGE;
    this.momentum.reset();
    this.phase = 'clearing';
    this.bosses = [];
    this.ui.setBoss(null, 0);
    this.ui.showBanner(`Stage ${s + 1} of ${STAGES_PER_LEVEL}`, `${lvl.name} · ${DIFFICULTIES[this.difficulty - 1]}`);
  }

  private updatePendingHits(dt: number): void {
    const p = this.player;
    for (let i = this.pendingHits.length - 1; i >= 0; i--) {
      const h = this.pendingHits[i];
      if ((h.t -= dt) > 0) continue;
      this.pendingHits.splice(i, 1);
      // Aim at strike time: the swing is animated in the hero's facing, so this keeps them in step.
      // Throwaway owner, because the player's alt was already flipped at the click.
      this.fireWeapon(h.w, p.aim.x, p.aim.z, { alt: 0 });
    }
  }

  private clearEntities(): void {
    this.pendingHits = [];
    this.hazards.clear();
    this.setFx.clear();
    this.slowT = this.rootT = 0;
    this.spells.reset();
    for (const e of this.enemies) { this.scene.remove(e.mesh, e.bar.group); e.dispose(); }
    for (const p of this.projectiles) this.scene.remove(p.mesh);
    for (const p of this.pickups) this.scene.remove(p.mesh);
    for (const c of this.chests) { this.scene.remove(c.mesh); c.label.remove(); }
    this.chests = [];
    // Loot still on the floor goes to the bag (while it has room), so a stage change never eats a drop.
    for (const g of this.groundItems) {
      if (this.player && this.player.bag.length < BAG_SIZE) this.player.bag.push(g.item);
      this.scene.remove(g.mesh);
      g.label.remove();
    }
    this.groundItems = [];
    this.syncStash();
    for (const t of this.totems) { this.scene.remove(t.group); t.dispose(); }
    this.totems = [];
    for (const s of this.shrines) { this.scene.remove(s.group); s.dispose(); }
    this.shrines = [];
    if (this.portal) { this.scene.remove(this.portal); this.portal = null; }
    this.portalOpen = this.portalArmed = false;
    this.enemies = [];
    this.projectiles = [];
    this.pickups = [];
    this.fx.clear();
  }

  private pause(): void {
    this.state = 'paused';
    this.ui.clearPointers();
    this.ui.showPause(() => this.resume(), () => { this.ui.hidePause(); this.gameOver(); });
  }

  private resume(): void {
    this.ui.hidePause();
    this.state = 'playing';
    this.last = performance.now();
  }

  // ─── Exit confirmation / back button ──────────────────────
  /**
   * The run owns a history entry of its own, so the browser back button lands
   * here instead of leaving the page. A reload keeps the entry, so only push
   * when this run has not already planted one.
   */
  private guardBack(): void {
    if (this.backGuard) return;
    this.backGuard = true;
    if (history.state?.hsRun === true) return;
    history.pushState({ ...history.state, hsRun: true }, '', location.href);
  }

  /** Drops the run's history entry; call once the player is back at a screen where back may leave. */
  private releaseBackGuard(): void {
    if (!this.backGuard) return;
    this.backGuard = false;
    if (history.state?.hsRun === true) history.back();
  }

  private onBack = (): void => {
    const inRun =
      this.state === 'playing' || this.state === 'levelup' || this.state === 'paused' || this.state === 'gm' || this.state === 'exit' || this.state === 'inventory';
    if (!inRun) {
      this.backGuard = false;
      return;
    }
    // Re-plant the entry we just left so every further back is caught too.
    history.pushState({ ...history.state, hsRun: true }, '', location.href);
    if (this.state === 'exit') this.closeExit();
    else this.openExit();
  };

  private openExit(): void {
    if (this.state === 'exit' || this.state === 'dead' || this.state === 'menu') return;
    this.exitFrom = this.state;
    // Pause whatever is underneath; the run loop only resumes after dismiss/exit.
    if (this.state === 'paused') this.ui.hidePause();
    if (this.state === 'gm') this.gm?.hide();
    if (this.state === 'inventory') this.ui.hideInventory();
    this.ui.clearPointers();
    this.state = 'exit';
    this.ui.showExit(
      () => this.closeExit(),
      () => this.quitToMenu(),
    );
  }

  private closeExit(): void {
    if (this.state !== 'exit') return;
    this.ui.hideExit();
    this.state = this.exitFrom;
    if (this.exitFrom === 'paused') this.pause();
    else if (this.exitFrom === 'gm') this.gm?.show();
    else if (this.exitFrom === 'inventory') this.renderInventory();
    this.last = performance.now();
  }

  /** Abandons the run and returns to the main menu without scoring it. */
  private quitToMenu(): void {
    cancelEndTitle();
    this.ui.hideExit();
    this.ui.hidePause();
    this.ui.hideCards();
    this.gm?.hide();
    this.clearEntities();
    if (this.player) this.scene.remove(this.player.mesh, this.player.silhouette, this.player.orbit);
    // The hero's floating HP ring and auras live in the scene, not the HUD: hide them like gameOver does.
    this.playerBar.group.visible = false;
    this.auras.group.visible = false;
    this.ui.setBoss(null, 0);
    this.ui.hideHud();
    this.buildMenuWorld();
    this.showMenu();
    this.releaseBackGuard();
  }

  /** Ends the run: `won` when the last boss falls, otherwise a death (or giving up from pause). */
  private gameOver(won = false, sub = ''): void {
    this.state = 'dead';
    this.deadT = 0;
    const p = this.player;
    if (!won) this.fx.burst(v1.set(p.pos.x, p.y + 0.6, p.pos.z), 0xeed58c, 30, 5, 0.9);
    // The winner stays standing in the frozen scene; a death leaves only the burst.
    p.mesh.visible = won;
    p.silhouette.visible = false;
    this.playerBar.group.visible = false;
    this.auras.group.visible = false;
    this.climbHint.hide();
    this.ui.setBoss(null, 0);
    this.ui.clearPointers();

    this.syncStash();
    const gained = Math.floor((this.run.xp + 45 * this.run.stagesCleared) * (1 + DIFFICULTY_XP_BONUS * (this.difficulty - 1)));
    const before = accountLevel(this.meta.accountXp).level;
    this.meta.accountXp += gained;
    this.meta.runs++;
    this.meta.bestDepth = Math.max(this.meta.bestDepth, this.depth + 1);
    saveMeta(this.meta);
    const after = accountLevel(this.meta.accountXp).level;

    // VICTORY / DEFEAT slams in; after a second the summary opens under it (endTitle.ts PANEL_DELAY).
    const data = {
        won,
        where: this.whereLabel,
        stage: won ? STAGES_PER_LEVEL : this.stageIndex,
        stages: STAGES_PER_LEVEL,
        level: p.level,
        kills: this.run.kills,
        time: this.run.time,
        gained,
        accountLevel: after,
        newPoints: after - before,
    };
    const toMenu = () => { cancelEndTitle(); this.clearEntities(); this.scene.remove(p.mesh, p.silhouette); this.ui.hideHud(); this.buildMenuWorld(); this.showMenu(); };
    playEndTitle(won ? 'victory' : 'defeat', sub, {
      panel: (box) => this.ui.showGameOver(box, data, () => this.startRun(this.weaponId), toMenu),
    });
    // The run is over: let back leave the page normally. Retrying re-arms the guard.
    this.releaseBackGuard();
  }

  // ─── Player ────────────────────────────────────────────────
  /**
   * Axis-separated move on the height field: anything up to STEP_H above the
   * player's feet is walked onto, taller terrain blocks (and is climbable),
   * and the void blocks outright so nobody walks off the island.
   * Returns true when blocked by a climbable wall; its outward normal goes
   * into player.wallNormal.
   */
  private movePlayer(dx: number, dz: number): boolean {
    const p = this.player, w = this.world;
    const under = w.bodyTop(p.pos.x, p.pos.z, p.radius);
    const feet = under === Infinity ? p.y : Math.max(p.y, under);
    let wall = false;
    if (dx !== 0) {
      const t = w.bodyTop(p.pos.x + dx, p.pos.z, p.radius);
      if (t <= feet + STEP_H) p.pos.x += dx;
      else if (t !== Infinity) { wall = true; p.wallNormal.set(-Math.sign(dx), 0, 0); }
    }
    if (dz !== 0) {
      const t = w.bodyTop(p.pos.x, p.pos.z + dz, p.radius);
      if (t <= feet + STEP_H) p.pos.z += dz;
      else if (t !== Infinity) { wall = true; p.wallNormal.set(0, 0, -Math.sign(dz)); }
    }
    return wall;
  }

  /** Gravity, landing, step-ups and climbing. `touchingWall`: steering into a wall this frame. */
  private updatePlayerHeight(dt: number, touchingWall: boolean, mx: number, mz: number): void {
    const p = this.player;
    let ground = this.world.bodyTop(p.pos.x, p.pos.z, p.radius);
    if (ground === Infinity) ground = p.y; // never expected: movement keeps us over land

    p.climbing = touchingWall && !p.dashing;
    if (p.climbing) {
      // Ramp up to climbing speed (and catch a fall) over ~0.1 s rather than snapping.
      p.vy += (CLIMB_SPEED - p.vy) * Math.min(1, dt * 14);
      p.grounded = false;
      if (Math.random() < dt * 10) this.fx.burst(v1.set(p.pos.x, p.y + 0.4, p.pos.z), 0xb8b0a8, 1, 1, 0.3);
    } else if (!p.grounded) {
      p.vy -= GRAVITY * dt;
    }
    p.y += p.vy * dt;

    if (p.y <= ground) {
      // Landed, or walked onto a higher tier: ease up so steps don't pop.
      if (!p.grounded && p.vy < -12) this.addShake(0.15);
      if (!p.grounded && p.flipping) {
        p.landFlip();
        this.momentum.add(MOMENTUM_FLIP);
        this.fx.burst(v1.set(p.pos.x, ground + 0.1, p.pos.z), 0xd8c8b0, 10, 3, 0.35);
      }
      if (ground - p.y < STEP_H + 0.01 && p.grounded) p.y += (ground - p.y) * Math.min(1, dt * 18);
      else p.y = ground;
      p.vy = 0;
      p.grounded = true;
      p.climbing = false;
    } else if (p.grounded && p.y - ground > 0.02) {
      // Walked off a ledge. A tall one: hop off it with a front flip toward where we're heading.
      p.grounded = false;
      const drop = p.y - ground;
      const dx = p.dashing ? p.dashDir.x : mx, dz = p.dashing ? p.dashDir.z : mz;
      if (drop >= FLIP_MIN_DROP && (dx !== 0 || dz !== 0)) {
        p.vy = FLIP_HOP_V;
        // Airtime of the hop down to the ground below: solve y(t) = −drop for t.
        const air = (FLIP_HOP_V + Math.sqrt(FLIP_HOP_V * FLIP_HOP_V + 2 * GRAVITY * drop)) / GRAVITY;
        p.startFlip(Math.atan2(dx, dz), air);
      }
    }
  }

  private updatePlayer(dt: number): void {
    const p = this.player, inp = this.input;

    // Screen-relative WASD. Camera looks along (-1, ·, -1), so "up" on screen is (-1, 0, -1).
    let mx = 0, mz = 0;
    if (inp.down('w', 'arrowup')) { mx -= 1; mz -= 1; }
    if (inp.down('s', 'arrowdown')) { mx += 1; mz += 1; }
    if (inp.down('a', 'arrowleft')) { mx -= 1; mz += 1; }
    if (inp.down('d', 'arrowright')) { mx += 1; mz -= 1; }
    // Analog stick, same screen→world mapping; keeps its magnitude so a half push walks slower.
    mx += (inp.moveX + inp.moveY) * Math.SQRT1_2;
    mz += (inp.moveY - inp.moveX) * Math.SQRT1_2;
    let ml = Math.hypot(mx, mz);
    if (ml > 1) { mx /= ml; mz /= ml; ml = 1; }

    // Aim: ray from a screen point through the ortho camera onto a plane at chest height.
    // Mouse: the cursor. Stick: a point pushed out from the hero's screen position along the
    // stick, so the stick's screen angle maps to the right world angle despite the camera tilt.
    this.aimPlane.constant = -(p.y + PROJ_Y);
    let sx = inp.mouseX, sy = inp.mouseY, stickAim = false;
    if (inp.aimDevice === 'stick') {
      let dx = inp.aimX, dy = inp.aimY;
      if (!inp.aimActive && !inp.padFire && ml > 0.2) {
        // Not aiming: face where you walk (twin-stick convention), via the inverse of the move mapping.
        dx = (mx - mz) * Math.SQRT1_2; dy = (mx + mz) * Math.SQRT1_2;
      }
      v1.set(p.pos.x, p.y + PROJ_Y, p.pos.z).project(this.camera);
      sx = (v1.x + 1) * 0.5 * innerWidth + dx * 160;
      sy = (1 - v1.y) * 0.5 * innerHeight + dy * 160;
      stickAim = true;
    }
    this.raycaster.setFromCamera(ndc.set((sx / innerWidth) * 2 - 1, -(sy / innerHeight) * 2 + 1), this.camera);
    if (this.raycaster.ray.intersectPlane(this.aimPlane, v1)) {
      const ax = v1.x - p.pos.x, az = v1.z - p.pos.z;
      const l = Math.hypot(ax, az);
      if (l > 0.05) p.aim.set(ax / l, 0, az / l);
      // A stick has no cursor distance: target a fixed reach ahead (spells land there).
      if (stickAim) v1.set(p.pos.x + p.aim.x * STICK_REACH, v1.y, p.pos.z + p.aim.z * STICK_REACH);
      this.aimPoint.copy(v1);
      this.aimLine.update(v2.set(p.pos.x, v1.y, p.pos.z), v1);
    }
    this.moveLead.lerp(v2.set(mx * 1.2, 0, mz * 1.2), 1 - Math.exp(-dt * 3));

    p.dashCd -= dt;
    p.bulwarkCd -= dt;
    if ((inp.consume(' ') || inp.consume('shift')) && p.dashCd <= 0) {
      if (ml > 0) p.dashDir.set(mx, 0, mz); else p.dashDir.copy(p.aim);
      p.dashTimer = 0.18;
      p.dashSpeed = 17;
      p.invuln = Math.max(p.invuln, 0.24);
      p.dashCd = p.stats.dashCooldown;
      // Slipstream: chaining dashes at full momentum is how you keep it.
      if (this.momentum.full && hasDuo(p, 'slip')) p.dashCd *= 0.5;
      this.momentum.add(MOMENTUM_DASH);
      this.fx.burst(v1.set(p.pos.x, p.y + 0.2, p.pos.z), 0xb8c7ff, 8, 3, 0.35);
    }

    let touchingWall = false;
    const fromX = p.pos.x, fromZ = p.pos.z;
    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      this.movePlayer(p.dashDir.x * p.dashSpeed * dt, p.dashDir.z * p.dashSpeed * dt);
      this.fx.burst(v1.set(p.pos.x, p.y + 0.5, p.pos.z), 0x7fa8ff, 1, 0.5, 0.25);
    } else if (ml > 0) {
      // Biome debuffs: a root stops walking (a dash still breaks free), a slow scales it.
      const mul = this.rootT > 0 ? 0 : this.slowT > 0 ? this.slowMul : 1;
      const sp = p.stats.moveSpeed * mul * this.momentum.speedMul();
      if (mul > 0) touchingWall = this.movePlayer(mx * sp * dt, mz * sp * dt);
    }
    this.updatePlayerHeight(dt, touchingWall, mx, mz);
    // Only real travel counts: pushing into a wall or a root builds nothing.
    const travelled = Math.hypot(p.pos.x - fromX, p.pos.z - fromZ) > p.stats.moveSpeed * dt * 0.3;
    if (this.momentum.update(p, dt, travelled)) {
      this.fx.ring(p.pos.x, p.y, p.pos.z, 1.1, 0x7fe9ff, 0.35);
    }
    if (this.momentum.full && this.rng.chance(dt * 30)) this.fx.burst(v1.set(p.pos.x, p.y + 0.3, p.pos.z), 0x7fe9ff, 1, 0.6, 0.3);

    if (inp.consume('mouse2') || inp.consume('q')) this.spells.cast(p.weapon, this.aimPoint.x, this.aimPoint.z, false);

    p.attackTimer -= dt;
    const attacking = inp.mouseDown || inp.aimActive || inp.padFire || (this.lab && this.labAuto);
    p.attackHeld = attacking && !p.dashing;
    if (attacking && p.attackTimer <= 0 && !p.dashing) {
      if (p.heavy) {
        // Heavy swing: pick the combo move now (not when the hit lands, or the
        // animation would change mid-swing), then strike when the blade gets there.
        p.swing();
        this.pendingHits.push({ t: p.impactDelay(), w: p.weapon });
      } else if (p.weapon.id === 'fireball') {
        // The staff sweeps across, so the fireball leaves when the glowing head reaches the front.
        p.swing();
        this.pendingHits.push({ t: p.impactDelay(), w: p.weapon });
      } else {
        p.swing();
        this.fireWeapon(p.weapon, p.aim.x, p.aim.z, p);
      }
      p.attackTimer = p.cooldown * this.spells.cooldownMult(p.weapon) / (this.momentum.full && hasDuo(p, 'front') ? 1.25 : 1);
    }
    for (const aw of p.autoWeapons) this.updateAutoWeapon(aw, dt);

    if (p.stats.regen > 0) p.heal(p.stats.regen * dt);
    if (this.momentum.full && hasDuo(p, 'rush')) p.heal(2 * dt);
    const leechRate = p.stats.maxHp * LEECH_CAP;
    this.leechBudget = Math.min(leechRate, this.leechBudget + leechRate * dt);
    p.invuln = Math.max(0, p.invuln - dt);
    if (p.dashing) p.updateVisual(dt, true, p.dashDir.x, p.dashDir.z);
    else p.updateVisual(dt, ml > 0, mx, mz);
    // The greatsword's blade slamming into the floor at the end of a swing: chips, dust and a thud.
    if (p.consumeSlam(v2)) {
      v2.y = this.world.floorY(v2.x, v2.z) + 0.05;
      this.fx.sparks(v2, p.aim.x, p.aim.z, 0xfff3d0, 8, 4, 0.3, 0.7);
      for (let i = 0; i < 4; i++) {
        const a = this.rng.range(0, Math.PI * 2);
        this.fx.smoke(v2, Math.cos(a) * 0.8, 0.4, Math.sin(a) * 0.8, 0x6a6470, 0.5, 0.7, 0.35, 2);
      }
      this.addShake(0.25);
    }
    // A dragged heavy weapon scrapes sparks off the floor while you walk.
    if ((ml > 0 || p.dashing) && this.rng.chance(dt * 22) && p.dragTip(v2)) {
      v2.y = Math.max(v2.y, this.world.floorY(v2.x, v2.z) + 0.03);
      this.fx.sparks(v2, -mx, -mz, this.rng.chance(0.5) ? 0xffd27a : 0xfff3d0, 2, 2.5, 0.25, 0.45);
    }
    this.playerBar.update(p.pos.x, p.y + 1.6, p.pos.z, p.hp, p.stats.maxHp);
    this.updateSpellPip();
    const lvl = String(p.level);
    if (this.levelNum.textContent !== lvl) this.levelNum.textContent = lvl;
    const xpNeed = xpToLevel(p.level);
    const xpFrac = xpNeed > 0 ? Math.max(0, Math.min(1, p.xp / xpNeed)) : 0;
    this.levelPip.style.setProperty('--p', `${xpFrac * 360}deg`);
  }

  /** Special-attack cooldown ring beside the hero's HP bar: sweeps full, shows seconds left, glows when ready. */
  private updateSpellPip(): void {
    const p = this.player, id = p.spellPicks.get(p.weapon.id)?.active;
    const pip = this.spellPip;
    pip.hidden = false;
    if (!id) {
      pip.textContent = '';
      pip.classList.remove('ready');
      pip.classList.add('empty');
      pip.style.setProperty('--p', '0deg');
      pip.title = 'No spell';
      return;
    }
    pip.classList.remove('empty');
    const left = Math.max(0, this.spells.cooldownLeft(p.weapon));
    const ready = 1 - left / (SPELL_BY_ID[id].cd ?? 1);
    const text = left > 0 ? (left < 10 ? left.toFixed(1) : String(Math.ceil(left))) : '';
    if (pip.textContent !== text) pip.textContent = text;
    pip.classList.toggle('ready', left <= 0);
    pip.style.setProperty('--p', `${Math.max(0, Math.min(1, ready)) * 360}deg`);
    pip.title = SPELL_BY_ID[id].name;
  }

  /**
   * Auto-weapons wait until a foe is within reach, then fire straight at the
   * nearest one. The timer is left at ≤0 while nothing is in range, so the
   * weapon fires the instant something walks in.
   */
  private updateAutoWeapon(aw: AutoWeapon, dt: number): void {
    const p = this.player;
    aw.timer -= dt;
    if (aw.timer > 0 || p.dashing) return;
    const w = aw.def;
    const reach = p.rangeOf(w);
    const melee = w.kind === 'melee' || w.kind === 'nova';
    let target: Enemy | null = null, best = Infinity;
    for (const e of this.enemies) {
      if (!e.active) continue;
      if (melee && Math.abs(e.y - p.y) > LEVEL_H * 1.5) continue;
      const d = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) - e.radius;
      if (d < best) { best = d; target = e; }
    }
    if (!target || best > reach) return;
    const dx = target.pos.x - p.pos.x, dz = target.pos.z - p.pos.z;
    const l = Math.hypot(dx, dz) || 1;
    p.autoFired(aw, dx / l, dz / l);
    this.fireWeapon(w, dx / l, dz / l, aw);
    aw.timer = p.cooldownOf(w) * this.spells.cooldownMult(w);
  }

  /** One attack of `w` in direction (ax, az). `owner.alt` alternates pistol hands / swing sides. */
  private fireWeapon(w: WeaponDef, ax: number, az: number, owner: { alt: number; model?: THREE.Object3D }): void {
    const p = this.player;
    this.spells.beforeAttack(w);
    const dmg = p.damageOf(w) * this.spells.damageMult(w), range = p.rangeOf(w) * this.spells.rangeMult(w);
    const kb = w.knockback * p.mods.knockbackMult;
    // Slow, heavy weapons hit harder on screen. Auto-weapons stay quiet so they don't drown out your own swings.
    const heft = w === p.weapon ? Math.min(1, Math.max(0.1, p.cooldownOf(w) / 1.1)) : 0;

    if (w.kind === 'projectile') {
      const sm = this.spells.shotMods(w);
      const count = p.projCountOf(w) + sm.count;
      const base = Math.atan2(ax, az);
      const fan = (w.id === 'shotgun' ? 0.09 : 0.14) * sm.fan;
      for (let i = 0; i < count; i++) {
        const ang = base + (i - (count - 1) / 2) * fan + (this.rng.next() - 0.5) * 2 * w.spread;
        const dx = Math.sin(ang), dz = Math.cos(ang);
        let ox = 0, oz = 0;
        if (w.id === 'pistols') {
          const side = owner.alt ? 1 : -1;
          ox = -az * 0.2 * side;
          oz = ax * 0.2 * side;
        }
        const geo = w.id === 'bow' || w.id === 'crossbow' ? this.geoArrow
          : w.id === 'fireball' ? this.geoFireball
          : this.geoBolt;
        // The held weapon fires from its muzzle, auto-weapons from their floating model.
        let sx = p.pos.x + ox + dx * 0.4, sy = p.y + PROJ_Y, sz = p.pos.z + oz + dz * 0.4;
        // The wand sweeps wide, so a shot from its swung tip would fly parallel to the aim line
        // and miss what the cursor is on. Fire it straight down the aim line from the hero instead.
        if (w === p.weapon && w.id === 'fireball') {
          sx = p.pos.x + dx * 0.6;
          sy = p.y + PROJ_Y;
          sz = p.pos.z + dz * 0.6;
        } else if (w === p.weapon && p.muzzle(v3, owner.alt ? 1 : -1)) { sx = v3.x; sy = v3.y; sz = v3.z; }
        else if (owner.model) { const m = owner.model.position; sx = m.x + ox + dx * 0.3; sy = m.y; sz = m.z + oz + dz * 0.3; }
        this.spawnProjectile(
          sx, sy, sz, dx, dz,
          w.projSpeed * sm.speed, dmg, true, p.pierceOf(w) + sm.pierce, range, w.color, kb,
          geo, w.id === 'fireball' ? 0.24 : 0.15, (w.explode ?? 0) * sm.explodeMult * (w === p.weapon ? p.mods.explodeMult : 1) + sm.explode, heft, WEAPON_TRAIL[w.id] ?? BOLT_TRAIL,
          p.y + PROJ_Y, { src: w, scale: sm.scale },
        );
      }
    } else if (w.kind === 'melee') {
      const arc = p.arcOf(w);
      const cosHalf = Math.cos(arc / 2);
      for (const e of this.enemies) {
        if (!e.active) continue;
        const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z;
        const d = Math.hypot(dx, dz) || 1e-4;
        if (d - e.radius > range) continue;
        if (Math.abs(e.y - p.y) > LEVEL_H * 1.5) continue; // can't swing two tiers up/down
        if (d > e.radius + 0.4 && (dx * ax + dz * az) / d < cosHalf) continue;
        this.damageEnemy(e, dmg, dx / d, dz / d, { knock: kb, heft, src: w });
      }
      // The held weapon's look follows its combo move; auto-weapons just alternate sides.
      this.meleeFx(w, ax, az, range, arc, w === p.weapon ? p.combo : owner.alt);
    } else if (w.kind === 'nova') {
      for (const e of this.enemies) {
        if (!e.active || Math.abs(e.y - p.y) > LEVEL_H * 1.5) continue;
        const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z;
        const d = Math.hypot(dx, dz) || 1e-4;
        if (d - e.radius > range) continue;
        this.damageEnemy(e, dmg, dx / d, dz / d, { knock: kb, heft, src: w });
        this.fx.lightning(v1.set(p.pos.x, p.y + 0.8, p.pos.z).clone(), new THREE.Vector3(e.pos.x, e.y + 0.5, e.pos.z), w.color, { width: 0.05, arms: 2, life: 0.18, flickers: 2 });
      }
      this.fx.pulse(p.pos.x, p.y + 0.05, p.pos.z, range, w.color, 0.3);
    }
    this.spells.afterAttack(w, ax, az, dmg, range);
    owner.alt ^= 1;
  }

  /**
   * The look of each melee attack. The direction of every sweep matches the
   * weapon's swing animation in player.ts (poseWeapon), so the light follows the blade.
   */
  private meleeFx(w: WeaponDef, ax: number, az: number, range: number, arc: number, move: number): void {
    const p = this.player, fx = this.fx;
    const x = p.pos.x, z = p.pos.z, y = p.y + 0.7;
    const yaw = Math.atan2(ax, az);
    switch (w.id) {
      case 'sword': {
        // Sweeps 0 and 1 go right → left and back; the finisher is a high diagonal cut (rolled).
        const m = move % 3;
        fx.slash({ x, y, z, yaw, arc, r0: 0.5, r1: range, dir: m === 1 ? 1 : -1, roll: m === 2 ? 0.7 : 0, color: w.color, dur: 0.34, sparkle: m === 2 ? 10 : 6, flare: m === 2 ? 1.7 : 1.3 });
        break;
      }
      case 'knives':
        if (move % 3 === 2) {
          // Twin stab: one short jab per blade, side by side.
          for (const s of [-1, 1]) fx.thrust(x - az * 0.12 * s, y, z + ax * 0.12 * s, ax, az, 0.3, range, 0.14, w.color, 0.14);
        } else {
          // Diagonal cuts that cross into an X: move 0 is the right hand, move 1 the left.
          const right = move % 3 === 0;
          fx.slash({ x, y, z, yaw, arc: arc * 0.8, r0: 0.55, r1: range * 0.95, dir: right ? -1 : 1, roll: right ? 0.45 : -0.45, color: w.color, dur: 0.16, tail: 0.6 });
        }
        break;
      case 'axe': {
        // A full whirl in the direction the axe spins: clockwise (yaw runs downward), except the backhand.
        const back = move % 3 === 1;
        fx.slash({ x, y: y - 0.1, z, yaw: yaw + Math.PI, arc: Math.min(arc, Math.PI * 2), r0: 0.6, r1: range, dir: back ? 1 : -1, roll: move % 3 === 2 ? -0.35 : 0, color: w.color, dur: 0.32, tail: 0.7, sparkle: 10 });
        break;
      }
      case 'pole': {
        // Mid thrust, overhand stab (from higher up), lunge (thicker, the finisher).
        const m = move % 3;
        fx.thrust(x, y + (m === 1 ? 0.15 : -0.05), z, ax, az, 0.2, range, m === 2 ? 0.48 : 0.34, w.color, m === 2 ? 0.28 : 0.22);
        fx.sparks(v1.set(x + ax * range, y, z + az * range), ax, az, w.color, m === 2 ? 9 : 5, 5, 0.25, 0.5);
        break;
      }
      case 'hammer': {
        if (move % 3 === 1) {
          // Side sweep, right → left at waist height.
          fx.slash({ x, y: y - 0.15, z, yaw, arc, r0: 0.6, r1: range, dir: -1, color: w.color, dur: 0.3, tail: 0.6, sparkle: 8, flare: 1.4 });
          break;
        }
        // Where the head lands, about its haft's length in front.
        const d = Math.min(range * 0.5, 1.25);
        fx.slam(x + ax * d, p.y, z + az * d, range, w.color);
        break;
      }
      default:
        fx.slash({ x, y, z, yaw, arc, r0: 0.4, r1: range, dir: 1, color: w.color, dur: 0.2 });
    }
  }

  // ─── Damage ────────────────────────────────────────────────
  /** Returns the HP actually removed (overkill excluded), for heal-on-hit effects. */
  damageEnemy(e: Enemy, amount: number, dirX: number, dirZ: number, opts: DamageOpts = {}): number {
    if (e.dead || e.spawnT > 0) return 0;
    const p = this.player;
    const passive = opts.src && !opts.spell ? opts.src : null;
    let dmg = amount * (e.sunderT > 0 ? 1 + 0.05 * e.sunder : 1) * Mech.takenMul(this, e, dirX, dirZ, !!opts.ranged) * this.setFx.dmgMul(e) * this.momentum.damageMul();
    if (passive) dmg *= this.spells.hitMult(e, passive);
    // Executioner: finishing blows land harder (procs and burns too, so it closes out bosses).
    if (p.items.executioner && e.hp < e.maxHp * 0.3) dmg *= 1 + 0.6 * p.items.executioner;
    // Deadeye: every Nth proc-able hit is a sure crit; more copies shorten the count (5, 4, 3).
    const sure = !opts.noProc && !opts.noCrit && p.items.deadeye > 0 && ++p.hitCountDeadeye % Math.max(3, 6 - p.items.deadeye) === 0;
    const crit = opts.crit || sure || this.setFx.sureCrit(opts) || (!opts.noCrit && this.rng.chance(p.stats.critChance));
    if (crit) dmg *= p.stats.critMult * (this.momentum.full && hasDuo(p, 'glass') ? 1.6 : 1);
    // HP actually removed: overkill must not feed lifesteal.
    const dealt = Math.min(dmg, Math.max(0, e.hp));
    e.hp -= dmg;
    e.flash = 0.12;
    const direct = opts.heft !== undefined; // a weapon blow, not burn/thorns/procs
    if (direct) e.hitPunch = crit ? 1 : 0.75;
    // Every weapon hit shoves a little; crits shove harder.
    const kb = ((opts.knock ?? 0) * 1.3 + (direct ? 1 : 0)) * (crit ? 1.5 : 1) * (e.def.boss ? 0.1 : 1);
    if (kb > 0) { e.knock.x += dirX * kb; e.knock.z += dirZ * kb; }
    if (direct) {
      const hp = v2.set(e.pos.x - dirX * e.radius * 0.6, e.y + e.height * 0.55, e.pos.z - dirZ * e.radius * 0.6);
      this.fx.sparks(hp, dirX, dirZ, 0xffffff, crit ? 5 : 2, 7, 0.18, 0.6);
      this.fx.sparks(hp, dirX, dirZ, e.def.color, crit ? 8 : 4, 5, 0.35, 0.9);
      this.impact(opts.heft!, crit, dirX, dirZ);
    }
    this.fx.number(v1.set(e.pos.x, e.y + e.height + 0.2, e.pos.z), String(Math.round(dmg)), opts.color ?? (crit ? '#ffd23f' : '#ffffff'), crit);

    if (!opts.noProc) {
      if (p.stats.lifesteal > 0) this.leech(dealt, p.stats.lifesteal * this.setFx.leechMul(this) * (this.momentum.full && hasDuo(p, 'rush') ? 2 : 1));
      if (p.items.ember && this.rng.chance(0.2)) {
        e.burnT = 3;
        e.burnDps = Math.max(e.burnDps, 5 * p.items.ember * p.stats.damageMult * this.procScale);
      }
      if (p.items.storm && ++p.hitCount % 10 === 0) this.chainLightning(e, 3, 15 * p.items.storm * p.stats.damageMult * this.procScale);
      if (p.items.frostbite && !e.dead && this.rng.chance(Math.min(1, 0.25 * p.items.frostbite))) {
        // Bosses are only slowed half as much.
        this.spells.chill(e, 2, e.def.boss ? 0.8 : 0.6);
      }
    }
    if (!opts.noProc) this.setFx.onHit(this, e, crit, opts);
    if (passive) this.spells.onHit(e, passive, dmg, dealt);
    if (e.hp <= 0 && this.lab && this.labImmortal) e.hp = e.maxHp;
    if (e.hp <= 0 && !e.dead) {
      this.killEnemy(e, true, false, dirX, dirZ);
      if (!opts.noProc) this.setFx.onKill(this, e, opts);
      if (passive) this.spells.onKill(e, passive, dirX, dirZ);
    }
    return dealt;
  }

  /**
   * Heal-on-hit: `frac` of the HP removed, divided by the depth scale that source's damage
   * grows with (weapons: hpScale, auras: procScale). Player damage grows exponentially with
   * depth but max HP only linearly, so an unscaled leech outgrows the pool it refills.
   */
  leech(dealt: number, frac: number, scale = this.hpScale): void {
    if (dealt <= 0 || frac <= 0) return;
    const want = (dealt / scale) * frac;
    // Only spend budget on HP that's actually missing, so leech at full HP doesn't drain it.
    const p = this.player;
    const heal = Math.min(want, this.leechBudget, p.stats.maxHp - p.hp);
    if (heal <= 0) return;
    p.heal(heal);
    this.leechBudget -= heal;
  }

  chainLightning(from: Enemy, count: number, dmg: number): void {
    const hit = new Set<Enemy>([from]);
    let cur = from;
    for (let i = 0; i < count; i++) {
      let next: Enemy | null = null, best = 25;
      for (const e of this.enemies) {
        if (!e.active || hit.has(e)) continue;
        const d = (e.pos.x - cur.pos.x) ** 2 + (e.pos.z - cur.pos.z) ** 2;
        if (d < best) { best = d; next = e; }
      }
      if (!next) break;
      this.fx.lightning(new THREE.Vector3(cur.pos.x, cur.y + 0.6, cur.pos.z), new THREE.Vector3(next.pos.x, next.y + 0.6, next.pos.z), 0x7fe9ff, { width: 0.09, arms: 4 });
      hit.add(next);
      this.damageEnemy(next, dmg, 0, 0, { noProc: true, color: '#7fe9ff' });
      cur = next;
    }
  }

  killEnemy(e: Enemy, byPlayer: boolean, pop = false, dirX = 0, dirZ = 0): void {
    if (e.dead) return;
    e.dead = true;
    Mech.onDeath(this, e, byPlayer);
    const big = e.def.boss || e.elite;
    this.fx.burst(v1.set(e.pos.x, e.y + 0.5, e.pos.z), e.elite ? 0xffd23f : e.def.color, big ? 60 : 12, big ? 7 : 4);
    if (pop) {
      e.removed = true;
      this.scene.remove(e.mesh, e.bar.group);
      e.dispose();
    } else {
      this.scene.remove(e.bar.group);
      e.beginDeath(dirX, dirZ);
    }
    if (!byPlayer) return;

    this.run.kills++;
    if (!this.lab) { this.meta.records.kills[treeOf(this.player.weapon.id).id]++; this.checkChallenges(); }
    // Crowds are ~5x larger than the original tuning, so regular kills give less XP to keep level-ups from flooding.
    const xp = e.def.xp * this.xpScale * (e.def.boss ? 1 : CROWD_XP_FACTOR) * (e.elite ? 10 : 1);
    if (e.def.boss) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const c = this.world.nearestCell(e.pos.x + Math.cos(a) * 1.5, e.pos.z + Math.sin(a) * 1.5);
        this.dropPickup('xp', c.x, c.z, xp / 12);
      }
      this.dropPickup('heal', e.pos.x, e.pos.z, 40);
      for (let i = 0; i < BOSS_DIAMONDS * (e.def.kind === 'colossus' ? 2 : 1); i++) this.dropPickup('diamond', e.pos.x, e.pos.z, 1, 2);
      // Every boss drops one of this level's set pieces; the Colossus adds a sure legendary.
      this.dropSetPiece(e.pos.x, e.pos.z);
      if (e.def.kind === 'colossus') this.dropLoot('boss', e.pos.x, e.pos.z, 'legendary');
    } else if (e.elite) {
      if (this.rng.chance(ELITE_SET_CHANCE)) this.dropSetPiece(e.pos.x, e.pos.z);
      else if (this.rng.chance(ELITE_ITEM_CHANCE)) this.dropLoot('elite', e.pos.x, e.pos.z);
      this.dropPickup('xp', e.pos.x, e.pos.z, xp);
      for (let i = 0; i < ELITE_COINS; i++) this.dropPickup('coin', e.pos.x, e.pos.z, 1, 1.6);
      for (let i = 0; i < ELITE_DIAMONDS; i++) this.dropPickup('diamond', e.pos.x, e.pos.z, 1, 1.6);
      this.dropChest(e.pos.x, e.pos.z, true);
    } else {
      this.dropPickup('xp', e.pos.x, e.pos.z, xp);
      if (this.rng.chance(COIN_CHANCE)) this.dropPickup('coin', e.pos.x, e.pos.z, 1);
      if (this.rng.chance(DIAMOND_CHANCE)) this.dropPickup('diamond', e.pos.x, e.pos.z, 1);
      if (this.rng.chance(0.03)) this.dropPickup('heal', e.pos.x, e.pos.z, 15);
      if (this.rng.chance(MOB_ITEM_CHANCE)) this.dropLoot('mob', e.pos.x, e.pos.z);
    }
    const p = this.player;
    if (p.items.bloodthirst) p.heal(1.5 * p.items.bloodthirst);
    if (p.items.volatile && this.rng.chance(0.35)) {
      this.explode(e.pos.x, e.y, e.pos.z, 2.2, 12 * p.items.volatile * p.stats.damageMult * this.procScale, false);
    }
    if (this.bosses.includes(e)) this.onBossKilled(e);
  }

  damagePlayer(amount: number, source: Enemy | null): void {
    const p = this.player;
    if (this.state !== 'playing' || p.invuln > 0 || this.gmGod) return;
    amount = this.spells.playerHurt(amount, source);
    if (amount <= 0) return;
    if (this.auras.absorbHit(this)) return;
    if (p.items.bulwark && p.bulwarkCd <= 0) {
      p.bulwarkCd = 8 / p.items.bulwark;
      p.invuln = 0.12;
      this.fx.ring(p.pos.x, p.y, p.pos.z, 1.4, 0x8fdc8a, 0.25);
      this.fx.number(v1.set(p.pos.x, p.y + 1.4, p.pos.z), 'Blocked', '#8fdc8a');
      return;
    }
    const armor = p.stats.armor + (hasDuo(p, 'jugg') ? 8 * this.momentum.value : 0);
    const dmg = Math.max(1, amount * armorTaken(armor, amount));
    this.stageHit = true;
    this.momentum.hurt(p);
    p.hp -= dmg;
    // Short on purpose: a long window throws away every other hit, so standing in a crowd stayed safe.
    p.invuln = 0.12;
    p.hurtFlash = 0.25;
    this.addShake(0.35);
    if (this.hitstopCd <= 0) { this.hitstop = 0.06; this.hitstopCd = 0.2; }
    this.zoomPunch = Math.max(this.zoomPunch, 0.04);
    this.fx.number(v1.set(p.pos.x, p.y + 1.4, p.pos.z), String(Math.round(dmg)), '#ff4d4d');
    this.setFx.onHurt(this, amount, source);
    if (source && p.items.thorns && !source.dead) {
      this.damageEnemy(source, amount * 0.5 * p.items.thorns, 0, 0, { noProc: true, noCrit: true, color: '#c792ff' });
    }
    if (p.hp <= 0) {
      if (p.items.phoenix && !p.phoenixUsed) {
        p.phoenixUsed = true;
        p.hp = p.stats.maxHp * 0.5;
        p.invuln = 2;
        this.fx.burst(v1.set(p.pos.x, p.y + 0.6, p.pos.z), 0xff9a3c, 40, 6, 0.8);
        this.ui.showBanner('Phoenix rebirth', 'The feather burns away');
      } else {
        this.gameOver();
      }
    }
  }

  explode(x: number, y: number, z: number, radius: number, dmg: number, hostile: boolean): void {
    this.fx.burst(v1.set(x, y + 0.4, z), 0xff9a3c, 24, 6, 0.6, 1.4);
    this.fx.burst(v1.set(x, y + 0.4, z), 0xffe08a, 10, 3, 0.4);
    this.fx.ring(x, y, z, radius, 0xffa040, 0.3);
    this.addShake(hostile ? 0.35 : 0.12);
    if (hostile) {
      const p = this.player;
      if (Math.hypot(p.pos.x - x, p.pos.z - z) < radius + p.radius) this.damagePlayer(dmg, null);
    } else {
      for (const e of this.enemies) {
        if (!e.active) continue;
        const dx = e.pos.x - x, dz = e.pos.z - z;
        const d = Math.hypot(dx, dz) || 1e-4;
        if (d < radius + e.radius) this.damageEnemy(e, dmg, dx / d, dz / d, { noProc: true, noCrit: true, knock: 4, color: '#ffb05c' });
      }
    }
  }

  slam(source: Enemy, radius: number, dmg: number): void {
    this.fx.ring(source.pos.x, source.y, source.pos.z, radius, 0xd8c8b0, 0.35);
    this.fx.burst(v1.set(source.pos.x, source.y + 0.2, source.pos.z), 0x8a8090, 30, 6, 0.6, 1.5);
    this.addShake(0.45);
    const p = this.player;
    // A floor shockwave: it stays on the boss's tier, so ledges, wall-hangs and a well-timed jump clear it.
    const sameFloor = Math.abs(p.y - source.y) < LEVEL_H * 0.5;
    if (sameFloor && Math.hypot(p.pos.x - source.pos.x, p.pos.z - source.pos.z) < radius + p.radius) this.damagePlayer(dmg, source);
  }

  // ─── Spawning ──────────────────────────────────────────────
  private get level(): LevelDef {
    return LEVELS[this.levelId - 1];
  }

  private get stage(): StageDef {
    return this.level.stages[this.stageIndex];
  }

  /** "Quarry Gate · Hard" */
  private get whereLabel(): string {
    return `${this.level.id}. ${this.level.name} · ${DIFFICULTIES[this.difficulty - 1]}`;
  }

  /** Drives enemy scaling and item level: level, difficulty and stage together (levels.ts baseDepth). */
  private get depth(): number {
    return baseDepth(this.levelId, this.difficulty) + this.stageIndex;
  }

  /** How far into the level list this stage is, ignoring difficulty: sets the crowd's mix and size. */
  private get crowdDepth(): number {
    return this.levelId - 1 + this.stageIndex;
  }

  /** 0 at the start of a stage's waves, 1 when the bosses are due. Drives the in-stage difficulty ramp. */
  private get stageProgress(): number {
    return Math.min(1, this.stageT / this.stage.waveTime);
  }

  /** When the k-th elite of this stage arrives: the first at ELITE_FIRST, the rest spread until 15 s before the bosses. */
  private eliteAt(k: number): number {
    const n = this.stage.elites, end = this.stage.waveTime - 15;
    return n <= 1 ? ELITE_FIRST : ELITE_FIRST + (end - ELITE_FIRST) * (k / (n - 1));
  }

  /**
   * Run-long difficulty on top of the per-stage/per-map scaling: grows with how far
   * into *this* run we are, and resets on a new run. Returns multipliers (1 = no change).
   * Available signals: this.run.time (seconds played this run, pauses excluded),
   * this.player.level (run level, resets each run), this.run.kills.
   */
  private runPressure(boss: boolean): { hp: number; dmg: number } {
    // 0 at the start of the run, 1 after 12 minutes of play (most of a level), then capped.
    const progress = Math.min(1, this.run.time / 720);
    // Bosses get half the bonus: they already scale hard per map.
    const share = boss ? 0.5 : 1;
    // Charged shrines are a loan against the rest of the run: every one makes all foes tougher.
    const curse = 1 + SHRINE_CURSE * this.run.curses;
    return {
      // Small now: depth scaling is geometric and does the heavy lifting.
      hp: (1 + 0.3 * progress * share) * curse, // up to +30% HP
      dmg: (1 + 0.2 * progress * share) * curse, // up to +20% damage
    };
  }

  // ─── Biome debuffs on the hero ─────────────────────────────
  /** Ground effects left by biome foes (lava, ice, pollen, void). */
  readonly hazards = new Hazards(this.scene);
  private slowT = 0;
  private slowMul = 1;
  private rootT = 0;

  /** Slows the hero to `mul` of their speed for `t` seconds; the strongest slow wins. */
  slowPlayer(mul: number, t: number): void {
    if (this.gmGod) return;
    if (this.slowT <= 0 && t > 0.5) this.fx.number(v1.set(this.player.pos.x, this.player.y + 1.8, this.player.pos.z), 'Chilled', '#bfefff');
    this.slowMul = this.slowT > 0 ? Math.min(this.slowMul, mul) : mul;
    this.slowT = Math.max(this.slowT, t);
  }

  /** Roots the hero in place for `t` seconds (dashing still works). */
  rootPlayer(t: number): void {
    if (this.gmGod) return;
    const p = this.player;
    if (this.rootT <= 0) {
      this.fx.number(v1.set(p.pos.x, p.y + 1.8, p.pos.z), 'Rooted', '#8affd8');
      this.fx.ring(p.pos.x, p.y, p.pos.z, 0.7, 0x5affc8, 0.4);
    }
    this.rootT = Math.max(this.rootT, t);
  }

  /** Moves the hero by (dx, dz) with normal collision: knock-pulls and void rifts. */
  pushPlayer(dx: number, dz: number): void {
    if (this.gmGod) return;
    const len = Math.hypot(dx, dz), steps = Math.max(1, Math.ceil(len / 0.25));
    for (let i = 0; i < steps; i++) this.movePlayer(dx / steps, dz / steps);
  }

  spawnEnemy(kind: EnemyKind, x: number, z: number, elite = false): Enemy {
    // Mild in-stage ramp. Kept small: stages are short, and the next stage's
    // base scaling (hpScale) takes over, so a big ramp would make a sawtooth.
    const ramp = ENEMIES[kind].boss ? 1 : 1 + 0.25 * this.stageProgress;
    const run = this.runPressure(ENEMIES[kind].boss === true);
    const hp = ENEMIES[kind].boss ? this.bossHpScale : this.hpScale;
    // Foes wear the look of the region they spawn in, so a mixed level has mixed crowds.
    const cell = this.world.idx(Math.floor(x), Math.floor(z));
    const biome = this.world.inBounds(Math.floor(x), Math.floor(z)) ? this.world.biomeAt(cell).id : this.world.biomes[0].id;
    const e = new Enemy(kind, x, z, hp * ramp * run.hp, this.dmgScale * (1 + 0.1 * this.stageProgress) * run.dmg, this.speedScale, this.camera.quaternion, elite, biome);
    e.y = this.world.floorY(x, z);
    this.scene.add(e.mesh, e.bar.group);
    this.enemies.push(e);
    this.fx.burst(v1.set(x, e.y + 0.1, z), 0x1a1820, 8, 2, 0.5);
    Mech.onSpawn(this, e);
    return e;
  }

  private findSpawnCell(minD: number, maxD: number, clearance = 0): THREE.Vector3 {
    const w = this.world;
    let cand = w.cells.filter((c) => {
      const d = w.flowAt(c);
      return d >= minD && d <= maxD && (clearance === 0 || w.hasClearance(c, clearance));
    });
    if (!cand.length) cand = w.cells.filter((c) => w.flowAt(c) >= 4);
    if (!cand.length) cand = w.cells;
    const c = this.rng.pick(cand);
    return new THREE.Vector3((c % w.n) + 0.5, 0, Math.floor(c / w.n) + 0.5);
  }

  private pickKind(): EnemyKind {
    const depth = this.crowdDepth;
    // Ranged foes stack badly (every one on screen adds shots), so they're rarer and hard-capped.
    let spitters = 0;
    for (const e of this.enemies) if (e.def.kind === 'spitter') spitters++;
    const spitterCap = Math.min(12, 4 + depth);
    // The level's crowd leans one way or another (levels.ts MIXES); grunts stay the base.
    const mix = this.level.mix;
    const weights: [EnemyKind, number][] = [
      ['grunt', 50],
      ['spitter', spitters >= spitterCap ? 0 : (depth === 0 ? 10 : 15) * mix.spitter],
      ['bloater', (depth === 0 ? 8 : 22) * mix.bloater],
    ];
    let r = this.rng.next() * weights.reduce((a, [, w]) => a + w, 0);
    for (const [k, w] of weights) if ((r -= w) < 0) return k;
    return 'grunt';
  }

  private updateStage(dt: number): void {
    if (this.phase === 'clearing') {
      if (this.gmFrozen) return; // no clock, no spawns
      this.stageT += dt;
      const k = this.stageProgress;
      // Waves run on a clock. Pressure ramps up over the stage: more foes on screen, spawned faster.
      // How many, and in what bursts, is the level's crowd (levels.ts crowdCap).
      const maxAlive = crowdCap(this.level, this.stageIndex, k);
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && this.enemies.length < maxAlive) {
        const [lo, hi] = this.level.crowd.pack;
        const n = Math.min(this.rng.int(lo, hi), maxAlive - this.enemies.length);
        for (let i = 0; i < n; i++) {
          // Re-checked per spawn: a biome twist can add bodies (meadow grunts bring two pack-mates).
          if (this.enemies.length >= maxAlive) break;
          const c = this.findSpawnCell(9, 22);
          this.spawnEnemy(this.pickKind(), c.x, c.z);
        }
        this.spawnTimer = this.rng.range(0.4, 0.8) * (1 - 0.45 * k);
      }
      if (this.eliteSpawned < this.stage.elites && this.stageT >= this.eliteAt(this.eliteSpawned)) {
        this.eliteSpawned++;
        this.spawnElite();
      }
      // Ambient chests are the only ones that cost coins, so they trickle in on their own clock.
      this.chestTimer -= dt;
      if (this.chestTimer <= 0) {
        this.chestTimer = CHEST_INTERVAL * this.rng.range(0.8, 1.2);
        if (this.chests.filter((c) => !c.free).length < CHEST_MAX) {
          const c = this.findSpawnCell(12, 26);
          this.dropChest(c.x, c.z);
          this.ui.showBanner('A golden chest glints', 'Open it with coins', 1.6);
        }
      }
      if (this.stageT >= this.stage.waveTime) this.spawnBoss();
    } else if (this.phase === 'boss' && this.bosses.length) {
      // Several bosses share one bar: the name of the first, the HP of all of them together.
      const hp = this.bosses.reduce((a, b) => a + Math.max(0, b.hp), 0), max = this.bosses.reduce((a, b) => a + b.maxHp, 0);
      // Same kind: "Stone Warden ×2". Mixed: "The Colossus + Stone Warden".
      const kinds = [...new Set(this.bosses.map((b) => Mech.bossName(b)))];
      const name = kinds.length === 1 && this.bosses.length > 1 ? `${kinds[0]} ×${this.bosses.length}` : kinds.join(' + ');
      this.ui.setBoss(name, hp / max);
    } else if (this.phase === 'mopping') {
      // Portal opens only once every remaining enemy is dead.
      if (!this.enemies.some((e) => !e.dead)) this.openPortal();
    }
    this.updatePortal(dt);
  }

  private updatePortal(dt: number): void {
    const g = this.portal;
    if (!g) return;
    g.rotation.y += dt * (this.portalOpen ? 1.5 : 0.25);
    this.portalDrain(g.position, dt);
    if (!this.portalOpen || this.transitioning) return;
    const p = this.player;
    const d = Math.hypot(p.pos.x - g.position.x, p.pos.z - g.position.z);
    // Fire on entering: the player must have been outside the ring since it opened.
    if (d > 1.4) this.portalArmed = true;
    else if (this.portalArmed && d < 1.0) this.nextStage();
  }

  /**
   * Motes pulled out of the air into the portal: each starts on a shell around it and flies to the
   * centre with a swirl, timed to die as it arrives. Open: a steady accent stream. Sealed: a faint grey trickle.
   */
  private portalDrain(at: THREE.Vector3, dt: number): void {
    const open = this.portalOpen;
    this.portalDrainAcc += dt * (open ? 34 : 7);
    const color = open ? BIOMES[this.level.biome.a].accent : 0x8a8f9c;
    for (; this.portalDrainAcc >= 1; this.portalDrainAcc--) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.8 + Math.random() * 1.4;
      const y = 0.2 + Math.random() * 2.2;
      const sx = at.x + Math.cos(a) * r, sy = at.y + y, sz = at.z + Math.sin(a) * r;
      // Aim at a point just above the disc. Motes fly straight (Fx velocities are constant), so no swirl:
      // any sideways push would make them miss the centre.
      const tx = at.x - sx, ty = at.y + 0.35 - sy, tz = at.z - sz;
      const dist = Math.hypot(tx, ty, tz);
      const speed = open ? 2.6 + Math.random() * 1.2 : 1.4;
      const k = speed / dist;
      v1.set(sx, sy, sz);
      // Fx randomises life by ×0.75–1.25, so aim for 0.8 of the trip: the long-lived ones just reach the centre.
      this.fx.mote(v1, tx * k, ty * k, tz * k, color, open ? 0.45 : 0.26, (dist / speed) * 0.8, open ? 1 : 0.5);
    }
  }

  private spawnElite(): void {
    const kind: EnemyKind = this.rng.chance(0.65) ? 'grunt' : 'spitter'; // bloaters blow themselves up: no chest
    const c = this.findSpawnCell(10, 20, 1);
    this.spawnEnemy(kind, c.x, c.z, true);
    this.ui.showBanner('An elite appears', 'It carries a chest', 1.6);
  }

  /**
   * Records the clear. A first clear of this difficulty earns a temper and opens the next
   * difficulty (and, for Easy, the next level); a repeat clear only gives the loot.
   */
  private clearLevel(): void {
    const id = this.levelId, d = this.difficulty;
    // Before the repeat-clear early return: the clear challenge counts repeat clears too.
    const rc = this.meta.records.clears, fam = treeOf(this.player.weapon.id).id;
    if (id > rc[fam]) { rc[fam] = id; saveMeta(this.meta); this.checkChallenges(); }
    const prev = this.meta.levels[id] ?? 0;
    if (d <= prev) { this.clearNote = null; return; }
    this.meta.levels[id] = d;
    this.meta.tempers++;
    saveMeta(this.meta);
    const opened: string[] = [];
    if (d < DIFFICULTIES.length) opened.push(`${DIFFICULTIES[d]} unlocked`);
    if (d === 1 && id < LEVELS.length) opened.push(`Level ${id + 1} unlocked`);
    this.clearNote = ['+1 temper', ...opened].join(' · ');
  }

  /**
   * Ends the waves. The stage's bosses arrive together; a stage without bosses goes straight to
   * clearing the floor. `force` (GM tools) always brings at least a warden.
   */
  private spawnBoss(force = false): void {
    let kinds = this.stage.bosses;
    if (!kinds.length && force) kinds = ['warden'];
    this.placePortal();
    if (!kinds.length) {
      this.phase = 'mopping';
      this.ui.showBanner('The waves end', 'Clear the remaining enemies');
      return;
    }
    this.bosses = kinds.map((kind) => {
      const c = this.findSpawnCell(6, 16, kind === 'colossus' ? 2 : 1);
      return this.spawnEnemy(kind, c.x, c.z);
    });
    this.phase = 'boss';
    const colossus = kinds.includes('colossus');
    this.ui.setBoss(Mech.bossName(this.bosses[0]), 1);
    this.ui.showBanner(
      colossus ? `${Mech.bossName(this.bosses.find((b) => b.def.kind === 'colossus')!)} awakens` : kinds.length > 1 ? `${kinds.length} wardens approach` : `${Mech.bossName(this.bosses[0])} approaches`,
      colossus ? (kinds.length > 1 ? 'And it did not come alone' : 'The last guardian of this level') : 'Defeat them to open the way',
    );
  }

  private onBossKilled(e: Enemy): void {
    this.bosses = this.bosses.filter((b) => b !== e && !b.dead);
    if (this.bosses.length) {
      this.ui.showBanner(`${Mech.bossName(e)} falls`, `${this.bosses.length} left`, 1.6);
      return;
    }
    this.run.stagesCleared++;
    if (!this.lab && !this.stageHit && treeOf(this.player.weapon.id).id === 'hunt' && !this.meta.records.feats.includes(FEAT_FLAWLESS_RANGED)) {
      this.meta.records.feats.push(FEAT_FLAWLESS_RANGED);
      saveMeta(this.meta);
      this.checkChallenges();
    }
    this.ui.setBoss(null, 0);
    // Boss-kill cinematic: brief freeze + slow-mo window, slight zoom-in (camera reads bossSlowmoT).
    this.hitstop = Math.max(this.hitstop, 0.06);
    this.hitstopCd = 0.5;
    this.bossSlowmoT = 0.5;
    this.zoomPunch = Math.max(this.zoomPunch, 0.05);
    this.addShake(0.35);
    // Pull all left XP and diamonds to the player (animated; collected on arrival in updatePickups).
    for (const pk of this.pickups) {
      if (pk.kind === 'heal') continue;
      pk.magnet = true;
      pk.t = Math.max(pk.t, 2.5); // already fast
    }
    // The last stage's final boss ends the run on the spot: no mopping up, no portal walk.
    if (this.stageIndex === STAGES_PER_LEVEL - 1) { this.declareVictory(); return; }
    const remaining = this.enemies.some((o) => o !== e && !o.dead);
    if (remaining) {
      this.phase = 'mopping';
      this.ui.showBanner('Boss defeated', 'Clear the remaining enemies');
    } else {
      this.openPortal();
    }
  }

  /** The level is won: count the clear, bank the floor loot and end the run on VICTORY. Idempotent. */
  private declareVictory(): void {
    if (this.victory) return;
    this.victory = true;
    if (!this.lab) this.clearLevel();
    const lost = this.bankFloorLoot();
    const notes = [this.clearNote, lost ? `${lost} item${lost > 1 ? 's' : ''} left behind, bag full` : null];
    this.gameOver(true, this.lab ? '' : notes.filter(Boolean).join(' · '));
  }

  /**
   * The run ends where the boss fell, so nothing on the floor should be lost: diamonds and coins are
   * taken, gear goes on (empty slot) or into the bag. XP orbs are skipped: a level-up would open cards.
   * Returns how many items didn't fit.
   */
  private bankFloorLoot(): number {
    const p = this.player;
    for (const pk of this.pickups) if (pk.kind !== 'heal' && pk.kind !== 'xp') this.collect(pk, false);
    let lost = 0;
    for (const g of this.groundItems) {
      const it = g.item;
      if (!p.gear[it.slot]) p.equip(it);
      else if (p.bag.length < BAG_SIZE) p.bag.push(it);
      else lost++;
      this.scene.remove(g.mesh);
      g.label.remove();
    }
    this.groundItems = [];
    return lost;
  }

  /** Puts the sealed portal on the floor, a walk away from the player. Idempotent. */
  private placePortal(): void {
    if (this.portal) return;
    const pos = this.findSpawnCell(8, 14, 1);
    this.portal = this.makePortal();
    this.portal.position.set(pos.x, this.world.floorY(pos.x, pos.z), pos.z);
    this.scene.add(this.portal);
    this.setPortalLook(false);
  }

  private openPortal(): void {
    if (this.phase === 'portal') return;
    this.phase = 'portal';
    this.placePortal(); // in case the boss phase was skipped (GM tools)
    const pos = this.portal!.position;
    this.portalOpen = true;
    this.portalArmed = false;
    this.setPortalLook(true);
    this.addShake(0.15);
    const last = this.stageIndex === STAGES_PER_LEVEL - 1;
    // Boss loot is always free. Drop it a short walk from the portal, so opening it never means
    // stepping into the ring by accident.
    const chestPos = this.chestSpotNear(pos.x, pos.z);
    this.dropChest(chestPos.x, chestPos.z, true);
    // Normally the last boss ends the run before a portal opens; this covers a boss-less last stage (GM).
    if (last) this.declareVictory();
    else this.ui.showBanner('Stage cleared', 'The portal is open');
  }

  /**
   * A floor cell 4–6 units from (x, z), on the same tier and with open floor around it.
   * Nearest to 5 units wins; falls back to any floor cell in the ring, then to the nearest cell.
   */
  private chestSpotNear(x: number, z: number): THREE.Vector3 {
    const w = this.world;
    const tier = w.levelAt(x, z);
    let best = -1, bestScore = Infinity;
    for (const c of w.cells) {
      const d = Math.hypot((c % w.n) + 0.5 - x, Math.floor(c / w.n) + 0.5 - z);
      if (d < 4 || d > 6) continue;
      // Off-tier or hugging rock costs more than being off the ideal distance.
      const score = Math.abs(d - 5) + (w.level[c] !== tier ? 4 : 0) + (w.hasClearance(c, 1) ? 0 : 2);
      if (score < bestScore) { bestScore = score; best = c; }
    }
    if (best < 0) return w.nearestCell(x + 4.5, z);
    return new THREE.Vector3((best % w.n) + 0.5, 0, Math.floor(best / w.n) + 0.5);
  }

  /** Sealed: dim grey ring, no beam. Open: map accent colour with the light beam. */
  private setPortalLook(open: boolean): void {
    const g = this.portal;
    if (!g) return;
    const accent = BIOMES[this.level.biome.a].accent;
    const [ring, disc, beam] = g.children as THREE.Mesh[];
    (ring.material as THREE.MeshBasicMaterial).color.set(open ? accent : 0x4a4e58);
    const dm = disc.material as THREE.MeshBasicMaterial;
    dm.color.set(open ? accent : 0x22252c);
    dm.opacity = open ? 0.35 : 0.6;
    beam.visible = open;
  }

  private makePortal(): THREE.Group {
    const g = new THREE.Group();
    const color = BIOMES[this.level.biome.a].accent;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.08, 4, 16), new THREE.MeshBasicMaterial({ color }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.05;
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.7, 16), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35 }));
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.04;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.6, 0.7, 3, 8, 1, true),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false }),
    );
    beam.position.y = 1.5;
    g.add(ring, disc, beam);
    return g;
  }

  private nextStage(): void {
    if (this.transitioning) return;
    this.transitioning = true;
    void this.ui.transition(() => {
      // Auto-collect anything left on the floor so leaving fast isn't punished.
      for (const pk of this.pickups) this.collect(pk, false);
      if (this.stageIndex >= STAGES_PER_LEVEL - 1) {
        this.transitioning = false;
        this.declareVictory();
        return;
      }
      this.stageIndex++;
      this.startStage();
      this.last = performance.now();
      this.transitioning = false;
    });
  }

  // ─── Projectiles & pickups ─────────────────────────────────
  private basicMat(color: number): THREE.MeshBasicMaterial {
    let m = this.matCache.get(color);
    if (!m) this.matCache.set(color, (m = new THREE.MeshBasicMaterial({ color })));
    return m;
  }

  spawnProjectile(
    x: number, y: number, z: number, dx: number, dz: number, speed: number, dmg: number,
    friendly: boolean, pierce: number, range: number, color: number, knock: number,
    geo: THREE.BufferGeometry, radius: number, explode = 0, heft = 0, style: TrailStyle | null = null, flyY = y,
    extra: ProjectileExtra = {},
  ): void {
    const mesh = new THREE.Mesh(geo, this.basicMat(color));
    if (extra.scale) mesh.scale.setScalar(extra.scale);
    mesh.position.set(x, y, z);
    mesh.rotation.y = Math.atan2(dx, dz);
    if (style) {
      if (style.halo > 0) mesh.add(this.fx.halo(color, style.halo, style.haloOpacity));
      if (style.core > 0) mesh.add(this.fx.halo(0xffffff, style.core, 0.6));
    }
    this.scene.add(mesh);
    this.projectiles.push({ mesh, vx: dx * speed, vz: dz * speed, dmg, friendly, pierce, life: range / speed, radius, hit: new Set(), knock, color, explode, heft, style, trail: 0, flyY, settle: Math.abs(y - flyY) / MUZZLE_SETTLE, src: extra.src, spell: extra.spell, onEnd: extra.onEnd, onHitPlayer: extra.onHitPlayer });
  }

  enemyShoot(x: number, y: number, z: number, dx: number, dz: number, speed: number, dmg: number, color: number, _src: Enemy, extra: ProjectileExtra = {}): void {
    this.spawnProjectile(x, y, z, dx, dz, speed * ENEMY_SHOT_SPEED, dmg, false, 0, 16, color, 0, this.geoOrb, 0.2, 0, 0, ENEMY_TRAIL, y, extra);
  }

  /** Glow trail + loose embers, one puff per `spacing` units travelled, so the line stays even at any speed or frame rate. */
  private projectileTrail(pr: Projectile, st: TrailStyle, dt: number): void {
    const pos = pr.mesh.position;
    if (st.spin) {
      pr.mesh.rotation.x += dt * 7 * st.spin;
      pr.mesh.rotation.z += dt * 5 * st.spin;
    }
    const sp = Math.hypot(pr.vx, pr.vz);
    if (sp === 0) return;
    const ux = pr.vx / sp, uz = pr.vz / sp;
    pr.trail -= sp * dt;
    let n = 0;
    while (pr.trail <= 0 && n++ < 12) {
      // -pr.trail is how far back along the path this puff belongs.
      v1.set(pos.x + ux * pr.trail, pos.y, pos.z + uz * pr.trail);
      pr.trail += st.spacing;
      this.fx.glow(v1, pr.color, st.size, st.life, st.opacity, 0.15);
      if (Math.random() < st.ember) this.fx.glow(v1, pr.color, st.size * 0.3, st.life * 1.4, 0.9, 1.4);
    }
    if (pr.trail <= 0) pr.trail = st.spacing;
  }

  private updateProjectiles(dt: number): void {
    const p = this.player;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      if (this.gmFrozen && !pr.friendly) continue; // hostile shots hang in the air, harmless
      const pos = pr.mesh.position;
      let kill = false;
      pr.life -= dt;
      pos.x += pr.vx * dt;
      pos.z += pr.vz * dt;
      if (pos.y !== pr.flyY) {
        // Ease down (or up) from the muzzle to the cruise height at a constant slope.
        const step = pr.settle * Math.hypot(pr.vx, pr.vz) * dt;
        pos.y = pos.y > pr.flyY ? Math.max(pr.flyY, pos.y - step) : Math.min(pr.flyY, pos.y + step);
      }
      if (pr.style) this.projectileTrail(pr, pr.style, dt);
      if (pr.life <= 0) kill = true;
      else if (this.world.topAt(pos.x, pos.z) > pos.y) {
        kill = true;
        this.fx.burst(pos, pr.color, 4, 2, 0.25);
      } else if (pr.friendly) {
        for (const e of this.enemies) {
          if (!e.active || pr.hit.has(e)) continue;
          const dx = e.pos.x - pos.x, dz = e.pos.z - pos.z, rr = e.radius + pr.radius + FRIENDLY_HIT_PAD;
          if (dx * dx + dz * dz > rr * rr) continue;
          pr.hit.add(e);
          const sp = Math.hypot(pr.vx, pr.vz);
          this.damageEnemy(e, pr.dmg, pr.vx / sp, pr.vz / sp, { knock: pr.knock, heft: pr.heft, src: pr.src, spell: pr.spell, ranged: true });
          if (pr.explode > 0) { kill = true; break; }
          if (pr.pierce-- <= 0) { kill = true; break; }
        }
      } else {
        const dx = p.pos.x - pos.x, dz = p.pos.z - pos.z, rr = p.radius + pr.radius;
        if (dx * dx + dz * dz < rr * rr && p.invuln <= 0) {
          this.damagePlayer(pr.dmg, null);
          pr.onHitPlayer?.();
          this.fx.burst(pos, pr.color, 8, 3, 0.35);
          kill = true;
        }
      }
      if (kill) {
        // Explosive shots detonate on a foe or a wall, not when they simply run out of range.
        if (pr.explode > 0 && pr.life > 0) {
          this.explode(pos.x, pr.flyY - PROJ_Y, pos.z, pr.explode, pr.dmg * 0.8, false);
          // Fireballs leave a lingering puff of smoke and a shower of embers.
          if (pr.src?.id === 'fireball') {
            this.fx.smoke(pos.clone(), 0, 1.2, 0, 0x241a17, 1.2, 0.9, 0.4, 2.2);
            this.fx.burst(pos.clone(), 0xffc46b, 10, 3.5, 0.5, 1.1);
          }
        }
        // Impact flash; shots that just run out of range fade quietly.
        if (pr.style && pr.life > 0) this.fx.glow(pos, pr.color, Math.max(1, pr.style.halo * 1.2), 0.18, 0.6, 0);
        pr.onEnd?.(pos.x, pos.z);
        this.scene.remove(pr.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private dropPickup(kind: PickupKind, x: number, z: number, value: number, scatter = 0.4): void {
    const geo = kind === 'xp' ? this.geoXp : kind === 'coin' ? this.geoCoin : kind === 'diamond' ? this.geoGem : this.geoHeal;
    const color = kind === 'xp' ? 0x4fc3ff : kind === 'coin' ? 0xffc84a : kind === 'diamond' ? 0x7fe9ff : 0xff4d6d;
    const mesh = new THREE.Mesh(geo, this.basicMat(color));
    // Halo is a child so it follows bobbing/magnet movement; sprites ignore the parent's spin.
    mesh.add(this.fx.halo(color, kind === 'xp' ? 0.75 : 1.2, kind === 'xp' ? 0.8 : 0.7));
    const px = x + (this.rng.next() - 0.5) * scatter, pz = z + (this.rng.next() - 0.5) * scatter;
    mesh.position.set(px, this.world.floorY(px, pz) + 0.3, pz);
    this.scene.add(mesh);
    this.pickups.push({ mesh, kind, value, t: this.rng.next() * 6, magnet: false });
  }

  private updatePickups(dt: number): void {
    const p = this.player;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      const pos = pk.mesh.position;
      pk.t += dt;
      const dx = p.pos.x - pos.x, dz = p.pos.z - pos.z;
      const d = Math.hypot(dx, dz);
      if (!pk.magnet && d < p.stats.pickupRadius * this.auras.pickupMul()) { pk.magnet = true; pk.t = 0; }
      if (pk.magnet) {
        const step = Math.min(d, (6 + pk.t * 30) * dt);
        pos.x += (dx / (d || 1)) * step;
        pos.z += (dz / (d || 1)) * step;
        pos.y += (p.y + 0.5 - pos.y) * Math.min(1, dt * 10);
      } else {
        pos.y = this.world.floorY(pos.x, pos.z) + 0.3 + Math.sin(pk.t * 3) * 0.08;
      }
      pk.mesh.rotation.y += dt * 3;
      // TODO(human): pulse the halo — pk.mesh.children[0] is the glow sprite (base scale set in dropPickup).
      if (d < 0.45) {
        this.collect(pk, true);
        this.scene.remove(pk.mesh);
        this.pickups.splice(i, 1);
      }
    }
  }

  private collect(pk: Pickup, show: boolean): void {
    const p = this.player;
    if (pk.kind !== 'heal') {
      if (show) {
        // Launch the HUD fly-in from the pickup's screen position (it is at the player by now). Done before
        // gaining, so an orb that triggers a level-up is already counted as in flight.
        v1.copy(pk.mesh.position).project(this.camera);
        const sx = ((v1.x + 1) / 2) * innerWidth, sy = ((1 - v1.y) / 2) * innerHeight;
        if (pk.kind === 'xp') this.ui.flyPickup('xp', sx, sy, pk.value * this.xpMul()); // what gainXp actually adds
        else for (let i = 0; i < pk.value; i++) this.ui.flyPickup(pk.kind, sx, sy, 1);
      }
      if (pk.kind === 'xp') { this.gainXp(pk.value); if (!this.lab) { this.meta.records.orbs++; this.checkChallenges(); } }
      else if (pk.kind === 'coin') this.coins += pk.value;
      else this.addCurrency({ metal: 0, diamonds: pk.value });
    }
    else {
      const before = p.hp;
      p.heal(pk.value);
      if (show) {
        this.fx.number(v1.set(p.pos.x, p.y + 1.4, p.pos.z), `+${Math.round(pk.value)}`, '#5cff8a');
        // What actually landed (heal caps at max HP), so a full-health pickup doesn't claim "+20".
        this.ui.toastHeal(p.hp - before, p.hp, p.stats.maxHp);
      }
    }
  }


  // ─── Gear on the floor ─────────────────────────────────────
  /** Rolls an item for the current depth and drops it near (x, z). */
  private dropLoot(source: LootSource, x: number, z: number, rarity?: Item['rarity']): void {
    this.scatterItem(rollItem(source, this.depth + 1, this.player.weapon.id, () => this.rng.next(), { rarity }), x, z);
  }

  /** One of the three set pieces this level drops (levels.ts setSlots), at the stage's item level. */
  private dropSetPiece(x: number, z: number): void {
    const lvl = this.level;
    this.scatterItem(rollSetItem(lvl.set.id, this.rng.pick(lvl.setSlots), this.depth + 1, () => this.rng.next()), x, z);
  }

  private scatterItem(item: Item, x: number, z: number): void {
    const a = this.rng.next() * Math.PI * 2, r = 0.6 + this.rng.next() * 1.2;
    const c = this.world.nearestCell(x + Math.cos(a) * r, z + Math.sin(a) * r);
    this.placeGroundItem(item, c.x, c.z);
  }

  private placeGroundItem(item: Item, x: number, z: number): void {
    const color = new THREE.Color(RARITY_COLOR[item.rarity]);
    const g = new THREE.Group();
    const gem = new THREE.Mesh(this.geoGem, this.basicMat(color.getHex()));
    gem.scale.setScalar(1.6);
    gem.position.y = 0.45;
    g.add(gem);
    gem.add(this.fx.halo(color.getHex(), 1.4, 0.6));
    // Rares, set pieces and legendaries throw a light beam so they read from across the screen.
    if (item.rarity === 'rare' || item.rarity === 'legendary' || item.rarity === 'set') {
      const h = item.rarity === 'rare' ? 3 : 5;
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.06, 0.16, h, 8, 1, true),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
      );
      beam.position.y = h / 2;
      g.add(beam);
    }
    g.position.set(x, this.world.floorY(x, z), z);
    this.scene.add(g);
    const label = document.createElement('div');
    label.className = `loot-label ${item.rarity}`;
    label.innerHTML = `${itemIcon(item, 16)}<span><b>${item.name}</b><small>${itemKind(item)}</small></span>`;
    document.body.appendChild(label);
    this.groundItems.push({ item, mesh: g, label, t: this.rng.next() * 6, warned: false });
  }

  /** Walk over gear to take it: an empty slot puts it on, otherwise it goes to the bag. */
  private updateGroundItems(dt: number): void {
    const p = this.player;
    for (let i = this.groundItems.length - 1; i >= 0; i--) {
      const g = this.groundItems[i];
      g.t += dt;
      const gem = g.mesh.children[0];
      gem.rotation.y += dt * 2;
      gem.position.y = 0.45 + Math.sin(g.t * 2.5) * 0.08;
      const d = Math.hypot(p.pos.x - g.mesh.position.x, p.pos.z - g.mesh.position.z);
      if (d > 0.9 || Math.abs(p.y - g.mesh.position.y) > 1.2) { g.warned = false; continue; }
      const it = g.item, color = RARITY_COLOR[it.rarity];
      if (!p.gear[it.slot]) {
        p.equip(it);
        this.fx.number(v1.set(p.pos.x, p.y + 1.7, p.pos.z), `Equipped ${it.name}`, color);
        this.ui.toastItem(it, true);
      } else if (p.bag.length < BAG_SIZE) {
        p.bag.push(it);
        this.fx.number(v1.set(p.pos.x, p.y + 1.7, p.pos.z), it.name, color);
        this.ui.flashBag(p.bag.length);
        this.ui.toastItem(it, false);
      } else {
        if (!g.warned) this.fx.number(v1.set(p.pos.x, p.y + 1.7, p.pos.z), 'Bag full (I)', '#ff8080');
        g.warned = true;
        continue;
      }
      this.syncStash();
      this.fx.burst(v1.set(g.mesh.position.x, g.mesh.position.y + 0.5, g.mesh.position.z), new THREE.Color(color).getHex(), 14, 3, 0.5);
      this.scene.remove(g.mesh);
      g.label.remove();
      this.groundItems.splice(i, 1);
    }
  }

  /** Item names float over their drops (DOM, like chest labels). */
  private layoutLootLabels(): void {
    const show = this.state === 'playing';
    for (const g of this.groundItems) {
      if (!show) { g.label.style.display = 'none'; continue; }
      v1.set(g.mesh.position.x, g.mesh.position.y + 1.1, g.mesh.position.z).project(this.camera);
      const behind = v1.z > 1;
      g.label.style.display = behind ? 'none' : '';
      if (behind) continue;
      const x = Math.round(((v1.x + 1) / 2) * innerWidth);
      const y = Math.round(((1 - v1.y) / 2) * innerHeight);
      g.label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    }
  }

  // ─── Inventory ─────────────────────────────────────────────
  private openInventory(): void {
    this.state = 'inventory';
    this.ui.clearPointers();
    this.renderInventory();
  }

  private renderInventory(): void {
    this.ui.showInventory(this.player, {
      equip: (i) => {
        const p = this.player, it = p.bag[i];
        if (!it) return;
        if (it.slot === 'weapon' && it.weapon !== p.weapon.id) return;
        p.bag.splice(i, 1);
        const old = p.equip(it);
        if (old && !old.basic) p.bag.splice(i, 0, old);
        this.syncStash();
        this.renderInventory();
      },
      unequip: (slot: Slot) => {
        const p = this.player;
        if (p.bag.length >= BAG_SIZE) return;
        const old = p.unequip(slot);
        if (old) p.bag.push(old);
        this.syncStash();
        this.renderInventory();
      },
      discard: (i) => {
        if (!this.player.bag[i]) return;
        this.player.bag.splice(i, 1);
        this.syncStash();
        this.renderInventory();
      },
      disenchant: (i) => {
        const it = this.player.bag[i];
        if (!it) return;
        this.player.bag.splice(i, 1);
        this.addCurrency(disenchantYield(it));
        this.syncStash();
        this.renderInventory();
      },
      close: () => this.closeInventory(),
    }, { coins: this.coins, diamonds: this.meta.diamonds, metal: this.meta.metal }, (it) => it.slot === 'weapon' && it.weapon !== this.player.weapon.id ? 'Different weapon: equip it in camp before a run' : null,
    ENEMIES.grunt.damage * this.dmgScale);
  }

  private closeInventory(): void {
    this.ui.hideInventory();
    this.state = 'playing';
    this.last = performance.now();
  }

  // ─── Chests ────────────────────────────────────────────────
  /** Names whatever the cursor rests on: HUD first, then chests, pickups, shrines, totems, the portal and foes. */
  private updateHoverTip(dt: number): void {
    const t: WorldTarget[] = [];
    const at = (o: THREE.Vector3, dy: number) => o.clone().setY(o.y + dy);
    for (const c of this.chests) {
      const cost = this.nextChestCost;
      t.push({ id: c, pos: at(c.mesh.position, 0.45), radius: 0.8, priority: 0.3, tip: (): Tip => c.free
        ? { name: 'Loot chest', color: '#ffe680', desc: 'Free. Walk onto it to pick a card.' }
        : { name: c.locked ? 'Locked chest' : 'Chest', color: c.locked ? '#c9c9c9' : '#ffc84a',
          desc: `Walk onto it to pick a card. Costs ${cost} coins (you have ${this.coins}).` } });
    }
    const PICKUP: Record<PickupKind, Tip> = {
      xp: { name: 'Experience orb', color: '#4fc3ff', desc: 'Fills your XP bar. Fill it to level up.' },
      heal: { name: 'Health orb', color: '#ff4d6d', desc: 'Restores some health.' },
      coin: { name: 'Coin', color: '#ffc84a', desc: 'Run currency for chests. Lost when the run ends.' },
      diamond: { name: 'Diamond', color: '#7fe9ff', desc: 'Kept between runs. Spend it at the forge in camp.' },
    };
    for (const pk of this.pickups) t.push({ id: pk, pos: pk.mesh.position, radius: 0.45, tip: () => PICKUP[pk.kind] });
    for (const g of this.groundItems) {
      t.push({ id: g, pos: at(g.mesh.position, 0.3), radius: 0.6, priority: 0.2, tip: () => ({
        name: g.item.name, color: RARITY_COLOR[g.item.rarity], desc: `${g.item.setId !== undefined ? `${SETS[g.item.setId].name} set` : g.item.rarity} ${g.item.slot}. Walk over it to pick it up.` }) });
    }
    for (const s of this.shrines) {
      t.push({ id: s, pos: at(s.pos, 0.9), radius: 1.1, priority: 0.2, tip: () => ({ name: 'Charge shrine', color: '#c792ff',
        desc: `Stand in its circle until it fills: a free card pick, but foes get +${Math.round(SHRINE_CURSE * 100)}% HP and damage for the run. ${Math.round(s.charge * 100)}% charged.` }) });
    }
    for (const tm of this.totems) {
      t.push({ id: tm, pos: at(tm.pos, 0.8), radius: 0.7, priority: 0.2, tip: () => ({ name: 'Healing totem', color: '#5cff8a', desc: 'Walk into it to heal.' }) });
    }
    if (this.portal) {
      const open = this.portalOpen;
      t.push({ id: this.portal, pos: at(this.portal.position, 1), radius: 1.3, tip: () => ({ name: open ? 'Portal' : 'Sealed portal', color: '#7fe9ff',
        desc: open ? 'Walk in to go to the next stage.' : 'Opens once the boss and every foe are dead.' }) });
    }
    // Regular mobs only while not attacking: the cursor is the aim, so it sits on foes all fight long.
    const calm = !this.input.mouseDown;
    for (const e of this.enemies) {
      const big = e.def.boss || e.elite;
      if (!big && !calm) continue;
      t.push({ id: e, pos: e.pos.clone().setY(e.y + e.def.height * e.size * 0.5), radius: Math.max(0.45, e.radius * e.size), priority: big ? 0.1 : 0,
        tip: () => ({ name: e.def.boss ? e.def.name : e.elite ? `Elite ${e.def.name}` : e.def.name, color: e.def.boss || e.elite ? '#ffd23f' : '#ff8a8a',
          desc: `${Math.ceil(e.hp)} / ${Math.ceil(e.maxHp)} HP${e.def.boss ? '' : e.elite ? '. Tougher; drops a free loot chest.' : ''}` }) });
    }
    // Screen pixels per world unit at the player's depth, so hover reach matches object size at any zoom.
    const p = this.player;
    v1.set(p.pos.x, p.y, p.pos.z).project(this.camera);
    v2.setFromMatrixColumn(this.camera.matrixWorld, 0).add(v3.set(p.pos.x, p.y, p.pos.z)).project(this.camera);
    const pxPerUnit = Math.hypot((v2.x - v1.x) * 0.5 * innerWidth, (v2.y - v1.y) * 0.5 * innerHeight);
    this.hoverTip.update(dt, this.input.mouseX, this.input.mouseY, this.camera, t, pxPerUnit);
  }

  /** Spawns a chest. Ambient chests (free = false) charge coins; boss and elite loot opens for free. */
  private dropChest(x: number, z: number, free = false): void {
    const c = this.world.nearestCell(x, z);
    const g = new THREE.Group();
    const gold = new THREE.MeshLambertMaterial({ color: 0xd9a521 });
    const trim = new THREE.MeshBasicMaterial({ color: 0xffe680 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.64, 0.77), gold);
    base.position.y = 0.32;
    base.castShadow = true;
    const band = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.13, 0.8), trim);
    band.position.y = 0.48;
    // Lid pivots on its back edge.
    const lid = new THREE.Group();
    lid.position.set(0, 0.64, -0.385);
    const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.26, 0.8), gold);
    lidMesh.position.set(0, 0.13, 0.4);
    lidMesh.castShadow = true;
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.22, 0.06), trim);
    lock.position.set(0, 0.06, 0.8);
    lid.add(lidMesh, lock);
    g.add(base, band, lid);
    // Like foes: join the ghost layer and mark stencil 1 where visible, so the gold
    // ghost only fills pixels a wall hides, not the lid covering the chest's own body.
    for (const m of [gold, trim]) {
      m.stencilWrite = true; m.stencilRef = 1; m.stencilFunc = THREE.AlwaysStencilFunc; m.stencilZPass = THREE.ReplaceStencilOp;
    }
    g.traverse((o) => o.layers.enable(CHEST_GHOST_LAYER));
    const fx = c.x;
    const fz = c.z;
    g.position.set(fx, this.world.floorY(fx, fz), fz);
    g.userData.baseX = fx;
    g.userData.baseZ = fz;
    g.userData.faceYaw = (this.rng.next() - 0.5) * 0.7; // small random offset so not perfectly camera-locked
    g.userData.hopRate = 1.4 + this.rng.next() * 0.8; // hops per second
    g.userData.hopAmpX = 0.1 + this.rng.next() * 0.06; // side step, well inside the chest's own width
    this.scene.add(g);
    const label = document.createElement('div');
    label.className = `chest-cost ${free ? 'free' : ''}`;
    label.textContent = free ? 'FREE' : `${this.nextChestCost}`;
    document.body.appendChild(label);
    this.chests.push({ mesh: g, lid, t: 0, free, warned: false, label, hopT: 0, locked: false, gold, trim });
  }

  get nextChestCost(): number {
    return chestCost(this.chestsOpened);
  }

  private updateChests(dt: number): void {
    const p = this.player;
    const cost = this.nextChestCost;
    for (let i = this.chests.length - 1; i >= 0; i--) {
      const ch = this.chests[i];
      ch.t += dt;
      const baseX = ch.mesh.userData.baseX as number;
      const baseZ = ch.mesh.userData.baseZ as number;
      const floorY = this.world.floorY(baseX, baseZ);
      // Face camera (not exactly): yaw toward camera + small stored offset.
      const yaw = Math.atan2(this.camera.position.x - baseX, this.camera.position.z - baseZ) + (ch.mesh.userData.faceYaw as number);
      ch.mesh.rotation.y = yaw;
      const locked = !ch.free && this.coins < cost;
      if (locked !== ch.locked) {
        ch.locked = locked;
        ch.gold.color.setHex(locked ? 0x6b6760 : 0xd9a521);
        ch.trim.color.setHex(locked ? 0x8f8b84 : 0xffe680);
        ch.hopT = 0; // next hop starts from rest, no snap
        // Swap the see-through-walls glow: gold when it can be opened, grey when not.
        ch.mesh.traverse((o) => {
          if (locked) { o.layers.disable(CHEST_GHOST_LAYER); o.layers.enable(LOCKED_CHEST_GHOST_LAYER); }
          else { o.layers.disable(LOCKED_CHEST_GHOST_LAYER); o.layers.enable(CHEST_GHOST_LAYER); }
        });
      }
      if (locked) {
        // Static rest pose: no hop, no lean, lid shut, no glint.
        ch.mesh.position.set(baseX, floorY, baseZ);
        ch.mesh.rotation.z = 0;
        ch.lid.rotation.x = 0;
      } else {
        // Happy hop, foot to foot along the chest's own sideways axis.
        // Each hop n lands at +amp (even n) or -amp (odd n); the first leaves from centre.
        ch.hopT += dt * (ch.mesh.userData.hopRate as number);
        const n = Math.floor(ch.hopT);
        const e = 0.5 - 0.5 * Math.cos(Math.PI * (ch.hopT - n)); // ease-in-out over one hop
        const amp = ch.mesh.userData.hopAmpX as number;
        const to = n % 2 === 0 ? amp : -amp;
        const from = n === 0 ? 0 : -to;
        const side = from + (to - from) * e;
        const up = Math.sin(Math.PI * e) * 0.32; // highest mid-air, over the centre
        // Chest-local +X in world space for this yaw.
        ch.mesh.position.set(baseX + Math.cos(yaw) * side, floorY + up, baseZ - Math.sin(yaw) * side);
        ch.mesh.rotation.z = -(side / amp) * 0.12; // lean onto the foot it lands on
        ch.lid.rotation.x = -0.1 * Math.sin(Math.PI * e); // lid lifts in the air, shuts on landing
        // Paid chests glint gold; free loot glints pale gold.
        const glint = ch.free ? 0xffe680 : 0xffc84a;
        if (Math.floor(ch.t * 3) % 2 === 0 && this.rng.chance(dt * 8)) {
          this.fx.burst(v1.set(ch.mesh.position.x, ch.mesh.position.y + 0.6, ch.mesh.position.z), glint, 1, 1, 0.5);
        }
      }
      if (!ch.free) {
        const canAfford = this.coins >= cost;
        ch.label.innerHTML = `${canAfford ? '<span class="mark ok">✓</span>' : '<span class="mark no">✗</span>'} <span class="cost">● ${cost}</span>`;
        ch.label.classList.toggle('afford', canAfford);
        ch.label.classList.toggle('cant', !canAfford);
      } else {
        ch.label.innerHTML = '<span class="mark ok">✓</span> <span class="cost">FREE</span>';
        ch.label.classList.toggle('afford', true);
        ch.label.classList.remove('cant');
      }
      const near = Math.hypot(p.pos.x - ch.mesh.position.x, p.pos.z - ch.mesh.position.z) < 1.2;
      if (!near) { ch.warned = false; continue; }
      if (!ch.free) {
        if (this.coins < cost) {
          if (!ch.warned) {
            ch.warned = true;
            this.fx.number(v1.set(ch.mesh.position.x, ch.mesh.position.y + 1.1, ch.mesh.position.z), `${this.coins}/${cost} coins`, '#ffc84a');
          }
          continue;
        }
        this.coins -= cost;
        this.chestsOpened++;
        // remaining paid chests become priced by the new cost
        const next = this.nextChestCost;
        for (const other of this.chests) if (other !== ch && !other.free) {
          const otherCan = this.coins >= next;
          other.label.innerHTML = `${otherCan ? '<span class="mark ok">✓</span>' : '<span class="mark no">✗</span>'} <span class="cost">● ${next}</span>`;
          other.label.classList.toggle('afford', otherCan);
          other.label.classList.toggle('cant', !otherCan);
        }
      }
      this.fx.burst(v1.set(ch.mesh.position.x, ch.mesh.position.y + 0.5, ch.mesh.position.z), 0xffd23f, 40, 6, 0.8);
      this.scene.remove(ch.mesh);
      ch.label.remove();
      this.chests.splice(i, 1);
      this.openChest();
      return; // card screen is up; the rest can wait a frame
    }
  }

  /** Projects chest cost labels to screen space (DOM, so they stay crisp). */
  private layoutChestLabels(): void {
    const show = this.state === 'playing' || this.state === 'paused' || this.state === 'levelup' || this.state === 'gm' || this.state === 'exit';
    for (const ch of this.chests) {
      if (!show) { ch.label.style.display = 'none'; continue; }
      v1.set(ch.mesh.position.x, ch.mesh.position.y + 1.15, ch.mesh.position.z).project(this.camera);
      const behind = v1.z > 1;
      ch.label.style.display = behind ? 'none' : '';
      if (behind) continue;
      const x = Math.round(((v1.x + 1) / 2) * innerWidth);
      const y = Math.round(((1 - v1.y) / 2) * innerHeight);
      ch.label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
    }
  }

  /**
   * Three cards for a chest or a level-up. A chest reserves one slot for a weapon upgrade
   * (while any weapon can still level), so weapons keep pace with the stat cards; a level-up
   * offers stat cards only.
   */
  private rollChestOffer(weaponSlot = true): CardDef[] {
    const p = this.player;
    const rand = () => this.rng.next();
    const ups = weaponSlot ? weaponUpgradeCards(p) : [];
    let offer = !ups.length ? rollCardOffer(availableCards(p), 3, rand, p) : rollCardOffer(availableCards(p), 2, rand, p);
    if (ups.length) offer.splice(this.rng.int(0, offer.length), 0, this.rng.pick(ups));
    // A duo the hero just unlocked always shows up, so building toward one pays off visibly.
    const duos = availableDuos(p).filter((d) => !offer.includes(d));
    if (duos.length && !offer.some((c) => c.requires)) {
      const slot = offer.findIndex((c) => !c.id.startsWith(WEAPON_UP_PREFIX));
      offer = [...offer];
      offer.splice(slot < 0 ? offer.length : slot, slot < 0 ? 0 : 1, this.rng.pick(duos));
    }
    return offer.slice(0, 3);
  }

  /** A chest is a free pick of three cards. */
  private openChest(title = 'Chest'): void {
    const p = this.player;
    const offer = this.rollChestOffer();
    if (!offer.length) { p.heal(p.stats.maxHp * 0.5); return; }
    this.offer = offer;
    this.offerSource = 'chest';
    this.state = 'levelup';
    this.ui.clearPointers();
    this.ui.showCards(this.offer, p, (i) => this.pickCard(i), () => this.reroll(), false, title, true, this.rerollPrice());
  }

  // ─── Charge shrines ────────────────────────────────────────
  private updateShrines(dt: number): void {
    if (!this.gmFrozen && this.phase === 'clearing' && this.shrinesLeft > 0 && (this.shrineTimer -= dt) <= 0) {
      this.shrinesLeft--;
      // Far by walking path: getting there and holding the circle is the cost.
      const c = this.findSpawnCell(14, 28, 2);
      const s = new Shrine(c.x, this.world.floorY(c.x, c.z), c.z);
      this.scene.add(s.group);
      this.shrines.push(s);
      this.ui.showBanner('A shrine awakens', `Hold its circle: a free card, foes +${Math.round(SHRINE_CURSE * 100)}% for the run`, 2);
    }
    const p = this.player;
    for (let i = this.shrines.length - 1; i >= 0; i--) {
      const s = this.shrines[i];
      const inside = Math.hypot(p.pos.x - s.pos.x, p.pos.z - s.pos.z) < SHRINE_RADIUS && Math.abs(p.y - s.pos.y) < LEVEL_H * 1.5;
      if (inside && !s.done && this.rng.chance(dt * 12)) this.fx.burst(v1.set(s.pos.x, s.pos.y + 1, s.pos.z), SHRINE_COLOR, 1, 2, 0.4);
      if (!s.update(dt, inside)) continue;
      this.run.curses++;
      this.fx.burst(v1.set(s.pos.x, s.pos.y + 1, s.pos.z), SHRINE_COLOR, 40, 5, 0.8);
      this.fx.ring(s.pos.x, s.pos.y + 0.05, s.pos.z, SHRINE_RADIUS + 0.4, SHRINE_COLOR, 0.5);
      this.addShake(0.3);
      this.scene.remove(s.group);
      s.dispose();
      this.shrines.splice(i, 1);
      this.ui.showBanner('The shrine answers', `Curse ×${this.run.curses}: foes +${Math.round(SHRINE_CURSE * 100 * this.run.curses)}%`, 1.6);
      if (this.state === 'playing') this.openChest('Shrine');
    }
  }

  // ─── Healing totems ────────────────────────────────────────
  private updateTotems(dt: number): void {
    // Totems keep coming through the boss fight, but not once the stage is won.
    if (!this.gmFrozen && this.phase !== 'portal' && this.totems.length < TOTEM_MAX && (this.totemTimer -= dt) <= 0) {
      this.totemTimer = TOTEM_INTERVAL * this.rng.range(0.8, 1.2);
      this.spawnTotem();
    }
    const p = this.player;
    for (let i = this.totems.length - 1; i >= 0; i--) {
      const t = this.totems[i];
      t.update(dt);
      if (Math.hypot(p.pos.x - t.pos.x, p.pos.z - t.pos.z) > TOTEM_REACH) continue;
      if (Math.abs(p.y - t.pos.y) > LEVEL_H * 1.5) continue; // standing on a ledge above it doesn't count
      const amount = totemHeal(p);
      p.heal(amount);
      this.fx.number(v1.set(p.pos.x, p.y + 1.4, p.pos.z), `+${Math.round(amount)}`, '#5cff8a');
      this.fx.burst(v1.set(t.pos.x, t.pos.y + 1, t.pos.z), TOTEM_COLOR, 30, 4, 0.7);
      this.fx.ring(t.pos.x, t.pos.y + 0.05, t.pos.z, 1.6, TOTEM_COLOR, 0.4);
      this.scene.remove(t.group);
      t.dispose();
      this.totems.splice(i, 1);
    }
  }

  private spawnTotem(): void {
    // Mid-distance by walking path: far enough to be a detour, close enough to reach.
    const c = this.findSpawnCell(8, 24);
    const t = new Totem(c.x, this.world.floorY(c.x, c.z), c.z);
    this.scene.add(t.group);
    this.totems.push(t);
    this.fx.burst(v1.set(c.x, t.pos.y + 0.6, c.z), TOTEM_COLOR, 16, 3, 0.6);
  }

  private updateRadar(dt: number): void {
    const p = this.player, b = this.blips;
    b.length = 0;
    for (const e of this.enemies) {
      if (e.dead) continue;
      const kind = e.def.boss ? 'boss' : e.elite ? 'elite' : 'foe';
      b.push({ x: e.pos.x, z: e.pos.z, kind, dy: Math.round((e.y - p.y) / LEVEL_H) });
    }
    for (const t of this.totems) b.push({ x: t.pos.x, z: t.pos.z, kind: 'totem' });
    for (const s of this.shrines) b.push({ x: s.pos.x, z: s.pos.z, kind: 'shrine' });
    if (this.portal) b.push({ x: this.portal.position.x, z: this.portal.position.z, kind: this.portalOpen ? 'portal' : 'portalSealed' });
    this.radar.draw(dt, p.pos.x, p.pos.z, p.aim.x, p.aim.z, b);
    this.updateEdgePointers();
  }

  /** Screen-edge arrows for off-screen heals, chests and the boss. */
  private updateEdgePointers(): void {
    this.camera.updateMatrixWorld();
    const p = this.player;
    const w = innerWidth, h = innerHeight;
    // The HUD clearances below are desktop px; on landscape phones the HUD is zoomed to 0.62 (style.css),
    // so shrink them with it, or they eat most of a ~390px-tall screen.
    const s = this.phoneHud.matches ? 0.62 : 1;
    const margin = 44 * s;
    // Keep arrows out of HUD: top bar, bottom bars, and radar at bottom-left.
    const right = w - margin;
    const top = 110 * s;
    const bottom = h - 150 * s;
    const ptrs: EdgePointer[] = [];
    const cx = w * 0.5, cy = h * 0.5;

    const push = (wx: number, wy: number, wz: number, kind: EdgePointer['kind'], ready?: boolean, bossTier?: EdgePointer['bossTier']): void => {
      const dist = Math.hypot(wx - p.pos.x, wz - p.pos.z);
      v1.set(wx, wy, wz).project(this.camera);
      const behind = v1.z > 1;
      const sx = (v1.x * 0.5 + 0.5) * w;
      const sy = (-v1.y * 0.5 + 0.5) * h;
      // Radar sits bottom-left; give it extra clearance only in that corner.
      const left = sy > h - 260 * s ? 250 * s : margin;
      const onScreen = !behind && v1.z > -1 && sx >= left && sx <= right && sy >= top && sy <= bottom;
      if (onScreen) return;

      let vx = sx - cx;
      let vy = sy - cy;
      if (behind) { vx = -vx; vy = -vy; }
      if (Math.abs(vx) < 0.001 && Math.abs(vy) < 0.001) { vx = 0; vy = -1; }
      const len = Math.hypot(vx, vy);
      vx /= len; vy /= len;

      // Intersect ray from center with the safe rectangle.
      const minX = left - cx, maxX = right - cx, minY = top - cy, maxY = bottom - cy;
      let t = Infinity;
      if (vx > 0) t = Math.min(t, maxX / vx);
      if (vx < 0) t = Math.min(t, minX / vx);
      if (vy > 0) t = Math.min(t, maxY / vy);
      if (vy < 0) t = Math.min(t, minY / vy);
      if (!Number.isFinite(t)) t = 0;
      ptrs.push({ x: cx + vx * t, y: cy + vy * t, angle: Math.atan2(vy, vx), dist: Math.round(dist), kind, ready, bossTier });
    };

    for (const t of this.totems) push(t.pos.x, t.pos.y + 0.9, t.pos.z, 'heal');
    for (const s of this.shrines) push(s.pos.x, s.pos.y + 0.9, s.pos.z, 'shrine');
    for (const c of this.chests) push(c.mesh.position.x, c.mesh.position.y + 0.5, c.mesh.position.z, 'chest', c.free || this.coins >= this.nextChestCost);
    if (this.portal && this.portalOpen) push(this.portal.position.x, this.portal.position.y + 0.5, this.portal.position.z, 'portal');
    for (const b of this.bosses) if (!b.dead) push(b.pos.x, b.y + 1.2, b.pos.z, 'boss', undefined, b.def.kind === 'warden' ? 'elite' : 'boss');

    // Every arrow is shown, overlaps included. List order is paint order (later = on top):
    // far before near, bosses over the rest, and the portal always last.
    const layer = (k: EdgePointer['kind']) => (k === 'portal' ? 2 : k === 'boss' ? 1 : 0);
    ptrs.sort((a, b) => layer(a.kind) - layer(b.kind) || b.dist - a.dist);
    this.ui.updatePointers(ptrs);
  }

  // ─── Leveling ──────────────────────────────────────────────
  /** Everything that scales an XP orb: Wisdom and the Rune Well aura. */
  private xpMul(): number {
    return this.player.stats.xpMult * this.auras.xpMul();
  }

  private gainXp(v: number): void {
    if (this.lab) return; // no level-up screens on the showcase page
    const p = this.player;
    const amt = v * this.xpMul();
    p.xp += amt;
    this.run.xp += amt;
    while (p.xp >= xpToLevel(p.level)) {
      p.xp -= xpToLevel(p.level);
      p.level++;
      const gain = applyLevelGrowth(p.stats, p.level);
      p.hp += gain; // the new max HP comes filled, not empty
      this.pendingLevelUps++;
      this.ui.toastLevel(p.level, gain);
      p.celebrateLevel();
      this.fx.burst(v1.set(p.pos.x, p.y + 0.6, p.pos.z), 0xffd23f, 28, 5, 0.7);
      this.fx.ring(p.pos.x, p.y + 0.05, p.pos.z, 2.2, 0xffd23f, 0.5);
    }
  }

  /**
   * Resolves one queued level-up with a pick of three stat cards. Several queued at once open
   * one after another: pickCard drops back to 'playing' and the next frame opens the next.
   */
  private openLevelUp(): void {
    const p = this.player;
    this.pendingLevelUps--;
    const offer = this.rollChestOffer(false);
    // Every stat maxed: the level-up still celebrates (gainXp), there's just nothing to pick.
    if (!offer.length) { this.pendingLevelUps = 0; return; }
    this.offer = offer;
    this.offerSource = 'level';
    this.state = 'levelup';
    this.ui.clearPointers();
    this.ui.showCards(this.offer, p, (i) => this.pickCard(i), () => this.reroll(), false, undefined, true, this.rerollPrice());
  }

  private pickCard(i: number): void {
    const card = this.offer[i];
    if (!card || this.state !== 'levelup') return;
    const p = this.player;
    this.applyCard(card);
    // A weapon that just reached a spell level picks its spell right away, on the same screen.
    if (card.id.startsWith(WEAPON_UP_PREFIX)) {
      const w = WEAPONS[card.id.slice(WEAPON_UP_PREFIX.length) as WeaponId];
      const picks = spellCards(p, w.id, p.levelOf(w));
      if (picks.length) {
        this.offer = picks;
        this.offerSource = 'spell';
        const slot = p.levelOf(w) === 3 ? 'active' : 'passive';
        this.ui.showCards(picks, p, (j) => this.pickCard(j), () => {}, false, `${w.name} · ${slot} spell`, false);
        return;
      }
    }
    this.ui.hideCards();
    this.state = 'playing';
    this.last = performance.now();
  }

  /** Takes a card and unlocks its aura when that maxes it. Shared by level-ups, chests and the GM panel. */
  private applyCard(card: CardDef): void {
    const p = this.player;
    takeCard(p, card);
    const aura = AURA_FOR_CARD[card.id];
    if (aura && (p.cardStacks.get(card.id) ?? 0) >= card.maxStacks && this.auras.unlock(aura)) {
      this.ui.showBanner(AURA_INFO[aura].name, AURA_INFO[aura].desc);
    }
  }

  private rerollPrice(): RerollPrice {
    const p = this.player;
    return { free: p.rerolls, cost: rerollCost(p.boughtRerolls), coins: this.coins };
  }

  /** Spends a free reroll if any are left, otherwise run coins (price climbs with each one bought). */
  private reroll(): void {
    const p = this.player;
    if (this.state !== 'levelup' || this.offerSource === 'spell') return;
    if (p.rerolls > 0) p.rerolls--;
    else {
      const cost = rerollCost(p.boughtRerolls);
      if (this.coins < cost) return;
      this.coins -= cost;
      p.boughtRerolls++;
      this.updateHud(); // the HUD doesn't redraw behind the cards, so show the spent coins now
    }
    if (this.offerSource === 'chest') {
      this.offer = this.rollChestOffer();
      this.ui.showCards(this.offer, p, (i) => this.pickCard(i), () => this.reroll(), false, 'Chest', true, this.rerollPrice());
    } else {
      this.offer = this.rollChestOffer(false);
      this.ui.showCards(this.offer, p, (i) => this.pickCard(i), () => this.reroll(), false, undefined, true, this.rerollPrice());
    }
  }

  private spellHud(): { name: string; ready: number; weapon: WeaponId } | null {
    const p = this.player, id = p.spellPicks.get(p.weapon.id)?.active;
    if (!id) return null;
    const def = SPELL_BY_ID[id];
    return { name: def.name, ready: 1 - this.spells.cooldownLeft(p.weapon) / (def.cd ?? 1), weapon: p.weapon.id };
  }

  private updateHud(): void {
    const p = this.player;
    this.ui.setBag(p.bag.length);
    this.ui.updateHud({
      level: p.level,
      xp: p.xp,
      xpNeed: xpToLevel(p.level),
      where: this.whereLabel,
      stage: this.stageIndex,
      stages: STAGES_PER_LEVEL,
      phase: this.phase,
      timeLeft: Math.max(0, this.stage.waveTime - this.stageT),
      coins: this.coins,
      diamonds: this.meta.diamonds,
      metal: this.meta.metal,
      chestCost: this.nextChestCost,
      auras: [...this.auras.active],
      resonance: this.setFx.resonant.flatMap((r, i) => (r ? [i] : [])),
      dash: 1 - Math.max(0, p.dashCd) / p.stats.dashCooldown,
      momentum: this.momentum.value,
      curses: this.run.curses,
      spell: this.spellHud(),
      cast: this.spells.castHud(),
      cards: p.cardStacks,
      weapons: p.allWeapons.map((w) => ({ id: w.id, level: p.levelOf(w) })),
      player: p,
    });
  }

  // ─── Game master (K) ───────────────────────────────────────
  private openGm(): void {
    this.state = 'gm';
    this.gm?.show();
  }

  private closeGm(): void {
    this.gm?.hide();
    this.state = 'playing';
    this.last = performance.now();
    // Level-ups queued with cards open their picks on the next frame.
  }

  gmInfo(): { gems: number; pending: number; phase: string; foes: number } {
    return { gems: this.coins, pending: this.pendingLevelUps, phase: this.phase, foes: this.enemies.filter((e) => !e.dead).length };
  }

  gmAddLevels(n: number, withCards: boolean): void {
    const p = this.player;
    p.level = Math.max(1, p.level + n);
    p.xp = Math.min(p.xp, xpToLevel(p.level) - 1);
    if (withCards && n > 0) this.pendingLevelUps += n;
    this.pendingLevelUps = Math.min(this.pendingLevelUps, p.level - 1);
  }

  gmAddXp(n: number): void {
    this.gainXp(n / this.xpMul()); // raw XP, not scaled by Wisdom or the Rune Well
  }

  gmAddGems(n: number): void {
    this.coins += n;
  }

  gmGiveCard(id: string): void {
    const card = CARDS.find((c) => c.id === id);
    if (card && (this.player.cardStacks.get(id) ?? 0) < card.maxStacks) this.applyCard(card);
  }

  gmToggleWeapon(id: WeaponId): void {
    const p = this.player;
    if (id === p.weapon.id) return;
    if (p.autoWeapons.some((a) => a.def.id === id)) p.removeAutoWeapon(id);
    else p.addAutoWeapon(id); // the GM ignores MAX_AUTO_WEAPONS on purpose
  }

  gmSetWeaponLevel(id: WeaponId, level: number): void {
    const p = this.player;
    if (p.owns(id)) p.weaponLevels.set(id, Math.max(1, Math.min(WEAPON_MAX_LEVEL, level)));
  }

  gmAction(a: GmAction): void {
    const p = this.player;
    switch (a) {
      case 'heal': p.hp = p.stats.maxHp; break;
      // Copy: killing the boss kills everything else from inside killEnemy.
      case 'killAll': for (const e of [...this.enemies]) if (!e.dead) this.killEnemy(e, true); break;
      case 'elite': this.spawnElite(); break;
      case 'boss': if (this.phase === 'clearing') this.spawnBoss(true); break;
      case 'nextStage': this.nextStage(); break;
      case 'loot': for (let i = 0; i < 4; i++) this.dropLoot('elite', p.pos.x, p.pos.z); break;
      case 'legendary': this.dropLoot('boss', p.pos.x, p.pos.z, 'legendary'); break;
    }
  }

  // ─── Showcase page (lab mode) ──────────────────────────────
  /** Swaps the hero's main weapon in place, keeping position, auras and auto-weapons' world. */
  labWeapon(id: WeaponId, level: number): void {
    const old = this.player;
    this.scene.remove(old.mesh, old.silhouette, old.orbit);
    this.pendingHits = [];
    this.weaponId = id;
    const p = (this.player = new Player(id, this.fxFor(id)));
    p.pos.copy(old.pos);
    p.y = old.y;
    this.spawnFalcon();
    p.aim.copy(old.aim);
    p.weaponLevels.set(id, level);
    this.addPlayerMesh();
  }

  labAura(id: AuraId, on: boolean): void {
    if (on) this.auras.unlock(id);
    else this.auras.remove(id);
  }

  /** A point `d` ahead of the hero along their aim, snapped onto walkable floor. */
  private labAhead(d: number): THREE.Vector3 {
    const p = this.player;
    return this.world.nearestCell(p.pos.x + p.aim.x * d, p.pos.z + p.aim.z * d);
  }

  labSpawn(kind: EnemyKind, elite = false): void {
    const c = this.labAhead(3.5);
    this.spawnEnemy(kind, c.x, c.z, elite);
  }

  labRing(kind: EnemyKind, n: number, r = 3.2): void {
    const p = this.player;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const c = this.world.nearestCell(p.pos.x + Math.cos(a) * r, p.pos.z + Math.sin(a) * r);
      this.spawnEnemy(kind, c.x, c.z);
    }
  }

  /** Removes every foe without drops. */
  labClear(): void {
    for (const e of this.enemies) { this.scene.remove(e.mesh, e.bar.group); e.dispose(); }
    this.enemies = [];
    this.bosses = [];
    this.ui.setBoss(null, 0);
  }

  static readonly LAB_FX = ['explosion', 'slam', 'shockwave', 'burst', 'sparks', 'chain', 'levelup', 'heal', 'telegraph', 'telegraph-line', 'dash', 'death', 'smoke', 'enemy-shot', 'boss-slam'] as const;

  labFx(name: (typeof Game.LAB_FX)[number]): void {
    const p = this.player, fx = this.fx;
    const at = this.labAhead(2.5);
    const y = this.world.floorY(at.x, at.z);
    switch (name) {
      case 'explosion': this.explode(at.x, y, at.z, 2.4, 0, false); break;
      case 'slam': fx.slam(at.x, y, at.z, 2.8, 0xffe066); break;
      case 'shockwave': fx.ring(at.x, y, at.z, 3, 0x9fe6ff, 0.5); break;
      case 'burst': fx.burst(v1.set(at.x, y + 0.5, at.z), 0xffd23f, 30, 5, 0.7); break;
      case 'sparks': fx.sparks(v1.set(at.x, y + 0.6, at.z), p.aim.x, p.aim.z, 0xffd27a, 14, 7, 0.35, 0.8); break;
      case 'chain': {
        let a = new THREE.Vector3(p.pos.x, p.y + 0.8, p.pos.z);
        for (let i = 0; i < 4; i++) {
          const b = new THREE.Vector3(a.x + p.aim.x * 1.6 + (Math.random() - 0.5) * 1.6, p.y + 0.6, a.z + p.aim.z * 1.6 + (Math.random() - 0.5) * 1.6);
          fx.lightning(a, b, 0x7fe9ff, { width: 0.09, arms: 4, life: 0.4 });
          a = b;
        }
        break;
      }
      case 'levelup': fx.burst(v1.set(p.pos.x, p.y + 0.6, p.pos.z), 0xffd23f, 20, 4, 0.6); break;
      case 'heal':
        fx.burst(v1.set(p.pos.x, p.y + 1, p.pos.z), TOTEM_COLOR, 30, 4, 0.7);
        fx.ring(p.pos.x, p.y + 0.05, p.pos.z, 1.6, TOTEM_COLOR, 0.4);
        break;
      case 'telegraph': fx.telegraphCircle(at.x, y, at.z, 2, 1.2); break;
      case 'telegraph-line': fx.telegraphLine(p.pos.x, p.y, p.pos.z, p.aim.x, p.aim.z, 6, 1, 1.2); break;
      case 'dash': fx.burst(v1.set(p.pos.x, p.y + 0.2, p.pos.z), 0xb8c7ff, 8, 3, 0.35); break;
      case 'death': fx.burst(v1.set(at.x, y + 0.5, at.z), 0xa0522d, 60, 7); break;
      case 'smoke':
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          fx.smoke(v1.set(at.x, y + 0.3, at.z), Math.cos(a) * 1.5, 0.5, Math.sin(a) * 1.5, 0x6a6470, 0.8, 1.6, 0.45, 2.5);
        }
        break;
      case 'enemy-shot': this.enemyShoot(at.x + p.aim.x * 4, y + PROJ_Y, at.z + p.aim.z * 4, -p.aim.x, -p.aim.z, 14, 0, 0xff5ad8, null as unknown as Enemy); break;
      case 'boss-slam':
        fx.ring(at.x, y, at.z, 3.5, 0xd8c8b0, 0.35);
        fx.burst(v1.set(at.x, y + 0.2, at.z), 0x8a8090, 30, 6, 0.6, 1.5);
        this.addShake(0.45);
        break;
    }
  }
}

if (import.meta.hot) {
  import.meta.hot.accept((mod) => {
    const g = (window as unknown as { game?: Game }).game;
    if (!g || !mod?.Game) return;
    Object.setPrototypeOf(g, mod.Game.prototype);
    if (g.player) {
      Object.assign(g.player.weapon, WEAPONS[g.player.weapon.id]);
      for (const aw of g.player.autoWeapons) Object.assign(aw.def, WEAPONS[aw.def.id]);
    }
  });
}
