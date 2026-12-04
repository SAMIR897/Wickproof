// The small server behind the app, on http://127.0.0.1:8787 (started by bots.ts):
//   GET /candles?market=XAU&interval=5m   price history
//   GET /market?market=XAU                24h stats and open interest
//   GET /trades?market=XAU&account=...    recent trades (all, or one trader account's)
//   GET /faucet?owner=...&what=sol|usdc   test money
// On devnet the same API runs on Cloudflare (worker/).
// Trading itself never depends on it: orders go straight from the browser to MagicBlock.
import http from "node:http";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { EventParser } from "@coral-xyz/anchor";
import { CLUSTER, MARKETS, PROGRAM_ID, type MarketInfo } from "../app/src/chain/config";
import { marketPda, type WickproofClient } from "../app/src/chain/wickproof";
import { decodeFill } from "../app/src/lib/events";
import { History, INTERVALS, type Snapshot } from "./history";
export type { Snapshot };
import { base, giveSol, key, log, mintUsdc, quiet, readMint, root } from "./common";

type Deps = {
  admin: PublicKey;
  reader: WickproofClient;
  snapshots: Map<string, Snapshot>;
  feeds: Map<string, { glitchUntil: number; crashUntil: number }>;
  control: { paused: boolean };
};

export function startServer({ reader, snapshots, feeds, control }: Deps) {
  const admin = key("admin");
  const usdcMint = readMint();

  // ----- our own history, saved to disk every 30 seconds -----
  mkdirSync(`${root}.data`, { recursive: true });
  const file = (m: MarketInfo) => `${root}.data/${CLUSTER}-${m.symbol}.json`;
  const history = new Map<string, History>(
    MARKETS.map((m) => {
      // every local run is a new chain, so it starts with a new history
      const old = CLUSTER === "devnet" && existsSync(file(m)) ? JSON.parse(readFileSync(file(m), "utf8")) : undefined;
      return [m.symbol, new History(m, old, CLUSTER === "devnet")];
    }),
  );
  setInterval(() => MARKETS.forEach((m) => writeFileSync(file(m), JSON.stringify(history.get(m.symbol)!.saved))), 30_000);
  setInterval(
    () =>
      snapshots.forEach((s, symbol) => {
        const h = history.get(symbol)!;
        h.snapshot = s;
        h.record(s);
      }),
    1000,
  );

  const parser = new EventParser(PROGRAM_ID, reader.erProgram.coder);
  reader.er.onLogs(PROGRAM_ID, (l) => {
    if (l.err) return;
    let n = 0;
    for (const event of parser.parseLogs(l.logs)) {
      const fill = decodeFill(event, `${l.signature}-${n++}`);
      const m = fill && MARKETS.find((x) => marketPda(x).toBase58() === fill.market);
      if (!fill || !m) continue;
      history.get(m.symbol)!.addFill(fill);
    }
  });

  // ----- faucet -----
  const given = new Map<string, number>(); // "sol:address" -> when
  async function faucet(owner: PublicKey, what: string) {
    const id = `${what}:${owner.toBase58()}`;
    const wait = (what === "sol" ? 6 * 3600 : 600) * 1000 - (Date.now() - (given.get(id) ?? 0));
    if (wait > 0) throw new Error(`Already sent. Try again in ${Math.ceil(wait / 60_000)} min.`);
    if (what === "sol") {
      if (CLUSTER === "devnet" && (await base.getBalance(admin.publicKey)) < 0.2 * LAMPORTS_PER_SOL) throw new Error("Our SOL faucet is empty. Use faucet.solana.com.");
      await giveSol(admin, owner, 0.05);
    } else await mintUsdc(admin, usdcMint, owner, 10_000);
    given.set(id, Date.now());
    log(`faucet: ${what} to ${owner.toBase58().slice(0, 6)}…`);
    return { ok: true };
  }

  http
    .createServer(async (req, res) => {
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Content-Type", "application/json");
      const url = new URL(req.url ?? "/", "http://x");
      const q = (name: string) => url.searchParams.get(name) ?? "";
      const m = MARKETS.find((x) => x.symbol === q("market"));
      const reply = (code: number, body: unknown) => res.writeHead(code).end(JSON.stringify(body));
      try {
        if (url.pathname === "/candles" && m && INTERVALS[q("interval")]) return reply(200, await history.get(m.symbol)!.candles(q("interval")));
        if (url.pathname === "/market" && m) return reply(200, await history.get(m.symbol)!.stats());
        if (url.pathname === "/trades" && m) {
          const a = q("account");
          return reply(200, history.get(m.symbol)!.saved.fills.filter((f) => !a || f.taker === a || f.maker === a).slice(0, 100));
        }
        if (url.pathname === "/faucet") return reply(200, await faucet(new PublicKey(q("owner")), q("what") === "sol" ? "sol" : "usdc"));
        if (CLUSTER === "localnet") {
          // switches for the e2e test and for showing the idea: one bad oracle print, or a real fall
          if (url.pathname === "/pause" || url.pathname === "/resume") return reply(200, { paused: (control.paused = url.pathname === "/pause") });
          if (url.pathname === "/glitch" && m) return reply(200, { until: (feeds.get(m.symbol)!.glitchUntil = Date.now() + 8_000) });
          if (url.pathname === "/crash" && m) return reply(200, { until: (feeds.get(m.symbol)!.crashUntil = Date.now() + 10_000) });
        }
        reply(404, { error: "not found" });
      } catch (e) {
        reply(400, { error: quiet(e) });
      }
    })
    .listen(8787, "127.0.0.1", () => log("server on http://127.0.0.1:8787"));
}
