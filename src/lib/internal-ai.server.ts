import { readFile } from "node:fs/promises";
import path from "node:path";
import { and, asc, eq } from "drizzle-orm";
import { getDb, getPgPool } from "../db/client.server";
import {
  auditLogs,
  caseStudies,
  clients,
  crmOpportunities,
  crmOrganizations,
  leads,
  projects,
  services as servicesTable,
  supportTickets,
  ticketMessages,
} from "../db/schema";
import {
  extractReadableResumeText,
  screenCandidateApplication,
} from "./candidate-screening.server";
import { buildRagCorpus, retrieveRelevantDocs } from "./chat.server";
import { getResumeDir } from "./env.server";
import { hybridRetrieve } from "./rag/retrieval.server";

export type AiMode = "ai" | "local";

export type HiringScreeningDto = {
  score: number;
  shortlisted: boolean;
  reason: string;
  mode: AiMode;
  screenedAt: string;
};

export type SupportTriageDto = {
  suggestedPriority: string;
  suggestedCategory: string;
  slaRisk: string;
  summary: string;
  draftReply: string;
  sources: { title: string; url: string }[];
  mode: AiMode;
};

export type ProposalDraftAssistDto = {
  executiveSummary: string;
  scopeBullets: string[];
  deliverables: string[];
  mode: AiMode;
};

export type BiBriefingDto = {
  headline: string;
  highlights: string[];
  risks: string[];
  recommendations: string[];
  mode: AiMode;
  generatedAt: string;
};

export type BiSnapshotLike = {
  days: number;
  currency: string;
  generatedAt: string;
  permissions: {
    crm: boolean;
    crmValues: boolean;
    projects: boolean;
    finance: boolean;
    support: boolean;
    hr: boolean;
  };
  crm: {
    canViewValues: boolean;
    leadCount: number;
    recentLeadCount: number;
    openOpportunityCount: number;
    wonOpportunityCount: number;
    lostOpportunityCount: number;
    proposalCounts: { total: number; byStatus: Record<string, number> };
    contractCounts: { total: number; byStatus: Record<string, number> };
    pipelineValueByCurrency: Record<string, number> | null;
    weightedForecastByCurrency: Record<string, number> | null;
    wonValueByCurrency: Record<string, number> | null;
  } | null;
  projects: {
    totalProjects: number;
    activeProjects: number;
    completedProjects: number;
    onHoldProjects: number;
    overdueProjects: number;
    totalTasks: number;
    completedTasks: number;
    overdueTasks: number;
    totalMilestones: number;
    completedMilestones: number;
    totalHours: number;
    billableHours: number;
    periodHours: number;
    periodBillableHours: number;
  } | null;
  finance: {
    currency: string;
    invoiceCount: number;
    invoicedCents: number;
    collectedCents: number;
    outstandingCents: number;
    overdueInvoicesCount: number;
    overdueCents: number;
    approvedExpensesCents: number;
    netCashflowCents: number;
  } | null;
  support: {
    totalTickets: number;
    openTickets: number;
    inProgressTickets: number;
    waitingTickets: number;
    resolvedTickets: number;
    closedTickets: number;
    highPriorityOpen: number;
    createdInPeriod: number;
  } | null;
  hr: {
    totalPersonnel: number;
    activePersonnel: number;
    onboardingPersonnel: number;
    pendingLeaveRequests: number;
    approvedLeaveRequests: number;
    attendanceRecordsInPeriod: number;
    attendanceMinutesInPeriod: number;
  } | null;
  projectMargins?: Array<{
    projectId: string;
    referenceCode: string;
    projectName: string;
    currency: string;
    invoicedCents: number;
    collectedCents: number;
    approvedExpensesCents: number;
    marginCents: number;
  }> | null;
};

async function callConfiguredLlmJson<T>(prompt: string, maxTokens = 550): Promise<T | null> {
  const geminiKey = process.env["GEMINI_API_KEY"]?.trim();
  const openaiKey = process.env["OPENAI_API_KEY"]?.trim();
  if (!geminiKey && !openaiKey) return null;

  try {
    let rawText = "";
    if (geminiKey) {
      const model = process.env["GEMINI_MODEL"]?.trim() || "gemini-2.5-flash";
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(12_000),
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.2, maxOutputTokens: maxTokens },
          }),
        },
      );
      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        rawText = json.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
      }
    } else if (openaiKey) {
      const model = process.env["OPENAI_MODEL"]?.trim() || "gpt-4o-mini";
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${openaiKey}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(12_000),
        body: JSON.stringify({
          model,
          messages: [{ role: "user", content: prompt }],
          temperature: 0.2,
          max_tokens: maxTokens,
        }),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          choices?: { message?: { content?: string } }[];
        };
        rawText = json.choices?.[0]?.message?.content ?? "";
      }
    }

    const match = rawText.match(/\{[\s\S]*\}/);
    if (!match) return null;
    return JSON.parse(match[0]) as T;
  } catch {
    return null;
  }
}

