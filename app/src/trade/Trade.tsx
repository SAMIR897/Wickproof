// The trading page.
//   top         market picker, mark price and stats, wallet
//   left        chart, with your positions and the rollup's live activity under it
//   middle      order book and trades
//   right       order form and your account
// Every action goes through `run()`, which shows its progress and the program's reason if refused.
import { useCallback, useEffect, useMemo, useState } from "react";
import { MARKETS, USDC_MINT, explorer, type MarketInfo } from "../chain/config";
import type { Trader, WickproofClient } from "../chain/wickproof";
import { useActivity, useHelper, useMarketLive, type Stats } from "../lib/live";
import { liquidationPrice, notional, pnl } from "../lib/math";
import { compact, short, signedUsd, size, usd } from "../lib/format";
import { Tick } from "../ui/Tick";
import { TopBar } from "../ui/TopBar";
import { ENOUGH_SOL, WalletDialog, type Funds } from "../wallet/WalletDialog";
import { getSol, getUsdc, useWallet } from "../wallet/wallet";
import { Book } from "./Book";
import { ActivityFeed, Bottom } from "./Bottom";
import { Chart, INTERVALS, type Interval, type Level, type Style } from "./Chart";
import { Depth } from "./Depth";
import { ThreePrices } from "./ThreePrices";
import { Line, Ticket, type Order } from "./Ticket";
import { NO_PLACE, useMe } from "./useMe";
import "./forms.css";
import "./trade.css";

type Toast = { id: number; text: string; status: "pending" | "ok" | "error"; detail?: string; href?: string };
type Sent = string | { sig: string; ms: number } | void;

const pickMarket = (): MarketInfo => MARKETS.find((m) => m.symbol === new URLSearchParams(location.search).get("m")) ?? MARKETS[0];

