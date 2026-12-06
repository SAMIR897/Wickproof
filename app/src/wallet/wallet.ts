// The connected wallet, shared by the whole app.
//
// Two kinds:
//   extension   Phantom, Solflare, Backpack… found through the Wallet Standard, which every
//               Solana wallet supports. It signs on Solana: deposit and withdraw.
//   browser     a test keypair kept in this browser, for trying the app without an extension.
//
// With an extension, trades on MagicBlock are signed by a "trading key" kept in this browser and
// approved on the first deposit (the program's set_session), so there is no popup per order.
import { useSyncExternalStore } from "react";
import { getWallets } from "@wallet-standard/app";
import type { Wallet } from "@wallet-standard/base";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, Transaction } from "@solana/web3.js";
import { BASE_RPC, CLUSTER, HELPER_URL } from "../chain/config";
import { WickproofClient, keypairSigner } from "../chain/wickproof";

export type Connected = { name: string; icon?: string; browser: boolean; address: string; client: WickproofClient };

const LAST = "wickproof-wallet";
const BROWSER_KEY = `wickproof-browser-wallet-${CLUSTER}`;
export const BROWSER = "Browser wallet";

// ---------- the store ----------

let current: Connected | null = null;
let found: Wallet[] = [];
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => (listeners.add(l), () => void listeners.delete(l));

export const useWallet = () => useSyncExternalStore(subscribe, () => current);
/** Wallet extensions installed in this browser. */
export const useFoundWallets = () => useSyncExternalStore(subscribe, () => found);

function setCurrent(next: Connected | null) {
  current = next;
  if (next) localStorage.setItem(LAST, next.name);
  else localStorage.removeItem(LAST);
  changed();
}

// ---------- extensions ----------

const registry = getWallets();
const usable = (w: Wallet) => "standard:connect" in w.features && "solana:signTransaction" in w.features;
function refresh() {
  found = registry.get().filter(usable);
  changed();
  // reconnect quietly to the wallet used last time
  const last = found.find((w) => w.name === localStorage.getItem(LAST));
  if (last && !current) connectExtension(last, true).catch(() => {});
}

export async function connectExtension(wallet: Wallet, silent = false) {
  const features = wallet.features as any;
  const { accounts } = await features["standard:connect"].connect(silent ? { silent: true } : undefined);
  const account = accounts[0];
  if (!account) {
    if (silent) return;
    throw new Error("The wallet did not share an account");
  }
  const signer = {
    publicKey: new PublicKey(account.address),
    sign: async (tx: Transaction) => {
      const [{ signedTransaction }] = await features["solana:signTransaction"].signTransaction({
        account,
        transaction: tx.serialize({ requireAllSignatures: false, verifySignatures: false }),
        chain: "solana:devnet",
      });
      return Transaction.from(signedTransaction);
    },
  };
  setCurrent({ name: wallet.name, icon: wallet.icon, browser: false, address: account.address, client: new WickproofClient(signer, tradingKey(account.address)) });
  // follow account switches inside the wallet
  features["standard:events"]?.on("change", ({ accounts: next }: any) => {
    if (current?.name !== wallet.name || !next) return;
    if (!next.length) setCurrent(null);
    else if (next[0].address !== current.address) connectExtension(wallet, true).catch(() => setCurrent(null));
  });
}

// ---------- keys kept in this browser ----------

function savedKeypair(name: string) {
  const saved = localStorage.getItem(name);
  if (saved) return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(saved)));
  const kp = Keypair.generate();
  localStorage.setItem(name, JSON.stringify(Array.from(kp.secretKey)));
  return kp;
}

const tradingKey = (owner: string) => savedKeypair(`wickproof-trading-key-${CLUSTER}-${owner}`);

export function connectBrowser() {
  const kp = savedKeypair(BROWSER_KEY);
  setCurrent({ name: BROWSER, browser: true, address: kp.publicKey.toBase58(), client: new WickproofClient(keypairSigner(kp), undefined) });
}

export function disconnect() {
  const wallet = found.find((w) => w.name === current?.name);
  (wallet?.features as any)?.["standard:disconnect"]?.disconnect().catch(() => {});
  setCurrent(null);
}

registry.on("register", refresh);
registry.on("unregister", refresh);
if (localStorage.getItem(LAST) === BROWSER) connectBrowser();
refresh();

// ---------- test money ----------

async function helper(path: string) {
  const res = await fetch(HELPER_URL + path).catch(() => {
    throw new Error("Our faucet server is not running");
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error);
}

export const SOL_FAUCET = "https://faucet.solana.com";

/** Devnet SOL: Solana's own faucet first (1 SOL), then ours (0.05 SOL, plenty for fees). */
export async function getSol(owner: string) {
  if (CLUSTER === "devnet") {
    const rpc = new Connection(BASE_RPC, { commitment: "confirmed", disableRetryOnRateLimit: true });
    try {
      const signature = await rpc.requestAirdrop(new PublicKey(owner), LAMPORTS_PER_SOL);
      await rpc.confirmTransaction({ signature, ...(await rpc.getLatestBlockhash()) }, "confirmed");
      return;
    } catch {
      /* it is often out of SOL: use ours */
    }
  }
  await helper(`/faucet?what=sol&owner=${owner}`);
}

export const getUsdc = (owner: string) => helper(`/faucet?what=usdc&owner=${owner}`);