function formatMoneyCents(cents: number, currency: string): string {
  const cur = (currency || "USD").toUpperCase();
  const amount = (cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${cur} ${amount}`;
}

function normalizeStringArray(val: unknown, maxItems = 8): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .map((v) => v.trim())
    .slice(0, maxItems);
}

// ============================================================================
// A. Recruitment AI Candidate Screening
// ============================================================================

export async function screenHiringCaseInternal(params: {
  applicationId: string;
  actorUserId: string;
}): Promise<HiringScreeningDto> {
  const pool = getPgPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const caseRes = await client.query<{
      application: string;
      job: string;
      revision: number;
      details: Record<string, unknown>;
    }>(
      `SELECT application, job, revision, details
       FROM hiring_cases
       WHERE application = $1
       FOR UPDATE`,
      [params.applicationId],
    );
    const hiringCase = caseRes.rows[0];
    if (!hiringCase) {
      throw new Error("Hiring case not found");
    }

    const appRes = await client.query<{
      id: string;
      job_title: string;
      candidate_name: string;
      cover_note: string;
      resume_filename: string;
      resume_url: string;
      posting_title: string | null;
      posting_category: string | null;
      posting_description: string | null;
    }>(
      `SELECT a.id,
              a.job_title,
              a.candidate_name,
              a.cover_note,
              a.resume_filename,
              a.resume_url,
              j.title AS posting_title,
              j.category AS posting_category,
              j.content AS posting_description
       FROM job_applications a
       LEFT JOIN job_postings j ON j.id = a.job_id
       WHERE a.id = $1`,
      [params.applicationId],
    );
    const appRow = appRes.rows[0];
    if (!appRow) {
      throw new Error("Hiring case not found");
    }

    let resumeText = "";
    if (appRow.resume_url && appRow.resume_url.startsWith("/api/resumes/")) {
      const base = path.basename(appRow.resume_url.split("?")[0] ?? "");
      if (base && base !== "." && base !== "..") {
        const resumeDir = getResumeDir();
        const candidatePath = path.resolve(resumeDir, base);
        if (candidatePath.startsWith(resumeDir + path.sep)) {
          try {
            const buf = await readFile(candidatePath);
            resumeText = extractReadableResumeText(buf);
          } catch {
            // Resume file may not exist on disk in synthetic test fixtures
          }
        }
      }
    }

    const screening = await screenCandidateApplication({
      jobTitle: appRow.posting_title || appRow.job_title || "Role",
      jobCategory: appRow.posting_category || "",
      jobDescription: appRow.posting_description || "",
      candidateName: appRow.candidate_name,
      coverNote: appRow.cover_note || "",
      resumeFilename: appRow.resume_filename || "",
      ...(resumeText ? { resumeText } : {}),
    });

    const screenedAt = new Date().toISOString();
    const result: HiringScreeningDto = {
      score: screening.score,
      shortlisted: screening.shortlisted,
      reason: screening.reason,
      mode: screening.mode,
      screenedAt,
    };

    await client.query(
      `UPDATE hiring_cases
       SET details = jsonb_set(coalesce(details, '{}'::jsonb), '{aiScreening}', $2::jsonb, true),
           revision = revision + 1
       WHERE application = $1`,
      [params.applicationId, JSON.stringify(result)],
    );

    await client.query(
      `UPDATE job_applications
       SET ai_score = $2,
           ai_reason = $3,
           updated_at = now()
       WHERE id = $1`,
      [params.applicationId, result.score, result.reason],
    );

    await client.query(
      `INSERT INTO hiring_events(application, actor, action, details)
       VALUES($1, $2, 'AI Screened', $3::jsonb)`,
      [params.applicationId, params.actorUserId, JSON.stringify(result)],
    );

    await client.query(
      `INSERT INTO audit_logs(actor_user_id, action, entity_type, entity_id, metadata)
       VALUES($1, 'hiring.ai_screened', 'hiring_case', $2, $3::jsonb)`,
      [params.actorUserId, params.applicationId, JSON.stringify(result)],
    );

    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

// ============================================================================
// B. Support Ticket AI Triage & Grounded Draft Reply
// ============================================================================

function inferPriority(text: string, currentPriority: string): string {
  const lower = text.toLowerCase();
  if (
    /\b(outage|production down|prod down|data loss|corrupt|corruption|breach|ransomware|critical)\b/.test(
      lower,
    )
  ) {
    return "Critical";
  }
  if (/\b(urgent|failover|deadlock|blocked|unresponsive|timeout|p1)\b/.test(lower)) {
    return "Urgent";
  }
  if (/\b(slow|latency|degraded|error|failing|backup|replication)\b/.test(lower)) {
    return "High";
  }
  if (/\b(question|how to|documentation|schedule|request)\b/.test(lower)) {
    return currentPriority === "Low" ? "Low" : "Medium";
  }
  return currentPriority || "Medium";
}

function inferCategory(text: string, currentCategory: string): string {
  const lower = text.toLowerCase();
  if (/\b(slow|query|index|vacuum|lock|deadlock|latency|cpu|performance|tuning)\b/.test(lower)) {
    return "Database Performance";
  }
  if (
    /\b(security|permission|access|role|auth|login|password|ssl|tls|audit|breach)\b/.test(lower)
  ) {
    return "Security & Access";
  }
  if (
    /\b(aws|rds|azure|gcp|cloud|backup|restore|failover|replica|migration|cluster)\b/.test(lower)
  ) {
    return "Cloud & Infrastructure";
  }
  if (/\b(invoice|billing|payment|contract|proposal|portal)\b/.test(lower)) {
    return "Billing & Portal";
  }
  return currentCategory || "General";
}

function assessSlaRisk(status: string, slaDueAt: Date | null, suggestedPriority: string): string {
  if (status === "Resolved" || status === "Closed") {
    return "Low (Closed/Resolved)";
  }
  if (slaDueAt) {
    const msLeft = slaDueAt.getTime() - Date.now();
    if (msLeft <= 0) return "Breached";
    if (msLeft <= 2 * 3_600_000) return "High";
    if (msLeft <= 8 * 3_600_000) return "Moderate";
    return "Low";
  }
  if (suggestedPriority === "Critical" || suggestedPriority === "Urgent") return "High";
  if (suggestedPriority === "High") return "Moderate";
  return "Low";
}

export async function triageSupportTicketInternal(params: {
  ticketId: string;
  actorUserId: string;
}): Promise<SupportTriageDto> {
  const db = getDb();
  const [ticket] = await db
    .select()
    .from(supportTickets)
    .where(eq(supportTickets.id, params.ticketId))
    .limit(1);
  if (!ticket) {
    throw new Error("Ticket not found");
  }

  // Strictly exclude internal staff notes (`isInternalNote = false` only)
  const publicMessages = await db
    .select({
      authorType: ticketMessages.authorType,
      authorName: ticketMessages.authorName,
      body: ticketMessages.body,
      createdAt: ticketMessages.createdAt,
    })
    .from(ticketMessages)
    .where(and(eq(ticketMessages.ticketId, ticket.id), eq(ticketMessages.isInternalNote, false)))
    .orderBy(asc(ticketMessages.createdAt));

  let linkedProject: { referenceCode: string; name: string; serviceDivision: string } | null = null;
  if (ticket.projectId) {
    const [proj] = await db
      .select({
        referenceCode: projects.referenceCode,
        name: projects.name,
        serviceDivision: projects.serviceDivision,
      })
      .from(projects)
      .where(eq(projects.id, ticket.projectId))
      .limit(1);
    linkedProject = proj ?? null;
  }

  const publicThreadText = publicMessages.map((m) => m.body).join("\n");
  const combinedPublicText = [
    ticket.subject,
    ticket.description,
    linkedProject ? `${linkedProject.name} ${linkedProject.serviceDivision}` : "",
    publicThreadText,
  ]
    .filter(Boolean)
    .join(" ")
    .slice(0, 1500);

  let sources: { title: string; url: string }[] = [];
  let sourceExcerpts: string[] = [];

  try {
    const chunks = await hybridRetrieve({
      query: combinedPublicText || ticket.subject,
      topK: 3,
      searchMode: "hybrid",
      vectorWeight: 0.6,
      keywordWeight: 0.4,
      rerankEnabled: true,
      embeddingConfig: {
        provider: "local",
        model: "unity-lexical-hash-v1",
        dimensions: 128,
      },
    });
    if (chunks.length > 0) {
      sources = chunks.slice(0, 3).map((c) => ({ title: c.sourceTitle, url: c.sourceUrl }));
      sourceExcerpts = chunks.slice(0, 3).map((c) => `${c.sourceTitle}: ${c.excerpt}`);
    }
  } catch {
    // Fall back to lightweight RAG corpus below
  }

  if (sources.length === 0) {
    try {
      const corpus = await buildRagCorpus();
      const docs = retrieveRelevantDocs(combinedPublicText || ticket.subject, corpus, 3);
      sources = docs.slice(0, 3).map((d) => ({ title: d.title, url: d.url }));
      sourceExcerpts = docs.slice(0, 3).map((d) => `${d.title}: ${d.text.slice(0, 220)}`);
    } catch {
      sources = [{ title: "Unity Support & Services", url: "/services" }];
    }
  }

  const suggestedPriority = inferPriority(combinedPublicText, ticket.priority);
  const suggestedCategory = inferCategory(combinedPublicText, ticket.category);
  const slaRisk = assessSlaRisk(ticket.status, ticket.slaDueAt, suggestedPriority);

  const projectContext = linkedProject
    ? ` for project ${linkedProject.referenceCode} (${linkedProject.name})`
    : "";
  const latestPublicSnippet =
    publicMessages.length > 0
      ? ` Latest client-visible message: "${publicMessages[publicMessages.length - 1]!.body.slice(0, 140)}".`
      : "";
  const summary = `Ticket ${ticket.referenceCode} ("${ticket.subject}")${projectContext} is categorized under ${suggestedCategory} with ${suggestedPriority} priority (SLA risk: ${slaRisk}).${latestPublicSnippet}`;

  const refGuidance =
    sourceExcerpts.length > 0
      ? `Based on our ${sources[0]?.title ?? "service documentation"}, we recommend reviewing the current configuration metrics, logs, and recent changes so our engineering team can validate root cause rapidly.`
      : `Our engineering team is reviewing the diagnostic details and will verify configuration, logs, and recent workload changes.`;

  const draftReply = [
    `Hello,`,
    ``,
    `Thank you for reaching out regarding ${ticket.referenceCode} (${ticket.subject})${projectContext}.`,
    `We have triaged this request under ${suggestedCategory} (${suggestedPriority} priority) and assigned it for active review. ${refGuidance}`,
    ``,
    `To help us expedite resolution, please confirm any recent maintenance windows, timestamps, or error excerpts observed in your environment.`,
    ``,
    `Best regards,`,
    `Unity Database Group Support`,
  ].join("\n");

  let result: SupportTriageDto = {
    suggestedPriority,
    suggestedCategory,
    slaRisk,
    summary,
    draftReply,
    sources,
    mode: "local",
  };

  const llmPrompt = [
    `You are an internal support triage assistant at Unity Database Group, LLC.`,
    `Do NOT mention internal notes. Produce ONLY advisory triage JSON.`,
    `Ticket: ${ticket.referenceCode} | Subject: ${ticket.subject} | Status: ${ticket.status}`,
    `Description: ${ticket.description.slice(0, 1000)}`,
    linkedProject ? `Project: ${linkedProject.referenceCode} ${linkedProject.name}` : "",
    publicThreadText ? `Client-visible thread:\n${publicThreadText.slice(0, 1500)}` : "",
    sourceExcerpts.length > 0 ? `Knowledge sources:\n${sourceExcerpts.join("\n")}` : "",
    `Return ONLY valid JSON: {"suggestedPriority":"Low|Medium|High|Urgent|Critical","suggestedCategory":"<category>","summary":"<1-2 sentences>","draftReply":"<polite client-facing draft reply>"}`,
  ]
    .filter(Boolean)
    .join("\n");

  const llmRes = await callConfiguredLlmJson<{
    suggestedPriority?: string;
    suggestedCategory?: string;
    summary?: string;
    draftReply?: string;
  }>(llmPrompt, 450);

  if (
    llmRes &&
    typeof llmRes.summary === "string" &&
    llmRes.summary.trim() &&
    typeof llmRes.draftReply === "string" &&
    llmRes.draftReply.trim()
  ) {
    const allowedPriorities = new Set(["Low", "Medium", "High", "Urgent", "Critical"]);
    const nextPriority =
      llmRes.suggestedPriority && allowedPriorities.has(llmRes.suggestedPriority)
        ? llmRes.suggestedPriority
        : suggestedPriority;
    result = {
      suggestedPriority: nextPriority,
      suggestedCategory: llmRes.suggestedCategory?.trim() || suggestedCategory,
      slaRisk: assessSlaRisk(ticket.status, ticket.slaDueAt, nextPriority),
      summary: llmRes.summary.trim(),
      draftReply: llmRes.draftReply.trim(),
      sources,
      mode: "ai",
    };
  }

  await db.insert(auditLogs).values({
    actorUserId: params.actorUserId,
    action: "support.ai_triaged",
    entityType: "support_ticket",
    entityId: ticket.id,
    metadata: {
      referenceCode: ticket.referenceCode,
      suggestedPriority: result.suggestedPriority,
      suggestedCategory: result.suggestedCategory,
      slaRisk: result.slaRisk,
      mode: result.mode,
    },
  });

  return result;
}

// ============================================================================
// C. CRM Proposal & Follow-Up AI Assist
// ============================================================================

export async function assistProposalDraftInternal(params: {
  leadId?: string;
  opportunityId?: string;
  title?: string;
  serviceDivision?: string;
  canViewValues: boolean;
  actorUserId: string;
}): Promise<ProposalDraftAssistDto> {
  const db = getDb();

  let oppInfo: {
    id: string;
    title: string;
    serviceDivision: string;
    stage: string;
    valueCents: number | null;
    currency: string;
    companyName: string | null;
  } | null = null;

  if (params.opportunityId) {
    const [opp] = await db
      .select({
        id: crmOpportunities.id,
        title: crmOpportunities.title,
        serviceDivision: crmOpportunities.serviceDivision,
        stage: crmOpportunities.stage,
        valueCents: crmOpportunities.valueCents,
        currency: crmOpportunities.currency,
        orgName: crmOrganizations.legalName,
        clientName: clients.companyName,
      })
      .from(crmOpportunities)
      .leftJoin(crmOrganizations, eq(crmOpportunities.organizationId, crmOrganizations.id))
      .leftJoin(clients, eq(crmOpportunities.clientId, clients.id))
      .where(eq(crmOpportunities.id, params.opportunityId))
      .limit(1);

    if (opp) {
      oppInfo = {
        id: opp.id,
        title: opp.title,
        serviceDivision: opp.serviceDivision,
        stage: opp.stage,
        valueCents: params.canViewValues ? opp.valueCents : null,
        currency: opp.currency,
        companyName: opp.orgName || opp.clientName || null,
      };
    }
  }

  let leadInfo: {
    id: string;
    name: string;
    company: string;
    serviceInterest: string;
    serviceDivision: string;
    message: string;
    estimatedBudgetCents: number | null;
    currency: string;
  } | null = null;

  if (params.leadId) {
    const [lead] = await db
      .select({
        id: leads.id,
        name: leads.name,
        company: leads.company,
        serviceInterest: leads.serviceInterest,
        serviceDivision: leads.serviceDivision,
        message: leads.message,
        estimatedBudgetCents: leads.estimatedBudgetCents,
        currency: leads.currency,
      })
      .from(leads)
      .where(eq(leads.id, params.leadId))
      .limit(1);

    if (lead) {
      leadInfo = {
        id: lead.id,
        name: lead.name,
        company: lead.company,
        serviceInterest: lead.serviceInterest,
        serviceDivision: lead.serviceDivision,
        message: lead.message,
        estimatedBudgetCents: params.canViewValues ? lead.estimatedBudgetCents : null,
        currency: lead.currency,
      };
    }
  }

  const [publishedServices, publishedCases] = await Promise.all([
    db
      .select({
        id: servicesTable.id,
        title: servicesTable.title,
        category: servicesTable.category,
        description: servicesTable.description,
      })
      .from(servicesTable)
      .where(eq(servicesTable.status, "Published")),
    db
      .select({
        id: caseStudies.id,
        title: caseStudies.title,
        category: caseStudies.category,
        content: caseStudies.content,
      })
      .from(caseStudies)
      .where(eq(caseStudies.status, "Published")),
  ]);

  const division =
    params.serviceDivision?.trim() ||
    oppInfo?.serviceDivision ||
    leadInfo?.serviceDivision ||
    leadInfo?.serviceInterest ||
    "Database & Cloud Engineering";
  const subjectTitle =
    params.title?.trim() ||
    oppInfo?.title ||
    (leadInfo?.company ? `${leadInfo.company} Database Engagement` : "Enterprise Data Engagement");
  const clientLabel = oppInfo?.companyName || leadInfo?.company || leadInfo?.name || "the client";

  const queryTerms = `${subjectTitle} ${division} ${leadInfo?.message ?? ""}`
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 2);

  const matchedServices = publishedServices
    .map((s) => ({
      ...s,
      hits: queryTerms.filter((t) =>
        `${s.title} ${s.category} ${s.description}`.toLowerCase().includes(t),
      ).length,
    }))
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 3);

  const matchedCases = publishedCases
    .map((c) => ({
      ...c,
      hits: queryTerms.filter((t) =>
        `${c.title} ${c.category} ${c.content}`.toLowerCase().includes(t),
      ).length,
    }))
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 2);

  const serviceListText =
    matchedServices.length > 0
      ? matchedServices.map((s) => s.title).join(", ")
      : "Database Architecture, Performance Optimization, and Cloud Readiness";
  const caseRefText =
    matchedCases.length > 0
      ? ` Informed by proven delivery patterns from ${matchedCases.map((c) => `"${c.title}"`).join(" and ")}.`
      : "";

  // Strictly omit monetary context unless crm:view_values is granted
  const valueClause =
    params.canViewValues && oppInfo?.valueCents
      ? ` Target commercial envelope: ${formatMoneyCents(oppInfo.valueCents, oppInfo.currency)}.`
      : params.canViewValues && leadInfo?.estimatedBudgetCents
        ? ` Stated budget envelope: ${formatMoneyCents(leadInfo.estimatedBudgetCents, leadInfo.currency)}.`
        : "";

  const executiveSummary =
    `Unity Database Group proposes a structured ${division} engagement ("${subjectTitle}") for ${clientLabel}, covering ${serviceListText}.${caseRefText}${valueClause}`.trim();

  const scopeBullets = [
    `Discovery & Baseline Assessment across current ${division} workloads, schemas, and operational SLAs.`,
    ...(matchedServices.length > 0
      ? matchedServices.map(
          (s) =>
            `${s.title}: ${s.description ? s.description.slice(0, 140) : "Architecture review, remediation plan, and guided execution."}`,
        )
      : [
          "Architecture & High-Availability Design: resilience modeling, failover validation, and backup verification.",
          "Performance & Security Hardening: query/index tuning, least-privilege access controls, and encryption checks.",
        ]),
    leadInfo?.message
      ? `Targeted remediation addressing client inquiry: "${leadInfo.message.slice(0, 160)}".`
      : "Controlled cutover rehearsal, rollback verification, and post-deployment operational handover.",
  ].slice(0, 5);

  const deliverables = [
    "Current-State Architecture & Risk Assessment Report",
    "Prioritized Implementation & Migration Runbook",
    "Performance Benchmark & Security Validation Checklist",
    "Production Readiness Sign-Off & Team Handover Guide",
  ];

  let draft: ProposalDraftAssistDto = {
    executiveSummary,
    scopeBullets,
    deliverables,
    mode: "local",
  };

  const llmPrompt = [
    `You are a solutions architect at Unity Database Group, LLC preparing a non-binding proposal draft.`,
    `Title: ${subjectTitle}`,
    `Client: ${clientLabel}`,
    `Service Division: ${division}`,
    leadInfo?.message ? `Client Inquiry: ${leadInfo.message.slice(0, 600)}` : "",
    valueClause ? valueClause : "Do NOT invent or include any pricing, dollar amounts, or budgets.",
    `Unity Services: ${serviceListText}`,
    `Return ONLY valid JSON: {"executiveSummary":"<2-3 sentences>","scopeBullets":["..."],"deliverables":["..."]}`,
  ]
    .filter(Boolean)
    .join("\n");

  const llmRes = await callConfiguredLlmJson<{
    executiveSummary?: string;
    scopeBullets?: unknown;
    deliverables?: unknown;
  }>(llmPrompt, 500);

  if (llmRes && typeof llmRes.executiveSummary === "string" && llmRes.executiveSummary.trim()) {
    const nextScope = normalizeStringArray(llmRes.scopeBullets, 6);
    const nextDeliverables = normalizeStringArray(llmRes.deliverables, 6);
    if (nextScope.length > 0 && nextDeliverables.length > 0) {
      draft = {
        executiveSummary: llmRes.executiveSummary.trim(),
        scopeBullets: nextScope,
        deliverables: nextDeliverables,
        mode: "ai",
      };
    }
  }

  await db.insert(auditLogs).values({
    actorUserId: params.actorUserId,
    action: "proposal.ai_assisted",
    entityType: "proposal_draft",
    entityId: params.opportunityId ?? params.leadId ?? "draft",
    metadata: {
      title: subjectTitle,
      canViewValues: params.canViewValues,
      mode: draft.mode,
    },
  });

  return draft;
}

// ============================================================================
// D. Executive BI AI Briefing
// ============================================================================

export async function generateBiBriefingInternal(params: {
  biSnapshot: BiSnapshotLike;
  actorUserId: string;
}): Promise<BiBriefingDto> {
  const { biSnapshot } = params;
  const currency = biSnapshot.currency || "USD";
  const generatedAt = new Date().toISOString();

  const highlights: string[] = [];
  const risks: string[] = [];
  const recommendations: string[] = [];

  if (biSnapshot.crm) {
    const pipelineVal =
      biSnapshot.crm.canViewValues && biSnapshot.crm.pipelineValueByCurrency
        ? biSnapshot.crm.pipelineValueByCurrency[currency]
        : null;
    const pipelineText =
      typeof pipelineVal === "number"
        ? ` with ${formatMoneyCents(pipelineVal, currency)} in open ${currency} pipeline`
        : "";
    highlights.push(
      `CRM: ${biSnapshot.crm.leadCount} active leads (${biSnapshot.crm.recentLeadCount} in last ${biSnapshot.days}d), ${biSnapshot.crm.openOpportunityCount} open and ${biSnapshot.crm.wonOpportunityCount} won opportunities${pipelineText}.`,
    );
    if (biSnapshot.crm.openOpportunityCount > 0) {
      recommendations.push(
        `Advance the ${biSnapshot.crm.openOpportunityCount} open CRM opportunities through proposal review and qualification.`,
      );
    }
  }

  if (biSnapshot.projects) {
    highlights.push(
      `Delivery: ${biSnapshot.projects.activeProjects} active projects (${biSnapshot.projects.completedProjects} completed), ${biSnapshot.projects.completedTasks}/${biSnapshot.projects.totalTasks} tasks done, and ${biSnapshot.projects.periodBillableHours}h billable logged in the last ${biSnapshot.days}d.`,
    );
    if (biSnapshot.projects.overdueProjects > 0 || biSnapshot.projects.overdueTasks > 0) {
      risks.push(
        `Delivery schedule risk: ${biSnapshot.projects.overdueProjects} overdue project(s) and ${biSnapshot.projects.overdueTasks} overdue task(s).`,
      );
      recommendations.push(
        "Rebalance delivery capacity and resolve overdue project tasks in /admin/my-tasks and /admin/projects.",
      );
    }
  }

  if (biSnapshot.finance) {
    highlights.push(
      `Finance (${currency}): ${formatMoneyCents(biSnapshot.finance.collectedCents, currency)} collected of ${formatMoneyCents(biSnapshot.finance.invoicedCents, currency)} invoiced; net cashflow ${formatMoneyCents(biSnapshot.finance.netCashflowCents, currency)}.`,
    );
    if (biSnapshot.finance.overdueInvoicesCount > 0) {
      risks.push(
        `Receivables risk: ${biSnapshot.finance.overdueInvoicesCount} overdue invoice(s) totaling ${formatMoneyCents(biSnapshot.finance.overdueCents, currency)}.`,
      );
      recommendations.push(
        "Prioritize collections follow-up on overdue invoices in /admin/finance.",
      );
    }
    if (biSnapshot.finance.netCashflowCents < 0) {
      risks.push(
        `Negative net cashflow in ${currency}: ${formatMoneyCents(biSnapshot.finance.netCashflowCents, currency)}.`,
      );
    }
  }

  if (biSnapshot.projectMargins && biSnapshot.projectMargins.length > 0) {
    const top = biSnapshot.projectMargins[0]!;
    highlights.push(
      `Project Margins: tracking ${biSnapshot.projectMargins.length} project(s); top tracked ${top.referenceCode} (${top.projectName}) at ${formatMoneyCents(top.marginCents, top.currency)} margin.`,
    );
  }

  if (biSnapshot.support) {
    highlights.push(
      `Support: ${biSnapshot.support.openTickets} open/assigned, ${biSnapshot.support.inProgressTickets} in progress, and ${biSnapshot.support.resolvedTickets + biSnapshot.support.closedTickets} resolved/closed tickets.`,
    );
    if (biSnapshot.support.highPriorityOpen > 0) {
      risks.push(
        `Support SLA risk: ${biSnapshot.support.highPriorityOpen} high-priority/urgent/critical ticket(s) remain unresolved.`,
      );
      recommendations.push(
        "Triage unresolved high-priority support tickets and draft responses in /admin/support.",
      );
    }
  }

  if (biSnapshot.hr) {
    const attHours = Number((biSnapshot.hr.attendanceMinutesInPeriod / 60).toFixed(1));
    highlights.push(
      `People/HR: ${biSnapshot.hr.activePersonnel} active and ${biSnapshot.hr.onboardingPersonnel} onboarding personnel; ${attHours}h attendance logged in period.`,
    );
    if (biSnapshot.hr.pendingLeaveRequests > 0) {
      risks.push(
        `Workforce planning: ${biSnapshot.hr.pendingLeaveRequests} pending leave request(s) awaiting review.`,
      );
      recommendations.push("Review pending leave requests in /admin/hr to confirm coverage.");
    }
  }

  if (highlights.length === 0) {
    highlights.push(`No operational metrics permitted for the current role.`);
  }
  if (risks.length === 0) {
    risks.push("No critical cross-module threshold breaches detected in the selected window.");
  }
  if (recommendations.length === 0) {
    recommendations.push("Maintain current operational cadence and monitor weekly BI trends.");
  }

  const permittedModules = Object.entries(biSnapshot.permissions)
    .filter(([key, val]) => key !== "crmValues" && Boolean(val))
    .map(([key]) => key.toUpperCase());

  const headline = `${biSnapshot.days}-Day Executive Briefing (${currency}) across ${permittedModules.join(", ") || "Permitted Modules"}`;

  let briefing: BiBriefingDto = {
    headline,
    highlights,
    risks,
    recommendations,
    mode: "local",
    generatedAt,
  };

  // Pass ONLY the already RBAC-filtered & masked biSnapshot to optional LLM
  const llmPrompt = [
    `You are an executive operations analyst for Unity Database Group, LLC.`,
    `Summarize ONLY the RBAC-filtered JSON snapshot below. Never invent numbers or unmasked fields.`,
    JSON.stringify({
      days: biSnapshot.days,
      currency,
      crm: biSnapshot.crm,
      projects: biSnapshot.projects,
      finance: biSnapshot.finance,
      support: biSnapshot.support,
      hr: biSnapshot.hr,
      projectMargins: biSnapshot.projectMargins ?? null,
    }),
    `Return ONLY valid JSON: {"headline":"<concise headline>","highlights":["..."],"risks":["..."],"recommendations":["..."]}`,
  ].join("\n");

  const llmRes = await callConfiguredLlmJson<{
    headline?: string;
    highlights?: unknown;
    risks?: unknown;
    recommendations?: unknown;
  }>(llmPrompt, 550);

  if (llmRes && typeof llmRes.headline === "string" && llmRes.headline.trim()) {
    const nextHighlights = normalizeStringArray(llmRes.highlights, 6);
    const nextRisks = normalizeStringArray(llmRes.risks, 6);
    const nextRecs = normalizeStringArray(llmRes.recommendations, 6);
    if (nextHighlights.length > 0 && nextRisks.length > 0 && nextRecs.length > 0) {
      briefing = {
        headline: llmRes.headline.trim(),
        highlights: nextHighlights,
        risks: nextRisks,
        recommendations: nextRecs,
        mode: "ai",
        generatedAt,
      };
    }
  }

  const db = getDb();
  await db.insert(auditLogs).values({
    actorUserId: params.actorUserId,
    action: "bi.ai_briefing_generated",
    entityType: "business_intelligence",
    entityId: params.actorUserId,
    metadata: {
      days: biSnapshot.days,
      currency,
      mode: briefing.mode,
      permittedModules,
    },
  });

  return briefing;
}
