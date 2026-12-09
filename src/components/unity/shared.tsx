import { Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  Database,
  ShieldCheck,
  ChartNoAxesCombined,
  Cloud,
  Layers3,
  Headset,
} from "lucide-react";
import type { ReactNode } from "react";
export function Logo({ small = false }: { small?: boolean }) {
  return (
    <span className={`unity-logo ${small ? "small" : ""}`}>
      <svg viewBox="0 0 40 44" aria-hidden="true">
        <path d="M20 2 38 12 20 22 2 12Z" fill="var(--logo-light)" />
        <path d="M2 12 20 22 20 42 2 32Z" fill="var(--primary)" />
        <path d="M20 22 38 12 38 32 20 42Z" fill="var(--deep-purple)" />
        <path d="m7 13 13-7 13 7-13 7Z" fill="var(--logo-highlight)" />
        <path d="M20 22v20" stroke="var(--primary-foreground)" strokeOpacity=".3" />
      </svg>
      <span>
        <strong>Unity</strong>
        <span>Database Group, LLC</span>
      </span>
    </span>
  );
}
export function ServiceIcon({ name, size = 28 }: { name: string; size?: number }) {
  const Icon =
    (
      {
        database: Database,
        shield: ShieldCheck,
        chart: ChartNoAxesCombined,
        cloud: Cloud,
        layers: Layers3,
        support: Headset,
      } as Record<string, typeof Database>
    )[name] ?? Database;
  return <Icon size={size} strokeWidth={1.65} />;
}
export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <span className="eyebrow">
      <span className="eyebrow-dot" />
      {children}
    </span>
  );
}
export function ConsultationBanner() {
  return (
    <section className="consultation-banner container">
      <Layers3 size={50} strokeWidth={1.2} />
      <h2>
        Let’s Solve Your
        <br />
        Data Challenges
      </h2>
      <p>
        Talk to our experts and discover how Unity Database Group can help your business perform,
        secure and grow.
      </p>
      <Link to="/contact" className="button button-light">
        Get in Touch <ArrowUpRight size={17} />
      </Link>
    </section>
  );
}
export function PageIntro({
  label,
  title,
  description,
  children,
}: {
  label: string;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <section className="page-intro">
      <div className="container">
        <SectionLabel>{label}</SectionLabel>
        <h1>{title}</h1>
        <p>{description}</p>
        {children}
      </div>
    </section>
  );
}
export const pageHead = (title: string, description: string) => ({
  meta: [
    { title: `${title} | Unity Database Group, LLC` },
    { name: "description", content: description },
    { property: "og:title", content: `${title} | Unity Database Group` },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ],
});
