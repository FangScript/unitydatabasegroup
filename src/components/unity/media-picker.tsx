import { useMemo, useState } from "react";
import { Image as ImageIcon, Search, X } from "lucide-react";
import { BUILTIN_MEDIA_ASSETS, MEDIA_FOLDERS } from "@/lib/media-library";
import { useOptionalDemo } from "./demo-context";
import { images } from "./media";

type PickerAsset = {
  id: string;
  title: string;
  url: string;
  folder: string;
  origin: "builtin" | "uploaded";
  subtitle?: string;
};

export function MediaPicker({
  value,
  onChange,
  label = "Illustration / Image",
}: {
  value: string;
  onChange: (url: string) => void;
  label?: string;
}) {
  const demo = useOptionalDemo();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [folder, setFolder] = useState<string>("All");

  const combinedAssets = useMemo<PickerAsset[]>(() => {
    const seenUrls = new Set<string>();
    const list: PickerAsset[] = [];

    for (const m of demo?.collections.media ?? []) {
      if (m.category !== "Image" || !m.image) continue;
      const resolvedUrl = (images as Record<string, string>)[m.image] ?? m.image;
      if (seenUrls.has(resolvedUrl)) continue;
      seenUrls.add(resolvedUrl);
      list.push({
        id: `uploaded-${m.id}`,
        title: m.title,
        url: resolvedUrl,
        folder: m.source || "Uploaded",
        origin: "uploaded",
        subtitle: m.role || m.subtitle,
      });
    }

    for (const asset of BUILTIN_MEDIA_ASSETS) {
      if (seenUrls.has(asset.url)) continue;
      seenUrls.add(asset.url);
      list.push({
        id: asset.id,
        title: asset.title,
        url: asset.url,
        folder: asset.folder,
        origin: "builtin",
      });
    }

    return list;
  }, [demo?.collections.media]);

  const filtered = combinedAssets.filter((asset) => {
    const matchFolder =
      folder === "All" ||
      (folder === "Uploaded" ? asset.origin === "uploaded" : asset.folder === folder);
    const q = query.trim().toLowerCase();
    const matchQ =
      !q ||
      asset.title.toLowerCase().includes(q) ||
      asset.url.toLowerCase().includes(q) ||
      (asset.subtitle ?? "").toLowerCase().includes(q);
    return matchFolder && matchQ;
  });

  const resolvedPreviewSrc = (images as Record<string, string>)[value] ?? value;

  return (
    <div style={{ display: "grid", gap: "0.4rem" }}>
      <span style={{ fontSize: "0.82rem", fontWeight: 600 }}>{label}</span>
      <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
        {value ? (
          <img
            src={resolvedPreviewSrc}
            alt="Selected preview"
            onError={(e) => {
              e.currentTarget.src = "/assets/hero-database-cloud.webp";
            }}
            style={{
              width: "48px",
              height: "48px",
              objectFit: "contain",
              borderRadius: "8px",
              border: "1px solid var(--border)",
              background: "#faf7f2",
            }}
          />
        ) : null}
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="/assets/..."
          style={{ flex: 1 }}
        />
        <button
          type="button"
          className="btn-secondary"
          onClick={() => setOpen(true)}
          style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}
        >
          <ImageIcon size={15} /> Browse
        </button>
        {value ? (
          <button
            type="button"
            className="btn-secondary"
            aria-label="Clear image"
            onClick={() => onChange("")}
          >
            <X size={14} />
          </button>
        ) : null}
      </div>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Select media asset"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(30, 10, 52, 0.45)",
            zIndex: 1000,
            display: "grid",
            placeItems: "center",
            padding: "1rem",
          }}
        >
          <div
            className="surface-card"
            style={{
              width: "min(860px, 100%)",
              maxHeight: "82vh",
              overflowY: "auto",
              padding: "1.25rem",
              display: "grid",
              gap: "1rem",
              background: "#ffffff",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h3 style={{ margin: 0 }}>Media Library Picker</h3>
              <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
                <X size={16} /> Close
              </button>
            </div>
            <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
              <div style={{ position: "relative", flex: 1, minWidth: "200px" }}>
                <Search
                  size={15}
                  style={{
                    position: "absolute",
                    left: "0.6rem",
                    top: "50%",
                    transform: "translateY(-50%)",
                    opacity: 0.6,
                  }}
                />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search artwork or uploaded media..."
                  style={{ width: "100%", paddingLeft: "2rem" }}
                />
              </div>
              <select
                aria-label="Filter media folder"
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
              >
                <option value="All">All Media ({combinedAssets.length})</option>
                <option value="Uploaded">
                  Uploaded Library ({combinedAssets.filter((a) => a.origin === "uploaded").length})
                </option>
                {MEDIA_FOLDERS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))",
                gap: "0.75rem",
              }}
            >
              {filtered.map((asset) => (
                <button
                  key={asset.id}
                  type="button"
                  onClick={() => {
                    onChange(asset.url);
                    setOpen(false);
                  }}
                  style={{
                    textAlign: "left",
                    padding: "0.6rem",
                    borderRadius: "10px",
                    border: `1.5px solid ${value === asset.url ? "#6d28d9" : "var(--border)"}`,
                    background: value === asset.url ? "#f3ecff" : "#faf8f5",
                    cursor: "pointer",
                    display: "grid",
                    gap: "0.35rem",
                  }}
                >
                  <img
                    src={asset.url}
                    alt={asset.title}
                    onError={(e) => {
                      e.currentTarget.src = "/assets/hero-database-cloud.webp";
                    }}
                    style={{ width: "100%", height: "96px", objectFit: "contain" }}
                  />
                  <strong style={{ fontSize: "0.78rem", wordBreak: "break-word" }}>
                    {asset.title}
                  </strong>
                  <span style={{ fontSize: "0.68rem", opacity: 0.72 }}>
                    {asset.origin === "uploaded" ? "Uploaded" : "Built-in"} · {asset.folder}
                  </span>
                </button>
              ))}
              {filtered.length === 0 && (
                <p style={{ gridColumn: "1 / -1", fontSize: "0.84rem", opacity: 0.7 }}>
                  No matching media assets found.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
