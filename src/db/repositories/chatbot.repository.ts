import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import {
  chatbotChunks,
  chatbotConversations,
  chatbotDocuments,
  chatbotEmbeddingJobs,
  chatbotEvaluations,
  chatbotFeedback,
  chatbotKnowledgeSources,
  chatbotLeads,
  chatbotMessages,
  chatbotMessageSources,
  chatbotPromptVersions,
  chatbotSettings,
  crmActivities,
  leadEvents,
  leads,
  notifications,
  type ChatbotAppearance,
  type ChatbotMonitoring,
} from "../schema";

export type ChatbotSettingsDto = {
  enabled: boolean;
  displayName: string;
  defaultLanguage: string;
  welcomeMessage: string;
  availabilityMessage: string;
  aiProvider: "gemini" | "openai";
  aiModel: string;
  fallbackProvider: "local" | "gemini" | "openai";
  temperature: number;
  maxOutputTokens: number;
  timeoutMs: number;
  streamingEnabled: boolean;
  embeddingProvider: "local" | "gemini" | "openai";
  embeddingModel: string;
  embeddingDimensions: number;
  embeddingBatchSize: number;
  searchMode: "hybrid" | "vector" | "keyword";
  topK: number;
  vectorWeight: number;
  keywordWeight: number;
  rerankEnabled: boolean;
  contextTokenBudget: number;
  groundingPolicy: "strict" | "balanced";
  historyLength: number;
  retentionDays: number;
  storeTranscripts: boolean;
  collectFeedback: boolean;
  leadCaptureEnabled: boolean;
  leadRequirePhone: boolean;
  leadEscalationMessage: string;
  rateLimitPerMinute: number;
  maxMessageLength: number;
  allowedOrigins: string;
  appearance: ChatbotAppearance;
  monitoring: ChatbotMonitoring;
};

export const DEFAULT_CHATBOT_SETTINGS: ChatbotSettingsDto = {
  enabled: true,
  displayName: "Unity AI Assistant",
  defaultLanguage: "en",
  welcomeMessage:
    "Hello! Welcome to Unity. How can I help you with your database and cloud challenges today?",
  availabilityMessage: "Here to help you move forward",
  aiProvider: "gemini",
  aiModel: "gemini-2.5-flash",
  fallbackProvider: "local",
  temperature: 0.3,
  maxOutputTokens: 450,
  timeoutMs: 15000,
  streamingEnabled: true,
  embeddingProvider: "local",
  embeddingModel: "unity-lexical-hash-v1",
  embeddingDimensions: 128,
  embeddingBatchSize: 16,
  searchMode: "hybrid",
  topK: 5,
  vectorWeight: 0.6,
  keywordWeight: 0.4,
  rerankEnabled: true,
  contextTokenBudget: 2400,
  groundingPolicy: "strict",
  historyLength: 8,
  retentionDays: 90,
  storeTranscripts: true,
  collectFeedback: true,
  leadCaptureEnabled: true,
  leadRequirePhone: false,
  leadEscalationMessage:
    "Would you like to share your contact details so a Unity database specialist can follow up?",
  rateLimitPerMinute: 30,
  maxMessageLength: 1000,
  allowedOrigins: "*",
  appearance: {
    primaryColor: "#5a287f",
    secondaryColor: "#f3ebfb",
    headerBg: "linear-gradient(135deg, #4b1d70, #7c3aed)",
    position: "bottom-right",
    desktopWidth: 380,
    showCitations: true,
    showFeedback: true,
    showLeadForm: true,
    autoGreeting: true,
    suggestedQuestions: [
      "What services does Unity offer?",
      "Which database platforms do you support?",
      "Do you provide ongoing DBA support?",
      "How can I request a consultation?",
    ],
  },
  monitoring: {
    errorAlertsEnabled: true,
    dailyTokenLimit: 500000,
    costAlertUsd: 25,
  },
};

