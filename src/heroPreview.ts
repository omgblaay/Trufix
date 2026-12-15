import * as THREE from 'three';
import { Player } from './player';
import type { WeaponId } from './config';
import { OutlinePass } from './outline';

/**
 * The hero on the main menu: a real Player (same rig, idle pose and weapon grip as in a run)
 * on a slowly turning stand, drawn by its own small renderer into a canvas the menu hosts.
 * The menu rebuilds its HTML on every change, so the canvas lives here and is re-attached
 * to each new host instead of being recreated (one WebGL context for the whole session).
 */
export class HeroPreview {
  readonly canvas = document.createElement('canvas');
  private readonly renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, stencil: true });
  /** The same dark rim the hero wears in a run (Player meshes already join the outline layer). */
  private readonly outline = new OutlinePass();
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  /** Turned by dragging, and slowly on its own while left alone. */
  private readonly stand = new THREE.Group();
  private hero: Player | null = null;
  private weapon: WeaponId | null = null;
  private raf = 0;
  private last = 0;
  private dragX: number | null = null;
  /** Seconds since the last drag; the idle spin eases back in after a pause. */
  private idle = 10;
  private readonly sizer = new ResizeObserver(() => this.resize());

  constructor() {
    this.canvas.className = 'hero-canvas';
    this.renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    this.scene.add(this.stand);
    this.scene.add(new THREE.HemisphereLight(0xc8d8ff, 0x2a2018, 1.4));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(2, 4, 3);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x8fe8ff, 1.6);
    rim.position.set(-3, 2, -3);
    this.scene.add(rim);
    // A faint disc to stand on, so the figure doesn't float.
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(0.62, 48),
      new THREE.MeshBasicMaterial({ color: 0xa8ecff, transparent: true, opacity: 0.08, depthWrite: false }),
    );
    disc.rotation.x = -Math.PI / 2;
    this.scene.add(disc);
    this.stand.rotation.y = -0.5;
    this.camera.position.set(0, 1.0, 3.7);
    this.camera.lookAt(0, 0.72, 0);

    this.canvas.addEventListener('pointerdown', (e) => {
      this.dragX = e.clientX;
      this.canvas.setPointerCapture(e.pointerId);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (this.dragX === null) return;
      this.stand.rotation.y += (e.clientX - this.dragX) * 0.012;
      this.dragX = e.clientX;
      this.idle = 0;
    });
    const end = () => { this.dragX = null; };
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
  }

  /** Put the canvas in `host` (the hero stage on the Hero or Play tab) and start drawing. */
  attach(host: HTMLElement, weapon: WeaponId): void {
    if (this.canvas.parentElement !== host) {
      host.appendChild(this.canvas);
      this.sizer.disconnect();
      this.sizer.observe(host);
    }
    if (weapon !== this.weapon) this.setHero(weapon);
    this.resize();
    if (!this.raf) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.frame);
    }
  }

  /** Stop drawing while the menu is hidden. */
  detach(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.sizer.disconnect();
    this.canvas.remove();
  }

  private setHero(weapon: WeaponId): void {
    if (this.hero) this.stand.remove(this.hero.mesh);
    this.hero = new Player(weapon);
    this.weapon = weapon;
    this.stand.add(this.hero.mesh);
  }

  private resize(): void {
    const host = this.canvas.parentElement;
    if (!host) return;
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private frame = (now: number): void => {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.idle += dt;
    if (this.dragX === null) this.stand.rotation.y += dt * 0.35 * Math.min(1, Math.max(0, this.idle - 1.5));
    this.hero?.updateVisual(dt, false);
    this.renderer.render(this.scene, this.camera);
    // ~2 CSS px wide, so it reads like the run's one-game-pixel rim at this larger size.
    this.outline.render(this.renderer, this.scene, this.camera, Math.max(1, Math.round(2 * this.renderer.getPixelRatio())));
    this.raf = requestAnimationFrame(this.frame);
  };
}
