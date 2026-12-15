import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { enableOutline, setOutline, stencilMark } from './outline';
import { ENEMIES, PROJ_Y, GRAVITY, LEVEL_H, ENEMY_CLIMB_SPEED, ELITE_HP_MULT, ELITE_DMG_MULT, ELITE_SIZE, BOSS_DMG_MULT, type EnemyDef, type EnemyKind } from './config';
import type { Game } from './game';
import { HpBar, type BarColor } from './hpbar';
import { GroundMark } from './groundMark';
import { ENEMY_LOOKS, type Pivot } from './enemyLooks';
import * as Mech from './biomeMechanics';
import type { BiomeId } from './biomes';

/** Top → bottom bar gradients (matching HUD): orange → red for foes; elites keep a gold lead so they still stand out. */
const ENEMY_BAR: BarColor = [0xb85a14, 0x8f1a1a];
const ELITE_BAR: BarColor = [0xb89218, 0xa8440a];

/** Bloater: freezes and glows this long before bursting. Blast reach ≈ 2.8, player runs 5.4 u/s, so ~0.3 s of it is enough to escape. */
const BLOATER_FUSE = 1.2;
/** Bloater starts its fuse at this centre distance from the player. */
const BLOATER_TRIGGER = 2.0;

type Ability = 'none' | 'chargeTele' | 'charge' | 'slamTele' | 'burst' | 'summonTele';

/**
 * Tuning for the shared charge + ground-slam kit that elites, the Warden (mini boss)
 * and the Colossus (boss) all use. Charge reach = chargeSpeed × chargeDur, and the
 * red telegraph line is drawn exactly that long so what you see is what hits.
 */
interface Kit {
  /** Charge instead of slam when the player is farther than this (centre distance). */
  chargeMin: number;
  chargeTele: number;
  chargeSpeed: number;
  chargeDur: number;
  chargeDmg: number;
  slamTele: number;
  slamR: number;
  slamDmg: number;
  /** Cooldown after an ability, rolled in [min, max]. */
  cd: [number, number];
  /** Radius of a quick, telegraphed shockwave where the charge ends (0 = none). */
  impactR: number;
}

const ELITE_KIT: Kit = { chargeMin: 3.0, chargeTele: 0.65, chargeSpeed: 15, chargeDur: 0.8, chargeDmg: 2.6, slamTele: 0.75, slamR: 3.5, slamDmg: 2.3, cd: [2.2, 3.2], impactR: 2.4 };
const WARDEN_KIT: Kit = { chargeMin: 3.8, chargeTele: 0.6, chargeSpeed: 17, chargeDur: 0.75, chargeDmg: 2.2, slamTele: 0.7, slamR: 4.6, slamDmg: 1.9, cd: [1.6, 2.4], impactR: 3.0 };
const COLOSSUS_KIT: Kit = { chargeMin: 4.6, chargeTele: 0.75, chargeSpeed: 16, chargeDur: 0.9, chargeDmg: 2.0, slamTele: 0.8, slamR: 6.0, slamDmg: 1.8, cd: [1.6, 2.3], impactR: 4.2 };
/**
 * Braced lean (bosses, mini bosses, elites mid-ability). Tuned on boss knockback, which damageEnemy
 * already scales ×0.1: a Thunder Maul hit arrives as ~1.3 (≈0.2 rad lean), a pistol shot as ~0.2
 * (≈0.03 rad). Elites take full knockback, so their lean is scaled by that same 0.1 to match.
 * Recover rate 3/s ≈ upright after a second.
 */
const TILT_PER_KNOCK = 0.15;
const ELITE_TILT_SCALE = 0.1;
const TILT_MAX = 0.35;
const TILT_RECOVER = 3;
/** Telegraph for the post-charge impact shockwave: short, since the charge line already warned. */
const IMPACT_TELE = 0.35;

/**
 * A bendy block limb: `root` pivots at the shoulder/hip, `joint` at the
 * elbow/knee halfway down. The two boxes overlap at the joint so the limb
 * reads as one flexible block when it folds.
 */
interface Limb {
  root: THREE.Group;
  joint: THREE.Group;
  /** −1 for the −x side, +1 for +x; makes splay point outward. */
  side: number;
}

/** Per-kind walk feel: leg swing (rad), body bob (m), torso lean (rad), arm swing (rad). */
const GAIT: Record<EnemyKind, { legs: number; bob: number; lean: number; arms: number }> = {
  grunt: { legs: 0.5, bob: 0.05, lean: 0.22, arms: 0 },
  spitter: { legs: 0.7, bob: 0.03, lean: 0, arms: 0 },
  bloater: { legs: 0, bob: 0.08, lean: 0, arms: 0 },
  warden: { legs: 0.5, bob: 0.08, lean: 0.08, arms: 0.55 },
  colossus: { legs: 0.38, bob: 0.1, lean: 0.06, arms: 0.4 },
};

/** Shared out-param for zombieArm, so the hot path allocates nothing. */
const armOut = { swing: 0, bend: 0 };

const dir = new THREE.Vector3();
/** Hero's feet-to-crown height; the reach sphere is measured to the nearest point on this segment. */
const PLAYER_BODY_H = 1.6;
const geoCache = new Map<string, THREE.BufferGeometry>();
function geo(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) geoCache.set(key, (g = make()));
  return g;
}

/**
 * A part's surface: lit (shaded, flashes on hit) or glow (unlit: eyes, crowns, cracks).
 * Parts are merged per pivot, so a paint is a vertex colour, not a material.
 */
interface Paint {
  color: THREE.Color;
  glow: boolean;
}
const lit = (hex: number): Paint => ({ color: new THREE.Color(hex), glow: false });
const glowing = (hex: number): Paint => ({ color: new THREE.Color(hex), glow: true });

/** A part waiting to be merged into its pivot's mesh. */
interface PartSpec {
  geo: THREE.BufferGeometry;
  paint: Paint;
  pos: THREE.Vector3;
  rotation: THREE.Euler;
  scale: THREE.Vector3;
}

/**
 * Merged geometry per model variant, in flush order. Every grunt is built from the same
 * calls, so the merge runs once per kind (and elite flag) and all instances share it.
 */
const mergedCache = new Map<string, THREE.BufferGeometry[]>();
const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion();

/** Bakes specs into one non-indexed geometry with a per-vertex colour (position, normal, color only). */
function mergeSpecs(specs: PartSpec[]): THREE.BufferGeometry {
  const pieces = specs.map((sp) => {
    const src = sp.geo.index ? sp.geo.toNonIndexed() : sp.geo.clone();
    for (const name of Object.keys(src.attributes)) if (name !== 'position' && name !== 'normal') src.deleteAttribute(name);
    src.applyMatrix4(tmpM.compose(sp.pos, tmpQ.setFromEuler(sp.rotation), sp.scale));
    const n = src.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set([sp.paint.color.r, sp.paint.color.g, sp.paint.color.b], i * 3);
    src.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return src;
  });
  const out = mergeGeometries(pieces)!;
  for (const p of pieces) p.dispose();
  out.computeBoundingSphere();
  return out;
}

/** Render layer for the see-through-walls pass (see Game.renderGhosts). */
export const GHOST_LAYER = 1;

export class Enemy {
  readonly def: EnemyDef;
  readonly pos = new THREE.Vector3();
  y = 0;
  hp: number;
  maxHp: number;
  readonly dmg: number;
  readonly baseSpeed: number;
  readonly radius: number;
  /** Elite: tougher, bigger, gold-tinted, drops a chest. */
  readonly elite: boolean;
  /** Overall model scale (elites are larger). */
  readonly size: number;
  /** Movement multiplier, reset to 1 every frame; the slowing aura lowers it. */
  slow = 1;
  readonly maxStep: number;
  /** Tallest rise walked onto without climbing (maxStep tiers, plus slack). */
  readonly stepH: number;
  /** Vertical speed while dropping off a ledge or a wall. */
  vy = 0;
  /** Scaling a wall this frame: set by chase, cleared at the top of update. */
  climbing = false;
  readonly mesh = new THREE.Group();
  /** Ground disc under elites and bosses so their level reads at a glance. Self-managed: joins the scene on first sync, leaves on dispose. */
  private readonly mark: GroundMark | null;
  readonly knock = new THREE.Vector3();
  /** World-space lean (x, z) in radians: a braced boss soaks knockback here instead of sliding. Decays in animate. */
  private readonly tilt = new THREE.Vector2();
  readonly bar: HpBar;
  spawnT: number;
  spawnDur: number;
  attackTimer: number;
  windup = 0;
  flash = 0;
  /** 1 right after a hit, decays to 0. Drives the squash and recoil. */
  hitPunch = 0;
  burnT = 0;
  burnDps = 0;
  burnTick = 0;
  /** Spell effects: stun (bosses shrug it off), a timed slow applied by Spells, and Sunder stacks. */
  stunT = 0;
  chillT = 0;
  chillMul = 1;
  sunder = 0;
  sunderT = 0;
  fuse = -1;
  dead = false;
  /** Death animation: 'fall' topples over and fades, 'pop' is removed instantly (explosions). */
  deathMode: 'pop' | 'fall' | null = null;
  deathT = 0;
  deathDur = 0;
  deathDirX = 0;
  deathDirZ = 1;
  /** Removed from scene/lists once the death animation finishes. */
  removed = false;
  /** Summoned by a boss; doesn't count toward the stage budget. */
  summoned = false;

