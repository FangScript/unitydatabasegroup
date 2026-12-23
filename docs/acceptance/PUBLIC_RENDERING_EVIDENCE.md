# Public Rendering Verification Evidence

Verified locally against a disposable **native PostgreSQL 16.16** cluster and the built production bundle (`.output/server/index.mjs`) using separate authenticated Admin and anonymous Chrome Playwright contexts.

## Verification Scripts

- `verify-public-parity.mjs`: Tests `UNITY_NAV_DRAFT_TEST_001` & `UNITY_FOOTER_DRAFT_TEST_001` draft isolation, raw SSR HTML presence, hydrated desktop & mobile header rendering, ordering, visibility, `mailto:`/`tel:` footer links, revision restore staying draft-only, fresh session parity, all 7 AI service headings, empty published navigation preservation, restricted `Viewer` RBAC denial, and responsive public homepage screenshots (`320px`, `390px`, `768px`, `1024px`, `1440px`, `1920px`).
- `verify-universal-builder.mjs`: Tests universal 3-scope editing across Homepage, standard (`About Us`), and custom (`Enterprise Promo`) page builders, desktop `1280px` canvas isolation, scope dirty-state preservation, and concurrent stale-save conflict detection.
- `verify-native-pg16.mjs`: Applies `11/11` migrations (`64` tables), verifies multi-connection optimistic concurrency & rollback isolation, and executes the full `18/18` (`85/85` tests) Vitest suite.

## Screenshot Archive

Navigable index: `docs/acceptance/screenshots/index.html`
