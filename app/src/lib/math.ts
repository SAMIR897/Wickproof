// The same formulas as the program's math.rs, for showing numbers before you sign.
// Prices in $, sizes in lots (0.001 oz), money in USDC.

/** REQ-27: mark = middle of oracle, book midpoint and last trade (missing ones use the oracle). */
export function markPrice(oracle: number, bid?: number, ask?: number, last = 0) {
  const mid = bid !== undefined && ask !== undefined ? (bid + ask) / 2 : oracle;
  return median(oracle, mid, last || oracle);
}

export const median = (a: number, b: number, c: number) => [a, b, c].sort((x, y) => x - y)[1];

export const notional = (lots: number, price: number) => (Math.abs(lots) * price) / 1000;

export const pnl = (position: number, entry: number, mark: number) => (position * (mark - entry)) / 1000;

/**
 * The mark price at which this position becomes unhealthy:
 * collateral + position x (P - entry) = maintenance x |position| x P, solved for P.
 */
export function liquidationPrice(collateral: number, position: number, entry: number, maintenanceBps: number) {
  if (position === 0) return null;
  const q = position / 1000; // oz, signed
  const mm = maintenanceBps / 10_000;
  const p = (q * entry - collateral) / (q - mm * Math.abs(q));
  return p > 0 ? p : null;
}

/** What a fill does to a position (same rules as apply_fill in math.rs). */
export function applyFill(position: number, entry: number, delta: number, price: number) {
  const next = position + delta;
  if (position === 0 || Math.sign(position) === Math.sign(delta)) {
    // growing: size-weighted average entry
    return { position: next, entry: (Math.abs(position) * entry + Math.abs(delta) * price) / Math.abs(next) };
  }
  if (next === 0) return { position: 0, entry: 0 }; // closed
  if (Math.sign(next) === Math.sign(position)) return { position: next, entry }; // partly closed
  return { position: next, entry: price }; // flipped to the other side
}
