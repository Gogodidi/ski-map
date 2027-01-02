import {
  DEFAULT_MEDIA_DISPLAY_MODE,
  type ActiveMediaOverlay,
  type ProjectedMediaPin,
  type ReliveMediaDisplayMode,
} from './reliveMedia.ts';
import type { ReliveFrameSample, ReliveParticipantTrack } from './reliveTrackProcessor.ts';

export interface ReliveCompositeFrameOptions {
  width: number;
  height: number;
  sourceCanvas: HTMLCanvasElement;
  sample: ReliveFrameSample;
  primaryTrack?: ReliveParticipantTrack;
  activeMedia?: ActiveMediaOverlay | null;
  mediaDisplayMode?: ReliveMediaDisplayMode;
  projectedPins?: ReadonlyArray<ProjectedMediaPin>;
  photoImage?: HTMLImageElement | null;
  photoImagesById?: ReadonlyMap<string, HTMLImageElement>;
  videoElement?: HTMLVideoElement | null;
  isMapTilerActive?: boolean;
  colorMode?: 'speed' | 'slope';
  title?: string;
}

const FONT_STACK =
  "'Archivo Variable', Archivo, 'Segoe UI', 'PingFang TC', 'Microsoft JhengHei', 'Hiragino Sans', 'Noto Sans TC', system-ui, sans-serif";
const SURFACE_GLASS = 'rgba(255, 255, 255, 0.94)';
const SURFACE_GLASS_SUBTLE = 'rgba(255, 255, 255, 0.86)';
const SURFACE_ICE = '#eaf2f9';
const SURFACE_ICE_SOFT = '#f4f8fc';
const INK = '#18334b';
const MUTED = '#526b80';
const PRIMARY = '#1d5c99';
const DANGER = '#e11d48';
const BORDER_GLASS = 'rgba(24, 51, 75, 0.14)';
const BORDER_STRONG = '#cbd9e6';
const DIVIDER = '#e4eef6';
const SHADOW_ALPINE = 'rgba(24, 51, 75, 0.22)';

function fmtDropMeters(lossM: number): string {
  const v = Math.max(0, Math.round(Number.isFinite(lossM) ? lossM : 0));
  return v > 0 ? `-${v}` : '0';
}

function truncateCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (maxWidth <= 0) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = '…';
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(text.slice(0, mid) + ellipsis).width <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo > 0 ? text.slice(0, lo) + ellipsis : ellipsis;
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

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  dstX: number,
  dstY: number,
  dstW: number,
  dstH: number,
): void {
  if (srcW <= 0 || srcH <= 0 || dstW <= 0 || dstH <= 0) return;
  const srcRatio = srcW / srcH;
  const dstRatio = dstW / dstH;
  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;
  if (srcRatio > dstRatio) {
    sw = srcH * dstRatio;
    sx = (srcW - sw) / 2;
  } else {
    sh = srcW / dstRatio;
    sy = (srcH - sh) / 2;
  }
  ctx.drawImage(source, sx, sy, sw, sh, dstX, dstY, dstW, dstH);
}

function drawMediaPlaceholderIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  isVideo: boolean,
): void {
  ctx.save();
  ctx.strokeStyle = PRIMARY;
  ctx.lineWidth = Math.max(1.5, size * 0.1);
  if (isVideo) {
    const bw = size * 0.72;
    const bh = size * 0.56;
    const bx = cx - size * 0.48;
    const by = cy - bh / 2;
    drawRoundedRect(ctx, bx, by, bw, bh, size * 0.12);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(bx + bw + size * 0.04, cy - bh * 0.22);
    ctx.lineTo(bx + bw + size * 0.28, cy - bh * 0.38);
    ctx.lineTo(bx + bw + size * 0.28, cy + bh * 0.38);
    ctx.lineTo(bx + bw + size * 0.04, cy + bh * 0.22);
    ctx.closePath();
    ctx.stroke();
  } else {
    const bw = size * 0.92;
    const bh = size * 0.72;
    const bx = cx - bw / 2;
    const by = cy - bh / 2;
    drawRoundedRect(ctx, bx, by, bw, bh, size * 0.12);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(bx + bw * 0.3, by + bh * 0.32, size * 0.08, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(bx + bw * 0.14, by + bh * 0.84);
    ctx.lineTo(bx + bw * 0.42, by + bh * 0.5);
    ctx.lineTo(bx + bw * 0.62, by + bh * 0.7);
    ctx.lineTo(bx + bw * 0.76, by + bh * 0.56);
    ctx.lineTo(bx + bw * 0.9, by + bh * 0.84);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawReliveCompositeFrame(
  ctx: CanvasRenderingContext2D,
  options: ReliveCompositeFrameOptions,
): void {
  const {
    width,
    height,
    sourceCanvas,
    sample,
    primaryTrack,
    activeMedia,
    mediaDisplayMode = DEFAULT_MEDIA_DISPLAY_MODE,
    projectedPins = [],
    photoImage,
    photoImagesById,
    videoElement,
    isMapTilerActive,
    colorMode = 'speed',
    title,
  } = options;

  const scale = Math.min(width, height) / 720;

  ctx.save();
  ctx.fillStyle = '#dce8f2';
  ctx.fillRect(0, 0, width, height);

  // 1. Base WebGL 3D map canvas (cover fit)
  drawCoverImage(
    ctx,
    sourceCanvas,
    sourceCanvas.width,
    sourceCanvas.height,
    0,
    0,
    width,
    height,
  );

  // 2. Mode 1 (classic): Full-screen Video Cutaway
  if (
    mediaDisplayMode === 'classic' &&
    activeMedia?.item.kind === 'video' &&
    videoElement &&
    videoElement.videoWidth > 0 &&
    videoElement.videoHeight > 0
  ) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, activeMedia.opacity));
    drawCoverImage(
      ctx,
      videoElement,
      videoElement.videoWidth,
      videoElement.videoHeight,
      0,
      0,
      width,
      height,
    );
    ctx.restore();
  }

  // 2b. Mode 4 (cinematic): Subtle alpine radial vignette behind HUD & card
  if (mediaDisplayMode === 'cinematic' && activeMedia) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, activeMedia.opacity));
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.3,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72,
    );
    vig.addColorStop(0, 'rgba(24, 51, 75, 0)');
    vig.addColorStop(1, 'rgba(24, 51, 75, 0.42)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // 2c. Mode 2 (spatial): 3D Projected Spatial Pins (back-to-front sorted)
  if (mediaDisplayMode === 'spatial' && projectedPins.length > 0) {
    const visiblePins = [...projectedPins]
      .filter((p) => p.visible)
      .sort((a, b) => b.depth - a.depth);
    for (const pin of visiblePins) {
      const px = pin.baseX * width;
      const py = pin.baseY * height;
      const isVideo = pin.item.kind === 'video';
      const isActive = pin.isActive;
      const cardW = Math.round((isActive ? 216 : 88) * scale);
      const imgH = Math.round((isActive ? 126 : 54) * scale);
      const captionH = isActive ? Math.round(30 * scale) : 0;
      const cardH = imgH + captionH;
      const stemH = Math.round((isActive ? 32 : 22) * scale);
      const rx = px - cardW / 2;
      const ry = py - stemH - cardH;

      ctx.save();
      // Ground glow ring
      ctx.beginPath();
      ctx.arc(px, py, Math.round((isActive ? 13 : 7) * scale), 0, Math.PI * 2);
      ctx.fillStyle = isVideo ? 'rgba(225, 29, 72, 0.3)' : 'rgba(29, 92, 153, 0.28)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px, py, Math.round((isActive ? 6 : 4) * scale), 0, Math.PI * 2);
      ctx.fillStyle = isVideo ? DANGER : PRIMARY;
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.2, 1.8 * scale);
      ctx.stroke();

      // Stem
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px, ry + cardH);
      ctx.strokeStyle = isActive ? '#ffffff' : 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = Math.max(1.2, (isActive ? 2.2 : 1.5) * scale);
      ctx.stroke();

      // Frosted snow card background
      ctx.shadowColor = 'rgba(24, 51, 75, 0.28)';
      ctx.shadowBlur = Math.round((isActive ? 22 : 10) * scale);
      drawRoundedRect(ctx, rx, ry, cardW, cardH, Math.round(9 * scale));
      ctx.fillStyle = SURFACE_GLASS;
      ctx.fill();
      ctx.shadowBlur = 0;

      // Media content inside card
      ctx.save();
      drawRoundedRect(
        ctx,
        rx + Math.round(3 * scale),
        ry + Math.round(3 * scale),
        cardW - Math.round(6 * scale),
        imgH - Math.round(6 * scale),
        Math.round(6 * scale),
      );
      ctx.clip();
      const pinPhoto =
        photoImagesById?.get(pin.item.id) ??
        (activeMedia?.item.id === pin.item.id ? photoImage : undefined);
      if (
        isActive &&
        isVideo &&
        activeMedia?.item.id === pin.item.id &&
        videoElement &&
        videoElement.videoWidth > 0 &&
        videoElement.videoHeight > 0
      ) {
        drawCoverImage(
          ctx,
          videoElement,
          videoElement.videoWidth,
          videoElement.videoHeight,
          rx,
          ry,
          cardW,
          imgH,
        );
      } else if (!isVideo && pinPhoto && pinPhoto.naturalWidth > 0) {
        drawCoverImage(
          ctx,
          pinPhoto,
          pinPhoto.naturalWidth,
          pinPhoto.naturalHeight,
          rx,
          ry,
          cardW,
          imgH,
        );
      } else {
        ctx.fillStyle = SURFACE_ICE;
        ctx.fillRect(rx, ry, cardW, imgH);
        drawMediaPlaceholderIcon(ctx, px, ry + imgH / 2, Math.round((isActive ? 30 : 20) * scale), isVideo);
      }
      ctx.restore();

      // Active video progress bar
      if (isActive && isVideo) {
        const barH = Math.max(2, Math.round(3 * scale));
        ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
        ctx.fillRect(
          rx + Math.round(4 * scale),
          ry + imgH - barH - Math.round(3 * scale),
          cardW - Math.round(8 * scale),
          barH,
        );
        ctx.fillStyle = DANGER;
        ctx.fillRect(
          rx + Math.round(4 * scale),
          ry + imgH - barH - Math.round(3 * scale),
          (cardW - Math.round(8 * scale)) * Math.max(0, Math.min(1, pin.activeProgress01)),
          barH,
        );
      }

      // Active caption
      if (isActive) {
        ctx.fillStyle = INK;
        ctx.font = `700 ${Math.round(13 * scale)}px ${FONT_STACK}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const caption = truncateCanvasText(
          ctx,
          pin.item.caption || pin.item.name,
          cardW - Math.round(14 * scale),
        );
        ctx.fillText(caption, px, ry + imgH + captionH / 2);
      }

      // Border
      drawRoundedRect(ctx, rx, ry, cardW, cardH, Math.round(9 * scale));
      ctx.strokeStyle = isActive ? (isVideo ? DANGER : PRIMARY) : '#ffffff';
      ctx.lineWidth = Math.max(1.2, (isActive ? 2.4 : 1.8) * scale);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 3. Top-left live telemetry HUD pill (Alpine Snow & Ice Frosted Glass)
  const pad = Math.round(28 * scale);
  const hudW = Math.min(width - pad * 2, Math.round(620 * scale));
  const hudH = Math.round(84 * scale);
  ctx.save();
  ctx.shadowColor = SHADOW_ALPINE;
  ctx.shadowBlur = Math.round(20 * scale);
  drawRoundedRect(ctx, pad, pad, hudW, hudH, Math.round(16 * scale));
  ctx.fillStyle = SURFACE_GLASS;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = BORDER_GLASS;
  ctx.lineWidth = Math.max(1, scale);
  ctx.stroke();

  const pt = sample.primary.point;
  const cols = [
    { lbl: 'ELE', num: `${Math.round(pt.ele)}`, unit: 'm' },
    { lbl: 'SPD', num: pt.speedKmh.toFixed(1), unit: 'km/h' },
    { lbl: 'DIST', num: (pt.distM / 1000).toFixed(2), unit: 'km' },
    { lbl: 'DROP', num: fmtDropMeters(pt.elevationLossM), unit: 'm' },
  ];
  const innerPadX = Math.round(16 * scale);
  const colW = (hudW - innerPadX * 2) / cols.length;
  cols.forEach((c, idx) => {
    const colStart = pad + innerPadX + idx * colW;
    if (idx > 0) {
      ctx.beginPath();
      ctx.moveTo(colStart, pad + Math.round(20 * scale));
      ctx.lineTo(colStart, pad + hudH - Math.round(20 * scale));
      ctx.strokeStyle = DIVIDER;
      ctx.lineWidth = Math.max(1, scale);
      ctx.stroke();
    }
    const cx = idx === 0 ? colStart : colStart + Math.round(12 * scale);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = INK;
    ctx.font = `800 ${Math.round(20 * scale)}px ${FONT_STACK}`;
    ctx.fillText(c.num, cx, pad + Math.round(41 * scale));
    const numW = ctx.measureText(c.num).width;
    ctx.fillStyle = MUTED;
    ctx.font = `700 ${Math.round(12 * scale)}px ${FONT_STACK}`;
    ctx.fillText(c.unit, cx + numW + Math.round(3 * scale), pad + Math.round(41 * scale));

    ctx.textBaseline = 'top';
    ctx.fillStyle = MUTED;
    ctx.font = `700 ${Math.round(11 * scale)}px ${FONT_STACK}`;
    ctx.fillText(c.lbl, cx, pad + Math.round(50 * scale));
  });
  ctx.restore();

  // 4. Compact color legend pill below HUD card (measured dynamic width)
  const legY = pad + hudH + Math.round(10 * scale);
  const legH = Math.round(30 * scale);
  const barW = Math.round(92 * scale);
  const modeLbl = colorMode === 'slope' ? 'SLOPE' : 'SPEED';
  const minLbl = colorMode === 'slope' ? '0°' : '0';
  const maxLbl = colorMode === 'slope' ? '32°+' : '65+ km/h';
  const legPadX = Math.round(13 * scale);
  const legGap = Math.round(8 * scale);

  ctx.save();
  ctx.font = `700 ${Math.round(11.5 * scale)}px ${FONT_STACK}`;
  const modeW = ctx.measureText(modeLbl).width;
  ctx.font = `600 ${Math.round(11 * scale)}px ${FONT_STACK}`;
  const minW = ctx.measureText(minLbl).width;
  const maxW = ctx.measureText(maxLbl).width;
  const legW = Math.min(
    width - pad * 2,
    Math.round(legPadX * 2 + modeW + legGap + minW + legGap + barW + legGap + maxW),
  );

  ctx.shadowColor = SHADOW_ALPINE;
  ctx.shadowBlur = Math.round(12 * scale);
  drawRoundedRect(ctx, pad, legY, legW, legH, legH / 2);
  ctx.fillStyle = SURFACE_GLASS;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = BORDER_STRONG;
  ctx.lineWidth = Math.max(1, scale);
  ctx.stroke();

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = PRIMARY;
  ctx.font = `700 ${Math.round(11.5 * scale)}px ${FONT_STACK}`;
  let lx = pad + legPadX;
  ctx.fillText(modeLbl, lx, legY + legH / 2);
  lx += modeW + legGap;

  ctx.fillStyle = MUTED;
  ctx.font = `600 ${Math.round(11 * scale)}px ${FONT_STACK}`;
  ctx.fillText(minLbl, lx, legY + legH / 2);
  const barX = lx + minW + legGap;
  const barH = Math.round(7 * scale);
  const barY = legY + (legH - barH) / 2;
  const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
  if (colorMode === 'slope') {
    grad.addColorStop(0, '#38bdf8');
    grad.addColorStop(0.4, '#22c55e');
    grad.addColorStop(0.75, '#f59e0b');
    grad.addColorStop(1, '#ef4444');
  } else {
    grad.addColorStop(0, '#22c55e');
    grad.addColorStop(0.35, '#facc15');
    grad.addColorStop(0.7, '#f97316');
    grad.addColorStop(1, '#ef4444');
  }
  drawRoundedRect(ctx, barX, barY, barW, barH, barH / 2);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.fillStyle = MUTED;
  ctx.font = `600 ${Math.round(11 * scale)}px ${FONT_STACK}`;
  ctx.fillText(maxLbl, barX + barW + legGap, legY + legH / 2);
  ctx.restore();

  // 5a. Active Highlight badge
  let badgeBottomY = legY + legH;
  if (sample.phase === 'highlight' && sample.activeHighlight) {
    const text = `★ ${sample.activeHighlight.label}`;
    ctx.save();
    ctx.font = `700 ${Math.round(15 * scale)}px ${FONT_STACK}`;
    const tw = ctx.measureText(text).width + Math.round(26 * scale);
    const th = Math.round(34 * scale);
    const bx = pad;
    const by = badgeBottomY + Math.round(10 * scale);
    ctx.shadowColor = SHADOW_ALPINE;
    ctx.shadowBlur = Math.round(12 * scale);
    drawRoundedRect(ctx, bx, by, tw, th, th / 2);
    ctx.fillStyle = 'rgba(254, 249, 195, 0.95)';
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = Math.max(1.2, 1.4 * scale);
    ctx.stroke();
    ctx.fillStyle = '#854d0e';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + Math.round(13 * scale), by + th / 2);
    ctx.restore();
    badgeBottomY = by + th;
  }

  // 5b. Multi-user leaderboard pills
  if (sample.participants.length > 1) {
    const sorted = [...sample.participants].sort(
      (a, b) => b.point.elevationLossM - a.point.elevationLossM,
    );
    let ly = badgeBottomY + Math.round(10 * scale);
    sorted.slice(0, 4).forEach((p, idx) => {
      const namePart = `${idx + 1}. ${p.name}`;
      const dropPart = `${fmtDropMeters(p.point.elevationLossM)}m`;
      ctx.save();
      ctx.font = `700 ${Math.round(13 * scale)}px ${FONT_STACK}`;
      const nameW = ctx.measureText(namePart).width;
      const dropW = ctx.measureText(dropPart).width;
      const dotR = Math.round(4.5 * scale);
      const pw = Math.round(12 * scale) + dotR * 2 + Math.round(8 * scale) + nameW + Math.round(10 * scale) + dropW + Math.round(13 * scale);
      const ph = Math.round(28 * scale);
      ctx.shadowColor = SHADOW_ALPINE;
      ctx.shadowBlur = Math.round(10 * scale);
      drawRoundedRect(ctx, pad, ly, pw, ph, ph / 2);
      ctx.fillStyle = SURFACE_GLASS;
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = BORDER_GLASS;
      ctx.lineWidth = Math.max(1, scale);
      ctx.stroke();

      const dotX = pad + Math.round(12 * scale) + dotR;
      ctx.beginPath();
      ctx.arc(dotX, ly + ph / 2, dotR, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.fill();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = INK;
      ctx.fillText(namePart, dotX + dotR + Math.round(8 * scale), ly + ph / 2);

      ctx.textAlign = 'right';
      ctx.fillStyle = PRIMARY;
      ctx.fillText(dropPart, pad + pw - Math.round(13 * scale), ly + ph / 2);
      ctx.restore();
      ly += ph + Math.round(6 * scale);
    });
  }

  // 6. Mode 1 (classic): Polaroid Photo Card overlay
  if (
    mediaDisplayMode === 'classic' &&
    activeMedia?.item.kind === 'photo' &&
    photoImage &&
    photoImage.naturalWidth > 0
  ) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, activeMedia.opacity));
    const cardW = Math.min(width * 0.72, Math.round(500 * scale));
    const imgH = Math.round(cardW * 0.72);
    const cardH = imgH + Math.round(68 * scale);
    const cx = width / 2;
    const cy = height / 2;
    ctx.translate(cx, cy);
    ctx.rotate((-1.8 * Math.PI) / 180);
    ctx.shadowColor = 'rgba(24, 51, 75, 0.34)';
    ctx.shadowBlur = Math.round(28 * scale);
    drawRoundedRect(ctx, -cardW / 2, -cardH / 2, cardW, cardH, Math.round(12 * scale));
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.shadowBlur = 0;

    const innerPad = Math.round(16 * scale);
    drawCoverImage(
      ctx,
      photoImage,
      photoImage.naturalWidth,
      photoImage.naturalHeight,
      -cardW / 2 + innerPad,
      -cardH / 2 + innerPad,
      cardW - innerPad * 2,
      imgH - innerPad,
    );

    ctx.fillStyle = INK;
    ctx.font = `700 ${Math.round(18 * scale)}px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const caption = truncateCanvasText(
      ctx,
      activeMedia.item.caption || activeMedia.item.name,
      cardW - innerPad * 2,
    );
    ctx.fillText(caption, 0, cardH / 2 - Math.round(28 * scale));
    ctx.restore();
  }

  // 6b. Mode 3 (pip): Bottom-right floating PiP card (Alpine Frosted Glass)
  if (mediaDisplayMode === 'pip' && activeMedia) {
    const isVideo = activeMedia.item.kind === 'video';
    const hasVideo =
      isVideo && videoElement && videoElement.videoWidth > 0 && videoElement.videoHeight > 0;
    const hasPhoto = !isVideo && photoImage && photoImage.naturalWidth > 0;
    if (hasVideo || hasPhoto) {
      const isPortrait = height > width;
      const cardW = Math.round(width * (isPortrait ? 0.44 : 0.34));
      const cardH = Math.round(cardW * 0.625);
      const x = width - pad - cardW;
      const y = height - pad - Math.round(38 * scale) - cardH;
      const alpha = Math.max(0, Math.min(1, activeMedia.opacity));

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.shadowColor = SHADOW_ALPINE;
      ctx.shadowBlur = Math.round(24 * scale);
      drawRoundedRect(ctx, x, y, cardW, cardH, Math.round(16 * scale));
      ctx.fillStyle = SURFACE_GLASS;
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.save();
      drawRoundedRect(ctx, x, y, cardW, cardH, Math.round(16 * scale));
      ctx.clip();
      if (hasVideo && videoElement) {
        drawCoverImage(
          ctx,
          videoElement,
          videoElement.videoWidth,
          videoElement.videoHeight,
          x,
          y,
          cardW,
          cardH,
        );
      } else if (hasPhoto && photoImage) {
        drawCoverImage(
          ctx,
          photoImage,
          photoImage.naturalWidth,
          photoImage.naturalHeight,
          x,
          y,
          cardW,
          cardH,
        );
      }

      // Bottom scrim + title/speed
      const scrimH = Math.round(52 * scale);
      const scrim = ctx.createLinearGradient(0, y + cardH - scrimH, 0, y + cardH);
      scrim.addColorStop(0, 'rgba(24, 51, 75, 0)');
      scrim.addColorStop(1, 'rgba(24, 51, 75, 0.84)');
      ctx.fillStyle = scrim;
      ctx.fillRect(x, y + cardH - scrimH, cardW, scrimH);

      const speedStr = `${Math.round(pt.speedKmh)} km/h`;
      ctx.font = `700 ${Math.round(13 * scale)}px ${FONT_STACK}`;
      const speedW = ctx.measureText(speedStr).width;
      const caption = truncateCanvasText(
        ctx,
        activeMedia.item.caption || activeMedia.item.name,
        cardW - Math.round(22 * scale) - speedW - Math.round(10 * scale),
      );
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(caption, x + Math.round(11 * scale), y + cardH - Math.round(11 * scale));

      ctx.fillStyle = '#bae6fd';
      ctx.textAlign = 'right';
      ctx.fillText(
        speedStr,
        x + cardW - Math.round(11 * scale),
        y + cardH - Math.round(11 * scale),
      );

      if (isVideo) {
        const barH = Math.max(2, Math.round(4 * scale));
        ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
        ctx.fillRect(x, y + cardH - barH, cardW, barH);
        ctx.fillStyle = DANGER;
        ctx.fillRect(
          x,
          y + cardH - barH,
          cardW * Math.max(0, Math.min(1, activeMedia.progress01)),
          barH,
        );
      }
      ctx.restore();

      drawRoundedRect(ctx, x, y, cardW, cardH, Math.round(16 * scale));
      ctx.strokeStyle = BORDER_GLASS;
      ctx.lineWidth = Math.max(1.2, 1.5 * scale);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 6c. Mode 4 (cinematic): Frosted snow glass card + Ken Burns photo zoom + telemetry
  if (mediaDisplayMode === 'cinematic' && activeMedia) {
    const isVideo = activeMedia.item.kind === 'video';
    const hasVideo =
      isVideo && videoElement && videoElement.videoWidth > 0 && videoElement.videoHeight > 0;
    const hasPhoto = !isVideo && photoImage && photoImage.naturalWidth > 0;
    if (hasVideo || hasPhoto) {
      const isPortrait = height > width;
      const cardW = Math.round(width * (isPortrait ? 0.62 : 0.42));
      const imgH = Math.round(cardW * 0.5625);
      const infoH = Math.round(52 * scale);
      const cardH = imgH + infoH;
      const x = pad;
      const y = height - pad - Math.round(38 * scale) - cardH;
      const alpha = Math.max(0, Math.min(1, activeMedia.opacity));

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.shadowColor = SHADOW_ALPINE;
      ctx.shadowBlur = Math.round(28 * scale);
      drawRoundedRect(ctx, x, y, cardW, cardH, Math.round(18 * scale));
      ctx.fillStyle = SURFACE_GLASS;
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.save();
      drawRoundedRect(ctx, x, y, cardW, cardH, Math.round(18 * scale));
      ctx.clip();

      // Media frame (Ken Burns gentle zoom for photo)
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, cardW, imgH);
      ctx.clip();
      if (hasVideo && videoElement) {
        drawCoverImage(
          ctx,
          videoElement,
          videoElement.videoWidth,
          videoElement.videoHeight,
          x,
          y,
          cardW,
          imgH,
        );
      } else if (hasPhoto && photoImage) {
        const kb = 1 + Math.max(0, Math.min(1, activeMedia.progress01)) * 0.08;
        const cx = x + cardW / 2;
        const cy = y + imgH / 2;
        ctx.translate(cx, cy);
        ctx.scale(kb, kb);
        drawCoverImage(
          ctx,
          photoImage,
          photoImage.naturalWidth,
          photoImage.naturalHeight,
          -cardW / 2,
          -imgH / 2,
          cardW,
          imgH,
        );
      }
      ctx.restore();

      // Info footer on frosted snow surface (measure telemetry first so CJK captions never collide)
      const teleStr = `${Math.round(pt.ele)} m · ${pt.speedKmh.toFixed(1)} km/h`;
      ctx.font = `700 ${Math.round(12 * scale)}px ${FONT_STACK}`;
      const teleW = ctx.measureText(teleStr).width;
      ctx.fillStyle = PRIMARY;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        teleStr,
        x + cardW - Math.round(14 * scale),
        y + imgH + infoH / 2,
      );

      ctx.fillStyle = INK;
      ctx.font = `800 ${Math.round(15 * scale)}px ${FONT_STACK}`;
      ctx.textAlign = 'left';
      const caption = truncateCanvasText(
        ctx,
        activeMedia.item.caption || activeMedia.item.name,
        cardW - Math.round(28 * scale) - teleW - Math.round(12 * scale),
      );
      ctx.fillText(caption, x + Math.round(14 * scale), y + imgH + infoH / 2);

      if (isVideo) {
        const barH = Math.max(2, Math.round(4 * scale));
        ctx.fillStyle = 'rgba(29, 92, 153, 0.16)';
        ctx.fillRect(x, y + cardH - barH, cardW, barH);
        ctx.fillStyle = PRIMARY;
        ctx.fillRect(
          x,
          y + cardH - barH,
          cardW * Math.max(0, Math.min(1, activeMedia.progress01)),
          barH,
        );
      }
      ctx.restore();

      drawRoundedRect(ctx, x, y, cardW, cardH, Math.round(18 * scale));
      ctx.strokeStyle = BORDER_GLASS;
      ctx.lineWidth = Math.max(1.2, 1.5 * scale);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 7. Outro summary card (Alpine Snow & Ice with 2x2 ice tiles)
  if (sample.phase === 'outro' && primaryTrack) {
    const s = primaryTrack.stats;
    const cardW = Math.min(width - pad * 2, Math.round(520 * scale));
    const cardH = Math.round(268 * scale);
    const cx = (width - cardW) / 2;
    const cy = (height - cardH) / 2;
    ctx.save();
    ctx.shadowColor = 'rgba(24, 51, 75, 0.28)';
    ctx.shadowBlur = Math.round(28 * scale);
    drawRoundedRect(ctx, cx, cy, cardW, cardH, Math.round(24 * scale));
    ctx.fillStyle = SURFACE_GLASS;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = BORDER_GLASS;
    ctx.lineWidth = Math.max(1.2, scale * 1.4);
    ctx.stroke();

    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.font = `800 ${Math.round(26 * scale)}px ${FONT_STACK}`;
    const cardTitle = truncateCanvasText(
      ctx,
      title || primaryTrack.name || '3D Ski Resort',
      cardW - Math.round(44 * scale),
    );
    ctx.fillText(cardTitle, width / 2, cy + Math.round(26 * scale));
    if (primaryTrack.turnsEstimated) {
      // A shared video must not look like a measured track.
      ctx.font = `600 ${Math.round(11 * scale)}px ${FONT_STACK}`;
      ctx.fillText('Turns estimated from phone movement', width / 2, cy + Math.round(57 * scale));
    }

    const stats = [
      { lbl: 'DISTANCE', val: `${(s.totalDistanceM / 1000).toFixed(2)} km` },
      { lbl: 'VERTICAL DROP', val: `${fmtDropMeters(s.totalDescentM)} m` },
      { lbl: 'MAX SPEED', val: `${s.maxSpeedKmh.toFixed(1)} km/h` },
      {
        lbl: s.runCount > 0 ? 'RUNS' : 'MAX ELE',
        val: s.runCount > 0 ? `${s.runCount}` : `${Math.round(s.maxEleM)} m`,
      },
    ];
    const gridPad = Math.round(22 * scale);
    const tileGap = Math.round(10 * scale);
    const tileW = (cardW - gridPad * 2 - tileGap) / 2;
    const tileH = Math.round(78 * scale);
    const gridTop = cy + Math.round(76 * scale);
    stats.forEach((st, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const tx = cx + gridPad + col * (tileW + tileGap);
      const ty = gridTop + row * (tileH + tileGap);
      drawRoundedRect(ctx, tx, ty, tileW, tileH, Math.round(14 * scale));
      ctx.fillStyle = SURFACE_ICE_SOFT;
      ctx.fill();
      ctx.strokeStyle = DIVIDER;
      ctx.lineWidth = Math.max(1, scale);
      ctx.stroke();

      const centerX = tx + tileW / 2;
      ctx.fillStyle = PRIMARY;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.font = `800 ${Math.round(24 * scale)}px ${FONT_STACK}`;
      ctx.fillText(st.val, centerX, ty + Math.round(15 * scale));
      ctx.fillStyle = MUTED;
      ctx.font = `700 ${Math.round(11.5 * scale)}px ${FONT_STACK}`;
      ctx.fillText(st.lbl, centerX, ty + Math.round(49 * scale));
    });
    ctx.restore();
  }

  // 8. Watermark & mandatory MapTiler Free Plan frosted pills
  const wmFontSize = Math.round(12.5 * scale);
  const wmH = Math.round(26 * scale);
  const wmPadX = Math.round(11 * scale);
  const drawWatermarkPill = (label: string, alignRight: boolean) => {
    ctx.save();
    ctx.font = `700 ${wmFontSize}px ${FONT_STACK}`;
    const pillW = ctx.measureText(label).width + wmPadX * 2;
    const px = alignRight ? width - pad - pillW : pad;
    const py = height - pad - wmH;
    drawRoundedRect(ctx, px, py, pillW, wmH, wmH / 2);
    ctx.fillStyle = SURFACE_GLASS_SUBTLE;
    ctx.fill();
    ctx.strokeStyle = BORDER_GLASS;
    ctx.lineWidth = Math.max(1, scale);
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, px + pillW / 2, py + wmH / 2);
    ctx.restore();
  };

  drawWatermarkPill('3D Ski Resort', true);
  if (isMapTilerActive) {
    drawWatermarkPill('© MapTiler © OpenStreetMap', false);
  }

  ctx.restore();
}
