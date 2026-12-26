import { createServerFn } from "@tanstack/react-start";
import { deleteCookie, getCookie, setCookie } from "@tanstack/react-start/server";
import { record, validateInquiry, type Collection, type DemoRecord } from "./demo-data";
import { hasPermission, type Permission } from "./rbac";
import type { SiteSettingsData } from "../db/repositories/settings.repository";
import type { CmsEventType } from "./cms-events.server";

const SESSION_COOKIE = "unity_admin_session";
const PUBLIC_RATE_WINDOW_MS = 1000 * 60 * 10;
const LOGIN_RATE_WINDOW_MS = 1000 * 60 * 15;
const MAX_LOGIN_FAILED_ATTEMPTS = 10;
const MAX_RATE_ENTRIES = 5000;

const leadRateMap = new Map<string, number[]>();
const chatbotLeadRateMap = new Map<string, number[]>();
const jobApplicationRateMap = new Map<string, number[]>();
const trainingCertRateMap = new Map<string, number[]>();
const loginFailureMap = new Map<string, number[]>();

const PUBLISHABLE_COLLECTIONS = new Set<Collection>([
  "pages",
  "services",
  "testimonials",
  "partners",
  "case-studies",
  "blog-posts",
  "careers",
  "trainings",
  "certificates",
  "knowledge",
]);

function pruneRateMap(map: Map<string, number[]>, windowMs: number, now: number) {
  if (map.size < MAX_RATE_ENTRIES) return;
  const cutoff = now - windowMs;
  for (const [k, timestamps] of map.entries()) {
    const fresh = timestamps.filter((ts) => ts > cutoff);
    if (fresh.length === 0) map.delete(k);
    else map.set(k, fresh);
  }
  if (map.size >= MAX_RATE_ENTRIES) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
}

function enforceSlidingRateLimit(
  map: Map<string, number[]>,
  key: string,
  maxRequests: number,
  windowMs: number,
  errorMessage: string,
): void {
  const now = Date.now();
  pruneRateMap(map, windowMs, now);
  const cutoff = now - windowMs;
  const recent = (map.get(key) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= maxRequests) {
    map.set(key, recent);
    throw new Error(errorMessage);
  }
  recent.push(now);
  map.set(key, recent);
}

function isLoginRateLimited(emailKey: string): boolean {
  const now = Date.now();
  const cutoff = now - LOGIN_RATE_WINDOW_MS;
  const recent = (loginFailureMap.get(emailKey) ?? []).filter((ts) => ts > cutoff);
  if (recent.length === 0) {
    loginFailureMap.delete(emailKey);
    return false;
  }
  loginFailureMap.set(emailKey, recent);
  return recent.length >= MAX_LOGIN_FAILED_ATTEMPTS;
}

function recordLoginFailure(emailKey: string): number {
  const now = Date.now();
  pruneRateMap(loginFailureMap, LOGIN_RATE_WINDOW_MS, now);
  const cutoff = now - LOGIN_RATE_WINDOW_MS;
  const recent = (loginFailureMap.get(emailKey) ?? []).filter((ts) => ts > cutoff);
  recent.push(now);
  loginFailureMap.set(emailKey, recent);
  return recent.length;
}

function clearLoginFailures(emailKey: string): void {
  loginFailureMap.delete(emailKey);
}

async function recordLoginLockoutAudit(emailKey: string, attempts: number): Promise<void> {
  if (isDevLocalMode()) {
    const { appendDevAuditLog } = await import("./dev-local-store.server");
    await appendDevAuditLog({
      action: "auth.login_lockout",
      entityType: "admin_users",
      entityId: emailKey,
      actorUserId: emailKey || "anonymous",
    }).catch(() => {});
    return;
  }
  try {
    const [{ getDb }, { auditLogs }] = await Promise.all([
      import("../db/client.server"),
      import("../db/schema"),
    ]);
    await getDb()
      .insert(auditLogs)
      .values({
        action: "auth.login_lockout",
        entityType: "admin_users",
        entityId: emailKey,
        metadata: {
          email: emailKey,
          attempts,
          windowMinutes: 15,
        },
      });
  } catch {
    // Non-fatal if audit insert fails
  }
}

export function getCollectionReadScope(role: string | null | undefined) {
  return {
    includeUnpublished: Boolean(role && hasPermission(role, "cms:write")),
    includeLeads: Boolean(role && hasPermission(role, "leads:read")),
    includeUsers: Boolean(role && hasPermission(role, "users:read")),
    includeCertificates: Boolean(role && hasPermission(role, "cms:write")),
    includeApplications: Boolean(role && hasPermission(role, "recruitment:manage")),
  };
}

export function verifyMediaMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (mimeType === "image/png") {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (mimeType === "image/jpeg") {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === "image/webp") {
    return (
      buffer.length >= 12 &&
      buffer.toString("ascii", 0, 4) === "RIFF" &&
      buffer.toString("ascii", 8, 12) === "WEBP"
    );
  }
  if (mimeType === "image/gif") {
    if (buffer.length < 6) return false;
    const hdr = buffer.toString("ascii", 0, 6);
    return hdr === "GIF87a" || hdr === "GIF89a";
  }
  if (mimeType === "application/pdf") {
    return buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-";
  }
  if (mimeType === "video/mp4") {
    return buffer.length >= 12 && buffer.toString("ascii", 4, 8) === "ftyp";
  }
  return false;
}

type SanitizeHtmlFn = typeof import("sanitize-html");
let cachedSanitizeHtml: SanitizeHtmlFn | undefined;
function runSvgSanitizer(sanitizeHtml: SanitizeHtmlFn, rawSvg: string): string {
  // eslint-disable-next-line no-control-regex
  const normalizedInput = rawSvg.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "");
  return sanitizeHtml(normalizedInput, {
    allowedTags: [
      "svg",
      "g",
      "defs",
      "symbol",
      "use",
      "title",
      "desc",
      "metadata",
      "path",
      "circle",
      "rect",
      "line",
      "polygon",
      "polyline",
      "ellipse",
      "text",
      "tspan",
      "textPath",
      "linearGradient",
      "radialGradient",
      "stop",
      "clipPath",
      "mask",
      "pattern",
      "marker",
      "a",
      "image",
      "filter",
      "feBlend",
      "feColorMatrix",
      "feComponentTransfer",
      "feComposite",
      "feConvolveMatrix",
      "feDiffuseLighting",
      "feDisplacementMap",
      "feDropShadow",
      "feFlood",
      "feFuncA",
      "feFuncB",
      "feFuncG",
      "feFuncR",
      "feGaussianBlur",
      "feImage",
      "feMerge",
      "feMergeNode",
      "feMorphology",
      "feOffset",
      "feSpecularLighting",
      "feTile",
      "feTurbulence",
    ],
    allowedAttributes: false,
    nonTextTags: ["script", "foreignObject", "iframe", "object", "embed", "applet", "style"],
    allowedSchemes: ["http", "https"],
    allowedSchemesAppliedToAttributes: ["href", "xlink:href", "src"],
    allowProtocolRelative: false,
    parser: { lowerCaseTags: false, lowerCaseAttributeNames: false, xmlMode: true },
    transformTags: {
      "*": (tagName: string, attribs: Record<string, string>) => {
        const cleanAttribs: Record<string, string> = {};
        for (const [k, v] of Object.entries(attribs)) {
          if (/^on/i.test(k)) continue;
          // eslint-disable-next-line no-control-regex
          const norm = v.replace(/[\x00-\x20]+/g, "").toLowerCase();
          if (
            norm.includes("javascript:") ||
            norm.includes("vbscript:") ||
            norm.includes("data:text/html") ||
            norm.includes("data:image/svg+xml") ||
            (k.toLowerCase() === "style" && norm.includes("expression("))
          ) {
            continue;
          }
          cleanAttribs[k] = v;
        }
        return { tagName, attribs: cleanAttribs };
      },
    },
  });
}

export async function sanitizeSvgMarkupAsync(rawSvg: string): Promise<string> {
  if (!cachedSanitizeHtml) {
    const mod = (await import("sanitize-html")) as SanitizeHtmlFn & { default?: SanitizeHtmlFn };
    cachedSanitizeHtml = mod.default ?? mod;
  }
  return runSvgSanitizer(cachedSanitizeHtml, rawSvg);
}

export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replaceAll('"', '""')}"`;
}

function isDevLocalMode(): boolean {
  return process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim();
}

async function emitUpdate(type: CmsEventType) {
  const { emitCmsUpdate } = await import("./cms-events.server");
  emitCmsUpdate(type);
}

async function requireAdminSession(permission?: Permission) {
  if (isDevLocalMode()) {
    const { verifyDevSession } = await import("./dev-local-store.server");
    const email = verifyDevSession(getCookie(SESSION_COOKIE));
    if (!email) throw new Error("Admin authentication required.");
    return { userId: "admin", email, role: "Super Admin" };
  }
  const { verifySession } = await import("../db/repositories/auth.repository");
  const session = await verifySession(getCookie(SESSION_COOKIE));
  if (!session) {
    throw new Error("Admin authentication required.");
  }
  if (permission && !hasPermission(session.role, permission)) {
    throw new Error(`Forbidden: missing permission "${permission}".`);
  }
  return session;
}

