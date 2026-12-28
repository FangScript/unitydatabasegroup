import { AI_SERVICES } from "./ai-services";

export type ServiceDetail = {
  slug: string;
  title: string;
  short: string;
  description: string;
  longDescription: string;
  icon: string;
  category: string;
  benefits: string[];
  howItWorks: { title: string; detail: string }[];
};

export const services: ServiceDetail[] = [
  {
    slug: "database-performance",
    title: "Database Performance",
    short: "Faster queries. Stronger foundations.",
    description:
      "Identify and resolve bottlenecks, optimize queries and ensure highly reliable databases.",
    longDescription:
      "Slow queries, lock contention, and misconfigured indexes quietly drain engineering velocity and customer trust. Our performance specialists profile your production workloads end-to-end—from execution plans and memory allocation to storage I/O—to deliver measurable latency reductions without disruptive rewrites.",
    icon: "database",
    category: "Database",
    benefits: [
      "Reduce query latency and eliminate costly CPU/I/O bottlenecks",
      "Resolve deadlocks, blocking chains, and connection pool exhaustion",
      "Right-size indexing, partitioning, and caching strategies",
      "Extend the lifespan and ROI of your existing infrastructure",
      "Establish baseline telemetry so regressions are caught early",
    ],
    howItWorks: [
      {
        title: "Workload Profiling",
        detail:
          "Capture wait statistics, top resource-consuming queries, and execution plans under real load.",
      },
      {
        title: "Targeted Tuning",
        detail:
          "Refactor high-impact queries, redesign indexes, and tune engine memory and concurrency settings.",
      },
      {
        title: "Load Validation",
        detail:
          "Benchmark before-and-after throughput and P95/P99 latency to verify production readiness.",
      },
      {
        title: "Guardrail Handover",
        detail:
          "Deliver automated alerts, runbooks, and query review guidelines for your engineering team.",
      },
    ],
  },
  {
    slug: "data-security",
    title: "Data Security",
    short: "Confidence in every layer of your data.",
    description:
      "Strengthen data protection, access control and compliance with industry best practices.",
    longDescription:
      "Critical business and customer records require defense-in-depth at the database layer—not just perimeter firewalls. We harden access governance, encryption at rest and in transit, auditing, and backup immutability so your platforms meet strict security and regulatory standards.",
    icon: "shield",
    category: "Security",
    benefits: [
      "Enforce least-privilege role-based access control (RBAC) across environments",
      "Implement TLS in transit, TDE/envelope encryption at rest, and key rotation",
      "Enable tamper-evident audit logging for sensitive tables and admin actions",
      "Build a practical compliance roadmap for HIPAA, SOC 2, and PCI-DSS",
      "Verify disaster recovery with encrypted, tested restore drills",
    ],
    howItWorks: [
      {
        title: "Security Posture Audit",
        detail:
          "Inventory privileged accounts, unencrypted paths, public endpoints, and patch gaps.",
      },
      {
        title: "Access & Encryption Hardening",
        detail:
          "Apply least-privilege roles, rotate secrets, and enforce end-to-end encryption policies.",
      },
      {
        title: "Audit & Anomaly Monitoring",
        detail:
          "Configure centralized audit trails and real-time alerts for unusual query or schema activity.",
      },
      {
        title: "Compliance Documentation",
        detail:
          "Provide clear evidence artifacts, recovery verification, and ongoing governance checklists.",
      },
    ],
  },
  {
    slug: "reporting-insights",
    title: "Reporting & Insights",
    short: "Clearer data. Smarter decisions.",
    description:
      "Turn data into clear, actionable insights with reliable reporting and analytics solutions.",
    longDescription:
      "When teams pull numbers from disconnected spreadsheets and slow transactional replicas, leadership loses confidence in reporting. We design clean data models, automated ETL/ELT pipelines, and governed analytics layers so every department works from a single, fast source of truth.",
    icon: "chart",
    category: "Analytics",
    benefits: [
      "Unify fragmented operational databases into a single trusted model",
      "Offload heavy analytical queries from latency-sensitive OLTP workloads",
      "Accelerate executive dashboards and scheduled operational reports",
      "Standardize KPI definitions so finance, ops, and product stay aligned",
      "Improve data freshness with resilient, observable ingestion pipelines",
    ],
    howItWorks: [
      {
        title: "KPI & Source Mapping",
        detail:
          "Align with stakeholders on critical metrics and audit the underlying source schemas.",
      },
      {
        title: "Pipeline & Warehouse Design",
        detail:
          "Build incremental replication and dimensional models optimized for analytical queries.",
      },
      {
        title: "Data Quality Checks",
        detail: "Add automated reconciliation, freshness alerts, and row-count validation gates.",
      },
      {
        title: "Dashboard Enablement",
        detail: "Connect BI tools cleanly and train analysts on self-service reporting patterns.",
      },
    ],
  },
  {
    slug: "cloud-readiness",
    title: "Cloud Readiness",
    short: "Your next chapter starts in the cloud.",
    description:
      "Assess, plan and execute cloud migration for greater scalability, availability and cost efficiency.",
    longDescription:
      "Moving mission-critical databases to AWS, Microsoft Azure, or Google Cloud requires more than lift-and-shift. We evaluate application dependencies, licensing, high-availability targets, and cloud cost models to execute predictable, low-downtime migrations.",
    icon: "cloud",
    category: "Cloud",
    benefits: [
      "Understand cloud migration readiness, risks, and total cost of ownership",
      "Choose the right managed service (RDS, Azure SQL, Cloud SQL) or IaaS topology",
      "Minimize cutover downtime with change-data-capture (CDC) replication",
      "Design multi-AZ high availability and automated failover from day one",
      "Avoid post-migration cloud bill surprises with right-sized compute and storage",
    ],
    howItWorks: [
      {
        title: "Readiness & TCO Assessment",
        detail: "Analyze schema compatibility, dependencies, licensing, and projected cloud spend.",
      },
      {
        title: "Target Architecture Blueprint",
        detail:
          "Design networking, VPC peering, IAM roles, backup retention, and HA/DR topologies.",
      },
      {
        title: "Staged Migration & Cutover",
        detail:
          "Replicate data continuously, run parallel validation, and execute a rehearsed cutover.",
      },
      {
        title: "Post-Migration Optimization",
        detail:
          "Fine-tune instance sizing, read replicas, and cost alerts during the first 30 days.",
      },
    ],
  },
  {
    slug: "ongoing-dba-support",
    title: "Ongoing DBA Support",
    short: "Always looking ahead. Always supporting you.",
    description:
      "Reliable, proactive database management to keep your systems running at their best.",
    longDescription:
      "Your internal engineering team shouldn't have to wake up at 2 AM for replication lag, failed backups, or emergency patching. Unity acts as an extension of your team—delivering proactive monitoring, routine maintenance, capacity planning, and senior DBA escalation whenever you need it.",
    icon: "support",
    category: "Support",
    benefits: [
      "Proactive 24/7 health monitoring, index maintenance, and patch management",
      "Verified backup integrity and regular point-in-time recovery testing",
      "Rapid root-cause analysis when incidents or traffic spikes occur",
      "Capacity forecasting so storage and compute scale ahead of demand",
      "Direct access to senior SQL Server, Oracle, PostgreSQL, and MySQL DBAs",
    ],
    howItWorks: [
      {
        title: "Environment Onboarding",
        detail:
          "Document topology, configure non-intrusive telemetry, and verify backup/DR baselines.",
      },
      {
        title: "Proactive Maintenance",
        detail:
          "Automate health checks, patching windows, bloat/fragmentation cleanup, and vacuuming.",
      },
      {
        title: "Continuous Incident Response",
        detail:
          "Triage alerts quickly, resolve locking or replication issues, and prevent repeat incidents.",
      },
      {
        title: "Quarterly Architecture Reviews",
        detail:
          "Review growth trends, cost efficiency, and upcoming schema or release plans together.",
      },
    ],
  },
];

