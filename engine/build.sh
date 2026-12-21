#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
# Keep local usernames and machine paths out of Wasm panic messages.
export RUSTFLAGS="${RUSTFLAGS:-} --remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo"
cargo build --locked -j 2 --release --target wasm32-unknown-unknown
wasm-bindgen --target web --out-dir ../src/wasm --out-name helios target/wasm32-unknown-unknown/release/helios_engine.wasm
