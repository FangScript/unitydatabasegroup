import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Copy,
  CornerLeftUp,
  Crosshair,
  Eye,
  EyeOff,
  Group,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Ungroup,
  Unlock,
  Upload,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ELEMENT_REGISTRY } from "@/lib/builder/tree-ops";
import type { BuilderNode, StyleBlock, ViewportMode } from "@/lib/builder/types";
import { images } from "./media";
import { MediaPicker } from "./media-picker";

function safeParseArray<T extends Record<string, string>>(raw: unknown, fallback: T[]): T[] {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : fallback;
  } catch {
    return fallback;
  }
}

function RepeatableListEditor<T extends Record<string, string>>({
  title,
  items,
  fields,
  newItem,
  onChange,
}: {
  title: string;
  items: T[];
  fields: { key: keyof T; label: string; multiline?: boolean }[];
  newItem: () => T;
  onChange: (next: T[]) => void;
}) {
  const move = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= items.length) return;
    const copy = [...items];
    const [picked] = copy.splice(idx, 1);
    copy.splice(target, 0, picked!);
    onChange(copy);
  };

  return (
    <div className="builder-repeat-editor">
      <div className="builder-repeat-head">
        <strong>{title}</strong>
        <button
          type="button"
          className="builder-mini-btn"
          onClick={() => onChange([...items, newItem()])}
        >
          <Plus size={12} /> Add
        </button>
      </div>
      {items.map((item, idx) => (
        <div key={idx} className="builder-repeat-card">
          <div className="builder-repeat-actions">
            <span>#{idx + 1}</span>
            <div>
              <button
                type="button"
                className="table-action"
                aria-label="Move up"
                disabled={idx === 0}
                onClick={() => move(idx, -1)}
              >
                <ArrowUp size={12} />
              </button>
              <button
                type="button"
                className="table-action"
                aria-label="Move down"
                disabled={idx === items.length - 1}
                onClick={() => move(idx, 1)}
              >
                <ArrowDown size={12} />
              </button>
              <button
                type="button"
                className="table-action"
                aria-label="Duplicate item"
                onClick={() =>
                  onChange([...items.slice(0, idx + 1), { ...item }, ...items.slice(idx + 1)])
                }
              >
                <Copy size={12} />
              </button>
              <button
                type="button"
                className="table-action"
                aria-label="Remove item"
                onClick={() => onChange(items.filter((_, i) => i !== idx))}
              >
                <Trash2 size={12} />
              </button>
            </div>
          </div>
          {fields.map((f) => (
            <label key={String(f.key)}>
              {f.label}
              {f.multiline ? (
                <textarea
                  rows={2}
                  value={item[f.key] ?? ""}
                  onChange={(e) =>
                    onChange(
                      items.map((row, i) =>
                        i === idx ? { ...row, [f.key]: e.target.value } : row,
                      ),
                    )
                  }
                />
              ) : (
                <input
                  value={item[f.key] ?? ""}
                  onChange={(e) =>
                    onChange(
                      items.map((row, i) =>
                        i === idx ? { ...row, [f.key]: e.target.value } : row,
                      ),
                    )
                  }
                />
              )}
            </label>
          ))}
        </div>
      ))}
    </div>
  );
}

function LineItemsEditor({
  title,
  value,
  onChange,
}: {
  title: string;
  value: string;
  onChange: (next: string) => void;
}) {
  const lines = value.split("\n");
  const updateLines = (next: string[]) => onChange(next.join("\n"));

  return (
    <div className="builder-repeat-editor">
      <div className="builder-repeat-head">
        <strong>{title}</strong>
        <button
          type="button"
          className="builder-mini-btn"
          onClick={() => updateLines([...lines, "New item"])}
        >
          <Plus size={12} /> Add
        </button>
      </div>
      {lines.map((line, idx) => (
        <div key={idx} style={{ display: "flex", gap: "4px", alignItems: "center" }}>
          <input
            value={line}
            onChange={(e) => updateLines(lines.map((l, i) => (i === idx ? e.target.value : l)))}
          />
          <button
            type="button"
            className="table-action"
            aria-label="Move item up"
            disabled={idx === 0}
            onClick={() => {
              const copy = [...lines];
              const [picked] = copy.splice(idx, 1);
              copy.splice(idx - 1, 0, picked!);
              updateLines(copy);
            }}
          >
            <ArrowUp size={12} />
          </button>
          <button
            type="button"
            className="table-action"
            aria-label="Remove line"
            onClick={() => updateLines(lines.filter((_, i) => i !== idx))}
          >
            <Trash2 size={12} />
          </button>
        </div>
      ))}
    </div>
  );
}

