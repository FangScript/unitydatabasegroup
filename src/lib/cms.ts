import { createServerFn } from "@tanstack/react-start";
import { deleteCookie, getCookie, setCookie } from "@tanstack/react-start/server";
import { validateInquiry, type Collection, type DemoRecord } from "./demo-data";
import { hasPermission, type Permission } from "./rbac";
import type { SiteSettingsData } from "../db/repositories/settings.repository";
import type { CmsEventType } from "./cms-events.server";

const SESSION_COOKIE = "unity_admin_session";
const LEAD_RATE_WINDOW_MS = 1000 * 60 * 10;
const leadRateMap = new Map<string, { count: number; resetAt: number }>();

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
  if (collection === "leads") return "leads:write";
  if (collection === "users") return "users:manage";
  if (collection === "media") return op === "delete" ? "media:delete" : "media:write";
  if (collection === "knowledge") return "rag:manage";
  return op === "delete" ? "cms:delete" : "cms:write";
}

export const getCmsStateFn = createServerFn({ method: "GET" }).handler(async () => {
  const { DEFAULT_SITE_SETTINGS, getSiteSettings } =
    await import("../db/repositories/settings.repository");

  if (isDevLocalMode()) {
    const { readDevCollections, verifyDevSession } = await import("./dev-local-store.server");
    const adminEmail = verifyDevSession(getCookie(SESSION_COOKIE));
    const collections = await readDevCollections();
    return {
      collections,
      siteSettings: DEFAULT_SITE_SETTINGS,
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
    readAllCollections({ includeUnpublished: isAdmin, includePrivate: isAdmin }),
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
    if (isDevLocalMode()) {
      const { signDevSession, verifyDevCredentials } = await import("./dev-local-store.server");
      const email = verifyDevCredentials(data.email, data.password);
      if (!email) return { ok: false as const, error: "Invalid email or password." };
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
      return { ok: false as const, error: res.error };
    }
    setCookie(SESSION_COOKIE, res.token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env["NODE_ENV"] === "production",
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
    const session = await requireAdminSession(resolveRequiredPermission(data.collection, "write"));
    const { sanitizeRichHtml } = await import("./sanitize.server");
    const cleanItem = {
      ...data.item,
      content: sanitizeRichHtml(data.item.content),
    };

    if (isDevLocalMode()) {
      const { upsertDevRecord } = await import("./dev-local-store.server");
      const collections = await upsertDevRecord(data.collection, cleanItem);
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

    await emitUpdate(eventType);
    const collections = await readAllCollections({
      includeUnpublished: true,
      includePrivate: true,
    });
    return { collections };
  });

export const removeCmsRecordFn = createServerFn({ method: "POST" })
  .validator((data: { collection: Collection; id: string }) => data)
  .handler(async ({ data }) => {
    const session = await requireAdminSession(resolveRequiredPermission(data.collection, "delete"));
    if (isDevLocalMode()) {
      const { deleteDevRecord } = await import("./dev-local-store.server");
      const collections = await deleteDevRecord(data.collection, data.id);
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
    await emitUpdate(
      data.collection === "users"
        ? "user.updated"
        : data.collection === "knowledge"
          ? "chatbot.knowledge.updated"
          : "content.deleted",
    );
    const collections = await readAllCollections({
      includeUnpublished: true,
      includePrivate: true,
    });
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
    const now = Date.now();
    const rateEntry = leadRateMap.get(rateKey);
    if (rateEntry && now < rateEntry.resetAt && rateEntry.count >= 5) {
      throw new Error("Too many inquiries submitted. Please try again shortly.");
    }
    leadRateMap.set(rateKey, {
      count: rateEntry && now < rateEntry.resetAt ? rateEntry.count + 1 : 1,
      resetAt: rateEntry && now < rateEntry.resetAt ? rateEntry.resetAt : now + LEAD_RATE_WINDOW_MS,
    });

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
    await emitUpdate("lead.created");
    return { ok: true };
  });

export const saveSiteSettingsFn = createServerFn({ method: "POST" })
  .validator((data: SiteSettingsData) => data)
  .handler(async ({ data }) => {
    const session = await requireAdminSession("settings:write");
    if (isDevLocalMode()) {
      await emitUpdate("settings.updated");
      return { siteSettings: data };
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
    const days = data.days === 7 || data.days === 90 ? data.days : 30;
    if (isDevLocalMode()) {
      return {
        totalLeads: 0,
        pageViewsCount: 0,
        publishedPagesCount: 0,
        activeServicesCount: 0,
        leadSources: [],
        recentAuditLogs: [],
        dailySeries: [],
      };
    }
    const { getDashboardMetrics } = await import("../db/repositories/analytics.repository");
    return getDashboardMetrics(days);
  });

export const trackPageViewFn = createServerFn({ method: "POST" })
  .validator((data: { path: string }) => data)
  .handler(async ({ data }) => {
    if (isDevLocalMode()) return { ok: true };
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
  await requireAdminSession("leads:export");
  if (isDevLocalMode()) return { csv: "id,name,email,company,service,status,source,date\n" };
  const { listAllLeads } = await import("../db/repositories/leads.repository");
  const rows = await listAllLeads();
  const esc = (v: string) => `"${v.replaceAll('"', '""')}"`;
  const lines = [
    "id,name,email,company,service,status,source,date,message",
    ...rows.map((r) =>
      [r.id, r.title, r.email, r.subtitle, r.category, r.status, r.source, r.date, r.content]
        .map(esc)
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
    if (isDevLocalMode()) return { logs: [] };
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

    const buffer = Buffer.from(data.base64Data, "base64");
    if (buffer.byteLength === 0 || buffer.byteLength > 10 * 1024 * 1024) {
      throw new Error("Media file must be between 1 byte and 10 MB.");
    }

    const dims = inspectImageDimensions(buffer, data.mimeType);
    const id = `media-${Date.now()}`;
    const safeName = data.filename.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storedFilename = `${id}-${safeName}`;
    const uploadsDir = path.resolve(process.cwd(), ".data", "uploads");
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
    const collections = await readAllCollections({
      includeUnpublished: true,
      includePrivate: true,
    });
    return { collections, uploadedId: id, url };
  });

export const chatAssistantFn = createServerFn({ method: "POST" })
  .validator(
    (data: { message: string; history?: { role: "user" | "assistant"; text: string }[] }) => data,
  )
  .handler(async ({ data }) => {
    const chat = await import("./chat.server");
    return chat.generateChatReply(data.message, data.history ?? []);
  });
