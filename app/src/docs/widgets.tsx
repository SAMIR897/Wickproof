// The live parts of the docs. All numbers come from the chain, like on the trading page.
import { useState, type ReactNode } from "react";
import { ER_RPC, ER_VALIDATOR, MARKETS, PROGRAM_ID, SETTINGS, USDC_MINT, explorer } from "../chain/config";
import { bookPda, marketPda, priceFeed, vaultPda } from "../chain/wickproof";
import idl from "../chain/idl.json";
import { compact, usd } from "../lib/format";
import { useHelper, useMarketLive, type Stats } from "../lib/live";
import { liquidationPrice, notional } from "../lib/math";
import { Tick } from "../ui/Tick";
import { Table } from "./Markdown";

export function widget(name: string, go: (to: string) => void): ReactNode {
  if (name === "three") return <Three />;
  if (name === "cards") return <Cards go={go} />;
  if (name === "calculator") return <Calculator />;
  if (name === "markets") return <Markets />;
  if (name === "flow") return <Flow />;
  if (name === "addresses") return <Addresses />;
  if (name === "errors") return <Table head={["Code", "Name", "Meaning"]} rows={idl.errors.filter((e) => e.name !== "TestOracleDisabled").map((e) => [e.code, <code>{e.name}</code>, e.msg])} />;
  return null;
}

/** The three live prices on one line, and which of them is the middle one. */
function Three() {
  const [i, setI] = useState(0);
  const m = MARKETS[i];
  const s = useMarketLive(m, 500);
  const prices = [
    { name: "Oracle", value: s.oracle },
    { name: "Book", value: s.mid ?? s.oracle },
    { name: "Last trade", value: s.market?.lastTradePrice || s.oracle },
  ];
  const sorted = [...prices].sort((a, b) => a.value - b.value);
  const middle = sorted[1];
  const reach = Math.max(s.mark * 0.0004, ...prices.map((p) => Math.abs(p.value - s.mark))) * 1.25;
  const at = (v: number) => 50 + ((v - s.mark) / reach) * 46;
  return (
    <section className="three">
      <header>
        <b>{m.title}, right now</b>
        <span className="set">
          {MARKETS.map((x, n) => (
            <button key={x.symbol} className={n === i ? "on" : ""} onClick={() => setI(n)}>
              {x.title}
            </button>
          ))}
        </span>
      </header>
      {s.online ? (
        <>
          <div className="three-line" aria-hidden>
            {prices.map((p) => (
              <i key={p.name} className={p === middle ? "mid" : ""} style={{ left: `${at(p.value)}%` }} />
            ))}
          </div>
          <dl>
            {prices.map((p) => (
              <div key={p.name} className={p === middle ? "mid" : ""}>
                <dt>{p.name}</dt>
                <dd>
                  <Tick value={p.value} digits={m.digits} />
                </dd>
                <small>{p === middle ? "the middle one: this is the mark" : p === sorted[0] ? "lowest" : "highest"}</small>
              </div>
            ))}
          </dl>
        </>
      ) : (
        <p className="three-off">{s.online === null ? "Connecting to the market…" : "The market can't be reached right now."}</p>
      )}
    </section>
  );
}

const CARDS = [
  ["/docs/quickstart", "Quickstart", "Get test money and make your first trade"],
  ["/docs/mark-price", "The mark price", "How three prices become one"],
  ["/docs/liquidation", "Liquidation", "Try the calculator"],
  ["/docs/program", "Program reference", "Addresses and instructions"],
];
function Cards({ go }: { go: (to: string) => void }) {
  return (
    <div className="cards">
      {CARDS.map(([to, title, text]) => (
        <a key={to} href={to} onClick={(e) => !e.metaKey && !e.ctrlKey && (e.preventDefault(), go(to))}>
          <b>{title}</b>
          <span>{text}</span>
        </a>
      ))}
    </div>
  );
}