  private ability: Ability = 'none';
  private abilityTimer = 0;
  private abilityCd = 2.5;
  private abilityStep = 0;
  private waves = 0;
  private readonly chargeDir = new THREE.Vector3();
  private chargeHit = false;
  /** Charge + slam tuning; null for plain mobs. */
  private readonly kit: Kit | null;
  /** Radius and damage of the pending slamTele (regular slam or post-charge impact). */
  private slamR = 0;
  private slamDmg = 0;
  private stuckT = 0;
  private directT = 0;
  private t = Math.random() * 10;
  /** Lit materials: hit flash, burn and elite glow drive their emissive. One per enemy (vertex-coloured). */
  private readonly mats: THREE.MeshLambertMaterial[] = [];
  /** Unlit parts (eyes, crowns): no flash, but they fade with the body on death. */
  private glowMat: THREE.MeshBasicMaterial | null = null;
  /** Parts recorded during buildMesh, per pivot, merged by flushParts. */
  private pending: Map<THREE.Object3D, PartSpec[]> | null = new Map();
  private readonly body = new THREE.Group();
  /** Upper body, pivoting at the hips so it can lean without tipping the legs. */
  private torso: THREE.Group = this.body;
  private head: THREE.Group | null = null;
  private readonly legs: Limb[] = [];
  private readonly arms: Limb[] = [];
  /** Hip to sole; sets how far one step carries the body. */
  private legLen = 0.3;
  /** Walk cycle angle; advances with distance actually covered, so feet don't skate. */
  private gaitPhase = Math.random() * Math.PI * 2;
  /** 0 standing still → 1 full stride; eases so mobs settle into a rest pose. */
  private gait = 0;
  private lastX: number;
  private lastZ: number;

  /** The biome this foe was spawned in: sets its tint and dressing (enemyLooks.ts). */
  readonly biome: BiomeId;

  constructor(kind: EnemyKind, x: number, z: number, hpScale: number, dmgScale: number, speedScale: number, facing: THREE.Quaternion, elite = false, biome: BiomeId = 'quarry') {
    this.def = ENEMIES[kind];
    this.elite = elite;
    this.biome = biome;
    this.size = elite ? ELITE_SIZE : 1;
    this.pos.set(x, 0, z);
    this.lastX = x;
    this.lastZ = z;
    this.hp =this.maxHp = this.def.hp * hpScale * (elite ? ELITE_HP_MULT : 1);
    this.dmg = this.def.damage * dmgScale * (elite ? ELITE_DMG_MULT : 1) * (this.def.boss ? BOSS_DMG_MULT : 1);
    this.baseSpeed = this.def.speed * speedScale * (elite ? 0.9 : 1);
    this.radius = this.def.radius * this.size;
    this.mark = this.def.boss || elite ? new GroundMark(this.radius * 1.1, this.def.boss ? 0xff4a4a : 0xffd23f, false) : null;
    this.maxStep = this.def.boss ? 2 : 1;
    this.stepH = this.maxStep * LEVEL_H + 0.05;
    this.attackTimer = this.def.attackCd * Math.random();
    this.kit = kind === 'warden' ? WARDEN_KIT : kind === 'colossus' ? COLOSSUS_KIT : elite ? ELITE_KIT : null;
    if (elite) this.abilityCd = 2 + Math.random() * 2;
    this.spawnT = this.spawnDur = this.def.boss ? 1.2 : 0.5;
    this.mesh.add(this.body);
    const skull = (color: string) => `<svg viewBox="0 0 8 8" width="10" height="10" shape-rendering="crispEdges" aria-hidden="true" style="display:block;fill:${color}"><path d="M2 1h4v1h1v3H6v1H5v1H3V6H2V5H1V2h1V1z"/><path d="M2 3h1v1H2V3zm3 0h1v1H5V3zM3 5h2v1H3V5z" fill="#000"/></svg>`;
    const barOpts = this.def.boss
      ? { width: 2.8, height: 0.34, className: 'boss', icon: skull('#ff4a4a'), iconColor: '#ff4a4a' }
      : elite
        ? { width: 1.8, height: 0.28, className: 'elite', icon: skull('#f2f2f2'), iconColor: '#f2f2f2' }
        : null;
    this.bar = barOpts
      ? new HpBar(barOpts.width, elite ? ELITE_BAR : ENEMY_BAR, facing, { height: barOpts.height, className: barOpts.className, icon: barOpts.icon, iconColor: barOpts.iconColor })
      : new HpBar(0.8, ENEMY_BAR, facing);
    this.mesh.scale.setScalar(0.01);
    this.buildMesh();
    // Every part joins the ghost layer (redrawn when hidden by walls) and marks
    // stencil 1 where it is visible, so the ghost pass skips those pixels.
    this.mesh.traverse((o) => {
      o.layers.enable(GHOST_LAYER);
      if (o instanceof THREE.Mesh) stencilMark(o.material as THREE.Material);
    });
    enableOutline(this.mesh);
  }

  get speed(): number {
    return this.baseSpeed * this.slow;
  }

  /** Visual height including elite scaling; used for hp bars and damage numbers. */
  get height(): number {
    return this.def.height * this.size;
  }

  get active(): boolean {
    return !this.dead && this.spawnT <= 0;
  }

  get telegraphing(): boolean {
    return this.ability.endsWith('Tele') || this.ability === 'burst' || this.mech.aim > 0;
  }

  /** Scratch state for the biome twist (biomeMechanics.ts). `helper`: spawned by a twist, never spawns more. */
  readonly mech = { t: 1, alpha: 1, aim: 0, burst: 0, burstT: 0, blockFx: 0, helper: false, sig: 3.5, trail: 0 };

  /** No kit ability or swing in progress: a boss signature may start now. */
  get kitIdle(): boolean {
    return this.ability === 'none' && this.windup <= 0;
  }

  /** Starts a telegraphed slam right away (boss signatures). */
  slamNow(g: Game, radius: number, dmg: number, tele: number): void {
    this.windup = 0;
    this.beginSlam(g, radius, dmg, tele);
  }

  /** Scales max HP (and current HP) down, for pack members and split-offs. */
  weaken(f: number): void {
    this.maxHp *= f;
    this.hp = this.maxHp;
  }

  private outlineOff = false;

  /** Whole-body opacity, for the elven wisp. */
  setAlpha(a: number): void {
    const see = a < 0.999;
    for (const m of [...this.mats, ...(this.glowMat ? [this.glowMat] : [])]) {
      if (m.transparent !== see) { m.transparent = see; m.depthWrite = !see; m.needsUpdate = true; }
      m.opacity = a;
    }
    // A solid outline around a see-through wisp would give it away.
    if (see !== this.outlineOff) { this.outlineOff = see; setOutline(this.mesh, !see); }
    this.bar.group.visible = a > 0.5;
  }

  /** Bosses, mini bosses and elites hold their ground through a whole ability (wind-up and the charge itself), so the telegraph stays true. */
  get braced(): boolean {
    return (!!this.def.boss || this.elite) && this.ability !== 'none';
  }