function resolveRequiredPermission(collection: Collection, op: "write" | "delete"): Permission {
  if (collection === "leads" || collection === "applications") return "leads:write";
  if (collection === "users") return "users:manage";
  if (collection === "media") return op === "delete" ? "media:delete" : "media:write";
  if (collection === "knowledge") return "rag:manage";
  return op === "delete" ? "cms:delete" : "cms:write";
}

export const getCmsStateFn = createServerFn({ method: "GET" }).handler(async () => {
  const { DEFAULT_SITE_SETTINGS, getSiteSettings } =
    await import("../db/repositories/settings.repository");

  if (isDevLocalMode()) {
    const { readDevCollections, readDevSiteSettings, verifyDevSession } =
      await import("./dev-local-store.server");
    const adminEmail = verifyDevSession(getCookie(SESSION_COOKIE));
    const [collections, siteSettings] = await Promise.all([
      readDevCollections(),
      readDevSiteSettings(),
    ]);
    return {
      collections: adminEmail
        ? collections
        : { ...collections, applications: [], users: [], leads: [] },
      siteSettings,
      loggedIn: Boolean(adminEmail),
      adminEmail,
      adminRole: adminEmail ? "Super Admin" : null,
    };
  }

  const [{ verifySession }, { readAllCollections }, { publishDueScheduledContent }] =
    await Promise.all([
      import("../db/repositories/auth.repository"),
      import("../db/repositories/cms.repository"),
      import("../db/repositories/revisions.repository"),
    ]);

  await publishDueScheduledContent().catch(() => 0);

  const session = await verifySession(getCookie(SESSION_COOKIE));
  const isAdmin = Boolean(session);
  const [collections, siteSettings] = await Promise.all([
    readAllCollections(getCollectionReadScope(session?.role ?? null)),
    getSiteSettings(),
  ]);
  return {
    collections,
    siteSettings,
    loggedIn: isAdmin,
    adminEmail: session?.email ?? null,
    adminRole: session?.role ?? null,
  };
});

export const loginAdminFn = createServerFn({ method: "POST" })
  .validator((data: { email: string; password: string }) => data)
  .handler(async ({ data }) => {
    const normalizedEmail = data.email.trim().toLowerCase();
    if (isLoginRateLimited(normalizedEmail)) {
      await recordLoginLockoutAudit(normalizedEmail, MAX_LOGIN_FAILED_ATTEMPTS);
      return {
        ok: false as const,
        error: "Too many failed login attempts. Please try again in 15 minutes.",
      };
    }

    if (isDevLocalMode()) {
      const { appendDevAuditLog, signDevSession, verifyDevCredentials } =
        await import("./dev-local-store.server");
      const email = verifyDevCredentials(data.email, data.password);
      if (!email) {
        const failures = recordLoginFailure(normalizedEmail);
        if (failures >= MAX_LOGIN_FAILED_ATTEMPTS) {
          await recordLoginLockoutAudit(normalizedEmail, failures);
        }
        return { ok: false as const, error: "Invalid email or password." };
      }
      clearLoginFailures(normalizedEmail);
      await appendDevAuditLog({
        action: "auth.login",
        entityType: "session",
        entityId: email,
        actorUserId: email,
      });
      setCookie(SESSION_COOKIE, signDevSession(email), {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 7,
      });
      return { ok: true as const, email };
    }

    const { authenticateAdmin } = await import("../db/repositories/auth.repository");
    const res = await authenticateAdmin(data.email, data.password);
    if (!res.ok) {
      const failures = recordLoginFailure(normalizedEmail);
      if (failures >= MAX_LOGIN_FAILED_ATTEMPTS) {
        await recordLoginLockoutAudit(normalizedEmail, failures);
      }
      return { ok: false as const, error: res.error };
    }
    clearLoginFailures(normalizedEmail);
    const { shouldUseSecureCookies } = await import("./env.server");
    setCookie(SESSION_COOKIE, res.token, {
      httpOnly: true,
      sameSite: "lax",
      secure: shouldUseSecureCookies(),
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return { ok: true as const, email: res.email };
  });

export const logoutAdminFn = createServerFn({ method: "POST" }).handler(async () => {
  if (!isDevLocalMode()) {
    const { revokeSession } = await import("../db/repositories/auth.repository");
    await revokeSession(getCookie(SESSION_COOKIE));
  }
  deleteCookie(SESSION_COOKIE, { path: "/" });
  return { ok: true };
});

export const saveCmsRecordFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      collection: Collection;
      item: DemoRecord & { password?: string; scheduledAt?: string };
    }) => data,
  )
  .handler(async ({ data }) => {
    if (data.collection === "applications" && !isDevLocalMode()) throw Error("Use Recruitment");
    const session = await requireAdminSession(resolveRequiredPermission(data.collection, "write"));
    const { sanitizeRichHtml } = await import("./sanitize.server");
    const cleanItem = {
      ...data.item,
      content: sanitizeRichHtml(data.item.content),
    };
    if (
      PUBLISHABLE_COLLECTIONS.has(data.collection) &&
      cleanItem.status === "Published" &&
      !hasPermission(session.role, "cms:publish")
    ) {
      throw new Error('Forbidden: missing permission "cms:publish".');
    }

    if (isDevLocalMode()) {
      const { appendDevAuditLog, upsertDevRecord } = await import("./dev-local-store.server");
      const collections = await upsertDevRecord(data.collection, cleanItem);
      await appendDevAuditLog({
        action: `${data.collection}.save`,
        entityType: data.collection,
        entityId: cleanItem.id,
        actorUserId: session.email,
      });
      await emitUpdate(data.collection === "leads" ? "lead.updated" : "content.updated");
      return { collections };
    }

    const [
      { readAllCollections, upsertRecord },
      { assertNotLastSuperAdmin },
      { saveContentRevision },
      { createNotification },
    ] = await Promise.all([
      import("../db/repositories/cms.repository"),
      import("../db/repositories/auth.repository"),
      import("../db/repositories/revisions.repository"),
      import("../db/repositories/notifications.repository"),
    ]);

    if (data.collection === "users") {
      await assertNotLastSuperAdmin(cleanItem.id, cleanItem.role, cleanItem.status, false);
    }

    await upsertRecord(data.collection, cleanItem, session.userId);
    await saveContentRevision(data.collection, cleanItem.id, cleanItem, session.userId);

    const eventType: CmsEventType =
      data.collection === "leads"
        ? "lead.updated"
        : data.collection === "users"
          ? "user.updated"
          : data.collection === "knowledge"
            ? "chatbot.knowledge.updated"
            : cleanItem.status === "Published"
              ? "content.published"
              : "content.updated";

    if (cleanItem.status === "Published" && data.collection !== "leads") {
      await createNotification({
        category: "Publishing",
        title: `${cleanItem.title} published`,
        message: `Updated in ${data.collection} by ${session.email}`,
        linkUrl: `/admin/${data.collection}`,
      });
    }

    if (
      ["pages", "services", "case-studies", "blog-posts", "knowledge"].includes(data.collection)
    ) {
      try {
        const [{ getChatbotSettings }, { syncCmsKnowledgeToRag }] = await Promise.all([
          import("../db/repositories/chatbot.repository"),
          import("./rag/ingestion.server"),
        ]);
        const cfg = await getChatbotSettings();
        await syncCmsKnowledgeToRag({
          provider: cfg.embeddingProvider,
          model: cfg.embeddingModel,
          dimensions: cfg.embeddingDimensions,
          batchSize: cfg.embeddingBatchSize,
        });
      } catch {
        // Non-fatal sync error; job error is recorded on source
      }
    }

    await emitUpdate(eventType);
    const collections = await readAllCollections(getCollectionReadScope(session.role));
    return { collections };
  });

export const removeCmsRecordFn = createServerFn({ method: "POST" })
  .validator((data: { collection: Collection; id: string }) => data)
  .handler(async ({ data }) => {
    if (data.collection === "applications" && !isDevLocalMode()) throw Error("Use Recruitment");
    const session = await requireAdminSession(resolveRequiredPermission(data.collection, "delete"));
    if (isDevLocalMode()) {
      const { appendDevAuditLog, deleteDevRecord } = await import("./dev-local-store.server");
      const collections = await deleteDevRecord(data.collection, data.id);
      await appendDevAuditLog({
        action: `${data.collection}.delete`,
        entityType: data.collection,
        entityId: data.id,
        actorUserId: session.email,
      });
      await emitUpdate(data.collection === "leads" ? "lead.updated" : "content.deleted");
      return { collections };
    }

    const [{ deleteRecord, readAllCollections }, { assertNotLastSuperAdmin }] = await Promise.all([
      import("../db/repositories/cms.repository"),
      import("../db/repositories/auth.repository"),
    ]);

    if (data.collection === "users") {
      await assertNotLastSuperAdmin(data.id, undefined, undefined, true);
    }

    await deleteRecord(data.collection, data.id, session.userId);
    if (
      ["pages", "services", "case-studies", "blog-posts", "knowledge"].includes(data.collection)
    ) {
      try {
        const [{ getChatbotSettings }, { syncCmsKnowledgeToRag }] = await Promise.all([
          import("../db/repositories/chatbot.repository"),
          import("./rag/ingestion.server"),
        ]);
        const cfg = await getChatbotSettings();
        await syncCmsKnowledgeToRag({
          provider: cfg.embeddingProvider,
          model: cfg.embeddingModel,
          dimensions: cfg.embeddingDimensions,
          batchSize: cfg.embeddingBatchSize,
        });
      } catch {
        // Non-fatal sync error
      }
    }
    await emitUpdate(
      data.collection === "users"
        ? "user.updated"
        : data.collection === "knowledge"
          ? "chatbot.knowledge.updated"
          : "content.deleted",
    );
    const collections = await readAllCollections(getCollectionReadScope(session.role));
    return { collections };
  });

