#!/bin/sh
set -eu
cd "$(dirname "$0")"
rustc="${RUSTC:-rustc}"
sysroot="${RUST_SYSROOT:-$("$rustc" --print sysroot)}"
linker="${WASM_LD:-$(command -v wasm-ld)}"
"$rustc" --sysroot "$sysroot" --target wasm32-unknown-unknown --edition=2021 --crate-name navigation --crate-type cdylib -C linker="$linker" -C opt-level=s -C lto -C panic=abort -C strip=symbols lib.rs -o navigation.wasm
