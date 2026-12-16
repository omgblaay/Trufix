/**
 * Hostile ground effects left by biome foes: lava, ice, pollen clouds and void rifts.
 * Each is a flat glowing disc on the floor; standing in it applies its effect to the hero.
 * Colours are bright and distinct from every floor palette: a hazard must read at a glance.
 */
import * as THREE from 'three';
import type { Game } from './game';
import { bandTexture } from './fx';

export type HazardKind = 'burn' | 'ice' | 'cloud' | 'pull' | 'thorn';

interface Hazard {
  kind: HazardKind;
  x: number;
  z: number;
  r: number;
  life: number;
  max: number;
  /** Damage per second while inside (burn, pull). */
  dps: number;
  tick: number;
  mesh: THREE.Mesh;
}

const LOOK: Record<HazardKind, { color: number; opacity: number }> = {
  burn: { color: 0xff6a1f, opacity: 0.55 },
  ice: { color: 0xbfefff, opacity: 0.45 },
  cloud: { color: 0xe6f05a, opacity: 0.35 },
  pull: { color: 0x9a3dff, opacity: 0.5 },
  thorn: { color: 0x7cd64a, opacity: 0.5 },
};

/** The texture tops out at 1 only on the rim, so lift opacity to keep the rim as bright as the old solid ring. */
const HAZ_GAIN = 1.6;
const disc = new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2);
/** Faint core thickening toward the edge, then one thin bright rim: the edge is the part you dodge. */
let zoneTex: THREE.Texture | null = null;
const zone = () => (zoneTex ??= bandTexture([[0, 0.12], [0.5, 0.22], [0.8, 0.45], [0.92, 0.65], [0.95, 0.45], [0.97, 1], [0.99, 0.9], [1, 0]]));

export class Hazards {
  private list: Hazard[] = [];
  /** Strikes waiting for their telegraph to run out (boss signatures). */
  private delayed: { t: number; fire: () => void }[] = [];

  /** Runs `fire` after `t` seconds of play; dropped when the stage ends. */
  delay(t: number, fire: () => void): void {
    this.delayed.push({ t, fire });
  }

  constructor(private readonly scene: THREE.Scene) {}

  add(kind: HazardKind, x: number, y: number, z: number, r: number, life: number, dps = 0): void {
    const look = LOOK[kind];
    const mesh = new THREE.Mesh(disc, new THREE.MeshBasicMaterial({ map: zone(), color: look.color, transparent: true, opacity: HAZ_GAIN * look.opacity, depthWrite: false }));
    mesh.position.set(x, y + 0.03, z);
    mesh.scale.setScalar(r);
    mesh.renderOrder = 2;
    this.scene.add(mesh);
    this.list.push({ kind, x, z, r, life, max: life, dps, tick: 0, mesh });
  }

  update(dt: number, g: Game): void {
    const p = g.player;
    for (let i = this.delayed.length - 1; i >= 0; i--) {
      const d = this.delayed[i];
      if ((d.t -= dt) <= 0) { this.delayed.splice(i, 1); d.fire(); }
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const h = this.list[i];
      h.life -= dt;
      const t = h.life / h.max;
      // Grow in fast, fade over the last third; pull rifts spin.
      const k = Math.min(1, (h.max - h.life) / 0.15);
      h.mesh.scale.setScalar(h.r * k);
      const fade = Math.min(1, t * 3);
      const base = Math.min(1, HAZ_GAIN * LOOK[h.kind].opacity);
      (h.mesh.material as THREE.MeshBasicMaterial).opacity = base * fade * (h.kind === 'burn' ? 0.85 + 0.15 * Math.sin(h.life * 12) : 1);
      if (h.kind === 'pull') h.mesh.rotation.y += dt * 3;

      const dx = h.x - p.pos.x, dz = h.z - p.pos.z, d = Math.hypot(dx, dz);
      if (d < h.r + p.radius * 0.5) {
        switch (h.kind) {
          case 'burn':
          case 'thorn':
            if ((h.tick -= dt) <= 0) { h.tick = 0.5; g.damagePlayer(h.dps * 0.5, null); }
            break;
          case 'ice': g.slowPlayer(0.5, 0.2); break;
          case 'cloud': g.slowPlayer(0.65, 0.2); break;
          case 'pull':
            if (d > 0.2) g.pushPlayer((dx / d) * 2.6 * dt, (dz / d) * 2.6 * dt);
            if ((h.tick -= dt) <= 0) { h.tick = 0.5; g.damagePlayer(h.dps * 0.5, null); }
            break;
        }
      }
      if (h.life <= 0) this.remove(i);
    }
  }

  clear(): void {
    this.delayed = [];
    for (let i = this.list.length - 1; i >= 0; i--) this.remove(i);
  }

  private remove(i: number): void {
    const h = this.list[i];
    this.scene.remove(h.mesh);
    (h.mesh.material as THREE.Material).dispose();
    this.list.splice(i, 1);
  }
}
