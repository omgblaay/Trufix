// FROZEN HISTORICAL SNAPSHOT — reconstructed from Claude Code session logs (see versions/data.ts).
// The v0.1 hero (player.ts build() + updateVisual(), 2026-12-09 12:58) and the box weapons
// (player.ts buildWeapon(): 6 weapons in v0.1, 15 after the 14:16 arsenal update).
import * as THREE from 'three';

const geoCache = new Map<string, THREE.BoxGeometry>();
function box(w: number, h: number, d: number): THREE.BoxGeometry {
  const k = `${w}|${h}|${d}`;
  let g = geoCache.get(k);
  if (!g) geoCache.set(k, (g = new THREE.BoxGeometry(w, h, d)));
  return g;
}

/** v0.1 hero: two box legs, a box torso, box head with hair and eyes. No arms, no knees. */
export class BoxHero {
  readonly legs: THREE.Mesh[] = [];
  readonly weaponPivot = new THREE.Group();
  private walkT = 0;

  constructor(readonly root: THREE.Group) {
    const bodyMat = new THREE.MeshLambertMaterial({ color: 0x3d7bd9 });
    const skin = new THREE.MeshLambertMaterial({ color: 0xf2c79b });
    const dark = new THREE.MeshLambertMaterial({ color: 0x2a2a35 });
    const hair = new THREE.MeshLambertMaterial({ color: 0x4a2c1a });
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      root.add(m);
      return m;
    };
    // The legs rotate about their own centre (no hip pivot) — part of why v0.1 looked stiff.
    this.legs.push(add(box(0.17, 0.32, 0.2), dark, -0.12, 0.16, 0), add(box(0.17, 0.32, 0.2), dark, 0.12, 0.16, 0));
    add(box(0.5, 0.5, 0.32), bodyMat, 0, 0.56, 0);
    add(box(0.36, 0.34, 0.34), skin, 0, 0.98, 0);
    add(box(0.38, 0.12, 0.38), hair, 0, 1.18, -0.02);
    add(box(0.08, 0.06, 0.02), dark, -0.08, 1.0, 0.18);
    add(box(0.08, 0.06, 0.02), dark, 0.08, 1.0, 0.18);
    this.weaponPivot.position.set(0, 0.6, 0);
    root.add(this.weaponPivot);
  }

  /** updateVisual() of v0.1: the whole walk cycle was two lines of sine. */
  update(dt: number, moving: boolean, speedMul: number): void {
    this.walkT += moving ? dt * 12 * speedMul : 0;
    const s = moving ? Math.sin(this.walkT) * 0.35 : 0;
    this.legs[0].rotation.x = s;
    this.legs[1].rotation.x = -s;
  }
}

