# Global Header, Footer & Homepage Publication Integration

## Data Flow (Before → After)

- **Before:** `src/routes/__root.tsx` had no SSR loader. `PublicShell` hardcoded `<header>` links and `<footer>` description/columns/copyright, reading only `siteSettings` (client-fetched) for contact email/phone. Published snapshots in `site_navigation_config_published` and `site_footer_config_published` were never rendered to anonymous visitors.
- **After:**
  1. `src/routes/__root.tsx` executes `loader: async () => getPublicSiteStructureFn()`, returning a minimal public DTO (`{ navigation, footer }`) with **zero** drafts, admin identities, or revision metadata.
  2. `PublicShell` consumes `siteStructure` during **both SSR and hydration** (no flash of legacy defaults, no duplicate fetch).
  3. Intentionally empty published navigation arrays (`[]`) remain empty (envelope check in `site-structure.repository.ts`).
  4. On `cms-update` SSE events (emitted **only after** PostgreSQL transaction commit), `PublicShell` invokes `router.invalidate()` so open anonymous tabs pick up published updates immediately.

## Editorial Lifecycle

`Edit → Save Draft (cms:write, expectedVersion) → Preview Draft → Confirm Publish (cms:publish, transaction + revision + audit log) → Commit → emitCmsUpdate("content.published") → SSR + Client Invalidation`

Restoring a revision (`restoreNavigationRevisionFn` / `restoreFooterRevisionFn` / `restoreHomepageRevisionFn`) always creates a **new Draft** and never auto-publishes.

## Multi-Instance Note

SSE (`cms-events.server.ts`) is in-process. Multi-replica deployments require a shared pub/sub fan-out (e.g., PostgreSQL `LISTEN/NOTIFY` or Redis) for cross-instance real-time invalidation; fresh requests and hard refreshes already read the authoritative PostgreSQL published snapshot directly.
