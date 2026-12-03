#!/usr/bin/env bash
# Runs all of Wickproof's local backend on this computer (no internet, no RPC provider):
#   1. Solana test validator on :8899 with MagicBlock's programs preloaded (mb-test-validator)
#      and our program deployed at genesis, upgrade authority = keys/admin.json
#   2. MagicBlock ephemeral rollup on :7799, connected to the local Solana validator
#   3. setup: test USDC, both markets, test prices (scripts/setup.ts)
#   4. bots: price feed, market maker, random trader, liquidator, faucet (scripts/bots.ts)
# Every start is a fresh chain. Ctrl+C stops everything.
set -e
export CLUSTER=localnet
cd "$(dirname "$0")/.."
mkdir -p .localnet keys

[ -f target/wickproof-localnet.so ] || { echo "Build the program first: npm run build:localnet"; exit 1; }
[ -f keys/admin.json ] || solana-keygen new --no-bip39-passphrase -s -o keys/admin.json >/dev/null
PROGRAM_ID=$(solana-keygen pubkey keys/program-localnet.json)
ADMIN=$(solana-keygen pubkey keys/admin.json)
BIN=localnet/node_modules/.bin
[ -x "$BIN/mb-test-validator" ] || (cd localnet && npm install)
# MagicBlock's programs are SBPF v3, which needs Agave 4.x (agave-install init 4.3.0).
AGAVE=~/.local/share/solana/install/releases/4.3.0/solana-release/bin
[ -d "$AGAVE" ] && export PATH="$AGAVE:$PATH"

stop() {
  kill ${WATCH:-} 2>/dev/null || true
  pkill -f "tsx scripts/(bots|setup).ts" 2>/dev/null || true
  pkill -f "ephemeral-validator --remotes" 2>/dev/null || true
  pkill -f "solana-test-validator.*base-ledger" 2>/dev/null || true
}
stop
# wait for an earlier run to be really gone, or its cleanup would stop this one
while lsof -nPi TCP:8899 -sTCP:LISTEN >/dev/null 2>&1 || lsof -nPi TCP:7799 -sTCP:LISTEN >/dev/null 2>&1; do sleep 1; done
sleep 2
trap stop EXIT INT TERM

echo "1/4 Solana test validator (logs: .localnet/base.log)"
"$BIN/mb-test-validator" --reset --quiet \
  --ledger .localnet/base-ledger --limit-ledger-size 10000 \
  --upgradeable-program "$PROGRAM_ID" target/wickproof-localnet.so "$ADMIN" \
  > .localnet/base.log 2>&1 &
until solana cluster-version -u http://127.0.0.1:8899 >/dev/null 2>&1; do sleep 1; done
echo "    up on http://127.0.0.1:8899"

echo "2/4 MagicBlock ephemeral rollup (logs: .localnet/er.log)"
rm -rf .localnet/magicblock-test-storage
(cd .localnet && RUST_LOG=${RUST_LOG:-warn} "../$BIN/ephemeral-validator" \
  --remotes http://127.0.0.1:8899 --remotes ws://127.0.0.1:8900 \
  -l 127.0.0.1:7799 > er.log 2>&1) &
until curl -s -X POST -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"getHealth"}' http://127.0.0.1:7799 | grep -q ok; do sleep 1; done
echo "    up on http://127.0.0.1:7799"

echo "3/4 Setup: markets, test USDC, test prices"
npx tsx scripts/setup.ts

echo "4/4 Bots (Ctrl+C stops everything). Open the app with: npm run dev:localnet"
# The local validator's ledger grows ~25 MB a minute; warn before the disk fills up.
( while sleep 300; do
    SIZE=$(du -sm .localnet/base-ledger 2>/dev/null | cut -f1)
    [ "${SIZE:-0}" -gt 3000 ] && echo "!! local ledger is ${SIZE} MB - restart with Ctrl+C and npm run local to reset it"
  done ) &
WATCH=$!
npx tsx scripts/bots.ts
