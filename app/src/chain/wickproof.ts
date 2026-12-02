// The Wickproof client: one function per instruction, plus readers for every account.
// Used by both the web app and the local scripts, so there is only one copy of this logic.
//
// Two connections:
//   base -> Solana: deposit, withdraw, and moving accounts onto MagicBlock
//   er   -> MagicBlock rollup: place order, cancel, liquidate, move account back
import { AnchorProvider, BN, Program, utils, type Wallet } from "@coral-xyz/anchor";
import {
  ComputeBudgetProgram,
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";

import idl from "./idl.json";
import type { Wickproof } from "./idl-types";
import { BASE_RPC, DELEGATION_PROGRAM, ER_RPC, ER_VALIDATOR, PROGRAM_ID, type MarketInfo } from "./config";

// ---------- PDAs (the same seeds as state.rs) ----------

const enc = new TextEncoder();
const pda = (...seeds: (Uint8Array | PublicKey)[]) =>
  PublicKey.findProgramAddressSync(
    seeds.map((s) => (s instanceof PublicKey ? s.toBuffer() : Buffer.from(s))),
    PROGRAM_ID,
  )[0];

/** The market name as 16 bytes, padded with zeros. */
export const nameBytes = (name: string) => {
  const out = new Uint8Array(16);
  out.set(enc.encode(name));
  return Array.from(out);
};
export const hexBytes = (hex: string) => Array.from(Buffer.from(hex, "hex"));

export const marketPda = (m: MarketInfo) => pda(enc.encode("market"), Uint8Array.from(nameBytes(m.name)));
export const bookPda = (market: PublicKey) => pda(enc.encode("book"), market);
export const vaultPda = (market: PublicKey) => pda(enc.encode("vault"), market);
export const traderPda = (market: PublicKey, owner: PublicKey) => pda(enc.encode("trader"), market, owner);
export const testPricePda = (m: MarketInfo) => pda(enc.encode("test_price"), Uint8Array.from(hexBytes(m.feedId)));
/** The market's price account: real Pyth on devnet, our test account on localnet. */
export const priceFeed = (m: MarketInfo) => m.priceFeed ?? testPricePda(m);

// ---------- Plain types the UI uses (numbers instead of BN) ----------

export type Side = "buy" | "sell";
/** limit = fill, then rest. postOnly = only rest. market = fill, never rest. close = market, but only shrinks. */
export type OrderKind = "limit" | "postOnly" | "market" | "close";
export type Order = { orderId: number; owner: string; price: number; size: number }; // price $, size lots
export type Book = { bids: Order[]; asks: Order[] };
export type Market = {
  admin: PublicKey;
  usdcMint: PublicKey;
  initialMarginBps: number;
  maintenanceMarginBps: number;
  liquidationPenaltyBps: number;
  priceBandBps: number;
  maxPriceAgeSecs: number;
  lastTradePrice: number; // $
  badDebt: number; // USDC
};
export type Trader = {
  address: PublicKey;
  owner: PublicKey;
  collateral: number; // USDC
  position: number; // lots, + long / - short
  entryPrice: number; // $
  openOrders: number;
  openBidLots: number;
  openAskLots: number;
  takeProfit: number; // $, 0 = not set
  stopLoss: number;
  session: string; // the browser key that may trade for the owner
  sessionExpires: number; // unix seconds
};
export type Price = { price: number; publishTime: number }; // $ and unix seconds
/** Where a trader account lives right now. */
export type Location = "none" | "solana" | "magicblock";

const num = (bn: BN) => Number(bn.toString());
const usd = (bn: BN) => num(bn) / 1e6;

// ---------- The client ----------

/** Whatever signs Solana transactions: a wallet extension, or a plain keypair. */
export type Signer = { publicKey: PublicKey; sign: (tx: Transaction) => Promise<Transaction> };

export const keypairSigner = (kp: Keypair): Signer => ({
  publicKey: kp.publicKey,
  sign: async (tx) => (tx.partialSign(kp), tx),
});

/** Anchor only builds instructions and decodes accounts here, so this wallet never signs. */
function readOnlyWallet(publicKey: PublicKey): Wallet {
  return {
    publicKey,
    signTransaction: async <T>(tx: T) => tx,
    signAllTransactions: async <T>(txs: T[]) => txs,
  } as Wallet;
}

/** The IDL with this cluster's program id in it (devnet and localnet have different ones). */
const IDL: Wickproof = JSON.parse(
  JSON.stringify(idl)
    .replaceAll(idl.address, PROGRAM_ID.toBase58())
    .replaceAll(`[${new PublicKey(idl.address).toBytes().join()}]`, `[${PROGRAM_ID.toBytes().join()}]`), // the same id inside PDA seeds
);

export class WickproofClient {
  base: Connection;
  er: Connection;
  baseProgram: Program<Wickproof>;
  erProgram: Program<Wickproof>;

  signer: Signer;

  /**
   * `signer` approves everything on Solana. `session` is the browser key that signs trades on
   * MagicBlock, so a wallet extension does not pop up for every order. Scripts pass one keypair
   * and it does both.
   */
  constructor(signer: Signer | Keypair, public session?: Keypair) {
    this.signer = signer instanceof Keypair ? keypairSigner(signer) : signer;
    this.base = new Connection(BASE_RPC, "confirmed");
    this.er = new Connection(ER_RPC, "confirmed");
    const wallet = readOnlyWallet(this.signer.publicKey);
    this.baseProgram = new Program(IDL, new AnchorProvider(this.base, wallet, { commitment: "confirmed" }));
    this.erProgram = new Program(IDL, new AnchorProvider(this.er, wallet, { commitment: "confirmed", skipPreflight: true }));
  }

  get me() {
    return this.signer.publicKey;
  }
  /** Who signs on MagicBlock. */
  get trading() {
    return this.session?.publicKey ?? this.me;
  }

  // ----- reading -----

  async market(m: MarketInfo): Promise<Market | null> {
    const info = await this.er.getAccountInfo(marketPda(m));
    if (!info) return null;
    return this.decodeMarket(info.data);
  }

  decodeMarket(data: Buffer): Market {
    const a = this.erProgram.coder.accounts.decode("market", data);
    return {
      admin: a.admin,
      usdcMint: a.usdcMint,
      initialMarginBps: a.initialMarginBps,
      maintenanceMarginBps: a.maintenanceMarginBps,
      liquidationPenaltyBps: a.liquidationPenaltyBps,
      priceBandBps: a.priceBandBps,
      maxPriceAgeSecs: a.maxPriceAgeSecs,
      lastTradePrice: usd(a.lastTradePrice),
      badDebt: usd(a.badDebt),
    };
  }

  async book(m: MarketInfo): Promise<Book> {
    const info = await this.er.getAccountInfo(bookPda(marketPda(m)));
    if (!info) return { bids: [], asks: [] };
    return this.decodeBook(info.data);
  }

  decodeBook(data: Buffer): Book {
    const b = this.erProgram.coder.accounts.decode("orderBook", data);
    const side = (orders: any[], count: number): Order[] =>
      orders.slice(0, count).map((o) => ({
        orderId: num(o.orderId),
        owner: o.owner.toBase58(),
        price: usd(o.price),
        size: num(o.size),
      }));
    return { bids: side(b.bids, b.bidCount), asks: side(b.asks, b.askCount) };
  }

  async oraclePrice(m: MarketInfo): Promise<Price | null> {
    const info = await this.er.getAccountInfo(priceFeed(m));
    return info && info.data.length >= 101 ? decodePrice(m, info.data) : null;
  }

  /** Is my trader account on Solana, on MagicBlock, or not created yet? */
  async location(m: MarketInfo, owner = this.me): Promise<Location> {
    const info = await this.base.getAccountInfo(traderPda(marketPda(m), owner));
    if (!info) return "none";
    return info.owner.equals(DELEGATION_PROGRAM) ? "magicblock" : "solana";
  }

  /** Reads the trader account from wherever it lives. */
  async trader(m: MarketInfo, owner = this.me): Promise<{ where: Location; account: Trader | null }> {
    const where = await this.location(m, owner);
    if (where === "none") return { where, account: null };
    const address = traderPda(marketPda(m), owner);
    const conn = where === "magicblock" ? this.er : this.base;
    const info = await conn.getAccountInfo(address);
    if (!info) return { where, account: null };
    return { where, account: this.decodeTrader(address, info.data) };
  }

  decodeTrader(address: PublicKey, data: Buffer): Trader {
    const t = this.erProgram.coder.accounts.decode("traderAccount", data);
    return {
      address,
      owner: t.owner,
      collateral: usd(t.collateral),
      position: num(t.position),
      entryPrice: usd(t.entryPrice),
      openOrders: t.openOrders,
      openBidLots: num(t.openBidLots),
      openAskLots: num(t.openAskLots),
      takeProfit: usd(t.takeProfit),
      stopLoss: usd(t.stopLoss),
      session: t.session.toBase58(),
      sessionExpires: num(t.sessionExpires),
    };
  }

  /** Every trader account in a market that is on MagicBlock (used by the liquidation bot). */
  async allTraders(m: MarketInfo): Promise<Trader[]> {
    const list = await this.er.getProgramAccounts(PROGRAM_ID, { filters: this.traderFilters(m) });
    return list.map(({ pubkey, account }) => this.decodeTrader(pubkey, account.data));
  }

  /** Picks the trader accounts of one market out of all the program's accounts. */
  traderFilters(m: MarketInfo) {
    return [
      { memcmp: { offset: 0, bytes: utils.bytes.bs58.encode(Buffer.from(idl.accounts.find((a) => a.name === "TraderAccount")!.discriminator)) } },
      { memcmp: { offset: 8 + 32, bytes: marketPda(m).toBase58() } }, // the `market` field
    ];
  }

  async usdcBalance(mint: PublicKey, owner = this.me): Promise<number> {
    const ata = getAssociatedTokenAddressSync(mint, owner);
    const bal = await this.base.getTokenAccountBalance(ata).catch(() => null);
    return bal ? Number(bal.value.uiAmount ?? 0) : 0;
  }

  // ----- Solana instructions -----

  /** One transaction: deposit USDC (IX-03), allow the browser key to trade, then move the
   * account onto MagicBlock (IX-04). */
  async depositAndDelegate(m: MarketInfo, usdcMint: PublicKey, amount: number) {
    const market = marketPda(m);
    const deposit = await this.baseProgram.methods
      .deposit(new BN(Math.round(amount * 1e6)))
      .accountsPartial({
        trader: this.me,
        market,
        usdcMint,
        traderUsdc: getAssociatedTokenAddressSync(usdcMint, this.me),
      })
      .instruction();
    return this.sendBase([deposit, ...(await this.startTradingIxs(m))]);
  }

  /** Allow the browser key (if there is one), then move the account onto MagicBlock. */
  async startTradingIxs(m: MarketInfo) {
    const session = this.session ? [await this.setSessionIx(m)] : [];
    return [...session, await this.delegateTraderIx(m)];
  }

  setSessionIx(m: MarketInfo, days = 7) {
    return this.baseProgram.methods
      .setSession(this.session!.publicKey, new BN(Math.floor(Date.now() / 1000) + days * 86_400))
      .accountsPartial({ owner: this.me, market: marketPda(m) })
      .instruction();
  }

  /** Renew the browser key while the account is on MagicBlock. The owner's wallet signs. */
  async renewSession(m: MarketInfo) {
    return this.send(this.er, [await this.setSessionIx(m)], this.signer, true);
  }

  /** IX-04: move my trader account onto MagicBlock. */
  delegateTraderIx(m: MarketInfo) {
    return this.baseProgram.methods
      .delegateTrader()
      .accountsPartial({ trader: this.me, market: marketPda(m), validator: ER_VALIDATOR })
      .instruction();
  }

  /** IX-09: withdraw USDC (the account must be back on Solana). `keepTrading` moves the account
   * back onto MagicBlock in the same transaction. */
  async withdraw(m: MarketInfo, usdcMint: PublicKey, amount: number, keepTrading = false) {
    const ix = await this.baseProgram.methods
      .withdraw(new BN(Math.round(amount * 1e6)))
      .accountsPartial({
        trader: this.me,
        market: marketPda(m),
        usdcMint,
        traderUsdc: getAssociatedTokenAddressSync(usdcMint, this.me),
      })
      .instruction();
    return this.sendBase([ix, ...(keepTrading ? await this.startTradingIxs(m) : [])]);
  }

  // ----- MagicBlock instructions -----

  /**
   * IX-05: place an order. The program needs the trader account of every resting order
   * it will fill, so we read the book first and pass the makers it would cross (max 8 fills).
   */
  async placeOrder(m: MarketInfo, side: Side, price: number, lots: number, kind: OrderKind = "limit") {
    return this.sendEr([await this.placeOrderIx(m, side, price, lots, kind)]);
  }

  async placeOrderIx(m: MarketInfo, side: Side, price: number, lots: number, kind: OrderKind = "limit", book?: Book) {
    book ??= await this.book(m);
    const other = side === "buy" ? book.asks : book.bids;
    const crosses = (o: Order) => (side === "buy" ? o.price <= price : o.price >= price);
    const makers = [...new Set(other.filter(crosses).slice(0, 8).map((o) => o.owner))];
    return this.erProgram.methods
      .placeOrder(side === "buy" ? { buy: {} } : { sell: {} }, new BN(Math.round(price * 1e6)), new BN(lots), { [kind]: {} } as any)
      .accountsPartial({ signer: this.trading, market: marketPda(m), traderAccount: this.account(m), priceFeed: priceFeed(m) })
      .remainingAccounts(makers.map(writable))
      .instruction();
  }

  account(m: MarketInfo) {
    return traderPda(marketPda(m), this.me);
  }

  /** Set the take profit and stop loss prices (0 = none). */
  async setTriggers(m: MarketInfo, takeProfit: number, stopLoss: number) {
    const ix = await this.erProgram.methods
      .setTriggers(new BN(Math.round(takeProfit * 1e6)), new BN(Math.round(stopLoss * 1e6)))
      .accountsPartial({ signer: this.trading, market: marketPda(m), traderAccount: this.account(m), priceFeed: priceFeed(m) })
      .instruction();
    return this.sendEr([ix]);
  }

  /** Close someone's position whose take profit or stop loss was reached (anyone may). */
  async executeTrigger(m: MarketInfo, t: Trader) {
    return this.sendEr([await this.executeTriggerIx(m, t, await this.book(m))]);
  }

  executeTriggerIx(m: MarketInfo, t: Trader, book: Book) {
    const me = t.address.toBase58();
    const makers = [...new Set((t.position > 0 ? book.bids : book.asks).filter((o) => o.owner !== me).slice(0, 8).map((o) => o.owner))];
    return this.erProgram.methods
      .executeTrigger()
      .accountsPartial({ caller: this.trading, market: marketPda(m), traderAccount: t.address, priceFeed: priceFeed(m) })
      .remainingAccounts(makers.map(writable))
      .instruction();
  }

  /** IX-06: cancel one of my resting orders. */
  async cancelOrder(m: MarketInfo, ...orderIds: number[]) {
    return this.sendEr(await Promise.all(orderIds.map((id) => this.cancelOrderIx(m, id))));
  }

  cancelOrderIx(m: MarketInfo, orderId: number) {
    return this.erProgram.methods
      .cancelOrder(new BN(orderId))
      .accountsPartial({ signer: this.trading, market: marketPda(m), traderAccount: this.account(m) })
      .instruction();
  }

  /** IX-07: liquidate someone else's unhealthy position. */
  async liquidate(m: MarketInfo, target: PublicKey) {
    return this.sendEr([await this.liquidateIx(m, target)]);
  }

  liquidateIx(m: MarketInfo, target: PublicKey) {
    const market = marketPda(m);
    return this.erProgram.methods
      .liquidate()
      .accountsPartial({
        liquidator: this.me,
        market,
        targetAccount: target,
        priceFeed: priceFeed(m),
      })
      .instruction();
  }

  /** IX-08: move my account back to Solana (no orders, no position). */
  async undelegate(m: MarketInfo) {
    const ix = await this.erProgram.methods
      .undelegateTrader()
      .accountsPartial({ signer: this.trading, market: marketPda(m), traderAccount: this.account(m) })
      .instruction();
    return this.sendEr([ix]);
  }

  /** Waits until my account is back on Solana after IX-08 (takes a few seconds). */
  async waitUntilOnSolana(m: MarketInfo, timeoutMs = 30_000) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      if ((await this.location(m)) === "solana") return;
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error("The account did not come back to Solana in time");
  }

  // ----- sending -----

  async sendBase(ixs: TransactionInstruction[]) {
    return this.send(this.base, ixs, this.signer, false);
  }

  async sendEr(ixs: TransactionInstruction[]) {
    return this.send(this.er, ixs, this.session ? keypairSigner(this.session) : this.signer, true);
  }

  /** The rollup's blockhash, reused for a few seconds: one trip to the server less per order. */
  private hash = { at: 0, value: Promise.resolve("") };
  private rollupBlockhash() {
    if (Date.now() - this.hash.at > 5_000) {
      const value = this.er.getLatestBlockhash().then((r) => r.blockhash);
      value.catch(() => (this.hash.at = 0));
      this.hash = { at: Date.now(), value };
    }
    return this.hash.value;
  }

  private async send(conn: Connection, ixs: TransactionInstruction[], signer: Signer, er: boolean) {
    let tx = new Transaction();
    // A slightly different compute limit each time makes every transaction unique. Without it,
    // sending the same order twice within one blockhash gives the same signature and the
    // second one is dropped as a duplicate.
    tx.add(ComputeBudgetProgram.setComputeUnitLimit({ units: Math.min(1_390_000, 350_000 + 50_000 * ixs.length) + Math.floor(Math.random() * 10_000) }));
    tx.add(...ixs);
    tx.feePayer = signer.publicKey;
    tx.recentBlockhash = er ? await this.rollupBlockhash() : (await conn.getLatestBlockhash()).blockhash;
    tx = await signer.sign(tx);
    const raw = tx.serialize();
    const sig = await conn.sendRawTransaction(raw, { skipPreflight: er });
    const err = await this.result(conn, sig, er, () => conn.sendRawTransaction(raw, { skipPreflight: true }));
    if (err) throw new TxError(sig, err, await this.logs(conn, sig));
    return sig;
  }

  /**
   * Wait for a transaction: its error, or null if it worked. The websocket is fast but can lose a
   * message, so we also ask over HTTP. Sending the same signed transaction again is harmless (it
   * can only run once) and helps on Solana, where the first copy sometimes gets lost.
   */
  private async result(conn: Connection, sig: string, er: boolean, again: () => Promise<unknown>): Promise<unknown> {
    let done: { err: unknown } | undefined;
    let heard = false; // the subscription ends by itself once it has fired
    let wake = () => {};
    const sub = conn.onSignature(sig, ({ err }) => ((heard = true), (done = { err }), wake()), "confirmed");
    const end = Date.now() + (er ? 12_000 : 75_000);
    for (let i = 1; !done && Date.now() < end; i++) {
      await new Promise<void>((r) => ((wake = r), setTimeout(r, er ? 500 : 1500)));
      if (done) break;
      const status = (await conn.getSignatureStatuses([sig]).catch(() => null))?.value[0];
      if (status && (status.err || status.confirmationStatus !== "processed")) done = { err: status.err };
      else if (!er && i % 3 === 0) again().catch(() => {});
    }
    if (!heard) conn.removeSignatureListener(sub).catch(() => {});
    if (done) return done.err;
    throw new Error(`${er ? "MagicBlock" : "Solana"} did not answer in time. Check your account before you try again.`);
  }

  private async logs(conn: Connection, sig: string) {
    const tx = await conn.getTransaction(sig, { commitment: "confirmed", maxSupportedTransactionVersion: 0 }).catch(() => null);
    return tx?.meta?.logMessages ?? [];
  }
}

