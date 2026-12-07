// The order book as two hills: how much can be bought or sold up to each price.
import { useEffect, useRef, useState } from "react";
import type { Book, Order } from "../chain/wickproof";

export function Depth({ book, digits }: { book: Book; digits: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [{ w, h }, setSize] = useState({ w: 800, h: 360 });
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(box.current!);
    return () => ro.disconnect();
  }, []);

  const steps = (list: Order[]) => {
    let sum = 0;
    return list.map((o) => ({ price: o.price, sum: (sum += o.size / 1000) }));
  };
  const bids = steps(book.bids);
  const asks = steps(book.asks);
  if (!bids.length || !asks.length) return <div className="chart" ref={box}><p className="chart-wait">The book is empty.</p></div>;

  const mid = (bids[0].price + asks[0].price) / 2;
  const half = Math.max(mid - bids[bids.length - 1].price, asks[asks.length - 1].price - mid) * 1.04;
  const most = Math.max(bids[bids.length - 1].sum, asks[asks.length - 1].sum) * 1.15;
  const floor = h - 28;
  const x = (p: number) => ((p - mid + half) / (2 * half)) * w;
  const y = (s: number) => floor - (s / most) * (floor - 40);
  const hill = (list: typeof bids, edge: number) => {
    let d = `M${x(list[0].price)},${floor}`;
    let last = floor;
    for (const s of list) {
      d += `L${x(s.price)},${last}L${x(s.price)},${y(s.sum)}`;
      last = y(s.sum);
    }
    return { line: d + `L${edge},${last}`, area: d + `L${edge},${last}L${edge},${floor}Z` };
  };
  const b = hill(bids, 0);
  const a = hill(asks, w);
  return (
    <div className="chart" ref={box}>
      <svg width={w} height={h} className="depth">
        <path d={b.area} className="d-bid" />
        <path d={b.line} className="d-bid-line" />
        <path d={a.area} className="d-ask" />
        <path d={a.line} className="d-ask-line" />
        <line x1={w / 2} x2={w / 2} y1={24} y2={floor} className="d-mid" />
        <text x={w / 2} y={18} textAnchor="middle" className="d-price">
          {mid.toFixed(digits)}
        </text>
        {[-0.75, -0.5, -0.25, 0.25, 0.5, 0.75].map((f) => (
          <text key={f} x={w / 2 + (f * w) / 2} y={h - 9} textAnchor="middle">
            {(mid + f * half).toFixed(digits)}
          </text>
        ))}
        {[0.33, 0.66, 1].map((f) => (
          <text key={f} x={w - 8} y={y((most / 1.15) * f) - 4} textAnchor="end">
            {((most / 1.15) * f).toFixed(1)} oz
          </text>
        ))}
      </svg>
    </div>
  );
}
