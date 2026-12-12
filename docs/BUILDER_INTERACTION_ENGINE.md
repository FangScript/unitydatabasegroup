# Unity Visual Builder Interaction Engine

- **Multi-Selection:** Single click, `Ctrl/Cmd + Click` (toggle), `Shift + Click` (additive), `Ctrl/Cmd + A` (container siblings), `Escape` (clear), and empty-stage Marquee box intersection (`handleStagePointerDown`). `normalizeSelection` prevents double-selecting ancestor + descendant.
- **Grouping & Locking:** `groupNodes` (`Ctrl/Cmd + G`) and `ungroupNode` (`Ctrl/Cmd + Shift + G`) preserve flow order or local free-position coordinates. `toggleNodeLock` disables drag, resize, nudge, and delete.
- **Resizing & Snapping:** 8 resize handles (`nw..w`) with `Shift`/image aspect-ratio preservation; `computeSnap` snaps free-positioned elements to sibling edges/centers and `8px` grid (`Alt` disables snap).
- **Alignment & Distribution:** Floating multi-selection toolbar aligns relative to Selection, Parent, or Canvas and distributes 3+ items horizontally/vertically.
