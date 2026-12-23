import { useDroppable } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Link } from "@tanstack/react-router";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Database,
  Globe2,
  GripVertical,
  Layers3,
  Lock,
  Quote,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  UsersRound,
} from "lucide-react";
import { memo, useState, type CSSProperties, type ReactNode } from "react";
import { getResponsiveImageProps } from "./media";
import type { BuilderDocument, BuilderNode, StyleBlock, ViewportMode } from "@/lib/builder/types";
import { buildResponsiveTreeCss } from "@/lib/builder/responsive-css";
import { ELEMENT_REGISTRY, sanitizeBuilderUrl, type SnapGuide } from "@/lib/builder/tree-ops";
import { caseStudyDetails, isHtmlContent, solutions, stripHtml } from "@/lib/demo-data";
import { useDemo } from "./demo-context";
import { Counter, ServiceCards, TechnologyGrid } from "./home";
import { DemoImage, images, solutionAssets } from "./media";
import { ContactPage, LegalPage, ListingPage, Process } from "./public-pages";
import { ConsultationBanner, PageIntro, SectionLabel, ServiceIcon } from "./shared";
import { HeroMotion, Reveal } from "./visual-motion";

export type ReusableBlockMap = Record<string, BuilderNode>;

export type EditorBridge = {
  viewport: ViewportMode;
  scale: number;
  selectedId: string | null;
  selectedIds: string[];
  onSelect: (id: string, mods?: { ctrl?: boolean; shift?: boolean }) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  onLockToggle: (id: string) => void;
  onInlineEdit: (id: string, key: string, value: string) => void;
  onMoveStep: (id: string, dir: -1 | 1) => void;
  onResizeCommit: (
    id: string,
    patch: { width?: string; height?: string; left?: string; top?: string },
  ) => void;
  onFreeDragPreview: (
    id: string,
    dx: number,
    dy: number,
    disableSnap: boolean,
  ) => {
    dx: number;
    dy: number;
    guides: SnapGuide[];
  };
  onFreeDragCommit: (id: string, dx: number, dy: number, disableSnap: boolean) => void;
};

function mergeResponsiveStyle(node: BuilderNode, viewport: ViewportMode): CSSProperties {
  const d = node.styles?.desktop ?? {};
  const t = node.styles?.tablet ?? {};
  const m = node.styles?.mobile ?? {};
  const active: StyleBlock =
    viewport === "mobile" ? { ...d, ...t, ...m } : viewport === "tablet" ? { ...d, ...t } : d;

  const css: CSSProperties = {};
  if (active.display) css.display = active.display;
  if (active.flexDirection)
    css.flexDirection = active.flexDirection as CSSProperties["flexDirection"];
  if (active.gridColumns) css.gridTemplateColumns = active.gridColumns;
  if (active.alignItems) css.alignItems = active.alignItems;
  if (active.justifyContent) css.justifyContent = active.justifyContent;
  if (active.gap) css.gap = active.gap;
  if (active.rowGap) css.rowGap = active.rowGap;
  if (active.columnGap) css.columnGap = active.columnGap;
  if (active.width) css.width = active.width;
  if (active.maxWidth) css.maxWidth = active.maxWidth;
  if (active.height) css.height = active.height;
  if (active.minHeight) css.minHeight = active.minHeight;
  if (active.overflow) css.overflow = active.overflow;
  if (active.marginTop) css.marginTop = active.marginTop;
  if (active.marginRight) css.marginRight = active.marginRight;
  if (active.marginBottom) css.marginBottom = active.marginBottom;
  if (active.marginLeft) css.marginLeft = active.marginLeft;
  if (active.paddingTop) css.paddingTop = active.paddingTop;
  if (active.paddingRight) css.paddingRight = active.paddingRight;
  if (active.paddingBottom) css.paddingBottom = active.paddingBottom;
  if (active.paddingLeft) css.paddingLeft = active.paddingLeft;
  if (active.fontFamily) css.fontFamily = active.fontFamily;
  if (active.fontSize) css.fontSize = active.fontSize;
  if (active.fontWeight) css.fontWeight = active.fontWeight;
  if (active.lineHeight) css.lineHeight = active.lineHeight;
  if (active.letterSpacing) css.letterSpacing = active.letterSpacing;
  if (active.textAlign) css.textAlign = active.textAlign as CSSProperties["textAlign"];
  if (active.color) css.color = active.color;
  if (active.textDecoration) css.textDecoration = active.textDecoration;
  if (active.backgroundColor) css.backgroundColor = active.backgroundColor;
  if (active.backgroundGradient) css.backgroundImage = active.backgroundGradient;
  if (active.backgroundImage) {
    css.backgroundImage = `url("${sanitizeBuilderUrl(active.backgroundImage)}")`;
    css.backgroundSize = active.backgroundSize || "cover";
    css.backgroundPosition = active.backgroundPosition || "center";
  }
  if (active.borderWidth) {
    css.borderStyle = "solid";
    css.borderWidth = active.borderWidth;
  }
  if (active.borderColor) css.borderColor = active.borderColor;
  if (active.borderRadius) css.borderRadius = active.borderRadius;
  if (active.boxShadow) css.boxShadow = active.boxShadow;
  if (active.opacity) css.opacity = Number(active.opacity);
  if (active.rotation) {
    css.transform = `${active.transform ? `${active.transform} ` : ""}rotate(${active.rotation}deg)`;
  } else if (active.transform) {
    css.transform = active.transform;
  }
  if (active.positionMode === "free") {
    css.position = "absolute";
    if (active.left) css.left = active.left;
    if (active.top) css.top = active.top;
  }
  if (active.zIndex) css.zIndex = Number(active.zIndex);
  if (active.hidden) css.display = "none";
  return css;
}

