import './ui/styles.css';
import { GameEngine } from './core/GameEngine';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
const uiRoot = document.getElementById('ui-root') as HTMLElement | null;

if (!canvas || !uiRoot) {
  throw new Error('Apex Midnight: Missing #game-canvas or #ui-root element.');
}

const engine = new GameEngine(canvas, uiRoot);

window.addEventListener('beforeunload', () => {
  engine.dispose();
});
