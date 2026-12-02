// Shared helpers for the scripts (setup, bots, server, e2e). CLUSTER=localnet switches them all.
import { readFileSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction } from "@solana/web3.js";
import { createAssociatedTokenAccountIdempotentInstruction, createMintToInstruction, getAssociatedTokenAddressSync } from "@solana/spl-token";
import { BASE_RPC, CLUSTER, USDC_MINT } from "../app/src/chain/config";

export const root = new URL("..", import.meta.url).pathname;

/** Loads a keypair (and makes it the first time). The devnet admin lives outside the repo. */
export function key(name: string): Keypair {
  const path =
    CLUSTER === "localnet" ? `${root}keys/${name}.json` : name === "admin" ? `${homedir()}/.config/solana/wickproof-devnet.json` : `${root}keys/devnet-${name}.json`;
  if (!existsSync(path)) {
    if (name === "admin") throw new Error(`No admin key at ${path}`);
    mkdirSync(`${root}keys`, { recursive: true });
    writeFileSync(path, JSON.stringify(Array.from(Keypair.generate().secretKey)), { mode: 0o600 });
  }
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, "utf8"))));
}

/** The settings file the app reads (which test USDC mint this cluster uses). */
export const mintFile = `${root}app/src/${CLUSTER === "localnet" ? "local.json" : "chain/devnet.json"}`;
export const readMint = () => new PublicKey(JSON.parse(readFileSync(mintFile, "utf8")).usdcMint);

export const base = new Connection(BASE_RPC, "confirmed");

/** Make sure `to` has at least `sol`. Local chains print it; on devnet the admin sends it. */
export async function giveSol(admin: Keypair, to: PublicKey, sol: number) {
  const missing = Math.round(sol * LAMPORTS_PER_SOL) - (await base.getBalance(to));
  if (missing <= 0) return;
  if (CLUSTER === "localnet") return void (await base.confirmTransaction(await base.requestAirdrop(to, missing), "confirmed"));
  await sendAndConfirmTransaction(base, new Transaction().add(SystemProgram.transfer({ fromPubkey: admin.publicKey, toPubkey: to, lamports: missing })), [admin], { commitment: "confirmed" });
}

/** Mints test USDC (the admin is the mint authority). */
export async function mintUsdc(admin: Keypair, mint: PublicKey, to: PublicKey, usdc: number) {
  const ata = getAssociatedTokenAddressSync(mint, to);
  const tx = new Transaction().add(
    createAssociatedTokenAccountIdempotentInstruction(admin.publicKey, ata, to, mint),
    createMintToInstruction(mint, ata, admin.publicKey, BigInt(Math.round(usdc * 1e6))),
  );
  return sendAndConfirmTransaction(base, tx, [admin], { commitment: "confirmed" });
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const quiet = (e: any) => String(e?.message ?? e).slice(0, 140);
export const log = (...a: unknown[]) => console.log(new Date().toLocaleTimeString(), ...a);
export { USDC_MINT };