function RenderNodeContent({
  node,
  editor,
  reusableMap,
}: {
  node: BuilderNode;
  editor?: EditorBridge | undefined;
  reusableMap?: ReusableBlockMap | undefined;
}): ReactNode {
  const { collections, siteSettings } = useDemo();
  const [testimonialIdx, setTestimonialIdx] = useState(0);
  const [activeTab, setActiveTab] = useState(0);
  const [slideIdx, setSlideIdx] = useState(0);
  const [listingQuery, setListingQuery] = useState("");
  const [listingCategory, setListingCategory] = useState("All");

  const p = node.props;
  const isEditing = Boolean(editor);

  const editableProps = (key: string) =>
    editor
      ? {
          contentEditable: true,
          suppressContentEditableWarning: true,
          onBlur: (e: React.FocusEvent<HTMLElement>) => {
            const next = e.currentTarget.textContent ?? "";
            if (next !== String(p[key] ?? "")) {
              editor.onInlineEdit(node.id, key, next);
            }
          },
          onClick: (e: React.MouseEvent) => {
            e.stopPropagation();
            editor.onSelect(node.id, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey });
          },
        }
      : {};

  switch (node.type) {
    case "section": {
      const bg = String(p["background"] ?? "");
      const bgClass =
        bg === "lavender" ? "builder-bg-lavender" : bg === "card" ? "builder-bg-card" : "";
      return (
        <section className={`builder-section ${bgClass}`}>
          <ContainerChildren
            parentId={node.id}
            items={node.children ?? []}
            editor={editor}
            reusableMap={reusableMap}
          />
        </section>
      );
    }
    case "container":
      return (
        <div className="container builder-container" style={{ position: "relative" }}>
          <ContainerChildren
            parentId={node.id}
            items={node.children ?? []}
            editor={editor}
            reusableMap={reusableMap}
          />
        </div>
      );
    case "group": {
      const cls = p["variant"] === "service-card" ? "builder-group service-card" : "builder-group";
      return (
        <div className={cls} style={{ position: "relative", height: "100%" }}>
          <ContainerChildren
            parentId={node.id}
            items={node.children ?? []}
            editor={editor}
            reusableMap={reusableMap}
          />
        </div>
      );
    }
    case "flex":
    case "grid":
    case "columns":
      return (
        <ContainerChildren
          parentId={node.id}
          items={node.children ?? []}
          editor={editor}
          reusableMap={reusableMap}
          className={`builder-${node.type}`}
        />
      );
    case "spacer":
      return <div style={{ height: `${Number(p["height"] ?? 32)}px` }} aria-hidden="true" />;
    case "divider":
      return (
        <hr
          style={{
            border: 0,
            borderTop: `1px solid ${String(p["color"] ?? "var(--border)")}`,
            margin: "12px 0",
          }}
        />
      );
    case "heading": {
      const lvl = Number(p["level"] ?? 2);
      const text = String(p["text"] ?? "Heading");
      if (lvl === 1)
        return (
          <h1 className="builder-heading" {...editableProps("text")}>
            {text}
          </h1>
        );
      if (lvl === 3)
        return (
          <h3 className="builder-heading" {...editableProps("text")}>
            {text}
          </h3>
        );
      if (lvl === 4)
        return (
          <h4 className="builder-heading" {...editableProps("text")}>
            {text}
          </h4>
        );
      return (
        <h2 className="builder-heading" {...editableProps("text")}>
          {text}
        </h2>
      );
    }
    case "paragraph":
      return (
        <p className="builder-paragraph" {...editableProps("text")}>
          {String(p["text"] ?? "")}
        </p>
      );
    case "rich-text": {
      const html = String(p["html"] ?? "");
      return isHtmlContent(html) ? (
        <div className="rich-content" dangerouslySetInnerHTML={{ __html: html }} />
      ) : (
        <p>{html}</p>
      );
    }
    case "image": {
      const rawSrc = String(p["src"] ?? "/assets/hero-premium.png");
      const src =
        rawSrc in images ? images[rawSrc as keyof typeof images] : sanitizeBuilderUrl(rawSrc);
      const aspectRatio = String(p["aspectRatio"] ?? "auto");
      const cropX = Number(p["cropX"] ?? 50);
      const cropY = Number(p["cropY"] ?? 50);
      const cropZoom = Number(p["cropZoom"] ?? 100);
      const borderRadius = String(
        p["borderRadius"] ?? node.styles?.desktop?.borderRadius ?? "12px",
      );
      const maxWidth = p["maxWidth"] ? String(p["maxWidth"]) : undefined;
      const alignment = String(p["alignment"] ?? "");
      const objectPosition =
        p["cropX"] !== undefined || p["cropY"] !== undefined
          ? `${cropX}% ${cropY}%`
          : String(p["objectPosition"] ?? "center");
      const hasHeight = Boolean(
        node.styles?.desktop?.height || node.styles?.tablet?.height || node.styles?.mobile?.height,
      );
      return (
        <div
          className="builder-image-frame"
          style={{
            borderRadius,
            maxWidth,
            marginLeft: alignment === "center" || alignment === "right" ? "auto" : undefined,
            marginRight: alignment === "center" || alignment === "left" ? "auto" : undefined,
            aspectRatio: aspectRatio !== "auto" ? aspectRatio : undefined,
            height: hasHeight ? "100%" : undefined,
          }}
        >
          <img
            src={src}
            alt={String(p["alt"] ?? "")}
            style={{
              width: "100%",
              height: hasHeight || aspectRatio !== "auto" ? "100%" : "auto",
              display: "block",
              objectFit: String(p["objectFit"] ?? "cover") as CSSProperties["objectFit"],
              objectPosition,
              borderRadius,
              transform: cropZoom !== 100 ? `scale(${cropZoom / 100})` : undefined,
              transformOrigin: `${cropX}% ${cropY}%`,
            }}
          />
        </div>
      );
    }
    case "button": {
      const variant = String(p["variant"] ?? "primary");
      const size = String(p["size"] ?? "md");
      const iconName = String(p["icon"] ?? "arrow-up-right");
      const href = sanitizeBuilderUrl(String(p["href"] ?? "/contact"));
      const cls = variant === "outline" ? "button button-outline" : "button";
      const sizeStyle: CSSProperties =
        size === "sm"
          ? { padding: "8px 16px", fontSize: "0.875rem", minHeight: "38px" }
          : size === "lg"
            ? { padding: "14px 28px", fontSize: "1.05rem", minHeight: "52px" }
            : {};
      const btnStyle: CSSProperties = {
        ...sizeStyle,
        ...(p["backgroundColor"] ? { background: String(p["backgroundColor"]) } : {}),
        ...(p["textColor"] ? { color: String(p["textColor"]) } : {}),
        ...(p["borderRadius"] ? { borderRadius: String(p["borderRadius"]) } : {}),
        ...(p["padding"] ? { padding: String(p["padding"]) } : {}),
      };
      const align = String(p["alignment"] ?? "");
      const iconEl =
        iconName === "none" ? null : iconName === "arrow-right" ? (
          <ArrowRight size={16} />
        ) : iconName === "sparkles" ? (
          <Sparkles size={16} />
        ) : (
          <ArrowUpRight size={16} />
        );
      const wrapAlign = (inner: React.ReactNode) =>
        align ? (
          <div
            style={{
              display: "flex",
              justifyContent:
                align === "center" ? "center" : align === "right" ? "flex-end" : "flex-start",
              width: "100%",
            }}
          >
            {inner}
          </div>
        ) : (
          inner
        );
      if (isEditing) {
        return wrapAlign(
          <span className={cls} style={btnStyle} data-size={size} {...editableProps("label")}>
            {String(p["label"] ?? "Button")} {iconEl}
          </span>,
        );
      }
      const openNew = Boolean(p["openInNewTab"]);
      return wrapAlign(
        href.startsWith("/") && !openNew ? (
          <Link to={href} className={cls} style={btnStyle} data-size={size}>
            {String(p["label"] ?? "Button")} {iconEl}
          </Link>
        ) : (
          <a
            href={href}
            className={cls}
            style={btnStyle}
            data-size={size}
            target={openNew ? "_blank" : undefined}
            rel={openNew ? "noopener noreferrer" : undefined}
          >
            {String(p["label"] ?? "Button")} {iconEl}
          </a>
        ),
      );
    }
    case "link": {
      const href = sanitizeBuilderUrl(String(p["href"] ?? "/services"));
      return isEditing ? (
        <span className="text-link" {...editableProps("label")}>
          {String(p["label"] ?? "Learn More")} <ArrowRight size={15} />
        </span>
      ) : (
        <Link to={href} className="text-link">
          {String(p["label"] ?? "Learn More")} <ArrowRight size={15} />
        </Link>
      );
    }
    case "badge":
      return (
        <span className="hero-badge" {...editableProps("text")}>
          <Sparkles size={12} />
          {String(p["text"] ?? "")}
        </span>
      );
    case "icon":
      return (
        <span className="service-icon" style={{ display: "inline-grid" }}>
          <ServiceIcon name={String(p["name"] ?? "database")} size={Number(p["size"] ?? 28)} />
        </span>
      );
    case "video":
      return p["src"] ? (
        <video
          controls
          poster={sanitizeBuilderUrl(String(p["poster"] ?? ""))}
          src={sanitizeBuilderUrl(String(p["src"]))}
          style={{ width: "100%", borderRadius: "12px" }}
        />
      ) : (
        <div className="builder-video-placeholder">
          <img
            src="/assets/enterprise-servers.jpg"
            alt="Video poster"
            style={{ width: "100%", borderRadius: "12px", opacity: 0.85 }}
          />
        </div>
      );
    case "list": {
      const items = String(p["items"] ?? "")
        .split("\n")
        .filter(Boolean);
      return (
        <div className="about-checks">
          {items.map((item, idx) => (
            <span key={idx}>
              <Check size={16} />
              {item}
            </span>
          ))}
        </div>
      );
    }
    case "card":
      return (
        <article className="service-card" style={{ height: "100%" }}>
          <span className="service-icon">
            <ServiceIcon name={String(p["icon"] ?? "layers")} />
          </span>
          <h3 {...editableProps("title")}>{String(p["title"] ?? "Feature Card")}</h3>
          <p {...editableProps("description")}>{String(p["description"] ?? "")}</p>
        </article>
      );
    case "service-card": {
      const imgRaw = String(p["image"] ?? "/assets/service-performance.jpg");
      const asset = images[imgRaw as keyof typeof images];
      const src = asset || sanitizeBuilderUrl(imgRaw);
      const ctaLabel = String(p["ctaLabel"] ?? "Learn More");
      const ctaHref = sanitizeBuilderUrl(String(p["ctaHref"] ?? "/services"));
      return (
        <article className="service-card" style={{ height: "100%" }}>
          {src ? (
            <div className="service-illustration-wrap">
              <img
                src={src}
                alt={String(p["title"] ?? "Service")}
                width={320}
                height={220}
                loading="lazy"
                className="service-illustration"
              />
            </div>
          ) : null}
          <h3 {...editableProps("title")}>{String(p["title"] ?? "Service Card")}</h3>
          <p {...editableProps("description")}>{String(p["description"] ?? "")}</p>
          {ctaLabel && (
            <Link to={ctaHref} className="text-link">
              {ctaLabel} <ArrowRight size={16} />
            </Link>
          )}
        </article>
      );
    }
    case "tabs": {
      let tabs: { label: string; content: string }[] = [];
      try {
        tabs = JSON.parse(String(p["tabsJson"] ?? "[]"));
      } catch {
        tabs = [];
      }
      const current = tabs[activeTab] ?? tabs[0];
      return (
        <div className="builder-tabs-widget">
          <div className="filter-tabs" style={{ marginBottom: "10px" }}>
            {tabs.map((t, i) => (
              <button
                key={i}
                type="button"
                className={activeTab === i ? "active" : ""}
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveTab(i);
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="admin-panel" style={{ padding: "16px" }}>
            <p style={{ margin: 0 }}>{current?.content ?? ""}</p>
          </div>
        </div>
      );
    }
    case "accordion": {
      let items: { q: string; a: string }[] = [];
      try {
        items = JSON.parse(String(p["itemsJson"] ?? "[]"));
      } catch {
        items = [];
      }
      return (
        <div style={{ display: "grid", gap: "8px" }}>
          {items.map((item, i) => (
            <details key={i} className="admin-panel" style={{ padding: "14px 16px" }}>
              <summary style={{ fontWeight: 650, cursor: "pointer" }}>{item.q}</summary>
              <p style={{ marginTop: "8px", marginBottom: 0, color: "var(--muted-foreground)" }}>
                {item.a}
              </p>
            </details>
          ))}
        </div>
      );
    }
    case "carousel": {
      let slides: { title: string; text: string }[] = [];
      try {
        slides = JSON.parse(String(p["slidesJson"] ?? "[]"));
      } catch {
        slides = [];
      }
      const cur = slides[slideIdx % Math.max(1, slides.length)];
      return (
        <div className="admin-panel" style={{ padding: "22px", display: "grid", gap: "10px" }}>
          <strong>{cur?.title ?? "Slide"}</strong>
          <p style={{ margin: 0 }}>{cur?.text ?? ""}</p>
          {slides.length > 1 && (
            <div style={{ display: "flex", gap: "8px" }}>
              <button
                type="button"
                className="button button-outline"
                onClick={(e) => {
                  e.stopPropagation();
                  setSlideIdx((slideIdx + 1) % slides.length);
                }}
              >
                Next Slide <ArrowRight size={14} />
              </button>
            </div>
          )}
        </div>
      );
    }
    case "counter":
      return (
        <div className="stat-card" style={{ textAlign: "center" }}>
          <strong>{String(p["value"] ?? "99.9%")}</strong>
          <span>{String(p["label"] ?? "Uptime")}</span>
        </div>
      );
    case "progress": {
      const pct = Math.max(0, Math.min(100, Number(p["percent"] ?? 75)));
      return (
        <div style={{ display: "grid", gap: "6px" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: "12px",
              fontWeight: 600,
            }}
          >
            <span>{String(p["label"] ?? "Progress")}</span>
            <span>{pct}%</span>
          </div>
          <div
            style={{
              height: "10px",
              borderRadius: "999px",
              background: "var(--secondary)",
              overflow: "hidden",
            }}
          >
            <div
              style={{ width: `${pct}%`, height: "100%", background: "var(--gradient-button)" }}
            />
          </div>
        </div>
      );
    }
    case "pricing":
      return (
        <div className="admin-panel" style={{ padding: "22px", display: "grid", gap: "10px" }}>
          <h3>{String(p["title"] ?? "Engagement Tier")}</h3>
          <p style={{ color: "var(--muted-foreground)", margin: 0 }}>
            {String(p["subtitle"] ?? "")}
          </p>
          <div className="about-checks">
            {String(p["features"] ?? "")
              .split("\n")
              .filter(Boolean)
              .map((f, i) => (
                <span key={i}>
                  <Check size={15} /> {f}
                </span>
              ))}
          </div>
        </div>
      );
    case "stats": {
      const statIcons = [CalendarDays, Layers3, ShieldCheck, UsersRound];
      let statsList: { value: string; label: string }[] = [];
      try {
        statsList = JSON.parse(String(p["statsJson"] ?? "[]"));
      } catch {
        statsList = [];
      }
      return (
        <section className="stats-section">
          <div className="container stats-grid">
            {statsList.map((s, idx) => {
              const Icon = statIcons[idx % statIcons.length]!;
              const num = parseFloat(s.value);
              const suffix = s.value.replace(/[0-9.]/g, "");
              return (
                <div className="stat-item" key={s.label}>
                  <Icon size={28} strokeWidth={1.6} />
                  <div>
                    <strong>
                      {!Number.isNaN(num) ? <Counter value={num} suffix={suffix} /> : s.value}
                    </strong>
                    <span>{s.label}</span>
                  </div>
                </div>
              );
            })}
            <div className="stat-item">
              <Globe2 size={29} strokeWidth={1.6} />
              <div>
                <strong>Global</strong>
                <span>Client Support</span>
              </div>
            </div>
          </div>
        </section>
      );
    }
    case "timeline":
      return <Process />;
    case "unity-page-intro": {
      const ctaLabel = String(p["ctaLabel"] ?? "");
      const ctaHref = sanitizeBuilderUrl(String(p["ctaHref"] ?? "/contact"));
      return (
        <PageIntro
          label={String(p["eyebrow"] ?? "")}
          title={String(p["title"] ?? "Page Title")}
          description={String(p["description"] ?? "")}
        >
          {ctaLabel ? (
            <Link to={ctaHref} className="button">
              {ctaLabel} <ArrowUpRight size={16} />
            </Link>
          ) : null}
        </PageIntro>
      );
    }
    case "unity-hero": {
      const homePage = collections.pages.find(
        (pg) => (pg.subtitle === "/" || pg.id === "0") && pg.status === "Published",
      );
      const rawImg = String(p["imageSrc"] ?? "") || homePage?.image || "/assets/hero-premium.png";
      const heroSrc =
        rawImg === "servers" ? images.servers : rawImg === "office" ? images.office : rawImg;
      return (
        <HeroMotion>
          <section className="home-hero">
            <div className="hero-grid container">
              <div className="hero-copy">
                <span className="hero-badge" {...editableProps("badge")}>
                  <Sparkles size={12} />
                  {String(p["badge"] ?? siteSettings.tagline)}
                </span>
                <h1>
                  <span {...editableProps("title")}>
                    {String(p["title"] ?? "Reliable databases.")}
                  </span>
                  <br />
                  <span {...editableProps("highlight")}>
                    {String(p["highlight"] ?? "A stronger business.")}
                  </span>
                </h1>
                <p {...editableProps("description")}>
                  {String(p["description"] ?? homePage?.content ?? "")}
                </p>
                <div className="hero-buttons">
                  <Link
                    to={sanitizeBuilderUrl(String(p["primaryHref"] ?? "/contact"))}
                    className="button"
                  >
                    {String(p["primaryLabel"] ?? "Get a Consultation")} <ArrowUpRight size={17} />
                  </Link>
                  <Link
                    to={sanitizeBuilderUrl(String(p["secondaryHref"] ?? "/services"))}
                    className="button button-outline"
                  >
                    {String(p["secondaryLabel"] ?? "Explore Our Services")} <ArrowRight size={16} />
                  </Link>
                </div>
                <div className="hero-assurance">
                  <span>
                    <Check size={14} /> Built around your business
                  </span>
                  <span>
                    <Check size={14} /> Expert-led. Outcome-focused.
                  </span>
                </div>
              </div>
              <aside className="hero-visual" aria-label="Database and cloud expertise">
                <img
                  {...getResponsiveImageProps(heroSrc, {
                    priority: true,
                    sizes: "(max-width: 900px) 100vw, 55vw",
                  })}
                  alt={String(p["imageAlt"] ?? "Database clusters")}
                  width={1536}
                  height={1024}
                  className="hero-image"
                />
                <div className="floating-features">
                  <div className="feature-card">
                    <Layers3 />
                    <div>
                      <strong>Higher Performance</strong>
                      <span>Faster, reliable databases.</span>
                    </div>
                  </div>
                  <div className="feature-card">
                    <ShieldCheck />
                    <div>
                      <strong>Stronger Security</strong>
                      <span>Protect your critical data.</span>
                    </div>
                  </div>
                  <div className="feature-card">
                    <ServiceIcon name="cloud" />
                    <div>
                      <strong>Cloud Ready</strong>
                      <span>Plan, migrate and scale.</span>
                    </div>
                  </div>
                </div>
              </aside>
            </div>
            <svg
              className="hero-wave"
              viewBox="0 0 1440 110"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path d="M0 50C250 100 420 0 670 60s460 25 770-35V110H0Z" fill="var(--wave-color)" />
              <path
                d="M0 65C280 130 460 20 720 80s490-20 720-40"
                stroke="var(--wave-line)"
                fill="none"
              />
              <path
                d="M0 78C280 145 460 30 720 91s490-20 720-40"
                stroke="var(--wave-line)"
                fill="none"
              />
            </svg>
          </section>
        </HeroMotion>
      );
    }
    case "unity-services":
      return (
        <section className="home-services container">
          <div className="section-heading">
            <div>
              <SectionLabel>{String(p["eyebrow"] ?? "OUR SERVICES")}</SectionLabel>
              <h2 {...editableProps("heading")}>
                {String(p["heading"] ?? "Comprehensive Database & Cloud Services")}
              </h2>
              <div className="heading-rule" />
            </div>
            <p {...editableProps("description")}>
              {String(
                p["description"] ??
                  "End-to-end solutions designed for performance, security and business growth.",
              )}
            </p>
          </div>
          <ServiceCards all={Boolean(p["showAll"])} />
        </section>
      );
    case "unity-solutions":
      return (
        <section className="container page-section">
          {String(p["heading"] ?? "").trim() ? (
            <div className="section-heading">
              <div>
                <SectionLabel>{String(p["eyebrow"] ?? "SOLUTIONS")}</SectionLabel>
                <h2 {...editableProps("heading")}>{String(p["heading"] ?? "")}</h2>
                <div className="heading-rule" />
              </div>
              {String(p["description"] ?? "").trim() ? (
                <p {...editableProps("description")}>{String(p["description"] ?? "")}</p>
              ) : null}
            </div>
          ) : null}
          <div className="solution-grid">
            {solutions.map((s) => {
              const asset = solutionAssets[s.slug];
              return (
                <article className="service-card" key={s.slug}>
                  {asset ? (
                    <div className="service-illustration-wrap">
                      <img
                        src={asset.src}
                        alt={asset.alt}
                        width={320}
                        height={220}
                        loading="lazy"
                        className="service-illustration"
                      />
                    </div>
                  ) : (
                    <ServiceIcon name={s.icon} size={34} />
                  )}
                  <h3>{s.title}</h3>
                  <p>{s.description}</p>
                  <Link to="/solutions/$slug" params={{ slug: s.slug }} className="text-link">
                    Explore Solution <ArrowRight size={16} />
                  </Link>
                </article>
              );
            })}
          </div>
        </section>
      );
    case "unity-process":
      return <Process />;
    case "unity-cloud":
      return (
        <section className="expertise-row container">
          <div className="expertise-copy">
            <SectionLabel>{String(p["eyebrow"] ?? "BUILT ON THE RIGHT TECHNOLOGY")}</SectionLabel>
            <h2 {...editableProps("heading")}>{String(p["heading"] ?? "Technology Expertise")}</h2>
            <p {...editableProps("description")}>
              {String(
                p["description"] ??
                  "We work with leading database and cloud platforms to deliver the right solution for your business.",
              )}
            </p>
            <TechnologyGrid />
          </div>
          <article className="support-banner">
            <DemoImage name="support" alt="Proactive 24/7 DBA monitoring and database support" />
            <div>
              <span className="eyebrow">YOUR TEAM. EXTENDED.</span>
              <h2>
                Ongoing
                <br />
                DBA Support
              </h2>
              <p>
                Reliable, proactive database management to keep your systems running at their best.
              </p>
              <Link
                to="/services/$slug"
                params={{ slug: "ongoing-dba-support" }}
                className="button"
              >
                Explore Support <ArrowUpRight size={16} />
              </Link>
            </div>
          </article>
        </section>
      );
    case "unity-security":
      return (
        <section className="container page-section">
          <div className="detail-split">
            <div>
              <SectionLabel>DATA SECURITY</SectionLabel>
              <h2 {...editableProps("title")}>
                {String(p["title"] ?? "Defense-in-Depth Data Security")}
              </h2>
              <p {...editableProps("description")}>{String(p["description"] ?? "")}</p>
            </div>
            <img
              src="/assets/service-security.jpg"
              alt="Database security architecture"
              className="detail-image"
            />
          </div>
        </section>
      );
    case "unity-tech":
      return (
        <section className="container page-section">
          <SectionLabel>PLATFORMS</SectionLabel>
          <h2>Technology Expertise</h2>
          <TechnologyGrid />
        </section>
      );
    case "unity-cases":
      return (
        <section className="real-world-cases container">
          <div className="section-heading">
            <div>
              <SectionLabel>{String(p["eyebrow"] ?? "REAL-WORLD CASES")}</SectionLabel>
              <h2 {...editableProps("heading")}>
                {String(p["heading"] ?? "Proven Outcomes Across Critical Data Environments")}
              </h2>
              <div className="heading-rule" />
            </div>
            <Link to="/case-studies" className="button button-outline">
              View All Case Studies <ArrowRight size={15} />
            </Link>
          </div>
          <div className="cases-psr-grid">
            {collections["case-studies"]
              .filter((r) => r.status === "Published")
              .slice(0, 3)
              .map((cs, i) => {
                const breakdown = caseStudyDetails[cs.id];
                return (
                  <Reveal key={cs.id} delay={i * 0.08}>
                    <article className="case-psr-card">
                      <div className="case-psr-media">
                        <DemoImage name={cs.image} alt={cs.title} />
                        <span className="case-tag">{cs.category}</span>
                      </div>
                      <div className="case-psr-body">
                        <h3>{cs.title}</h3>
                        <p>{breakdown ? breakdown.result : stripHtml(cs.content).slice(0, 140)}</p>
                        <Link
                          to="/case-studies/$slug"
                          params={{ slug: cs.id }}
                          className="text-link"
                        >
                          Read Case Study <ArrowRight size={15} />
                        </Link>
                      </div>
                    </article>
                  </Reveal>
                );
              })}
          </div>
        </section>
      );
    case "unity-testimonials": {
      const quotes = collections.testimonials.filter((r) => r.status === "Published");
      const activeIdx = testimonialIdx % Math.max(1, quotes.length);
      const q = quotes[activeIdx];
      return (
        <section className="container page-section">
          <div className="testimonials-section">
            <div className="section-head">
              <SectionLabel>CLIENT TESTIMONIALS</SectionLabel>
              <h2>{String(p["heading"] ?? "Trusted by teams who rely on their data")}</h2>
            </div>
            {q ? (
              <article className="testimonial-card">
                <Quote className="quote-icon" size={43} fill="currentColor" />
                <div className="testimonial-body" key={q.id}>
                  <p>“{stripHtml(q.content)}”</p>
                  <div className="testimonial-person">
                    <img
                      src={`https://i.pravatar.cc/80?img=${q.id === "emily" ? 47 : q.id === "robert" ? 12 : 11}`}
                      width={42}
                      height={42}
                      loading="lazy"
                      alt={`${q.title} avatar`}
                    />
                    <div>
                      <strong>{q.title}</strong>
                      <span>{q.subtitle}</span>
                    </div>
                  </div>
                </div>
                {quotes.length > 1 && (
                  <div className="testimonial-controls">
                    <div className="dots">
                      {quotes.map((item, i) => (
                        <button
                          key={item.id}
                          type="button"
                          aria-label={`Show testimonial ${i + 1}`}
                          aria-pressed={activeIdx === i}
                          className={activeIdx === i ? "selected" : ""}
                          onClick={() => setTestimonialIdx(i)}
                        />
                      ))}
                    </div>
                    <div className="arrows">
                      <button
                        type="button"
                        aria-label="Previous testimonial"
                        onClick={() =>
                          setTestimonialIdx((activeIdx + quotes.length - 1) % quotes.length)
                        }
                      >
                        <ChevronLeft size={18} />
                      </button>
                      <button
                        type="button"
                        aria-label="Next testimonial"
                        onClick={() => setTestimonialIdx((activeIdx + 1) % quotes.length)}
                      >
                        <ChevronRight size={18} />
                      </button>
                    </div>
                  </div>
                )}
              </article>
            ) : (
              <p>No testimonials published yet.</p>
            )}
          </div>
        </section>
      );
    }
    case "unity-faq": {
      const faqs = collections.knowledge.filter((k) => k.status === "Published");
      return (
        <section className="container page-section">
          <SectionLabel>KNOWLEDGE BASE</SectionLabel>
          <h2 style={{ marginBottom: "18px" }}>
            {String(p["heading"] ?? "Frequently Asked Questions")}
          </h2>
          <div style={{ display: "grid", gap: "10px" }}>
            {faqs.map((f) => (
              <details key={f.id} className="admin-panel" style={{ padding: "14px 18px" }}>
                <summary style={{ fontWeight: 650, cursor: "pointer" }}>{f.title}</summary>
                <p style={{ marginTop: "8px", marginBottom: 0 }}>{stripHtml(f.content)}</p>
              </details>
            ))}
          </div>
        </section>
      );
    }
    case "unity-cta":
      return <ConsultationBanner />;
    case "unity-contact":
      return <ContactPage />;
    case "unity-blog": {
      const posts = collections["blog-posts"].filter((r) => r.status === "Published").slice(0, 3);
      return (
        <section className="container page-section">
          <SectionLabel>INSIGHTS</SectionLabel>
          <h2 style={{ marginBottom: "20px" }}>
            {String(p["heading"] ?? "Latest Insights & Resources")}
          </h2>
          <div className="cases-psr-grid">
            {posts.map((post) => (
              <article className="case-psr-card" key={post.id}>
                <div className="case-psr-media">
                  <DemoImage name={post.image || "servers"} alt={post.title} />
                  <span className="case-tag">{post.category}</span>
                </div>
                <div className="case-psr-body">
                  <h3>{post.title}</h3>
                  <p>{stripHtml(post.content).slice(0, 130)}…</p>
                  <Link to="/insights/$slug" params={{ slug: post.id }} className="text-link">
                    Read Article <ArrowRight size={15} />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </section>
      );
    }
    case "unity-listing":
      return (
        <ListingPage
          kind={p["kind"] === "blog" ? "blog" : "cases"}
          query={listingQuery}
          category={listingCategory}
          update={(q, cat) => {
            setListingQuery(q);
            setListingCategory(cat);
          }}
        />
      );
    case "unity-legal":
      return <LegalPage terms={Boolean(p["terms"])} />;
    case "reusable-ref": {
      const blockId = String(p["blockId"] ?? "");
      const linked = reusableMap?.[blockId];
      if (!linked) {
        return (
          <div className="admin-panel" style={{ padding: "16px", textAlign: "center" }}>
            Reusable Block ({String(p["blockName"] ?? (blockId || "Unlinked"))})
          </div>
        );
      }
      return <RenderNodeContent node={linked} reusableMap={reusableMap} />;
    }
    default:
      return null;
  }
}

function ContainerChildren({
  parentId,
  items,
  editor,
  reusableMap,
  className,
}: {
  parentId: string;
  items: BuilderNode[];
  editor?: EditorBridge | undefined;
  reusableMap?: ReusableBlockMap | undefined;
  className?: string;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `container:${parentId}`,
    data: { parentId },
    disabled: !editor,
  });

  if (!editor) {
    return (
      <>
        {items.map((child) => (
          <PublicNodeRenderer key={child.id} node={child} reusableMap={reusableMap} />
        ))}
      </>
    );
  }

  return (
    <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
      <div
        ref={setNodeRef}
        className={`builder-dropzone ${className ?? ""} ${isOver ? "over" : ""} ${items.length === 0 ? "empty" : ""}`}
      >
        {items.length === 0 ? (
          <div className="builder-empty-drop">Drop elements here</div>
        ) : (
          items.map((child) => (
            <EditableNodeWrapper
              key={child.id}
              node={child}
              editor={editor}
              reusableMap={reusableMap}
            />
          ))
        )}
      </div>
    </SortableContext>
  );
}

const RESIZE_HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;

const EditableNodeWrapper = memo(function EditableNodeWrapper({
  node,
  editor,
  reusableMap,
}: {
  node: BuilderNode;
  editor: EditorBridge;
  reusableMap?: ReusableBlockMap | undefined;
}) {
  const merged = mergeResponsiveStyle(node, editor.viewport);
  const isFree = merged.position === "absolute";
  const isLocked = Boolean(node.locked);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: node.id,
    data: { nodeId: node.id, nodeType: node.type },
    disabled: isLocked || isFree,
  });

  const selected = editor.selectedIds.includes(node.id) || editor.selectedId === node.id;
  const [liveBox, setLiveBox] = useState<{
    width?: number;
    height?: number;
    dx?: number;
    dy?: number;
  } | null>(null);

  const combinedTransform = [
    merged.transform,
    CSS.Translate.toString(transform),
    liveBox?.dx || liveBox?.dy
      ? `translate(${liveBox.dx ?? 0}px, ${liveBox.dy ?? 0}px)`
      : undefined,
  ]
    .filter(Boolean)
    .join(" ");

  const style: CSSProperties = {
    ...merged,
    ...(liveBox?.width !== undefined ? { width: `${liveBox.width}px` } : {}),
    ...(liveBox?.height !== undefined ? { height: `${liveBox.height}px` } : {}),
    ...(combinedTransform ? { transform: combinedTransform } : {}),
    transition: liveBox ? undefined : transition,
    opacity: isDragging ? 0.45 : undefined,
    cursor: isFree && !isLocked ? "move" : undefined,
  };
  const label = node.label || ELEMENT_REGISTRY[node.type]?.label || node.type;

  const startResize = (dir: (typeof RESIZE_HANDLES)[number], e: React.PointerEvent) => {
    if (isLocked) return;
    e.stopPropagation();
    e.preventDefault();
    const wrapper = e.currentTarget.closest("[data-node-id]") as HTMLElement | null;
    if (!wrapper) return;
    const rect = wrapper.getBoundingClientRect();
    const scale = editor.scale || 1;
    const startW = Math.round(rect.width / scale);
    const startH = Math.round(rect.height / scale);
    const startX = e.clientX;
    const startY = e.clientY;
    const ratio = startH > 0 ? startW / startH : 1;
    const preserveRatio = node.type === "image" || e.shiftKey;

    let finalW = startW;
    let finalH = startH;

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / scale;
      const dy = (ev.clientY - startY) / scale;
      let w = startW;
      let h = startH;
      if (dir.includes("e")) w = Math.max(48, Math.round(startW + dx));
      if (dir.includes("w")) w = Math.max(48, Math.round(startW - dx));
      if (dir.includes("s")) h = Math.max(28, Math.round(startH + dy));
      if (dir.includes("n")) h = Math.max(28, Math.round(startH - dy));
      if (preserveRatio || ev.shiftKey) {
        if (dir.includes("e") || dir.includes("w")) h = Math.max(28, Math.round(w / ratio));
        else w = Math.max(48, Math.round(h * ratio));
      }
      finalW = w;
      finalH = h;
      setLiveBox({ width: w, height: h });
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setLiveBox(null);
      editor.onResizeCommit(node.id, {
        width: `${finalW}px`,
        height: `${finalH}px`,
      });
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const startFreeDrag = (e: React.PointerEvent) => {
    if (!isFree || isLocked) return;
    if (
      (e.target as HTMLElement).closest(
        ".builder-resize-handle, .builder-node-chrome, [contenteditable='true']",
      )
    ) {
      return;
    }
    e.stopPropagation();
    const scale = editor.scale || 1;
    const startX = e.clientX;
    const startY = e.clientY;
    let snappedDx = 0;
    let snappedDy = 0;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      const rawDx = (ev.clientX - startX) / scale;
      const rawDy = (ev.clientY - startY) / scale;
      if (!moved && Math.hypot(rawDx, rawDy) < 3) return;
      moved = true;
      const res = editor.onFreeDragPreview(node.id, rawDx, rawDy, ev.altKey);
      snappedDx = res.dx;
      snappedDy = res.dy;
      setLiveBox({ dx: snappedDx, dy: snappedDy });
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setLiveBox(null);
      if (moved) {
        editor.onFreeDragCommit(node.id, snappedDx, snappedDy, ev.altKey);
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <div
      ref={setNodeRef}
      data-node-id={node.id}
      style={style}
      className={`builder-node ${selected ? "selected" : ""} ${isLocked ? "locked" : ""} ${isFree ? "is-free" : ""} ${ELEMENT_REGISTRY[node.type].isContainer ? "is-container" : ""}`}
      onPointerDown={startFreeDrag}
      onClick={(e) => {
        e.stopPropagation();
        editor.onSelect(node.id, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey });
      }}
    >
      <div className="builder-node-chrome">
        <div
          className="builder-chrome-btn builder-drag-handle"
          aria-label={`Drag ${label}`}
          style={{ touchAction: "none", cursor: isLocked ? "not-allowed" : "grab" }}
          {...(isLocked || isFree ? {} : attributes)}
          {...(isLocked || isFree ? {} : listeners)}
        >
          <GripVertical size={12} />
          <span>{label}</span>
        </div>
        <div className="builder-chrome-actions">
          <button
            type="button"
            className="builder-chrome-btn"
            aria-label={isLocked ? `Unlock ${label}` : `Lock ${label}`}
            title={isLocked ? "Unlock element" : "Lock element"}
            onClick={(e) => {
              e.stopPropagation();
              editor.onLockToggle(node.id);
            }}
          >
            {isLocked ? <Lock size={12} /> : <Unlock size={12} />}
          </button>
          <button
            type="button"
            className="builder-chrome-btn"
            aria-label="Move up"
            disabled={isLocked}
            onClick={(e) => {
              e.stopPropagation();
              editor.onMoveStep(node.id, -1);
            }}
          >
            <ArrowUp size={12} />
          </button>
          <button
            type="button"
            className="builder-chrome-btn"
            aria-label="Move down"
            disabled={isLocked}
            onClick={(e) => {
              e.stopPropagation();
              editor.onMoveStep(node.id, 1);
            }}
          >
            <ArrowDown size={12} />
          </button>
          <button
            type="button"
            className="builder-chrome-btn"
            aria-label={`Duplicate ${label}`}
            onClick={(e) => {
              e.stopPropagation();
              editor.onDuplicate(node.id);
            }}
          >
            <Copy size={12} />
          </button>
          <button
            type="button"
            className="builder-chrome-btn danger"
            aria-label={`Delete ${label}`}
            disabled={isLocked}
            onClick={(e) => {
              e.stopPropagation();
              editor.onDelete(node.id);
            }}
          >
            <Trash2 size={12} />
          </button>
        </div>
      </div>

      {selected && !isLocked && (
        <>
          {RESIZE_HANDLES.map((dir) => (
            <div
              key={dir}
              className={`builder-resize-handle handle-${dir}`}
              onPointerDown={(e) => startResize(dir, e)}
              title="Drag to resize (Shift preserves ratio)"
            />
          ))}
          {liveBox?.width !== undefined && (
            <div className="builder-size-badge">
              {liveBox.width} × {liveBox.height}px
            </div>
          )}
        </>
      )}

      <RenderNodeContent node={node} editor={editor} reusableMap={reusableMap} />
    </div>
  );
});

const PublicNodeRenderer = memo(function PublicNodeRenderer({
  node,
  reusableMap,
}: {
  node: BuilderNode;
  reusableMap?: ReusableBlockMap | undefined;
}) {
  const anim = node.animation;
  const hoverCls =
    anim?.hover === "lift"
      ? "builder-hover-lift"
      : anim?.hover === "scale"
        ? "builder-hover-scale"
        : "";
  const layoutClass =
    node.type === "section" ||
    node.type === "container" ||
    node.type === "grid" ||
    node.type === "columns" ||
    node.type === "flex"
      ? `builder-${node.type}`
      : "";
  const combinedCls = [layoutClass, hoverCls].filter(Boolean).join(" ");
  const content = (
    <div data-pub-node={node.id} className={combinedCls || undefined}>
      <RenderNodeContent node={node} reusableMap={reusableMap} />
    </div>
  );

  if (anim?.scroll === "reveal" || (anim?.preset && anim.preset !== "none")) {
    return <Reveal delay={anim.delay ?? 0}>{content}</Reveal>;
  }
  return content;
});

export function PageTreeRenderer({
  doc,
  editor,
  reusableMap,
}: {
  doc: BuilderDocument;
  editor?: EditorBridge | undefined;
  reusableMap?: ReusableBlockMap | undefined;
}) {
  if (!editor) {
    const responsiveCss = buildResponsiveTreeCss(doc.children);
    return (
      <div className="builder-public-root">
        {responsiveCss ? <style dangerouslySetInnerHTML={{ __html: responsiveCss }} /> : null}
        {doc.children.map((node) => (
          <PublicNodeRenderer key={node.id} node={node} reusableMap={reusableMap} />
        ))}
      </div>
    );
  }

  return (
    <ContainerChildren
      parentId="root"
      items={doc.children}
      editor={editor}
      reusableMap={reusableMap}
    />
  );
}
