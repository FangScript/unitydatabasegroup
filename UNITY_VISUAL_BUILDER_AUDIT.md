# UNITY DATABASE GROUP, LLC — VISUAL PAGE BUILDER TECHNICAL AUDIT & HANDOVER

**Repository:** `FangScript/unitydatabasegroup`  
**Audit Date:** 2026-12-12  
**Code Modification Policy:** Read-only inspection; zero application source files were modified during this audit.

---

## 1. Executive Summary

The Unity Visual Page Builder is built on **React 19.2**, **TanStack Start / Router**, **Vite 8**, **Nitro**, **PostgreSQL + Drizzle ORM**, **@dnd-kit**, **GSAP**, and **Motion**.

Following recent repairs, the builder now includes:

- A versioned JSONB document model (`page_documents`, `page_builder_revisions`, `page_templates`, `reusable_blocks`, `page_publications`) in `src/db/schema.ts`.
- Public-page parity migration (`buildPublicPageDocument` in `src/lib/builder/templates.ts`) and `<BuilderPublicOverride>` across `/services`, `/solutions`, `/about`, `/how-we-work`, `/case-studies`, `/insights`, `/contact`, `/privacy`, and `/terms` (plus `HomePage` in `src/components/unity/home.tsx` and dynamic `/$` in `src/routes/$.tsx`).
- Resizable, collapsible, `localStorage`-persisted sidebars (`260px` left / `320px` right), a hierarchical Layers Navigator (`BuilderLayersPanel`), structured property editors (`BuilderContentInspector`) replacing raw JSON textareas, multi-selection, marquee selection, grouping/ungrouping, visual resize handles, free-position snapping, a floating alignment/distribution toolbar, and keyboard shortcuts.

**Honest Assessment of Current Gaps:**

1. **Browser E2E verification has NOT been executed:** While `tsc`, `eslint`, `vitest` (34 unit + PostgreSQL integration tests), and `vite build` all pass, pointer-driven UI interactions (drag-and-drop in scaled/nested containers, marquee box intersection, resize handles, and visual parity screenshots of `/services` vs `/admin/pages/1/builder`) are **NOT VERIFIED** in an automated headless browser.
2. **Data-driven collection components remain coarse-grained:** `unity-hero`, `unity-services`, `unity-solutions`, `unity-process`, `unity-cloud`, `unity-cases`, `unity-cta`, `unity-contact`, `unity-listing`, and `unity-legal` render composite React trees rather than decomposed child nodes (`heading` + `image` + `card`), meaning individual cards inside `unity-services` or `unity-solutions` cannot be selected/reordered individually unless constructed from `grid` + `service-card` nodes.
3. **Client-side fetch flash on overridden public routes:** `BuilderPublicOverride` (`src/components/unity/builder-public.tsx`) fetches `getPublishedPageTreeFn` inside `useEffect` rather than a TanStack Router SSR `loader` (unlike `src/routes/$.tsx`), causing SSR to render the static fallback first before hydrating published builder overrides on `/services`, `/solutions`, `/about`, etc.
4. **Dual-editor / Dual-persistence surface:** `src/components/unity/page-blocks.tsx` (`PageBlockBuilder`, legacy Phase 2 block list stored in `page_blocks`) still exists alongside the new `VisualBuilderStudio` (`page_documents`), and `admin-manager.tsx` still edits `pages.content` independently.

---

## 2. Part 1 — Project Architecture

### 2.1 Framework & Package Versions (`package.json`)

- **UI & Runtime:** `react` `^19.2.0`, `react-dom` `^19.2.0`, `typescript` `^5.8.3`
- **Routing & SSR:** `@tanstack/react-start` `1.168.61`, `@tanstack/react-router` `1.170.42`, `@tanstack/react-query` `^5.101.1`, `vite` `8.1.7`, `nitro` `3.0.260603-beta`
- **Database:** `drizzle-orm` `^0.45.4`, `drizzle-kit` `^0.31.11`, `pg` `^8.23.1`, `zod` `^4.6.7`
- **Builder & UI:** `@dnd-kit/core` `^6.3.1`, `@dnd-kit/sortable` `^10.0.0`, `@dnd-kit/utilities` `^3.2.2`, `@tiptap/react` `^3.35.2`, `gsap` `^3.15.1`, `motion` `^15.0.2`, `tailwindcss` `^4.3.5`, `lucide-react` `^0.575.0`
- **Testing:** `vitest` `^4.1.12`, `@testing-library/react` `^16.0.0`, `jsdom` `^20.0.3`

### 2.2 Directory & File Structure (Builder-Relevant)

- `src/lib/builder/types.ts` — `BuilderDocument`, `BuilderNode`, `BuilderElementType`, `StyleBlock`, `AnimationConfig`, `ViewportMode`.
- `src/lib/builder/tree-ops.ts` — `ELEMENT_REGISTRY` (37 registered types), immutable tree operations (`insertNode`, `moveNode`, `removeNode`, `duplicateNode`, `groupNodes`, `ungroupNode`, `alignNodes`, `distributeNodes`, `computeSnap`, `nudgeNodes`, `normalizeSelection`, `toggleNodeLock`, `bringForward`, `sendBackward`).
- `src/lib/builder/templates.ts` — `buildHomepageDocument`, `buildServicesPageDocument`, `buildSolutionsPageDocument`, `buildHowWeWorkPageDocument`, `buildAboutPageDocument`, `buildPublicPageDocument`, `SYSTEM_TEMPLATES`.
- `src/db/schema.ts` — Drizzle tables `pageDocuments` (L778), `pageBuilderRevisions` (L792), `pageTemplates` (L808), `reusableBlocks` (L818), `pagePublications` (L830).
- `src/db/repositories/builder.repository.ts` — PostgreSQL persistence, optimistic concurrency (`draftVersion`), transactions, core-page empty-publish guard, fallback upgrade migration.
- `src/lib/cms.ts` — Authenticated TanStack Start server functions (`getBuilderPageStateFn`, `saveBuilderDraftFn`, `publishBuilderPageFn`, `unpublishBuilderPageFn`, `createBuilderPageFn`, `saveBuilderTemplateFn`, `deleteBuilderTemplateFn`, `saveReusableBlockFn`, `deleteReusableBlockFn`, `updateBuilderPageSeoFn`, `getPublishedPageTreeFn`).
- `src/components/unity/visual-builder.tsx` — Lazy-loaded 4-area `VisualBuilderStudio` (topbar, left library/layers, center canvas + marquee + floating toolbar, right inspector).
- `src/components/unity/builder-inspector.tsx` — `BuilderContentInspector` (structured editors) and `BuilderLayersPanel` (hierarchical navigator).
- `src/components/unity/builder-renderer.tsx` — Unified `PageTreeRenderer`, `ContainerChildren`, `EditableNodeWrapper`, `PublicNodeRenderer`, `RenderNodeContent`.
- `src/components/unity/builder-public.tsx` — `BuilderPublicOverride` client loader wrapper for existing public routes.
- `src/components/unity/visual-motion.tsx` — `Reveal` (Motion `whileInView`) and `HeroMotion` (GSAP `matchMedia` + `context` timelines).
- `src/routes/admin.pages.$pageId.builder.tsx` — Lazy-loaded editor route (`/admin/pages/$pageId/builder`).
- `src/routes/admin.pages.new.tsx` — New page creation wizard (`/admin/pages/new`).
- `src/routes/$.tsx` — SSR dynamic catch-all route for custom published builder pages.

