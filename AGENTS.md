## Unity frontend & Phase 2 architecture

- Keep actual public pages in file-based TanStack routes and shared presentation in `src/components/unity`; parent routes render Outlet so detail pages remain reachable.
- Phase 2 uses TanStack Start server functions (`src/lib/cms.ts`) backed by a file-persisted store (`.data/cms-db.json`) and signed HTTP-only admin session cookies, bridged to React via `src/components/unity/demo-context.tsx`.
- Keep seed records and pure validation/filtering rules in `src/lib/demo-data.ts`, with rule tests in `src/test`; public and admin screens share context so CMS edits are consistent.
- Keep branded colors, typography and responsive layouts in semantic tokens and styles in `src/styles.css`; media assets live in `public/assets/`.