export type SolutionDetail = {
  slug: string;
  title: string;
  description: string;
  longDescription: string;
  icon: string;
  benefits: string[];
  howItWorks: { title: string; detail: string }[];
};

export const solutions: SolutionDetail[] = [
  {
    slug: "database-management",
    title: "Database Management",
    description: "Keep your critical systems healthy, available and ready for growth.",
    longDescription:
      "Mission-critical applications depend on predictable database uptime. Our Database Management solution combines automated observability, disciplined change control, and senior DBA stewardship across on-premises and cloud-hosted engines.",
    icon: "database",
    benefits: [
      "99.9%+ availability targets backed by proactive health checks",
      "Standardized backup, restore, and failover verification",
      "Predictable schema deployment and maintenance workflows",
      "Reduced operational burden on application developers",
    ],
    howItWorks: [
      {
        title: "Baseline & Inventory",
        detail: "Map every production and staging instance, version, and SLA requirement.",
      },
      {
        title: "Observability & Alerts",
        detail:
          "Deploy actionable thresholds for latency, disk growth, replication lag, and locks.",
      },
      {
        title: "Managed Operations",
        detail: "Execute routine patching, capacity tuning, and quarterly recovery drills.",
      },
    ],
  },
  {
    slug: "cloud-migration",
    title: "Cloud Migration",
    description: "Move to the cloud with a clear strategy and a carefully managed transition.",
    longDescription:
      "Whether consolidating aging data centers or re-platforming to managed cloud databases on AWS, Azure, or GCP, we eliminate guesswork with phased migration plans, zero-data-loss replication, and rehearsed cutover windows.",
    icon: "cloud",
    benefits: [
      "Near-zero downtime cutovers using continuous CDC replication",
      "Validated schema, stored-procedure, and character-set compatibility",
      "Multi-region resilience and automated cloud backup policies",
      "Clear FinOps governance to prevent over-provisioned cloud spend",
    ],
    howItWorks: [
      {
        title: "Discovery & Sizing",
        detail: "Benchmark current IOPS, memory, and throughput to right-size target cloud tiers.",
      },
      {
        title: "Dry-Run Rehearsal",
        detail:
          "Execute full test migrations in staging to validate data integrity and cutover timing.",
      },
      {
        title: "Production Cutover",
        detail:
          "Switch traffic smoothly with rollback safeguards and post-cutover performance tuning.",
      },
    ],
  },
  {
    slug: "data-security",
    title: "Data Security",
    description: "Protect your most valuable asset with security built into every layer.",
    longDescription:
      "Protect sensitive customer, healthcare, and financial records against unauthorized access and misconfiguration. We embed encryption, least-privilege identity controls, and continuous auditing directly into your database architecture.",
    icon: "shield",
    benefits: [
      "Eliminate shared admin credentials and over-permissive service accounts",
      "Protect data at rest and in motion with modern cipher standards",
      "Maintain audit-ready access logs for security and compliance reviews",
      "Harden backup snapshots against accidental deletion or ransomware",
    ],
    howItWorks: [
      {
        title: "Risk & Privilege Review",
        detail: "Identify exposed ports, stale accounts, and unencrypted data stores.",
      },
      {
        title: "Policy Implementation",
        detail: "Roll out RBAC, TLS enforcement, secret rotation, and row/column masking.",
      },
      {
        title: "Continuous Assurance",
        detail: "Automate drift detection and periodic access recertification.",
      },
    ],
  },
  {
    slug: "database-modernization",
    title: "Database Modernization",
    description: "Transform legacy systems into a flexible, future-ready data platform.",
    longDescription:
      "Legacy monolithic databases and end-of-life engines slow down product releases and inflate licensing costs. We help you modernize schemas, decouple tightly bound workloads, and transition smoothly to modern open-source or cloud-native engines.",
    icon: "layers",
    benefits: [
      "Reduce expensive proprietary licensing and hardware lock-in",
      "Decompose monolithic schemas into clean, maintainable domain boundaries",
      "Enable modern CI/CD database migrations and automated testing",
      "Unlock horizontal read scaling and cloud-native resilience",
    ],
    howItWorks: [
      {
        title: "Legacy Dependency Mapping",
        detail: "Trace application queries, triggers, and ETL jobs coupled to legacy schemas.",
      },
      {
        title: "Incremental Modernization",
        detail: "Introduce abstraction layers and migrate workloads in low-risk phases.",
      },
      {
        title: "Cloud-Native Enablement",
        detail: "Adopt managed services, read replicas, and automated schema pipelines.",
      },
    ],
  },
  {
    slug: "performance-optimization",
    title: "Performance Optimization",
    description: "Remove operational friction and unlock the potential of your infrastructure.",
    longDescription:
      "Before spending more on larger database instances, unlock the capacity already sitting in your hardware. Our deep query, index, and configuration tuning consistently cuts response times and extends infrastructure headroom.",
    icon: "chart",
    benefits: [
      "Accelerate customer-facing APIs and checkout/reporting workflows",
      "Cut database CPU utilization and defer costly hardware upgrades",
      "Eliminate timeout errors during peak business hours",
      "Equip developers with clear indexing and query-writing standards",
    ],
    howItWorks: [
      {
        title: "Bottleneck Diagnostics",
        detail: "Pinpoint top wait events, missing indexes, and inefficient ORM-generated SQL.",
      },
      {
        title: "Query & Index Refactoring",
        detail: "Rewrite slow joins, add covering indexes, and tune vacuum/statistics jobs.",
      },
      {
        title: "Sustained Monitoring",
        detail: "Track P95 query latency and alert on plan regressions after releases.",
      },
    ],
  },
  {
    slug: "business-intelligence",
    title: "Business Intelligence",
    description: "Give your teams the clarity to make better, faster business decisions.",
    longDescription:
      "Turn raw transactional records into trustworthy executive and operational visibility. We architect clean reporting layers, governed metrics, and automated pipelines that deliver timely insights without slowing down production apps.",
    icon: "chart",
    benefits: [
      "Consolidate multi-system data into one consistent analytics layer",
      "Deliver sub-second dashboard filtering for leadership and ops teams",
      "Eliminate manual CSV exports and fragile reporting scripts",
      "Ensure metric accuracy with automated data quality validation",
    ],
    howItWorks: [
      {
        title: "Reporting Discovery",
        detail: "Define core business KPIs, grain, and refresh cadence with key stakeholders.",
      },
      {
        title: "Dimensional Modeling",
        detail: "Structure clean star schemas and pre-aggregated summary tables.",
      },
      {
        title: "Governed BI Rollout",
        detail: "Connect visualization tools with role-based access and automated refresh alerts.",
      },
    ],
  },
];
export type Collection =
  | "pages"
  | "services"
  | "testimonials"
  | "partners"
  | "case-studies"
  | "blog-posts"
  | "careers"
  | "applications"
  | "trainings"
  | "certificates"
  | "media"
  | "knowledge"
  | "leads"
  | "users";
