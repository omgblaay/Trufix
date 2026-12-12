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
