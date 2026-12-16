import * as THREE from 'three';

/** Glow sprite size relative to a particle cube (in the cube's local units, so it scales with it). */
const PARTICLE_HALO = 0.6;

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  max: number;
  size: number;
}
interface Temp {
  obj: THREE.Object3D;
  life: number;
  max: number;
  update?: (k: number, obj: THREE.Object3D) => void;
  dispose: () => void;
}
/** Additive, gravity-free soft sprite that fades out: trails and glows. */
interface Glow {
  spr: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  vel: THREE.Vector3;
  life: number;
  max: number;
  size: number;
  opacity: number;
}
/** Soft, normally-blended puff that grows, turns and fades: smoke, mist, dust. */
interface Smoke {
  spr: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  vel: THREE.Vector3;
  life: number;
  max: number;
  size: number;
  grow: number;
  spin: number;
  opacity: number;
}
/** Seconds a damage number lives; must match the `.dmg` animation duration in style.css. */
const NUM_LIFE = 0.9;

interface Num {
  el: HTMLDivElement;
  pos: THREE.Vector3;
  life: number;
}

/** Throwaway visuals: particles, swings, telegraphs, damage numbers. */
export class Fx {
  private particles: Particle[] = [];
  private pool: THREE.Mesh[] = [];
  private temps: Temp[] = [];
  private nums: Num[] = [];
  private readonly geo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
  private readonly unitBox = new THREE.BoxGeometry(1, 1, 1);
  private readonly mats = new Map<number, THREE.MeshBasicMaterial>();
  private readonly v = new THREE.Vector3();
  private glows: Glow[] = [];
  private glowPool: Glow[] = [];
  private readonly glowTex = glowTexture();
  private smokes: Smoke[] = [];
  private smokePool: Smoke[] = [];
  private readonly smokeTex = smokeTexture();
  private readonly pulseTex = pulseTexture();
  /** Shockwave ring: soft inner haze rising to a bright band, feathered outside. */
  private readonly ringTex = bandTexture([[0, 0], [0.4, 0.04], [0.65, 0.18], [0.84, 0.6], [0.93, 1], [0.97, 0.55], [1, 0]]);
  /** Telegraph rim: a thin hard-ish edge with a glow bleeding inward. */
  private readonly rimTex = bandTexture([[0, 0], [0.7, 0], [0.86, 0.12], [0.94, 0.38], [0.965, 1], [0.99, 0.85], [1, 0]]);
  /** Telegraph fill: faint core, denser toward its (growing) edge; 0 at the rim so a square mesh shows a circle. */
  private readonly fillTex = bandTexture([[0, 0.1], [0.6, 0.28], [0.9, 0.7], [0.97, 0.9], [1, 0]]);
  /** Across a telegraph lane: a thin bright edge, glow bleeding inward, faint middle. */
  private readonly laneTex = laneTexture([[0, 0], [0.025, 1], [0.08, 0.4], [0.25, 0.14], [0.5, 0.08]]);
  /** Across a lane's racing fill: soft both sides, densest down the middle. */
  private readonly laneFillTex = laneTexture([[0, 0], [0.2, 0.45], [0.5, 1]]);
  /** Along a lane's racing fill (alphaMap, grey = alpha): ramps up to a bright front at v = 0.5, nothing past it. */
  private readonly sweepTex = sweepTexture();
  /** Terrain top under (x, z), set by Game; telegraphs drape over it. -Infinity = void. */
  ground: ((x: number, z: number) => number) | null = null;
  private readonly haloMats = new Map<number, THREE.SpriteMaterial>();

  constructor(private scene: THREE.Scene, private numLayer: HTMLElement) {}

