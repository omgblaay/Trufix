import { TouchControls } from './touch';

/** Which device last drove the aim: the mouse cursor, or a stick (gamepad or on-screen). */
export type AimDevice = 'mouse' | 'stick';

/** Stick push (0..1) past which the aim stick also attacks. */
export const AIM_FIRE = 0.35;

// Standard Gamepad mapping → the keys the game already listens for.
// A / LB dash, X / RB spell, Start pause, Back inventory, Y reroll, D-pad ←↑→ pick a card, B closes overlays.
const PAD_KEYS: Record<number, string> = {
  0: ' ', 4: ' ',
  2: 'q', 5: 'q',
  9: 'escape',
  8: 'i',
  3: 'r',
  1: 'back',
  14: '1', 12: '2', 15: '3',
};
const PAD_TRIGGER = 7; // RT: fire toward the current aim

/**
 * Shapes a raw stick reading (each axis −1..1, y down) into the value the game
 * uses: magnitude 0..1, direction preserved.
 */
export function shapeStick(x: number, y: number): { x: number; y: number } {
  // TODO(human): dead zone + response curve.
  return { x, y };
}

export class Input {
  readonly keys = new Set<string>();
  private readonly pressed = new Set<string>();
  mouseX = innerWidth / 2;
  mouseY = innerHeight / 2;
  mouseDown = false;

  /** Analog move from a stick, screen space (x right, y down), magnitude ≤ 1. */
  moveX = 0;
  moveY = 0;
  /** Aim stick direction (unit, screen space) and whether it is pushed far enough to attack. */
  aimX = 0;
  aimY = -1;
  aimActive = false;
  /** Gamepad trigger held: attack toward the last aim. */
  padFire = false;
  aimDevice: AimDevice = 'mouse';

  readonly touch: TouchControls | null;
  private padPrev: boolean[] = [];

  constructor(canvas: HTMLCanvasElement) {
    addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (!this.keys.has(k)) this.pressed.add(k);
      this.keys.add(k);
      if (k === ' ' || k === 'tab' || k.startsWith('arrow')) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    addEventListener('blur', () => {
      this.keys.clear();
      this.mouseDown = false;
    });
    // Pointer events with a type check: taps also fire emulated mouse events, which must not steal the aim.
    addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      if (Math.abs(e.clientX - this.mouseX) + Math.abs(e.clientY - this.mouseY) > 2) this.aimDevice = 'mouse';
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
    });
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse') return;
      this.aimDevice = 'mouse';
      if (e.button === 0) this.mouseDown = true;
      if (e.button === 2) this.pressed.add('mouse2'); // right click: consume('mouse2')
    });
    addEventListener('pointerup', (e) => {
      if (e.pointerType === 'mouse' && e.button === 0) this.mouseDown = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window ? new TouchControls(this) : null;
  }

  /** Queues a one-shot key press, as if the key went down this frame (gamepad buttons, touch buttons). */
  press(key: string): void {
    this.pressed.add(key);
  }

  /** Reads gamepads and touch sticks. Call once at the top of every frame. */
  poll(): void {
    let mx = 0, my = 0, ax = 0, ay = 0, fire = false;
    const pad = navigator.getGamepads?.().find((g) => g?.connected && g.mapping === 'standard') ?? null;
    if (pad) {
      const l = shapeStick(pad.axes[0] ?? 0, pad.axes[1] ?? 0);
      const r = shapeStick(pad.axes[2] ?? 0, pad.axes[3] ?? 0);
      mx = l.x; my = l.y; ax = r.x; ay = r.y;
      fire = (pad.buttons[PAD_TRIGGER]?.value ?? 0) > 0.4;
      pad.buttons.forEach((b, i) => {
        const k = PAD_KEYS[i];
        if (k && b.pressed && !this.padPrev[i]) this.press(k);
        this.padPrev[i] = b.pressed;
      });
    } else this.padPrev.length = 0;

    // On-screen sticks win over a resting gamepad.
    if (this.touch) {
      const t = this.touch;
      if (t.move.active) { const s = shapeStick(t.move.x, t.move.y); mx = s.x; my = s.y; }
      if (t.aim.active) { const s = shapeStick(t.aim.x, t.aim.y); ax = s.x; ay = s.y; }
    }

    this.moveX = mx;
    this.moveY = my;
    this.padFire = fire;
    const am = Math.hypot(ax, ay);
    this.aimActive = am >= AIM_FIRE;
    if (am > 0.15) {
      this.aimX = ax / am;
      this.aimY = ay / am;
      this.aimDevice = 'stick';
    }
    if (fire || Math.hypot(mx, my) > 0.15) {
      if (this.aimDevice === 'mouse' && pad && !this.mouseDown) this.aimDevice = 'stick';
    }
  }

  /** True once per physical key press. */
  consume(key: string): boolean {
    const had = this.pressed.has(key);
    this.pressed.delete(key);
    return had;
  }

  down(...keys: string[]): boolean {
    return keys.some((k) => this.keys.has(k));
  }

  endFrame(): void {
    this.pressed.clear();
  }
}