export async function getChatbotSettings(): Promise<ChatbotSettingsDto> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(chatbotSettings)
    .where(eq(chatbotSettings.id, "default"))
    .limit(1);

  if (!row) return DEFAULT_CHATBOT_SETTINGS;
  return {
    enabled: row.enabled,
    displayName: row.displayName,
    defaultLanguage: row.defaultLanguage,
    welcomeMessage: row.welcomeMessage,
    availabilityMessage: row.availabilityMessage,
    aiProvider: (row.aiProvider === "openai" ? "openai" : "gemini") as "gemini" | "openai",
    aiModel: row.aiModel,
    fallbackProvider: (["local", "gemini", "openai"].includes(row.fallbackProvider)
      ? row.fallbackProvider
      : "local") as "local" | "gemini" | "openai",
    temperature: row.temperature,
    maxOutputTokens: row.maxOutputTokens,
    timeoutMs: row.timeoutMs,
    streamingEnabled: row.streamingEnabled,
    embeddingProvider: (["local", "gemini", "openai"].includes(row.embeddingProvider)
      ? row.embeddingProvider
      : "local") as "local" | "gemini" | "openai",
    embeddingModel: row.embeddingModel,
    embeddingDimensions: row.embeddingDimensions,
    embeddingBatchSize: row.embeddingBatchSize,
    searchMode: (["hybrid", "vector", "keyword"].includes(row.searchMode)
      ? row.searchMode
      : "hybrid") as "hybrid" | "vector" | "keyword",
    topK: row.topK,
    vectorWeight: row.vectorWeight,
    keywordWeight: row.keywordWeight,
    rerankEnabled: row.rerankEnabled,
    contextTokenBudget: row.contextTokenBudget,
    groundingPolicy: (row.groundingPolicy === "balanced" ? "balanced" : "strict") as
      "strict" | "balanced",
    historyLength: row.historyLength,
    retentionDays: row.retentionDays,
    storeTranscripts: row.storeTranscripts,
    collectFeedback: row.collectFeedback,
    leadCaptureEnabled: row.leadCaptureEnabled,
    leadRequirePhone: row.leadRequirePhone,
    leadEscalationMessage: row.leadEscalationMessage,
    rateLimitPerMinute: row.rateLimitPerMinute,
    maxMessageLength: row.maxMessageLength,
    allowedOrigins: row.allowedOrigins,
    appearance: row.appearance ?? DEFAULT_CHATBOT_SETTINGS.appearance,
    monitoring: row.monitoring ?? DEFAULT_CHATBOT_SETTINGS.monitoring,
  };
}

export async function saveChatbotSettings(input: ChatbotSettingsDto) {
  const db = getDb();
  await db
    .insert(chatbotSettings)
    .values({
      id: "default",
      ...input,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: chatbotSettings.id,
      set: {
        ...input,
        updatedAt: new Date(),
      },
    });
  return getChatbotSettings();
}

export async function getPublishedPromptVersion() {
  const db = getDb();
  const [published] = await db
    .select()
    .from(chatbotPromptVersions)
    .where(eq(chatbotPromptVersions.status, "Published"))
    .orderBy(desc(chatbotPromptVersions.version))
    .limit(1);

  if (published) return published;

  const [created] = await db
    .insert(chatbotPromptVersions)
    .values({
      version: 1,
      status: "Published",
      assistantName: "Unity AI Assistant",
      welcomeMessage: DEFAULT_CHATBOT_SETTINGS.welcomeMessage,
      communicationStyle: "Professional, clear, consultative, and concise",
      supportedLanguages: "English",
      responseLength: "concise",
      suggestedQuestions: DEFAULT_CHATBOT_SETTINGS.appearance.suggestedQuestions,
      escalationWording: DEFAULT_CHATBOT_SETTINGS.leadEscalationMessage,
      businessInstructions:
        "Focus on Unity Database Group's database performance, data security, cloud readiness, reporting & insights, and ongoing DBA support capabilities.",
      createdBy: "system",
      publishedAt: new Date(),
    })
    .returning();

  return created!;
}

export async function listPromptVersions() {
  const db = getDb();
  await getPublishedPromptVersion();
  return db.select().from(chatbotPromptVersions).orderBy(desc(chatbotPromptVersions.version));
}

export async function createPromptVersion(data: {
  assistantName: string;
  welcomeMessage: string;
  communicationStyle: string;
  supportedLanguages: string;
  responseLength: string;
  suggestedQuestions: string[];
  escalationWording: string;
  businessInstructions: string;
  createdBy: string;
  publish?: boolean;
}) {
  const db = getDb();
  const latest = await db
    .select({ v: chatbotPromptVersions.version })
    .from(chatbotPromptVersions)
    .orderBy(desc(chatbotPromptVersions.version))
    .limit(1);
  const nextVersion = (latest[0]?.v ?? 0) + 1;

  return db.transaction(async (tx) => {
    if (data.publish) {
      await tx
        .update(chatbotPromptVersions)
        .set({ status: "Archived" })
        .where(eq(chatbotPromptVersions.status, "Published"));
    }
    const [row] = await tx
      .insert(chatbotPromptVersions)
      .values({
        version: nextVersion,
        status: data.publish ? "Published" : "Draft",
        assistantName: data.assistantName,
        welcomeMessage: data.welcomeMessage,
        communicationStyle: data.communicationStyle,
        supportedLanguages: data.supportedLanguages,
        responseLength: data.responseLength,
        suggestedQuestions: data.suggestedQuestions,
        escalationWording: data.escalationWording,
        businessInstructions: data.businessInstructions,
        createdBy: data.createdBy,
        publishedAt: data.publish ? new Date() : null,
      })
      .returning();
    return row!;
  });
}

