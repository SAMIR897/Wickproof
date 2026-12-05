// Number formatting used across the app.

/** $1,800.25 */
export const usd = (v: number, digits = 2) =>
  (v < 0 ? "-$" : "$") + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** +$12.40 / -$3.10 */
export const signedUsd = (v: number, digits = 2) => (v > 0 ? "+" : v < 0 ? "-" : "") + usd(Math.abs(v), digits);

/** Price digits per market: gold in cents, silver to a tenth of a cent. */
export const priceDigits = (symbol: string) => (symbol === "XAG" ? 3 : 2);

/** 0.250 oz (lots are 0.001 oz) */
export const oz = (lots: number) => (lots / 1000).toLocaleString("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 3 }) + " oz";

export const pct = (v: number, digits = 2) => (v * 100).toFixed(digits) + "%";

export const short = (s: string) => s.slice(0, 4) + "…" + s.slice(-4);

export const ago = (unixSeconds: number) => {
  const d = Math.max(0, Date.now() / 1000 - unixSeconds);
  return d < 60 ? `${Math.floor(d)}s` : d < 3600 ? `${Math.floor(d / 60)}m` : `${Math.floor(d / 3600)}h`;
};

/** A size without the unit: 0.250 for gold, 1,204.5 for big silver sizes. */
export const size = (lots: number) => {
  const v = lots / 1000;
  const digits = v >= 1000 ? 1 : v >= 100 ? 2 : 3;
  return v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
};

/** 18:04:31 */
export const clock = (unixSeconds: number) => new Date(unixSeconds * 1000).toLocaleTimeString("en-GB");

/** $12.4K, $3.1M */
export const compact = (v: number) => "$" + v.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 });
