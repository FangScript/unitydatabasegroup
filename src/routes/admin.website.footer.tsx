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
import {
  AdminButton,
  AdminCard,
  AdminPage,
  AdminPageHeader,
  AdminSection,
} from "@/components/unity/admin-ui";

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

  if (!config) {
    return (
      <AdminPage>
        <AdminCard>
          <p style={{ margin: 0, color: "var(--admin-ink-soft)" }}>Loading footer…</p>
        </AdminCard>
      </AdminPage>
    );
  }

  return (
    <form onSubmit={save}>
      <AdminPage>
        <AdminPageHeader
          eyebrow="Website → Footer Manager"
          title="Global Footer Settings"
          description="Control company description, contact details, and legal copyright displayed across every public page."
          actions={
            <AdminButton type="submit" disabled={saving}>
              <Save size={15} /> {saving ? "Saving…" : "Save & Publish"}
            </AdminButton>
          }
        />

        <AdminSection title="Company Information">
          <label>
            Company Description
            <textarea
              rows={3}
              value={config.companyDescription}
              onChange={(e) => setConfig({ ...config, companyDescription: e.target.value })}
              placeholder="Concise summary shown beneath the Unity logo in the footer."
            />
          </label>
        </AdminSection>

        <AdminSection title="Contact & Legal Details">
          <div className="admin-ui-grid-2">
            <label>
              Contact Email
              <input
                type="email"
                value={config.contactEmail}
                onChange={(e) => setConfig({ ...config, contactEmail: e.target.value })}
                placeholder="info@unitydatabasegroup.com"
              />
            </label>
            <label>
              Telephone
              <input
                value={config.phone}
                onChange={(e) => setConfig({ ...config, phone: e.target.value })}
                placeholder="(540) 555-0194"
              />
            </label>
            <label>
              Business Address
              <input
                value={config.address}
                onChange={(e) => setConfig({ ...config, address: e.target.value })}
                placeholder="2004 State Room Dr., Stafford, VA 22554"
              />
            </label>
            <label>
              Copyright Notice
              <input
                value={config.copyright}
                onChange={(e) => setConfig({ ...config, copyright: e.target.value })}
                placeholder="© 2026 Unity Database Group, LLC. All rights reserved."
              />
            </label>
          </div>
        </AdminSection>

        <AdminSection title="Live Footer Preview">
          <div
            style={{
              background: "#fcfaf6",
              border: "1px solid var(--admin-border)",
              borderRadius: "10px",
              padding: "1.25rem 1.5rem",
              display: "grid",
              gap: "0.75rem",
            }}
          >
            <div className="admin-ui-grid-2">
              <div>
                <strong style={{ color: "#4a1c6b", fontFamily: "Lora, Georgia, serif" }}>
                  Unity Database Group, LLC
                </strong>
                <p style={{ margin: "0.35rem 0 0", fontSize: "0.84rem", color: "#5b4b73" }}>
                  {config.companyDescription}
                </p>
              </div>
              <div
                style={{ fontSize: "0.82rem", color: "#5b4b73", display: "grid", gap: "0.25rem" }}
              >
                <span>{config.contactEmail}</span>
                <span>{config.phone}</span>
                <span>{config.address}</span>
              </div>
            </div>
            <div
              style={{
                borderTop: "1px solid rgba(109,40,217,0.12)",
                paddingTop: "0.65rem",
                fontSize: "0.76rem",
                color: "#7a6d8f",
              }}
            >
              {config.copyright}
            </div>
          </div>
        </AdminSection>
      </AdminPage>
    </form>
  );
}
