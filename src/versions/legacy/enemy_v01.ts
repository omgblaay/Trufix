// FROZEN HISTORICAL SNAPSHOT — enemies.ts buildMesh() + walk bob of v0.1 (2026-12-09 12:59).
// Same box proportions as today, but every part hangs off one body: no joints, so nothing bends.
import * as THREE from 'three';

const COLORS: Record<string, number> = { grunt: 0xa0522d, spitter: 0x6abe30, bloater: 0xff8c1a, warden: 0x8e44ad, colossus: 0x3a3742 };

export class BoxEnemy {
  readonly body = new THREE.Group();
  private t = 0;

  constructor(readonly root: THREE.Group, kind: string) {
    root.add(this.body);
    const c = COLORS[kind];
    const main = new THREE.MeshLambertMaterial({ color: c });
    const dark = new THREE.MeshLambertMaterial({ color: new THREE.Color(c).multiplyScalar(0.55).getHex() });
    const eye = new THREE.MeshBasicMaterial({ color: 0xffe14d });
    const red = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
    const part = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      this.body.add(m);
      return m;
    };
    switch (kind) {
      case 'grunt':
        part(0.16, 0.28, 0.18, dark, -0.12, 0.14, 0);
        part(0.16, 0.28, 0.18, dark, 0.12, 0.14, 0);
        part(0.52, 0.42, 0.36, main, 0, 0.48, 0);
        part(0.13, 0.36, 0.13, dark, -0.33, 0.46, 0.05);
        part(0.13, 0.36, 0.13, dark, 0.33, 0.46, 0.05);
        part(0.34, 0.3, 0.3, dark, 0, 0.84, 0.02);
        part(0.07, 0.05, 0.02, eye, -0.08, 0.87, 0.18);
        part(0.07, 0.05, 0.02, eye, 0.08, 0.87, 0.18);
        break;
      case 'spitter':
        for (const [x, z] of [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.18], [0.2, 0.18]]) part(0.1, 0.2, 0.1, dark, x, 0.1, z);
        part(0.55, 0.32, 0.55, main, 0, 0.34, 0);
        part(0.32, 0.26, 0.38, main, 0, 0.6, 0.1);
        part(0.14, 0.14, 0.3, dark, 0, 0.58, 0.42);
        part(0.06, 0.06, 0.02, eye, -0.1, 0.68, 0.3);
        part(0.06, 0.06, 0.02, eye, 0.1, 0.68, 0.3);
        break;
      case 'bloater': {
        const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 0), main);
        m.position.y = 0.46;
        m.castShadow = true;
        this.body.add(m);
        part(0.1, 0.1, 0.12, dark, 0.3, 0.75, 0);
        part(0.1, 0.1, 0.12, dark, -0.28, 0.7, 0.1);
        part(0.1, 0.14, 0.1, dark, 0, 0.9, -0.1);
        part(0.08, 0.08, 0.02, red, -0.12, 0.52, 0.4);
        part(0.08, 0.08, 0.02, red, 0.12, 0.52, 0.4);
        break;
      }
      case 'warden':
        part(0.32, 0.6, 0.36, dark, -0.3, 0.3, 0);
        part(0.32, 0.6, 0.36, dark, 0.3, 0.3, 0);
        part(1.2, 0.85, 0.8, main, 0, 1.02, 0);
        part(0.45, 0.32, 0.55, dark, -0.78, 1.36, 0);
        part(0.45, 0.32, 0.55, dark, 0.78, 1.36, 0);
        part(0.3, 0.8, 0.3, main, -0.78, 0.8, 0.05);
        part(0.3, 0.8, 0.3, main, 0.78, 0.8, 0.05);
        part(0.58, 0.48, 0.5, dark, 0, 1.68, 0.05);
        part(0.1, 0.4, 0.1, dark, -0.25, 2.05, 0).rotation.z = 0.4;
        part(0.1, 0.4, 0.1, dark, 0.25, 2.05, 0).rotation.z = -0.4;
        part(0.12, 0.06, 0.02, red, -0.13, 1.72, 0.31);
        part(0.12, 0.06, 0.02, red, 0.13, 1.72, 0.31);
        break;
      case 'colossus':
        part(0.55, 0.85, 0.6, dark, -0.5, 0.42, 0);
        part(0.55, 0.85, 0.6, dark, 0.5, 0.42, 0);
        part(1.8, 1.2, 1.1, main, 0, 1.45, 0);
        part(0.45, 0.45, 0.06, red, 0, 1.5, 0.56);
        part(0.75, 0.75, 0.75, dark, -1.25, 1.95, 0);
        part(0.75, 0.75, 0.75, dark, 1.25, 1.95, 0);
        part(0.45, 1.0, 0.45, main, -1.25, 1.1, 0.1);
        part(0.45, 1.0, 0.45, main, 1.25, 1.1, 0.1);
        part(0.65, 0.6, 0.65, dark, -1.25, 0.45, 0.15);
        part(0.65, 0.6, 0.65, dark, 1.25, 0.45, 0.15);
        part(0.8, 0.7, 0.7, dark, 0, 2.4, 0.05);
        part(0.62, 0.1, 0.04, red, 0, 2.45, 0.42);
        break;
    }
  }

  /** v0.1 enemy update(): the whole body hops |sin| × 0.06 while moving. That was the entire walk. */
  update(dt: number, moving: boolean): void {
    this.t += dt;
    this.body.position.y = moving ? Math.abs(Math.sin(this.t * 10)) * 0.06 : 0;
  }
}
