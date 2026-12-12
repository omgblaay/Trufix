import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import './style.css';
import { hpTickScale, applyHpTicks, MIN_MINOR_GAP_PX, WORLD_MIN_MINOR_GAP_RPX } from './hpTicks';
import { PIXEL_SCALE, VIEW_HEIGHT } from './config';

/**
 * Dev page (/hpticks.html): the real HUD bar markup + CSS at many max-HP values,
 * so the minor/major switch points can be tuned by eye. Not part of the build.
 */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const wIn = $<HTMLInputElement>('w'), gIn = $<HTMLInputElement>('g'), hpIn = $<HTMLInputElement>('hp'), curIn = $<HTMLInputElement>('cur');
const wgIn = $<HTMLInputElement>('wg'), shIn = $<HTMLInputElement>('sh');
gIn.value = String(MIN_MINOR_GAP_PX);
wgIn.value = String(WORLD_MIN_MINOR_GAP_RPX);
shIn.value = String(innerHeight);

/**
 * The world-space bar over the player (game.ts playerBar: 2.2 × 0.22 world units), drawn at
 * render resolution and blown up by PIXEL_SCALE, like the game does. Tick x is
 * rounded to whole render pixels, so it is close to — not identical to — the GPU.
 */
const PLAYER_BAR_W = 2.2, PLAYER_BAR_H = 0.22;
function worldBar(maxHp: number, cur: number, gapRpx: number, screenH: number): { el: HTMLCanvasElement; minor: number; major: number; gap: number } {
  const pxWorld = VIEW_HEIGHT / Math.max(1, Math.round(screenH / PIXEL_SCALE));
  const w = PLAYER_BAR_W / pxWorld, h = Math.max(3, Math.round(PLAYER_BAR_H / pxWorld));
  const s = hpTickScale(maxHp, w, gapRpx);
  const cv = document.createElement('canvas');
  cv.width = Math.round(w) + 2; cv.height = h + 2;
  cv.style.width = `${cv.width * PIXEL_SCALE}px`; cv.style.height = `${cv.height * PIXEL_SCALE}px`;
  cv.style.imageRendering = 'pixelated';
  const g = cv.getContext('2d')!;
  g.fillStyle = 'rgba(0,0,0,0.75)'; g.fillRect(0, 0, cv.width, cv.height);
  const grad = g.createLinearGradient(0, 1, 0, 1 + h);
  grad.addColorStop(0, '#a6f07a'); grad.addColorStop(1, '#2f8f2a');
  g.fillStyle = grad; g.fillRect(1, 1, Math.round(w * cur / 100), h);
  const marks = (step: number, tw: number, frac: number, alpha: number) => {
    g.fillStyle = `rgba(0,0,0,${alpha})`;
    for (let i = 1; i * step < maxHp; i++) g.fillRect(1 + Math.round((i * step / maxHp) * w - tw / 2), 1, tw, Math.max(1, Math.round(h * frac)));
  };
  marks(s.minor, 1, 0.3, 0.4);
  marks(s.major, 2, 0.7, 0.6);
  return { el: cv, minor: s.minor, major: s.major, gap: (s.minor / maxHp) * w };
}

const style = document.createElement('style');
style.textContent = `
  body.hpt { margin: 0; padding: 24px; background: #0a0d0c; color: #cfd8d3; font: 14px/1.4 Inter, system-ui, sans-serif; overflow: auto; height: auto; }
  .hpt header { display: flex; flex-wrap: wrap; gap: 18px; align-items: center; margin-bottom: 18px; position: sticky; top: 0; background: #0a0d0c; padding: 8px 0; z-index: 2; }
  .hpt h1 { font: 700 22px/1 Rajdhani, sans-serif; margin: 0 12px 0 0; }
  .hpt header input[type=number] { width: 80px !important; flex: none; }
  .hpt .row { display: grid; grid-template-columns: 90px auto 150px 1fr; gap: 16px; align-items: center; margin: 10px 0; }
  .hpt .row .meta { color: #8a9a92; font-size: 12px; }
  .hpt .row .meta b { color: #e8f0ea; }
  .hpt .row.flip .lab { color: #ffd166; }
  .hpt .lab { font: 700 18px/1 Rajdhani, sans-serif; text-align: right; }
  .hpt #hp-x { position: relative; height: 30px; background: linear-gradient(#0b1410, #121f18); border: 1px solid rgba(140, 220, 120, 0.28); border-radius: 3px; overflow: hidden; box-shadow: inset 0 1px 4px #000; }
`;
document.head.append(style);

