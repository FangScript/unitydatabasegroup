import { Link } from "@tanstack/react-router";
import { ArrowRight, ArrowUpRight, CheckCircle2, ChevronDown } from "lucide-react";
import { AI_PARENT_SERVICE, AI_SERVICES, type AiServiceDetail } from "@/lib/ai-services";
import { stripHtml } from "@/lib/demo-data";
import { useDemo } from "./demo-context";
import { ConsultationBanner, PageIntro, SectionLabel, ServiceIcon } from "./shared";
import { Reveal } from "./visual-motion";

/**
 * Merge static AI service definitions with any CMS overrides stored in the
 * existing `services` collection (`id === cmsId`), so administrators can edit
 * titles, descriptions, visibility, and icons/images without destructive schema changes.
 */
function useMergedAiServices(): AiServiceDetail[] {
  const { collections } = useDemo();
  return AI_SERVICES.map((svc) => {
    const override = collections.services.find((r) => r.id === svc.cmsId || r.id === svc.slug);
    if (!override) return svc;
    const isHidden = override.status !== "Published";
    return {
      ...svc,
      name: override.title?.trim() || svc.name,
      description: override.content?.trim() ? stripHtml(override.content) : svc.description,
      visible: !isHidden,
    };
  })
    .filter((s) => s.visible)
    .sort((a, b) => a.order - b.order);
}

