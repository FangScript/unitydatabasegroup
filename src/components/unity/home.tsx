import { Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  CalendarDays,
  Layers3,
  ShieldCheck,
  UsersRound,
  Globe2,
  Quote,
  Check,
  Sparkles,
} from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useDemo } from "./demo-context";
import { ConsultationBanner, SectionLabel, ServiceIcon } from "./shared";
import { DemoImage, getResponsiveImageProps, images, serviceAssets } from "./media";
import { HeroMotion, Reveal } from "./visual-motion";
import { caseStudyDetails, isHtmlContent, services, stripHtml } from "@/lib/demo-data";
import type { ReusableBlockMap } from "./builder-renderer";
import type { BuilderDocument, BuilderNode } from "@/lib/builder/types";

type BuilderHomePayload = {
  tree: BuilderDocument;
  reusableBlocks: { id: string; name: string; tree: BuilderNode }[];
} | null;

const LazyPageTreeRenderer = lazy(() =>
  import("./builder-renderer").then((m) => ({ default: m.PageTreeRenderer })),
);
const DEVICON_SLUGS: Record<string, string> = {
  "microsoft sql server": "microsoftsqlserver",
  oracle: "oracle",
  postgresql: "postgresql",
  mysql: "mysql",
  aws: "amazonwebservices",
  "microsoft azure": "azure",
  "google cloud": "googlecloud",
  mongodb: "mongodb",
  redis: "redis",
  mariadb: "mariadb",
  sqlite: "sqlite",
  docker: "docker",
  kubernetes: "kubernetes",
};

