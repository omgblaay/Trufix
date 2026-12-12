/**
 * How each biome dresses its foes: a colour tint and a few extra parts per kind. Parts hang
 * on the rig's pivots (body, torso, head, arms) in body space (feet at y = 0, facing +z), and
 * enemies.ts merges them into those pivots' meshes, so dressing adds triangles, not draw calls.
 *
 * Roles must stay readable through the dressing: grunts upright, spitters on four legs,
 * bloaters round and warm. So bloaters take only half the tint, and no part changes a silhouette much.
 */
import type * as THREE from 'three';
import type { BiomeId } from './biomes';
import type { EnemyKind } from './config';

export type Pivot = 'body' | 'torso' | 'head' | 'armL' | 'armR';

/** Adds one box; returns its rotation so a part can be tilted. */
export type Put = (w: number, h: number, d: number, color: number, x: number, y: number, z: number, on?: Pivot, glow?: boolean) => { rotation: THREE.Euler };

export interface EnemyLook {
  /** Colour the body blends toward, and how far (0..1). */
  tint: number;
  amount: number;
  dress: Partial<Record<EnemyKind, (put: Put) => void>>;
}

/** A pair of mirrored parts at ±x. */
const pair = (put: Put, w: number, h: number, d: number, color: number, x: number, y: number, z: number, on: Pivot | 'arms', glow = false, tilt = 0) => {
  for (const s of [-1, 1]) {
    const piv: Pivot = on === 'arms' ? (s < 0 ? 'armL' : 'armR') : on;
    put(w, h, d, color, s * x, y, z, piv, glow).rotation.z = -s * tilt;
  }
};

const ICE = 0xd8f4ff, MOSS = 0x4f8a34, WOOD = 0x6a4a2a, IRON = 0x8a8f9a, GOLD = 0xd8a93a;

