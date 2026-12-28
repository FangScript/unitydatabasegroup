# Performance and Scalability Audit

## Measured Local Build Footprint

- Production CSS: `.output/public/assets/styles-7_hDsC00.css` (`209.55 kB` raw / `37.55 kB` gzip).
- Client & Nitro SSR build succeeded cleanly in `1.86s` (server bundle) after transforming `2,310` modules.
- Largest server vendor chunks: `imapflow` (`826.77 kB`), `@tanstack/react-router` (`727.58 kB`), `@tiptap/core` (`671.46 kB`), `mailsplit` (`649.63 kB`), `pdf-lib` (`605.60 kB`), `admin._section` (`424.81 kB`).

## Key Findings & Bottlenecks

1. **Single-replica SSE (`AUD-004`):** In-memory event emitter in `src/lib/cms-events.server.ts` does not propagate invalidations across multiple Node instances.
2. **Large admin bundles:** Splitting monoliths (`crm-workspace.tsx` 4,862 lines, `admin-manager.tsx` 3,223 lines, `visual-builder.tsx` 2,874 lines) will improve route-level JS load and maintainability.
3. **Lighthouse CI:** `.github/workflows/lighthouse.yml` runs non-blocking against live `https://unitydatabasegroup.com/`; local Playwright load timings are captured in `docs/audit/screenshots/audit-results.json`.
4. **Deferred Scale Test:** High-volume synthetic benchmark (10k leads / 1k opps / 5k activities) on staging remains deferred.
