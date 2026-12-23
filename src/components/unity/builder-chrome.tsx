import {
  AlertTriangle,
  Maximize2,
  Minimize2,
  Monitor,
  RotateCcw,
  Smartphone,
  Tablet,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

export type BuilderScope = "page" | "header" | "footer";
export type BuilderViewport = "desktop" | "tablet" | "mobile";

export function BuilderScopeSelector({
  scope,
  onChange,
  dirtyScopes = {},
}: {
  scope: BuilderScope;
  onChange: (next: BuilderScope) => void;
  dirtyScopes?: Partial<Record<BuilderScope, boolean>>;
}) {
  const options: Array<[BuilderScope, string]> = [
    ["page", "Page Content"],
    ["header", "Global Header"],
    ["footer", "Global Footer"],
  ];
  return (
    <div
      role="tablist"
      aria-label="Visual Builder editing scope"
      style={{
        display: "inline-flex",
        padding: "2px",
        borderRadius: "8px",
        background: "#f3eef9",
        border: "1px solid #e1d6f0",
        gap: "2px",
      }}
    >
      {options.map(([val, label]) => {
        const active = scope === val;
        const isDirty = !!dirtyScopes[val];
        return (
          <button
            key={val}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(val)}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
              padding: "0.3rem 0.65rem",
              fontSize: "0.76rem",
              fontWeight: active ? 700 : 500,
              borderRadius: "6px",
              border: "none",
              cursor: "pointer",
              background: active ? "#ffffff" : "transparent",
              color: active ? "#4c1d95" : "#6c5d7e",
              boxShadow: active ? "0 1px 3px rgba(46,16,101,0.12)" : "none",
              whiteSpace: "nowrap",
            }}
          >
            {label}
            {isDirty && (
              <span
                aria-hidden="true"
                title="Unsaved changes"
                style={{
                  width: "6px",
                  height: "6px",
                  borderRadius: "999px",
                  background: "#d97706",
                  display: "inline-block",
                }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}

export function BuilderSaveStatus({
  dirty,
  draftVersion,
  publishedVersion,
  statusLabel,
}: {
  dirty: boolean;
  draftVersion: number;
  publishedVersion?: number;
  statusLabel?: string;
}) {
  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
      <span
        className={`admin-ui-badge${dirty ? " warning" : " success"}`}
        data-testid="builder-draft-status"
      >
        {dirty ? "Unsaved edits" : statusLabel || `Draft v${draftVersion}`}
      </span>
      {typeof publishedVersion === "number" && (
        <span className="admin-ui-badge" title="Live published version">
          Live v{publishedVersion}
        </span>
      )}
    </div>
  );
}

export function BuilderViewportControls({
  viewport,
  onViewport,
  zoom,
  onZoom,
  fitMode,
  onToggleFit,
  fullscreen,
  onToggleFullscreen,
}: {
  viewport: BuilderViewport;
  onViewport: (v: BuilderViewport) => void;
  zoom: number;
  onZoom: (z: number) => void;
  fitMode: boolean;
  onToggleFit: () => void;
  fullscreen?: boolean;
  onToggleFullscreen?: () => void;
}) {
  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem" }}>
      <button
        type="button"
        className={viewport === "desktop" ? "btn-primary" : "btn-ghost"}
        style={{ padding: "0.35rem 0.5rem" }}
        aria-label="Desktop viewport"
        onClick={() => onViewport("desktop")}
      >
        <Monitor size={15} />
      </button>
      <button
        type="button"
        className={viewport === "tablet" ? "btn-primary" : "btn-ghost"}
        style={{ padding: "0.35rem 0.5rem" }}
        aria-label="Tablet viewport"
        onClick={() => onViewport("tablet")}
      >
        <Tablet size={15} />
      </button>
      <button
        type="button"
        className={viewport === "mobile" ? "btn-primary" : "btn-ghost"}
        style={{ padding: "0.35rem 0.5rem" }}
        aria-label="Mobile viewport"
        onClick={() => onViewport("mobile")}
      >
        <Smartphone size={15} />
      </button>
      <span style={{ width: "1px", height: "18px", background: "#e6def0", margin: "0 3px" }} />
      <button
        type="button"
        className="btn-ghost"
        aria-label="Zoom out"
        style={{ padding: "0.3rem" }}
        onClick={() => onZoom(Math.max(40, zoom - 10))}
      >
        <ZoomOut size={14} />
      </button>
      <button
        type="button"
        className="btn-ghost"
        title="Reset zoom to 100%"
        style={{
          padding: "0.2rem 0.35rem",
          fontSize: "0.75rem",
          fontWeight: 700,
          minWidth: "42px",
        }}
        onClick={() => onZoom(100)}
      >
        {fitMode ? "Fit" : `${zoom}%`}
      </button>
      <button
        type="button"
        className="btn-ghost"
        aria-label="Zoom in"
        style={{ padding: "0.3rem" }}
        onClick={() => onZoom(Math.min(130, zoom + 10))}
      >
        <ZoomIn size={14} />
      </button>
      <button
        type="button"
        className={fitMode ? "btn-secondary" : "btn-ghost"}
        style={{ padding: "0.25rem 0.5rem", fontSize: "0.72rem", fontWeight: 600 }}
        onClick={onToggleFit}
      >
        Fit
      </button>
      {onToggleFullscreen && (
        <button
          type="button"
          className="btn-ghost"
          aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen canvas"}
          style={{ padding: "0.3rem" }}
          onClick={onToggleFullscreen}
        >
          {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
        </button>
      )}
    </div>
  );
}

export function BuilderConflictDialog({
  message,
  onReload,
}: {
  message: string;
  onReload: () => void;
}) {
  return (
    <div
      role="alert"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "1rem",
        padding: "0.65rem 1rem",
        background: "#fef2f2",
        borderBottom: "1px solid #fecaca",
        color: "#991b1b",
        fontSize: "0.84rem",
      }}
    >
      <span style={{ display: "inline-flex", alignItems: "center", gap: "0.5rem" }}>
        <AlertTriangle size={15} />
        <span>
          <strong>Version Conflict:</strong> {message} — reload to merge the latest saved version
          without overwriting newer changes.
        </span>
      </span>
      <button type="button" className="btn-secondary" onClick={onReload}>
        <RotateCcw size={14} /> Reload Latest
      </button>
    </div>
  );
}
