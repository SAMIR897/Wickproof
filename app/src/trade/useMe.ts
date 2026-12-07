// The connected wallet's balances and its trader account in every market.
import { useCallback, useEffect, useRef, useState } from "react";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { DELEGATION_PROGRAM, MARKETS, USDC_MINT } from "../chain/config";
import type { Location, Trader, WickproofClient } from "../chain/wickproof";

export type Place = { where: Location; account: Trader | null };
export type Me = {
  loaded: boolean;
  sol: number;
  usdc: number; // in the wallet
  accounts: Record<string, Place>; // by market symbol
};

const NOTHING: Me = { loaded: false, sol: 0, usdc: 0, accounts: {} };
export const NO_PLACE: Place = { where: "none", account: null };

/** Solana is read every 12 s (and after every action), MagicBlock every 1.2 s. */
export function useMe(client: WickproofClient | null) {
  const [me, setMe] = useState<Me>(NOTHING);
  const where = useRef<Record<string, Location>>({});

  const readRollup = useCallback(async () => {
    if (!client) return;
    const there = MARKETS.filter((m) => where.current[m.symbol] === "magicblock");
    if (!there.length) return;
    const infos = await client.er.getMultipleAccountsInfo(there.map((m) => client.account(m)));
    setMe((old) => {
      const accounts = { ...old.accounts };
      there.forEach((m, i) => {
        const info = infos[i];
        if (info) accounts[m.symbol] = { where: "magicblock", account: client.decodeTrader(client.account(m), info.data) };
      });
      return { ...old, accounts };
    });
  }, [client]);

  const refresh = useCallback(async () => {
    if (!client) return;
    try {
      const [wallet, token, ...traders] = await client.base.getMultipleAccountsInfo([client.me, getAssociatedTokenAddressSync(USDC_MINT, client.me), ...MARKETS.map((m) => client.account(m))]);
      const accounts: Record<string, Place> = {};
      MARKETS.forEach((m, i) => {
        const info = traders[i];
        const place: Location = !info ? "none" : info.owner.equals(DELEGATION_PROGRAM) ? "magicblock" : "solana";
        where.current[m.symbol] = place;
        accounts[m.symbol] = { where: place, account: info && place === "solana" ? client.decodeTrader(client.account(m), info.data) : null };
      });
      setMe((old) => {
        for (const m of MARKETS) if (accounts[m.symbol].where === "magicblock") accounts[m.symbol].account = old.accounts[m.symbol]?.account ?? null;
        return { loaded: true, sol: (wallet?.lamports ?? 0) / LAMPORTS_PER_SOL, usdc: token ? Number(token.data.readBigUInt64LE(64)) / 1e6 : 0, accounts };
      });
      await readRollup();
    } catch {
      /* RPC busy: keep the last values */
    }
  }, [client, readRollup]);

  useEffect(() => {
    setMe(NOTHING);
    where.current = {};
    if (!client) return;
    refresh();
    const slow = setInterval(refresh, 12_000);
    const fast = setInterval(() => readRollup().catch(() => {}), 1200);
    return () => {
      clearInterval(slow);
      clearInterval(fast);
    };
  }, [client, refresh, readRollup]);

  return { me, refresh };
}
