# Unity Visual Builder Repair Baseline (Phase 0)

- **Branch:** `feature/unity-visual-builder-complete` (branched from `main` at `b771d45`)
- **Backup:** `.data/backups/unity_database_pre_builder_repair.dump` (`pg_dump` custom format)
- **Baseline Test Status:** `npx tsc --noEmit` (0 errors), `npm run lint` (0 errors, 15 warnings), `npm test` (7 files, 34 tests passed), `npm run build` (passed).

## Key Gaps Targeted in This Repair

1. **Responsive Public Rendering:** `PublicNodeRenderer` (`src/components/unity/builder-renderer.tsx`) previously emitted only `mergeResponsiveStyle(node, "desktop")`, ignoring `tablet` and `mobile` style overrides on the live site.
2. **SSR Public Rendering:** `BuilderPublicOverride` (`src/components/unity/builder-public.tsx`) fetched `getPublishedPageTreeFn` in `useEffect` instead of TanStack Router SSR `loader`s.
3. **Decomposed Editable Trees:** `unity-services`, `unity-solutions`, and `unity-hero` rendered coarse-grained composite blocks instead of individually selectable/editable child `BuilderNode`s (with explicit Connected vs Detached CMS mode).
4. **Canva-Style Multi-Object Engine:** Unified multi-selection bounding box, flow-layout multi-sibling drag, batch multi-selection Inspector, drag-to-reorder in Layers, and server-side Zod `BuilderDocument` validation.
5. **Navigation Management & Legacy Consolidation:** PostgreSQL-backed navigation menu management in CMS + deprecating `PageBlockBuilder` (`page_blocks`) in favor of `page_documents`.
6. **Playwright E2E Verification:** Real browser verification of Services parity, card/image editing, multi-selection, grouping, responsive mobile rendering, sidebars, and security.
