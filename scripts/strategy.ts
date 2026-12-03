// What the bots decide to do, without any network calls. Shared by the local bots (bots.ts) and
// the cloud ones (worker/).
import { SETTINGS, type MarketInfo } from "../app/src/chain/config";
import type { Book, Side, Trader } from "../app/src/chain/wickproof";

export const random = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
export const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)];
export const gaussian = () => Math.sqrt(-2 * Math.log(Math.random() || 1e-9)) * Math.cos(2 * Math.PI * Math.random());
export const round = (m: MarketInfo, p: number) => Number(p.toFixed(m.digits));
const unit = (m: MarketInfo) => (m.symbol === "XAU" ? 1_000 : 60_000); // 1 oz of gold, 60 oz of silver

const LEVELS = 13;

export type Quote = { side: Side; price: number; lots: number };

/** Which quotes to move: the ones out of place, and a few others, so the book keeps breathing. */
export function planQuotes(m: MarketInfo, book: Book, oracle: number, fair: number, position: number, mine: string) {
  // Lean the quotes against its own inventory, and stay inside the program's price band.
  const lean = -Math.max(-1, Math.min(1, position / (unit(m) * 60))) * 0.0004;
  const centre = fair * (1 + lean);
  const band = (SETTINGS.priceBandBps / 10_000) * 0.9;
  const clamp = (p: number) => Math.max(oracle * (1 - band), Math.min(oracle * (1 + band), p));
  const target = (side: Side, level: number) => clamp(centre * (1 + (side === "buy" ? -1 : 1) * (0.00004 + level * 0.00007)));

  const cancel: number[] = [];
  const place: Quote[] = [];
  for (const side of ["buy", "sell"] as const) {
    const old = book[side === "buy" ? "bids" : "asks"].filter((o) => o.owner === mine);
    const free = new Set(Array.from({ length: LEVELS }, (_, i) => i));
    for (const o of old) {
      // keep it if it is close to a level that still needs a quote
      const level = [...free].find((l) => Math.abs(o.price - target(side, l)) < centre * (l === 0 ? 0.000004 : 0.000035)); // the best quote follows every move
      if (level !== undefined && Math.random() > 0.12) free.delete(level);
      else cancel.push(o.orderId);
    }
    for (const level of free) {
      const price = round(m, target(side, level) * (1 + random(-0.00002, 0.00002)));
      place.push({ side, price, lots: Math.round(unit(m) * random(0.25, 1) * (0.6 + level * 0.35)) });
    }
  }
  const gone = new Set(cancel);
  const after: Book = { bids: book.bids.filter((o) => !gone.has(o.orderId)), asks: book.asks.filter((o) => !gone.has(o.orderId)) };
  return { cancel, place, after };
}

/** A small market order at random, against the trader's position once that gets large. */
export function planTrade(m: MarketInfo, position: number, book: Book): Quote | null {
  if (!book.bids.length || !book.asks.length) return null;
  const limit = unit(m) * 5;
  const side: Side = position > limit ? "sell" : position < -limit ? "buy" : pick(["buy", "sell"]);
  const best = side === "buy" ? book.asks[0].price : book.bids[0].price;
  const lots = Math.max(1, Math.round(unit(m) * 0.15 * Math.exp(gaussian() * 0.9)));
  return { side, price: round(m, best * (side === "buy" ? 1.0008 : 0.9992)), lots };
}

export function unhealthy(t: Trader, mark: number, maintenanceBps: number) {
  const equity = t.collateral + (t.position * (mark - t.entryPrice)) / 1000;
  return t.position !== 0 && equity < ((Math.abs(t.position) * mark) / 1000) * (maintenanceBps / 10_000);
}

export function triggered(t: Trader, mark: number) {
  const [up, down] = t.position > 0 ? [t.takeProfit, t.stopLoss] : [t.stopLoss, t.takeProfit];
  return t.position !== 0 && ((up > 0 && mark >= up) || (down > 0 && mark <= down));
}

/** Sell on whatever the keeper took over. */
export function planUnwind(m: MarketInfo, position: number, book: Book): Quote | null {
  if (!position) return null;
  const side: Side = position > 0 ? "sell" : "buy";
  const best = side === "sell" ? book.bids[0] : book.asks[0];
  return best ? { side, price: round(m, best.price * (side === "buy" ? 1.001 : 0.999)), lots: Math.abs(position) } : null;
}