export async function publishPromptVersion(id: string) {
  const db = getDb();
  await db.transaction(async (tx) => {
    await tx
      .update(chatbotPromptVersions)
      .set({ status: "Archived" })
      .where(eq(chatbotPromptVersions.status, "Published"));
    await tx
      .update(chatbotPromptVersions)
      .set({ status: "Published", publishedAt: new Date() })
      .where(eq(chatbotPromptVersions.id, id));
  });
}

export async function recordConversationTurn(params: {
  conversationId?: string | undefined;
  visitorId?: string | undefined;
  userMessage: string;
  assistantReply: string;
  model: string;
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  fallbackUsed: boolean;
  isPlayground?: boolean | undefined;
  sources: { chunkId: string; title: string; url: string; score: number; excerpt: string }[];
}) {
  const db = getDb();
  let convId = params.conversationId;

  if (!convId) {
    const [created] = await db
      .insert(chatbotConversations)
      .values({
        visitorId: params.visitorId ?? "",
        title: params.userMessage.slice(0, 80),
        modelUsed: params.model,
        isPlayground: Boolean(params.isPlayground),
        messageCount: 0,
      })
      .returning();
    convId = created!.id;
  }

  const [userMsg] = await db
    .insert(chatbotMessages)
    .values({
      conversationId: convId,
      role: "user",
      content: params.userMessage,
      model: params.model,
    })
    .returning();

  const [assistantMsg] = await db
    .insert(chatbotMessages)
    .values({
      conversationId: convId,
      role: "assistant",
      content: params.assistantReply,
      model: params.model,
      latencyMs: params.latencyMs,
      promptTokens: params.promptTokens,
      completionTokens: params.completionTokens,
      fallbackUsed: params.fallbackUsed,
    })
    .returning();

  if (assistantMsg && params.sources.length > 0) {
    await db.insert(chatbotMessageSources).values(
      params.sources.map((s) => ({
        messageId: assistantMsg.id,
        chunkId: s.chunkId,
        sourceTitle: s.title,
        sourceUrl: s.url,
        score: s.score,
        excerpt: s.excerpt.slice(0, 240),
      })),
    );
  }

  await db
    .update(chatbotConversations)
    .set({
      modelUsed: params.model,
      messageCount: sql`${chatbotConversations.messageCount} + 2`,
      lastActivityAt: new Date(),
    })
    .where(eq(chatbotConversations.id, convId));

  return {
    conversationId: convId,
    userMessageId: userMsg?.id ?? "",
    assistantMessageId: assistantMsg?.id ?? "",
  };
}

