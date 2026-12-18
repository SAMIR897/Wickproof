// The devnet bots and the small API behind the app, on Cloudflare. One Durable Object does it all:
//   GET /candles?market=XAU&interval=5m   price history
//   GET /market?market=XAU                24h stats and open interest
//   GET /trades?market=XAU&account=...    recent trades (all, or one trader account's)
//   GET /faucet?owner=...&what=sol|usdc   test money
//
// While someone has the app open the bots trade all the time. When nobody is watching they wake up
// once a minute for ten seconds: enough to keep the quotes fresh and to run liquidations.
import { DurableObject } from "cloudflare:workers";
import { EventParser } from "@coral-xyz/anchor";
import { Keypair, PublicKey, Transaction, ComputeBudgetProgram, SystemProgram, type TransactionInstruction } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, createTransferInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { ER_RPC, MARKETS, PROGRAM_ID, USDC_MINT } from "../../app/src/chain/config";
import { WickproofClient, bookPda, decodePrice, marketPda, priceFeed, type Book, type Trader } from "../../app/src/chain/wickproof";
import { decodeFill, type Fill } from "../../app/src/lib/events";
import { markPrice } from "../../app/src/lib/math";
import { History, INTERVALS, MINUTES, nowSecs, type Candle } from "../../scripts/history";
import { gaussian, pick, planQuotes, planTrade, planUnwind, triggered, unhealthy } from "../../scripts/strategy";

type Env = { BOTS: DurableObjectNamespace<Bots>; BASE_RPC: string; MAKER: string; TAKER: string; TAKER2: string; TAKER3: string; LIQUIDATOR: string; FAUCET: string };

const BURST = 10_000; // how long one alarm keeps trading
const TICK = 650;
const AWAKE = 90_000; // keep trading this long after the last visitor
const ASLEEP = 50_000; // pause between bursts when nobody is watching
const CALLS = 46; // Cloudflare's free plan allows 50 outgoing calls per alarm
const SOL_PER_DAY = 20; // faucet: how many people can get SOL in a day
const USDC_PER_DAY = 500;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const quiet = (e: any) => String(e?.message ?? e).slice(0, 140);
const client = (secret: string) => new WickproofClient(Keypair.fromSecretKey(Uint8Array.from(JSON.parse(secret))));
const keypair = (secret: string) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(secret)));

/** Several JSON-RPC calls in one request. A failed call gives undefined. */
async function rpc(url: string, calls: [method: string, params: unknown[]][]): Promise<any[]> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(calls.map(([method, params], id) => ({ jsonrpc: "2.0", id, method, params }))),
    signal: AbortSignal.timeout(6_000),
  });
  if (!res.ok) throw new Error(`rpc ${res.status}`);
  const out: any[] = [];
  for (const r of (await res.json()) as any[]) out[r.id] = r.result;
  return out;
}

type Bot = { wallet: WickproofClient; keys: Keypair };

