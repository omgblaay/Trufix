import * as THREE from 'three';
import { hpTickScale, WORLD_MIN_MINOR_GAP_RPX } from './hpTicks';
import { stencilMark } from './outline';

const bgGeo = new THREE.PlaneGeometry(1, 1);
// depthTest off: bars stay readable even when the unit stands behind a wall.
const bgMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.75, depthTest: false, depthWrite: false });
// One shared material; the gradient lives in each geometry's vertex colours.
const fillMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthTest: false, depthWrite: false });
// White "lost HP" chunk shown briefly after damage, then drained.
const trailMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false });
// HP tick marks (minor/major, see hpTicks.ts) drawn on the bar geometry so they follow the bar in world space.
const tick10Mat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthTest: false, depthWrite: false });
const tick100Mat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.6, depthTest: false, depthWrite: false });
// Bars don't touch depth, so the outline and ghost passes (drawn later) would paint over them.
// Marking stencil 1 makes both skip the bar's pixels.
for (const m of [bgMat, fillMat, trailMat, tick10Mat, tick100Mat]) stencilMark(m);
const tickGeos = new Map<string, THREE.BufferGeometry>();

/** A bar fill colour: one colour, or a top → bottom gradient. */
export type BarColor = number | readonly [top: number, bottom: number];

const fillGeos = new Map<string, THREE.BufferGeometry>();
const c = new THREE.Color();
/**
 * Unit plane with its origin on the left edge (so scaling X shrinks the bar
 * toward the left), coloured top → bottom to match the HUD HP bar.
 */
function fillGeo(color: BarColor): THREE.BufferGeometry {
  const [top, bottom] = typeof color === 'number' ? [color, color] : color;
  const key = `${top}|${bottom}`;
  let g = fillGeos.get(key);
  if (g) return g;
  g = new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0);
  const pos = g.getAttribute('position');
  const cols = new Float32Array(pos.count * 3);
  // Match HUD (light top, dark bottom). Billboard copies camera quaternion, so local +Y is screen-up.
  for (let i = 0; i < pos.count; i++) c.setHex(pos.getY(i) > 0 ? top : bottom).toArray(cols, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  fillGeos.set(key, g);
  return g;
}

// Left-anchored unit plane for the white "lost HP" trail.
const trailGeo = new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0);

/**
 * Tick quads built directly in world units (the mesh is not scaled). Width is a
 * whole number of render pixels: a fraction of the bar width would be thinner
 * than one pixel at PIXEL_SCALE and the rasterizer would drop or flicker it.
 */
function tickGeo(maxHp: number, step: number, barW: number, tickW: number, y0 = -0.5): THREE.BufferGeometry {
  const key = `${maxHp}|${step}|${barW}|${tickW}|${y0}`;
  let g = tickGeos.get(key);
  if (g) return g;
  const count = Math.floor((maxHp - 1e-6) / step);
  const positions: number[] = [];
  const indices: number[] = [];
  let vi = 0;
  for (let i = 1; i <= count; i++) {
    const x = ((i * step) / maxHp - 0.5) * barW;
    const x0 = x - tickW / 2, x1 = x + tickW / 2;
    positions.push(x0,y0,0, x1,y0,0, x1,0.5,0, x0,0.5,0);
    indices.push(vi,vi+1,vi+2, vi,vi+2,vi+3);
    vi += 4;
  }
  g = new THREE.BufferGeometry();
  if (positions.length) {
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setIndex(indices);
  }
  tickGeos.set(key, g);
  return g;
}

const BAR_H = 0.22;

/**
 * Text goes in a DOM layer, not into the bar's mesh: the scene renders at
 * 1/PIXEL_SCALE resolution, so text baked into a texture would be a blur.
 */
const layer = document.createElement('div');
layer.id = 'bar-labels';
document.body.insertBefore(layer, document.getElementById('numbers'));
const live = new Set<HpBar>();
const tmp = new THREE.Vector3();
const tmpL = new THREE.Vector3();

export interface HpBarOpts {
  height?: number;
  className?: string;
  icon?: string;
  iconColor?: string;
  format?: (hp: number, max: number) => string;
  /** Max HP used to place 10/100 HP tick marks (static). */
  maxHp?: number;
}

/** World-space health bar that always faces the (fixed-angle) camera. */
export class HpBar {
  readonly group = new THREE.Group();
  private readonly fill: THREE.Mesh;
  private readonly trail: THREE.Mesh;
  private readonly label = document.createElement('span');
  private text = '';
  private placed = '';
  /** Optional DOM badge pinned just right of the bar (e.g. the hero's spell cooldown). */
  private side: HTMLElement | null = null;
  private sidePlaced = '';
  /** Optional DOM badge pinned just left of the bar (e.g. level). */
  private left: HTMLElement | null = null;
  private leftPlaced = '';
  private readonly icon: HTMLElement | null = null;
  private iconPlaced = '';
  private readonly height: number;
  private targetFrac = 1;
  private displayFrac = 1;
  private trailFrac = 1;
  private hold = 0;
  private lastT = 0;