export function BuilderContentInspector({
  node,
  viewport,
  onUpdateProps,
  onUpdateStyle,
  onDetachCollection,
  onUploadImage,
}: {
  node: BuilderNode;
  viewport: ViewportMode;
  onUpdateProps: (patch: Record<string, string | number | boolean | null>) => void;
  onUpdateStyle: (viewport: ViewportMode, patch: Partial<StyleBlock>) => void;
  onDetachCollection?: () => void;
  onUploadImage?: (file: File) => Promise<string | null>;
}) {
  const [uploadingImg, setUploadingImg] = useState(false);
  const p = node.props;
  const activeStyle = node.styles?.[viewport] ?? {};

  // Structured editors for JSON-backed or specialized elements
  if (node.type === "stats") {
    const items = safeParseArray<{ value: string; label: string }>(p["statsJson"], []);
    return (
      <RepeatableListEditor
        title="Statistics Items"
        items={items}
        fields={[
          { key: "value", label: "Value" },
          { key: "label", label: "Label" },
        ]}
        newItem={() => ({ value: "99.9%", label: "New Metric" })}
        onChange={(next) => onUpdateProps({ statsJson: JSON.stringify(next) })}
      />
    );
  }

  if (node.type === "tabs") {
    const items = safeParseArray<{ label: string; content: string }>(p["tabsJson"], []);
    return (
      <RepeatableListEditor
        title="Tabs"
        items={items}
        fields={[
          { key: "label", label: "Tab Label" },
          { key: "content", label: "Panel Content", multiline: true },
        ]}
        newItem={() => ({ label: "New Tab", content: "Tab details…" })}
        onChange={(next) => onUpdateProps({ tabsJson: JSON.stringify(next) })}
      />
    );
  }

  if (node.type === "accordion") {
    const items = safeParseArray<{ q: string; a: string }>(p["itemsJson"], []);
    return (
      <RepeatableListEditor
        title="Accordion Questions"
        items={items}
        fields={[
          { key: "q", label: "Question" },
          { key: "a", label: "Answer", multiline: true },
        ]}
        newItem={() => ({ q: "New question?", a: "Answer details…" })}
        onChange={(next) => onUpdateProps({ itemsJson: JSON.stringify(next) })}
      />
    );
  }

  if (node.type === "carousel") {
    const items = safeParseArray<{ title: string; text: string }>(p["slidesJson"], []);
    return (
      <RepeatableListEditor
        title="Carousel Slides"
        items={items}
        fields={[
          { key: "title", label: "Slide Title" },
          { key: "text", label: "Slide Description", multiline: true },
        ]}
        newItem={() => ({ title: "New Slide", text: "Highlight details…" })}
        onChange={(next) => onUpdateProps({ slidesJson: JSON.stringify(next) })}
      />
    );
  }

  if (node.type === "timeline") {
    const items = safeParseArray<{ title: string; detail: string }>(p["stepsJson"], []);
    return (
      <RepeatableListEditor
        title="Timeline Steps"
        items={items}
        fields={[
          { key: "title", label: "Step Title" },
          { key: "detail", label: "Step Detail", multiline: true },
        ]}
        newItem={() => ({ title: "New Step", detail: "Step description…" })}
        onChange={(next) => onUpdateProps({ stepsJson: JSON.stringify(next) })}
      />
    );
  }

  if (node.type === "heading") {
    return (
      <div className="builder-prop-stack">
        <label>
          Heading Text
          <textarea
            rows={2}
            value={String(p["text"] ?? "")}
            onChange={(e) => onUpdateProps({ text: e.target.value })}
          />
        </label>
        <label>
          Heading Level
          <select
            value={String(p["level"] ?? 2)}
            onChange={(e) => onUpdateProps({ level: Number(e.target.value) })}
          >
            <option value="1">H1 (Hero Title)</option>
            <option value="2">H2 (Section Title)</option>
            <option value="3">H3 (Card Title)</option>
            <option value="4">H4 (Subheading)</option>
          </select>
        </label>
      </div>
    );
  }

  if (node.type === "button") {
    return (
      <div className="builder-prop-stack">
        <label>
          Button Label
          <input
            value={String(p["label"] ?? "")}
            onChange={(e) => onUpdateProps({ label: e.target.value })}
          />
        </label>
        <label>
          Target URL
          <input
            value={String(p["href"] ?? "/contact")}
            onChange={(e) => onUpdateProps({ href: e.target.value })}
          />
        </label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
          <label>
            Variant
            <select
              value={String(p["variant"] ?? "primary")}
              onChange={(e) => onUpdateProps({ variant: e.target.value })}
            >
              <option value="primary">Primary Purple</option>
              <option value="outline">Outline</option>
            </select>
          </label>
          <label>
            Size
            <select
              value={String(p["size"] ?? "md")}
              onChange={(e) => onUpdateProps({ size: e.target.value })}
            >
              <option value="sm">Small</option>
              <option value="md">Medium</option>
              <option value="lg">Large</option>
            </select>
          </label>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
          <label>
            Icon
            <select
              value={String(p["icon"] ?? "arrow-up-right")}
              onChange={(e) => onUpdateProps({ icon: e.target.value })}
            >
              <option value="arrow-up-right">Arrow Up-Right</option>
              <option value="arrow-right">Arrow Right</option>
              <option value="sparkles">Sparkles</option>
              <option value="none">No Icon</option>
            </select>
          </label>
          <label>
            Alignment
            <select
              value={String(p["alignment"] ?? "")}
              onChange={(e) => onUpdateProps({ alignment: e.target.value })}
            >
              <option value="">Inline (Auto)</option>
              <option value="left">Left</option>
              <option value="center">Center</option>
              <option value="right">Right</option>
            </select>
          </label>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
          <label>
            Background Color
            <input
              type="text"
              placeholder="#6d28d9"
              value={String(p["backgroundColor"] ?? "")}
              onChange={(e) => onUpdateProps({ backgroundColor: e.target.value })}
            />
          </label>
          <label>
            Text Color
            <input
              type="text"
              placeholder="#ffffff"
              value={String(p["textColor"] ?? "")}
              onChange={(e) => onUpdateProps({ textColor: e.target.value })}
            />
          </label>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
          <label>
            Border Radius
            <input
              type="text"
              placeholder="9999px"
              value={String(p["borderRadius"] ?? "")}
              onChange={(e) => onUpdateProps({ borderRadius: e.target.value })}
            />
          </label>
          <label>
            Padding
            <input
              type="text"
              placeholder="10px 20px"
              value={String(p["padding"] ?? "")}
              onChange={(e) => onUpdateProps({ padding: e.target.value })}
            />
          </label>
        </div>
        <label style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <input
            type="checkbox"
            checked={Boolean(p["openInNewTab"])}
            onChange={(e) => onUpdateProps({ openInNewTab: e.target.checked })}
          />
          Open in new tab
        </label>
      </div>
    );
  }

  if (node.type === "list") {
    return (
      <LineItemsEditor
        title="Checklist Items"
        value={String(p["items"] ?? "")}
        onChange={(next) => onUpdateProps({ items: next })}
      />
    );
  }

  if (node.type === "pricing") {
    return (
      <div className="builder-prop-stack">
        <label>
          Tier Title
          <input
            value={String(p["title"] ?? "")}
            onChange={(e) => onUpdateProps({ title: e.target.value })}
          />
        </label>
        <label>
          Subtitle
          <input
            value={String(p["subtitle"] ?? "")}
            onChange={(e) => onUpdateProps({ subtitle: e.target.value })}
          />
        </label>
        <LineItemsEditor
          title="Included Features"
          value={String(p["features"] ?? "")}
          onChange={(next) => onUpdateProps({ features: next })}
        />
      </div>
    );
  }

  if (node.type === "image" || node.type === "service-card") {
    const imgKey = node.type === "image" ? "src" : "image";
    return (
      <div className="builder-prop-stack">
        {node.type === "service-card" && (
          <>
            <label>
              Card Title
              <input
                value={String(p["title"] ?? "")}
                onChange={(e) => onUpdateProps({ title: e.target.value })}
              />
            </label>
            <label>
              Description
              <textarea
                rows={3}
                value={String(p["description"] ?? "")}
                onChange={(e) => onUpdateProps({ description: e.target.value })}
              />
            </label>
            <label>
              CTA Label
              <input
                value={String(p["ctaLabel"] ?? "")}
                onChange={(e) => onUpdateProps({ ctaLabel: e.target.value })}
              />
            </label>
            <label>
              CTA URL
              <input
                value={String(p["ctaHref"] ?? "")}
                onChange={(e) => onUpdateProps({ ctaHref: e.target.value })}
              />
            </label>
          </>
        )}
        <MediaPicker
          label="Image URL / Media Library"
          value={String(p[imgKey] ?? "")}
          onChange={(url) => onUpdateProps({ [imgKey]: url })}
        />
        {onUploadImage && (
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <label
              className="button button-outline"
              style={{
                padding: "6px 10px",
                fontSize: "11px",
                minHeight: "auto",
                cursor: uploadingImg ? "wait" : "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              <Upload size={13} />
              {uploadingImg ? "Uploading..." : "Replace / Upload Image"}
              <input
                type="file"
                accept="image/*"
                style={{ display: "none" }}
                disabled={uploadingImg}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setUploadingImg(true);
                  try {
                    const url = await onUploadImage(file);
                    if (url) onUpdateProps({ [imgKey]: url });
                  } finally {
                    setUploadingImg(false);
                    e.target.value = "";
                  }
                }}
              />
            </label>
          </div>
        )}
        {node.type === "image" && (
          <>
            <div className="builder-crop-preview">
              <img
                src={
                  String(p["src"] ?? "/assets/hero-premium.png") in images
                    ? images[String(p["src"]) as keyof typeof images]
                    : String(p["src"] ?? "/assets/hero-premium.png")
                }
                alt={String(p["alt"] ?? "")}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: String(p["objectFit"] ?? "cover") as "cover" | "contain" | "fill",
                  objectPosition: `${Number(p["cropX"] ?? 50)}% ${Number(p["cropY"] ?? 50)}%`,
                  transform: `scale(${Number(p["cropZoom"] ?? 100) / 100})`,
                  transformOrigin: `${Number(p["cropX"] ?? 50)}% ${Number(p["cropY"] ?? 50)}%`,
                }}
              />
            </div>
            <label>
              Alt Text
              <input
                value={String(p["alt"] ?? "")}
                onChange={(e) => onUpdateProps({ alt: e.target.value })}
              />
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
              <label>
                Object Fit
                <select
                  value={String(p["objectFit"] ?? "cover")}
                  onChange={(e) => onUpdateProps({ objectFit: e.target.value })}
                >
                  <option value="cover">Cover</option>
                  <option value="contain">Contain</option>
                  <option value="fill">Fill</option>
                </select>
              </label>
              <label>
                Aspect Ratio
                <select
                  value={String(p["aspectRatio"] ?? "auto")}
                  onChange={(e) => onUpdateProps({ aspectRatio: e.target.value })}
                >
                  <option value="auto">Auto</option>
                  <option value="16/9">16:9</option>
                  <option value="4/3">4:3</option>
                  <option value="3/2">3:2</option>
                  <option value="1/1">1:1 Square</option>
                </select>
              </label>
            </div>
            <div
              style={{
                border: "1px solid var(--border)",
                borderRadius: "10px",
                padding: "8px 10px",
                display: "flex",
                flexDirection: "column",
                gap: "6px",
              }}
            >
              <div
                style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
              >
                <strong style={{ fontSize: "11px" }}>Crop & Framing</strong>
                <button
                  type="button"
                  className="builder-mini-btn"
                  title="Reset Crop"
                  onClick={() => onUpdateProps({ cropX: 50, cropY: 50, cropZoom: 100 })}
                >
                  <RotateCcw size={11} /> Reset
                </button>
              </div>
              <label style={{ fontSize: "11px" }}>
                Crop X ({Number(p["cropX"] ?? 50)}%)
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Number(p["cropX"] ?? 50)}
                  onChange={(e) => onUpdateProps({ cropX: Number(e.target.value) })}
                />
              </label>
              <label style={{ fontSize: "11px" }}>
                Crop Y ({Number(p["cropY"] ?? 50)}%)
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Number(p["cropY"] ?? 50)}
                  onChange={(e) => onUpdateProps({ cropY: Number(e.target.value) })}
                />
              </label>
              <label style={{ fontSize: "11px" }}>
                Crop Zoom ({Number(p["cropZoom"] ?? 100)}%)
                <input
                  type="range"
                  min={100}
                  max={250}
                  value={Number(p["cropZoom"] ?? 100)}
                  onChange={(e) => onUpdateProps({ cropZoom: Number(e.target.value) })}
                />
              </label>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
              <label>
                Width
                <input
                  placeholder="100% or 480px"
                  value={activeStyle.width ?? ""}
                  onChange={(e) => onUpdateStyle(viewport, { width: e.target.value })}
                />
              </label>
              <label>
                Height
                <input
                  placeholder="auto or 320px"
                  value={activeStyle.height ?? ""}
                  onChange={(e) => onUpdateStyle(viewport, { height: e.target.value })}
                />
              </label>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
              <label>
                Max Width
                <input
                  placeholder="100% or 420px"
                  value={String(p["maxWidth"] ?? "")}
                  onChange={(e) => onUpdateProps({ maxWidth: e.target.value })}
                />
              </label>
              <label>
                Border Radius
                <input
                  placeholder="12px"
                  value={String(p["borderRadius"] ?? "")}
                  onChange={(e) => onUpdateProps({ borderRadius: e.target.value })}
                />
              </label>
            </div>
            <label>
              Alignment
              <select
                value={String(p["alignment"] ?? "")}
                onChange={(e) => onUpdateProps({ alignment: e.target.value })}
              >
                <option value="">Default</option>
                <option value="left">Left</option>
                <option value="center">Center</option>
                <option value="right">Right</option>
              </select>
            </label>
          </>
        )}
        <div>
          <strong style={{ fontSize: "11px" }}>Media Library Assets</strong>
          <div className="builder-media-chips">
            {Object.keys(images).map((k) => (
              <button
                key={k}
                type="button"
                className="button button-outline"
                style={{ padding: "4px 8px", fontSize: "10px", minHeight: "auto" }}
                onClick={() => onUpdateProps({ [imgKey]: k })}
              >
                {k}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="builder-prop-stack">
      {(node.type === "unity-services" ||
        node.type === "unity-solutions" ||
        node.type === "unity-hero" ||
        node.type === "unity-page-intro" ||
        node.type === "unity-cta") && (
        <div className="builder-collection-note">
          <strong>Connected Unity Section</strong>
          <p>
            {node.type === "unity-hero" ||
            node.type === "unity-page-intro" ||
            node.type === "unity-cta" ? (
              "Section layout uses the branded Unity preset."
            ) : (
              <>
                Cards sync from{" "}
                <Link to="/admin/$section" params={{ section: "services" }}>
                  Services CMS
                </Link>
                .
              </>
            )}{" "}
            To edit every internal image, heading, badge, and button independently on the canvas,
            detach into editable nodes:
          </p>
          {onDetachCollection && (
            <button
              type="button"
              className="builder-mini-btn"
              style={{ marginTop: "8px" }}
              onClick={onDetachCollection}
            >
              Detach into Editable Elements
            </button>
          )}
        </div>
      )}
      {Object.entries(p).map(([key, val]) => (
        <label key={key}>
          {key}
          {typeof val === "boolean" ? (
            <input
              type="checkbox"
              checked={val}
              onChange={(e) => onUpdateProps({ [key]: e.target.checked })}
            />
          ) : typeof val === "number" ? (
            <input
              type="number"
              value={val}
              onChange={(e) => onUpdateProps({ [key]: Number(e.target.value) || 0 })}
            />
          ) : String(val ?? "").length > 60 ? (
            <textarea
              rows={3}
              value={String(val ?? "")}
              onChange={(e) => onUpdateProps({ [key]: e.target.value })}
            />
          ) : (
            <input
              value={String(val ?? "")}
              onChange={(e) => onUpdateProps({ [key]: e.target.value })}
            />
          )}
        </label>
      ))}
    </div>
  );
}

export function BuilderLayersPanel({
  nodes,
  selectedId,
  selectedIds,
  parentId,
  canGroup,
  canUngroup,
  onSelect,
  onRename,
  onToggleHidden,
  onToggleLock,
  onMoveStep,
  onDuplicate,
  onDelete,
  onGroup,
  onUngroup,
}: {
  nodes: BuilderNode[];
  selectedId: string | null;
  selectedIds: string[];
  parentId: string | null;
  canGroup: boolean;
  canUngroup: boolean;
  onSelect: (id: string, mods?: { ctrl?: boolean; shift?: boolean }) => void;
  onRename: (id: string, label: string) => void;
  onToggleHidden: (id: string, hidden: boolean) => void;
  onToggleLock: (id: string) => void;
  onMoveStep: (id: string, dir: -1 | 1) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onGroup: () => void;
  onUngroup: () => void;
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftLabel, setDraftLabel] = useState("");

  const locateOnCanvas = (id: string, mods?: { ctrl?: boolean; shift?: boolean }) => {
    onSelect(id, mods);
    const el = document.querySelector(`[data-node-id="${id}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const renderTree = (items: BuilderNode[], depth = 0): ReactNode =>
    items.map((node, idx) => {
      const hasChildren = (node.children?.length ?? 0) > 0;
      const isCollapsed = Boolean(collapsed[node.id]);
      const isHidden = Boolean(node.styles?.desktop?.hidden);
      const isLocked = Boolean(node.locked);
      const isSelected = selectedIds.includes(node.id) || selectedId === node.id;
      const label = node.label || ELEMENT_REGISTRY[node.type]?.label || node.type;
      return (
        <div key={node.id}>
          <div
            className={`builder-layer-row ${isSelected ? "selected" : ""}`}
            style={{ paddingLeft: `${8 + depth * 14}px` }}
            onClick={(e) =>
              locateOnCanvas(node.id, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey })
            }
          >
            <button
              type="button"
              className="builder-layer-chev"
              aria-label={isCollapsed ? "Expand" : "Collapse"}
              onClick={(e) => {
                e.stopPropagation();
                setCollapsed((c) => ({ ...c, [node.id]: !c[node.id] }));
              }}
              style={{ visibility: hasChildren ? "visible" : "hidden" }}
            >
              {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
            </button>
            {editingId === node.id ? (
              <input
                className="builder-layer-input"
                autoFocus
                value={draftLabel}
                onChange={(e) => setDraftLabel(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                onBlur={() => {
                  onRename(node.id, draftLabel.trim() || label);
                  setEditingId(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    onRename(node.id, draftLabel.trim() || label);
                    setEditingId(null);
                  } else if (e.key === "Escape") {
                    setEditingId(null);
                  }
                }}
              />
            ) : (
              <span
                className="builder-layer-label"
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setEditingId(node.id);
                  setDraftLabel(label);
                }}
                title={`${label} (${node.type}) — double-click to rename`}
              >
                {label}
              </span>
            )}
            <div className="builder-layer-actions" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="table-action"
                title="Rename"
                aria-label={`Rename ${label}`}
                onClick={() => {
                  setEditingId(node.id);
                  setDraftLabel(label);
                }}
              >
                <Pencil size={11} />
              </button>
              <button
                type="button"
                className="table-action"
                title={isHidden ? "Show element" : "Hide element"}
                aria-label={isHidden ? "Show" : "Hide"}
                onClick={() => onToggleHidden(node.id, !isHidden)}
              >
                {isHidden ? <EyeOff size={11} /> : <Eye size={11} />}
              </button>
              <button
                type="button"
                className="table-action"
                title={isLocked ? "Unlock layer" : "Lock layer"}
                aria-label={isLocked ? "Unlock" : "Lock"}
                onClick={() => onToggleLock(node.id)}
              >
                {isLocked ? <Lock size={11} /> : <Unlock size={11} />}
              </button>
              <button
                type="button"
                className="table-action"
                title="Bring forward"
                disabled={idx === items.length - 1}
                onClick={() => onMoveStep(node.id, 1)}
              >
                <ArrowDown size={11} />
              </button>
              <button
                type="button"
                className="table-action"
                title="Send backward"
                disabled={idx === 0}
                onClick={() => onMoveStep(node.id, -1)}
              >
                <ArrowUp size={11} />
              </button>
              <button
                type="button"
                className="table-action"
                title="Duplicate"
                onClick={() => onDuplicate(node.id)}
              >
                <Copy size={11} />
              </button>
              <button
                type="button"
                className="table-action"
                title="Delete"
                onClick={() => onDelete(node.id)}
              >
                <Trash2 size={11} />
              </button>
            </div>
          </div>
          {hasChildren && !isCollapsed && renderTree(node.children!, depth + 1)}
        </div>
      );
    });

  return (
    <div className="builder-left-body" style={{ gap: "8px" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "4px",
        }}
      >
        <strong style={{ fontSize: "12px" }}>Page Layers</strong>
        <div style={{ display: "flex", gap: "4px" }}>
          {canGroup && (
            <button
              type="button"
              className="builder-mini-btn"
              onClick={onGroup}
              title="Group selected (Ctrl+G)"
            >
              <Group size={12} /> Group
            </button>
          )}
          {canUngroup && (
            <button
              type="button"
              className="builder-mini-btn"
              onClick={onUngroup}
              title="Ungroup (Ctrl+Shift+G)"
            >
              <Ungroup size={12} /> Ungroup
            </button>
          )}
          {parentId && parentId !== "root" && (
            <button
              type="button"
              className="builder-mini-btn"
              onClick={() => locateOnCanvas(parentId)}
              title="Select parent container"
            >
              <CornerLeftUp size={12} /> Parent
            </button>
          )}
          {selectedId && (
            <button
              type="button"
              className="builder-mini-btn"
              onClick={() => locateOnCanvas(selectedId)}
              title="Scroll to selected on canvas"
            >
              <Crosshair size={12} /> Locate
            </button>
          )}
        </div>
      </div>
      {nodes.length === 0 ? (
        <p style={{ fontSize: "11px", color: "var(--muted-foreground)" }}>
          No elements on this page yet.
        </p>
      ) : (
        <div className="builder-layers-tree">{renderTree(nodes)}</div>
      )}
    </div>
  );
}
