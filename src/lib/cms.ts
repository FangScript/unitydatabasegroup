import { createServerFn } from "@tanstack/react-start";
import { deleteCookie, getCookie, setCookie } from "@tanstack/react-start/server";
import type { Collection, DemoRecord } from "./demo-data";

const SESSION_COOKIE = "unity_admin_session";

async function getStore() {
  return import("./cms-store.server");
}

async function requireAdminEmail(): Promise<string> {
  const store = await getStore();
  const email = store.verifySessionToken(getCookie(SESSION_COOKIE));
  if (!email) {
    throw new Error("Admin authentication required.");
  }
  return email;
}

export const getCmsStateFn = createServerFn({ method: "GET" }).handler(async () => {
  const store = await getStore();
  const collections = await store.readCollections();
  const adminEmail = store.verifySessionToken(getCookie(SESSION_COOKIE));
  return {
    collections,
    loggedIn: Boolean(adminEmail),
    adminEmail,
  };
});

export const loginAdminFn = createServerFn({ method: "POST" })
  .validator((data: { email: string; password: string }) => data)
  .handler(async ({ data }) => {
    const store = await getStore();
    if (!store.verifyAdminCredentials(data.email, data.password)) {
      return { ok: false as const, error: "Invalid email or password." };
    }
    const token = store.createSessionToken(store.ADMIN_EMAIL);
    setCookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    return { ok: true as const, email: store.ADMIN_EMAIL };
  });

export const logoutAdminFn = createServerFn({ method: "POST" }).handler(async () => {
  deleteCookie(SESSION_COOKIE, { path: "/" });
  return { ok: true };
});

export const saveCmsRecordFn = createServerFn({ method: "POST" })
  .validator((data: { collection: Collection; item: DemoRecord }) => data)
  .handler(async ({ data }) => {
    await requireAdminEmail();
    const store = await getStore();
    const collections = await store.upsertCollectionRecord(data.collection, data.item);
    return { collections };
  });

export const removeCmsRecordFn = createServerFn({ method: "POST" })
  .validator((data: { collection: Collection; id: string }) => data)
  .handler(async ({ data }) => {
    await requireAdminEmail();
    const store = await getStore();
    const collections = await store.deleteCollectionRecord(data.collection, data.id);
    return { collections };
  });

export const submitLeadFn = createServerFn({ method: "POST" })
  .validator((data: DemoRecord) => data)
  .handler(async ({ data }) => {
    const store = await getStore();
    const collections = await store.upsertCollectionRecord("leads", data);
    return { collections };
  });

export const chatAssistantFn = createServerFn({ method: "POST" })
  .validator(
    (data: { message: string; history?: { role: "user" | "assistant"; text: string }[] }) => data,
  )
  .handler(async ({ data }) => {
    const chat = await import("./chat.server");
    return chat.generateChatReply(data.message, data.history ?? []);
  });
