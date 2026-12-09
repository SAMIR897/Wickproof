#!/usr/bin/env bash
# Deploys (or upgrades) the program on devnet, then creates the markets and the bots.
# The admin wallet and the program key live outside the repo, in ~/.config/solana.
set -euo pipefail
cd "$(dirname "$0")/.."
ADMIN=~/.config/solana/wickproof-devnet.json
PROGRAM=~/.config/solana/wickproof-devnet-program.json
SO=target/wickproof-devnet.so
[ -f .env.local ] && . ./.env.local
RPC=${VITE_BASE_RPC:-https://api.devnet.solana.com}

[ -f "$SO" ] || { echo "Build the program first: npm run build:program"; exit 1; }
[ -f "$ADMIN" ] && [ -f "$PROGRAM" ] || { echo "Missing $ADMIN or $PROGRAM"; exit 1; }
ID=$(solana-keygen pubkey "$PROGRAM")
grep -q "\"address\": \"$ID\"" app/src/chain/idl.json || { echo "The IDL is from another build. Run: npm run build:program"; exit 1; }

echo "program $ID"
echo "admin   $(solana-keygen pubkey "$ADMIN") has $(solana balance -u "$RPC" -k "$ADMIN")"
solana program deploy "$SO" --program-id "$PROGRAM" --keypair "$ADMIN" --upgrade-authority "$ADMIN" -u "$RPC" --use-rpc

npm run setup
echo "Done. Start the bots with: npm run bots"
