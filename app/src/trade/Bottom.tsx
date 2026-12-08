// Under the chart: your positions, open orders and trades, next to what the market is doing.
import { useState } from "react";
import { MARKETS, explorer, type MarketInfo } from "../chain/config";
import type { Trader } from "../chain/wickproof";
import { useHelper, type Activity, type MarketLive } from "../lib/live";
import type { Fill } from "../lib/events";
import { liquidationPrice, notional, pnl } from "../lib/math";
import { clock, signedUsd, size, usd } from "../lib/format";
import { Triggers } from "./Triggers";
import type { Me } from "./useMe";

export type Latency = number | null;
type Props = {
  m: MarketInfo;
  me: Me;
  connected: boolean;
  live: Record<string, MarketLive>;
  accountOf: (m: MarketInfo) => string;
  busy: string | null;
  onMarket: (m: MarketInfo) => void;
  onCancel: (m: MarketInfo, ids: number[]) => void;
  onClose: (m: MarketInfo, lots: number) => void;
  onTriggers: (m: MarketInfo, tp: number, sl: number) => Promise<boolean>;
};

export function Bottom(p: Props) {
  const [tab, setTab] = useState<"positions" | "orders" | "history">("positions");
  const [editing, setEditing] = useState<MarketInfo | null>(null);
  const positions = MARKETS.flatMap((m) => {
    const a = p.me.accounts[m.symbol]?.account;
    return a?.position ? [{ m, a }] : [];
  });
  const orders = MARKETS.flatMap((m) => {
    const book = p.live[m.symbol].book;
    const mine = p.connected ? p.accountOf(m) : "";
    return [...book.bids.map((o) => ({ m, o, buy: true })), ...book.asks.map((o) => ({ m, o, buy: false }))].filter((x) => x.o.owner === mine);
  });
  const account = p.connected ? p.accountOf(p.m) : "";
  const history = useHelper<Fill[]>(tab === "history" && account ? `/trades?market=${p.m.symbol}&account=${account}` : null, 10_000);

  return (
    <section className="pane bottom">
      <nav className="tabs">
        <button className={tab === "positions" ? "on" : ""} onClick={() => setTab("positions")}>
          Positions{positions.length > 0 && <i>{positions.length}</i>}
        </button>
        <button className={tab === "orders" ? "on" : ""} onClick={() => setTab("orders")}>
          Open orders{orders.length > 0 && <i>{orders.length}</i>}
        </button>
        <button className={tab === "history" ? "on" : ""} onClick={() => setTab("history")}>
          Trade history
        </button>
      </nav>
      <div className="tab-body">
        {!p.connected ? (
          <p className="empty">Connect a wallet to see your {tab === "positions" ? "positions" : tab === "orders" ? "orders" : "trades"}.</p>
        ) : tab === "positions" ? (
          <Table head={["Market", "Size", "Entry", "Mark", "Liq. price", "P&L", "TP / SL", ""]} empty="No open positions." rows={positions.length}>
            {positions.map(({ m, a }) => (
              <PositionRow key={m.symbol} m={m} a={a} mark={p.live[m.symbol].mark} mm={p.live[m.symbol].market?.maintenanceMarginBps ?? 500} busy={p.busy} onMarket={p.onMarket} onClose={p.onClose} onEdit={() => setEditing(m)} />
            ))}
          </Table>
        ) : tab === "orders" ? (
          <Table head={["Market", "Side", "Price", "Size", "Value", ""]} empty="No open orders." rows={orders.length}>
            {orders.map(({ m, o, buy }) => (
              <tr key={m.symbol + o.orderId}>
                <td>{m.name}</td>
                <td className={buy ? "pos" : "neg"}>{buy ? "Buy" : "Sell"}</td>
                <td>{usd(o.price, m.digits)}</td>
                <td>{size(o.size)} oz</td>
                <td>{usd(notional(o.size, o.price))}</td>
                <td className="right">
                  <button className="mini" disabled={!!p.busy} onClick={() => p.onCancel(m, [o.orderId])}>
                    Cancel
                  </button>
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <Table head={["Time", "Market", "Side", "Price", "Size", "Value", "Role"]} empty={`No ${p.m.title.toLowerCase()} trades yet.`} rows={history?.length ?? 0}>
            {history?.map((f) => {
              const taker = f.taker === account;
              const buy = (f.side === "buy") === taker;
              return (
                <tr key={f.id}>
                  <td>{clock(f.time)}</td>
                  <td>{p.m.name}</td>
                  <td className={buy ? "pos" : "neg"}>{buy ? "Buy" : "Sell"}</td>
                  <td>{usd(f.price, p.m.digits)}</td>
                  <td>{size(f.size)} oz</td>
                  <td>{usd(notional(f.size, f.price))}</td>
                  <td>{taker ? "Taker" : "Maker"}</td>
                </tr>
              );
            })}
          </Table>
        )}
      </div>
      {editing && p.me.accounts[editing.symbol]?.account && (
        <Triggers m={editing} a={p.me.accounts[editing.symbol].account!} mark={p.live[editing.symbol].mark} busy={p.busy} onSave={(tp, sl) => p.onTriggers(editing, tp, sl)} onDone={() => setEditing(null)} />
      )}
    </section>
  );
}

type RowProps = { m: MarketInfo; a: Trader; mark: number; mm: number; busy: string | null; onMarket: Props["onMarket"]; onClose: Props["onClose"]; onEdit: () => void };

function PositionRow({ m, a, mark, mm, busy, onMarket, onClose, onEdit }: RowProps) {
  const gain = pnl(a.position, a.entryPrice, mark);
  const margin = notional(a.position, a.entryPrice) * 0.1;
  const liq = liquidationPrice(a.collateral, a.position, a.entryPrice, mm);
  const long = a.position > 0;
  const lots = Math.abs(a.position);
  return (
    <tr>
      <td>
        <button className="plain" onClick={() => onMarket(m)}>
          {m.name}
        </button>
      </td>
      <td className={long ? "pos" : "neg"}>
        {long ? "Long" : "Short"} {size(lots)} oz
      </td>
      <td>{usd(a.entryPrice, m.digits)}</td>
      <td className="roomy">{usd(mark, m.digits)}</td>
      <td>{liq ? usd(liq, m.digits) : "–"}</td>
      <td className={gain >= 0 ? "pos" : "neg"}>
        {signedUsd(gain)} <small>{((gain / margin) * 100).toFixed(1)}%</small>
      </td>
      <td>
        <button className="plain" onClick={onEdit}>
          {a.takeProfit ? a.takeProfit.toFixed(m.digits) : "–"} / {a.stopLoss ? a.stopLoss.toFixed(m.digits) : "–"} <u>Edit</u>
        </button>
      </td>
      <td className="right">
        <button className="mini" title="Close half" disabled={!!busy || lots < 2} onClick={() => onClose(m, Math.ceil(lots / 2))}>
          Half
        </button>
        <button className="mini" disabled={!!busy} onClick={() => onClose(m, lots)}>
          Close
        </button>
      </td>
    </tr>
  );
}

function Table({ head, empty, rows, children }: { head: string[]; empty: string; rows: number; children: React.ReactNode }) {
  if (!rows) return <p className="empty">{empty}</p>;
  return (
    <table className={`tbl ${head[3] === "Mark" ? "positions" : ""}`}>
      <thead>
        <tr>
          {head.map((h, i) => (
            <th key={i}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  );
}

const WORDS = { trade: "Trade", order: "Order", cancel: "Cancel", liquidation: "Liquidated", trigger: "TP / SL" };

/** Every order, cancel and fill on the rollup as it happens. Each line links to its transaction. */
export function ActivityFeed({ m, list, mine }: { m: MarketInfo; list: Activity[]; mine?: string }) {
  return (
    <>
        {list.slice(0, 40).map((a) => (
          <a key={a.id} className={`feed-row ${a.kind}`} href={explorer("tx", a.sig, "magicblock")} target="_blank" rel="noreferrer">
            <span>{clock(a.time)}</span>
            <span>
              {WORDS[a.kind]}
              {a.who === mine && <em title="You" />}
            </span>
            <span className={a.side === "buy" ? "pos" : "neg"}>{a.side ? `${a.side === "buy" ? "Buy" : "Sell"} ${size(a.size!)}` : ""}</span>
            <span>{a.price?.toFixed(m.digits)}</span>
          </a>
        ))}
        {!list.length && <p className="empty">Waiting for the next order…</p>}
    </>
  );
}
