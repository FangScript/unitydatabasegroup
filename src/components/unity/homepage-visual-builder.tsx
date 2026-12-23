import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  ChevronRight,
  ExternalLink,
  Eye,
  EyeOff,
  History,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Redo2,
  Save,
  Search,
  Send,
  SlidersHorizontal,
  Trash2,
  Undo2,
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
import { getBuilderPageStateFn } from "@/lib/cms";
import {
  DEFAULT_HERO_CAROUSEL,
  DEFAULT_SUPPORT_BANNER_CAROUSEL,
  moveHomepageSection,
  sortHomepageSections,
  type HeroCarouselSlide,
  type HomepageConfig,
  type HomepageSectionConfig,
} from "@/lib/homepage-config";
import { DEFAULT_SERVICE_CATEGORIES } from "@/lib/service-catalog";
import { AI_SERVICES } from "@/lib/ai-services";
import { EnterpriseHome } from "./enterprise-home";
import { MediaPicker } from "./media-picker";
import { GlobalFooterEditor, GlobalNavigationEditor } from "./site-structure-editors";
import {
  BuilderConflictDialog,
  BuilderSaveStatus,
  BuilderScopeSelector,
  BuilderViewportControls,
  type BuilderScope,
  type BuilderViewport,
} from "./builder-chrome";

type RevisionEntry = {
  id: string;
  version: number;
  createdAt: string;
  createdBy: string;
  snapshot: HomepageConfig;
};

type LegacyBuilderInfo = {
  draftVersion: number;
  publishedVersion: number;
  updatedAt: string;
  nodeCount: number;
  sectionTitles: string[];
};

type ViewportMode = BuilderViewport;

const TARGET_CANVAS_WIDTH: Record<ViewportMode, number> = {
  desktop: 1280,
  tablet: 768,
  mobile: 390,
};

function countLegacyNodes(node: unknown, titles: string[] = []): number {
  if (!node || typeof node !== "object") return 0;
  const n = node as { type?: string; props?: Record<string, unknown>; children?: unknown[] };
  if (n.type === "Section" || n.type === "Hero" || n.type === "Heading") {
    const label = String(n.props?.["title"] ?? n.props?.["heading"] ?? n.props?.["text"] ?? "")
      .trim()
      .slice(0, 60);
    if (label && titles.length < 18 && !titles.includes(label)) titles.push(label);
  }
  const kids = Array.isArray(n.children) ? n.children : [];
  return 1 + kids.reduce<number>((acc, k) => acc + countLegacyNodes(k, titles), 0);
}

