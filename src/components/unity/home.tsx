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
import { useEffect, useRef, useState } from "react";
import { useDemo } from "./demo-context";
import { ConsultationBanner, SectionLabel, ServiceIcon } from "./shared";
import { DemoImage, images, serviceAssets } from "./media";
import { HeroMotion, Reveal } from "./visual-motion";
import { isHtmlContent, services, stripHtml } from "@/lib/demo-data";
export function TechnologyGrid() {
  const platforms = [
    { name: "Microsoft SQL Server", slug: "microsoftsqlserver" },
    { name: "Oracle", slug: "oracle" },
    { name: "PostgreSQL", slug: "postgresql" },
    { name: "MySQL", slug: "mysql" },
    { name: "AWS", slug: "amazonwebservices" },
    { name: "Microsoft Azure", slug: "azure" },
    { name: "Google Cloud", slug: "googlecloud" },
  ];
  return (
    <div className="technology-grid">
      {platforms.map((p) => (
        <div className="technology-logo" key={p.slug}>
          <img
            src={`https://cdn.jsdelivr.net/gh/devicons/devicon@latest/icons/${p.slug}/${p.slug}-original.svg`}
            alt=""
            width="28"
            height="28"
            loading="lazy"
            onError={(e) => {
              e.currentTarget.style.display = "none";
            }}
          />
          <span>{p.name}</span>
        </div>
      ))}
    </div>
  );
}
export function ServiceCards({ all = false }: { all?: boolean }) {
  const { collections } = useDemo();
  return (
    <div className={`service-grid ${all ? "all-services" : ""}`}>
      {collections.services
        .filter((r) => r.status === "Published")
        .slice(0, all ? 100 : 4)
        .map((s, i) => {
          const asset = serviceAssets[s.id];
          return (
            <Reveal key={s.id} delay={i * 0.08}>
              <article className="service-card">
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
                  <span className="service-icon">
                    <ServiceIcon name={services.find((r) => r.slug === s.id)?.icon ?? "database"} />
                  </span>
                )}
                <h3>{s.title}</h3>
                <p>{stripHtml(s.content)}</p>
                <Link to="/services/$slug" params={{ slug: s.id }} className="text-link">
                  Learn More <ArrowRight size={16} />
                </Link>
              </article>
            </Reveal>
          );
        })}
    </div>
  );
}
function Counter({ value, suffix }: { value: number; suffix: string }) {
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
                src={heroImageSrc}
                alt="Lavender database servers connected to a cloud"
                width={1536}
                height={1024}
                fetchPriority="high"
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
      <section className="stats-section" hidden>
        <div className="container stats-grid">
          {[
            { Icon: CalendarDays, value: 10, suffix: "+", label: "Years of Expertise" },
            { Icon: Layers3, value: 100, suffix: "+", label: "Projects Delivered" },
            { Icon: ShieldCheck, value: 99.9, suffix: "%", label: "Uptime Improvement" },
            { Icon: UsersRound, value: 50, suffix: "+", label: "Happy Clients" },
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
        <p className="stats-note">
          Illustrative figures for this client presentation · Subject to verification
        </p>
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
          <DemoImage name="office" alt="Modern enterprise office building" />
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
      <section className="proof-row container" hidden>
        <div className="testimonials-section">
          <div className="mini-section-heading">
            <h2>Client Testimonials</h2>
            <span className="sample-label">DEMO CONTENT</span>
          </div>
          <div className="heading-rule" />
          {quote ? (
            <article className="testimonial-card">
              <Quote className="quote-icon" size={43} fill="currentColor" />
              <div className="testimonial-body" key={quote.id}>
                <p>“{quote.content}”</p>
                <div className="testimonial-person">
                  <img
                    src={`https://i.pravatar.cc/80?img=${quote.id === "emily" ? 47 : quote.id === "robert" ? 12 : 11}`}
                    width="42"
                    height="42"
                    loading="lazy"
                    alt="Fictional client avatar"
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
            <p>No testimonials published in this demo.</p>
          )}
          <p className="demo-note proof-note">
            Fictional clients and endorsements for demonstration only.
          </p>
        </div>
        <div className="case-section">
          <div className="mini-section-heading">
            <h2>Case Studies</h2>
            <Link to="/case-studies" className="text-link">
              View All <ArrowRight size={15} />
            </Link>
          </div>
          <div className="heading-rule" />
          {study && (
            <article className="home-case-card">
              <DemoImage name={study.image} alt="Sample enterprise project" />
              <div>
                <span className="case-tag">Sample Case Study · {study.category}</span>
                <h3>{study.title}</h3>
                <p>
                  Migrating legacy systems, optimizing performance, and building a more resilient
                  future.
                </p>
                <div className="result-grid">
                  <div>
                    <ArrowUpRight size={20} />
                    <strong>
                      70%<span>Faster Queries</span>
                    </strong>
                  </div>
                  <div>
                    <ShieldCheck size={20} />
                    <strong>
                      99.9%<span>System Uptime</span>
                    </strong>
                  </div>
                </div>
                <Link to="/case-studies/$slug" params={{ slug: study.id }} className="text-link">
                  View Case Study <ArrowRight size={15} />
                </Link>
              </div>
            </article>
          )}
          <p className="demo-note proof-note">
            Illustrative project and results · Not an actual client engagement.
          </p>
        </div>
      </section>
      <ConsultationBanner />
    </>
  );
}
