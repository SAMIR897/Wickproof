// Turns the program's log events into plain objects. Used by the app and by scripts/server.ts.
type Event = { name: string; data: any };

export type Fill = {
  id: string;
  market: string;
  side: "buy" | "sell"; // what the taker did
  price: number; // $
  size: number; // lots
  time: number; // unix seconds
  taker: string; // trader accounts
  maker: string;
};

/** Anchor gives event names as "orderFilled" or "OrderFilled", depending on the version. */
export const eventName = (e: Event) => e.name[0].toLowerCase() + e.name.slice(1);
export const sideOf = (s: any): "buy" | "sell" => (s.buy ? "buy" : "sell");

export function decodeFill(e: Event, id: string): Fill | null {
  if (eventName(e) !== "orderFilled") return null;
  const d = e.data;
  return {
    id,
    market: d.market.toBase58(),
    side: sideOf(d.takerSide),
    price: Number(d.price) / 1e6,
    size: Number(d.size),
    time: Number(d.time),
    taker: d.taker.toBase58(),
    maker: d.maker.toBase58(),
  };
}
