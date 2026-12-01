#!/usr/bin/env bash
# Builds the program for one cluster:  bash scripts/build.sh devnet|localnet
# Devnet only accepts SBPF v3 programs (SIMD-0500), which needs Agave 4.x build tools.
set -euo pipefail
cd "$(dirname "$0")/.."
TARGET=${1:?devnet or localnet}
AGAVE=~/.local/share/solana/install/releases/4.3.0/solana-release/bin
[ -d "$AGAVE" ] && export PATH="$AGAVE:$PATH"
FEATURES=no-idl
[ "$TARGET" = localnet ] && FEATURES=localnet,no-idl
cargo build-sbf --arch v3 --manifest-path programs/wickproof/Cargo.toml --features "$FEATURES"
cp target/deploy/wickproof.so "target/wickproof-$TARGET.so"
# the IDL; the app swaps in the program id of its own cluster
anchor idl build -o target/idl/wickproof.json -t target/types/wickproof.ts $([ "$TARGET" = localnet ] && echo "-- --features localnet")
echo "target/wickproof-$TARGET.so"