export default function Trade() {
  const [m, setM] = useState(pickMarket);
  const gold = useMarketLive(MARKETS[0]);
  const silver = useMarketLive(MARKETS[1]);
  const all = { XAU: gold, XAG: silver };
  const live = all[m.symbol];
  const { fills, activity } = useActivity(m);
  const stats = useHelper<Stats>(`/market?market=${m.symbol}`, 5000);

  const wallet = useWallet();
  const client = wallet?.client ?? null;
  const { me, refresh } = useMe(client);
  const place = me.accounts[m.symbol] ?? NO_PLACE;
  const account = place.account;
  const mine = client?.account(m).toBase58();

  const [dialog, setDialog] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState("");
  const [toast, setToast] = useState<Toast | null>(null);
  const [picked, setPicked] = useState<{ price: number; n: number } | null>(null);
  const [speed, setSpeed] = useState<number | null>(null);
  const [view, setView] = useState<"chart" | "depth" | "prices">("chart");
  const [interval, setStep] = useState<Interval>("5m");
  const [style, setStyle] = useState<Style>("Candles");
  const [phone, setPhone] = useState<"chart" | "book">("chart");

  useEffect(() => {
    document.title = live.mark ? `${live.mark.toFixed(m.digits)} ${m.name} · Wickproof` : "Wickproof";
  }, [live.mark, m]);
  useEffect(() => () => void (document.title = "Wickproof · gold and silver perps one bad price can't liquidate"), []);

  const choose = (next: MarketInfo) => {
    setM(next);
    history.replaceState(null, "", `/trade?m=${next.symbol}`);
  };

  /** Run one action: show a toast while it is on its way, then the result. */
  const run = useCallback(
    async (key: string, text: string, fn: () => Promise<Sent>) => {
      const id = Date.now();
      setBusy(key);
      setFailed("");
      setToast({ id, text, status: "pending" });
      let ok = true;
      try {
        const sent = await fn();
        if (sent && typeof sent !== "string") {
          setSpeed(sent.ms);
          setToast({ id, text, status: "ok", detail: `Confirmed on MagicBlock in ${sent.ms} ms`, href: explorer("tx", sent.sig, "magicblock") });
        } else setToast({ id, text, status: "ok", href: sent ? explorer("tx", sent) : undefined });
      } catch (e: any) {
        ok = false;
        const reason = String(e?.message ?? e).replace(/^[A-Z][A-Za-z]+: /, "");
        setFailed(reason);
        setToast({ id, text, status: "error", detail: reason });
      }
      setBusy(null);
      refresh();
      setTimeout(() => setToast((t) => (t?.id === id ? null : t)), ok ? 4500 : 8000);
      return ok;
    },
    [refresh],
  );

  /** Time a transaction on the rollup. */
  const timed = async (send: () => Promise<string>) => {
    const start = performance.now();
    const sig = await send();
    return { sig, ms: Math.round(performance.now() - start) };
  };

  // ---------- money ----------

  const backToSolana = async (c: WickproofClient) => {
    if (place.where !== "magicblock") return;
    await c.undelegate(m);
    await c.waitUntilOnSolana(m, 60_000);
  };
  /** Wait until the rollup has its copy of the account, so the next order can't be refused. */
  const waitForRollup = async (c: WickproofClient) => {
    for (let i = 0; i < 60 && !(await c.er.getAccountInfo(c.account(m))); i++) await new Promise((r) => setTimeout(r, 400));
  };
  const funds: Funds = {
    getSol: () => run("sol", "Get devnet SOL", () => getSol(wallet!.address)),
    getUsdc: () => run("usdc", "Get 10,000 test USDC", () => getUsdc(wallet!.address)),
    deposit: (amount) =>
      run("deposit", `Deposit ${usd(amount)}`, async () => {
        await backToSolana(client!);
        const sig = await client!.depositAndDelegate(m, USDC_MINT, amount);
        await waitForRollup(client!);
        return sig;
      }),
    withdraw: (amount) =>
      run("withdraw", `Withdraw ${usd(amount)}`, async () => {
        const rest = (account?.collateral ?? 0) - amount;
        await backToSolana(client!);
        return client!.withdraw(m, USDC_MINT, amount, rest > 0.01);
      }),
  };

  // ---------- orders ----------

  const order = (o: Order) =>
    run("order", `${o.side === "buy" ? "Buy" : "Sell"} ${size(o.lots)} oz ${m.title.toLowerCase()}${o.kind === "market" ? "" : ` at ${usd(o.price, m.digits)}`}`, async () => {
      const sent = await timed(() => client!.placeOrder(m, o.side, o.price, o.lots, o.kind));
      if (o.takeProfit || o.stopLoss) {
        await client!.setTriggers(m, o.takeProfit, o.stopLoss).catch((e) => {
          throw new Error(`The order filled, but the take profit / stop loss was refused: ${String(e.message).replace(/^[A-Z][A-Za-z]+: /, "")}`);
        });
      }
      return sent;
    });

  const close = (x: MarketInfo, lots: number) => {
    const a = me.accounts[x.symbol]?.account;
    if (!a?.position) return;
    const { book, oracle } = all[x.symbol];
    const side = a.position > 0 ? "sell" : "buy";
    const best = (side === "sell" ? book.bids[0]?.price : book.asks[0]?.price) ?? oracle;
    const price = Math.max(oracle * 0.981, Math.min(oracle * 1.019, best * (side === "buy" ? 1.01 : 0.99)));
    run("close", `Close ${size(lots)} oz ${x.title.toLowerCase()}`, () => timed(() => client!.placeOrder(x, side, Number(price.toFixed(x.digits)), lots, "close")));
  };
  const cancel = (x: MarketInfo, ids: number[]) => run("cancel", ids.length > 1 ? `Cancel ${ids.length} orders` : "Cancel order", () => timed(() => client!.cancelOrder(x, ...ids)));
  const triggers = (x: MarketInfo, tp: number, sl: number) => run("triggers", tp || sl ? "Set take profit / stop loss" : "Remove take profit / stop loss", () => timed(() => client!.setTriggers(x, tp, sl)));

  // ---------- what the order button should say ----------

  const next = (() => {
    const open = () => setDialog(true);
    if (!wallet) return { label: "Connect wallet", go: open };
    if (!me.loaded) return { label: "Reading your account…", go: () => {} };
    if (place.where === "none" || (place.where === "solana" && !account?.collateral)) return { label: me.sol < ENOUGH_SOL ? "Get devnet SOL" : me.usdc < 1 ? "Get test USDC" : "Deposit to trade", go: open };
    if (place.where === "solana") return { label: "Move account to MagicBlock", go: () => void run("deposit", "Move account to MagicBlock", async () => {
      const sig = await client!.sendBase(await client!.startTradingIxs(m));
      await waitForRollup(client!);
      return sig;
    }) };
    if (!account) return { label: "Reading your account…", go: () => {} };
    if (client!.session && (account.session !== client!.trading.toBase58() || account.sessionExpires < Date.now() / 1000 + 60))
      return { label: "Enable one-click trading", go: () => void run("session", "Enable one-click trading", () => client!.renewSession(m)) };
    if (account.collateral < 0.01) return { label: "Deposit to trade", go: open };
    return null;
  })();

  // ---------- chart levels ----------

  const mm = live.market?.maintenanceMarginBps ?? 500;
  const liq = account ? liquidationPrice(account.collateral, account.position, account.entryPrice, mm) : null;
  const levels = useMemo(() => {
    const out: Level[] = [];
    if (account?.position) {
      out.push({ price: account.entryPrice, title: "Entry", color: "#c9ced8" });
      if (liq) out.push({ price: liq, title: "Liquidation", color: "#ff5d6c" });
      if (account.takeProfit) out.push({ price: account.takeProfit, title: "TP", color: "#3ed69a" });
      if (account.stopLoss) out.push({ price: account.stopLoss, title: "SL", color: "#ff9a62" });
    }
    for (const o of live.book.bids) if (o.owner === mine) out.push({ price: o.price, title: "Buy", color: "#3ed69a" });
    for (const o of live.book.asks) if (o.owner === mine) out.push({ price: o.price, title: "Sell", color: "#ff5d6c" });
    return out;
  }, [account, liq, live.book, mine]);

  const feed = <ActivityFeed m={m} list={activity} mine={mine} />;
  const change = stats?.open ? live.mark - stats.open : 0;
  const inside = MARKETS.reduce((sum, x) => sum + (me.accounts[x.symbol]?.account?.collateral ?? 0), 0);

  return (
    <div className="trade">
      <TopBar page="trade">
        {wallet ? (
          <button className="wallet" onClick={() => setDialog(true)}>
            {wallet.icon ? <img src={wallet.icon} alt="" width={20} height={20} /> : <i className="bar-icon" />}
            <span>{short(wallet.address)}</span>
            <b>{usd(inside, 0)}</b>
          </button>
        ) : (
          <button className="btn btn-sm connect" onClick={() => setDialog(true)}>
            Connect wallet
          </button>
        )}
      </TopBar>

      <section className="strip">
        <div className="picker">
          {MARKETS.map((x) => (
            <button key={x.symbol} className={x.symbol === m.symbol ? "on" : ""} onClick={() => choose(x)}>
              <i className={`bar-icon ${x.symbol === "XAG" ? "silver" : ""}`} />
              <span>
                <b>{x.name}</b>
                <small>{all[x.symbol].mark ? <Tick value={all[x.symbol].mark} digits={x.digits} /> : x.title}</small>
              </span>
            </button>
          ))}
        </div>
        <div className={`price ${change < 0 ? "neg" : "pos"}`}>
          <b><Tick value={live.mark} digits={m.digits} /></b>
          {stats && live.mark > 0 && (
            <span>
              {signedUsd(change, m.digits)} ({((change / stats.open) * 100).toFixed(2)}%)
            </span>
          )}
        </div>
        <dl className="facts">
          <Fact name="Pyth oracle" value={live.oracle ? live.oracle.toFixed(m.digits) : "–"} />
          <Fact name="Book middle" value={live.mid ? live.mid.toFixed(m.digits) : "–"} />
          <Fact name="Last trade" value={live.market?.lastTradePrice ? live.market.lastTradePrice.toFixed(m.digits) : "–"} />
          <Fact name="24h high" value={stats ? stats.high.toFixed(m.digits) : "–"} />
          <Fact name="24h low" value={stats ? stats.low.toFixed(m.digits) : "–"} />
          <Fact name="24h volume" value={stats ? compact(stats.volume) : "–"} />
          <Fact name="Open interest" value={stats ? compact(notional(stats.openInterest, live.mark)) : "–"} />
        </dl>
      </section>

      {live.online === false && <p className="notice">Can't reach the {m.title.toLowerCase()} market on MagicBlock right now. Trying again every few seconds.</p>}

      <nav className="phone-tabs">
        <button className={phone === "chart" ? "on" : ""} onClick={() => setPhone("chart")}>
          Chart
        </button>
        <button className={phone === "book" ? "on" : ""} onClick={() => setPhone("book")}>
          Order book
        </button>
      </nav>

      <main className={`desk show-${phone}`}>
        <section className="pane chart-pane">
          <nav className="tabs">
            {(["chart", "depth", "prices"] as const).map((v) => (
              <button key={v} className={view === v ? "on" : ""} onClick={() => setView(v)}>
                {{ chart: "Chart", depth: "Depth", prices: "Three prices" }[v]}
              </button>
            ))}
            {view === "chart" && (
              <>
                <div className="set">
                  {(Object.keys(INTERVALS) as Interval[]).map((i) => (
                    <button key={i} className={interval === i ? "on" : ""} onClick={() => setStep(i)}>
                      {i}
                    </button>
                  ))}
                </div>
                <div className="set styles">
                  {(["Candles", "Line", "Area"] as const).map((s) => (
                    <button key={s} className={style === s ? "on" : ""} onClick={() => setStyle(s)}>
                      {s}
                    </button>
                  ))}
                </div>
              </>
            )}
            {view === "prices" && (
              <div className="legend">
                <span><i className="key key-mark" />Mark, the middle one</span>
                <span><i className="key key-oracle" />Oracle</span>
                <span><i className="key key-mid" />Book</span>
                <span><i className="key key-last" />Last trade</span>
              </div>
            )}
          </nav>
          {view === "chart" ? (
            <Chart m={m} interval={interval} style={style} mark={live.mark} levels={levels} />
          ) : view === "depth" ? (
            <Depth book={live.book} digits={m.digits} />
          ) : (
            <ThreePrices history={live.history} digits={m.digits} entry={account?.position ? account.entryPrice : null} liquidation={liq} />
          )}
        </section>

        <Book book={live.book} mark={live.mark} mine={mine} digits={m.digits} fills={fills} feed={feed} onPick={(price) => setPicked({ price, n: Date.now() })} />

        <aside className="side">
          <Ticket m={m} place={place} market={live.market} book={live.book} mark={live.mark} oracle={live.oracle} busy={busy} picked={picked} next={next} onOrder={order} />
          {account && place.where === "magicblock" && <Account a={account} m={m} mark={live.mark} mm={mm} onMoney={() => setDialog(true)} />}
        </aside>

        <Bottom m={m} me={me} connected={!!wallet} live={all} accountOf={(x) => client!.account(x).toBase58()} busy={busy} onMarket={choose} onCancel={cancel} onClose={close} onTriggers={triggers} />
        <section className="pane feed">
          <nav className="tabs">
            <b>Live on MagicBlock</b>
            <span className="live-dot" />
          </nav>
          <div className="tab-body">{feed}</div>
        </section>
      </main>

      <footer className="status">
        <span>
          <i className={live.online ? "live-dot" : "live-dot off"} />
          {live.online ? "MagicBlock connected" : live.online === null ? "Connecting…" : "MagicBlock offline"}
        </span>
        <span>Oracle {live.online ? `${live.oracleAge}s old` : "–"}</span>
        {speed !== null && <span>Your last order took {speed} ms</span>}
        <span className="status-end">Test money only. Most orders here come from our bots.</span>
      </footer>

      {dialog && <WalletDialog m={m} me={me} place={place} busy={busy} failed={failed} funds={funds} onClose={() => (setDialog(false), setFailed(""))} />}
      {toast && (
        <div className={`toast ${toast.status}`} role="status">
          <b>{toast.text}</b>
          <span>{toast.status === "pending" ? "Sending…" : (toast.detail ?? "Done")}</span>
          {toast.href && (
            <a href={toast.href} target="_blank" rel="noreferrer">
              View transaction
            </a>
          )}
        </div>
      )}
    </div>
  );
}

function Fact({ name, value }: { name: string; value: string }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function Account({ a, m, mark, mm, onMoney }: { a: Trader; m: MarketInfo; mark: number; mm: number; onMoney: () => void }) {
  const gain = pnl(a.position, a.entryPrice, mark);
  const equity = a.collateral + gain;
  const value = notional(a.position, mark);
  const used = equity > 0 ? Math.min(1, (value * mm) / 10_000 / equity) : 1;
  return (
    <section className="pane account">
      <nav className="tabs">
        <b>{m.title} account</b>
        <button className="mini" onClick={onMoney}>
          Deposit / withdraw
        </button>
      </nav>
      <dl className="lines">
        <Line name="Equity" value={usd(equity)} />
        <Line name="Unrealized P&L" value={signedUsd(gain)} tone={gain > 0 ? "pos" : gain < 0 ? "neg" : ""} />
        <Line name="Leverage" value={`${equity > 0 ? (value / equity).toFixed(2) : "0.00"}×`} />
      </dl>
      <div className="meter" title="At 100% the position can be liquidated">
        <span>Liquidation risk</span>
        <i>
          <em style={{ transform: `scaleX(${used})`, background: used < 0.5 ? "var(--pos)" : used < 0.8 ? "var(--warn)" : "var(--neg)" }} />
        </i>
        <span>{Math.round(used * 100)}%</span>
      </div>
    </section>
  );
}
