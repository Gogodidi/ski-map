import type { MaxDifficultyFilter } from '../scene/routePlanner';
import type { SkiResortViewer } from '../scene/viewer';
import type { FeatureInspection, LayerVisibility, TerrainMode } from '../types/pack';

export interface HudController {
  setInspection(info: FeatureInspection): void;
}

function escapeHtml(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function mountHud(root: HTMLElement, viewer: SkiResortViewer): HudController {
  const stats = viewer.getStats();
  const presets = viewer.getPresets();
  const stops = viewer.getRouteStops();
  const vis = viewer.getLayerVisibility();

  const presetButtons = presets
    .map(
      (p, i) =>
        `<button class="chip ${i === 0 ? 'active' : ''}" data-preset="${escapeHtml(p.id)}">${escapeHtml(p.label)}</button>`,
    )
    .join('');

  const stopOptions = stops
    .map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.label)}</option>`)
    .join('');

  const defaultEnd = stops.length > 1 ? stops[stops.length - 1].id : stops[0]?.id ?? '';

  root.innerHTML = `
    <div class="title-card">
      <div class="title-row">
        <h1>Niseko United 3D</h1>
        <span class="badge-offline">OFFLINE</span>
      </div>
      <div class="title-meta">
        Pack ${escapeHtml(viewer.getPackVersion())} · ${stats.pistes} 雪道 · ${stats.lifts} 纜車 · ${stats.trees.toLocaleString()} 樹木
      </div>
      <div class="attribution">
        資料來源：日本國土地理院 (GSI) · OpenStreetMap (ODbL-1.0) · 環境省 · Wikidata
      </div>
    </div>

    <aside class="control-panel" id="control-panel">
      <div class="panel-header">
        <span>控制面板</span>
        <button id="toggle-panel-btn" class="icon-btn" title="收合/展開">−</button>
      </div>
      <div class="panel-body" id="panel-body">
        <section>
          <div class="section-title">視角預設</div>
          <div class="chip-grid" id="preset-grid">${presetButtons}</div>
        </section>

        <section>
          <div class="section-title">地形顯示</div>
          <div class="segmented" id="terrain-mode-group">
            <button class="seg active" data-mode="textured">實景貼圖</button>
            <button class="seg" data-mode="slope">坡度分析</button>
            <button class="seg" data-mode="wireframe">網格線框</button>
          </div>
          <div class="slope-legend hidden" id="slope-legend">
            <span class="lg-dot" style="background:#22c55e"></span>&lt;15°
            <span class="lg-dot" style="background:#38bdf8"></span>15–25°
            <span class="lg-dot" style="background:#f59e0b"></span>25–35°
            <span class="lg-dot" style="background:#ef4444"></span>&gt;35°
          </div>
        </section>

        <section>
          <div class="section-title">圖層開關</div>
          <div class="layer-grid">
            <label><input type="checkbox" data-layer="pistes" ${vis.pistes ? 'checked' : ''} /> 雪道 (Pistes)</label>
            <label><input type="checkbox" data-layer="lifts" ${vis.lifts ? 'checked' : ''} /> 纜車 (Lifts)</label>
            <label><input type="checkbox" data-layer="trees" ${vis.trees ? 'checked' : ''} /> 森林 (Trees)</label>
            <label><input type="checkbox" data-layer="buildings" ${vis.buildings ? 'checked' : ''} /> 建築 (Buildings)</label>
            <label><input type="checkbox" data-layer="peaks" ${vis.peaks ? 'checked' : ''} /> 山峰地標</label>
            <label><input type="checkbox" data-layer="pois" ${vis.pois ? 'checked' : ''} /> 住宿 / 停車</label>
          </div>
        </section>

        <section>
          <div class="section-title">離線路線規劃</div>
          <div class="route-form">
            <select id="route-start">${stopOptions}</select>
            <select id="route-end">${stopOptions}</select>
            <select id="route-filter">
              <option value="all">難度：全開放</option>
              <option value="intermediate">難度：綠線+紅線</option>
              <option value="easy">難度：僅綠線</option>
            </select>
            <div class="route-actions">
              <button id="route-go" class="btn-primary">規劃路線</button>
              <button id="route-clear" class="btn-secondary">清除</button>
            </div>
            <div id="route-result" class="route-result hidden"></div>
          </div>
        </section>
      </div>
    </aside>

    <div class="inspector-card" id="inspector-card">
      <div class="inspector-head">
        <span class="inspector-dot" id="inspector-dot" style="background:#64748b"></span>
        <div>
          <div class="inspector-name" id="inspector-name">點擊雪道、纜車或地形查看資訊</div>
          <div class="inspector-sub" id="inspector-sub">拖曳旋轉 · 滾輪縮放 · 右鍵平移</div>
        </div>
      </div>
      <div class="inspector-stats" id="inspector-stats"></div>
    </div>
  `;

  const endSelect = root.querySelector('#route-end') as HTMLSelectElement;
  if (defaultEnd) endSelect.value = defaultEnd;

  // Collapse toggle
  const panelBody = root.querySelector('#panel-body') as HTMLElement;
  const toggleBtn = root.querySelector('#toggle-panel-btn') as HTMLButtonElement;
  toggleBtn.addEventListener('click', () => {
    const collapsed = panelBody.classList.toggle('hidden');
    toggleBtn.textContent = collapsed ? '+' : '−';
  });

  // Camera presets
  const presetGrid = root.querySelector('#preset-grid') as HTMLElement;
  presetGrid.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('button[data-preset]') as HTMLButtonElement | null;
    if (!btn) return;
    presetGrid.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    viewer.flyToPreset(btn.dataset.preset!);
  });

  // Terrain mode
  const modeGroup = root.querySelector('#terrain-mode-group') as HTMLElement;
  const slopeLegend = root.querySelector('#slope-legend') as HTMLElement;
  modeGroup.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('button[data-mode]') as HTMLButtonElement | null;
    if (!btn) return;
    modeGroup.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const mode = btn.dataset.mode as TerrainMode;
    viewer.setTerrainMode(mode);
    slopeLegend.classList.toggle('hidden', mode !== 'slope');
  });

  // Layers
  root.querySelectorAll('input[data-layer]').forEach((input) => {
    input.addEventListener('change', () => {
      const el = input as HTMLInputElement;
      const key = el.dataset.layer as keyof LayerVisibility;
      viewer.setLayerVisibility({ [key]: el.checked });
    });
  });

  // Route planner
  const startSelect = root.querySelector('#route-start') as HTMLSelectElement;
  const filterSelect = root.querySelector('#route-filter') as HTMLSelectElement;
  const routeResult = root.querySelector('#route-result') as HTMLElement;

  root.querySelector('#route-go')?.addEventListener('click', () => {
    const route = viewer.planRoute(
      startSelect.value,
      endSelect.value,
      filterSelect.value as MaxDifficultyFilter,
    );
    routeResult.classList.remove('hidden');
    if (!route) {
      routeResult.innerHTML = `<span class="route-err">找不到符合難度條件的連通路線</span>`;
      return;
    }
    const items = route.segments
      .map((s) => {
        const tag = s.kind === 'lift' ? '纜車' : s.kind === 'walk' ? '連接' : '雪道';
        return `<li><span class="tag tag-${escapeHtml(s.kind)}">${tag}</span> ${escapeHtml(s.name)} (${Math.round(s.lengthM)}m)</li>`;
      })
      .join('');
    routeResult.innerHTML = `
      <div class="route-summary">
        共 ${route.segments.length} 段 · ${(route.totalDistanceM / 1000).toFixed(2)} km · 下降 ${Math.round(route.totalDescentM)} m · 約 ${route.estimatedMinutes} 分
      </div>
      <ol class="route-steps">${items}</ol>
    `;
  });

  root.querySelector('#route-clear')?.addEventListener('click', () => {
    viewer.clearRoute();
    routeResult.classList.add('hidden');
    routeResult.innerHTML = '';
  });

  // Inspector updater
  const inspDot = root.querySelector('#inspector-dot') as HTMLElement;
  const inspName = root.querySelector('#inspector-name') as HTMLElement;
  const inspSub = root.querySelector('#inspector-sub') as HTMLElement;
  const inspStats = root.querySelector('#inspector-stats') as HTMLElement;

  return {
    setInspection(info: FeatureInspection): void {
      inspDot.style.background = info.color ?? '#64748b';
      inspName.textContent = info.name;
      inspSub.textContent = info.subtitle;
      inspStats.innerHTML = info.stats
        .map((s) => `<div class="stat"><span>${escapeHtml(s.label)}</span><strong>${escapeHtml(s.value)}</strong></div>`)
        .join('');
    },
  };
}