export const ENEMY_LOOKS: Record<BiomeId, EnemyLook> = {
  quarry: { tint: 0x000000, amount: 0, dress: {} },

  meadow: {
    tint: 0x6a9a3f, amount: 0.3,
    dress: {
      grunt: (put) => {
        // A leafy sprig on the head and moss on the shoulders.
        put(0.06, 0.2, 0.06, MOSS, 0, 1.07, 0, 'head').rotation.z = 0.3;
        put(0.06, 0.16, 0.06, 0x7cbc46, 0.05, 1.05, 0.02, 'head').rotation.z = -0.4;
        pair(put, 0.16, 0.06, 0.2, MOSS, 0.3, 0.7, 0, 'torso');
      },
      spitter: (put) => {
        pair(put, 0.12, 0.04, 0.12, 0xff7aa8, 0.1, 0.52, -0.08, 'body');
        put(0.1, 0.1, 0.1, 0xffe066, 0, 0.53, -0.08, 'body', true);
      },
      bloater: (put) => {
        put(0.3, 0.06, 0.3, MOSS, 0, 0.86, 0);
        put(0.16, 0.05, 0.16, 0x7cbc46, 0.22, 0.78, -0.1);
      },
      warden: (put) => pair(put, 0.5, 0.1, 0.6, MOSS, 0.78, 1.55, 0, 'arms'),
      colossus: (put) => pair(put, 0.8, 0.14, 0.8, MOSS, 1.25, 2.36, 0, 'arms'),
    },
  },

  frost: {
    tint: 0x9fcfff, amount: 0.42,
    dress: {
      grunt: (put) => pair(put, 0.07, 0.26, 0.07, ICE, 0.27, 0.8, -0.04, 'torso', false, 0.35),
      spitter: (put) => {
        // Icicle spines down the back.
        for (const [z, h] of [[-0.18, 0.18], [0, 0.24], [0.16, 0.16]]) put(0.06, h, 0.06, ICE, 0, 0.5 + h / 2, z, 'body');
      },
      bloater: (put) => {
        for (const [x, z, t] of [[0, 0, 0], [0.13, 0.05, -0.4], [-0.13, 0.05, 0.4]]) put(0.07, 0.24, 0.07, ICE, x, 0.95, z).rotation.z = t;
      },
      warden: (put) => {
        pair(put, 0.12, 0.5, 0.12, ICE, 0.82, 1.7, 0, 'arms', false, 0.3);
        put(0.1, 0.3, 0.1, ICE, 0, 2.05, -0.1, 'head');
      },
      colossus: (put) => {
        for (const [x, h] of [[-0.5, 0.6], [0, 0.8], [0.5, 0.55]]) put(0.16, h, 0.16, ICE, x, 2.05 + h / 2, -0.4, 'torso').rotation.x = -0.25;
      },
    },
  },

  volcanic: {
    tint: 0x4a2a22, amount: 0.45,
    dress: {
      grunt: (put) => {
        pair(put, 0.06, 0.16, 0.06, 0x2a1a16, 0.12, 1.04, 0.02, 'head', false, 0.3);
        put(0.3, 0.05, 0.02, 0xff6a1f, 0, 0.5, 0.185, 'torso', true);
        put(0.04, 0.18, 0.02, 0xff6a1f, -0.06, 0.42, 0.185, 'torso', true);
      },
      spitter: (put) => put(0.18, 0.04, 0.24, 0xff6a1f, 0, 0.51, -0.04, 'body', true),
      bloater: (put) => {
        // Glowing seams: the bomb is already warm, the cracks say "about to blow".
        put(0.5, 0.04, 0.04, 0xffb040, 0, 0.62, 0.3, 'body', true);
        put(0.04, 0.3, 0.04, 0xffb040, 0.2, 0.5, 0.33, 'body', true);
      },
      warden: (put) => {
        put(0.6, 0.08, 0.02, 0xff6a1f, 0, 1.1, 0.41, 'torso', true);
        put(0.08, 0.4, 0.02, 0xff6a1f, 0.15, 0.98, 0.41, 'torso', true);
      },
      colossus: (put) => pair(put, 0.3, 0.12, 0.3, 0xff6a1f, 1.25, 2.35, 0, 'arms', true),
    },
  },

  elven: {
    tint: 0x3f7a62, amount: 0.38,
    dress: {
      grunt: (put) => {
        // Antlers and a glowing rune.
        pair(put, 0.04, 0.22, 0.04, WOOD, 0.1, 1.08, 0, 'head', false, 0.35);
        pair(put, 0.04, 0.12, 0.04, WOOD, 0.2, 1.14, 0, 'head', false, 0.9);
        put(0.08, 0.08, 0.02, 0x5affc8, 0, 0.5, 0.185, 'torso', true);
      },
      spitter: (put) => pair(put, 0.04, 0.16, 0.1, 0x4aa07a, 0.18, 0.72, 0.06, 'head', false, 0.7),
      bloater: (put) => {
        for (const [x, y, z] of [[0.2, 0.7, 0.25], [-0.25, 0.6, 0.2], [0.05, 0.85, -0.1]]) put(0.07, 0.07, 0.07, 0x8affd8, x, y, z, 'body', true);
      },
      warden: (put) => {
        pair(put, 0.08, 0.5, 0.08, WOOD, 0.22, 2.1, 0, 'head', false, 0.3);
        put(0.12, 0.2, 0.02, 0x5affc8, 0, 1.05, 0.41, 'torso', true);
      },
      colossus: (put) => put(0.4, 0.4, 0.02, 0x5affc8, 0, 1.55, 0.56, 'torso', true),
    },
  },

  city: {
    tint: 0x8a7a66, amount: 0.25,
    dress: {
      grunt: (put) => {
        // Iron cap with a visor slit, and a buckler on the left arm.
        put(0.38, 0.12, 0.34, IRON, 0, 0.98, 0.02, 'head');
        put(0.38, 0.05, 0.02, 0x2a2a30, 0, 0.92, 0.18, 'head');
        put(0.04, 0.26, 0.24, IRON, -0.41, 0.5, 0.08, 'armL');
      },
      spitter: (put) => put(0.4, 0.06, 0.36, 0x6a4a2e, 0, 0.52, -0.04, 'body'),
      bloater: (put) => {
        put(0.86, 0.06, 0.86, IRON, 0, 0.36, 0);
        put(0.86, 0.06, 0.86, IRON, 0, 0.62, 0);
      },
      warden: (put) => pair(put, 0.5, 0.06, 0.6, GOLD, 0.78, 1.54, 0, 'arms'),
      colossus: (put) => {
        put(0.84, 0.1, 0.74, GOLD, 0, 2.78, 0.05, 'head');
        for (const x of [-0.3, 0, 0.3]) put(0.1, 0.18, 0.1, GOLD, x, 2.9, 0.38, 'head');
      },
    },
  },

  neon: {
    tint: 0x2e3a5c, amount: 0.5,
    dress: {
      grunt: (put) => {
        // Glowing visor over the eyes and an antenna.
        put(0.3, 0.06, 0.02, 0x3df2ff, 0, 0.87, 0.18, 'head', true);
        put(0.03, 0.22, 0.03, 0x2a2e38, 0.12, 1.08, -0.05, 'head');
        put(0.06, 0.06, 0.06, 0xff3df2, 0.12, 1.2, -0.05, 'head', true);
      },
      spitter: (put) => pair(put, 0.04, 0.03, 0.4, 0xff3df2, 0.18, 0.505, 0, 'body', true),
      bloater: (put) => put(0.88, 0.05, 0.88, 0x3df2ff, 0, 0.46, 0, 'body', true),
      warden: (put) => {
        put(0.5, 0.06, 0.02, 0x3df2ff, 0, 1.72, 0.31, 'head', true);
        put(0.3, 0.3, 0.02, 0xff3df2, 0, 1.0, 0.41, 'torso', true);
      },
      colossus: (put) => pair(put, 0.05, 0.6, 0.05, 0x3df2ff, 0.6, 1.45, 0.56, 'torso', true),
    },
  },

  abyss: {
    tint: 0x3a2452, amount: 0.45,
    dress: {
      grunt: (put) => {
        // A third eye and dorsal spikes.
        put(0.06, 0.06, 0.02, 0xc86aff, 0, 0.94, 0.18, 'head', true);
        for (const y of [0.55, 0.7]) put(0.06, 0.16, 0.08, 0x1a1024, 0, y, -0.22, 'torso').rotation.x = -0.6;
      },
      spitter: (put) => {
        for (const z of [-0.15, 0.05]) put(0.05, 0.2, 0.05, 0x1a1024, 0, 0.6, z, 'body').rotation.x = -0.4;
      },
      bloater: (put) => put(0.22, 0.22, 0.04, 0xc86aff, 0, 0.5, 0.4, 'body', true),
      warden: (put) => {
        put(0.14, 0.14, 0.02, 0xc86aff, 0, 1.0, 0.41, 'torso', true);
        pair(put, 0.1, 0.4, 0.1, 0x1a1024, 0.4, 1.6, -0.3, 'torso', false, 0.4);
      },
      colossus: (put) => {
        for (const [x, y] of [[-0.25, 1.75], [0.25, 1.75], [0, 1.16]]) put(0.14, 0.14, 0.04, 0xc86aff, x, y, 0.56, 'torso', true);
      },
    },
  },
};
