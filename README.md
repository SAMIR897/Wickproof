# Wickproof

**Gold and silver perpetuals on Solana, where one wrong price can't liquidate you.**

**A Turbin3 project.** Capstone of the Turbin3 Builders Cohort, by Ansh Verma, Samir Kumar and Prateek Rastogi.

Live on Solana devnet with test money: **https://wickproof.vercel.app** (user guide at [/docs](https://wickproof.vercel.app/docs))

## The idea

Most perpetual exchanges liquidate on one oracle price, so one bad print can close a healthy position. Wickproof uses the **middle of three prices**:

1. the Pyth oracle
2. the midpoint of our own order book
3. the last trade

Gold is really at $1,800 and the oracle glitches to $1,700. The book says $1,800 and the last trade was $1,801, so the mark price stays at $1,800 and nobody is liquidated. When gold really falls, all three fall together and liquidation works as usual.

## How it works

USDC stays in a vault on Solana. Trading runs on an on-chain order book on a MagicBlock Ephemeral Rollup, where orders are fast and free.

1. **Deposit** USDC on Solana (IX-03).
2. **Move your account** onto MagicBlock (IX-04).
3. **Trade** with up to 10x leverage (IX-05, IX-06). Best price first, then oldest first, up to 8 fills per order.
4. **Move back** to Solana when you have no position and no orders (IX-08).
5. **Withdraw** (IX-09).

| Setting | Value |
|---|---|
| Initial margin | 10% (10x) |
| Maintenance margin | 5% |
| Liquidation penalty | 1%, paid to the liquidator |
| Price band | orders within 2% of the oracle |
| Oracle age | 60 seconds at most |
| Order book | 32 orders per side |

Anyone can liquidate an unhealthy account (IX-07). They take over the position at the mark price. If the loss is bigger than the collateral, the rest is recorded openly as `bad_debt` on the market.

## Team

| | Part | Use cases | Instructions |
|---|---|---|---|
| **Ansh Verma** | order book and MagicBlock | UC-02, 04, 05, 06, 08 | IX-02, 04, 05, 06, 08 |
| **Samir Kumar** | mark price and liquidation | UC-07 | IX-07 |
| **Prateek Rastogi** | markets, deposits and withdrawals | UC-01, 03, 09 | IX-01, 03, 09 |

The code follows our program specification (50 requirements, `REQ-01` to `REQ-50`), plus the additions listed under "Differences from the spec".

## Run the app on devnet

You need Node 22 or newer.

```bash
npm install
npm run dev             # http://localhost:5173
```

The bots, chart history and faucet already run on Cloudflare, so this is all you need. To use your own RPC, put `VITE_BASE_RPC=https://your-devnet-rpc` in `.env.local` (git ignores it). That address ends up in the browser, so use a key that only works for devnet.

## The bots and the API

`worker/` is one Cloudflare Worker with a Durable Object. It runs the market maker, three random traders and the keeper (liquidations, take profits, stop losses), and serves candles, stats, trades and the faucet. While someone has the app open it trades all the time. Otherwise it wakes up once a minute for ten seconds, which keeps it inside Cloudflare's free plan.

```bash
npm run deploy:bots     # fund the faucet wallet, then deploy the worker
```

This needs `npx wrangler login`, the admin key in `~/.config/solana/wickproof-devnet.json` and the bot keys in `keys/devnet-*.json`. The admin key is never uploaded. A new version starts once the old one goes quiet, so close the app for a few minutes after a deploy.

The site is on Vercel, and `vercel.json` sends `/api` to the worker. Deploy with `npx vercel deploy --prod`.

## Deploy to devnet

The program is live on devnet at `3uYwfc8iU6C2BrEnormhc7DCLwHEg9vPW37WsEid8HcP`.

To deploy it again you need Rust, Anchor 1.1.2, Agave 4.3.0 (`agave-install init 4.3.0`) and about 2 devnet SOL in the admin wallet. Devnet only accepts programs built as SBPF v3, which older tools can't make.

```bash
npm run build:program   # devnet build + IDL
npm run deploy:devnet   # deploy or upgrade, then create the markets and the bot accounts
```

`npm run setup` can run again at any time. It skips what already exists.

## Run everything locally

