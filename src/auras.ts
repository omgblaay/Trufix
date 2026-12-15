import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LEVEL_H } from './config';
import { glowTexture } from './fx';
import type { Game } from './game';
import type { Enemy } from './enemies';
import type { Player } from './player';

/**
 * Passive powers unlocked by maxing a stat card during a run:
 *  - Quick Hands (attack speed) → a ring of bullets orbiting the hero
 *  - Fleet Foot (move speed)    → a slowing field around the hero
 *  - Vampiric (lifesteal)       → a swarm of bats that hunt foes and heal you
 *  - Iron Skin (armor)          → shields orbiting the hero, each eats one hit and reforms
 *  - Wisdom (XP gain)           → a rune circle that pulls XP in from afar and enriches it
 *
 * Each one has three layers: a shader-drawn ground disc showing its area of effect,
 * ambient particles and smoke drifting inside it, and its moving actors.
 */
export type AuraId = 'bullets' | 'slow' | 'bats' | 'aegis' | 'runes';

/** Which card, once maxed, grants which aura. Keep in step with cards.ts AURA_CARDS. */
export const AURA_FOR_CARD: Record<string, AuraId> = { quick: 'bullets', fleet: 'slow', vamp: 'bats', iron: 'aegis', wis: 'runes' };

const SHIELD_COUNT = 3;
const SHIELD_RADIUS = 1.3;
/** Seconds a broken shield takes to reform; each shield keeps its own timer. */
const SHIELD_RESPAWN = 9;
/** Invulnerability after a shield breaks: without it a crowd pops all three in one beat. */
const SHIELD_GRACE = 0.4;
const RUNE_RADIUS = 2.8;
const RUNE_PICKUP_MUL = 2.5;
const RUNE_XP_MUL = 1.2;

export const AURA_INFO: Record<AuraId, { name: string; desc: string }> = {
  bullets: { name: 'Bullet Halo', desc: 'Bullets orbit around you, shredding anything they touch' },
  slow: { name: 'Frost Field', desc: 'Foes near you move 45% slower' },
  bats: { name: 'Bat Swarm', desc: 'Bats hunt foes near you; every bite heals you' },
  aegis: { name: 'Aegis', desc: `${SHIELD_COUNT} shields orbit you; each blocks one hit, then reforms after ${SHIELD_RESPAWN} s` },
  runes: { name: 'Rune Well', desc: `XP is drawn in from ${RUNE_PICKUP_MUL}× farther and is worth +${Math.round((RUNE_XP_MUL - 1) * 100)}%` },
};

/** Main colour of each aura (HUD, showcase buttons, card art). */
export const AURA_COLOR: Record<AuraId, number> = { bullets: 0xffd166, slow: 0x9fe6ff, bats: 0xff2a55, aegis: 0xb9cbe8, runes: 0xb98cff };

const BULLET_COUNT = 6;
const BULLET_RADIUS = 2.1;
const SLOW_RADIUS = 3.6;
const SLOW_MUL = 0.55;
const BAT_COUNT = 14;
/** Bats only hunt foes this close to the hero (horizontal distance); also the drawn disc. */
const BAT_REACH = 4.2;
/** Base damage per bite. Many small bites: 14 bats ≈ the old 5 bats' damage per second. */
const BAT_BITE = 6;
const BAT_HEAL = 0.35;
/** At most this many bats chase the same foe, so the swarm spreads out. */
const BAT_PER_TARGET = 2;

const v1 = new THREE.Vector3();
const rand = (a: number, b: number) => a + Math.random() * (b - a);
/** Whole number of emissions for a rate (per second) this frame, with the fraction rolled. */
const emit = (rate: number, dt: number) => { const n = rate * dt; return Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); };

interface Orbiter {
  mesh: THREE.Object3D;
  /** Last time (aura clock) this orbiter hit each enemy, so it doesn't hit every frame. */
  hits: WeakMap<Enemy, number>;
  x: number;
  z: number;
}

interface Bat {
  root: THREE.Group;
  /** Inner and outer wing segments: [innerL, outerL, innerR, outerR]. */
  wings: THREE.Object3D[];
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  ang: number;
  orbitR: number;
  orbitH: number;
  speed: number;
  flap: number;
  phase: number;
  yaw: number;
  roll: number;
  target: Enemy | null;
  /** Seconds until this bat may pick a new prey. */
  rest: number;
}

interface Shield {
  mesh: THREE.Group;
  /** Seconds until it reforms; 0 = up. */
  down: number;
  /** 0..1 grow-in after reforming. */
  pop: number;
}

/** A blood mote flying from a bitten foe back to the hero along a curve. */
interface Drain {
  spr: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  from: THREE.Vector3;
  ctrl: THREE.Vector3;
  t: number;
  dur: number;
}

export class Auras {
  readonly active = new Set<AuraId>();
  readonly group = new THREE.Group();
  private t = 0;
  private bullets: Orbiter[] = [];
  private bats: Bat[] = [];
  private crystals: THREE.Object3D[] = [];
  private shields: Shield[] = [];
  private glyphs: THREE.Object3D[] = [];
  private discs = new Map<AuraId, { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; born: number }>();
  private drains: Drain[] = [];
  private drainPool: Drain[] = [];
  /** Unlocked since the last update: play their entrance once we have a Game to draw with. */
  private fresh: AuraId[] = [];
  private readonly bulletGeo = new THREE.OctahedronGeometry(0.11);
  private readonly bulletMat = new THREE.MeshBasicMaterial({ color: 0xffe7a0 });
  private readonly crystalGeo = new THREE.OctahedronGeometry(0.1);
  private readonly crystalMat = new THREE.MeshBasicMaterial({ color: 0xd8f6ff, transparent: true, opacity: 0.9 });

