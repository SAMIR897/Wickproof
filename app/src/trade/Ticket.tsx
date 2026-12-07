// The order form. One button at the bottom always shows the next thing to do: connect, get test
// money, deposit, or place the order.
import { useEffect, useState } from "react";
import type { MarketInfo } from "../chain/config";
import type { Book, Market, OrderKind, Side } from "../chain/wickproof";
import { applyFill, liquidationPrice, notional, pnl } from "../lib/math";
import { size as showSize, usd } from "../lib/format";
import type { Place } from "./useMe";

export type Order = { side: Side; price: number; lots: number; kind: OrderKind; takeProfit: number; stopLoss: number };

type Props = {
  m: MarketInfo;
  place: Place;
  market: Market | null;
  book: Book;
  mark: number;
  oracle: number;
  busy: string | null;
  picked: { price: number; n: number } | null;
  /** What has to happen before an order can be sent (null = ready). */
  next: { label: string; go: () => void } | null;
  onOrder: (o: Order) => Promise<boolean>;
};

/** How far from the best price a market order may fill. */
const SLIPPAGE = 0.005;

export function Ticket({ m, place, market, book, mark, oracle, busy, picked, next, onOrder }: Props) {
  const [type, setType] = useState<"market" | "limit">("market");
  const [side, setSide] = useState<Side>("buy");
  const [price, setPrice] = useState("");
  const [amount, setAmount] = useState(""); // oz
  const [postOnly, setPostOnly] = useState(false);
  const [exits, setExits] = useState(false);
  const [tp, setTp] = useState("");
  const [sl, setSl] = useState("");
  const buy = side === "buy";
  const a = place.account;

  useEffect(() => {
    setPrice("");
    setAmount("");
    setTp("");
    setSl("");
  }, [m.symbol]);
  useEffect(() => {
    if (!picked) return;
    setType("limit");
    setPrice(picked.price.toFixed(m.digits));
  }, [picked]);

  const best = buy ? book.asks[0]?.price : book.bids[0]?.price;
  const band = (market?.priceBandBps ?? 200) / 10_000;
  const inBand = (p: number) => Math.max(oracle * (1 - band * 0.98), Math.min(oracle * (1 + band * 0.98), p));
  const limit = type === "limit" ? Number(price) : best ? Number(inBand(best * (buy ? 1 + SLIPPAGE : 1 - SLIPPAGE)).toFixed(m.digits)) : 0;
  const lots = Math.round(Number(amount) * 1000);

  // ----- margin: the same check as the program (REQ-19) -----
  const im = (market?.initialMarginBps ?? 1000) / 10_000;
  const mm = market?.maintenanceMarginBps ?? 500;
  const equity = a ? a.collateral + pnl(a.position, a.entryPrice, mark) : 0;
  const reach = (extra: number) => {
    if (!a) return extra;
    const up = a.position + a.openBidLots + (buy ? extra : 0);
    const down = a.position - a.openAskLots - (buy ? 0 : extra);
    return Math.max(Math.abs(up), Math.abs(down));
  };
  // the most lots this side can add (1% spare, so a small price move doesn't refuse it)
  const allowed = mark ? (equity / (im * mark)) * 1000 * 0.99 : 0;
  const maxLots = !a ? 0 : Math.max(0, Math.floor(buy ? allowed - a.position - a.openBidLots : allowed + a.position - a.openAskLots));
  const share = maxLots > 0 && lots > 0 ? Math.min(1, lots / maxLots) : 0;

  // ----- what it would fill right now (the program fills at most 8 orders) -----
  let filled = 0;
  let cost = 0;
  for (const o of (buy ? book.asks : book.bids).slice(0, 8)) {
    if (filled >= lots || (buy ? o.price > limit : o.price < limit)) break;
    const n = Math.min(o.size, lots - filled);
    filled += n;
    cost += n * o.price;
  }
  const average = filled ? cost / filled : limit;
  const entry = type === "market" ? average : limit;
  const after = applyFill(a?.position ?? 0, a?.entryPrice ?? 0, buy ? lots : -lots, entry || mark);
  const liq = a && lots > 0 ? liquidationPrice(a.collateral, after.position, after.entry, mm) : null;
  const leverage = equity > 0 ? notional(after.position, mark) / equity : 0;

  const takeProfit = exits && type === "market" ? Number(tp) : 0;
  const stopLoss = exits && type === "market" ? Number(sl) : 0;

  const problem = (() => {
    if (next || !lots) return "";
    if (type === "limit" && !(limit > 0)) return "Enter a limit price.";
    if (type === "limit" && Math.abs(limit - oracle) > oracle * band) return `Stay within ${band * 100}% of the oracle (${usd(oracle, m.digits)}).`;
    if (type === "market" && !best) return "Nobody is on the other side of the book right now.";
    if (notional(reach(lots), mark) * im > equity) return `Not enough margin. The most you can ${buy ? "buy" : "sell"} is ${showSize(maxLots)} oz.`;
    if (type === "limit" && postOnly && best && (buy ? limit >= best : limit <= best)) return "Post-only: this price would fill right away.";
    if (takeProfit && (buy ? takeProfit <= mark : takeProfit >= mark)) return `Take profit must be ${buy ? "above" : "below"} ${usd(mark, m.digits)}.`;
    if (stopLoss && (buy ? stopLoss >= mark : stopLoss <= mark)) return `Stop loss must be ${buy ? "below" : "above"} ${usd(mark, m.digits)}.`;
    return "";
  })();

  const submit = async () => {
    const ok = await onOrder({ side, price: limit, lots, kind: type === "market" ? "market" : postOnly ? "postOnly" : "limit", takeProfit, stopLoss });
    if (ok) {
      setAmount("");
      setTp("");
      setSl("");
      setExits(false);
    }
  };

  const setShare = (f: number) => setAmount(f > 0 ? (Math.floor(maxLots * f) / 1000).toFixed(3) : "");

  return (
    <form
      className="pane ticket"
      onSubmit={(e) => {
        e.preventDefault();
        if (next) next.go();
        else if (lots > 0 && !problem && !busy) submit();
      }}
    >
      <nav className="tabs">
        {(["market", "limit"] as const).map((t) => (
          <button type="button" key={t} className={type === t ? "on" : ""} onClick={() => (setType(t), t === "limit" && !price && mark && setPrice((best ?? mark).toFixed(m.digits)))}>
            {t === "market" ? "Market" : "Limit"}
          </button>
        ))}
        <span className="tabs-note">up to {Math.round(1 / im)}×</span>
      </nav>

      <div className="ticket-body">
        <div className="sides">
          <button type="button" className={buy ? "on buy" : ""} onClick={() => setSide("buy")}>
            Long
          </button>
          <button type="button" className={!buy ? "on sell" : ""} onClick={() => setSide("sell")}>
            Short
          </button>
        </div>

        {type === "limit" && (
          <label className="field">
            <span>Limit price</span>
            <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.00" />
            <em>USD</em>
          </label>
        )}

        <label className="field">
          <span>Size</span>
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.000" />
          <em>oz</em>
        </label>

        <div className="slider">
          <input type="range" min={0} max={100} value={Math.round(share * 100)} disabled={!maxLots} aria-label="Share of the biggest size" style={{ "--at": share } as React.CSSProperties} onChange={(e) => setShare(Number(e.target.value) / 100)} />
          <div className="slider-marks">
            {[0, 25, 50, 75, 100].map((p) => (
              <button type="button" key={p} disabled={!maxLots} onClick={() => setShare(p / 100)}>
                {p === 100 ? "Max" : `${p}%`}
              </button>
            ))}
          </div>
        </div>

        {type === "limit" ? (
          <label className="check">
            <input type="checkbox" checked={postOnly} onChange={(e) => setPostOnly(e.target.checked)} />
            Post-only
          </label>
        ) : (
          <label className="check">
            <input type="checkbox" checked={exits} onChange={(e) => setExits(e.target.checked)} />
            Take profit / stop loss
          </label>
        )}
        {exits && type === "market" && (
          <div className="pair">
            <label className="field">
              <span>TP</span>
              <input inputMode="decimal" value={tp} onChange={(e) => setTp(e.target.value)} placeholder={(mark * (buy ? 1.02 : 0.98)).toFixed(m.digits)} />
            </label>
            <label className="field">
              <span>SL</span>
              <input inputMode="decimal" value={sl} onChange={(e) => setSl(e.target.value)} placeholder={(mark * (buy ? 0.98 : 1.02)).toFixed(m.digits)} />
            </label>
          </div>
        )}

        <button className={`btn wide ${next ? "" : buy ? "btn-buy" : "btn-sell"}`} disabled={!!busy || (!next && (!lots || !!problem))}>
          {busy === "order" ? "Sending…" : next ? next.label : `${buy ? "Long" : "Short"} ${m.title.toLowerCase()}`}
        </button>
        {problem && <p className="problem">{problem}</p>}

        <dl className="lines">
          <Line name="Order value" value={lots ? usd(notional(lots, entry)) : "–"} />
          <Line name={type === "market" ? "Average price" : "Fills now"} value={!lots ? "–" : type === "market" ? usd(average, m.digits) : `${showSize(filled)} oz`} />
          {type === "market" && lots > 0 && filled < lots && filled > 0 && <Line name="Fills now" value={`${showSize(filled)} oz`} />}
          <Line name="Margin" value={lots ? usd(notional(lots, entry) * im) : "–"} />
          <Line name="Leverage after" value={lots && equity > 0 ? `${leverage.toFixed(1)}×` : "–"} />
          <Line name="Liquidation price" value={liq ? usd(liq, m.digits) : "–"} tone={liq ? "neg" : ""} />
          <Line name="Fees" value="None" />
        </dl>
      </div>
    </form>
  );
}

export function Line({ name, value, tone = "" }: { name: string; value: string; tone?: string }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd className={tone}>{value}</dd>
    </div>
  );
}
