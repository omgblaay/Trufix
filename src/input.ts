export class Input {
  readonly keys = new Set<string>();
  private readonly pressed = new Set<string>();
  mouseX = innerWidth / 2;
  mouseY = innerHeight / 2;
  mouseDown = false;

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
    addEventListener('mousemove', (e) => {
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
    });
    canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) this.mouseDown = true;
      if (e.button === 2) this.pressed.add('mouse2'); // right click: consume('mouse2')
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseDown = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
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