function Calculator() {
  const [side, setSide] = useState<1 | -1>(1);
  const [oz, setOz] = useState("2");
  const [money, setMoney] = useState("1000");
  const [typed, setTyped] = useState<string | null>(null); // until then the live price is used
  const live = useMarketLive(MARKETS[0], 1000);
  const entry = typed === null ? Number(live.mark.toFixed(2)) : Number(typed);
  const lots = Number(oz) * 1000;
  const collateral = Number(money);
  const value = notional(lots, entry);
  const valid = lots > 0 && collateral > 0 && entry > 0;
  const allowed = valid && collateral >= (value * SETTINGS.initialMarginBps) / 10_000;
  const liq = valid ? liquidationPrice(collateral, lots * side, entry, SETTINGS.maintenanceMarginBps) : null;
  const field = (name: string, unit: string, v: string, set: (v: string) => void) => (
    <label className="field">
      <span>{name}</span>
      <input inputMode="decimal" value={v} onChange={(e) => set(e.target.value)} />
      <em>{unit}</em>
    </label>
  );
  return (
    <section className="calc">
      <div className="calc-in">
        <div className="sides">
          <button className={side === 1 ? "on buy" : ""} onClick={() => setSide(1)}>
            Long
          </button>
          <button className={side === -1 ? "on sell" : ""} onClick={() => setSide(-1)}>
            Short
          </button>
        </div>
        {field("Gold", "oz", oz, setOz)}
        {field("Entry price", "USD", typed ?? (live.mark ? live.mark.toFixed(2) : ""), setTyped)}
        {field("Collateral", "USDC", money, setMoney)}
      </div>
      <dl className="calc-out">
        <dt>Liquidation price</dt>
        <dd className="big">{!valid ? "–" : liq ? usd(liq) : "Never"}</dd>
        <dt>Leverage</dt>
        <dd>{valid ? `${(value / collateral).toFixed(2)}×` : "–"}</dd>
        <dt>The price can move</dt>
        <dd>{liq ? `${Math.abs(((liq - entry) / entry) * 100).toFixed(1)}% against you` : "–"}</dd>
        {valid && !allowed && <p>Too big to open. You need {usd((value * SETTINGS.initialMarginBps) / 10_000)} of collateral.</p>}
      </dl>
    </section>
  );
}

function Markets() {
  const live = [useMarketLive(MARKETS[0], 500), useMarketLive(MARKETS[1], 500)];
  const stats = [useHelper<Stats>(`/market?market=${MARKETS[0].symbol}`, 10_000), useHelper<Stats>(`/market?market=${MARKETS[1].symbol}`, 10_000)];
  const row = (name: string, cell: (i: number) => ReactNode) => [name, cell(0), cell(1)];
  return (
    <Table
      head={["", ...MARKETS.map((m) => m.name)]}
      rows={[
        row("Mark price", (i) => <b><Tick value={live[i].mark} digits={MARKETS[i].digits} /></b>),
        row("Oracle", (i) => <Tick value={live[i].oracle} digits={MARKETS[i].digits} />),
        row("Best bid / ask", (i) => (live[i].book.bids[0] && live[i].book.asks[0] ? `${live[i].book.bids[0].price.toFixed(MARKETS[i].digits)} / ${live[i].book.asks[0].price.toFixed(MARKETS[i].digits)}` : "–")),
        row("24h volume", (i) => (stats[i] ? compact(stats[i]!.volume) : "–")),
        row("Open interest", (i) => (stats[i] ? compact(notional(stats[i]!.openInterest, live[i].mark)) : "–")),
        row("Bad debt", (i) => (live[i].market ? usd(live[i].market!.badDebt) : "–")),
      ]}
    />
  );
}

function Flow() {
  return (
    <figure className="flow">
      <div>
        <b>You</b>
        <span>Your wallet and the trading key in your browser</span>
      </div>
      <p><i />USDC in and out</p>
      <p><i />orders</p>
      <div>
        <b>Solana</b>
        <span>Vaults with the USDC</span>
      </div>
      <p className="both"><i />accounts are lent and returned</p>
      <div className="gold">
        <b>MagicBlock</b>
        <span>Markets, order books, positions</span>
      </div>
      <p className="up"><i />prices</p>
      <div>
        <b>Pyth</b>
        <span>Gold and silver oracle</span>
      </div>
    </figure>
  );
}

function Address({ id, rollup }: { id: string; rollup?: boolean }) {
  return (
    <a className="addr" href={explorer("address", id, rollup ? "magicblock" : "solana")} target="_blank" rel="noreferrer">
      {id}
    </a>
  );
}

function Addresses() {
  return (
    <Table
      head={["Account", "Address"]}
      rows={[
        ["Program", <Address id={PROGRAM_ID.toBase58()} />],
        ["Test USDC", <Address id={USDC_MINT.toBase58()} />],
        ...MARKETS.flatMap((m) => {
          const market = marketPda(m);
          return [
            [`${m.name} market`, <Address id={market.toBase58()} />],
            [`${m.name} order book`, <Address id={bookPda(market).toBase58()} />],
            [`${m.name} vault`, <Address id={vaultPda(market).toBase58()} />],
            [`${m.name} price feed`, <Address id={priceFeed(m).toBase58()} rollup />],
          ];
        }),
        ["MagicBlock validator", <Address id={ER_VALIDATOR.toBase58()} />],
        ["MagicBlock RPC", <code>{ER_RPC}</code>],
      ]}
    />
  );
}