export function TechnologyGrid() {
  const { collections } = useDemo();
  const platforms = collections.partners.filter((p) => p.status === "Published");
  return (
    <div className="technology-grid">
      {platforms.map((p) => {
        const slug =
          DEVICON_SLUGS[p.title.trim().toLowerCase()] ??
          p.title
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "");
        return (
          <div className="technology-logo" key={p.id}>
            {p.image ? (
              <DemoImage name={p.image} alt="" className="tech-custom-icon" />
            ) : (
              <img
                src={`https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/${slug}/${slug}-original.svg`}
                alt=""
                width="28"
                height="28"
                loading="lazy"
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
            )}
            <span>{p.title}</span>
          </div>
        );
      })}
    </div>
  );
}
export function ServiceCards({ all = false }: { all?: boolean }) {
  const { collections } = useDemo();
  const published = (collections.services ?? []).filter((r) => r.status === "Published");
  if (published.length === 0) {
    return (
      <div className="service-grid-empty" role="status">
        <p>
          No published services are currently available. Check back shortly or contact our team.
        </p>
        <Link to="/contact" className="text-link">
          Talk to an Expert <ArrowRight size={16} />
        </Link>
      </div>
    );
  }
  return (
    <div className={`service-grid ${all ? "all-services" : ""}`}>
      {published.slice(0, all ? 100 : 4).map((s, i) => {
        const asset = serviceAssets[s.id];
        return (
          <Reveal key={s.id} delay={i * 0.08}>
            <article className="service-card">
              {asset ? (
                <div className="service-illustration-wrap">
                  <img
                    {...getResponsiveImageProps(asset.src)}
                    alt={asset.alt}
                    width={320}
                    height={220}
                    className="service-illustration"
                  />
                </div>
              ) : (
                <span className="service-icon">
                  <ServiceIcon name={services.find((r) => r.slug === s.id)?.icon ?? "database"} />
                </span>
              )}
              <h3>{s.title}</h3>
              <p>{stripHtml(s.content ?? "")}</p>
              <Link to="/services/$slug" params={{ slug: s.id }} className="text-link">
                Learn More<span className="sr-only"> about {s.title}</span> <ArrowRight size={16} />
              </Link>
            </article>
          </Reveal>
        );
      })}
    </div>
  );
}
export function Counter({ value, suffix }: { value: number; suffix: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [display, setDisplay] = useState(value);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        let start = 0;
        const animate = (time: number) => {
          if (!start) start = time;
          const progress = Math.min((time - start) / 1100, 1);
          setDisplay(
            Number.isInteger(value)
              ? Math.round(value * (1 - Math.pow(1 - progress, 3)))
              : Math.round(value * (1 - Math.pow(1 - progress, 3)) * 10) / 10,
          );
          if (progress < 1) requestAnimationFrame(animate);
        };
        requestAnimationFrame(animate);
        observer.disconnect();
      }
    });
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, [value]);
  return (
    <span ref={ref}>
      {display}
      {suffix}
    </span>
  );
}
export function HomePage() {
  const { collections, siteSettings } = useDemo();
  const [testimonial, setTestimonial] = useState(0);
  const [builderHome, setBuilderHome] = useState<BuilderHomePayload>(null);

  useEffect(() => {
    void fetch("/api/public/page-tree?slug=%2F")
      .then((r) => (r.ok ? r.json() : null))
      .then((res: BuilderHomePayload) => {
        if (res?.tree && res.tree.children.length > 0) {
          setBuilderHome(res);
        }
      })
      .catch(() => {});
  }, []);

  if (builderHome?.tree && builderHome.tree.children.length > 0) {
    const reusableMap: ReusableBlockMap = {};
    for (const b of builderHome.reusableBlocks) {
      reusableMap[b.id] = b.tree;
    }
    return (
      <Suspense fallback={null}>
        <LazyPageTreeRenderer doc={builderHome.tree} reusableMap={reusableMap} />
      </Suspense>
    );
  }
  const homePage = collections.pages.find(
    (p) => (p.subtitle === "/" || p.id === "0") && p.status === "Published",
  );
  const heroImageSrc =
    homePage?.image === "servers"
      ? images.servers
      : homePage?.image === "office"
        ? images.office
        : homePage?.image || "/assets/hero-premium.png";
  const heroDescription = homePage?.content?.trim();
  const quotes = collections.testimonials.filter((r) => r.status === "Published");
  const quote = quotes[testimonial % Math.max(1, quotes.length)];
  const study = collections["case-studies"].find((r) => r.status === "Published");
  return (
    <>
      <HeroMotion>
        <section className="home-hero">
          <div className="hero-grid container">
            <div className="hero-copy">
              <span className="hero-badge">
                <Sparkles size={12} />
                {siteSettings.tagline}
              </span>
              <h1>
                Reliable databases.
                <br />
                <span>A stronger business.</span>
              </h1>
              {heroDescription && isHtmlContent(heroDescription) ? (
                <div
                  className="hero-rich-copy"
                  dangerouslySetInnerHTML={{ __html: heroDescription }}
                />
              ) : (
                <p>
                  {heroDescription ||
                    "Expert database and cloud consulting services that improve performance, strengthen security, and prepare your business for what’s next."}
                </p>
              )}
              <div className="hero-buttons">
                <Link to="/contact" className="button">
                  Get a Consultation <ArrowUpRight size={17} />
                </Link>
                <Link to="/services" className="button button-outline">
                  Explore Our Services <ArrowRight size={16} />
                </Link>
              </div>
              <div className="hero-assurance">
                <span>
                  <Check size={14} />
                  Built around your business
                </span>
                <span>
                  <Check size={14} />
                  Expert-led. Outcome-focused.
                </span>
              </div>
            </div>
            <aside className="hero-visual" aria-label="Database and cloud expertise">
              <img
                {...getResponsiveImageProps(heroImageSrc, {
                  priority: true,
                  sizes: "(max-width: 900px) 92vw, 620px",
                })}
                alt="Enterprise database clusters connected by data pipelines to cloud infrastructure"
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
      <section className="stats-section">
        <div className="container stats-grid">
          {[
            { Icon: CalendarDays, value: 10, suffix: "+", label: "Years of Expertise" },
            { Icon: Layers3, value: 100, suffix: "+", label: "Projects Delivered" },
            { Icon: ShieldCheck, value: 99.9, suffix: "%", label: "Uptime Improvement" },
            { Icon: UsersRound, value: 50, suffix: "+", label: "Enterprise Clients" },
          ].map((s) => (
            <div className="stat-item" key={s.label}>
              <s.Icon size={28} strokeWidth={1.6} />
              <div>
                <strong>
                  <Counter value={s.value} suffix={s.suffix} />
                </strong>
                <span>{s.label}</span>
              </div>
            </div>
          ))}
          <div className="stat-item">
            <Globe2 size={29} strokeWidth={1.6} />
            <div>
              <strong>Global</strong>
              <span>Client Support</span>
            </div>
          </div>
        </div>
      </section>
      <section className="home-services container">
        <div className="section-heading">
          <div>
            <SectionLabel>OUR SERVICES</SectionLabel>
            <h2>
              Comprehensive Database
              <br className="desktop-break" /> & Cloud Services
            </h2>
            <div className="heading-rule" />
          </div>
          <p>
            End-to-end solutions designed for performance,
            <br />
            security and business growth.
          </p>
        </div>
        <ServiceCards />
      </section>
      <section className="expertise-row container">
        <div className="expertise-copy">
          <SectionLabel>BUILT ON THE RIGHT TECHNOLOGY</SectionLabel>
          <h2>Technology Expertise</h2>
          <p>
            We work with leading database and cloud platforms
            <br />
            to deliver the right solution for your business.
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
            <Link to="/services/$slug" params={{ slug: "ongoing-dba-support" }} className="button">
              Explore Support <ArrowUpRight size={16} />
            </Link>
          </div>
        </article>
      </section>
      <section className="real-world-cases container">
        <div className="section-heading">
          <div>
            <SectionLabel>REAL-WORLD CASES / CASE STUDIES</SectionLabel>
            <h2>
              Proven Outcomes Across
              <br className="desktop-break" /> Critical Data Environments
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
                      {breakdown ? (
                        <dl className="psr-list">
                          <div>
                            <dt>Problem</dt>
                            <dd>{breakdown.problem}</dd>
                          </div>
                          <div>
                            <dt>Solution</dt>
                            <dd>{breakdown.solution}</dd>
                          </div>
                          <div>
                            <dt>Result</dt>
                            <dd>{breakdown.result}</dd>
                          </div>
                        </dl>
                      ) : (
                        <p>{cs.content}</p>
                      )}
                      <Link to="/case-studies/$slug" params={{ slug: cs.id }} className="text-link">
                        View Case Study<span className="sr-only">: {cs.title}</span>{" "}
                        <ArrowRight size={15} />
                      </Link>
                    </div>
                  </article>
                </Reveal>
              );
            })}
        </div>
      </section>
      <section className="proof-row container">
        <div className="testimonials-section">
          <div className="mini-section-heading">
            <h2>Client Testimonials</h2>
            <span className="sample-label">CLIENT FEEDBACK</span>
          </div>
          <div className="heading-rule" />
          {quote ? (
            <article className="testimonial-card">
              <Quote className="quote-icon" size={43} fill="currentColor" />
              <div className="testimonial-body" key={quote.id}>
                <p>“{quote.content}”</p>
                <div className="testimonial-person">
                  <img
                    src={
                      (images as Record<string, string>)[quote.image] ??
                      (quote.image?.startsWith("/") || quote.image?.startsWith("http")
                        ? quote.image
                        : images.michael)
                    }
                    width="42"
                    height="42"
                    loading="lazy"
                    alt={`${quote.title} avatar`}
                  />
                  <div>
                    <strong>{quote.title}</strong>
                    <span>{quote.subtitle}</span>
                  </div>
                </div>
              </div>
              <div className="testimonial-controls">
                <div className="carousel-dots">
                  {quotes.map((q, i) => (
                    <button
                      key={q.id}
                      aria-label={`Show testimonial ${i + 1}`}
                      aria-pressed={testimonial === i}
                      className={testimonial === i ? "selected" : ""}
                      onClick={() => setTestimonial(i)}
                    />
                  ))}
                </div>
                <div>
                  <button
                    className="round-button"
                    aria-label="Previous testimonial"
                    onClick={() =>
                      setTestimonial((testimonial + quotes.length - 1) % quotes.length)
                    }
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <button
                    className="round-button"
                    aria-label="Next testimonial"
                    onClick={() => setTestimonial((testimonial + 1) % quotes.length)}
                  >
                    <ChevronRight size={18} />
                  </button>
                </div>
              </div>
            </article>
          ) : (
            <p>No testimonials published yet.</p>
          )}
        </div>
        <div className="case-section">
          <div className="mini-section-heading">
            <h2>Featured Case Study</h2>
            <Link to="/case-studies" className="text-link">
              View All<span className="sr-only"> Case Studies</span> <ArrowRight size={15} />
            </Link>
          </div>
          <div className="heading-rule" />
          {study && (
            <article className="home-case-card">
              <DemoImage name={study.image} alt={study.title} />
              <div>
                <span className="case-tag">{study.category}</span>
                <h3>{study.title}</h3>
                <p>{study.content}</p>
                <div className="result-grid">
                  <div>
                    <ArrowUpRight size={20} />
                    <strong>
                      74%<span>Faster Queries</span>
                    </strong>
                  </div>
                  <div>
                    <ShieldCheck size={20} />
                    <strong>
                      99.98%<span>System Uptime</span>
                    </strong>
                  </div>
                </div>
                <Link to="/case-studies/$slug" params={{ slug: study.id }} className="text-link">
                  View Case Study<span className="sr-only">: {study.title}</span>{" "}
                  <ArrowRight size={15} />
                </Link>
              </div>
            </article>
          )}
        </div>
      </section>
      <section className="container page-section" aria-labelledby="home-training-heading">
        <div className="section-heading">
          <div>
            <SectionLabel>UNITY ACADEMY · TRAINING &amp; CERTIFICATIONS</SectionLabel>
            <h2 id="home-training-heading">Hands-on courses with official certificates.</h2>
          </div>
          <p>
            Equip your engineers with practical database, cloud, and analytics training—and earn a
            verifiable Unity completion certificate after each course.
          </p>
        </div>
        <div className="services-grid">
          {(collections.trainings ?? [])
            .filter((t) => t.status === "Published")
            .slice(0, 3)
            .map((course) => (
              <article className="service-card" key={course.id}>
                <span className="case-tag">{course.category || "Training"}</span>
                <h3>{course.title}</h3>
                <p className="demo-note">{course.subtitle}</p>
                <p>{course.content}</p>
                <Link to="/training" className="text-link">
                  Enroll &amp; Earn Certificate <ArrowRight size={16} />
                </Link>
              </article>
            ))}
        </div>
        <div style={{ marginTop: "1.5rem" }}>
          <Link to="/training" className="button button-outline">
            Explore All Training &amp; Certificates <ArrowRight size={16} />
          </Link>
        </div>
      </section>
      <ConsultationBanner />
    </>
  );
}
