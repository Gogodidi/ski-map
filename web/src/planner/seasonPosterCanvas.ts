import type { RunBaggingSummary, SeasonRecapSummary } from './seasonRecap.ts';

export type PosterAspectRatio = '9:16' | '1:1';

export interface SeasonPosterLabels {
  eyebrow: string;
  days: string;
  vertical: string;
  distance: string;
  runs: string;
  topSpeed: string;
  resorts: string;
  runBagging: string;
  footer: string;
}

export interface SeasonPosterOptions {
  aspect: PosterAspectRatio;
  title: string;
  subtitle: string;
  summary: SeasonRecapSummary;
  runBagging?: RunBaggingSummary | null;
  backdropDataUrl?: string | null;
  labels: SeasonPosterLabels;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/**
 * Renders a high-resolution social share poster (9:16 1080x1920 or 1:1 1080x1080)
 * compositing the live 3D WebGL heatmap canvas with Season Wrapped stats and Run Bagging bar.
 */
export async function renderSeasonPosterDataUrl(
  opts: SeasonPosterOptions,
): Promise<string> {
  const W = 1080;
  const H = opts.aspect === '9:16' ? 1920 : 1080;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable');
  }

  // 1. Base alpine night gradient
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#0b1d33');
  bgGrad.addColorStop(0.5, '#132f4f');
  bgGrad.addColorStop(1, '#071322');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // 2. Draw 3D terrain heatmap screenshot (cover fit)
  if (opts.backdropDataUrl) {
    const img = await loadImage(opts.backdropDataUrl);
    if (img && img.width > 0 && img.height > 0) {
      const scale = Math.max(W / img.width, H / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
    }
  }

  // 3. Cinematic top & bottom legibility gradients
  const topFade = ctx.createLinearGradient(0, 0, 0, H * 0.34);
  topFade.addColorStop(0, 'rgba(6, 17, 32, 0.86)');
  topFade.addColorStop(0.65, 'rgba(6, 17, 32, 0.42)');
  topFade.addColorStop(1, 'rgba(6, 17, 32, 0)');
  ctx.fillStyle = topFade;
  ctx.fillRect(0, 0, W, H * 0.36);

  const botStart = opts.aspect === '9:16' ? H * 0.46 : H * 0.36;
  const botFade = ctx.createLinearGradient(0, botStart, 0, H);
  botFade.addColorStop(0, 'rgba(6, 17, 32, 0)');
  botFade.addColorStop(0.35, 'rgba(6, 17, 32, 0.72)');
  botFade.addColorStop(1, 'rgba(5, 14, 27, 0.96)');
  ctx.fillStyle = botFade;
  ctx.fillRect(0, botStart, W, H - botStart);

  // 4. Header block
  const padX = 64;
  const headerY = opts.aspect === '9:16' ? 96 : 64;

  // Eyebrow badge
  ctx.font = '700 24px system-ui, -apple-system, "Noto Sans TC", sans-serif';
  const badgeText = opts.labels.eyebrow.toUpperCase();
  const badgeW = Math.min(W - padX * 2, ctx.measureText(badgeText).width + 44);
  drawRoundedRect(ctx, padX, headerY, badgeW, 48, 24);
  ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#bae6fd';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, padX + 22, headerY + 25);

  // Title & subtitle
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 62px system-ui, -apple-system, "Noto Sans TC", sans-serif';
  ctx.fillText(opts.title, padX, headerY + 68, W - padX * 2);

  ctx.fillStyle = 'rgba(226, 238, 250, 0.85)';
  ctx.font = '600 28px system-ui, -apple-system, "Noto Sans TC", sans-serif';
  ctx.fillText(opts.subtitle, padX, headerY + 144, W - padX * 2);

  // 5. Stat cards grid (3 cols x 2 rows)
  const s = opts.summary;
  const cards: Array<{ label: string; value: string; accent: string }> = [
    {
      label: opts.labels.vertical,
      value: `${s.totalDescentM.toLocaleString()} m`,
      accent: '#38bdf8',
    },
    {
      label: opts.labels.days,
      value: `${s.activeDays}`,
      accent: '#facc15',
    },
    {
      label: opts.labels.runs,
      value: `${s.totalRuns}`,
      accent: '#fb923c',
    },
    {
      label: opts.labels.distance,
      value: `${(s.totalDistanceM / 1000).toFixed(1)} km`,
      accent: '#34d399',
    },
    {
      label: opts.labels.topSpeed,
      value: `${s.maxSpeedKmh.toFixed(1)} km/h`,
      accent: '#f472b6',
    },
    {
      label: opts.labels.resorts,
      value: `${s.resortsUnlocked} / ${s.totalCatalogResorts}`,
      accent: '#a78bfa',
    },
  ];

  const hasBagging = Boolean(opts.runBagging && opts.runBagging.totalRuns > 0);
  const gap = 22;
  const cardW = (W - padX * 2 - gap * 2) / 3;
  const cardH = opts.aspect === '9:16' ? 168 : 132;
  const baggingH = hasBagging ? 128 : 0;
  const footerH = 74;
  const gridTop = H - footerH - baggingH - (hasBagging ? 24 : 0) - cardH * 2 - gap - 20;

  cards.forEach((card, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const x = padX + col * (cardW + gap);
    const y = gridTop + row * (cardH + gap);

    drawRoundedRect(ctx, x, y, cardW, cardH, 24);
    ctx.fillStyle = 'rgba(15, 32, 54, 0.78)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Top accent bar
    drawRoundedRect(ctx, x + 22, y + 18, 44, 6, 3);
    ctx.fillStyle = card.accent;
    ctx.fill();

    ctx.fillStyle = 'rgba(203, 219, 236, 0.85)';
    ctx.font = '600 22px system-ui, -apple-system, "Noto Sans TC", sans-serif';
    ctx.fillText(card.label, x + 22, y + 36, cardW - 44);

    ctx.fillStyle = '#ffffff';
    ctx.font = opts.aspect === '9:16'
      ? '800 44px system-ui, -apple-system, "Noto Sans TC", sans-serif'
      : '800 36px system-ui, -apple-system, "Noto Sans TC", sans-serif';
    ctx.fillText(card.value, x + 22, y + (opts.aspect === '9:16' ? 84 : 72), cardW - 44);
  });

  // 6. Optional Run Bagging completion bar
  if (hasBagging && opts.runBagging) {
    const rb = opts.runBagging;
    const by = gridTop + cardH * 2 + gap + 24;
    const bw = W - padX * 2;
    drawRoundedRect(ctx, padX, by, bw, baggingH, 24);
    ctx.fillStyle = 'rgba(15, 32, 54, 0.84)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#e2eefb';
    ctx.font = '700 26px system-ui, -apple-system, "Noto Sans TC", sans-serif';
    ctx.fillText(opts.labels.runBagging, padX + 28, by + 24);

    const pctText = `${rb.completedRuns} / ${rb.totalRuns} (${rb.completionPct}%)`;
    ctx.fillStyle = '#38bdf8';
    ctx.font = '800 30px system-ui, -apple-system, "Noto Sans TC", sans-serif';
    const pw = ctx.measureText(pctText).width;
    ctx.fillText(pctText, padX + bw - 28 - pw, by + 22);

    // Progress track
    const trackX = padX + 28;
    const trackY = by + 76;
    const trackW = bw - 56;
    drawRoundedRect(ctx, trackX, trackY, trackW, 22, 11);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fill();

    const fillW = Math.max(22, (trackW * Math.max(0, Math.min(100, rb.completionPct))) / 100);
    if (rb.completionPct > 0) {
      const barGrad = ctx.createLinearGradient(trackX, 0, trackX + fillW, 0);
      barGrad.addColorStop(0, '#38bdf8');
      barGrad.addColorStop(0.55, '#facc15');
      barGrad.addColorStop(1, '#ef4444');
      drawRoundedRect(ctx, trackX, trackY, fillW, 22, 11);
      ctx.fillStyle = barGrad;
      ctx.fill();
    }
  }

  // 7. Footer watermark
  ctx.fillStyle = 'rgba(186, 210, 232, 0.72)';
  ctx.font = '600 22px system-ui, -apple-system, "Noto Sans TC", sans-serif';
  ctx.fillText(opts.labels.footer, padX, H - 52);

  return canvas.toDataURL('image/png');
}

export function downloadPosterDataUrl(dataUrl: string, filename: string): void {
  const safeName = filename.endsWith('.png') ? filename : `${filename}.png`;

  // On Android WebView, <a download="data:..."> is ignored; use native export/share bridge when available
  const host = typeof window !== 'undefined' ? window.AndroidHost : undefined;
  if (
    host?.onReliveExportStart &&
    host?.onReliveExportChunk &&
    host?.onReliveExportFinish
  ) {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx > 0) {
      const base64 = dataUrl.slice(commaIdx + 1);
      host.onReliveExportStart(JSON.stringify({ filename: safeName, mimeType: 'image/png' }));
      const chunkSize = 256 * 1024;
      for (let i = 0; i < base64.length; i += chunkSize) {
        host.onReliveExportChunk(base64.slice(i, i + chunkSize));
      }
      host.onReliveExportFinish();
      return;
    }
  }

  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
