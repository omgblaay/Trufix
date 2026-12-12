import * as THREE from 'three';
import { Rng } from './rng';
import { LEVEL_H, type Palette } from './config';
import { groundTexture, paletteBiome, TEX_GAIN, type Biome } from './biomes';

/** Sentinel tier returned for walls / out of bounds. */
export const SOLID = 99;
/** Height of empty sky around the floating island. */
export const VOID_H = -Infinity;
/** Highest rise the player walks up without climbing (one tier, plus slack). */
export const STEP_H = LEVEL_H + 0.05;
/** Rock tops span these tiers. Floor uses 0-3, so the tallest rock is 3 tiers over the highest floor. */
export const ROCK_MIN_TIER = 2;
export const ROCK_MAX_TIER = 6;

const tmpCol = new THREE.Color();

/** Bucket ring for the flow search; one step (walk or climb) can never cost this much. */
const FLOW_BUCKETS = 32;

/**
 * Extra flow cost (in cells of walking) for an enemy to climb a wall `rise` world units tall.
 * Rises are always over STEP_H here: one tier is about 0.85, the tallest rock about 5.1.
 * Higher cost = mobs walk further around a rock before deciding to scale it.
 */
function climbCost(rise: number): number {
  // 2 cells per tier. A grunt (3.1 u/s walking, ~1.9 u/s climbing) covers ~1.6 cells in the time it
  // climbs one unit, so this leans a little toward walking around: rocks stay a short breather, not a fortress.
  return Math.ceil(rise / LEVEL_H) * 2;
}

const DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1],
];

/**
 * A procedurally generated stone arena on a grid. Cell (cx, cz) spans
 * [cx, cx+1) × [cz, cz+1) in world space. Each walkable cell has a tier
 * (0, 1, 2); entities may step up one tier at a time and drop any distance.
 */
export class World {
  readonly n: number;
  readonly wall: Uint8Array;
  readonly level: Int8Array;
  /** 1 = empty sky (no ground). Void cells are also flagged as walls so enemies treat them as solid. */
  readonly voidCell: Uint8Array;
  /** Top surface height of every cell: tier height for floor, column height for rock, VOID_H for sky. */
  readonly height: Float32Array;
  readonly group = new THREE.Group();
  readonly spawn = new THREE.Vector3();
  /** Indices of every walkable cell. */
  cells: number[] = [];

  /** The biomes this world is made of (one, or two for a mix), and which one each cell belongs to. */
  readonly biomes: readonly Biome[];
  readonly region: Uint8Array;

  private readonly flow: Int32Array;
  /** Dial bucket queue for updateFlow, reused between searches. */
  private readonly buckets: number[][] = Array.from({ length: FLOW_BUCKETS }, () => []);
  private flowFrom = -1;
  private readonly seed: number;
  private readonly animated: ((t: number) => void)[] = [];
  private time = 0;