  // ─── Behaviour ─────────────────────────────────────────────
  update(dt: number, g: Game): void {
    this.t += dt;
    this.climbing = false;
    const p = g.player;
    if (this.spawnT > 0) {
      this.spawnT -= dt;
      this.mesh.scale.setScalar(this.size * Math.max(0.01, Math.min(1, 1 - this.spawnT / this.spawnDur)));
      this.sync(dt, g, 0, 0, false);
      return;
    }
    this.mesh.scale.setScalar(this.size);

    if (this.burnT > 0) {
      this.burnT -= dt;
      this.burnTick -= dt;
      if (this.burnTick <= 0) {
        this.burnTick = 0.5;
        g.damageEnemy(this, this.burnDps * 0.5, 0, 0, { noProc: true, noCrit: true, color: '#ff8a3c' });
        if (this.dead) return;
      }
    }

    if (this.braced) {
      // Knockback becomes a lean toward the push. Capped so rapid fire can't fold the body over.
      const per = TILT_PER_KNOCK * (this.def.boss ? 1 : ELITE_TILT_SCALE);
      this.tilt.x += this.knock.x * per;
      this.tilt.y += this.knock.z * per;
      if (this.tilt.length() > TILT_MAX) this.tilt.setLength(TILT_MAX);
      this.knock.set(0, 0, 0);
    } else if (this.knock.lengthSq() > 0.001) {
      this.walk(g, this.knock.x * dt, this.knock.z * dt);
      this.knock.multiplyScalar(Math.max(0, 1 - dt * 9));
    }
    if (this.sunderT > 0 && (this.sunderT -= dt) <= 0) this.sunder = 0;
    if (this.stunT > 0) {
      this.stunT -= dt;
      if (!this.def.boss) {
        // Elites resist stuns: they recover faster and don't fully lose their attack rhythm.
        if (this.elite) this.stunT *= 0.75;
        // A stun breaks a wind-up: the telegraph on the floor would expire while the timer froze,
        // and the attack would then fire with no warning.
        if (this.ability !== 'none') {
          this.ability = 'none';
          this.abilityCd = Math.max(this.abilityCd, this.elite ? 0.8 : 1.5);
        }
        this.sync(dt, g, 0, 0, false);
        return;
      }
    }

    const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z;
    const dist = Math.hypot(dx, dz) || 1e-4;
    this.attackTimer -= dt;
    let moving = false;

    // Elites layer the charge/slam kit over their normal behaviour; while an ability runs it owns the body.
    let busy = false;
    if (this.elite && this.fuse < 0) {
      this.abilityCd -= dt;
      const k = this.runKit(g, dt);
      if (k !== null) {
        moving = k;
        busy = true;
      } else if (this.abilityCd <= 0 && this.windup <= 0 && this.startKit(g, dx, dz, dist)) {
        busy = true;
      } else if (this.abilityCd <= 0 && this.windup <= 0 && dist <= 3.6) {
        // When the kit can't start (bad lane/range), pressure the player with a faster heavy swing instead of idling.
        this.windup = 0.28;
        this.abilityCd = 1.2;
      }
    }

    if (!busy) switch (this.def.kind) {
      case 'grunt':
        moving = this.melee(g, dt, dist, 0.45);
        break;
      case 'spitter':
        moving = this.spitter(g, dt, dx, dz, dist);
        break;
      case 'bloater':
        if (this.fuse >= 0) {
          this.fuse -= dt;
          if (this.fuse <= 0) {
            g.explode(this.pos.x, this.y, this.pos.z, 2.4, this.dmg, true);
            Mech.onBurst(g, this);
            g.killEnemy(this, false, true);
            return;
          }
        } else if (dist < BLOATER_TRIGGER) {
          this.fuse = BLOATER_FUSE;
        } else {
          moving = this.chase(g, dt, dist);
        }
        break;
      case 'warden':
        moving = this.warden(g, dt, dx, dz, dist);
        break;
      case 'colossus':
        moving = this.colossus(g, dt, dx, dz, dist);
        break;
    }

    if (this.dead) return; // a twist (or the burst above) may have killed it
    this.mech.blockFx -= dt;
    Mech.tick(g, this, dt, moving);
    this.separate(g, dt);
    const charging = this.ability === 'charge' || this.ability === 'chargeTele';
    this.sync(dt, g, charging ? this.chargeDir.x : dx, charging ? this.chargeDir.z : dz, moving);
  }

  /** Walk down the flow field toward the player. Returns true (moved). */
  private chase(g: Game, dt: number, dist: number, mul = 1): boolean {
    const p = g.player;
    if (this.directT > 0 || dist < 1.4 || !g.world.flowDir(this.pos.x, this.pos.z, dir, this.canClimb ? Infinity : this.stepH)) {
      dir.set(p.pos.x - this.pos.x, 0, p.pos.z - this.pos.z).normalize();
    }
    this.directT -= dt;
    const step = this.speed * mul * dt;
    const ox = this.pos.x, oz = this.pos.z;
    this.walk(g, dir.x * step, dir.z * step, true);
    // Big bodies can wedge on corners the 1-cell flow field thinks are open. Climbing isn't stuck.
    if (!this.climbing && Math.hypot(this.pos.x - ox, this.pos.z - oz) < step * 0.25) {
      this.stuckT += dt;
      if (this.stuckT > 0.4) { this.directT = 1; this.stuckT = 0; }
    } else this.stuckT = 0;
    return true;
  }

  /**
   * Gap between this enemy's reach-sphere centre (chest height) and the closest point of the
   * player's body, treated as a vertical segment from feet to crown. Melee range is a ball:
   * a player hanging on a wall right above still counts as "in reach".
   */
  private reachGap(g: Game, dist: number): number {
    const p = g.player;
    const cy = this.y + this.height * 0.6;
    const dy = cy < p.y ? p.y - cy : cy > p.y + PLAYER_BODY_H ? cy - (p.y + PLAYER_BODY_H) : 0;
    return Math.hypot(dist, dy);
  }

  /** Approach, wind up, then hit if the player is still inside the reach sphere. */
  private melee(g: Game, dt: number, dist: number, extraReach: number, dmgMul = 1): boolean {
    const p = g.player;
    const reach = this.radius + p.radius + extraReach;
    const gap = this.reachGap(g, dist);
    if (this.windup > 0) {
      this.windup -= dt;
      if (this.windup <= 0) {
        if (gap < reach + 0.35) {
          g.damagePlayer(this.dmg * dmgMul, this);
          Mech.onMeleeHit(g, this);
        }
        this.attackTimer = this.def.attackCd;
      }
      return false;
    }
    if (gap < reach) {
      if (this.attackTimer <= 0) this.windup = 0.35;
      return false;
    }
    return this.chase(g, dt, dist);
  }

  private spitter(g: Game, dt: number, dx: number, dz: number, dist: number): boolean {
    const p = g.player;
    const eyeY = this.y + PROJ_Y;
    const band = Mech.spitterBand(this);
    const los = dist < band.sight && g.world.lineClear(this.pos.x, this.pos.z, p.pos.x, p.pos.z, eyeY);
    Mech.burstTick(g, this, dt, eyeY);
    // Aiming (city crossbow): stand still, pulse red, then loose the bolt along the current line.
    if (this.mech.aim > 0) {
      if ((this.mech.aim -= dt) <= 0) {
        this.mech.aim = 0;
        // Lost sight mid-aim: no shot, try again soon (not 99 s later).
        this.attackTimer = los ? this.def.attackCd * Mech.spit(g, this, dx / dist, dz / dist, eyeY) : 0.4;
      }
      return false;
    }
    let moving = true;
    if (!los || dist > band.far) this.chase(g, dt, dist);
    else if (dist < band.near) this.walk(g, (-dx / dist) * this.speed * 0.8 * dt, (-dz / dist) * this.speed * 0.8 * dt);
    else {
      const side = Math.sin(this.t * 0.8) > 0 ? 1 : -1;
      this.walk(g, (-dz / dist) * side * this.speed * 0.4 * dt, (dx / dist) * side * this.speed * 0.4 * dt);
    }
    if (los && this.attackTimer <= 0) {
      const aim = Mech.aimTime(this);
      if (aim > 0) { this.mech.aim = aim; this.attackTimer = 99; return false; }
      this.attackTimer = this.def.attackCd * (0.8 + Math.random() * 0.5) * Mech.spit(g, this, dx / dist, dz / dist, eyeY);
    }
    return moving;
  }

  // ─── Charge + slam kit (elites, Warden, Colossus) ──────────
  private get enraged(): boolean {
    return this.def.kind === 'colossus' && this.hp < this.maxHp * 0.5;
  }

