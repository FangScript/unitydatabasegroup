import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Code2,
  Cpu,
  Database,
  Layers,
  Palette,
  Quote,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { PublicHomepageSnapshotDto } from "@/lib/homepage-admin";
import {
  DEFAULT_HERO_CAROUSEL,
  DEFAULT_SUPPORT_BANNER_CAROUSEL,
  getSafeInternalOrHttpsHref,
  sortHomepageSections,
  type HeroCarouselSlide,
  type HomepageSectionConfig,
  type SupportBannerCarouselConfig,
} from "@/lib/homepage-config";
import { TechnologyGrid } from "./home";
import { DemoImage, getResponsiveImageProps, images, serviceAssets } from "./media";
import { ConsultationBanner, LogoMark, SectionLabel } from "./shared";
import { useDemo } from "./demo-context";
import { stripHtml } from "@/lib/demo-data";
import { AI_SERVICES } from "@/lib/ai-services";
import { HeroMotion, SectionStagger } from "./visual-motion";

function divisionArtwork(slug: string, name: string): { src: string; srcSet: string } {
  const key = `${slug} ${name}`.toLowerCase();
  let base = "service-performance";
  if (key.includes("cloud")) base = "service-cloud";
  else if (key.includes("ai") || key.includes("automation")) base = "division-ai-automation";
  else if (key.includes("software") || key.includes("app")) base = "division-software-apps";
  else if (key.includes("growth") || key.includes("creative")) base = "division-growth-creative";
  return {
    src: `/assets/${base}.webp`,
    srcSet: `/assets/${base}-sm.webp 420w, /assets/${base}.webp 800w`,
  };
}

function aiArtwork(slug: string): { src: string; srcSet: string } {
  let base = "ai-agentic-workflows";
  if (slug.includes("knowledge") || slug.includes("rag")) base = "ai-rag-knowledge";
  else if (slug.includes("document")) base = "ai-document-processing";
  else if (slug.includes("customer")) base = "ai-customer-ops";
  else if (slug.includes("orchestration")) base = "ai-process-orchestration";
  else if (slug.includes("llm") || slug.includes("evaluation")) base = "ai-llm-evaluation";
  else if (slug.includes("observability") || slug.includes("governance")) {
    base = "ai-observability-governance";
  }
  return {
    src: `/assets/${base}.webp`,
    srcSet: `/assets/${base}-sm.webp 420w, /assets/${base}.webp 800w`,
  };
}

function DivisionIcon({ name }: { name: string }) {
  const key = name.toLowerCase();
  if (key.includes("cloud")) return <Cloud size={18} />;
  if (key.includes("spark") || key.includes("ai")) return <Sparkles size={18} />;
  if (key.includes("code") || key.includes("soft")) return <Code2 size={18} />;
  if (key.includes("palette") || key.includes("growth") || key.includes("creative")) {
    return <Palette size={18} />;
  }
  if (key.includes("database")) return <Database size={18} />;
  return <Layers size={18} />;
}

const CHALLENGES = [
  {
    title: "Slow Queries & Downtime Risk",
    detail: "Pinpoint bottlenecks, strengthen indexing, and verify reliable backup recovery.",
    to: "/services/database-performance",
    img: "/assets/service-performance.png",
  },
  {
    title: "Complex Cloud Migrations",
    detail: "Plan phased cutovers with clear rollback procedures and predictable cost structure.",
    to: "/services/cloud-readiness",
    img: "/assets/service-cloud.png",
  },
  {
    title: "Repetitive Manual Operations",
    detail: "Automate document triage, intake, and cross-system workflows with human oversight.",
    to: "/services/ai-business-automation",
    img: "/assets/enterprise-architecture.png",
  },
  {
    title: "Disconnected Internal Systems",
    detail: "Build custom web portals, APIs, and dashboards tailored to your real processes.",
    to: "/services",
    img: "/assets/enterprise-servers.png",
  },
];