  constructor(n: number, seed: number, look: Palette | readonly Biome[]) {
    this.n = n;
    this.seed = seed;
    this.biomes = Array.isArray(look) ? look : [paletteBiome(look as Palette)];
    this.region = new Uint8Array(n * n);
    this.wall = new Uint8Array(n * n);
    this.level = new Int8Array(n * n);
    this.voidCell = new Uint8Array(n * n);
    this.height = new Float32Array(n * n);
    this.flow = new Int32Array(n * n).fill(-1);
    const rng = new Rng(seed);
    for (let attempt = 0; attempt < 8; attempt++) {
      this.generate(rng);
      if (this.cells.length > n * n * 0.3) break;
    }
    if (this.biomes.length > 1)
      for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) this.region[this.idx(x, z)] = this.mixWeight(x, z) >= 0.5 ? 1 : 0;
    this.buildMeshes(rng);
  }

  // ─── Queries ───────────────────────────────────────────────
  idx(cx: number, cz: number): number {
    return cz * this.n + cx;
  }
  inBounds(cx: number, cz: number): boolean {
    return cx >= 0 && cz >= 0 && cx < this.n && cz < this.n;
  }
  solid(cx: number, cz: number): boolean {
    return !this.inBounds(cx, cz) || this.wall[this.idx(cx, cz)] === 1;
  }
  levelAt(x: number, z: number): number {
    const cx = Math.floor(x), cz = Math.floor(z);
    if (this.solid(cx, cz)) return SOLID;
    return this.level[this.idx(cx, cz)];
  }
  floorY(x: number, z: number): number {
    const l = this.levelAt(x, z);
    return l === SOLID ? 0 : l * LEVEL_H;
  }
  /** Highest point of the terrain at (x, z). Sky (and off-map) is VOID_H. */
  topAt(x: number, z: number): number {
    const cx = Math.floor(x), cz = Math.floor(z);
    if (!this.inBounds(cx, cz)) return VOID_H;
    return this.height[this.idx(cx, cz)];
  }

  /**
   * Highest terrain under a circle of radius r, or +Infinity if any part of
   * it hangs over the void. The player uses this instead of tiers: anything
   * up to STEP_H above their feet is walked onto, anything taller is climbed,
   * and Infinity is an invisible rail that keeps them on the island.
   */
  bodyTop(x: number, z: number, r: number): number {
    const rr = r * 0.85;
    let top = VOID_H;
    for (let i = 0; i <= 2; i++)
      for (let j = 0; j <= 2; j++) {
        const h = this.topAt(x - rr + rr * i, z - rr + rr * j);
        if (h === VOID_H) return Infinity;
        if (h > top) top = h;
      }
    return top;
  }

  /**
   * Axis-separated move on the height field for a body whose feet are at y: rises up to
   * stepH are walked onto, taller terrain blocks (and can be climbed), the void blocks
   * outright. Returns true when blocked by a climbable wall. Same rules as Game.movePlayer.
   */
  moveBody(pos: THREE.Vector3, y: number, dx: number, dz: number, r: number, stepH: number): boolean {
    const under = this.bodyTop(pos.x, pos.z, r);
    const feet = under === Infinity ? y : Math.max(y, under);
    let wall = false;
    if (dx !== 0) {
      const t = this.bodyTop(pos.x + dx, pos.z, r);
      if (t <= feet + stepH) pos.x += dx;
      else if (t !== Infinity) wall = true;
    }
    if (dz !== 0) {
      const t = this.bodyTop(pos.x, pos.z + dz, r);
      if (t <= feet + stepH) pos.z += dz;
      else if (t !== Infinity) wall = true;
    }
    return wall;
  }

  /** True if a horizontal line at height y between the two points touches no terrain. */
  lineClear(ax: number, az: number, bx: number, bz: number, y: number): boolean {
    const dx = bx - ax, dz = bz - az;
    const len = Math.hypot(dx, dz);
    const steps = Math.ceil(len / 0.25);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (this.topAt(ax + dx * t, az + dz * t) > y) return false;
    }
    return true;
  }

  /** Every cell within `rad` of cell c is walkable (used for boss spawns). */
  hasClearance(c: number, rad: number): boolean {
    const cx = c % this.n, cz = Math.floor(c / this.n);
    for (let oz = -rad; oz <= rad; oz++)
      for (let ox = -rad; ox <= rad; ox++) if (this.solid(cx + ox, cz + oz)) return false;
    return true;
  }

  nearestCell(x: number, z: number): THREE.Vector3 {
    let best = this.cells[0], bestD = Infinity;
    for (const c of this.cells) {
      const d = (c % this.n + 0.5 - x) ** 2 + (Math.floor(c / this.n) + 0.5 - z) ** 2;
      if (d < bestD) { bestD = d; best = c; }
    }
    return new THREE.Vector3((best % this.n) + 0.5, 0, Math.floor(best / this.n) + 0.5);
  }

  // ─── Flow field (enemy pathfinding) ────────────────────────
  /** Ground to stand on: a floor cell or a rock top, not sky or off-map. */
  private open(cx: number, cz: number): boolean {
    return this.inBounds(cx, cz) && this.voidCell[this.idx(cx, cz)] === 0;
  }

  /**
   * Cost for an enemy on cell (ax, az) to reach its neighbour (ax + ox, az + oz), or -1 if it can't.
   * Rises up to STEP_H are walked (cost 1); taller ones are climbed, straight on only, for
   * 1 + climbCost(rise). Anything above maxRise is impassable (non-climbers pass their step height).
   */
  private stepCost(ax: number, az: number, ox: number, oz: number, maxRise: number): number {
    const bx = ax + ox, bz = az + oz;
    if (!this.open(bx, bz)) return -1;
    const ha = this.height[this.idx(ax, az)], hb = this.height[this.idx(bx, bz)];
    const rise = hb - ha;
    if (rise > maxRise) return -1;
    if (ox !== 0 && oz !== 0) {
      // Diagonals: no climbing, and no cutting a corner past anything taller than a step.
      if (rise > STEP_H) return -1;
      const lim = Math.max(ha, hb) + STEP_H;
      if (!this.open(bx, az) || !this.open(ax, bz)) return -1;
      if (this.height[this.idx(bx, az)] > lim || this.height[this.idx(ax, bz)] > lim) return -1;
    }
    return rise > STEP_H ? 1 + Math.min(FLOW_BUCKETS - 2, Math.max(0, Math.round(climbCost(rise)))) : 1;
  }

  /**
   * Dijkstra outward from the player's cell (Dial's bucket queue: edge costs are small ints).
   * flow[c] = cost from c to the player. Walls can be climbed at a price, so mobs take a short
   * detour around a rock but scale it when going around is much longer. Every enemy then just
   * walks "downhill", so 40 enemies cost one search instead of 40 A*s.
   */
  updateFlow(x: number, z: number): void {
    const cx = Math.floor(x), cz = Math.floor(z);
    if (!this.open(cx, cz)) return;
    const start = this.idx(cx, cz);
    if (start === this.flowFrom) return;
    this.flowFrom = start;
    const { flow, n } = this;
    const buckets = this.buckets;
    flow.fill(-1);
    flow[start] = 0;
    buckets[0].push(start);
    let pending = 1;
    for (let cur = 0; pending > 0; cur++) {
      const b = buckets[cur % FLOW_BUCKETS];
      while (b.length) {
        const c = b.pop()!;
        pending--;
        if (flow[c] !== cur) continue; // stale entry: a cheaper route already settled it
        const ccx = c % n, ccz = (c / n) | 0;
        for (const [ox, oz] of DIRS) {
          const nx = ccx + ox, nz = ccz + oz;
          // An enemy standing on the neighbour moves onto c.
          if (!this.open(nx, nz)) continue;
          const cost = this.stepCost(nx, nz, -ox, -oz, Infinity);
          if (cost < 0) continue;
          const ni = nz * n + nx, nd = cur + cost;
          if (flow[ni] >= 0 && flow[ni] <= nd) continue;
          flow[ni] = nd;
          buckets[nd % FLOW_BUCKETS].push(ni);
          pending++;
        }
      }
    }
  }

  flowAt(c: number): number {
    return this.flow[c];
  }

  /**
   * Writes a unit direction toward the player into `out`. False if unreachable or already there.
   * maxRise: tallest rise this enemy will take (Infinity for climbers).
   */
  flowDir(x: number, z: number, out: THREE.Vector3, maxRise = Infinity): boolean {
    const cx = Math.floor(x), cz = Math.floor(z);
    if (!this.open(cx, cz)) return false;
    const c = this.idx(cx, cz);
    const d = this.flow[c];
    if (d <= 0) return false;
    let best = d, bx = -1, bz = -1;
    for (const [ox, oz] of DIRS) {
      const nx = cx + ox, nz = cz + oz;
      if (!this.open(nx, nz)) continue;
      const nd = this.flow[this.idx(nx, nz)];
      if (nd < 0 || nd >= best) continue;
      if (this.stepCost(cx, cz, ox, oz, maxRise) < 0) continue;
      best = nd; bx = nx; bz = nz;
    }
    if (bx < 0) return false;
    out.set(bx + 0.5 - x, 0, bz + 0.5 - z);
    const l = out.length();
    if (l < 1e-4) return false;
    out.divideScalar(l);
    return true;
  }

  // ─── Generation ────────────────────────────────────────────
  private generate(rng: Rng): void {
    const { n, wall, level } = this;
    const c = n / 2;
    level.fill(0);
    this.voidCell.fill(0);
    const pillarH = new Float32Array(n * n);

    // 1. Cellular-automata cave: random noise smoothed into organic stone walls.
    for (let z = 0; z < n; z++)
      for (let x = 0; x < n; x++) {
        const border = x < 2 || z < 2 || x >= n - 2 || z >= n - 2;
        const nearCenter = Math.hypot(x - c, z - c) < 5;
        wall[this.idx(x, z)] = border ? 1 : nearCenter ? 0 : rng.chance(0.42) ? 1 : 0;
      }
    const tmp = new Uint8Array(n * n);
    for (let it = 0; it < 5; it++) {
      for (let z = 0; z < n; z++)
        for (let x = 0; x < n; x++) {
          if (x < 1 || z < 1 || x >= n - 1 || z >= n - 1) { tmp[this.idx(x, z)] = 1; continue; }
          let cnt = 0;
          for (let oz = -1; oz <= 1; oz++)
            for (let ox = -1; ox <= 1; ox++) cnt += wall[this.idx(x + ox, z + oz)];
          tmp[this.idx(x, z)] = cnt >= 5 ? 1 : 0;
        }
      wall.set(tmp);
    }
    this.keepLargestRegion();
    // No squeezes: every floor cell must sit inside a fully open 3×3, so the narrowest passage is 3 wide.
    // Both passes only remove walls, so alternating them settles quickly; each can undo the other's guarantee once.
    for (let k = 0; k < 3; k++) { this.widenPassages(); this.thickenRock(); }
    this.clearSpecks(6);
    this.keepLargestRegion();

    // 2. Plateaus: a few broad tier-1 rectangles, the biggest with a tier-2 top inset by 3 cells.
    //    The inset guarantees tier 2 is ringed by tier 1 → always climbable. Few and large, so the
    //    floor reads as a handful of terraces instead of a staircase on every screen.
    const plateaus = Math.round(rng.int(2, 3) * (n * n) / (44 * 44));
    for (let k = 0; k < plateaus; k++) {
      const rw = rng.int(10, 20), rh = rng.int(10, 20);
      const x0 = rng.int(2, n - 2 - rw), z0 = rng.int(2, n - 2 - rh);
      const tall = rw >= 14 && rh >= 14 && rng.chance(0.4);
      for (let z = z0; z < z0 + rh; z++)
        for (let x = x0; x < x0 + rw; x++) {
          const i = this.idx(x, z);
          if (wall[i]) continue;
          const inner = tall && x >= x0 + 3 && x < x0 + rw - 3 && z >= z0 + 3 && z < z0 + rh - 3;
          level[i] = Math.max(level[i], inner ? 2 : 1);
        }
    }
    this.smoothTiers();

    // 3. Spawn = walkable cell nearest the center.
    let spawn = -1, best = Infinity;
    for (let z = 0; z < n; z++)
      for (let x = 0; x < n; x++) {
        const i = this.idx(x, z);
        if (wall[i]) continue;
        const d = (x - c) ** 2 + (z - c) ** 2 + level[i] * 4;
        if (d < best) { best = d; spawn = i; }
      }

    // 4. Rock towers for cover and climbing, kept away from spawn. Each gets
    //    one height, from a knee-high ledge to a tall spire. Larger footprints read as real structures.
    //    Each sits on one tier with 3 open cells all round, so it never pinches a corridor
    //    or straddles a ledge.
    const pillars = Math.round(rng.int(6, 10) * (n * n) / (44 * 44));
    const GAP = 3;
    for (let p = 0; p < pillars; p++) {
      const x = rng.int(3, n - 7), z = rng.int(3, n - 7);
      if (Math.hypot(x - (spawn % n), z - Math.floor(spawn / n)) < 6) continue;
      const h = LEVEL_H * rng.int(ROCK_MIN_TIER, ROCK_MAX_TIER);
      const w = rng.int(2, rng.chance(0.35) ? 5 : 3);
      const d = rng.int(2, rng.chance(0.35) ? 5 : 3);
      const tier = level[this.idx(x, z)];
      let clear = true;
      for (let oz = -GAP; oz < d + GAP && clear; oz++)
        for (let ox = -GAP; ox < w + GAP && clear; ox++) {
          const cx = x + ox, cz = z + oz;
          if (this.solid(cx, cz) || level[this.idx(cx, cz)] !== tier) clear = false;
        }
      if (!clear) continue;
      for (let oz = 0; oz < d; oz++)
        for (let ox = 0; ox < w; ox++) {
          const i = this.idx(x + ox, z + oz);
          wall[i] = 1;
          pillarH[i] = h;
        }
    }

    // 5. Anything the player can't reach from spawn becomes rock.
    const seen = new Uint8Array(n * n);
    const q: number[] = [spawn];
    seen[spawn] = 1;
    while (q.length) {
      const i = q.pop()!;
      const x = i % n, z = Math.floor(i / n);
      for (const [ox, oz] of DIRS) {
        if (ox !== 0 && oz !== 0) continue;
        const nx = x + ox, nz = z + oz;
        if (this.solid(nx, nz)) continue;
        const ni = this.idx(nx, nz);
        if (seen[ni] || level[ni] - level[i] > 1) continue;
        seen[ni] = 1;
        q.push(ni);
      }
    }
    this.cells = [];
    for (let i = 0; i < n * n; i++) {
      if (!wall[i] && !seen[i]) wall[i] = 1;
      if (!wall[i]) this.cells.push(i);
    }

    // 6. The island floats: all rock connected to the map border is sky, so
    //    there is no rim wall. Rock enclosed by floor stays as climbable towers.
    const vq: number[] = [];
    for (let i = 0; i < n; i++)
      for (const j of [this.idx(i, 0), this.idx(i, n - 1), this.idx(0, i), this.idx(n - 1, i)])
        if (wall[j] && !this.voidCell[j]) { this.voidCell[j] = 1; vq.push(j); }
    while (vq.length) {
      const i = vq.pop()!;
      const x = i % n, z = Math.floor(i / n);
      for (let k = 0; k < 4; k++) {
        const nx = x + DIRS[k][0], nz = z + DIRS[k][1];
        if (!this.inBounds(nx, nz)) continue;
        const ni = this.idx(nx, nz);
        if (wall[ni] && !this.voidCell[ni]) { this.voidCell[ni] = 1; vq.push(ni); }
      }
    }

    // 7. Surface heights, always whole tiers (multiples of LEVEL_H) so every
    //    surface on the map lines up with the floor's steps and the eye can count
    //    levels. Each rock mass gets one base tier, at least one above the highest
    //    floor touching it, so a rock top never pretends to be floor.
    const comp = new Int32Array(n * n).fill(-1);
    for (let s0 = 0; s0 < n * n; s0++) {
      if (!wall[s0] || this.voidCell[s0] || comp[s0] >= 0) continue;
      const members: number[] = [s0];
      comp[s0] = s0;
      let floorAround = 0;
      for (let q = 0; q < members.length; q++) {
        const i = members[q], x = i % n, z = Math.floor(i / n);
        for (let k = 0; k < 4; k++) {
          const nx = x + DIRS[k][0], nz = z + DIRS[k][1];
          if (!this.inBounds(nx, nz)) continue;
          const ni = this.idx(nx, nz);
          if (!wall[ni]) floorAround = Math.max(floorAround, level[ni]);
          else if (!this.voidCell[ni] && comp[ni] < 0) { comp[ni] = s0; members.push(ni); }
        }
      }
      const placed = members.map((i) => pillarH[i]).find((h) => h > 0);
      const rolled = placed ? Math.round(placed / LEVEL_H) : rng.int(ROCK_MIN_TIER, ROCK_MAX_TIER);
      const lo = Math.min(ROCK_MAX_TIER, Math.max(ROCK_MIN_TIER, floorAround + 1));
      // One flat top per mass: terraced rock tops were just more steps to read.
      const base = Math.min(ROCK_MAX_TIER, Math.max(lo, rolled));
      for (const i of members) this.height[i] = base * LEVEL_H;
    }
    for (let i = 0; i < n * n; i++) {
      if (this.voidCell[i]) this.height[i] = VOID_H;
      else if (!wall[i]) this.height[i] = level[i] * LEVEL_H;
    }
    this.spawn.set((spawn % n) + 0.5, level[spawn] * LEVEL_H, Math.floor(spawn / n) + 0.5);
    this.flowFrom = -1;
  }

  /** True if some size×size block containing cell (x, z) has ok() for every cell. */
  private inOpenSquare(x: number, z: number, ok: (cx: number, cz: number) => boolean, size = 3): boolean {
    for (let sz = z - size + 1; sz <= z; sz++)
      for (let sx = x - size + 1; sx <= x; sx++) {
        let all = true;
        for (let oz = 0; oz < size && all; oz++) for (let ox = 0; ox < size && all; ox++) all = ok(sx + ox, sz + oz);
        if (all) return true;
      }
    return false;
  }

  /**
   * No thin rock: every wall cell must belong to a solid 2×2 of wall, else it becomes floor.
   * Kills 1-wide ridges and diagonal staircases that only touch at corners. Off-map counts as
   * wall so the rim is left alone. Repeats because removing one cell can thin its neighbour.
   */
  private thickenRock(): void {
    const { n, wall } = this;
    const solid = (x: number, z: number) => this.solid(x, z);
    for (let pass = 0; pass < 8; pass++) {
      let changed = false;
      for (let z = 2; z < n - 2; z++)
        for (let x = 2; x < n - 2; x++) {
          const i = this.idx(x, z);
          if (wall[i] && !this.inOpenSquare(x, z, solid, 2)) { wall[i] = 0; changed = true; }
        }
      if (!changed) break;
    }
  }

  /**
   * Carves the cave until every floor cell lies in an open 3×3: for a cell that doesn't,
   * the 3×3 around it that needs the fewest walls removed is cleared (never the 2-cell rim).
   * Turns 1- and 2-wide tunnels into 3-wide corridors without touching open ground.
   */
  private widenPassages(): void {
    const { n, wall } = this;
    const open = (x: number, z: number) => this.inBounds(x, z) && wall[this.idx(x, z)] === 0;
    for (let pass = 0; pass < 6; pass++) {
      let changed = false;
      for (let z = 2; z < n - 2; z++)
        for (let x = 2; x < n - 2; x++) {
          if (wall[this.idx(x, z)] || this.inOpenSquare(x, z, open)) continue;
          let bx = -1, bz = -1, bestWalls = 10;
          for (let sz = Math.max(2, z - 2); sz <= Math.min(n - 5, z); sz++)
            for (let sx = Math.max(2, x - 2); sx <= Math.min(n - 5, x); sx++) {
              let w = 0;
              for (let oz = 0; oz < 3; oz++) for (let ox = 0; ox < 3; ox++) w += wall[this.idx(sx + ox, sz + oz)];
              if (w < bestWalls) { bestWalls = w; bx = sx; bz = sz; }
            }
          if (bx < 0) { wall[this.idx(x, z)] = 1; changed = true; continue; } // jammed against the rim: fill it
          for (let oz = 0; oz < 3; oz++) for (let ox = 0; ox < 3; ox++) wall[this.idx(bx + ox, bz + oz)] = 0;
          changed = true;
        }
      if (!changed) break;
    }
  }

  /** Wall blobs of fewer than `min` cells that don't reach the rim become floor: leftover noise, not cover. */
  private clearSpecks(min: number): void {
    const { n, wall } = this;
    const seen = new Uint8Array(n * n);
    for (let s = 0; s < n * n; s++) {
      if (!wall[s] || seen[s]) continue;
      const blob = [s];
      seen[s] = 1;
      let rim = false;
      for (let q = 0; q < blob.length; q++) {
        const i = blob[q], x = i % n, z = Math.floor(i / n);
        if (x < 2 || z < 2 || x >= n - 2 || z >= n - 2) rim = true;
        for (let k = 0; k < 4; k++) {
          const nx = x + DIRS[k][0], nz = z + DIRS[k][1];
          if (!this.inBounds(nx, nz)) continue;
          const ni = this.idx(nx, nz);
          if (wall[ni] && !seen[ni]) { seen[ni] = 1; blob.push(ni); }
        }
      }
      if (!rim && blob.length < min) for (const i of blob) wall[i] = 0;
    }
  }

  /**
   * Cleans the plateau tiers so height changes are few and broad:
   *  - a cell may differ from a 4-neighbour by one tier at most (no cliff jumps);
   *  - a raised cell must sit in a 3×3 of its own tier or higher, else it drops a tier
   *    (no 1–2-wide ledges or strips);
   *  - raised patches under MIN_PATCH cells sink to the tier around them (no stray steps).
   */
  private smoothTiers(): void {
    const { n, wall, level } = this;
    const MIN_PATCH = 30;
    const floor = (x: number, z: number) => this.inBounds(x, z) && wall[this.idx(x, z)] === 0;
    for (let pass = 0; pass < 8; pass++) {
      let changed = false;
      for (let z = 0; z < n; z++)
        for (let x = 0; x < n; x++) {
          const i = this.idx(x, z), l = level[i];
          if (wall[i] || l === 0) continue;
          let low = l;
          for (let k = 0; k < 4; k++) {
            const nx = x + DIRS[k][0], nz = z + DIRS[k][1];
            if (floor(nx, nz)) low = Math.min(low, level[this.idx(nx, nz)]);
          }
          const thin = !this.inOpenSquare(x, z, (cx, cz) => floor(cx, cz) && level[this.idx(cx, cz)] >= l);
          if (low < l - 1 || thin) { level[i] = Math.max(low, l - 1); changed = true; }
        }
      // Small raised patches merge down into their surroundings.
      const seen = new Uint8Array(n * n);
      for (let s = 0; s < n * n; s++) {
        if (wall[s] || seen[s] || level[s] === 0) continue;
        const patch = [s];
        seen[s] = 1;
        for (let q = 0; q < patch.length; q++) {
          const i = patch[q], x = i % n, z = Math.floor(i / n);
          for (let k = 0; k < 4; k++) {
            const nx = x + DIRS[k][0], nz = z + DIRS[k][1];
            if (!floor(nx, nz)) continue;
            const ni = this.idx(nx, nz);
            if (!seen[ni] && level[ni] === level[s]) { seen[ni] = 1; patch.push(ni); }
          }
        }
        if (patch.length < MIN_PATCH) { for (const i of patch) level[i]--; changed = true; }
      }
      if (!changed) break;
    }
  }

  private keepLargestRegion(): void {
    const { n, wall } = this;
    const region = new Int32Array(n * n).fill(-1);
    let bestId = -1, bestSize = 0, id = 0;
    for (let s = 0; s < n * n; s++) {
      if (wall[s] || region[s] >= 0) continue;
      let size = 0;
      const q = [s];
      region[s] = id;
      while (q.length) {
        const i = q.pop()!;
        size++;
        const x = i % n, z = Math.floor(i / n);
        for (let k = 0; k < 4; k++) {
          const [ox, oz] = DIRS[k];
          const nx = x + ox, nz = z + oz;
          if (this.solid(nx, nz)) continue;
          const ni = this.idx(nx, nz);
          if (region[ni] >= 0) continue;
          region[ni] = id;
          q.push(ni);
        }
      }
      if (size > bestSize) { bestSize = size; bestId = id; }
      id++;
    }
    for (let i = 0; i < n * n; i++) if (!wall[i] && region[i] !== bestId) wall[i] = 1;
  }

  // ─── Meshes ────────────────────────────────────────────────
  /**
   * Colour of a walkable top at tier t. One ramp for floor and rock alike, from
   * dark (low) to bright (high), so the same brightness always means the same
   * level: you can read "two steps up" off the map without seeing the cliffs.
   */
  private tierColor(pal: Palette, t: number, out: THREE.Color): THREE.Color {
    const stops = [pal.floor, pal.high, pal.top];
    const u = Math.min(1, Math.max(0, t / ROCK_MAX_TIER)) * (stops.length - 1);
    const k = Math.min(stops.length - 2, Math.floor(u));
    out.set(stops[k]).lerp(tmpCol.set(stops[k + 1]), u - k);
    // Stretch the ramp past the palette: low ground sinks toward shadow, peaks glow.
    return out.multiplyScalar(0.78 + 0.5 * (t / ROCK_MAX_TIER));
  }

  private buildMeshes(rng: Rng): void {
    const { n, biomes } = this;
    // Columns fade to near-black toward their base (vertex colours × instance colour),
    // so a tall cliff visibly drops away and a short step stays a short bright band.
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const pos = geo.attributes.position;
    const shade = new Float32Array(pos.count * 3);
    for (let v = 0; v < pos.count; v++) shade.fill(pos.getY(v) > 0 ? 1 : 0.18, v * 3, v * 3 + 3);
    geo.setAttribute('color', new THREE.BufferAttribute(shade, 3));
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
    const mesh = new THREE.InstancedMesh(geo, mat, n * n);
    const m = new THREE.Matrix4();
    const col = new THREE.Color();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const v3 = new THREE.Vector3(), s3 = new THREE.Vector3();
    let count = 0;

    // Walkable tops are thin textured caps coloured by tier: one mesh per biome, since each has its own texture.
    const capGeo = new THREE.BoxGeometry(1, 1, 1);
    // Two tiles per biome (plain, glowing): caps[biome * 2 + variant].
    const caps = biomes.flatMap((b) => ([0, 1] as const).map((variant) => {
      const tex = groundTexture(b, variant);
      const capMat = new THREE.MeshLambertMaterial({ color: new THREE.Color(TEX_GAIN, TEX_GAIN, TEX_GAIN), map: tex.map });
      if (tex.glow && b.glow !== undefined) {
        capMat.emissive.set(b.glow);
        capMat.emissiveMap = tex.glow;
        capMat.emissiveIntensity = 1.1;
      }
      return new THREE.InstancedMesh(capGeo, capMat, n * n);
    }));
    const capN = caps.map(() => 0);

    for (let z = 0; z < n; z++)
      for (let x = 0; x < n; x++) {
        const i = this.idx(x, z);
        if (this.voidCell[i]) continue;
        const pal = this.biomeAt(i);
        const top = this.height[i];
        const tier = Math.round(top / LEVEL_H);
        // Sides: rock is the palette's wall colour; floor cliffs a lighter stone, both lifted a little with height.
        col.set(pal.wall).lerp(tmpCol.set(pal.floor), this.wall[i] ? 0.1 : 0.35).multiplyScalar(rng.range(0.9, 1.1) * (0.85 + 0.1 * tier));
        // Columns on the island's rim hang down further: a ragged underside sells "floating".
        let rim = 0;
        for (const [ox, oz] of DIRS) {
          const nx = x + ox, nz = z + oz;
          if (!this.inBounds(nx, nz) || this.voidCell[this.idx(nx, nz)]) rim++;
        }
        const bottom = rim ? -1.5 - rng.range(0.5, 3.5) : -1.5;
        m.makeScale(1, top - bottom, 1);
        m.setPosition(x + 0.5, (top + bottom) / 2, z + 0.5);
        mesh.setMatrixAt(count, m);
        mesh.setColorAt(count, col);
        count++;

        // A quarter turn per cell at random hides the texture's repeat.
        const b = this.region[i];
        const r = b * 2 + (rng.chance(pal.glowShare ?? 0.5) ? 1 : 0);
        m.compose(v3.set(x + 0.5, top - 0.04 + 0.001, z + 0.5), q.setFromAxisAngle(up, rng.int(0, 3) * Math.PI / 2), s3.set(1, 0.08, 1));
        caps[r].setMatrixAt(capN[r], m);
        caps[r].setColorAt(capN[r], this.tierColor(pal, tier, col).multiplyScalar(rng.range(0.96, 1.04)));
        capN[r]++;
      }
    mesh.count = count;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    caps.forEach((c, k) => { c.count = capN[k]; c.receiveShadow = true; this.group.add(c); });
    this.buildEdges();
    biomes.forEach((b, k) => this.buildProps(rng, b, k));
  }

  /** The biome a cell belongs to. */
  biomeAt(i: number): Biome {
    return this.biomes[this.region[i]];
  }

  /**
   * Which biome of a mix a cell belongs to: 0 = first, 1 = second. Must be deterministic
   * for a given world (use `this.noise`, never Math.random) so the map stays the same seed to seed.
   */
  private mixWeight(x: number, z: number): number {
    // Broad patches (scale 12) roughened by a finer layer (scale 4), plus a gentle drift across
    // the map so a mix reads as walking from one biome into the other, not as random spots.
    const broad = this.noise(x, z, 12), fine = this.noise(x + 97, z - 53, 4);
    const drift = ((x + z) / (2 * this.n) - 0.5) * 0.35;
    return broad * 0.75 + fine * 0.25 + drift;
  }

  /** Smooth value noise in 0..1, seeded per world. `scale` = cells per noise cell. */
  noise(x: number, z: number, scale: number): number {
    const fx = x / scale, fz = z / scale;
    const x0 = Math.floor(fx), z0 = Math.floor(fz);
    const tx = fx - x0, tz = fz - z0;
    const sx = tx * tx * (3 - 2 * tx), sz = tz * tz * (3 - 2 * tz);
    const h = (a: number, b: number) => {
      let t = (a * 374761393 + b * 668265263 + this.seed * 2147483647) | 0;
      t = Math.imul(t ^ (t >>> 13), 1274126177);
      return ((t ^ (t >>> 16)) >>> 0) / 4294967296;
    };
    const top = h(x0, z0) + (h(x0 + 1, z0) - h(x0, z0)) * sx;
    const bot = h(x0, z0 + 1) + (h(x0 + 1, z0 + 1) - h(x0, z0 + 1)) * sx;
    return top + (bot - top) * sz;
  }

  // ─── Props ─────────────────────────────────────────────────
  /** An instanced prop batch; `animate` gets each instance's base (x, y, z, scale, phase) and writes its matrix. */
  private batch(geo: THREE.BufferGeometry, mat: THREE.Material, max: number, shadow = false) {
    const mesh = new THREE.InstancedMesh(geo, mat, max);
    mesh.count = 0;
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    const base: number[] = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    return {
      mesh,
      add: (x: number, y: number, z: number, sx: number, sy: number, sz: number, rotY = 0, tilt = 0, color?: THREE.Color) => {
        if (mesh.count >= max) return;
        m.compose(p.set(x, y, z), q.setFromEuler(e.set(tilt, rotY, tilt * 0.5)), s.set(sx, sy, sz));
        mesh.setMatrixAt(mesh.count, m);
        if (color) mesh.setColorAt(mesh.count, color);
        base.push(x, y, z, sy, Math.random() * 6.283);
        mesh.count++;
      },
      animate: (fn: (t: number, b: number[], k: number, out: THREE.Matrix4) => void) => {
        this.animated.push((t) => {
          for (let k = 0; k < mesh.count; k++) { fn(t, base, k * 5, m); mesh.setMatrixAt(k, m); }
          mesh.instanceMatrix.needsUpdate = true;
        });
      },
    };
  }

  /** Scatters biome `b`'s props over the cells of region `r`. */
  private buildProps(rng: Rng, b: Biome, r: number): void {
    const { n } = this;
    const col = new THREE.Color();
    const floor = this.cells.filter((c) => this.region[c] === r);
    if (!floor.length) return;
    const lambert = (color: number) => new THREE.MeshLambertMaterial({ color });
    const glowMat = (color: number) => new THREE.MeshBasicMaterial({ color });
    const cx = (c: number) => (c % n) + rng.range(0.15, 0.85);
    const cz = (c: number) => Math.floor(c / n) + rng.range(0.15, 0.85);
    const nearWall = (c: number) => DIRS.slice(0, 4).some(([ox, oz]) => this.solid((c % n) + ox, Math.floor(c / n) + oz));
    const edge = floor.filter(nearWall);
    const per = (k: number) => Math.round(floor.length * k);
    // Rock faces next to open floor: (wall cell, direction toward the floor).
    const faces: [number, number, number][] = [];
    for (let k = 0; k < 600 && faces.length < 120; k++) {
      const x = rng.int(1, n - 2), z = rng.int(1, n - 2), i = this.idx(x, z);
      if (!this.wall[i] || this.voidCell[i] || this.region[i] !== r) continue;
      const open = DIRS.slice(0, 4).find(([ox, oz]) => !this.solid(x + ox, z + oz));
      if (open) faces.push([i, open[0], open[1]]);
    }
    // Rock tops: wall cells that are not sky.
    const tops: number[] = [];
    for (let i = 0; i < n * n; i++) if (this.wall[i] && !this.voidCell[i] && this.region[i] === r && this.height[i] > 0) tops.push(i);

    for (const kind of b.props) {
      switch (kind) {
        case 'rubble': {
          const p = this.batch(new THREE.BoxGeometry(1, 1, 1), lambert(0xffffff), per(0.08));
          for (let k = 0; k < per(0.08); k++) {
            const c = rng.pick(floor), s = rng.range(0.08, 0.22);
            p.add(cx(c), this.height[c] + s / 2, cz(c), s, s * rng.range(0.5, 1), s, rng.range(0, Math.PI), 0, col.set(b.wall).multiplyScalar(rng.range(1.1, 1.6)));
          }
          break;
        }
        case 'crystal':
        case 'icicle': {
          const ice = kind === 'icicle';
          const p = this.batch(new THREE.OctahedronGeometry(0.22), ice ? new THREE.MeshLambertMaterial({ color: 0xd8f4ff, emissive: 0x4a8ab0 }) : glowMat(b.accent), 50);
          for (const [i, ox, oz] of faces.slice(0, ice ? 50 : 40)) {
            const x = i % n, z = Math.floor(i / n);
            p.add(x + 0.5 + ox * 0.5, rng.range(0.2, Math.min(1.4, this.height[i] - 0.3)), z + 0.5 + oz * 0.5, 1, rng.range(1.2, ice ? 3 : 2.2), 1, 0, rng.range(-0.5, 0.5));
          }
          if (ice) // A few ice spikes break out of the floor, too.
            for (let k = 0; k < per(0.01); k++) { const c = rng.pick(edge.length ? edge : floor); p.add(cx(c), this.height[c] + 0.2, cz(c), 0.8, rng.range(1.5, 2.6), 0.8, 0, rng.range(-0.3, 0.3)); }
          break;
        }
        case 'tuft': {
          // Three blades per tuft, leaning out.
          const flora = b.flora ?? [0x4a8a34];
          const p = this.batch(new THREE.ConeGeometry(0.045, 0.32, 3).translate(0, 0.16, 0), lambert(0xffffff), per(0.4) * 3);
          for (let k = 0; k < per(0.4); k++) {
            const c = rng.pick(floor), x = cx(c), z = cz(c), h = rng.range(0.6, 1.2);
            col.set(rng.pick(flora));
            for (let j = 0; j < 3; j++) p.add(x + rng.range(-0.06, 0.06), this.height[c], z + rng.range(-0.06, 0.06), 1, h, 1, j * 2.1, rng.range(0.15, 0.45), col);
          }
          break;
        }
        case 'flower': {
          const petals = [0xffe066, 0xff7aa8, 0xffffff, 0xa8c8ff, 0xff9a4a];
          const p = this.batch(new THREE.BoxGeometry(0.08, 0.08, 0.08), glowMat(0xffffff), per(0.06));
          for (let k = 0; k < per(0.06); k++) { const c = rng.pick(floor); p.add(cx(c), this.height[c] + 0.2, cz(c), 1, 1, 1, rng.range(0, 1), 0, col.set(rng.pick(petals))); }
          break;
        }
        case 'snow': {
          const p = this.batch(new THREE.IcosahedronGeometry(0.3, 0), lambert(0xf4faff), per(0.05));
          for (let k = 0; k < per(0.05); k++) { const c = rng.pick(edge.length ? edge : floor), s = rng.range(0.6, 1.3); p.add(cx(c), this.height[c] + 0.02, cz(c), s, s * 0.32, s * rng.range(0.8, 1.4), rng.range(0, 3)); }
          break;
        }
        case 'ember': {
          const p = this.batch(new THREE.BoxGeometry(0.07, 0.07, 0.07), glowMat(0xffa040), per(0.05));
          for (let k = 0; k < per(0.05); k++) { const c = rng.pick(floor); p.add(cx(c), this.height[c] + rng.range(0.2, 1.4), cz(c), 1, 1, 1); }
          // Embers drift up and wrap back to the ground.
          const tmp = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), qi = new THREE.Quaternion();
          p.animate((t, bs, o, out) => {
            const rise = ((t * 0.35 + bs[o + 4]) % 1.6);
            out.compose(tmp.set(bs[o] + Math.sin(t * 2 + bs[o + 4]) * 0.08, bs[o + 1] - 0.2 + rise, bs[o + 2]), qi, one.setScalar(1 - rise / 1.8));
          });
          break;
        }
        case 'flame': {
          // Flames lick from the rim of rock tops above the floor.
          const p = this.batch(new THREE.ConeGeometry(0.13, 0.45, 5).translate(0, 0.22, 0), glowMat(0xff8a2a), 30);
          const inner = this.batch(new THREE.ConeGeometry(0.07, 0.28, 5).translate(0, 0.14, 0), glowMat(0xffe27a), 30);
          for (const [i, ox, oz] of faces.slice(0, 30)) {
            const x = i % n + 0.5 + ox * 0.35, z = Math.floor(i / n) + 0.5 + oz * 0.35, y = this.height[i];
            p.add(x, y, z, 1, 1, 1); inner.add(x, y, z, 1, 1, 1);
          }
          const tmp = new THREE.Vector3(), sc = new THREE.Vector3(), qi = new THREE.Quaternion();
          const flicker = (t: number, bs: number[], o: number, out: THREE.Matrix4) => {
            const f = 0.75 + 0.3 * Math.sin(t * 13 + bs[o + 4]) + 0.15 * Math.sin(t * 29 + bs[o + 4] * 3);
            out.compose(tmp.set(bs[o], bs[o + 1], bs[o + 2]), qi, sc.set(1, f, 1));
          };
          p.animate(flicker); inner.animate(flicker);
          break;
        }
        case 'lamp': {
          const posts = this.batch(new THREE.BoxGeometry(0.07, 1.3, 0.07).translate(0, 0.65, 0), lambert(0x2a2420), 40, true);
          const heads = this.batch(new THREE.BoxGeometry(0.2, 0.22, 0.2), glowMat(b.accent), 40);
          for (let k = 0; k < per(0.012) && edge.length; k++) {
            const c = rng.pick(edge), x = cx(c), z = cz(c), y = this.height[c];
            posts.add(x, y, z, 1, 1, 1); heads.add(x, y + 1.38, z, 1, 1, 1);
          }
          break;
        }
        case 'crate': {
          const p = this.batch(new THREE.BoxGeometry(1, 1, 1), lambert(0xffffff), per(0.03), true);
          const wood = b.id === 'neon' ? [0x3a4256, 0x2a3040, 0x55607a] : [0x7a5a3a, 0x6a4a2e, 0x8a6a44];
          for (let k = 0; k < per(0.03) && edge.length; k++) {
            const c = rng.pick(edge), s = rng.range(0.3, 0.48);
            p.add(cx(c), this.height[c] + s / 2, cz(c), s, s, s, rng.range(0, 1.5), 0, col.set(rng.pick(wood)));
          }
          break;
        }
        case 'tree': {
          const flora = b.flora ?? [0x3a7a3a];
          const trunk = this.batch(new THREE.CylinderGeometry(0.06, 0.1, 0.9, 5).translate(0, 0.45, 0), lambert(0x5a4030), 80, true);
          const crown = this.batch(new THREE.ConeGeometry(0.42, 1.1, 6).translate(0, 0.55, 0), lambert(0xffffff), 160, true);
          for (let k = 0; k < Math.min(80, Math.round(tops.length * 0.12)); k++) {
            const i = rng.pick(tops), x = (i % n) + 0.5 + rng.range(-0.2, 0.2), z = Math.floor(i / n) + 0.5 + rng.range(-0.2, 0.2), y = this.height[i], s = rng.range(0.8, 1.25);
            trunk.add(x, y, z, s, s, s);
            col.set(rng.pick(flora));
            crown.add(x, y + 0.6 * s, z, s, s, s, rng.range(0, 1), 0, col);
            crown.add(x, y + 1.05 * s, z, s * 0.7, s * 0.8, s * 0.7, rng.range(0, 1), 0, col.multiplyScalar(1.15));
          }
          break;
        }
        case 'mushroom': {
          const stems = this.batch(new THREE.CylinderGeometry(0.03, 0.04, 0.22, 5).translate(0, 0.11, 0), lambert(0xe8e0d0), per(0.04));
          const capsM = this.batch(new THREE.SphereGeometry(0.11, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2), glowMat(b.glow ?? b.accent), per(0.04));
          for (let k = 0; k < per(0.04); k++) {
            const c = rng.pick(edge.length ? edge : floor), x = cx(c), z = cz(c), y = this.height[c], s = rng.range(0.7, 1.5);
            stems.add(x, y, z, s, s, s); capsM.add(x, y + 0.2 * s, z, s, s * 0.8, s);
          }
          break;
        }
        case 'neon': {
          // Glowing strips on rock faces, in two colours.
          const p = this.batch(new THREE.BoxGeometry(1, 1, 1), glowMat(0xffffff), 120);
          for (const [i, ox, oz] of faces) {
            const x = i % n + 0.5 + ox * 0.51, z = Math.floor(i / n) + 0.5 + oz * 0.51;
            const y = rng.range(0.3, Math.max(0.4, Math.min(1.6, this.height[i] - 0.2)));
            col.set(rng.chance(0.5) ? b.accent : (b.glow ?? b.accent));
            if (rng.chance(0.5)) p.add(x, y, z, oz ? 0.8 : 0.03, 0.06, ox ? 0.8 : 0.03, 0, 0, col);
            else p.add(x, y, z, oz ? 0.06 : 0.03, 0.7, ox ? 0.06 : 0.03, 0, 0, col);
          }
          break;
        }
        case 'shard': {
          const p = this.batch(new THREE.OctahedronGeometry(0.2), new THREE.MeshLambertMaterial({ color: 0x2a1a3a, emissive: b.accent, emissiveIntensity: 0.35 }), per(0.035), true);
          for (let k = 0; k < per(0.035); k++) {
            const c = rng.pick(floor);
            p.add(cx(c), this.height[c] + 0.15, cz(c), rng.range(0.6, 1), rng.range(1.5, 3.2), rng.range(0.6, 1), rng.range(0, 3), rng.range(-0.4, 0.4));
          }
          break;
        }
        case 'mote': {
          const p = this.batch(new THREE.BoxGeometry(0.06, 0.06, 0.06), glowMat(b.glow ?? b.accent), 40);
          for (let k = 0; k < 40; k++) { const c = rng.pick(floor); p.add(cx(c), this.height[c] + rng.range(0.5, 2), cz(c), 1, 1, 1); }
          const tmp = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), qi = new THREE.Quaternion();
          p.animate((t, bs, o, out) => {
            const ph = bs[o + 4];
            out.compose(tmp.set(bs[o] + Math.sin(t * 0.4 + ph) * 0.5, bs[o + 1] + Math.sin(t * 0.9 + ph * 2) * 0.25, bs[o + 2] + Math.cos(t * 0.35 + ph) * 0.5), qi, one.setScalar(0.7 + 0.4 * Math.sin(t * 3 + ph)));
          });
          break;
        }
      }
    }
  }

  /** Animates flames, embers and motes. `t` is seconds since the world was built. */
  update(dt: number): void {
    this.time += dt;
    for (const f of this.animated) f(this.time);
  }

  /**
   * Edge cues on every tier change: a bright lip along the top of each drop,
   * and a soft dark band on the lower ground at the foot of each rise. Together
   * they draw a contour line around every level, which an orthographic camera
   * otherwise flattens away.
   */
  private buildEdges(): void {
    const { n } = this;
    const max = n * n * 4;
    const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const lips = new THREE.InstancedMesh(plane, new THREE.MeshBasicMaterial({ color: 0xffffff }), max);
    const aoMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false });
    const ao = new THREE.InstancedMesh(plane, aoMat, max);
    const m = new THREE.Matrix4();
    const col = new THREE.Color();
    let ln = 0, an = 0;
    const LIP = 0.07, AO = 0.32;
    for (let z = 0; z < n; z++)
      for (let x = 0; x < n; x++) {
        const i = this.idx(x, z);
        if (this.voidCell[i]) continue;
        const top = this.height[i];
        const tier = Math.round(top / LEVEL_H);
        for (let k = 0; k < 4; k++) {
          const [ox, oz] = DIRS[k];
          const nx = x + ox, nz = z + oz;
          const nTop = this.inBounds(nx, nz) ? this.height[this.idx(nx, nz)] : VOID_H;
          const along = ox === 0; // edge runs along x when the neighbour is in z
          const w = along ? 1 : 0, d = along ? 0 : 1;
          if (nTop < top - 0.1) {
            const t = LIP;
            m.makeScale(w + d * t, 1, d + w * t);
            m.setPosition(x + 0.5 + ox * (0.5 - t / 2), top + 0.004, z + 0.5 + oz * (0.5 - t / 2));
            lips.setMatrixAt(ln, m);
            lips.setColorAt(ln, this.tierColor(this.biomeAt(i), tier, col).lerp(tmpCol.set(0xffffff), 0.35).multiplyScalar(1.15));
            ln++;
          } else if (nTop > top + 0.1) {
            const t = AO;
            m.makeScale(w + d * t, 1, d + w * t);
            m.setPosition(x + 0.5 + ox * (0.5 - t / 2), top + 0.003, z + 0.5 + oz * (0.5 - t / 2));
            ao.setMatrixAt(an++, m);
          }
        }
      }
    lips.count = ln;
    ao.count = an;
    ao.renderOrder = 1;
    this.group.add(lips, ao);
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }
}
