export const images = {
  servers: "/assets/enterprise-servers.jpg",
  office: "/assets/enterprise-architecture.jpg",
  hero: "/assets/hero-database-cloud.jpg",
  support: "/assets/dba-support-banner.jpg",
  "case-healthcare": "/assets/case-healthcare.jpg",
  "case-finance": "/assets/case-finance.jpg",
  "case-retail": "/assets/case-retail.jpg",
  michael: "/assets/avatar-michael.svg",
  emily: "/assets/avatar-emily.svg",
  robert: "/assets/avatar-robert.svg",
} as const;

export const serviceAssets: Record<string, { src: string; alt: string }> = {
  "database-performance": {
    src: "/assets/service-performance.jpg",
    alt: "3D lavender database cylinders with performance speedometer and optimization rings",
  },
  "data-security": {
    src: "/assets/service-security.jpg",
    alt: "3D database cylinders protected by a translucent purple glass shield and padlock",
  },
  "reporting-insights": {
    src: "/assets/service-insights.jpg",
    alt: "3D floating analytics dashboard with lavender bar charts and line graphs",
  },
  "cloud-readiness": {
    src: "/assets/service-cloud.jpg",
    alt: "3D lavender cloud connected to database cylinders with data transfer arrows",
  },
  "ongoing-dba-support": {
    src: "/assets/service-support.jpg",
    alt: "3D server rack with monitoring laptop, support headset, and maintenance gear",
  },
  "ai-agentic-workflow-engineering": {
    src: "/assets/ai-agentic-workflows.webp",
    alt: "3D isometric illustration of agentic AI workflow engineering and human-in-the-loop approvals",
  },
  "agentic-workflow-engineering": {
    src: "/assets/ai-agentic-workflows.webp",
    alt: "3D isometric illustration of agentic AI workflow engineering and human-in-the-loop approvals",
  },
  "ai-enterprise-knowledge-intelligence": {
    src: "/assets/ai-rag-knowledge.webp",
    alt: "3D isometric illustration of enterprise RAG knowledge intelligence and semantic retrieval",
  },
  "enterprise-knowledge-intelligence": {
    src: "/assets/ai-rag-knowledge.webp",
    alt: "3D isometric illustration of enterprise RAG knowledge intelligence and semantic retrieval",
  },
  "ai-intelligent-document-processing": {
    src: "/assets/ai-document-processing.webp",
    alt: "3D isometric illustration of intelligent document processing and OCR data extraction",
  },
  "intelligent-document-processing": {
    src: "/assets/ai-document-processing.webp",
    alt: "3D isometric illustration of intelligent document processing and OCR data extraction",
  },
  "ai-customer-operations": {
    src: "/assets/ai-customer-ops.webp",
    alt: "3D isometric illustration of AI-powered customer operations and ticket orchestration",
  },
  "ai-business-process-orchestration": {
    src: "/assets/ai-process-orchestration.webp",
    alt: "3D isometric illustration of business process orchestration connecting CRM, ERP, and APIs",
  },
  "business-process-orchestration": {
    src: "/assets/ai-process-orchestration.webp",
    alt: "3D isometric illustration of business process orchestration connecting CRM, ERP, and APIs",
  },
  "ai-llm-integration-evaluation": {
    src: "/assets/ai-llm-evaluation.webp",
    alt: "3D isometric illustration of LLM integration, evaluation pipelines, and quality controls",
  },
  "llm-integration-evaluation": {
    src: "/assets/ai-llm-evaluation.webp",
    alt: "3D isometric illustration of LLM integration, evaluation pipelines, and quality controls",
  },
  "ai-observability-governance": {
    src: "/assets/ai-observability-governance.webp",
    alt: "3D isometric illustration of AI observability, cost tracking, and governance dashboards",
  },
};

