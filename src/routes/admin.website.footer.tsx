import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Save } from "lucide-react";
import { toast } from "sonner";
import {
  getFooterConfigFn,
  saveFooterConfigFn,
  type FooterConfig,
} from "@/lib/site-structure-admin";
import { pageHead } from "@/components/unity/shared";

export const Route = createFileRoute("/admin/website/footer")({
  head: () =>
    pageHead(
      "Footer Manager",
      "Manage global footer description, contact details, legal links, and copyright notice.",
    ),
  component: FooterManagerPage,
});

function FooterManagerPage() {
  const [config, setConfig] = useState<FooterConfig | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void getFooterConfigFn()
      .then((res) => setConfig(res.config))
      .catch((err) => toast.error(err instanceof Error ? err.message : "Load failed"));
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!config) return;
    setSaving(true);
    try {
      await saveFooterConfigFn({ data: { config } });
      toast.success("Footer configuration published.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  }

  if (!config)
    return (
      <div className="surface-card" style={{ padding: "2rem" }}>
        Loading footer…
      </div>
    );

  return (
    <form onSubmit={save} style={{ display: "grid", gap: "1rem" }}>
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
            WEBSITE → FOOTER MANAGER
          </p>
          <h1 style={{ margin: "0.15rem 0 0", fontSize: "1.5rem" }}>Global Footer Settings</h1>
        </div>
        <button type="submit" className="btn-primary" disabled={saving}>
          <Save size={15} /> {saving ? "Saving…" : "Save & Publish"}
        </button>
      </div>

      <div className="surface-card" style={{ padding: "1.25rem", display: "grid", gap: "0.85rem" }}>
        <label>
          Company Description
          <textarea
            rows={3}
            value={config.companyDescription}
            onChange={(e) => setConfig({ ...config, companyDescription: e.target.value })}
          />
        </label>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: "0.85rem",
          }}
        >
          <label>
            Contact Email
            <input
              type="email"
              value={config.contactEmail}
              onChange={(e) => setConfig({ ...config, contactEmail: e.target.value })}
            />
          </label>
          <label>
            Telephone
            <input
              value={config.phone}
              onChange={(e) => setConfig({ ...config, phone: e.target.value })}
            />
          </label>
          <label>
            Business Address
            <input
              value={config.address}
              onChange={(e) => setConfig({ ...config, address: e.target.value })}
            />
          </label>
          <label>
            Copyright Notice
            <input
              value={config.copyright}
              onChange={(e) => setConfig({ ...config, copyright: e.target.value })}
            />
          </label>
        </div>
      </div>
    </form>
  );
}
