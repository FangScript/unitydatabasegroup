export type ServiceLifecycleStatus = "Draft" | "Review" | "Approved" | "Published" | "Archived";

export const SERVICE_LIFECYCLE_STATUSES: ServiceLifecycleStatus[] = [
  "Draft",
  "Review",
  "Approved",
  "Published",
  "Archived",
];

/** Five intended business divisions managed in Admin -> Services -> Categories. */
export const DEFAULT_SERVICE_CATEGORIES = [
  {
    id: "cat-database-engineering",
    slug: "database-engineering",
    name: "Database Engineering",
    headline: "Faster, safer, more resilient databases.",
    description:
      "Performance tuning, database administration, security hardening, modernization, reporting, and ongoing reliability engineering.",
    icon: "database",
    displayOrder: 1,
  },
  {
    id: "cat-cloud-solutions",
    slug: "cloud-solutions",
    name: "Cloud Solutions",
    headline: "Plan, migrate, and scale with confidence.",
    description:
      "Cloud readiness assessments, zero-surprise migrations, architecture optimization, monitoring, and cost control.",
    icon: "cloud",
    displayOrder: 2,
  },
  {
    id: "cat-ai-automation",
    slug: "ai-business-automation",
    name: "AI and Business Automation",
    headline: "Practical AI systems built for real operations.",
    description:
      "Seven specialized AI engineering services covering agentic workflows, RAG, document intelligence, customer ops, orchestration, LLM evals, and governance.",
    icon: "sparkles",
    displayOrder: 3,
  },
  {
    id: "cat-software-applications",
    slug: "software-applications",
    name: "Software and Application Services",
    headline: "Custom software engineered around your business.",
    description:
      "Custom web applications, enterprise portals, internal business systems, APIs, dashboards, and system integrations.",
    icon: "code",
    displayOrder: 4,
  },
  {
    id: "cat-growth-creative",
    slug: "business-growth-creative",
    name: "Business Growth and Creative Services",
    headline: "Clear positioning and high-converting digital experiences.",
    description:
      "Digital presence, UX refinement, technical SEO foundations, and growth-focused web experiences.",
    icon: "palette",
    displayOrder: 5,
  },
] as const;

export function parseCsvLines(value: string): string[] {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

export function formatCsvLines(values: string[] | undefined): string {
  return (values ?? []).join("\n");
}