export const solutionAssets: Record<string, { src: string; alt: string }> = {
  "database-management": {
    src: "/assets/enterprise-servers.jpg",
    alt: "Enterprise database cluster and managed infrastructure",
  },
  "cloud-migration": {
    src: "/assets/service-cloud.jpg",
    alt: "Cloud migration architecture connecting database cylinders to cloud nodes",
  },
  "data-security": {
    src: "/assets/service-security.jpg",
    alt: "Protected database cylinders with translucent security shield and padlock",
  },
  "database-modernization": {
    src: "/assets/hero-database-cloud.jpg",
    alt: "Modernized cloud-native database platform and data pipelines",
  },
  "performance-optimization": {
    src: "/assets/service-performance.jpg",
    alt: "Database performance tuning and latency optimization visual",
  },
  "business-intelligence": {
    src: "/assets/service-insights.jpg",
    alt: "Business intelligence dashboard with analytics charts and KPI models",
  },
};

export const processAssets: Record<string, { src: string; alt: string }> = {
  Discover: {
    src: "/assets/process-discover.jpg",
    alt: "3D lavender magnifying glass illustration on a circular pedestal",
  },
  Plan: {
    src: "/assets/process-plan.jpg",
    alt: "3D lavender clipboard and roadmap illustration on a circular pedestal",
  },
  Deliver: {
    src: "/assets/process-deliver.jpg",
    alt: "3D lavender precision gears and infrastructure layers on a circular pedestal",
  },
  Support: {
    src: "/assets/process-support.jpg",
    alt: "3D lavender support headset illustration on a circular pedestal",
  },
};

const OPTIMIZED_ASSET_STEMS = new Set([
  "ai-agentic-workflows",
  "ai-customer-ops",
  "ai-document-processing",
  "ai-llm-evaluation",
  "ai-observability-governance",
  "ai-process-orchestration",
  "ai-rag-knowledge",
  "case-finance",
  "case-healthcare",
  "case-retail",
  "dba-support-banner",
  "division-ai-automation",
  "division-growth-creative",
  "division-software-apps",
  "enterprise-architecture",
  "enterprise-servers",
  "hero-database-cloud",
  "hero-premium",
  "process-deliver",
  "process-discover",
  "process-plan",
  "process-support",
  "service-cloud",
  "service-insights",
  "service-performance",
  "service-security",
  "service-support",
]);

export function getResponsiveImageProps(
  rawSrc: string,
  options: { priority?: boolean; sizes?: string } = {},
) {
  const match = /^\/assets\/([a-z0-9-]+)\.(png|jpe?g)$/i.exec(rawSrc.trim());
  if (!match) {
    return {
      src: rawSrc,
      ...(options.priority
        ? { fetchPriority: "high" as const, decoding: "sync" as const }
        : { loading: "lazy" as const, decoding: "async" as const }),
    };
  }
  const stem = match[1]!;
  if (!OPTIMIZED_ASSET_STEMS.has(stem)) {
    return {
      src: rawSrc,
      ...(options.priority
        ? { fetchPriority: "high" as const, decoding: "sync" as const }
        : { loading: "lazy" as const, decoding: "async" as const }),
    };
  }
  const isHero = stem.startsWith("hero-");
  const smWidth = isHero ? 640 : 480;
  const lgWidth = isHero ? 1280 : 960;
  return {
    src: `/assets/${stem}.webp`,
    srcSet: `/assets/${stem}-sm.webp ${smWidth}w, /assets/${stem}.webp ${lgWidth}w`,
    sizes:
      options.sizes ??
      (isHero ? "(max-width: 900px) 92vw, 620px" : "(max-width: 768px) 92vw, 420px"),
    ...(options.priority
      ? { fetchPriority: "high" as const, decoding: "sync" as const }
      : { loading: "lazy" as const, decoding: "async" as const }),
  };
}

export function DemoImage({
  name,
  alt,
  className = "",
  priority = false,
}: {
  name: string;
  alt: string;
  className?: string;
  priority?: boolean;
}) {
  const rawSrc = (images as Record<string, string>)[name] ?? name;
  const imgProps = getResponsiveImageProps(rawSrc, { priority });
  return (
    <img
      {...imgProps}
      alt={alt}
      width={name === "servers" || name === "hero" ? 1536 : 1408}
      height={name === "servers" || name === "hero" ? 1024 : 768}
      className={className}
    />
  );
}