export const submitLeadFn = createServerFn({ method: "POST" })
  .validator((data: DemoRecord) => data)
  .handler(async ({ data }) => {
    const validationError = validateInquiry(data.title, data.email, data.content);
    if (validationError) {
      throw new Error(validationError);
    }

    const rateKey = data.email.trim().toLowerCase();
    enforceSlidingRateLimit(
      leadRateMap,
      rateKey,
      5,
      PUBLIC_RATE_WINDOW_MS,
      "Too many inquiries submitted. Please try again shortly.",
    );

    if (isDevLocalMode()) {
      const { upsertDevRecord } = await import("./dev-local-store.server");
      await upsertDevRecord("leads", data);
      await emitUpdate("lead.created");
      return { ok: true };
    }

    const [{ submitPublicLead }, { createNotification }] = await Promise.all([
      import("../db/repositories/leads.repository"),
      import("../db/repositories/notifications.repository"),
    ]);

    await submitPublicLead(data);
    await createNotification({
      category: "New Lead",
      title: `New inquiry from ${data.title}`,
      message: `${data.category || "General"} · ${data.email}`,
      linkUrl: "/admin/leads",
    });
    const { notifyGmailWebsiteContact } = await import("../server/email/notification-service");
    void notifyGmailWebsiteContact({
      name: data.title,
      email: data.email,
      company: data.subtitle,
      serviceInterest: data.category,
      message: data.content,
    }).catch(() => {});
    await emitUpdate("lead.created");
    return { ok: true };
  });

export const saveSiteSettingsFn = createServerFn({ method: "POST" })
  .validator((data: SiteSettingsData) => data)
  .handler(async ({ data }) => {
    const session = await requireAdminSession("settings:write");
    if (isDevLocalMode()) {
      const { appendDevAuditLog, saveDevSiteSettings } = await import("./dev-local-store.server");
      const siteSettings = await saveDevSiteSettings(data);
      await appendDevAuditLog({
        action: "settings.update",
        entityType: "site_settings",
        entityId: "default",
        actorUserId: session.email,
      });
      await emitUpdate("settings.updated");
      return { siteSettings };
    }
    const { updateSiteSettings } = await import("../db/repositories/settings.repository");
    const siteSettings = await updateSiteSettings(data, session.userId);
    await emitUpdate("settings.updated");
    return { siteSettings };
  });

export const getDashboardMetricsFn = createServerFn({ method: "GET" })
  .validator((data: { days?: number }) => data)
  .handler(async ({ data }) => {
    await requireAdminSession("cms:read");
    const days = data.days === 1 || data.days === 7 || data.days === 90 ? data.days : 30;
    if (isDevLocalMode()) {
      const { readDevDashboardMetrics } = await import("./dev-local-store.server");
      return readDevDashboardMetrics(days);
    }
    const { getDashboardMetrics } = await import("../db/repositories/analytics.repository");
    return getDashboardMetrics(days);
  });

export const trackPageViewFn = createServerFn({ method: "POST" })
  .validator((data: { path: string }) => data)
  .handler(async ({ data }) => {
    if (isDevLocalMode()) {
      const { recordDevPageView } = await import("./dev-local-store.server");
      await recordDevPageView(data.path);
      return { ok: true };
    }
    const { recordPageView } = await import("../db/repositories/analytics.repository");
    await recordPageView(data.path);
    return { ok: true };
  });

export const getLeadEventsFn = createServerFn({ method: "GET" })
  .validator((data: { leadId: string }) => data)
  .handler(async ({ data }) => {
    await requireAdminSession("leads:read");
    if (isDevLocalMode()) return { events: [] };
    const { getLeadEvents } = await import("../db/repositories/leads.repository");
    const events = await getLeadEvents(data.leadId);
    return { events };
  });

export const addLeadNoteFn = createServerFn({ method: "POST" })
  .validator((data: { leadId: string; note: string }) => data)
  .handler(async ({ data }) => {
    const session = await requireAdminSession("leads:write");
    if (!data.note.trim()) throw new Error("Note cannot be empty.");
    if (isDevLocalMode()) return { events: [] };
    const { addLeadNote } = await import("../db/repositories/leads.repository");
    const events = await addLeadNote(data.leadId, data.note, session.userId);
    await emitUpdate("lead.updated");
    return { events };
  });

export const exportLeadsCsvFn = createServerFn({ method: "GET" }).handler(async () => {
  const session = await requireAdminSession("leads:export");
  if (isDevLocalMode()) {
    const { appendDevAuditLog } = await import("./dev-local-store.server");
    await appendDevAuditLog({
      action: "leads.export",
      entityType: "leads",
      entityId: "csv",
      actorUserId: session.email,
    });
    return { csv: "id,name,email,company,service,status,source,date\n" };
  }
  const [{ listAllLeads }, { getDb }, { auditLogs }] = await Promise.all([
    import("../db/repositories/leads.repository"),
    import("../db/client.server"),
    import("../db/schema"),
  ]);
  const rows = await listAllLeads();
  await getDb()
    .insert(auditLogs)
    .values({
      actorUserId: session.userId,
      action: "leads.export",
      entityType: "leads",
      entityId: "csv",
      metadata: { rowCount: rows.length },
    });
  const lines = [
    "id,name,email,company,service,status,source,date,message",
    ...rows.map((r) =>
      [r.id, r.title, r.email, r.subtitle, r.category, r.status, r.source, r.date, r.content]
        .map(sanitizeCsvCell)
        .join(","),
    ),
  ];
  return { csv: lines.join("\n") };
});

export const listNotificationsFn = createServerFn({ method: "GET" }).handler(async () => {
  await requireAdminSession("cms:read");
  if (isDevLocalMode()) return { items: [], unreadCount: 0 };
  const { listNotifications } = await import("../db/repositories/notifications.repository");
  return listNotifications(25);
});

export const markNotificationReadFn = createServerFn({ method: "POST" })
  .validator((data: { id?: string; all?: boolean }) => data)
  .handler(async ({ data }) => {
    await requireAdminSession("cms:read");
    if (isDevLocalMode()) return { items: [], unreadCount: 0 };
    const { listNotifications, markAllNotificationsRead, markNotificationRead } =
      await import("../db/repositories/notifications.repository");
    if (data.all) {
      await markAllNotificationsRead();
    } else if (data.id) {
      await markNotificationRead(data.id);
    }
    return listNotifications(25);
  });

export const listAuditLogsFn = createServerFn({ method: "GET" })
  .validator((data: { query?: string; action?: string }) => data)
  .handler(async ({ data }) => {
    await requireAdminSession("audit:read");
    if (isDevLocalMode()) {
      const { readDevAuditLogs } = await import("./dev-local-store.server");
      const logs = await readDevAuditLogs({
        ...(data.query ? { query: data.query } : {}),
        ...(data.action ? { action: data.action } : {}),
        limit: 60,
      });
      return { logs };
    }
    const { listAuditLogs } = await import("../db/repositories/notifications.repository");
    const logs = await listAuditLogs({
      ...(data.query ? { query: data.query } : {}),
      ...(data.action ? { action: data.action } : {}),
      limit: 60,
    });
    return { logs };
  });

export const listRevisionsFn = createServerFn({ method: "GET" })
  .validator((data: { collection: Collection; recordId: string }) => data)
  .handler(async ({ data }) => {
    await requireAdminSession("cms:read");
    if (isDevLocalMode()) return { revisions: [] };
    const { listContentRevisions } = await import("../db/repositories/revisions.repository");
    const revisions = await listContentRevisions(data.collection, data.recordId);
    return { revisions };
  });

export const deleteRevisionFn = createServerFn({ method: "POST" })
  .validator((data: { id: string }) => data)
  .handler(async ({ data }) => {
    await requireAdminSession("cms:write");
    if (isDevLocalMode()) return { ok: true };
    const { deleteContentRevision } = await import("../db/repositories/revisions.repository");
    await deleteContentRevision(data.id);
    return { ok: true };
  });

export const clearRevisionsFn = createServerFn({ method: "POST" })
  .validator((data: { collection: Collection; recordId: string }) => data)
  .handler(async ({ data }) => {
    await requireAdminSession("cms:write");
    if (isDevLocalMode()) return { ok: true };
    const { clearContentRevisions } = await import("../db/repositories/revisions.repository");
    await clearContentRevisions(data.collection, data.recordId);
    return { ok: true };
  });

export const listRedirectsFn = createServerFn({ method: "GET" }).handler(async () => {
  await requireAdminSession("seo:write");
  if (isDevLocalMode()) return { redirects: [] };
  const { listRedirects } = await import("../db/repositories/seo.repository");
  return { redirects: await listRedirects() };
});

