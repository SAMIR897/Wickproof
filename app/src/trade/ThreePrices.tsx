// The "Three prices" view: the prices the program takes the middle of (oracle, book midpoint,
// last trade) and the mark itself, over the last few minutes. If you have a position, your
// entry and liquidation prices are drawn too. Plain SVG, no chart library.
import { useMemo, useRef, useState, useEffect } from "react";
import type { Point } from "../lib/live";
import { usd } from "../lib/format";

type Props = { history: Point[]; digits: number; entry?: number | null; liquidation?: number | null };

export function ThreePrices({ history, digits, entry, liquidation }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 360 });
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);

  const { w, h } = size;
  const pad = { l: 8, r: 86, t: 16, b: 22 };

  const chart = useMemo(() => {
    if (history.length < 2) return null;
    const values = history.flatMap((p) => [p.oracle, p.mark, p.mid ?? p.mark, p.last ?? p.mark]);
    let lo = Math.min(...values);
    let hi = Math.max(...values);
    // keep the liquidation and entry lines on screen when they are close
    for (const v of [entry, liquidation]) if (v && v > lo - (hi - lo) * 1.5 && v < hi + (hi - lo) * 1.5) (lo = Math.min(lo, v)), (hi = Math.max(hi, v));
    const span = Math.max(hi - lo, hi * 0.0015);
    lo -= span * 0.12;
    hi += span * 0.12;
    const t0 = history[0].t;
    const t1 = history[history.length - 1].t;
    const x = (t: number) => pad.l + ((t - t0) / Math.max(1, t1 - t0)) * (w - pad.l - pad.r);
    const y = (p: number) => pad.t + (1 - (p - lo) / (hi - lo)) * (h - pad.t - pad.b);
    const path = (get: (p: Point) => number | undefined) => {
      let d = "";
      let pen = false;
      for (const p of history) {
        const v = get(p);
        if (v === undefined) {
          pen = false;
          continue;
        }
        d += `${pen ? "L" : "M"}${x(p.t).toFixed(1)},${y(v).toFixed(1)}`;
        pen = true;
      }
      return d;
    };
    const ticks = Array.from({ length: 5 }, (_, i) => lo + ((hi - lo) * (i + 0.5)) / 5);
    return { x, y, path, ticks, lo, hi };
  }, [history, w, h, entry, liquidation]);

  const last = history[history.length - 1];

  return (
    <div className="chart" ref={box}>
      {!chart || !last ? (
        <div className="chart-empty muted">Waiting for prices…</div>
      ) : (
        <svg width={w} height={h}>
          {chart.ticks.map((p) => (
            <g key={p}>
              <line className="grid" x1={pad.l} x2={w - pad.r} y1={chart.y(p)} y2={chart.y(p)} />
              <text className="axis" x={w - pad.r + 8} y={chart.y(p) + 4}>
                {p.toFixed(digits)}
              </text>
            </g>
          ))}
          {liquidation && liquidation > chart.lo && liquidation < chart.hi && (
            <Level y={chart.y(liquidation)} x2={w - pad.r} cls="lvl-liq" text={`liq ${usd(liquidation, digits)}`} />
          )}
          {entry && entry > chart.lo && entry < chart.hi && <Level y={chart.y(entry)} x2={w - pad.r} cls="lvl-entry" text={`entry ${usd(entry, digits)}`} />}
          <path className="ln ln-mid" d={chart.path((p) => p.mid)} />
          <path className="ln ln-last" d={chart.path((p) => p.last)} />
          <path className="ln ln-oracle" d={chart.path((p) => p.oracle)} />
          <path className="ln ln-mark" d={chart.path((p) => p.mark)} />
          <circle className="mark-dot" cx={chart.x(last.t)} cy={chart.y(last.mark)} r={4.5} />
          <g transform={`translate(${w - pad.r + 2},${chart.y(last.mark) - 11})`}>
            <rect className="mark-tag" width={pad.r - 4} height={22} rx={6} />
            <text className="mark-tag-t" x={(pad.r - 4) / 2} y={15}>
              {last.mark.toFixed(digits)}
            </text>
          </g>
        </svg>
      )}
    </div>
  );
}

function Level({ y, x2, cls, text }: { y: number; x2: number; cls: string; text: string }) {
  return (
    <g className={cls}>
      <line x1={8} x2={x2} y1={y} y2={y} />
      <text x={14} y={y - 6}>
        {text}
      </text>
    </g>
  );
}