/** player.ts buildWeapon() of v0.1–v0.4: every weapon is 2–4 untextured boxes. */
export function buildBoxWeapon(id: string, color: number, p: THREE.Group): void {
  const metal = new THREE.MeshLambertMaterial({ color: 0x9aa3b5 });
  const dark = new THREE.MeshLambertMaterial({ color: 0x33333d });
  const wood = new THREE.MeshLambertMaterial({ color: 0x8a5a2b });
  const glow = new THREE.MeshBasicMaterial({ color });
  const put = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    p.add(m);
    return m;
  };
  switch (id) {
    case 'pistols':
      put(box(0.1, 0.14, 0.32), dark, -0.32, 0, 0.22);
      put(box(0.1, 0.14, 0.32), dark, 0.32, 0, 0.22);
      put(box(0.06, 0.06, 0.06), glow, -0.32, 0.02, 0.4);
      put(box(0.06, 0.06, 0.06), glow, 0.32, 0.02, 0.4);
      break;
    case 'sword':
      put(box(0.09, 0.05, 1.0), metal, 0.32, 0, 0.62);
      put(box(0.28, 0.07, 0.07), dark, 0.32, 0, 0.1);
      put(box(0.06, 0.06, 0.2), wood, 0.32, 0, -0.02);
      break;
    case 'pole':
      put(box(0.06, 0.06, 2.2), wood, 0.28, 0, 0.5);
      put(box(0.12, 0.04, 0.3), metal, 0.28, 0, 1.68);
      break;
    case 'knives':
      put(box(0.05, 0.04, 0.38), metal, -0.32, 0, 0.3);
      put(box(0.05, 0.04, 0.38), metal, 0.32, 0, 0.3);
      break;
    case 'bow': {
      const bow = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.035, 4, 10, Math.PI), wood);
      bow.rotation.set(0, Math.PI / 2, Math.PI / 2);
      bow.position.set(0.25, 0.05, 0.3);
      p.add(bow);
      put(box(0.015, 0.015, 0.9), metal, 0.25, 0.05, 0.3).rotation.x = Math.PI / 2;
      break;
    }
    case 'laser':
      put(box(0.16, 0.18, 0.55), dark, 0.28, 0, 0.3);
      put(box(0.1, 0.1, 0.12), glow, 0.28, 0, 0.62);
      put(box(0.06, 0.2, 0.08), dark, 0.28, -0.14, 0.15);
      break;
    case 'shotgun':
      put(box(0.14, 0.12, 0.75), dark, 0.28, 0, 0.38);
      put(box(0.1, 0.1, 0.3), wood, 0.28, -0.04, -0.05);
      put(box(0.08, 0.08, 0.06), glow, 0.28, 0.02, 0.78);
      break;
    case 'axe':
      put(box(0.06, 0.06, 1.0), wood, 0.32, 0, 0.45);
      put(box(0.05, 0.34, 0.26), metal, 0.32, 0, 0.88);
      break;
    case 'hammer':
      put(box(0.07, 0.07, 1.1), wood, 0.3, 0, 0.5);
      put(box(0.3, 0.3, 0.45), metal, 0.3, 0, 1.05);
      put(box(0.32, 0.06, 0.06), glow, 0.3, 0.16, 1.05);
      break;
    case 'rapier':
      put(box(0.03, 0.03, 1.15), metal, 0.32, 0, 0.7);
      put(box(0.2, 0.12, 0.08), metal, 0.32, 0, 0.12);
      put(box(0.05, 0.05, 0.16), wood, 0.32, 0, 0.0);
      break;
    case 'crossbow':
      put(box(0.08, 0.08, 0.6), wood, 0.28, 0, 0.3);
      put(box(0.7, 0.04, 0.06), wood, 0.28, 0.02, 0.5);
      put(box(0.03, 0.03, 0.3), glow, 0.28, 0.06, 0.55);
      break;
    case 'shuriken':
      put(box(0.26, 0.03, 0.08), metal, -0.32, 0, 0.25).rotation.y = Math.PI / 4;
      put(box(0.08, 0.03, 0.26), metal, -0.32, 0, 0.25).rotation.y = Math.PI / 4;
      put(box(0.26, 0.03, 0.08), metal, 0.32, 0, 0.25);
      put(box(0.08, 0.03, 0.26), metal, 0.32, 0, 0.25);
      break;
    case 'rocket':
      put(box(0.2, 0.2, 0.9), dark, 0.3, 0.1, 0.2);
      put(box(0.14, 0.14, 0.08), glow, 0.3, 0.1, 0.67);
      put(box(0.06, 0.2, 0.08), dark, 0.3, -0.08, 0.15);
      break;
    case 'tesla':
      put(box(0.16, 0.36, 0.16), dark, 0.3, 0.1, 0.15);
      put(box(0.2, 0.05, 0.2), metal, 0.3, 0.05, 0.15);
      put(box(0.2, 0.05, 0.2), metal, 0.3, 0.18, 0.15);
      put(box(0.1, 0.1, 0.1), glow, 0.3, 0.34, 0.15);
      break;
    case 'railgun':
      put(box(0.12, 0.14, 1.0), dark, 0.28, 0, 0.45);
      put(box(0.03, 0.03, 0.9), glow, 0.22, 0.08, 0.5);
      put(box(0.03, 0.03, 0.9), glow, 0.34, 0.08, 0.5);
      put(box(0.06, 0.2, 0.08), dark, 0.28, -0.14, 0.1);
      break;
  }
}
