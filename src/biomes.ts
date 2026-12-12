/**
 * Biomes: the look of a level. Each biome is a palette (the old `Palette` fields), a ground
 * texture drawn procedurally into a 16×16 canvas, an optional glow layer (lava cracks, neon
 * lines, runes) used as an emissive map, a set of props scattered over the island, and an icon.
 *
 * A level uses one biome or a mix of two: in a mix every cell belongs to one of the two
 * (see `mixWeight` in world.ts), so the island shows real patches of each, not a muddy blend.
 */
import * as THREE from 'three';
import type { Palette } from './config';
import type { IconName } from './icons';
import { Rng } from './rng';

export type BiomeId = 'quarry' | 'meadow' | 'frost' | 'volcanic' | 'elven' | 'city' | 'neon' | 'abyss';

/** Non-colliding decorations. Each biome lists the ones it scatters; world.ts builds them. */
export type PropKind =
  | 'rubble' | 'crystal' | 'tuft' | 'flower' | 'snow' | 'icicle' | 'ember' | 'flame'
  | 'lamp' | 'crate' | 'tree' | 'mushroom' | 'neon' | 'shard' | 'mote';

export interface Biome extends Palette {
  id: BiomeId;
  icon: IconName;
  /** Icon tint (CSS hex). */
  tint: string;
  /** Sky / ground colours of the hemisphere light. */
  sky: number;
  ground: number;
  /** Emissive colour of the texture's glow layer; omitted = no glow. */
  glow?: number;
  /** Share of cells that use the glowing tile; the rest get a plain one. A low share keeps glow an accent, not noise. */
  glowShare?: number;
  /** Grass tufts, flowers, leaves… colour pool for tinted props. */
  flora?: number[];
  props: PropKind[];
}

export const BIOMES: Record<BiomeId, Biome> = {
  quarry: {
    id: 'quarry', name: 'Quarry', icon: 'mountain', tint: '#b9b6bd',
    floor: 0x6e6c70, high: 0x8c8a8e, top: 0xa9a7ab, wall: 0x403d45, bg: 0x0e0d12, light: 0xfff1d6, accent: 0x6fe3ff,
    sky: 0xc8d8ff, ground: 0x2a2018, props: ['rubble', 'crystal'],
  },
  meadow: {
    id: 'meadow', name: 'Meadow', icon: 'sprout', tint: '#8fd65a',
    floor: 0x4f7a3a, high: 0x6f9a48, top: 0x9cc46a, wall: 0x5a4532, bg: 0x0b140c, light: 0xfff4d0, accent: 0xffe066,
    sky: 0xd8f0ff, ground: 0x2a3a18, flora: [0x3e7a2a, 0x5a9a34, 0x7cbc46], props: ['tuft', 'flower', 'rubble'],
  },
  frost: {
    id: 'frost', name: 'Frost', icon: 'snowflake', tint: '#bfeaff',
    floor: 0x8fa6bd, high: 0xb4c9dc, top: 0xe3eef8, wall: 0x3c5066, bg: 0x0a111a, light: 0xdcefff, accent: 0xaef6ff,
    sky: 0xe0f0ff, ground: 0x2a3848, props: ['snow', 'icicle'],
  },
  volcanic: {
    id: 'volcanic', name: 'Volcanic', icon: 'flame', tint: '#ff7a2f',
    floor: 0x4a3530, high: 0x5e4238, top: 0x7a5544, wall: 0x241717, bg: 0x170806, light: 0xffb27a, accent: 0xff6a1f,
    sky: 0xffc8a0, ground: 0x3a1408, glow: 0xff5a10, glowShare: 0.22, props: ['rubble', 'ember', 'flame'],
  },
  elven: {
    id: 'elven', name: 'Elven Wilds', icon: 'leaf', tint: '#7affd2',
    floor: 0x3f6a5c, high: 0x5a8c78, top: 0x8fc2a6, wall: 0x2a3d3a, bg: 0x071210, light: 0xe8fff4, accent: 0x8affd8,
    sky: 0xd0fff0, ground: 0x18302a, glow: 0x5affc8, glowShare: 0.35, flora: [0x2f7a5a, 0x4aa07a, 0xb8e6a0], props: ['tree', 'mushroom', 'tuft', 'mote'],
  },
  city: {
    id: 'city', name: 'Old City', icon: 'tower', tint: '#e0b77a',
    floor: 0x7a7066, high: 0x968a7c, top: 0xb8ab98, wall: 0x4a3e36, bg: 0x100d0b, light: 0xffe2b0, accent: 0xffb84a,
    sky: 0xffe8c8, ground: 0x30241a, props: ['lamp', 'crate', 'rubble'],
  },
  neon: {
    id: 'neon', name: 'Neon Sprawl', icon: 'chip', tint: '#ff4df2',
    floor: 0x3a4150, high: 0x4a5366, top: 0x66728e, wall: 0x161a22, bg: 0x05060c, light: 0xb8c8ff, accent: 0xff3df2,
    sky: 0xa8b8ff, ground: 0x200a30, glow: 0x3df2ff, glowShare: 0.25, props: ['neon', 'crate', 'mote'],
  },
  abyss: {
    id: 'abyss', name: 'Abyss', icon: 'eye', tint: '#b878ff',
    floor: 0x3a3045, high: 0x4b3d5c, top: 0x66547e, wall: 0x140f1a, bg: 0x040208, light: 0xc8a8ff, accent: 0xb15cff,
    sky: 0xb8a0ff, ground: 0x1a0828, glow: 0x9a3dff, glowShare: 0.2, props: ['shard', 'mote', 'rubble'],
  },
};

