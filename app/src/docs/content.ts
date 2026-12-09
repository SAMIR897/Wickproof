// The text of the docs, one string per page, in a small part of Markdown (see Markdown.tsx):
//   ## heading   paragraphs   - list   1. list   | table |   ``` code   > note   **bold**   `code`
//   [text](/docs/page)   {{widget}} = a live component from widgets.tsx
// Search reads these strings too, so everything written here can be found.
import { SETTINGS } from "../chain/config";

const pct = (bps: number) => `${bps / 100}%`;
const open = pct(SETTINGS.initialMarginBps);
const keep = pct(SETTINGS.maintenanceMarginBps);
const penalty = pct(SETTINGS.liquidationPenaltyBps);
const band = pct(SETTINGS.priceBandBps);
const lev = `${10_000 / SETTINGS.initialMarginBps}×`;

export type Page = { slug: string; group: string; title: string; intro: string; body: string };

export const PAGES: Page[] = [
  {
    slug: "",
    group: "Start",
    title: "Overview",
    intro: "Wickproof is a place to trade gold and silver perpetuals on Solana. A position is closed by force only when the middle of three prices says so, so one wrong price is never enough.",
    body: `
{{three}}

## Why it exists
Many perpetual exchanges trust one price feed. If that feed shows a wrong price for a second, healthy positions are liquidated, and the money doesn't come back. Traders call that a wick.

Wickproof takes the middle of three prices: the oracle, the order book and the last trade. If one of them breaks, the other two outvote it.

## Where to go next
{{cards}}

> Wickproof runs on Solana devnet with test money. Nothing here has real value, and the code has not been audited.
`,
  },
  {
    slug: "quickstart",
    group: "Start",
    title: "Quickstart",
    intro: "From nothing to your first trade. You don't need a wallet extension or real money.",
    body: `
## 1. Connect a wallet
Open the [trading page](/trade) and press **Connect wallet**.

- **Phantom, Solflare or another Solana wallet:** switch it to devnet first.
- **Browser wallet:** a test key saved in this browser. It is the fastest way to try Wickproof.

## 2. Get test money
Press **Get SOL**. Devnet SOL pays Solana's network fees. Then press **Get 10,000** for test USDC, which you trade with.

> If the faucets are out of SOL, [faucet.solana.com](https://faucet.solana.com) gives some too.

## 3. Deposit
Choose an amount and press **Deposit and trade**. You approve one transaction. It puts the USDC in the vault and moves your account to MagicBlock, where trading happens.

## 4. Place an order
1. Pick **Long** if you think the price goes up, or **Short** if you think it goes down.
2. Type a size in ounces, or drag the slider.
3. Check the liquidation price under the button.
4. Send the order. It fills at the best prices on the book.

## 5. Close it
Your position appears under the chart. Press **Close** to leave it, or **Half** to close part of it. Profit or loss goes straight to your collateral.

## 6. Withdraw
Press **Deposit / withdraw**, choose **Withdraw**, and send the USDC back to your wallet. You need to close your position and cancel your orders in that market first.
`,
  },
  {
    slug: "orders",
    group: "Trading",
    title: "Orders",
    intro: "Four kinds of orders, all matched on chain against one order book per market.",
    body: `
## Kinds of orders
| Order | What it does |
| --- | --- |
| Market | Fills right away at the best prices on the book, up to 0.5% worse than the best one. Whatever can't fill is dropped. |
| Limit | Fills at your price or better. The rest waits on the book until someone takes it or you cancel. |
| Post-only | A limit order that only waits. It is refused if any of it would fill right away. |
| Close | A market order that can only shrink your position. It works even when you have no spare margin. |

## Who fills first
The best price fills first. At the same price, the oldest order fills first. You always get the price of the order that was already waiting.

## Limits on an order
- The price must be within ${band} of the oracle, so a typing mistake can't fill far away.
- One order fills at most 8 others. The unfilled rest of a limit order is then dropped instead of waiting.
- Each side of the book holds 32 orders.
- The smallest size is 0.001 oz.
- You can't trade with yourself. An order that would meet your own is refused.

## Fees
There are no trading fees. Orders on MagicBlock cost no gas. You only pay Solana's network fee when you deposit or withdraw.

## Cancel an order
Open **Open orders** under the chart and press **Cancel**. The margin it held is free again at once.
`,
  },
  {
    slug: "mark-price",
    group: "Trading",
    title: "The mark price",
    intro: "Profit, loss and liquidation all use the mark price. It is the middle one of three prices.",
    body: `
{{three}}

## The three prices
- **Oracle:** the Pyth price of the metal.
- **Book:** halfway between the best bid and the best ask.
- **Last trade:** the price of the latest fill.

## Why the middle one
Sort the three and take the one in the middle. A single price can go as wrong as it likes, and it still can't drag the mark past the other two.

| | Oracle | Book | Last trade | Mark |
| --- | --- | --- | --- | --- |
| A normal moment | $1,800 | $1,801 | $1,799 | **$1,800** |
| The oracle breaks | $1,500 | $1,801 | $1,799 | **$1,799** |
| Gold really falls | $1,700 | $1,702 | $1,698 | **$1,700** |

## When a price is missing
If one side of the book is empty, or nothing has traded yet, the oracle stands in for the missing price.

> A thin book gives less protection. With an empty book and no trades, the mark is just the oracle.

## When the oracle is old
Orders and liquidations are refused when the oracle price is older than ${SETTINGS.maxPriceAgeSecs} seconds.

## See it live
On the trading page, the **Three prices** view next to the chart draws the oracle, the book, the last trade and the mark together.
`,
  },
  {
    slug: "margin",
    group: "Trading",
    title: "Margin and leverage",
    intro: `You need ${open} of a position's value to open it. That is up to ${lev} leverage.`,
    body: `
## The formulas
\`\`\`
position value = size × mark price
profit or loss = size × (mark price − entry price)     the other way round for a short
equity         = collateral + profit or loss
leverage       = position value ÷ equity
\`\`\`

## Example
You deposit 1,000 USDC and go long 2 oz of gold at $3,700. The position is worth $7,400, so your leverage is 7.4×. If gold rises to $3,750, you make 2 × $50 = $100.

## Resting orders count too
The program checks your margin as if all your resting orders had filled. An order that fills later can never leave you short of margin.

## Gold and silver are separate
Each market has its own account and its own collateral. A loss in gold never touches your silver account.

## Adding to a position
Adding to a position averages the entry price by size. Closing part of it keeps the entry price and moves that part of the profit or loss into your collateral.
`,
  },
  {
    slug: "liquidation",
    group: "Trading",
    title: "Liquidation",
    intro: `A position can be liquidated when its equity falls below ${keep} of its value at the mark price.`,
    body: `
## Try it
{{calculator}}

## What happens
1. Your equity falls below ${keep} of the position's value, at the mark price.
2. Another trader sends the liquidation. Anyone can, and our keeper checks every second.
3. They take over your whole position at the mark price.
4. You pay them a ${penalty} penalty from your collateral. What is left stays yours.

Your resting orders in that market are cancelled at the same time.

## One bad price is not enough
You are long 1 oz from $1,800 with 150 USDC, so your liquidation price is about $1,736.84.

| What happens | Mark | Result |
| --- | --- | --- |
| The oracle alone says $1,650 | about $1,800 | Nothing |
| Gold really falls to $1,700 | $1,700 | Equity is 50 USDC, below the 85 USDC needed. Liquidated. |

## Bad debt
In a very fast fall, the loss can be bigger than the collateral. The program records the difference on the market as bad debt. There is no insurance fund yet to pay for it.

## How to avoid it
- Use less leverage.
- Set a [stop loss](/docs/take-profit-stop-loss).
- Watch the **Liquidation risk** bar next to the order form.
`,
  },
];

export const slugOf = (heading: string) => heading.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const pathOf = (p: Page) => (p.slug ? `/docs/${p.slug}` : "/docs");
