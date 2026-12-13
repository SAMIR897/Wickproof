// Where everything lives, for the two setups:
//   devnet    the default. Real Solana devnet + MagicBlock's devnet rollup + real Pyth prices.
//   localnet  both chains on this computer, with test prices (npm run local). Used by the e2e test.
// Pick one with CLUSTER=localnet (scripts) or VITE_CLUSTER=localnet (app).
import { PublicKey } from "@solana/web3.js";
import devnet from "./devnet.json";
import local from "../local.json";

const env: Record<string, string | undefined> = (import.meta as any).env ?? process.env;
export const CLUSTER: "devnet" | "localnet" = (env.VITE_CLUSTER ?? env.CLUSTER) === "localnet" ? "localnet" : "devnet";
const onDevnet = CLUSTER === "devnet";

export const PROGRAM_ID = new PublicKey(onDevnet ? "3uYwfc8iU6C2BrEnormhc7DCLwHEg9vPW37WsEid8HcP" : "BAodFLwFWvuwccUj1B2bGXcweTLfVxEDzkb8zXKfg2Nk");

/** Solana (base layer): money, deposits, withdrawals. */
export const BASE_RPC = (onDevnet && env.VITE_BASE_RPC) || (onDevnet ? "https://api.devnet.solana.com" : "http://127.0.0.1:8899");
/** MagicBlock ephemeral rollup: the order book and trading. Devnet uses the Asia validator. */
export const ER_RPC = env.VITE_ER_RPC ?? (onDevnet ? "https://devnet-as.magicblock.app" : "http://127.0.0.1:7799");
/** Our own small server: candles, 24h stats, test USDC and SOL. On devnet it is a Cloudflare Worker
 * (worker/), and the hosted site reaches it through /api (vercel.json). */
export const HELPER_URL = env.VITE_HELPER_URL ?? (!onDevnet ? "http://127.0.0.1:8787" : env.PROD ? "/api" : "https://wickproof-bots.anshv784.workers.dev");

/** The identity of the MagicBlock validator behind ER_RPC. Accounts are delegated to it. */
export const ER_VALIDATOR = new PublicKey(onDevnet ? "MAS1Dt9qreoRMQ14YQuhg8UTZMMzDdKhmkZMECCzk57" : "mAGicPQYBMvcYveUZA5F5UNNwyHvfYh5xkLS2Fr1mev");
export const DELEGATION_PROGRAM = new PublicKey("DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh");
const PRICE_PROGRAM = new PublicKey("PriCems5tHihc6UDXDjzjeawomAwBduWMGAi8ZUjppd");

/** Our test USDC (made by scripts/setup.ts). It has no value. */
export const USDC_MINT = new PublicKey((onDevnet ? devnet : local).usdcMint);

export type MarketInfo = {
  symbol: "XAU" | "XAG";
  name: string; // on-chain name
  title: string;
  feedId: string; // the feed id written in the price account (hex)
  priceDecimals: number; // decimals of that price
  priceFeed?: PublicKey; // the Pyth price account on MagicBlock (localnet uses a test account)
  digits: number; // decimals shown in the app
  reference: string; // a 24/7 perp of the same metal; the market maker bot quotes around it
  startPrice: number; // localnet only: the test price walk starts here
};

/** Pyth Lazer feed -> its price account on MagicBlock's devnet. */
const lazer = (id: number) =>
  PublicKey.findProgramAddressSync([Buffer.from("price_feed"), Buffer.from("pyth-lazer"), Buffer.from(String(id))], PRICE_PROGRAM)[0];

export const MARKETS: MarketInfo[] = [
  {
    symbol: "XAU",
    name: "XAU-PERP",
    title: "Gold",
    feedId: onDevnet ? "7a63906152111de049df86c10876b403ad14b5a4cfdb371f204c25ef08569ce1" : "765d2ba906dbc32ca17cc11f5310a89e9ee1f6420508c63861f2f8ba4ee34bb2",
    priceDecimals: onDevnet ? 3 : 8,
    priceFeed: onDevnet ? lazer(346) : undefined,
    digits: 2,
    reference: "xyz:GOLD",
    startPrice: 1800,
  },
  {
    symbol: "XAG",
    name: "XAG-PERP",
    title: "Silver",
    feedId: onDevnet ? "c3bf41b0d95214682f59ce7fbc2285b0c024df25fcd9237a5e82e8084626aecd" : "f2fb02c32b055c805e7238d628e5e9dadef274376114eb1f012337cabe93871e",
    priceDecimals: onDevnet ? 5 : 8,
    priceFeed: onDevnet ? lazer(345) : undefined,
    digits: 3,
    reference: "xyz:SILVER",
    startPrice: 24,
  },
];

/** Market settings (spec section 1.7). */
export const SETTINGS = {
  initialMarginBps: 1000, // 10% -> up to 10x
  maintenanceMarginBps: 500, // 5%
  liquidationPenaltyBps: 100, // 1%
  priceBandBps: 200, // 2%
  maxPriceAgeSecs: 60,
};

/** 1 oz = 1,000 lots of 0.001 oz. Prices and USDC use 6 decimals. */
export const LOTS_PER_OZ = 1000;
export const DECIMALS = 1_000_000;

/** Link to a transaction or account. MagicBlock transactions need the explorer's custom RPC. */
export const explorer = (kind: "tx" | "address", id: string, where: "solana" | "magicblock" = "solana") =>
  `https://explorer.solana.com/${kind}/${id}?cluster=${onDevnet && where === "solana" ? "devnet" : `custom&customUrl=${encodeURIComponent(where === "solana" ? BASE_RPC : ER_RPC)}`}`;
