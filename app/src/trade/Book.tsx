// The order book, and the market's trades. Click a price to copy it into the order form.
import { useEffect, useRef, useState } from "react";
import type { Book as BookData } from "../chain/wickproof";
import type { Fill } from "../lib/events";
import { clock, size } from "../lib/format";

type Props = { book: BookData; mark: number; mine?: string; digits: number; fills: Fill[]; feed: React.ReactNode; onPick: (price: number) => void };
const ROW = 22;

type Level = { price: number; size: number; mine: boolean; total: number };

/** Orders at the same price become one row. */
function levels(list: BookData["bids"], rows: number, mine?: string): Level[] {
  const out: Level[] = [];
  let total = 0;
  for (const o of list) {
    total += o.size;
    const last = out[out.length - 1];
    if (last?.price === o.price) Object.assign(last, { size: last.size + o.size, mine: last.mine || o.owner === mine, total });
    else if (out.length === rows) break;
    else out.push({ price: o.price, size: o.size, mine: o.owner === mine, total });
  }
  return out;
}

export function Book({ book, mark, mine, digits, fills, feed, onPick }: Props) {
  const [tab, setTab] = useState<"book" | "trades" | "live">("book");
  const body = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState(10);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setRows(Math.max(4, Math.min(20, Math.floor((e.contentRect.height - 44 - 26) / 2 / ROW)))));
    ro.observe(body.current!);
    return () => ro.disconnect();
  }, []);

  const bids = levels(book.bids, rows, mine);
  const asks = levels(book.asks, rows, mine);
  const most = Math.max(bids[bids.length - 1]?.total ?? 1, asks[asks.length - 1]?.total ?? 1);
  const spread = bids[0] && asks[0] ? asks[0].price - bids[0].price : null;
  const sum = (list: BookData["bids"]) => list.reduce((s, o) => s + o.size, 0);
  const buying = sum(book.bids) / Math.max(1, sum(book.bids) + sum(book.asks));

  const row = (l: Level, side: "ask" | "bid") => (
    <button key={l.price} className={`ob-row ${side}`} onClick={() => onPick(l.price)}>
      <i style={{ transform: `scaleX(${l.total / most})` }} />
      <span>
        {l.price.toFixed(digits)}
        {l.mine && <em title="Your order" />}
      </span>
      <span>{size(l.size)}</span>
      <span>{size(l.total)}</span>
    </button>
  );

  return (
    <section className="pane book">
      <nav className="tabs">
        <button className={tab === "book" ? "on" : ""} onClick={() => setTab("book")}>
          Order book
        </button>
        <button className={tab === "trades" ? "on" : ""} onClick={() => setTab("trades")}>
          Trades
        </button>
        <button className={`live-tab ${tab === "live" ? "on" : ""}`} onClick={() => setTab("live")}>
          Live
        </button>
      </nav>
      <div className="book-body" ref={body}>
        {tab !== "live" && (
        <div className="ob-head">
          <span>Price</span>
          <span>Size (oz)</span>
          <span>{tab === "book" ? "Total" : "Time"}</span>
        </div>
        )}
        {tab === "live" ? (
          <div className="trades">{feed}</div>
        ) : tab === "book" ? (
          <>
            <div className="ob-side ob-asks">{asks.map((l) => row(l, "ask")).reverse()}</div>
            <div className="ob-mid">
              <b>{mark ? mark.toFixed(digits) : "–"}</b>
              <span>mark</span>
              <span className="ob-spread">spread {spread === null ? "–" : spread.toFixed(digits)}</span>
            </div>
            <div className="ob-side">{bids.map((l) => row(l, "bid"))}</div>
          </>
        ) : (
          <div className="trades">
            {fills.map((f) => (
              <div key={f.id} className={`ob-row ${f.side === "buy" ? "bid" : "ask"}`}>
                <span>
                  {f.price.toFixed(digits)}
                  {mine && (f.taker === mine || f.maker === mine) && <em title="Your trade" />}
                </span>
                <span>{size(f.size)}</span>
                <span>{clock(f.time)}</span>
              </div>
            ))}
            {!fills.length && <p className="empty">No trades yet.</p>}
          </div>
        )}
      </div>
      <div className="balance">
        <span className="pos">{Math.round(buying * 100)}% buy</span>
        <i>
          <em style={{ transform: `scaleX(${buying})` }} />
        </i>
        <span className="neg">{100 - Math.round(buying * 100)}% sell</span>
      </div>
    </section>
  );
}