  constructor() {
    this.bulletGeo.scale(0.7, 0.7, 2); // a stretched shard pointing along its flight
    this.crystalGeo.scale(0.6, 2.2, 0.6);
  }

  /** Turns on an aura (no-op if it's already on). Returns true when newly unlocked. */
  unlock(id: AuraId): boolean {
    if (this.active.has(id)) return false;
    this.active.add(id);
    this.fresh.push(id);
    if (id === 'bullets') {
      this.addDisc(id, BULLET_RADIUS + 0.6, 2, 0xffb84a, 0xfff1c4, true, BULLET_RADIUS / (BULLET_RADIUS + 0.6));
      for (let i = 0; i < BULLET_COUNT; i++) {
        const m = new THREE.Mesh(this.bulletGeo, this.bulletMat);
        m.add(halo(0xffc94a, 0.75, 0.7), halo(0xffffff, 0.3, 0.6));
        this.group.add(m);
        this.bullets.push({ mesh: m, hits: new WeakMap(), x: 0, z: 0 });
      }
    } else if (id === 'bats') {
      this.addDisc(id, BAT_REACH, 1, 0x2a0410, 0xff2a55, false);
      for (let i = 0; i < BAT_COUNT; i++) {
        const b = makeBat();
        b.root.scale.setScalar(rand(0.8, 1.05));
        this.group.add(b.root);
        this.bats.push({
          ...b, pos: new THREE.Vector3(), vel: new THREE.Vector3(),
          ang: (i / BAT_COUNT) * Math.PI * 2, orbitR: rand(1.3, 3.2), orbitH: rand(0.8, 1.7),
          speed: rand(1.1, 1.9) * (Math.random() < 0.2 ? -1 : 1), flap: rand(15, 21), phase: rand(0, 6.28),
          yaw: 0, roll: 0, target: null, rest: rand(0, 1), // spread the first dives
        });
      }
    } else if (id === 'aegis') {
      this.addDisc(id, SHIELD_RADIUS + 0.45, 2, 0x3a5684, 0x9fb8e0, true, SHIELD_RADIUS / (SHIELD_RADIUS + 0.45));
      for (let i = 0; i < SHIELD_COUNT; i++) {
        const m = makeShield();
        this.group.add(m);
        this.shields.push({ mesh: m, down: 0, pop: 0 });
      }
    } else if (id === 'runes') {
      this.addDisc(id, RUNE_RADIUS, 3, 0x6a2cf0, 0xb98cff, false); // normal blend: additive violet washes to white on grass
      for (let i = 0; i < 6; i++) {
        const g = makeGlyph(i);
        this.group.add(g);
        this.glyphs.push(g);
      }
    } else {
      this.addDisc(id, SLOW_RADIUS, 0, 0x2e7fb5, 0xd4f7ff, true);
      for (let i = 0; i < 8; i++) {
        const c = new THREE.Mesh(this.crystalGeo, this.crystalMat);
        c.add(halo(0x9fe6ff, 0.6, 0.55));
        this.group.add(c);
        this.crystals.push(c);
      }
    }
    return true;
  }

  /** Turns an aura off again (the showcase page toggles them). */
  remove(id: AuraId): void {
    if (!this.active.delete(id)) return;
    const d = this.discs.get(id);
    if (d) { this.group.remove(d.mesh); d.mesh.geometry.dispose(); d.mat.dispose(); this.discs.delete(id); }
    if (id === 'bullets') { for (const o of this.bullets) this.group.remove(o.mesh); this.bullets = []; }
    if (id === 'bats') { for (const b of this.bats) this.group.remove(b.root); this.bats = []; }
    if (id === 'slow') { for (const c of this.crystals) this.group.remove(c); this.crystals = []; }
    if (id === 'aegis') { for (const sh of this.shields) this.group.remove(sh.mesh); this.shields = []; }
    if (id === 'runes') { for (const gl of this.glyphs) this.group.remove(gl); this.glyphs = []; }
  }

  /**
   * Aegis: an intact shield takes the hit instead of the hero and breaks. The first one
   * still up goes (they circle fast enough that "nearest the attacker" wouldn't read).
   */
  absorbHit(g: Game): boolean {
    const sh = this.shields.find((x) => x.down <= 0);
    if (!sh) return false;
    sh.down = SHIELD_RESPAWN;
    g.player.invuln = Math.max(g.player.invuln, SHIELD_GRACE);
    const fx = g.fx, at = sh.mesh.position;
    fx.burst(at, 0xdfe9ff, 14, 4, 0.45, 0.8);
    fx.burst(at, 0xffd77a, 6, 3, 0.35, 0.6);
    fx.ring(g.player.pos.x, g.player.y, g.player.pos.z, SHIELD_RADIUS + 0.3, 0xb9cbe8, 0.25);
    fx.number(v1.set(g.player.pos.x, g.player.y + 1.4, g.player.pos.z), 'Blocked', '#cfe0ff');
    return true;
  }

  /** Pickup radius multiplier (Rune Well). */
  pickupMul(): number {
    return this.active.has('runes') ? RUNE_PICKUP_MUL : 1;
  }

  /** XP multiplier (Rune Well). */
  xpMul(): number {
    return this.active.has('runes') ? RUNE_XP_MUL : 1;
  }

