// The scroll story as plain numbers. Landing.tsx turns the scroll position into act progress,
// tell() turns that into prices and poses, and both the 3D world and the panels read the result.
import { median } from "../lib/math";

export const ACTS = ["hero", "melt", "three", "fall", "try", "book", "vault", "steps", "end"] as const;

/** Example position used everywhere on the page: long 1 oz at $1,800 with 150 USDC. */
export const ENTRY = 1800;
export const COLLATERAL = 150;
export const MAINTENANCE = 0.05;
/** Equity falls below 5% of the position's value here. */
export const LIQ_PRICE = (ENTRY - COLLATERAL) / (1 - MAINTENANCE);

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** 0 before a, 1 after b, smooth in between. */
export const ramp = (v: number, a: number, b: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export type Prices = { oracle: number; mid: number; last: number; mark: number };
const withMark = (oracle: number, mid: number, last: number): Prices => ({ oracle, mid, last, mark: median(oracle, mid, last) });
/** A little market noise so the lines look alive. Same input, same output. */
const jitter = (p: number, seed: number) => Math.sin(p * 41 + seed) * 1.6 + Math.sin(p * 97 + seed * 2.1) * 1.1;

/** Act 2: an exchange that only reads the oracle. The oracle is the mark. */
export function glitchAlone(p: number): Prices {
  const oracle = 1800 + jitter(p, 1) * (1 - ramp(p, 0.12, 0.2)) - 150 * ramp(p, 0.14, 0.36);
  return { oracle, mid: oracle, last: oracle, mark: oracle };
}
/** Act 3: the same glitch, with three prices. */
export const glitchOfThree = (p: number) =>
  withMark(1800 + jitter(p, 1) * (1 - ramp(p, 0.2, 0.3)) - 150 * ramp(p, 0.26, 0.48), 1800 + jitter(p, 2.4), 1801 + jitter(p, 4.2));
/** Act 4: a real fall, so all three go down. */
export const realFall = (p: number) =>
  withMark(
    1800 + jitter(p, 1) - 110 * ramp(p, 0.1, 0.58),
    1800 + jitter(p, 2.4) - 108 * ramp(p, 0.13, 0.62),
    1801 + jitter(p, 4.2) - 113 * ramp(p, 0.16, 0.66),
  );

export type Progress = {
  /** How far through each act's pinned part, 0..1. */
  p: number[];
  /** How far through the hand-over to the next act, 0..1. */
  x: number[];
  /** Both as one number: act i is pinned from 2i to 2i+1 and hands over until 2i+2. */
  t: number;
};

/** The three sliders in the "try it" act. The 3D columns follow them. */
export const sliders = { oracle: 1800, mid: 1800, last: 1801 };
const eased = { ...sliders };
/** Called once a frame so the columns glide to where the sliders are. */
export function easeSliders(follow: number) {
  for (const k of ["oracle", "mid", "last"] as const) eased[k] += (sliders[k] - eased[k]) * follow;
}

export type Story = Progress & {
  prices: Prices; // what the three columns show
  melt: number; // 0 solid bar, 1 puddle
  glow: number; // red heat on a bar that is still solid
  columns: number; // 0 under the floor, 1 fully up
  gone: number; // the bar and columns leave before the order book
  stacks: number; // the order book drops in
  fill: number; // best bid and best ask meet
  door: number; // vault door, 0 shut, 1 open
  coins: number; // USDC flying in
  payout: number; // some USDC flying back out
  finale: number; // the bars inside the vault
  outro: number; // the bars in front of the closed vault
};

export function tell({ p, x, t }: Progress): Story {
  const [, melt, three, fall, , book, vault, steps] = p;
  let prices: Prices;
  if (p[3] <= 0) {
    const g = glitchOfThree(three);
    prices = withMark(lerp(g.oracle, 1800, ramp(x[2], 0.1, 0.8)), g.mid, g.last);
  } else {
    const f = realFall(fall);
    const k = ramp(x[3], 0.1, 0.85);
    prices = withMark(lerp(f.oracle, eased.oracle, k), lerp(f.mid, eased.mid, k), lerp(f.last, eased.last, k));
  }
  const glow = ramp(LIQ_PRICE - prices.mark, 0, 30);
  return {
    p,
    x,
    t,
    prices,
    melt: ramp(melt, 0.26, 0.96) * (1 - ramp(x[1], 0, 0.7)) + 0.24 * ramp(LIQ_PRICE - prices.mark, 6, 46),
    glow,
    columns: ramp(x[1] + three, 0.6, 1.16),
    gone: ramp(x[4], 0, 0.55),
    stacks: clamp01(x[4] + book - 0.3),
    fill: ramp(book, 0.5, 0.82),
    door: ramp(vault, 0.02, 0.5) * (1 - ramp(x[7], 0.5, 0.98)),
    coins: clamp01((vault - 0.3) / 0.68),
    payout: clamp01((steps - 0.76) / 0.24),
    finale: ramp(x[6], 0.25, 0.95),
    outro: ramp(x[7], 0.35, 1),
  };
}
