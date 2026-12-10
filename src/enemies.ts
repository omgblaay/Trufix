import * as THREE from 'three';
import { ENEMIES, PROJ_Y, ELITE_HP_MULT, ELITE_DMG_MULT, ELITE_SIZE, type EnemyDef, type EnemyKind } from './config';
import type { Game } from './game';
import { HpBar, type BarColor } from './hpbar';
import { GroundMark } from './groundMark';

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

/** Render layer for the see-through-walls pass (see Game.renderGhosts). */
export const GHOST_LAYER = 1;

export class Enemy {
  readonly def: EnemyDef;
  readonly pos = new THREE.Vector3();
  y = 0;
  hp: number;
  readonly maxHp: number;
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
  readonly mesh = new THREE.Group();
  /** Ground disc under elites and bosses so their level reads at a glance. Self-managed: joins the scene on first sync, leaves on dispose. */
  private readonly mark: GroundMark | null;
  readonly knock = new THREE.Vector3();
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
  private readonly mats: THREE.MeshLambertMaterial[] = [];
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

  constructor(kind: EnemyKind, x: number, z: number, hpScale: number, dmgScale: number, speedScale: number, facing: THREE.Quaternion, elite = false) {
    this.def = ENEMIES[kind];
    this.elite = elite;
    this.size = elite ? ELITE_SIZE : 1;
    this.pos.set(x, 0, z);
    this.lastX = x;
    this.lastZ = z;
    this.hp =this.maxHp = this.def.hp * hpScale * (elite ? ELITE_HP_MULT : 1);
    this.dmg = this.def.damage * dmgScale * (elite ? ELITE_DMG_MULT : 1);
    this.baseSpeed = this.def.speed * speedScale * (elite ? 0.9 : 1);
    this.radius = this.def.radius * this.size;
    this.mark = this.def.boss || elite ? new GroundMark(this.radius * 1.1, this.def.boss ? 0xff4a4a : 0xffd23f, false) : null;
    this.maxStep = this.def.boss ? 2 : 1;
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
      if (o instanceof THREE.Mesh) {
        const m = o.material as THREE.Material;
        m.stencilWrite = true;
        m.stencilRef = 1;
        m.stencilFunc = THREE.AlwaysStencilFunc;
        m.stencilZPass = THREE.ReplaceStencilOp;
      }
    });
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
    return this.ability.endsWith('Tele') || this.ability === 'burst';
  }

  // ─── Behaviour ─────────────────────────────────────────────
  update(dt: number, g: Game): void {
    this.t += dt;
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

    if (this.knock.lengthSq() > 0.001) {
      g.world.move(this.pos, this.knock.x * dt, this.knock.z * dt, this.radius, this.maxStep);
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

    this.separate(g, dt);
    const charging = this.ability === 'charge' || this.ability === 'chargeTele';
    this.sync(dt, g, charging ? this.chargeDir.x : dx, charging ? this.chargeDir.z : dz, moving);
  }

  /** Walk down the flow field toward the player. Returns true (moved). */
  private chase(g: Game, dt: number, dist: number, mul = 1): boolean {
    const p = g.player;
    if (this.directT > 0 || dist < 1.4 || !g.world.flowDir(this.pos.x, this.pos.z, dir)) {
      dir.set(p.pos.x - this.pos.x, 0, p.pos.z - this.pos.z).normalize();
    }
    this.directT -= dt;
    const step = this.speed * mul * dt;
    const ox = this.pos.x, oz = this.pos.z;
    g.world.move(this.pos, dir.x * step, dir.z * step, this.radius, this.maxStep);
    // Big bodies can wedge on corners the 1-cell flow field thinks are open.
    if (Math.hypot(this.pos.x - ox, this.pos.z - oz) < step * 0.25) {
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
        if (gap < reach + 0.35) g.damagePlayer(this.dmg * dmgMul, this);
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
    const los = dist < 11 && g.world.lineClear(this.pos.x, this.pos.z, p.pos.x, p.pos.z, eyeY);
    let moving = true;
    if (!los || dist > 8.5) this.chase(g, dt, dist);
    else if (dist < 4.5) g.world.move(this.pos, (-dx / dist) * this.speed * 0.8 * dt, (-dz / dist) * this.speed * 0.8 * dt, this.radius);
    else {
      const side = Math.sin(this.t * 0.8) > 0 ? 1 : -1;
      g.world.move(this.pos, (-dz / dist) * side * this.speed * 0.4 * dt, (dx / dist) * side * this.speed * 0.4 * dt, this.radius);
    }
    if (los && this.attackTimer <= 0) {
      g.enemyShoot(this.pos.x, eyeY, this.pos.z, dx / dist, dz / dist, 8.5, this.dmg, 0x9cff57, this);
      this.attackTimer = this.def.attackCd * (0.8 + Math.random() * 0.5);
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
        g.world.move(this.pos, this.chargeDir.x * step, this.chargeDir.z * step, this.radius, this.maxStep);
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
          this.ability = 'none';
          this.abilityCd = this.kitCd();
        }
        return false;
      default:
        return null;
    }
  }

  private warden(g: Game, dt: number, dx: number, dz: number, dist: number): boolean {
    this.abilityCd -= dt;
    const k = this.runKit(g, dt);
    if (k !== null) return k;
    const moved = this.melee(g, dt, dist, 0.6, 1);
    if (this.abilityCd <= 0 && this.windup <= 0) this.startKit(g, dx, dz, dist);
    return moved;
  }

  private colossus(g: Game, dt: number, dx: number, dz: number, dist: number): boolean {
    const enraged = this.enraged;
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
            const e = g.spawnEnemy(k, c.x, c.z);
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
      g.world.move(this.pos, px * k, pz * k, this.radius, this.maxStep);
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
    const ty = g.world.floorY(this.pos.x, this.pos.z);
    this.y += (ty - this.y) * Math.min(1, dt * 12);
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
    for (const m of this.mats) {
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
    const ty = g.world.floorY(this.pos.x, this.pos.z);
    this.y += (ty - this.y) * Math.min(1, dt * 8);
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
  private limb(parent: THREE.Object3D, w: number, len: number, d: number, mat: THREE.Material, x: number, yTop: number, z: number): Limb {
    const root = this.pivot(parent, x, yTop, z);
    const half = len / 2;
    const o = Math.min(w, d) * 0.5; // overlap so the bend never shows a gap
    this.part(w, half + o / 2, d, mat, x, yTop - (half + o / 2) / 2, z, root);
    const joint = this.pivot(root, x, yTop - half, z);
    this.part(w * 0.96, half + o / 2, d * 0.96, mat, x, yTop - half - (half - o / 2) / 2, z, joint);
    return { root, joint, side: Math.sign(x) || 1 };
  }

  private mat(color: number): THREE.MeshLambertMaterial {
    const m = new THREE.MeshLambertMaterial({ color });
    this.mats.push(m);
    return m;
  }

  /** A box at body-space (x, y, z), attached to `parent` (default: the body). */
  private part(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = this.body): THREE.Mesh {
    const m = new THREE.Mesh(geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z).sub(this.origin(parent));
    m.castShadow = true;
    parent.add(m);
    return m;
  }

  /** Torso group pivoting at hip height; arms and head hang off it. */
  private makeTorso(hipY: number): THREE.Group {
    this.torso = this.pivot(this.body, 0, hipY, 0);
    this.torso.rotation.order = 'ZXY';
    return this.torso;
  }

  private buildMesh(): void {
    const c = this.def.color;
    const main = this.mat(c);
    const dark = this.mat(new THREE.Color(c).multiplyScalar(0.55).getHex());
    const eye = new THREE.MeshBasicMaterial({ color: 0xffe14d });
    const red = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
    // All coordinates below are in body space (feet at y = 0, facing +z);
    // part/limb/pivot convert them into whichever pivot they hang from.
    switch (this.def.kind) {
      case 'grunt': {
        this.legLen = 0.28;
        for (const x of [-0.12, 0.12]) this.legs.push(this.limb(this.body, 0.16, 0.28, 0.18, dark, x, 0.28, 0));
        const torso = this.makeTorso(0.28);
        this.part(0.52, 0.42, 0.36, main, 0, 0.48, 0, torso);
        for (const x of [-0.33, 0.33]) this.arms.push(this.limb(torso, 0.13, 0.36, 0.13, dark, x, 0.64, 0.05));
        const head = (this.head = this.pivot(torso, 0, 0.69, 0));
        this.part(0.34, 0.3, 0.3, dark, 0, 0.84, 0.02, head);
        this.part(0.07, 0.05, 0.02, eye, -0.08, 0.87, 0.18, head);
        this.part(0.07, 0.05, 0.02, eye, 0.08, 0.87, 0.18, head);
        break;
      }
      case 'spitter': {
        this.legLen = 0.2;
        // Order matters for the trot: back-left, back-right, front-left, front-right.
        for (const [x, z] of [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.18], [0.2, 0.18]]) this.legs.push(this.limb(this.body, 0.1, 0.2, 0.1, dark, x, 0.2, z));
        this.part(0.55, 0.32, 0.55, main, 0, 0.34, 0);
        const head = (this.head = this.pivot(this.body, 0, 0.5, -0.05));
        this.part(0.32, 0.26, 0.38, main, 0, 0.6, 0.1, head);
        this.part(0.14, 0.14, 0.3, dark, 0, 0.58, 0.42, head);
        this.part(0.06, 0.06, 0.02, eye, -0.1, 0.68, 0.3, head);
        this.part(0.06, 0.06, 0.02, eye, 0.1, 0.68, 0.3, head);
        break;
      }
      case 'bloater': {
        this.legLen = 0.25;
        const m = new THREE.Mesh(geo('ico', () => new THREE.IcosahedronGeometry(0.42, 0)), main);
        m.position.y = 0.46;
        m.castShadow = true;
        this.body.add(m);
        this.part(0.1, 0.1, 0.12, dark, 0.3, 0.75, 0);
        this.part(0.1, 0.1, 0.12, dark, -0.28, 0.7, 0.1);
        this.part(0.1, 0.14, 0.1, dark, 0, 0.9, -0.1);
        this.part(0.08, 0.08, 0.02, red, -0.12, 0.52, 0.4);
        this.part(0.08, 0.08, 0.02, red, 0.12, 0.52, 0.4);
        break;
      }
      case 'warden': {
        this.legLen = 0.6;
        for (const x of [-0.3, 0.3]) this.legs.push(this.limb(this.body, 0.32, 0.6, 0.36, dark, x, 0.6, 0));
        const torso = this.makeTorso(0.6);
        this.part(1.2, 0.85, 0.8, main, 0, 1.02, 0, torso);
        for (const x of [-0.78, 0.78]) {
          const arm = this.limb(torso, 0.3, 0.9, 0.3, main, x, 1.3, 0.05);
          this.part(0.45, 0.32, 0.55, dark, x, 1.36, 0, arm.root); // shoulder pad rides the arm
          this.arms.push(arm);
        }
        const head = (this.head = this.pivot(torso, 0, 1.44, 0));
        this.part(0.58, 0.48, 0.5, dark, 0, 1.68, 0.05, head);
        this.part(0.1, 0.4, 0.1, dark, -0.25, 2.05, 0, head).rotation.z = 0.4;
        this.part(0.1, 0.4, 0.1, dark, 0.25, 2.05, 0, head).rotation.z = -0.4;
        this.part(0.12, 0.06, 0.02, red, -0.13, 1.72, 0.31, head);
        this.part(0.12, 0.06, 0.02, red, 0.13, 1.72, 0.31, head);
        break;
      }
      case 'colossus': {
        this.legLen = 0.85;
        for (const x of [-0.5, 0.5]) this.legs.push(this.limb(this.body, 0.55, 0.85, 0.6, dark, x, 0.85, 0));
        const torso = this.makeTorso(0.85);
        this.part(1.8, 1.2, 1.1, main, 0, 1.45, 0, torso);
        this.part(0.45, 0.45, 0.06, red, 0, 1.5, 0.56, torso);
        for (const x of [-1.25, 1.25]) {
          const arm = this.limb(torso, 0.45, 1.25, 0.45, main, x, 1.85, 0.1);
          this.part(0.75, 0.75, 0.75, dark, x, 1.95, 0, arm.root);
          this.part(0.65, 0.6, 0.65, dark, x, 0.45, 0.15, arm.joint); // fist swings with the forearm
          this.arms.push(arm);
        }
        const head = (this.head = this.pivot(torso, 0, 2.05, 0));
        this.part(0.8, 0.7, 0.7, dark, 0, 2.4, 0.05, head);
        this.part(0.62, 0.1, 0.04, red, 0, 2.45, 0.42, head);
        break;
      }
    }
    if (this.elite) {
      // Small gold crown so elites read at a glance, even mid-crowd. It sits on the head so it nods along.
      const gold = new THREE.MeshBasicMaterial({ color: 0xffd23f });
      const top = this.def.height + 0.05;
      const on = this.head ?? this.body;
      this.part(0.36, 0.08, 0.36, gold, 0, top, 0, on);
      for (const [x, z] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]]) this.part(0.07, 0.14, 0.07, gold, x, top + 0.1, z, on);
    }
  }

  dispose(): void {
    this.bar.dispose();
    for (const m of this.mats) m.dispose();
    if (this.mark) { this.mark.group.removeFromParent(); this.mark.dispose(); }
  }
}