export function HomepageVisualBuilder({ pageId }: { pageId: string }) {
  const [config, setConfig] = useState<HomepageConfig | null>(null);
  const [baseSnapshot, setBaseSnapshot] = useState<PublicHomepageSnapshotDto | null>(null);
  const [publishedConfig, setPublishedConfig] = useState<HomepageConfig | null>(null);
  const [revisions, setRevisions] = useState<RevisionEntry[]>([]);
  const [legacyInfo, setLegacyInfo] = useState<LegacyBuilderInfo | null>(null);

  const [historyPast, setHistoryPast] = useState<HomepageConfig[]>([]);
  const [historyFuture, setHistoryFuture] = useState<HomepageConfig[]>([]);
  const [dirty, setDirty] = useState(false);

  const [selectedId, setSelectedId] = useState<string>("sec-hero");
  const [editScope, setEditScope] = useState<BuilderScope>("page");
  const [visitedScopes, setVisitedScopes] = useState<{ header: boolean; footer: boolean }>({
    header: false,
    footer: false,
  });
  const [headerDirty, setHeaderDirty] = useState(false);
  const [footerDirty, setFooterDirty] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<"section" | "carousel" | "advanced">("section");
  const [leftTab, setLeftTab] = useState<"sections" | "legacy">("sections");
  const [layerSearch, setLayerSearch] = useState("");
  const [viewport, setViewport] = useState<ViewportMode>("desktop");
  const [zoom, setZoom] = useState(100);
  const [fitMode, setFitMode] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [canvasAvailWidth, setCanvasAvailWidth] = useState(900);
  const [showLeftPanel, setShowLeftPanel] = useState(true);
  const [showRightPanel, setShowRightPanel] = useState(true);
  const [showHidden, setShowHidden] = useState(true);
  const [showHistory, setShowHistory] = useState(false);
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  const canvasScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("unity_builder_prefs");
      if (raw) {
        const parsed = JSON.parse(raw) as {
          showLeftPanel?: boolean;
          showRightPanel?: boolean;
          fitMode?: boolean;
        };
        if (typeof parsed.showLeftPanel === "boolean") setShowLeftPanel(parsed.showLeftPanel);
        if (typeof parsed.showRightPanel === "boolean") setShowRightPanel(parsed.showRightPanel);
        if (typeof parsed.fitMode === "boolean") setFitMode(parsed.fitMode);
      }
    } catch {
      // Ignore storage access errors in restricted browsers.
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        "unity_builder_prefs",
        JSON.stringify({ showLeftPanel, showRightPanel, fitMode }),
      );
    } catch {
      // Ignore storage access errors in restricted browsers.
    }
  }, [showLeftPanel, showRightPanel, fitMode]);

  useEffect(() => {
    const el = canvasScrollRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    if (el.clientWidth > 120) setCanvasAvailWidth(el.clientWidth);
    const obs = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (typeof w === "number" && w > 120) setCanvasAvailWidth(w);
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [loading, editScope, showLeftPanel, showRightPanel, fullscreen]);

  function handleScopeChange(next: BuilderScope) {
    setEditScope(next);
    if (next === "header") setVisitedScopes((p) => ({ ...p, header: true }));
    if (next === "footer") setVisitedScopes((p) => ({ ...p, footer: true }));
  }

  const loadAll = useCallback(async () => {
    setLoading(true);
    setConflictMessage(null);
    try {
      const [mgr, snap, legacy] = await Promise.all([
        getHomepageManagerFn(),
        getPublicHomepageSnapshotFn().catch(() => null),
        getBuilderPageStateFn({ data: { pageId } }).catch(() => null),
      ]);
      setConfig(mgr.draft);
      setPublishedConfig(mgr.published);
      setBaseSnapshot(snap);
      setRevisions(mgr.revisions);
      setHistoryPast([]);
      setHistoryFuture([]);
      setDirty(false);
      if (legacy) {
        const titles: string[] = [];
        const nodeCount = countLegacyNodes(legacy.draftTree, titles);
        setLegacyInfo({
          draftVersion: legacy.draftVersion,
          publishedVersion: legacy.publishedVersion,
          updatedAt: "",
          nodeCount,
          sectionTitles: titles,
        });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load Homepage Visual Builder.");
    } finally {
      setLoading(false);
    }
  }, [pageId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const applyEdit = useCallback((updater: (prev: HomepageConfig) => HomepageConfig) => {
    setConfig((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      if (next === prev) return prev;
      setHistoryPast((past) => [...past.slice(-29), prev]);
      setHistoryFuture([]);
      setDirty(true);
      setConflictMessage(null);
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0 || !config) return past;
      const previous = past[past.length - 1]!;
      setHistoryFuture((future) => [config, ...future.slice(0, 29)]);
      setConfig(previous);
      setDirty(true);
      return past.slice(0, -1);
    });
  }, [config]);

  const handleRedo = useCallback(() => {
    setHistoryFuture((future) => {
      if (future.length === 0 || !config) return future;
      const next = future[0]!;
      setHistoryPast((past) => [...past.slice(-29), config]);
      setConfig(next);
      setDirty(true);
      return future.slice(1);
    });
  }, [config]);

  const handleSaveDraft = useCallback(async () => {
    if (!config || saving) return;
    setSaving(true);
    setConflictMessage(null);
    try {
      const res = await saveHomepageDraftFn({
        data: { config, expectedVersion: config.version },
      });
      setConfig(res.draft);
      setDirty(false);
      toast.success(`Saved shared homepage draft v${res.draft.version}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save draft.";
      if (/conflict|version|stale/i.test(msg)) {
        setConflictMessage(msg);
      }
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }, [config, saving]);

  const handlePublish = useCallback(async () => {
    if (!config || saving) return;
    setSaving(true);
    setConflictMessage(null);
    try {
      const saved = await saveHomepageDraftFn({
        data: { config, expectedVersion: config.version },
      });
      const res = await publishHomepageFn({
        data: { expectedVersion: saved.draft.version },
      });
      setConfig(res.published);
      setPublishedConfig(res.published);
      setDirty(false);
      toast.success(`Published live homepage v${res.published.version}`);
      await loadAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Publish failed.";
      if (/conflict|version|stale/i.test(msg)) {
        setConflictMessage(msg);
      }
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }, [config, saving, loadAll]);

  const handleRestoreRevision = useCallback(
    async (rev: RevisionEntry) => {
      if (!config || saving) return;
      setSaving(true);
      setConflictMessage(null);
      try {
        const res = await restoreHomepageRevisionFn({
          data: { config: rev.snapshot, expectedVersion: config.version },
        });
        setConfig(res.draft);
        setDirty(false);
        setShowHistory(false);
        toast.success(
          `Restored revision v${rev.version} as draft v${res.draft.version} (live site unchanged).`,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Restore failed.";
        if (/conflict|version|stale/i.test(msg)) {
          setConflictMessage(msg);
        }
        toast.error(msg);
      } finally {
        setSaving(false);
      }
    },
    [config, saving],
  );

  // Keyboard shortcuts: Ctrl/Cmd+S, Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z (active scope: page)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (editScope !== "page") return;
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleSaveDraft();
      } else if (e.key.toLowerCase() === "z" && !e.shiftKey) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        e.preventDefault();
        handleUndo();
      } else if ((e.key.toLowerCase() === "z" && e.shiftKey) || e.key.toLowerCase() === "y") {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        e.preventDefault();
        handleRedo();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editScope, handleRedo, handleSaveDraft, handleUndo]);

  const orderedSections = useMemo(
    () => (config ? sortHomepageSections(config.sections) : []),
    [config],
  );

  const filteredSections = useMemo(() => {
    const q = layerSearch.trim().toLowerCase();
    if (!q) return orderedSections;
    return orderedSections.filter(
      (s) =>
        s.label.toLowerCase().includes(q) ||
        s.type.toLowerCase().includes(q) ||
        s.heading.toLowerCase().includes(q),
    );
  }, [layerSearch, orderedSections]);

  const selected = orderedSections.find((s) => s.id === selectedId) ?? orderedSections[0];

  const previewSnapshot = useMemo<PublicHomepageSnapshotDto | null>(() => {
    if (!config) return null;
    if (baseSnapshot) return { ...baseSnapshot, config };
    return {
      config,
      categories: DEFAULT_SERVICE_CATEGORIES.map((c) => ({
        id: c.id,
        slug: c.slug,
        name: c.name,
        headline: c.headline,
        description: c.description,
        icon: c.icon,
        illustration: "",
        displayOrder: c.displayOrder,
      })),
      aiServices: AI_SERVICES.filter((a) => a.visible).map((a) => ({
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
      featuredServices: [],
      caseStudies: [],
      insights: [],
      trainings: [],
      careers: [],
    };
  }, [baseSnapshot, config]);

  function selectAndScroll(id: string) {
    setSelectedId(id);
    const container = canvasScrollRef.current;
    if (!container) return;
    const el = container.querySelector(`[data-builder-section-id="${id}"]`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function updateSection(id: string, patch: Partial<HomepageSectionConfig>) {
    applyEdit((prev) => ({
      ...prev,
      status: "Draft",
      sections: prev.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  }

  function moveSection(id: string, dir: "up" | "down") {
    applyEdit((prev) => ({
      ...prev,
      status: "Draft",
      sections: moveHomepageSection(prev.sections, id, dir),
    }));
  }

  function updateCarouselSlide(slideId: string, patch: Partial<HeroCarouselSlide>) {
    applyEdit((prev) => {
      const current = prev.heroCarousel ?? DEFAULT_HERO_CAROUSEL;
      return {
        ...prev,
        status: "Draft",
        heroCarousel: {
          ...current,
          slides: current.slides.map((sl) => (sl.id === slideId ? { ...sl, ...patch } : sl)),
        },
      };
    });
  }

  function addCarouselSlide() {
    applyEdit((prev) => {
      const current = prev.heroCarousel ?? DEFAULT_HERO_CAROUSEL;
      const nextOrder = current.slides.length + 1;
      const newSlide: HeroCarouselSlide = {
        id: `slide-${Date.now()}`,
        categoryId: "cat-database-engineering",
        label: `New Slide ${nextOrder}`,
        href: "/services",
        mediaUrl: "/assets/service-performance-alpha.webp",
        mobileMediaUrl: "/assets/service-performance-alpha-sm.webp",
        altText: "Unity service illustration",
        icon: "database",
        visible: true,
        displayOrder: nextOrder,
      };
      return {
        ...prev,
        status: "Draft",
        heroCarousel: { ...current, slides: [...current.slides, newSlide] },
      };
    });
  }

  function removeCarouselSlide(slideId: string) {
    applyEdit((prev) => {
      const current = prev.heroCarousel ?? DEFAULT_HERO_CAROUSEL;
      if (current.slides.length <= 1) return prev;
      return {
        ...prev,
        status: "Draft",
        heroCarousel: {
          ...current,
          slides: current.slides
            .filter((sl) => sl.id !== slideId)
            .map((sl, i) => ({ ...sl, displayOrder: i + 1 })),
        },
      };
    });
  }

  if (loading || !config || !previewSnapshot) {
    return (
      <div className="admin-ui-card" style={{ padding: "2.5rem", textAlign: "center" }}>
        Loading Unified Homepage Visual Builder…
      </div>
    );
  }

  const carousel = config.heroCarousel ?? DEFAULT_HERO_CAROUSEL;
  const supportCarousel = config.supportBannerCarousel ?? DEFAULT_SUPPORT_BANNER_CAROUSEL;

  return (
    <div
      className="homepage-unified-builder"
      style={{
        display: "grid",
        gridTemplateRows: "auto auto 1fr",
        height: "100vh",
        width: "100%",
        overflow: "hidden",
        background: "#f4f1f8",
        color: "#1e1233",
      }}
    >
      {/* Top Studio Toolbar */}
      <header
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "0.5rem",
          padding: "0.55rem 0.9rem",
          background: "#ffffff",
          borderBottom: "1px solid #e6def0",
          zIndex: 30,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
          <Link
            to="/admin/$section"
            params={{ section: "pages" }}
            className="btn-secondary"
            style={{ padding: "0.4rem 0.7rem" }}
          >
            <ArrowLeft size={14} /> Pages
          </Link>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
              <strong style={{ fontSize: "0.95rem" }}>Homepage Visual Builder</strong>
              <BuilderSaveStatus
                dirty={dirty}
                draftVersion={config.version}
                {...(publishedConfig ? { publishedVersion: publishedConfig.version } : {})}
              />
            </div>
            <div style={{ fontSize: "0.72rem", color: "#6c5d7e" }}>
              Authoritative <code>homepage_config</code> ·{" "}
              <Link
                to="/admin/$section"
                params={{ section: "pages" }}
                style={{ color: "#6b21a8", fontWeight: 600 }}
              >
                Pages Workspace
              </Link>
            </div>
          </div>
        </div>

        {/* Editing Scope Selector: Page Content | Global Header | Global Footer */}
        <BuilderScopeSelector
          scope={editScope}
          onChange={handleScopeChange}
          dirtyScopes={{ page: dirty, header: headerDirty, footer: footerDirty }}
        />

        <div style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
          <button
            type="button"
            className="btn-ghost"
            title={showLeftPanel ? "Hide sections panel" : "Show sections panel"}
            onClick={() => setShowLeftPanel((v) => !v)}
          >
            {showLeftPanel ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
          </button>
          <button
            type="button"
            className="btn-ghost"
            disabled={historyPast.length === 0}
            title="Undo (Ctrl+Z)"
            onClick={handleUndo}
          >
            <Undo2 size={15} />
          </button>
          <button
            type="button"
            className="btn-ghost"
            disabled={historyFuture.length === 0}
            title="Redo (Ctrl+Shift+Z)"
            onClick={handleRedo}
          >
            <Redo2 size={15} />
          </button>

          <span style={{ width: "1px", height: "20px", background: "#e6def0", margin: "0 4px" }} />

          <BuilderViewportControls
            viewport={viewport}
            onViewport={setViewport}
            zoom={zoom}
            onZoom={(z) => {
              setFitMode(false);
              setZoom(z);
            }}
            fitMode={fitMode}
            onToggleFit={() => setFitMode((v) => !v)}
            fullscreen={fullscreen}
            onToggleFullscreen={() => {
              setFullscreen((f) => {
                const next = !f;
                if (next) {
                  setShowLeftPanel(false);
                  setShowRightPanel(false);
                } else {
                  setShowLeftPanel(true);
                  setShowRightPanel(true);
                }
                return next;
              });
            }}
          />
          <button
            type="button"
            className="btn-ghost"
            title={showRightPanel ? "Hide inspector" : "Show inspector"}
            onClick={() => setShowRightPanel((v) => !v)}
          >
            {showRightPanel ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
          <button
            type="button"
            className="btn-secondary"
            style={{ padding: "0.4rem 0.7rem" }}
            onClick={() => setShowHistory((v) => !v)}
          >
            <History size={14} /> History ({revisions.length})
          </button>
          <a
            href="/"
            target="_blank"
            rel="noreferrer"
            className="btn-secondary"
            style={{ padding: "0.4rem 0.7rem" }}
          >
            <ExternalLink size={14} /> View Live
          </a>
          <button
            type="button"
            className="btn-secondary"
            disabled={saving}
            style={{ padding: "0.4rem 0.75rem" }}
            onClick={() => void handleSaveDraft()}
          >
            <Save size={14} /> Save Draft
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={saving}
            style={{ padding: "0.4rem 0.85rem" }}
            onClick={() => void handlePublish()}
          >
            <Send size={14} /> Publish
          </button>
        </div>
      </header>

      {/* Optional Conflict / History Strip */}
      <div>
        {conflictMessage && (
          <BuilderConflictDialog message={conflictMessage} onReload={() => void loadAll()} />
        )}
        {showHistory && (
          <div
            style={{
              padding: "0.75rem 1rem",
              background: "#faf8fd",
              borderBottom: "1px solid #e6def0",
              maxHeight: "220px",
              overflowY: "auto",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "0.5rem",
              }}
            >
              <strong style={{ fontSize: "0.86rem" }}>
                Shared Homepage Revision History (Restore creates a draft only)
              </strong>
              <button
                type="button"
                className="btn-ghost"
                style={{ fontSize: "0.78rem" }}
                onClick={() => setShowHistory(false)}
              >
                Close
              </button>
            </div>
            {revisions.length === 0 ? (
              <p style={{ margin: 0, fontSize: "0.82rem", color: "#6c5d7e" }}>
                No published revisions recorded yet.
              </p>
            ) : (
              <div style={{ display: "grid", gap: "0.35rem" }}>
                {revisions.map((rev) => (
                  <div
                    key={rev.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "0.45rem 0.7rem",
                      background: "#ffffff",
                      border: "1px solid #e6def0",
                      borderRadius: "8px",
                      fontSize: "0.82rem",
                    }}
                  >
                    <span>
                      <strong>v{rev.version}</strong> · {new Date(rev.createdAt).toLocaleString()} ·{" "}
                      {rev.createdBy}
                    </span>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "0.28rem 0.65rem", fontSize: "0.78rem" }}
                      disabled={saving}
                      onClick={() => void handleRestoreRevision(rev)}
                    >
                      Restore as Draft
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Main Studio Workspace — keeps visited scopes mounted to preserve unsaved changes */}
      {(visitedScopes.header || editScope === "header") && (
        <div
          style={{
            display: editScope === "header" ? "block" : "none",
            overflowY: "auto",
            padding: "1.25rem",
            background: "#f7f4fb",
          }}
        >
          <div style={{ maxWidth: "1080px", margin: "0 auto" }}>
            <GlobalNavigationEditor embedded onDirtyChange={setHeaderDirty} />
          </div>
        </div>
      )}
      {(visitedScopes.footer || editScope === "footer") && (
        <div
          style={{
            display: editScope === "footer" ? "block" : "none",
            overflowY: "auto",
            padding: "1.25rem",
            background: "#f7f4fb",
          }}
        >
          <div style={{ maxWidth: "1080px", margin: "0 auto" }}>
            <GlobalFooterEditor embedded onDirtyChange={setFooterDirty} />
          </div>
        </div>
      )}
      <div
        style={{
          display: editScope === "page" ? "grid" : "none",
          gridTemplateColumns: `${showLeftPanel ? "260px" : "0px"} 1fr ${
            showRightPanel ? "320px" : "0px"
          }`,
          minHeight: 0,
          overflow: "hidden",
        }}
      >
        {/* Left Panel: Sections Hierarchy + Read-Only Legacy Viewer */}
        {showLeftPanel && (
          <aside
            style={{
              background: "#ffffff",
              borderRight: "1px solid #e6def0",
              display: "flex",
              flexDirection: "column",
              minHeight: 0,
            }}
          >
            <div style={{ display: "flex", borderBottom: "1px solid #e6def0" }}>
              <button
                type="button"
                onClick={() => setLeftTab("sections")}
                style={{
                  flex: 1,
                  padding: "0.6rem 0.5rem",
                  fontSize: "0.78rem",
                  fontWeight: 700,
                  border: "none",
                  background: leftTab === "sections" ? "#f5efff" : "transparent",
                  color: leftTab === "sections" ? "#5b21b6" : "#6c5d7e",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "0.35rem",
                }}
              >
                <Layers size={14} /> Sections ({orderedSections.length})
              </button>
              <button
                type="button"
                onClick={() => setLeftTab("legacy")}
                style={{
                  flex: 1,
                  padding: "0.6rem 0.5rem",
                  fontSize: "0.78rem",
                  fontWeight: 700,
                  border: "none",
                  background: leftTab === "legacy" ? "#f5efff" : "transparent",
                  color: leftTab === "legacy" ? "#5b21b6" : "#6c5d7e",
                  cursor: "pointer",
                }}
              >
                Legacy (RO)
              </button>
            </div>

            {leftTab === "sections" ? (
              <>
                <div style={{ padding: "0.65rem", borderBottom: "1px solid #f0eaf7" }}>
                  <div style={{ position: "relative", marginBottom: "0.45rem" }}>
                    <Search
                      size={14}
                      style={{
                        position: "absolute",
                        left: "10px",
                        top: "50%",
                        transform: "translateY(-50%)",
                        color: "#85749a",
                      }}
                    />
                    <input
                      value={layerSearch}
                      onChange={(e) => setLayerSearch(e.target.value)}
                      placeholder="Filter sections…"
                      style={{ paddingLeft: "2rem", width: "100%", fontSize: "0.82rem" }}
                    />
                  </div>
                  <label
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "0.4rem",
                      fontSize: "0.76rem",
                      color: "#6c5d7e",
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={showHidden}
                      onChange={(e) => setShowHidden(e.target.checked)}
                    />
                    Show hidden sections on canvas
                  </label>
                </div>

                <div
                  style={{
                    flex: 1,
                    overflowY: "auto",
                    padding: "0.5rem",
                    display: "grid",
                    gap: "0.3rem",
                    alignContent: "start",
                  }}
                >
                  {filteredSections.map((sec, idx) => {
                    const active = sec.id === selected?.id;
                    return (
                      <div
                        key={sec.id}
                        style={{
                          display: "grid",
                          gridTemplateColumns: "1fr auto",
                          gap: "0.25rem",
                          alignItems: "center",
                          padding: "0.45rem 0.5rem",
                          borderRadius: "8px",
                          border: `1px solid ${active ? "#9333ea" : "#ece5f4"}`,
                          background: active ? "#f7f1ff" : "#ffffff",
                          opacity: sec.visible ? 1 : 0.6,
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => selectAndScroll(sec.id)}
                          style={{
                            border: "none",
                            background: "transparent",
                            textAlign: "left",
                            padding: 0,
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: "0.4rem",
                            minWidth: 0,
                          }}
                        >
                          <ChevronRight
                            size={13}
                            style={{ color: active ? "#6b21a8" : "#9c8cb0", flexShrink: 0 }}
                          />
                          <div style={{ minWidth: 0 }}>
                            <div
                              style={{
                                fontSize: "0.81rem",
                                fontWeight: active ? 700 : 600,
                                color: "#231438",
                                whiteSpace: "nowrap",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                              }}
                            >
                              {sec.label}
                            </div>
                            <div style={{ fontSize: "0.7rem", color: "#7a6a8d" }}>
                              #{sec.displayOrder} · {sec.background}
                            </div>
                          </div>
                        </button>
                        <div style={{ display: "flex", alignItems: "center", gap: "2px" }}>
                          <button
                            type="button"
                            className="btn-ghost"
                            style={{ padding: "2px" }}
                            aria-label={`Move ${sec.label} up`}
                            disabled={idx === 0}
                            onClick={() => moveSection(sec.id, "up")}
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn-ghost"
                            style={{ padding: "2px" }}
                            aria-label={`Move ${sec.label} down`}
                            disabled={idx === filteredSections.length - 1}
                            onClick={() => moveSection(sec.id, "down")}
                          >
                            <ArrowDown size={13} />
                          </button>
                          <button
                            type="button"
                            className="btn-ghost"
                            style={{ padding: "2px" }}
                            aria-label={sec.visible ? `Hide ${sec.label}` : `Show ${sec.label}`}
                            onClick={() => updateSection(sec.id, { visible: !sec.visible })}
                          >
                            {sec.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div
                style={{
                  padding: "0.85rem",
                  overflowY: "auto",
                  fontSize: "0.82rem",
                  display: "grid",
                  gap: "0.75rem",
                }}
              >
                <div
                  style={{
                    padding: "0.65rem",
                    borderRadius: "8px",
                    background: "#fffbeb",
                    border: "1px solid #fde68a",
                    color: "#78350f",
                  }}
                >
                  <strong>Read-Only Legacy Snapshot</strong>
                  <p style={{ margin: "0.35rem 0 0", fontSize: "0.76rem" }}>
                    Historical <code>page_documents</code> content for <code>/</code> is preserved
                    safely here and cannot overwrite the live homepage.
                  </p>
                </div>
                {legacyInfo ? (
                  <div style={{ display: "grid", gap: "0.45rem" }}>
                    <div>
                      <strong>Draft Version:</strong> v{legacyInfo.draftVersion}
                    </div>
                    <div>
                      <strong>Published Version:</strong> v{legacyInfo.publishedVersion}
                    </div>
                    <div>
                      <strong>Nodes Preserved:</strong> {legacyInfo.nodeCount}
                    </div>
                    {legacyInfo.sectionTitles.length > 0 && (
                      <div>
                        <strong>Legacy Section Labels:</strong>
                        <ul
                          style={{
                            margin: "0.35rem 0 0",
                            paddingLeft: "1.1rem",
                            display: "grid",
                            gap: "0.2rem",
                          }}
                        >
                          {legacyInfo.sectionTitles.map((t, i) => (
                            <li key={`${t}-${i}`} style={{ fontSize: "0.76rem" }}>
                              {t}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                ) : (
                  <p style={{ margin: 0, color: "#6c5d7e" }}>No legacy builder record found.</p>
                )}
              </div>
            )}
          </aside>
        )}

        {/* Center Live Enterprise Canvas — true desktop width isolated from side panels */}
        <main
          ref={canvasScrollRef}
          style={{
            overflow: "auto",
            padding: "1rem",
            background:
              "radial-gradient(circle at 1px 1px, #d9cfe6 1px, transparent 0) 0 0 / 20px 20px, #efeaf5",
            display: "flex",
            justifyContent: "center",
            alignItems: "flex-start",
          }}
        >
          {(() => {
            const targetW = TARGET_CANVAS_WIDTH[viewport];
            const usableW = Math.max(260, canvasAvailWidth - 36);
            const scale = fitMode ? Math.min(1, usableW / targetW) : zoom / 100;
            const scaledW = Math.round(targetW * scale);
            return (
              <div
                style={{
                  width: `${scaledW}px`,
                  flexShrink: 0,
                  overflow: "visible",
                }}
              >
                <div
                  style={{
                    width: `${targetW}px`,
                    minWidth: `${targetW}px`,
                    transform: scale === 1 ? undefined : `scale(${scale})`,
                    transformOrigin: "top left",
                    background: "#fcfaf6",
                    borderRadius: viewport === "desktop" ? "10px" : "18px",
                    boxShadow: "0 18px 50px rgba(38, 15, 68, 0.14)",
                    border: "1px solid #dfd5ec",
                    overflow: "hidden",
                    transition: "width 180ms ease",
                  }}
                  data-testid="builder-canvas-surface"
                  data-canvas-width={targetW}
                  data-canvas-viewport={viewport}
                  data-canvas-scale={scale.toFixed(3)}
                >
                  <EnterpriseHome
                    snapshot={previewSnapshot}
                    builderMode={{
                      selectedSectionId: selected?.id ?? null,
                      onSelectSection: (id) => {
                        setSelectedId(id);
                        setInspectorTab("section");
                      },
                      showHidden,
                    }}
                  />
                </div>
              </div>
            );
          })()}
        </main>

        {/* Right Inspector Panel */}
        {showRightPanel && selected && (
          <aside
            style={{
              background: "#ffffff",
              borderLeft: "1px solid #e6def0",
              display: "flex",
              flexDirection: "column",
              minHeight: 0,
            }}
          >
            <div style={{ display: "flex", borderBottom: "1px solid #e6def0" }}>
              {(
                [
                  ["section", "Section"],
                  ["carousel", "Carousels"],
                  ["advanced", "Layout"],
                ] as const
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setInspectorTab(tab)}
                  style={{
                    flex: 1,
                    padding: "0.6rem 0.4rem",
                    fontSize: "0.78rem",
                    fontWeight: 700,
                    border: "none",
                    background: inspectorTab === tab ? "#f5efff" : "transparent",
                    color: inspectorTab === tab ? "#5b21b6" : "#6c5d7e",
                    cursor: "pointer",
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <div
              style={{
                flex: 1,
                overflowY: "auto",
                padding: "0.9rem",
                display: "grid",
                gap: "0.85rem",
                alignContent: "start",
              }}
            >
              {inspectorTab === "section" && (
                <>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <div>
                      <div
                        style={{
                          fontSize: "0.7rem",
                          textTransform: "uppercase",
                          color: "#7a6a8d",
                          fontWeight: 700,
                        }}
                      >
                        {selected.type}
                      </div>
                      <h2 style={{ margin: 0, fontSize: "1rem" }}>{selected.label}</h2>
                    </div>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ padding: "0.3rem 0.6rem", fontSize: "0.76rem" }}
                      onClick={() => updateSection(selected.id, { visible: !selected.visible })}
                    >
                      {selected.visible ? <Eye size={13} /> : <EyeOff size={13} />}{" "}
                      {selected.visible ? "Visible" : "Hidden"}
                    </button>
                  </div>

                  <label
                    style={{
                      display: "grid",
                      gap: "0.3rem",
                      fontSize: "0.8rem",
                      fontWeight: 600,
                    }}
                  >
                    Eyebrow Badge
                    <input
                      value={selected.eyebrow}
                      onChange={(e) => updateSection(selected.id, { eyebrow: e.target.value })}
                    />
                  </label>
                  <label
                    style={{
                      display: "grid",
                      gap: "0.3rem",
                      fontSize: "0.8rem",
                      fontWeight: 600,
                    }}
                  >
                    Heading
                    <textarea
                      rows={3}
                      value={selected.heading}
                      onChange={(e) => updateSection(selected.id, { heading: e.target.value })}
                    />
                  </label>
                  <label
                    style={{
                      display: "grid",
                      gap: "0.3rem",
                      fontSize: "0.8rem",
                      fontWeight: 600,
                    }}
                  >
                    Description
                    <textarea
                      rows={4}
                      value={selected.description}
                      onChange={(e) => updateSection(selected.id, { description: e.target.value })}
                    />
                  </label>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                    <label
                      style={{
                        display: "grid",
                        gap: "0.3rem",
                        fontSize: "0.78rem",
                        fontWeight: 600,
                      }}
                    >
                      Primary CTA
                      <input
                        value={selected.primaryCtaLabel}
                        onChange={(e) =>
                          updateSection(selected.id, { primaryCtaLabel: e.target.value })
                        }
                      />
                    </label>
                    <label
                      style={{
                        display: "grid",
                        gap: "0.3rem",
                        fontSize: "0.78rem",
                        fontWeight: 600,
                      }}
                    >
                      Primary Href
                      <input
                        value={selected.primaryCtaHref}
                        onChange={(e) =>
                          updateSection(selected.id, { primaryCtaHref: e.target.value })
                        }
                      />
                    </label>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                    <label
                      style={{
                        display: "grid",
                        gap: "0.3rem",
                        fontSize: "0.78rem",
                        fontWeight: 600,
                      }}
                    >
                      Secondary CTA
                      <input
                        value={selected.secondaryCtaLabel}
                        onChange={(e) =>
                          updateSection(selected.id, { secondaryCtaLabel: e.target.value })
                        }
                      />
                    </label>
                    <label
                      style={{
                        display: "grid",
                        gap: "0.3rem",
                        fontSize: "0.78rem",
                        fontWeight: 600,
                      }}
                    >
                      Secondary Href
                      <input
                        value={selected.secondaryCtaHref}
                        onChange={(e) =>
                          updateSection(selected.id, { secondaryCtaHref: e.target.value })
                        }
                      />
                    </label>
                  </div>
                  <MediaPicker
                    label="Section Media"
                    value={selected.mediaUrl}
                    onChange={(mediaUrl) => updateSection(selected.id, { mediaUrl })}
                  />
                  {selected.type === "about-unity" && (
                    <div
                      style={{
                        display: "grid",
                        gap: "0.4rem",
                        padding: "0.6rem",
                        background: "#f8f4fd",
                        borderRadius: "8px",
                      }}
                    >
                      <label
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "0.45rem",
                          fontSize: "0.8rem",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={selected.showWatermark !== false}
                          onChange={(e) =>
                            updateSection(selected.id, { showWatermark: e.target.checked })
                          }
                        />
                        Show Unity watermark
                      </label>
                      <label
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "0.45rem",
                          fontSize: "0.8rem",
                        }}
                      >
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
                </>
              )}

              {inspectorTab === "carousel" && (
                <div style={{ display: "grid", gap: "0.85rem" }}>
                  <div>
                    <h3 style={{ margin: "0 0 0.45rem", fontSize: "0.9rem" }}>Hero Carousel</h3>
                    <div style={{ display: "grid", gap: "0.45rem", fontSize: "0.8rem" }}>
                      <label style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                        <input
                          type="checkbox"
                          checked={carousel.enabled}
                          onChange={(e) =>
                            applyEdit((prev) => ({
                              ...prev,
                              status: "Draft",
                              heroCarousel: {
                                ...(prev.heroCarousel ?? DEFAULT_HERO_CAROUSEL),
                                enabled: e.target.checked,
                              },
                            }))
                          }
                        />
                        Enabled
                      </label>
                      <label style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                        <input
                          type="checkbox"
                          checked={carousel.autoplay}
                          onChange={(e) =>
                            applyEdit((prev) => ({
                              ...prev,
                              status: "Draft",
                              heroCarousel: {
                                ...(prev.heroCarousel ?? DEFAULT_HERO_CAROUSEL),
                                autoplay: e.target.checked,
                              },
                            }))
                          }
                        />
                        Autoplay
                      </label>
                      <label style={{ display: "grid", gap: "0.25rem", fontWeight: 600 }}>
                        Interval (ms)
                        <input
                          type="number"
                          min={2500}
                          step={500}
                          value={carousel.intervalMs}
                          onChange={(e) =>
                            applyEdit((prev) => ({
                              ...prev,
                              status: "Draft",
                              heroCarousel: {
                                ...(prev.heroCarousel ?? DEFAULT_HERO_CAROUSEL),
                                intervalMs: Math.max(2500, Number(e.target.value) || 4500),
                              },
                            }))
                          }
                        />
                      </label>
                    </div>
                  </div>

                  <div style={{ display: "grid", gap: "0.5rem" }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <strong style={{ fontSize: "0.82rem" }}>
                        Slides ({carousel.slides.length})
                      </strong>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ padding: "0.25rem 0.55rem", fontSize: "0.74rem" }}
                        onClick={addCarouselSlide}
                      >
                        <Plus size={13} /> Add Slide
                      </button>
                    </div>
                    {carousel.slides.map((sl) => (
                      <div
                        key={sl.id}
                        style={{
                          padding: "0.6rem",
                          border: "1px solid #e6def0",
                          borderRadius: "8px",
                          display: "grid",
                          gap: "0.4rem",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                          }}
                        >
                          <strong style={{ fontSize: "0.8rem" }}>{sl.label}</strong>
                          <div style={{ display: "flex", gap: "4px" }}>
                            <button
                              type="button"
                              className="btn-ghost"
                              style={{ padding: "2px" }}
                              aria-label={`Toggle ${sl.label} visibility`}
                              onClick={() => updateCarouselSlide(sl.id, { visible: !sl.visible })}
                            >
                              {sl.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                            </button>
                            <button
                              type="button"
                              className="btn-ghost"
                              style={{ padding: "2px" }}
                              aria-label={`Remove ${sl.label}`}
                              disabled={carousel.slides.length <= 1}
                              onClick={() => removeCarouselSlide(sl.id)}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                        <input
                          value={sl.label}
                          aria-label="Slide label"
                          onChange={(e) => updateCarouselSlide(sl.id, { label: e.target.value })}
                        />
                        <input
                          value={sl.href}
                          aria-label="Slide link"
                          onChange={(e) => updateCarouselSlide(sl.id, { href: e.target.value })}
                        />
                        <MediaPicker
                          label="Slide Image"
                          value={sl.mediaUrl}
                          onChange={(mediaUrl) => updateCarouselSlide(sl.id, { mediaUrl })}
                        />
                      </div>
                    ))}
                  </div>

                  <div
                    style={{
                      borderTop: "1px solid #e6def0",
                      paddingTop: "0.75rem",
                      display: "grid",
                      gap: "0.45rem",
                    }}
                  >
                    <h3 style={{ margin: 0, fontSize: "0.9rem" }}>Support Banner Carousel</h3>
                    <label
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "0.4rem",
                        fontSize: "0.8rem",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={supportCarousel.enabled}
                        onChange={(e) =>
                          applyEdit((prev) => ({
                            ...prev,
                            status: "Draft",
                            supportBannerCarousel: {
                              ...(prev.supportBannerCarousel ?? DEFAULT_SUPPORT_BANNER_CAROUSEL),
                              enabled: e.target.checked,
                            },
                          }))
                        }
                      />
                      Rotate published services
                    </label>
                    <label
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "0.4rem",
                        fontSize: "0.8rem",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={supportCarousel.autoplay}
                        onChange={(e) =>
                          applyEdit((prev) => ({
                            ...prev,
                            status: "Draft",
                            supportBannerCarousel: {
                              ...(prev.supportBannerCarousel ?? DEFAULT_SUPPORT_BANNER_CAROUSEL),
                              autoplay: e.target.checked,
                            },
                          }))
                        }
                      />
                      Autoplay
                    </label>
                    <label
                      style={{
                        display: "grid",
                        gap: "0.25rem",
                        fontSize: "0.8rem",
                        fontWeight: 600,
                      }}
                    >
                      Interval (ms)
                      <input
                        type="number"
                        min={2500}
                        step={500}
                        value={supportCarousel.intervalMs}
                        onChange={(e) =>
                          applyEdit((prev) => ({
                            ...prev,
                            status: "Draft",
                            supportBannerCarousel: {
                              ...(prev.supportBannerCarousel ?? DEFAULT_SUPPORT_BANNER_CAROUSEL),
                              intervalMs: Math.max(2500, Number(e.target.value) || 4500),
                            },
                          }))
                        }
                      />
                    </label>
                  </div>
                </div>
              )}

              {inspectorTab === "advanced" && (
                <div style={{ display: "grid", gap: "0.75rem" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                    <SlidersHorizontal size={15} />
                    <h3 style={{ margin: 0, fontSize: "0.9rem" }}>Section Presentation</h3>
                  </div>
                  <label
                    style={{
                      display: "grid",
                      gap: "0.3rem",
                      fontSize: "0.8rem",
                      fontWeight: 600,
                    }}
                  >
                    Background Tone
                    <select
                      value={selected.background}
                      onChange={(e) =>
                        updateSection(selected.id, {
                          background: e.target.value as HomepageSectionConfig["background"],
                        })
                      }
                    >
                      <option value="ivory">Ivory</option>
                      <option value="beige">Beige</option>
                      <option value="lavender">Lavender</option>
                      <option value="plum">Plum</option>
                    </select>
                  </label>
                  <label
                    style={{
                      display: "grid",
                      gap: "0.3rem",
                      fontSize: "0.8rem",
                      fontWeight: 600,
                    }}
                  >
                    Display Limit
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={selected.displayLimit}
                      onChange={(e) =>
                        updateSection(selected.id, {
                          displayLimit: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                        })
                      }
                    />
                  </label>
                  <label
                    style={{
                      display: "grid",
                      gap: "0.3rem",
                      fontSize: "0.8rem",
                      fontWeight: 600,
                    }}
                  >
                    Media Alt Text
                    <input
                      value={selected.mediaAlt}
                      onChange={(e) => updateSection(selected.id, { mediaAlt: e.target.value })}
                    />
                  </label>
                  <div
                    style={{
                      display: "grid",
                      gap: "0.3rem",
                      fontSize: "0.78rem",
                      color: "#6c5d7e",
                    }}
                  >
                    <div>
                      <strong>Section ID:</strong> <code>{selected.id}</code>
                    </div>
                    <div>
                      <strong>Data Source:</strong> <code>{selected.dataSource}</code>
                    </div>
                    <div>
                      <strong>Display Order:</strong> {selected.displayOrder}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
