import type { Input } from './input';
import { icon } from './icons';

/** How far (px) the thumb travels from the stick's center to full push. */
const RADIUS = 56;

/** A floating thumbstick: appears where the thumb lands, reads its offset from there. */
export class Stick {
  active = false;
  x = 0;
  y = 0;
  private id = -1;
  private ox = 0;
  private oy = 0;
  readonly el: HTMLElement;
  private readonly knob: HTMLElement;

  constructor(cls: string) {
    this.el = document.createElement('div');
    this.el.className = `stick ${cls}`;
    this.knob = document.createElement('i');
    this.el.appendChild(this.knob);
  }

  owns(id: number): boolean {
    return this.id === id;
  }

  start(e: PointerEvent): void {
    this.id = e.pointerId;
    this.ox = e.clientX;
    this.oy = e.clientY;
    this.active = true;
    this.x = this.y = 0;
    this.el.style.translate = `${this.ox}px ${this.oy}px`;
    this.el.classList.add('on');
    this.knob.style.translate = '0 0';
  }

  move(e: PointerEvent): void {
    let dx = e.clientX - this.ox, dy = e.clientY - this.oy;
    const l = Math.hypot(dx, dy);
    if (l > RADIUS) {
      // Drag the base along behind the thumb, so reversing direction is instant instead of crossing the whole ring.
      this.ox += dx * (1 - RADIUS / l);
      this.oy += dy * (1 - RADIUS / l);
      dx *= RADIUS / l;
      dy *= RADIUS / l;
      this.el.style.translate = `${this.ox}px ${this.oy}px`;
    }
    this.x = dx / RADIUS;
    this.y = dy / RADIUS;
    this.knob.style.translate = `${dx}px ${dy}px`;
  }

  end(): void {
    this.id = -1;
    this.active = false;
    this.x = this.y = 0;
    this.el.classList.remove('on');
  }
}

/**
 * Twin-stick touch layer: the left half of the screen moves, the right half aims
 * (and attacks while pushed). Buttons for dash, spell, bag and pause.
 */
export class TouchControls {
  readonly move = new Stick('move');
  readonly aim = new Stick('aim');
  private readonly root: HTMLElement;
  private shown = false;

  constructor(input: Input) {
    document.body.classList.add('touch');
    const root = (this.root = document.createElement('div'));
    root.id = 'touch';
    root.className = 'hidden';
    root.append(this.move.el, this.aim.el);

    const btn = (cls: string, key: string, html: string) => {
      const b = document.createElement('button');
      b.className = `tb ${cls}`;
      b.innerHTML = html;
      b.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        e.preventDefault();
        input.press(key);
        b.classList.add('down');
      });
      const up = () => b.classList.remove('down');
      b.addEventListener('pointerup', up);
      b.addEventListener('pointercancel', up);
      root.appendChild(b);
    };
    btn('tb-pause', 'escape', '<b>II</b>');
    btn('tb-bag', 'i', '<b>Bag</b>');
    btn('tb-spell', 'q', '<b>✦</b>');
    btn('tb-dash', ' ', icon('boot', '#8fb4ff', 30));

    root.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const s = e.clientX < innerWidth / 2 ? this.move : this.aim;
      if (s.active) return; // a second finger on the same side is ignored
      s.start(e);
      try { root.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
    });
    root.addEventListener('pointermove', (e) => {
      for (const s of [this.move, this.aim]) if (s.owns(e.pointerId)) s.move(e);
    });
    const end = (e: PointerEvent) => {
      for (const s of [this.move, this.aim]) if (s.owns(e.pointerId)) s.end();
    };
    root.addEventListener('pointerup', end);
    root.addEventListener('pointercancel', end);
    document.body.appendChild(root);

    // Phones: go fullscreen and pin landscape on the first tap (both need a user gesture; both may be refused).
    addEventListener(
      'pointerup',
      () => {
        const d = document.documentElement;
        if (!document.fullscreenElement && d.requestFullscreen)
          d.requestFullscreen({ navigationUI: 'hide' })
            .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape'))
            .catch(() => {});
      },
      { once: true },
    );
  }

  /** Shown only while playing; hiding releases any held stick so nothing sticks across menus. */
  setVisible(on: boolean): void {
    if (on === this.shown) return;
    this.shown = on;
    this.root.classList.toggle('hidden', !on);
    if (!on) {
      this.move.end();
      this.aim.end();
    }
  }
}
