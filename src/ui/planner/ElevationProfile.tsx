import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatMsToJstHHmm, haversineMeters } from '../../planner/routeMath.ts';
import type { DaySchedule, ScheduledTrackPoint } from '../../types/route.ts';
import { useFormat } from '../i18n.tsx';
import type { PlannerMessages } from '../locales.ts';

interface ElevationProfileProps {
  days: DaySchedule[];
  msg: PlannerMessages['elevation'];
  onHoverPoint: (point: ScheduledTrackPoint | null) => void;
  compact?: boolean;
}

const CHART_W = 860;
const CHART_H = 176;
const PAD_LEFT = 48;
const PAD_RIGHT = 24;
const PAD_TOP = 18;
const PAD_BOTTOM = 26;

const DAY_COLORS = ['#1d5c99', '#0d8a72', '#c26d1f', '#7a3eb1', '#b83b5e'];

export function ElevationProfile({
  days,
  msg,
  onHoverPoint,
  compact = false,
}: ElevationProfileProps) {
  const format = useFormat();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [measuredSize, setMeasuredSize] = useState<{ w: number; h: number } | null>(null);

  const defaultW = compact ? 320 : CHART_W;
  const defaultH = compact ? 138 : CHART_H;
  const chartW = Math.max(180, measuredSize?.w ?? defaultW);
  const chartH = Math.max(compact ? 110 : 120, measuredSize?.h ?? defaultH);
  const padLeft = compact ? 40 : PAD_LEFT;
  const padRight = compact ? 14 : PAD_RIGHT;
  const padTop = compact ? 14 : PAD_TOP;
  const padBottom = compact ? 22 : PAD_BOTTOM;
  const plotW = chartW - padLeft - padRight;
  const plotH = chartH - padTop - padBottom;
  const xTickCount = compact ? 4 : Math.max(4, Math.min(10, Math.round(plotW / 180)));
  const labelFontSize = compact ? 9.5 : 10.5;

  const flatData = useMemo(() => {
    const pts: ScheduledTrackPoint[] = [];
    const dayStarts: Array<{ dayIndex: number; cumDistM: number; ele: number }> = [];
    const wpMarkers: Array<{ cumDistM: number; ele: number; dayIndex: number; isLastOfDay: boolean }> = [];

    for (let d = 0; d < days.length; d++) {
      const day = days[d];
      if (day.points.length === 0) continue;
      if (d > 0) {
        dayStarts.push({
          dayIndex: d,
          cumDistM: day.points[0].cumDistM,
          ele: day.points[0].ele,
        });
      }
      for (let i = 0; i < day.points.length; i++) {
        // Avoid duplicating boundary junction between consecutive days
        if (d > 0 && i === 0) continue;
        pts.push(day.points[i]);
      }
      for (let w = 0; w < day.waypointSchedules.length; w++) {
        if (d > 0 && w === 0) continue;
        const ws = day.waypointSchedules[w];
        const nearPt =
          day.points.reduce<ScheduledTrackPoint | null>((best, p) => {
            if (!best) return p;
            return Math.abs(p.cumDistM - ws.cumDistM) < Math.abs(best.cumDistM - ws.cumDistM)
              ? p
              : best;
          }, null) ?? day.points[0];
        wpMarkers.push({
          cumDistM: ws.cumDistM,
          ele: nearPt.ele,
          dayIndex: d,
          isLastOfDay: d < days.length - 1 && w === day.waypointSchedules.length - 1,
        });
      }
    }

    if (pts.length < 2) {
      return null;
    }

    const totalDistM = Math.max(1, pts[pts.length - 1].cumDistM);
    let minEle = Infinity;
    let maxEle = -Infinity;
    for (const p of pts) {
      if (p.ele < minEle) minEle = p.ele;
      if (p.ele > maxEle) maxEle = p.ele;
    }
    const pad = Math.max(30, (maxEle - minEle) * 0.14);
    const yMin = Math.max(0, Math.floor((minEle - pad) / 50) * 50);
    const yMax = Math.ceil((maxEle + pad) / 50) * 50;
    const ySpan = Math.max(50, yMax - yMin);

    const xOf = (distM: number) => padLeft + (distM / totalDistM) * plotW;
    const yOf = (ele: number) => padTop + (1 - (ele - yMin) / ySpan) * plotH;

    // Build per-day line paths for color consistency with the map
    const dayPaths: Array<{ dayIndex: number; dLine: string; dArea: string }> = [];
    for (let d = 0; d < days.length; d++) {
      const dPts = days[d].points;
      if (dPts.length < 2) continue;
      const lineCmds = dPts.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${xOf(p.cumDistM).toFixed(1)},${yOf(p.ele).toFixed(1)}`);
      const firstX = xOf(dPts[0].cumDistM).toFixed(1);
      const lastX = xOf(dPts[dPts.length - 1].cumDistM).toFixed(1);
      const baseY = (padTop + plotH).toFixed(1);
      dayPaths.push({
        dayIndex: d,
        dLine: lineCmds.join(' '),
        dArea: `${lineCmds.join(' ')} L${lastX},${baseY} L${firstX},${baseY} Z`,
      });
    }

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(yMin + ySpan * t));
    const xTicks = Array.from({ length: xTickCount + 1 }, (_, i) => (totalDistM * i) / xTickCount);

    return {
      pts,
      totalDistM,
      yMin,
      yMax,
      xOf,
      yOf,
      dayPaths,
      dayStarts,
      wpMarkers,
      yTicks,
      xTicks,
    };
  }, [days, padLeft, padTop, plotW, plotH, xTickCount]);

  const updatePointer = useCallback(
    (clientX: number) => {
      if (!flatData || !svgRef.current) return;
      const rect = svgRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const svgX = ((clientX - rect.left) / rect.width) * chartW;
      const clampedX = Math.max(padLeft, Math.min(padLeft + plotW, svgX));
      const targetDist = ((clampedX - padLeft) / plotW) * flatData.totalDistM;

      // Binary search nearest point by cumulative distance
      const { pts } = flatData;
      let lo = 0;
      let hi = pts.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (pts[mid].cumDistM < targetDist) lo = mid + 1;
        else hi = mid;
      }
      let best = lo;
      if (
        lo > 0 &&
        Math.abs(pts[lo - 1].cumDistM - targetDist) < Math.abs(pts[lo].cumDistM - targetDist)
      ) {
        best = lo - 1;
      }
      setHoverIdx(best);
      onHoverPoint(pts[best]);
    },
    [flatData, onHoverPoint, chartW, padLeft, plotW],
  );

  const handleLeave = useCallback(() => {
    setHoverIdx(null);
    onHoverPoint(null);
  }, [onHoverPoint]);

  const hasData = flatData !== null;

  useEffect(() => {
    setHoverIdx(null);
  }, [flatData]);

  useEffect(() => {
    if (!hasData) return;
    const el = svgRef.current;
    if (!el) return;

    const updateSize = (w: number, h: number) => {
      const nextW = Math.round(w);
      if (nextW <= 0) return;
      const nextH = Math.round(h);
      const effectiveH = nextH >= 100 ? nextH : defaultH;
      setMeasuredSize((prev) =>
        prev && prev.w === nextW && prev.h === effectiveH
          ? prev
          : { w: nextW, h: effectiveH },
      );
    };

    const rect = el.getBoundingClientRect();
    updateSize(rect.width, rect.height);

    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      updateSize(entry.contentRect.width, entry.contentRect.height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasData, defaultH]);

  if (!flatData) {
    return <div className="planner-dock-empty">{msg.empty}</div>;
  }

  const safeHoverIdx =
    hoverIdx !== null && hoverIdx >= 0 && hoverIdx < flatData.pts.length ? hoverIdx : null;
  const hoverPt = safeHoverIdx !== null ? flatData.pts[safeHoverIdx] : null;
  const hoverGrade = (() => {
    if (safeHoverIdx === null || flatData.pts.length < 2) return null;
    const i0 = Math.max(0, safeHoverIdx - 2);
    const i1 = Math.min(flatData.pts.length - 1, safeHoverIdx + 2);
    const a = flatData.pts[i0];
    const b = flatData.pts[i1];
    if (!a || !b) return null;
    const horiz = haversineMeters(a.lat, a.lon, b.lat, b.lon);
    if (horiz < 1) return 0;
    return Math.round(((b.ele - a.ele) / horiz) * 100);
  })();

  return (
    <div className={`elevation-chart-wrap${compact ? ' is-compact' : ''}`}>
      {hoverPt && (
        <div className="elevation-readout">
          <span className="ele-ro-day">
            {format(msg.dayLabel, { d: hoverPt.dayIndex + 1 })}
          </span>
          <strong>{format(msg.distLabel, { d: (hoverPt.cumDistM / 1000).toFixed(2) })}</strong>
          <span>{format(msg.eleLabel, { e: Math.round(hoverPt.ele) })}</span>
          {hoverGrade !== null && (
            <span className={hoverGrade > 12 ? 'is-steep' : ''}>
              {format(msg.gradeLabel, { g: hoverGrade > 0 ? `+${hoverGrade}` : `${hoverGrade}` })}
            </span>
          )}
          <span className="ele-ro-time">{formatMsToJstHHmm(hoverPt.etaMs)} JST</span>
        </div>
      )}

      <svg
        ref={svgRef}
        viewBox={`0 0 ${chartW} ${chartH}`}
        className="elevation-svg"
        preserveAspectRatio="xMidYMid meet"
        onPointerMove={(e) => updatePointer(e.clientX)}
        onPointerDown={(e) => updatePointer(e.clientX)}
        onPointerLeave={handleLeave}
        onPointerCancel={handleLeave}
      >
        <defs>
          {DAY_COLORS.map((color, idx) => (
            <linearGradient key={color} id={`eleGrad${compact ? 'C' : 'D'}${idx}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.28" />
              <stop offset="100%" stopColor={color} stopOpacity="0.03" />
            </linearGradient>
          ))}
        </defs>

        {/* Horizontal grid & Y labels */}
        {flatData.yTicks.map((ele) => {
          const y = flatData.yOf(ele);
          return (
            <g key={ele}>
              <line
                x1={padLeft}
                x2={padLeft + plotW}
                y1={y}
                y2={y}
                stroke="#e2ecf4"
                strokeWidth="1"
              />
              <text
                x={padLeft - 5}
                y={y + 3.5}
                textAnchor="end"
                fontSize={labelFontSize}
                fill="#5b6f82"
              >
                {ele}m
              </text>
            </g>
          );
        })}

        {/* X ticks */}
        {flatData.xTicks.map((distM) => {
          const x = flatData.xOf(distM);
          return (
            <g key={distM}>
              <line
                x1={x}
                x2={x}
                y1={padTop + plotH}
                y2={padTop + plotH + 4}
                stroke="#cbd9e6"
                strokeWidth="1"
              />
              <text
                x={x}
                y={chartH - 6}
                textAnchor="middle"
                fontSize={labelFontSize}
                fill="#5b6f82"
              >
                {(distM / 1000).toFixed(1)}km
              </text>
            </g>
          );
        })}

        {/* Day shaded areas & lines */}
        {flatData.dayPaths.map((dp) => {
          const color = DAY_COLORS[dp.dayIndex % DAY_COLORS.length];
          const gradId = `eleGrad${compact ? 'C' : 'D'}${dp.dayIndex % DAY_COLORS.length}`;
          return (
            <g key={dp.dayIndex}>
              <path d={dp.dArea} fill={`url(#${gradId})`} />
              <path
                d={dp.dLine}
                fill="none"
                stroke={color}
                strokeWidth={compact ? '2' : '2.3'}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </g>
          );
        })}

        {/* Overnight day boundary dividers */}
        {flatData.dayStarts.map((ds) => {
          const x = flatData.xOf(ds.cumDistM);
          return (
            <g key={ds.dayIndex}>
              <line
                x1={x}
                x2={x}
                y1={padTop}
                y2={padTop + plotH}
                stroke="#d97706"
                strokeWidth="1.5"
                strokeDasharray="4 3"
              />
              <text
                x={x + 4}
                y={padTop + 10}
                fontSize={labelFontSize}
                fontWeight="700"
                fill="#b45309"
              >
                {format(msg.dayLabel, { d: ds.dayIndex + 1 })}
              </text>
            </g>
          );
        })}

        {/* Waypoint markers */}
        {flatData.wpMarkers.map((wm, idx) => (
          <circle
            key={idx}
            cx={flatData.xOf(wm.cumDistM)}
            cy={flatData.yOf(wm.ele)}
            r={wm.isLastOfDay ? 4.5 : 3.2}
            fill={wm.isLastOfDay ? '#f59e0b' : '#ffffff'}
            stroke={wm.isLastOfDay ? '#92400e' : DAY_COLORS[wm.dayIndex % DAY_COLORS.length]}
            strokeWidth="1.8"
          />
        ))}

        {/* Hover cursor */}
        {hoverPt && (
          <g>
            <line
              x1={flatData.xOf(hoverPt.cumDistM)}
              x2={flatData.xOf(hoverPt.cumDistM)}
              y1={padTop}
              y2={padTop + plotH}
              stroke="#18334b"
              strokeWidth="1.2"
              strokeDasharray="3 3"
            />
            <circle
              cx={flatData.xOf(hoverPt.cumDistM)}
              cy={flatData.yOf(hoverPt.ele)}
              r="5"
              fill="#1d5c99"
              stroke="#ffffff"
              strokeWidth="2"
            />
          </g>
        )}
      </svg>
    </div>
  );
}