/** A level's look: one biome, or `b` mixed in by region. */
export interface BiomeMix {
  a: BiomeId;
  b?: BiomeId;
}

export function mixBiomes(mix: BiomeMix): Biome[] {
  return mix.b ? [BIOMES[mix.a], BIOMES[mix.b]] : [BIOMES[mix.a]];
}

export function mixName(mix: BiomeMix): string {
  return mix.b ? `${BIOMES[mix.a].name} × ${BIOMES[mix.b].name}` : BIOMES[mix.a].name;
}

/** Wraps a bare palette (old callers, the versions page) as a stone biome. */
export function paletteBiome(p: Palette): Biome {
  return { ...BIOMES.quarry, ...p };
}

// ─── Ground textures ─────────────────────────────────────────
const TEX = 16;

export interface GroundTex {
  map: THREE.Texture;
  glow?: THREE.Texture;
}

type Px = (x: number, y: number, v: number) => void;

/**
 * Draws one biome's tile. `lum` paints the diffuse layer as a brightness around 1 (it is
 * multiplied with the tier colour, so height stays readable); `glow` paints the emissive layer.
 */
function drawTile(id: BiomeId, r: Rng, lum: Px, glow: Px): void {
  const fill = (lo: number, hi: number) => { for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) lum(x, y, r.range(lo, hi)); };
  const line = (x0: number, y0: number, len: number, v: number, paint: Px, wobble = 0.5) => {
    let x = x0, y = y0, dx = r.pick([-1, 1]), dy = r.pick([-1, 1]);
    for (let k = 0; k < len; k++) {
      paint(((x % TEX) + TEX) % TEX, ((y % TEX) + TEX) % TEX, v);
      if (r.next() < wobble) x += dx; else y += dy;
      if (r.next() < 0.15) dx = -dx;
    }
  };
  switch (id) {
    case 'quarry':
      fill(0.88, 1.02);
      for (let k = 0; k < 2; k++) line(r.int(0, 15), r.int(0, 15), 9, 0.7, lum);
      break;
    case 'meadow':
      fill(0.84, 0.96);
      // Blades: short vertical strokes, bright tip, dark root.
      for (let k = 0; k < 26; k++) {
        const x = r.int(0, 15), y = r.int(2, 15), h = r.int(1, 3);
        for (let j = 0; j <= h; j++) lum(x, (y - j + TEX) % TEX, j === h ? 1.18 : j === 0 ? 0.78 : 1.04);
      }
      break;
    case 'frost':
      fill(0.95, 1.03);
      // Diagonal glints of ice, a few blue cracks.
      for (let k = 0; k < 4; k++) {
        const x0 = r.int(0, 15), y0 = r.int(0, 15), len = r.int(3, 6);
        for (let j = 0; j < len; j++) lum((x0 + j) % TEX, (y0 + j) % TEX, 1.14);
      }
      line(r.int(0, 15), r.int(0, 15), 7, 0.82, lum);
      break;
    case 'volcanic':
      fill(0.72, 0.95);
      // Cracks are dark in diffuse and glow orange in emissive.
      for (let k = 0; k < 2; k++) {
        const x = r.int(0, 15), y = r.int(0, 15);
        line(x, y, 8, 0.45, (a, b, v) => { lum(a, b, v); glow(a, b, r.range(0.55, 1)); });
      }
      break;
    case 'elven':
      fill(0.86, 1.0);
      // Leaves: little 2-pixel diagonals; rare rune dots glow.
      for (let k = 0; k < 10; k++) {
        const x = r.int(0, 14), y = r.int(0, 14);
        lum(x, y, 1.16); lum(x + 1, y + 1, 1.08);
      }
      for (let k = 0; k < 3; k++) glow(r.int(1, 14), r.int(1, 14), r.range(0.5, 0.9));
      break;
    case 'city': {
      // Cobbles: rows of 4×4 stones, every other row shifted by 2, with dark mortar.
      for (let y = 0; y < TEX; y++) {
        const row = Math.floor(y / 4), off = row % 2 ? 2 : 0;
        for (let x = 0; x < TEX; x++) {
          const sx = (x + off) % 4, sy = y % 4;
          const mortar = sx === 0 || sy === 0;
          lum(x, y, mortar ? 0.62 : 0.9 + ((((x + off) >> 2) * 7 + row * 13) % 5) * 0.035 + (sx === 1 && sy === 1 ? 0.1 : 0));
        }
      }
      break;
    }
    case 'neon': {
      // Steel plate: dark seam on the border, rivets in the corners, a glowing trace across.
      for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) {
        const edge = x === 0 || y === 0 || x === TEX - 1 || y === TEX - 1;
        lum(x, y, edge ? 0.6 : 0.92 + (y < 2 ? 0.08 : 0));
      }
      for (const [x, y] of [[2, 2], [13, 2], [2, 13], [13, 13]]) lum(x, y, 1.25);
      if (r.next() < 0.7) {
        const y = r.int(5, 10), x0 = r.int(1, 4), x1 = r.int(10, 14);
        for (let x = x0; x <= x1; x++) glow(x, y, 0.9);
        glow(x0, y - 1, 0.6); glow(x1, y + 1, 0.6);
      }
      break;
    }
    case 'abyss':
      fill(0.78, 0.92);
      // Glossy streaks and purple veins.
      for (let k = 0; k < 3; k++) {
        const x0 = r.int(0, 15), y0 = r.int(0, 15);
        for (let j = 0; j < 4; j++) lum((x0 + j) % TEX, y0, 1.12);
      }
      line(r.int(0, 15), r.int(0, 15), 9, 0.55, (a, b, v) => { lum(a, b, v); glow(a, b, 0.75); });
      break;
  }
}

