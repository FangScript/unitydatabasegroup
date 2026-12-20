import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Mail,
  MapPin,
  Globe2,
  ShieldCheck,
  UsersRound,
  Target,
  Search,
  ChevronRight,
} from "lucide-react";
import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useDemo } from "./demo-context";
import { ConsultationBanner, PageIntro, SectionLabel, ServiceIcon } from "./shared";
import { ServiceCards, TechnologyGrid } from "./home";
import {
  DemoImage,
  getResponsiveImageProps,
  processAssets,
  serviceAssets,
  solutionAssets,
} from "./media";
import {
  services,
  solutions,
  caseStudyDetails,
  filterRecords,
  validateInquiry,
  record,
  stripHtml,
  isHtmlContent,
  type DemoRecord,
} from "@/lib/demo-data";
import { submitJobApplicationFn, submitTrainingCertificateFn } from "@/lib/cms";
import { CertificateCard } from "./certificate-card";
import { toast } from "sonner";
import { Reveal } from "./visual-motion";
function usePageRecord(slug: string) {
  const { collections } = useDemo();
  return collections.pages.find((p) => p.subtitle === slug && p.status === "Published");
}
export function ServicesPage() {
  const page = usePageRecord("/services");
  return (
    <>
      <PageIntro
        label="EXPERTISE THAT MOVES YOU FORWARD"
        title={page?.title && page.title !== "Services" ? page.title : "Your data. Our expertise."}
        description={
          page?.content
            ? stripHtml(page.content)
            : "Comprehensive database and cloud services, built around the outcomes that matter to your business."
        }
      />
      <section className="container page-section">
        <div className="section-heading">
          <div>
            <SectionLabel>OUR SERVICES</SectionLabel>
            <h2>
              A stronger foundation.
              <br />A clearer path forward.
            </h2>
          </div>
          <p>
            From a targeted assessment to ongoing support,
            <br />
            we meet you where you are.
          </p>
        </div>
        <ServiceCards all />
      </section>
      <section className="container page-section" id="solutions">
        <div className="section-heading">
          <div>
            <SectionLabel>SOLUTIONS FOR REAL BUSINESS CHALLENGES</SectionLabel>
            <h2>Built for what’s next.</h2>
          </div>
          <p>
            Turn complex data challenges into practical solutions that help your business perform,
            protect, and grow.
          </p>
        </div>
        <div className="solution-grid">
          {solutions.map((s) => {
            const asset = solutionAssets[s.slug];
            return (
              <article className="service-card" key={s.slug}>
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
                  <ServiceIcon name={s.icon} size={34} />
                )}
                <h3>{s.title}</h3>
                <p>{s.description}</p>
                <Link to="/solutions/$slug" params={{ slug: s.slug }} className="text-link">
                  Explore Details <ArrowRight size={16} />
                </Link>
              </article>
            );
          })}
        </div>
      </section>
      <Process />
      <ConsultationBanner />
    </>
  );
}
export function SolutionsPage() {
  const page = usePageRecord("/solutions");
  return (
    <>
      <PageIntro
        label="SOLUTIONS FOR REAL BUSINESS CHALLENGES"
        title={page?.title && page.title !== "Solutions" ? page.title : "Built for what’s next."}
        description={
          page?.content
            ? stripHtml(page.content)
            : "Turn complex data challenges into practical solutions that help your business perform, protect and grow."
        }
      />
      <section className="container page-section">
        <div className="solution-grid">
          {solutions.map((s) => {
            const asset = solutionAssets[s.slug];
            return (
              <article className="service-card" key={s.slug}>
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
      <ConsultationBanner />
    </>
  );
}
export function Process() {
  return (
    <section className="process-section">
      <div className="container">
        <SectionLabel>OUR APPROACH</SectionLabel>
        <h2>Clarity at every step.</h2>
        <div className="process-grid">
          {[
            {
              title: "Discover",
              text: "We listen to your priorities and assess your current environment.",
              icon: "search",
            },
            {
              title: "Plan",
              text: "We develop a clear, practical roadmap tailored to your business.",
              icon: "plan",
            },
            {
              title: "Deliver",
              text: "Our specialists work alongside your team to make change happen.",
              icon: "layers",
            },
            {
              title: "Support",
              text: "We stay engaged to keep your systems healthy and moving forward.",
              icon: "support",
            },
          ].map((s, i) => {
            const asset = processAssets[s.title];
            return (
              <Reveal key={s.title} delay={i * 0.12}>
                <span className="step-number">0{i + 1}</span>
                {asset ? (
                  <div className="process-media">
                    <img
                      {...getResponsiveImageProps(asset.src)}
                      alt={asset.alt}
                      width={96}
                      height={96}
                      className="process-illustration"
                    />
                  </div>
                ) : (
                  <div className="process-media process-badge" aria-hidden="true">
                    {s.icon === "search" ? (
                      <Search size={28} strokeWidth={1.7} />
                    ) : (
                      <ServiceIcon name="layers" size={28} />
                    )}
                  </div>
                )}
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}
export function DetailPage({ slug, solution = false }: { slug: string; solution?: boolean }) {
  const { collections } = useDemo();
  const detail = solution
    ? solutions.find((s) => s.slug === slug)
    : collections.services.find((s) => s.id === slug && s.status === "Published");
  if (!detail)
    return (
      <PageIntro
        label="NOT AVAILABLE"
        title="This service is not available."
        description="Explore our published services to find the right support for your business."
      >
        <Link to="/services" className="button">
          Explore Services <ArrowRight size={16} />
        </Link>
      </PageIntro>
    );
  const title = detail.title;
  const description = "description" in detail ? detail.description : detail.content;
  const source = solution
    ? solutions.find((s) => s.slug === slug)
    : services.find((s) => s.slug === slug);
  const asset = solution ? solutionAssets[slug] : serviceAssets[slug];
  const relatedItems = solution
    ? solutions.filter((s) => s.slug !== slug).slice(0, 3)
    : services.filter((s) => s.slug !== slug).slice(0, 3);
  return (
    <>
      <PageIntro
        label={solution ? "OUR SOLUTIONS" : "OUR SERVICES"}
        title={title}
        description={stripHtml(description)}
      >
        <Link to="/contact" className="button">
          Discuss Your Project <ArrowUpRight size={16} />
        </Link>
      </PageIntro>
      <section className="container detail-split page-section">
        <div>
          <SectionLabel>DESIGNED FOR BUSINESS IMPACT</SectionLabel>
          <h2>
            Expert guidance.
            <br />
            Meaningful outcomes.
          </h2>
          <p>
            {source?.longDescription ??
              "Technology should be a foundation for progress, not a barrier. We combine a clear understanding of your business with deep technical expertise to deliver a solution that works for you."}
          </p>
          <div className="benefit-list">
            {(
              source?.benefits ?? [
                "A solution tailored to your business priorities",
                "A secure and scalable foundation for growth",
                "Expert guidance from assessment to ongoing support",
              ]
            ).map((b) => (
              <div key={b}>
                <CheckCircle2 size={22} />
                <span>{b}</span>
              </div>
            ))}
          </div>
        </div>
        {asset ? (
          <img
            src={asset.src}
            alt={asset.alt}
            width={1408}
            height={768}
            fetchPriority="high"
            className="detail-image"
          />
        ) : (
          <DemoImage
            name="servers"
            alt={`${title} database and cloud architecture`}
            priority
            className="detail-image"
          />
        )}
      </section>
      {source?.howItWorks && source.howItWorks.length > 0 && (
        <section className="container page-section service-how-it-works">
          <SectionLabel>HOW IT WORKS</SectionLabel>
          <h2>How {title} Works</h2>
          <div className="how-it-works-grid">
            {source.howItWorks.map((step, idx) => (
              <article key={step.title} className="how-step-card">
                <span className="step-number">0{idx + 1}</span>
                <h3>{step.title}</h3>
                <p>{step.detail}</p>
              </article>
            ))}
          </div>
        </section>
      )}
      <Process />
      <section className="container page-section">
        <SectionLabel>EXPLORE MORE</SectionLabel>
        <h2>Connected expertise.</h2>
        <div className="related-grid">
          {relatedItems.map((s) =>
            solution ? (
              <Link
                to="/solutions/$slug"
                params={{ slug: s.slug }}
                key={s.slug}
                className="related-card"
              >
                <ServiceIcon name={s.icon} />
                <h3>{s.title}</h3>
                <ArrowRight size={18} />
              </Link>
            ) : (
              <Link
                to="/services/$slug"
                params={{ slug: s.slug }}
                key={s.slug}
                className="related-card"
              >
                <ServiceIcon name={s.icon} />
                <h3>{s.title}</h3>
                <ArrowRight size={18} />
              </Link>
            ),
          )}
        </div>
      </section>
      <ConsultationBanner />
    </>
  );
}
export function AboutPage() {
  const page = usePageRecord("/about");
  return (
    <>
      <PageIntro
        label="ABOUT UNITY DATABASE GROUP"
        title={
          page?.title && page.title !== "About Us"
            ? page.title
            : "Your data deserves a dedicated partner."
        }
        description={
          page?.content
            ? stripHtml(page.content)
            : "We bring people, technology and purpose together to help businesses unlock the full potential of their data."
        }
      />
      <section className="container detail-split page-section">
        <div>
          <SectionLabel>BUILT ON EXPERTISE. DRIVEN BY TRUST.</SectionLabel>
          <h2>
            More than a consultant.
            <br />
            An extension of your team.
          </h2>
          <p>
            Unity Database Group, LLC specializes in database consulting, database management, cloud
            solutions, data security, performance optimization, reporting and ongoing DBA support.
          </p>
          <p>
            We work alongside businesses and technology leaders to navigate complex challenges,
            strengthen critical infrastructure and prepare for the opportunities ahead.
          </p>
          <div className="about-checks">
            <span>
              <Check size={16} />
              Business-first thinking
            </span>
            <span>
              <Check size={16} />
              Platform-spanning expertise
            </span>
            <span>
              <Check size={16} />
              Long-term collaboration
            </span>
          </div>
        </div>
        <DemoImage
          name="office"
          alt="Illustrative modern enterprise headquarters"
          priority
          className="about-image"
        />
      </section>
      <section className="container about-story">
        <div className="story-card">
          <SectionLabel>OUR STORY</SectionLabel>
          <h2>Built to bridge deep database engineering and business clarity.</h2>
          <p>
            Unity Database Group, LLC was founded with a straightforward conviction: organizations
            rely on their data every minute of the day, yet too often get stuck between generic IT
            generalists and slow, high-overhead consulting firms.
          </p>
          <p>
            Headquartered in Stafford, Virginia and supporting clients globally, our senior database
            architects and cloud engineers partner directly with CTOs, VP Engineering teams, and
            operations leaders. Whether stabilizing a high-traffic SQL Server or PostgreSQL cluster,
            securing regulated financial and healthcare records, or executing a zero-downtime cloud
            migration, we bring calm, measurable execution to every engagement.
          </p>
        </div>
      </section>
      <section className="container mission-grid">
        <article>
          <Target size={30} />
          <h2>Our Mission</h2>
          <p>
            To help businesses build reliable, secure, and future-ready data infrastructure through
            senior technical guidance, transparent communication, and measurable execution.
          </p>
        </article>
        <article>
          <Globe2 size={30} />
          <h2>Our Vision</h2>
          <p>
            A future where every organization—regardless of size or legacy footprint—can trust its
            data platform to scale effortlessly, stay resilient, and power confident decisions.
          </p>
        </article>
      </section>
      <section className="process-section">
        <div className="container">
          <SectionLabel>WHAT WE STAND FOR</SectionLabel>
          <h2>Values that guide every engagement.</h2>
          <div className="values-grid">
            {[
              {
                Icon: ShieldCheck,
                title: "Integrity",
                text: "Clear communication, honest trade-offs, and full accountability from discovery through delivery.",
              },
              {
                Icon: Target,
                title: "Excellence",
                text: "Disciplined engineering, verified backups, and a relentless focus on measurable business outcomes.",
              },
              {
                Icon: UsersRound,
                title: "Partnership",
                text: "We work alongside your internal team as trusted peers—transferring knowledge, never creating lock-in.",
              },
              {
                Icon: Globe2,
                title: "Innovation",
                text: "Pragmatic adoption of modern cloud architectures, automation, and observability to keep you ahead.",
              },
            ].map((v) => (
              <article key={v.title}>
                <v.Icon size={28} />
                <h3>{v.title}</h3>
                <p>{v.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
      <section className="container page-section about-technology">
        <SectionLabel>WHY CHOOSE UNITY</SectionLabel>
        <h2>Deep expertise. The right technology.</h2>
        <p>Practical solutions across the database and cloud platforms your business relies on.</p>
        <TechnologyGrid />
      </section>
      <ConsultationBanner />
    </>
  );
}
export function ListingPage({
  kind,
  query,
  category,
  update,
}: {
  kind: "cases" | "blog";
  query: string;
  category: string;
  update: (q: string, cat: string) => void;
}) {
  const { collections } = useDemo();
  const isCases = kind === "cases";
  const page = usePageRecord(isCases ? "/case-studies" : "/insights");
  const rows = isCases ? collections["case-studies"] : collections["blog-posts"];
  const categories = ["All", ...new Set(rows.map((r) => r.category))];
  const visible = filterRecords(rows, query, "Published", category);
  return (
    <>
      <PageIntro
        label={
          isCases ? "REAL-WORLD CASES / CASE STUDIES" : "IDEAS, PERSPECTIVES & PRACTICAL GUIDANCE"
        }
        title={
          isCases ? "Real challenges. Measurable outcomes." : "Insights for a data-driven future."
        }
        description={
          page?.content
            ? stripHtml(page.content)
            : isCases
              ? "Explore how our database architecture, security, and cloud engagements solve critical operational bottlenecks."
              : "Explore our perspectives on database performance, security, cloud strategy and the possibilities ahead."
        }
      />
      <section className="container page-section">
        <div className="listing-toolbar">
          <div className="filter-tabs">
            {categories.map((c) => (
              <button
                key={c}
                className={category === c ? "active" : ""}
                onClick={() => update(query, c)}
              >
                {c}
              </button>
            ))}
          </div>
          <label className="search-field">
            <Search size={17} />
            <input
              aria-label={isCases ? "Search case studies" : "Search insights"}
              placeholder={isCases ? "Search case studies…" : "Search articles…"}
              value={query}
              onChange={(e) => update(e.target.value, category)}
            />
          </label>
        </div>
        <div className="article-grid">
          {visible.map((r, i) => (
            <article
              className={`article-card ${i === 0 && !isCases && !query && category === "All" ? "featured" : ""}`}
              key={r.id}
            >
              <DemoImage name={r.image} alt={r.title} priority={i === 0} />
              <div>
                <span className="case-tag">{r.category}</span>
                <span className="demo-note article-note">
                  {isCases ? "Case study" : "Editorial insight"} · {r.date}
                </span>
                <h2>{r.title}</h2>
                {isCases && caseStudyDetails[r.id] ? (
                  <dl className="psr-list psr-compact">
                    <div>
                      <dt>Problem</dt>
                      <dd>{caseStudyDetails[r.id]!.problem}</dd>
                    </div>
                    <div>
                      <dt>Solution</dt>
                      <dd>{caseStudyDetails[r.id]!.solution}</dd>
                    </div>
                    <div>
                      <dt>Result</dt>
                      <dd>{caseStudyDetails[r.id]!.result}</dd>
                    </div>
                  </dl>
                ) : (
                  <p>
                    {r.subtitle} {stripHtml(r.content).slice(0, 130)}…
                  </p>
                )}
                {isCases ? (
                  <Link to="/case-studies/$slug" params={{ slug: r.id }} className="text-link">
                    View Case Study <ArrowRight size={16} />
                  </Link>
                ) : (
                  <Link to="/insights/$slug" params={{ slug: r.id }} className="text-link">
                    Read Article <ArrowRight size={16} />
                  </Link>
                )}
              </div>
            </article>
          ))}
        </div>
        {visible.length === 0 && (
          <div className="empty-state">
            <Search size={30} />
            <h3>No results found</h3>
            <p>Try another search or choose a different category.</p>
            <button className="button button-outline" onClick={() => update("", "All")}>
              Clear Filters
            </button>
          </div>
        )}
      </section>
      <ConsultationBanner />
    </>
  );
}
export function ArticleDetail({ slug, kind }: { slug: string; kind: "cases" | "blog" }) {
  const { collections } = useDemo();
  const item = (kind === "cases" ? collections["case-studies"] : collections["blog-posts"]).find(
    (r) => r.id === slug && r.status === "Published",
  );
  if (!item)
    return (
      <PageIntro
        label="NOT AVAILABLE"
        title="This story is not available."
        description="Explore our published stories and insights."
      />
    );
  const isCases = kind === "cases";
  const breakdown = isCases ? caseStudyDetails[item.id] : undefined;
  return (
    <>
      <PageIntro
        label={item.category.toUpperCase()}
        title={item.title}
        description={item.subtitle}
      />
      <article className="container article-detail">
        <DemoImage name={item.image} alt={item.title} priority className="article-cover" />
        <div className="article-content">
          <div className="article-meta">
            {isCases ? `${item.category} Case Study` : `${item.role || "Unity Editorial Team"}`}
            <span>{item.date}</span>
          </div>
          {isCases && breakdown ? (
            <>
              <h2>The Problem</h2>
              <p>{breakdown.problem}</p>
              <h2>Our Solution</h2>
              <p>{breakdown.solution}</p>
              <div className="article-callout">
                <ShieldCheck size={30} />
                <p>{stripHtml(item.content)}</p>
              </div>
              <h2>The Result</h2>
              <p>{breakdown.result}</p>
              <div className="case-outcomes">
                {breakdown.metrics.map((m) => (
                  <div key={m.label}>
                    <strong>{m.value}</strong>
                    <span>{m.label}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <h2>
                {isCases ? "The Challenge" : "A stronger foundation starts with understanding."}
              </h2>
              {isHtmlContent(item.content) ? (
                <div className="rich-content" dangerouslySetInnerHTML={{ __html: item.content }} />
              ) : (
                <p>{item.content}</p>
              )}
              <h2>{isCases ? "Our Approach" : "Start with a clear picture."}</h2>
              <p>
                Every environment is different. We begin with an assessment of the current systems,
                business priorities and potential risks. This creates a clear foundation for
                planning improvements that make a meaningful difference.
              </p>
              <div className="article-callout">
                <ShieldCheck size={30} />
                <p>
                  Thoughtful planning, deep expertise and a commitment to the right outcomes — at
                  every step of your data journey.
                </p>
              </div>
              <h2>{isCases ? "The Outcomes" : "Turn insights into action."}</h2>
              <p>
                A practical roadmap helps the team prioritize opportunities, build confidence and
                measure progress. From query optimization to access governance, incremental
                improvements add up to a stronger, more reliable foundation.
              </p>
              {isCases && (
                <div className="case-outcomes">
                  <div>
                    <strong>70%</strong>
                    <span>Faster queries</span>
                  </div>
                  <div>
                    <strong>99.9%</strong>
                    <span>System uptime</span>
                  </div>
                  <div>
                    <strong>40%</strong>
                    <span>Less operational effort</span>
                  </div>
                </div>
              )}
            </>
          )}
          <Link to="/contact" className="button">
            Let’s Talk About Your Data <ArrowUpRight size={17} />
          </Link>
        </div>
      </article>
      <ConsultationBanner />
    </>
  );
}
export function ContactPage() {
  const { save, siteSettings } = useDemo();
  const page = usePageRecord("/contact");
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <PageIntro
        label="LET’S START A CONVERSATION"
        title={
          page?.title && page.title !== "Contact" ? page.title : "Your next chapter starts here."
        }
        description={
          page?.content
            ? stripHtml(page.content)
            : "Tell us about your data challenges. We’ll help you find a clearer path forward."
        }
      />
      <section className="container contact-grid page-section">
        <div className="contact-copy">
          <SectionLabel>CONNECT WITH UNITY</SectionLabel>
          <h2>
            Good things start
            <br />
            with a conversation.
          </h2>
          <p>
            Whether you need a targeted assessment, help planning a migration or a long-term
            database partner, we’re here to understand your goals.
          </p>
          <div className="contact-info">
            {siteSettings.contactEmail?.trim() && (
              <span>
                <Mail size={21} />
                <div>
                  <strong>Email Us</strong>
                  <p>{siteSettings.contactEmail}</p>
                </div>
              </span>
            )}
            <span>
              <Globe2 size={21} />
              <div>
                <strong>Global Support</strong>
                <p>Expertise without boundaries.</p>
              </div>
            </span>
            {siteSettings.address?.trim() && (
              <span>
                <MapPin size={21} />
                <div>
                  <strong>Company Location</strong>
                  <p>{siteSettings.address}</p>
                </div>
              </span>
            )}
          </div>
        </div>
        <div className="contact-form-card">
          {success ? (
            <div className="success-state" role="status">
              <CheckCircle2 size={48} />
              <h2>Thank you for reaching out.</h2>
              <p>
                Your sample inquiry has been added to the demo’s Leads & Inquiries screen. No email
                was sent.
              </p>
              <button className="button" onClick={() => setSuccess(false)}>
                Send Another Inquiry
              </button>
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                const name = String(form.get("name") ?? "");
                const email = String(form.get("email") ?? "");
                const message = String(form.get("message") ?? "");
                const problem = validateInquiry(name, email, message);
                setError(problem);
                if (problem) return;
                save(
                  "leads",
                  record(`inquiry-${Date.now()}`, name, {
                    email,
                    subtitle: String(form.get("company") ?? ""),
                    category: String(form.get("service") ?? ""),
                    content: message,
                    status: "New",
                    source: "Website Form",
                    date: new Date().toLocaleDateString("en-US"),
                    role: String(form.get("phone") ?? ""),
                  }),
                );
                setSuccess(true);
                toast.success("Demo inquiry received");
              }}
              noValidate
            >
              <h3>Tell us about your project</h3>
              <p>Let’s discover what we can achieve together.</p>
              <div className="form-grid">
                <label>
                  Full Name <span>*</span>
                  <input name="name" placeholder="Your name" autoComplete="name" required />
                </label>
                <label>
                  Email Address <span>*</span>
                  <input
                    name="email"
                    type="email"
                    placeholder="you@company.com"
                    autoComplete="email"
                    required
                  />
                </label>
                <label>
                  Company
                  <input name="company" placeholder="Company name" autoComplete="organization" />
                </label>
                <label>
                  Phone Number
                  <input
                    name="phone"
                    placeholder="Your phone number"
                    type="tel"
                    autoComplete="tel"
                  />
                </label>
                <label className="span-full">
                  Service Interested In
                  <select name="service" defaultValue="">
                    <option value="">Select a service</option>
                    {services.map((s) => (
                      <option key={s.slug}>{s.title}</option>
                    ))}
                  </select>
                </label>
                <label className="span-full">
                  Your Message <span>*</span>
                  <textarea
                    name="message"
                    placeholder="Tell us a little about your goals and challenges…"
                    rows={5}
                    required
                  />
                </label>
              </div>
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <button className="button" type="submit">
                Submit Inquiry <ArrowUpRight size={17} />
              </button>
            </form>
          )}
        </div>
      </section>
    </>
  );
}
export function LegalPage({ terms = false }: { terms?: boolean }) {
  const page = usePageRecord(terms ? "/terms" : "/privacy");
  return (
    <>
      <PageIntro
        label="CLIENT PRESENTATION"
        title={page?.title || (terms ? "Terms of Use" : "Privacy Policy")}
        description={
          page?.content
            ? stripHtml(page.content)
            : "Demonstration information for the Unity Database Group frontend sample."
        }
      />
      <section className="container legal-content page-section">
        <h2>{terms ? "About this demonstration" : "Your information in this demo"}</h2>
        <p>
          This website is a frontend presentation only. It is not a production service and the
          information on this page is not a final legal policy.
        </p>
        <h3>{terms ? "Sample content and interactions" : "Inquiry and chat information"}</h3>
        <p>
          Company statistics, testimonials, case studies, contact details and dashboard figures are
          illustrative. Form submissions and content changes are held in temporary session state and
          reset when the page is refreshed. No real email, authentication, AI service or third-party
          integration is connected.
        </p>
        <h3>Before production use</h3>
        <p>
          The final {terms ? "terms of use" : "privacy policy"} must be provided and approved by the
          company and its legal advisers before this website is used as a live service.
        </p>
        <Link to="/contact" className="text-link">
          Contact Unity <ChevronRight size={17} />
        </Link>
      </section>
    </>
  );
}

export function CareersPage() {
  const { collections, refreshCmsState } = useDemo();
  const [query, setQuery] = useState("");
  const [department, setDepartment] = useState("All");
  const [selectedJob, setSelectedJob] = useState<DemoRecord | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [coverNote, setCoverNote] = useState("");
  const [resumeFile, setResumeFile] = useState<{
    filename: string;
    mimeType: string;
    base64: string;
    sizeLabel: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedInfo, setSubmittedInfo] = useState<{ job: string; email: string } | null>(null);

  const jobs = collections.careers ?? [];
  const departments = ["All", ...new Set(jobs.map((j) => j.category).filter(Boolean))];
  const visible = filterRecords(jobs, query, "Published", department);

  async function handleResumePick(file: File | undefined) {
    if (!file) {
      setResumeFile(null);
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error("Resume must be 10 MB or smaller.");
      return;
    }
    const allowedExt = /\.(pdf|doc|docx)$/i;
    if (!allowedExt.test(file.name)) {
      toast.error("Please upload a PDF, DOC, or DOCX resume.");
      return;
    }
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = typeof reader.result === "string" ? reader.result : "";
        const idx = res.indexOf(",");
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.onerror = () => reject(new Error("Could not read file."));
      reader.readAsDataURL(file);
    });
    const kb = Math.max(1, Math.round(file.size / 1024));
    setResumeFile({
      filename: file.name,
      mimeType: file.type || "application/octet-stream",
      base64,
      sizeLabel: kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`,
    });
  }

  async function handleApplySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedJob) return;
    if (!resumeFile) {
      toast.error("Please upload your CV or resume.");
      return;
    }
    const err = validateInquiry(name, email, coverNote);
    if (err) {
      toast.error(err);
      return;
    }
    setSubmitting(true);
    try {
      await submitJobApplicationFn({
        data: {
          jobId: selectedJob.id,
          jobTitle: selectedJob.title,
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          coverNote: coverNote.trim(),
          resumeFilename: resumeFile.filename,
          resumeMimeType: resumeFile.mimeType,
          resumeBase64: resumeFile.base64,
        },
      });
      await refreshCmsState();
      setSubmittedInfo({ job: selectedJob.title, email: email.trim() });
      setSelectedJob(null);
      setName("");
      setEmail("");
      setPhone("");
      setCoverNote("");
      setResumeFile(null);
      toast.success(
        `Application submitted! A confirmation email has been sent to ${email.trim()}.`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not submit application.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <PageIntro
        label="CAREERS AT UNITY DATABASE GROUP"
        title="Build resilient data platforms with us."
        description="Explore open positions across database engineering, cloud architecture, and analytics. Upload your CV or resume directly to apply."
      />
      <section className="container page-section">
        {submittedInfo && (
          <div className="form-success" style={{ marginBottom: "2rem" }}>
            <CheckCircle2 size={34} />
            <h2>Application Received</h2>
            <p>
              Thank you for applying for <strong>{submittedInfo.job}</strong>. A confirmation email
              has been sent to <strong>{submittedInfo.email}</strong> — we will review your resume
              and get back to you soon.
            </p>
          </div>
        )}
        <div className="listing-toolbar">
          <div className="filter-tabs">
            {departments.map((d) => (
              <button
                key={d}
                className={department === d ? "active" : ""}
                onClick={() => setDepartment(d)}
              >
                {d}
              </button>
            ))}
          </div>
          <label className="search-field">
            <Search size={17} />
            <input
              aria-label="Search open positions"
              placeholder="Search positions…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        </div>
        <div className="article-grid">
          {visible.map((job) => (
            <article className="article-card" key={job.id} style={{ padding: "1.75rem" }}>
              <div>
                <span className="case-tag">{job.category || "Engineering"}</span>
                <span className="demo-note article-note">
                  {job.subtitle || "Full-time"} · Posted {job.date}
                </span>
                <h2>{job.title}</h2>
                {isHtmlContent(job.content) ? (
                  <div className="rich-content" dangerouslySetInnerHTML={{ __html: job.content }} />
                ) : (
                  <p>{job.content}</p>
                )}
                <button
                  type="button"
                  className="button"
                  style={{ marginTop: "1rem" }}
                  onClick={() => {
                    setSelectedJob(job);
                    setSubmittedInfo(null);
                  }}
                >
                  Apply Now <ArrowUpRight size={16} />
                </button>
              </div>
            </article>
          ))}
        </div>
        {visible.length === 0 && (
          <div className="empty-filter">
            <p>No open positions match your current filter.</p>
            <button
              className="button button-outline"
              onClick={() => {
                setQuery("");
                setDepartment("All");
              }}
            >
              Show All Positions
            </button>
          </div>
        )}
      </section>
      <Dialog.Root
        open={!!selectedJob}
        onOpenChange={(open) => {
          if (!open) setSelectedJob(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="modal-overlay" />
          <Dialog.Content className="modal-content">
            <div className="modal-heading">
              <div>
                <Dialog.Title>Apply for {selectedJob?.title}</Dialog.Title>
                <Dialog.Description>
                  {selectedJob?.category} · {selectedJob?.subtitle}
                </Dialog.Description>
              </div>
              <Dialog.Close className="icon-button" aria-label="Close application form">
                ×
              </Dialog.Close>
            </div>
            <form className="editor-form" onSubmit={handleApplySubmit}>
              <div className="form-grid">
                <label>
                  Full Name *
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Morgan"
                  />
                </label>
                <label>
                  Email Address *
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="alex@example.com"
                  />
                </label>
                <label className="span-full">
                  Phone Number (Optional)
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="(540) 555-0142"
                  />
                </label>
                <label className="span-full">
                  Upload CV / Resume (PDF, DOC, DOCX) *
                  <input
                    required
                    type="file"
                    accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    onChange={(e) => handleResumePick(e.target.files?.[0])}
                  />
                  {resumeFile && (
                    <span className="demo-note" style={{ display: "block", marginTop: "0.35rem" }}>
                      Attached: {resumeFile.filename} ({resumeFile.sizeLabel})
                    </span>
                  )}
                </label>
                <label className="span-full">
                  Cover Note / Experience Summary *
                  <textarea
                    required
                    rows={4}
                    value={coverNote}
                    onChange={(e) => setCoverNote(e.target.value)}
                    placeholder="Tell us about your database, cloud, or engineering experience..."
                  />
                </label>
              </div>
              <div className="modal-footer">
                <Dialog.Close asChild>
                  <button type="button" className="button button-outline">
                    Cancel
                  </button>
                </Dialog.Close>
                <button type="submit" className="button" disabled={submitting}>
                  {submitting ? "Submitting..." : "Submit Application"}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <ConsultationBanner />
    </>
  );
}

export function TrainingPage() {
  const { collections, siteSettings, refreshCmsState } = useDemo();
  const [query, setQuery] = useState("");
  const [track, setTrack] = useState("All");
  const [selectedCourse, setSelectedCourse] = useState<DemoRecord | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedCert, setSubmittedCert] = useState<DemoRecord | null>(null);
  const [lookupQuery, setLookupQuery] = useState("");

  const courses = collections.trainings ?? [];
  const tracks = ["All", ...new Set(courses.map((c) => c.category).filter(Boolean))];
  const visible = filterRecords(courses, query, "Published", track);
  const issuedCerts = (collections.certificates ?? []).filter((c) => c.status === "Issued");

  const matchedCert = lookupQuery.trim()
    ? issuedCerts.find(
        (c) =>
          c.category.toLowerCase() === lookupQuery.trim().toLowerCase() ||
          c.email.toLowerCase() === lookupQuery.trim().toLowerCase(),
      )
    : null;

  async function handleEnrollSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCourse) return;
    const err = validateInquiry(name, email, notes || selectedCourse.title);
    if (err) {
      toast.error(err);
      return;
    }
    setSubmitting(true);
    try {
      const res = await submitTrainingCertificateFn({
        data: {
          courseId: selectedCourse.id,
          courseTitle: selectedCourse.title,
          name: name.trim(),
          email: email.trim(),
          notes: notes.trim(),
        },
      });
      await refreshCmsState();
      setSubmittedCert(res.certificate);
      setSelectedCourse(null);
      setName("");
      setEmail("");
      setNotes("");
      toast.success("Enrollment & certificate request submitted!");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not submit request.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <PageIntro
        label="UNITY ACADEMY · TRAINING & CERTIFICATIONS"
        title="Hands-on database & cloud training."
        description="Upskill your engineering team with practical courses led by our architects. Every completed course awards an official Unity Database Group certificate."
      />
      <section className="container page-section">
        {submittedCert && (
          <div className="form-success" style={{ marginBottom: "2rem" }}>
            <CheckCircle2 size={34} />
            <h2>Enrollment &amp; Certificate Request Received</h2>
            <p>
              Thank you, <strong>{submittedCert.title}</strong>! Your request for{" "}
              <strong>{submittedCert.subtitle}</strong> (Reference ID:{" "}
              <code>{submittedCert.category}</code>) is now with our training team. Once your
              course completion is verified, your certificate will be issued.
            </p>
          </div>
        )}
        <div className="listing-toolbar">
          <div className="filter-tabs">
            {tracks.map((t) => (
              <button
                key={t}
                className={track === t ? "active" : ""}
                onClick={() => setTrack(t)}
              >
                {t}
              </button>
            ))}
          </div>
          <label className="search-field">
            <Search size={17} />
            <input
              aria-label="Search training courses"
              placeholder="Search courses…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        </div>
        <div className="article-grid">
          {visible.map((course) => (
            <article className="article-card" key={course.id}>
              {course.image && <DemoImage name={course.image} alt={course.title} />}
              <div>
                <span className="case-tag">{course.category || "Training"}</span>
                <span className="demo-note article-note">
                  {course.subtitle || "Self-Paced"} {course.role ? `· ${course.role}` : ""}
                </span>
                <h2>{course.title}</h2>
                {isHtmlContent(course.content) ? (
                  <div className="rich-content" dangerouslySetInnerHTML={{ __html: course.content }} />
                ) : (
                  <p>{course.content}</p>
                )}
                <button
                  type="button"
                  className="button"
                  style={{ marginTop: "1rem" }}
                  onClick={() => {
                    setSelectedCourse(course);
                    setSubmittedCert(null);
                  }}
                >
                  Enroll / Request Certificate <ArrowUpRight size={16} />
                </button>
              </div>
            </article>
          ))}
        </div>
        {visible.length === 0 && (
          <div className="empty-filter">
            <p>No training courses match your filter.</p>
            <button
              className="button button-outline"
              onClick={() => {
                setQuery("");
                setTrack("All");
              }}
            >
              Show All Courses
            </button>
          </div>
        )}
      </section>

      <section className="container page-section" style={{ paddingTop: 0 }}>
        <div className="section-heading">
          <div>
            <SectionLabel>OFFICIAL CREDENTIAL</SectionLabel>
            <h2>Course Completion Certificate</h2>
          </div>
          <p>
            Graduates receive a verifiable certificate upon completing coursework and labs. Already
            completed a course? Enter your Certificate ID or email below to view and print yours.
          </p>
        </div>
        <div
          style={{
            display: "grid",
            gap: "2rem",
            gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
            alignItems: "start",
          }}
        >
          <div>
            <CertificateCard
              template={siteSettings.certificateTemplate}
              recipientName={matchedCert?.title || "Alex Morgan"}
              courseTitle={
                matchedCert?.subtitle ||
                courses[0]?.title ||
                "PostgreSQL High Availability & Performance Mastery"
              }
              certificateCode={matchedCert?.category || "UDG-CERT-2026-101"}
              issuedDate={matchedCert?.date || "Dec 10, 2026"}
            />
          </div>
          <div className="contact-form-card" style={{ padding: "1.75rem" }}>
            <h3 style={{ marginTop: 0 }}>Verify or Download Your Certificate</h3>
            <p style={{ opacity: 0.8 }}>
              Enter your Certificate ID (e.g. <code>UDG-CERT-2026-101</code>) or the email address
              you enrolled with.
            </p>
            <label className="search-field" style={{ width: "100%", marginBottom: "1rem" }}>
              <Search size={17} />
              <input
                aria-label="Certificate ID or Email"
                placeholder="Certificate ID or Email…"
                value={lookupQuery}
                onChange={(e) => setLookupQuery(e.target.value)}
              />
            </label>
            {lookupQuery.trim() ? (
              matchedCert ? (
                <div>
                  <p className="settings-saved" style={{ marginBottom: "1rem" }}>
                    <Check size={16} />
                    Verified: <strong>{matchedCert.title}</strong> — {matchedCert.subtitle}
                  </p>
                  <button type="button" className="button" onClick={() => window.print()}>
                    Print / Save PDF Certificate
                  </button>
                </div>
              ) : (
                <p className="demo-note">
                  No issued certificate matched "{lookupQuery.trim()}" yet.
                </p>
              )
            ) : (
              <p className="demo-note">
                Showing sample certificate preview. Issued certificates appear here once approved in
                Admin.
              </p>
            )}
          </div>
        </div>
      </section>

      <Dialog.Root
        open={!!selectedCourse}
        onOpenChange={(open) => {
          if (!open) setSelectedCourse(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="modal-overlay" />
          <Dialog.Content className="modal-content">
            <div className="modal-heading">
              <div>
                <Dialog.Title>Enroll: {selectedCourse?.title}</Dialog.Title>
                <Dialog.Description>
                  {selectedCourse?.category} · {selectedCourse?.subtitle}
                </Dialog.Description>
              </div>
              <Dialog.Close className="icon-button" aria-label="Close enrollment form">
                ×
              </Dialog.Close>
            </div>
            <form className="editor-form" onSubmit={handleEnrollSubmit}>
              <div className="form-grid">
                <label>
                  Full Name (for Certificate) *
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Morgan"
                  />
                </label>
                <label>
                  Email Address *
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="alex@example.com"
                  />
                </label>
                <label className="span-full">
                  Training Goals / Completion Notes (Optional)
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Share your team goals or indicate you are requesting your completion certificate..."
                  />
                </label>
              </div>
              <div className="modal-footer">
                <Dialog.Close asChild>
                  <button type="button" className="button button-outline">
                    Cancel
                  </button>
                </Dialog.Close>
                <button type="submit" className="button" disabled={submitting}>
                  {submitting ? "Submitting..." : "Submit Request"}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <ConsultationBanner />
    </>
  );
}
