import '@fontsource/inter/300.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/rajdhani/500.css';
import '@fontsource/rajdhani/600.css';
import '@fontsource/rajdhani/700.css';
import '@fontsource/bbh-sans-bartle/400.css';
import '@fontsource/unbounded/700.css';
import '@fontsource/unbounded/800.css';
import './style.css';
import { Game } from './game';

const game = new Game();
if (import.meta.env.DEV) (window as unknown as { game: Game }).game = game;

// Reveal the page only once styles, fonts and the first game frame are in place.
// Fonts are capped at 3s so a slow/blocked font never keeps the player stuck on the loader.
const loader = document.getElementById('loader');
Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 3000))])
  .then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
  .then(() => {
    document.documentElement.classList.add('ready');
    if (!loader) return;
    loader.classList.add('out');
    loader.addEventListener('transitionend', () => loader.remove(), { once: true });
    setTimeout(() => loader.remove(), 600); // fallback if transitionend never fires
  });
