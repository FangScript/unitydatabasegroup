import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  History,
  Monitor,
  Save,
  Send,
  Smartphone,
  Tablet,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import {
  getHomepageManagerFn,
  getPublicHomepageSnapshotFn,
  publishHomepageFn,
  restoreHomepageRevisionFn,
  saveHomepageDraftFn,
  type PublicHomepageSnapshotDto,
} from "@/lib/homepage-admin";
import { EnterpriseHome } from "./enterprise-home";
import { DEFAULT_SERVICE_CATEGORIES } from "@/lib/service-catalog";
import { AI_SERVICES } from "@/lib/ai-services";
import {
  DEFAULT_HERO_CAROUSEL,
  DEFAULT_SUPPORT_BANNER_CAROUSEL,
  moveHomepageSection,
  sortHomepageSections,
  type HomepageConfig,
  type HomepageSectionConfig,
} from "@/lib/homepage-config";
import { MediaPicker } from "./media-picker";

type RevisionEntry = {
  id: string;
  version: number;
  createdAt: string;
  createdBy: string;
  snapshot: HomepageConfig;
};

export function HomepageManager() {
  const [config, setConfig] = useState<HomepageConfig | null>(null);
  const [liveSnapshot, setLiveSnapshot] = useState<PublicHomepageSnapshotDto | null>(null);
  const [publishedVersion, setPublishedVersion] = useState<number>(1);
  const [revisions, setRevisions] = useState<RevisionEntry[]>([]);
  const [selectedId, setSelectedId] = useState<string>("sec-hero");
  const [viewport, setViewport] = useState<"desktop" | "tablet" | "mobile">("desktop");
  const [showHistory, setShowHistory] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const [res, snap] = await Promise.all([
        getHomepageManagerFn(),
        getPublicHomepageSnapshotFn().catch(() => null),
      ]);
      setConfig(res.draft);
      setLiveSnapshot(snap);
      setPublishedVersion(res.published.version);
      setRevisions(res.revisions);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load homepage manager.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  if (loading || !config) {
    return (
      <div className="surface-card" style={{ padding: "2rem" }}>
        Loading Homepage Management System...
      </div>
    );
  }

  const ordered = sortHomepageSections(config.sections);
  const selected = ordered.find((s) => s.id === selectedId) ?? ordered[0]!;

  function updateSection(id: string, patch: Partial<HomepageSectionConfig>) {
    setConfig((prev) =>
      prev
        ? {
            ...prev,
            status: "Draft",
            sections: prev.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)),
          }
        : prev,
    );
  }

  function handleMove(id: string, dir: "up" | "down") {
    setConfig((prev) =>
      prev
        ? { ...prev, status: "Draft", sections: moveHomepageSection(prev.sections, id, dir) }
        : prev,
    );
  }

  async function handleSaveDraft() {
    if (!config) return;
    setSaving(true);
    try {
      const res = await saveHomepageDraftFn({
        data: { config, expectedVersion: config.version },
      });
      setConfig(res.draft);
      toast.success(`Saved homepage draft v${res.draft.version}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save draft.");
    } finally {
      setSaving(false);
    }
  }

  async function handlePublish() {
    if (!config) return;
    setSaving(true);
    try {
      const saved = await saveHomepageDraftFn({
        data: { config, expectedVersion: config.version },
      });
      const res = await publishHomepageFn({ data: { expectedVersion: saved.draft.version } });
      setConfig(res.published);
      setPublishedVersion(res.published.version);
      toast.success(`Published homepage v${res.published.version}`);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Publish failed.");
    } finally {
      setSaving(false);
    }
  }

  async function handleRestore(rev: RevisionEntry) {
    if (!config) return;
    setSaving(true);
    try {
      const res = await restoreHomepageRevisionFn({
        data: { config: rev.snapshot, expectedVersion: config.version },
      });
      setConfig(res.draft);
      setShowHistory(false);
      toast.success(
        `Restored revision v${rev.version} as draft v${res.draft.version}. Publish when ready.`,
      );
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Restore failed.");
    } finally {
      setSaving(false);
    }
  }

  const previewWidth = viewport === "desktop" ? "100%" : viewport === "tablet" ? "768px" : "390px";

  return (
    <div style={{ display: "grid", gap: "1rem" }}>
      {/* Top Toolbar */}
      <div
        className="surface-card"
        style={{
          padding: "0.9rem 1.1rem",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "0.75rem",
        }}
      >
        <div>
          <p style={{ margin: 0, fontSize: "0.72rem", fontWeight: 700, color: "#6d28d9" }}>
            WEBSITE → HOMEPAGE MANAGER
          </p>
          <h1 style={{ margin: "0.15rem 0 0", fontSize: "1.35rem" }}>
            Homepage Sections (Draft v{config.version} · Published v{publishedVersion})
          </h1>
        </div>
        <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
          <Link to="/" target="_blank" className="btn-secondary">
            <ExternalLink size={14} /> Preview Site
          </Link>
          <Link to="/admin/$section" params={{ section: "pages" }} className="btn-secondary">
            Visual Builder
          </Link>
          <Link
            to="/admin/pages/$pageId/builder"
            params={{ pageId: "0" }}
            className="btn-secondary"
          >
            Open in Visual Builder
          </Link>
          <button type="button" className="btn-secondary" onClick={() => setShowHistory((v) => !v)}>
            <History size={14} /> History ({revisions.length})
          </button>
          <button
            type="button"
            className="btn-secondary"
            disabled={saving}
            onClick={() => void handleSaveDraft()}
          >
            <Save size={14} /> Save Draft
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={saving}
            onClick={() => void handlePublish()}
          >
            <Send size={14} /> Publish
          </button>
        </div>
      </div>

      {/* History Drawer */}
      {showHistory && (
        <div className="surface-card" style={{ padding: "1rem" }}>
          <h2 style={{ margin: "0 0 0.5rem", fontSize: "1rem" }}>Published Revision History</h2>
          {revisions.length === 0 ? (
            <p style={{ margin: 0, fontSize: "0.85rem" }}>No published revisions recorded yet.</p>
          ) : (
            <div style={{ display: "grid", gap: "0.4rem" }}>
              {revisions.map((r) => (
                <div
                  key={r.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "0.5rem 0.7rem",
                    border: "1px solid var(--border)",
                    borderRadius: "8px",
                    fontSize: "0.85rem",
                  }}
                >
                  <span>
                    <strong>v{r.version}</strong> · {new Date(r.createdAt).toLocaleString()}
                  </span>
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={saving}
                    onClick={() => void handleRestore(r)}
                  >
                    Restore
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 3-Panel Workspace */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "260px 1fr 310px",
          gap: "1rem",
          alignItems: "start",
        }}
      >
        {/* LEFT PANEL: Section Hierarchy */}
        <div
          className="surface-card"
          style={{ padding: "0.85rem", display: "grid", gap: "0.35rem" }}
        >
          <strong style={{ fontSize: "0.8rem", marginBottom: "0.25rem" }}>
            Sections ({ordered.length})
          </strong>
          {ordered.map((sec, idx) => (
            <div
              key={sec.id}
              onClick={() => setSelectedId(sec.id)}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "0.3rem",
                padding: "0.45rem 0.55rem",
                borderRadius: "8px",
                cursor: "pointer",
                border: `1px solid ${selected.id === sec.id ? "#7c3aed" : "var(--border)"}`,
                background: selected.id === sec.id ? "rgba(124,58,237,0.08)" : "transparent",
                opacity: sec.visible ? 1 : 0.55,
                fontSize: "0.8rem",
              }}
            >
              <span style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" }}>
                {idx + 1}. {sec.label}
              </span>
              <span style={{ display: "inline-flex", gap: "2px" }}>
                <button
                  type="button"
                  aria-label={`Move ${sec.label} up`}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleMove(sec.id, "up");
                  }}
                  style={{ border: "none", background: "transparent", cursor: "pointer" }}
                >
                  <ArrowUp size={13} />
                </button>
                <button
                  type="button"
                  aria-label={`Move ${sec.label} down`}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleMove(sec.id, "down");
                  }}
                  style={{ border: "none", background: "transparent", cursor: "pointer" }}
                >
                  <ArrowDown size={13} />
                </button>
                <button
                  type="button"
                  aria-label={`Toggle ${sec.label} visibility`}
                  onClick={(e) => {
                    e.stopPropagation();
                    updateSection(sec.id, { visible: !sec.visible });
                  }}
                  style={{ border: "none", background: "transparent", cursor: "pointer" }}
                >
                  {sec.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                </button>
              </span>
            </div>
          ))}
        </div>

        {/* CENTER PANEL: Live Responsive Preview */}
        <div
          className="surface-card"
          style={{ padding: "0.9rem", display: "grid", gap: "0.75rem" }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <strong style={{ fontSize: "0.82rem" }}>Live Preview</strong>
            <div style={{ display: "flex", gap: "0.3rem" }}>
              {(
                [
                  ["desktop", Monitor],
                  ["tablet", Tablet],
                  ["mobile", Smartphone],
                ] as const
              ).map(([mode, Icon]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setViewport(mode)}
                  aria-label={`${mode} preview`}
                  style={{
                    padding: "0.3rem 0.5rem",
                    borderRadius: "6px",
                    border: "1px solid var(--border)",
                    background: viewport === mode ? "#ede9fe" : "transparent",
                    cursor: "pointer",
                  }}
                >
                  <Icon size={14} />
                </button>
              ))}
            </div>
          </div>

          <div
            style={{
              width: previewWidth,
              maxWidth: "100%",
              margin: "0 auto",
              border: "1px solid var(--admin-border)",
              borderRadius: "10px",
              overflow: "hidden",
              background: "#fcfaf6",
              maxHeight: "720px",
              overflowY: "auto",
            }}
          >
            <div
              style={{
                width:
                  viewport === "desktop" ? "1280px" : viewport === "tablet" ? "820px" : "390px",
                transform:
                  viewport === "desktop"
                    ? "scale(0.56)"
                    : viewport === "tablet"
                      ? "scale(0.85)"
                      : "none",
                transformOrigin: "top left",
              }}
            >
              <EnterpriseHome
                snapshot={{
                  config,
                  categories:
                    liveSnapshot?.categories ??
                    DEFAULT_SERVICE_CATEGORIES.map((c) => ({
                      id: c.id,
                      slug: c.slug,
                      name: c.name,
                      headline: c.headline,
                      description: c.description,
                      icon: c.icon,
                      illustration: "",
                      displayOrder: c.displayOrder,
                    })),
                  aiServices:
                    liveSnapshot?.aiServices ??
                    AI_SERVICES.filter((a) => a.visible).map((a) => ({
                      id: a.cmsId,
                      slug: a.slug,
                      title: a.name,
                      subtitle: a.tagline,
                      description: a.description,
                      ctaLabel: a.ctaLabel,
                      capabilities: a.capabilities,
                      overview: a.explanation,
                      icon: a.icon,
                    })),
                  featuredServices: liveSnapshot?.featuredServices ?? [],
                  caseStudies: liveSnapshot?.caseStudies ?? [],
                  insights: liveSnapshot?.insights ?? [],
                  trainings: liveSnapshot?.trainings ?? [],
                  careers: liveSnapshot?.careers ?? [],
                }}
              />
            </div>
          </div>
        </div>

        {/* RIGHT PANEL: Selected Section Settings */}
        <div className="surface-card" style={{ padding: "1rem", display: "grid", gap: "0.7rem" }}>
          <strong style={{ fontSize: "0.9rem" }}>Edit: {selected.label}</strong>
          <label style={{ fontSize: "0.8rem" }}>
            Eyebrow
            <input
              value={selected.eyebrow}
              onChange={(e) => updateSection(selected.id, { eyebrow: e.target.value })}
            />
          </label>
          <label style={{ fontSize: "0.8rem" }}>
            Heading
            <textarea
              rows={3}
              value={selected.heading}
              onChange={(e) => updateSection(selected.id, { heading: e.target.value })}
            />
          </label>
          <label style={{ fontSize: "0.8rem" }}>
            Description
            <textarea
              rows={3}
              value={selected.description}
              onChange={(e) => updateSection(selected.id, { description: e.target.value })}
            />
          </label>
          <label style={{ fontSize: "0.8rem" }}>
            Primary CTA Label
            <input
              value={selected.primaryCtaLabel}
              onChange={(e) => updateSection(selected.id, { primaryCtaLabel: e.target.value })}
            />
          </label>
          <label style={{ fontSize: "0.8rem" }}>
            Primary CTA Link
            <input
              value={selected.primaryCtaHref}
              onChange={(e) => updateSection(selected.id, { primaryCtaHref: e.target.value })}
            />
          </label>
          <MediaPicker
            label="Section Media / Illustration"
            value={selected.mediaUrl}
            onChange={(url) => updateSection(selected.id, { mediaUrl: url })}
          />
          {selected.type === "hero" && (
            <div
              style={{
                borderTop: "1px solid var(--border)",
                paddingTop: "0.75rem",
                display: "grid",
                gap: "0.55rem",
                fontSize: "0.8rem",
              }}
            >
              <strong>Hero Carousel Settings</strong>
              <label style={{ display: "flex", gap: "0.45rem", alignItems: "center" }}>
                <input
                  type="checkbox"
                  checked={(config.heroCarousel ?? DEFAULT_HERO_CAROUSEL).enabled}
                  onChange={(e) =>
                    setConfig((prev) =>
                      prev
                        ? {
                            ...prev,
                            status: "Draft",
                            heroCarousel: {
                              ...(prev.heroCarousel ?? DEFAULT_HERO_CAROUSEL),
                              enabled: e.target.checked,
                            },
                          }
                        : prev,
                    )
                  }
                />
                Enable 5-Division Hero Carousel
              </label>
              <label style={{ display: "flex", gap: "0.45rem", alignItems: "center" }}>
                <input
                  type="checkbox"
                  checked={(config.heroCarousel ?? DEFAULT_HERO_CAROUSEL).autoplay}
                  onChange={(e) =>
                    setConfig((prev) =>
                      prev
                        ? {
                            ...prev,
                            status: "Draft",
                            heroCarousel: {
                              ...(prev.heroCarousel ?? DEFAULT_HERO_CAROUSEL),
                              autoplay: e.target.checked,
                            },
                          }
                        : prev,
                    )
                  }
                />
                Autoplay (pauses on hover &amp; user click)
              </label>
              <label>
                Autoplay Interval (ms)
                <input
                  type="number"
                  min={2500}
                  step={250}
                  value={(config.heroCarousel ?? DEFAULT_HERO_CAROUSEL).intervalMs}
                  onChange={(e) =>
                    setConfig((prev) =>
                      prev
                        ? {
                            ...prev,
                            status: "Draft",
                            heroCarousel: {
                              ...(prev.heroCarousel ?? DEFAULT_HERO_CAROUSEL),
                              intervalMs: Math.max(2500, Number(e.target.value) || 4500),
                            },
                          }
                        : prev,
                    )
                  }
                />
              </label>
              <label>
                Initial Active Slide
                <select
                  value={(config.heroCarousel ?? DEFAULT_HERO_CAROUSEL).initialSlideIndex}
                  onChange={(e) =>
                    setConfig((prev) =>
                      prev
                        ? {
                            ...prev,
                            status: "Draft",
                            heroCarousel: {
                              ...(prev.heroCarousel ?? DEFAULT_HERO_CAROUSEL),
                              initialSlideIndex: Number(e.target.value) || 0,
                            },
                          }
                        : prev,
                    )
                  }
                >
                  {(config.heroCarousel ?? DEFAULT_HERO_CAROUSEL).slides.map((sl, i) => (
                    <option key={sl.id} value={i}>
                      {i + 1}. {sl.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {selected.type === "technology-expertise" && (
            <div
              style={{
                borderTop: "1px solid rgba(124,58,237,0.18)",
                paddingTop: "0.75rem",
                display: "grid",
                gap: "0.55rem",
                fontSize: "0.8rem",
              }}
            >
              <strong>Support Banner Services Carousel</strong>
              <label style={{ display: "flex", gap: "0.45rem", alignItems: "center" }}>
                <input
                  type="checkbox"
                  checked={
                    (config.supportBannerCarousel ?? DEFAULT_SUPPORT_BANNER_CAROUSEL).enabled
                  }
                  onChange={(e) =>
                    setConfig((prev) =>
                      prev
                        ? {
                            ...prev,
                            status: "Draft",
                            supportBannerCarousel: {
                              ...(prev.supportBannerCarousel ?? DEFAULT_SUPPORT_BANNER_CAROUSEL),
                              enabled: e.target.checked,
                            },
                          }
                        : prev,
                    )
                  }
                />
                Rotate through all published services
              </label>
              <label style={{ display: "flex", gap: "0.45rem", alignItems: "center" }}>
                <input
                  type="checkbox"
                  checked={
                    (config.supportBannerCarousel ?? DEFAULT_SUPPORT_BANNER_CAROUSEL).autoplay
                  }
                  onChange={(e) =>
                    setConfig((prev) =>
                      prev
                        ? {
                            ...prev,
                            status: "Draft",
                            supportBannerCarousel: {
                              ...(prev.supportBannerCarousel ?? DEFAULT_SUPPORT_BANNER_CAROUSEL),
                              autoplay: e.target.checked,
                            },
                          }
                        : prev,
                    )
                  }
                />
                Autoplay (pauses on hover &amp; focus)
              </label>
              <label>
                Rotation Interval (ms)
                <input
                  type="number"
                  min={2500}
                  step={250}
                  value={
                    (config.supportBannerCarousel ?? DEFAULT_SUPPORT_BANNER_CAROUSEL).intervalMs
                  }
                  onChange={(e) =>
                    setConfig((prev) =>
                      prev
                        ? {
                            ...prev,
                            status: "Draft",
                            supportBannerCarousel: {
                              ...(prev.supportBannerCarousel ?? DEFAULT_SUPPORT_BANNER_CAROUSEL),
                              intervalMs: Math.max(2500, Number(e.target.value) || 4500),
                            },
                          }
                        : prev,
                    )
                  }
                />
              </label>
            </div>
          )}
          {selected.type === "about-unity" && (
            <div
              style={{
                borderTop: "1px solid rgba(124,58,237,0.18)",
                paddingTop: "0.75rem",
                display: "grid",
                gap: "0.55rem",
                fontSize: "0.8rem",
              }}
            >
              <strong>About Unity Branding</strong>
              <label style={{ display: "flex", gap: "0.45rem", alignItems: "center" }}>
                <input
                  type="checkbox"
                  checked={selected.showWatermark !== false}
                  onChange={(e) => updateSection(selected.id, { showWatermark: e.target.checked })}
                />
                Show subtle logo watermark
              </label>
              <label style={{ display: "flex", gap: "0.45rem", alignItems: "center" }}>
                <input
                  type="checkbox"
                  checked={selected.showBrandEmblem !== false}
                  onChange={(e) =>
                    updateSection(selected.id, { showBrandEmblem: e.target.checked })
                  }
                />
                Show Unity emblem card
              </label>
            </div>
          )}
          <label style={{ fontSize: "0.8rem" }}>
            Background Tone
            <select
              value={selected.background}
              onChange={(e) =>
                updateSection(selected.id, {
                  background: e.target.value as HomepageSectionConfig["background"],
                })
              }
            >
              <option value="ivory">Warm Ivory</option>
              <option value="beige">Beige</option>
              <option value="lavender">Lavender</option>
              <option value="plum">Deep Plum</option>
            </select>
          </label>
          <label
            style={{ display: "flex", gap: "0.45rem", alignItems: "center", fontSize: "0.8rem" }}
          >
            <input
              type="checkbox"
              checked={selected.visible}
              onChange={(e) => updateSection(selected.id, { visible: e.target.checked })}
            />
            Section Visible on Homepage
          </label>
        </div>
      </div>
    </div>
  );
}
