// End-to-end test on the local chains (Solana + MagicBlock), named after the spec's REQs.
// Run while `npm run local` is running:  npm run e2e
// The test pauses the bots (it sets prices itself) and resumes them at the end.
import { Keypair } from "@solana/web3.js";
import { BN } from "@coral-xyz/anchor";
import { HELPER_URL, MARKETS } from "../app/src/chain/config";
import { WickproofClient, testPricePda, traderPda, marketPda, type OrderKind, type Side } from "../app/src/chain/wickproof";
import { giveSol, key, mintUsdc, readMint, sleep } from "./common";
import { BOTS } from "./bots-config";

const gold = MARKETS[0];
const adminKey = key("admin");
const admin = new WickproofClient(adminKey);
const usdcMint = readMint();
let passed = 0;

async function setPrice(usd: number) {
  const ix = await admin.erProgram.methods
    .pushTestPrice(new BN(Math.round(usd * 1e8)), -8)
    .accountsPartial({ authority: admin.me, priceAccount: testPricePda(gold) })
    .instruction();
  await admin.sendEr([ix]);
}

/** A new wallet with a separate session key that signs everything on MagicBlock, like the app. */
async function newTrader(usdc: number) {
  const c = new WickproofClient(Keypair.generate(), Keypair.generate());
  await giveSol(adminKey, c.me, 2);
  await mintUsdc(adminKey, usdcMint, c.me, 5_000);
  await c.depositAndDelegate(gold, usdcMint, usdc);
  return c;
}

