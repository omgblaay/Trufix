import '@fontsource/inter/400.css';
import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import './style.css';
import './showcase.css';
import { Game } from './game';
import { WEAPONS, ENEMIES, type WeaponId, type EnemyKind } from './config';
import { AURA_INFO, type AuraId } from './auras';

/**
 * Showcase page: the real game in lab mode, with a panel to switch weapons and
 * levels, toggle passive auras and auto-weapons, place training dummies and fire
 * every one-off effect. Opened at /showcase.html.
 */
const game = new Game({ lab: true });
if (import.meta.env.DEV) (window as unknown as { game: Game }).game = game;

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const AURA_COLOR: Record<AuraId, number> = { bullets: 0xffd166, slow: 0x9fe6ff, bats: 0xff2a55 };
const state = { weapon: 'sword' as WeaponId, level: 1, auras: new Set<AuraId>(), autos: new Set<WeaponId>() };

const panel = document.getElementById('lab')!;
const btn = (act: string, label: string, on = false, color?: number) =>
  `<button data-act="${act}" class="${on ? 'on' : ''}" ${color !== undefined ? `style="--c:${hex(color)}"` : ''}>${color !== undefined ? '<i></i>' : ''}${label}</button>`;

function render(): void {
  const weapons = Object.values(WEAPONS).map((w) => btn(`weapon:${w.id}`, w.name, w.id === state.weapon, w.color)).join('');
  const levels = [1, 2, 3, 4, 5].map((n) => btn(`level:${n}`, `Lv ${n}`, n === state.level)).join('');
  const auras = (Object.keys(AURA_INFO) as AuraId[]).map((id) => btn(`aura:${id}`, AURA_INFO[id].name, state.auras.has(id), AURA_COLOR[id])).join('');
  const autos = Object.values(WEAPONS).filter((w) => w.id !== state.weapon).map((w) => btn(`auto:${w.id}`, w.name, state.autos.has(w.id), w.color)).join('');
  const foes = (Object.keys(ENEMIES) as EnemyKind[]).map((k) => btn(`spawn:${k}`, ENEMIES[k].name, false, ENEMIES[k].color)).join('');
  const fx = Game.LAB_FX.map((f) => btn(`fx:${f}`, f.replace('-', ' '))).join('');
  panel.innerHTML = `
    <h2>Showcase</h2>
    <p class="hint">WASD move · mouse aim · click attack · Space dash</p>
    <h3>Weapon</h3><div class="grid">${weapons}</div>
    <div class="row lv">${levels}</div>
    <div class="row">${btn('autofire', `Auto-fire ${game.labAuto ? 'on' : 'off'}`, game.labAuto)}</div>
    <h3>Passives</h3><div class="grid">${auras}</div>
    <h3>Dummies</h3><div class="grid">${foes}${btn('elite', 'Elite grunt', false, 0xffd23f)}${btn('ring', 'Ring of 8')}</div>
    <div class="row">
      ${btn('clear', 'Clear all')}
      ${btn('immortal', `Immortal ${game.labImmortal ? 'on' : 'off'}`, game.labImmortal)}
      ${btn('move', `Foes move ${game.gmFrozen ? 'off' : 'on'}`, !game.gmFrozen)}
    </div>
    <h3>Effects</h3><div class="grid">${fx}</div>
    <h3>Auto-weapons</h3><div class="grid">${autos}</div>`;
}

panel.addEventListener('click', (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLElement>('button[data-act]');
  if (!b) return;
  const [cmd, arg] = b.dataset.act!.split(':');
  switch (cmd) {
    case 'weapon': {
      state.weapon = arg as WeaponId;
      game.labWeapon(state.weapon, state.level);
      // A new hero has no auto-weapons; give back the ones still picked (never the new main one).
      state.autos.delete(state.weapon);
      for (const id of state.autos) game.gmToggleWeapon(id);
      break;
    }
    case 'level': state.level = Number(arg); game.gmSetWeaponLevel(state.weapon, state.level); break;
    case 'autofire': game.labAuto = !game.labAuto; break;
    case 'aura': {
      const id = arg as AuraId, on = !state.auras.has(id);
      if (on) state.auras.add(id); else state.auras.delete(id);
      game.labAura(id, on);
      break;
    }
    case 'auto': {
      const id = arg as WeaponId;
      if (state.autos.has(id)) state.autos.delete(id); else state.autos.add(id);
      game.gmToggleWeapon(id);
      break;
    }
    case 'spawn': game.labSpawn(arg as EnemyKind); break;
    case 'elite': game.labSpawn('grunt', true); break;
    case 'ring': game.labRing('grunt', 8); break;
    case 'clear': game.labClear(); break;
    case 'immortal': game.labImmortal = !game.labImmortal; break;
    case 'move': game.gmFrozen = !game.gmFrozen; break;
    case 'fx': game.labFx(arg as (typeof Game.LAB_FX)[number]); break;
  }
  b.blur(); // keep Space for dashing, not re-pressing the button
  render();
});

render();
