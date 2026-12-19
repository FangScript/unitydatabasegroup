export type AiServiceUseCase = {
  title: string;
  description: string;
};

export type AiServiceProcessStep = {
  title: string;
  detail: string;
};

export type AiServiceFaq = {
  question: string;
  answer: string;
};

export type AiServiceDetail = {
  slug: string;
  cmsId: string;
  name: string;
  tagline: string;
  description: string;
  explanation: string;
  icon: string;
  capabilities: string[];
  benefits: string[];
  useCases: AiServiceUseCase[];
  process: AiServiceProcessStep[];
  faqs: AiServiceFaq[];
  ctaLabel: string;
  seoTitle: string;
  seoDescription: string;
  order: number;
  visible: boolean;
};

export const AI_PARENT_SERVICE = {
  slug: "ai-business-automation",
  title: "AI & Business Automation",
  heroHeadline: "Practical AI Solutions for Real Business Challenges.",
  heroDescription:
    "From intelligent assistants and document processing to connected workflows and AI-powered customer support, Unity Database Group helps businesses use AI to simplify work and improve everyday operations.",
  category: "AI & Business Automation",
  icon: "sparkles",
} as const;

export const AI_SERVICES: AiServiceDetail[] = [
  {
    slug: "agentic-workflow-engineering",
    cmsId: "ai-agentic-workflow-engineering",
    name: "Agentic Workflow Engineering",
    tagline: "Intelligent workflows that get work done.",
    description:
      "Build AI-powered workflows that can complete tasks, connect business tools, manage approvals, and automate multi-step processes with human oversight.",
    explanation:
      "Most teams lose hours every week moving information between systems, checking approvals, and following up on repetitive operational tasks. We design reliable AI workflows that execute multi-step processes across your tools while keeping people firmly in control of sensitive decisions.",
    icon: "workflow",
    capabilities: [
      "Tool-enabled AI agents",
      "Multi-step workflow execution",
      "Human-in-the-loop approvals",
      "State management and retries",
      "Role-based permissions",
      "Workflow audit trails",
    ],
    benefits: [
      "Cut hours of repetitive coordination across sales, finance, and operations",
      "Keep humans approving high-impact actions before execution",
      "Recover cleanly from API timeouts or partial failures with durable state",
      "Maintain full audit logs of every automated decision and tool call",
    ],
    useCases: [
      {
        title: "Automated Client Onboarding",
        description:
          "Collect intake details, provision accounts, create project records, and route sign-off tasks to account managers automatically.",
      },
      {
        title: "Exception & Approval Routing",
        description:
          "Review incoming requests against company rules, draft recommendations, and pause for manager approval before updating core systems.",
      },
      {
        title: "Multi-System Task Execution",
        description:
          "Coordinate updates across email, CRM, ticketing, and internal databases in one tracked workflow with automatic retries.",
      },
    ],
    process: [
      {
        title: "Workflow Mapping",
        detail: "Identify bottlenecks, decision gates, approval roles, and system integrations.",
      },
      {
        title: "Agent & Guardrail Design",
        detail: "Define permitted tools, validation schemas, retry policies, and escalation rules.",
      },
      {
        title: "Controlled Rollout",
        detail: "Test in shadow mode with real examples and verify audit logs before go-live.",
      },
      {
        title: "Operational Monitoring",
        detail: "Track completion rates, exceptions, and human approval turnaround times.",
      },
    ],
    faqs: [
      {
        question: "Will AI make critical business changes without human review?",
        answer:
          "No. We design explicit human-in-the-loop approval steps for financial, customer-facing, or destructive actions.",
      },
      {
        question: "What happens if an external API or tool fails mid-workflow?",
        answer:
          "Workflows store durable state at every step, retry transient failures safely, and alert your team when manual attention is needed.",
      },
      {
        question: "Can this work with our existing CRM, email, and database tools?",
        answer:
          "Yes. We integrate directly with your current APIs, databases, and internal services using least-privilege permissions.",
      },
    ],
    ctaLabel: "Automate Your Workflows",
    seoTitle: "Agentic Workflow Engineering | AI & Business Automation",
    seoDescription:
      "Build tool-enabled AI workflows with multi-step execution, human-in-the-loop approvals, retries, and full audit trails.",
    order: 1,
    visible: true,
  },
  {
    slug: "enterprise-knowledge-intelligence",
    cmsId: "ai-enterprise-knowledge-intelligence",
    name: "Enterprise Knowledge Intelligence (RAG)",
    tagline: "Turn your business knowledge into instant answers.",
    description:
      "Make company documents, databases, and internal knowledge easier to search and use through AI assistants that provide answers grounded in your information.",
    explanation:
      "Important answers are often buried across PDFs, SOPs, wikis, tickets, and databases. We build Retrieval-Augmented Generation (RAG) systems that find the right approved information first, answer clearly with source citations, and respect user access permissions.",
    icon: "brain",
    capabilities: [
      "Retrieval-Augmented Generation (RAG)",
      "Semantic and hybrid search",
      "Permission-aware document retrieval",
      "Source citations",
      "Knowledge-base synchronization",
      "Retrieval evaluation pipelines",
    ],
    benefits: [
      "Give staff and customers accurate answers grounded in approved company sources",
      "Prevent unauthorized data exposure with permission-aware retrieval filtering",
      "Verify every response with clickable source citations",
      "Keep answers fresh automatically as documents and CMS pages change",
    ],
    useCases: [
      {
        title: "Internal Policy & SOP Assistant",
        description:
          "Help employees instantly search HR policies, technical runbooks, and compliance procedures with direct links to source sections.",
      },
      {
        title: "Sales & Proposal Knowledge Hub",
        description:
          "Surface approved case studies, technical specs, and past RFP answers in seconds while drafting client proposals.",
      },
      {
        title: "Technical Support Retrieval",
        description:
          "Equip engineers and support teams with instant answers pulled from product docs, release notes, and resolved tickets.",
      },
    ],
    process: [
      {
        title: "Source Audit",
        detail: "Inventory approved documents, databases, update cadence, and access levels.",
      },
      {
        title: "Ingestion & Indexing",
        detail: "Build parsing, chunking, hybrid keyword/vector search, and sync pipelines.",
      },
      {
        title: "Citation & Quality Testing",
        detail: "Evaluate retrieval recall, grounding accuracy, and permission boundaries.",
      },
      {
        title: "Deployment & Feedback Loop",
        detail: "Launch into your portal or tools with ongoing evaluation and source curation.",
      },
    ],
    faqs: [
      {
        question: "How do you reduce hallucinations in AI answers?",
        answer:
          "We ground responses strictly in retrieved approved documents, enforce citation mapping, and instruct the assistant to say when information is unavailable.",
      },
      {
        question: "Are draft or private documents ever exposed to the wrong users?",
        answer:
          "No. Publication status and role permissions are filtered before documents are ever included in the AI context.",
      },
      {
        question: "What file formats and data sources are supported?",
        answer:
          "We support PDFs, DOCX, Markdown, HTML/CMS pages, SQL databases, and API-connected knowledge bases.",
      },
    ],
    ctaLabel: "Unlock Your Business Knowledge",
    seoTitle: "Enterprise Knowledge Intelligence (RAG) | AI & Business Automation",
    seoDescription:
      "Search company documents and databases with permission-aware RAG assistants, hybrid search, and source citations.",
    order: 2,
    visible: true,
  },
  {
    slug: "intelligent-document-processing",
    cmsId: "ai-intelligent-document-processing",
    name: "Intelligent Document Processing",
    tagline: "Turn paperwork into useful information.",
    description:
      "Automatically extract, organize, and validate information from invoices, forms, contracts, and business documents to reduce manual data entry.",
    explanation:
      "Manual data entry from PDFs, scanned forms, and vendor invoices is slow and error-prone. We build automated document pipelines that read incoming files, extract structured data, validate business rules, and send clean records directly into your systems.",
    icon: "fileText",
    capabilities: [
      "OCR and document understanding",
      "Data extraction and classification",
      "Structured JSON output",
      "Field validation",
      "Document processing workflows",
      "Integration with business systems",
    ],
    benefits: [
      "Eliminate repetitive copy-pasting from invoices, contracts, and intake forms",
      "Catch missing fields, mismatched totals, and formatting issues automatically",
      "Route low-confidence extractions to human reviewers quickly",
      "Feed clean, structured records straight into ERP, CRM, or PostgreSQL",
    ],
    useCases: [
      {
        title: "Invoice & Receipt Processing",
        description:
          "Extract vendor details, line items, taxes, and due dates from PDFs or scans, validate totals, and prepare accounting entries.",
      },
      {
        title: "Contract & Compliance Extraction",
        description:
          "Identify renewal dates, key obligations, clauses, and party details across uploaded agreements for structured tracking.",
      },
      {
        title: "Application & Form Intake",
        description:
          "Classify incoming emails and attachments, parse form fields into structured JSON, and populate internal records.",
      },
    ],
    process: [
      {
        title: "Document Sampling",
        detail: "Analyze representative file types, layouts, scan quality, and target fields.",
      },
      {
        title: "Schema & Validation Setup",
        detail: "Define strict JSON schemas, confidence thresholds, and validation rules.",
      },
      {
        title: "Review & System Integration",
        detail: "Add exception queues for low-confidence items and connect downstream APIs.",
      },
      {
        title: "Accuracy Monitoring",
        detail: "Track extraction accuracy, processing latency, and manual override rates.",
      },
    ],
    faqs: [
      {
        question: "Can it process scanned PDFs and imperfect document layouts?",
        answer:
          "Yes. We combine modern OCR and layout-aware extraction to handle varied templates, scans, and multi-page files.",
      },
      {
        question: "What happens when a field cannot be read confidently?",
        answer:
          "Low-confidence fields are flagged automatically and routed to a reviewer instead of silently writing bad data.",
      },
      {
        question: "Can extracted data be saved straight into our database or ERP?",
        answer:
          "Yes. Outputs are validated as structured JSON and written safely into your PostgreSQL database, APIs, or ERP.",
      },
    ],
    ctaLabel: "Automate Document Processing",
    seoTitle: "Intelligent Document Processing | AI & Business Automation",
    seoDescription:
      "Automate OCR, classification, structured JSON extraction, and validation for invoices, forms, and contracts.",
    order: 3,
    visible: true,
  },
  {
    slug: "ai-customer-operations",
    cmsId: "ai-customer-operations",
    name: "AI-Powered Customer Operations",
    tagline: "Faster customer support, without losing the human touch.",
    description:
      "Improve customer service through AI-powered assistants that answer common questions, organize support requests, and transfer complex issues to your team.",
    explanation:
      "Customers expect quick, accurate answers without waiting on hold or repeating their story. We build support assistants that resolve routine questions using your approved knowledge base, classify incoming tickets, and hand off complex conversations with full context to your human team.",
    icon: "support",
    capabilities: [
      "AI customer support assistants",
      "Support ticket classification",
      "Automated ticket routing",
      "Knowledge-base retrieval",
      "Human agent handoff",
      "CRM and helpdesk integrations",
    ],
    benefits: [
      "Resolve common customer questions 24/7 with accurate, grounded answers",
      "Sort, tag, and route incoming tickets to the right specialist automatically",
      "Give human agents summarized conversation history on every handoff",
      "Reduce response times while preserving your brand voice and empathy",
    ],
    useCases: [
      {
        title: "24/7 Website Support Assistant",
        description:
          "Answer service, pricing, and troubleshooting questions from approved knowledge sources and capture qualified leads.",
      },
      {
        title: "Inbox & Ticket Triage",
        description:
          "Classify incoming emails by urgency, topic, and customer account, then route them to billing, support, or engineering.",
      },
      {
        title: "Warm Agent Handoff",
        description:
          "Escalate nuanced or sensitive requests directly to a human representative with a concise summary and suggested reply.",
      },
    ],
    process: [
      {
        title: "Support Audit",
        detail: "Review top ticket categories, FAQs, tone guidelines, and escalation paths.",
      },
      {
        title: "Assistant & Routing Build",
        detail: "Connect approved knowledge sources, ticket classifiers, and CRM integrations.",
      },
      {
        title: "Handoff & Safety Testing",
        detail: "Test edge cases, escalation triggers, and customer-facing guardrails.",
      },
      {
        title: "Live Tuning",
        detail: "Monitor deflection rates, satisfaction feedback, and handoff quality.",
      },
    ],
    faqs: [
      {
        question: "Will the AI replace our customer support team?",
        answer:
          "No. It handles repetitive questions and triage so your team can focus on high-value, complex customer relationships.",
      },
      {
        question: "Can it integrate with our existing email inbox or helpdesk?",
        answer:
          "Yes. We integrate with business email, CRM platforms, and ticketing systems using secure APIs and webhooks.",
      },
      {
        question: "How do we control what the assistant is allowed to promise?",
        answer:
          "Responses are restricted to approved policies and knowledge sources, with escalation rules for exceptions or pricing commitments.",
      },
    ],
    ctaLabel: "Improve Customer Support",
    seoTitle: "AI-Powered Customer Operations | AI & Business Automation",
    seoDescription:
      "Deploy grounded customer support assistants with ticket classification, routing, and seamless human handoff.",
    order: 4,
    visible: true,
  },
  {
    slug: "business-process-orchestration",
    cmsId: "ai-business-process-orchestration",
    name: "Business Process Orchestration",
    tagline: "Connect your systems. Simplify your operations.",
    description:
      "Connect business applications and automate the movement of information between your CRM, ERP, databases, email, messaging platforms, and other tools.",
    explanation:
      "When business apps don't talk to each other, teams end up exporting spreadsheets, retyping updates, and chasing missing records. We engineer dependable integrations and event-driven workflows that keep your CRM, ERP, databases, and communication tools accurately synchronized.",
    icon: "network",
    capabilities: [
      "CRM and ERP integrations",
      "API and webhook automation",
      "Cross-platform workflows",
      "Database synchronization",
      "Error handling and retries",
      "Workflow monitoring",
    ],
    benefits: [
      "Eliminate manual spreadsheet transfers and duplicate data entry",
      "Keep customer, order, and operational records synchronized in real time",
      "Prevent silent data loss with retries, dead-letter queues, and alerts",
      "Scale operations cleanly without adding fragile point-to-point scripts",
    ],
    useCases: [
      {
        title: "CRM-to-Database Lead Sync",
        description:
          "Automatically sync website inquiries, email threads, and CRM status updates with PostgreSQL reporting tables.",
      },
      {
        title: "Order & Billing Automation",
        description:
          "Trigger invoicing, fulfillment notifications, and customer updates across ERP, email, and Slack/Teams events.",
      },
      {
        title: "Webhook & Event Pipelines",
        description:
          "Validate incoming webhooks, transform payloads, deduplicate retries, and update downstream platforms reliably.",
      },
    ],
    process: [
      {
        title: "System Inventory",
        detail: "Map APIs, data owners, sync frequency, and source-of-truth rules.",
      },
      {
        title: "Pipeline Architecture",
        detail: "Design idempotent integrations, retry policies, and schema mappings.",
      },
      {
        title: "End-to-End Testing",
        detail: "Validate happy paths, rate limits, network failures, and duplicate events.",
      },
      {
        title: "Monitoring & Alerting",
        detail: "Provide visibility into sync health, throughput, and failure alerts.",
      },
    ],
    faqs: [
      {
        question: "Do you support legacy tools alongside modern cloud APIs?",
        answer:
          "Yes. We connect REST/GraphQL APIs, webhooks, SQL databases, email mailboxes, and scheduled file feeds.",
      },
      {
        question: "How do you prevent duplicate records when webhooks retry?",
        answer:
          "We design idempotent keys, transactional checks, and deduplication logic into every integration pipeline.",
      },
      {
        question: "How will our team know if a sync stops working?",
        answer:
          "Every pipeline emits structured health status and failure alerts so issues are caught before they affect operations.",
      },
    ],
    ctaLabel: "Connect Your Business Systems",
    seoTitle: "Business Process Orchestration | AI & Business Automation",
    seoDescription:
      "Connect CRM, ERP, databases, email, and APIs with reliable automated workflows, retries, and monitoring.",
    order: 5,
    visible: true,
  },
  {
    slug: "llm-integration-evaluation",
    cmsId: "ai-llm-integration-evaluation",
    name: "LLM Integration & Evaluation",
    tagline: "Make AI work reliably inside your applications.",
    description:
      "Integrate large language models into existing products and business systems, with testing and controls to improve response quality, reliability, and operating costs.",
    explanation:
      "Shipping a quick AI demo is easy—making it dependable, safe, and cost-effective in production takes engineering discipline. We integrate LLMs cleanly into your software with structured outputs, guardrails, automated test suites, and model routing that balances quality with budget.",
    icon: "sparkles",
    capabilities: [
      "LLM API integration",
      "Model selection and routing",
      "Structured outputs",
      "Prompt engineering and testing",
      "AI guardrails",
      "Quality and accuracy evaluation",
      "Token and inference cost optimization",
    ],
    benefits: [
      "Ship predictable, schema-validated AI outputs inside production apps",
      "Avoid vendor lock-in with clean multi-provider model routing",
      "Lower monthly AI API spend with prompt tuning and right-sized models",
      "Catch regressions before release with repeatable evaluation datasets",
    ],
    useCases: [
      {
        title: "Product Feature Integration",
        description:
          "Embed summarization, drafting, classification, or natural-language search directly into your existing web or internal application.",
      },
      {
        title: "Evaluation & Regression Suites",
        description:
          "Build automated test harnesses to score accuracy, formatting, latency, and safety whenever prompts or models change.",
      },
      {
        title: "Cost & Latency Optimization",
        description:
          "Route simple requests to fast, low-cost models while reserving larger models for complex reasoning tasks.",
      },
    ],
    process: [
      {
        title: "Use-Case Scoping",
        detail: "Define target accuracy, latency budgets, privacy rules, and failure modes.",
      },
      {
        title: "Integration & Guardrails",
        detail: "Implement provider adapters, structured JSON schemas, and input/output filters.",
      },
      {
        title: "Evaluation Harness",
        detail: "Benchmark prompts and models against curated test cases and edge scenarios.",
      },
      {
        title: "Production Rollout",
        detail: "Deploy with rate limits, fallback providers, and cost/quality tracking.",
      },
    ],
    faqs: [
      {
        question: "Which LLM providers do you integrate with?",
        answer:
          "We work with OpenAI, Google Gemini, Anthropic, and self-hosted or private cloud models depending on your compliance needs.",
      },
      {
        question: "How do you prevent broken JSON or unexpected output formats?",
        answer:
          "We enforce strict schema validation on model outputs, retry malformed responses safely, and fall back gracefully on errors.",
      },
      {
        question: "Can we reduce our current OpenAI or Gemini API bill?",
        answer:
          "Yes. Right-sizing models, trimming redundant context tokens, and caching repeated lookups typically cut costs significantly.",
      },
    ],
    ctaLabel: "Integrate AI Into Your Business",
    seoTitle: "LLM Integration & Evaluation | AI & Business Automation",
    seoDescription:
      "Production LLM integration with model routing, structured outputs, guardrails, automated evaluations, and cost optimization.",
    order: 6,
    visible: true,
  },
  {
    slug: "ai-observability-governance",
    cmsId: "ai-observability-governance",
    name: "AI Observability & Governance",
    tagline: "Understand, monitor, and manage your AI systems.",
    description:
      "Track how AI applications perform, monitor costs and errors, and establish practical controls for responsible and reliable operation.",
    explanation:
      "Once AI is running in production, businesses need clear visibility into what it costs, how often it succeeds, and who can access it. We implement practical monitoring, audit trails, quality tracking, and governance controls so your team can operate AI with confidence.",
    icon: "activity",
    capabilities: [
      "AI application monitoring",
      "Latency and cost tracking",
      "Model quality evaluation",
      "Failure analysis",
      "Access control",
      "Usage logging and audit trails",
      "AI operational dashboards",
    ],
    benefits: [
      "See real-time token spend, request volume, and latency per feature or team",
      "Spot failing prompts, provider outages, and quality drift early",
      "Maintain clear usage logs and role-based access controls for audits",
      "Establish sensible guardrails without slowing down product teams",
    ],
    useCases: [
      {
        title: "AI Cost & Usage Dashboards",
        description:
          "Track daily inference spend, model breakdown, and rate limits across departments with proactive budget alerts.",
      },
      {
        title: "Quality & Failure Monitoring",
        description:
          "Capture latency spikes, fallback triggers, user thumbs-down feedback, and root-cause traces for fast debugging.",
      },
      {
        title: "Governance & Audit Readiness",
        description:
          "Enforce RBAC, redaction of sensitive data in logs, prompt version tracking, and exportable compliance audit trails.",
      },
    ],
    process: [
      {
        title: "Telemetry Audit",
        detail: "Identify active AI features, data sensitivity, cost drivers, and blind spots.",
      },
      {
        title: "Instrumentation & Redaction",
        detail:
          "Log structured latency, token, model, and error metrics without leaking secrets or PII.",
      },
      {
        title: "Dashboards & Alerts",
        detail: "Configure operational views, budget thresholds, and error notifications.",
      },
      {
        title: "Governance Review",
        detail: "Document access policies, approval workflows, and periodic quality checks.",
      },
    ],
    faqs: [
      {
        question: "Will logging expose sensitive customer data or passwords?",
        answer:
          "No. We implement secret and PII redaction before writing telemetry or audit logs, with strict RBAC on dashboards.",
      },
      {
        question: "Can we monitor multiple AI apps and providers in one place?",
        answer:
          "Yes. We normalize latency, token usage, error rates, and cost estimates across all connected providers.",
      },
      {
        question: "Is this useful even for smaller AI deployments?",
        answer:
          "Yes. Lightweight cost alerts, error tracking, and usage logs pay for themselves quickly by preventing surprise bills and silent failures.",
      },
    ],
    ctaLabel: "Monitor Your AI Systems",
    seoTitle: "AI Observability & Governance | AI & Business Automation",
    seoDescription:
      "Monitor AI latency, costs, errors, and quality with access control, audit logging, and operational dashboards.",
    order: 7,
    visible: true,
  },
];

export function getAiServiceBySlug(slug: string): AiServiceDetail | undefined {
  return AI_SERVICES.find((s) => s.slug === slug);
}