  private ticks10: THREE.Mesh | null = null;
  private ticks100: THREE.Mesh | null = null;
  private tickMax = 0;
  private tickPx = 0;
  /** World units per render pixel; set by the game on resize. */
  private static pxWorld = 0.05;
  static setPixelSize(worldPerPx: number): void { HpBar.pxWorld = worldPerPx; }
  private readonly baseWidth: number;

  constructor(
    private readonly width: number,
    color: BarColor,
    facing: THREE.Quaternion,
    formatOrOpts?: ((hp: number, max: number) => string) | HpBarOpts,
  ) {
    const opts: HpBarOpts = typeof formatOrOpts === 'function' ? { format: formatOrOpts } : (formatOrOpts ?? {});
    this.height = opts.height ?? BAR_H;
    this.baseWidth = width;
    const format = opts.format ?? ((hp: number) => String(Math.max(0, Math.ceil(hp))));
    this.format = format;

    const bg = new THREE.Mesh(bgGeo, bgMat);
    bg.scale.set(width + 0.08, this.height + 0.08, 1);
    bg.renderOrder = 20;
    this.trail = new THREE.Mesh(trailGeo, trailMat);
    this.trail.position.x = -width / 2;
    this.trail.position.z = 0.001;
    this.trail.scale.set(width, this.height, 1);
    this.trail.renderOrder = 20;
    this.fill = new THREE.Mesh(fillGeo(color), fillMat);
    this.fill.position.x = -width / 2;
    this.fill.position.z = 0.002;
    this.fill.scale.set(width, this.height, 1);
    this.fill.renderOrder = 21;
    this.group.add(bg, this.trail, this.fill);
    if (opts.maxHp) this.setTickMax(opts.maxHp);
    // The camera never rotates, so copying its orientation once is enough to billboard.
    this.group.quaternion.copy(facing);
    this.label.className = `bar-label${opts.className ? ` ${opts.className}` : ''}`;
    layer.appendChild(this.label);
    if (opts.icon) {
      const icon = document.createElement('span');
      icon.className = 'bar-icon';
      icon.innerHTML = opts.icon;
      if (opts.iconColor) icon.style.color = opts.iconColor;
      layer.appendChild(icon);
      this.icon = icon;
    }
    live.add(this);
  }

  private setTickMax(maxHp: number): void {
    const m = Math.max(1, Math.round(maxHp));
    const px = HpBar.pxWorld;
    if (m === this.tickMax && px === this.tickPx) return;
    this.tickMax = m;
    this.tickPx = px;
    if (this.ticks10) { this.group.remove(this.ticks10); this.ticks10 = null; }
    if (this.ticks100) { this.group.remove(this.ticks100); this.ticks100 = null; }
    // Same scale as the HUD bar: short marks every `minor` HP hanging from the top,
    // full-height marks every `major`. Picked from the bar's width in render pixels.
    const scale = hpTickScale(m, this.baseWidth / px, WORLD_MIN_MINOR_GAP_RPX);
    // Both hang from the top edge: minor 30% of the bar height, major 70%.
    const g10 = tickGeo(m, scale.minor, this.baseWidth, px, 0.5 - 0.3);
    if (g10?.getIndex()) {
      this.ticks10 = new THREE.Mesh(g10, tick10Mat);
      this.ticks10.scale.set(1, this.height, 1);
      this.ticks10.position.z = 0.003;
      this.ticks10.renderOrder = 22;
      this.group.add(this.ticks10);
    }
    const g100 = tickGeo(m, scale.major, this.baseWidth, px * 2, 0.5 - 0.7);
    if (g100?.getIndex()) {
      this.ticks100 = new THREE.Mesh(g100, tick100Mat);
      this.ticks100.scale.set(1, this.height, 1);
      this.ticks100.position.z = 0.004;
      this.ticks100.renderOrder = 23;
      this.group.add(this.ticks100);
    }
  }

  private readonly format: (hp: number, max: number) => string;

