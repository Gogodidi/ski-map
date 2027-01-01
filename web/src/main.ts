import './style.css';
import { SkiResortViewer } from './scene/viewer';
import { mountHud, type HudController } from './ui/hud';

const canvas = document.getElementById('scene-canvas') as HTMLCanvasElement;
const labelLayer = document.getElementById('label-layer') as HTMLElement;
const hudRoot = document.getElementById('hud-root') as HTMLElement;
const loadingOverlay = document.getElementById('loading-overlay') as HTMLElement;
const loadingText = document.getElementById('loading-text') as HTMLElement;

let hud: HudController | null = null;

const viewer = new SkiResortViewer(canvas, labelLayer, {
  onStatus(msg) {
    loadingText.textContent = msg;
  },
  onInspect(info) {
    hud?.setInspection(info);
  },
});

viewer
  .loadPack('./packs/niseko-united')
  .then(() => {
    hud = mountHud(hudRoot, viewer);
    loadingOverlay.classList.add('hidden');
  })
  .catch((err) => {
    console.error(err);
    loadingText.textContent = `載入失敗：${err instanceof Error ? err.message : String(err)}`;
  });