export const saveRedirectFn = createServerFn({ method: "POST" })
  .validator((data: { fromPath: string; toPath: string; statusCode?: number }) => data)
  .handler(async ({ data }) => {
    const session = await requireAdminSession("seo:write");
    if (isDevLocalMode()) return { redirects: [] };
    const { upsertRedirect } = await import("../db/repositories/seo.repository");
    return { redirects: await upsertRedirect(data, session.userId) };
  });

export const deleteRedirectFn = createServerFn({ method: "POST" })
  .validator((data: { id: string }) => data)
  .handler(async ({ data }) => {
    const session = await requireAdminSession("seo:write");
    if (isDevLocalMode()) return { redirects: [] };
    const { deleteRedirect } = await import("../db/repositories/seo.repository");
    return { redirects: await deleteRedirect(data.id, session.userId) };
  });

export const listPageBlocksFn = createServerFn({ method: "GET" })
  .validator((data: { pageSlug: string }) => data)
  .handler(async ({ data }) => {
    if (isDevLocalMode()) return { blocks: [] };
    const { listPageBlocks } = await import("../db/repositories/seo.repository");
    return { blocks: await listPageBlocks(data.pageSlug) };
  });

export const savePageBlocksFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      pageSlug: string;
      blocks: {
        blockType: string;
        sortOrder: number;
        visible: boolean;
        config: Record<string, string | number | boolean | null>;
      }[];
    }) => data,
  )
  .handler(async ({ data }) => {
    const session = await requireAdminSession("cms:write");
    if (isDevLocalMode()) return { blocks: [] };
    const { savePageBlocks } = await import("../db/repositories/seo.repository");
    const blocks = await savePageBlocks(data.pageSlug, data.blocks, session.userId);
    await emitUpdate("content.published");
    return { blocks };
  });

export const inviteUserFn = createServerFn({ method: "POST" })
  .validator((data: { email: string; role: string }) => data)
  .handler(async ({ data }) => {
    const session = await requireAdminSession("users:manage");
    const { createUserInvitation } = await import("../db/repositories/auth.repository");
    return createUserInvitation(data.email, data.role, session.userId);
  });

export const listUserSessionsFn = createServerFn({ method: "GET" })
  .validator((data: { userId: string }) => data)
  .handler(async ({ data }) => {
    await requireAdminSession("users:manage");
    const { listUserSessions } = await import("../db/repositories/auth.repository");
    return { sessions: await listUserSessions(data.userId) };
  });

export const revokeUserSessionFn = createServerFn({ method: "POST" })
  .validator((data: { sessionId: string }) => data)
  .handler(async ({ data }) => {
    const session = await requireAdminSession("users:manage");
    const { revokeSessionById } = await import("../db/repositories/auth.repository");
    await revokeSessionById(data.sessionId, session.userId);
    return { ok: true };
  });

export const testRagQueryFn = createServerFn({ method: "POST" })
  .validator((data: { query: string }) => data)
  .handler(async ({ data }) => {
    await requireAdminSession("rag:manage");
    const { inspectRagQuery } = await import("./chat.server");
    return inspectRagQuery(data.query);
  });

export const getChatLogsFn = createServerFn({ method: "GET" }).handler(async () => {
  await requireAdminSession("rag:manage");
  const { getRecentChatLogs } = await import("./chat.server");
  return { logs: await getRecentChatLogs(20) };
});

export const uploadMediaFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      filename: string;
      mimeType: string;
      base64Data: string;
      altText?: string;
      folder?: string;
    }) => data,
  )
  .handler(async ({ data }) => {
    const session = await requireAdminSession("media:write");
    const { mkdir, writeFile } = await import("node:fs/promises");
    const path = await import("node:path");
    const { inspectImageDimensions } = await import("./image-meta.server");

    const allowed = new Set([
      "image/png",
      "image/jpeg",
      "image/webp",
      "image/gif",
      "image/svg+xml",
      "application/pdf",
      "video/mp4",
    ]);
    if (!allowed.has(data.mimeType)) {
      throw new Error(`Unsupported file type: ${data.mimeType}`);
    }

    let buffer = Buffer.from(data.base64Data, "base64");
    if (buffer.byteLength === 0 || buffer.byteLength > 10 * 1024 * 1024) {
      throw new Error("Media file must be between 1 byte and 10 MB.");
    }

    const safeName = data.filename.replace(/[^a-zA-Z0-9._-]/g, "_");
    const blockedExt = /\.(html?|js|mjs|cjs|php|exe|sh|bat|cmd|ps1|dll)$/i;
    if (blockedExt.test(safeName)) {
      throw new Error(`Unsupported file extension: ${safeName}`);
    }

    if (data.mimeType === "image/svg+xml") {
      if (buffer.includes(0)) {
        throw new Error("Invalid SVG file content.");
      }
      const sanitizedSvg = await sanitizeSvgMarkupAsync(buffer.toString("utf8"));
      if (!/<svg[\s>]/i.test(sanitizedSvg)) {
        throw new Error("Invalid SVG markup.");
      }
      buffer = Buffer.from(sanitizedSvg, "utf8");
    } else if (!verifyMediaMagicBytes(buffer, data.mimeType)) {
      throw new Error(`File content does not match declared MIME type (${data.mimeType}).`);
    }

    const dims = inspectImageDimensions(buffer, data.mimeType);
    const id = `media-${Date.now()}`;
    const storedFilename = `${id}-${safeName}`;
    const { getUploadDir } = await import("./env.server");
    const uploadsDir = getUploadDir();
    await mkdir(uploadsDir, { recursive: true });
    await writeFile(path.join(uploadsDir, storedFilename), buffer);

    const category = data.mimeType.startsWith("image/")
      ? "Image"
      : data.mimeType.startsWith("video/")
        ? "Video"
        : "Document";

    const url = `/api/media/${encodeURIComponent(storedFilename)}`;
    const item: DemoRecord = {
      id,
      title: data.filename,
      subtitle: safeName,
      category,
      status: "Published",
      content: data.altText?.trim() || data.filename,
      date: new Date().toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
      image: url,
      email: "",
      role: dims.width && dims.height ? `${dims.width}x${dims.height}` : data.folder || "General",
      source: data.folder || "General",
    };

    if (isDevLocalMode()) {
      const { upsertDevRecord } = await import("./dev-local-store.server");
      const collections = await upsertDevRecord("media", item);
      await emitUpdate("media.uploaded");
      return { collections };
    }

    const { getDb } = await import("../db/client.server");
    const { mediaAssets } = await import("../db/schema");
    const { readAllCollections } = await import("../db/repositories/cms.repository");

    await getDb()
      .insert(mediaAssets)
      .values({
        id,
        title: item.title,
        filename: safeName,
        category,
        urlOrKey: url,
        altText: item.content,
        folder: data.folder || "General",
        mimeType: data.mimeType,
        fileSize: buffer.byteLength,
        width: dims.width,
        height: dims.height,
        status: "Published",
        displayDate: item.date,
      });

    await emitUpdate("media.uploaded");
    const collections = await readAllCollections(getCollectionReadScope(session.role));
    return { collections, uploadedId: id, url };
  });

export const getPublicChatbotConfigFn = createServerFn({ method: "GET" }).handler(async () => {
  const { DEFAULT_CHATBOT_SETTINGS, getChatbotSettings, getPublishedPromptVersion } =
    await import("../db/repositories/chatbot.repository");
  if (isDevLocalMode()) {
    return {
      enabled: DEFAULT_CHATBOT_SETTINGS.enabled,
      displayName: DEFAULT_CHATBOT_SETTINGS.displayName,
      welcomeMessage: DEFAULT_CHATBOT_SETTINGS.welcomeMessage,
      availabilityMessage: DEFAULT_CHATBOT_SETTINGS.availabilityMessage,
      leadCaptureEnabled: DEFAULT_CHATBOT_SETTINGS.leadCaptureEnabled,
      leadRequirePhone: DEFAULT_CHATBOT_SETTINGS.leadRequirePhone,
      leadEscalationMessage: DEFAULT_CHATBOT_SETTINGS.leadEscalationMessage,
      appearance: DEFAULT_CHATBOT_SETTINGS.appearance,
    };
  }
  const [settings, prompt] = await Promise.all([getChatbotSettings(), getPublishedPromptVersion()]);
  return {
    enabled: settings.enabled,
    displayName: prompt.assistantName || settings.displayName,
    welcomeMessage: prompt.welcomeMessage || settings.welcomeMessage,
    availabilityMessage: settings.availabilityMessage,
    leadCaptureEnabled: settings.leadCaptureEnabled,
    leadRequirePhone: settings.leadRequirePhone,
    leadEscalationMessage: prompt.escalationWording || settings.leadEscalationMessage,
    appearance: {
      ...settings.appearance,
      suggestedQuestions:
        prompt.suggestedQuestions.length > 0
          ? prompt.suggestedQuestions
          : settings.appearance.suggestedQuestions,
    },
  };
});

export const chatAssistantFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      message: string;
      history?: { role: "user" | "assistant"; text: string }[];
      conversationId?: string;
      visitorId?: string;
    }) => data,
  )
  .handler(async ({ data }) => {
    const chat = await import("./chat.server");
    return chat.generateChatReply(data.message, data.history ?? [], {
      ...(data.conversationId ? { conversationId: data.conversationId } : {}),
      ...(data.visitorId ? { visitorId: data.visitorId } : {}),
    });
  });