export type MediaVariantMeta = {
  webpUrl: string;
  mobileUrl: string;
  width?: number | undefined;
  height?: number | undefined;
  mobileWidth?: number | undefined;
  mobileHeight?: number | undefined;
};

export type DemoRecord = {
  id: string;
  title: string;
  subtitle: string;
  category: string;
  status: string;
  content: string;
  date: string;
  image: string;
  email: string;
  role: string;
  source: string;
  aiScore?: number | undefined;
  aiReason?: string | undefined;
  mediaVariants?: MediaVariantMeta | undefined;
};
export const record = (id: string, title: string, extra: Partial<DemoRecord> = {}): DemoRecord => ({
  id,
  title,
  subtitle: "",
  category: "",
  status: "Published",
  content: "",
  date: "Dec 6, 2026",
  image: "",
  email: "",
  role: "",
  source: "",
  ...extra,
});
export type CaseStudyBreakdown = {
  problem: string;
  solution: string;
  result: string;
  metrics: { value: string; label: string }[];
};

export const caseStudyDetails: Record<string, CaseStudyBreakdown> = {
  "healthcare-modernization": {
    problem:
      "A regional healthcare network ran patient scheduling and clinical reporting on fragmented legacy SQL Server instances, causing 12-second query spikes and overnight batch delays.",
    solution:
      "Unity consolidated three siloed databases onto a high-availability architecture, refactored slow reporting joins, and introduced indexed read replicas for clinical analytics.",
    result:
      "Query latency dropped by 74%, overnight batch windows shrank from 4 hours to 22 minutes, and clinicians gained reliable real-time scheduling visibility.",
    metrics: [
      { value: "74%", label: "Faster Queries" },
      { value: "99.98%", label: "System Uptime" },
      { value: "22 min", label: "Batch Window" },
    ],
  },
  "financial-data-security": {
    problem:
      "A growing financial services firm faced audit findings around shared database credentials, unencrypted internal replicas, and inconsistent access logging ahead of SOC 2 review.",
    solution:
      "We implemented least-privilege RBAC, enforced TLS and envelope encryption at rest, centralized tamper-evident audit trails, and automated encrypted restore verification.",
    result:
      "The firm passed its security audit with zero critical database findings and cut manual access-review effort by 60%.",
    metrics: [
      { value: "0", label: "Critical Findings" },
      { value: "100%", label: "Encrypted Paths" },
      { value: "60%", label: "Less Audit Effort" },
    ],
  },
  "retail-cloud-migration": {
    problem:
      "An expanding multi-channel retailer outgrew on-premises PostgreSQL hardware, experiencing checkout slowdowns during seasonal peaks and delayed inventory reporting.",
    solution:
      "Unity architected a phased AWS cloud migration using continuous CDC replication for a near-zero-downtime cutover, plus auto-scaling read replicas for BI dashboards.",
    result:
      "Peak checkout throughput scaled 3x with sub-50ms p95 query times, and executive inventory reporting moved from daily batch exports to near real-time.",
    metrics: [
      { value: "3x", label: "Peak Throughput" },
      { value: "<50ms", label: "P95 Query Time" },
      { value: "99.95%", label: "Peak Availability" },
    ],
  },
  "executive-reporting-analytics": {
    problem:
      "Leadership teams waited days for manually stitched spreadsheet exports across finance, operations, and regional sales databases.",
    solution:
      "Unity built a governed semantic layer with automated incremental SQL pipelines and interactive executive KPI dashboards backed by read replicas.",
    result:
      "Weekly reporting prep dropped by 85%, delivering near real-time margin and inventory visibility across all business units.",
    metrics: [
      { value: "85%", label: "Faster Reporting" },
      { value: "Real-time", label: "KPI Visibility" },
      { value: "100%", label: "Single Source" },
    ],
  },
  "proactive-dba-reliability": {
    problem:
      "A B2B SaaS platform faced recurring weekend alerts, unverified backup restores, and rising on-call burnout across production PostgreSQL clusters.",
    solution:
      "Unity delivered ongoing DBA stewardship with proactive index maintenance, automated backup restore drills, capacity forecasting, and SLA monitoring.",
    result:
      "Unplanned downtime fell by 92% and mean time to recovery dropped below 10 minutes with verified monthly restore checks.",
    metrics: [
      { value: "92%", label: "Less Downtime" },
      { value: "<10 min", label: "Mean Recovery" },
      { value: "99.99%", label: "Cluster Uptime" },
    ],
  },
  "ai-agentic-approvals": {
    problem:
      "Procurement and operations teams spent 30+ hours weekly routing multi-step vendor approvals manually across email, spreadsheets, and ERP screens.",
    solution:
      "Unity engineered tool-enabled agentic workflows with state persistence, retry logic, RBAC permissions, audit trails, and human-in-the-loop approval gates.",
    result:
      "Approval cycle times fell by 68% while maintaining complete compliance visibility and human sign-off on high-value decisions.",
    metrics: [
      { value: "68%", label: "Faster Approvals" },
      { value: "100%", label: "Audit Trail" },
      { value: "30 hrs/wk", label: "Saved Time" },
    ],
  },
  "enterprise-rag-knowledge": {
    problem:
      "Engineers and support analysts wasted hours searching across scattered PDFs, wikis, tickets, and internal database documentation.",
    solution:
      "Unity delivered a permission-aware RAG knowledge platform with hybrid semantic search, automated sync pipelines, source citations, and retrieval evals.",
    result:
      "Teams answered internal policy and technical questions 4x faster with verifiable source citations and zero cross-team data leaks.",
    metrics: [
      { value: "4x", label: "Faster Answers" },
      { value: "94%", label: "Citation Accuracy" },
      { value: "0", label: "Access Leaks" },
    ],
  },
  "automated-document-intelligence": {
    problem:
      "Accounts payable teams manually keyed thousands of invoices, purchase orders, and contracts each month with recurring data-entry errors.",
    solution:
      "Unity implemented an intelligent document processing pipeline combining OCR, structured JSON extraction, field validation, and ERP ingestion.",
    result:
      "Manual data entry fell by 80% and exception handling became instantaneous with confidence-scored human review queues.",
    metrics: [
      { value: "80%", label: "Less Data Entry" },
      { value: "98.2%", label: "Field Accuracy" },
      { value: "5x", label: "Throughput Gain" },
    ],
  },
  "ai-customer-support-ops": {
    problem:
      "Growing inbound support volume overwhelmed frontline staff with repetitive status inquiries, delaying complex escalations.",
    solution:
      "Unity built AI-powered customer operations assistants with ticket classification, automated routing, RAG grounding, and seamless human handoff.",
    result:
      "First-response time dropped by 76% and 58% of routine inquiries were resolved automatically while complex issues reached specialists faster.",
    metrics: [
      { value: "76%", label: "Faster Response" },
      { value: "58%", label: "Auto-Resolved" },
      { value: "4.8/5", label: "CSAT Score" },
    ],
  },
  "connected-business-orchestration": {
    problem:
      "Disconnected CRM, ERP, billing, and messaging tools forced staff to copy customer updates across five platforms daily.",
    solution:
      "Unity architected event-driven business process orchestration connecting APIs, webhooks, databases, and email with dead-letter retry monitoring.",
    result:
      "Cross-system sync delays vanished, eliminating duplicate entries and giving operations live visibility into every customer handoff.",
    metrics: [
      { value: "0", label: "Duplicate Records" },
      { value: "99.9%", label: "Sync Reliability" },
      { value: "25 hrs/wk", label: "Ops Saved" },
    ],
  },
  "llm-evaluation-production": {
    problem:
      "An internal AI prototype produced inconsistent answers, unpredictable token spend, and occasional hallucinations blocking production launch.",
    solution:
      "Unity integrated structured LLM evaluation suites, prompt versioning, latency/cost routing, fallback guardrails, and regression testing pipelines.",
    result:
      "Response reliability rose from 71% to 96% while cutting monthly inference costs by 42% ahead of enterprise rollout.",
    metrics: [
      { value: "96%", label: "Eval Reliability" },
      { value: "42%", label: "Lower AI Cost" },
      { value: "2.1x", label: "Faster Latency" },
    ],
  },
  "ai-governance-observability": {
    problem:
      "Multiple departments deployed AI tools without centralized usage visibility, cost attribution, error alerts, or PII safety controls.",
    solution:
      "Unity deployed AI observability and governance dashboards tracking token spend, error rates, latency SLOs, prompt audits, and policy controls.",
    result:
      "Leadership gained full department-level cost visibility and enforced practical compliance guardrails across every production AI workflow.",
    metrics: [
      { value: "100%", label: "Spend Visibility" },
      { value: "38%", label: "Waste Reduced" },
      { value: "<1 min", label: "Alert Response" },
    ],
  },
};

