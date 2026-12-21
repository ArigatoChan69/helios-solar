#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
cargo build --locked -j 2 --release --target wasm32-unknown-unknown
wasm-bindgen --target web --out-dir ../src/wasm --out-name helios target/wasm32-unknown-unknown/release/helios_engine.wasm