export const submitChatbotFeedbackFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      conversationId: string;
      messageId: string;
      rating: "up" | "down";
      comment?: string;
    }) => data,
  )
  .handler(async ({ data }) => {
    if (isDevLocalMode()) return { ok: true };
    const { getDb } = await import("../db/client.server");
    const { chatbotFeedback } = await import("../db/schema");
    await getDb()
      .insert(chatbotFeedback)
      .values({
        conversationId: data.conversationId,
        messageId: data.messageId,
        rating: data.rating,
        comment: (data.comment ?? "").slice(0, 500),
      });
    return { ok: true };
  });

export const submitChatbotLeadFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      conversationId?: string;
      name: string;
      email: string;
      company?: string;
      phone?: string;
      serviceInterest: string;
      message: string;
      consentGiven: boolean;
    }) => data,
  )
  .handler(async ({ data }) => {
    const err = validateInquiry(data.name, data.email, data.message);
    if (err) throw new Error(err);
    if (!data.consentGiven) throw new Error("Consent is required to submit your details.");

    enforceSlidingRateLimit(
      chatbotLeadRateMap,
      data.email.trim().toLowerCase(),
      5,
      PUBLIC_RATE_WINDOW_MS,
      "Too many inquiries submitted. Please try again shortly.",
    );

    if (isDevLocalMode()) return { ok: true, leadId: `lead-${Date.now()}`, deduplicated: false };

    const { saveChatbotLead } = await import("../db/repositories/chatbot.repository");
    const res = await saveChatbotLead({
      ...(data.conversationId ? { conversationId: data.conversationId } : {}),
      name: data.name,
      email: data.email,
      company: data.company ?? "",
      phone: data.phone ?? "",
      serviceInterest: data.serviceInterest,
      message: data.message,
      consentGiven: data.consentGiven,
    });
    await emitUpdate("lead.created");
    return { ok: true, ...res };
  });

export const submitJobApplicationFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      jobId: string;
      jobTitle: string;
      name: string;
      email: string;
      phone?: string;
      coverNote: string;
      resumeFilename: string;
      resumeMimeType: string;
      consent: boolean;
      resumeBase64: string;
    }) => data,
  )
  .handler(async ({ data }) => {
    const err = validateInquiry(data.name, data.email, data.coverNote);
    if (err) throw new Error(err);
    if (data.consent !== true || !data.jobId.trim() || !data.jobTitle.trim())
      throw new Error("Please select a position.");

    enforceSlidingRateLimit(
      jobApplicationRateMap,
      data.email.trim().toLowerCase(),
      5,
      PUBLIC_RATE_WINDOW_MS,
      "Too many job applications submitted. Please try again shortly.",
    );

    const allowedExt = /\.(pdf|doc|docx)$/i;
    const allowedMime = new Set([
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/octet-stream",
    ]);
    if (!allowedExt.test(data.resumeFilename) || !allowedMime.has(data.resumeMimeType)) {
      throw new Error("Resume must be a PDF, DOC, or DOCX file.");
    }

    if (
      data.resumeBase64.length > 13981016 ||
      data.resumeFilename.length > 160 ||
      data.coverNote.length > 20000
    )
      throw Error("Application too large");
    const buffer = Buffer.from(data.resumeBase64, "base64");
    if (buffer.byteLength < 8 || buffer.byteLength > 10 * 1024 * 1024) {
      throw new Error("Resume file must be between 1 byte and 10 MB.");
    }

    const { mkdir, writeFile } = await import("node:fs/promises");
    const path = await import("node:path");
    const ext = data.resumeFilename.split(".").pop()?.toLowerCase();
    if (
      !(ext === "pdf"
        ? buffer.subarray(0, 5).toString() === "%PDF-" && buffer.includes("%%EOF")
        : ext === "docx"
          ? buffer.readUInt32BE(0) === 0x504b0304 && buffer.includes("word/document.xml")
          : buffer.subarray(0, 8).toString("hex") === "d0cf11e0a1b11ae1")
    )
      throw Error("Invalid document content");
    const appId = "app-" + crypto.randomUUID();
    const safeName = data.resumeFilename.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storedFilename = `resume-${appId}-${safeName}`;
    const { getResumeDir } = await import("./env.server");
    const resumesDir = getResumeDir();
    await mkdir(resumesDir, { recursive: true });
    const resumeUrl = "/api/resumes/" + storedFilename;
    await writeFile(path.join(resumesDir, storedFilename), buffer, { flag: "wx", mode: 0o600 });
    const applicationRecord = record(appId, data.name.trim(), {
      email: data.email.trim(),
      subtitle: data.jobTitle.trim(),
      role: data.jobId.trim(),
      category: data.resumeFilename.trim(),
      source: data.phone?.trim() || "Careers Page",
      status: "New",
      content: data.coverNote.trim(),
      image: resumeUrl,
      date: new Date().toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
    });

    try {
      if (isDevLocalMode()) {
        const { upsertDevRecord } = await import("./dev-local-store.server");
        await upsertDevRecord("applications", applicationRecord);
      } else {
        const { getPgPool } = await import("../db/client.server");
        await getPgPool().query(
          "insert into job_applications(id,job_id,candidate_name,candidate_email,phone_or_role,resume_filename,resume_url,cover_note,display_date) values($1,$2,$3,$4,$5,$6,$7,$8,$9)",
          [
            appId,
            data.jobId,
            applicationRecord.title,
            applicationRecord.email,
            data.phone || "",
            data.resumeFilename,
            resumeUrl,
            data.coverNote,
            applicationRecord.date,
          ],
        );
      }
    } catch (error) {
      if (["23505", "P0001"].includes((error as { code: string }).code)) {
        await (await import("node:fs/promises")).unlink(path.join(resumesDir, storedFilename));
        throw Error("Position unavailable or application already received.");
      }
      throw error;
    }
    return { ok: true };
  });

export const submitTrainingCertificateFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      courseId: string;
      courseTitle: string;
      name: string;
      email: string;
      notes?: string;
    }) => data,
  )
  .handler(async ({ data }) => {
    const err = validateInquiry(data.name, data.email, data.notes || data.courseTitle);
    if (err) throw new Error(err);
    if (!data.courseTitle.trim()) throw new Error("Please select a training course.");

    enforceSlidingRateLimit(
      trainingCertRateMap,
      data.email.trim().toLowerCase(),
      5,
      PUBLIC_RATE_WINDOW_MS,
      "Too many certificate requests submitted. Please try again shortly.",
    );

    const certId = `cert-${Date.now()}`;
    const certCode = `UDG-CERT-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`;
    const certRecord = record(certId, data.name.trim(), {
      email: data.email.trim(),
      subtitle: data.courseTitle.trim(),
      role: data.courseId.trim(),
      category: certCode,
      status: "Pending",
      content: (data.notes ?? "").trim() || "Course enrollment & certificate request.",
      date: new Date().toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
    });

    if (isDevLocalMode()) {
      const { upsertDevRecord } = await import("./dev-local-store.server");
      await upsertDevRecord("certificates", certRecord);
    } else {
      const { upsertRecord } = await import("../db/repositories/cms.repository");
      const { saveChatbotLead } = await import("../db/repositories/chatbot.repository");
      await upsertRecord("certificates", certRecord);
      await saveChatbotLead({
        name: data.name.trim(),
        email: data.email.trim(),
        phone: "",
        company: `Certificate ID: ${certCode}`,
        serviceInterest: `Training Certificate: ${data.courseTitle.trim()}`,
        message: certRecord.content,
        consentGiven: true,
      });
    }

    await emitUpdate("lead.created");
    return { ok: true, certificate: certRecord };
  });

export const ragPlaygroundFn = createServerFn({ method: "POST" })
  .validator((data: { query: string }) => data)
  .handler(async ({ data }) => {
    await requireAdminSession("rag:manage");
    const chat = await import("./chat.server");
    return chat.inspectRagQuery(data.query);
  });

