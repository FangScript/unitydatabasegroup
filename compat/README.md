# Documenso non-AVX candidate

Only pushes affecting this pipeline on codex/documenso-compat start the build. No Unity release tag, main push, Compose or deployment step. Review the Actions log and summary for native SHA-256 and GHCR digest. Never select a candidate by tag.

[Canvas 0.1.83 source](https://github.com/Brooooooklyn/canvas/blob/ba733d28c20864795a22bd515564a6692dab322d/scripts/build-skia.js) targets Sandy Bridge with EVEX512 in the musl C++ flags. Sandy Bridge normally includes AVX. The guest masks it. This is a suspected cause, pending hardware validation. The build checks the Skia gitlink, uses its DEPS via git-sync-deps, GN and Ninja, Zig 0.15.1, Rust 1.91.1 and a generated Cargo.lock. Baseline flags apply to general code. Runtime-dispatched optimized functions may still contain vector instructions. CI checks the original wrapper, musl module, pixels and PNG on native and emulated Westmere. Runner packages and actions can change, so this is not a bit-identical build guarantee.

## VPS acceptance (authorized operator only)

Check disk capacity and verify the digest against the successful workflow. Use existing read-only registry access. Run on the actual Namecheap guest with no service mounts or secrets, replacing the digest below.

```bash
set -eu
ref=ghcr.io/fangscript/documenso-compat@sha256:REPLACE_WITH_64_HEX
grep -m1 '^flags' /proc/cpuinfo
grep -qw sse4_2 /proc/cpuinfo
if grep -Eqw 'avx|avx2' /proc/cpuinfo; then exit 1; fi
docker pull "$ref"
docker run --rm --network none --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges --memory 512m --entrypoint node "$ref" /opt/compat.cjs
```

Record guest CPU flags, exact digest, PASS lines and exit 0 in the draft PR. Exit 132 or any error blocks promotion. This exercises canvas only. Validate application startup separately in isolation before approving deployment. Keep Documenso stopped. Preserve upstream documenso/documenso@sha256:0a3221a7075fd88f029bfb132c1bf863f70cc8b2c2302535b983b6b47eca52c2 for rollback to the previous image configuration, which still has the known crash.

After CPU acceptance investigate certificate handling separately. Check configured mount path, runtime UID access and file-versus-directory type, then validate certificate format and password through an approved secret channel. Never log credentials, keys or certificate contents. No certificate is needed for this test.

Local evidence before CI includes syntax checks for YAML, Bash and Node and application of baseline.py to the pinned upstream build script. Docker engine unavailable locally. Hardware validation pending.
