import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  ArrowUpRight,
  Briefcase,
  Check,
  CheckCircle2,
  Clock,
  FileUp,
  Mail,
  MapPin,
  Globe2,
  ShieldCheck,
  UsersRound,
  Target,
  Search,
  ChevronRight,
  X,
} from "lucide-react";
import { useState } from "react";
import { useDemo } from "./demo-context";
import { uploadCareerResumeFn } from "@/lib/cms";
import { ConsultationBanner, PageIntro, SectionLabel, ServiceIcon } from "./shared";
import { ServiceCards, TechnologyGrid } from "./home";
import { DemoImage, processAssets, serviceAssets, solutionAssets } from "./media";
import {
  services,
  solutions,
  caseStudyDetails,
  filterRecords,
  validateInquiry,
  record,
  stripHtml,
  isHtmlContent,
} from "@/lib/demo-data";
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
                      src={asset.src}
                      alt={asset.alt}
                      width={96}
                      height={96}
                      loading="lazy"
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
            <span>
              <Mail size={21} />
              <div>
                <strong>Email Us</strong>
                <p>{siteSettings.contactEmail}</p>
              </div>
            </span>
            <span>
              <Globe2 size={21} />
              <div>
                <strong>Global Support</strong>
                <p>Expertise without boundaries.</p>
              </div>
            </span>
            <span>
              <MapPin size={21} />
              <div>
                <strong>Company Location</strong>
                <p>{siteSettings.address}</p>
              </div>
            </span>
          </div>
          <div className="contact-demo">
            <ShieldCheck size={19} />
            <p>
              This is a frontend demonstration. Contact details are sample information. Submissions
              stay in this session and are not sent to a real team.
            </p>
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
              <p className="form-footnote">Demo form · No real messages are sent.</p>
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

const CAREER_OPENINGS = [
  {
    id: "senior-dba",
    title: "Senior SQL Server & PostgreSQL DBA",
    department: "Engineering",
    location: "Remote (US)",
    type: "Full-Time",
    summary:
      "Lead high-availability architecture, query tuning, backup/recovery automation, and 24/7 reliability engineering for enterprise database clients.",
    skills: ["PostgreSQL", "SQL Server", "HA / Replication", "Performance Tuning"],
  },
  {
    id: "cloud-migration-architect",
    title: "Cloud Database Migration Architect",
    department: "Cloud & DevOps",
    location: "Remote / Hybrid",
    type: "Full-Time",
    summary:
      "Design zero-downtime migration blueprints from legacy on-premises engines to AWS RDS, Azure SQL, and Google Cloud SQL.",
    skills: ["AWS / Azure / GCP", "Zero-Downtime Cutover", "IaC", "Schema Modernization"],
  },
  {
    id: "performance-engineer",
    title: "Database Performance & Reliability Engineer",
    department: "Engineering",
    location: "Remote (US)",
    type: "Full-Time",
    summary:
      "Diagnose complex workload bottlenecks, optimize indexing strategies, and build observability pipelines for mission-critical systems.",
    skills: ["Execution Plans", "Indexing", "Observability", "MySQL / PostgreSQL"],
  },
  {
    id: "data-security-specialist",
    title: "Enterprise Data Security & Compliance Specialist",
    department: "Advisory",
    location: "Remote (US)",
    type: "Full-Time",
    summary:
      "Implement encryption, least-privilege RBAC, audit logging, and SOC 2 / HIPAA / PCI-ready database governance controls.",
    skills: ["Encryption", "RBAC & Auditing", "SOC 2 / HIPAA", "Risk Assessment"],
  },
];