export const getChatbotDashboardStateFn = createServerFn({ method: "GET" }).handler(async () => {
  await requireAdminSession("rag:manage");
  if (isDevLocalMode()) {
    const [{ DEFAULT_CHATBOT_SETTINGS }, { readDevCollections }] = await Promise.all([
      import("../db/repositories/chatbot.repository"),
      import("./dev-local-store.server"),
    ]);
    const collections = await readDevCollections();
    const nowIso = new Date().toISOString();
    const nowDate = new Date();
    const sources = [
      ...collections.services.map((s) => ({
        id: `svc-${s.id}`,
        sourceType: "cms",
        title: s.title,
        url: `/services/${s.id}`,
        status: s.status,
        syncMode: "auto",
        enabled: true,
        chunkCount: 1,
        lastIndexedAt: nowIso,
        contentHash: "",
        errorMessage: "",
        metadata: null,
        createdAt: nowDate,
        updatedAt: nowIso,
      })),
      ...collections.knowledge.map((k) => ({
        id: `kb-${k.id}`,
        sourceType: "knowledge",
        title: k.title,
        url: "/admin/knowledge",
        status: k.status,
        syncMode: "auto",
        enabled: true,
        chunkCount: 1,
        lastIndexedAt: nowIso,
        contentHash: "",
        errorMessage: "",
        metadata: null,
        createdAt: nowDate,
        updatedAt: nowIso,
      })),
    ];
    return {
      settings: DEFAULT_CHATBOT_SETTINGS,
      sources,
      documents: [],
      jobs: [],
      promptVersions: [],
      conversations: [],
      analytics: {
        totalConversations: 0,
        totalMessages: 0,
        avgLatencyMs: 0,
        fallbackRate: 0,
        escalationRate: 0,
        leadConversionRate: 0,
        positiveFeedback: 0,
        negativeFeedback: 0,
        totalTokens: 0,
        estimatedCostUsd: 0,
        topSources: [],
      },
      evaluations: [],
      chunkStats: [
        {
          embeddingModel: DEFAULT_CHATBOT_SETTINGS.embeddingModel,
          embeddingDimensions: DEFAULT_CHATBOT_SETTINGS.embeddingDimensions,
          count: sources.length,
        },
      ],
      apiKeyStatus: {
        geminiConfigured: Boolean(process.env["GEMINI_API_KEY"]),
        openaiConfigured: Boolean(process.env["OPENAI_API_KEY"]),
      },
    };
  }
  const [
    {
      getChatbotAnalytics,
      getChatbotSettings,
      listChatbotConversations,
      listChatbotDocuments,
      listChatbotJobs,
      listChatbotSources,
      listEvaluations,
      listPromptVersions,
    },
    { getChunkStatsByModel },
  ] = await Promise.all([
    import("../db/repositories/chatbot.repository"),
    import("./rag/retrieval.server"),
  ]);

  const [
    settings,
    sources,
    documents,
    jobs,
    promptVersions,
    conversations,
    analytics,
    evaluations,
    chunkStats,
  ] = await Promise.all([
    getChatbotSettings(),
    listChatbotSources(),
    listChatbotDocuments(),
    listChatbotJobs(),
    listPromptVersions(),
    listChatbotConversations(false),
    getChatbotAnalytics(),
    listEvaluations(),
    getChunkStatsByModel(),
  ]);

  return {
    settings,
    sources,
    documents,
    jobs,
    promptVersions,
    conversations,
    analytics,
    evaluations,
    chunkStats,
    apiKeyStatus: {
      geminiConfigured: Boolean(process.env["GEMINI_API_KEY"]),
      openaiConfigured: Boolean(process.env["OPENAI_API_KEY"]),
    },
  };
});

export const saveChatbotSettingsFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      settings: import("../db/repositories/chatbot.repository").ChatbotSettingsDto;
      reindexIfModelChanged?: boolean;
    }) => data,
  )
  .handler(async ({ data }) => {
    const session = await requireAdminSession("rag:manage");
    const [
      { getChatbotSettings, saveChatbotSettings },
      { syncCmsKnowledgeToRag },
      { getDb },
      { auditLogs },
    ] = await Promise.all([
      import("../db/repositories/chatbot.repository"),
      import("./rag/ingestion.server"),
      import("../db/client.server"),
      import("../db/schema"),
    ]);

    const prev = await getChatbotSettings();
    const next = await saveChatbotSettings(data.settings);
    await getDb()
      .insert(auditLogs)
      .values({
        actorUserId: session.userId,
        action: "chatbot.settings.updated",
        entityType: "chatbot_settings",
        entityId: "default",
        metadata: {
          aiProvider: next.aiProvider,
          aiModel: next.aiModel,
          embeddingModel: next.embeddingModel,
          searchMode: next.searchMode,
        },
      });

    if (
      data.reindexIfModelChanged !== false &&
      (prev.embeddingModel !== next.embeddingModel ||
        prev.embeddingProvider !== next.embeddingProvider ||
        prev.embeddingDimensions !== next.embeddingDimensions)
    ) {
      await syncCmsKnowledgeToRag(
        {
          provider: next.embeddingProvider,
          model: next.embeddingModel,
          dimensions: next.embeddingDimensions,
          batchSize: next.embeddingBatchSize,
        },
        true,
      );
    }

    await emitUpdate("chatbot.knowledge.updated");
    return next;
  });

export const syncAllRagSourcesFn = createServerFn({ method: "POST" })
  .validator((data: { forceReindex?: boolean }) => data)
  .handler(async ({ data }) => {
    await requireAdminSession("rag:manage");
    if (isDevLocalMode()) {
      const { readDevCollections } = await import("./dev-local-store.server");
      const collections = await readDevCollections();
      const total = collections.services.length + collections.knowledge.length;
      return {
        totalSources: total,
        reindexedSources: total,
      };
    }
    const [{ getChatbotSettings }, { syncCmsKnowledgeToRag }] = await Promise.all([
      import("../db/repositories/chatbot.repository"),
      import("./rag/ingestion.server"),
    ]);
    const cfg = await getChatbotSettings();
    const res = await syncCmsKnowledgeToRag(
      {
        provider: cfg.embeddingProvider,
        model: cfg.embeddingModel,
        dimensions: cfg.embeddingDimensions,
        batchSize: cfg.embeddingBatchSize,
      },
      Boolean(data.forceReindex),
    );
    await emitUpdate("chatbot.knowledge.updated");
    return res;
  });

export const toggleRagSourceFn = createServerFn({ method: "POST" })
  .validator((data: { id: string; enabled: boolean }) => data)
  .handler(async ({ data }) => {
    await requireAdminSession("rag:manage");
    const { getDb } = await import("../db/client.server");
    const { chatbotChunks, chatbotKnowledgeSources } = await import("../db/schema");
    const { eq } = await import("drizzle-orm");
    const db = getDb();
    await db
      .update(chatbotKnowledgeSources)
      .set({
        enabled: data.enabled,
        status: data.enabled ? "Published" : "Disabled",
        updatedAt: new Date(),
      })
      .where(eq(chatbotKnowledgeSources.id, data.id));
    await db
      .update(chatbotChunks)
      .set({ status: data.enabled ? "Published" : "Disabled", updatedAt: new Date() })
      .where(eq(chatbotChunks.sourceId, data.id));
    await emitUpdate("chatbot.knowledge.updated");
    return { ok: true };
  });

export const uploadRagDocumentFn = createServerFn({ method: "POST" })
  .validator((data: { filename: string; mimeType: string; base64Data: string }) => data)
  .handler(async ({ data }) => {
    const session = await requireAdminSession("rag:manage");
    const [{ getChatbotSettings }, { ingestDocumentUpload }] = await Promise.all([
      import("../db/repositories/chatbot.repository"),
      import("./rag/ingestion.server"),
    ]);
    const cfg = await getChatbotSettings();
    const res = await ingestDocumentUpload({
      filename: data.filename,
      mimeType: data.mimeType,
      base64Data: data.base64Data,
      uploadedBy: session.email,
      embeddingConfig: {
        provider: cfg.embeddingProvider,
        model: cfg.embeddingModel,
        dimensions: cfg.embeddingDimensions,
        batchSize: cfg.embeddingBatchSize,
      },
    });
    await emitUpdate("chatbot.knowledge.updated");
    return res;
  });

export const deleteRagDocumentFn = createServerFn({ method: "POST" })
  .validator((data: { sourceId: string }) => data)
  .handler(async ({ data }) => {
    await requireAdminSession("rag:manage");
    const { getDb } = await import("../db/client.server");
    const { chatbotKnowledgeSources } = await import("../db/schema");
    const { eq } = await import("drizzle-orm");
    await getDb()
      .delete(chatbotKnowledgeSources)
      .where(eq(chatbotKnowledgeSources.id, data.sourceId));
    await emitUpdate("chatbot.knowledge.updated");
    return { ok: true };
  });

export const addRagUrlSourceFn = createServerFn({ method: "POST" })
  .validator((data: { title: string; url: string }) => data)
  .handler(async ({ data }) => {
    await requireAdminSession("rag:manage");
    const [{ getChatbotSettings }, { validateSafeExternalUrl, syncExternalUrlSource }] =
      await Promise.all([
        import("../db/repositories/chatbot.repository"),
        import("./rag/ingestion.server"),
      ]);
    const safeUrl = await validateSafeExternalUrl(data.url);
    const id = `url:${Date.now()}`;
    const { getDb } = await import("../db/client.server");
    const { chatbotKnowledgeSources } = await import("../db/schema");
    await getDb()
      .insert(chatbotKnowledgeSources)
      .values({
        id,
        sourceType: "url",
        title: data.title.trim() || safeUrl.hostname,
        url: safeUrl.toString(),
        status: "Published",
        syncMode: "manual",
        enabled: true,
      });
    const cfg = await getChatbotSettings();
    const res = await syncExternalUrlSource(id, {
      provider: cfg.embeddingProvider,
      model: cfg.embeddingModel,
      dimensions: cfg.embeddingDimensions,
      batchSize: cfg.embeddingBatchSize,
    });
    await emitUpdate("chatbot.knowledge.updated");
    return { id, ...res };
  });

