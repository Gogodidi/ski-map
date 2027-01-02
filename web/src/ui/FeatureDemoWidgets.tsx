import { useEffect, useRef, useState } from 'react';
import type { FeatureId } from '../data/featuresGuideData.ts';
import type { SupportedLocale } from './locales.ts';

function pick<T>(locale: SupportedLocale, zh: T, ja: T, en: T): T {
  if (locale === 'ja') return ja;
  // This page is only on the website and has no French yet
  if (locale === 'en' || locale === 'fr') return en;
  return zh;
}

/* 1. 3D Resort Map Demo — with aligned interactive SVG overlays & clickable run/lift inspector */
function Demo3dResort({ locale }: { locale: SupportedLocale }) {
  const [resortKey, setResortKey] = useState<'niseko' | 'hakuba' | 'naeba'>('niseko');
  const [layers, setLayers] = useState({
    pistes: true,
    lifts: true,
    trails: false,
    roads: false,
    lodging: false,
  });
  const [preset, setPreset] = useState<'overview' | 'summit' | 'base'>('overview');
  const [selectedInfo, setSelectedInfo] = useState<{
    title: string;
    meta: string;
  } | null>(null);

  const resorts: Record<typeof resortKey, { label: string; img: string; summit: string; base: string }> = {
    niseko: {
      label: pick(locale, '二世谷', 'ニセコ', 'Niseko'),
      img: '/resorts/3d/niseko-united-overview.webp',
      summit: '1,308m',
      base: '320m',
    },
    hakuba: {
      label: pick(locale, '白馬八方尾根', '白馬八方尾根', 'Happo-One'),
      img: '/resorts/3d/hakuba-happo-one-overview.webp',
      summit: '1,831m',
      base: '760m',
    },
    naeba: {
      label: pick(locale, '苗場', '苗場', 'Naeba'),
      img: '/resorts/3d/naeba-overview.webp',
      summit: '1,789m',
      base: '900m',
    },
  };
  const activeResort = resorts[resortKey];

  const layerLabels = {
    pistes: pick(locale, '雪道', 'コース', 'Pistes'),
    lifts: pick(locale, '纜車', 'リフト', 'Lifts'),
    trails: pick(locale, '登山步道', '登山道', 'Trails'),
    roads: pick(locale, '道路', '道路', 'Roads'),
    lodging: pick(locale, '住宿', '宿泊', 'Lodging'),
  };

  const presetLabels = {
    overview: pick(locale, '全景視角', '全景', 'Overview'),
    summit: pick(locale, `山頂 (${activeResort.summit})`, `山頂 (${activeResort.summit})`, `Summit (${activeResort.summit})`),
    base: pick(locale, `山麓 (${activeResort.base})`, `山麓 (${activeResort.base})`, `Base (${activeResort.base})`),
  };

  const rigTransform =
    preset === 'summit'
      ? 'scale(1.28) translate(4%, 9%)'
      : preset === 'base'
        ? 'scale(1.24) translate(-5%, -9%)'
        : 'scale(1)';

  return (
    <div className="fg-demo-stack">
      <div className="fg-demo-viewport">
        <div className="fg-demo-camera-rig" style={{ transform: rigTransform }}>
          <img
            src={activeResort.img}
            alt={`${activeResort.label} 3D preview`}
            className="fg-demo-img"
          />
          <svg
            viewBox="0 0 400 225"
            className="fg-demo-svg-overlay"
            aria-label="Interactive 3D resort map layers"
          >
            {/* Roads (blue solid with white casing) */}
            {layers.roads && (
              <g data-testid="demo-layer-roads">
                <path
                  d="M12,202 Q95,190 175,198 T330,185 L388,192"
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                  opacity="0.92"
                />
                <path
                  d="M12,202 Q95,190 175,198 T330,185 L388,192"
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth="3.8"
                  strokeLinecap="round"
                />
                <path
                  d="M175,198 L162,175 L146,162"
                  fill="none"
                  stroke="#2563eb"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
              </g>
            )}

            {/* Backcountry Hiking Trails (dashed orange) */}
            {layers.trails && (
              <g data-testid="demo-layer-trails">
                <path
                  d="M196,42 Q160,36 130,52 T78,96"
                  fill="none"
                  stroke="#ffffff"
                  strokeWidth="5"
                  strokeDasharray="7 5"
                  strokeLinecap="round"
                  opacity="0.7"
                />
                <path
                  d="M196,42 Q160,36 130,52 T78,96"
                  fill="none"
                  stroke="#e07b00"
                  strokeWidth="3"
                  strokeDasharray="7 5"
                  strokeLinecap="round"
                />
                <circle cx="196" cy="42" r="5" fill="#e07b00" stroke="#ffffff" strokeWidth="1.8" />
                <text x="166" y="31" fill="#ffffff" fontSize="9" fontWeight="800" paintOrder="stroke" stroke="#0f2744" strokeWidth="2.5">
                  ▲ BC Peak
                </text>
              </g>
            )}

            {/* Pistes (color-coded green, blue, black runs with white casing) */}
            {layers.pistes && (
              <g data-testid="demo-layer-pistes">
                {/* Green beginner run */}
                <g
                  className="fg-demo-clickable"
                  onClick={() =>
                    setSelectedInfo({
                      title: pick(locale, '🟢 Family Run (初級)', '🟢 ファミリー (初級)', '🟢 Family Run (Green)'),
                      meta: pick(locale, '長度 1,420m · 落差 240m · 均坡 10°', '全長 1,420m · 標高差 240m · 10°', '1,420m · Drop 240m · Avg 10°'),
                    })
                  }
                >
                  <path d="M195,95 Q150,120 132,155 T105,184" fill="none" stroke="#ffffff" strokeWidth="7" strokeLinecap="round" opacity="0.88" />
                  <path d="M195,95 Q150,120 132,155 T105,184" fill="none" stroke="#16a34a" strokeWidth="4" strokeLinecap="round" />
                </g>
                {/* Blue intermediate run */}
                <g
                  className="fg-demo-clickable"
                  onClick={() =>
                    setSelectedInfo({
                      title: pick(locale, '🔵 Center Course (中級)', '🔵 センター (中級)', '🔵 Center Course (Blue)'),
                      meta: pick(locale, '長度 1,850m · 落差 460m · 均坡 18°', '全長 1,850m · 標高差 460m · 18°', '1,850m · Drop 460m · Avg 18°'),
                    })
                  }
                >
                  <path d="M204,54 Q212,95 232,128 T254,178" fill="none" stroke="#ffffff" strokeWidth="7" strokeLinecap="round" opacity="0.88" />
                  <path d="M204,54 Q212,95 232,128 T254,178" fill="none" stroke="#2563eb" strokeWidth="4" strokeLinecap="round" />
                </g>
                {/* Black advanced run */}
                <g
                  className="fg-demo-clickable"
                  onClick={() =>
                    setSelectedInfo({
                      title: pick(locale, '⚫ Super Ridge (高級)', '⚫ スーパーリッジ (上級)', '⚫ Super Ridge (Black)'),
                      meta: pick(locale, '長度 1,120m · 落差 490m · 最大 34°', '全長 1,120m · 標高差 490m · 最大 34°', '1,120m · Drop 490m · Max 34°'),
                    })
                  }
                >
                  <path d="M202,48 Q255,72 288,118 T308,168" fill="none" stroke="#ffffff" strokeWidth="6.5" strokeLinecap="round" opacity="0.88" />
                  <path d="M202,48 Q255,72 288,118 T308,168" fill="none" stroke="#0f172a" strokeWidth="3.8" strokeLinecap="round" />
                </g>
              </g>
            )}

            {/* Lifts (red lines + station nodes) */}
            {layers.lifts && (
              <g data-testid="demo-layer-lifts">
                <g
                  className="fg-demo-clickable"
                  onClick={() =>
                    setSelectedInfo({
                      title: pick(locale, '🚡 Ace Gondola (8人座)', '🚡 エースゴンドラ (8人乗)', '🚡 Ace Gondola (8-seat)'),
                      meta: pick(locale, '全長 1,780m · 搭乘 5 分鐘', '全長 1,780m · 所要 5分', '1,780m · 5 min ride'),
                    })
                  }
                >
                  <line x1="115" y1="180" x2="196" y2="62" stroke="#ffffff" strokeWidth="5.2" opacity="0.85" />
                  <line x1="115" y1="180" x2="196" y2="62" stroke="#dc2626" strokeWidth="2.8" />
                  <circle cx="115" cy="180" r="4.5" fill="#dc2626" stroke="#ffffff" strokeWidth="1.5" />
                  <circle cx="155" cy="121" r="2.6" fill="#dc2626" stroke="#ffffff" strokeWidth="1" />
                  <circle cx="196" cy="62" r="4.5" fill="#dc2626" stroke="#ffffff" strokeWidth="1.5" />
                </g>
                <g
                  className="fg-demo-clickable"
                  onClick={() =>
                    setSelectedInfo({
                      title: pick(locale, '🚡 King Quad #3', '🚡 キング第3クワッド', '🚡 King Quad #3'),
                      meta: pick(locale, '全長 1,240m · 搭乘 4 分鐘', '全長 1,240m · 所要 4分', '1,240m · 4 min ride'),
                    })
                  }
                >
                  <line x1="258" y1="172" x2="210" y2="56" stroke="#ffffff" strokeWidth="5" opacity="0.85" />
                  <line x1="258" y1="172" x2="210" y2="56" stroke="#dc2626" strokeWidth="2.5" />
                  <circle cx="258" cy="172" r="4.2" fill="#dc2626" stroke="#ffffff" strokeWidth="1.5" />
                  <circle cx="210" cy="56" r="4.2" fill="#dc2626" stroke="#ffffff" strokeWidth="1.5" />
                </g>
              </g>
            )}

            {/* Lodging markers */}
            {layers.lodging && (
              <g data-testid="demo-layer-lodging">
                {[
                  { x: 96, y: 192, label: 'Hirafu' },
                  { x: 186, y: 186, label: 'Village' },
                  { x: 286, y: 180, label: 'Hanazono' },
                ].map((l) => (
                  <g key={l.label}>
                    <circle cx={l.x} cy={l.y} r="9" fill="#0f766e" stroke="#ffffff" strokeWidth="1.8" />
                    <text x={l.x} y={l.y + 3.5} textAnchor="middle" fontSize="9.5">
                      🏨
                    </text>
                  </g>
                ))}
              </g>
            )}
          </svg>
        </div>

        <div className="fg-demo-overlay-top">
          <span className="fg-demo-hud-pill">{presetLabels[preset]}</span>
          <span className="fg-demo-hud-pill is-subtle">
            {pick(locale, '圖層啟用', '表示中', 'Active')}:{' '}
            {Object.values(layers).filter(Boolean).length}/5
          </span>
        </div>

        {selectedInfo && (
          <div className="fg-demo-info-popup" data-testid="demo-run-popup">
            <button
              type="button"
              className="fg-demo-info-close"
              onClick={() => setSelectedInfo(null)}
              aria-label="Close"
            >
              ×
            </button>
            <strong>{selectedInfo.title}</strong>
            <div>{selectedInfo.meta}</div>
          </div>
        )}

        <div className="fg-demo-chip-row">
          {(Object.keys(layers) as Array<keyof typeof layers>).map((key) =>
            layers[key] ? (
              <span key={key} className={`fg-demo-layer-chip is-${key}`}>
                {layerLabels[key]}
              </span>
            ) : null,
          )}
        </div>
      </div>

      <div className="fg-demo-control-group">
        <div className="fg-demo-control-label">
          {pick(locale, '切換示範雪場', 'デモスキー場切替', 'Switch Demo Resort')}
        </div>
        <div className="fg-demo-pill-row">
          {(['niseko', 'hakuba', 'naeba'] as const).map((k) => (
            <button
              key={k}
              type="button"
              className={`fg-demo-btn ${resortKey === k ? 'is-active' : ''}`}
              aria-pressed={resortKey === k}
              onClick={() => {
                setResortKey(k);
                setSelectedInfo(null);
              }}
            >
              {resorts[k].label}
            </button>
          ))}
        </div>
      </div>

      <div className="fg-demo-control-group">
        <div className="fg-demo-control-label">
          {pick(
            locale,
            '圖層開關（可點擊雪道或紅線纜車查看規格）',
            'レイヤー切替（コース・リフトをタップで詳細）',
            'Layers (click any piste or lift line to inspect)',
          )}
        </div>
        <div className="fg-demo-pill-row">
          {(Object.keys(layers) as Array<keyof typeof layers>).map((key) => (
            <button
              key={key}
              type="button"
              className={`fg-demo-btn ${layers[key] ? 'is-active' : ''}`}
              aria-pressed={layers[key]}
              onClick={() => setLayers((prev) => ({ ...prev, [key]: !prev[key] }))}
            >
              {layerLabels[key]}
            </button>
          ))}
        </div>
      </div>

      <div className="fg-demo-control-group">
        <div className="fg-demo-control-label">
          {pick(locale, '視角預設', '視点プリセット', 'Camera Preset')}
        </div>
        <div className="fg-demo-pill-row">
          {(['overview', 'summit', 'base'] as const).map((p) => (
            <button
              key={p}
              type="button"
              className={`fg-demo-btn ${preset === p ? 'is-active' : ''}`}
              aria-pressed={preset === p}
              onClick={() => setPreset(p)}
            >
              {presetLabels[p]}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* 2. Terrain Analysis Demo — multi-ridge shading, cast shadow animation, hatching & legends */
function DemoTerrainAnalysis({ locale }: { locale: SupportedLocale }) {
  const [mode, setMode] = useState<'slope' | 'aspect' | 'avalanche' | 'freeze'>('avalanche');
  const [sunHour, setSunHour] = useState(11);
  const [playingSun, setPlayingSun] = useState(false);
  const [freezeM, setFreezeM] = useState(1250);

  useEffect(() => {
    if (!playingSun) return;
    const id = window.setInterval(() => {
      setSunHour((prev) => (prev >= 16 ? 7 : prev + 1));
    }, 650);
    return () => window.clearInterval(id);
  }, [playingSun]);

  const modes: Array<{ id: typeof mode; label: string }> = [
    { id: 'slope', label: pick(locale, '坡度', '斜度', 'Slope') },
    { id: 'aspect', label: pick(locale, '坡面朝向', '斜面の向き', 'Direction') },
    { id: 'avalanche', label: pick(locale, '雪崩 30°–45°', '雪崩 30°〜45°', 'Avalanche 30°–45°') },
    { id: 'freeze', label: pick(locale, '凍結線', '凍結線', 'Freeze Line') },
  ];

  const sunT = (sunHour - 7) / 9;
  const sunX = 32 + sunT * 256;
  const sunY = 58 - Math.sin(sunT * Math.PI) * 34;
  const freezeY = 142 - ((freezeM - 800) / 1400) * 100;

  // Dynamic cast shadow shifts opposite to sun
  const shadowDir = sunT < 0.5 ? 1 : -1;
  const shadowReach = 45 + Math.abs(sunT - 0.5) * 95;

  const palette =
    mode === 'slope'
      ? { left: '#3b82f6', mid: '#f59e0b', right: '#ef4444' }
      : mode === 'aspect'
        ? { left: '#0ea5e9', mid: '#a855f7', right: '#f97316' }
        : mode === 'avalanche'
          ? { left: '#94a3b8', mid: '#dc2626', right: '#f97316' }
          : { left: '#bae6fd', mid: '#7dd3fc', right: '#cbd5e1' };

  const legends: Record<typeof mode, Array<{ color: string; label: string }>> = {
    slope: [
      { color: '#3b82f6', label: '< 20°' },
      { color: '#f59e0b', label: '20°–32°' },
      { color: '#ef4444', label: '> 32°' },
    ],
    aspect: [
      { color: '#0ea5e9', label: pick(locale, 'N 北面（冷）', 'N 北面', 'N (Shaded)') },
      { color: '#a855f7', label: pick(locale, 'W 西面', 'W 西面', 'W') },
      { color: '#f97316', label: pick(locale, 'S/E 向陽', 'S/E 日向', 'S/E (Sunny)') },
    ],
    avalanche: [
      { color: '#94a3b8', label: '< 27°' },
      { color: '#f97316', label: '27°–30°' },
      { color: '#dc2626', label: pick(locale, '30°–45° 高風險', '30°〜45° 警戒', '30°–45° High') },
    ],
    freeze: [
      { color: '#38bdf8', label: pick(locale, '< 0°C 乾粉雪', '< 0°C 乾雪', '< 0°C Dry Snow') },
      { color: '#fca5a5', label: pick(locale, '> 0°C 濕軟雪', '> 0°C 湿雪', '> 0°C Wet Snow') },
    ],
  };

  const snowNote =
    freezeM <= 950
      ? pick(locale, '全山低溫乾粉雪條件佳', '全山でドライパウダー傾向', 'Dry powder expected top to base')
      : freezeM <= 1450
        ? pick(locale, '中段以上乾粉雪，山麓偏濕軟', '中腹以上は乾雪・下部は湿雪気味', 'Dry snow mid-mountain+, softer at base')
        : pick(locale, '凍結線偏高，注意低海拔濕重雪', '凍結線が高め・下部の湿雪に注意', 'High freezing level — heavy snow below');

  return (
    <div className="fg-demo-stack">
      <div className="fg-demo-svg-box">
        <svg viewBox="0 0 320 165" className="fg-demo-svg" role="img" aria-label="Terrain analysis preview">
          <defs>
            <linearGradient id="fg-sky" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={sunHour < 9 || sunHour > 14 ? '#94a3b8' : '#7dd3fc'} />
              <stop offset="100%" stopColor="#f0f9ff" />
            </linearGradient>
            <pattern id="fg-avy-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="7" stroke="#ffffff" strokeWidth="1.6" opacity="0.5" />
            </pattern>
            <clipPath id="fg-mtn-clip">
              <polygon points="8,152 115,40 165,92 225,44 312,152" />
            </clipPath>
          </defs>
          <rect x="0" y="0" width="320" height="165" rx="10" fill="url(#fg-sky)" />
          <circle cx={sunX} cy={sunY} r="10" fill="#fbbf24" />
          <circle cx={sunX} cy={sunY} r="16" fill="#fbbf24" opacity="0.25" />

          {/* Mountain facets */}
          <polygon points="8,152 115,40 148,152" fill={palette.left} opacity={sunT < 0.5 ? 0.95 : 0.65} />
          <polygon points="115,40 165,92 148,152" fill={palette.mid} opacity={0.9} />
          <polygon points="165,92 225,44 218,152 148,152" fill={palette.mid} opacity={0.82} />
          <polygon points="225,44 312,152 218,152" fill={palette.right} opacity={sunT > 0.5 ? 0.95 : 0.65} />

          {/* Avalanche hatching overlay */}
          {mode === 'avalanche' && (
            <polygon
              points="115,40 165,92 225,44 218,152 148,152"
              fill="url(#fg-avy-hatch)"
              opacity="0.85"
            />
          )}

          {/* Freeze zone dual tint */}
          {mode === 'freeze' && (
            <g clipPath="url(#fg-mtn-clip)">
              <rect x="0" y="0" width="320" height={freezeY} fill="#0284c7" opacity="0.45" />
              <rect x="0" y={freezeY} width="320" height={165 - freezeY} fill="#ef4444" opacity="0.32" />
            </g>
          )}

          {/* Dynamic sun cast shadow */}
          <polygon
            points={`115,40 ${115 + shadowDir * shadowReach},152 115,152`}
            fill="#0f172a"
            opacity="0.2"
          />

          {/* Freeze line */}
          <line x1="0" y1={freezeY} x2="320" y2={freezeY} stroke="#0369a1" strokeWidth="2.2" strokeDasharray="6 4" />
          <rect x="8" y={Math.max(8, freezeY - 20)} width="88" height="16" rx="4" fill="#0f2744" opacity="0.9" />
          <text x="14" y={Math.max(19, freezeY - 9)} fill="#ffffff" fontSize="10" fontWeight="700">
            0°C · {freezeM}m
          </text>
          <text x="14" y="159" fill="#1e3a5f" fontSize="9.5" fontWeight="700">
            {String(sunHour).padStart(2, '0')}:00 JST
          </text>
          <text x="220" y="159" fill="#1e3a5f" fontSize="9.5" fontWeight="700">
            {modes.find((m) => m.id === mode)?.label}
          </text>
        </svg>
      </div>

      <div className="fg-demo-legend">
        {legends[mode].map((l) => (
          <span key={l.label} className="fg-demo-legend-item">
            <span className="fg-demo-swatch" style={{ background: l.color }} />
            {l.label}
          </span>
        ))}
      </div>

      <div className="fg-demo-pill-row">
        {modes.map((m) => (
          <button
            key={m.id}
            type="button"
            className={`fg-demo-btn ${mode === m.id ? 'is-active' : ''}`}
            aria-pressed={mode === m.id}
            onClick={() => setMode(m.id)}
          >
            {m.label}
          </button>
        ))}
        <button
          type="button"
          className={`fg-demo-btn ${playingSun ? 'is-success' : ''}`}
          onClick={() => setPlayingSun((p) => !p)}
        >
          {playingSun
            ? pick(locale, '⏸ 暫停日照', '⏸ 停止', '⏸ Pause')
            : pick(locale, '▶ 播放日照', '▶ 日照再生', '▶ Animate Sun')}
        </button>
      </div>

      <div className="fg-demo-sliders">
        <label className="fg-demo-slider-label">
          <span>
            {pick(locale, '日照時段', '日照時刻', 'Sun Hour')}:{' '}
            <strong>{String(sunHour).padStart(2, '0')}:00</strong>
          </span>
          <input
            type="range"
            min={7}
            max={16}
            step={1}
            value={sunHour}
            onChange={(e) => {
              setPlayingSun(false);
              setSunHour(Number(e.target.value));
            }}
          />
        </label>
        <label className="fg-demo-slider-label">
          <span>
            {pick(locale, '0°C 凍結線高度', '0°C 凍結線標高', '0°C Freezing Level')}:{' '}
            <strong>{freezeM} m</strong>
          </span>
          <input
            type="range"
            min={800}
            max={2200}
            step={50}
            value={freezeM}
            onChange={(e) => setFreezeM(Number(e.target.value))}
          />
        </label>
      </div>

      <div className="fg-demo-readout">{snowNote}</div>
    </div>
  );
}

/* 3. Route Navigation & Last Lift Demo — with visual slope path & dual-color nav ribbon */
function DemoRouteNavigation({ locale }: { locale: SupportedLocale }) {
  const [nowMin, setNowMin] = useState(15 * 60 + 25); // 15:25
  const [filter, setFilter] = useState<'any' | 'no-black' | 'green'>('any');
  const closingMin = 16 * 60;

  const routeDurMin = filter === 'any' ? 14 : filter === 'no-black' ? 19 : 26;
  const remaining = closingMin - nowMin;
  const buffer = remaining - routeDurMin;
  const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

  const statusTone = buffer >= 15 ? 'ok' : buffer >= 0 ? 'warn' : 'danger';
  const statusText =
    statusTone === 'ok'
      ? pick(locale, '時間充裕', '余裕あり', 'On Track')
      : statusTone === 'warn'
        ? pick(locale, '建議準備返程', 'そろそろ帰還準備', 'Head Back Soon')
        : pick(locale, '立即下山返程！', '直ちに帰還してください', 'Return Immediately!');

  // Progress dot along the route based on simulated clock
  const progress = Math.max(0.08, Math.min(0.95, (nowMin - (14 * 60 + 30)) / 100));

  const routes: Record<typeof filter, Array<[number, number]>> = {
    any: [[60, 28], [135, 58], [210, 96], [282, 112]],
    'no-black': [[60, 28], [120, 44], [180, 74], [235, 92], [282, 112]],
    green: [[60, 28], [98, 42], [116, 66], [168, 86], [216, 108], [282, 112]],
  };
  const activePts = routes[filter];
  const splitIdx = Math.max(1, Math.min(activePts.length - 1, Math.round(progress * (activePts.length - 1))));
  const [skierX, skierY] = activePts[splitIdx];

  const steps =
    filter === 'any'
      ? [
          pick(locale, '1. Ace Quad #2 纜車 (6 分)', '1. エース第2クワッド (6分)', '1. Ace Quad #2 (6 min)'),
          pick(locale, '2. Super Course 高級道 (4 分)', '2. スーパーコース 上級 (4分)', '2. Super Course Black (4 min)'),
          pick(locale, '3. Family 下山道至山麓 (4 分)', '3. ファミリーコース 下山 (4分)', '3. Family Run to Base (4 min)'),
        ]
      : filter === 'no-black'
        ? [
            pick(locale, '1. Ace Quad #2 纜車 (6 分)', '1. エース第2クワッド (6分)', '1. Ace Quad #2 (6 min)'),
            pick(locale, '2. Center Course 中級道 (8 分)', '2. センターコース 中級 (8分)', '2. Center Course Blue (8 min)'),
            pick(locale, '3. Family 下山道至山麓 (5 分)', '3. ファミリーコース 下山 (5分)', '3. Family Run to Base (5 min)'),
          ]
        : [
            pick(locale, '1. King Pair #1 聯絡道 (9 分)', '1. キング連絡路 (9分)', '1. King Connector (9 min)'),
            pick(locale, '2. Shirakaba 初級道 (9 分)', '2. 白樺コース 初級 (9分)', '2. Shirakaba Green (9 min)'),
            pick(locale, '3. Family 下山道至山麓 (8 分)', '3. ファミリーコース 下山 (8分)', '3. Family Run to Base (8 min)'),
          ];

  return (
    <div className="fg-demo-stack">
      <div className="fg-demo-svg-box">
        <svg viewBox="0 0 320 128" className="fg-demo-svg" role="img" aria-label="Return route guidance map">
          <rect x="0" y="0" width="320" height="128" rx="10" fill="#e8f2fa" />
          <polygon points="0,128 56,20 165,42 320,128" fill="#cbd5e1" opacity="0.55" />
          <polygon points="0,128 56,20 120,128" fill="#94a3b8" opacity="0.25" />

          {/* Ghost alternative routes */}
          {(['any', 'no-black', 'green'] as const).map((k) =>
            k !== filter ? (
              <polyline
                key={k}
                points={routes[k].map((p) => p.join(',')).join(' ')}
                fill="none"
                stroke="#94a3b8"
                strokeWidth="2"
                strokeDasharray="4 4"
                opacity="0.5"
              />
            ) : null,
          )}

          {/* Completed (grey) ribbon */}
          <polyline
            points={activePts.slice(0, splitIdx + 1).map((p) => p.join(',')).join(' ')}
            fill="none"
            stroke="#64748b"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Upcoming (green) ribbon */}
          <polyline
            points={activePts.slice(splitIdx).map((p) => p.join(',')).join(' ')}
            fill="none"
            stroke="#16a34a"
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Summit & base markers */}
          <circle cx="60" cy="28" r="5" fill="#1d5c99" stroke="#ffffff" strokeWidth="1.5" />
          <text x="16" y="18" fill="#0f2744" fontSize="9.5" fontWeight="800">
            {pick(locale, '山頂起點', '山頂', 'Summit')}
          </text>
          <circle cx="282" cy="112" r="5.5" fill="#dc2626" stroke="#ffffff" strokeWidth="1.5" />
          <text x="256" y="100" fill="#991b1b" fontSize="9.5" fontWeight="800">
            {pick(locale, '山麓纜車站', 'ベース', 'Base Lift')}
          </text>

          {/* Moving GPS marker */}
          <circle cx={skierX} cy={skierY} r="9" fill="#0ea5e9" opacity="0.28" className="fg-demo-pulse" />
          <circle cx={skierX} cy={skierY} r="5.5" fill="#0284c7" stroke="#ffffff" strokeWidth="2" />
        </svg>
      </div>

      <div className={`fg-demo-status-card is-${statusTone}`}>
        <div>
          <div className="fg-demo-kicker">
            {pick(locale, '末班纜車 16:00', '最終リフト 16:00', 'Last Lift 16:00')}
          </div>
          <div className="fg-demo-big">{statusText}</div>
        </div>
        <div className="fg-demo-metric-right">
          <div className="fg-demo-big-num" data-testid="last-lift-remaining">
            {remaining} min
          </div>
          <div className="fg-demo-kicker">
            {pick(locale, `預估返程 ${routeDurMin} 分`, `帰還所要 ${routeDurMin}分`, `ETA ${routeDurMin} min`)}
          </div>
        </div>
      </div>

      <label className="fg-demo-slider-label">
        <span>
          {pick(locale, '模擬目前時間', '現在時刻シミュレーション', 'Simulated Time')}:{' '}
          <strong data-testid="last-lift-clock">{hhmm(nowMin)}</strong>
        </span>
        <input
          type="range"
          min={14 * 60 + 30}
          max={16 * 60 + 10}
          step={5}
          value={nowMin}
          onChange={(e) => setNowMin(Number(e.target.value))}
          aria-label={pick(locale, '模擬目前時間', '現在時刻', 'Simulated time')}
        />
      </label>

      <div className="fg-demo-pill-row">
        {([
          ['any', pick(locale, '難度不限', '制限なし', 'Any')],
          ['no-black', pick(locale, '避開高級', '上級回避', 'No Black')],
          ['green', pick(locale, '僅限初級', '初級のみ', 'Green Only')],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`fg-demo-btn ${filter === id ? 'is-active' : ''}`}
            aria-pressed={filter === id}
            onClick={() => setFilter(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <ul className="fg-demo-step-list">
        {steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
    </div>
  );
}

/* 4. Explore & Multi-day Hike Planner Demo — with contour toggle & rich basemap themes */
function DemoExplorePlanner({ locale }: { locale: SupportedLocale }) {
  const [pace, setPace] = useState<75 | 100 | 125>(100);
  const [overnight, setOvernight] = useState(true);
  const [showContours, setShowContours] = useState(true);
  const [basemap, setBasemap] = useState<'osm' | 'gsi' | 'photo'>('osm');
  const [probePct, setProbePct] = useState(42);

  const baseHours = 6.2;
  const totalHours = +(baseHours * (100 / pace)).toFixed(1);
  const arrivesAfterSunset = !overnight && totalHours > 6.5;

  const profilePts: Array<[number, number, number]> = [
    [18, 116, 980],
    [76, 92, 1320],
    [128, 60, 1790],
    [168, 48, 1940],
    [216, 70, 1650],
    [262, 42, 2060],
    [302, 110, 1080],
  ];
  const probeScaled = (probePct / 100) * (profilePts.length - 1);
  const segIdx = Math.min(profilePts.length - 2, Math.floor(probeScaled));
  const segT = probeScaled - segIdx;
  const pA = profilePts[segIdx];
  const pB = profilePts[segIdx + 1];
  const probeX = pA[0] + (pB[0] - pA[0]) * segT;
  const probeY = pA[1] + (pB[1] - pA[1]) * segT;
  const probeEle = Math.round(pA[2] + (pB[2] - pA[2]) * segT);
  const probeKm = ((probePct / 100) * 11.4).toFixed(1);

  const mapBg =
    basemap === 'photo' ? '#1c382c' : basemap === 'gsi' ? '#f6efd9' : '#e6f0f7';
  const gridStroke =
    basemap === 'photo' ? '#3a6652' : basemap === 'gsi' ? '#d9cbb0' : '#c8daea';
  const contourStroke =
    basemap === 'photo' ? '#facc15' : basemap === 'gsi' ? '#92400e' : '#64748b';
  const strokeColor = basemap === 'photo' ? '#38bdf8' : '#1d5c99';
  const labelColor = basemap === 'photo' ? '#f8fafc' : '#18334b';

  return (
    <div className="fg-demo-stack">
      <div className="fg-demo-svg-box">
        <svg viewBox="0 0 320 142" className="fg-demo-svg" role="img" aria-label="Elevation profile demo">
          <rect x="0" y="0" width="320" height="142" rx="10" fill={mapBg} />
          {/* Basemap grid pattern */}
          {[64, 128, 192, 256].map((x) => (
            <line key={x} x1={x} y1="0" x2={x} y2="142" stroke={gridStroke} strokeWidth="0.6" opacity="0.5" />
          ))}
          {[42, 84, 122].map((y) => (
            <line key={y} x1="0" y1={y} x2="320" y2={y} stroke={gridStroke} strokeWidth="0.6" opacity="0.5" />
          ))}

          {/* Live contour lines */}
          {showContours && (
            <g data-testid="demo-contours" opacity="0.62">
              <path d="M0,74 Q82,50 164,62 T320,46" fill="none" stroke={contourStroke} strokeWidth="1" />
              <path d="M0,96 Q80,72 162,84 T320,66" fill="none" stroke={contourStroke} strokeWidth="1.5" />
              <path d="M0,118 Q95,94 190,104 T320,92" fill="none" stroke={contourStroke} strokeWidth="1" />
              <text x="274" y="62" fill={contourStroke} fontSize="8" fontWeight="700">
                1,600m
              </text>
              <text x="274" y="88" fill={contourStroke} fontSize="8" fontWeight="700">
                1,200m
              </text>
            </g>
          )}

          {/* Elevation curve */}
          <path
            d="M18,116 L76,92 L128,60 L168,48 L216,70 L262,42 L302,110"
            fill="none"
            stroke={strokeColor}
            strokeWidth="3.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Crosshair probe */}
          <line x1={probeX} y1="24" x2={probeX} y2="122" stroke="#0f172a" strokeWidth="1.2" strokeDasharray="3 3" opacity="0.55" />
          <circle cx={probeX} cy={probeY} r="5.5" fill="#0ea5e9" stroke="#ffffff" strokeWidth="2" />
          <circle cx="18" cy="116" r="5" fill="#16a34a" stroke="#ffffff" strokeWidth="1.4" />
          <text x="10" y="132" fill={labelColor} fontSize="8.5" fontWeight="700">
            Start
          </text>
          <circle cx="262" cy="42" r="4" fill="#1d5c99" stroke="#ffffff" strokeWidth="1.2" />
          <text x="242" y="32" fill={labelColor} fontSize="8.5" fontWeight="700">
            ▲ Peak
          </text>
          <circle cx="302" cy="110" r="5" fill="#dc2626" stroke="#ffffff" strokeWidth="1.4" />
          <text x="282" y="132" fill={labelColor} fontSize="8.5" fontWeight="700">
            Finish
          </text>

          {overnight && (
            <>
              <circle cx="168" cy="48" r="6" fill="#f59e0b" stroke="#ffffff" strokeWidth="1.5" />
              <text x="145" y="34" fill={basemap === 'photo' ? '#fef08a' : '#92400e'} fontSize="10" fontWeight="700">
                ⛺ Day 1/2
              </text>
            </>
          )}
          <text x="12" y="18" fill={labelColor} fontSize="9.5" fontWeight="800">
            {basemap === 'osm' ? 'OSM' : basemap === 'gsi' ? 'GSI 標準' : 'GSI 航照'} · {probeKm} km · {probeEle.toLocaleString()} m
          </text>
        </svg>
      </div>

      <label className="fg-demo-slider-label">
        <span>
          {pick(locale, '剖面高度偵測', '標高プローブ', 'Elevation Probe')}:{' '}
          <strong>{probeKm} km / 11.4 km · {probeEle.toLocaleString()} m</strong>
        </span>
        <input
          type="range"
          min={0}
          max={100}
          value={probePct}
          onChange={(e) => setProbePct(Number(e.target.value))}
          aria-label={pick(locale, '剖面高度偵測', '標高プローブ', 'Elevation probe')}
        />
      </label>

      <div className="fg-demo-kpi-row">
        <div className="fg-demo-kpi">
          <span>{pick(locale, '預估行進時間', '推定行動時間', 'Est. Moving Time')}</span>
          <strong>{totalHours} h</strong>
        </div>
        <div className={`fg-demo-kpi ${arrivesAfterSunset ? 'is-danger' : ''}`}>
          <span>{pick(locale, '日落狀態 (16:52)', '日没判定 (16:52)', 'Sunset Check (16:52)')}</span>
          <strong>
            {arrivesAfterSunset
              ? pick(locale, '⚠ 晚於日落', '⚠ 日没後到着', '⚠ After Sunset')
              : overnight
                ? pick(locale, '✓ 兩日行程', '✓ 1泊2日分割', '✓ Split into 2 days')
                : pick(locale, '✓ 日落前抵達', '✓ 日没前到着', '✓ Before Sunset')}
          </strong>
        </div>
      </div>

      <div className="fg-demo-pill-row">
        {([75, 100, 125] as const).map((p) => (
          <button
            key={p}
            type="button"
            className={`fg-demo-btn ${pace === p ? 'is-active' : ''}`}
            aria-pressed={pace === p}
            onClick={() => setPace(p)}
          >
            {pick(locale, `配速 ${p}%`, `ペース ${p}%`, `Pace ${p}%`)}
          </button>
        ))}
        <button
          type="button"
          className={`fg-demo-btn ${overnight ? 'is-active' : ''}`}
          aria-pressed={overnight}
          onClick={() => setOvernight((v) => !v)}
        >
          ⛺ {pick(locale, '過夜切分', '宿泊分割', 'Overnight')}
        </button>
        <button
          type="button"
          className={`fg-demo-btn ${showContours ? 'is-active' : ''}`}
          aria-pressed={showContours}
          onClick={() => setShowContours((v) => !v)}
        >
          〰 {pick(locale, '等高線', '等高線', 'Contours')}
        </button>
      </div>

      <div className="fg-demo-pill-row">
        {([
          ['osm', 'OSM'],
          ['gsi', pick(locale, 'GSI 標準', '地理院 標準', 'GSI Standard')],
          ['photo', pick(locale, 'GSI 航照', '地理院 航空写真', 'GSI Aerial')],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`fg-demo-btn ${basemap === id ? 'is-active' : ''}`}
            aria-pressed={basemap === id}
            onClick={() => setBasemap(id)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

/* 5. Weather Forecast Demo — with elevation band mountain diagram & snow bars */
function DemoWeatherForecast({ locale }: { locale: SupportedLocale }) {
  const [band, setBand] = useState<'top' | 'mid' | 'base'>('top');
  const baseEle = 320;
  const bandEle = band === 'top' ? 1308 : band === 'mid' ? 820 : 320;
  const lapseOffset = -((bandEle - baseEle) / 100) * 0.65;

  const slots = [
    { time: '09:00', baseTemp: -2.0, snowCm: 6, wind: 18, dir: 'NW ↘' },
    { time: '12:00', baseTemp: -0.5, snowCm: 4, wind: 22, dir: 'W →' },
    { time: '15:00', baseTemp: -1.2, snowCm: 9, wind: 28, dir: 'WNW ↘' },
    { time: '18:00', baseTemp: -3.4, snowCm: 12, wind: 24, dir: 'NW ↘' },
  ];

  const bandLabels = {
    top: pick(locale, '山頂 1,308m', '山頂 1,308m', 'Top 1,308m'),
    mid: pick(locale, '中段 820m', '中腹 820m', 'Mid 820m'),
    base: pick(locale, '山麓 320m', '山麓 320m', 'Base 320m'),
  };

  const activeY = band === 'top' ? 18 : band === 'mid' ? 40 : 62;

  return (
    <div className="fg-demo-stack">
      <div className="fg-demo-svg-box">
        <svg viewBox="0 0 320 76" className="fg-demo-svg" role="img" aria-label="Elevation band selector">
          <rect x="0" y="0" width="320" height="76" rx="10" fill="#eef6fc" />
          <polygon points="10,72 95,12 180,72" fill="#cbd5e1" />
          <polygon points="75,26 95,12 115,26" fill="#ffffff" opacity="0.8" />
          <rect x="0" y={activeY - 10} width="320" height="20" fill="#0284c7" opacity="0.16" />
          <line x1="0" y1={activeY} x2="320" y2={activeY} stroke="#0284c7" strokeWidth="1.8" strokeDasharray="5 3" />
          <text x="194" y="22" fill={band === 'top' ? '#0369a1' : '#64748b'} fontSize="10" fontWeight="800">
            Top · 1,308m
          </text>
          <text x="194" y="44" fill={band === 'mid' ? '#0369a1' : '#64748b'} fontSize="10" fontWeight="800">
            Mid · 820m
          </text>
          <text x="194" y="66" fill={band === 'base' ? '#0369a1' : '#64748b'} fontSize="10" fontWeight="800">
            Base · 320m
          </text>
        </svg>
      </div>

      <div className="fg-demo-pill-row">
        {(['top', 'mid', 'base'] as const).map((b) => (
          <button
            key={b}
            type="button"
            className={`fg-demo-btn ${band === b ? 'is-active' : ''}`}
            aria-pressed={band === b}
            onClick={() => setBand(b)}
          >
            {bandLabels[b]}
          </button>
        ))}
      </div>

      <div className="fg-demo-weather-grid" data-testid="weather-demo-grid">
        {slots.map((s) => {
          const temp = (s.baseTemp + lapseOffset).toFixed(1);
          const snow = Math.round(s.snowCm * (band === 'top' ? 1.25 : band === 'mid' ? 1.0 : 0.75));
          const wind = Math.round(s.wind * (band === 'top' ? 1.35 : band === 'mid' ? 1.0 : 0.7));
          const barH = Math.max(6, Math.min(26, snow * 1.6));
          return (
            <div key={s.time} className="fg-demo-weather-card">
              <div className="fg-demo-weather-time">{s.time}</div>
              <div className="fg-demo-weather-temp">{temp}°C</div>
              <div className="fg-demo-snow-bar-wrap">
                <div className="fg-demo-snow-bar" style={{ height: barH }} />
              </div>
              <div className="fg-demo-weather-meta">❄ {snow} cm</div>
              <div className="fg-demo-weather-meta">💨 {wind} km/h</div>
              <div className="fg-demo-weather-meta">{s.dir}</div>
            </div>
          );
        })}
      </div>

      <div className="fg-demo-readout">
        {pick(
          locale,
          `依據標準大氣遞減率 (-0.65°C / 100m) 換算：相較山麓溫差 ${lapseOffset.toFixed(1)}°C`,
          `標準大気減率 (-0.65°C / 100m) 補正：山麓比 ${lapseOffset.toFixed(1)}°C`,
          `Standard lapse rate (-0.65°C / 100m): ${lapseOffset.toFixed(1)}°C vs. base`,
        )}
      </div>
    </div>
  );
}

/* 6. Relive 3D Replay & Season Heatmap Demo — triple mode switcher */
function DemoReliveSeason({ locale }: { locale: SupportedLocale }) {
  const [tab, setTab] = useState<'relive' | 'heatmap' | 'poster'>('relive');
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(32);
  const [colorMode, setColorMode] = useState<'speed' | 'slope'>('speed');
  const [privacyMask, setPrivacyMask] = useState(false);
  const [heatMode, setHeatMode] = useState<'density' | 'speed'>('density');
  const [posterRatio, setPosterRatio] = useState<'story' | 'square'>('story');

  useEffect(() => {
    if (!playing || tab !== 'relive') return;
    const id = window.setInterval(() => {
      setProgress((prev) => (prev >= 100 ? 0 : prev + 2));
    }, 80);
    return () => window.clearInterval(id);
  }, [playing, tab]);

  const points: Array<[number, number]> = [
    [28, 30],
    [76, 48],
    [118, 38],
    [164, 72],
    [212, 60],
    [258, 96],
    [292, 114],
  ];
  const idx = Math.min(points.length - 1, Math.floor((progress / 100) * (points.length - 1)));
  const [dotX, dotY] = points[idx];
  const speed = Math.round(28 + Math.sin(progress * 0.14) * 20 + 14);
  const ele = Math.round(1260 - (progress / 100) * 890);
  const showPhotoPin = progress >= 45 && progress <= 75;

  return (
    <div className="fg-demo-stack">
      <div className="fg-demo-mode-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'relive'}
          className={`fg-demo-mode-tab ${tab === 'relive' ? 'is-active' : ''}`}
          onClick={() => setTab('relive')}
        >
          🎬 {pick(locale, '3D 軌跡回放', '3D リプレイ', '3D Replay')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'heatmap'}
          className={`fg-demo-mode-tab ${tab === 'heatmap' ? 'is-active' : ''}`}
          onClick={() => {
            setPlaying(false);
            setTab('heatmap');
          }}
        >
          🔥 {pick(locale, '雪季熱力圖', 'ヒートマップ', 'Season Heatmap')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'poster'}
          className={`fg-demo-mode-tab ${tab === 'poster' ? 'is-active' : ''}`}
          onClick={() => {
            setPlaying(false);
            setTab('poster');
          }}
        >
          🖼 {pick(locale, '年度海報', 'まとめポスター', 'Wrapped Poster')}
        </button>
      </div>

      {tab === 'relive' ? (
        <>
          <div className="fg-demo-svg-box">
            <svg viewBox="0 0 320 135" className="fg-demo-svg" role="img" aria-label="3D Replay track preview">
              <rect x="0" y="0" width="320" height="135" rx="10" fill="#0f172a" />
              <polyline
                points={points.map((p) => p.join(',')).join(' ')}
                fill="none"
                stroke="#334155"
                strokeWidth="6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <polyline
                points={points.slice(0, idx + 1).map((p) => p.join(',')).join(' ')}
                fill="none"
                stroke={colorMode === 'speed' ? '#38bdf8' : '#f97316'}
                strokeWidth="5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {privacyMask && (
                <>
                  <circle cx="28" cy="30" r="18" fill="#64748b" opacity="0.55" stroke="#cbd5e1" strokeDasharray="3 3" />
                  <circle cx="292" cy="114" r="18" fill="#64748b" opacity="0.55" stroke="#cbd5e1" strokeDasharray="3 3" />
                </>
              )}
              {showPhotoPin && (
                <g>
                  <circle cx="164" cy="72" r="10" fill="#f59e0b" stroke="#ffffff" strokeWidth="1.5" />
                  <text x="164" y="75.5" textAnchor="middle" fontSize="10">
                    📷
                  </text>
                </g>
              )}
              <circle cx={dotX} cy={dotY} r="7" fill="#ffffff" stroke="#0ea5e9" strokeWidth="3" />
              <text x="14" y="20" fill="#e2e8f0" fontSize="10.5" fontWeight="700">
                {speed} km/h · {ele} m
              </text>
              <text x="218" y="20" fill="#94a3b8" fontSize="10" fontWeight="600">
                {colorMode === 'speed'
                  ? pick(locale, '速度著色', '速度カラー', 'Speed color')
                  : pick(locale, '坡度著色', '斜度カラー', 'Slope color')}
              </text>
            </svg>
          </div>

          <div className="fg-demo-pill-row">
            <button
              type="button"
              className={`fg-demo-btn ${playing ? 'is-active' : ''}`}
              onClick={() => setPlaying((p) => !p)}
            >
              {playing
                ? pick(locale, '⏸ 暫停', '⏸ 停止', '⏸ Pause')
                : pick(locale, '▶ 播放', '▶ 再生', '▶ Play')}
            </button>
            <button
              type="button"
              className={`fg-demo-btn ${colorMode === 'speed' ? 'is-active' : ''}`}
              onClick={() => setColorMode('speed')}
            >
              {pick(locale, '速度配色', '速度', 'Speed')}
            </button>
            <button
              type="button"
              className={`fg-demo-btn ${colorMode === 'slope' ? 'is-active' : ''}`}
              onClick={() => setColorMode('slope')}
            >
              {pick(locale, '坡度配色', '斜度', 'Slope')}
            </button>
            <button
              type="button"
              className={`fg-demo-btn ${privacyMask ? 'is-active' : ''}`}
              aria-pressed={privacyMask}
              onClick={() => setPrivacyMask((v) => !v)}
            >
              🛡 {pick(locale, '隱私遮罩', 'プライバシー', 'Privacy')}
            </button>
          </div>

          <label className="fg-demo-slider-label">
            <span>
              {pick(locale, '回放進度', '再生位置', 'Progress')}: <strong>{progress}%</strong>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={progress}
              onChange={(e) => {
                setPlaying(false);
                setProgress(Number(e.target.value));
              }}
            />
          </label>
        </>
      ) : tab === 'heatmap' ? (
        <div data-testid="relive-heatmap-view" className="fg-demo-stack">
          <div className="fg-demo-svg-box">
            <svg viewBox="0 0 320 135" className="fg-demo-svg" role="img" aria-label="Season heatmap preview">
              <rect x="0" y="0" width="320" height="135" rx="10" fill="#0f172a" />
              {/* Glowing multi-run lines */}
              {[
                { d: 'M60,22 Q110,60 155,112', w: heatMode === 'density' ? 10 : 5, c: heatMode === 'density' ? '#ef4444' : '#38bdf8' },
                { d: 'M95,28 Q145,55 182,114', w: heatMode === 'density' ? 7 : 8, c: heatMode === 'density' ? '#f97316' : '#f43f5e' },
                { d: 'M165,24 Q195,62 232,112', w: 5, c: heatMode === 'density' ? '#facc15' : '#22c55e' },
                { d: 'M218,32 Q250,70 282,108', w: 3.5, c: '#38bdf8' },
              ].map((line, i) => (
                <g key={i}>
                  <path d={line.d} fill="none" stroke={line.c} strokeWidth={line.w + 5} strokeLinecap="round" opacity="0.28" />
                  <path d={line.d} fill="none" stroke={line.c} strokeWidth={line.w * 0.6} strokeLinecap="round" opacity="0.95" />
                </g>
              ))}
              <text x="14" y="20" fill="#f8fafc" fontSize="10.5" fontWeight="700">
                2025/26 · 14 {pick(locale, '天', '日', 'days')} · 42.8 km {pick(locale, '總落差', '累計', 'vert')}
              </text>
            </svg>
          </div>
          <div className="fg-demo-pill-row">
            <button
              type="button"
              className={`fg-demo-btn ${heatMode === 'density' ? 'is-active' : ''}`}
              onClick={() => setHeatMode('density')}
            >
              {pick(locale, '滑行密度', '滑走密度', 'Density')}
            </button>
            <button
              type="button"
              className={`fg-demo-btn ${heatMode === 'speed' ? 'is-active' : ''}`}
              onClick={() => setHeatMode('speed')}
            >
              {pick(locale, '最高時速', '最高速度', 'Top Speed')}
            </button>
          </div>
          <div className="fg-demo-bag-card">
            <div className="fg-demo-bag-head">
              <span>{pick(locale, '滑過的雪道', '滑ったコース', 'Runs skied')}</span>
              <strong>18 / 24 (75%)</strong>
            </div>
            <div className="fg-demo-progress-wrap">
              <div className="fg-demo-progress-bar is-done" style={{ width: '75%' }} />
            </div>
          </div>
        </div>
      ) : (
        <div data-testid="relive-poster-view" className="fg-demo-stack">
          <div className="fg-demo-pill-row">
            <button
              type="button"
              className={`fg-demo-btn ${posterRatio === 'story' ? 'is-active' : ''}`}
              onClick={() => setPosterRatio('story')}
            >
              9:16 Story
            </button>
            <button
              type="button"
              className={`fg-demo-btn ${posterRatio === 'square' ? 'is-active' : ''}`}
              onClick={() => setPosterRatio('square')}
            >
              1:1 Square
            </button>
          </div>
          <div className={`fg-demo-poster is-${posterRatio}`}>
            <div>
              <div className="fg-demo-poster-eyebrow">2025/26 SEASON WRAPPED</div>
              <div className="fg-demo-poster-title">
                {pick(locale, '我的雪季回顧', 'シーズンまとめ', 'My Ski Season')}
              </div>
            </div>
            <div className="fg-demo-poster-grid">
              <div className="fg-demo-poster-stat">
                <span>{pick(locale, '滑行天數', '滑走日数', 'Ski Days')}</span>
                <strong>14</strong>
              </div>
              <div className="fg-demo-poster-stat">
                <span>{pick(locale, '總落差', '累計標高差', 'Vert Drop')}</span>
                <strong>42.8 km</strong>
              </div>
              <div className="fg-demo-poster-stat">
                <span>{pick(locale, '最高時速', '最高速度', 'Top Speed')}</span>
                <strong>64 km/h</strong>
              </div>
              <div className="fg-demo-poster-stat">
                <span>{pick(locale, '造訪雪場', 'スキー場数', 'Resorts')}</span>
                <strong>4</strong>
              </div>
            </div>
            <div className="fg-demo-poster-foot">
              <span>3D Ski Resort Map</span>
              <span>{posterRatio === 'story' ? '1080×1920' : '1080×1080'}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* 7. Offline Packs & GPS Recording Demo — real download progress + speed sparkline */
function DemoOfflineRecording({ locale }: { locale: SupportedLocale }) {
  const [dlProgress, setDlProgress] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [recordingMode, setRecordingMode] = useState<'ski' | 'lift'>('ski');
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
    };
  }, []);

  const triggerDownload = () => {
    if (downloaded) {
      setDownloaded(false);
      setDlProgress(0);
      return;
    }
    if (downloading) return;
    setDownloading(true);
    setDlProgress(10);
    timerRef.current = window.setInterval(() => {
      setDlProgress((prev) => {
        if (prev >= 100) {
          if (timerRef.current !== null) {
            window.clearInterval(timerRef.current);
            timerRef.current = null;
          }
          setDownloading(false);
          setDownloaded(true);
          return 100;
        }
        return Math.min(100, prev + 22);
      });
    }, 110);
  };

  return (
    <div className="fg-demo-stack">
      <div className="fg-demo-offline-card">
        <div>
          <div className="fg-demo-offline-title">
            {pick(locale, '二世谷聯合雪場 (Niseko United)', 'ニセコユナイテッド', 'Niseko United')}
          </div>
          <div className="fg-demo-offline-sub">
            {downloaded
              ? pick(locale, '✈️ 飛航離線就緒 · 8.4 MB', '✈️ 機内モード対応 · 8.4 MB', '✈️ Offline Ready · 8.4 MB')
              : downloading
                ? pick(locale, `下載離線圖資中... ${dlProgress}%`, `保存中... ${dlProgress}%`, `Downloading... ${dlProgress}%`)
                : pick(locale, '尚未下載離線包 · 8.4 MB', '未ダウンロード · 8.4 MB', 'Not downloaded · 8.4 MB')}
          </div>
        </div>
        <button
          type="button"
          className={`fg-demo-btn ${downloaded ? 'is-success' : 'is-active'}`}
          onClick={triggerDownload}
        >
          {downloaded
            ? pick(locale, '已下載 ✓', '保存済 ✓', 'Downloaded ✓')
            : downloading
              ? `${dlProgress}%`
              : pick(locale, '模擬下載', '保存デモ', 'Simulate Download')}
        </button>
        {(downloading || downloaded) && (
          <div className="fg-demo-progress-wrap">
            <div
              className={`fg-demo-progress-bar ${downloaded ? 'is-done' : ''}`}
              style={{ width: `${dlProgress}%` }}
            />
          </div>
        )}
      </div>

      <div className="fg-demo-svg-box">
        <svg viewBox="0 0 320 76" className="fg-demo-svg" role="img" aria-label="Speed sparkline">
          <rect x="0" y="0" width="320" height="76" rx="10" fill="#f8fafc" />
          {/* Highlight active segment */}
          {recordingMode === 'ski' ? (
            <rect x="115" y="6" width="88" height="64" rx="6" fill="#0ea5e9" opacity="0.14" />
          ) : (
            <rect x="206" y="6" width="94" height="64" rx="6" fill="#f97316" opacity="0.14" />
          )}
          <polyline
            points="14,58 45,42 75,30 104,18 126,56 154,60 182,48 202,22 232,26 266,24 298,22"
            fill="none"
            stroke="#1d5c99"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <text x="122" y="18" fill={recordingMode === 'ski' ? '#0284c7' : '#64748b'} fontSize="9.5" fontWeight="800">
            {pick(locale, '滑行段', '滑走', 'Ski Run')}
          </text>
          <text x="220" y="18" fill={recordingMode === 'lift' ? '#c2410c' : '#64748b'} fontSize="9.5" fontWeight="800">
            {pick(locale, '纜車段', 'リフト', 'Lift Ride')}
          </text>
        </svg>
      </div>

      <div className="fg-demo-pill-row">
        <button
          type="button"
          className={`fg-demo-btn ${recordingMode === 'ski' ? 'is-active' : ''}`}
          aria-pressed={recordingMode === 'ski'}
          onClick={() => setRecordingMode('ski')}
        >
          ⛷ {pick(locale, '滑行段落', '滑走中', 'Ski Run')}
        </button>
        <button
          type="button"
          className={`fg-demo-btn ${recordingMode === 'lift' ? 'is-active' : ''}`}
          aria-pressed={recordingMode === 'lift'}
          onClick={() => setRecordingMode('lift')}
        >
          🚡 {pick(locale, '搭乘纜車', 'リフト乗車', 'Lift Ride')}
        </button>
      </div>

      <div className="fg-demo-kpi-row is-3">
        <div className="fg-demo-kpi">
          <span>{pick(locale, '滑行趟數', '本数', 'Runs')}</span>
          <strong>{recordingMode === 'ski' ? '7' : '6'}</strong>
        </div>
        <div className="fg-demo-kpi">
          <span>{pick(locale, '最高時速', '最高速度', 'Top Speed')}</span>
          <strong>{recordingMode === 'ski' ? '64 km/h' : '18 km/h'}</strong>
        </div>
        <div className="fg-demo-kpi">
          <span>{pick(locale, '累計落差', '累計標高差', 'Vert Drop')}</span>
          <strong>4,320 m</strong>
        </div>
      </div>
    </div>
  );
}

/* 8. Team Sync & BLE Safety Rope Demo — pulsing rings & signal bars */
function DemoTeamBle({ locale }: { locale: SupportedLocale }) {
  const [distance, setDistance] = useState(28);
  const rssi = Math.round(-48 - distance * 0.45);
  const state = distance <= 40 ? 'safe' : distance <= 75 ? 'warn' : 'alert';
  const bars = state === 'safe' ? 4 : state === 'warn' ? 2 : 1;

  const statusText =
    state === 'safe'
      ? pick(locale, '安全連線中', '安全に接続中', 'Connected (Safe)')
      : state === 'warn'
        ? pick(locale, '距離偏遠，請留意', '距離が広がっています', 'Caution — Drifting Apart')
        : pick(locale, '超距斷線告警！', '切断アラート！', 'Separated — Alert Triggered!');

  const strokeColor = state === 'safe' ? '#16a34a' : state === 'warn' ? '#d97706' : '#dc2626';
  const peerX = 160 + Math.min(115, distance * 0.95);

  return (
    <div className="fg-demo-stack">
      <div className="fg-demo-svg-box">
        <svg viewBox="0 0 320 135" className="fg-demo-svg" role="img" aria-label="BLE safety rope radar demo">
          <rect x="0" y="0" width="320" height="135" rx="10" fill="#f8fafc" />
          <circle cx="160" cy="68" r="28" fill="none" stroke="#cbd5e1" strokeDasharray="4 4" />
          <circle cx="160" cy="68" r="56" fill="none" stroke="#cbd5e1" strokeDasharray="4 4" />
          <circle cx="160" cy="68" r="88" fill="none" stroke="#e2e8f0" strokeDasharray="4 4" />
          {/* Pulse rings */}
          <circle cx="160" cy="68" r="14" fill="none" stroke="#1d5c99" strokeWidth="2" className="fg-demo-pulse" />
          {state === 'alert' && (
            <circle cx={peerX} cy="68" r="12" fill="none" stroke="#dc2626" strokeWidth="2.5" className="fg-demo-pulse" />
          )}
          <line
            x1="160"
            y1="68"
            x2={peerX}
            y2="68"
            stroke={strokeColor}
            strokeWidth="3"
            strokeDasharray={state === 'alert' ? '5 4' : undefined}
          />
          <circle cx="160" cy="68" r="9" fill="#1d5c99" />
          <text x="148" y="92" fill="#18334b" fontSize="9.5" fontWeight="700">
            {pick(locale, '自己', '自分', 'You')}
          </text>
          <circle cx={peerX} cy="68" r="8" fill={strokeColor} />
          <text x={Math.max(18, peerX - 18)} y="52" fill={strokeColor} fontSize="10" fontWeight="700">
            {distance} m
          </text>
          <text x="12" y="20" fill={strokeColor} fontSize="11" fontWeight="800" data-testid="ble-status-text">
            {statusText}
          </text>
          <text x="236" y="20" fill="#475569" fontSize="10" fontWeight="700">
            RSSI {rssi} dBm
          </text>
        </svg>
      </div>

      <div className="fg-demo-readout" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>{pick(locale, 'BLE 訊號強度', 'BLE 信号強度', 'BLE Signal Strength')}</span>
        <div className="fg-demo-signal-bars" aria-label="Signal strength">
          {[1, 2, 3, 4].map((n) => (
            <span
              key={n}
              className={`fg-demo-signal-bar ${
                n <= bars ? (state === 'safe' ? 'is-on' : state === 'warn' ? 'is-warn' : 'is-alert') : ''
              }`}
              style={{ height: 4 + n * 3 }}
            />
          ))}
        </div>
      </div>

      <label className="fg-demo-slider-label">
        <span>
          {pick(locale, '模擬隊友距離', 'メンバー距離', 'Simulated Peer Distance')}:{' '}
          <strong>{distance} m</strong>
        </span>
        <input
          type="range"
          min={5}
          max={120}
          step={1}
          value={distance}
          onChange={(e) => setDistance(Number(e.target.value))}
          aria-label={pick(locale, '模擬隊友距離', 'メンバー距離', 'Simulated peer distance')}
        />
      </label>
    </div>
  );
}

/* 9. Safety Watch & AR Peak Finder Demo — panning mountain skyline & compass strip */
function DemoSafetyAr({ locale }: { locale: SupportedLocale }) {
  const [watchState, setWatchState] = useState<'active' | 'stale' | 'overdue' | 'sos'>('active');
  const [azimuth, setAzimuth] = useState(145);
  const [showSosMsg, setShowSosMsg] = useState(false);
  const [copied, setCopied] = useState(false);

  const sosText =
    '[SOS] 42.8624, 140.6651 | 1,180m | Niseko United | Patrol: 0136-22-0109';

  const copySos = async () => {
    try {
      await navigator.clipboard?.writeText(sosText);
    } catch {
      // Ignore clipboard failures in restricted environments
    }
    setCopied(true);
  };

  const watchLabels: Record<typeof watchState, string> = {
    active: pick(locale, '正常滑行中 · 剛剛更新', '通常滑走中 · たった今更新', 'Active · Just updated'),
    stale: pick(locale, '訊號離線過久 (25 分未回報)', '電波未受信 (25分前更新)', 'Stale Signal (25m ago)'),
    overdue: pick(locale, '逾時未歸！請嘗試聯繫', '帰還時刻超過！確認してください', 'Overdue — Check in now'),
    sos: pick(locale, '🚨 緊急 SOS 求救觸發', '🚨 緊急 SOS 発信中', '🚨 Emergency SOS Active'),
  };

  const peaks = [
    { name: pick(locale, '羊蹄山 1,898m', '羊蹄山 1,898m', 'Mt. Yotei 1,898m'), deg: 140, dist: '12.4 km' },
    { name: pick(locale, '安努普利 1,308m', 'アンヌプリ 1,308m', 'Annupuri 1,308m'), deg: 265, dist: '3.1 km' },
    { name: pick(locale, '尻別岳 1,107m', '尻別岳 1,107m', 'Shiribetsu 1,107m'), deg: 112, dist: '9.8 km' },
  ];

  const cardinals = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const cardinal = cardinals[Math.round((azimuth % 360) / 45) % 8];
  const skylineShift = -((azimuth % 360) / 360) * 180;

  return (
    <div className="fg-demo-stack">
      <div className={`fg-demo-watch-banner is-${watchState}`} data-testid="watch-demo-banner">
        <strong>{watchLabels[watchState]}</strong>
        <span>42.8624° N, 140.6651° E · 1,180m</span>
      </div>

      <div className="fg-demo-pill-row">
        {([
          ['active', pick(locale, '正常', '通常', 'Active')],
          ['stale', pick(locale, '離線', '未受信', 'Stale')],
          ['overdue', pick(locale, '逾時', '超過', 'Overdue')],
          ['sos', 'SOS'],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`fg-demo-btn ${watchState === id ? 'is-active' : ''}`}
            aria-pressed={watchState === id}
            onClick={() => setWatchState(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="fg-demo-ar-view">
        {/* Panning mountain silhouette */}
        <svg viewBox="0 0 500 110" preserveAspectRatio="none" className="fg-demo-ar-mountains">
          <g transform={`translate(${skylineShift}, 0)`}>
            <polygon points="0,110 60,64 120,88 190,46 250,82 325,52 390,90 450,58 520,110" fill="#334155" opacity="0.55" />
            <polygon points="150,110 215,58 280,110 350,62 430,110" fill="#1e293b" opacity="0.6" />
          </g>
        </svg>
        <div className="fg-demo-ar-horizon" />
        <div className="fg-demo-ar-heading">AR {azimuth}°</div>
        <div className="fg-demo-ar-compass">{cardinal}</div>
        {peaks.map((p) => {
          const delta = ((p.deg - azimuth + 540) % 360) - 180;
          if (Math.abs(delta) > 55) return null;
          const leftPct = 50 + (delta / 55) * 44;
          return (
            <div key={p.name} className="fg-demo-ar-pin" style={{ left: `${leftPct}%` }}>
              <span>▲ {p.name}</span>
              <span className="fg-demo-ar-pin-dist">{p.dist}</span>
            </div>
          );
        })}
      </div>

      <label className="fg-demo-slider-label">
        <span>
          {pick(locale, 'AR 相機方位角', 'AR カメラ方位', 'AR Camera Azimuth')}:{' '}
          <strong>{azimuth}° ({cardinal})</strong>
        </span>
        <input
          type="range"
          min={0}
          max={360}
          value={azimuth}
          onChange={(e) => setAzimuth(Number(e.target.value))}
          aria-label={pick(locale, 'AR 相機方位角', 'AR カメラ方位', 'AR camera azimuth')}
        />
      </label>

      <div className="fg-demo-sos-card">
        <div className="fg-demo-sos-head">
          <span>🚨 {pick(locale, 'SOS 求救訊息預覽', 'SOS テキストプレビュー', 'SOS Message Preview')}</span>
          <button
            type="button"
            className="fg-demo-btn"
            onClick={() => {
              setShowSosMsg((v) => !v);
              setCopied(false);
            }}
          >
            {showSosMsg
              ? pick(locale, '收合', '閉じる', 'Hide')
              : pick(locale, '展開預覽', '表示', 'Preview')}
          </button>
        </div>
        {showSosMsg && (
          <>
            <pre className="fg-demo-sos-code">{sosText}</pre>
            <button
              type="button"
              className={`fg-demo-btn ${copied ? 'is-success' : 'is-active'}`}
              onClick={copySos}
            >
              {copied
                ? pick(locale, '已複製 ✓', 'コピー済 ✓', 'Copied ✓')
                : pick(locale, '複製求救訊息', 'メッセージをコピー', 'Copy SOS Message')}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function DemoFirebaseSetup({ locale }: { locale: SupportedLocale }) {
  const [mode, setMode] = useState<'personal' | 'public'>('personal');
  const [projectId, setProjectId] = useState('my-ski-map');
  const [region, setRegion] = useState('asia-southeast1');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [checked, setChecked] = useState<boolean[]>([false, false, false, false, false]);

  const sanitizedId =
    projectId
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'my-ski-map';

  const rtdbUrl = `https://${sanitizedId}-default-rtdb.${region}.firebasedatabase.app`;

  const vercelPct = mode === 'personal' ? 1 : 100;
  const rtdbPct = mode === 'personal' ? 5 : 100;

  const checklistLabels =
    locale === 'ja'
      ? [
          'GitHub アカウント作成 & Repo Fork',
          'Firebase Spark 作成 & ルール公開',
          'Vercel 公開 & VITE_FIREBASE_RTDB_URL 設定',
          'Android APK / iOS IPA 準備',
          'スマホへインストール & 接続確認',
        ]
      : locale === 'en' || locale === 'fr'
        ? [
            'Create GitHub account & fork repos',
            'Create Firebase Spark project & publish rules',
            'Deploy Vercel & set VITE_FIREBASE_RTDB_URL',
            'Prepare Android APK / iOS IPA',
            'Install on phone & test live sync',
          ]
        : [
            '建立 GitHub 帳號並 Fork／上傳倉庫',
            '建立免費 Firebase Spark 專案並發布規則',
            '部署 Vercel 並設定 VITE_FIREBASE_RTDB_URL',
            '打包 Android APK / iOS IPA（或填入 iOS 設定）',
            '安裝到手機並測試即時小隊／守護連線',
          ];

  const doneCount = checked.filter(Boolean).length;

  const copyRtdbUrl = () => {
    try {
      navigator.clipboard?.writeText(rtdbUrl);
    } catch {
      // Clipboard API may be unavailable in test/restricted environments
    }
    setCopiedUrl(true);
  };

  return (
    <div className="fg-demo-stack">
      <div className="fg-demo-card">
        <div className="fg-demo-card-title">
          {pick(locale, '1. 免費額度模擬比較', '1. 無料枠の使用量比較', '1. Free-Tier Quota Comparison')}
        </div>
        <div className="fg-demo-btn-row" role="group" aria-label={pick(locale, '使用情境切換', '利用規模の切替', 'Usage mode')}>
          <button
            type="button"
            className={`fg-demo-btn ${mode === 'personal' ? 'is-active' : ''}`}
            onClick={() => setMode('personal')}
          >
            {pick(locale, '自建自用（1～5 人）', '自分専用（1〜5人）', 'Personal / Small Group (1–5)')}
          </button>
          <button
            type="button"
            className={`fg-demo-btn ${mode === 'public' ? 'is-active' : ''}`}
            onClick={() => setMode('public')}
          >
            {pick(locale, '公開共用（10,000+ 人）', '公開共有（10,000人+）', 'Shared Public App (10,000+)')}
          </button>
        </div>

        <div className="fg-demo-quota-list" data-testid="firebase-quota-summary">
          <div className="fg-demo-quota-row">
            <div className="fg-demo-quota-meta">
              <span>{pick(locale, 'Vercel 每月流量（免費 100 GB）', 'Vercel 月間通信量（無料 100 GB）', 'Vercel Bandwidth (100 GB free)')}</span>
              <strong>
                {mode === 'personal'
                  ? pick(locale, '< 1 GB（$0/月）', '< 1 GB（$0/月）', '< 1 GB ($0/mo)')
                  : pick(locale, '> 800 GB（爆表需付費）', '> 800 GB（超過・有料必須）', '> 800 GB (exceeded)')}
              </strong>
            </div>
            <div className="fg-demo-quota-track">
              <div
                className={`fg-demo-quota-fill ${mode === 'personal' ? 'is-ok' : 'is-over'}`}
                style={{ width: `${vercelPct}%` }}
              />
            </div>
          </div>

          <div className="fg-demo-quota-row">
            <div className="fg-demo-quota-meta">
              <span>{pick(locale, 'Firebase 同時在線（Spark 免費 100 人）', 'Firebase 同時接続（Spark 無料 100人）', 'Firebase Concurrent (100 free)')}</span>
              <strong>
                {mode === 'personal'
                  ? pick(locale, '5 人（5% · 近乎無限）', '5 人（5%・余裕あり）', '5 users (5% · abundant)')
                  : pick(locale, '500+ 人（爆表斷線）', '500+ 人（上限超過）', '500+ users (limit hit)')}
              </strong>
            </div>
            <div className="fg-demo-quota-track">
              <div
                className={`fg-demo-quota-fill ${mode === 'personal' ? 'is-ok' : 'is-over'}`}
                style={{ width: `${rtdbPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      <div className="fg-demo-card">
        <div className="fg-demo-card-title">
          {pick(locale, '2. VITE_FIREBASE_RTDB_URL 產生器', '2. VITE_FIREBASE_RTDB_URL 生成ツール', '2. VITE_FIREBASE_RTDB_URL Generator')}
        </div>
        <div className="fg-demo-form-grid">
          <label className="fg-demo-field">
            <span>{pick(locale, 'Firebase 專案代號', 'プロジェクト ID', 'Project ID')}</span>
            <input
              type="text"
              className="fg-demo-input"
              aria-label={pick(locale, 'Firebase 專案代號', 'Firebase プロジェクト ID', 'Firebase Project ID')}
              value={projectId}
              onChange={(e) => {
                setProjectId(e.target.value);
                setCopiedUrl(false);
              }}
              placeholder="my-ski-map"
            />
          </label>
          <label className="fg-demo-field">
            <span>{pick(locale, '資料庫區域', 'リージョン', 'Region')}</span>
            <select
              className="fg-demo-input"
              aria-label={pick(locale, '資料庫區域', 'リージョン', 'Database Region')}
              value={region}
              onChange={(e) => {
                setRegion(e.target.value);
                setCopiedUrl(false);
              }}
            >
              <option value="asia-southeast1">asia-southeast1 (Singapore)</option>
              <option value="us-central1">us-central1 (US)</option>
              <option value="europe-west1">europe-west1 (Belgium)</option>
            </select>
          </label>
        </div>
        <div className="fg-demo-url-box">
          <code data-testid="generated-rtdb-url">{rtdbUrl}</code>
          <button
            type="button"
            className={`fg-demo-btn ${copiedUrl ? 'is-success' : 'is-active'}`}
            onClick={copyRtdbUrl}
          >
            {copiedUrl
              ? pick(locale, '已複製 ✓', 'コピー済 ✓', 'Copied ✓')
              : pick(locale, '複製網址', 'URL をコピー', 'Copy URL')}
          </button>
        </div>
      </div>

      <div className="fg-demo-card">
        <div className="fg-demo-card-title-row">
          <span className="fg-demo-card-title">
            {pick(locale, '3. 自建完成度檢查清單', '3. 構築チェックリスト', '3. Setup Progress Checklist')}
          </span>
          <span className="fg-demo-check-count" data-testid="firebase-checklist-count">
            {doneCount} / {checklistLabels.length}
          </span>
        </div>
        <div className="fg-demo-checklist">
          {checklistLabels.map((label, idx) => (
            <label key={label} className={`fg-demo-check-item ${checked[idx] ? 'is-done' : ''}`}>
              <input
                type="checkbox"
                checked={checked[idx]}
                onChange={() =>
                  setChecked((prev) => prev.map((v, i) => (i === idx ? !v : v)))
                }
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}

export function FeatureDemoWidget({
  featureId,
  locale,
}: {
  featureId: FeatureId;
  locale: SupportedLocale;
}) {
  switch (featureId) {
    case '3d-resort':
      return <Demo3dResort locale={locale} />;
    case 'terrain-analysis':
      return <DemoTerrainAnalysis locale={locale} />;
    case 'route-navigation':
      return <DemoRouteNavigation locale={locale} />;
    case 'explore-planner':
      return <DemoExplorePlanner locale={locale} />;
    case 'weather-forecast':
      return <DemoWeatherForecast locale={locale} />;
    case 'relive-season':
      return <DemoReliveSeason locale={locale} />;
    case 'offline-recording':
      return <DemoOfflineRecording locale={locale} />;
    case 'team-ble':
      return <DemoTeamBle locale={locale} />;
    case 'safety-ar':
      return <DemoSafetyAr locale={locale} />;
    case 'firebase-setup':
      return <DemoFirebaseSetup locale={locale} />;
  }
}
