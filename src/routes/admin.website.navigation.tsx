import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, GripVertical, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  getNavigationConfigFn,
  saveNavigationConfigFn,
  type NavItemConfig,
} from "@/lib/site-structure-admin";
import { pageHead } from "@/components/unity/shared";
import {
  AdminButton,
  AdminCard,
  AdminPage,
  AdminPageHeader,
  AdminSection,
  AdminStatusBadge,
} from "@/components/unity/admin-ui";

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

  if (loading) {
    return (
      <AdminPage>
        <AdminCard>
          <p style={{ margin: 0, color: "var(--admin-ink-soft)" }}>Loading navigation…</p>
        </AdminCard>
      </AdminPage>
    );
  }

  const visibleItems = items.filter((it) => it.visible);

  return (
    <AdminPage>
      <AdminPageHeader
        eyebrow="Website → Navigation Manager"
        title="Header & Menu Items"
        description="Manage primary navigation order, destinations, and visibility. Changes publish directly to the live header."
        actions={
          <>
            <AdminButton
              type="button"
              variant="secondary"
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
            </AdminButton>
            <AdminButton type="button" disabled={saving} onClick={() => void save()}>
              <Save size={15} /> {saving ? "Saving…" : "Save & Publish"}
            </AdminButton>
          </>
        }
      />

      <AdminSection title="Live Header Preview">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "1.25rem",
            flexWrap: "wrap",
            padding: "0.9rem 1.25rem",
            borderRadius: "10px",
            background: "#fcfaf6",
            border: "1px solid var(--admin-border)",
          }}
        >
          <strong style={{ color: "#4a1c6b", fontFamily: "Lora, Georgia, serif" }}>Unity</strong>
          <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap", flex: 1 }}>
            {visibleItems.map((it) => (
              <span key={it.id} style={{ fontSize: "0.86rem", fontWeight: 600, color: "#2e1065" }}>
                {it.label || "Untitled"}
              </span>
            ))}
          </div>
          <AdminStatusBadge tone="success">{visibleItems.length} visible</AdminStatusBadge>
        </div>
      </AdminSection>

      <AdminSection title={`Menu Links (${items.length})`}>
        <div style={{ display: "grid", gap: "0.75rem" }}>
          {items.map((item, idx) => (
            <div
              key={item.id}
              style={{
                display: "grid",
                gridTemplateColumns: "auto minmax(140px, 1fr) minmax(160px, 1fr) auto",
                gap: "0.75rem",
                alignItems: "end",
                padding: "0.9rem",
                border: "1px solid var(--admin-border)",
                borderRadius: "10px",
                background: item.visible ? "#ffffff" : "#faf8fd",
                opacity: item.visible ? 1 : 0.72,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.35rem",
                  paddingBottom: "0.65rem",
                  color: "#8f82a3",
                }}
              >
                <GripVertical size={16} />
                <span style={{ fontSize: "0.76rem", fontWeight: 700 }}>{idx + 1}</span>
              </div>
              <label>
                Menu Label
                <input
                  value={item.label}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((r) => (r.id === item.id ? { ...r, label: e.target.value } : r)),
                    )
                  }
                  placeholder="e.g. Services"
                />
              </label>
              <label>
                Destination URL
                <input
                  value={item.href}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((r) => (r.id === item.id ? { ...r, href: e.target.value } : r)),
                    )
                  }
                  placeholder="/services"
                />
              </label>
              <div style={{ display: "flex", gap: "0.4rem", alignItems: "center" }}>
                <AdminButton
                  type="button"
                  variant="secondary"
                  onClick={() => move(idx, -1)}
                  disabled={idx === 0}
                  aria-label="Move up"
                  title="Move up"
                >
                  <ArrowUp size={14} />
                </AdminButton>
                <AdminButton
                  type="button"
                  variant="secondary"
                  onClick={() => move(idx, 1)}
                  disabled={idx === items.length - 1}
                  aria-label="Move down"
                  title="Move down"
                >
                  <ArrowDown size={14} />
                </AdminButton>
                <AdminButton
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    setItems((prev) =>
                      prev.map((r) => (r.id === item.id ? { ...r, visible: !r.visible } : r)),
                    )
                  }
                  aria-label="Toggle visibility"
                  title={item.visible ? "Hide from header" : "Show in header"}
                >
                  {item.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                </AdminButton>
                <AdminButton
                  type="button"
                  variant="danger"
                  onClick={() => setItems((prev) => prev.filter((r) => r.id !== item.id))}
                  aria-label="Delete item"
                  title="Delete link"
                >
                  <Trash2 size={14} />
                </AdminButton>
              </div>
            </div>
          ))}
        </div>
      </AdminSection>
    </AdminPage>
  );
}