export const syncRagUrlSourceFn = createServerFn({ method: "POST" })
  .validator((data: { sourceId: string }) => data)
  .handler(async ({ data }) => {
    await requireAdminSession("rag:manage");
    const [{ getChatbotSettings }, { syncExternalUrlSource }] = await Promise.all([
      import("../db/repositories/chatbot.repository"),
      import("./rag/ingestion.server"),
    ]);
    const cfg = await getChatbotSettings();
    const res = await syncExternalUrlSource(data.sourceId, {
      provider: cfg.embeddingProvider,
      model: cfg.embeddingModel,
      dimensions: cfg.embeddingDimensions,
      batchSize: cfg.embeddingBatchSize,
    });
    await emitUpdate("chatbot.knowledge.updated");
    return res;
  });

export const savePromptVersionFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      assistantName: string;
      welcomeMessage: string;
      communicationStyle: string;
      supportedLanguages: string;
      responseLength: string;
      suggestedQuestions: string[];
      escalationWording: string;
      businessInstructions: string;
      publish?: boolean;
    }) => data,
  )
  .handler(async ({ data }) => {
    const session = await requireAdminSession("rag:manage");
    const { createPromptVersion } = await import("../db/repositories/chatbot.repository");
    const created = await createPromptVersion({ ...data, createdBy: session.email });
    await emitUpdate("chatbot.knowledge.updated");
    return created;
  });

export const publishPromptVersionFn = createServerFn({ method: "POST" })
  .validator((data: { id: string }) => data)
  .handler(async ({ data }) => {
    await requireAdminSession("rag:manage");
    const { publishPromptVersion } = await import("../db/repositories/chatbot.repository");
    await publishPromptVersion(data.id);
    await emitUpdate("chatbot.knowledge.updated");
    return { ok: true };
  });

export const getConversationDetailFn = createServerFn({ method: "GET" })
  .validator((data: { conversationId: string }) => data)
  .handler(async ({ data }) => {
    await requireAdminSession("rag:manage");
    const { getChatbotConversationDetail } = await import("../db/repositories/chatbot.repository");
    return getChatbotConversationDetail(data.conversationId);
  });

export const toggleConversationFlagFn = createServerFn({ method: "POST" })
  .validator((data: { conversationId: string; flagged: boolean }) => data)
  .handler(async ({ data }) => {
    await requireAdminSession("rag:manage");
    const { getDb } = await import("../db/client.server");
    const { chatbotConversations } = await import("../db/schema");
    const { eq } = await import("drizzle-orm");
    await getDb()
      .update(chatbotConversations)
      .set({ flagged: data.flagged })
      .where(eq(chatbotConversations.id, data.conversationId));
    return { ok: true };
  });

export const deleteConversationFn = createServerFn({ method: "POST" })
  .validator((data: { conversationId: string }) => data)
  .handler(async ({ data }) => {
    await requireAdminSession("rag:manage");
    const { getDb } = await import("../db/client.server");
    const { chatbotConversations } = await import("../db/schema");
    const { eq } = await import("drizzle-orm");
    await getDb()
      .delete(chatbotConversations)
      .where(eq(chatbotConversations.id, data.conversationId));
    return { ok: true };
  });

export const createEvaluationFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      name: string;
      question: string;
      expectedSource?: string;
      expectedFacts?: string;
      shouldEscalate?: boolean;
    }) => data,
  )
  .handler(async ({ data }) => {
    await requireAdminSession("rag:manage");
    const { getDb } = await import("../db/client.server");
    const { chatbotEvaluations } = await import("../db/schema");
    const [row] = await getDb()
      .insert(chatbotEvaluations)
      .values({
        name: data.name.trim(),
        question: data.question.trim(),
        expectedSource: (data.expectedSource ?? "").trim(),
        expectedFacts: (data.expectedFacts ?? "").trim(),
        shouldEscalate: Boolean(data.shouldEscalate),
      })
      .returning();
    return row;
  });

export const runEvaluationsFn = createServerFn({ method: "POST" }).handler(async () => {
  await requireAdminSession("rag:manage");
  const [{ getDb }, { chatbotEvaluations }, chat] = await Promise.all([
    import("../db/client.server"),
    import("../db/schema"),
    import("./chat.server"),
  ]);
  const { eq } = await import("drizzle-orm");
  const db = getDb();
  const rows = await db.select().from(chatbotEvaluations);
  for (const ev of rows) {
    const res = await chat.inspectRagQuery(ev.question);
    const factOk =
      !ev.expectedFacts ||
      ev.expectedFacts
        .toLowerCase()
        .split(",")
        .every((f) => res.reply.toLowerCase().includes(f.trim()));
    const srcOk =
      !ev.expectedSource ||
      res.sources.some(
        (s) =>
          s.url.toLowerCase().includes(ev.expectedSource.toLowerCase()) ||
          s.title.toLowerCase().includes(ev.expectedSource.toLowerCase()),
      );
    const passed = factOk && srcOk;
    await db
      .update(chatbotEvaluations)
      .set({
        lastAnswer: res.reply.slice(0, 1000),
        lastScore: passed ? 1 : 0,
        passed,
        lastRunAt: new Date(),
      })
      .where(eq(chatbotEvaluations.id, ev.id));
  }
  return { ok: true, count: rows.length };
});

export const getBuilderPageStateFn = createServerFn({ method: "GET" })
  .validator((data: { pageId: string }) => data)
  .handler(async ({ data }) => {
    await requireAdminSession("cms:read");
    if (isDevLocalMode()) {
      const { getDevBuilderPageState } = await import("./dev-local-store.server");
      return getDevBuilderPageState(data.pageId);
    }
    const { getOrInitPageDocument, listAllReusableBlocks, listAllTemplates, listBuilderRevisions } =
      await import("../db/repositories/builder.repository");

    const [{ page, doc }, revisions, templates, reusableBlocks] = await Promise.all([
      getOrInitPageDocument(data.pageId),
      listBuilderRevisions(data.pageId),
      listAllTemplates(),
      listAllReusableBlocks(),
    ]);

    return {
      page: {
        id: page.id,
        slug: page.slug,
        title: page.title,
        status: page.status,
        seoTitle: page.seoTitle,
        seoDescription: page.seoDescription,
        canonicalUrl: page.canonicalUrl,
        ogImage: page.ogImage,
        robots: page.robots,
      },
      draftTree: doc.draftTree,
      publishedTree: doc.publishedTree,
      draftVersion: doc.draftVersion,
      publishedVersion: doc.publishedVersion,
      revisions,
      templates,
      reusableBlocks,
    };
  });

export const saveBuilderDraftFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      pageId: string;
      tree: import("./builder/types").BuilderDocument;
      expectedVersion: number;
      createRevision?: boolean;
      revisionLabel?: string;
    }) => data,
  )
  .handler(async ({ data }) => {
    const session = await requireAdminSession("cms:write");
    if (isDevLocalMode()) {
      const { saveDevBuilderDraft } = await import("./dev-local-store.server");
      const res = await saveDevBuilderDraft({
        pageId: data.pageId,
        tree: data.tree,
        expectedVersion: data.expectedVersion,
        userId: session.email,
        ...(data.createRevision !== undefined ? { createRevision: data.createRevision } : {}),
        ...(data.revisionLabel ? { revisionLabel: data.revisionLabel } : {}),
      });
      await emitUpdate("content.updated");
      return res;
    }
    const { listBuilderRevisions, savePageDraftDocument } =
      await import("../db/repositories/builder.repository");
    const updated = await savePageDraftDocument({
      pageId: data.pageId,
      tree: data.tree,
      expectedVersion: data.expectedVersion,
      userId: session.email,
      ...(data.createRevision !== undefined ? { createRevision: data.createRevision } : {}),
      ...(data.revisionLabel ? { revisionLabel: data.revisionLabel } : {}),
    });
    const revisions = await listBuilderRevisions(data.pageId);
    await emitUpdate("content.updated");
    return {
      draftVersion: updated.draftVersion,
      publishedVersion: updated.publishedVersion,
      revisions,
    };
  });

export const publishBuilderPageFn = createServerFn({ method: "POST" })
  .validator(
    (data: { pageId: string; tree?: import("./builder/types").BuilderDocument; notes?: string }) =>
      data,
  )
  .handler(async ({ data }) => {
    const session = await requireAdminSession("cms:publish");
    if (isDevLocalMode()) {
      const { publishDevBuilderPage } = await import("./dev-local-store.server");
      const res = await publishDevBuilderPage({
        pageId: data.pageId,
        ...(data.tree ? { tree: data.tree } : {}),
        userId: session.email,
        ...(data.notes ? { notes: data.notes } : {}),
      });
      await emitUpdate("content.published");
      return res;
    }
    const { listBuilderRevisions, publishPageDocument } =
      await import("../db/repositories/builder.repository");
    const { getDb } = await import("../db/client.server");
    const { pages } = await import("../db/schema");
    const { eq } = await import("drizzle-orm");
    const [targetPage] = await getDb()
      .select({ slug: pages.slug })
      .from(pages)
      .where(eq(pages.id, data.pageId))
      .limit(1);
    if (targetPage?.slug === "/") {
      throw new Error(
        "The live homepage (/) is owned and published by Homepage Manager (/admin/website/homepage). Legacy builder content is preserved read-only.",
      );
    }
    const updated = await publishPageDocument({
      pageId: data.pageId,
      ...(data.tree ? { tree: data.tree } : {}),
      userId: session.email,
      ...(data.notes ? { notes: data.notes } : {}),
    });
    const revisions = await listBuilderRevisions(data.pageId);
    await emitUpdate("content.published");
    return {
      draftVersion: updated.draftVersion,
      publishedVersion: updated.publishedVersion,
      revisions,
    };
  });

