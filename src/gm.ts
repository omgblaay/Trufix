import { WEAPONS, WEAPON_MAX_LEVEL, type WeaponId } from './config';
import { CARDS } from './cards';
import type { Player, Stats } from './player';

/** What the game master panel needs from the game. Kept narrow so gm.ts never reaches into Game's internals. */
export interface GmHost {
  readonly player: Player;
  gmFrozen: boolean;
  gmGod: boolean;
  gmInfo(): { gems: number; pending: number; phase: string; foes: number };
  gmAddLevels(n: number, withCards: boolean): void;
  gmAddXp(n: number): void;
  gmAddGems(n: number): void;
  gmGiveCard(id: string): void;
  gmToggleWeapon(id: WeaponId): void;
  gmSetWeaponLevel(id: WeaponId, level: number): void;
  gmAction(a: GmAction): void;
}

export type GmAction = 'heal' | 'killAll' | 'boss' | 'elite' | 'nextStage' | 'loot' | 'legendary';

/** [stat, label, step, decimals, minimum]. Percent stats are stored as fractions and shown ×100. */
const STATS: [keyof Stats, string, number, number, number][] = [
  ['maxHp', 'Max HP', 25, 0, 1],
  ['armor', 'Armor', 5, 0, 0],
  ['damageMult', 'Damage ×', 0.25, 2, 0.05],
  ['moveSpeed', 'Move speed', 0.5, 1, 0.5],
  ['critChance', 'Crit chance', 0.05, 2, 0],
  ['critMult', 'Crit damage ×', 0.25, 2, 1],
  ['lifesteal', 'Lifesteal', 0.02, 2, 0],
  ['regen', 'Regen /s', 1, 0, 0],
  ['pickupRadius', 'Pickup radius', 1, 1, 0.5],
  ['xpMult', 'XP ×', 0.25, 2, 0],
  ['dashCooldown', 'Dash cooldown', 0.1, 2, 0.05],
];

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

export class GameMaster {
  private readonly panel = document.createElement('aside');
  private readonly badge = document.createElement('div');
  open = false;

  constructor(private readonly host: GmHost, private readonly onChange: () => void, private readonly onClose: () => void) {
    this.panel.id = 'gm';
    this.panel.className = 'hidden';
    this.badge.id = 'gm-badge';
    this.badge.className = 'hidden';
    document.body.append(this.panel, this.badge);
    this.panel.addEventListener('click', (ev) => this.onClick(ev));
  }

  show(): void {
    this.open = true;
    this.render();
    this.panel.classList.remove('hidden');
  }

  hide(): void {
    this.open = false;
    this.panel.classList.add('hidden');
  }

  /** Small always-on-top marker so a frozen world is never mistaken for a bug. */
  syncBadge(playing: boolean): void {
    const h = this.host;
    const on = playing && (h.gmFrozen || h.gmGod);
    this.badge.classList.toggle('hidden', !on);
    if (on) this.badge.textContent = [h.gmFrozen && 'FROZEN · J', h.gmGod && 'GOD MODE'].filter(Boolean).join('  ·  ');
  }

  private onClick(ev: MouseEvent): void {
    const b = (ev.target as HTMLElement).closest<HTMLElement>('button[data-gm]');
    if (!b) return;
    const h = this.host, p = h.player;
    const [cmd, arg, val] = b.dataset.gm!.split(':');
    switch (cmd) {
      case 'close': this.onClose(); return;
      case 'freeze': h.gmFrozen = !h.gmFrozen; break;
      case 'god': h.gmGod = !h.gmGod; break;
      case 'lv': h.gmAddLevels(Number(arg), val === 'cards'); break;
      case 'xp': h.gmAddXp(Number(arg)); break;
      case 'gems': h.gmAddGems(Number(arg)); break;
      case 'card': h.gmGiveCard(arg); break;
      case 'wpn': h.gmToggleWeapon(arg as WeaponId); break;
      case 'wlv': h.gmSetWeaponLevel(arg as WeaponId, p.levelOf(WEAPONS[arg as WeaponId]) + Number(val)); break;
      case 'act': h.gmAction(arg as GmAction); break;
      case 'stat': {
        const row = STATS.find((s) => s[0] === arg)!;
        const next = p.stats[row[0]] + row[2] * Number(val);
        p.stats[row[0]] = Math.max(row[4], Math.round(next * 1000) / 1000);
        p.hp = Math.min(p.hp, p.stats.maxHp);
        break;
      }
    }
    this.onChange();
    this.render();
  }

