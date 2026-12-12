// The small live panels next to the story text. They follow the scroll, frame by frame, so they
// write to the DOM directly (through useStory) and React never re-renders while you scroll.
import { useEffect, useRef, useState } from "react";
import { usd } from "../lib/format";
import { median } from "../lib/math";
import { COLLATERAL, ENTRY, LIQ_PRICE, MAINTENANCE, clamp01, glitchAlone, glitchOfThree, lerp, ramp, realFall, sliders, type Prices, type Story } from "./story";
import { BOOK_LEVELS } from "./levels";

const listeners = new Set<(s: Story) => void>();
export const publish = (s: Story) => listeners.forEach((fn) => fn(s));

function useStory(fn: (s: Story) => void) {
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => {
    const run = (s: Story) => latest.current(s);
    listeners.add(run);
    return () => void listeners.delete(run);
  }, []);
}

const set = (el: HTMLElement | null, text: string) => {
  if (el && el.textContent !== text) el.textContent = text;
};

const TOP = 1822;
const BOTTOM = 1632;
const W = 400;
const H = 150;
const y = (price: number) => ((TOP - price) / (TOP - BOTTOM)) * H;
type Line = "oracle" | "mid" | "last" | "mark";
const NAMES: Record<Line, string> = { oracle: "Oracle", mid: "Book", last: "Last trade", mark: "Mark" };

/** A price chart that draws itself as you scroll through act `act`. */
export function PricePanel({ act, prices, lines }: { act: number; prices: (p: number) => Prices; lines: Line[] }) {
  const paths = useRef<Partial<Record<Line, SVGPathElement | null>>>({});
  const values = useRef<Partial<Record<Line, HTMLElement | null>>>({});
  const root = useRef<HTMLDivElement>(null);
  const status = useRef<HTMLElement>(null);
  const equity = useRef<HTMLElement>(null);
  const drawn = useRef(-1);

  useStory((s) => {
    const p = s.p[act];
    if (Math.abs(p - drawn.current) < 0.0004) return;
    drawn.current = p;
    const until = lerp(0.1, 1, p);
    const points = Array.from({ length: 91 }, (_, i) => ({ x: (i / 90) * until * W, v: prices(clamp01(((i / 90) * until - 0.1) / 0.9)) }));
    for (const l of lines) paths.current[l]?.setAttribute("d", points.map((q, i) => `${i ? "L" : "M"}${q.x.toFixed(1)} ${y(q.v[l]).toFixed(1)}`).join(""));
    const now = prices(p);
    for (const l of lines) set(values.current[l] ?? null, usd(now[l], 0));
    const eq = Math.max(0, COLLATERAL + now.mark - ENTRY);
    const dead = eq < now.mark * MAINTENANCE;
    set(equity.current, usd(eq, 0));
    set(status.current, dead ? "Liquidated" : "Position open");
    root.current?.classList.toggle("is-dead", dead);
  });

  return (
    <div className="hud price-panel" ref={root}>
      <div className="hud-head">
        <b className="status" ref={status}>
          Position open
        </b>
        <span>
          equity <b ref={equity}>$150</b>
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
        <line className="liq" x1="0" x2={W} y1={y(LIQ_PRICE)} y2={y(LIQ_PRICE)} />
        {lines.map((l) => (
          <path key={l} className={`line line-${l}`} ref={(el) => void (paths.current[l] = el)} />
        ))}
      </svg>
      <span className="liq-label" style={{ top: `calc(var(--head) + var(--chart) * ${y(LIQ_PRICE) / H})` }}>
        liquidation {usd(LIQ_PRICE, 0)}
      </span>
      <div className="hud-keys">
        {lines.map((l) => (
          <span key={l} className={`k-${l}`}>
            <i className={`key key-${l}`} />
            {NAMES[l]}
            <b ref={(el) => void (values.current[l] = el)}>$1,800</b>
          </span>
        ))}
      </div>
    </div>
  );
}

export const GlitchAlonePanel = () => <PricePanel act={1} prices={glitchAlone} lines={["oracle"]} />;
export const GlitchOfThreePanel = () => <PricePanel act={2} prices={glitchOfThree} lines={["oracle", "mid", "last", "mark"]} />;
export const RealFallPanel = () => <PricePanel act={3} prices={realFall} lines={["oracle", "mid", "last", "mark"]} />;

