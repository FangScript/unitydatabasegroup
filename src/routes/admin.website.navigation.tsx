import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  getNavigationConfigFn,
  saveNavigationConfigFn,
  type NavItemConfig,
} from "@/lib/site-structure-admin";
import { pageHead } from "@/components/unity/shared";

export const Route = createFileRoute("/admin/website/navigation")({
  head: () =>
    pageHead(
      "Navigation Manager",
      "Manage header navigation items, visibility, ordering, and category-aligned destinations.",
    ),
  component: NavigationManagerPage,
});

function NavigationManagerPage() {
  const [items, setItems] = useState<NavItemConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void getNavigationConfigFn()
      .then((res) => setItems([...res.items].sort((a, b) => a.displayOrder - b.displayOrder)))
      .catch((err) => toast.error(err instanceof Error ? err.message : "Load failed"))
      .finally(() => setLoading(false));
  }, []);

  function move(idx: number, dir: -1 | 1) {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= items.length) return;
    const copy = [...items];
    const tmp = copy[idx]!;
    copy[idx] = copy[nextIdx]!;
    copy[nextIdx] = tmp;
    setItems(copy.map((it, i) => ({ ...it, displayOrder: i + 1 })));
  }

  async function save() {
    setSaving(true);
    try {
      await saveNavigationConfigFn({ data: { items } });
      toast.success("Navigation configuration published.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  }

  if (loading)
    return (
      <div className="surface-card" style={{ padding: "2rem" }}>
        Loading navigation…
      </div>
    );

  return (
    <div style={{ display: "grid", gap: "1rem" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "0.75rem",
        }}
      >
        <div>
          <p style={{ margin: 0, fontSize: "0.72rem", fontWeight: 700, color: "#6d28d9" }}>
            WEBSITE → NAVIGATION MANAGER
          </p>
          <h1 style={{ margin: "0.15rem 0 0", fontSize: "1.5rem" }}>Header &amp; Menu Items</h1>
        </div>
        <div style={{ display: "flex", gap: "0.5rem" }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={() =>
              setItems((prev) => [
                ...prev,
                {
                  id: `nav-${Date.now()}`,
                  label: "New Link",
                  href: "/",
                  visible: true,
                  displayOrder: prev.length + 1,
                  group: "header",
                },
              ])
            }
          >
            <Plus size={15} /> Add Link
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={saving}
            onClick={() => void save()}
          >
            <Save size={15} /> {saving ? "Saving…" : "Save & Publish"}
          </button>
        </div>
      </div>

      <div className="surface-card" style={{ padding: "1rem", display: "grid", gap: "0.6rem" }}>
        {items.map((item, idx) => (
          <div
            key={item.id}
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr auto auto auto auto",
              gap: "0.5rem",
              alignItems: "center",
              padding: "0.5rem",
              border: "1px solid var(--border)",
              borderRadius: "8px",
              opacity: item.visible ? 1 : 0.55,
            }}
          >
            <input
              value={item.label}
              onChange={(e) =>
                setItems((prev) =>
                  prev.map((r) => (r.id === item.id ? { ...r, label: e.target.value } : r)),
                )
              }
              aria-label="Menu label"
            />
            <input
              value={item.href}
              onChange={(e) =>
                setItems((prev) =>
                  prev.map((r) => (r.id === item.id ? { ...r, href: e.target.value } : r)),
                )
              }
              aria-label="Menu URL"
            />
            <button
              type="button"
              className="btn-secondary"
              onClick={() => move(idx, -1)}
              aria-label="Move up"
            >
              <ArrowUp size={14} />
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => move(idx, 1)}
              aria-label="Move down"
            >
              <ArrowDown size={14} />
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() =>
                setItems((prev) =>
                  prev.map((r) => (r.id === item.id ? { ...r, visible: !r.visible } : r)),
                )
              }
              aria-label="Toggle visibility"
            >
              {item.visible ? <Eye size={14} /> : <EyeOff size={14} />}
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setItems((prev) => prev.filter((r) => r.id !== item.id))}
              aria-label="Delete item"
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