export const caseStudies = [
  record("healthcare-modernization", "Database Modernization for a Healthcare Provider", {
    category: "Healthcare",
    subtitle: "A healthier foundation for critical care.",
    content:
      "Query latency dropped by 74%, overnight batch windows shrank from 4 hours to 22 minutes, and clinicians gained reliable real-time scheduling visibility.",
    image: "case-healthcare",
    role: "74% faster queries · 99.98% uptime",
  }),
  record("financial-data-security", "A More Secure Data Platform for Financial Services", {
    category: "Financial Services",
    subtitle: "Confidence built into every transaction.",
    content:
      "The firm passed its security audit with zero critical database findings and cut manual access-review effort by 60%.",
    image: "case-finance",
    role: "Zero critical findings · 100% encrypted",
  }),
  record("retail-cloud-migration", "Cloud-Ready Growth for an Expanding Retail Business", {
    category: "Retail",
    subtitle: "Built to scale with every new opportunity.",
    content:
      "Peak checkout throughput scaled 3x with sub-50ms p95 query times, and executive inventory reporting moved from daily batch exports to near real-time.",
    image: "case-retail",
    role: "3x peak throughput · <50ms p95 latency",
  }),
  record("executive-reporting-analytics", "Real-Time Reporting & BI for Multi-Site Operations", {
    category: "Reporting & Insights",
    subtitle: "Unified KPIs without spreadsheet bottlenecks.",
    content:
      "Automated SQL pipelines and executive KPI dashboards reduced weekly reporting prep by 85% across finance and regional sales.",
    image: "/assets/service-insights.webp",
    role: "85% faster reporting · Single source of truth",
  }),
  record("proactive-dba-reliability", "Zero-Stress DBA Stewardship for a Scaling SaaS Platform", {
    category: "Ongoing DBA Support",
    subtitle: "Proactive reliability without on-call burnout.",
    content:
      "Unplanned downtime fell by 92% and mean recovery dropped below 10 minutes with verified monthly backup restore drills.",
    image: "/assets/service-support.webp",
    role: "92% less downtime · 99.99% uptime",
  }),
  record("ai-agentic-approvals", "Agentic Workflow Automation for Enterprise Procurement", {
    category: "Agentic Workflow Engineering",
    subtitle: "Intelligent approvals with full human oversight.",
    content:
      "Tool-enabled AI workflows cut approval cycle times by 68% with full RBAC permissions, state retries, and audit trails.",
    image: "/assets/ai-agentic-workflows.webp",
    role: "68% faster approvals · 30 hrs/wk saved",
  }),
  record(
    "enterprise-rag-knowledge",
    "Enterprise Knowledge Intelligence (RAG) for Technical Teams",
    {
      category: "Enterprise Knowledge (RAG)",
      subtitle: "Grounded answers with verifiable citations.",
      content:
        "Permission-aware hybrid search helped teams answer internal technical questions 4x faster with 94% citation accuracy.",
      image: "/assets/ai-rag-knowledge.webp",
      role: "4x faster answers · 0 access leaks",
    },
  ),
  record(
    "automated-document-intelligence",
    "Intelligent Document Processing for Accounts Payable",
    {
      category: "Document Processing",
      subtitle: "Structured JSON extraction from thousands of files.",
      content:
        "Automated OCR, field validation, and ERP ingestion reduced manual invoice data entry by 80% at 98.2% field accuracy.",
      image: "/assets/ai-document-processing.webp",
      role: "80% less entry · 98.2% accuracy",
    },
  ),
  record("ai-customer-support-ops", "AI-Powered Customer Operations for High-Volume Support", {
    category: "AI Customer Operations",
    subtitle: "Faster responses with seamless human handoff.",
    content:
      "Automated ticket triage and grounded support assistants lowered first-response times by 76% while resolving 58% of routine queries.",
    image: "/assets/ai-customer-ops.webp",
    role: "76% faster response · 4.8/5 CSAT",
  }),
  record("connected-business-orchestration", "Cross-System Business Process Orchestration", {
    category: "Process Orchestration",
    subtitle: "CRM, ERP, databases, and webhooks in sync.",
    content:
      "Event-driven orchestration eliminated duplicate customer records and saved 25 operations hours weekly with 99.9% sync reliability.",
    image: "/assets/ai-process-orchestration.webp",
    role: "0 duplicates · 99.9% reliability",
  }),
  record("llm-evaluation-production", "Production LLM Integration & Evaluation Pipeline", {
    category: "LLM Integration & Evaluation",
    subtitle: "Reliable AI responses at predictable cost.",
    content:
      "Structured evaluation suites and routing guardrails raised reliability from 71% to 96% while cutting inference spend by 42%.",
    image: "/assets/ai-llm-evaluation.webp",
    role: "96% reliability · 42% lower cost",
  }),
  record("ai-governance-observability", "Centralized AI Observability & Governance Controls", {
    category: "AI Observability & Governance",
    subtitle: "Cost, latency, and safety controls in one view.",
    content:
      "Unified monitoring gave leadership 100% department spend visibility and reduced wasted AI usage by 38% with sub-minute alerts.",
    image: "/assets/ai-observability-governance.webp",
    role: "100% visibility · 38% waste reduced",
  }),
];
export const blogPosts = [
  record("database-performance-issues", "5 Database Performance Issues and How to Fix Them", {
    category: "Database Performance",
    subtitle: "Small changes. Meaningful improvements.",
    content:
      "A healthy database is the foundation of a reliable application. Yet as workloads grow, performance problems can appear in unexpected places. In this guide, we explore a practical approach to identifying and resolving common bottlenecks.",
    image: "servers",
    role: "Unity Editorial Team",
  }),
  record("database-security-guide", "A Practical Guide to Database Security in 2026", {
    category: "Data Security",
    subtitle: "Security starts with the foundations.",
    content:
      "Protecting your data takes more than a single tool. It starts with understanding your environment, limiting unnecessary access and developing a proactive approach to monitoring and recovery.",
    image: "office",
    role: "Unity Editorial Team",
  }),
  record("cloud-readiness-checklist", "Is Your Business Ready for the Cloud?", {
    category: "Cloud",
    subtitle: "A clearer path to your next chapter.",
    content:
      "Cloud adoption is a business decision as much as a technology decision. Before you migrate, review your workloads, governance requirements and the outcomes that matter most to your organization.",
    image: "servers",
    status: "Published",
    role: "Unity Editorial Team",
  }),
];
export const testimonials = [
  record("michael", "Michael Reynolds", {
    subtitle: "CTO, Delta Logistics",
    category: "Delta Logistics",
    content:
      "Unity helped us reduce database query times by 78% and improve our overall system stability. Their team is responsive, knowledgeable, and truly focused on business outcomes.",
    image: "michael",
  }),
  record("emily", "Emily Carter", {
    subtitle: "IT Director, Nova Health",
    category: "Nova Health",
    content:
      "A knowledgeable and responsive team. The cloud migration was smooth and seamless, and we finally have a foundation that can grow with us.",
    image: "emily",
  }),
  record("robert", "Robert Ellis", {
    subtitle: "VP of Technology, FinCore",
    category: "FinCore",
    content:
      "The assessment gave our team a clear, actionable roadmap. We know where to focus and how to strengthen our critical data systems.",
    image: "robert",
  }),
];
export const trainings = [
  record("postgres-ha-mastery", "PostgreSQL High Availability & Performance Mastery", {
    subtitle: "4 Weeks · Live & Self-Paced",
    category: "Database Engineering",
    role: "Intermediate · Certificate Included",
    status: "Published",
    image: "servers",
    content:
      "Master PostgreSQL replication, failover orchestration, query plan tuning, indexing strategies, and zero-downtime upgrades with hands-on production labs.",
  }),
  record("cloud-db-architecture", "Cloud Database Architecture & Security (AWS / Azure)", {
    subtitle: "3 Weeks · Instructor-Led",
    category: "Cloud Architecture",
    role: "All Levels · Certificate Included",
    status: "Published",
    image: "/assets/service-cloud.jpg",
    content:
      "Design resilient cloud database topologies, automate encrypted backups, enforce least-privilege access governance, and optimize cloud database spend.",
  }),
  record("enterprise-sql-analytics", "Enterprise SQL & Data Warehousing", {
    subtitle: "4 Weeks · Hands-On Labs",
    category: "Analytics & BI",
    role: "Beginner to Intermediate · Certificate Included",
    status: "Published",
    image: "/assets/service-insights.jpg",
    content:
      "Build dimensional data models, write high-efficiency analytical SQL queries, and structure governed semantic layers for executive reporting.",
  }),
];
export const careers = [
  record("senior-postgres-dba", "Senior PostgreSQL Database Administrator", {
    subtitle: "Remote (US) · Full-time",
    category: "Database Engineering",
    status: "Published",
    content:
      "Lead high-availability PostgreSQL architecture, query tuning, backup/recovery automation, and zero-downtime migrations for enterprise clients.",
  }),
  record("cloud-database-architect", "Cloud Database Architect (AWS / Azure)", {
    subtitle: "Stafford, VA or Remote · Full-time",
    category: "Cloud Architecture",
    status: "Published",
    content:
      "Design resilient cloud-native database topologies across AWS RDS/Aurora and Azure SQL, including security hardening, failover testing, and cost optimization.",
  }),
  record("data-platform-engineer", "Data Platform & Analytics Engineer", {
    subtitle: "Remote (US) · Full-time",
    category: "Analytics",
    status: "Published",
    content:
      "Build reliable ETL/ELT pipelines, governed data warehouses, and executive BI semantic models that power real-time decision-making.",
  }),
  record("sql-server-ha-specialist", "SQL Server Performance & HA Specialist", {
    subtitle: "Remote (US) · Full-time",
    category: "Database Engineering",
    status: "Published",
    content:
      "Optimize mission-critical Microsoft SQL Server workloads, Always On Availability Groups, indexing strategies, and disaster recovery runbooks.",
  }),
  record("db-security-compliance-engineer", "Database Security & Compliance Engineer", {
    subtitle: "Remote / Hybrid · Full-time",
    category: "Security & Governance",
    status: "Published",
    content:
      "Implement least-privilege RBAC, TDE/TLS encryption, audit logging, and SOC 2 / HIPAA / PCI-DSS readiness across multi-cloud data estates.",
  }),
];
export const knowledge = [
  record("services", "What services does Unity offer?", {
    content:
      "Unity offers database performance optimization, data security, reporting and insights, cloud readiness, and ongoing DBA support. Explore our Services page to learn more.",
  }),
  record("platforms", "Which database platforms do you support?", {
    content:
      "We work with Microsoft SQL Server, Oracle, PostgreSQL, MySQL, AWS, Microsoft Azure and Google Cloud.",
  }),
  record("support", "Do you provide ongoing DBA support?", {
    content:
      "Yes! Our ongoing DBA support includes proactive monitoring, maintenance, troubleshooting and expert guidance for your database environment.",
  }),
  record("consultation", "How can I request a consultation?", {
    content:
      "Visit our Contact page and tell us about your data challenges, or ask our AI assistant to connect you with a specialist.",
  }),
];
export function initialCollections(): Record<Collection, DemoRecord[]> {
  return {
    pages: [
      {
        title: "Home",
        slug: "/",
        image: "/assets/hero-premium.png",
        content:
          "Expert database and cloud consulting services that improve performance, strengthen security, and prepare your business for what’s next.",
      },
      {
        title: "Services",
        slug: "/services",
        image: "/assets/service-performance.jpg",
        content:
          "Comprehensive database and cloud services, built around the outcomes that matter to your business.",
      },
      {
        title: "Solutions",
        slug: "/solutions",
        image: "/assets/service-cloud.jpg",
        content:
          "Turn complex data challenges into practical solutions that help your business perform, protect and grow.",
      },
      {
        title: "About Us",
        slug: "/about",
        image: "office",
        content:
          "We bring people, technology and purpose together to help businesses unlock the full potential of their data.",
      },
      {
        title: "Careers",
        slug: "/careers",
        image: "office",
        content:
          "Join senior database architects, cloud engineers, and reliability specialists solving high-impact data challenges.",
      },
      {
        title: "Case Studies",
        slug: "/case-studies",
        image: "case-healthcare",
        content:
          "Explore how our database architecture, security, and cloud engagements solve critical operational bottlenecks.",
      },
      {
        title: "Insights",
        slug: "/insights",
        image: "/assets/service-insights.jpg",
        content:
          "Explore our perspectives on database performance, security, cloud strategy and the possibilities ahead.",
      },
      {
        title: "Contact",
        slug: "/contact",
        image: "office",
        content: "Tell us about your data challenges. We’ll help you find a clearer path forward.",
      },
      {
        title: "Privacy Policy",
        slug: "/privacy",
        image: "servers",
        content: "Privacy policy and data handling practices for Unity Database Group, LLC.",
      },
      {
        title: "Terms of Use",
        slug: "/terms",
        image: "servers",
        content: "Terms of use for the Unity Database Group, LLC website and services.",
      },
    ].map((p, i) =>
      record(String(i), p.title, {
        subtitle: p.slug,
        content: p.content,
        image: p.image,
      }),
    ),
    services: [
      ...services.map((s) => {
        const serviceImages: Record<string, string> = {
          "database-performance": "/assets/service-performance.jpg",
          "data-security": "/assets/service-security.jpg",
          "reporting-insights": "/assets/service-insights.jpg",
          "cloud-readiness": "/assets/service-cloud.jpg",
          "ongoing-dba-support": "/assets/service-support.jpg",
        };
        return record(s.slug, s.title, {
          subtitle: s.short,
          content: s.description,
          category: s.category,
          image: serviceImages[s.slug] ?? "servers",
        });
      }),
      ...AI_SERVICES.map((svc) => {
        const aiImages: Record<string, string> = {
          "agentic-workflow-engineering": "/assets/ai-agentic-workflows.webp",
          "enterprise-knowledge-intelligence": "/assets/ai-rag-knowledge.webp",
          "intelligent-document-processing": "/assets/ai-document-processing.webp",
          "ai-customer-operations": "/assets/ai-customer-ops.webp",
          "business-process-orchestration": "/assets/ai-process-orchestration.webp",
          "llm-integration-evaluation": "/assets/ai-llm-evaluation.webp",
          "ai-observability-governance": "/assets/ai-observability-governance.webp",
        };
        return record(svc.cmsId, svc.name, {
          subtitle: svc.tagline,
          content: svc.description,
          category: "AI & Business Automation",
          image: aiImages[svc.slug] ?? "/assets/division-ai-automation.webp",
        });
      }),
    ],
    testimonials,
    partners: [
      "Microsoft Azure",
      "AWS",
      "Google Cloud",
      "Oracle",
      "Microsoft SQL Server",
      "PostgreSQL",
      "MySQL",
      "Docker",
      "Kubernetes",
      "React",
      "TypeScript",
      "Python",
    ].map((s, i) =>
      record(String(i), s, {
        category: "Technology platform",
        content: "Platform expertise demonstration; no partnership affiliation is claimed.",
      }),
    ),
    "case-studies": caseStudies,
    "blog-posts": blogPosts,
    careers,
    applications: [],
    trainings,
    certificates: [
      record("cert-demo-1", "Alex Morgan", {
        subtitle: "PostgreSQL High Availability & Performance Mastery",
        category: "UDG-CERT-2026-101",
        email: "alex.morgan@example.com",
        role: "postgres-ha-mastery",
        status: "Issued",
        date: "Dec 10, 2026",
        content: "Completed all hands-on database tuning and high-availability labs.",
      }),
    ],
    media: [
      record("hero-premium", "Homepage 3D hero illustration", {
        image: "/assets/hero-premium.png",
        category: "Image",
        subtitle: "hero-premium.png",
      }),
      record("hero", "Hero database cloud cluster", {
        image: "hero",
        category: "Image",
        subtitle: "hero-database-cloud.jpg",
      }),
      record("support", "DBA support monitoring banner", {
        image: "support",
        category: "Image",
        subtitle: "dba-support-banner.jpg",
      }),
      record("case-healthcare", "Healthcare modernization visual", {
        image: "case-healthcare",
        category: "Image",
        subtitle: "case-healthcare.jpg",
      }),
      record("case-finance", "Financial security visual", {
        image: "case-finance",
        category: "Image",
        subtitle: "case-finance.jpg",
      }),
      record("case-retail", "Retail cloud migration visual", {
        image: "case-retail",
        category: "Image",
        subtitle: "case-retail.jpg",
      }),
      record("office", "Enterprise headquarters", {
        image: "office",
        category: "Image",
        subtitle: "enterprise-architecture.jpg",
      }),
      record("servers", "Database & cloud infrastructure", {
        image: "servers",
        category: "Image",
        subtitle: "enterprise-servers.jpg",
      }),
    ],
    knowledge,
    leads: [
      record("james", "James Carter", {
        subtitle: "Delta Logistics",
        category: "Database Performance",
        email: "james@example.com",
        source: "Website Form",
        status: "New",
        content:
          "We are exploring ways to improve database performance across our logistics platform.",
      }),
      record("sarah", "Sarah Mitchell", {
        subtitle: "Nova Health",
        category: "Cloud Readiness",
        email: "sarah@example.com",
        source: "AI Chatbot",
        status: "Contacted",
        content: "We would like to discuss migrating our reporting environment to the cloud.",
      }),
      record("robert", "Robert Ellis", {
        subtitle: "FinCore Solutions",
        category: "Data Security",
        email: "robert@example.com",
        source: "Consultation",
        status: "Qualified",
        content: "Looking for an assessment of database security and access policies.",
      }),
    ],
    users: [
      record("admin", "Alex Morgan", {
        email: "admin@example.com",
        role: "Super Admin",
        status: "Active",
        subtitle: "Unity Database Group",
      }),
      record("editor", "Emma Wilson", {
        email: "editor@example.com",
        role: "Editor",
        status: "Active",
        subtitle: "Content team",
      }),
    ],
  };
}
export function filterRecords(
  rows: DemoRecord[],
  query = "",
  status = "All",
  category = "All",
): DemoRecord[] {
  return rows.filter(
    (r) =>
      `${r.title} ${r.subtitle} ${r.category} ${r.email} ${r.source}`
        .toLowerCase()
        .includes(query.toLowerCase()) &&
      (status === "All" || r.status === status) &&
      (category === "All" || r.category === category),
  );
}
export function demoAnswer(question: string, entries: DemoRecord[]): string {
  const q = question.toLowerCase();
  const match = entries
    .filter((e) => e.status === "Published")
    .find(
      (e) =>
        e.title.toLowerCase() === q ||
        (q.includes("platform") && e.id === "platforms") ||
        ((q.includes("support") || q.includes("dba")) && e.id === "support") ||
        ((q.includes("consult") || q.includes("contact")) && e.id === "consultation") ||
        ((q.includes("service") || q.includes("offer")) && e.id === "services"),
    );
  return (
    match?.content ??
    "I can help with our services, supported platforms, DBA support and requesting a consultation. Try a suggested question below. This is a demonstration assistant."
  );
}
export type CertificateTemplateData = {
  title: string;
  subtitle: string;
  organizationName: string;
  signatoryName: string;
  signatoryTitle: string;
  secondSignatoryName?: string | undefined;
  secondSignatoryTitle?: string | undefined;
  sealText: string;
  bodyText: string;
};

