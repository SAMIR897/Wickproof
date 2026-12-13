#!/usr/bin/env bash
# Puts the devnet bots and the API on Cloudflare (worker/). Needs `npx wrangler login` once.
# The admin key is never uploaded: the faucet has its own small wallet (scripts/fund-faucet.ts).
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env.local ] && set -a && . ./.env.local && set +a

secrets=$(mktemp)
trap 'rm -f "$secrets"' EXIT
node -e '
  const { readFileSync } = require("fs");
  const key = (n) => readFileSync(`keys/devnet-${n}.json`, "utf8").trim();
  console.log(JSON.stringify({
    BASE_RPC: process.env.VITE_BASE_RPC || "https://api.devnet.solana.com",
    MAKER: key("maker"), TAKER: key("taker"), TAKER2: key("taker2"), TAKER3: key("taker3"),
    LIQUIDATOR: key("liquidator"), FAUCET: key("faucet"),
  }));
' > "$secrets"
npx wrangler deploy -c worker/wrangler.jsonc --secrets-file "$secrets"
