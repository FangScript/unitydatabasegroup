import { createServerFn } from "@tanstack/react-start";
import { deleteCookie, getCookie, setCookie } from "@tanstack/react-start/server";
import { validateInquiry, type Collection, type DemoRecord } from "./demo-data";

const SESSION_COOKIE = "unity_admin_session";

function useDevLocalMode(): boolean {
  return process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim();
}

async function requireAdminSession() {
  if (useDevLocalMode()) {
    const { verifyDevSession } = await import("./dev-local-store.server");
    const email = verifyDevSession(getCookie(SESSION_COOKIE));
    if (!email) throw new Error("Admin authentication required.");
    return { userId: "admin", email };
  }
  const { verifySession } = await import("../db/repositories/auth.repository");
  const session = await verifySession(getCookie(SESSION_COOKIE));
  if (!session) {
    throw new Error("Admin authentication required.");
  }
  return session;
}

export const getCmsStateFn = createServerFn({ method: "GET" }).handler(async () => {
  if (useDevLocalMode()) {
    const { readDevCollections, verifyDevSession } = await import("./dev-local-store.server");
    const adminEmail = verifyDevSession(getCookie(SESSION_COOKIE));
    const collections = await readDevCollections();
    return {
      collections,
      loggedIn: Boolean(adminEmail),
      adminEmail,
    };
  }

  const [{ verifySession }, { readAllCollections }] = await Promise.all([
    import("../db/repositories/auth.repository"),
    import("../db/repositories/cms.repository"),
  ]);
  const session = await verifySession(getCookie(SESSION_COOKIE));
  const isAdmin = Boolean(session);
  const collections = await readAllCollections({
    includeUnpublished: isAdmin,
    includePrivate: isAdmin,
  });
  return {
    collections,
    loggedIn: isAdmin,
    adminEmail: session?.email ?? null,
  };
});

export const loginAdminFn = createServerFn({ method: "POST" })
  .validator((data: { email: string; password: string }) => data)
  .handler(async ({ data }) => {
    if (useDevLocalMode()) {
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
  if (!useDevLocalMode()) {
    const { revokeSession } = await import("../db/repositories/auth.repository");
    await revokeSession(getCookie(SESSION_COOKIE));
  }
  deleteCookie(SESSION_COOKIE, { path: "/" });
  return { ok: true };
});

export const saveCmsRecordFn = createServerFn({ method: "POST" })
  .validator((data: { collection: Collection; item: DemoRecord }) => data)
  .handler(async ({ data }) => {
    const session = await requireAdminSession();
    if (useDevLocalMode()) {
      const { upsertDevRecord } = await import("./dev-local-store.server");
      const collections = await upsertDevRecord(data.collection, data.item);
      return { collections };
    }

    const { readAllCollections, upsertRecord } = await import(
      "../db/repositories/cms.repository"
    );
    await upsertRecord(data.collection, data.item, session.userId);
    const collections = await readAllCollections({
      includeUnpublished: true,
      includePrivate: true,
    });
    return { collections };
  });

export const removeCmsRecordFn = createServerFn({ method: "POST" })
  .validator((data: { collection: Collection; id: string }) => data)
  .handler(async ({ data }) => {
    const session = await requireAdminSession();
    if (useDevLocalMode()) {
      const { deleteDevRecord } = await import("./dev-local-store.server");
      const collections = await deleteDevRecord(data.collection, data.id);
      return { collections };
    }

    const { deleteRecord, readAllCollections } = await import(
      "../db/repositories/cms.repository"
    );
    await deleteRecord(data.collection, data.id, session.userId);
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
    if (useDevLocalMode()) {
      const { upsertDevRecord } = await import("./dev-local-store.server");
      await upsertDevRecord("leads", data);
      return { ok: true };
    }

    const { submitPublicLead } = await import("../db/repositories/leads.repository");
    await submitPublicLead(data);
    return { ok: true };
  });

export const chatAssistantFn = createServerFn({ method: "POST" })
  .validator(
    (data: { message: string; history?: { role: "user" | "assistant"; text: string }[] }) => data,
  )
  .handler(async ({ data }) => {
    const chat = await import("./chat.server");
    return chat.generateChatReply(data.message, data.history ?? []);
  });
