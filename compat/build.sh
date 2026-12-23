#!/usr/bin/env bash
set -euo pipefail
root=$PWD/compat
target=x86_64-unknown-linux-musl
mkdir "$RUNNER_TEMP/canvas"
cd "$RUNNER_TEMP/canvas"
git init -q
git fetch --depth=1 https://github.com/Brooooooklyn/canvas.git ba733d28c20864795a22bd515564a6692dab322d
git checkout --detach FETCH_HEAD
git submodule update --init --depth=1 skia
test "$(git -C skia rev-parse HEAD)" = da51f0d60ea2b14e845a823dc11b405dbeef42d8
cp "$root/Cargo.lock" .
rustup target add "$target"
# Restrict ordinary translation units. Retain Skia's CPUID-dispatched kernels.
python3 "$root/baseline.py"
node scripts/build-skia.js --target="$target"
mkdir -p "$PWD/tools"
REAL_CMAKE=$(command -v cmake)
export REAL_CMAKE
cat > tools/cmake <<'EOF'
#!/bin/bash
if [[ "$1" == *libaom-sys*/vendor ]]; then
  set -- "$@" -DAOM_TARGET_CPU=generic
fi
exec "$REAL_CMAKE" "$@"
EOF
chmod +x tools/cmake
export PATH="$PWD/tools:$PATH"
export RUSTFLAGS="-C target-cpu=x86-64 -C target-feature=-crt-static,-avx,-avx2,-fma -C link-arg=-Wl,-z,nodelete"
export CFLAGS_x86_64_unknown_linux_musl="-mcpu=baseline"
export CXXFLAGS_x86_64_unknown_linux_musl="-mcpu=baseline"
cargo zigbuild --release --locked --features napi/napi5 --target "$target" -j 2
cp "target/$target/release/libcanvas.so" "$root/canvas.node"
sha256sum "$root/canvas.node" | tee -a "$GITHUB_STEP_SUMMARY"
