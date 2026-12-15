/**
 * Hover tooltips for the HUD and for things in the world (chests, pickups, shrines, foes...).
 *
 * The HUD is `pointer-events: none` so it never eats a click meant for the canvas, which also means
 * the browser never fires hover on it and native `title` tooltips never show. So hit testing is done
 * by hand: HUD elements by their client rects, world objects by projecting them to the screen.
 */
import * as THREE from 'three';

export interface Tip {
  name: string;
  desc?: string;
  /** Accent colour for the name (CSS). */
  color?: string;
}

/** A world thing the cursor can rest on. */
export interface WorldTarget {
  /** Stable identity (the chest, the foe...): targets are rebuilt every frame, so this is what "same target" means. */
  id: object;
  /** World point to project; usually the middle of the object, not its feet. */
  pos: THREE.Vector3;
  /** Hover reach in world units, roughly the object's half-width. */
  radius: number;
  /** Lazily built: only the winner's tip is made. */
  tip: () => Tip;
  /** Bigger wins ties when targets overlap (an elite in front of a coin should not hide the chest). */
  priority?: number;
}

/** Static HUD copy, keyed by element id (or by `data-tip` on menu / inventory elements). A `title` on the element is appended as a live detail line. */
const HUD_TIPS: Record<string, Tip> = {
  'hp-lvl': { name: 'Level', desc: 'Your level this run. Every level-up offers a card pick.', color: '#ffcf5a' },
  hp: { name: 'Health', desc: 'Hit 0 and the run ends. Red orbs and green totems heal.', color: '#ff4d6d' },
  'lvl-bar': { name: 'Experience', desc: 'Fills from blue orbs foes drop. Full bar: level up.', color: '#4fc3ff' },
  coins: { name: 'Coins', desc: 'Run currency for opening chests. Lost when the run ends.', color: '#ffc84a' },
  'chest-price': { name: 'Next chest', desc: 'What the next chest costs. ✓: you can open one now. Each chest opened raises the price.', color: '#ffc84a' },
  diamonds: { name: 'Diamonds', desc: 'Kept between runs. Rare from foes, sure from elites and bosses, and disenchanting gear gives some.\nSpent at the Forge: craft, upgrade, enchant and temper gear.', color: '#7fe9ff' },
  metal: { name: 'Metal', desc: 'Kept between runs. Only disenchanting gear gives it.\nSpent at the Forge: craft, upgrade, enchant and temper gear.', color: '#c9d3e6' },
  tempers: { name: 'Tempers', desc: 'One for each first clear of a level on a difficulty.\nSpent at the Forge to raise a weapon\'s tier.', color: '#ffcf5a' },
  'hp-spell': { name: 'Spell', desc: 'Your active spell. Cast with RMB or Q.', color: '#e4c8ff' },
  spell: { name: 'Spell cooldown', desc: 'Ready when the bar is full. Cast with RMB or Q.', color: '#e4c8ff' },
  bag: { name: 'Bag', desc: 'Gear picked up this run. Open with I or Tab; a full bag leaves drops on the floor.' },
  dash: { name: 'Dash', desc: 'Space or Shift: a quick burst through foes. The bar shows the cooldown.', color: '#8fb4ff' },
  momentum: { name: 'Momentum', desc: 'Builds while you keep moving: more speed and damage. Standing still bleeds it.', color: '#ffcf5a' },
  'map-text': { name: 'Level', desc: 'Where you are and on which difficulty.' },
  'stage-pips': { name: 'Stages', desc: 'Stages in this level. Clear one and walk into the portal to go on.' },
  foes: { name: 'Foes left', desc: 'Kill them all to open the stage portal.', color: '#ff6b6b' },
  radar: { name: 'Radar', desc: 'Nearby foes, chests, shrines, totems and the portal, seen from above.' },
  boss: { name: 'Boss', desc: 'Kill it to unseal the portal. Its loot chest opens for free.', color: '#ff6b6b' },
};

/** Gap between cursor and tooltip, px. */
const OFFSET = 16;
/** Cursor must rest on the same target this long before the tip shows, so sweeping the aim doesn't flicker. */
const DELAY = 0.06;

const v = new THREE.Vector3();

export class HoverTip {
  private readonly el = document.createElement('div');
  private key: unknown = null;
  private held = 0;
  private shown = false;

  constructor() {
    this.el.id = 'hover-tip';
    this.el.className = 'hidden';
    document.body.appendChild(this.el);
  }