### 2.3 Data Flow Diagram

```text
+-------------------------------------------------------------------+
| VisualBuilderStudio (src/components/unity/visual-builder.tsx)     |
|  - State: doc (BuilderDocument), selectedIds[], history[],        |
|           clipboard[], viewport, zoom, snapGrid, localStorage     |
|  - Debounced Autosave (10s) / Manual Save Draft / Publish         |
+-------------------------------+-----------------------------------+
                                | TanStack Start RPC (src/lib/cms.ts)
                                v
+-------------------------------------------------------------------+
| Server Functions (requireAdminSession -> builder.repository.ts)   |
|  - saveBuilderDraftFn  -> page_documents.draft_tree (OCC check)   |
|  - publishBuilderPageFn -> tx: draft_tree -> published_tree,      |
|     pages.status='Published', page_publications,                  |
|     page_builder_revisions, audit_logs                            |
+-------------------------------+-----------------------------------+
                                |
          +---------------------+---------------------+
          |                                           |
          v                                           v
+--------------------------+        +--------------------------------+
| / (home.tsx) &           |        | /$ (src/routes/$.tsx)          |
| /services, /solutions,   |        |  - SSR Route.loader calls      |
| /about, etc.             |        |    getPublishedPageTreeFn      |
|  - BuilderPublicOverride |        |  - Renders PageTreeRenderer    |
|    fetches publishedTree |        +--------------------------------+
|    client-side via       |
|    useEffect             |
+--------------------------+
```

---

## 3. Part 2 — Comprehensive Feature Inventory

### Visual Editor

