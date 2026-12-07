// The price chart (TradingView's open-source lightweight-charts): candles of the mark price,
// volume, and your own levels. Scroll to zoom, drag to pan.
import { useEffect, useRef, useState } from "react";
import { AreaSeries, CandlestickSeries, ColorType, CrosshairMode, HistogramSeries, LineSeries, LineStyle, createChart, type IChartApi, type IPriceLine, type ISeriesApi } from "lightweight-charts";
import type { MarketInfo } from "../chain/config";
import { useHelper, type Candle } from "../lib/live";

export const INTERVALS = { "1m": 60, "5m": 300, "15m": 900, "1h": 3600, "4h": 14_400, "1d": 86_400 } as const;
export type Interval = keyof typeof INTERVALS;
export type Style = "Candles" | "Line" | "Area";
export type Level = { price: number; title: string; color: string };

const UP = "#3ed69a";
const DOWN = "#ff5d6c";
const GOLD = "#f2c14e";
const dim = (color: string) => color + "73"; // prices from before our market opened
const local = (t: number) => t - new Date(t * 1000).getTimezoneOffset() * 60; // the library draws in UTC

type Props = { m: MarketInfo; interval: Interval; style: Style; mark: number; levels: Level[] };

export function Chart({ m, interval, style, mark, levels }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const price = useRef<ISeriesApi<any> | null>(null);
  const volume = useRef<ISeriesApi<"Histogram"> | null>(null);
  const bars = useRef<Candle[]>([]);
  const [hover, setHover] = useState<Candle | null>(null);
  const data = useHelper<{ liveSince: number; candles: Candle[] }>(`/candles?market=${m.symbol}&interval=${interval}`, 20_000);
  const fitted = useRef("");

  useEffect(() => {
    const c = createChart(box.current!, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#8f8472", fontFamily: "Figtree, system-ui, sans-serif", fontSize: 12 },
      grid: { vertLines: { color: "rgba(255,230,180,0.035)" }, horzLines: { color: "rgba(255,230,180,0.05)" } },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.14, bottom: 0.2 } },
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false, rightOffset: 6, barSpacing: 8 },
      crosshair: { mode: CrosshairMode.Normal, vertLine: { color: "rgba(255,230,180,0.35)", labelBackgroundColor: "#2a241a" }, horzLine: { color: "rgba(255,230,180,0.35)", labelBackgroundColor: "#2a241a" } },
    });
    volume.current = c.addSeries(HistogramSeries, { priceScaleId: "volume", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false });
    c.priceScale("volume").applyOptions({ scaleMargins: { top: 0.86, bottom: 0 } });
    c.subscribeCrosshairMove((p) => setHover(p.time ? (bars.current.find((b) => local(b[0]) === p.time) ?? null) : null));
    chart.current = c;
    return () => {
      c.remove();
      chart.current = null;
      price.current = null;
      fitted.current = "";
    };
  }, []);

  // the price series depends on the style and on the market's number of digits
  useEffect(() => {
    const c = chart.current!;
    const common = { priceFormat: { type: "price" as const, precision: m.digits, minMove: 10 ** -m.digits }, priceLineColor: GOLD, priceLineStyle: LineStyle.Dashed };
    const series =
      style === "Candles"
        ? c.addSeries(CandlestickSeries, { ...common, upColor: UP, downColor: DOWN, wickUpColor: UP, wickDownColor: DOWN, borderVisible: false })
        : style === "Line"
          ? c.addSeries(LineSeries, { ...common, color: GOLD, lineWidth: 2 })
          : c.addSeries(AreaSeries, { ...common, lineColor: GOLD, lineWidth: 2, topColor: "rgba(242,193,78,0.28)", bottomColor: "rgba(242,193,78,0)" });
    price.current = series;
    draw();
    return () => {
      if (chart.current) c.removeSeries(series);
    };
  }, [style, m.symbol]);

  const bar = (b: Candle): any => {
    const time = local(b[0]);
    if (style !== "Candles") return { time, value: b[4] };
    const color = b[4] >= b[1] ? UP : DOWN;
    const shown = data && b[0] + INTERVALS[interval] <= data.liveSince ? dim(color) : color;
    return { time, open: b[1], high: b[2], low: b[3], close: b[4], color: shown, wickColor: shown };
  };
  const volumeBar = (b: Candle): any => ({ time: local(b[0]), value: b[5], color: (b[4] >= b[1] ? UP : DOWN) + "45" });

  function draw() {
    if (!price.current || !bars.current.length) return;
    price.current.setData(bars.current.map(bar));
    volume.current!.setData(bars.current.map(volumeBar));
    const view = `${m.symbol}${interval}`;
    if (fitted.current !== view) {
      fitted.current = view;
      const n = bars.current.length;
      const wide = box.current!.clientWidth;
      chart.current!.priceScale("right").applyOptions({ autoScale: true });
      chart.current!.timeScale().setVisibleLogicalRange({ from: n - Math.round(wide / 8), to: n + 6 });
    }
  }

  useEffect(() => {
    bars.current = data?.candles.map((c) => [...c] as Candle) ?? [];
    if (!data) {
      price.current?.setData([]);
      volume.current?.setData([]);
    }
    draw();
  }, [data, interval, m.symbol]);

  // the newest candle follows the live mark between two downloads
  useEffect(() => {
    const list = bars.current;
    if (!mark || !list.length || !price.current) return;
    const step = INTERVALS[interval];
    const time = Math.floor(Date.now() / 1000 / step) * step;
    let last = list[list.length - 1];
    if (last[0] < time) {
      last = [time, last[4], Math.max(last[4], mark), Math.min(last[4], mark), mark, 0];
      list.push(last);
    } else {
      last[2] = Math.max(last[2], mark);
      last[3] = Math.min(last[3], mark);
      last[4] = mark;
    }
    price.current.update(bar(last));
    volume.current!.update(volumeBar(last));
  }, [mark, data]);

  // your entry, liquidation price, take profit, stop loss and resting orders
  const key = levels.map((l) => l.title + l.price.toFixed(m.digits)).join();
  useEffect(() => {
    const series = price.current!;
    const lines: IPriceLine[] = levels.map((l) => series.createPriceLine({ price: l.price, color: l.color, title: l.title, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true }));
    return () => {
      if (price.current === series) lines.forEach((l) => series.removePriceLine(l));
    };
  }, [key, style, m.symbol]);

  const shown = hover ?? bars.current[bars.current.length - 1];
  const tone = shown && shown[4] >= shown[1] ? "pos" : "neg";
  return (
    <div className="chart">
      <div className="chart-box" ref={box} />
      {shown && (
        <p className="ohlc">
          {(["O", "H", "L", "C"] as const).map((k, i) => (
            <span key={k}>
              {k} <b className={tone}>{shown[i + 1].toFixed(m.digits)}</b>
            </span>
          ))}
          {data && shown[0] + INTERVALS[interval] <= data.liveSince && <span className="ohlc-note">before launch: {m.title.toLowerCase()} price on Hyperliquid</span>}
        </p>
      )}
      {!data && <p className="chart-wait">Loading price history…</p>}
    </div>
  );
}