/** The gold book as a ladder. The sizes are the stacks you see in 3D. */
export function LadderPanel() {
  const root = useRef<HTMLDivElement>(null);
  const trade = useRef<HTMLElement>(null);
  const { bids, asks } = BOOK_LEVELS.gold;
  useStory((s) => {
    root.current?.style.setProperty("--in", s.stacks.toFixed(3));
    root.current?.style.setProperty("--fill", s.fill.toFixed(3));
    set(trade.current, s.fill > 0.9 ? "Filled 1 oz at $1,801" : s.fill > 0.02 ? "Matching…" : "Best bid $1,800 · best ask $1,801");
  });
  const side = (sizes: number[], name: "bid" | "ask") => (
    <ol className={`ladder-${name}`}>
      {sizes.slice(0, 4).map((n, i) => (
        <li key={i} style={{ "--size": n / 8, "--i": i } as React.CSSProperties}>
          <span>{usd(name === "bid" ? 1800 - i : 1801 + i, 0)}</span>
          <span>{n} oz</span>
        </li>
      ))}
    </ol>
  );
  return (
    <div className="hud ladder-panel" ref={root}>
      <div className="hud-head">
        <span>Buyers</span>
        <b ref={trade} />
        <span>Sellers</span>
      </div>
      <div className="ladder">
        {side(bids, "bid")}
        {side(asks, "ask")}
      </div>
    </div>
  );
}

/** Trading changes the number on the rollup; the USDC in the vault does not move. */
export function VaultPanel() {
  const balance = useRef<HTMLElement>(null);
  const vault = useRef<HTMLElement>(null);
  useStory((s) => {
    const p = s.p[6];
    set(vault.current, usd(COLLATERAL * ramp(s.coins, 0.1, 0.6)));
    const traded = p < 0.7 ? 0 : 21 * ramp(p, 0.7, 0.78) - 13 * ramp(p, 0.8, 0.88) + 9 * ramp(p, 0.9, 0.98);
    set(balance.current, usd(COLLATERAL * ramp(s.coins, 0.1, 0.6) + traded));
  });
  return (
    <div className="hud vault-panel">
      <div>
        <span>USDC in the vault, on Solana</span>
        <b ref={vault}>$0.00</b>
        <small>Moves only when you deposit or withdraw</small>
      </div>
      <div>
        <span>Your balance, on MagicBlock</span>
        <b ref={balance}>$0.00</b>
        <small>Changes with every trade</small>
      </div>
    </div>
  );
}

const PRESETS = [
  { label: "Oracle glitch", to: { oracle: 1650, mid: 1800, last: 1801 } },
  { label: "Real crash", to: { oracle: 1690, mid: 1692, last: 1688 } },
  { label: "Reset", to: { oracle: 1800, mid: 1800, last: 1801 } },
];
const KNOBS = [
  { key: "oracle", name: "Oracle" },
  { key: "mid", name: "Book" },
  { key: "last", name: "Last trade" },
] as const;

/** The visitor moves the three prices; the columns in the 3D scene follow (see `sliders` in story.ts). */
export function TryPanel() {
  const [v, setV] = useState({ ...sliders });
  const change = (next: typeof v) => {
    Object.assign(sliders, next);
    setV(next);
  };
  const verdict = (mark: number) => (COLLATERAL + mark - ENTRY < mark * MAINTENANCE ? "Liquidated" : "Safe");
  const naive = verdict(v.oracle);
  const ours = verdict(median(v.oracle, v.mid, v.last));
  return (
    <div className="hud try-panel">
      {KNOBS.map(({ key, name }) => (
        <label key={key} className={`knob knob-${key}`}>
          <span>{name}</span>
          <input
            type="range"
            min={1620}
            max={1880}
            value={v[key]}
            style={{ "--at": (v[key] - 1620) / 260 } as React.CSSProperties}
            onChange={(e) => change({ ...v, [key]: Number(e.target.value) })}
          />
          <b>{usd(v[key], 0)}</b>
        </label>
      ))}
      <div className="presets">
        {PRESETS.map((p) => (
          <button key={p.label} onClick={() => change(p.to)}>
            {p.label}
          </button>
        ))}
      </div>
      <div className="verdicts" aria-live="polite">
        <span className={naive === "Safe" ? "is-safe" : "is-liq"}>
          Oracle-only exchange <b>{naive}</b>
        </span>
        <span className={ours === "Safe" ? "is-safe" : "is-liq"}>
          Wickproof <b>{ours}</b>
        </span>
      </div>
    </div>
  );
}

const STEPS = [
  { title: "Deposit USDC", text: "It goes into the market's vault on Solana." },
  { title: "Move onto MagicBlock", text: "Your trading account moves to the rollup, in the same transaction." },
  { title: "Trade", text: "Buy to go long, sell to go short. The best price fills first." },
  { title: "Stay safe", text: "Only the middle of three fresh prices can liquidate you." },
  { title: "Withdraw", text: "Close up, move back to Solana and take your USDC out." },
];

/** Five steps; the one you have scrolled to is open. */
export function StepsList() {
  const root = useRef<HTMLOListElement>(null);
  const open = useRef(-1);
  useStory((s) => {
    const now = Math.min(STEPS.length - 1, Math.floor(s.p[7] * STEPS.length));
    if (now === open.current || !root.current) return;
    open.current = now;
    [...root.current.children].forEach((li, i) => {
      li.classList.toggle("is-open", i === now);
      li.classList.toggle("is-done", i < now);
    });
  });
  return (
    <ol className="steps" ref={root}>
      {STEPS.map((s) => (
        <li key={s.title}>
          <b>{s.title}</b>
          <div>
            <p>{s.text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
