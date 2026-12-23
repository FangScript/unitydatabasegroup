import { useEffect, useState } from "react";
import { Layers, Plus, RefreshCw, Save, Sparkles } from "lucide-react";
import { toast } from "sonner";
import {
  getServicesCatalogWorkspaceFn,
  reconcileServiceCatalogFn,
  saveCatalogServiceFn,
  saveServiceCategoryFn,
} from "@/lib/services-catalog-admin";
import { formatCsvLines, parseCsvLines, SERVICE_LIFECYCLE_STATUSES } from "@/lib/service-catalog";
import { MediaPicker } from "./media-picker";

type Workspace = Awaited<ReturnType<typeof getServicesCatalogWorkspaceFn>>;
type ServiceRow = Workspace["services"][number];
type CategoryRow = Workspace["categories"][number];

const EDITOR_TABS = [
  "General",
  "Hero",
  "Content",
  "Technical",
  "Media",
  "Relationships",
  "SEO",
  "Publication",
] as const;

export function ServicesCatalogManager() {
  const [view, setView] = useState<"services" | "categories">("services");
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("All");
  const [editingService, setEditingService] = useState<ServiceRow | null>(null);
  const [editingCategory, setEditingCategory] = useState<CategoryRow | null>(null);
  const [editorTab, setEditorTab] = useState<(typeof EDITOR_TABS)[number]>("General");
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const data = await getServicesCatalogWorkspaceFn();
      setWorkspace(data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load services catalog.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  function startNewService() {
    const firstCat = workspace?.categories[0];
    setEditingService({
      id: "",
      slug: "",
      title: "",
      subtitle: "",
      category: firstCat?.name ?? "",
      categoryId: firstCat?.id ?? null,
      sourceKey: "",
      status: "Draft",
      description: "",
      image: "",
      displayOrder: (workspace?.services.length ?? 0) + 1,
      featured: false,
      showOnHomepage: true,
      showInNav: true,
      heroConfig: {},
      contentConfig: {},
      technicalConfig: {},
      mediaConfig: {},
      relationshipsConfig: {},
      seoTitle: "",
      seoDescription: "",
      canonicalUrl: "",
      ogTitle: "",
      ogDescription: "",
      ogImage: "",
      robots: "index, follow",
    } as ServiceRow);
    setEditorTab("General");
  }

  function startNewCategory() {
    setEditingCategory({
      id: "",
      slug: "",
      name: "",
      headline: "",
      description: "",
      icon: "layers",
      illustration: "",
      heroImage: "",
      displayOrder: (workspace?.categories.length ?? 0) + 1,
      showInNav: true,
      showOnHomepage: true,
      status: "Draft",
      seoTitle: "",
      seoDescription: "",
      canonicalUrl: "",
    } as CategoryRow);
  }

  async function handleSaveService(e: React.FormEvent) {
    e.preventDefault();
    if (!editingService) return;
    setSaving(true);
    try {
      const cat = workspace?.categories.find((c) => c.id === editingService.categoryId);
      await saveCatalogServiceFn({
        data: {
          ...(editingService.id ? { id: editingService.id } : {}),
          slug: editingService.slug,
          title: editingService.title,
          subtitle: editingService.subtitle,
          category: cat?.name || editingService.category,
          categoryId: editingService.categoryId ?? null,
          status: editingService.status,
          description: editingService.description,
          image: editingService.image,
          displayOrder: editingService.displayOrder,
          featured: editingService.featured,
          showOnHomepage: editingService.showOnHomepage,
          showInNav: editingService.showInNav,
          heroConfig: editingService.heroConfig ?? {},
          contentConfig: editingService.contentConfig ?? {},
          technicalConfig: editingService.technicalConfig ?? {},
          mediaConfig: editingService.mediaConfig ?? {},
          relationshipsConfig: editingService.relationshipsConfig ?? {},
          seoTitle: editingService.seoTitle,
          seoDescription: editingService.seoDescription,
          canonicalUrl: editingService.canonicalUrl,
          ogTitle: editingService.ogTitle,
          ogDescription: editingService.ogDescription,
          ogImage: editingService.ogImage,
          robots: editingService.robots,
        },
      });
      toast.success("Service saved to PostgreSQL catalog.");
      setEditingService(null);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save service.");
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!editingCategory) return;
    setSaving(true);
    try {
      await saveServiceCategoryFn({
        data: {
          ...(editingCategory.id ? { id: editingCategory.id } : {}),
          name: editingCategory.name,
          slug: editingCategory.slug,
          headline: editingCategory.headline,
          description: editingCategory.description,
          icon: editingCategory.icon,
          illustration: editingCategory.illustration,
          heroImage: editingCategory.heroImage,
          displayOrder: editingCategory.displayOrder,
          showInNav: editingCategory.showInNav,
          showOnHomepage: editingCategory.showOnHomepage,
          status: editingCategory.status,
          seoTitle: editingCategory.seoTitle,
          seoDescription: editingCategory.seoDescription,
          canonicalUrl: editingCategory.canonicalUrl,
        },
      });
      toast.success("Category saved.");
      setEditingCategory(null);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save category.");
    } finally {
      setSaving(false);
    }
  }

  async function handleReconcile() {
    try {
      const res = await reconcileServiceCatalogFn();
      toast.success(
        `Reconciled: +${res.categoriesInserted} categories, +${res.aiServicesInserted} AI services.`,
      );
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Reconciliation failed.");
    }
  }

  const filteredServices = (workspace?.services ?? []).filter((s) => {
    const matchesCat =
      catFilter === "All" || s.categoryId === catFilter || s.category === catFilter;
    const q = search.trim().toLowerCase();
    const matchesQ = !q || s.title.toLowerCase().includes(q) || s.slug.toLowerCase().includes(q);
    return matchesCat && matchesQ;
  });

  if (loading && !workspace) {
    return (
      <div className="surface-card" style={{ padding: "2rem" }}>
        Loading unified Services Catalog...
      </div>
    );
  }

  return (
    <div style={{ display: "grid", gap: "1.25rem" }}>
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
          <p style={{ fontSize: "0.75rem", fontWeight: 700, color: "#6d28d9", margin: 0 }}>
            UNIFIED SERVICES CATALOG
          </p>
          <h1 style={{ margin: "0.2rem 0 0", fontSize: "1.6rem" }}>
            Services &amp; Business Divisions
          </h1>
        </div>
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
          <button type="button" className="btn-secondary" onClick={() => void handleReconcile()}>
            <Sparkles size={15} /> Reconcile 5 Divisions &amp; 7 AI Services
          </button>
          <button type="button" className="btn-secondary" onClick={() => void load()}>
            <RefreshCw size={15} /> Refresh
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => (view === "services" ? startNewService() : startNewCategory())}
          >
            <Plus size={16} /> New {view === "services" ? "Service" : "Category"}
          </button>
        </div>
      </div>

      {/* Top View Tabs */}
      <div style={{ display: "flex", gap: "0.5rem", borderBottom: "1px solid var(--border)" }}>
        <button
          type="button"
          onClick={() => setView("services")}
          style={{
            padding: "0.65rem 1rem",
            border: "none",
            background: "transparent",
            cursor: "pointer",
            fontWeight: view === "services" ? 700 : 500,
            color: view === "services" ? "#5b21b6" : "inherit",
            borderBottom: view === "services" ? "2px solid #6d28d9" : "2px solid transparent",
          }}
        >
          All Services ({workspace?.services.length ?? 0})
        </button>
        <button
          type="button"
          onClick={() => setView("categories")}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.35rem",
            padding: "0.65rem 1rem",
            border: "none",
            background: "transparent",
            cursor: "pointer",
            fontWeight: view === "categories" ? 700 : 500,
            color: view === "categories" ? "#5b21b6" : "inherit",
            borderBottom: view === "categories" ? "2px solid #6d28d9" : "2px solid transparent",
          }}
        >
          <Layers size={15} /> Categories ({workspace?.categories.length ?? 0})
        </button>
      </div>

      {/* 8-Tab Structured Service Editor */}
      {editingService && (
        <form
          onSubmit={handleSaveService}
          className="surface-card"
          style={{ padding: "1.25rem", display: "grid", gap: "1rem" }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h2 style={{ margin: 0, fontSize: "1.15rem" }}>
              {editingService.id ? `Edit: ${editingService.title}` : "Create New Service"}
            </h2>
            <button type="button" className="btn-secondary" onClick={() => setEditingService(null)}>
              Close
            </button>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "0.35rem" }}>
            {EDITOR_TABS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setEditorTab(t)}
                style={{
                  padding: "0.35rem 0.7rem",
                  borderRadius: "6px",
                  border: "1px solid var(--border)",
                  background: editorTab === t ? "#ede9fe" : "transparent",
                  color: editorTab === t ? "#5b21b6" : "inherit",
                  fontWeight: editorTab === t ? 700 : 500,
                  cursor: "pointer",
                  fontSize: "0.8rem",
                }}
              >
                {t}
              </button>
            ))}
          </div>

          {editorTab === "General" && (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: "0.85rem",
              }}
            >
              <label>
                Service Name *
                <input
                  required
                  value={editingService.title}
                  onChange={(e) => setEditingService({ ...editingService, title: e.target.value })}
                />
              </label>
              <label>
                Slug
                <input
                  value={editingService.slug}
                  onChange={(e) => setEditingService({ ...editingService, slug: e.target.value })}
                />
              </label>
              <label>
                Category / Division
                <select
                  value={editingService.categoryId ?? ""}
                  onChange={(e) =>
                    setEditingService({ ...editingService, categoryId: e.target.value || null })
                  }
                >
                  <option value="">Unassigned</option>
                  {workspace?.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Display Order
                <input
                  type="number"
                  value={editingService.displayOrder}
                  onChange={(e) =>
                    setEditingService({
                      ...editingService,
                      displayOrder: Number(e.target.value) || 0,
                    })
                  }
                />
              </label>
              <label style={{ gridColumn: "1 / -1" }}>
                Short Tagline / Subtitle
                <input
                  value={editingService.subtitle}
                  onChange={(e) =>
                    setEditingService({ ...editingService, subtitle: e.target.value })
                  }
                />
              </label>
              <label style={{ gridColumn: "1 / -1" }}>
                Short Description
                <textarea
                  rows={3}
                  value={editingService.description}
                  onChange={(e) =>
                    setEditingService({ ...editingService, description: e.target.value })
                  }
                />
              </label>
              <label style={{ display: "flex", gap: "0.4rem", alignItems: "center" }}>
                <input
                  type="checkbox"
                  checked={editingService.featured}
                  onChange={(e) =>
                    setEditingService({ ...editingService, featured: e.target.checked })
                  }
                />
                Featured
              </label>
              <label style={{ display: "flex", gap: "0.4rem", alignItems: "center" }}>
                <input
                  type="checkbox"
                  checked={editingService.showOnHomepage}
                  onChange={(e) =>
                    setEditingService({ ...editingService, showOnHomepage: e.target.checked })
                  }
                />
                Show on Homepage
              </label>
              <label style={{ display: "flex", gap: "0.4rem", alignItems: "center" }}>
                <input
                  type="checkbox"
                  checked={editingService.showInNav}
                  onChange={(e) =>
                    setEditingService({ ...editingService, showInNav: e.target.checked })
                  }
                />
                Show in Navigation
              </label>
            </div>
          )}

          {editorTab === "Hero" && (
            <div style={{ display: "grid", gap: "0.75rem" }}>
              <label>
                Headline
                <input
                  value={editingService.heroConfig?.headline ?? ""}
                  onChange={(e) =>
                    setEditingService({
                      ...editingService,
                      heroConfig: { ...editingService.heroConfig, headline: e.target.value },
                    })
                  }
                />
              </label>
              <label>
                Highlighted Text
                <input
                  value={editingService.heroConfig?.highlightedText ?? ""}
                  onChange={(e) =>
                    setEditingService({
                      ...editingService,
                      heroConfig: { ...editingService.heroConfig, highlightedText: e.target.value },
                    })
                  }
                />
              </label>
              <label>
                Supporting Description
                <textarea
                  rows={3}
                  value={editingService.heroConfig?.supportingDescription ?? ""}
                  onChange={(e) =>
                    setEditingService({
                      ...editingService,
                      heroConfig: {
                        ...editingService.heroConfig,
                        supportingDescription: e.target.value,
                      },
                    })
                  }
                />
              </label>
              <label>
                Primary CTA Label
                <input
                  value={editingService.heroConfig?.primaryCtaLabel ?? ""}
                  onChange={(e) =>
                    setEditingService({
                      ...editingService,
                      heroConfig: { ...editingService.heroConfig, primaryCtaLabel: e.target.value },
                    })
                  }
                />
              </label>
            </div>
          )}

          {editorTab === "Content" && (
            <div style={{ display: "grid", gap: "0.75rem" }}>
              <label>
                Overview
                <textarea
                  rows={3}
                  value={editingService.contentConfig?.overview ?? ""}
                  onChange={(e) =>
                    setEditingService({
                      ...editingService,
                      contentConfig: { ...editingService.contentConfig, overview: e.target.value },
                    })
                  }
                />
              </label>
              <label>
                Core Capabilities (one per line)
                <textarea
                  rows={4}
                  value={formatCsvLines(editingService.contentConfig?.coreCapabilities)}
                  onChange={(e) =>
                    setEditingService({
                      ...editingService,
                      contentConfig: {
                        ...editingService.contentConfig,
                        coreCapabilities: parseCsvLines(e.target.value),
                      },
                    })
                  }
                />
              </label>
              <label>
                Benefits (one per line)
                <textarea
                  rows={4}
                  value={formatCsvLines(editingService.contentConfig?.benefits)}
                  onChange={(e) =>
                    setEditingService({
                      ...editingService,
                      contentConfig: {
                        ...editingService.contentConfig,
                        benefits: parseCsvLines(e.target.value),
                      },
                    })
                  }
                />
              </label>
              <label>
                Deliverables (one per line)
                <textarea
                  rows={3}
                  value={formatCsvLines(editingService.contentConfig?.deliverables)}
                  onChange={(e) =>
                    setEditingService({
                      ...editingService,
                      contentConfig: {
                        ...editingService.contentConfig,
                        deliverables: parseCsvLines(e.target.value),
                      },
                    })
                  }
                />
              </label>
            </div>
          )}

          {editorTab === "Technical" && (
            <div style={{ display: "grid", gap: "0.75rem" }}>
              <label>
                Technology Stack (one per line)
                <textarea
                  rows={3}
                  value={formatCsvLines(editingService.technicalConfig?.technologyStack)}
                  onChange={(e) =>
                    setEditingService({
                      ...editingService,
                      technicalConfig: {
                        ...editingService.technicalConfig,
                        technologyStack: parseCsvLines(e.target.value),
                      },
                    })
                  }
                />
              </label>
              <label>
                Implementation Methodology
                <textarea
                  rows={3}
                  value={editingService.technicalConfig?.methodology ?? ""}
                  onChange={(e) =>
                    setEditingService({
                      ...editingService,
                      technicalConfig: {
                        ...editingService.technicalConfig,
                        methodology: e.target.value,
                      },
                    })
                  }
                />
              </label>
              <label>
                Known Limitations (one per line)
                <textarea
                  rows={2}
                  value={formatCsvLines(editingService.technicalConfig?.limitations)}
                  onChange={(e) =>
                    setEditingService({
                      ...editingService,
                      technicalConfig: {
                        ...editingService.technicalConfig,
                        limitations: parseCsvLines(e.target.value),
                      },
                    })
                  }
                />
              </label>
            </div>
          )}

          {editorTab === "Media" && (
            <div style={{ display: "grid", gap: "0.85rem" }}>
              <MediaPicker
                label="Card Illustration"
                value={editingService.mediaConfig?.cardIllustration ?? editingService.image}
                onChange={(url) =>
                  setEditingService({
                    ...editingService,
                    image: url,
                    mediaConfig: { ...editingService.mediaConfig, cardIllustration: url },
                  })
                }
              />
              <MediaPicker
                label="Hero Illustration"
                value={editingService.mediaConfig?.heroIllustration ?? ""}
                onChange={(url) =>
                  setEditingService({
                    ...editingService,
                    mediaConfig: { ...editingService.mediaConfig, heroIllustration: url },
                  })
                }
              />
              <label>
                Alt Text
                <input
                  value={editingService.mediaConfig?.altText ?? ""}
                  onChange={(e) =>
                    setEditingService({
                      ...editingService,
                      mediaConfig: { ...editingService.mediaConfig, altText: e.target.value },
                    })
                  }
                />
              </label>
            </div>
          )}

          {editorTab === "Relationships" && (
            <div style={{ display: "grid", gap: "0.75rem" }}>
              <label>
                Related Service IDs (one per line)
                <textarea
                  rows={3}
                  value={formatCsvLines(editingService.relationshipsConfig?.relatedServiceIds)}
                  onChange={(e) =>
                    setEditingService({
                      ...editingService,
                      relationshipsConfig: {
                        ...editingService.relationshipsConfig,
                        relatedServiceIds: parseCsvLines(e.target.value),
                      },
                    })
                  }
                />
              </label>
              <label>
                Related Industries (one per line)
                <textarea
                  rows={3}
                  value={formatCsvLines(editingService.relationshipsConfig?.relatedIndustries)}
                  onChange={(e) =>
                    setEditingService({
                      ...editingService,
                      relationshipsConfig: {
                        ...editingService.relationshipsConfig,
                        relatedIndustries: parseCsvLines(e.target.value),
                      },
                    })
                  }
                />
              </label>
            </div>
          )}

          {editorTab === "SEO" && (
            <div style={{ display: "grid", gap: "0.75rem" }}>
              <label>
                Meta Title
                <input
                  value={editingService.seoTitle}
                  onChange={(e) =>
                    setEditingService({ ...editingService, seoTitle: e.target.value })
                  }
                />
              </label>
              <label>
                Meta Description
                <textarea
                  rows={2}
                  value={editingService.seoDescription}
                  onChange={(e) =>
                    setEditingService({ ...editingService, seoDescription: e.target.value })
                  }
                />
              </label>
              <label>
                Canonical URL
                <input
                  value={editingService.canonicalUrl}
                  onChange={(e) =>
                    setEditingService({ ...editingService, canonicalUrl: e.target.value })
                  }
                />
              </label>
            </div>
          )}

          {editorTab === "Publication" && (
            <div style={{ display: "grid", gap: "0.75rem" }}>
              <label>
                Lifecycle Status
                <select
                  value={editingService.status}
                  onChange={(e) => setEditingService({ ...editingService, status: e.target.value })}
                >
                  {SERVICE_LIFECYCLE_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </label>
              <p style={{ margin: 0, fontSize: "0.82rem", opacity: 0.78 }}>
                Source key: <code>{editingService.sourceKey || "custom"}</code>
              </p>
            </div>
          )}

          <div style={{ display: "flex", gap: "0.5rem" }}>
            <button type="submit" className="btn-primary" disabled={saving}>
              <Save size={15} /> {saving ? "Saving…" : "Save Service"}
            </button>
            <button type="button" className="btn-secondary" onClick={() => setEditingService(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Category Editor */}
      {editingCategory && (
        <form
          onSubmit={handleSaveCategory}
          className="surface-card"
          style={{ padding: "1.25rem", display: "grid", gap: "0.85rem" }}
        >
          <h2 style={{ margin: 0, fontSize: "1.1rem" }}>
            {editingCategory.id ? `Edit Category: ${editingCategory.name}` : "New Category"}
          </h2>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: "0.85rem",
            }}
          >
            <label>
              Name *
              <input
                required
                value={editingCategory.name}
                onChange={(e) => setEditingCategory({ ...editingCategory, name: e.target.value })}
              />
            </label>
            <label>
              Slug
              <input
                value={editingCategory.slug}
                onChange={(e) => setEditingCategory({ ...editingCategory, slug: e.target.value })}
              />
            </label>
            <label>
              Headline
              <input
                value={editingCategory.headline}
                onChange={(e) =>
                  setEditingCategory({ ...editingCategory, headline: e.target.value })
                }
              />
            </label>
            <label>
              Status
              <select
                value={editingCategory.status}
                onChange={(e) => setEditingCategory({ ...editingCategory, status: e.target.value })}
              >
                {SERVICE_LIFECYCLE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Description
            <textarea
              rows={2}
              value={editingCategory.description}
              onChange={(e) =>
                setEditingCategory({ ...editingCategory, description: e.target.value })
              }
            />
          </label>
          <div style={{ display: "flex", gap: "0.5rem" }}>
            <button type="submit" className="btn-primary" disabled={saving}>
              <Save size={15} /> Save Category
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setEditingCategory(null)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Services List */}
      {view === "services" && (
        <div className="surface-card" style={{ padding: "1rem", display: "grid", gap: "0.75rem" }}>
          <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
            <input
              placeholder="Search services..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ maxWidth: "260px" }}
            />
            <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
              <option value="All">All Divisions</option>
              {workspace?.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "1px solid var(--border)" }}>
                <th style={{ padding: "0.5rem" }}>Service</th>
                <th style={{ padding: "0.5rem" }}>Division</th>
                <th style={{ padding: "0.5rem" }}>Status</th>
                <th style={{ padding: "0.5rem" }}>Order</th>
              </tr>
            </thead>
            <tbody>
              {filteredServices.map((s) => (
                <tr
                  key={s.id}
                  onClick={() => {
                    setEditingService(s);
                    setEditorTab("General");
                  }}
                  style={{ cursor: "pointer", borderBottom: "1px solid var(--border)" }}
                >
                  <td style={{ padding: "0.6rem 0.5rem", fontWeight: 600 }}>{s.title}</td>
                  <td style={{ padding: "0.6rem 0.5rem" }}>{s.category}</td>
                  <td style={{ padding: "0.6rem 0.5rem" }}>{s.status}</td>
                  <td style={{ padding: "0.6rem 0.5rem" }}>{s.displayOrder}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Categories List */}
      {view === "categories" && (
        <div className="surface-card" style={{ padding: "1rem" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.88rem" }}>
            <thead>
              <tr style={{ textAlign: "left", borderBottom: "1px solid var(--border)" }}>
                <th style={{ padding: "0.5rem" }}>Division</th>
                <th style={{ padding: "0.5rem" }}>Slug</th>
                <th style={{ padding: "0.5rem" }}>Status</th>
                <th style={{ padding: "0.5rem" }}>Order</th>
              </tr>
            </thead>
            <tbody>
              {workspace?.categories.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => setEditingCategory(c)}
                  style={{ cursor: "pointer", borderBottom: "1px solid var(--border)" }}
                >
                  <td style={{ padding: "0.6rem 0.5rem", fontWeight: 600 }}>{c.name}</td>
                  <td style={{ padding: "0.6rem 0.5rem" }}>
                    <code>{c.slug}</code>
                  </td>
                  <td style={{ padding: "0.6rem 0.5rem" }}>{c.status}</td>
                  <td style={{ padding: "0.6rem 0.5rem" }}>{c.displayOrder}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