export class Bots extends DurableObject<Env> {
  private history = new Map<string, History>();
  private fair = new Map<string, { reference: number; drift: number }>();
  private seen = 0; // the last visitor
  private maker: Bot;
  private takers: Bot[];
  private keeper: Bot;
  private names = new Set<string>(); // the bots' trader accounts
  private running = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const bot = (secret: string): Bot => ({ wallet: client(secret), keys: keypair(secret) });
    this.maker = bot(env.MAKER);
    this.takers = [env.TAKER, env.TAKER2, env.TAKER3].map(bot);
    this.keeper = bot(env.LIQUIDATOR);
    const { sql } = ctx.storage;
    // one row per market and hour, holding that hour's one-minute candles: Cloudflare counts rows read,
    // and every start of this object reads the whole history
    sql.exec("CREATE TABLE IF NOT EXISTS hours (market TEXT, hour INTEGER, candles TEXT, PRIMARY KEY (market, hour)) WITHOUT ROWID");
    ctx.storage.transactionSync(() => moveOldCandles(sql));
    sql.exec("CREATE TABLE IF NOT EXISTS recent (market TEXT PRIMARY KEY, live_since INTEGER, fills TEXT) WITHOUT ROWID");
    // trades of real people are kept apart, so the bots' trades don't push them out
    sql.exec("CREATE TABLE IF NOT EXISTS people (id TEXT PRIMARY KEY, market TEXT, time INTEGER, fill TEXT) WITHOUT ROWID");
    sql.exec("CREATE TABLE IF NOT EXISTS given (id TEXT PRIMARY KEY, at INTEGER) WITHOUT ROWID");
    for (const m of MARKETS) {
      for (const b of [this.maker, this.keeper, ...this.takers]) this.names.add(b.wallet.account(m).toBase58());
      const candles = sql
        .exec<{ candles: string }>("SELECT candles FROM hours WHERE market = ? ORDER BY hour", m.symbol)
        .toArray()
        .flatMap((r) => JSON.parse(r.candles) as Candle[])
        .slice(-MINUTES);
      const recent = sql.exec<{ live_since: number; fills: string }>("SELECT live_since, fills FROM recent WHERE market = ?", m.symbol).toArray()[0];
      this.history.set(m.symbol, new History(m, { liveSince: recent?.live_since ?? nowSecs(), candles, fills: recent ? JSON.parse(recent.fills) : [] }, true, 3000));
    }
  }

  // ---------- the bots ----------

  /** Called by the cron and by every visitor: makes sure the alarm is set. */
  async wake(visitor: boolean) {
    if (visitor) this.seen = Date.now();
    if (this.running) return;
    const next = await this.ctx.storage.getAlarm();
    if (next === null || (visitor && next > Date.now() + 500)) await this.ctx.storage.setAlarm(Date.now());
  }

  async alarm() {
    this.running = true;
    try {
      await this.burst();
    } catch (e) {
      console.log("burst:", quiet(e));
    }
    this.running = false;
    this.save();
    await this.ctx.storage.setAlarm(Date.now() + (Date.now() - this.seen < AWAKE ? 50 : ASLEEP));
  }

  private async burst() {
    const end = Date.now() + BURST;
    let calls = 1; // the websocket
    const socket = new WebSocket(ER_RPC.replace("https", "wss"));
    socket.addEventListener("open", () =>
      socket.send(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "logsSubscribe", params: [{ mentions: [PROGRAM_ID.toBase58()] }, { commitment: "confirmed" }] })),
    );
    socket.addEventListener("message", (e) => this.onLogs(String(e.data)));
    try {
      for (let i = 0; Date.now() < end && calls < CALLS; i++) {
        const started = Date.now();
        try {
          if (i % 4 === 0) {
            calls++;
            await this.followReference();
          }
          calls += 2;
          await this.tick();
        } catch (e) {
          console.log("tick:", quiet(e));
        }
        await sleep(Math.max(0, TICK - (Date.now() - started)));
      }
    } finally {
      socket.close();
    }
  }

  private async followReference() {
    const res = await fetch("https://api.hyperliquid.xyz/info", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type: "allMids", dex: "xyz" }),
      signal: AbortSignal.timeout(4_000),
    });
    const mids = (await res.json()) as Record<string, string>;
    for (const m of MARKETS) {
      const reference = Number(mids[m.reference]);
      if (reference > 0) this.fair.set(m.symbol, { reference, drift: this.fair.get(m.symbol)?.drift ?? 0 });
    }
  }

  /** One round: read both markets in one request, decide, send everything in a second one. */
  private async tick() {
    const c = this.keeper.wallet;
    const keys = MARKETS.flatMap((m) => [marketPda(m), bookPda(marketPda(m)), priceFeed(m)].map((k) => k.toBase58()));
    const [hash, infos, ...lists] = await rpc(ER_RPC, [
      ["getLatestBlockhash", [{ commitment: "confirmed" }]],
      ["getMultipleAccounts", [keys, { encoding: "base64", commitment: "confirmed" }]],
      ...MARKETS.map((m): [string, unknown[]] => ["getProgramAccounts", [PROGRAM_ID.toBase58(), { encoding: "base64", commitment: "confirmed", filters: c.traderFilters(m) }]]),
    ]);
    if (!hash || !infos) return;
    const bytes = (a: any) => Buffer.from(a.data[0], "base64");
    const txs: string[] = [];
    const send = (bot: Bot, ixs: TransactionInstruction[]) => {
      for (let i = 0; i < ixs.length; i += 10) txs.push(sign(bot.keys, ixs.slice(i, i + 10), hash.value.blockhash));
    };

    for (const [i, m] of MARKETS.entries()) {
      const [rawMarket, rawBook, rawPrice] = infos.value.slice(i * 3, i * 3 + 3);
      if (!rawMarket || !rawBook || !rawPrice || !lists[i]) continue;
      const market = c.decodeMarket(bytes(rawMarket));
      const book = c.decodeBook(bytes(rawBook));
      const oracle = decodePrice(m, bytes(rawPrice));
      const traders: Trader[] = lists[i].map((t: any) => c.decodeTrader(new PublicKey(t.pubkey), bytes(t.account)));
      const of = (b: Bot) => traders.find((t) => t.owner.equals(b.wallet.me));
      const mark = markPrice(oracle.price, book.bids[0]?.price, book.asks[0]?.price, market.lastTradePrice);

      const history = this.history.get(m.symbol)!;
      history.snapshot = { mark, openInterest: traders.reduce((sum, t) => sum + Math.max(0, t.position), 0) };
      history.record(history.snapshot);

      // keeper first: liquidations, take profits, stop losses
      for (const t of traders) {
        if (t.owner.equals(c.me)) continue;
        if (unhealthy(t, mark, market.maintenanceMarginBps)) send(this.keeper, [await c.liquidateIx(m, t.address)]);
        else if (triggered(t, mark)) send(this.keeper, [await c.executeTriggerIx(m, t, book)]);
      }
      const unwind = planUnwind(m, of(this.keeper)?.position ?? 0, book);
      if (unwind) send(this.keeper, [await c.placeOrderIx(m, unwind.side, unwind.price, unwind.lots, "close", book)]);

      // the market maker follows the metal on Hyperliquid, with a small drift of its own (about 0.02%)
      let quoted: Book = book;
      const fair = this.fair.get(m.symbol);
      const maker = of(this.maker);
      if (fair && maker) {
        fair.drift = fair.drift * 0.95 + gaussian() * 0.00006;
        const w = this.maker.wallet;
        const plan = planQuotes(m, book, oracle.price, fair.reference * (1 + fair.drift), maker.position, w.account(m).toBase58());
        quoted = plan.after;
        const cancel = await Promise.all(plan.cancel.map((id) => w.cancelOrderIx(m, id)));
        const place = await Promise.all(plan.place.map((q) => w.placeOrderIx(m, q.side, q.price, q.lots, "limit", plan.after)));
        send(this.maker, [...cancel, ...place]); // cancels first, so it never meets its own old quotes
      }

      // a random trader, about twice in three rounds
      const taker = pick(this.takers);
      const trade = Math.random() < 0.65 ? planTrade(m, of(taker)?.position ?? 0, quoted) : null;
      if (trade && of(taker)) send(taker, [await taker.wallet.placeOrderIx(m, trade.side, trade.price, trade.lots, "market", quoted)]);
    }
    if (txs.length) await rpc(ER_RPC, txs.map((tx) => ["sendTransaction", [tx, { encoding: "base64", skipPreflight: true }]]));
  }

  private parser = new EventParser(PROGRAM_ID, new WickproofClient(Keypair.generate()).erProgram.coder);

  private onLogs(text: string) {
    const l = JSON.parse(text).params?.result?.value;
    if (!l || l.err) return;
    let n = 0;
    for (const event of this.parser.parseLogs(l.logs)) {
      const fill = decodeFill(event, `${l.signature}-${n++}`);
      const m = fill && MARKETS.find((x) => marketPda(x).toBase58() === fill.market);
      if (!fill || !m) continue;
      this.history.get(m.symbol)!.addFill(fill);
      if (!this.names.has(fill.taker) || !this.names.has(fill.maker))
        this.ctx.storage.sql.exec("INSERT OR IGNORE INTO people VALUES (?, ?, ?, ?)", fill.id, m.symbol, fill.time, JSON.stringify(fill));
    }
  }

  private save() {
    const { sql } = this.ctx.storage;
    for (const m of MARKETS) {
      const { candles, fills, liveSince } = this.history.get(m.symbol)!.saved;
      // the hours the last two candles fall in: usually one row, two just after the hour turns
      for (const hour of new Set(candles.slice(-2).map((c) => hourOf(c[0])))) {
        const inHour = candles.filter((c) => hourOf(c[0]) === hour); // candles are in time order, so this is at most 60
        sql.exec("INSERT OR REPLACE INTO hours VALUES (?, ?, ?)", m.symbol, hour, JSON.stringify(inHour));
      }
      const oldest = candles[0];
      if (oldest && Math.random() < 0.01) sql.exec("DELETE FROM hours WHERE market = ? AND hour < ?", m.symbol, hourOf(oldest[0]));
      sql.exec("INSERT OR REPLACE INTO recent VALUES (?, ?, ?)", m.symbol, liveSince, JSON.stringify(fills));
    }
  }

  // ---------- the API ----------

  candles(symbol: string, interval: string) {
    return this.history.get(symbol)!.candles(interval);
  }
  stats(symbol: string) {
    return this.history.get(symbol)!.stats();
  }
  trades(symbol: string, account: string): Fill[] {
    const { fills } = this.history.get(symbol)!.saved;
    if (!account) return fills.slice(0, 100);
    if (this.names.has(account)) return fills.filter((f) => f.taker === account || f.maker === account).slice(0, 100);
    return this.ctx.storage.sql
      .exec<{ fill: string }>("SELECT fill FROM people WHERE market = ? AND (fill ->> 'taker' = ? OR fill ->> 'maker' = ?) ORDER BY time DESC LIMIT 100", symbol, account, account)
      .toArray()
      .map((r) => JSON.parse(r.fill));
  }

  /** Sends from the faucet's own wallet, which only holds a little SOL and test USDC. */
  async faucet(owner: string, what: "sol" | "usdc") {
    const { sql } = this.ctx.storage;
    const to = new PublicKey(owner);
    const id = `${what}:${to.toBase58()}`;
    const [last] = sql.exec<{ at: number }>("SELECT at FROM given WHERE id = ?", id).toArray();
    const wait = (what === "sol" ? 6 * 3600 : 600) - (nowSecs() - (last?.at ?? 0));
    if (wait > 0) throw new Error(`Already sent. Try again in ${Math.ceil(wait / 60)} min.`);
    const today = sql.exec<{ n: number }>("SELECT count(*) AS n FROM given WHERE id LIKE ? AND at > ?", `${what}:%`, nowSecs() - 86_400).one().n;
    if (today >= (what === "sol" ? SOL_PER_DAY : USDC_PER_DAY)) throw new Error(what === "sol" ? "Our SOL faucet is empty today. Use faucet.solana.com." : "Our USDC faucet is empty today. Try again tomorrow.");

    sql.exec("INSERT OR REPLACE INTO given VALUES (?, ?)", id, nowSecs()); // before sending, so two requests can't both pass
    try {
      const from = keypair(this.env.FAUCET);
      const ixs =
        what === "sol"
          ? [SystemProgram.transfer({ fromPubkey: from.publicKey, toPubkey: to, lamports: 50_000_000 })]
          : [
              createAssociatedTokenAccountIdempotentInstruction(from.publicKey, getAssociatedTokenAddressSync(USDC_MINT, to), to, USDC_MINT),
              createTransferInstruction(getAssociatedTokenAddressSync(USDC_MINT, from.publicKey), getAssociatedTokenAddressSync(USDC_MINT, to), from.publicKey, 10_000_000_000n),
            ];
      const [hash] = await rpc(this.env.BASE_RPC, [["getLatestBlockhash", [{ commitment: "confirmed" }]]]);
      const tx = sign(from, ixs, hash.value.blockhash);
      const [signature] = await rpc(this.env.BASE_RPC, [["sendTransaction", [tx, { encoding: "base64", preflightCommitment: "confirmed" }]]]);
      if (!signature) throw new Error("Solana refused the transfer. Try again.");
      for (let i = 0; i < 20; i++) {
        await sleep(1000);
        const [status] = await rpc(this.env.BASE_RPC, [["getSignatureStatuses", [[signature]]]]);
        const s = status?.value[0];
        if (s?.err) throw new Error("The transfer failed. Try again.");
        if (s && s.confirmationStatus !== "processed") return { ok: true, signature };
      }
      throw new Error("Solana did not answer in time. Check your balance.");
    } catch (e) {
      if (!/in time/.test(quiet(e))) sql.exec("DELETE FROM given WHERE id = ?", id);
      throw e;
    }
  }
}

