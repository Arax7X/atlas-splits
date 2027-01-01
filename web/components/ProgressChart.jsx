"use client";

import { useState } from "react";
import { formatTime } from "../lib/stats.js";
import Day from "./Day.jsx";

const W = 720;
const H = 260;
const PAD = { top: 18, right: 20, bottom: 30 };
const RUNS = "#338ced";
const BEST = "#e76624";

function niceTicks(min, max, count = 4) {
  const span = max - min || 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  // The first and last tick must enclose every run, or a point is drawn outside the plot.
  const first = Math.floor(min / step);
  const last = Math.max(first + 1, Math.ceil(max / step - 1e-6));
  return Array.from({ length: last - first + 1 }, (_, i) => Math.round((first + i) * step * 1000) / 1000);
}

export default function ProgressChart({ points }) {
  const [hover, setHover] = useState(null);
  if (points.length < 2) return <p className="empty">Finish at least two runs to see progress.</p>;

  const times = points.map((p) => p.time);
  const ticks = niceTicks(Math.min(...times), Math.max(...times));
  const yMin = ticks[0];
  const yMax = ticks[ticks.length - 1];
  // Close finishes need fractions of a second, or neighbouring labels read the same.
  const decimals = Math.min(3, Math.max(0, -Math.floor(Math.log10(ticks[1] - ticks[0]) + 1e-9)));
  // Room for the longest label at the larger type phones use, so that times
  // with hours or fractions are not cut off at the edge.
  const longest = Math.max(...ticks.map((t) => formatTime(t, { decimals }).length));
  const left = Math.max(64, longest * 10.5 + 16);
  const x = (n) => left + ((n - 1) / (points.length - 1)) * (W - left - PAD.right);
  const y = (t) => PAD.top + (1 - (t - yMin) / (yMax - yMin || 1)) * (H - PAD.top - PAD.bottom);
  const runLine = points.map((p, i) => `${i ? "L" : "M"}${x(p.n).toFixed(1)},${y(p.time).toFixed(1)}`).join(" ");
  const bestLine = points.map((p, i) => (i ? `H${x(p.n).toFixed(1)}V${y(p.bestSoFar).toFixed(1)}` : `M${x(p.n).toFixed(1)},${y(p.bestSoFar).toFixed(1)}`)).join(" ");
  const last = points[points.length - 1];

  const onMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const n = Math.round(((px - left) / (W - left - PAD.right)) * (points.length - 1)) + 1;
    setHover(points[Math.min(points.length, Math.max(1, n)) - 1]);
  };

  // The same run details for someone using the keyboard instead of a mouse.
  const onKey = (e) => {
    const at = hover ? hover.n : points.length + 1;
    const to = { ArrowLeft: at - 1, ArrowRight: hover ? at + 1 : 1, Home: 1, End: points.length }[e.key];
    if (e.key === "Escape") return setHover(null);
    if (to === undefined) return;
    e.preventDefault();
    setHover(points[Math.min(points.length, Math.max(1, to)) - 1]);
  };

  return (
    <figure className="chart">
      <div className="legend">
        <span><i style={{ background: RUNS }} /> Finished runs</span>
        <span><i style={{ background: BEST }} /> Personal best</span>
      </div>
      <div className="chart-wrap">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Finished run times over ${points.length} runs, from ${formatTime(points[0].time)} to a best of ${formatTime(last.bestSoFar)}. Arrow keys step through the runs.`} tabIndex={0} onKeyDown={onKey} onBlur={() => setHover(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={left} x2={W - PAD.right} y1={y(t)} y2={y(t)} className="grid" />
              <text x={left - 10} y={y(t) + 4} textAnchor="end" className="axis">{formatTime(t, { decimals })}</text>
            </g>
          ))}
          <text x={left} y={H - 8} className="axis">Run 1</text>
          <text x={W - PAD.right} y={H - 8} textAnchor="end" className="axis">Run {points.length}</text>
          <path d={runLine} fill="none" stroke={RUNS} strokeWidth="2" strokeLinejoin="round" />
          <path d={bestLine} fill="none" stroke={BEST} strokeWidth="2" />
          {points.filter((p) => p.isPb).map((p) => (
            <circle key={p.n} cx={x(p.n)} cy={y(p.time)} r="4.5" fill={BEST} stroke="#0d1a29" strokeWidth="2" />
          ))}
          {hover && (
            <g pointerEvents="none">
              <line x1={x(hover.n)} x2={x(hover.n)} y1={PAD.top} y2={H - PAD.bottom} className="crosshair" />
              <circle cx={x(hover.n)} cy={y(hover.time)} r="5" fill={RUNS} stroke="#0d1a29" strokeWidth="2" />
            </g>
          )}
          <rect x={left} y={0} width={W - left - PAD.right} height={H} fill="transparent" onMouseMove={onMove} onMouseLeave={() => setHover(null)} data-testid="chart-hit" />
        </svg>
        {hover && (
          <div
            className="tooltip"
            role="status"
            // Shifted by the same share as its position, so it stays inside the card at both ends.
            style={{ left: `${(x(hover.n) / W) * 100}%`, transform: `translateX(-${((x(hover.n) / W) * 100).toFixed(1)}%)` }}>
            <strong>{formatTime(hover.time)}</strong>
            <span>Run {hover.n} · attempt #{hover.id}</span>
            {hover.started && <span><Day at={hover.started} /></span>}
            {hover.isPb && <span className="tip-pb">New personal best</span>}
          </div>
        )}
      </div>
    </figure>
  );
}