const PROCESS_STEPS = [
  {
    step: "01",
    title: "Discovery",
    detail: "Understand systems, bottlenecks, and business goals.",
    img: "/assets/process-discover.png",
  },
  {
    step: "02",
    title: "Architecture Plan",
    detail: "Deliver a scoped roadmap with clear milestones.",
    img: "/assets/process-plan.png",
  },
  {
    step: "03",
    title: "Implementation",
    detail: "Build, test, and validate with transparent reviews.",
    img: "/assets/process-deliver.png",
  },
  {
    step: "04",
    title: "Support & Scale",
    detail: "Keep systems fast, secure, and maintainable.",
    img: "/assets/process-support.png",
  },
];

const SECTION_BG: Record<HomepageSectionConfig["background"], string> = {
  ivory: "#fcfaf6",
  beige: "#f6f0e6",
  lavender: "linear-gradient(180deg, #f5efff 0%, #faf6ff 100%)",
  plum: "linear-gradient(135deg, #3b0764 0%, #5b21b6 100%)",
};

function HeroTabIcon({ kind }: { kind: HeroCarouselSlide["icon"] }) {
  if (kind === "cloud") return <Cloud size={21} strokeWidth={1.6} />;
  if (kind === "ai") return <Cpu size={21} strokeWidth={1.6} />;
  if (kind === "software") return <Code2 size={21} strokeWidth={1.6} />;
  if (kind === "growth") return <TrendingUp size={21} strokeWidth={1.6} />;
  return <Layers size={21} strokeWidth={1.6} />;
}

function SupportBannerCarousel({
  config = DEFAULT_SUPPORT_BANNER_CAROUSEL,
}: {
  config?: SupportBannerCarouselConfig | undefined;
}) {
  const { collections } = useDemo();
  const [idx, setIdx] = useState(0);
  const [paused, setPaused] = useState(false);

  const aiByCmsId = new Map(AI_SERVICES.map((svc) => [svc.cmsId, svc]));
  const published = (collections.services ?? []).filter((r) => r.status === "Published");

  const defaultSupportSlide = {
    id: "ongoing-dba-support",
    eyebrow: "YOUR TEAM. EXTENDED.",
    title: "Ongoing DBA Support",
    description:
      "Reliable, proactive database management to keep your systems running at their best.",
    href: "/services/ongoing-dba-support",
    cta: "Explore Support",
    image: "support",
    alt: "Proactive 24/7 DBA monitoring and database support",
  };

  const slides =
    config.enabled && published.length > 0
      ? published.map((svc) => {
          const ai = aiByCmsId.get(svc.id);
          const isSupport = svc.id === "ongoing-dba-support";
          const img = isSupport
            ? "support"
            : (serviceAssets[svc.id]?.src ?? (ai ? aiArtwork(ai.slug).src : "support"));
          return {
            id: svc.id,
            eyebrow: isSupport
              ? "YOUR TEAM. EXTENDED."
              : (svc.category || "OUR SERVICES").toUpperCase(),
            title: svc.title,
            description: stripHtml(svc.content || svc.subtitle || ""),
            href: ai ? `/services/ai-business-automation/${ai.slug}` : `/services/${svc.id}`,
            cta: isSupport ? "Explore Support" : "Explore Service",
            image: img,
            alt: serviceAssets[svc.id]?.alt ?? svc.title,
          };
        })
      : [defaultSupportSlide];

  const safeIdx = idx % slides.length;
  const active = slides[safeIdx]!;

  useEffect(() => {
    if (!config.enabled || !config.autoplay || paused || slides.length <= 1) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const interval = Math.max(2500, config.intervalMs || 4500);
    const timer = window.setInterval(() => {
      setIdx((prev) => (prev + 1) % slides.length);
    }, interval);
    return () => window.clearInterval(timer);
  }, [config.enabled, config.autoplay, config.intervalMs, paused, slides.length]);

  return (
    <article
      className="support-banner support-banner-carousel"
      aria-roledescription="carousel"
      aria-label="Featured services showcase"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <DemoImage
        key={`img-${active.id}`}
        name={active.image}
        alt={active.alt}
        className="support-banner-slide-media"
      />
      <div key={`copy-${active.id}`} className="support-banner-slide-copy">
        <span className="eyebrow">{active.eyebrow}</span>
        <h2>{active.title}</h2>
        <p>{active.description}</p>
        <Link to={getSafeInternalOrHttpsHref(active.href, "/services")} className="button">
          {active.cta} <ArrowUpRight size={16} />
        </Link>
      </div>
      {slides.length > 1 && (
        <div className="support-banner-dots" role="tablist" aria-label="Select featured service">
          {slides.map((s, i) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={i === safeIdx}
              aria-label={`Show ${s.title}`}
              className={`support-banner-dot${i === safeIdx ? " active" : ""}`}
              onClick={() => setIdx(i)}
            />
          ))}
        </div>
      )}
    </article>
  );
}