  private kitCd(): number {
    const [lo, hi] = this.kit!.cd;
    return (lo + Math.random() * (hi - lo)) * (this.enraged ? 0.65 : 1);
  }

  /**
   * Pick and telegraph a charge (player far, clear line) or a slam (player close).
   * Returns false when neither fits right now, so the caller keeps its normal behaviour.
   */
  private startKit(g: Game, dx: number, dz: number, dist: number): boolean {
    const kit = this.kit;
    if (!kit) return false;
    const p = g.player;
    if (dist > kit.chargeMin) {
      // Only charge when the dash carries well past the player; from farther out it would stop short and whiff.
      if (dist > kit.chargeSpeed * kit.chargeDur - 1) return false;
      // No charging blind into a wall: the line has to be open at chest height.
      if (!g.world.lineClear(this.pos.x, this.pos.z, p.pos.x, p.pos.z, this.y + PROJ_Y)) return false;
      this.ability = 'chargeTele';
      this.abilityTimer = kit.chargeTele;
      this.chargeDir.set(dx / dist, 0, dz / dist);
      g.fx.telegraphLine(this.pos.x, this.y, this.pos.z, this.chargeDir.x, this.chargeDir.z, kit.chargeSpeed * kit.chargeDur + this.radius, this.radius * 2, kit.chargeTele);
      return true;
    }
    this.beginSlam(g, kit.slamR, this.dmg * kit.slamDmg, kit.slamTele);
    return true;
  }

  private beginSlam(g: Game, radius: number, dmg: number, tele: number): void {
    this.ability = 'slamTele';
    this.abilityTimer = tele;
    this.slamR = radius;
    this.slamDmg = dmg;
    g.fx.telegraphCircle(this.pos.x, this.y, this.pos.z, radius, tele);
  }

  /** Advance a running kit ability. Returns the "moving" flag, or null when none is running. */
  private runKit(g: Game, dt: number): boolean | null {
    const kit = this.kit;
    if (!kit) return null;
    switch (this.ability) {
      case 'chargeTele':
        this.abilityTimer -= dt;
        if (this.abilityTimer <= 0) {
          this.ability = 'charge';
          this.abilityTimer = kit.chargeDur;
          this.chargeHit = false;
        }
        return false;
      case 'charge': {
        this.abilityTimer -= dt;
        const step = kit.chargeSpeed * dt;
        const ox = this.pos.x, oz = this.pos.z;
        this.walk(g, this.chargeDir.x * step, this.chargeDir.z * step);
        Mech.onCharge(g, this, dt);
        const moved = Math.hypot(this.pos.x - ox, this.pos.z - oz);
        if (Math.random() < 0.6) g.fx.burst(new THREE.Vector3(this.pos.x, this.y + 0.2, this.pos.z), this.elite ? 0xffd23f : 0x8a8090, 2, 2, 0.4);
        // Measured after the step, so a fast charge can't skip past the player in one frame.
        const dist = Math.hypot(g.player.pos.x - this.pos.x, g.player.pos.z - this.pos.z);
        if (!this.chargeHit && this.reachGap(g, dist) < this.radius + g.player.radius + 0.3) {
          g.damagePlayer(this.dmg * kit.chargeDmg, this);
          this.chargeHit = true;
        }
        const blocked = moved < step * 0.3;
        if (this.abilityTimer <= 0 || blocked) {
          if (blocked) g.addShake(0.3);
          if (kit.impactR > 0) this.beginSlam(g, kit.impactR, this.dmg * kit.slamDmg * 0.8, IMPACT_TELE);
          else {
            this.ability = 'none';
            this.abilityCd = this.kitCd();
          }
        }
        return true;
      }
      case 'slamTele':
        this.abilityTimer -= dt;
        if (this.abilityTimer <= 0) {
          g.slam(this, this.slamR, this.slamDmg);
          Mech.onSlam(g, this, this.slamR);
          this.ability = 'none';
          this.abilityCd = this.kitCd();
        }
        return false;
      default:
        return null;
    }
  }

  private warden(g: Game, dt: number, dx: number, dz: number, dist: number): boolean {
    Mech.bossTick(g, this, dt);
    this.abilityCd -= dt;
    const k = this.runKit(g, dt);
    if (k !== null) return k;
    const moved = this.melee(g, dt, dist, 0.6, 1);
    if (this.abilityCd <= 0 && this.windup <= 0) this.startKit(g, dx, dz, dist);
    return moved;
  }

