# Technical Debt Register

Static scan of `227` source files in `src/`:

- `TODO / FIXME / HACK / XXX`: **`0`**
- `Coming Soon` placeholders: **`0`**
- `not implemented` / `lorem ipsum` / `stub` hits: **`0`**
- Empty `catch {}` blocks: **`0`**
- `@ts-ignore / @ts-expect-error / @ts-nocheck`: **`1`** (auto-generated `src/routeTree.gen.ts:3`)
- Explicit `any` outside `src/routeTree.gen.ts`: **`0`**
- `eslint-disable`: **`4`** (`src/routeTree.gen.ts:1`, `src/lib/cms.ts:176,242` `no-control-regex`, `src/components/unity/contracts-manager.tsx:308` `exhaustive-deps`)
- `console.log(` calls: **`1`** (structured logger `src/lib/env.server.ts:182`)
- `it.skip / test.skip / describe.skip / .only`: **`0`** (`10` `it.skipIf(!HAS_TEST_DB)` calls for optional local runs without PG)

## Actionable Debt Items

1. **`AUD-003` (P2):** Static sparkline SVG path, hardcoded `"Your website is your strongest lead channel."` string, empty-state `100% Website Form` fallback, and `slice(-4)` recent leads ordering in `src/components/unity/admin-dashboard.tsx`.
2. **`AUD-004` (P2):** In-memory SSE pub/sub (`src/lib/cms-events.server.ts`).
3. **`AUD-005` (P2):** `6` dev-only `npm audit` findings (`esbuild`/`drizzle-kit`, `parse5`/`jsdom`).
4. **`AUD-011` (P2):** Multi-step `business-email.test.ts:219` DB test ran just over default 5s timeout (`5011`–`5436ms`); patched locally to `20_000`ms.
5. **`AUD-012` (P3):** `docs/engineering/INTEGRATION_TESTS.md` still records `118` tests instead of `119`.
6. **Code Modularity (P3):** Decompose 5 oversized UI components (`crm-workspace.tsx`, `admin-manager.tsx`, `visual-builder.tsx`, `proposals-manager.tsx`, `contracts-manager.tsx`).
