// Keeps the markets alive on this computer. Run after setup:  npm run bots
// Devnet has its own copy of these bots on Cloudflare (worker/), so do not run both there.
//
//   maker       13 bids and 13 asks on each book, around the 24/7 price of the same metal
//   takers      three wallets that send small market orders at random
//   keeper      liquidates unhealthy accounts (IX-07) and runs take profits and stop losses
//   price feed  localnet only: stands in for Pyth
//   server      candles, 24h stats, faucet (server.ts)
//
// On devnet the oracle is the real Pyth price. Pyth's gold and silver stop on weekends, so the
// maker follows the gold and silver perps on Hyperliquid, which trade all week.
import { BN } from "@coral-xyz/anchor";
import { CLUSTER, MARKETS, type MarketInfo } from "../app/src/chain/config";
import { WickproofClient, testPricePda } from "../app/src/chain/wickproof";
import { markPrice } from "../app/src/lib/math";
import { key, log, quiet, sleep } from "./common";
import { gaussian, pick, planQuotes, planTrade, planUnwind, random, triggered, unhealthy } from "./strategy";
import { startServer, type Snapshot } from "./server";

const local = CLUSTER === "localnet";
const admin = new WickproofClient(key("admin"));
const maker = new WickproofClient(key("maker"));
const takers = ["taker", "taker2", "taker3"].map((n) => new WickproofClient(key(n)));
const keeper = new WickproofClient(key("liquidator"));

/** The price the maker believes in, per market. The glitch and crash switches are localnet only. */
type Feed = { fair: number; drift: number; glitchUntil: number; crashUntil: number };
const feeds = new Map<string, Feed>(MARKETS.map((m) => [m.symbol, { fair: 0, drift: 0, glitchUntil: 0, crashUntil: 0 }]));
const references = new Map<string, number>(); // devnet: the price on Hyperliquid
const snapshots = new Map<string, Snapshot>();
const control = { paused: false };

// ---------- prices ----------

async function followReference() {
  const res = await fetch("https://api.hyperliquid.xyz/info", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "allMids", dex: "xyz" }),
  });
  const mids = (await res.json()) as Record<string, string>;
  for (const m of MARKETS) {
    const price = Number(mids[m.reference]);
    if (price > 0) references.set(m.symbol, price);
  }
}

/** Our market finds its own price: a small random drift (about 0.02%) around the reference. */
async function drift() {
  for (const m of MARKETS) {
    const reference = references.get(m.symbol);
    const f = feeds.get(m.symbol)!;
    if (!reference) continue;
    f.drift = f.drift * 0.95 + gaussian() * 0.00006;
    f.fair = reference * (1 + f.drift);
  }
}

async function pushTestPrices() {
  for (const m of MARKETS) {
    const f = feeds.get(m.symbol)!;
    f.fair ||= (await admin.oraclePrice(m))?.price ?? m.startPrice;
    f.fair *= Math.exp(gaussian() * 0.0004);
    f.fair += (m.startPrice - f.fair) * 0.002;
    if (Date.now() < f.crashUntil) f.fair *= 0.994; // a real fall: -0.6% a second
    const shown = Date.now() < f.glitchUntil ? f.fair * 0.94 : f.fair; // a glitch: one bad oracle
    const ix = await admin.erProgram.methods
      .pushTestPrice(new BN(Math.round(shown * 1e8)), -8)
      .accountsPartial({ authority: admin.me, priceAccount: testPricePda(m) })
      .instruction();
    await admin.sendEr([ix]);
  }
}

// ---------- market maker ----------