  private haloMat(color: number, opacity: number): THREE.SpriteMaterial {
    const key = color * 1000 + Math.round(opacity * 100);
    let m = this.haloMats.get(key);
    if (!m) {
      m = new THREE.SpriteMaterial({ map: this.glowTex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
      this.haloMats.set(key, m);
    }
    return m;
  }

  /** A soft glow sprite to attach to a moving object (shared material per colour). */
  halo(color: number, size: number, opacity = 0.85): THREE.Sprite {
    const s = new THREE.Sprite(this.haloMat(color, opacity));
    s.scale.setScalar(size);
    return s;
  }

  /** Pooled particle cube with a child glow sprite; both shrink together via the cube's scale. */
  private particleMesh(color: number): THREE.Mesh {
    let mesh = this.pool.pop();
    if (!mesh) {
      mesh = new THREE.Mesh(this.geo);
      const h = new THREE.Sprite();
      h.scale.setScalar(PARTICLE_HALO);
      mesh.add(h);
    }
    mesh.material = this.mat(color);
    (mesh.children[0] as THREE.Sprite).material = this.haloMat(color, 0.55);
    return mesh;
  }

  /** One fading glow puff, slowly drifting. Used for projectile trails and embers. */
  glow(pos: THREE.Vector3, color: number, size = 0.5, life = 0.4, opacity = 0.6, drift = 0.3): void {
    const g = this.spawnGlow(pos, color, size, life, opacity);
    g?.vel.set((Math.random() - 0.5) * drift, Math.random() * drift * 0.6, (Math.random() - 0.5) * drift);
  }

  /** A glow puff with an exact velocity: snow, rising motes, sparks that must go one way. */
  mote(pos: THREE.Vector3, vx: number, vy: number, vz: number, color: number, size = 0.3, life = 0.8, opacity = 0.8): void {
    this.spawnGlow(pos, color, size, life, opacity)?.vel.set(vx, vy, vz);
  }

  private spawnGlow(pos: THREE.Vector3, color: number, size: number, life: number, opacity: number): Glow | null {
    if (this.glows.length >= 900) return null;
    let g = this.glowPool.pop();
    if (!g) {
      const mat = new THREE.SpriteMaterial({ map: this.glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      g = { spr: new THREE.Sprite(mat), mat, vel: new THREE.Vector3(), life: 0, max: 0, size: 0, opacity: 0 };
    }
    g.mat.color.setHex(color);
    g.mat.opacity = opacity;
    g.spr.position.copy(pos);
    g.spr.scale.setScalar(size);
    g.life = g.max = life * (0.75 + Math.random() * 0.5);
    g.size = size;
    g.opacity = opacity;
    this.scene.add(g.spr);
    this.glows.push(g);
    return g;
  }

  /**
   * One puff of smoke: a soft, lumpy, normally-blended sprite that swells by `grow`×
   * over its life, slowly turns and fades in then out. Dark colours read as soot,
   * pale ones as mist.
   */
  smoke(pos: THREE.Vector3, vx: number, vy: number, vz: number, color: number, size = 0.8, life = 1.2, opacity = 0.35, grow = 2): void {
    if (this.smokes.length >= 420) return;
    let s = this.smokePool.pop();
    if (!s) {
      const mat = new THREE.SpriteMaterial({ map: this.smokeTex, transparent: true, depthWrite: false });
      s = { spr: new THREE.Sprite(mat), mat, vel: new THREE.Vector3(), life: 0, max: 0, size: 0, grow: 0, spin: 0, opacity: 0 };
    }
    s.mat.color.setHex(color);
    s.mat.opacity = 0;
    s.mat.rotation = Math.random() * Math.PI * 2;
    s.spr.position.copy(pos);
    s.spr.scale.setScalar(size);
    s.vel.set(vx, vy, vz);
    s.life = s.max = life * (0.8 + Math.random() * 0.4);
    s.size = size;
    s.grow = grow;
    s.spin = (Math.random() - 0.5) * 1.2;
    s.opacity = opacity;
    this.scene.add(s.spr);
    this.smokes.push(s);
  }

  private mat(color: number): THREE.MeshBasicMaterial {
    let m = this.mats.get(color);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color });
      this.mats.set(color, m);
    }
    return m;
  }

  burst(pos: THREE.Vector3, color: number, count = 10, speed = 4, life = 0.5, size = 1): void {
    for (let i = 0; i < count && this.particles.length < 500; i++) {
      const mesh = this.particleMesh(color);
      mesh.position.copy(pos);
      const s = size * (0.6 + Math.random() * 0.8);
      mesh.scale.setScalar(s);
      this.scene.add(mesh);
      const a = Math.random() * Math.PI * 2;
      const h = Math.random() * speed;
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(a) * h, (0.3 + Math.random()) * speed * 0.8, Math.sin(a) * h),
        life: life * (0.6 + Math.random() * 0.6),
        max: life,
        size: s,
      });
    }
  }

  /** Directional spray, e.g. sparks flying off a hit in the direction of the blow. */
  sparks(pos: THREE.Vector3, dx: number, dz: number, color: number, count = 6, speed = 6, life = 0.3, size = 0.8): void {
    for (let i = 0; i < count && this.particles.length < 500; i++) {
      const mesh = this.particleMesh(color);
      mesh.position.copy(pos);
      const s = size * (0.5 + Math.random() * 0.8);
      mesh.scale.setScalar(s);
      this.scene.add(mesh);
      const f = speed * (0.4 + Math.random() * 0.8);
      const j = speed * 0.45;
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(dx * f + (Math.random() - 0.5) * j, (0.2 + Math.random()) * speed * 0.5, dz * f + (Math.random() - 0.5) * j),
        life: life * (0.6 + Math.random() * 0.6),
        max: life,
        size: s,
      });
    }
  }

  private temp(obj: THREE.Object3D, life: number, dispose: () => void, update?: Temp['update']): void {
    this.scene.add(obj);
    this.temps.push({ obj, life, max: life, update, dispose });
  }

  private fadeMat(color: number, opacity = 0.8): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false });
  }

  line(a: THREE.Vector3, b: THREE.Vector3, color: number, width = 0.08, life = 0.15): void {
    const mat = this.fadeMat(color, 1);
    const mesh = new THREE.Mesh(this.unitBox, mat);
    const len = a.distanceTo(b);
    mesh.scale.set(width, width, len);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.lookAt(b);
    this.temp(mesh, life, () => mat.dispose(), (k) => { mat.opacity = 1 - k; });
  }

  /** Flat ground disc mapped with a radial texture, for shockwaves and telegraphs. */
  private disc(radius: number, tex: THREE.Texture, color: number, opacity: number, additive = false): { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial } {
    const geo = new THREE.CircleGeometry(radius, 48);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      map: tex, color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    return { mesh: new THREE.Mesh(geo, mat), mat };
  }

  /**
   * Motes thrown outward from a ring as it expands: they start near the centre and
   * fly about as far as the wave reaches, rising a little, so the wave carries dust and light.
   */
  private ringMotes(x: number, y: number, z: number, radius: number, color: number, life: number, count: number): void {
    const light = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.55).getHex();
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const r0 = radius * (0.2 + Math.random() * 0.2);
      const L = life * (1.3 + Math.random() * 0.8);
      const sp = (radius * (0.85 + Math.random() * 0.35) - r0) / L;
      this.v.set(x + Math.cos(a) * r0, y + 0.1 + Math.random() * 0.15, z + Math.sin(a) * r0);
      this.mote(this.v, Math.cos(a) * sp, 0.3 + Math.random() * 1.1, Math.sin(a) * sp,
        Math.random() < 0.4 ? light : color, 0.16 + Math.random() * 0.24, L, 0.85);
    }
  }

  /**
   * Expanding ground shockwave: a gradient disc (hazy inside, bright soft-edged band)
   * with an additive glow over it, shedding motes outward. motes=false for a second,
   * overlapping wave that shouldn't double the particles.
   */
  ring(x: number, y: number, z: number, radius: number, color: number, life = 0.3, motes = true): void {
    const group = new THREE.Group();
    const body = this.disc(radius, this.ringTex, color, 0.85);
    const glow = this.disc(radius * 1.06, this.ringTex, color, 0.5, true);
    glow.mesh.position.y = 0.01;
    group.add(body.mesh, glow.mesh);
    group.position.set(x, y + 0.05, z);
    this.temp(group, life, () => {
      body.mesh.geometry.dispose(); glow.mesh.geometry.dispose(); body.mat.dispose(); glow.mat.dispose();
    }, (k, o) => {
      o.scale.setScalar(0.25 + 0.75 * (1 - (1 - k) ** 3)); // bursts out, then settles
      const f = (1 - k) ** 1.5;
      body.mat.opacity = 0.85 * f;
      glow.mat.opacity = 0.5 * f;
    });
    if (motes) this.ringMotes(x, y, z, radius, color, life, Math.round(Math.min(30, Math.max(8, radius * 7))));
  }

  /**
   * Filled shockwave disc: faint in the middle, brightening toward a soft glowing rim,
   * so the whole area reads as hit rather than just its edge. Expands and fades.
   */
  pulse(x: number, y: number, z: number, radius: number, color: number, life = 0.3, motes = true): void {
    const group = new THREE.Group();
    const body = this.disc(radius, this.pulseTex, color, 0.9);
    const glow = this.disc(radius * 1.04, this.ringTex, color, 0.45, true);
    glow.mesh.position.y = 0.01;
    group.add(body.mesh, glow.mesh);
    group.position.set(x, y + 0.05, z);
    this.temp(group, life, () => {
      body.mesh.geometry.dispose(); glow.mesh.geometry.dispose(); body.mat.dispose(); glow.mat.dispose();
    }, (k, o) => {
      o.scale.setScalar(0.35 + 0.65 * (1 - (1 - k) * (1 - k))); // ease-out: bursts, then settles
      body.mat.opacity = 0.9 * (1 - k);
      glow.mat.opacity = 0.45 * (1 - k) ** 1.5;
    });
    if (motes) this.ringMotes(x, y, z, radius, color, life, Math.round(Math.min(22, Math.max(6, radius * 5))));
  }

  /**
   * Height a telegraph should lie at over (x, z): the terrain top there, or the caller's y over
   * the void. NaN where the terrain rises more than `maxRise` above y (a wall: don't paint its top).
   */
  private lift(x: number, z: number, y: number, maxRise = 1.3): number {
    const h = this.ground ? this.ground(x, z) : y;
    if (h === -Infinity) return y;
    return h > y + maxRise ? NaN : h;
  }

  /**
   * Small flat quads over a rectangle that runs from (x, z) along (dx, dz), from u0 to u1, halfW to
   * each side, each lifted onto the terrain under it. A single flat plane at the caster's feet is
   * swallowed by any ledge it crosses; this lies on top of it instead. uv is planar: u across, v along.
   */
  private drape(x: number, y: number, z: number, dx: number, dz: number, u0: number, u1: number, halfW: number): THREE.BufferGeometry {
    const CELL = 0.25;
    const px = dz, pz = -dx; // across
    const nA = Math.max(1, Math.ceil((u1 - u0) / CELL)), nW = Math.max(1, Math.ceil((2 * halfW) / CELL));
    const sa = (u1 - u0) / nA, sw = (2 * halfW) / nW;
    const pos: number[] = [], uv: number[] = [];
    const corner = (a: number, w: number, h: number) => {
      pos.push(x + dx * a + px * w, h, z + dz * a + pz * w);
      uv.push((w + halfW) / (2 * halfW), (a - u0) / (u1 - u0));
    };
    for (let i = 0; i < nA; i++) {
      const a0 = u0 + i * sa, a1 = a0 + sa;
      for (let j = 0; j < nW; j++) {
        const w0 = -halfW + j * sw, w1 = w0 + sw;
        const am = (a0 + a1) / 2, wm = (w0 + w1) / 2;
        const h = this.lift(x + dx * am + px * wm, z + dz * am + pz * wm, y);
        if (Number.isNaN(h)) continue;
        const hy = h + 0.04;
        corner(a0, w0, hy); corner(a1, w0, hy); corner(a1, w1, hy);
        corner(a0, w0, hy); corner(a1, w1, hy); corner(a0, w1, hy);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return geo;
  }

  /** Transparent unlit material for draped telegraph layers. */
  private teleMat(map: THREE.Texture, color: number, opacity: number, additive = false): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
      map, color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
  }

  /**
   * Red circle that fills up until the attack lands: a thin glowing rim, a gradient fill
   * swelling outward from the centre, and embers rising off the rim faster as it nears.
   * Drawn over the terrain, so it stays visible across ledges.
   */
  telegraphCircle(x: number, y: number, z: number, radius: number, dur: number): void {
    const RED = 0xff3030;
    const geo = this.drape(x, y, z, 0, 1, -radius, radius, radius);
    const fillTex = this.fillTex.clone(); // own transform: it grows from the centre
    fillTex.center.set(0.5, 0.5);
    const haze = this.teleMat(this.pulseTex, RED, 0.14);
    const fill = this.teleMat(fillTex, RED, 0.3);
    const rim = this.teleMat(this.rimTex, RED, 0.95);
    const rimGlow = this.teleMat(this.rimTex, 0xff6040, 0.4, true);
    const mats = [haze, fill, rim, rimGlow];
    const group = new THREE.Group();
    mats.forEach((m, i) => { const mesh = new THREE.Mesh(geo, m); mesh.renderOrder = 2 + i; group.add(mesh); });
    const total = Math.round(Math.min(40, Math.max(6, radius * 6)) * Math.min(2, dur * 1.5));
    let emitted = 0;
    this.temp(group, dur, () => { geo.dispose(); fillTex.dispose(); for (const m of mats) m.dispose(); }, (k) => {
      fillTex.repeat.setScalar(1 / Math.max(0.01, k));
      fill.opacity = 0.3 + 0.35 * k;
      const beat = 0.5 + 0.5 * Math.sin(k * dur * (8 + 14 * k)); // quickens as it closes in
      rim.opacity = 0.75 + 0.2 * beat;
      rimGlow.opacity = (0.25 + 0.35 * k) * (0.6 + 0.4 * beat);
      // Embers: emitted ahead of k², so they thicken toward the end.
      while (emitted < total * k * k) {
        emitted++;
        const a = Math.random() * Math.PI * 2, r = radius * (0.9 + Math.random() * 0.1);
        const ex = x + Math.cos(a) * r, ez = z + Math.sin(a) * r, ey = this.lift(ex, ez, y);
        if (Number.isNaN(ey)) continue;
        this.v.set(ex, ey + 0.08, ez);
        this.mote(this.v, -Math.cos(a) * 0.3, 0.7 + Math.random() * 0.9, -Math.sin(a) * 0.3,
          Math.random() < 0.5 ? 0xff4a3a : 0xffa070, 0.16 + Math.random() * 0.18, 0.55, 0.85);
      }
    });
  }

  /**
   * Charge lane: a band with thin glowing edges and a faint middle, plus a soft fill
   * racing from the origin toward the end as the wind-up runs out, and sparks off its edges.
   * Drawn over the terrain, so a ledge in the way doesn't swallow it.
   */
  telegraphLine(x: number, y: number, z: number, dx: number, dz: number, length: number, width: number, dur: number): void {
    const RED = 0xff3030;
    const geo = this.drape(x, y, z, dx, dz, 0, length, width / 2);
    const sweep = this.sweepTex.clone(); // own transform: its front runs down the lane
    const lane = this.teleMat(this.laneTex, RED, 0.45);
    const glow = this.teleMat(this.laneTex, 0xff6040, 0.2, true);
    const fill = this.teleMat(this.laneFillTex, RED, 0.3);
    fill.alphaMap = sweep;
    const mats = [lane, fill, glow];
    const group = new THREE.Group();
    mats.forEach((m, i) => { const mesh = new THREE.Mesh(geo, m); mesh.renderOrder = 2 + i; group.add(mesh); });
    const px = dz, pz = -dx; // across the lane
    const total = Math.round(Math.min(36, Math.max(6, length * 2.5)) * Math.min(2, dur * 1.5));
    let emitted = 0;
    this.temp(group, dur, () => { geo.dispose(); sweep.dispose(); for (const m of mats) m.dispose(); }, (k) => {
      sweep.repeat.y = 0.5 / Math.max(0.01, k); // the bright front (v = 0.5 of the texture) sits at k of the lane
      fill.opacity = 0.25 + 0.35 * k;
      lane.opacity = 0.35 + 0.35 * k;
      glow.opacity = 0.15 + 0.35 * k;
      while (emitted < total * k) {
        emitted++;
        const along = Math.random() * length, side = Math.random() < 0.5 ? -1 : 1;
        const ex = x + dx * along + px * side * width * 0.5, ez = z + dz * along + pz * side * width * 0.5;
        const ey = this.lift(ex, ez, y);
        if (Number.isNaN(ey)) continue;
        this.v.set(ex, ey + 0.08, ez);
        this.mote(this.v, px * side * 0.25, 0.6 + Math.random() * 0.8, pz * side * 0.25,
          Math.random() < 0.5 ? 0xff4a3a : 0xffa070, 0.14 + Math.random() * 0.16, 0.5, 0.8);
      }
    });
  }

  /**
   * Forked lightning from a to b: a jagged main bolt with side arms (some forking
   * again), drawn as crossed soft ribbons (a wide coloured glow around a thin
   * white-hot core) and re-struck `flickers` times over its life so it crackles.
   */
  lightning(a: THREE.Vector3, b: THREE.Vector3, color: number, o: { width?: number; life?: number; arms?: number; flickers?: number } = {}): void {
    const width = o.width ?? 0.08, life = o.life ?? 0.3, arms = o.arms ?? 3, flickers = o.flickers ?? 3;
    const glowCol = new THREE.Color(color);
    const coreCol = new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.8);
    const segs: number[] = []; // ax ay az bx by bz width, per segment
    const up = new THREE.Vector3(0, 1, 0);
    const bolt = (p: THREE.Vector3, q: THREE.Vector3, w: number, rough: number, nArms: number, depth: number, taper: boolean): void => {
      const len = p.distanceTo(q);
      if (len < 0.05) return;
      const dir = q.clone().sub(p).divideScalar(len);
      const s1 = dir.clone().cross(up);
      if (s1.lengthSq() < 1e-4) s1.set(1, 0, 0);
      s1.normalize();
      const s2 = dir.clone().cross(s1).normalize();
      const n = Math.min(16, Math.max(3, Math.ceil(len / 0.32)));
      const nodes = [p.clone()];
      for (let i = 1; i < n; i++) {
        const u = i / n, amp = len * rough * Math.sin(Math.PI * u);
        nodes.push(p.clone().lerp(q, u)
          .addScaledVector(s1, (Math.random() - 0.5) * 2 * amp)
          .addScaledVector(s2, (Math.random() - 0.5) * 1.2 * amp));
      }
      nodes.push(q.clone());
      for (let i = 0; i < n; i++) {
        const sw = taper ? w * (1 - 0.7 * (i / n)) : w;
        segs.push(nodes[i].x, nodes[i].y, nodes[i].z, nodes[i + 1].x, nodes[i + 1].y, nodes[i + 1].z, sw);
      }
      for (let k = 0; k < nArms; k++) {
        const from = nodes[1 + Math.floor(Math.random() * (n - 1))];
        const turn = (Math.random() < 0.5 ? -1 : 1) * (0.45 + Math.random() * 0.7);
        const c = Math.cos(turn), s = Math.sin(turn);
        const ad = new THREE.Vector3(dir.x * c - dir.z * s, dir.y + (Math.random() - 0.6) * 0.5, dir.x * s + dir.z * c).normalize();
        const end = from.clone().addScaledVector(ad, len * (0.22 + Math.random() * 0.3));
        bolt(from, end, w * 0.55, rough * 1.15, depth > 0 ? 1 : 0, depth - 1, true);
      }
    };
    const s = new THREE.Vector3(), t = new THREE.Vector3(), d = new THREE.Vector3();
    const build = (): THREE.BufferGeometry => {
      segs.length = 0;
      bolt(a, b, width, 0.13, arms, 1, false);
      const nSeg = segs.length / 7;
      // Per segment: 2 layers (glow, core) × 2 crossed quads × 6 verts (edge, centre, edge on both ends).
      const pos = new Float32Array(nSeg * 24 * 3);
      const col = new Float32Array(nSeg * 24 * 4);
      const idx: number[] = [];
      let v = 0;
      for (let i = 0; i < nSeg; i++) {
        const o7 = i * 7;
        s.set(segs[o7], segs[o7 + 1], segs[o7 + 2]);
        t.set(segs[o7 + 3], segs[o7 + 4], segs[o7 + 5]);
        const w = segs[o7 + 6];
        d.copy(t).sub(s).normalize();
        const side1 = d.clone().cross(up);
        if (side1.lengthSq() < 1e-4) side1.set(1, 0, 0);
        side1.normalize();
        const side2 = d.clone().cross(side1).normalize();
        for (const [half, cc, ca, ec] of [[w * 3.2, glowCol, 0.55, glowCol], [w * 0.7, coreCol, 1, glowCol]] as const) {
          for (const side of [side1, side2]) {
            const base = v;
            for (const end of [s, t]) {
              for (let j = -1; j <= 1; j++) {
                pos[v * 3] = end.x + side.x * half * j;
                pos[v * 3 + 1] = end.y + side.y * half * j;
                pos[v * 3 + 2] = end.z + side.z * half * j;
                const src = j === 0 ? cc : ec;
                col[v * 4] = src.r; col[v * 4 + 1] = src.g; col[v * 4 + 2] = src.b; col[v * 4 + 3] = j === 0 ? ca : 0;
                v++;
              }
            }
            for (let j = 0; j < 2; j++) { const p0 = base + j; idx.push(p0, p0 + 3, p0 + 1, p0 + 1, p0 + 3, p0 + 4); }
          }
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
      geo.setIndex(idx);
      return geo;
    };
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    const mesh = new THREE.Mesh(build(), mat);
    let strike = 0;
    this.temp(mesh, life, () => { mesh.geometry.dispose(); mat.dispose(); }, (k) => {
      const now = Math.min(flickers - 1, Math.floor(k * flickers));
      if (now !== strike) { strike = now; mesh.geometry.dispose(); mesh.geometry = build(); }
      mat.opacity = (1 - k) ** 1.2 * (0.7 + 0.3 * Math.random()); // crackle
    });
    // Bloom along the bolt and a flash + sparks where it lands.
    const steps = Math.max(2, Math.round(a.distanceTo(b) / 1.2));
    for (let i = 0; i <= steps; i++) {
      this.glow(this.v.copy(a).lerp(b, i / steps), color, width * 14, life * 1.2, 0.35, 0.2);
    }
    this.glow(b, 0xffffff, width * 10, life, 0.9, 0);
    this.glow(b, color, width * 20, life * 1.5, 0.6, 0);
    this.sparks(b, 0, 0, coreCol.getHex(), 5, 4, 0.25, 0.5);
  }

  // ─── Melee attack effects ──────────────────────────────────
  /**
   * Blade trail: a crescent that sweeps around (x, z) from one end of `arc` to the
   * other (dir +1 = toward increasing yaw), bright at the leading edge and fading
   * behind it like a smear of light. yaw is the world yaw of the arc's centre
   * (0 = +z). roll tilts the crescent about the aim line, for diagonal slashes.
   */
  slash(o: {
    x: number; y: number; z: number; yaw: number; arc: number; r0: number; r1: number;
    dir: number; color: number; dur: number; roll?: number; tail?: number; sparkle?: number;
    /** Size of an additive glow riding the leading edge; 0 = none. */
    flare?: number;
  }): void {
    const N = Math.max(8, Math.round(o.arc * 14));
    const tail = o.tail ?? 0.75;
    // Three rows of vertices per step: inner edge (clear), body (weapon colour), outer edge (near white).
    const pos = new Float32Array((N + 1) * 3 * 3);
    const col = new Float32Array((N + 1) * 3 * 4);
    const idx: number[] = [];
    // The body is a deeper, more saturated shade than the weapon colour so near-white
    // blades still read against the light floors; the leading edge stays near white.
    const base = new THREE.Color(o.color).offsetHSL(0, 0.3, -0.14);
    const edge = new THREE.Color(o.color).lerp(new THREE.Color(0xffffff), 0.7);
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      // Sweep order: u = 0 is where the blade enters.
      const th = (u - 0.5) * o.arc * o.dir;
      const thick = (o.r1 - o.r0) * Math.pow(Math.sin(Math.PI * Math.min(1, u * 1.15)), 0.6); // fat belly, sharp ends
      const radii = [o.r1 - thick, o.r1 - Math.min(0.09, thick * 0.3), o.r1];
      for (let j = 0; j < 3; j++) {
        const k = (i * 3 + j) * 3;
        pos[k] = Math.sin(th) * radii[j];
        pos[k + 1] = 0;
        pos[k + 2] = Math.cos(th) * radii[j];
      }
      if (i < N) {
        for (let j = 0; j < 2; j++) {
          const a = i * 3 + j, b = a + 1, c = a + 3, d = a + 4;
          idx.push(a, c, b, b, c, d);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const colAttr = new THREE.BufferAttribute(col, 4);
    geo.setAttribute('color', colAttr);
    geo.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(o.x, o.y, o.z);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.set(0, o.yaw, o.roll ?? 0);
    const paint = (k: number) => {
      // The head races ahead (ease-out), the tail fades behind it; when the head
      // passes 1 + tail, the whole trail has faded.
      const h = (1 - (1 - k) * (1 - k)) * (1 + tail);
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const b = u > h ? 0 : Math.max(0, 1 - (h - u) / tail);
        const a = Math.pow(b, 1.4);
        const rows = [[base, a * 0.15], [base, a * 0.95], [edge, Math.min(1, a * 1.3)]] as const;
        for (let j = 0; j < 3; j++) {
          const c = (i * 3 + j) * 4;
          col[c] = rows[j][0].r; col[c + 1] = rows[j][0].g; col[c + 2] = rows[j][0].b; col[c + 3] = rows[j][1];
        }
      }
      colAttr.needsUpdate = true;
    };
    // Flare: an additive glow that rides the blade's tip along the arc and fades as the
    // head runs off the end. Its own material, since the shared halo ones can't be faded per use.
    let flareMat: THREE.SpriteMaterial | null = null;
    let flare: THREE.Sprite | null = null;
    if (o.flare) {
      flareMat = new THREE.SpriteMaterial({ map: this.glowTex, color: new THREE.Color(o.color).lerp(new THREE.Color(0xffffff), 0.5), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      flare = new THREE.Sprite(flareMat);
      flare.scale.setScalar(o.flare);
      mesh.add(flare);
    }
    const paintAll = (k: number) => {
      paint(k);
      if (flare && flareMat) {
        const h = (1 - (1 - k) * (1 - k)) * (1 + tail);
        const u = Math.min(1, h);
        const th = (u - 0.5) * o.arc * o.dir;
        const r = o.r1 - 0.05;
        flare.position.set(Math.sin(th) * r, 0.05, Math.cos(th) * r);
        // Full while sweeping, gone soon after the tip reaches the end of the arc.
        flareMat.opacity = Math.max(0, 1 - Math.max(0, h - 1) / (tail * 0.5)) * 0.95;
        flare.scale.setScalar((o.flare ?? 0) * (0.8 + 0.4 * (1 - k)));
      }
    };
    paintAll(0);
    this.temp(mesh, o.dur, () => { geo.dispose(); mat.dispose(); flareMat?.dispose(); }, paintAll);

    // A few glints thrown off the blade's edge along the cut.
    const n = o.sparkle ?? 0;
    for (let i = 0; i < n; i++) {
      const th = o.yaw + (Math.random() - 0.5) * o.arc;
      const r = o.r1 * (0.85 + Math.random() * 0.2);
      this.v.set(o.x + Math.sin(th) * r, o.y + (Math.random() - 0.5) * 0.2, o.z + Math.cos(th) * r);
      this.glow(this.v, Math.random() < 0.5 ? 0xffffff : o.color, 0.25 + Math.random() * 0.25, 0.25, 0.9, 1.2);
    }
  }

  /**
   * Thrust: a tapered spike of light shooting out along (dx, dz) from `from` to `to`
   * units ahead, then fading. Ends in a glint at the tip.
   */
  thrust(x: number, y: number, z: number, dx: number, dz: number, from: number, to: number, width: number, color: number, dur: number): void {
    const N = 10;
    const pos = new Float32Array((N + 1) * 3 * 3);
    const col = new Float32Array((N + 1) * 3 * 4);
    const idx: number[] = [];
    const base = new THREE.Color(color);
    const white = new THREE.Color(0xffffff);
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const half = width * 0.5 * Math.pow(1 - u, 0.8) * Math.min(1, u * 6 + 0.2); // blunt back, needle tip
      for (let j = 0; j < 3; j++) {
        const k = (i * 3 + j) * 3;
        pos[k] = (j - 1) * half;
        pos[k + 1] = 0;
        pos[k + 2] = from + (to - from) * u;
      }
      if (i < N) for (let j = 0; j < 2; j++) { const a = i * 3 + j; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const colAttr = new THREE.BufferAttribute(col, 4);
    geo.setAttribute('color', colAttr);
    geo.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = Math.atan2(dx, dz);
    const paint = (k: number) => {
      // Shoots out in the first 30%, then fades from the back toward the tip.
      const reach = Math.min(1, k / 0.3);
      const fade = Math.max(0, (k - 0.25) / 0.75);
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const a = u > reach ? 0 : Math.max(0, 1 - fade * (1.6 - u)) * (0.35 + 0.65 * u);
        for (let j = 0; j < 3; j++) {
          const c = (i * 3 + j) * 4, src = j === 1 ? white : base;
          col[c] = src.r; col[c + 1] = src.g; col[c + 2] = src.b; col[c + 3] = j === 1 ? a : a * 0.5;
        }
      }
      colAttr.needsUpdate = true;
    };
    paint(0);
    this.temp(mesh, dur, () => { geo.dispose(); mat.dispose(); }, paint);
    this.v.set(x + dx * to, y, z + dz * to);
    this.glow(this.v, 0xffffff, width * 3, dur * 1.3, 0.9, 0);
    this.glow(this.v, color, width * 5, dur * 1.6, 0.6, 0);
  }

  /**
   * Ground slam: flash, a fast white shockwave and a slower coloured one, cracks
   * splitting outward across the floor, stone chips and a crackle of sparks.
   */
  slam(x: number, y: number, z: number, radius: number, color: number): void {
    this.v.set(x, y + 0.25, z);
    this.glow(this.v, 0xffffff, radius * 1.4, 0.18, 0.95, 0);
    this.glow(this.v, color, radius * 2.2, 0.35, 0.7, 0);
    this.ring(x, y, z, radius * 0.8, 0xffffff, 0.18, false);
    this.ring(x, y, z, radius * 1.15, color, 0.45);
    // Cracks: a dented crater with fractures of uneven length starting at its rim, at
    // uneven angles, some of them forking, so it reads as split stone rather than spokes.
    const crackMat = this.fadeMat(0x1c1a22, 0.85);
    const group = new THREE.Group();
    const crater = radius * 0.14;
    const rim: number[] = [];
    const sides = 11;
    for (let i = 0; i < sides; i++) rim.push(crater * (0.75 + Math.random() * 0.5));
    const craterGeo = new THREE.CircleGeometry(1, sides);
    const cp = craterGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 1; i < cp.count; i++) {
      const r = rim[(i - 1) % sides];
      cp.setXY(i, cp.getX(i) * r, cp.getY(i) * r);
    }
    craterGeo.rotateX(-Math.PI / 2);
    group.add(new THREE.Mesh(craterGeo, crackMat));
    const segment = (px: number, pz: number, a: number, len: number, w: number) => {
      const m = new THREE.Mesh(this.unitBox, crackMat);
      m.scale.set(w, 0.01, len);
      m.position.set(px + Math.sin(a) * len / 2, 0, pz + Math.cos(a) * len / 2);
      m.rotation.y = a;
      group.add(m);
    };
    const fracture = (px: number, pz: number, a: number, budget: number, w: number, depth: number) => {
      while (budget > 0.02) {
        const len = Math.min(budget, radius * (0.06 + Math.random() * 0.1));
        segment(px, pz, a, len, w);
        px += Math.sin(a) * len; pz += Math.cos(a) * len;
        budget -= len;
        w *= 0.75;
        a += (Math.random() - 0.5) * 1.2;
        if (depth > 0 && Math.random() < 0.35) fracture(px, pz, a + (Math.random() < 0.5 ? -0.9 : 0.9), budget * 0.6, w * 0.8, depth - 1);
      }
    };
    const cracks = 5 + Math.floor(Math.random() * 3);
    const start = Math.random() * Math.PI * 2;
    for (let i = 0; i < cracks; i++) {
      const a = start + (i / cracks) * Math.PI * 2 + (Math.random() - 0.5) * 0.9;
      const r0 = crater * (0.7 + Math.random() * 0.4);
      fracture(Math.sin(a) * r0, Math.cos(a) * r0, a, radius * (0.15 + Math.random() * 0.3), 0.11, 1);
    }
    group.position.set(x, y + 0.03, z);
    this.temp(group, 0.9, () => { crackMat.dispose(); craterGeo.dispose(); }, (k, o) => {
      o.scale.setScalar(Math.min(1, k * 8)); // split open fast, then linger
      crackMat.opacity = 0.85 * (1 - Math.max(0, (k - 0.4) / 0.6));
    });
    this.burst(this.v.set(x, y + 0.1, z), 0x8a8090, 14, 5, 0.6, 1.2);
    this.burst(this.v, color, 10, 7, 0.35, 0.6);
  }

  number(pos: THREE.Vector3, text: string, color = '#fff', big = false): void {
    if (this.nums.length > 60) {
      const old = this.nums.shift()!;
      old.el.remove();
    }
    const el = document.createElement('div');
    el.className = big ? 'dmg big' : 'dmg';
    el.textContent = text;
    el.style.color = color;
    this.numLayer.appendChild(el);
    this.nums.push({ el, pos: pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.4, 0, (Math.random() - 0.5) * 0.4)), life: NUM_LIFE });
  }

  update(dt: number, camera: THREE.Camera): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.vel.y -= 14 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.scale.setScalar(p.size * Math.max(0, p.life / p.max));
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.pool.push(p.mesh);
        this.particles.splice(i, 1);
      }
    }
    for (let i = this.glows.length - 1; i >= 0; i--) {
      const g = this.glows[i];
      g.life -= dt;
      const k = Math.max(0, g.life / g.max);
      g.spr.position.addScaledVector(g.vel, dt);
      g.spr.scale.setScalar(g.size * (0.35 + 0.65 * k));
      g.mat.opacity = g.opacity * k * k;
      if (g.life <= 0) {
        this.scene.remove(g.spr);
        this.glowPool.push(g);
        this.glows.splice(i, 1);
      }
    }
    for (let i = this.smokes.length - 1; i >= 0; i--) {
      const s = this.smokes[i];
      s.life -= dt;
      const k = 1 - Math.max(0, s.life / s.max); // 0 → 1 over its life
      s.vel.multiplyScalar(Math.exp(-dt * 0.9)); // air drag: puffs slow down as they spread
      s.spr.position.addScaledVector(s.vel, dt);
      s.spr.scale.setScalar(s.size * (1 + (s.grow - 1) * (1 - (1 - k) * (1 - k))));
      s.mat.rotation += s.spin * dt;
      // Quick fade-in so puffs never pop, long fade-out so they dissolve.
      s.mat.opacity = s.opacity * Math.min(1, k * 6) * (1 - k) * (1 - k);
      if (s.life <= 0) {
        this.scene.remove(s.spr);
        this.smokePool.push(s);
        this.smokes.splice(i, 1);
      }
    }
    for (let i = this.temps.length - 1; i >= 0; i--) {
      const t = this.temps[i];
      t.life -= dt;
      t.update?.(Math.min(1, 1 - t.life / t.max), t.obj);
      if (t.life <= 0) {
        this.scene.remove(t.obj);
        t.dispose();
        this.temps.splice(i, 1);
      }
    }
    for (let i = this.nums.length - 1; i >= 0; i--) {
      const n = this.nums[i];
      n.life -= dt;
      n.pos.y += dt * 1.5;
      this.v.copy(n.pos).project(camera);
      const x = ((this.v.x + 1) / 2) * innerWidth;
      const y = ((1 - this.v.y) / 2) * innerHeight;
      n.el.style.translate = `${x | 0}px ${y | 0}px`; // centring/scale live in the CSS `transform`
      if (n.life <= 0) {
        n.el.remove();
        this.nums.splice(i, 1);
      }
    }
  }

  clear(): void {
    for (const p of this.particles) { this.scene.remove(p.mesh); this.pool.push(p.mesh); }
    for (const g of this.glows) { this.scene.remove(g.spr); this.glowPool.push(g); }
    for (const sm of this.smokes) { this.scene.remove(sm.spr); this.smokePool.push(sm); }
    for (const t of this.temps) { this.scene.remove(t.obj); t.dispose(); }
    for (const n of this.nums) n.el.remove();
    this.particles = [];
    this.glows = [];
    this.smokes = [];
    this.temps = [];
    this.nums = [];
  }
}