  private addDisc(id: AuraId, radius: number, style: number, color: number, edge: number, additive: boolean, inner = 0): void {
    const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uAlpha: { value: 0 }, uStyle: { value: style }, uInner: { value: inner },
        uColor: { value: new THREE.Color(color) }, uEdge: { value: new THREE.Color(edge) },
      },
      vertexShader: DISC_VERT,
      fragmentShader: DISC_FRAG,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = -1; // under the smoke and sprites
    this.group.add(mesh);
    this.discs.set(id, { mesh, mat, born: this.t });
  }

  /** Base damage of one orbiter hit, scaled like the player's own weapons. */
  private power(p: Player, base: number, g: Game): number {
    return base * p.stats.damageMult * p.mods.damageMult * g.procScale;
  }

  update(dt: number, g: Game): void {
    this.t += dt;
    const p = g.player, fx = g.fx;
    const px = p.pos.x, pz = p.pos.z, py = p.y;

    for (const id of this.fresh.splice(0)) this.entrance(g, id);
    for (const [, d] of this.discs) {
      d.mesh.position.set(px, py + 0.03, pz);
      d.mat.uniforms.uTime.value = this.t;
      d.mat.uniforms.uAlpha.value = Math.min(1, (this.t - d.born) / 0.8);
    }

    // ── Frost field: slow foes inside, mist on the floor, snow, orbiting ice. ──
    for (const e of g.enemies) e.slow = 1;
    if (this.active.has('slow')) {
      for (const e of g.enemies) {
        if (!e.active || e.def.boss) continue;
        if (Math.hypot(e.pos.x - px, e.pos.z - pz) >= SLOW_RADIUS + e.radius) continue;
        e.slow = SLOW_MUL;
        // Rime creeping up a slowed foe.
        if (Math.random() < dt * 3) fx.mote(v1.set(e.pos.x + rand(-0.25, 0.25), e.y + rand(0.1, 0.6), e.pos.z + rand(-0.25, 0.25)), 0, 0.5, 0, 0xbff0ff, 0.22, 0.7, 0.9);
      }
      for (let n = emit(5, dt); n > 0; n--) {
        const a = rand(0, Math.PI * 2), r = Math.sqrt(Math.random()) * SLOW_RADIUS * 0.9;
        fx.smoke(v1.set(px + Math.cos(a) * r, py + 0.15, pz + Math.sin(a) * r), Math.cos(a) * 0.3, 0.04, Math.sin(a) * 0.3, 0xd6f1ff, 1.2, 3, 0.16, 1.9);
      }
      for (let n = emit(11, dt); n > 0; n--) {
        const a = rand(0, Math.PI * 2), r = Math.sqrt(Math.random()) * SLOW_RADIUS;
        fx.mote(v1.set(px + Math.cos(a) * r, py + rand(1.8, 2.8), pz + Math.sin(a) * r), rand(-0.15, 0.15), -0.75, rand(-0.15, 0.15), 0xf0fbff, 0.13, 3, 0.9);
      }
      for (let n = emit(6, dt); n > 0; n--) {
        const a = rand(0, Math.PI * 2);
        fx.mote(v1.set(px + Math.cos(a) * SLOW_RADIUS, py + 0.1, pz + Math.sin(a) * SLOW_RADIUS), 0, rand(0.3, 0.8), 0, 0x9fe6ff, 0.25, 0.6, 0.8);
      }
      this.crystals.forEach((c, i) => {
        const a = this.t * 0.25 + (i / this.crystals.length) * Math.PI * 2;
        c.position.set(px + Math.cos(a) * SLOW_RADIUS * 0.96, py + 0.55 + Math.sin(this.t * 1.6 + i * 1.3) * 0.15, pz + Math.sin(a) * SLOW_RADIUS * 0.96);
        c.rotation.y = this.t * 1.2 + i;
      });
    }

    // ── Bullet halo: an even ring of glowing shards spinning fast at chest height. ──
    const spin = this.t * 3.2;
    this.bullets.forEach((o, i) => {
      const a = spin + (i / this.bullets.length) * Math.PI * 2;
      o.x = px + Math.cos(a) * BULLET_RADIUS;
      o.z = pz + Math.sin(a) * BULLET_RADIUS;
      o.mesh.position.set(o.x, py + 0.7, o.z);
      // Pointing along the orbit tangent, rolling about its own axis.
      o.mesh.rotation.set(0, Math.atan2(-Math.sin(a), Math.cos(a)), this.t * 9);
      fx.mote(o.mesh.position, 0, 0, 0, 0xffc94a, 0.38, 0.2, 0.55);
      if (Math.random() < dt * 4) fx.mote(o.mesh.position, rand(-1, 1), rand(0.3, 1.2), rand(-1, 1), 0xffe08a, 0.14, 0.5, 1);
      if (Math.random() < dt * 1.5) fx.smoke(o.mesh.position, 0, 0.25, 0, 0xcfc4ad, 0.3, 0.9, 0.16, 2.4);
      this.hitAround(g, o, 0.3, 0.45, this.power(p, 9, g), '#ffd166', 0, 0xffd166);
    });

    // ── Aegis: shields circling slowly at chest height, faces turned outward. ──
    this.shields.forEach((sh, i) => {
      if (sh.down > 0) {
        sh.down -= dt;
        if (sh.down <= 0) { sh.pop = 0; fx.burst(sh.mesh.position, 0xdfe9ff, 10, 2, 0.35, 0.7); }
      }
      sh.mesh.visible = sh.down <= 0;
      if (!sh.mesh.visible) return;
      sh.pop = Math.min(1, sh.pop + dt * 3);
      const a = this.t * 1.1 + (i / this.shields.length) * Math.PI * 2;
      sh.mesh.position.set(px + Math.cos(a) * SHIELD_RADIUS, py + 0.9 + Math.sin(this.t * 2 + i * 2.1) * 0.07, pz + Math.sin(a) * SHIELD_RADIUS);
      sh.mesh.rotation.set(0, Math.atan2(Math.cos(a), Math.sin(a)), Math.sin(this.t * 1.5 + i) * 0.12);
      sh.mesh.scale.setScalar(backOut(sh.pop));
      if (Math.random() < dt * 2) fx.mote(sh.mesh.position, rand(-0.2, 0.2), rand(0.2, 0.6), rand(-0.2, 0.2), 0xdfe9ff, 0.12, 0.6, 0.8);
    });

    // ── Rune well: glyphs hovering on the rim, motes spiralling into the hero. ──
    if (this.glyphs.length) {
      this.glyphs.forEach((gl, i) => {
        const a = -this.t * 0.35 + (i / this.glyphs.length) * Math.PI * 2;
        gl.position.set(px + Math.cos(a) * RUNE_RADIUS * 0.9, py + 0.35 + Math.sin(this.t * 1.3 + i) * 0.12, pz + Math.sin(a) * RUNE_RADIUS * 0.9);
        gl.rotation.set(0, -a + Math.PI / 2, 0);
      });
      for (let n = emit(10, dt); n > 0; n--) {
        const a = rand(0, Math.PI * 2), r = RUNE_RADIUS * rand(0.75, 1);
        fx.mote(v1.set(px + Math.cos(a) * r, py + 0.1, pz + Math.sin(a) * r), -Math.cos(a) * r * 0.6, rand(0.4, 0.9), -Math.sin(a) * r * 0.6, Math.random() < 0.3 ? 0xffe08a : 0xc9a2ff, 0.14, 1.2, 0.9);
      }
    }

    // ── Bat swarm ──
    if (this.bats.length) this.updateBats(dt, g, this.power(p, BAT_BITE, g));
    this.updateDrains(dt, g);
  }

  private updateBats(dt: number, g: Game, bite: number): void {
    const p = g.player, fx = g.fx;
    const px = p.pos.x, pz = p.pos.z, py = p.y;

    // Ambient: dark wisps curling up along the hunting edge, blood motes drifting inward.
    for (let n = emit(7, dt); n > 0; n--) {
      const a = rand(0, Math.PI * 2), r = BAT_REACH * rand(0.7, 1);
      fx.smoke(v1.set(px + Math.cos(a) * r, py + 0.2, pz + Math.sin(a) * r), -Math.sin(a) * 0.4, 0.35, Math.cos(a) * 0.4, 0x2a0a1c, 0.9, 2.2, 0.32, 2.2);
    }
    for (let n = emit(9, dt); n > 0; n--) {
      const a = rand(0, Math.PI * 2), r = Math.sqrt(Math.random()) * BAT_REACH;
      fx.mote(v1.set(px + Math.cos(a) * r, py + 0.1, pz + Math.sin(a) * r), -Math.cos(a) * 0.5, rand(0.4, 0.8), -Math.sin(a) * 0.5, 0xff2a4a, 0.16, 1.4, 0.9);
    }

    const claims = new Map<Enemy, number>();
    for (const b of this.bats) if (b.target) claims.set(b.target, (claims.get(b.target) ?? 0) + 1);

    for (const b of this.bats) {
      // A stage change teleports the hero; the swarm follows instead of flying across the map.
      if (b.pos.distanceToSquared(v1.set(px, py, pz)) > 14 * 14) b.pos.set(px + rand(-1, 1), py + 1, pz + rand(-1, 1));
      b.rest -= dt;

      // Drop prey that died or wandered off; pick new prey when rested.
      const e0 = b.target;
      if (e0 && (!e0.active || Math.hypot(e0.pos.x - px, e0.pos.z - pz) > BAT_REACH * 1.4)) {
        claims.set(e0, (claims.get(e0) ?? 1) - 1);
        b.target = null;
        b.rest = 0.2;
      }
      if (!b.target && b.rest <= 0) {
        let best = Infinity;
        for (const e of g.enemies) {
          if (!e.active || Math.abs(e.y - py) > LEVEL_H * 1.5 || (claims.get(e) ?? 0) >= BAT_PER_TARGET) continue;
          if (Math.hypot(e.pos.x - px, e.pos.z - pz) - e.radius > BAT_REACH) continue;
          const d = (e.pos.x - b.pos.x) ** 2 + (e.pos.z - b.pos.z) ** 2;
          if (d < best) { best = d; b.target = e; }
        }
        if (b.target) claims.set(b.target, (claims.get(b.target) ?? 0) + 1);
      }

      // Steering: fly toward a point on a wobbling orbit, or straight at the prey.
      const e = b.target;
      let tx: number, ty: number, tz: number, maxV: number;
      if (e) {
        tx = e.pos.x; ty = e.y + Math.min(e.height * 0.6, 0.9); tz = e.pos.z; maxV = 11;
      } else {
        b.ang += b.speed * dt;
        const r = b.orbitR + Math.sin(this.t * 0.9 + b.phase) * 0.5;
        tx = px + Math.cos(b.ang) * r; ty = py + b.orbitH + Math.sin(this.t * 1.7 + b.phase) * 0.25; tz = pz + Math.sin(b.ang) * r;
        maxV = 8;
      }
      const dx = tx - b.pos.x, dy = ty - b.pos.y, dz = tz - b.pos.z;
      const dist = Math.hypot(dx, dy, dz) || 1e-4;
      const want = Math.min(maxV, dist * 6) / dist;
      const k = 1 - Math.exp(-dt * (e ? 9 : 5));
      b.vel.x += (dx * want - b.vel.x) * k;
      b.vel.y += (dy * want - b.vel.y) * k;
      b.vel.z += (dz * want - b.vel.z) * k;
      b.pos.addScaledVector(b.vel, dt);

      if (e && Math.hypot(e.pos.x - b.pos.x, e.pos.z - b.pos.z) < e.radius + 0.3) this.bite(g, b, e, bite);

      // Pose: face the flight direction, pitch with climb, bank into turns.
      const hv = Math.hypot(b.vel.x, b.vel.z);
      if (hv > 0.3) {
        const yaw = Math.atan2(b.vel.x, b.vel.z);
        let dYaw = yaw - b.yaw;
        dYaw = Math.atan2(Math.sin(dYaw), Math.cos(dYaw));
        b.yaw += dYaw * Math.min(1, dt * 12);
        b.roll += (Math.max(-0.8, Math.min(0.8, (-dYaw / Math.max(dt, 1e-3)) * 0.05)) - b.roll) * Math.min(1, dt * 6);
      }
      const f = this.t * b.flap * (e ? 1.4 : 1) + b.phase;
      b.root.position.set(b.pos.x, b.pos.y - Math.cos(f) * 0.03, b.pos.z);
      b.root.rotation.set(-Math.atan2(b.vel.y, hv) * 0.7, b.yaw, b.roll);
      // The outer wing lags the inner one, so each beat ripples out to the tips.
      const inner = Math.sin(f) * 0.7 + 0.15, outer = Math.sin(f - 0.9) * 0.65;
      b.wings[0].rotation.z = b.wings[2].rotation.z = inner;
      b.wings[1].rotation.z = b.wings[3].rotation.z = outer;

      // A thin dark trail, thicker while diving.
      if (Math.random() < dt * (e ? 12 : 4)) fx.smoke(b.root.position, 0, 0.1, 0, 0x1a0818, 0.16, 0.5, 0.4, 2.4);
    }
  }

  private bite(g: Game, b: Bat, e: Enemy, dmg: number): void {
    const p = g.player, fx = g.fx;
    const d = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) || 1;
    const dealt = g.damageEnemy(e, dmg, (e.pos.x - p.pos.x) / d, (e.pos.z - p.pos.z) / d, { noProc: true, knock: 0.4, color: '#ff3d5a' });
    g.leech(dealt, BAT_HEAL, g.procScale);
    v1.set(e.pos.x, e.y + Math.min(e.height * 0.6, 0.9), e.pos.z);
    fx.burst(v1, 0xc8102e, 4, 2.5, 0.35, 0.7);
    fx.smoke(v1, 0, 0.3, 0, 0x5a0a20, 0.35, 0.6, 0.45, 2);
    for (let i = 0; i < 3; i++) this.drain(v1);
    // Recoil up and away from the prey, then rest before the next dive.
    b.vel.set((b.pos.x - e.pos.x) * 5, 3, (b.pos.z - e.pos.z) * 5);
    b.target = null;
    b.rest = rand(0.6, 1.4);
  }

  private drain(from: THREE.Vector3): void {
    if (this.drains.length > 80) return;
    let d = this.drainPool.pop();
    if (!d) {
      const mat = new THREE.SpriteMaterial({ map: glowTexture(), color: 0xff2448, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      d = { spr: new THREE.Sprite(mat), mat, from: new THREE.Vector3(), ctrl: new THREE.Vector3(), t: 0, dur: 0 };
    }
    d.from.copy(from);
    d.ctrl.set(from.x + rand(-1.2, 1.2), from.y + rand(0.8, 1.8), from.z + rand(-1.2, 1.2));
    d.t = 0;
    d.dur = rand(0.35, 0.55);
    d.spr.scale.setScalar(0.3);
    this.group.add(d.spr);
    this.drains.push(d);
  }

  private updateDrains(dt: number, g: Game): void {
    const p = g.player;
    for (let i = this.drains.length - 1; i >= 0; i--) {
      const d = this.drains[i];
      d.t += dt / d.dur;
      const u = Math.min(1, d.t), s = u * u * (3 - 2 * u), r = 1 - s;
      // Quadratic Bézier from the bite, bowed through ctrl, to the hero's chest (which moves).
      d.spr.position.set(
        r * r * d.from.x + 2 * r * s * d.ctrl.x + s * s * p.pos.x,
        r * r * d.from.y + 2 * r * s * d.ctrl.y + s * s * (p.y + 0.8),
        r * r * d.from.z + 2 * r * s * d.ctrl.z + s * s * p.pos.z,
      );
      d.mat.opacity = 0.95;
      d.spr.scale.setScalar(0.32 * (1 - 0.4 * u));
      if (Math.random() < 0.5) g.fx.mote(d.spr.position, 0, 0, 0, 0xff2448, 0.18, 0.2, 0.5);
      if (d.t >= 1) {
        g.fx.mote(d.spr.position, rand(-0.4, 0.4), 0.8, rand(-0.4, 0.4), 0xff6b84, 0.4, 0.35, 0.9);
        this.group.remove(d.spr);
        this.drainPool.push(d);
        this.drains.splice(i, 1);
      }
    }
  }

  /** One-off flourish when an aura switches on: a shockwave, a ring of smoke and a burst. */
  private entrance(g: Game, id: AuraId): void {
    const p = g.player, fx = g.fx;
    const [r, col, smokeCol] = ({
      bats: [BAT_REACH, 0xff2a55, 0x2a0a1c], slow: [SLOW_RADIUS, 0x9fe6ff, 0xd6f1ff], bullets: [BULLET_RADIUS, 0xffd166, 0xcfc4ad],
      aegis: [SHIELD_RADIUS + 0.5, 0xdfe9ff, 0x8a96aa], runes: [RUNE_RADIUS, 0xb98cff, 0x3a2266],
    } as const)[id];
    fx.ring(p.pos.x, p.y, p.pos.z, r, col, 0.6);
    fx.burst(v1.set(p.pos.x, p.y + 0.6, p.pos.z), col, 24, 5, 0.7);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      fx.smoke(v1.set(p.pos.x + Math.cos(a) * 0.6, p.y + 0.3, p.pos.z + Math.sin(a) * 0.6), Math.cos(a) * r * 1.2, 0.3, Math.sin(a) * r * 1.2, smokeCol, 0.8, 1.2, 0.4, 2.5);
    }
  }

  /** Damages enemies touching an orbiter, at most once per `cd` seconds per enemy. */
  private hitAround(g: Game, o: Orbiter, reach: number, cd: number, dmg: number, color: string, healFrac: number, sparkColor: number): void {
    const p = g.player;
    for (const e of g.enemies) {
      if (!e.active || Math.abs(e.y - p.y) > LEVEL_H * 1.5) continue;
      const dx = e.pos.x - o.x, dz = e.pos.z - o.z;
      const rr = e.radius + reach;
      if (dx * dx + dz * dz > rr * rr) continue;
      const last = o.hits.get(e) ?? -Infinity;
      if (this.t - last < cd) continue;
      o.hits.set(e, this.t);
      const d = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) || 1;
      const nx = (e.pos.x - p.pos.x) / d, nz = (e.pos.z - p.pos.z) / d;
      const dealt = g.damageEnemy(e, dmg, nx, nz, { noProc: true, knock: 1.2, color });
      g.fx.sparks(o.mesh.position, nx, nz, sparkColor, 5, 5, 0.25, 0.6);
      g.fx.sparks(o.mesh.position, nx, nz, 0xffffff, 2, 6, 0.15, 0.4);
      g.leech(dealt, healFrac, g.procScale);
    }
  }

  clear(): void {
    for (const id of [...this.active]) this.remove(id);
    for (const d of this.drains) this.group.remove(d.spr);
    this.drainPool.push(...this.drains);
    this.drains = [];
    this.fresh = [];
    this.group.clear();
  }
}