  private render(): void {
    const h = this.host, p = h.player, info = h.gmInfo();
    const btn = (gm: string, label: string, cls = '') => `<button data-gm="${gm}" class="${cls}">${label}</button>`;

    const stats = STATS.map(([k, label, , dec]) => `
      <div class="gm-row"><span>${label}</span><b>${p.stats[k].toFixed(dec)}</b>
        ${btn(`stat:${k}:-1`, '−')}${btn(`stat:${k}:1`, '+')}</div>`).join('');

    const weapons = Object.values(WEAPONS).map((w) => {
      const owned = p.owns(w.id), main = w.id === p.weapon.id, lv = p.levelOf(w);
      const ctl = owned
        ? `${btn(`wlv:${w.id}:-1`, '−')}<b>Lv ${lv}/${WEAPON_MAX_LEVEL}</b>${btn(`wlv:${w.id}:1`, '+')}${main ? '<em>main</em>' : btn(`wpn:${w.id}`, 'Drop', 'ghost-sm')}`
        : btn(`wpn:${w.id}`, 'Add', 'ghost-sm');
      return `<div class="gm-row wpn ${owned ? 'own' : ''}" style="--c:${hex(w.color)}"><span>${w.name}</span>${ctl}</div>`;
    }).join('');

    const cards = CARDS.map((c) => {
      const n = p.cardStacks.get(c.id) ?? 0, full = n >= c.maxStacks;
      return `<button data-gm="card:${c.id}" class="gm-card ${c.rarity} ${full ? 'full' : ''}" ${full ? 'disabled' : ''} title="${c.desc}">${c.name} <i>${n}/${c.maxStacks}</i></button>`;
    }).join('');

    this.panel.innerHTML = `
      <header><h2>Game master</h2>${btn('close', '✕ K', 'ghost-sm')}</header>
      <div class="gm-toggles">
        ${btn('freeze', `Freeze world ${h.gmFrozen ? 'ON' : 'off'}`, h.gmFrozen ? 'on' : '')}
        ${btn('god', `God mode ${h.gmGod ? 'ON' : 'off'}`, h.gmGod ? 'on' : '')}
      </div>
      <h3>Progress</h3>
      <div class="gm-row"><span>Level</span><b>${p.level}</b>${btn('lv:-1:silent', '−')}${btn('lv:1:silent', '+')}${btn('lv:1:cards', '+1 card', 'ghost-sm')}${btn('lv:5:cards', '+5 cards', 'ghost-sm')}</div>
      <div class="gm-row"><span>XP</span><b>${Math.floor(p.xp)}</b>${btn('xp:50', '+50', 'ghost-sm')}${btn('xp:500', '+500', 'ghost-sm')}</div>
      <div class="gm-row"><span>Coins</span><b>${info.gems}</b>${btn('gems:10', '+10', 'ghost-sm')}${btn('gems:100', '+100', 'ghost-sm')}</div>
      <p class="gm-note">${info.pending ? `${info.pending} card pick${info.pending > 1 ? 's' : ''} open when you close this.` : ''}</p>
      <h3>World <small>${info.phase} · ${info.foes} foes</small></h3>
      <div class="gm-actions">
        ${btn('act:heal', 'Full heal')}${btn('act:killAll', 'Kill all')}${btn('act:elite', 'Spawn elite')}
        ${btn('act:boss', 'Spawn boss')}${btn('act:nextStage', 'Next stage')}
        ${btn('act:loot', 'Drop 4 items')}${btn('act:legendary', 'Drop legendary')}
      </div>
      <h3>Stats</h3>${stats}
      <h3>Weapons</h3>${weapons}
      <h3>Cards</h3><div class="gm-cards">${cards}</div>`;
  }
}
