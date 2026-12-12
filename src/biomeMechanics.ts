/**
 * One twist per biome for each common foe (grunt, spitter, bloater). The roles stay the same
 * everywhere (brawler / shooter / bomber); each biome adds one rule on top, so a new biome
 * teaches one new thing instead of a new roster. Quarry is the baseline and has none.
 *
 *            Grunt                      Spitter                       Bloater (on burst)
 * meadow     comes in packs of 3        shot leaves a slowing cloud   releases 3 swarmlings
 * frost      ice shield: −55 % frontal  hit chills (slow)             leaves an ice patch
 * volcanic   burning footprints         lobbed shot splashes          leaves a lava pool
 * elven      hit roots you 0.6 s        archer: kites at long range   wisp: faint until close
 * city       shield: −85 % ranged front crossbow: aims, heavy bolt    powder keg: sets off others
 * neon       glitch-steps toward you    3-shot bursts                 blinks sideways
 * abyss      splits in two on death     hit pulls you to it           leaves a void that drags
 */
import * as THREE from 'three';
import type { Enemy } from './enemies';
import type { Game } from './game';
import { SOLID, STEP_H, VOID_H } from './world';
import type { BiomeId } from './biomes';

const v = new THREE.Vector3();

/** Set while a mechanic spawns helpers, so the helpers don't trigger their own spawn twists. */
let spawningHelpers = false;

function helpers(g: Game, e: Enemy, n: number, hpFrac: number, spread: number, summoned = false): void {
  plainSpawns(() => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random();
      const c = g.world.nearestCell(e.pos.x + Math.cos(a) * spread, e.pos.z + Math.sin(a) * spread);
      const h = g.spawnEnemy('grunt', c.x, c.z);
      h.mech.helper = true;
      h.summoned = summoned;
      h.weaken(hpFrac);
    }
  });
}

/** Can a foe stand at (x, z), stepping from height y? */
function standable(g: Game, x: number, z: number, y: number): boolean {
  const top = g.world.topAt(x, z);
  return top !== VOID_H && g.world.levelAt(x, z) !== SOLID && top <= y + STEP_H;
}

/** Instant hop with a puff at both ends, so a blink is never a silent teleport. */
function blink(g: Game, e: Enemy, x: number, z: number, color: number): boolean {
  if (!standable(g, x, z, e.y)) return false;
  g.fx.burst(v.set(e.pos.x, e.y + 0.5, e.pos.z), color, 10, 3, 0.3);
  e.pos.x = x; e.pos.z = z;
  g.fx.burst(v.set(x, e.y + 0.5, z), color, 10, 3, 0.3);
  return true;
}

// ─── Hooks called from Game / Enemy ──────────────────────────

/** Runs `fn` with spawn twists off: a boss's own summons must not each bring a pack. */
export function plainSpawns<T>(fn: () => T): T {
  const was = spawningHelpers;
  spawningHelpers = true;
  try { return fn(); } finally { spawningHelpers = was; }
}

/** Right after a foe is spawned. */
export function onSpawn(g: Game, e: Enemy): void {
  if (spawningHelpers || e.elite || e.def.boss) return;
  if (e.biome === 'meadow' && e.def.kind === 'grunt') {
    // A pack of three at half health each: more bodies, the same total threat (a bit more, by design).
    e.weaken(0.5);
    helpers(g, e, 2, 0.5, 0.9);
  }
}

/** Every frame of a living foe, after its normal behaviour. */
export function tick(g: Game, e: Enemy, dt: number, moving: boolean): void {
  const m = e.mech;
  const p = g.player;
  const dx = p.pos.x - e.pos.x, dz = p.pos.z - e.pos.z, dist = Math.hypot(dx, dz) || 1e-4;
  m.t -= dt;
  switch (`${e.biome}:${e.def.kind}`) {
    case 'volcanic:grunt':
      if (moving && m.t <= 0) {
        m.t = 0.45;
        g.hazards.add('burn', e.pos.x, e.y, e.pos.z, 0.42, 2.2, e.dmg * 0.25);
      }
      break;
    case 'neon:grunt':
      if (m.t <= 0 && moving && dist > 3) {
        m.t = 3.5 + Math.random();
        const step = Math.min(2, dist - 1.5);
        blink(g, e, e.pos.x + (dx / dist) * step, e.pos.z + (dz / dist) * step, 0x3df2ff);
      }
      break;
    case 'neon:bloater':
      if (e.fuse < 0 && m.t <= 0 && dist < 7) {
        m.t = 1.1;
        const side = Math.random() < 0.5 ? -1 : 1;
        blink(g, e, e.pos.x - (dz / dist) * 1.5 * side, e.pos.z + (dx / dist) * 1.5 * side, 0xff3df2);
      }
      break;
    case 'elven:bloater': {
      // A wisp: barely there until it's close, then it lights up.
      const target = e.fuse >= 0 || dist < 4 ? 1 : 0.22;
      m.alpha += (target - m.alpha) * Math.min(1, dt * 6);
      e.setAlpha(m.alpha);
      break;
    }
  }
}

