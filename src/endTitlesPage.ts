import '@fontsource/inter/400.css';
import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import '@fontsource/unbounded/700.css';
import '@fontsource/unbounded/800.css';
import './style.css';
import { playEndTitle, type EndTitleKind } from './endTitle';
import { gameOverHtml } from './ui';

/**
 * Dev page (/endtitles.html): replays the VICTORY / DEFEAT titles over a fake arena so their
 * timing can be tuned by eye. Not part of the build.
 */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const panel = $<HTMLInputElement>('panel'), sub = $<HTMLInputElement>('sub'), loop = $<HTMLInputElement>('loop'), speed = $<HTMLSelectElement>('speed');
const SUBS: Record<EndTitleKind, string> = { victory: '+1 temper · Nightmare unlocked', defeat: 'The Colossus stands' };
let kind: EndTitleKind = 'victory';
let run = 0;

function play(k: EndTitleKind): void {
  kind = k;
  const id = ++run;
  const won = k === 'victory';
  const t = playEndTitle(k, sub.checked ? SUBS[k] : '', {
    rate: Number(speed.value),
    // The real summary markup with made-up numbers; its buttons just replay.
    panel: panel.checked ? (box) => {
      box.innerHTML = gameOverHtml({ won, where: 'Broken Steps · Easy', stage: won ? 5 : 3, stages: 5, level: 14, kills: 1873, time: 611, gained: 412, accountLevel: 7, newPoints: 1 });
      box.onclick = (e) => { if ((e.target as HTMLElement).closest('button')) play(kind); };
    } : undefined,
  });
  // With the panel the title stays up until replaced, so loop on a timer instead of on `done`.
  if (panel.checked) setTimeout(() => { if (loop.checked && id === run) play(kind); }, 4000 / Number(speed.value));
  else void t.done.then(() => { if (loop.checked && id === run) setTimeout(() => play(kind), 400); });
}

$('victory').onclick = () => play('victory');
$('defeat').onclick = () => play('defeat');
addEventListener('keydown', (e) => {
  if (e.key === 'v') play('victory');
  if (e.key === 'd') play('defeat');
});
play('victory');
