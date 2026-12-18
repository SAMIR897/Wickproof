// Price history of one market: one-minute candles, recent trades and 24h stats. Shared by the
// local server (server.ts) and the cloud one (worker/). Where it is saved is up to them.
import type { MarketInfo } from "../app/src/chain/config";
import type { Fill } from "../app/src/lib/events";

export type Snapshot = { mark: number; openInterest: number };
export type Candle = [time: number, open: number, high: number, low: number, close: number, volume: number]; // time in seconds
export type Saved = { liveSince: number; candles: Candle[]; fills: Fill[] }; // candles of one minute

export const INTERVALS: Record<string, number> = { "1m": 60, "5m": 300, "15m": 900, "1h": 3600, "4h": 14_400, "1d": 86_400 };
const DAY = 86_400;
export const MINUTES = 45_000; // about a month of candles
export const nowSecs = () => Math.floor(Date.now() / 1000);

export class History {
  snapshot?: Snapshot;
  private cache = new Map<string, { at: number; candles: Candle[] }>();

  /** `useReference`: before our market existed, show the same metal on Hyperliquid, so the chart is not empty. */
  constructor(
    private m: MarketInfo,
    readonly saved: Saved = { liveSince: nowSecs(), candles: [], fills: [] },
    private useReference = true,
    private maxFills = 3000,
  ) {}

  record({ mark: price }: Snapshot) {
    const { candles } = this.saved;
    const time = Math.floor(nowSecs() / 60) * 60;
    const last = candles.at(-1);
    if (last?.[0] === time) {
      last[2] = Math.max(last[2], price);
      last[3] = Math.min(last[3], price);
      last[4] = price;
    } else {
      const open = last && time - last[0] < 300 ? last[4] : price;
      candles.push([time, open, Math.max(open, price), Math.min(open, price), price, 0]);
      if (candles.length > MINUTES) candles.shift();
    }
  }

  addFill(fill: Fill) {
    const { fills, candles } = this.saved;
    fills.unshift(fill);
    fills.length = Math.min(fills.length, this.maxFills);
    const candle = candles.at(-1);
    if (candle) candle[5] += (fill.price * fill.size) / 1000;
  }

  private async reference(interval: string): Promise<Candle[]> {
    if (!this.useReference) return [];
    const hit = this.cache.get(interval);
    if (hit && Date.now() - hit.at < 10 * 60_000) return hit.candles;
    const end = this.saved.liveSince * 1000;
    const res = await fetch("https://api.hyperliquid.xyz/info", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type: "candleSnapshot", req: { coin: this.m.reference, interval, startTime: end - INTERVALS[interval] * 1000 * 600, endTime: end } }),
    });
    const list = (await res.json()) as any[];
    const candles = list.map((c): Candle => [c.t / 1000, +c.o, +c.h, +c.l, +c.c, 0]);
    this.cache.set(interval, { at: Date.now(), candles });
    return candles;
  }

  async candles(interval: string) {
    const step = INTERVALS[interval];
    const own: Candle[] = [];
    for (const [t, o, h, l, c, v] of this.saved.candles) {
      const time = Math.floor(t / step) * step;
      const last = own.at(-1);
      if (last?.[0] === time) {
        last[2] = Math.max(last[2], h);
        last[3] = Math.min(last[3], l);
        last[4] = c;
        last[5] += v;
      } else own.push([time, o, h, l, c, v]);
    }
    const first = own[0]?.[0] ?? Infinity;
    const before = (await this.reference(interval).catch(() => [])).filter((c) => c[0] < first);
    return { liveSince: this.saved.liveSince, candles: [...before, ...own].slice(-1500) };
  }

  async stats() {
    const since = nowSecs() - DAY;
    const day = (await this.candles("5m")).candles.filter((c) => c[0] >= since);
    return {
      open: day[0]?.[1] ?? 0,
      high: day.length ? Math.max(...day.map((c) => c[2])) : 0,
      low: day.length ? Math.min(...day.map((c) => c[3])) : 0,
      volume: this.saved.candles.filter((c) => c[0] >= since).reduce((sum, c) => sum + c[5], 0),
      trades: this.saved.fills.filter((f) => f.time >= since).length,
      openInterest: this.snapshot?.openInterest ?? 0, // lots
    };
  }
}