/** A grunt's melee swing just connected. */
export function onMeleeHit(g: Game, e: Enemy): void {
  if (e.biome === 'elven' && e.def.kind === 'grunt') {
    g.rootPlayer(0.6);
  }
}

/** A bloater just burst (not when the player kills it first). */
export function onBurst(g: Game, e: Enemy): void {
  const { x, z } = e.pos, y = e.y;
  switch (e.biome) {
    case 'meadow': helpers(g, e, 3, 0.3, 0.7); break;
    case 'frost': g.hazards.add('ice', x, y, z, 2.2, 3.5); break;
    case 'volcanic': g.hazards.add('burn', x, y, z, 1.8, 4, e.dmg * 0.3); break;
    case 'abyss': g.hazards.add('pull', x, y, z, 2.4, 2.2, e.dmg * 0.15); break;
    case 'city':
      // Powder keg: every bloater near the blast lights its fuse at once.
      for (const o of g.enemies) {
        if (o === e || o.dead || o.def.kind !== 'bloater') continue;
        if (Math.hypot(o.pos.x - x, o.pos.z - z) < 3.2) o.fuse = o.fuse < 0 ? 0.35 : Math.min(o.fuse, 0.35);
      }
      break;
  }
}

/** A foe just died. */
export function onDeath(g: Game, e: Enemy, byPlayer: boolean): void {
  if (byPlayer && e.biome === 'abyss' && e.def.kind === 'grunt' && !e.mech.helper && !e.elite) helpers(g, e, 2, 0.35, 0.6);
}

/**
 * Damage taken multiplier from a hit travelling along (dirX, dirZ). Shields only work from
 * the front: flanking (or a pulse, which has no direction) gets full damage.
 */
export function takenMul(g: Game, e: Enemy, dirX: number, dirZ: number, ranged: boolean): number {
  if (dirX === 0 && dirZ === 0) return 1;
  // Grunts: frost shield (all hits), city shield (ranged). The Iron Captain bosses take −60 % from the front.
  const shield = e.def.boss ? (e.biome === 'city' ? 0.4 : 1)
    : e.def.kind !== 'grunt' ? 1
    : e.biome === 'frost' ? 0.45 : e.biome === 'city' && ranged ? 0.15 : 1;
  if (shield === 1) return 1;
  const fy = e.mesh.rotation.y;
  // The hit travels toward the foe; it is frontal when it comes against the way the foe faces.
  const front = -(Math.sin(fy) * dirX + Math.cos(fy) * dirZ);
  if (front < 0.5) return 1;
  if (e.mech.blockFx <= 0) {
    e.mech.blockFx = 0.25;
    g.fx.burst(v.set(e.pos.x + Math.sin(fy) * 0.4, e.y + 0.6, e.pos.z + Math.cos(fy) * 0.4), e.biome === 'frost' ? 0xd8f4ff : 0xc9ccd6, 6, 2.5, 0.25);
  }
  return shield;
}

// ─── Spitters ────────────────────────────────────────────────

/** Preferred band of distance for a spitter: it backs off inside `near`, closes in beyond `far`. */
export function spitterBand(e: Enemy): { near: number; far: number; sight: number } {
  return e.biome === 'elven' ? { near: 7, far: 10.5, sight: 13 } : { near: 4.5, far: 8.5, sight: 11 };
}

/**
 * Fires a spitter's shot with its biome twist. Returns the cooldown multiplier for its next shot.
 * City crossbowmen don't fire here directly: they start an aim (see aimTime) and shoot when it ends.
 */