export const DEFAULT_CERTIFICATE_TEMPLATE: CertificateTemplateData = {
  title: "CERTIFICATE",
  subtitle: "OF COMPLETION",
  organizationName: "Unity Database Group, LLC",
  signatoryName: "Authorized Signatory",
  signatoryTitle: "Unity Database Group, LLC",
  secondSignatoryName: "",
  secondSignatoryTitle: "",
  sealText: "This certificate of completion is presented to",
  bodyText:
    "For successfully completing the training program offered by Unity Database Group, LLC:",
};

export type SiteSettingsData = {
  companyName: string;
  tagline: string;
  contactEmail: string;
  phone: string;
  address: string;
  seoTitle: string;
  seoDescription: string;
  chatbotGreeting: string;
  socialLinks: { label: string; url: string; icon?: string | undefined }[];
  certificateTemplate?: CertificateTemplateData | undefined;
};

export const DEFAULT_SITE_SETTINGS: SiteSettingsData = {
  companyName: "Unity Database Group, LLC",
  tagline: "Unified Data. Unlimited Possibilities.",
  contactEmail: "hello@unitydatabasegroup.com",
  phone: "(540) 555-0194",
  address: "2004 State Room Dr., Stafford, VA 22554",
  seoTitle: "Database & Cloud Consulting | Unity Database Group, LLC",
  seoDescription: "Expert database and cloud consulting for a stronger, future-ready business.",
  chatbotGreeting:
    "Hello! Welcome to Unity. How can I help you with your database and cloud challenges today?",
  socialLinks: [
    {
      label: "LinkedIn",
      url: "https://www.linkedin.com/company/unitydatabasegroup",
      icon: "linkedin",
    },
    { label: "X (Twitter)", url: "https://x.com/unitydatabase", icon: "twitter" },
  ],
  certificateTemplate: DEFAULT_CERTIFICATE_TEMPLATE,
};

export function stripHtml(input: string): string {
  return input
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isHtmlContent(input: string): boolean {
  return /<[a-z][\s\S]*>/i.test(input);
}

export function validateInquiry(name: string, email: string, message: string): string {
  if (!name.trim()) return "Please enter your name.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Please enter a valid email address.";
  if (!message.trim()) return "Please tell us a little about your project.";
  return "";
}