export async function saveChatbotLead(
  params: {
    conversationId?: string | undefined;
    name: string;
    email: string;
    company: string;
    phone?: string | undefined;
    serviceInterest: string;
    message: string;
    consentGiven: boolean;
  },
  db: UnityDb = getDb(),
) {
  if (!params.consentGiven) {
    throw new Error("Consent is required before submitting your contact details.");
  }

  const normalizedEmail = params.email.trim().toLowerCase();
  const cleanName = params.name.trim();
  const cleanCompany = params.company.trim();
  const cleanInterest = params.serviceInterest.trim() || "Database Consulting";
  const fullMessage = params.phone?.trim()
    ? `${params.message.trim()} (Phone: ${params.phone.trim()})`
    : params.message.trim();
  const now = new Date();

  return db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: leads.id })
      .from(leads)
      .where(and(sql`lower(${leads.email}) = ${normalizedEmail}`, isNull(leads.archivedAt)))
      .orderBy(desc(leads.createdAt))
      .limit(1);

    const isDeduplicated = Boolean(existing[0]);
    const leadId = existing[0]?.id ?? `lead-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

    if (!existing[0]) {
      await tx.insert(leads).values({
        id: leadId,
        name: cleanName,
        email: normalizedEmail,
        company: cleanCompany,
        phoneOrRole: params.phone?.trim() ?? "",
        serviceInterest: cleanInterest,
        status: "New",
        source: "AI Chatbot",
        priority: "Medium",
        message: fullMessage,
        displayDate: now.toLocaleDateString("en-US"),
        lastActivityAt: now,
      });

      await tx.insert(leadEvents).values({
        leadId,
        eventType: "submitted",
        note: `Chatbot inquiry captured (${cleanInterest})`,
      });

      await tx.insert(crmActivities).values({
        entityType: "lead",
        entityId: leadId,
        activityType: "note",
        summary: `Lead captured via AI Chatbot (${cleanInterest})`,
        metadata: {
          source: "AI Chatbot",
          conversationId: params.conversationId ?? null,
        },
      });
    } else {
      await tx
        .update(leads)
        .set({ lastActivityAt: now, updatedAt: now })
        .where(eq(leads.id, leadId));

      await tx.insert(leadEvents).values({
        leadId,
        eventType: "chatbot_inquiry",
        note: `Follow-up chatbot inquiry (${cleanInterest}): ${fullMessage.slice(0, 200)}`,
      });

      await tx.insert(crmActivities).values({
        entityType: "lead",
        entityId: leadId,
        activityType: "note",
        summary: `Repeat chatbot inquiry captured (${cleanInterest})`,
        metadata: {
          source: "AI Chatbot",
          deduplicated: true,
          conversationId: params.conversationId ?? null,
        },
      });
    }

    await tx.insert(chatbotLeads).values({
      conversationId: params.conversationId || null,
      leadId,
      serviceInterest: cleanInterest,
      consentGiven: true,
    });

    if (params.conversationId) {
      await tx
        .update(chatbotConversations)
        .set({ leadStatus: "Captured", lastActivityAt: now })
        .where(eq(chatbotConversations.id, params.conversationId));
    }

    await tx.insert(notifications).values({
      category: "New lead",
      title: `Chatbot Lead: ${cleanName}`,
      message: `${cleanCompany || "Visitor"} (${normalizedEmail}) inquired about ${cleanInterest}.`,
      linkUrl: `/admin/leads?tab=inbox&leadId=${encodeURIComponent(leadId)}`,
    });

    return { leadId, deduplicated: isDeduplicated };
  });
}

export async function listChatbotSources() {
  const db = getDb();
  const sources = await db
    .select()
    .from(chatbotKnowledgeSources)
    .orderBy(desc(chatbotKnowledgeSources.updatedAt));
  const chunkCounts = await db
    .select({
      sourceId: chatbotChunks.sourceId,
      count: sql<number>`count(*)::int`,
    })
    .from(chatbotChunks)
    .groupBy(chatbotChunks.sourceId);
  const countMap = new Map(chunkCounts.map((c) => [c.sourceId, c.count]));
  return sources.map((s) => ({
    ...s,
    chunkCount: countMap.get(s.id) ?? 0,
    lastIndexedAt: s.lastIndexedAt?.toISOString() ?? null,
    updatedAt: s.updatedAt.toISOString(),
  }));
}

export async function listChatbotDocuments() {
  const db = getDb();
  const docs = await db.select().from(chatbotDocuments).orderBy(desc(chatbotDocuments.createdAt));
  return docs.map((d) => ({
    ...d,
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
  }));
}

export async function listChatbotJobs() {
  const db = getDb();
  const jobs = await db
    .select()
    .from(chatbotEmbeddingJobs)
    .orderBy(desc(chatbotEmbeddingJobs.createdAt))
    .limit(40);
  return jobs.map((j) => ({
    ...j,
    createdAt: j.createdAt.toISOString(),
  }));
}

export async function listChatbotConversations(includePlayground = false) {
  const db = getDb();
  const rows = includePlayground
    ? await db
        .select()
        .from(chatbotConversations)
        .orderBy(desc(chatbotConversations.lastActivityAt))
        .limit(100)
    : await db
        .select()
        .from(chatbotConversations)
        .where(eq(chatbotConversations.isPlayground, false))
        .orderBy(desc(chatbotConversations.lastActivityAt))
        .limit(100);
  return rows.map((r) => ({
    ...r,
    createdAt: r.createdAt.toISOString(),
    lastActivityAt: r.lastActivityAt.toISOString(),
  }));
}

export async function getChatbotConversationDetail(conversationId: string) {
  const db = getDb();
  const [conv] = await db
    .select()
    .from(chatbotConversations)
    .where(eq(chatbotConversations.id, conversationId))
    .limit(1);
  if (!conv) return null;

  const msgs = await db
    .select()
    .from(chatbotMessages)
    .where(eq(chatbotMessages.conversationId, conversationId))
    .orderBy(chatbotMessages.createdAt);

  const fb = await db
    .select()
    .from(chatbotFeedback)
    .where(eq(chatbotFeedback.conversationId, conversationId));

  const sourcesByMsg = new Map<string, { title: string; url: string; score: number }[]>();
  for (const m of msgs) {
    if (m.role === "assistant") {
      const srcs = await db
        .select()
        .from(chatbotMessageSources)
        .where(eq(chatbotMessageSources.messageId, m.id));
      sourcesByMsg.set(
        m.id,
        srcs.map((s) => ({ title: s.sourceTitle, url: s.sourceUrl, score: s.score })),
      );
    }
  }

  return {
    ...conv,
    createdAt: conv.createdAt.toISOString(),
    lastActivityAt: conv.lastActivityAt.toISOString(),
    messages: msgs.map((m) => ({
      ...m,
      createdAt: m.createdAt.toISOString(),
      sources: sourcesByMsg.get(m.id) ?? [],
    })),
    feedback: fb.map((f) => ({ ...f, createdAt: f.createdAt.toISOString() })),
  };
}

export async function getChatbotAnalytics() {
  const db = getDb();
  const [convTotals] = await db
    .select({
      totalConversations: sql<number>`count(*)::int`,
      escalatedCount: sql<number>`count(*) filter (where ${chatbotConversations.escalated} = true)::int`,
      leadCount: sql<number>`count(*) filter (where ${chatbotConversations.leadStatus} = 'Captured')::int`,
    })
    .from(chatbotConversations)
    .where(eq(chatbotConversations.isPlayground, false));

  const [msgTotals] = await db
    .select({
      totalMessages: sql<number>`count(*)::int`,
      assistantMessages: sql<number>`count(*) filter (where ${chatbotMessages.role} = 'assistant')::int`,
      avgLatencyMs: sql<number>`coalesce(avg(${chatbotMessages.latencyMs}) filter (where ${chatbotMessages.role} = 'assistant'), 0)::int`,
      fallbackCount: sql<number>`count(*) filter (where ${chatbotMessages.fallbackUsed} = true)::int`,
      totalPromptTokens: sql<number>`coalesce(sum(${chatbotMessages.promptTokens}), 0)::int`,
      totalCompletionTokens: sql<number>`coalesce(sum(${chatbotMessages.completionTokens}), 0)::int`,
    })
    .from(chatbotMessages);

  const [fbTotals] = await db
    .select({
      up: sql<number>`count(*) filter (where ${chatbotFeedback.rating} = 'up')::int`,
      down: sql<number>`count(*) filter (where ${chatbotFeedback.rating} = 'down')::int`,
    })
    .from(chatbotFeedback);

  const topSources = await db
    .select({
      title: chatbotMessageSources.sourceTitle,
      url: chatbotMessageSources.sourceUrl,
      hits: sql<number>`count(*)::int`,
    })
    .from(chatbotMessageSources)
    .groupBy(chatbotMessageSources.sourceTitle, chatbotMessageSources.sourceUrl)
    .orderBy(desc(sql`count(*)`))
    .limit(8);

  const totalConv = convTotals?.totalConversations ?? 0;
  const assistantCount = msgTotals?.assistantMessages ?? 0;
  const fallbackCount = msgTotals?.fallbackCount ?? 0;
  const totalTokens = (msgTotals?.totalPromptTokens ?? 0) + (msgTotals?.totalCompletionTokens ?? 0);

  return {
    totalConversations: totalConv,
    totalMessages: msgTotals?.totalMessages ?? 0,
    avgLatencyMs: msgTotals?.avgLatencyMs ?? 0,
    fallbackRate: assistantCount > 0 ? Math.round((fallbackCount / assistantCount) * 100) : 0,
    escalationRate:
      totalConv > 0 ? Math.round(((convTotals?.escalatedCount ?? 0) / totalConv) * 100) : 0,
    leadConversionRate:
      totalConv > 0 ? Math.round(((convTotals?.leadCount ?? 0) / totalConv) * 100) : 0,
    positiveFeedback: fbTotals?.up ?? 0,
    negativeFeedback: fbTotals?.down ?? 0,
    totalTokens,
    estimatedCostUsd: Number(((totalTokens / 1_000_000) * 0.35).toFixed(4)),
    topSources,
  };
}

export async function listEvaluations() {
  const db = getDb();
  const rows = await db
    .select()
    .from(chatbotEvaluations)
    .orderBy(desc(chatbotEvaluations.createdAt));
  return rows.map((r) => ({
    ...r,
    lastRunAt: r.lastRunAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
  }));
}
