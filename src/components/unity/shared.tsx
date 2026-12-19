import { Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  Database,
  ShieldCheck,
  ChartNoAxesCombined,
  Cloud,
  Layers3,
  Headset,
  Workflow,
  BrainCircuit,
  FileScan,
  Network,
  Sparkles,
  Activity,
} from "lucide-react";
import type { ReactNode } from "react";
export function LogoMark({
  light = false,
  className = "",
}: {
  light?: boolean;
  className?: string;
}) {
  return (
    <svg viewBox="0 0 40 44" aria-hidden="true" className={className}>
      <path
        d="M 6 4 V 25 C 6 34 12 38 18 38 C 23 38 25 34 25 25 V 15"
        fill="none"
        stroke={light ? "#ffffff" : "var(--deep-purple)"}
        strokeWidth="5.2"
        strokeLinecap="round"
      />
      <path
        d="M 34 4 V 25 C 34 34 28 38 22 38 C 17 38 15 34 15 25 V 15"
        fill="none"
        stroke={light ? "#e2ccf7" : "var(--primary)"}
        strokeWidth="5.2"
        strokeLinecap="round"
      />
      <circle
        cx="20"
        cy="18"
        r="5.2"
        fill="none"
        stroke={light ? "#f5ebff" : "var(--logo-light)"}
        strokeWidth="4.2"
      />
    </svg>
  );
}

export function Logo({ small = false }: { small?: boolean }) {
  return (
    <span className={`unity-logo ${small ? "small" : ""}`}>
      <LogoMark />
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
        workflow: Workflow,
        brain: BrainCircuit,
        fileText: FileScan,
        network: Network,
        sparkles: Sparkles,
        activity: Activity,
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
      <svg
        className="consultation-waves"
        viewBox="0 0 1180 220"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path d="M0 155C220 95 410 195 660 120s360-55 520 15v85H0Z" fill="oklch(1 0 0 / 0.06)" />
        <path
          d="M0 178C260 125 460 210 740 140s300-40 440 20"
          fill="none"
          stroke="oklch(0.93 0.05 308 / 0.22)"
          strokeWidth="1.5"
        />
        <circle cx="940" cy="48" r="3" fill="oklch(0.93 0.05 308 / 0.35)" />
        <circle cx="1015" cy="82" r="2" fill="oklch(0.93 0.05 308 / 0.25)" />
        <circle cx="875" cy="95" r="2.5" fill="oklch(0.93 0.05 308 / 0.25)" />
      </svg>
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