  /**
   * Call once per frame while playing. HUD beats world: the HUD is drawn on top.
   * @param world candidates, already filtered to things worth naming
   */
  update(dt: number, mx: number, my: number, camera: THREE.Camera, world: readonly WorldTarget[], pxPerUnit: number): void {
    let key: unknown = null;
    let tip: Tip | null = null;

    const hud = this.hudAt(mx, my);
    if (hud) { key = hud; tip = this.hudTip(hud); }
    else {
      const t = this.worldAt(mx, my, camera, world, pxPerUnit);
      if (t) { key = t.id; tip = t.tip(); }
    }

    this.show(dt, key, tip, mx, my);
  }

  /**
   * Call once per frame on the menu and the inventory. Those screens take the mouse, so the element under the
   * cursor is just elementFromPoint; anything inside a `[data-tip]` with copy in HUD_TIPS gets the same tooltip.
   */
  updateScreens(dt: number, mx: number, my: number): void {
    const e = document.elementFromPoint(mx, my)?.closest<HTMLElement>('[data-tip]') ?? null;
    const tip = e ? HUD_TIPS[e.dataset.tip!] ?? null : null;
    this.show(dt, tip ? e : null, tip, mx, my);
  }

  private show(dt: number, key: unknown, tip: Tip | null, mx: number, my: number): void {
    // Already showing a tip: hop straight to the next target instead of waiting again.
    if (key !== this.key) { this.key = key; this.held = this.shown && key ? DELAY : 0; }
    else this.held += dt;

    if (!tip || this.held < DELAY) { this.hide(); return; }
    this.render(tip);
    this.place(mx, my);
  }

  hide(): void {
    if (!this.shown) return;
    this.shown = false;
    this.el.classList.add('hidden');
  }

  /** Innermost visible HUD element under the cursor that has copy (an id in HUD_TIPS, or a title). */
  private hudAt(x: number, y: number): HTMLElement | null {
    let best: HTMLElement | null = null;
    let bestArea = Infinity;
    const els = document.querySelectorAll<HTMLElement>('#hud [id], #hud [title]');
    for (const e of els) {
      if (!HUD_TIPS[e.id] && !e.title) continue;
      const r = e.getBoundingClientRect();
      // Hidden elements (display:none here or above) have an empty rect, so this also skips them.
      if (!r.width || x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
      const area = r.width * r.height;
      if (area < bestArea) { best = e; bestArea = area; }
    }
    return best;
  }

  private hudTip(e: HTMLElement): Tip {
    const base = HUD_TIPS[e.id];
    if (!base) return { name: e.title }; // sheet rows etc.: the title already says it all
    // Live detail from the element's title, when it adds something (chest-price: "3 more coins to open a chest").
    return e.title && e.title !== base.name ? { ...base, desc: `${base.desc ?? ''}\n${e.title}`.trim() } : base;
  }

  /** Closest target whose projected disc holds the cursor; ties go to priority. */
  private worldAt(x: number, y: number, camera: THREE.Camera, world: readonly WorldTarget[], pxPerUnit: number): WorldTarget | null {
    let best: WorldTarget | null = null;
    let bestScore = Infinity;
    for (const t of world) {
      v.copy(t.pos).project(camera);
      if (v.z > 1) continue; // behind the camera
      const sx = (v.x + 1) * 0.5 * innerWidth;
      const sy = (1 - v.y) * 0.5 * innerHeight;
      const d = Math.hypot(sx - x, sy - y) / Math.max(10, t.radius * pxPerUnit);
      if (d > 1) continue;
      const score = d - (t.priority ?? 0);
      if (score < bestScore) { best = t; bestScore = score; }
    }
    return best;
  }

  private lastHtml = '';
  private render(tip: Tip): void {
    const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
    const html = `<b${tip.color ? ` style="color:${tip.color}"` : ''}>${esc(tip.name)}</b>`
      + (tip.desc ? tip.desc.split('\n').map((l) => `<p>${esc(l)}</p>`).join('') : '');
    if (html !== this.lastHtml) { this.el.innerHTML = html; this.lastHtml = html; }
    if (!this.shown) { this.shown = true; this.el.classList.remove('hidden'); }
  }

  /** Below-right of the cursor, flipped to stay on screen. */
  private place(x: number, y: number): void {
    const w = this.el.offsetWidth, h = this.el.offsetHeight;
    const left = x + OFFSET + w > innerWidth ? x - OFFSET - w : x + OFFSET;
    const top = y + OFFSET + h > innerHeight ? y - OFFSET - h : y + OFFSET;
    this.el.style.transform = `translate(${Math.max(4, left)}px, ${Math.max(4, top)}px)`;
  }
}
