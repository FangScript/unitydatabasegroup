# Unity Visual Builder Architecture

- **Authoritative Storage:** PostgreSQL `page_documents` (`draft_tree`, `published_tree`, `draft_version`, `published_version`) managed via Drizzle ORM (`src/db/schema.ts`, `src/db/repositories/builder.repository.ts`).
- **SSR Public Rendering:** Core routes (`/services`, `/solutions`, `/about`, `/how-we-work`, `/case-studies`, `/insights`, `/contact`, `/privacy`, `/terms`) and `/$` load `getPublishedPageTreeFn` in TanStack Router `loader`s and render via `<BuilderPublicOverride>` -> `<PageTreeRenderer>`.
- **Editor Studio:** Lazy-loaded 4-area `VisualBuilderStudio` (`src/components/unity/visual-builder.tsx`) with `@dnd-kit` flow dragging, pointer-based free positioning & resizing, `localStorage` resizable panels, and `BuilderLayersPanel` / `BuilderContentInspector` (`src/components/unity/builder-inspector.tsx`).