const writable = (k: string) => ({ pubkey: new PublicKey(k), isSigner: false, isWritable: true });

/** Pyth layout: price at byte 73, publish time at byte 93 (same as oracle.rs). */
export function decodePrice(m: MarketInfo, data: Uint8Array): Price {
  const d = Buffer.from(data);
  return { price: Number(d.readBigInt64LE(73)) / 10 ** m.priceDecimals, publishTime: Number(d.readBigInt64LE(93)) };
}

/** Program errors from the IDL, by code (6000 = the first one in errors.rs). */
const ERRORS = new Map<number, { name: string; msg: string }>(idl.errors.map((e) => [e.code, { name: e.name, msg: e.msg }]));
/** Anchor's own errors we expect to see. */
const ANCHOR_ERRORS: Record<number, string> = { 2006: "ConstraintSeeds", 3007: "AccountOwnedByWrongProgram", 3012: "AccountNotInitialized" };

/** A failed transaction, with a readable message: the program error name and its text. */
export class TxError extends Error {
  code?: number;
  constructor(public signature: string, public err: unknown, public logs: string[]) {
    const custom = (err as any)?.InstructionError?.[1]?.Custom as number | undefined;
    const known = custom !== undefined ? ERRORS.get(custom) : undefined;
    const fromLogs = logs.find((l) => l.includes("Error Message:"))?.replace(/.*Error Message: /, "");
    const message = known
      ? `${known.name}: ${known.msg}`
      : custom !== undefined && ANCHOR_ERRORS[custom]
        ? `${ANCHOR_ERRORS[custom]}${fromLogs ? ": " + fromLogs : ""}`
        : (fromLogs ?? JSON.stringify(err));
    super(message);
    this.code = custom;
  }
}