export const unpublishBuilderPageFn = createServerFn({ method: "POST" })
  .validator((data: { pageId: string }) => data)
  .handler(async ({ data }) => {
    const session = await requireAdminSession("cms:publish");
    if (isDevLocalMode()) {
      const { unpublishDevBuilderPage } = await import("./dev-local-store.server");
      await unpublishDevBuilderPage(data.pageId);
      await emitUpdate("content.unpublished");
      return { ok: true };
    }
    const { unpublishPageDocument } = await import("../db/repositories/builder.repository");
    await unpublishPageDocument(data.pageId, session.email);
    await emitUpdate("content.unpublished");
    return { ok: true };
  });

export const createBuilderPageFn = createServerFn({ method: "POST" })
  .validator(
    (data: { title: string; slug: string; templateId?: string; duplicateFromPageId?: string }) =>
      data,
  )
  .handler(async ({ data }) => {
    const session = await requireAdminSession("cms:write");
    if (isDevLocalMode()) {
      const { createDevBuilderPage } = await import("./dev-local-store.server");
      const res = await createDevBuilderPage({
        title: data.title,
        slug: data.slug,
        ...(data.templateId ? { templateId: data.templateId } : {}),
        ...(data.duplicateFromPageId ? { duplicateFromPageId: data.duplicateFromPageId } : {}),
      });
      await emitUpdate("content.created");
      return res;
    }
    const { createBuilderPage } = await import("../db/repositories/builder.repository");
    const res = await createBuilderPage({
      title: data.title,
      slug: data.slug,
      ...(data.templateId ? { templateId: data.templateId } : {}),
      ...(data.duplicateFromPageId ? { duplicateFromPageId: data.duplicateFromPageId } : {}),
      userId: session.email,
    });
    await emitUpdate("content.created");
    return res;
  });

export const listBuilderTemplatesFn = createServerFn({ method: "GET" }).handler(async () => {
  await requireAdminSession("cms:read");
  if (isDevLocalMode()) {
    const { listDevBuilderTemplates } = await import("./dev-local-store.server");
    return listDevBuilderTemplates();
  }
  const { listAllTemplates } = await import("../db/repositories/builder.repository");
  return listAllTemplates();
});

export const saveBuilderTemplateFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      id?: string;
      name: string;
      category: string;
      description: string;
      tree: import("./builder/types").BuilderDocument;
    }) => data,
  )
  .handler(async ({ data }) => {
    const session = await requireAdminSession("cms:write");
    if (isDevLocalMode()) {
      const { saveDevBuilderTemplate } = await import("./dev-local-store.server");
      return saveDevBuilderTemplate({
        ...(data.id ? { id: data.id } : {}),
        name: data.name,
        category: data.category,
        description: data.description,
        tree: data.tree,
        userId: session.email,
      });
    }
    const { saveCustomTemplate } = await import("../db/repositories/builder.repository");
    return saveCustomTemplate({
      ...(data.id ? { id: data.id } : {}),
      name: data.name,
      category: data.category,
      description: data.description,
      tree: data.tree,
      userId: session.email,
    });
  });

export const deleteBuilderTemplateFn = createServerFn({ method: "POST" })
  .validator((data: { id: string }) => data)
  .handler(async ({ data }) => {
    await requireAdminSession("cms:delete");
    if (isDevLocalMode()) {
      const { deleteDevBuilderTemplate } = await import("./dev-local-store.server");
      await deleteDevBuilderTemplate(data.id);
      return { ok: true };
    }
    const { deleteCustomTemplate } = await import("../db/repositories/builder.repository");
    await deleteCustomTemplate(data.id);
    return { ok: true };
  });

export const saveReusableBlockFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      id?: string;
      name: string;
      category: string;
      tree: import("./builder/types").BuilderNode;
    }) => data,
  )
  .handler(async ({ data }) => {
    const session = await requireAdminSession("cms:write");
    if (isDevLocalMode()) {
      const { saveDevReusableBlock } = await import("./dev-local-store.server");
      return saveDevReusableBlock({
        ...(data.id ? { id: data.id } : {}),
        name: data.name,
        category: data.category,
        tree: data.tree,
        userId: session.email,
      });
    }
    const { saveReusableBlockItem } = await import("../db/repositories/builder.repository");
    return saveReusableBlockItem({
      ...(data.id ? { id: data.id } : {}),
      name: data.name,
      category: data.category,
      tree: data.tree,
      userId: session.email,
    });
  });

export const deleteReusableBlockFn = createServerFn({ method: "POST" })
  .validator((data: { id: string }) => data)
  .handler(async ({ data }) => {
    await requireAdminSession("cms:delete");
    if (isDevLocalMode()) {
      const { deleteDevReusableBlock } = await import("./dev-local-store.server");
      await deleteDevReusableBlock(data.id);
      return { ok: true };
    }
    const { deleteReusableBlockItem } = await import("../db/repositories/builder.repository");
    await deleteReusableBlockItem(data.id);
    return { ok: true };
  });

export const updateBuilderPageSeoFn = createServerFn({ method: "POST" })
  .validator(
    (data: {
      pageId: string;
      title: string;
      slug: string;
      seoTitle: string;
      seoDescription: string;
      canonicalUrl: string;
      ogImage: string;
      robots: string;
    }) => data,
  )
  .handler(async ({ data }) => {
    const session = await requireAdminSession("seo:write");
    if (isDevLocalMode()) {
      const { updateDevBuilderPageSeo } = await import("./dev-local-store.server");
      await updateDevBuilderPageSeo(data);
      await emitUpdate("content.updated");
      return { ok: true };
    }
    const [{ getDb }, { pages }, { eq }, { normalizeSlug }] = await Promise.all([
      import("../db/client.server"),
      import("../db/schema"),
      import("drizzle-orm"),
      import("../db/repositories/builder.repository"),
    ]);
    await getDb()
      .update(pages)
      .set({
        title: data.title.trim(),
        slug: normalizeSlug(data.slug),
        seoTitle: data.seoTitle.trim(),
        seoDescription: data.seoDescription.trim(),
        canonicalUrl: data.canonicalUrl.trim(),
        ogImage: data.ogImage.trim(),
        robots: data.robots.trim() || "index, follow",
        updatedBy: session.email,
        updatedAt: new Date(),
      })
      .where(eq(pages.id, data.pageId));
    await emitUpdate("content.updated");
    return { ok: true };
  });

export const getPublishedPageTreeFn = createServerFn({ method: "GET" })
  .validator((data: { slug: string }) => data)
  .handler(async ({ data }) => {
    if (isDevLocalMode()) {
      const { getDevPublishedPageTree } = await import("./dev-local-store.server");
      return getDevPublishedPageTree(data.slug);
    }
    const { isDbTemporarilyUnreachable, markDbUnreachable } = await import("../db/client.server");
    if (isDbTemporarilyUnreachable()) return null;
    try {
      const { getPublishedPageDocumentBySlug, listAllReusableBlocks } =
        await import("../db/repositories/builder.repository");
      const [res, reusableBlocks] = await Promise.all([
        getPublishedPageDocumentBySlug(data.slug),
        listAllReusableBlocks(),
      ]);
      if (!res) return null;
      return {
        page: {
          id: res.page.id,
          slug: res.page.slug,
          title: res.page.title,
          seoTitle: res.page.seoTitle,
          seoDescription: res.page.seoDescription,
          canonicalUrl: res.page.canonicalUrl,
          ogImage: res.page.ogImage,
          robots: res.page.robots,
        },
        tree: res.tree,
        reusableBlocks: reusableBlocks.map((b) => ({ id: b.id, name: b.name, tree: b.tree })),
      };
    } catch (err) {
      markDbUnreachable(err);
      if (process.env["NODE_ENV"] !== "production") {
        const message = err instanceof Error ? err.message : String(err);
        console.warn(
          `[getPublishedPageTreeFn] Falling back to static page for "${data.slug}": ${message}`,
        );
      }
      return null;
    }
  });

export const getDraftPreviewTreeFn = createServerFn({ method: "GET" })
  .validator((data: { slug: string }) => data)
  .handler(async ({ data }) => {
    await requireAdminSession("cms:read");
    if (isDevLocalMode()) {
      const { getDevDraftPreviewTree } = await import("./dev-local-store.server");
      return getDevDraftPreviewTree(data.slug);
    }
    const { getOrInitPageDocument, listAllReusableBlocks, normalizeSlug } =
      await import("../db/repositories/builder.repository");
    const { getDb } = await import("../db/client.server");
    const { pages } = await import("../db/schema");
    const { eq } = await import("drizzle-orm");
    const clean = normalizeSlug(data.slug);
    const [page] = await getDb().select().from(pages).where(eq(pages.slug, clean)).limit(1);
    if (!page) return null;
    const [{ doc }, reusableBlocks] = await Promise.all([
      getOrInitPageDocument(page.id),
      listAllReusableBlocks(),
    ]);
    return {
      tree: doc.draftTree,
      reusableBlocks: reusableBlocks.map((b) => ({ id: b.id, name: b.name, tree: b.tree })),
    };
  });
