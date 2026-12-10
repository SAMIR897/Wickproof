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
  {
    slug: "take-profit-stop-loss",
    group: "Trading",
    title: "Take profit and stop loss",
    intro: "Close a position by itself when the mark price reaches a level you choose.",
    body: `
## Set them
Tick **Take profit / stop loss** when you send a market order. For an open position, press **Edit** in the positions table.

| | Long | Short |
| --- | --- | --- |
| Take profit | above the mark price | below the mark price |
| Stop loss | below the mark price | above the mark price |

## What happens when one is reached
The whole position closes against the order book. Your resting orders in that market are cancelled, and both levels are cleared.

## They follow the mark price
A single wrong oracle price can't trigger your stop, for the same reason it can't liquidate you.

> The levels are stored on chain, but someone has to send the closing transaction. Anyone may. Our keeper checks every second while it is running. In a fast market the fill can be worse than your level.
`,
  },
  {
    slug: "money",
    group: "Trading",
    title: "Wallet and money",
    intro: "Where your USDC sits, how it moves, and what the trading key can and can't do.",
    body: `
## Where your money is
Your USDC sits in the market's vault on Solana. It never moves to MagicBlock. Only your balance is tracked there while you trade.

## Deposit and withdraw
To add or take out money, your account first goes back to Solana. The app does that for you in a few seconds. It needs no open position and no resting orders in that market.

## Trading without popups
With a wallet extension, your first deposit also approves a **trading key**. It is kept in your browser and signs your orders for 7 days, so the wallet doesn't ask every time.

| The trading key can | Only your wallet can |
| --- | --- |
| Place and cancel orders | Withdraw |
| Set a take profit or stop loss | Approve a new trading key |
| Move your account back to Solana | Deposit |

> Someone who steals the trading key can't take your money out, but they could make bad trades with it. Don't use a shared computer.

## The browser wallet
The browser wallet is a full wallet stored in this browser. Clearing the browser's data deletes it, and nobody can bring it back. Use it for test money only.
`,
  },
  {
    slug: "markets",
    group: "Trading",
    title: "Markets",
    intro: "The two markets and their rules, read live from the chain.",
    body: `
## Live now
{{markets}}

## Rules
| | XAU-PERP | XAG-PERP |
| --- | --- | --- |
| Metal | Gold | Silver |
| Size is in | ounces | ounces |
| Largest leverage | ${lev} | ${lev} |
| Margin to open | ${open} | ${open} |
| Margin to keep | ${keep} | ${keep} |
| Liquidation penalty | ${penalty} | ${penalty} |
| Furthest order from the oracle | ${band} | ${band} |
| Oldest oracle price accepted | ${SETTINGS.maxPriceAgeSecs} seconds | ${SETTINGS.maxPriceAgeSecs} seconds |
| Smallest size | 0.001 oz | 0.001 oz |

## Where the prices come from
The oracle is Pyth's real gold and silver price. It stands still on weekends, when metal markets are closed.

Our quoting bot follows the gold and silver perpetuals on Hyperliquid, which are open all week. It also moves its quotes a little at random, about 0.02%, so this test market is never frozen.

## The bots
Devnet has few real traders, so our bots keep the markets moving. One quotes both sides of each book, three send small random orders, and one runs liquidations and stops. Their orders are real transactions on MagicBlock, but the volume is not real demand.

## The chart
The chart draws our own mark price. The faded part is from before our market opened and shows Hyperliquid's price instead.
`,
  },
  {
    slug: "architecture",
    group: "Under the hood",
    title: "How it works",
    intro: "One Solana program that runs in two places: Solana keeps the money, MagicBlock runs the trading.",
    body: `
{{flow}}

## Two chains, one program
| | Solana | MagicBlock |
| --- | --- | --- |
| Holds | The USDC vaults | The markets, order books and trading accounts |
| Runs | Deposits and withdrawals | Orders, liquidations, stops |
| Speed | Under a second | Milliseconds, plus the trip to the server |
| Cost | A small network fee | Nothing |

MagicBlock calls its chain an Ephemeral Rollup. An account is lent to it ("delegated"), changes there at high speed, and is written back to Solana when it returns. The same program code runs on both sides.

## The life of an order
1. The app reads the order book and lists the traders your order would meet.
2. Your trading key signs, and the order goes straight to MagicBlock.
3. The program checks the signer, the oracle's age, the price band and your margin.
4. It fills against the best waiting orders, updates both traders, and stores the last trade price.
5. What is left of a limit order goes on the book.

All of it happens in one transaction. Either everything is applied or nothing is.

## Live data
The page gets prices, books and trades from MagicBlock over a websocket. A small server keeps the chart history, the 24-hour numbers and the faucet. Trading doesn't depend on that server.
`,
  },
  {
    slug: "program",
    group: "Under the hood",
    title: "Program reference",
    intro: "Addresses, instructions and accounts of the on-chain program.",
    body: `
## Addresses
{{addresses}}

## Instructions
| Instruction | Runs on | Who | What it does |
| --- | --- | --- | --- |
| \`initialize_market\` | Solana | Admin | Creates a market, its book and its vault |
| \`delegate_market\` | Solana | Admin | Moves a market and its book to MagicBlock |
| \`deposit\` | Solana | Trader | Puts USDC in the vault |
| \`set_session\` | Both | Trader | Approves a trading key for up to 7 days |
| \`delegate_trader\` | Solana | Trader | Moves your account to MagicBlock |
| \`place_order\` | MagicBlock | Trader or key | Limit, post-only, market or close |
| \`cancel_order\` | MagicBlock | Trader or key | Cancels one resting order |
| \`set_triggers\` | MagicBlock | Trader or key | Sets take profit and stop loss |
| \`execute_trigger\` | MagicBlock | Anyone | Closes a position that reached a level |
| \`liquidate\` | MagicBlock | Any trader | Takes over an unhealthy position |
| \`undelegate_trader\` | MagicBlock | Trader or key | Moves your account back to Solana |
| \`withdraw\` | Solana | Trader | Takes USDC out of the vault |

## Accounts
| Account | What it holds |
| --- | --- |
| Market | Rules, oracle feed, last trade price, bad debt |
| Order book | Up to 32 bids and 32 asks, best price first |
| Trader account | Collateral, position, entry price, resting orders, stops, trading key |
| Vault | The market's USDC. Only the program can move it. |

## Units
Prices and USDC are whole numbers with 6 decimals. Sizes are in lots of 0.001 oz. A long position is positive and a short one is negative.
`,
  },
  {
    slug: "client",
    group: "Under the hood",
    title: "TypeScript client",
    intro: "Trade from a script with the same client the app uses.",
    body: `
## Set up
The client is \`app/src/chain/wickproof.ts\`. Run scripts with \`npx tsx\` from the project folder.

\`\`\`ts
import { Keypair } from "@solana/web3.js";
import { MARKETS, USDC_MINT } from "./app/src/chain/config";
import { WickproofClient } from "./app/src/chain/wickproof";

const gold = MARKETS[0];
const client = new WickproofClient(myKeypair); // a Keypair with devnet SOL and test USDC
\`\`\`

## Read the market
\`\`\`ts
const book = await client.book(gold);          // { bids, asks }, best price first
const oracle = await client.oraclePrice(gold); // { price, publishTime }
\`\`\`

## Trade
Sizes are in lots, so 500 is 0.5 oz.

\`\`\`ts
await client.depositAndDelegate(gold, USDC_MINT, 1000);

// market order: the price is the worst one you accept
await client.placeOrder(gold, "buy", book.asks[0].price * 1.005, 500, "market");

await client.setTriggers(gold, 4000, 3600);    // take profit, stop loss (0 = none)
await client.placeOrder(gold, "sell", book.bids[0].price * 0.995, 500, "close");
\`\`\`

## Withdraw
\`\`\`ts
await client.undelegate(gold);
await client.waitUntilOnSolana(gold);
await client.withdraw(gold, USDC_MINT, 1000);
\`\`\`

A refused transaction throws an error with the program's [reason](/docs/errors).
`,
  },
  {
    slug: "errors",
    group: "Under the hood",
    title: "Errors",
    intro: "Every reason the program can refuse a transaction.",
    body: `
## All errors
{{errors}}
`,
  },
  {
    slug: "run",
    group: "Under the hood",
    title: "Run it yourself",
    intro: "Start the app against devnet, or run both chains on your own computer.",
    body: `
## Against devnet
You need Node 22 or newer.

\`\`\`
npm install
npm run dev     # the app, on http://localhost:5173
\`\`\`

The bots, chart history and faucet already run on our server. To use your own RPC, put it in a file called \`.env.local\`:

\`\`\`
VITE_BASE_RPC=https://your-devnet-rpc
\`\`\`

## Everything on your computer
You also need Rust, Anchor 1.1.2, the Solana CLI and Agave 4.3.0.

\`\`\`
npm run build:localnet
npm run local          # Solana, MagicBlock, setup and bots
npm run dev:localnet   # the app against the local chains
\`\`\`

Every start is a fresh chain with test prices.

## Tests
\`\`\`
npm run test:program   # the program's math, book and oracle
npm run e2e            # the rules, checked on the running local chains
\`\`\`
`,
  },
  {
    slug: "limits",
    group: "Help",
    title: "What it doesn't do yet",
    intro: "Wickproof is a student project on devnet. These parts are missing.",
    body: `
## Missing features
- **Funding rate.** The price stays near the oracle because of the ${band} price band and the quoting bot, not because one side pays the other.
- **Adding money to an open position.** Close it first, then deposit.
- **An insurance fund.** Bad debt is recorded, but nothing pays for it.

## Not ready for real money
The code has not been audited. It runs on devnet only.
`,
  },
  {
    slug: "faq",
    group: "Help",
    title: "Questions",
    intro: "Short answers to what people ask most.",
    body: `
## Is this real money?
No. SOL and USDC here are devnet test tokens with no value.

## Why can't I withdraw?
You have an open position or a resting order in that market. Close the position, cancel the orders, and try again.

## Why was my order refused?
The message says why. The usual reasons are too little margin, a price more than ${band} from the oracle, or an order that would meet your own. See all [errors](/docs/errors).

## "Nothing on the book at that price"
No order was waiting within the price you accept. Try a smaller size, or use a limit order.

## The oracle price doesn't move
Metal markets close on weekends, and the Pyth price stands still until they open. The book and the trades keep moving.

## My wallet doesn't show the right balance
Switch the wallet to devnet. Your trading balance is inside Wickproof, so the wallet only shows what you haven't deposited.

## I lost my browser wallet
It lived only in that browser. Make a new one and get new test money.
`,
  },
  {
    slug: "words",
    group: "Help",
    title: "Words",
    intro: "The trading words on this site, in plain language.",
    body: `
## Trading
| Word | Meaning |
| --- | --- |
| Perpetual (perp) | A bet on a price that never expires |
| Long | You gain when the price goes up |
| Short | You gain when the price goes down |
| Collateral | The USDC you put in to cover losses |
| Margin | The part of your collateral a position needs |
| Leverage | Position value compared with your own money |
| Entry price | The average price you got in at |
| Open interest | The value of all open long positions |

## The order book
| Word | Meaning |
| --- | --- |
| Bid | Someone waiting to buy |
| Ask | Someone waiting to sell |
| Spread | The gap between the best bid and the best ask |
| Maker | The trader whose order was waiting |
| Taker | The trader who filled it |

## Prices
| Word | Meaning |
| --- | --- |
| Oracle | A service that puts outside prices on chain |
| Mark price | The price used for profit and liquidation |
| Wick | A short spike on a price chart |
`,
  },
];

export const slugOf = (heading: string) => heading.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const pathOf = (p: Page) => (p.slug ? `/docs/${p.slug}` : "/docs");