async function check(name: string, fn: () => Promise<void>) {
  await fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

async function refused(name: string, expected: string, fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (e: any) {
    const text = `${e.message} ${(e.logs ?? []).join(" ")}`;
    if (!text.includes(expected)) throw new Error(`${name}: expected ${expected}, got ${e.message}`);
    passed++;
    console.log(`  ✓ ${name} (${expected})`);
    return;
  }
  throw new Error(`${name}: should have been refused`);
}

function equal(a: number, b: number, what: string) {
  if (Math.abs(a - b) > 1e-6) throw new Error(`${what}: expected ${b}, got ${a}`);
}

async function myOrders(c: WickproofClient) {
  const book = await c.book(gold);
  const me = traderPda(marketPda(gold), c.me).toBase58();
  return [...book.bids, ...book.asks].filter((o) => o.owner === me);
}

async function clearBook() {
  // Cancel the bots' leftover orders so the test starts from a known book.
  for (const name of Object.keys(BOTS)) {
    const c = new WickproofClient(key(name));
    for (const o of await myOrders(c)) await c.cancelOrder(gold, o.orderId);
  }
}

/** Pause or resume the bots through their helper API (ignored if the bots are not running). */
const bots = (what: "pause" | "resume") => fetch(`${HELPER_URL}/${what}`).catch(() => null);

async function main() {
  console.log("Wickproof end-to-end test on localnet (gold market)\n");
  await bots("pause");
  await sleep(1500); // let any bot transaction in flight land
  await setPrice(1800);
  await clearBook();

  const A = await newTrader(200); // will go long and get liquidated
  const B = await newTrader(1000); // the other side
  const liquidator = new WickproofClient(key("liquidator"));
  const trade = (c: WickproofClient, side: Side, price: number, oz: number, kind?: OrderKind) => c.placeOrder(gold, side, price, Math.round(oz * 1000), kind);

  await check("REQ-06/09 deposit and move onto MagicBlock, then the account trades there", async () => {
    const a = await A.trader(gold);
    if (a.where !== "magicblock") throw new Error("A is not on MagicBlock");
    equal(a.account!.collateral, 200, "A collateral");
  });

  await refused("REQ-07 deposit while on MagicBlock is refused", "AccountOwnedByWrongProgram", () => A.depositAndDelegate(gold, usdcMint, 10));
  await refused("REQ-20 order outside the 2% band", "OutsidePriceBand", () => trade(A, "buy", 1840, 0.1));
  await refused("REQ-19 order A cannot afford (3 oz with 200 USDC)", "InsufficientMargin", () => trade(A, "buy", 1800, 3));

  await check("REQ-13 an order that does not cross rests on the book", async () => {
    await trade(B, "sell", 1801, 1);
    const asks = (await B.book(gold)).asks;
    equal(asks[0].price, 1801, "best ask");
    equal(asks[0].size, 1000, "ask size");
  });

  await check("REQ-11/15/18 a crossing order fills at the resting price, positions and last trade update", async () => {
    await trade(A, "buy", 1801, 1);
    const a = (await A.trader(gold)).account!;
    const b = (await B.trader(gold)).account!;
    equal(a.position, 1000, "A position");
    equal(b.position, -1000, "B position");
    equal(a.entryPrice, 1801, "A entry");
    equal((await A.market(gold))!.lastTradePrice, 1801, "last trade");
  });

  await check("B quotes both sides: bid 1799 and ask 1802", async () => {
    await trade(B, "buy", 1799, 0.2);
    await trade(B, "sell", 1802, 0.2);
  });

  await refused("REQ-22 trading against your own order", "SelfTrade", () => trade(B, "sell", 1799, 0.2));

  await refused("REQ-24 cancelling someone else's order", "NotOrderOwner", async () => {
    const theirs = (await myOrders(B))[0];
    await A.cancelOrder(gold, theirs.orderId);
  });

  await refused("REQ-27 one bad oracle print ($1,500) cannot liquidate A", "PositionHealthy", async () => {
    await setPrice(1500); // mark = middle of 1500, 1800.5 (book mid), 1801 (last) = 1800.5
    await liquidator.liquidate(gold, traderPda(marketPda(gold), A.me));
  });

  await setPrice(1800);
  await refused("a post-only order that would fill", "WouldCross", () => trade(A, "buy", 1802, 0.1, "postOnly"));
  await refused("closing a position you don't have", "NothingToClose", () => trade(A, "buy", 1802, 0.1, "close"));
  await refused("a stranger's key cannot trade for A", "NotAuthorized", async () => {
    const ix = await A.placeOrderIx(gold, "buy", 1790, 10);
    ix.keys[0].pubkey = B.trading;
    await B.sendEr([ix]);
  });

  await check("a market order fills what it can and never rests", async () => {
    await trade(A, "sell", 1799, 0.1, "market");
    equal((await A.trader(gold)).account!.position, 900, "A position");
    await trade(A, "buy", 1802, 0.1, "market");
    equal((await A.trader(gold)).account!.position, 1000, "A position");
    equal((await myOrders(A)).length, 0, "A orders");
  });

  await refused("a stop loss above the mark would fire at once", "InvalidTrigger", () => A.setTriggers(gold, 0, 1830));
  await check("a stop loss waits for the mark, then anyone can run it", async () => {
    const C = await newTrader(200);
    await trade(C, "buy", 1802, 0.1, "market");
    await C.setTriggers(gold, 1830, 1790);
    await trade(B, "sell", 1803, 0.2); // keep both sides of the book quoted
    const before = (await C.trader(gold)).account!;
    equal(before.stopLoss, 1790, "stop");
    await setPrice(1770); // only the oracle drops: the mark stays near 1800
    let early = "";
    await liquidator.executeTrigger(gold, before).catch((e) => (early = e.message));
    if (!early.includes("TriggerNotReached")) throw new Error(`one bad print fired the stop: ${early}`);
    for (const o of await myOrders(B)) await B.cancelOrder(gold, o.orderId);
    await trade(B, "buy", 1780, 1); // the book falls too
    await trade(B, "sell", 1781, 0.5);
    await liquidator.executeTrigger(gold, before);
    const after = (await C.trader(gold)).account!;
    equal(after.position, 0, "C position");
    equal(after.stopLoss, 0, "C stop");
    await setPrice(1800);
  });

  await check("REQ-25 cancel removes B's orders", async () => {
    await setPrice(1800);
    for (const o of await myOrders(B)) await B.cancelOrder(gold, o.orderId);
    equal((await myOrders(B)).length, 0, "B orders");
  });

  await check("REQ-32/33/34 a real fall liquidates A: position moves at the mark, 1% penalty", async () => {
    await setPrice(1680); // book empty: mark = middle of 1680, 1680, 1801 = 1680
    const before = (await liquidator.trader(gold)).account!;
    await liquidator.liquidate(gold, traderPda(marketPda(gold), A.me));
    const a = (await A.trader(gold)).account!;
    const after = (await liquidator.trader(gold)).account!;
    equal(a.position, 0, "A position");
    // A: 200 - 0.2 (small sell) - 121.1 loss = 78.7, penalty 1% of 1,680 = 16.8 -> 61.9
    equal(a.collateral, 61.9, "A collateral");
    equal(after.position - before.position, 1000, "liquidator took 1 oz");
    equal(after.collateral - before.collateral, 16.8, "liquidator penalty");
  });

  await refused("REQ-39 moving back with an open position", "HasOpenPosition", () => B.undelegate(gold));

  await setPrice(1800);
  await trade(A, "buy", 1790, 0.01); // one resting order
  await refused("REQ-38 moving back with resting orders", "HasOpenOrders", () => A.undelegate(gold));
  for (const o of await myOrders(A)) await A.cancelOrder(gold, o.orderId);

  await check("REQ-40 moving back keeps the final balance on Solana", async () => {
    await A.undelegate(gold);
    await A.waitUntilOnSolana(gold);
    const a = await A.trader(gold);
    if (a.where !== "solana") throw new Error("A is not back on Solana");
    equal(a.account!.collateral, 61.9, "A collateral on Solana");
  });

  await refused("REQ-43 withdrawing more than your collateral", "InsufficientCollateral", () => A.withdraw(gold, usdcMint, 63));

  await check("REQ-42 withdraw sends USDC back to the wallet", async () => {
    const before = await A.usdcBalance(usdcMint);
    await A.withdraw(gold, usdcMint, 61.9);
    equal((await A.usdcBalance(usdcMint)) - before, 61.9, "wallet change");
    equal((await A.trader(gold)).account!.collateral, 0, "A collateral");
  });

  console.log(`\nAll ${passed} checks passed.`);
}

main()
  .catch((e) => {
    console.error("\nFAILED:", e.message);
    if (e.logs) console.error(e.logs.join("\n"));
    process.exitCode = 1;
  })
  .finally(() => bots("resume"));