export function AiAutomationLandingPage() {
  const items = useMergedAiServices();

  return (
    <>
      <PageIntro
        label="AI & BUSINESS AUTOMATION"
        title={AI_PARENT_SERVICE.heroHeadline}
        description={AI_PARENT_SERVICE.heroDescription}
      >
        <div className="hero-buttons">
          <Link to="/contact" className="button">
            Discuss Your AI Project <ArrowUpRight size={17} />
          </Link>
          <Link to="/services" className="button button-outline">
            All Service Categories <ArrowRight size={16} />
          </Link>
        </div>
      </PageIntro>

      <section className="container page-section">
        <div className="section-heading">
          <div>
            <SectionLabel>SEVEN SPECIALIZED AI ENGINEERING SERVICES</SectionLabel>
            <h2>
              Focused Expertise.
              <br className="desktop-break" /> Measurable Business Impact.
            </h2>
            <div className="heading-rule" />
          </div>
          <p>
            Each service is engineered as a standalone capability—built around your data, security
            boundaries, and operational workflows.
          </p>
        </div>

        <div className="ai-services-grid">
          {items.map((svc, idx) => (
            <Reveal key={svc.slug} delay={idx * 0.05}>
              <article className="service-card ai-service-card">
                <span className="service-icon ai-service-icon">
                  <ServiceIcon name={svc.icon} size={26} />
                </span>
                <h3>{svc.name}</h3>
                <p className="ai-service-tagline">{svc.tagline}</p>
                <p>{svc.description}</p>
                <ul className="ai-capability-list">
                  {svc.capabilities.slice(0, 3).map((cap) => (
                    <li key={cap}>
                      <CheckCircle2 size={15} />
                      <span>{cap}</span>
                    </li>
                  ))}
                </ul>
                <Link
                  to="/services/ai-business-automation/$aiSlug"
                  params={{ aiSlug: svc.slug }}
                  className="text-link ai-card-link"
                >
                  Explore Service<span className="sr-only">: {svc.name}</span>{" "}
                  <ArrowRight size={16} />
                </Link>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="container page-section ai-approach-band">
        <div className="section-heading">
          <div>
            <SectionLabel>PRACTICAL DELIVERY</SectionLabel>
            <h2>Built for Reliability, Security & Control</h2>
            <div className="heading-rule" />
          </div>
          <p>
            Every AI solution we deliver is grounded in your approved data, backed by human
            oversight, and monitored for accuracy and operating cost.
          </p>
        </div>
        <div className="ai-approach-grid">
          {[
            {
              step: "01",
              title: "Grounded in Your Data",
              text: "Permission-aware retrieval, structured outputs, and strict source citations—not generic black-box guesses.",
            },
            {
              step: "02",
              title: "Human-in-the-Loop Safety",
              text: "Clear approval gates, role-based access, audit trails, and safe fallbacks for every critical action.",
            },
            {
              step: "03",
              title: "Observable & Cost-Aware",
              text: "Evaluation suites, latency monitoring, and right-sized model routing to keep performance predictable.",
            },
          ].map((item) => (
            <article key={item.step} className="ai-approach-card">
              <span className="step-number">{item.step}</span>
              <h3>{item.title}</h3>
              <p>{item.text}</p>
            </article>
          ))}
        </div>
      </section>

      <ConsultationBanner />
    </>
  );
}

export function AiServiceDetailPage({ aiSlug }: { aiSlug: string }) {
  const items = useMergedAiServices();
  const service =
    items.find((s) => s.slug === aiSlug) ?? AI_SERVICES.find((s) => s.slug === aiSlug);

  if (!service) {
    return (
      <section className="container page-section" style={{ textAlign: "center" }}>
        <SectionLabel>SERVICE NOT FOUND</SectionLabel>
        <h1>AI service not found</h1>
        <p>Please explore our seven specialized AI & Business Automation services.</p>
        <Link to="/services/ai-business-automation" className="button">
          View AI & Business Automation <ArrowRight size={16} />
        </Link>
      </section>
    );
  }

  const related = items.filter((s) => s.slug !== service.slug).slice(0, 3);

  return (
    <>
      <PageIntro
        label={`AI & BUSINESS AUTOMATION · ${service.tagline.toUpperCase()}`}
        title={service.name}
        description={service.description}
      >
        <div className="hero-buttons">
          <Link to="/contact" className="button">
            {service.ctaLabel} <ArrowUpRight size={17} />
          </Link>
          <Link to="/services/ai-business-automation" className="button button-outline">
            All AI Services <ArrowRight size={16} />
          </Link>
        </div>
      </PageIntro>

      <section className="container page-section ai-detail-split">
        <div>
          <SectionLabel>HOW IT HELPS YOUR BUSINESS</SectionLabel>
          <h2>{service.tagline}</h2>
          <div className="heading-rule" />
          <p className="ai-detail-copy">{service.explanation}</p>
          <div className="ai-benefits-box">
            <h3>Business Benefits</h3>
            <ul>
              {service.benefits.map((b) => (
                <li key={b}>
                  <CheckCircle2 size={16} />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <aside className="ai-capabilities-panel">
          <span className="service-icon ai-service-icon">
            <ServiceIcon name={service.icon} size={28} />
          </span>
          <h3>Technical Capabilities</h3>
          <ul>
            {service.capabilities.map((cap) => (
              <li key={cap}>
                <CheckCircle2 size={15} />
                <span>{cap}</span>
              </li>
            ))}
          </ul>
          <Link
            to="/contact"
            className="button"
            style={{ width: "100%", justifyContent: "center" }}
          >
            {service.ctaLabel} <ArrowUpRight size={16} />
          </Link>
        </aside>
      </section>

      <section className="container page-section">
        <div className="section-heading">
          <div>
            <SectionLabel>PRACTICAL USE CASES</SectionLabel>
            <h2>Where Teams Use {service.name}</h2>
            <div className="heading-rule" />
          </div>
        </div>
        <div className="ai-usecase-grid">
          {service.useCases.map((uc, idx) => (
            <Reveal key={uc.title} delay={idx * 0.06}>
              <article className="ai-usecase-card">
                <span className="step-number">0{idx + 1}</span>
                <h3>{uc.title}</h3>
                <p>{uc.description}</p>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="container page-section">
        <div className="section-heading">
          <div>
            <SectionLabel>OUR IMPLEMENTATION PROCESS</SectionLabel>
            <h2>Clear Steps From Discovery to Production</h2>
            <div className="heading-rule" />
          </div>
        </div>
        <div className="ai-process-grid">
          {service.process.map((step, idx) => (
            <article key={step.title} className="ai-approach-card">
              <span className="step-number">0{idx + 1}</span>
              <h3>{step.title}</h3>
              <p>{step.detail}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="container page-section">
        <div className="section-heading">
          <div>
            <SectionLabel>FREQUENTLY ASKED QUESTIONS</SectionLabel>
            <h2>Common Questions</h2>
            <div className="heading-rule" />
          </div>
        </div>
        <div className="ai-faq-list">
          {service.faqs.map((faq) => (
            <details key={faq.question} className="ai-faq-item">
              <summary>
                <span>{faq.question}</span>
                <ChevronDown size={18} aria-hidden="true" />
              </summary>
              <p>{faq.answer}</p>
            </details>
          ))}
        </div>
      </section>

      {related.length > 0 && (
        <section className="container page-section">
          <div className="section-heading">
            <div>
              <SectionLabel>EXPLORE MORE AI SERVICES</SectionLabel>
              <h2>Related Capabilities</h2>
              <div className="heading-rule" />
            </div>
            <Link to="/services/ai-business-automation" className="button button-outline">
              View All 7 Services <ArrowRight size={15} />
            </Link>
          </div>
          <div className="ai-related-grid">
            {related.map((r) => (
              <article key={r.slug} className="service-card ai-service-card">
                <span className="service-icon ai-service-icon">
                  <ServiceIcon name={r.icon} size={24} />
                </span>
                <h3>{r.name}</h3>
                <p>{r.description}</p>
                <Link
                  to="/services/ai-business-automation/$aiSlug"
                  params={{ aiSlug: r.slug }}
                  className="text-link ai-card-link"
                >
                  Explore Service<span className="sr-only">: {r.name}</span>{" "}
                  <ArrowRight size={15} />
                </Link>
              </article>
            ))}
          </div>
        </section>
      )}

      <ConsultationBanner />
    </>
  );
}
