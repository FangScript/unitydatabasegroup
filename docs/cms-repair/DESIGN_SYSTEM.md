# Unified Admin Design System

All styles are strictly scoped under `.admin-app` in `src/styles.css` so public website styling is completely unaffected.

## Design Tokens

- `--admin-surface`: `#ffffff`
- `--admin-bg`: `#f6f2fc`
- `--admin-border`: `rgba(109, 40, 217, 0.14)`
- `--admin-border-strong`: `rgba(109, 40, 217, 0.28)`
- `--admin-ink`: `#2e1065`
- `--admin-ink-soft`: `#5b4b73`
- `--admin-accent`: `#6d28d9`
- `--admin-radius`: `12px`

## Reusable Primitives (`src/components/unity/admin-ui.tsx`)

- `AdminPage` — vertical layout shell (`gap: 1.25rem`)
- `AdminPageHeader` — eyebrow, title, description, action buttons
- `AdminCard` / `AdminSection` — consistent bordered white panel (`padding: 1.25rem`)
- `AdminButton` — `primary | secondary | danger | ghost` (`min-height: 40px`)
- `AdminStatusBadge` — `default | success | warning | danger`
- `AdminEmptyState` — accessible empty state with optional CTA

## Form Standards

- Inputs/selects: `min-height: 42px`, visible `1px solid #d9d0ea` border, purple focus ring (`0 0 0 3px rgba(109, 40, 217, 0.14)`).
- Textareas: `min-height: 108px`, vertical resize.
- Labels: block flex column (`gap: 0.4rem`, `0.82rem`, `font-weight: 600`); checkbox/radio labels stay inline automatically via `:has(> input[type="checkbox"])`.