// Sweep: dense around every 10× boundary, plus the custom value on top.
const SWEEP = [50, 100, 150, 200, 250, 300, 350, 400, 500, 600, 800, 1000, 1200, 1500, 2000, 2500, 3000, 4000, 5000, 6000, 8000, 10000, 15000, 25000, 50000];

function bar(maxHp: number, px: number, gap: number, cur: number, prevMinor: number | null, prevWorld: number | null): HTMLElement {
  const row = document.createElement('div');
  row.className = 'row';
  const s = hpTickScale(maxHp, px, gap);
  if (prevMinor !== null && s.minor !== prevMinor) row.classList.add('flip');
  const minorPx = (s.minor / maxHp) * px;
  // Same element structure/ids-as-classes the HUD uses; the ids get scoped by a wrapper below.
  row.innerHTML = `
    <div class="lab">${maxHp}</div>
    <div class="hpwrap" style="width:${px}px">
      <div id="hp" style="width:${px}px"><i id="hp-trail" style="width:${cur}%"></i><i id="hp-fill" style="width:${cur}%"></i><i id="hp-ticks"></i><i id="hp-ticks100"></i><span id="hp-text">${Math.round(maxHp * cur / 100)} / ${maxHp}</span></div>
    </div>
    <div class="wb"></div>
    <div class="meta">HUD: minor <b>${s.minor}</b> · major <b>${s.major}</b> · minor gap <b>${minorPx.toFixed(1)}px</b> · ${Math.floor(maxHp / s.minor)} minor lines</div>`;
  const wb = worldBar(maxHp, cur, +wgIn.value, +shIn.value || innerHeight);
  row.querySelector('.wb')!.append(wb.el);
  const meta = row.querySelector<HTMLElement>('.meta')!;
  meta.insertAdjacentHTML('beforeend', `<br>Player bar: minor <b${prevWorld !== null && wb.minor !== prevWorld ? ' style="color:#ffd166"' : ''}>${wb.minor}</b> · major <b>${wb.major}</b> · gap <b>${wb.gap.toFixed(1)}</b> render px`);
  applyHpTicks(row.querySelector<HTMLElement>('#hp-ticks')!, row.querySelector<HTMLElement>('#hp-ticks100')!, maxHp, s);
  return row;
}

function render(): void {
  const px = +wIn.value, gap = +gIn.value, cur = +curIn.value;
  $('wv').textContent = String(px);
  $('gv').textContent = String(gap);
  $('wgv').textContent = wgIn.value;
  const values = [...new Set([...SWEEP, Math.max(10, +hpIn.value || 150)])].sort((a, b) => a - b);
  const rows = $('rows');
  rows.replaceChildren();
  let prev: number | null = null, prevW: number | null = null;
  for (const v of values) {
    const r = bar(v, px, gap, cur, prev, prevW);
    if (v === +hpIn.value) r.querySelector<HTMLElement>('.lab')!.style.textDecoration = 'underline';
    rows.append(r);
    prev = hpTickScale(v, px, gap).minor;
    prevW = worldBar(v, cur, +wgIn.value, +shIn.value || innerHeight).minor;
  }
}
for (const i of [wIn, gIn, hpIn, curIn, wgIn, shIn]) i.addEventListener('input', render);
render();