export function EnterpriseHome({ snapshot }: { snapshot: PublicHomepageSnapshotDto }) {
  const ordered = sortHomepageSections(snapshot.config.sections).filter((s) => s.visible);
  const carouselCfg = snapshot.config.heroCarousel ?? DEFAULT_HERO_CAROUSEL;
  const visibleSlides = [...carouselCfg.slides]
    .filter((s) => s.visible)
    .sort((a, b) => a.displayOrder - b.displayOrder);
  const slides = visibleSlides.length > 0 ? visibleSlides : DEFAULT_HERO_CAROUSEL.slides;
  const initialIdx = Math.min(Math.max(0, carouselCfg.initialSlideIndex), slides.length - 1);

  const { collections } = useDemo();
  const [activeAiIdx, setActiveAiIdx] = useState(0);
  const [heroSlide, setHeroSlide] = useState(initialIdx);
  const [heroPaused, setHeroPaused] = useState(false);
  const [userInteracted, setUserInteracted] = useState(false);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [testimonialIdx, setTestimonialIdx] = useState(0);
  const aiList = snapshot.aiServices;
  const activeAi = aiList[Math.min(activeAiIdx, Math.max(0, aiList.length - 1))];
  const quotes = (collections.testimonials ?? []).filter((t) => t.status === "Published");
  const activeQuote = quotes[Math.min(testimonialIdx, Math.max(0, quotes.length - 1))];

  useEffect(() => {
    if (!carouselCfg.enabled || !carouselCfg.autoplay || heroPaused || userInteracted) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const interval = Math.max(2500, carouselCfg.intervalMs || 4500);
    const timer = window.setInterval(() => {
      setHeroSlide((i) => (i + 1) % slides.length);
    }, interval);
    return () => window.clearInterval(timer);
  }, [
    carouselCfg.enabled,
    carouselCfg.autoplay,
    carouselCfg.intervalMs,
    heroPaused,
    userInteracted,
    slides.length,
  ]);

  function selectSlide(idx: number) {
    setUserInteracted(true);
    setHeroSlide((idx + slides.length) % slides.length);
  }

  return (
    <div className="enterprise-home">
      {ordered.map((sec) => {
        const bg = SECTION_BG[sec.background] ?? "#fcfaf6";

        if (sec.type === "footer-ref") return null;

        if (sec.type === "hero") {
          const safeIdx = Math.min(heroSlide, slides.length - 1);
          const activeSlide = slides[safeIdx]!;
          return (
            <HeroMotion key={sec.id}>
              <section
                className="unity-hero-v3"
                aria-roledescription="carousel"
                aria-label="Unity enterprise technology showcase"
                onMouseEnter={() => setHeroPaused(true)}
                onMouseLeave={() => setHeroPaused(false)}
                onFocus={() => setHeroPaused(true)}
                onBlur={() => setHeroPaused(false)}
                onTouchStart={(e) => setTouchStartX(e.touches[0]?.clientX ?? null)}
                onTouchEnd={(e) => {
                  if (touchStartX === null) return;
                  const delta = (e.changedTouches[0]?.clientX ?? touchStartX) - touchStartX;
                  if (Math.abs(delta) > 45) {
                    selectSlide(delta < 0 ? safeIdx + 1 : safeIdx - 1);
                  }
                  setTouchStartX(null);
                }}
              >
                <div className="unity-hero-v3-inner">
                  <div className="unity-hero-v3-copy">
                    {sec.eyebrow && (
                      <span className="unity-hero-v3-badge">
                        <Sparkles size={14} strokeWidth={1.9} />
                        {sec.eyebrow}
                      </span>
                    )}
                    <h1>{sec.heading}</h1>
                    <p>{sec.description}</p>
                    <div className="unity-hero-v3-actions">
                      {sec.primaryCtaLabel && (
                        <Link
                          to={getSafeInternalOrHttpsHref(sec.primaryCtaHref, "/contact")}
                          className="button"
                        >
                          {sec.primaryCtaLabel} <ArrowUpRight size={16} />
                        </Link>
                      )}
                      {sec.secondaryCtaLabel && (
                        <Link
                          to={getSafeInternalOrHttpsHref(sec.secondaryCtaHref, "/services")}
                          className="button button-outline"
                        >
                          {sec.secondaryCtaLabel} <ArrowRight size={16} />
                        </Link>
                      )}
                    </div>
                  </div>

                  <div className="unity-hero-v3-visual">
                    <div className="unity-hero-v3-stage">
                      {slides.map((slide, idx) => {
                        const isActive = idx === safeIdx;
                        const srcSet = slide.mobileMediaUrl
                          ? `${slide.mobileMediaUrl} 480w, ${slide.mediaUrl} 800w`
                          : undefined;
                        return (
                          <div
                            key={slide.id}
                            className={`unity-hero-v3-slide${isActive ? " active" : ""}`}
                            aria-hidden={!isActive}
                          >
                            <img
                              src={slide.mediaUrl}
                              srcSet={srcSet}
                              sizes="(max-width: 900px) 92vw, 680px"
                              alt={slide.altText}
                              width={800}
                              height={640}
                              fetchPriority={idx === initialIdx ? "high" : "auto"}
                              loading={idx === initialIdx ? "eager" : "lazy"}
                              decoding="async"
                            />
                          </div>
                        );
                      })}
                    </div>
                    <Link
                      to={getSafeInternalOrHttpsHref(activeSlide.href, "/services")}
                      className="unity-hero-v3-caption"
                    >
                      <span>{activeSlide.label}</span>
                      <ArrowUpRight size={20} />
                    </Link>
                  </div>
                </div>

                {/* Subtle flowing lavender wave divider */}
                <svg
                  className="unity-hero-v3-waves"
                  viewBox="0 0 1440 120"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path
                    d="M0,78 C240,118 480,12 760,62 C1040,112 1240,26 1440,56"
                    fill="none"
                    stroke="rgba(167, 139, 250, 0.28)"
                    strokeWidth="2"
                  />
                  <path
                    d="M0,94 C300,32 580,110 880,58 C1140,12 1300,82 1440,42"
                    fill="none"
                    stroke="rgba(196, 181, 253, 0.35)"
                    strokeWidth="1.5"
                  />
                  <path
                    d="M0,108 C360,54 680,118 1020,70 C1230,42 1340,86 1440,68 L1440,120 L0,120 Z"
                    fill="rgba(255, 255, 255, 0.62)"
                  />
                </svg>

                {/* Bottom 5-division horizontal editorial navigation strip */}
                <div className="unity-hero-v3-tabs-wrap">
                  <div
                    className="unity-hero-v3-tabs"
                    role="tablist"
                    aria-label="Unity five business divisions"
                  >
                    {slides.map((slide, idx) => {
                      const active = idx === safeIdx;
                      return (
                        <button
                          key={slide.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          className={`unity-hero-v3-tab${active ? " active" : ""}`}
                          onClick={() => selectSlide(idx)}
                          onKeyDown={(e) => {
                            if (e.key === "ArrowRight") {
                              e.preventDefault();
                              selectSlide(idx + 1);
                            } else if (e.key === "ArrowLeft") {
                              e.preventDefault();
                              selectSlide(idx - 1);
                            }
                          }}
                        >
                          <HeroTabIcon kind={slide.icon} />
                          <span>{slide.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </section>
            </HeroMotion>
          );
        }

        if (sec.type === "service-divisions") {
          if (snapshot.categories.length === 0) return null;
          const divisions = snapshot.categories.slice(0, sec.displayLimit || 5);
          return (
            <section key={sec.id} className="enterprise-section" style={{ background: bg }}>
              <div className="container">
                <div className="enterprise-section-head">
                  <div>
                    {sec.eyebrow && <SectionLabel>{sec.eyebrow}</SectionLabel>}
                    <h2>{sec.heading}</h2>
                  </div>
                  <p>{sec.description}</p>
                </div>

                {/* Balanced 3 + 2 bento grid — ZERO orphan card! */}
                <SectionStagger selector=".division-card" className="division-bento-grid">
                  {divisions.map((cat, idx) => {
                    const isWide = divisions.length === 5 && idx >= 3;
                    const art = divisionArtwork(cat.slug, cat.name);
                    return (
                      <article
                        key={cat.id}
                        className={`division-card${isWide ? " division-card-wide" : ""}`}
                      >
                        <div className="division-card-media">
                          <img
                            src={cat.illustration?.trim() || art.src}
                            srcSet={cat.illustration?.trim() ? undefined : art.srcSet}
                            sizes={
                              isWide
                                ? "(max-width: 900px) 100vw, 420px"
                                : "(max-width: 900px) 100vw, 320px"
                            }
                            alt={`${cat.name} 3D illustration`}
                            loading="lazy"
                            decoding="async"
                            width={512}
                            height={512}
                          />
                        </div>
                        <div className="division-card-body">
                          <span className="division-pill">
                            <DivisionIcon name={cat.icon} />
                            <span>{cat.name}</span>
                          </span>
                          <p>{cat.description}</p>
                          <Link to="/services" className="text-link">
                            Explore {cat.name.split(" ")[0]} <ArrowUpRight size={15} />
                          </Link>
                        </div>
                      </article>
                    );
                  })}
                </SectionStagger>

                <div style={{ marginTop: "1.75rem" }}>
                  <Link to="/services" className="button button-outline">
                    {sec.primaryCtaLabel || "View All Services"} <ArrowRight size={16} />
                  </Link>
                </div>
              </div>
            </section>
          );
        }

        if (sec.type === "ai-automation") {
          if (aiList.length === 0) return null;
          return (
            <section key={sec.id} className="enterprise-section" style={{ background: bg }}>
              <div className="container">
                <div className="enterprise-section-head">
                  <div>
                    {sec.eyebrow && <SectionLabel>{sec.eyebrow}</SectionLabel>}
                    <h2>{sec.heading}</h2>
                  </div>
                  <p>{sec.description}</p>
                </div>
                <SectionStagger
                  selector=".ai-explorer-tab, .ai-explorer-panel"
                  className="ai-explorer-grid"
                >
                  <div
                    role="tablist"
                    aria-label="Seven AI Engineering Services"
                    className="ai-explorer-tabs"
                  >
                    {aiList.slice(0, sec.displayLimit || 7).map((svc, idx) => {
                      const selected = idx === activeAiIdx;
                      return (
                        <button
                          key={svc.id}
                          role="tab"
                          type="button"
                          aria-selected={selected}
                          className={`ai-explorer-tab${selected ? " active" : ""}`}
                          onClick={() => setActiveAiIdx(idx)}
                          onKeyDown={(e) => {
                            if (e.key === "ArrowDown") {
                              e.preventDefault();
                              setActiveAiIdx((idx + 1) % aiList.length);
                            } else if (e.key === "ArrowUp") {
                              e.preventDefault();
                              setActiveAiIdx((idx - 1 + aiList.length) % aiList.length);
                            }
                          }}
                        >
                          <span className="ai-tab-index">0{idx + 1}</span>
                          <span className="ai-tab-title">{svc.title}</span>
                          <ArrowRight size={15} />
                        </button>
                      );
                    })}
                  </div>
                  {activeAi && (
                    <div role="tabpanel" className="ai-explorer-panel">
                      <div className="ai-panel-top">
                        <div>
                          <p className="ai-panel-tagline">{activeAi.subtitle}</p>
                          <h3>{activeAi.title}</h3>
                          <p className="ai-panel-overview">{activeAi.overview}</p>
                        </div>
                        <div className="ai-panel-art">
                          {(() => {
                            const art = aiArtwork(activeAi.slug);
                            return (
                              <img
                                src={art.src}
                                srcSet={art.srcSet}
                                sizes="220px"
                                alt={`${activeAi.title} 3D illustration`}
                                loading="lazy"
                                decoding="async"
                                width={320}
                                height={320}
                              />
                            );
                          })()}
                        </div>
                      </div>
                      {activeAi.capabilities.length > 0 && (
                        <ul className="ai-panel-capabilities">
                          {activeAi.capabilities.slice(0, 6).map((cap) => (
                            <li key={cap}>
                              <Check size={15} />
                              <span>{cap}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      <div className="ai-panel-actions">
                        <Link
                          to="/services/ai-business-automation/$aiSlug"
                          params={{ aiSlug: activeAi.slug }}
                          className="button"
                        >
                          Explore Service <ArrowUpRight size={15} />
                        </Link>
                        <Link
                          to="/contact"
                          search={{ service: activeAi.slug }}
                          className="button button-outline"
                        >
                          {activeAi.ctaLabel}
                        </Link>
                      </div>
                    </div>
                  )}
                </SectionStagger>
              </div>
            </section>
          );
        }

        if (sec.type === "featured-services") {
          if (snapshot.featuredServices.length === 0) return null;
          const items = snapshot.featuredServices.slice(0, sec.displayLimit || 6);
          const isSingle = items.length === 1;
          return (
            <section key={sec.id} className="enterprise-section" style={{ background: bg }}>
              <div className="container">
                <div className="enterprise-section-head">
                  <div>
                    {sec.eyebrow && <SectionLabel>{sec.eyebrow}</SectionLabel>}
                    <h2>{sec.heading}</h2>
                  </div>
                  <p>{sec.description}</p>
                </div>
                <SectionStagger
                  selector=".division-card"
                  className={`service-card-grid${isSingle ? " service-card-grid-single" : ""}`}
                >
                  {items.map((svc) => (
                    <article key={svc.id} className="division-card">
                      {svc.image && (
                        <div className="division-card-media">
                          <img
                            {...getResponsiveImageProps(svc.image, { sizes: "300px" })}
                            alt={svc.title}
                            loading="lazy"
                          />
                        </div>
                      )}
                      <div className="division-card-body">
                        <span className="case-tag">{svc.category}</span>
                        <h3>{svc.title}</h3>
                        <p>{svc.description}</p>
                        <Link
                          to="/services/$slug"
                          params={{ slug: svc.slug }}
                          className="text-link"
                        >
                          Learn More <ArrowUpRight size={14} />
                        </Link>
                      </div>
                    </article>
                  ))}
                </SectionStagger>
              </div>
            </section>
          );
        }

        if (sec.type === "business-challenges") {
          return (
            <section key={sec.id} className="enterprise-section" style={{ background: bg }}>
              <div className="container">
                <div className="enterprise-section-head">
                  <div>
                    {sec.eyebrow && <SectionLabel>{sec.eyebrow}</SectionLabel>}
                    <h2>{sec.heading}</h2>
                  </div>
                  <p>{sec.description}</p>
                </div>
                <SectionStagger selector=".challenge-tile" className="process-grid">
                  {CHALLENGES.map((c) => (
                    <Link key={c.title} to={c.to} className="challenge-tile">
                      <img
                        {...getResponsiveImageProps(c.img, { sizes: "120px" })}
                        alt={c.title}
                        loading="lazy"
                        width={96}
                        height={96}
                      />
                      <h3>{c.title}</h3>
                      <p>{c.detail}</p>
                    </Link>
                  ))}
                </SectionStagger>
              </div>
            </section>
          );
        }

        if (sec.type === "technology-expertise") {
          return (
            <section key={sec.id}>
              <SectionStagger
                selector=".technology-logo, .support-banner"
                className="expertise-row container"
              >
                <div className="expertise-copy">
                  <SectionLabel>{sec.eyebrow || "BUILT ON THE RIGHT TECHNOLOGY"}</SectionLabel>
                  <h2>{sec.heading || "Technology Expertise"}</h2>
                  <p>
                    {sec.description ||
                      "We work with leading database and cloud platforms to deliver the right solution for your business."}
                  </p>
                  <TechnologyGrid />
                </div>
                <SupportBannerCarousel config={snapshot.config.supportBannerCarousel} />
              </SectionStagger>
            </section>
          );
        }

        if (sec.type === "how-we-work") {
          return (
            <section key={sec.id} className="enterprise-section" style={{ background: bg }}>
              <div className="container">
                <div className="enterprise-section-head">
                  <div>
                    {sec.eyebrow && <SectionLabel>{sec.eyebrow}</SectionLabel>}
                    <h2>{sec.heading}</h2>
                  </div>
                  <p>{sec.description}</p>
                </div>
                <SectionStagger selector=".process-card-premium" className="process-grid">
                  {PROCESS_STEPS.map((st) => (
                    <article key={st.step} className="process-card-premium">
                      <img
                        {...getResponsiveImageProps(st.img, { sizes: "160px" })}
                        alt={st.title}
                        loading="lazy"
                        width={120}
                        height={120}
                      />
                      <span className="process-step-num">{st.step}</span>
                      <h3>{st.title}</h3>
                      <p>{st.detail}</p>
                    </article>
                  ))}
                </SectionStagger>
              </div>
            </section>
          );
        }

        if (sec.type === "case-studies") {
          const allCases = (collections["case-studies"] ?? []).filter(
            (r) => r.status === "Published",
          );
          const displayCases =
            allCases.length > 0
              ? allCases.slice(0, 3)
              : snapshot.caseStudies.slice(0, 3).map((cs) => ({
                  id: cs.id,
                  title: cs.title,
                  subtitle: cs.subtitle,
                  category: cs.category,
                  content: cs.content,
                  image: cs.image,
                }));
          if (displayCases.length === 0) return null;
          return (
            <section
              key={sec.id}
              className="enterprise-section real-world-cases"
              style={{ background: "linear-gradient(180deg, #faf7ff 0%, #fcfaf6 100%)" }}
            >
              <div className="container">
                <div className="section-heading">
                  <div>
                    <SectionLabel>{sec.eyebrow || "REAL-WORLD CASES"}</SectionLabel>
                    <h2>{sec.heading || "Proven Outcomes Across Critical Data Environments"}</h2>
                    <div className="heading-rule" />
                  </div>
                  <Link to="/case-studies" className="button button-outline">
                    View All Case Studies <ArrowRight size={15} />
                  </Link>
                </div>
                <SectionStagger selector=".case-psr-card" className="cases-psr-grid">
                  {displayCases.map((cs) => (
                    <article key={cs.id} className="case-psr-card">
                      <div className="case-psr-media">
                        <DemoImage name={cs.image || "case-retail"} alt={cs.title} />
                        <span className="case-tag">{cs.category}</span>
                      </div>
                      <div className="case-psr-body">
                        <h3>{cs.title}</h3>
                        <p>{cs.content || cs.subtitle}</p>
                        <Link
                          to="/case-studies/$slug"
                          params={{ slug: cs.id }}
                          className="text-link"
                        >
                          Read Case Study <ArrowRight size={15} />
                        </Link>
                      </div>
                    </article>
                  ))}
                </SectionStagger>

                {activeQuote && (
                  <div className="testimonials-section" style={{ marginTop: "4.5rem" }}>
                    <SectionLabel>CLIENT TESTIMONIALS</SectionLabel>
                    <h2 style={{ marginBottom: "1.5rem" }}>
                      Trusted by teams who rely on their data
                    </h2>
                    <article className="testimonial-card">
                      <Quote className="quote-icon" size={42} fill="currentColor" />
                      <div className="testimonial-body" key={activeQuote.id}>
                        <p>“{activeQuote.content}”</p>
                        <div className="testimonial-person">
                          <img
                            src={
                              (images as Record<string, string>)[activeQuote.image] ??
                              (activeQuote.image?.startsWith("/") ||
                              activeQuote.image?.startsWith("http")
                                ? activeQuote.image
                                : images.michael)
                            }
                            width={42}
                            height={42}
                            loading="lazy"
                            alt={`${activeQuote.title} avatar`}
                            style={{ borderRadius: "999px", objectFit: "cover" }}
                          />
                          <div>
                            <strong>{activeQuote.title}</strong>
                            <span>{activeQuote.subtitle}</span>
                          </div>
                        </div>
                      </div>
                      {quotes.length > 1 && (
                        <div className="testimonial-controls">
                          <button
                            type="button"
                            aria-label="Previous testimonial"
                            onClick={() =>
                              setTestimonialIdx((i) => (i - 1 + quotes.length) % quotes.length)
                            }
                          >
                            <ChevronLeft size={18} />
                          </button>
                          <button
                            type="button"
                            aria-label="Next testimonial"
                            onClick={() => setTestimonialIdx((i) => (i + 1) % quotes.length)}
                          >
                            <ChevronRight size={18} />
                          </button>
                        </div>
                      )}
                    </article>
                  </div>
                )}
              </div>
            </section>
          );
        }

        if (sec.type === "insights") {
          if (snapshot.insights.length === 0) return null;
          return (
            <section key={sec.id} className="enterprise-section" style={{ background: bg }}>
              <div className="container">
                {sec.eyebrow && <SectionLabel>{sec.eyebrow}</SectionLabel>}
                <h2>{sec.heading}</h2>
                <div className="service-card-grid">
                  {snapshot.insights.map((post) => (
                    <article key={post.id} className="division-card">
                      <div className="division-card-body">
                        <h3>{post.title}</h3>
                        <p>{post.subtitle}</p>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            </section>
          );
        }

        if (sec.type === "training-academy") {
          if (snapshot.trainings.length === 0) return null;
          return (
            <section key={sec.id} className="enterprise-section" style={{ background: bg }}>
              <div className="container">
                {sec.eyebrow && <SectionLabel>{sec.eyebrow}</SectionLabel>}
                <h2>{sec.heading}</h2>
                <div className="service-card-grid">
                  {snapshot.trainings.map((tr) => (
                    <article key={tr.id} className="division-card">
                      <div className="division-card-body">
                        <h3>{tr.title}</h3>
                        <p>{tr.subtitle}</p>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            </section>
          );
        }

        if (sec.type === "careers") {
          if (snapshot.careers.length === 0) return null;
          return (
            <section key={sec.id} className="enterprise-section" style={{ background: bg }}>
              <div className="container">
                {sec.eyebrow && <SectionLabel>{sec.eyebrow}</SectionLabel>}
                <h2>{sec.heading}</h2>
                <div className="service-card-grid">
                  {snapshot.careers.map((job) => (
                    <article key={job.id} className="division-card">
                      <div className="division-card-body">
                        <h3>{job.title}</h3>
                        <p>
                          {job.category} {job.source ? `· ${job.source}` : ""}
                        </p>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            </section>
          );
        }

        if (sec.type === "about-unity" || sec.type === "industry-solutions") {
          const isAbout = sec.type === "about-unity";
          return (
            <section
              key={sec.id}
              className={`enterprise-section${isAbout ? " about-unity-band" : ""}`}
              style={{ background: bg }}
            >
              {isAbout && sec.showWatermark !== false && (
                <div className="about-unity-watermark" aria-hidden="true">
                  <LogoMark className="about-unity-watermark-mark" />
                </div>
              )}
              <SectionStagger selector=".about-unity-copy > *, .about-unity-emblem">
                <div
                  className={`container${isAbout ? " about-unity-inner" : ""}`}
                  style={{ maxWidth: isAbout ? "960px" : "820px" }}
                >
                  <div className="about-unity-copy">
                    {sec.eyebrow && <SectionLabel>{sec.eyebrow}</SectionLabel>}
                    <h2>{sec.heading}</h2>
                    <p style={{ lineHeight: 1.65, opacity: 0.88 }}>{sec.description}</p>
                    {sec.primaryCtaLabel && (
                      <Link
                        to={getSafeInternalOrHttpsHref(sec.primaryCtaHref, "/about")}
                        className="button button-outline"
                      >
                        {sec.primaryCtaLabel} <ArrowRight size={15} />
                      </Link>
                    )}
                  </div>
                  {isAbout && sec.showBrandEmblem !== false && (
                    <div className="about-unity-emblem" aria-hidden="true">
                      <LogoMark className="about-unity-emblem-mark" />
                      <span className="about-unity-emblem-name">Unity</span>
                      <span className="about-unity-emblem-sub">Database Group, LLC</span>
                    </div>
                  )}
                </div>
              </SectionStagger>
            </section>
          );
        }

        if (sec.type === "consultation") {
          return <ConsultationBanner key={sec.id} />;
        }

        return null;
      })}
    </div>
  );
}