You need the same tools as for a deploy.

```bash
npm run build:localnet
npm run local           # Solana + MagicBlock + setup + bots (Ctrl+C stops all)
npm run dev:localnet    # the app against the local chains
```

Every start is a fresh chain. The local ledger grows about 25 MB a minute, and the script warns at 3 GB.

## Tests

```bash
npm run test:program    # 16 Rust tests: math, book, oracle
npm run e2e             # 23 checks on the running local chains
npm run peek            # print both books and prices
```

## How the code is laid out

Program, in `programs/wickproof/src/`:

| File | What it is | Spec |
|---|---|---|
| `state.rs` | Market, OrderBook, TraderAccount | 1.8 |
| `math.rs` | mark price, profit, margin, fills (pure functions) | REQ-16..19, 27, 29..36 |
| `oracle.rs` | reads the Pyth price account | REQ-21, 30, 50 |
| `book.rs` | sorted book: insert, remove, find | REQ-11..13, 23, 35 |
| `errors.rs` | one named error per refusal | |
| `instructions/initialize_market.rs` | IX-01 create market, book, vault | REQ-01..03, 50 |
| `instructions/delegate_market.rs` | IX-02 move market and book to MagicBlock | REQ-04, 05 |
| `instructions/deposit.rs` | IX-03 deposit USDC | REQ-06, 07 |
| `instructions/delegate_trader.rs` | IX-04 move account to MagicBlock | REQ-08, 09 |
| `instructions/place_order.rs` | IX-05 orders and matching | REQ-10..23 |
| `instructions/cancel_order.rs` | IX-06 cancel | REQ-24..26 |
| `instructions/liquidate.rs` | IX-07 liquidation | REQ-28..36 |
| `instructions/undelegate_trader.rs` | IX-08 move account back to Solana | REQ-37..40 |
| `instructions/withdraw.rs` | IX-09 withdraw | REQ-41..44 |
| `instructions/triggers.rs` | take profit and stop loss | added |
| `instructions/set_session.rs` | approve a trading key | added |
| `instructions/test_oracle.rs` | localnet only: stands in for Pyth | |

App, in `app/src/`:

| Folder | What it is |
|---|---|
| `chain/` | cluster settings, IDL, and `wickproof.ts`: one function per instruction |
| `wallet/` | wallet connection, faucets, deposit and withdraw |
| `trade/` | the trading page |
| `docs/` | the user guide |
| `landing/` | the 3D landing page |
| `lib/` | live data, number formats, the same margin math as the program |

Scripts, in `scripts/`:

| File | What it is |
|---|---|
| `build.sh`, `deploy-devnet.sh`, `setup.ts` | build, deploy, create the markets and the bots |
| `strategy.ts` | what the bots decide to do |
| `history.ts` | candles and 24h stats |
| `bots.ts`, `server.ts` | run both on your computer (local chains) |
| `fund-faucet.ts`, `deploy-bots.sh` | put them on Cloudflare (`worker/`) |
| `localnet.sh`, `e2e.ts` | the local chains and the end-to-end test |

## Differences from the spec

1. **Vault authority.** The spec says the market PDA owns the vault. Here the vault PDA `["vault", market]` is its own authority, so a withdrawal doesn't need the market, which lives on MagicBlock.
2. **Order types.** `place_order` takes a kind: limit, post-only, market, or close. The spec only had limit.
3. **Take profit and stop loss.** `set_triggers` stores them and anyone can call `execute_trigger`. They use the mark price.
4. **Trading key.** `set_session` lets a key in the browser sign orders for up to 7 days. It can't withdraw.
5. **Price decimals.** Each market stores how many decimals its feed uses. MagicBlock's silver feed reports the wrong number in its own account.
6. **Test oracle.** Only the localnet build can create test price accounts. The devnet build refuses them.

## Good to know

- Most orders come from our bots. The volume is not real demand.
- Pyth's gold and silver prices stop on weekends. The market maker follows the gold and silver perpetuals on Hyperliquid, which trade all week, with a small random drift (about 0.02%).
- There is no funding rate, no insurance fund, and no adding collateral while a position is open.
- The code is not audited. Devnet only.
- Never commit anything from `keys/` except `program-localnet.json`, which is for localnet only.
