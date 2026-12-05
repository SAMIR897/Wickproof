// Live data as React hooks. Prices, books and events are pushed by the MagicBlock rollup over a
// websocket; a slow poll fills the gaps if the socket drops.
import { useEffect, useRef, useState } from "react";
import { Keypair } from "@solana/web3.js";
import { EventParser } from "@coral-xyz/anchor";
import { HELPER_URL, PROGRAM_ID, type MarketInfo } from "../chain/config";
import { WickproofClient, bookPda, decodePrice, marketPda, priceFeed, type Book, type Market, type Price } from "../chain/wickproof";
import { decodeFill, eventName, sideOf, type Fill } from "./events";
import { markPrice } from "./math";

/** A read-only client (a throwaway key; it never signs anything). */
export const reader = new WickproofClient(Keypair.generate());

export type Point = { t: number; oracle: number; mid?: number; last?: number; mark: number };

export type MarketLive = {
  online: boolean | null; // null = still checking
  market: Market | null;
  book: Book;
  oracle: number;
  oracleAge: number; // seconds
  mid?: number;
  mark: number;
  history: Point[]; // the last few minutes, one point a second
};

const EMPTY: MarketLive = { online: null, market: null, book: { bids: [], asks: [] }, oracle: 0, oracleAge: 0, mark: 0, history: [] };

/** One market, redrawn at most every `everyMs`. */
export function useMarketLive(m: MarketInfo, everyMs = 300): MarketLive {
  const [state, setState] = useState<MarketLive>(EMPTY);

  useEffect(() => {
    let alive = true;
    let market: Market | null = null;
    let book: Book = EMPTY.book;
    let price: Price | null = null;
    let dirty = false;
    let seen = 0; // when anything last arrived
    let history: Point[] = [];
    const keys = [marketPda(m), bookPda(marketPda(m)), priceFeed(m)];
    const read = [
      (d: Buffer) => (market = reader.decodeMarket(d)),
      (d: Buffer) => (book = reader.decodeBook(d)),
      (d: Buffer) => (price = decodePrice(m, d)),
    ];
    const take = (i: number, data: Buffer) => {
      read[i](data);
      dirty = true;
      seen = Date.now();
    };

    const poll = async () => {
      try {
        const infos = await reader.er.getMultipleAccountsInfo(keys);
        if (!alive) return;
        infos.forEach((info, i) => info && take(i, info.data));
        if (!infos[0] || !infos[2]) setState((s) => ({ ...s, online: false }));
      } catch {
        if (alive && Date.now() - seen > 8000) setState((s) => ({ ...s, online: false }));
      }
    };
    poll();
    const polling = setInterval(poll, 5000);
    const subs = keys.map((k, i) => reader.er.onAccountChange(k, (info) => alive && take(i, info.data)));

    const draw = setInterval(() => {
      if (!market || !price) return;
      const now = Date.now();
      const nextPoint = !history.length || now - history[history.length - 1].t >= 1000;
      if (!dirty && !nextPoint) return;
      dirty = false;
      const bid = book.bids[0]?.price;
      const ask = book.asks[0]?.price;
      const mid = bid !== undefined && ask !== undefined ? (bid + ask) / 2 : undefined;
      const mark = markPrice(price.price, bid, ask, market.lastTradePrice);
      if (nextPoint) history = [...history, { t: now, oracle: price.price, mid, last: market.lastTradePrice || undefined, mark }].slice(-300);
      setState({ online: true, market, book, oracle: price.price, oracleAge: Math.max(0, Math.round(now / 1000 - price.publishTime)), mid, mark, history });
    }, everyMs);

    return () => {
      alive = false;
      clearInterval(polling);
      clearInterval(draw);
      subs.forEach((id) => reader.er.removeAccountChangeListener(id).catch(() => {}));
    };
  }, [m.symbol, everyMs]);

  return state;
}

/** One line of the "what is happening on the rollup" list. */
export type Activity = { id: string; sig: string; time: number; kind: "trade" | "order" | "cancel" | "liquidation" | "trigger"; side?: "buy" | "sell"; size?: number; price?: number; who: string };

/** Everything the program logs for one market, newest first. */
export function useActivity(m: MarketInfo) {
  const [state, setState] = useState<{ fills: Fill[]; activity: Activity[] }>({ fills: [], activity: [] });

  useEffect(() => {
    let alive = true;
    let fills: Fill[] = [];
    let activity: Activity[] = [];
    let dirty = false;
    setState({ fills, activity });
    const market = marketPda(m).toBase58();

    // trades from before this page was opened
    fetch(`${HELPER_URL}/trades?market=${m.symbol}`)
      .then((r) => r.json())
      .then((old: Fill[]) => {
        const known = new Set(fills.map((f) => f.id));
        fills = [...fills, ...old.filter((f) => !known.has(f.id))].slice(0, 100);
        dirty = true;
      })
      .catch(() => {});

    const parser = new EventParser(PROGRAM_ID, reader.erProgram.coder);
    const sub = reader.er.onLogs(PROGRAM_ID, (l) => {
      if (l.err || !alive) return;
      let n = 0;
      for (const event of parser.parseLogs(l.logs)) {
        const d: any = event.data;
        const id = `${l.signature}-${n++}`;
        if (d.market?.toBase58() !== market) continue;
        const line = { id, sig: l.signature, time: Date.now() / 1000 };
        const add = (a: Omit<Activity, "id" | "sig" | "time">) => (activity = [{ ...line, ...a }, ...activity].slice(0, 60));
        const fill = decodeFill(event, id);
        const name = eventName(event);
        if (fill) {
          fills = [fill, ...fills].slice(0, 100);
          add({ kind: "trade", side: fill.side, size: fill.size, price: fill.price, who: fill.taker });
        } else if (name === "orderPlaced") add({ kind: "order", side: sideOf(d.side), size: Number(d.size), price: Number(d.price) / 1e6, who: d.owner.toBase58() });
        else if (name === "orderCancelled") add({ kind: "cancel", who: d.owner.toBase58() });
        else if (name === "liquidated") add({ kind: "liquidation", side: Number(d.position) > 0 ? "sell" : "buy", size: Math.abs(Number(d.position)), price: Number(d.mark) / 1e6, who: d.target.toBase58() });
        else if (name === "triggerExecuted") add({ kind: "trigger", side: sideOf(d.side), size: Number(d.size), price: Number(d.mark) / 1e6, who: d.owner.toBase58() });
        dirty = true;
      }
    });
    const draw = setInterval(() => {
      if (dirty) setState({ fills, activity });
      dirty = false;
    }, 400);
    return () => {
      alive = false;
      clearInterval(draw);
      reader.er.removeOnLogsListener(sub).catch(() => {});
    };
  }, [m.symbol]);

  return state;
}

export type Candle = [time: number, open: number, high: number, low: number, close: number, volume: number];
export type Stats = { open: number; high: number; low: number; volume: number; trades: number; openInterest: number };

/** Fetches from our server again and again. `null` until the first answer (or if it is down). */
export function useHelper<T>(path: string | null, everyMs: number): T | null {
  const [state, setState] = useState<{ path: string | null; data: T | null }>({ path: null, data: null });
  const latest = useRef(path);
  latest.current = path;
  useEffect(() => {
    if (!path) return;
    const load = () =>
      document.hidden || // nobody is looking
      fetch(HELPER_URL + path)
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((data) => latest.current === path && setState({ path, data }))
        .catch(() => {});
    load();
    const timer = setInterval(load, everyMs);
    document.addEventListener("visibilitychange", load);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [path, everyMs]);
  return state.path === path ? state.data : null;
}