| Feature                   | Status                                      | File & Symbol                                                                                        | How It Works                                                                                      | PG Connected              | Affects Public Site | Tested                                     | Known Limitations                                                                   |
| ------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------- | ------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------- |
| Component library         | **WORKING**                                 | `src/lib/builder/tree-ops.ts` (`ELEMENT_REGISTRY`), `visual-builder.tsx` (`DraggablePaletteItem`)    | 5 categorized sections, search filter, click-to-add & drag-to-insert                              | Indirectly via saved tree | Yes                 | Unit (`tree-ops`)                          | Composite Unity blocks are coarse-grained                                           |
| Live canvas               | **WORKING**                                 | `visual-builder.tsx`, `builder-renderer.tsx` (`PageTreeRenderer`)                                    | Renders actual site components inside `.builder-canvas-frame`                                     | Yes                       | Yes                 | Build & Unit                               | Uses `useEffect` fetch on static public routes                                      |
| Element selection         | **WORKING**                                 | `builder-renderer.tsx` (`EditableNodeWrapper` L1039), `visual-builder.tsx` (`selectNode`)            | Click sets `selectedIds = [id]`                                                                   | No (UI state)             | No                  | Unit (`normalizeSelection`)                | Not browser-E2E tested                                                              |
| Multi-selection           | **NOT VERIFIED**                            | `visual-builder.tsx` (`selectNode`, `selectedIds`), `tree-ops.ts` (`normalizeSelection`)             | Ctrl/Cmd toggles, Shift adds, prevents ancestor+descendant double-select                          | No                        | No                  | Unit (`normalizeSelection`)                | Browser click interactions not E2E tested                                           |
| Ctrl/Shift selection      | **NOT VERIFIED**                            | `builder-renderer.tsx` L1177 (`onSelect(node.id, { ctrl, shift })`)                                  | Passes modifier keys to `selectNode`                                                              | No                        | No                  | No browser test                            | Needs Playwright click verification                                                 |
| Marquee selection         | **NOT VERIFIED**                            | `visual-builder.tsx` (`handleStagePointerDown`)                                                      | Draws `.builder-marquee-box` and intersects `[data-node-id]` rects                                | No                        | No                  | No                                         | May include nested rects if container >98% threshold fails                          |
| Drag-and-drop             | **PARTIAL**                                 | `visual-builder.tsx` (`DndContext`, `handleDragEnd`), `builder-renderer.tsx` (`useSortable`)         | `@dnd-kit` pointer/keyboard drag on `.builder-drag-handle` + `DragOverlay`                        | Yes (via draft save)      | Yes                 | Build only                                 | Nested `closestCenter` collision can prefer parent over sibling in tight containers |
| Nested drag-and-drop      | **PARTIAL**                                 | `builder-renderer.tsx` (`ContainerChildren`), `tree-ops.ts` (`moveNode`)                             | Each container renders `useDroppable({ id: "container:" + parentId })`                            | Yes                       | Yes                 | Unit (`moveNode`)                          | Dropping onto an empty nested zone requires hitting `min-height: 44px`              |
| Multi-object dragging     | **NOT VERIFIED**                            | `builder-renderer.tsx` (`startFreeDrag`), `visual-builder.tsx` (`handleFreeDragCommit`)              | Moves all `selectedIds` with `positionMode === "free"` together via `nudgeNodes`                  | Yes                       | Yes                 | Unit (`nudgeNodes`)                        | Only applies to `positionMode === "free"` elements, not flow siblings               |
| Grouping & ungrouping     | **WORKING** (logic) / **NOT VERIFIED** (UI) | `tree-ops.ts` (`groupNodes`, `ungroupNode`), `visual-builder.tsx` (`handleGroup`, `handleUngroup`)   | Wraps shared-parent siblings in `"group"` node; preserves local coords for free mode              | Yes                       | Yes                 | Unit (`visual-builder.test.ts`)            | Requires shared parent; UI shortcut not E2E tested                                  |
| Visual resizing & handles | **NOT VERIFIED**                            | `builder-renderer.tsx` (`RESIZE_HANDLES`, `startResize`)                                             | 8 handles (`nw..w`) update `width`/`height` on `pointerup`; `Shift` or `image` preserves ratio    | Yes                       | Yes                 | No                                         | Flow elements only update `width`/`height` CSS, not grid track fractions            |
| Alignment tools           | **WORKING** (logic) / **NOT VERIFIED** (UI) | `tree-ops.ts` (`alignNodes`), `visual-builder.tsx` (`handleAlign`)                                   | Aligns free coords (`left/top`) or flow `textAlign` relative to Selection/Parent/Canvas           | Yes                       | Yes                 | Unit (`alignNodes`)                        | Top/middle/bottom alignment only affects `positionMode === "free"`                  |
| Distribution tools        | **WORKING** (logic) / **NOT VERIFIED** (UI) | `tree-ops.ts` (`distributeNodes`), `visual-builder.tsx` (`handleDistribute`)                         | Evenly spaces 3+ free-positioned elements horizontally or vertically                              | Yes                       | Yes                 | Unit (`distributeNodes`)                   | Disabled for `< 3` items or flow-mode elements                                      |
| Snap guides               | **WORKING** (logic) / **NOT VERIFIED** (UI) | `tree-ops.ts` (`computeSnap`), `visual-builder.tsx` (`handleFreeDragPreview`, `.builder-snap-guide`) | Snaps to sibling edges/centers & 8px grid; `Alt` disables                                         | No                        | No                  | Unit (`computeSnap`)                       | Visual guide lines not E2E verified                                                 |
| Layer ordering            | **WORKING** (logic)                         | `tree-ops.ts` (`bringForward`, `sendBackward`), `builder-inspector.tsx`                              | Reorders node within parent's `children[]`                                                        | Yes                       | Yes                 | Unit                                       | No drag-to-reorder directly inside Layers tree (uses Up/Down buttons)               |
| Layers/Navigator panel    | **NOT VERIFIED** (UI)                       | `builder-inspector.tsx` (`BuilderLayersPanel`)                                                       | Expand/collapse, multi-select, rename, hide, lock, duplicate, delete, locate, parent              | Yes                       | Yes                 | Unit (`updateNodeLabel`, `toggleNodeLock`) | No drag handle inside the Layers tree itself                                        |
| Object locking            | **WORKING** (logic)                         | `tree-ops.ts` (`toggleNodeLock`), `builder-renderer.tsx` (`isLocked`)                                | Disables drag, resize, delete, and nudging when `node.locked === true`                            | Yes                       | No                  | Unit                                       | Locked badge is dashed border; no lock icon on canvas corner when unselected        |
| Copy/paste                | **WORKING** (logic)                         | `tree-ops.ts` (`pasteNodes`), `visual-builder.tsx` (`onKeyDown` `Ctrl+C/X/V`)                        | Copies `BuilderNode[]` to React state clipboard, clones with fresh IDs on paste                   | Yes                       | Yes                 | Unit (`pasteNodes`)                        | In-memory clipboard only (lost on reload; doesn't use OS clipboard)                 |
| Keyboard shortcuts        | **NOT VERIFIED**                            | `visual-builder.tsx` (`useEffect` `keydown`)                                                         | `Ctrl+C/V/X/D/G/Shift+G/A/Z/Shift+Z`, `Del`, `Arrows`, `Esc`; skips inputs/contentEditable        | Yes                       | No                  | No                                         | Needs browser keyboard test                                                         |
| Inline text editing       | **NOT VERIFIED**                            | `builder-renderer.tsx` (`editableProps`)                                                             | `contentEditable` on headings, paragraphs, buttons, badges, cards; commits `onBlur`               | Yes                       | Yes                 | No                                         | Single-line/plain text only (`textContent`); no inline rich toolbar                 |
| Image editing             | **NOT VERIFIED**                            | `builder-inspector.tsx` (`BuilderContentInspector`)                                                  | URL/key input, alt, objectFit, objectPosition, W/H, built-in + uploaded media chips               | Yes                       | Yes                 | No                                         | Crop is CSS `objectFit`/`objectPosition` rather than image cropping                 |
| Button editing            | **NOT VERIFIED**                            | `builder-inspector.tsx`                                                                              | Label, href, variant (`primary`/`outline`), size (`sm`/`md`/`lg`), `openInNewTab`                 | Yes                       | Yes                 | No                                         | Button `icon` selector not exposed yet                                              |
| Card editing              | **PARTIAL**                                 | `builder-renderer.tsx` (`card`, `service-card`), `builder-inspector.tsx`                             | Individual `card`/`service-card` nodes are editable; cards inside `unity-services` are CMS-driven | Yes                       | Yes                 | No                                         | Cards inside `unity-services`/`unity-solutions` are not individual nodes            |
| Raw JSON replacement      | **WORKING**                                 | `builder-inspector.tsx` (`RepeatableListEditor`, `LineItemsEditor`)                                  | Replaces `statsJson`, `tabsJson`, `itemsJson`, `slidesJson`, `stepsJson`, `items`, `features`     | Yes                       | Yes                 | Build & lint                               | Serializes JSON internally via `JSON.stringify`                                     |
| Undo/redo                 | **NOT VERIFIED**                            | `visual-builder.tsx` (`history`, `redoStack`, `undo`, `redo`)                                        | 30-step immutable `BuilderDocument` stack                                                         | No (draft-only)           | No                  | No                                         | Stack clears on page reload                                                         |
| Autosave                  | **NOT VERIFIED**                            | `visual-builder.tsx` (10s `setTimeout` -> `saveDraft(false)`)                                        | Debounced 10s save with optimistic concurrency `expectedVersion`                                  | Yes                       | No                  | Unit (`savePageDraftDocument`)             | Concurrent conflict requires manual reload                                          |

### Layout and Design

| Feature                                        | Status                                      | File & Symbol                                                                            | How It Works                                                               | PG Connected | Affects Public Site | Tested | Known Limitations                                                                                                            |
| ---------------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------ | ------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------- |
| Flexbox controls                               | **WORKING** (props) / **NOT VERIFIED** (UI) | `visual-builder.tsx` (`StyleInspector`)                                                  | `display`, `flexDirection`, `alignItems`, `justifyContent`, `gap`          | Yes          | Yes                 | No     | Only visible in Style tab                                                                                                    |
| CSS Grid controls                              | **PARTIAL**                                 | `visual-builder.tsx`, `styles.css` (`.builder-columns`, `.builder-grid`)                 | `gridColumns` input in StyleInspector                                      | Yes          | Yes                 | No     | No visual column-track drag resizer                                                                                          |
| Free positioning                               | **WORKING** (logic) / **NOT VERIFIED** (UI) | `types.ts` (`positionMode: "free"`), `builder-renderer.tsx` (`mergeResponsiveStyle`)     | Sets `position: absolute; left; top` per breakpoint                        | Yes          | Yes                 | Unit   | Relies on parent having `position: relative`                                                                                 |
| Absolute positioning                           | **WORKING** (logic)                         | `builder-renderer.tsx` L104-108                                                          | Outputs `position: "absolute"` when `positionMode === "free"`              | Yes          | Yes                 | Unit   | Public `Section` wrapper needs `position: relative` if free child placed directly in root                                    |
| Responsive overrides                           | **WORKING** (logic)                         | `builder-renderer.tsx` (`mergeResponsiveStyle`), `visual-builder.tsx`                    | `desktop -> tablet -> mobile` cascade stored per breakpoint                | Yes          | Yes                 | Build  | Public CSS still uses desktop-only inline `mergeResponsiveStyle(node, "desktop")` for `PublicNodeRenderer`! (See Problem #2) |
| Desktop/tablet/mobile preview                  | **NOT VERIFIED**                            | `visual-builder.tsx` (`viewport`), `styles.css` (`.viewport-mobile`, `.viewport-tablet`) | Sets frame width (`100%` / `1280px` / `768px` / `390px`)                   | No           | No                  | No     | `PublicNodeRenderer` does not generate `<style>` media queries for `tablet`/`mobile` overrides                               |
| Canvas zoom & scrolling                        | **NOT VERIFIED**                            | `visual-builder.tsx` (`fitScale`, `zoom`, `stageRef`)                                    | `100%` fluid default, Fit toggle, `40%–130%` zoom, `margin: 0 auto` scaler | No           | No                  | No     | `transform: scale()` requires `ResizeObserver` height sync                                                                   |
| Resizable & collapsible sidebars               | **NOT VERIFIED**                            | `visual-builder.tsx` (`leftWidth`, `rightWidth`, `localStorage`, `.builder-resizer`)     | Drag/keyboard/double-click resizers; persists to `unity-builder-layout-v1` | No           | No                  | No     | Narrow-screen drawers use CSS `@media (max-width: 1080px)`                                                                   |
| Background, Typography, Spacing, GSAP controls | **NOT VERIFIED**                            | `visual-builder.tsx` (`StyleInspector`, motion tab)                                      | Inputs for padding/margin 4-grid, font, colors, shadows, GSAP presets      | Yes          | Yes                 | No     | `Reveal` wrapper animates entrance; `HeroMotion` uses `.hero-*` CSS classes                                                  |

### CMS and Publishing

| Feature                                  | Status                           | File & Symbol                                                                                     | How It Works                                                                                   | PG Connected | Affects Public Site | Tested                             | Known Limitations                                                    |
| ---------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------ | ------------------- | ---------------------------------- | -------------------------------------------------------------------- |
| Page creation & Blank page               | **WORKING**                      | `src/routes/admin.pages.new.tsx`, `builder.repository.ts` (`createBuilderPage`)                   | Creates `pages` + `page_documents` rows in transaction, checks reserved slugs                  | Yes          | Yes (after publish) | Unit/PG (`visual-builder.test.ts`) | Not E2E tested                                                       |
| Page templates & Reusable blocks         | **WORKING**                      | `builder.repository.ts` (`saveCustomTemplate`, `saveReusableBlockItem`)                           | 9 system templates + custom PostgreSQL templates & linked `reusable_blocks`                    | Yes          | Yes                 | Unit/PG                            | Circular `reusable-ref` nesting is not explicitly blocked            |
| Page duplication                         | **WORKING**                      | `builder.repository.ts` (`createBuilderPage` `duplicateFromPageId`)                               | Copies `draftTree` with fresh IDs into new page                                                | Yes          | Yes                 | No                                 | Requires valid unique slug                                           |
| Draft saving & Publishing & Unpublishing | **WORKING**                      | `builder.repository.ts` (`savePageDraftDocument`, `publishPageDocument`, `unpublishPageDocument`) | Atomic transaction updates `published_tree`, `pages.status`, `page_publications`, `audit_logs` | Yes          | Yes                 | Unit/PG                            | Public `/services`, `/solutions` use client `useEffect` fetch        |
| Draft preview                            | **PARTIAL**                      | `visual-builder.tsx` (`View Live` link)                                                           | Links to live slug (`target="_blank"`)                                                         | No           | No                  | No                                 | No dedicated token-protected unpublished draft preview route         |
| Revision history & restoration           | **WORKING**                      | `builder.repository.ts`, `visual-builder.tsx`                                                     | Snapshots stored in `page_builder_revisions`; History tab restores into draft                  | Yes          | After publish       | Unit/PG                            | Requires manual Publish after restore                                |
| Dynamic routing                          | **WORKING**                      | `src/routes/$.tsx`, `src/components/unity/builder-public.tsx`                                     | `/$` loads published custom pages SSR; core routes use `BuilderPublicOverride`                 | Yes          | Yes                 | Unit/PG                            | Static routes don't SSR-load `publishedTree`                         |
| Navigation management                    | **NOT IMPLEMENTED** (in Builder) | `admin-manager.tsx`                                                                               | Nav links are managed in `site_settings` / `public-shell.tsx`, not in the builder              | No           | No                  | No                                 | Admins must edit navigation outside builder                          |
| SEO editing                              | **WORKING**                      | `visual-builder.tsx` (`seoOpen` dialog), `builder.repository.ts` (`updateBuilderPageSeo`)         | Updates `title`, `slug`, `seoTitle`, `seoDescription`, `canonicalUrl`, `robots`                | Yes          | Yes (`/$`)          | Build                              | Core static routes (`services.index.tsx`) still have static `head()` |

---

## 4. Part 3 — CRITICAL: Public Website vs Builder

### Why Services & Solutions Previously Diverged (Verified Code Evidence)

1. **Before repair:** `getOrInitPageDocument` (`src/db/repositories/builder.repository.ts`) only mapped `page.slug === "/"` to `buildHomepageDocument()`. All other pages (`/services` id `"1"`, `/solutions` id `"2"`) initialized a **2-node fallback** (`section -> container -> [heading, paragraph]`).
2. **Route decoupling:** `src/routes/services.index.tsx` and `src/routes/solutions.index.tsx` previously rendered `<ServicesPage />` and `<SolutionsPage />` directly without reading `page_documents.publishedTree`.
3. **Current repaired state:**
   - `buildPublicPageDocument` (`src/lib/builder/templates.ts` L505–578) now generates complete multi-section documents (`buildServicesPageDocument` L325, `buildSolutionsPageDocument` L361).
   - `getOrInitPageDocument` (`src/db/repositories/builder.repository.ts` L99–120) safely upgrades untouched 2-node fallback rows (`draftVersion === 1 && publishedVersion <= 1 && isFallbackPlaceholderTree(doc.draftTree)`).
   - `src/routes/services.index.tsx` and `src/routes/solutions.index.tsx` now wrap their fallback in `<BuilderPublicOverride slug="...">` (`src/components/unity/builder-public.tsx`).

### Comparison Table

| Dimension                         | Homepage (`/`)                                                                           | Services (`/services` & `/admin/pages/1/builder`)                                                                | Solutions (`/solutions` & `/admin/pages/2/builder`)                                                                  |
| --------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| **Public Component**              | `HomePage` (`src/components/unity/home.tsx`) -> `PageTreeRenderer` when published        | `BuilderPublicOverride` -> `PageTreeRenderer` when published, else `ServicesPage` (`public-pages.tsx` L37)       | `BuilderPublicOverride` -> `PageTreeRenderer` when published, else `SolutionsPage` (`public-pages.tsx` L72)          |
| **Builder Component**             | `VisualBuilderStudio` -> `PageTreeRenderer`                                              | `VisualBuilderStudio` -> `PageTreeRenderer`                                                                      | `VisualBuilderStudio` -> `PageTreeRenderer`                                                                          |
| **Content Source**                | `page_documents` + `collections` (`services`, `case-studies`)                            | `page_documents` (`services-intro`, `services-grid`, `services-process`, `services-cta`) + `services` collection | `page_documents` (`solutions-intro`, `solutions-grid`, `solutions-cta`) + static `solutions` array in `demo-data.ts` |
| **Same Component Tree?**          | Yes (after publish)                                                                      | Yes (after init/upgrade & publish)                                                                               | Yes (after init/upgrade & publish)                                                                                   |
| **Hardcoded Sections?**           | Fallback in `home.tsx`; `unity-hero` / `unity-cloud` have fixed internal JSX             | `ServiceCards` + `Process` + `ConsultationBanner`                                                                | `solution-grid` reads static `solutions` from `demo-data.ts`                                                         |
| **DB Content Ignored?**           | No                                                                                       | No (except `solutions` array is static in `demo-data.ts`)                                                        | Solutions list comes from `demo-data.ts`, not a DB table                                                             |
| **Contains All Public Sections?** | Yes (6 nodes)                                                                            | Yes (`unity-page-intro`, `unity-services`, `unity-process`, `unity-cta`)                                         | Yes (`unity-page-intro`, `unity-solutions`, `unity-cta`)                                                             |
| **Individual Elements Editable?** | Section-level props & inline text; internal cards/floating badges are not separate nodes | Section headings/descriptions inline; individual service cards inside `unity-services` are not separate nodes    | Header inline; individual solution cards inside `unity-solutions` are not separate nodes                             |
| **Publishing Changes Live Page?** | Yes                                                                                      | Yes (client-side after hydration)                                                                                | Yes (client-side after hydration)                                                                                    |
| **Publish Overwrite Risk?**       | Blocked if `children.length === 0`; allowed if user deletes sections down to 1 node      | Blocked if `children.length === 0`                                                                               | Blocked if `children.length === 0`                                                                                   |

---

## 5. Part 4 — Component Registry Audit

All 37 components are registered in `ELEMENT_REGISTRY` (`src/lib/builder/tree-ops.ts`) and rendered by `RenderNodeContent` (`src/components/unity/builder-renderer.tsx`).

| Type                                                                                                        | Category           | Container? | Internal Elements / Serialization                                                                                          | Black-Box Status                                                                               |
| ----------------------------------------------------------------------------------------------------------- | ------------------ | ---------- | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `section`, `container`, `group`, `flex`, `grid`, `columns`                                                  | `layout`           | Yes        | Independent child `BuilderNode[]`                                                                                          | Editable & nestable                                                                            |
| `spacer`, `divider`                                                                                         | `layout`           | No         | `height` / `color` props                                                                                                   | Leaf                                                                                           |
| `heading`, `paragraph`, `rich-text`, `image`, `button`, `icon`, `video`, `link`, `badge`                    | `basic`            | No         | Scalar props; inline editable (`heading`, `paragraph`, `button`, `badge`)                                                  | Leaf                                                                                           |
| `list`, `pricing`                                                                                           | `basic`/`advanced` | No         | Newline-delimited `items` / `features` via `LineItemsEditor`                                                               | Leaf (structured editor)                                                                       |
| `card`, `service-card`, `counter`, `progress`                                                               | `advanced`         | No         | Scalar props; inline editable (`title`, `description`)                                                                     | Leaf                                                                                           |
| `tabs`, `accordion`, `carousel`, `stats`, `timeline`                                                        | `advanced`         | No         | JSON-stringified props (`tabsJson`, `itemsJson`, `slidesJson`, `statsJson`, `stepsJson`) edited via `RepeatableListEditor` | **Semi-black-box:** items are edited in Inspector, not selectable as individual canvas nodes   |
| `unity-page-intro`                                                                                          | `unity`            | No         | Props (`eyebrow`, `title`, `description`, `ctaLabel`, `ctaHref`)                                                           | Partial: title/eyebrow/description inline-editable                                             |
| `unity-hero`                                                                                                | `unity`            | No         | Props (`eyebrow`, `headline`, `highlight`, `description`, `primaryLabel`, `secondaryLabel`, `imageSrc`)                    | **Black-box composite:** floating 3D feature cards & assurance checks are hardcoded JSX        |
| `unity-services`                                                                                            | `unity`            | No         | Props (`eyebrow`, `heading`, `description`, `showAll`) + renders `<ServiceCards>`                                          | **Black-box composite:** renders CMS `services` records; cards cannot be selected individually |
| `unity-solutions`                                                                                           | `unity`            | No         | Props (`eyebrow`, `heading`, `description`) + renders `solutions` from `demo-data.ts`                                      | **Black-box composite:** cards cannot be selected/reordered individually                       |
| `unity-process`, `unity-cloud`, `unity-security`, `unity-tech`, `unity-cta`, `unity-contact`, `unity-legal` | `unity`            | No         | Hardcoded Unity JSX sections (some expose `eyebrow`/`heading`/`description`)                                               | **Black-box composites**                                                                       |
| `unity-cases`, `unity-testimonials`, `unity-faq`, `unity-blog`, `unity-listing`                             | `dynamic`          | No         | Dynamic collection queries from `useDemo()`                                                                                | **Collection-bound black boxes**                                                               |
| `reusable-ref`                                                                                              | `unity`            | No         | Linked `reusableBlocks[blockId]` tree                                                                                      | Linked read-only instance in canvas                                                            |

---

## 6. Part 5 — Drag-and-Drop Engine Audit

- **Library:** `@dnd-kit/core` (`^6.3.1`) + `@dnd-kit/sortable` (`^10.0.0`) + `@dnd-kit/utilities` (`^3.2.2`).
- **Flow:**
  1. `VisualBuilderStudio` configures `PointerSensor({ distance: 6 })` and `KeyboardSensor(sortableKeyboardCoordinates)` with `closestCenter` collision detection (`visual-builder.tsx` L232).
  2. Palette items (`DraggablePaletteItem`) use `useDraggable({ id: "palette:" + type, data: { fromPalette: true, elementType: type } })`.
  3. Canvas nodes (`EditableNodeWrapper`) use `useSortable({ id: node.id, data: { nodeId: node.id, nodeType: node.type }, disabled: isLocked || isFree })`.
  4. Container drop zones (`ContainerChildren`) use `useDroppable({ id: "container:" + parentId })`.
  5. `handleDragEnd` (`visual-builder.tsx` L455) resolves `targetParentId` and `targetIndex` and calls `insertNode` or `moveNode`, updating React `doc` state (persisted via autosave/manual save, **not** direct DOM mutation).
- **Specific Scenarios:**
  - _Drag a heading / image / individual `service-card`:_ Supported via `.builder-drag-handle` in flow mode, or direct pointer drag in `positionMode === "free"`.
  - _Move a card inside `unity-services` or `unity-solutions`:_ **Unsupported** — those cards are rendered from CMS/static arrays inside a composite component, not separate `BuilderNode`s.
  - _Select 3 cards & drag them together:_ Supported **only** if all 3 are `service-card` nodes in `positionMode === "free"`. Flow-mode multi-drag is **not supported** via `@dnd-kit` (single `active` node only).
  - _Group 3 cards, resize group, move group to another section:_ Grouping (`Ctrl+G`) and resizing (`8` handles) are implemented in tree logic; moving the group to another section works via `useSortable` drag handle or `moveNode`.

---

## 7. Part 6 — Multi-Selection & Canva-Style Features

| Feature                         | Implementation Evidence                                                                   | Real Status                                                           |
| ------------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Single / Ctrl / Shift selection | `selectNode` (`visual-builder.tsx`), `EditableNodeWrapper` (`onClick`)                    | Code implemented; **NOT VERIFIED** in browser                         |
| Marquee selection               | `handleStagePointerDown` (`visual-builder.tsx`) computes viewport-rect intersection       | Code implemented; **NOT VERIFIED** in browser                         |
| Selection bounding box          | `.builder-node.selected` CSS outline + 8 `.builder-resize-handle` nodes per selected item | Per-node handles (no unified multi-selection outer bounding box)      |
| Multi-object movement           | `handleFreeDragPreview` / `handleFreeDragCommit` -> `nudgeNodes`                          | Works for `positionMode === "free"` only; **NOT VERIFIED** in browser |
| Grouping / Ungrouping           | `groupNodes` / `ungroupNode` (`tree-ops.ts`)                                              | **WORKING** in Vitest; **NOT VERIFIED** in browser                    |
| Group resizing                  | `startResize` on `"group"` node updates `width`/`height`                                  | Code implemented; **NOT VERIFIED** in browser                         |
| Alignment & Distribution        | `alignNodes` / `distributeNodes` (`tree-ops.ts`) + `.builder-floating-bar`                | **WORKING** in Vitest; **NOT VERIFIED** in browser                    |
| Snapping                        | `computeSnap` (`tree-ops.ts`) + `.builder-snap-guide`                                     | **WORKING** in Vitest; **NOT VERIFIED** in browser                    |
| Locking & Layer ordering        | `toggleNodeLock`, `bringForward`, `sendBackward`                                          | **WORKING** in Vitest; **NOT VERIFIED** in browser                    |

---

## 8. Part 7 — Inspector & Raw JSON Problems

1. **Previous state:** `tabsJson`, `itemsJson`, `slidesJson`, `statsJson`, `stepsJson`, `items`, and `features` were rendered as raw `<textarea>` fields in `visual-builder.tsx`.
2. **Current state:** `BuilderContentInspector` (`src/components/unity/builder-inspector.tsx`) replaces **all** of those raw JSON fields with `RepeatableListEditor` (Add, Remove, Duplicate, Move Up/Down) and `LineItemsEditor`.
3. **Remaining raw-ish controls:**
   - `BuilderContentInspector` generic fallback (L543–571) still renders raw `<input>`/`<textarea>` for scalar props on composite blocks (`unity-hero`, `unity-services`, `rich-text` `html` prop).
   - `StyleInspector` (`visual-builder.tsx`) uses plain text inputs for CSS values (e.g. `paddingTop`, `borderRadius`, `boxShadow`) rather than unit sliders or color pickers.
   - Multi-selection does **not** render a merged multi-object property inspector in the right sidebar (`selectedNode` inspects `selectedIds[0]`).

---

## 9. Part 8 — Editor UI & Responsiveness

- **CSS & Layout (`src/styles.css` L5378+):**
  - `.builder-studio` uses `position: fixed; inset: 0; z-index: 60; height: 100dvh; width: 100vw;`.
  - Left (`260px`, `200–450px`) and Right (`320px`, `260–500px`) panels use `.builder-resizer` handles with `localStorage` persistence (`unity-builder-layout-v1`), double-click reset, keyboard resize (`ArrowLeft`/`ArrowRight`/`Home`), and `@media (max-width: 1080px)` slide-over drawers.
  - `.builder-canvas-stage` scrolls independently (`flex: 1; overflow: auto`).
  - **Root cause of earlier tiny canvas / empty right space:** Fixed `270px + 290px` sidebars inside `.admin-main` + missing `.builder-columns` CSS + default `fitScale=true` at `1280px` caused a `42%` transform scale and stacked columns. Those were repaired, though **responsive public output** still lacks generated CSS media queries (see Part 11 #2).

---

## 10. Part 9 — Database & Publishing Safety

- **Tables (`src/db/schema.ts`):** `page_documents`, `page_builder_revisions`, `page_templates`, `reusable_blocks`, `page_publications`.
- **Draft vs Published Isolation:** `draft_tree` is strictly separated from `published_tree`. Public endpoints (`getPublishedPageDocumentBySlug`) only query `published_tree` when `pages.status = 'Published'`.
- **Concurrency & Transactions:** `savePageDraftDocument` enforces `expectedVersion === current.draftVersion` inside a transaction. `publishPageDocument` atomically updates `page_documents`, `pages`, `page_publications`, `page_builder_revisions`, and `audit_logs`.
- **Overwrite Guards:** `CORE_PUBLIC_SLUGS` blocks publishing `children.length === 0`, and `getOrInitPageDocument` only auto-upgrades untouched fallback rows (`draftVersion === 1 && publishedVersion <= 1 && isFallbackPlaceholderTree`).
- **Remaining Risk:** An admin can still delete all but 1 trivial block (e.g., a single Spacer) on `/services` and publish it; there is no schema-level minimum content check beyond `children.length === 0`.

---

## 11. Part 10 — Testing & Verification (Executed in This Session)

Executed non-destructively (`task-1966`, using `TEST_DATABASE_URL` pointing to `unity_database_test`):

- `npx tsc --noEmit`: **Passed** (`0` errors)
- `npm run lint`: **Passed** (`0` errors, `15` existing warnings including `react-hooks/exhaustive-deps` in `visual-builder.tsx` L294, L420)
- `npm test` (`vitest run`): **7 passed (7) test files, 34 passed (34) tests** (`demo-rules.test.ts` 9, `rbac.test.ts` 2, `cms-server.test.ts` 1, `visual-builder.test.ts` 7, `rag-enterprise.test.ts` 7, `db-postgres.test.ts` 7, `app-routing.test.tsx` 1)
- `npm run build`: **Passed** (`2639` modules transformed, built in `764ms`, generated `.output/nitro.json`)
- **Browser E2E Tests:** **0 executed** (no Playwright suite exists in `package.json`).

---

## 12. Part 11 — Ten Most Serious Architectural Problems

1. **[Critical] Public `PageTreeRenderer` ignores `tablet` and `mobile` style overrides:** `PublicNodeRenderer` (`builder-renderer.tsx` L1171) calls `mergeResponsiveStyle(node, "desktop")` only. Any `tablet`/`mobile` size, spacing, visibility, or `free` coordinate overrides saved in the builder **do not apply on the live public website**. _Fix:_ Emit scoped `<style>` `@media` rules per node ID or CSS custom properties for `tablet` (`<=1024px`) and `mobile` (`<=767px`). _(Complexity: Medium)_
2. **[Critical] Zero browser E2E test coverage for canvas interactions:** Marquee selection, 8-handle resizing, `@dnd-kit` nested drops, inline `contentEditable`, and visual parity between `/services` and `/admin/pages/1/builder` are untested in a real DOM/browser. _(Complexity: Medium)_
3. **[High] `BuilderPublicOverride` causes client-side hydration flash & ignores SEO `head()`:** Static routes (`/services`, `/solutions`, `/about`, etc.) render static fallback on SSR and swap to `publishedTree` in `useEffect`. _Fix:_ Move `getPublishedPageTreeFn` into TanStack Router `loader` + `head` on each route. _(Complexity: Low)_
4. **[High] Composite `unity-*` sections remain non-decomposed black boxes:** Cards inside `unity-services`, `unity-solutions`, `unity-hero`, and `unity-cloud` cannot be individually selected, styled, or reordered. _Fix:_ Provide a "Convert to Editable Grid/Elements" action or store section layouts as real child `BuilderNode` trees. _(Complexity: High)_
5. **[High] Legacy `PageBlockBuilder` (`src/components/unity/page-blocks.tsx`) coexists with `VisualBuilderStudio`:** Two separate page-building systems (`page_blocks` vs `page_documents`) confuse administrators and split persistence. _(Complexity: Low)_
6. **[Medium] Flow-layout multi-object drag-and-drop is unsupported:** `@dnd-kit` only drags a single `active` node; multi-drag only works for `positionMode === "free"`. _(Complexity: Medium)_
7. **[Medium] No unified multi-selection bounding box:** Multi-selected elements display individual selection borders/handles instead of one shared bounding box for collective resizing. _(Complexity: Medium)_
8. **[Medium] `StyleInspector` lacks typed visual controls & multi-select batch editing:** Spacing, colors, borders, and typography use raw text inputs and only edit `selectedIds[0]`. _(Complexity: Medium)_
9. **[Medium] `BuilderLayersPanel` lacks drag-to-reorder:** Layers can only be reordered via Up/Down buttons, not dragged across containers inside the navigator. _(Complexity: Medium)_
10. **[Low] Circular `reusable-ref` protection & draft preview token route missing:** `reusable-ref` lacks cycle detection, and "View Live" opens the published route rather than an authenticated `?preview=draft` view. _(Complexity: Low)_

---

## 13. Part 12 — Gap Analysis

| Required Feature           | Current Status      | Evidence                                                      | Missing Work                                                              | Priority     |
| -------------------------- | ------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------ |
| Complete page editing      | **PARTIAL**         | `templates.ts`, `builder-renderer.tsx`                        | Decompose composite `unity-*` blocks into editable child nodes            | High         |
| Individual element editing | **PARTIAL**         | `builder-renderer.tsx`, `builder-inspector.tsx`               | Inline rich-text formatting; card decomposition inside `unity-services`   | High         |
| Multi-object selection     | **NOT VERIFIED**    | `visual-builder.tsx` (`selectNode`, `handleStagePointerDown`) | Browser E2E verification; unified outer bounding box                      | High         |
| Multi-object dragging      | **PARTIAL**         | `handleFreeDragCommit`                                        | Support multi-sibling flow-layout drag in `@dnd-kit`                      | Medium       |
| Grouping & Ungrouping      | **WORKING** (logic) | `tree-ops.ts` (`groupNodes`, `ungroupNode`)                   | Browser E2E test                                                          | Medium       |
| Resizing                   | **NOT VERIFIED**    | `builder-renderer.tsx` (`startResize`)                        | Collective group/multi-object resize; E2E test                            | Medium       |
| Alignment & Distribution   | **WORKING** (logic) | `tree-ops.ts` (`alignNodes`, `distributeNodes`)               | Browser E2E test                                                          | Medium       |
| Snapping                   | **WORKING** (logic) | `tree-ops.ts` (`computeSnap`)                                 | Visual distance measurement labels (`px` gap callouts)                    | Low          |
| Nested containers          | **WORKING** (logic) | `ContainerChildren`, `moveNode`                               | Visual drop-line indicators inside nested containers                      | High         |
| Responsive layout editing  | **PARTIAL**         | `mergeResponsiveStyle` only uses `"desktop"` publicly         | Generate CSS `@media` rules for `tablet`/`mobile` in `PublicNodeRenderer` | **Critical** |
| Direct canvas editing      | **PARTIAL**         | `editableProps` (`contentEditable`)                           | Rich-text popover, direct image crop/replace overlay                      | Medium       |
| Real-time preview          | **PARTIAL**         | `BuilderPublicOverride` (`useEffect`)                         | SSR route `loader` integration + `?preview=draft`                         | High         |
| PostgreSQL persistence     | **WORKING**         | `builder.repository.ts`, `visual-builder.test.ts`             | Server-side Zod validation of `BuilderDocument` tree structure            | Medium       |
| Safe publishing            | **WORKING**         | `publishPageDocument` + `CORE_PUBLIC_SLUGS` guard             | Deprecate legacy `page_blocks`                                            | Medium       |

---

## 14. Part 13 — Recommended Repair Strategy

1. **Can the current architecture be repaired?** **Yes.** The Drizzle schema (`page_documents`), immutable `tree-ops.ts` command model, and shared `PageTreeRenderer` are sound and should **not** be rewritten from scratch.
2. **Does the interaction engine need replacement?** **No**, `@dnd-kit` + pointer-based free-mode dragging is appropriate, but needs better nested drop-line indicators and multi-sibling flow movement.
3. **Should the public renderer be unified?** **Yes**, move `getPublishedPageTreeFn` into SSR `loader` + `head()` on all core routes (`/services`, `/solutions`, `/about`, etc.) and emit real `@media` CSS rules in `PublicNodeRenderer` so `tablet`/`mobile` overrides actually take effect on the live site.
4. **Phased Repair Plan:**
   - **Phase 1 (Critical Parity & SSR):** Emit `@media` CSS for `tablet`/`mobile` in `PublicNodeRenderer`; move `BuilderPublicOverride` to route `loader`s; add Playwright E2E tests comparing `/services` vs `/admin/pages/1/builder` and `/solutions` vs `/admin/pages/2/builder`.
   - **Phase 2 (Decompose Composite Sections):** Replace black-box `unity-services`/`unity-solutions`/`unity-hero` renderers with editable child trees (or one-click "Detach & Edit Elements"), and retire legacy `page-blocks.tsx`.
   - **Phase 3 (UX Polish & Validation):** Add server-side Zod validation for `BuilderDocument`, drag-to-reorder in `BuilderLayersPanel`, color/slider controls in `StyleInspector`, and authenticated `?preview=draft` mode.

---

## 15. Final Assessment

The Visual Page Builder has a **solid PostgreSQL + immutable tree foundation** (34/34 unit & integration tests passing, clean TypeScript & production build), and its core parity/layout bugs have been structurally addressed. However, **two critical gaps remain before production sign-off**: (1) `PublicNodeRenderer` does not yet apply `tablet`/`mobile` responsive overrides on the live website, and (2) **zero automated browser E2E tests** have verified the interactive drag, resize, marquee, and visual parity workflows in a real browser.