export function spit(g: Game, e: Enemy, ux: number, uz: number, y: number): number {
  const shot = (speed: number, dmg: number, color: number, extra = {}) => g.enemyShoot(e.pos.x, y, e.pos.z, ux, uz, speed, dmg, color, e, extra);
  switch (e.biome) {
    case 'meadow':
      shot(8.5, e.dmg, 0xe6f05a, { onEnd: (x: number, z: number) => g.hazards.add('cloud', x, g.world.floorY(x, z), z, 1.1, 2.5) });
      return 1;
    case 'frost':
      shot(8.5, e.dmg, 0xbfefff, { onHitPlayer: () => g.slowPlayer(0.6, 1.6) });
      return 1;
    case 'volcanic': {
      // A lobbed blob: on a direct hit it just hurts; if it misses, it splashes where it lands.
      let hit = false;
      shot(7, e.dmg, 0xff7a2f, {
        onHitPlayer: () => { hit = true; },
        onEnd: (x: number, z: number) => { if (!hit) g.explode(x, g.world.floorY(x, z), z, 1.3, e.dmg * 0.7, true); },
      });
      return 1.15;
    }
    case 'elven':
      shot(11, e.dmg, 0x8affd8);
      return 1;
    case 'city':
      shot(19, e.dmg * 1.8, 0xffe0a0);
      return 1.7;
    case 'neon':
      e.mech.burst = 2; // two more follow, see burstTick
      e.mech.burstT = 0.13;
      shot(9.5, e.dmg * 0.55, 0xff3df2);
      return 1.4;
    case 'abyss':
      shot(8, e.dmg, 0xb15cff, { onHitPlayer: () => {
        const dx = e.pos.x - g.player.pos.x, dz = e.pos.z - g.player.pos.z, d = Math.hypot(dx, dz) || 1;
        g.pushPlayer((dx / d) * 1.6, (dz / d) * 1.6);
      } });
      return 1;
    default:
      shot(8.5, e.dmg, 0x9cff57);
      return 1;
  }
}

/** Seconds a spitter aims before firing (0 = fires at once). The aim shows as a red pulse. */
export function aimTime(e: Enemy): number {
  return e.biome === 'city' ? 0.55 : 0;
}

/** Fires the remaining shots of a neon burst. */
export function burstTick(g: Game, e: Enemy, dt: number, y: number): void {
  const m = e.mech;
  if (m.burst <= 0 || (m.burstT -= dt) > 0) return;
  m.burst--;
  m.burstT = 0.13;
  const p = g.player, dx = p.pos.x - e.pos.x, dz = p.pos.z - e.pos.z, d = Math.hypot(dx, dz) || 1;
  g.enemyShoot(e.pos.x, y, e.pos.z, dx / d, dz / d, 9.5, e.dmg * 0.55, 0xff3df2, e);
}

// ─── Bosses ──────────────────────────────────────────────────
/*
 * Each biome's Warden and Colossus keep the shared charge / slam kit and add one signature,
 * always telegraphed (red line or circle) before it lands:
 *
 * meadow    Thornback          charges leave a trail of thorns
 * frost     Glacier Warden     slams freeze a ring of ice around the impact
 * volcanic  Magma Warden       rains lava drops on marked spots around you
 * elven     Elder Treant       calls dryads (elven grunts that root)
 * city      Iron Captain       −60 % damage from the front; calls shieldbearers
 * neon      Sentinel Mk.II     laser lines (a fan of three for the Colossus)
 * abyss     Void Herald        blinks behind you, then a quick slam
 */
const BOSS_NAMES: Partial<Record<BiomeId, [warden: string, colossus: string]>> = {
  meadow: ['Thornback', 'The Bramble Colossus'],
  frost: ['Glacier Warden', 'The Frost Colossus'],
  volcanic: ['Magma Warden', 'The Molten Colossus'],
  elven: ['Elder Treant', 'The Ancient Grove'],
  city: ['Iron Captain', 'The Iron King'],
  neon: ['Sentinel Mk.II', 'The Overmind'],
  abyss: ['Void Herald', 'The Hollow King'],
};

/** Shown on the boss bar and banners. */
export function bossName(e: Enemy): string {
  const n = BOSS_NAMES[e.biome];
  return n && e.def.boss ? n[e.def.kind === 'colossus' ? 1 : 0] : e.def.name;
}

/** Every frame of a charge (meadow: lays thorns behind). */
export function onCharge(g: Game, e: Enemy, dt: number): void {
  if (e.biome !== 'meadow' || !e.def.boss) return;
  if ((e.mech.trail -= dt) > 0) return;
  e.mech.trail = 0.07;
  g.hazards.add('thorn', e.pos.x, e.y, e.pos.z, e.def.kind === 'colossus' ? 0.8 : 0.6, 3.5, e.dmg * 0.35);
}

/** A kit slam just landed (frost: a ring of ice around it). */
export function onSlam(g: Game, e: Enemy, r: number): void {
  if (e.biome !== 'frost' || !e.def.boss) return;
  const n = e.def.kind === 'colossus' ? 12 : 8;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const x = e.pos.x + Math.cos(a) * r * 0.85, z = e.pos.z + Math.sin(a) * r * 0.85;
    if (g.world.topAt(x, z) === VOID_H) continue;
    g.hazards.add('ice', x, g.world.floorY(x, z), z, 0.9, 4);
  }
}