async function makeMarket(m: MarketInfo) {
  const { fair } = feeds.get(m.symbol)!;
  const [book, oracle, me] = await Promise.all([maker.book(m), maker.oraclePrice(m), maker.trader(m)]);
  if (!fair || !oracle || !me.account) return;
  const plan = planQuotes(m, book, oracle.price, fair, me.account.position, maker.account(m).toBase58());
  const cancel = await Promise.all(plan.cancel.map((id) => maker.cancelOrderIx(m, id)));
  const place = await Promise.all(plan.place.map((q) => maker.placeOrderIx(m, q.side, q.price, q.lots, "limit", plan.after)));
  // Cancels first, so the maker never meets its own old quotes. Small batches fit in a transaction.
  const all = [...cancel, ...place];
  // The rollup runs them in the order they arrive, so there is no need to wait in between.
  const sent: Promise<unknown>[] = [];
  for (let i = 0; i < all.length; i += 10) {
    sent.push(maker.sendEr(all.slice(i, i + 10)));
    await sleep(15);
  }
  const failed = (await Promise.allSettled(sent)).find((r) => r.status === "rejected");
  // a quote filled a moment ago can't be cancelled any more, and a batch can overtake the cancels
  // before it: the next round fixes both
  if (failed && !/NotOrderOwner|SelfTrade/.test(quiet(failed.reason))) throw failed.reason;
}

// ---------- random traders ----------

async function randomTrade(m: MarketInfo) {
  const taker = pick(takers);
  const [{ account }, book] = await Promise.all([taker.trader(m), taker.book(m)]);
  const t = account && planTrade(m, account.position, book);
  if (t) await taker.sendEr([await taker.placeOrderIx(m, t.side, t.price, t.lots, "market", book)]);
}

// ---------- keeper: liquidations, take profits, stop losses ----------

/** Reads the whole market once a second: the server records it, and the keeper acts on it. */
async function watch(m: MarketInfo) {
  const [market, book, oracle, traders] = await Promise.all([keeper.market(m), keeper.book(m), keeper.oraclePrice(m), keeper.allTraders(m)]);
  if (!market || !oracle) return;
  const mark = markPrice(oracle.price, book.bids[0]?.price, book.asks[0]?.price, market.lastTradePrice);
  snapshots.set(m.symbol, { mark, openInterest: traders.reduce((sum, t) => sum + Math.max(0, t.position), 0) });

  for (const t of traders) {
    const who = t.owner.toBase58().slice(0, 6);
    if (t.owner.equals(keeper.me)) continue;
    try {
      if (unhealthy(t, mark, market.maintenanceMarginBps)) {
        await keeper.liquidate(m, t.address);
        log(`liquidated ${who}… on ${m.name} at ${mark.toFixed(m.digits)}`);
      } else if (triggered(t, mark)) {
        await keeper.executeTrigger(m, t);
        log(`take profit / stop loss for ${who}… on ${m.name} at ${mark.toFixed(m.digits)}`);
      }
    } catch (e) {
      log(`keeper, ${who}… on ${m.name}:`, quiet(e));
    }
  }
  const mine = traders.find((t) => t.owner.equals(keeper.me));
  const unwind = planUnwind(m, mine?.position ?? 0, book);
  if (unwind) await keeper.placeOrder(m, unwind.side, unwind.price, unwind.lots, "close");
}

// ---------- loops ----------

function every(ms: () => number, name: string, fn: () => Promise<void>) {
  const run = async () => {
    try {
      if (!control.paused) await fn();
    } catch (e) {
      log(`${name}:`, quiet(e));
    }
    setTimeout(run, ms());
  };
  run();
}

async function main() {
  if (local) every(() => 1000, "test price", pushTestPrices);
  else {
    every(() => 1000, "reference price", followReference);
    every(() => 1000, "drift", drift);
  }
  await sleep(1500);
  startServer({ admin: admin.signer.publicKey, reader: keeper, snapshots, feeds, control });
  for (const m of MARKETS) {
    every(() => 200, `maker ${m.symbol}`, () => makeMarket(m));
    for (let i = 0; i < 2; i++) every(() => random(250, 900), `taker ${m.symbol}`, () => randomTrade(m));
    every(() => 1000, `keeper ${m.symbol}`, () => watch(m));
  }
  log(`bots running on ${CLUSTER}`);
}

main();
