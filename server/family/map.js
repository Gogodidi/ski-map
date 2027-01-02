import { unpack } from './status.js';

/** A small map drawn from our own data: relief, runs, lifts, names and one position. Drag, pinch, wheel. */
export function createMap(canvas, { dark, lang, onMove }) {
  const ctx = canvas.getContext('2d');
  const view = { lon: 0, lat: 0, scale: 0.12 }; // scale: pixels per metre
  let map = null;
  let image = null;
  let spot = null;
  let following = true;
  let queued = false;

  const runColor = () => ({ green: '#1f9d55', blue: '#1f6feb', red: '#d92d20', black: dark() ? '#e6ebf1' : '#1b1f24', grey: '#7b8794' });
  const kx = () => 111320 * Math.cos((view.lat * Math.PI) / 180);
  const width = () => canvas.clientWidth;
  const height = () => canvas.clientHeight;
  // On wide screens the panel covers the left side, so the middle of what is left is the middle.
  const middle = () => [width() / 2 + (width() >= 820 ? 200 : 0), height() / 2 - (width() >= 820 ? 0 : 8)];
  const project = (lon, lat) => {
    const [cx, cy] = middle();
    return [cx + (lon - view.lon) * kx() * view.scale, cy - (lat - view.lat) * 110574 * view.scale];
  };

  function trace(points) {
    ctx.beginPath();
    for (let i = 0; i < points.length; i += 1) {
      const [x, y] = project(points[i][0], points[i][1]);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
  }

  function names(labels) {
    const taken = [];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const { text, x, y, font, color } of labels) {
      if (x < -50 || y < -20 || x > width() + 50 || y > height() + 20) continue;
      ctx.font = font;
      const half = ctx.measureText(text).width / 2 + 6;
      const box = [x - half, y - 11, x + half, y + 11];
      if (taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) continue;
      taken.push(box);
      ctx.lineWidth = 4;
      ctx.strokeStyle = dark() ? 'rgba(11,15,20,.85)' : 'rgba(255,255,255,.9)';
      ctx.strokeText(text, x, y);
      ctx.fillStyle = color;
      ctx.fillText(text, x, y);
    }
  }

  function draw() {
    queued = false;
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    const [w, h] = [Math.round(width() * ratio), Math.round(height() * ratio)];
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) [canvas.width, canvas.height] = [w, h];
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = dark() ? '#10161d' : '#eaf0f6';
    ctx.fillRect(0, 0, width(), height());
    const ink = dark() ? '#f1f4f8' : '#0e1621';
    const labels = [];
    if (map) {
      const [west, south, east, north] = map.bbox;
      if (image) {
        const [x0, y0] = project(west, north);
        const [x1, y1] = project(east, south);
        ctx.globalAlpha = dark() ? 0.3 : 0.75;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(image, x0, y0, x1 - x0, y1 - y0);
        ctx.globalAlpha = 1;
        ctx.fillStyle = dark() ? 'rgba(20,40,70,.25)' : 'rgba(190,215,245,.18)';
        ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      }
      const colors = runColor();
      ctx.lineCap = ctx.lineJoin = 'round';
      const wide = Math.max(1.4, Math.min(5, view.scale * 14));
      for (const run of map.runs) {
        trace(run.points);
        ctx.strokeStyle = dark() ? 'rgba(11,15,20,.6)' : 'rgba(255,255,255,.8)';
        ctx.lineWidth = wide + 2;
        ctx.stroke();
        ctx.strokeStyle = colors[run.c];
        ctx.lineWidth = wide;
        ctx.stroke();
      }
      ctx.strokeStyle = dark() ? '#c3ccd6' : '#3d4854';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([7, 4]);
      for (const lift of map.lifts) {
        trace(lift.points);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      for (const p of map.places) {
        if (p.rank === 1 || (p.rank === 2 && view.scale > 0.1) || view.scale > 0.25) {
          const [x, y] = project(p.lon, p.lat);
          const village = p.kind === 'village' || p.kind === 'resort';
          labels.push({ text: (p[lang] ?? p.name) + (p.kind === 'peak' ? ' ▲' : ''), x, y, font: `${village ? 700 : 500} ${village ? 14 : 12}px system-ui, sans-serif`, color: ink });
        }
      }
      if (view.scale > 0.22) {
        for (const [lines, color] of [[map.lifts, dark() ? '#c3ccd6' : '#3d4854'], [map.runs, null]]) {
          for (const line of lines) {
            if (!line.n) continue;
            const [lon, lat] = line.points[line.points.length >> 1];
            const [x, y] = project(lon, lat);
            labels.push({ text: line.n, x, y, font: '600 12px system-ui, sans-serif', color: color ?? colors[line.c] });
          }
        }
      }
    }
    names(labels);
    if (spot) drawSpot();
    drawScale(ink);
  }

  function drawSpot() {
    const [x, y] = project(spot.lon, spot.lat);
    const live = spot.fix === 'fresh';
    const color = live ? (dark() ? '#62a8ff' : '#0a5bd0') : dark() ? '#98a4b3' : '#5a6676';
    const radius = Math.max(live ? 18 : 22, (spot.accuracy ?? 0) * view.scale);
    ctx.beginPath();
    ctx.arc(x, y, Math.min(radius, 400), 0, 7);
    ctx.fillStyle = `${color}33`;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = color;
    if (!live) ctx.setLineDash([5, 5]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, 7);
    // Hollow when it isn't live, so that it does not rest on color alone.
    ctx.fillStyle = live ? color : dark() ? '#151b23' : '#fff';
    ctx.fill();
    ctx.lineWidth = live ? 3 : 4;
    ctx.strokeStyle = live ? '#fff' : color;
    ctx.stroke();
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const half = ctx.measureText(spot.label).width / 2 + 9;
    const top = y - Math.min(radius, 60) - 32;
    ctx.beginPath();
    // Older browsers, such as iOS 15, have no rounded ones.
    if (ctx.roundRect) ctx.roundRect(x - half, top, half * 2, 26, 8);
    else ctx.rect(x - half, top, half * 2, 26);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.fillStyle = dark() ? '#0b0f14' : '#fff';
    ctx.fillText(spot.label, x, top + 13.5);
  }

  function drawScale(ink) {
    const metres = [50, 100, 200, 500, 1000, 2000, 5000, 10000].find((m) => m * view.scale > 50) ?? 20000;
    const text = metres < 1000 ? `${metres} m` : `${metres / 1000} km`;
    const x = width() >= 820 ? 420 : 12;
    const y = width() >= 820 ? height() - 20 : 22;
    ctx.strokeStyle = ctx.fillStyle = ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + metres * view.scale, y);
    ctx.stroke();
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(text, x, y - 3);
  }

  const redraw = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(draw);
  };

  function zoom(factor, x = middle()[0], y = middle()[1]) {
    const scale = Math.max(0.02, Math.min(3, view.scale * factor));
    const [cx, cy] = middle();
    const change = 1 / view.scale - 1 / scale;
    view.lon += ((x - cx) * change) / kx();
    view.lat -= ((y - cy) * change) / 110574;
    view.scale = scale;
    redraw();
  }

  const fingers = new Map();
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    fingers.set(e.pointerId, [e.offsetX, e.offsetY]);
  });
  canvas.addEventListener('pointermove', (e) => {
    const from = fingers.get(e.pointerId);
    if (!from) return;
    const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1];
    const to = [e.offsetX, e.offsetY];
    if (other) {
      const before = Math.hypot(from[0] - other[0], from[1] - other[1]);
      const after = Math.hypot(to[0] - other[0], to[1] - other[1]);
      if (before > 10 && after > 10) zoom(after / before, other[0], other[1]);
    } else {
      view.lon -= (to[0] - from[0]) / view.scale / kx();
      view.lat += (to[1] - from[1]) / view.scale / 110574;
    }
    fingers.set(e.pointerId, to);
    following = false;
    onMove();
    redraw();
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, (e) => fingers.delete(e.pointerId));
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoom(Math.exp(-e.deltaY * 0.0015), e.offsetX, e.offsetY);
  }, { passive: false });
  new ResizeObserver(redraw).observe(canvas);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', redraw);

  const centre = () => {
    following = true;
    if (spot) [view.lon, view.lat] = [spot.lon, spot.lat];
    redraw();
  };
  return {
    zoom,
    centre,
    setMap(data, picture) {
      for (const line of data ? [...data.runs, ...data.lifts] : []) line.points ??= unpack(line.p);
      map = data;
      image = picture;
      redraw();
    },
    setSpot(next) {
      spot = next;
      if (spot && following) centre();
      else redraw();
    },
  };
}
