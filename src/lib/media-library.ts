export const MEDIA_FOLDERS = [
  "Brand Identity",
  "Homepage",
  "Database Engineering",
  "Cloud Solutions",
  "AI and Business Automation",
  "Software and Applications",
  "Business Growth and Creative",
  "Case Studies",
  "Insights",
  "Training",
  "Careers",
  "About and Team",
  "Social Media",
] as const;

export type MediaFolder = (typeof MEDIA_FOLDERS)[number];

export type BuiltinMediaAsset = {
  id: string;
  title: string;
  url: string;
  folder: MediaFolder;
  format: "webp" | "svg";
};

export const BUILTIN_MEDIA_ASSETS: BuiltinMediaAsset[] = [
  {
    id: "m-hero",
    title: "Hero Premium 3D",
    url: "/assets/hero-premium.webp",
    folder: "Homepage",
    format: "webp",
  },
  {
    id: "m-hero-db",
    title: "Hero Database & Cloud",
    url: "/assets/hero-database-cloud.webp",
    folder: "Homepage",
    format: "webp",
  },
  {
    id: "m-div-db",
    title: "Database Performance 3D",
    url: "/assets/service-performance.webp",
    folder: "Database Engineering",
    format: "webp",
  },
  {
    id: "m-div-sec",
    title: "Data Security 3D",
    url: "/assets/service-security.webp",
    folder: "Database Engineering",
    format: "webp",
  },
  {
    id: "m-div-sup",
    title: "DBA Support 3D",
    url: "/assets/service-support.webp",
    folder: "Database Engineering",
    format: "webp",
  },
  {
    id: "m-div-cloud",
    title: "Cloud Solutions 3D",
    url: "/assets/service-cloud.webp",
    folder: "Cloud Solutions",
    format: "webp",
  },
  {
    id: "m-div-ai",
    title: "AI & Automation Division 3D",
    url: "/assets/division-ai-automation.webp",
    folder: "AI and Business Automation",
    format: "webp",
  },
  {
    id: "m-div-sw",
    title: "Software & Apps Division 3D",
    url: "/assets/division-software-apps.webp",
    folder: "Software and Applications",
    format: "webp",
  },
  {
    id: "m-div-growth",
    title: "Growth & Creative Division 3D",
    url: "/assets/division-growth-creative.webp",
    folder: "Business Growth and Creative",
    format: "webp",
  },
  {
    id: "m-ai-1",
    title: "AI Agentic Workflows 3D",
    url: "/assets/ai-agentic-workflows.webp",
    folder: "AI and Business Automation",
    format: "webp",
  },
  {
    id: "m-ai-2",
    title: "AI RAG Knowledge 3D",
    url: "/assets/ai-rag-knowledge.webp",
    folder: "AI and Business Automation",
    format: "webp",
  },
  {
    id: "m-ai-3",
    title: "AI Document Processing 3D",
    url: "/assets/ai-document-processing.webp",
    folder: "AI and Business Automation",
    format: "webp",
  },
  {
    id: "m-ai-4",
    title: "AI Customer Ops 3D",
    url: "/assets/ai-customer-ops.webp",
    folder: "AI and Business Automation",
    format: "webp",
  },
  {
    id: "m-ai-5",
    title: "AI Process Orchestration 3D",
    url: "/assets/ai-process-orchestration.webp",
    folder: "AI and Business Automation",
    format: "webp",
  },
  {
    id: "m-ai-6",
    title: "AI LLM Evaluation 3D",
    url: "/assets/ai-llm-evaluation.webp",
    folder: "AI and Business Automation",
    format: "webp",
  },
  {
    id: "m-ai-7",
    title: "AI Observability & Governance 3D",
    url: "/assets/ai-observability-governance.webp",
    folder: "AI and Business Automation",
    format: "webp",
  },
  {
    id: "m-proc-1",
    title: "Process Discover 3D",
    url: "/assets/process-discover.webp",
    folder: "About and Team",
    format: "webp",
  },
  {
    id: "m-proc-2",
    title: "Process Plan 3D",
    url: "/assets/process-plan.webp",
    folder: "About and Team",
    format: "webp",
  },
  {
    id: "m-proc-3",
    title: "Process Deliver 3D",
    url: "/assets/process-deliver.webp",
    folder: "About and Team",
    format: "webp",
  },
  {
    id: "m-proc-4",
    title: "Process Support 3D",
    url: "/assets/process-support.webp",
    folder: "About and Team",
    format: "webp",
  },
  {
    id: "m-case-hc",
    title: "Case Healthcare 3D",
    url: "/assets/case-healthcare.webp",
    folder: "Case Studies",
    format: "webp",
  },
  {
    id: "m-case-fin",
    title: "Case Finance 3D",
    url: "/assets/case-finance.webp",
    folder: "Case Studies",
    format: "webp",
  },
  {
    id: "m-case-ret",
    title: "Case Retail 3D",
    url: "/assets/case-retail.webp",
    folder: "Case Studies",
    format: "webp",
  },
  {
    id: "m-hero-alpha-db",
    title: "Hero Alpha — Database Engineering",
    url: "/assets/service-performance-alpha.webp",
    folder: "Homepage",
    format: "webp",
  },
  {
    id: "m-hero-alpha-cloud",
    title: "Hero Alpha — Cloud Solutions",
    url: "/assets/service-cloud-alpha.webp",
    folder: "Homepage",
    format: "webp",
  },
  {
    id: "m-hero-alpha-ai",
    title: "Hero Alpha — AI & Automation",
    url: "/assets/division-ai-automation-alpha.webp",
    folder: "Homepage",
    format: "webp",
  },
  {
    id: "m-hero-alpha-sw",
    title: "Hero Alpha — Software & Apps",
    url: "/assets/division-software-apps-alpha.webp",
    folder: "Homepage",
    format: "webp",
  },
  {
    id: "m-hero-alpha-growth",
    title: "Hero Alpha — Growth & Creative",
    url: "/assets/division-growth-creative-alpha.webp",
    folder: "Homepage",
    format: "webp",
  },
  {
    id: "m-svc-insights",
    title: "Reporting & Insights 3D",
    url: "/assets/service-insights.webp",
    folder: "Database Engineering",
    format: "webp",
  },
  {
    id: "m-dba-banner",
    title: "DBA Support Banner 3D",
    url: "/assets/dba-support-banner.webp",
    folder: "Database Engineering",
    format: "webp",
  },
];

/** Protect referenced media assets from accidental deletion. */
export function findMediaReferences(
  assetUrl: string,
  references: Array<{ location: string; url: string | undefined | null }>,
): string[] {
  const target = assetUrl.trim();
  if (!target) return [];
  return references.filter((r) => (r.url ?? "").trim() === target).map((r) => r.location);
}