  update(x: number, y: number, z: number, hp: number, max: number): void {
    this.group.position.set(x, y, z);
    this.setTickMax(max);
    const frac = Math.min(1, Math.max(0, hp / max));
    const now = performance.now() * 0.001;
    const dt = this.lastT ? Math.min(0.1, Math.max(0, now - this.lastT)) : 1 / 60;
    this.lastT = now;

    if (frac < this.targetFrac - 1e-4) {
      // Damage: green drains smoothly, white marks the lost chunk then drains after a short delay.
      this.trailFrac = Math.max(this.trailFrac, this.displayFrac);
      this.hold = 0.35;
    } else if (frac > this.targetFrac + 1e-4) {
      // Heal/reset upward: snap to real HP (no ghost above current health).
      this.displayFrac = frac;
      this.trailFrac = Math.min(this.trailFrac, frac);
      this.hold = 0;
    }
    this.targetFrac = frac;

    if (this.displayFrac > this.targetFrac + 1e-4) {
      const step = Math.max(0.25 * dt, (this.displayFrac - this.targetFrac) * dt * 6);
      this.displayFrac = Math.max(this.targetFrac, this.displayFrac - step);
    } else {
      this.displayFrac = this.targetFrac;
    }
    if (this.trailFrac > this.displayFrac + 1e-4) {
      if (this.hold > 0) this.hold = Math.max(0, this.hold - dt);
      else {
        const step = Math.max(0.18 * dt, (this.trailFrac - this.displayFrac) * dt * 4);
        this.trailFrac = Math.max(this.displayFrac, this.trailFrac - step);
      }
    } else {
      this.trailFrac = this.displayFrac;
    }

    this.fill.scale.x = Math.max(1e-4, this.width * this.displayFrac);
    this.trail.scale.x = Math.max(1e-4, this.width * this.trailFrac);
    this.trail.visible = this.trailFrac > this.displayFrac + 0.002;
    const t = this.format(hp, max);
    if (t !== this.text) this.label.textContent = this.text = t;
  }

  /** Pins `el` beside the bar's right edge; layout() moves it with the bar. */
  attachSide(el: HTMLElement): void {
    this.side = el;
    el.classList.add('bar-side');
    layer.appendChild(el);
  }

  /** Pins `el` beside the bar's left edge (e.g. level). */
  attachLeft(el: HTMLElement): void {
    this.left = el;
    el.classList.add('bar-side');
    layer.appendChild(el);
  }

  dispose(): void {
    this.icon?.remove();
    this.side?.remove();
    this.left?.remove();
    this.label.remove();
    live.delete(this);
  }

  /** Pins every label onto its bar. Call after the camera moved, right before rendering. */
  static layout(camera: THREE.Camera): void {
    camera.updateMatrixWorld();
    for (const b of live) {
      const show = b.group.visible && b.group.parent !== null;
      b.label.hidden = !show;
      if (b.side) b.side.style.visibility = show ? '' : 'hidden';
      if (b.left) b.left.style.visibility = show ? '' : 'hidden';
      if (b.icon) b.icon.style.visibility = show ? '' : 'hidden';
      if (!show) continue;
      if (b.side) {
        // Right end of the bar, slightly overlapped so the circle "connects" to it.
        tmp.set(b.width / 2 - 0.08, 0, 0).applyQuaternion(b.group.quaternion).add(b.group.position).project(camera);
        const sx = Math.round(((tmp.x + 1) / 2) * innerWidth);
        const sy = Math.round(((1 - tmp.y) / 2) * innerHeight);
        const stf = `translate(${sx}px, ${sy}px) translate(0, -50%)`;
        if (stf !== b.sidePlaced) b.side.style.transform = b.sidePlaced = stf;
      }
      if (b.left) {
        // Left end of the bar, slightly overlapped so the circle "connects" to it.
        tmpL.set(-(b.width / 2 - 0.08), 0, 0).applyQuaternion(b.group.quaternion).add(b.group.position).project(camera);
        const lx = Math.round(((tmpL.x + 1) / 2) * innerWidth);
        const ly = Math.round(((1 - tmpL.y) / 2) * innerHeight);
        const ltf = `translate(${lx}px, ${ly}px) translate(-100%, -50%)`;
        if (ltf !== b.leftPlaced) b.left.style.transform = b.leftPlaced = ltf;
      }
      if (b.icon) {
        // Left edge of the backing plate, with a small gap.
        tmpL.set(-(b.width / 2 + 0.2), 0, 0).applyQuaternion(b.group.quaternion).add(b.group.position).project(camera);
        const ix = Math.round(((tmpL.x + 1) / 2) * innerWidth);
        const iy = Math.round(((1 - tmpL.y) / 2) * innerHeight);
        const itf = `translate(${ix}px, ${iy}px) translate(-100%, -50%)`;
        if (itf !== b.iconPlaced) b.icon.style.transform = b.iconPlaced = itf;
      }
      tmp.copy(b.group.position).project(camera);
      const x = Math.round(((tmp.x + 1) / 2) * innerWidth);
      const y = Math.round(((1 - tmp.y) / 2) * innerHeight);
      const tf = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
      if (tf !== b.placed) b.label.style.transform = b.placed = tf;
    }
  }
}
