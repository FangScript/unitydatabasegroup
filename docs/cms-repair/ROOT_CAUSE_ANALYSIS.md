# CMS Administration Root Cause Analysis

## 1. Broken Administration Styling

- **Root cause:** `src/styles.css` only scoped input/select/textarea rules to `.form-grid` and `.editor-form`. Zero definitions existed for `.btn-primary`, `.btn-secondary`, `.surface-card`, or bare `label`/`input`/`select`/`textarea` inside `.admin-app`.
- **Symptom:** Tailwind v4 preflight stripped borders, backgrounds, and button styling on newly introduced screens (`/admin/website/homepage`, `/admin/website/navigation`, `/admin/website/footer`, `/admin/contracts`, `/admin/services`).
- **Fix:** Added a unified `.admin-app`-scoped design system block at the end of `src/styles.css` (leaving the public site untouched) plus reusable React primitives in `src/components/unity/admin-ui.tsx`.

## 2. Homepage Ownership Conflict (`v1` vs `v2`)

- **Root cause:** `src/routes/index.tsx` renders `<EnterpriseHome />` from `getPublicHomepageSnapshotFn()` (`homepage_config` v1 — _"Unified Technology. Intelligent Solutions. Real Business Growth."_). Meanwhile, `/admin/pages/0/builder` opens the legacy `page_documents` row (`pageId: "0"`, v2 — _"Reliable databases. A stronger business."_), which is no longer rendered on `/`.
- **Fix:** Preserved both records for recovery and added an explicit amber ownership notice inside `VisualBuilder` when `serverState.page.slug === "/"` linking directly to `/admin/website/homepage`.

## 3. Dashboard Analytics Discrepancy

- **Root cause:** `PerformanceChart` in `src/components/unity/admin-dashboard.tsx` rendered a hardcoded static SVG labeled `2K–10K` with hardcoded Nov/Dec labels and `"Performance is trending upward"`, plus a hardcoded donut `aria-label` (`46% / 32% / 14% / 8%`).
- **Fix:** Replaced the fake SVG curve with verified proportional bars driven by live PostgreSQL `pageViews`, `totalLeads`, `publishedPages`, and `activeServices`, added `Today` date range option, dynamic donut `aria-label`, and an honest empty state.

## 4. Sidebar `%2F` Routing Bug (Previously Fixed in `a47c357`)

- Passing `"website/homepage"`, `"website/navigation"`, and `"website/footer"` into `<Link to="/admin/$section" params={{ section }}>` URL-encoded slashes as `%2F`. All 3 now link directly to their dedicated routes.
