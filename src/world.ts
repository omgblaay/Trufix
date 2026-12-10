import * as THREE from 'three';
import { Rng } from './rng';
import { LEVEL_H, type Palette } from './config';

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

  private readonly flow: Int32Array;
  private readonly queue: Int32Array;
  private flowFrom = -1;

  constructor(n: number, seed: number, palette: Palette) {
    this.n = n;
    this.wall = new Uint8Array(n * n);
    this.level = new Int8Array(n * n);
    this.voidCell = new Uint8Array(n * n);
    this.height = new Float32Array(n * n);
    this.flow = new Int32Array(n * n).fill(-1);
    this.queue = new Int32Array(n * n);
    const rng = new Rng(seed);
    for (let attempt = 0; attempt < 8; attempt++) {
      this.generate(rng);
      if (this.cells.length > n * n * 0.3) break;
    }
    this.buildMeshes(rng, palette);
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

  /** Can a circle of radius r stand at (x, z) having come from tier `from`? */
  canOccupy(x: number, z: number, r: number, from: number, maxStep: number): boolean {
    const rr = r * 0.85;
    const steps = r > 0.5 ? 4 : 2;
    for (let i = 0; i <= steps; i++) {
      for (let j = 0; j <= steps; j++) {
        const l = this.levelAt(x - rr + (2 * rr * i) / steps, z - rr + (2 * rr * j) / steps);
        if (l === SOLID || l - from > maxStep) return false;
      }
    }
    return true;
  }

  /** Move with axis-separated collision so entities slide along walls. */
  move(pos: THREE.Vector3, dx: number, dz: number, r: number, maxStep = 1): void {
    const from = this.levelAt(pos.x, pos.z);
    if (from === SOLID) {
      pos.x += dx;
      pos.z += dz;
      return;
    }
    if (dx !== 0 && this.canOccupy(pos.x + dx, pos.z, r, from, maxStep)) pos.x += dx;
    if (dz !== 0 && this.canOccupy(pos.x, pos.z + dz, r, from, maxStep)) pos.z += dz;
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
  /**
   * BFS outward from the player's cell. flow[c] = steps from c to the player,
   * respecting walls, corner-cutting and the one-tier step limit. Every enemy
   * then just walks "downhill", so 40 enemies cost one BFS instead of 40 A*s.
   */
  updateFlow(x: number, z: number): void {
    const cx = Math.floor(x), cz = Math.floor(z);
    if (this.solid(cx, cz)) return;
    const start = this.idx(cx, cz);
    if (start === this.flowFrom) return;
    this.flowFrom = start;
    const { flow, queue, level, n } = this;
    flow.fill(-1);
    let head = 0, tail = 0;
    queue[tail++] = start;
    flow[start] = 0;
    while (head < tail) {
      const c = queue[head++];
      const ccx = c % n, ccz = (c / n) | 0;
      for (const [ox, oz] of DIRS) {
        const nx = ccx + ox, nz = ccz + oz;
        if (this.solid(nx, nz)) continue;
        const ni = nz * n + nx;
        if (flow[ni] >= 0) continue;
        if (ox !== 0 && oz !== 0 && (this.solid(ccx + ox, ccz) || this.solid(ccx, ccz + oz))) continue;
        // An enemy standing on ni walks to c: it may climb at most one tier.
        if (level[c] - level[ni] > 1) continue;
        flow[ni] = flow[c] + 1;
        queue[tail++] = ni;
      }
    }
  }

  flowAt(c: number): number {
    return this.flow[c];
  }

  /** Writes a unit direction toward the player into `out`. False if unreachable or already there. */
  flowDir(x: number, z: number, out: THREE.Vector3): boolean {
    const cx = Math.floor(x), cz = Math.floor(z);
    if (this.solid(cx, cz)) return false;
    const c = this.idx(cx, cz);
    const d = this.flow[c];
    if (d <= 0) return false;
    let best = d, bx = -1, bz = -1;
    for (const [ox, oz] of DIRS) {
      const nx = cx + ox, nz = cz + oz;
      if (this.solid(nx, nz)) continue;
      const ni = this.idx(nx, nz);
      const nd = this.flow[ni];
      if (nd < 0 || nd >= best) continue;
      if (ox !== 0 && oz !== 0 && (this.solid(cx + ox, cz) || this.solid(cx, cz + oz))) continue;
      if (this.level[ni] - this.level[c] > 1) continue;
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

    // 2. Plateaus: tier-1 rectangles, some with tier-2/tier-3 cores inset by 2 cells.
    //    The inset guarantees every higher tier is ringed by the tier below → always climbable.
    const plateaus = Math.round(rng.int(8, 13) * (n * n) / (44 * 44));
    for (let k = 0; k < plateaus; k++) {
      const rw = rng.int(6, 16), rh = rng.int(6, 16);
      const x0 = rng.int(2, n - 2 - rw), z0 = rng.int(2, n - 2 - rh);
      const tall = rw >= 8 && rh >= 8 && rng.chance(0.8);
      const tower = tall && rw >= 11 && rh >= 11 && rng.chance(0.45);
      for (let z = z0; z < z0 + rh; z++)
        for (let x = x0; x < x0 + rw; x++) {
          const i = this.idx(x, z);
          if (wall[i]) continue;
          const inner = tall && x >= x0 + 2 && x < x0 + rw - 2 && z >= z0 + 2 && z < z0 + rh - 2;
          const core = tower && x >= x0 + 4 && x < x0 + rw - 4 && z >= z0 + 4 && z < z0 + rh - 4;
          level[i] = Math.max(level[i], core ? 3 : inner ? 2 : 1);
        }
    }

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
    const pillars = Math.round(rng.int(10, 16) * (n * n) / (44 * 44));
    for (let p = 0; p < pillars; p++) {
      const x = rng.int(3, n - 7), z = rng.int(3, n - 7);
      if (Math.hypot(x - (spawn % n), z - Math.floor(spawn / n)) < 6) continue;
      const h = LEVEL_H * rng.int(ROCK_MIN_TIER, ROCK_MAX_TIER);
      const w = rng.int(2, rng.chance(0.35) ? 5 : 3);
      const d = rng.int(2, rng.chance(0.35) ? 5 : 3);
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
    //    floor touching it, so a rock top never pretends to be floor. Big masses
    //    split into TERRACE × TERRACE zones that differ by at most one tier.
    const TERRACE = 5;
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
      const base = Math.min(ROCK_MAX_TIER, Math.max(lo, rolled));
      const big = members.length > TERRACE * TERRACE;
      const zoneT = new Map<number, number>();
      for (const i of members) {
        let t = base;
        if (big) {
          const zk = Math.floor((i % n) / TERRACE) * 1000 + Math.floor(Math.floor(i / n) / TERRACE);
          if (!zoneT.has(zk)) zoneT.set(zk, Math.min(ROCK_MAX_TIER, Math.max(lo, base + rng.int(-1, 1))));
          t = zoneT.get(zk)!;
        }
        this.height[i] = t * LEVEL_H;
      }
    }
    for (let i = 0; i < n * n; i++) {
      if (this.voidCell[i]) this.height[i] = VOID_H;
      else if (!wall[i]) this.height[i] = level[i] * LEVEL_H;
    }
    this.spawn.set((spawn % n) + 0.5, level[spawn] * LEVEL_H, Math.floor(spawn / n) + 0.5);
    this.flowFrom = -1;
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

  private buildMeshes(rng: Rng, pal: Palette): void {
    const { n } = this;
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
    const sideCol = new THREE.Color(pal.wall);
    let count = 0;

    // Walkable tops (floor and rock alike) are thin caps coloured by tier.
    const capGeo = new THREE.BoxGeometry(1, 1, 1);
    const caps = new THREE.InstancedMesh(capGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), n * n);
    let capN = 0;

    for (let z = 0; z < n; z++)
      for (let x = 0; x < n; x++) {
        const i = this.idx(x, z);
        if (this.voidCell[i]) continue;
        const top = this.height[i];
        const tier = Math.round(top / LEVEL_H);
        // Sides: rock is the palette's wall colour; floor cliffs a lighter stone, both lifted a little with height.
        col.copy(sideCol).lerp(tmpCol.set(pal.floor), this.wall[i] ? 0.1 : 0.35).multiplyScalar(rng.range(0.9, 1.1) * (0.85 + 0.1 * tier));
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

        m.makeScale(1, 0.08, 1);
        m.setPosition(x + 0.5, top - 0.04 + 0.001, z + 0.5);
        caps.setMatrixAt(capN, m);
        caps.setColorAt(capN, this.tierColor(pal, tier, col).multiplyScalar(rng.range(0.96, 1.04) * ((x + z) & 1 ? 0.96 : 1)));
        capN++;
      }
    mesh.count = count;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    caps.count = capN;
    caps.receiveShadow = true;
    this.group.add(mesh, caps);
    this.buildEdges(pal);
    // Rubble: tiny non-colliding stones for texture.
    const rubbleGeo = new THREE.BoxGeometry(1, 1, 1);
    const rubble = new THREE.InstancedMesh(rubbleGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), 160);
    let rc = 0;
    for (let k = 0; k < 160 && this.cells.length; k++) {
      const c = rng.pick(this.cells);
      const s = rng.range(0.08, 0.22);
      const x = (c % n) + rng.range(0.15, 0.85), z = Math.floor(c / n) + rng.range(0.15, 0.85);
      m.compose(
        new THREE.Vector3(x, this.level[c] * LEVEL_H + s / 2, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rng.range(0, Math.PI), 0)),
        new THREE.Vector3(s, s * rng.range(0.5, 1), s),
      );
      rubble.setMatrixAt(rc, m);
      rubble.setColorAt(rc, col.set(pal.wall).multiplyScalar(rng.range(1.1, 1.6)));
      rc++;
    }
    rubble.count = rc;
    rubble.receiveShadow = true;
    this.group.add(rubble);

    // Glowing crystals growing out of walls next to the floor.
    const crystalGeo = new THREE.OctahedronGeometry(0.22);
    const crystal = new THREE.InstancedMesh(crystalGeo, new THREE.MeshBasicMaterial({ color: pal.accent }), 40);
    let cc = 0;
    for (let k = 0; k < 400 && cc < 40; k++) {
      const x = rng.int(1, n - 2), z = rng.int(1, n - 2);
      if (!this.solid(x, z) || this.voidCell[this.idx(x, z)]) continue;
      const open = DIRS.slice(0, 4).find(([ox, oz]) => !this.solid(x + ox, z + oz));
      if (!open) continue;
      m.compose(
        new THREE.Vector3(x + 0.5 + open[0] * 0.5, rng.range(0.2, Math.min(1.4, this.height[this.idx(x, z)] - 0.3)), z + 0.5 + open[1] * 0.5),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rng.range(-0.5, 0.5), 0, rng.range(-0.5, 0.5))),
        new THREE.Vector3(1, rng.range(1.2, 2.2), 1),
      );
      crystal.setMatrixAt(cc++, m);
    }
    crystal.count = cc;
    this.group.add(crystal);
  }

  /**
   * Edge cues on every tier change: a bright lip along the top of each drop,
   * and a soft dark band on the lower ground at the foot of each rise. Together
   * they draw a contour line around every level, which an orthographic camera
   * otherwise flattens away.
   */
  private buildEdges(pal: Palette): void {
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
            lips.setColorAt(ln, this.tierColor(pal, tier, col).lerp(tmpCol.set(0xffffff), 0.35).multiplyScalar(1.15));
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