let sharedGlow: THREE.Texture | null = null;

/** White radial falloff; tinted per sprite via material colour. Shared by every glow in the game. */
export function glowTexture(): THREE.Texture {
  if (sharedGlow) return sharedGlow;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.6)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.15)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  sharedGlow = new THREE.CanvasTexture(c);
  sharedGlow.colorSpace = THREE.SRGBColorSpace;
  return sharedGlow;
}

/** White disc for fx.pulse: dim core, rising to a bright band near the rim, soft outer edge. */
function pulseTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,0.12)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.3)');
  g.addColorStop(0.86, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.93, 'rgba(255,255,255,1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** White radial texture whose alpha follows `stops` ([radius 0→1, alpha]). */
export function bandTexture(stops: [number, number][]): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [r, a] of stops) g.addColorStop(r, `rgba(255,255,255,${a})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Horizontal profile across a lane: alpha follows `stops` ([0 → 0.5 = edge → middle, alpha]), mirrored. */
function laneTexture(stops: [number, number][]): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 4;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 128, 0);
  for (const [u, a] of stops) {
    g.addColorStop(u, `rgba(255,255,255,${a})`);
    g.addColorStop(1 - u, `rgba(255,255,255,${a})`);
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Opaque grey ramp along v, for an alphaMap (which reads grey, not alpha): faint at v = 0,
 * rising to white at 0.5, gone just past it. Scale its repeat so 0.5 lands where the front is.
 */
function sweepTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 4; c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 256, 0, 0); // canvas bottom = v 0 (textures flip y)
  for (const [v, a] of [[0, 0.15], [0.3, 0.35], [0.46, 0.8], [0.5, 1], [0.53, 0], [1, 0]] as const) {
    const k = Math.round(a * 255);
    g.addColorStop(v, `rgb(${k},${k},${k})`);
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 4, 256);
  return new THREE.CanvasTexture(c);
}

/**
 * A lumpy smoke puff: a dozen overlapping soft blobs inside a round falloff, so the
 * outline is billowy rather than a perfect disc. Seeded, so every run looks the same.
 */
function smokeTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const ctx = c.getContext('2d')!;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 14; i++) {
    const a = rnd() * Math.PI * 2, d = rnd() * 22;
    const x = 48 + Math.cos(a) * d, y = 48 + Math.sin(a) * d, r = 14 + rnd() * 16;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${0.35 + rnd() * 0.25})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 96, 96);
  }
  // Fade the edges so no blob is clipped by the square.
  ctx.globalCompositeOperation = 'destination-in';
  const m = ctx.createRadialGradient(48, 48, 10, 48, 48, 48);
  m.addColorStop(0, 'rgba(0,0,0,1)');
  m.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = m;
  ctx.fillRect(0, 0, 96, 96);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

if (import.meta.hot) {
  import.meta.hot.accept((mod) => {
    const fx = (window as unknown as { game?: { fx?: Fx } }).game?.fx;
    if (fx && mod?.Fx) Object.setPrototypeOf(fx, mod.Fx.prototype);
  });
}