  private colossus(g: Game, dt: number, dx: number, dz: number, dist: number): boolean {
    const enraged = this.enraged;
    Mech.bossTick(g, this, dt);
    this.abilityCd -= dt;
    const k = this.runKit(g, dt);
    if (k !== null) return k;
    switch (this.ability) {
      case 'none': {
        const moved = this.melee(g, dt, dist, 0.7, 1);
        if (this.abilityCd <= 0 && this.windup <= 0) {
          // Rotation: burst → charge/slam → summon → charge/slam.
          const pick = this.abilityStep++ % 4;
          if (pick === 0) {
            this.ability = 'burst';
            this.abilityTimer = 0.5;
            this.waves = 0;
          } else if (pick === 2) {
            this.ability = 'summonTele';
            this.abilityTimer = 0.65;
          } else if (!this.startKit(g, dx, dz, dist)) {
            // Out of charge reach or no clear lane: keep this slot and retry as it walks in.
            this.abilityStep--;
          }
        }
        return moved;
      }
      case 'burst': {
        this.abilityTimer -= dt;
        if (this.abilityTimer <= 0) {
          const n = enraged ? 28 : 20;
          const off = this.waves * 0.22;
          for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2 + off;
            g.enemyShoot(this.pos.x, this.y + 1.2, this.pos.z, Math.cos(a), Math.sin(a), 8.5, this.dmg * 0.9, 0xff4040, this);
          }
          this.waves++;
          this.abilityTimer = enraged ? 0.32 : 0.38;
          if (this.waves >= (enraged ? 6 : 4)) {
            this.ability = 'none';
            this.abilityCd = enraged ? 1.6 : 2.6;
          }
        }
        return false;
      }
      case 'summonTele':
        this.abilityTimer -= dt;
        if (this.abilityTimer <= 0) {
          const kinds: EnemyKind[] = enraged
            ? ['grunt', 'spitter', 'bloater', 'grunt', 'spitter']
            : ['grunt', 'grunt', 'spitter', 'bloater'];
          kinds.forEach((k, i) => {
            const a = (i / kinds.length) * Math.PI * 2;
            const c = g.world.nearestCell(this.pos.x + Math.cos(a) * 2.5, this.pos.z + Math.sin(a) * 2.5);
            const e = Mech.plainSpawns(() => g.spawnEnemy(k, c.x, c.z));
            e.summoned = true;
          });
          this.ability = 'none';
          this.abilityCd = enraged ? 1.6 : 2.6;
        }
        return false;
      default:
        this.ability = 'none';
        return false;
    }
  }

  /** Bosses keep to the ground: a Colossus scaling a pillar would break the arena fight. */
  get canClimb(): boolean {
    return !this.def.boss;
  }

  /**
   * Height-field move (same rules as the hero). With `climb`, pushing into a wall too tall to
   * step onto starts scaling it; knockback, crowd pushes, retreats and charges just stop there.
   */
  private walk(g: Game, dx: number, dz: number, climb = false): void {
    if (g.world.moveBody(this.pos, this.y, dx, dz, this.radius, this.stepH) && climb && this.canClimb) this.climbing = true;
  }

  /** Soft push apart so crowds don't stack; heavier enemies get pushed less. */
  private separate(g: Game, dt: number): void {
    let px = 0, pz = 0;
    for (const o of g.enemies) {
      if (o === this || o.dead) continue;
      const dx = this.pos.x - o.pos.x, dz = this.pos.z - o.pos.z;
      const rr = this.radius + o.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr || d2 < 1e-6) continue;
      const d = Math.sqrt(d2);
      const w = o.radius / rr;
      px += (dx / d) * (rr - d) * w;
      pz += (dz / d) * (rr - d) * w;
    }
    const p = g.player;
    const dx = this.pos.x - p.pos.x, dz = this.pos.z - p.pos.z;
    const rr = this.radius + p.radius;
    const d2 = dx * dx + dz * dz;
    if (d2 < rr * rr && d2 > 1e-6) {
      const d = Math.sqrt(d2);
      px += (dx / d) * (rr - d);
      pz += (dz / d) * (rr - d);
    }
    if (px || pz) {
      const k = Math.min(1, dt * 12);
      this.walk(g, px * k, pz * k);
    }
  }

  /** Climb, fall off ledges under gravity, ease up onto steps. */
  private updateHeight(dt: number, g: Game): void {
    let ground = g.world.bodyTop(this.pos.x, this.pos.z, this.radius);
    if (ground === Infinity) ground = this.y; // never expected: movement keeps bodies over land
    if (this.climbing) {
      this.vy = 0;
      this.y += ENEMY_CLIMB_SPEED * this.slow * dt;
      if (Math.random() < dt * 6) g.fx.burst(new THREE.Vector3(this.pos.x, this.y + 0.3, this.pos.z), 0xb8b0a8, 1, 1, 0.3);
    } else if (this.y > ground + 0.02) {
      this.vy -= GRAVITY * dt;
      this.y += this.vy * dt;
      if (this.y <= ground) { this.y = ground; this.vy = 0; }
    } else {
      this.vy = 0;
      this.y += (ground - this.y) * Math.min(1, dt * 12);
    }
  }

  // ─── Visuals ───────────────────────────────────────────────
  /** Debug freeze: no AI, timers or movement, but hit flashes and the HP bar still update. */
  frozenUpdate(dt: number, g: Game): void {
    if (this.dead) { this.stepDeath(dt, g); return; }
    // Still finish rising out of the floor, or a foe spawned while frozen stays invisible and unhittable.
    if (this.spawnT > 0) this.spawnT -= dt;
    this.mesh.scale.setScalar(this.size * Math.max(0.01, Math.min(1, 1 - Math.max(0, this.spawnT) / this.spawnDur)));
    this.sync(dt, g, 0, 0, false);
  }

  /** Tick death animation; marks removed when done. */
  stepDeath(dt: number, g: Game): boolean {
    if (this.removed) return true;
    if (this.deathMode === 'fall') {
      if (this.updateDeath(dt, g)) {
        this.removed = true;
        g.scene.remove(this.mesh);
        this.dispose();
      }
      return this.removed;
    }
    // pop or unknown: should already be removed, but be safe
    this.removed = true;
    g.scene.remove(this.mesh, this.bar.group);
    this.dispose();
    return true;
  }

  private sync(dt: number, g: Game, fx: number, fz: number, moving: boolean): void {
    this.updateHeight(dt, g);
    this.mesh.position.set(this.pos.x, this.y, this.pos.z);
    this.bar.group.visible = this.spawnT <= 0;
    if (this.mark) {
      if (!this.mark.group.parent) g.scene.add(this.mark.group);
      this.mark.update(g.world, this.pos.x, this.pos.z, this.y);
      this.mark.group.visible &&= this.spawnT <= 0;
    }
    this.bar.update(this.pos.x, this.y + this.height + 0.35, this.pos.z, this.hp, this.maxHp);
    if (fx || fz) {
      const target = Math.atan2(fx, fz);
      let diff = target - this.mesh.rotation.y;
      diff = ((((diff + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;
      this.mesh.rotation.y += diff * Math.min(1, dt * 10);
    }
    this.hitPunch = Math.max(0, this.hitPunch - dt * 7);
    this.animate(dt, moving);

    this.flash = Math.max(0, this.flash - dt);
    // Short hit blink: hold pure white, then fade quickly.
    const blink = this.flash <= 0 ? 0 : Math.min(1, this.flash / 0.06);
    let r = blink, gg = blink, b = blink;
    if (this.burnT > 0) { r += 0.35; gg += 0.1; }
    if (this.fuse >= 0) {
      // Creeper-style: a white glow that builds while the pulse quickens, body swelling toward the burst.
      const k = 1 - this.fuse / BLOATER_FUSE; // 0 → 1 over the fuse
      const pulse = 0.5 + 0.5 * Math.sin(k * k * 60); // phase grows quadratically, so the pulse speeds up
      const glow = k * 0.6 + pulse * (0.3 + k * 0.7);
      r += glow; gg += glow; b += glow;
      this.mesh.scale.setScalar(this.size * (1 + k * 0.35 + pulse * 0.06));
    }
    if (this.elite) {
      const glow = 0.22 + Math.sin(this.t * 4) * 0.08;
      r += glow; gg += glow * 0.75;
    }
    if (this.slow < 1) b += 0.25;
    if (this.telegraphing) {
      const pulse = 0.4 + Math.sin(this.t * 25) * 0.3;
      r += pulse;
    }
    // Keep hit feedback unmistakably white.
    if (blink > 0) { r = Math.max(r, blink); gg = Math.max(gg, blink); b = Math.max(b, blink); }
    for (const m of this.mats) m.emissive.setRGB(r, gg, b);
  }

  /** Start a fall-over death: topple backward, go limp, then fade out. */
  beginDeath(_dirX = 0, _dirZ = 0): void {
    this.deathMode = 'fall';
    this.deathT = 0;
    if (this.mark) this.mark.group.visible = false;
    this.deathDur = this.def.boss ? 2.4 : this.elite ? 1.5 : 1.1;
    this.bar.group.visible = false;
    this.bar.dispose();
    setOutline(this.mesh, false); // the body fades out; a hard outline would linger
    for (const m of [...this.mats, ...(this.glowMat ? [this.glowMat] : [])]) {
      m.transparent = true;
      m.depthWrite = false; // avoid ugly sorting artifacts while fading
    }
    // Keep yaw, reset pitch/roll so the fall is a clean local backward topple.
    this.mesh.rotation.set(0, this.mesh.rotation.y, 0);
  }

  /** Advance the fall-over death. Returns true once fully faded and ready to remove. */
  private updateDeath(dt: number, g: Game): boolean {
    this.deathT += dt;
    const t = Math.min(1, this.deathT / this.deathDur);
    // Ease-out topple, then hold; fade starts partway through.
    const fall = 1 - Math.pow(1 - Math.min(1, t * 1.4), 3);
    const fade = t < 0.35 ? 0 : (t - 0.35) / 0.65;
    const angle = fall * (Math.PI / 2 - 0.12);
    // Local backward fall (negative X pitches the top away from facing).
    this.mesh.rotation.x = -angle;

    // Sink slightly so the body settles into the floor as it fades.
    // A foe killed on a rock top or mid-climb drops to whatever is under it, not to the floor tier.
    this.climbing = false;
    this.updateHeight(dt, g);
    this.mesh.position.set(this.pos.x, this.y - fall * this.height * 0.22, this.pos.z);

    // Go limp: ease limbs toward a slack pose.
    const k = 1 - Math.exp(-5 * dt);
    for (const l of this.legs) this.setLimb(l, 0.15 * fall, -0.25 * fall, 0.25, k);
    for (const l of this.arms) this.setLimb(l, 0.45 * fall, -0.15, 0.35, k);
    if (this.torso !== this.body) {
      this.torso.rotation.x += (0.2 * fall - this.torso.rotation.x) * k;
      this.torso.rotation.z *= (1 - k);
    }
    if (this.head) {
      this.head.rotation.x += (0.25 * fall - this.head.rotation.x) * k;
      this.head.rotation.z *= (1 - k);
    }

    const alpha = 1 - fade * fade;
    for (const m of this.mats) m.opacity = alpha;
    if (this.glowMat) this.glowMat.opacity = alpha;
    // Keep scale stable (fuse/birth scaling no longer applies).
    this.mesh.scale.setScalar(this.size);
    return t >= 1;
  }

  /**
   * Blocky "flexible rig" animation: limbs swing from their pivots, knees and
   * elbows fold, the torso leans and rolls with each step, and the head nods.
   * Every joint eases toward its target, which gives the rubbery follow-through.
   */
  private animate(dt: number, moving: boolean): void {
    // Phase follows distance really covered (walking, knockback, charging alike).
    const moved = Math.min(Math.hypot(this.pos.x - this.lastX, this.pos.z - this.lastZ), 1);
    this.lastX = this.pos.x;
    this.lastZ = this.pos.z;
    const pace = dt > 0 ? moved / dt / Math.max(0.5, this.baseSpeed) : 0;
    this.gait += ((moving ? Math.min(1, pace) : 0) - this.gait) * Math.min(1, dt * 8);
    this.gaitPhase += (moved / (this.legLen * this.size * 4.5)) * Math.PI * 2;

    const kind = this.def.kind;
    const cfg = GAIT[kind];
    const a = this.gait;
    const s = Math.sin(this.gaitPhase), c = Math.cos(this.gaitPhase);
    const h = this.hitPunch * this.hitPunch;
    const k = Math.min(1, dt * 16);
    const idle = Math.sin(this.t * 2.4);

    // Body: highest as the legs pass each other, squash and rock back on hits.
    this.body.position.y = Math.abs(c) * cfg.bob * a;
    let sx = 1 + 0.3 * h, sy = 1 - 0.28 * h;
    this.body.rotation.set(-0.5 * h, 0, 0);
    if (this.tilt.lengthSq() > 1e-6) {
      // World lean → body space (body faces +z, mesh yaw = rotation.y). +X pitch tips the top toward +z, −Z roll toward +x.
      const yaw = this.mesh.rotation.y, cy = Math.cos(yaw), sy = Math.sin(yaw);
      const lx = this.tilt.x * cy - this.tilt.y * sy;
      const lz = this.tilt.x * sy + this.tilt.y * cy;
      this.body.rotation.x += lz;
      this.body.rotation.z -= lx;
      this.tilt.multiplyScalar(Math.max(0, 1 - dt * TILT_RECOVER));
    }
    if (kind === 'bloater') {
      // No legs: waddle side to side and jiggle like a water balloon.
      this.body.rotation.z = s * 0.16 * a;
      const jiggle = Math.sin(this.gaitPhase * 2) * 0.08 * a + idle * 0.025;
      sy *= 1 + jiggle;
      sx *= 1 - jiggle * 0.5;
    }
    this.body.scale.set(sx, sy, sx);

    // Legs. Bipeds: left leg's hip angle is +s·amp, right is −s·amp; a knee
    // folds while its foot travels forward (hip angle falling).
    let crouch = 0;
    if (this.ability === 'chargeTele') crouch = 0.6;
    this.legs.forEach((l, i) => {
      // Spitter trots: diagonal pairs (back-left + front-right) move together.
      const sign = kind === 'spitter' ? (i === 0 || i === 3 ? 1 : -1) : i === 0 ? 1 : -1;
      this.setLimb(l, sign * s * cfg.legs * a - crouch * 0.5, Math.max(0, -sign * c) * 0.9 * a + crouch, h * 0.35, k);
    });

    // Torso: lean into the walk, roll onto the stance leg, rear back to wind up.
    let lean = cfg.lean * (0.4 + 0.6 * a) + idle * 0.015;
    if (this.windup > 0) lean -= 0.3;
    if (this.ability === 'chargeTele') lean += 0.35;
    if (this.ability === 'charge') lean += 0.45;
    if (this.ability === 'slamTele' || this.ability === 'summonTele') lean -= 0.22;
    if (this.torso !== this.body) {
      this.torso.rotation.x += (lean - this.torso.rotation.x) * k;
      this.torso.rotation.z += (c * 0.07 * a - this.torso.rotation.z) * k;
    }
    if (this.head) {
      // Nod on every footfall; a little lazy idle tilt otherwise.
      this.head.rotation.x = -Math.abs(s) * 0.12 * a - lean * 0.5;
      this.head.rotation.z = Math.sin(this.t * 1.3) * 0.06 * (1 - a) - c * 0.05 * a;
    }

    // Arms.
    this.arms.forEach((l, i) => {
      const sign = i === 0 ? 1 : -1;
      let swing: number, bend: number, splay = h * 0.9;
      if (kind === 'grunt') {
        this.zombieArm(i, s, a);
        swing = armOut.swing;
        bend = armOut.bend;
        if (this.windup > 0 || this.ability === 'slamTele') { swing = -2.7; bend = -0.4; } // both fists overhead, then the lerp slams them down
        else if (this.ability === 'chargeTele' || this.ability === 'charge') { swing = 0.5; bend = -0.3; } // arms swept back
      } else {
        // Golem-style: arms swing against the same-side leg, elbows soft.
        swing = -sign * s * cfg.arms * a;
        bend = -0.25 - Math.max(0, -swing) * 0.4;
        if (this.windup > 0) { swing = -2.2; bend = -0.7; }
        switch (this.ability) {
          case 'slamTele': swing = -2.9; bend = -0.3; break;
          case 'summonTele': swing = -2.5; bend = -0.2; splay += 0.6; break;
          case 'burst': swing = -0.3; bend = -0.2; splay += 1.3; break;
          case 'chargeTele': swing = 0.6; bend = -0.4; break;
          case 'charge': swing = 0.9; bend = -0.2; break;
        }
      }
      this.setLimb(l, swing, bend, splay, k);
    });
  }

  /**
   * Zombie arm pose for one arm (i: 0 = −x side, 1 = +x side), written into
   * armOut. swing is the shoulder pitch (0 hangs down, −π/2 points straight
   * ahead, −π straight up); bend is the elbow (negative folds the forearm up/forward).
   * s = sin(gaitPhase) (+1/−1 at full stride), a = gait amount (0 standing → 1 walking).
   */
  private zombieArm(i: number, s: number, a: number): void {
    // TODO(human)
    armOut.swing = -Math.PI / 2;
    armOut.bend = 0;
  }

  private setLimb(l: Limb, swing: number, bend: number, splay: number, k: number): void {
    l.root.rotation.x += (swing - l.root.rotation.x) * k;
    l.root.rotation.z += (l.side * splay - l.root.rotation.z) * k;
    l.joint.rotation.x += (bend - l.joint.rotation.x) * k;
  }

  /** Body-space position of a group (no rotations exist yet while building). */
  private origin(o: THREE.Object3D): THREE.Vector3 {
    const v = new THREE.Vector3();
    for (let n: THREE.Object3D | null = o; n && n !== this.body; n = n.parent) v.add(n.position);
    return v;
  }

  /** A pivot group at body-space (x, y, z), hung under `parent`. */
  private pivot(parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group {
    const g = new THREE.Group();
    g.position.set(x, y, z).sub(this.origin(parent));
    parent.add(g);
    return g;
  }

  /** A bendy two-segment limb hanging from body-space (x, yTop, z), `len` long. */
  private limb(parent: THREE.Object3D, w: number, len: number, d: number, mat: Paint, x: number, yTop: number, z: number): Limb {
    const root = this.pivot(parent, x, yTop, z);
    const half = len / 2;
    const o = Math.min(w, d) * 0.5; // overlap so the bend never shows a gap
    this.part(w, half + o / 2, d, mat, x, yTop - (half + o / 2) / 2, z, root);
    const joint = this.pivot(root, x, yTop - half, z);
    this.part(w * 0.96, half + o / 2, d * 0.96, mat, x, yTop - half - (half - o / 2) / 2, z, joint);
    return { root, joint, side: Math.sign(x) || 1 };
  }

  /** A box at body-space (x, y, z), attached to `parent` (default: the body). Set `.rotation` on the result to tilt it. */
  private part(w: number, h: number, d: number, paint: Paint, x: number, y: number, z: number, parent: THREE.Object3D = this.body): { rotation: THREE.Euler; scale: THREE.Vector3 } {
    return this.shape(geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d)), paint, x, y, z, parent);
  }

  /** Any geometry as a part; it is merged into its pivot's mesh by flushParts. */
  private shape(g: THREE.BufferGeometry, paint: Paint, x: number, y: number, z: number, parent: THREE.Object3D = this.body): { rotation: THREE.Euler; scale: THREE.Vector3 } {
    const spec: PartSpec = { geo: g, paint, pos: new THREE.Vector3(x, y, z).sub(this.origin(parent)), rotation: new THREE.Euler(), scale: new THREE.Vector3(1, 1, 1) };
    const list = this.pending!.get(parent);
    if (list) list.push(spec); else this.pending!.set(parent, [spec]);
    return spec;
  }

  /**
   * Turns the recorded parts into at most two meshes per pivot (lit + glow). Pivots stay as they
   * were, so the rig animates exactly as before; only the number of draw calls changes.
   */
  private flushParts(key: string): void {
    const litMat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
    this.mats.push(litMat);
    const cached = mergedCache.get(key);
    const built: THREE.BufferGeometry[] = [];
    let k = 0;
    for (const [pivot, specs] of this.pending!) {
      for (const glow of [false, true]) {
        const mine = specs.filter((sp) => sp.paint.glow === glow);
        if (!mine.length) continue;
        const g = cached ? cached[k] : mergeSpecs(mine);
        k++;
        if (!cached) built.push(g);
        let mat: THREE.Material = litMat;
        if (glow) mat = this.glowMat ??= new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true });
        const mesh = new THREE.Mesh(g, mat);
        mesh.castShadow = !glow;
        pivot.add(mesh);
      }
    }
    if (!cached) mergedCache.set(key, built);
    this.pending = null;
  }

  /** Torso group pivoting at hip height; arms and head hang off it. */
  private makeTorso(hipY: number): THREE.Group {
    this.torso = this.pivot(this.body, 0, hipY, 0);
    this.torso.rotation.order = 'ZXY';
    return this.torso;
  }

  private buildMesh(): void {
    const look = ENEMY_LOOKS[this.biome];
    // The tint moves hue and saturation only: lightness stays the base colour's, so a foe keeps the
    // same contrast against the floor in every biome (dark biomes would otherwise swallow dark foes).
    // Bloaters keep their orange untouched: it's how players spot the bomber in a crowd.
    const amount = this.def.kind === 'bloater' ? 0 : look.amount;
    const base = new THREE.Color(this.def.color), hsl = { h: 0, s: 0, l: 0 };
    base.getHSL(hsl);
    const tinted = base.clone().lerp(new THREE.Color(look.tint), amount);
    const th = { h: 0, s: 0, l: 0 };
    tinted.getHSL(th);
    const c = tinted.setHSL(th.h, th.s, hsl.l).getHex();
    const main = lit(c);
    const dark = lit(new THREE.Color(c).multiplyScalar(0.55).getHex());
    // Two extra tones give the blocks a light/shadow read: raised plates catch light, recesses sink.
    const light = lit(new THREE.Color(c).lerp(new THREE.Color(0xffffff), 0.22).getHex());
    const deep = lit(new THREE.Color(c).multiplyScalar(0.32).getHex());
    const bone = lit(0xe6dcc2);
    const maw = lit(0x1a0d0a);
    const eye = glowing(0xffe14d);
    const red = glowing(0xff2a2a);
    // All coordinates below are in body space (feet at y = 0, facing +z);
    // part/limb/pivot convert them into whichever pivot they hang from.
    // Front faces in the centre of chests/heads are left clear: biome dressing (enemyLooks.ts) sits there.
    switch (this.def.kind) {
      case 'grunt': {
        this.legLen = 0.28;
        for (const x of [-0.12, 0.12]) {
          const leg = this.limb(this.body, 0.16, 0.28, 0.18, dark, x, 0.28, 0);
          this.part(0.18, 0.07, 0.25, deep, x, 0.035, 0.04, leg.joint); // boot
          this.legs.push(leg);
        }
        const torso = this.makeTorso(0.28);
        this.part(0.52, 0.42, 0.36, main, 0, 0.48, 0, torso);
        this.part(0.36, 0.16, 0.1, light, 0, 0.6, -0.2, torso).rotation.x = 0.3; // hunched back
        this.part(0.55, 0.07, 0.38, deep, 0, 0.3, 0, torso); // belt
        this.part(0.08, 0.06, 0.02, bone, 0.15, 0.3, 0.195, torso); // buckle, off-centre (volcanic crack runs down the middle)
        this.part(0.22, 0.15, 0.03, dark, 0, 0.2, 0.15, torso).rotation.x = 0.12; // loincloth
        for (const x of [-0.33, 0.33]) {
          const arm = this.limb(torso, 0.13, 0.36, 0.13, dark, x, 0.64, 0.05);
          this.part(0.17, 0.12, 0.19, main, x, 0.66, 0.05, arm.root); // shoulder lump
          this.part(0.16, 0.13, 0.16, main, x, 0.3, 0.05, arm.joint); // fist
          for (const dx of [-0.05, 0, 0.05]) this.part(0.03, 0.06, 0.03, bone, x + dx, 0.215, 0.1, arm.joint); // claws
          this.arms.push(arm);
        }
        const head = (this.head = this.pivot(torso, 0, 0.69, 0));
        this.part(0.34, 0.3, 0.3, dark, 0, 0.84, 0.02, head);
        this.part(0.3, 0.1, 0.13, main, 0, 0.72, 0.15, head); // underbite jaw
        for (const x of [-0.09, 0.09]) this.part(0.04, 0.07, 0.04, bone, x, 0.79, 0.2, head); // tusks
        for (const s of [-1, 1]) {
          // Angry brows (centre left free for the abyss third eye) and pointed ears.
          this.part(0.11, 0.035, 0.05, deep, s * 0.085, 0.915, 0.18, head).rotation.z = s * 0.35;
          this.part(0.05, 0.12, 0.06, main, s * 0.2, 0.88, 0, head).rotation.z = -s * 0.6;
        }
        this.part(0.07, 0.05, 0.02, eye, -0.08, 0.87, 0.18, head);
        this.part(0.07, 0.05, 0.02, eye, 0.08, 0.87, 0.18, head);
        break;
      }
      case 'spitter': {
        this.legLen = 0.2;
        // Order matters for the trot: back-left, back-right, front-left, front-right.
        for (const [x, z] of [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.18], [0.2, 0.18]]) {
          const leg = this.limb(this.body, 0.1, 0.2, 0.1, dark, x, 0.2, z);
          this.part(0.12, 0.05, 0.16, deep, x, 0.025, z + 0.03, leg.joint); // clawed foot
          this.legs.push(leg);
        }
        this.part(0.55, 0.32, 0.55, main, 0, 0.34, 0);
        this.part(0.44, 0.05, 0.46, light, 0, 0.19, 0.02); // pale belly
        for (const s of [-1, 1]) {
          this.part(0.04, 0.2, 0.42, dark, s * 0.29, 0.37, 0); // flank plates
          for (const z of [-0.18, 0.18]) this.part(0.13, 0.15, 0.17, main, s * 0.26, 0.29, z); // haunches
        }
        this.part(0.17, 0.14, 0.2, main, 0, 0.36, -0.34).rotation.x = 0.2; // tail
        this.part(0.1, 0.09, 0.2, dark, 0, 0.42, -0.5).rotation.x = 0.45;
        const head = (this.head = this.pivot(this.body, 0, 0.5, -0.05));
        this.part(0.32, 0.26, 0.38, main, 0, 0.6, 0.1, head);
        this.part(0.14, 0.12, 0.3, dark, 0, 0.6, 0.42, head); // upper snout
        this.part(0.12, 0.05, 0.28, deep, 0, 0.525, 0.4, head); // lower jaw
        this.part(0.15, 0.03, 0.3, maw, 0, 0.555, 0.41, head); // mouth slit
        for (const x of [-0.045, 0.045]) this.part(0.025, 0.05, 0.025, bone, x, 0.53, 0.55, head); // fangs
        this.part(0.2, 0.11, 0.17, glowing(0x9dff4a), 0, 0.47, 0.25, head); // acid sac: the "it spits" tell
        for (const x of [-0.1, 0.1]) this.part(0.1, 0.035, 0.08, deep, x, 0.725, 0.27, head); // brow ridges
        this.part(0.06, 0.06, 0.02, eye, -0.1, 0.68, 0.3, head);
        this.part(0.06, 0.06, 0.02, eye, 0.1, 0.68, 0.3, head);
        break;
      }
      case 'bloater': {
        this.legLen = 0.25;
        this.shape(geo('ico1', () => new THREE.IcosahedronGeometry(0.42, 1)), main, 0, 0.46, 0);
        for (const x of [-0.16, 0.16]) this.part(0.14, 0.08, 0.18, dark, x, 0.04, 0.05); // stubby feet
        for (const s of [-1, 1]) this.part(0.1, 0.12, 0.1, dark, s * 0.42, 0.42, 0.05).rotation.z = s * 0.5; // nub arms
        // Pustules: lighter, so the sack looks swollen.
        // Placed by direction from the sack's centre, so each one sits half out of the surface.
        for (const [x, y, z, r] of [[0.7, 0.5, 0.3, 0.13], [-0.75, 0.35, 0.4, 0.11], [0.45, -0.5, 0.7, 0.1], [-0.6, -0.3, -0.6, 0.13], [0.1, 0.6, -0.75, 0.11]]) {
          const n = Math.hypot(x, y, z), k = 0.4 / n;
          this.part(r, r, r, light, x * k, 0.46 + y * k, z * k).rotation.set(0.6, 0.6, 0);
        }
        // Fuse with a spark: reads as "bomb" from across the screen.
        this.part(0.16, 0.06, 0.16, deep, 0, 0.88, 0);
        this.part(0.04, 0.15, 0.04, dark, 0.02, 0.97, 0).rotation.z = -0.3;
        this.part(0.08, 0.08, 0.08, glowing(0xfff0a0), 0.05, 1.06, 0);
        this.part(0.08, 0.08, 0.02, red, -0.12, 0.52, 0.4);
        this.part(0.08, 0.08, 0.02, red, 0.12, 0.52, 0.4);
        // Grin: a glowing slit that curls up at the corners.
        this.part(0.18, 0.035, 0.02, glowing(0xffc84a), 0, 0.37, 0.405);
        for (const s of [-1, 1]) this.part(0.07, 0.035, 0.02, glowing(0xffc84a), s * 0.12, 0.39, 0.395).rotation.z = s * 0.5;
        break;
      }
      case 'warden': {
        this.legLen = 0.6;
        for (const x of [-0.3, 0.3]) {
          const leg = this.limb(this.body, 0.32, 0.6, 0.36, dark, x, 0.6, 0);
          this.part(0.38, 0.14, 0.5, deep, x, 0.07, 0.07, leg.joint); // foot
          this.part(0.24, 0.2, 0.08, main, x, 0.3, 0.2, leg.joint); // knee cap
          this.legs.push(leg);
        }
        const torso = this.makeTorso(0.6);
        this.part(1.2, 0.85, 0.8, main, 0, 1.02, 0, torso);
        for (const s of [-1, 1]) {
          this.part(0.5, 0.2, 0.06, light, s * 0.3, 1.33, 0.42, torso); // pectoral slabs (above the dressing zone)
          this.part(0.04, 0.5, 0.5, dark, s * 0.61, 1.0, 0, torso); // side ribs
        }
        this.part(1.24, 0.12, 0.84, deep, 0, 0.66, 0, torso); // belt
        this.part(0.2, 0.14, 0.04, light, 0, 0.66, 0.43, torso);
        // Crystal shards growing out of the back.
        for (const [x, y, h] of [[-0.25, 1.25, 0.35], [0.1, 1.35, 0.5], [0.35, 1.2, 0.3]])
          this.part(0.12, h, 0.12, lit(0xd6a8ff), x, y, -0.45, torso).rotation.x = -0.5;
        for (const x of [-0.78, 0.78]) {
          const arm = this.limb(torso, 0.3, 0.9, 0.3, main, x, 1.3, 0.05);
          this.part(0.45, 0.32, 0.55, dark, x, 1.36, 0, arm.root); // shoulder pad rides the arm
          this.part(0.42, 0.36, 0.42, dark, x, 0.4, 0.05, arm.joint); // stone fist
          this.part(0.44, 0.08, 0.1, light, x, 0.3, 0.22, arm.joint); // knuckles
          this.arms.push(arm);
        }
        const head = (this.head = this.pivot(torso, 0, 1.44, 0));
        this.part(0.58, 0.48, 0.5, dark, 0, 1.68, 0.05, head);
        this.part(0.46, 0.14, 0.16, main, 0, 1.49, 0.26, head); // jaw
        for (const x of [-0.14, 0.14]) this.part(0.06, 0.08, 0.04, bone, x, 1.58, 0.33, head);
        this.part(0.6, 0.08, 0.1, deep, 0, 1.8, 0.29, head); // brow
        for (const s of [-1, 1]) {
          this.part(0.1, 0.4, 0.1, dark, s * 0.25, 2.05, 0, head).rotation.z = -s * 0.4;
          this.part(0.11, 0.12, 0.11, bone, s * 0.32, 2.21, 0, head).rotation.z = -s * 0.4; // horn tips
        }
        this.part(0.12, 0.06, 0.02, red, -0.13, 1.72, 0.31, head);
        this.part(0.12, 0.06, 0.02, red, 0.13, 1.72, 0.31, head);
        break;
      }
      case 'colossus': {
        this.legLen = 0.85;
        for (const x of [-0.5, 0.5]) {
          const leg = this.limb(this.body, 0.55, 0.85, 0.6, dark, x, 0.85, 0);
          this.part(0.62, 0.18, 0.8, deep, x, 0.09, 0.1, leg.joint); // foot
          this.part(0.4, 0.3, 0.1, main, x, 0.45, 0.32, leg.joint); // knee plate
          this.legs.push(leg);
        }
        const torso = this.makeTorso(0.85);
        this.part(1.8, 1.2, 1.1, main, 0, 1.45, 0, torso);
        this.part(1.86, 0.2, 1.16, deep, 0, 0.95, 0, torso); // waist band
        for (const s of [-1, 1]) {
          this.part(0.7, 0.18, 0.04, light, s * 0.5, 1.97, 0.565, torso); // upper chest plates: thin, so the camera sees the abyss eyes below
          this.part(0.36, 0.2, 0.06, dark, s * 0.62, 1.05, 0.57, torso); // lower plates
          // Exhaust stacks on the back, glowing at the mouth.
          this.part(0.2, 0.5, 0.2, dark, s * 0.72, 2.1, -0.5, torso).rotation.x = -0.3;
          this.part(0.14, 0.06, 0.14, red, s * 0.72, 2.37, -0.58, torso).rotation.x = -0.3;
        }
        this.part(0.45, 0.45, 0.06, red, 0, 1.5, 0.56, torso);
        for (const x of [-1.25, 1.25]) {
          const arm = this.limb(torso, 0.45, 1.25, 0.45, main, x, 1.85, 0.1);
          this.part(0.75, 0.75, 0.75, dark, x, 1.95, 0, arm.root);
          for (const dx of [-0.17, 0.17]) this.part(0.14, 0.35, 0.14, light, x + dx, 2.42, 0, arm.root).rotation.z = -Math.sign(x) * (dx * Math.sign(x) > 0 ? 0.5 : 0.1); // shoulder spikes
          this.part(0.52, 0.3, 0.52, light, x, 0.95, 0.12, arm.joint); // bracer
          this.part(0.65, 0.6, 0.65, dark, x, 0.45, 0.15, arm.joint); // fist swings with the forearm
          this.part(0.68, 0.12, 0.14, light, x, 0.3, 0.44, arm.joint); // knuckles
          this.arms.push(arm);
        }
        const head = (this.head = this.pivot(torso, 0, 2.05, 0));
        this.part(0.8, 0.7, 0.7, dark, 0, 2.4, 0.05, head);
        this.part(0.66, 0.18, 0.2, main, 0, 2.14, 0.36, head); // jaw
        this.part(0.84, 0.1, 0.12, deep, 0, 2.56, 0.4, head); // brow
        this.part(0.14, 0.2, 0.62, light, 0, 2.82, 0, head); // crest
        this.part(0.62, 0.1, 0.04, red, 0, 2.45, 0.42, head);
        break;
      }
    }
    const dress = look.dress[this.def.kind];
    if (dress) {
      const pivots: Record<Pivot, THREE.Object3D> = {
        body: this.body, torso: this.torso, head: this.head ?? this.torso,
        armL: this.arms[0]?.root ?? this.torso, armR: this.arms[1]?.root ?? this.torso,
      };
      dress((w, h, d, color, x, y, z, on = 'body', glow = false) => this.part(w, h, d, glow ? glowing(color) : lit(color), x, y, z, pivots[on]));
    }
    if (this.elite) {
      // Small gold crown so elites read at a glance, even mid-crowd. It sits on the head so it nods along.
      const gold = glowing(0xffd23f);
      const top = this.def.height + 0.05;
      const on = this.head ?? this.body;
      this.part(0.36, 0.08, 0.36, gold, 0, top, 0, on);
      for (const [x, z] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]]) this.part(0.07, 0.14, 0.07, gold, x, top + 0.1, z, on);
    }
    this.flushParts(`${this.def.kind}|${this.elite ? 1 : 0}|${this.biome}`);
  }

  dispose(): void {
    this.bar.dispose();
    for (const m of this.mats) m.dispose();
    this.glowMat?.dispose();
    if (this.mark) { this.mark.group.removeFromParent(); this.mark.dispose(); }
  }
}