// ─── Ground disc shader ──────────────────────────────────────
// One shader, four looks (uStyle): 0 frost, 1 blood mist, 2 orbit track, 3 rune circle.
const DISC_VERT = /* glsl */ `
varying vec2 vP;
void main() {
  vP = uv * 2.0 - 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const DISC_FRAG = /* glsl */ `
uniform float uTime, uAlpha, uStyle, uInner;
uniform vec3 uColor, uEdge;
varying vec2 vP;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; }
  return v;
}
float band(float x, float c, float w) { float d = (x - c) / w; return exp(-d * d); }

void main() {
  float r = length(vP);
  if (r > 1.0) discard;
  float a = atan(vP.y, vP.x);
  float t = uTime;
  vec3 col;
  float alpha;
  if (uStyle < 0.5) {
    // Frost: crystalline patches thickening toward the edge, frozen veins, a dashed
    // rune ring, a slow ripple of cold rolling outward and glints.
    float frost = smoothstep(0.52, 0.72, fbm(vP * 4.0 + vec2(t * 0.04, -t * 0.03))) * smoothstep(0.15, 0.95, r);
    float veins = band(abs(fbm(vP * 6.0 - t * 0.02) - 0.5), 0.0, 0.025) * smoothstep(0.3, 0.95, r);
    float rim = band(r, 0.965, 0.03);
    float rune = band(r, 0.84, 0.012) * step(0.45, fract(a / 6.2831853 * 24.0 + t * 0.06));
    float ripple = band(r, fract(t * 0.25), 0.05) * 0.35;
    float glint = step(0.993, hash(floor(vP * 48.0) + floor(t * 5.0))) * smoothstep(0.2, 0.9, r);
    float fill = 0.02 + 0.06 * smoothstep(0.3, 1.0, r);
    alpha = fill + frost * 0.12 + veins * 0.14 + rim * 0.55 + rune * 0.3 + ripple * 0.5 + glint * 0.8;
    col = mix(uColor, uEdge, clamp(rim + frost * 0.6 + glint + veins * 0.6, 0.0, 1.0));
  } else if (uStyle < 1.5) {
    // Blood mist: a slow whirlpool of dark mist, a heartbeat on the rim and rings of
    // red flowing inward toward the hero (life being drawn in).
    float sw = a + r * 3.0 - t * 0.35;
    float mist = smoothstep(0.35, 0.85, fbm(vec2(cos(sw), sin(sw)) * r * 2.4 + vec2(t * 0.07, 0.0)));
    float heart = pow(max(0.0, sin(t * 2.4)), 12.0);
    float flow = band(r, 1.0 - fract(t * 0.45), 0.05) * smoothstep(0.0, 0.3, r);
    float rim = band(r, 0.97, 0.025);
    float centre = smoothstep(0.55, 0.0, r);
    alpha = mist * 0.45 * smoothstep(1.0, 0.25, r) * (0.85 + 0.15 * heart) + rim * (0.45 + 0.45 * heart) + flow * 0.3 + centre * 0.12;
    col = mix(uColor, uEdge, clamp(rim + flow * 0.8 + heart * 0.25 * mist, 0.0, 1.0));
  } else if (uStyle > 2.5) {
    // Rune circle: two rims, a band of glyph segments turning one way and spokes the
    // other, and a ripple rolling inward (XP being drawn in).
    float rim = band(r, 0.96, 0.018);
    float inner = band(r, 0.76, 0.012);
    float u = (a + t * 0.25) / 6.2831853 * 20.0;
    float cell = floor(u), seg = fract(u);
    float glyph = band(r, 0.86, 0.035) * step(0.2, seg) * step(seg, 0.8) * step(0.3, hash(vec2(cell, 7.0)))
                + band(r, 0.86, 0.01) * 0.6;
    float spokes = band(fract((a - t * 0.4) / 6.2831853 * 6.0), 0.5, 0.025) * smoothstep(0.74, 0.25, r) * smoothstep(0.05, 0.3, r);
    float pull = band(r, 1.0 - fract(t * 0.5), 0.04) * smoothstep(0.0, 0.25, r);
    float fill = 0.05 * smoothstep(1.0, 0.0, r);
    alpha = rim * 0.75 + inner * 0.45 + glyph * 0.55 + spokes * 0.3 + pull * 0.35 + fill;
    col = mix(uColor, uEdge, clamp(rim + glyph * 0.8 + pull, 0.0, 1.0));
  } else {
    // Orbit track: a thin bright ring where the bullets fly, a soft glow around it
    // and ticks sliding along it.
    float track = band(r, uInner, 0.02);
    float glow = band(r, uInner, 0.09);
    float ticks = step(0.8, fract(a / 6.2831853 * 36.0 - t * 0.5)) * band(r, uInner + 0.09, 0.02);
    float fill = smoothstep(uInner, 0.0, r) * 0.05;
    alpha = track * 0.9 + glow * 0.22 + ticks * 0.5 + fill;
    col = mix(uColor, uEdge, track);
  }
  gl_FragColor = vec4(col, alpha * smoothstep(1.0, 0.92, r) * uAlpha);
  #include <colorspace_fragment>
}`;

// ─── Bat model ───────────────────────────────────────────────
interface BatParts { geoBody: THREE.BufferGeometry; geoEyes: THREE.BufferGeometry; geoInner: THREE.BufferGeometry; geoOuter: THREE.BufferGeometry; matBody: THREE.Material; matEyes: THREE.Material; matWing: THREE.Material }
let parts: BatParts | null = null;

/** Paints a geometry one colour through a vertex-colour attribute, so parts can be merged into one draw. */
function tint(g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, hex: number, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz);
  g.translate(x, y, z);
  return tint(g, hex);
}

/** A flat membrane lying in the XZ plane, from [x, z] outline points (z+ = forward). */
function membrane(pts: [number, number][], hex: number): THREE.BufferGeometry {
  const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ShapeGeometry(s);
  g.rotateX(-Math.PI / 2); // shape y → world -z
  return tint(g, hex);
}

/** A thin bone from (x0, z0) to (x1, z1), lying on a membrane. */
function bone(x0: number, z0: number, x1: number, z1: number, hex: number): THREE.BufferGeometry {
  const len = Math.hypot(x1 - x0, z1 - z0);
  return box(len, 0.012, 0.012, (x0 + x1) / 2, 0.004, (z0 + z1) / 2, hex, 0, Math.atan2(-(z1 - z0), x1 - x0));
}

function batParts(): BatParts {
  if (parts) return parts;
  const fur = 0x3b2335, dark = 0x24121f, ear = 0x4a2a40, skin = 0x2a1626, bones = 0x4d3348;
  const merge = (gs: THREE.BufferGeometry[]) => mergeGeometries(gs.map((g) => g.toNonIndexed()))!;
  const ears = [-1, 1].map((s) => {
    const c = new THREE.ConeGeometry(0.018, 0.05, 4);
    c.rotateZ(-s * 0.35);
    c.translate(s * 0.02, 0.055, 0.07);
    return tint(c, ear);
  });
  parts = {
    geoBody: merge([
      box(0.07, 0.06, 0.11, 0, 0, 0, fur),             // torso
      box(0.05, 0.03, 0.08, 0, -0.025, 0.005, dark),   // belly shadow
      box(0.06, 0.055, 0.055, 0, 0.012, 0.072, fur),   // head
      box(0.03, 0.025, 0.03, 0, 0.002, 0.105, dark),   // snout
      ...ears,
      box(0.012, 0.012, 0.035, -0.016, -0.028, -0.068, dark), // feet tucked back
      box(0.012, 0.012, 0.035, 0.016, -0.028, -0.068, dark),
    ]),
    geoEyes: merge([box(0.014, 0.012, 0.01, -0.016, 0.022, 0.1, 0xffffff), box(0.014, 0.012, 0.01, 0.016, 0.022, 0.1, 0xffffff)]),
    // Inner wing: shoulder → elbow, scalloped trailing edge.
    geoInner: merge([
      membrane([[0, 0.025], [0.06, 0.035], [0.11, 0.03], [0.11, -0.03], [0.085, -0.06], [0.06, -0.048], [0.03, -0.075], [0, -0.05]], skin),
      bone(0, 0.028, 0.11, 0.03, bones),
    ]),
    // Outer wing: elbow → tip, three finger bones fanning into points.
    geoOuter: merge([
      membrane([[0, 0.03], [0.08, 0.02], [0.17, -0.01], [0.125, -0.045], [0.135, -0.105], [0.09, -0.07], [0.075, -0.125], [0.04, -0.08], [0, -0.03]], skin),
      bone(0, 0.03, 0.17, -0.01, bones),
      bone(0, 0.02, 0.135, -0.105, bones),
      bone(0, 0.01, 0.075, -0.125, bones),
    ]),
    matBody: new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x1c0612 }),
    matEyes: new THREE.MeshBasicMaterial({ color: 0xff3355 }),
    matWing: new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x16040e, side: THREE.DoubleSide }),
  };
  return parts;
}

/**
 * Small bat: furry body with ears and snout, glowing eyes, and two-segment wings
 * (shoulder and elbow joints) so the beat can ripple from body to tips.
 * Faces +z. The right wing is the left one mirrored, so both take the same angles.
 */
function makeBat(): { root: THREE.Group; wings: THREE.Object3D[] } {
  const P = batParts();
  const root = new THREE.Group();
  root.rotation.order = 'YXZ';
  root.add(new THREE.Mesh(P.geoBody, P.matBody), new THREE.Mesh(P.geoEyes, P.matEyes));
  const eyeGlow = halo(0xff2244, 0.22, 0.75);
  eyeGlow.position.set(0, 0.022, 0.11);
  root.add(eyeGlow);
  const wings: THREE.Object3D[] = [];
  for (const s of [1, -1]) {
    const side = new THREE.Group();
    side.scale.x = s;
    const inner = new THREE.Group();
    inner.position.set(0.032, 0.012, 0.012);
    inner.add(new THREE.Mesh(P.geoInner, P.matWing));
    const outer = new THREE.Group();
    outer.position.x = 0.11;
    outer.add(new THREE.Mesh(P.geoOuter, P.matWing));
    inner.add(outer);
    side.add(inner);
    root.add(side);
    wings.push(inner, outer);
  }
  return { root, wings };
}

// ─── Aegis shield and rune glyph ─────────────────────────────
let shieldParts: { rim: THREE.BufferGeometry; face: THREE.BufferGeometry; boss: THREE.BufferGeometry; matRim: THREE.Material; matFace: THREE.Material } | null = null;

/** Kite shield outline, flat side up, centred on the origin, `s` = half width. */
function kite(s: number): THREE.Shape {
  const sh = new THREE.Shape();
  sh.moveTo(-s, s * 1.1);
  sh.lineTo(s, s * 1.1);
  sh.lineTo(s, 0);
  sh.quadraticCurveTo(s * 0.9, -s * 0.85, 0, -s * 1.4);
  sh.quadraticCurveTo(-s * 0.9, -s * 0.85, -s, 0);
  sh.closePath();
  return sh;
}

/** A small kite shield: gold rim, steel-blue face, a gold boss. Faces +z. */
function makeShield(): THREE.Group {
  if (!shieldParts) {
    const ext = (s: number, depth: number, z: number) => {
      const g = new THREE.ExtrudeGeometry(kite(s), { depth, bevelEnabled: false });
      g.translate(0, 0, z);
      return g;
    };
    const boss = new THREE.SphereGeometry(0.055, 10, 8);
    boss.scale(1, 1, 0.6);
    boss.translate(0, 0.03, 0.05);
    shieldParts = {
      rim: ext(0.25, 0.04, -0.02),
      face: ext(0.2, 0.04, 0.0),
      boss,
      matRim: new THREE.MeshLambertMaterial({ color: 0xffd36a, emissive: 0x6a4a14 }),
      matFace: new THREE.MeshLambertMaterial({ color: 0xb4cdf2, emissive: 0x34507e }),
    };
  }
  const P = shieldParts;
  const g = new THREE.Group();
  g.add(new THREE.Mesh(P.rim, P.matRim), new THREE.Mesh(P.face, P.matFace), new THREE.Mesh(P.boss, P.matRim));
  const glow = halo(0xcfe0ff, 1.2, 0.5);
  glow.position.z = -0.05;
  g.add(glow);
  return g;
}

const glyphMat = new THREE.MeshBasicMaterial({ color: 0xd6b8ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
/** A standing rune: a thin polygon outline (3–6 sides by index) with a glow. */
function makeGlyph(i: number): THREE.Object3D {
  const sides = 3 + (i % 4);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.RingGeometry(0.1, 0.125, sides), glyphMat));
  const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.02, 0.16), glyphMat);
  bar.rotation.z = i * 0.7;
  g.add(bar, halo(0xb98cff, 0.5, 0.5));
  return g;
}

/** Ease that overshoots a touch and settles: a shield popping back into place. */
function backOut(x: number): number {
  const c = 1.7, u = x - 1;
  return 1 + (c + 1) * u * u * u + c * u * u;
}

const haloMats = new Map<string, THREE.SpriteMaterial>();
function halo(color: number, size: number, opacity: number): THREE.Sprite {
  const key = `${color}:${opacity}`;
  let m = haloMats.get(key);
  if (!m) {
    m = new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
    haloMats.set(key, m);
  }
  const s = new THREE.Sprite(m);
  s.scale.setScalar(size);
  return s;
}