const texCache = new Map<string, GroundTex>();

function canvasTex(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * One of the biome's two ground tiles, built once and shared by every world: variant 0 is plain
 * (its glow strokes are dropped), variant 1 carries the glow. Different seeds, so they also differ in pattern.
 */
export function groundTexture(b: Biome, variant: 0 | 1): GroundTex {
  const key = `${b.id}:${variant}`;
  const hit = texCache.get(key);
  if (hit) return hit;
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = TEX; return c; };
  const mc = mk(), gc = mk();
  const mctx = mc.getContext('2d')!, gctx = gc.getContext('2d')!;
  gctx.fillStyle = '#000'; gctx.fillRect(0, 0, TEX, TEX);
  let glowed = false;
  // Diffuse holds brightness ×0.8 so values up to 1.25 fit in a byte; the material colour scales it back.
  const lum: Px = (x, y, v) => {
    const g = Math.max(0, Math.min(255, Math.round(v * 0.8 * 255)));
    mctx.fillStyle = `rgb(${g},${g},${g})`;
    mctx.fillRect(x, y, 1, 1);
  };
  const glow: Px = (x, y, v) => {
    if (!variant) return;
    const g = Math.round(Math.max(0, Math.min(1, v)) * 255);
    gctx.fillStyle = `rgb(${g},${g},${g})`;
    gctx.fillRect(x, y, 1, 1);
    glowed = true;
  };
  drawTile(b.id, new Rng(b.id.length * 977 + b.id.charCodeAt(0) + variant * 7919), lum, glow);
  const out: GroundTex = { map: canvasTex(mc), glow: glowed && b.glow !== undefined ? canvasTex(gc) : undefined };
  texCache.set(key, out);
  return out;
}

/** Diffuse textures are stored at 80 % so bright texels fit; materials multiply by this to undo it. */
export const TEX_GAIN = 1 / 0.8;
