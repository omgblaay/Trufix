/**
 * Player-centred radar drawn on a small 2D canvas. It shows only what is
 * near (RANGE world units), not the map: regular foes inside the range as
 * dots, while elites, the boss, totems and the portal are pinned to the edge
 * when they are farther out so you always know which way they lie.
 */
export interface RadarBlip {
  x: number;
  z: number;
  kind: 'foe' | 'elite' | 'boss' | 'totem' | 'shrine' | 'portal' | 'portalSealed';
  /** Height above the player in tiers; foes on other tiers are drawn hollow. */
  dy?: number;
}

const RANGE = 20;
/** Corner radius in CSS px; keep in step with #radar's border-radius. */
const CORNER = 14;
const COLORS: Record<RadarBlip['kind'], string> = {
  foe: '#ff5a4a',
  elite: '#ffd23f',
  boss: '#c56bff',
  totem: '#5cff8a',
  shrine: '#c792ff',
  portal: '#7fe9ff',
  portalSealed: '#6b7080',
};

export class Radar {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly size: number;
  private t = 0;

  /**
   * @param rightX,rightZ ground direction that points to the right on screen.
   * The radar is turned to match the isometric camera, so "up" on the radar is
   * "up" on screen.
   */
  constructor(private readonly canvas: HTMLCanvasElement, private readonly rightX: number, private readonly rightZ: number) {
    const dpr = Math.min(2, devicePixelRatio || 1);
    this.size = canvas.clientWidth || 150;
    canvas.width = canvas.height = Math.round(this.size * dpr);
    this.ctx = canvas.getContext('2d')!;
    this.ctx.scale(dpr, dpr);
  }

  draw(dt: number, px: number, pz: number, aimX: number, aimZ: number, blips: readonly RadarBlip[]): void {
    this.t += dt;
    const c = this.ctx, s = this.size, r = s / 2, k = (r - 8) / RANGE;
    // Screen up on the ground is the right vector turned 90°: right (1,-1)/√2 → up (-1,-1)/√2.
    const upX = this.rightZ, upZ = -this.rightX;
    const toScreen = (dx: number, dz: number): [number, number] => [
      (dx * this.rightX + dz * this.rightZ) * k,
      -(dx * upX + dz * upZ) * k,
    ];

    c.clearRect(0, 0, s, s);
    c.save();
    c.translate(r, r);

    // Body: a plain rounded square, no rings or sweep.
    c.fillStyle = 'rgba(6, 10, 14, 0.72)';
    c.beginPath(); c.roundRect(-r + 0.5, -r + 0.5, s - 1, s - 1, CORNER); c.fill();
    c.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    c.lineWidth = 1;
    c.stroke();

    // Draw far-to-important so the boss and totems sit on top of the crowd.
    const order: RadarBlip['kind'][] = ['foe', 'elite', 'totem', 'shrine', 'portalSealed', 'portal', 'boss'];
    const pulse = 0.5 + Math.sin(this.t * 6) * 0.5;
    for (const kind of order) {
      c.fillStyle = c.strokeStyle = COLORS[kind];
      for (const b of blips) {
        if (b.kind !== kind) continue;
        let [x, y] = toScreen(b.x - px, b.z - pz);
        // Square range: the farther axis decides whether a blip is off the edge.
        const d = Math.max(Math.abs(x), Math.abs(y)), edge = r - 7;
        if (d > edge) {
          if (kind === 'foe') continue; // ordinary foes beyond range stay hidden
          x *= edge / d; y *= edge / d;
          c.globalAlpha = 0.55 + 0.45 * pulse;
        } else c.globalAlpha = 1;
        this.blip(c, kind, x, y, (b.dy ?? 0) !== 0);
      }
    }
    c.globalAlpha = 1;

    // Player arrow, pointing where they aim.
    const [ax, ay] = toScreen(aimX, aimZ);
    const ang = Math.atan2(ay, ax);
    c.rotate(ang);
    c.fillStyle = '#ffffff';
    c.beginPath(); c.moveTo(6, 0); c.lineTo(-4, -4); c.lineTo(-2, 0); c.lineTo(-4, 4); c.closePath(); c.fill();
    c.restore();
  }

  private blip(c: CanvasRenderingContext2D, kind: RadarBlip['kind'], x: number, y: number, otherTier: boolean): void {
    c.beginPath();
    switch (kind) {
      case 'foe':
        c.arc(x, y, 2, 0, Math.PI * 2);
        if (otherTier) { c.lineWidth = 1; c.stroke(); } else c.fill();
        return;
      case 'elite':
        c.rect(x - 3, y - 3, 6, 6);
        c.fill();
        return;
      case 'boss':
        c.moveTo(x, y - 6); c.lineTo(x + 6, y); c.lineTo(x, y + 6); c.lineTo(x - 6, y); c.closePath();
        c.fill();
        return;
      case 'totem':
        c.rect(x - 1.5, y - 5, 3, 10);
        c.rect(x - 5, y - 1.5, 10, 3);
        c.fill();
        return;
      case 'shrine':
        c.moveTo(x, y - 5); c.lineTo(x + 4, y); c.lineTo(x, y + 5); c.lineTo(x - 4, y); c.closePath();
        c.lineWidth = 2;
        c.stroke();
        return;
      case 'portal':
      case 'portalSealed':
        c.lineWidth = 2;
        c.arc(x, y, 4.5, 0, Math.PI * 2);
        c.stroke();
        return;
    }
  }
}