export function CareersPage() {
  const { save } = useDemo();
  const page = usePageRecord("/careers");
  const [department, setDepartment] = useState("All");
  const [selectedRole, setSelectedRole] = useState(CAREER_OPENINGS[0]!.title);
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState("");

  const departments = ["All", "Engineering", "Cloud & DevOps", "Advisory"];
  const visibleRoles =
    department === "All"
      ? CAREER_OPENINGS
      : CAREER_OPENINGS.filter((role) => role.department === department);

  function chooseRole(roleTitle: string) {
    setSelectedRole(roleTitle);
    setSuccess(false);
    const el = document.getElementById("apply");
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <>
      <PageIntro
        label="JOIN OUR TEAM"
        title={
          page?.title && page.title !== "Careers"
            ? page.title
            : "Build the systems businesses rely on."
        }
        description={
          page?.content
            ? stripHtml(page.content)
            : "Join senior database architects, cloud engineers, and reliability specialists solving high-impact data challenges."
        }
      >
        <a href="#open-positions" className="button">
          View Open Positions <ArrowUpRight size={16} />
        </a>
      </PageIntro>

      <section id="open-positions" className="container page-section">
        <div className="section-head">
          <SectionLabel>OPEN POSITIONS</SectionLabel>
          <h2>Current opportunities at Unity</h2>
          <p>
            Filter by team and select any role below to apply directly through our careers intake.
          </p>
        </div>

        <div
          className="filter-pills"
          role="tablist"
          aria-label="Filter open roles by department"
          style={{ display: "flex", flexWrap: "wrap", gap: "8px", marginBottom: "28px" }}
        >
          {departments.map((dept) => (
            <button
              key={dept}
              type="button"
              role="tab"
              aria-selected={department === dept}
              className={department === dept ? "button" : "button button-outline"}
              style={{ padding: "8px 16px", minHeight: "auto", fontSize: "0.9rem" }}
              onClick={() => setDepartment(dept)}
            >
              {dept}
            </button>
          ))}
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))",
            gap: "24px",
          }}
        >
          {visibleRoles.map((role) => (
            <Reveal key={role.id}>
              <article
                className="surface-card"
                style={{
                  padding: "28px",
                  height: "100%",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "space-between",
                  gap: "18px",
                }}
              >
                <div>
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: "8px",
                      marginBottom: "12px",
                      fontSize: "0.8rem",
                      color: "var(--muted-foreground)",
                    }}
                  >
                    <span className="pill-badge">{role.department}</span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                      <MapPin size={13} /> {role.location}
                    </span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                      <Clock size={13} /> {role.type}
                    </span>
                  </div>
                  <h3 style={{ marginBottom: "10px" }}>{role.title}</h3>
                  <p style={{ color: "var(--muted-foreground)", marginBottom: "14px" }}>
                    {role.summary}
                  </p>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                    {role.skills.map((skill) => (
                      <span
                        key={skill}
                        style={{
                          fontSize: "0.78rem",
                          padding: "4px 10px",
                          borderRadius: "999px",
                          background: "var(--muted)",
                          color: "var(--deep-purple)",
                          fontWeight: 500,
                        }}
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                </div>
                <div>
                  <button
                    type="button"
                    className="button button-outline"
                    onClick={() => chooseRole(role.title)}
                  >
                    Apply for this Role <ArrowUpRight size={15} />
                  </button>
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      <section id="apply" className="container contact-grid page-section">
        <div className="contact-copy">
          <SectionLabel>APPLY TO UNITY</SectionLabel>
          <h2>
            Ready to grow with
            <br />a senior data team?
          </h2>
          <p>
            Tell us about your database architecture, cloud migration, or operations experience.
            Every application is reviewed directly by our engineering leadership and logged in the
            Unity CMS.
          </p>
          <div className="contact-info">
            <span>
              <Briefcase size={21} />
              <div>
                <strong>Remote-First Culture</strong>
                <p>Collaborate with senior DBAs and cloud architects across the US.</p>
              </div>
            </span>
            <span>
              <ShieldCheck size={21} />
              <div>
                <strong>High-Impact Engineering</strong>
                <p>Work on mission-critical PostgreSQL, SQL Server, and cloud platforms.</p>
              </div>
            </span>
          </div>
        </div>

        <div className="contact-form-card">
          {success ? (
            <div className="success-state" role="status">
              <CheckCircle2 size={48} />
              <h2>Application received.</h2>
              <p>
                Thank you for applying for <strong>{selectedRole}</strong>. Your application has
                been saved to the Unity CMS Leads &amp; Applications inbox.
              </p>
              <button className="button" onClick={() => setSuccess(false)}>
                Submit Another Application
              </button>
            </div>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const formEl = e.currentTarget;
                const form = new FormData(formEl);
                const name = String(form.get("name") ?? "").trim();
                const email = String(form.get("email") ?? "").trim();
                const phone = String(form.get("phone") ?? "").trim();
                const position = String(form.get("position") ?? selectedRole).trim();
                const portfolio = String(form.get("portfolio") ?? "").trim();
                const summary = String(form.get("message") ?? "").trim();

                const problem = validateInquiry(name, email, summary);
                setError(problem);
                if (problem) return;

                setSubmitting(true);
                try {
                  let resumeNote = "";
                  if (resumeFile) {
                    const base64Data = await new Promise<string>((resolve, reject) => {
                      const reader = new FileReader();
                      reader.onload = () => {
                        const res = String(reader.result ?? "");
                        resolve(res.includes(",") ? res.split(",")[1]! : res);
                      };
                      reader.onerror = () => reject(new Error("Could not read resume file."));
                      reader.readAsDataURL(resumeFile);
                    });
                    const uploaded = await uploadCareerResumeFn({
                      data: {
                        filename: resumeFile.name,
                        mimeType: resumeFile.type || "application/pdf",
                        base64Data,
                      },
                    });
                    resumeNote = `\n\nResume: ${uploaded.filename} (${uploaded.url})`;
                  }

                  setSelectedRole(position);
                  save(
                    "leads",
                    record(`career-${Date.now()}`, name, {
                      email,
                      subtitle: portfolio || (resumeFile ? resumeFile.name : "Career Applicant"),
                      category: `Career: ${position}`,
                      content: `${summary}${resumeNote}`,
                      status: "New",
                      source: "Careers Form",
                      date: new Date().toLocaleDateString("en-US"),
                      role: phone,
                    }),
                  );
                  setResumeFile(null);
                  setSuccess(true);
                  toast.success("Application submitted!");
                } catch (err) {
                  setError(
                    err instanceof Error
                      ? err.message
                      : "Failed to upload resume. Please try again.",
                  );
                } finally {
                  setSubmitting(false);
                }
              }}
              noValidate
            >
              <h3>Submit your application</h3>
              <p>Applications are stored directly in Unity CMS.</p>
              <div className="form-grid">
                <label>
                  Full Name <span>*</span>
                  <input name="name" placeholder="Your full name" autoComplete="name" required />
                </label>
                <label>
                  Email Address <span>*</span>
                  <input
                    name="email"
                    type="email"
                    placeholder="you@domain.com"
                    autoComplete="email"
                    required
                  />
                </label>
                <label>
                  Phone Number
                  <input name="phone" type="tel" placeholder="(555) 123-4567" autoComplete="tel" />
                </label>
                <label>
                  Position <span>*</span>
                  <select
                    name="position"
                    value={selectedRole}
                    onChange={(e) => setSelectedRole(e.target.value)}
                  >
                    {CAREER_OPENINGS.map((role) => (
                      <option key={role.id} value={role.title}>
                        {role.title}
                      </option>
                    ))}
                    <option value="General Application">General Application</option>
                  </select>
                </label>
                <label className="full">
                  LinkedIn or Portfolio URL
                  <input
                    name="portfolio"
                    type="url"
                    placeholder="https://linkedin.com/in/your-profile"
                  />
                </label>
                <div className="full">
                  <span style={{ display: "block", fontWeight: 600, marginBottom: "6px" }}>
                    Resume / CV (PDF, DOC, DOCX — max 5 MB)
                  </span>
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      alignItems: "center",
                      gap: "10px",
                      padding: "12px 14px",
                      borderRadius: "12px",
                      border: "1px dashed var(--border)",
                      background: "var(--muted)",
                    }}
                  >
                    <label
                      className="button button-outline"
                      style={{
                        padding: "7px 14px",
                        minHeight: "auto",
                        fontSize: "0.875rem",
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "6px",
                      }}
                    >
                      <FileUp size={15} />
                      {resumeFile ? "Replace Resume" : "Upload Resume"}
                      <input
                        type="file"
                        accept=".pdf,.doc,.docx,.txt,.md,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                        style={{ display: "none" }}
                        onChange={(e) => {
                          const file = e.target.files?.[0] ?? null;
                          if (file && file.size > 5 * 1024 * 1024) {
                            setError("Resume file must be 5 MB or smaller.");
                            e.target.value = "";
                            return;
                          }
                          setError("");
                          setResumeFile(file);
                        }}
                      />
                    </label>
                    {resumeFile ? (
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "8px",
                          fontSize: "0.85rem",
                          color: "var(--deep-purple)",
                          fontWeight: 500,
                        }}
                      >
                        {resumeFile.name} ({Math.max(1, Math.round(resumeFile.size / 1024))} KB)
                        <button
                          type="button"
                          aria-label="Remove resume"
                          onClick={() => setResumeFile(null)}
                          style={{
                            border: 0,
                            background: "transparent",
                            cursor: "pointer",
                            display: "inline-flex",
                            color: "var(--muted-foreground)",
                          }}
                        >
                          <X size={14} />
                        </button>
                      </span>
                    ) : (
                      <span style={{ fontSize: "0.85rem", color: "var(--muted-foreground)" }}>
                        Optional — attach your resume or CV.
                      </span>
                    )}
                  </div>
                </div>
                <label className="full">
                  Experience Summary <span>*</span>
                  <textarea
                    name="message"
                    rows={4}
                    placeholder="Share your database platforms, cloud experience, and recent projects..."
                    required
                  />
                </label>
              </div>
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <button className="button full" type="submit" disabled={submitting}>
                {submitting ? "Submitting Application..." : "Submit Application"}{" "}
                <ArrowUpRight size={16} />
              </button>
            </form>
          )}
        </div>
      </section>

      <ConsultationBanner />
    </>
  );
}