/** Living helpers a boss has called; capped so a long fight doesn't flood the arena. */
function calledAlive(g: Game): number {
  return g.enemies.filter((o) => !o.dead && o.summoned && o.mech.helper).length;
}

/** Fires the timed signature when its cooldown is up and the boss isn't mid-ability. */
export function bossTick(g: Game, e: Enemy, dt: number): void {
  if (!e.def.boss || !e.kitIdle) return;
  const sig = SIGNATURES[e.biome];
  if (!sig || (e.mech.sig -= dt) > 0) return;
  const colossus = e.def.kind === 'colossus';
  e.mech.sig = (colossus ? 7 : 9) + Math.random() * 2;
  sig(g, e, colossus);
}

const SIGNATURES: Partial<Record<BiomeId, (g: Game, e: Enemy, colossus: boolean) => void>> = {
  volcanic: (g, e, colossus) => {
    const p = g.player, n = colossus ? 9 : 6;
    for (let i = 0; i < n; i++) {
      // The first drop is on you; the rest fall around, staggered, so there's a path out.
      const a = Math.random() * Math.PI * 2, d = i === 0 ? 0 : 1.5 + Math.random() * 2.5;
      const c = g.world.nearestCell(p.pos.x + Math.cos(a) * d, p.pos.z + Math.sin(a) * d);
      const y = g.world.floorY(c.x, c.z), delay = 1.0 + i * 0.12;
      g.fx.telegraphCircle(c.x, y, c.z, 1.1, delay);
      g.hazards.delay(delay, () => {
        g.explode(c.x, y, c.z, 1.1, e.dmg * 1.1, true);
        g.hazards.add('burn', c.x, y, c.z, 1.0, 3, e.dmg * 0.3);
      });
    }
  },
  elven: (g, e, colossus) => call(g, e, colossus ? 4 : 3),
  city: (g, e, colossus) => call(g, e, colossus ? 3 : 2),
  neon: (g, e, colossus) => {
    const p = g.player, ox = e.pos.x, oz = e.pos.z, y = e.y;
    const base = Math.atan2(p.pos.z - oz, p.pos.x - ox), len = 12, width = colossus ? 1.2 : 1.0;
    for (const off of colossus ? [-0.4, 0, 0.4] : [0]) {
      const ux = Math.cos(base + off), uz = Math.sin(base + off);
      g.fx.telegraphLine(ox, y, oz, ux, uz, len, width, 0.8);
      g.hazards.delay(0.8, () => {
        if (e.dead) return;
        // Distance from the hero to the beam (a segment from where the boss stood).
        const px = p.pos.x - ox, pz = p.pos.z - oz, along = Math.max(0, Math.min(len, px * ux + pz * uz));
        const off2 = Math.hypot(px - ux * along, pz - uz * along);
        // Rock stops the beam: ducking behind a pillar is the counter.
        if (off2 < width / 2 + p.radius && g.world.lineClear(ox, oz, p.pos.x, p.pos.z, y + 1)) g.damagePlayer(e.dmg * 1.6, e);
        for (let k = 0; k < len; k += 0.8) g.fx.burst(v.set(ox + ux * k, y + 1, oz + uz * k), 0x3df2ff, 2, 2, 0.25);
        g.addShake(0.2);
      });
    }
  },
  abyss: (g, e, colossus) => {
    const p = g.player, dx = p.pos.x - e.pos.x, dz = p.pos.z - e.pos.z, d = Math.hypot(dx, dz) || 1;
    // Land 2.2 past the hero, on the far side, then slam with a short telegraph.
    if (blink(g, e, p.pos.x + (dx / d) * 2.2, p.pos.z + (dz / d) * 2.2, 0x9a3dff)) {
      e.slamNow(g, colossus ? 4 : 3, e.dmg * 1.5, 0.6);
    } else e.mech.sig = 1; // no room behind: try again soon
  },
};

/** Telegraphs a circle around the boss, then calls `n` helpers of its biome (capped at 6 alive). */
function call(g: Game, e: Enemy, n: number): void {
  const room = Math.min(n, 6 - calledAlive(g));
  if (room <= 0) return;
  g.fx.telegraphCircle(e.pos.x, e.y, e.pos.z, 2.4, 0.65);
  g.hazards.delay(0.65, () => { if (!e.dead) helpers(g, e, room, 0.6, 2.4, true); });
}
