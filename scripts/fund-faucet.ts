// Fills the cloud faucet's wallet: up to 1 SOL and 50 million test USDC. Run again to top it up.
import { PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { base, giveSol, key, mintUsdc, readMint } from "./common";

const SOL = 1;
const USDC = 50_000_000;
const admin = key("admin");
const faucet: PublicKey = key("faucet").publicKey;
const mint = readMint();

await giveSol(admin, faucet, SOL);
const have = await base.getTokenAccountBalance(getAssociatedTokenAddressSync(mint, faucet)).catch(() => null);
const missing = USDC - Number(have?.value.uiAmount ?? 0);
if (missing > 0) await mintUsdc(admin, mint, faucet, missing);
console.log(`faucet ${faucet.toBase58()}: ${(await base.getBalance(faucet)) / 1e9} SOL, ${USDC.toLocaleString()} test USDC`);
process.exit(0);