const hourOf = (time: number) => Math.floor(time / 3600) * 3600;

/** Once: the first version kept one row per candle. Moves them into `hours` and drops the old table. */
function moveOldCandles(sql: SqlStorage) {
  const old = sql.exec("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'candles'").toArray();
  if (!old.length) return;
  const byHour = new Map<string, Candle[]>();
  for (const r of sql.exec<{ market: string; candle: string }>("SELECT market, candle FROM candles ORDER BY market, time")) {
    const c = JSON.parse(r.candle) as Candle;
    const key = `${r.market}|${hourOf(c[0])}`;
    byHour.set(key, [...(byHour.get(key) ?? []), c]);
  }
  for (const [key, list] of byHour) {
    const [market, hour] = key.split("|");
    sql.exec("INSERT OR REPLACE INTO hours VALUES (?, ?, ?)", market, Number(hour), JSON.stringify(list));
  }
  sql.exec("DROP TABLE candles");
}

function sign(keys: Keypair, ixs: TransactionInstruction[], blockhash: string) {
  const tx = new Transaction();
  // a random compute limit makes every transaction unique (see WickproofClient.send)
  tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: 350_000 + 50_000 * ixs.length + Math.floor(Math.random() * 10_000) }), ...ixs);
  tx.feePayer = keys.publicKey;
  tx.recentBlockhash = blockhash;
  tx.sign(keys);
  return tx.serialize().toString("base64");
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const q = (name: string) => url.searchParams.get(name) ?? "";
    const m = MARKETS.find((x) => x.symbol === q("market"));
    // Vercel keeps an answer for a few seconds, so many visitors cost one request
    const reply = (body: unknown, seconds = 0, status = 200) =>
      Response.json(body, { status, headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": seconds ? `public, max-age=0, s-maxage=${seconds}` : "no-store" } });
    const bots = env.BOTS.get(env.BOTS.idFromName("bots"), { locationHint: "apac" });
    const path = url.pathname.replace(/^\/api/, "");
    try {
      if (path === "/candles" && m && INTERVALS[q("interval")]) return reply(await bots.candles(m.symbol, q("interval")), 15);
      if (path === "/market" && m) {
        ctx.waitUntil(bots.wake(true));
        return reply(await bots.stats(m.symbol), 4);
      }
      if (path === "/trades" && m) return reply(await bots.trades(m.symbol, q("account")), 3);
      if (path === "/faucet") return reply(await bots.faucet(q("owner"), q("what") === "sol" ? "sol" : "usdc"));
      return reply({ error: "not found" }, 0, 404);
    } catch (e) {
      return reply({ error: quiet(e) }, 0, 400);
    }
  },
  /** If the alarm ever gets lost, this starts it again. */
  async scheduled(_event, env) {
    await env.BOTS.get(env.BOTS.idFromName("bots"), { locationHint: "apac" }).wake(false);
  },
} satisfies ExportedHandler<Env>;
