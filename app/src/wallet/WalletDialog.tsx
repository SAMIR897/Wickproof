// One dialog for everything about money: pick a wallet, get devnet SOL and test USDC, deposit,
// withdraw.
import { useState } from "react";
import { CLUSTER, explorer, type MarketInfo } from "../chain/config";
import { short, usd } from "../lib/format";
import type { Me, Place } from "../trade/useMe";
import { Modal } from "../ui/Modal";
import { BROWSER, SOL_FAUCET, connectBrowser, connectExtension, disconnect, useFoundWallets, useWallet, type Connected } from "./wallet";

export type Funds = {
  getSol: () => Promise<boolean>;
  getUsdc: () => Promise<boolean>;
  deposit: (amount: number) => Promise<boolean>;
  withdraw: (amount: number) => Promise<boolean>;
};
type Props = { m: MarketInfo; me: Me; place: Place; busy: string | null; failed: string; funds: Funds; onClose: () => void };

/** Enough for the network fees and the rent of a trader account. */
export const ENOUGH_SOL = 0.012;

export function WalletDialog(p: Props) {
  const wallet = useWallet();
  return wallet ? <Money {...p} wallet={wallet} /> : <Pick onClose={p.onClose} />;
}

// ---------- 1. pick a wallet ----------

function Pick({ onClose }: { onClose: () => void }) {
  const found = useFoundWallets();
  const [waiting, setWaiting] = useState("");
  const [error, setError] = useState("");
  return (
    <Modal title="Connect a wallet" onClose={onClose}>
      <div className="wallets">
        {found.map((w) => (
          <button
            key={w.name}
            disabled={!!waiting}
            onClick={async () => {
              setError("");
              setWaiting(w.name);
              await connectExtension(w).catch((e) => setError(e?.message || "The wallet refused"));
              setWaiting("");
            }}
          >
            <img src={w.icon} alt="" width={34} height={34} />
            <b>{w.name}</b>
            <span>{waiting === w.name ? "Approve in the wallet…" : "Installed"}</span>
          </button>
        ))}
        <button onClick={connectBrowser} disabled={!!waiting}>
          <i className="bar-icon" />
          <b>{BROWSER}</b>
          <span>No extension needed</span>
        </button>
      </div>
      {error && <p className="problem">{error}</p>}
      <p className="modal-note">
        {found.length
          ? "Set your wallet to devnet first. The browser wallet is a test key saved on this device."
          : "The browser wallet is a test key saved on this device. Phantom, Solflare and other Solana wallets show up here when installed."}
      </p>
    </Modal>
  );
}

// ---------- 2. money ----------

function Money({ m, me, place, busy, failed, funds, onClose, wallet }: Props & { wallet: Connected }) {
  const inside = place.account?.collateral ?? 0;
  const [tab, setTab] = useState<"deposit" | "withdraw">("deposit");
  const [amount, setAmount] = useState("1000");
  const [copied, setCopied] = useState(false);
  const value = Number(amount);
  const open = !!place.account && (place.account.position !== 0 || place.account.openOrders > 0);
  const most = tab === "deposit" ? me.usdc : inside;
  const needsSol = me.sol < ENOUGH_SOL;
  const locked = place.where === "magicblock" && open;

  const go = async () => {
    const ok = tab === "deposit" ? await funds.deposit(value) : await funds.withdraw(value);
    if (ok) onClose();
  };

  return (
    <Modal title="Your money" onClose={onClose}>
      <div className="who">
        {wallet.icon ? <img src={wallet.icon} alt="" width={34} height={34} /> : <i className="bar-icon" />}
        <div>
          <b>{wallet.name}</b>
          <a href={explorer("address", wallet.address)} target="_blank" rel="noreferrer">
            {short(wallet.address)}
          </a>
        </div>
        <button
          className="mini"
          onClick={() => {
            navigator.clipboard.writeText(wallet.address).then(() => setCopied(true));
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? "Copied" : "Copy address"}
        </button>
        <button className="mini" onClick={() => (disconnect(), onClose())}>
          Disconnect
        </button>
      </div>

      <div className="purse">
        <div>
          <span>{CLUSTER === "devnet" ? "Devnet SOL" : "Local SOL"}</span>
          <b>{me.sol.toFixed(3)}</b>
          <button className={needsSol && me.loaded ? "btn btn-sm" : "btn btn-sm btn-ghost"} disabled={!!busy} onClick={funds.getSol}>
            {busy === "sol" ? "Sending…" : "Get SOL"}
          </button>
        </div>
        <div>
          <span>Test USDC</span>
          <b>{me.usdc.toLocaleString("en-US", { maximumFractionDigits: 2 })}</b>
          <button className={!needsSol && me.usdc < 1 && !inside ? "btn btn-sm" : "btn btn-sm btn-ghost"} disabled={!!busy} onClick={funds.getUsdc}>
            {busy === "usdc" ? "Sending…" : "Get 10,000"}
          </button>
        </div>
        <div>
          <span>In {m.name}</span>
          <b>{inside.toLocaleString("en-US", { maximumFractionDigits: 2 })}</b>
          <small>USDC collateral</small>
        </div>
      </div>
      {failed && (busy === null) && (
        <p className="problem">
          {failed}{" "}
          {CLUSTER === "devnet" && /sol|faucet/i.test(failed) && (
            <a href={SOL_FAUCET} target="_blank" rel="noreferrer">
              Open Solana's faucet
            </a>
          )}
        </p>
      )}

      <div className="sides">
        <button className={tab === "deposit" ? "on" : ""} onClick={() => (setTab("deposit"), setAmount("1000"))}>
          Deposit
        </button>
        <button className={tab === "withdraw" ? "on" : ""} disabled={inside <= 0} onClick={() => (setTab("withdraw"), setAmount(String(inside)))}>
          Withdraw
        </button>
      </div>
      <label className="field">
        <span>{m.title} account</span>
        <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <em>USDC</em>
      </label>
      <div className="chips">
        {(tab === "deposit" ? [500, 1000, 5000] : [0.25, 0.5]).map((v) => (
          <button key={v} onClick={() => setAmount(tab === "deposit" ? String(v) : (Math.floor(inside * v * 100) / 100).toFixed(2))}>
            {tab === "deposit" ? usd(v, 0) : `${v * 100}%`}
          </button>
        ))}
        <button onClick={() => setAmount(String(tab === "deposit" ? Math.floor(most * 100) / 100 : most))}>Max</button>
      </div>
      {locked ? (
        <p className="problem">Close your {m.title.toLowerCase()} position and cancel its orders first. Then you can {tab}.</p>
      ) : value > most && me.loaded ? (
        <p className="problem">{tab === "deposit" ? (me.usdc < 1 ? "Get test USDC first." : `You have ${usd(me.usdc)}.`) : `You have ${usd(inside)} inside.`}</p>
      ) : null}
      <button className="btn wide" disabled={!!busy || !(value > 0) || value > most || locked || needsSol} onClick={go}>
        {busy === "deposit" ? "Depositing…" : busy === "withdraw" ? "Withdrawing…" : needsSol && me.loaded ? "Get SOL first" : tab === "deposit" ? "Deposit and trade" : "Withdraw"}
      </button>
      <p className="modal-note">
        {tab === "withdraw"
          ? "Your account moves from MagicBlock back to Solana first. That takes a few seconds."
          : wallet.browser
            ? "Gold and silver have separate accounts, so one can never drain the other."
            : "You approve once. After that, orders need no popup for 7 days. Withdrawing always needs your wallet."}
      </p>
    </Modal>
  );
}
