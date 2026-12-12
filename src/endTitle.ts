import '@fontsource/nosifer/400.css';

/**
 * Full-screen VICTORY / DEFEAT title. A DOM overlay above the canvas: letters slam in one by one,
 * then an anime-style glint (a skewed light band) sweeps across the word from left to right.
 * With a `panel`, the title stays up: after PANEL_DELAY the panel slides open under the word, and since
 * the column is centred as one block, the word rises to make room. Only the panel takes input.
 * Styles live in style.css under "End titles".
 */
export type EndTitleKind = 'victory' | 'defeat';

export interface EndTitle {
  /** Resolves once the title has faded out (or was cancelled). */
  done: Promise<void>;
  /** Removes the title at once. */
  cancel(): void;
}

const WORD: Record<EndTitleKind, string> = { victory: 'Victory', defeat: 'Defeat' };
/** Seconds the title holds before it fades. The CSS animations are timed against these. */
export const END_TITLE_HOLD: Record<EndTitleKind, number> = { victory: 3.2, defeat: 3.0 };
const FADE = 0.6;
/** Seconds before the panel (run summary) opens under the word. */
export const PANEL_DELAY = 1;

let current: EndTitle | null = null;

interface EndTitleOpts {
  host?: HTMLElement;
  /** Slows or speeds the whole title (dev page only); the game always plays at 1. */
  rate?: number;
  /** Fills the panel under the word. Given = the title stays until cancel(); omitted = it fades by itself. */
  panel?: (box: HTMLElement) => void;
}

export function playEndTitle(kind: EndTitleKind, sub = '', { host = document.body, rate = 1, panel }: EndTitleOpts = {}): EndTitle {
  current?.cancel();
  const word = WORD[kind];
  const root = document.createElement('div');
  root.className = `end-title ${kind}`;
  const letters = [...word].map((ch, i) => `<span class="ch" style="--i:${i}">${ch}</span>`).join('');
  // Blood drips hang from random letters of the defeat word.
  const drips = kind === 'defeat'
    ? Array.from({ length: 7 }, (_, i) => `<i class="drip" style="--x:${8 + i * 13 + Math.random() * 6}%;--w:${(3 + Math.random() * 3).toFixed(1)}px;--d:${(0.9 + Math.random() * 0.9).toFixed(2)}s;--h:${(18 + Math.random() * 46).toFixed(0)}px"></i>`).join('')
    : '';
  root.innerHTML = `
    <div class="et-veil"></div>
    <div class="et-word">
      <div class="et-flare"></div>
      <div class="et-letters">${letters}</div>
      <div class="et-glint" aria-hidden="true">${word}</div>
      ${drips}
    </div>
    <div class="et-rule"></div>
    ${sub ? `<div class="et-sub">${sub}</div>` : ''}
    ${panel ? '<div class="et-panel"><div class="et-panel-in"></div></div>' : ''}
    <div class="et-sweep" aria-hidden="true"><i></i><i></i></div>`;
  host.appendChild(root);
  if (rate !== 1) for (const a of root.getAnimations({ subtree: true })) a.playbackRate = rate;

  let finish!: () => void;
  const done = new Promise<void>((r) => (finish = r));
  const timers: number[] = [];
  const remove = () => {
    timers.forEach(clearTimeout);
    root.remove();
    if (current === handle) current = null;
    finish();
  };
  if (panel) {
    timers.push(window.setTimeout(() => {
      const box = root.querySelector<HTMLElement>('.et-panel-in')!;
      panel(box);
      // Rows go 0fr -> 1fr, so the centred column grows smoothly and pushes the word up.
      root.classList.add('with-panel');
      if (rate !== 1) for (const a of root.getAnimations({ subtree: true })) a.playbackRate = rate;
    }, PANEL_DELAY * 1000 / rate));
  } else {
    timers.push(window.setTimeout(() => {
      root.classList.add('out');
      if (rate !== 1) for (const a of root.getAnimations()) a.playbackRate = rate;
    }, END_TITLE_HOLD[kind] * 1000 / rate));
    timers.push(window.setTimeout(remove, (END_TITLE_HOLD[kind] + FADE) * 1000 / rate));
  }
  const handle: EndTitle = { done, cancel: remove };
  current = handle;
  return handle;
}

/** Removes whatever title is showing (leaving a run, starting a new one). */
export function cancelEndTitle(): void {
  current?.cancel();
}
