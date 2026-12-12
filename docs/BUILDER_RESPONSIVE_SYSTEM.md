# Unity Visual Builder Responsive System

- **Breakpoints:** `desktop` (base), `tablet` (`@media (max-width: 1024px)`), `mobile` (`@media (max-width: 767px)`).
- **Editor Preview:** `mergeResponsiveStyle(node, viewport)` cascades `desktop -> tablet -> mobile` inside `.builder-canvas-frame`.
- **Public Output:** `buildResponsiveTreeCss` (`src/lib/builder/responsive-css.ts`) emits sanitized scoped CSS rules (`[data-pub-node="<id>"]`) and `@media` blocks inside `PageTreeRenderer` so tablet and mobile overrides apply directly on the live website.
