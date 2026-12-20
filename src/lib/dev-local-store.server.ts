import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  DEFAULT_SITE_SETTINGS,
  initialCollections,
  record,
  type Collection,
  type DemoRecord,
  type SiteSettingsData,
} from "./demo-data";
import { buildPublicPageDocument, SYSTEM_TEMPLATES } from "./builder/templates";
import type { BuilderDocument, BuilderNode } from "./builder/types";

const DB_DIR = path.resolve(process.cwd(), ".data");
const DB_FILE = path.join(DB_DIR, "cms-db.json");
const SETTINGS_FILE = path.join(DB_DIR, "site-settings.json");
const PAGE_VIEWS_FILE = path.join(DB_DIR, "page-views.json");
const BUILDER_FILE = path.join(DB_DIR, "builder-store.json");
const AUDIT_LOGS_FILE = path.join(DB_DIR, "audit-logs.json");
const DEV_SECRET = "unity-local-dev-only-session-secret";

export function isDevLocalMode(): boolean {
  return process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim();
}

export async function readDevCollections(): Promise<Record<Collection, DemoRecord[]>> {
  try {
    const raw = await readFile(DB_FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<Record<Collection, DemoRecord[]>>;
    const seeded = initialCollections();
    for (const key of Object.keys(seeded) as Collection[]) {
      if (Array.isArray(parsed[key])) {
        seeded[key] = parsed[key];
      }
    }
    return seeded;
  } catch {
    const seeded = initialCollections();
    await mkdir(DB_DIR, { recursive: true });
    await writeFile(DB_FILE, JSON.stringify(seeded, null, 2), "utf8");
    return seeded;
  }
}

export async function upsertDevRecord(
  collection: Collection,
  item: DemoRecord,
): Promise<Record<Collection, DemoRecord[]>> {
  const current = await readDevCollections();
  const list = current[collection];
  const exists = list.some((r) => r.id === item.id);
  current[collection] = exists ? list.map((r) => (r.id === item.id ? item : r)) : [...list, item];
  await mkdir(DB_DIR, { recursive: true });
  await writeFile(DB_FILE, JSON.stringify(current, null, 2), "utf8");
  return current;
}

export async function deleteDevRecord(
  collection: Collection,
  id: string,
): Promise<Record<Collection, DemoRecord[]>> {
  const current = await readDevCollections();
  current[collection] = current[collection].filter((r) => r.id !== id);
  await mkdir(DB_DIR, { recursive: true });
  await writeFile(DB_FILE, JSON.stringify(current, null, 2), "utf8");
  return current;
}

export async function readDevSiteSettings(): Promise<SiteSettingsData> {
  try {
    const raw = await readFile(SETTINGS_FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<SiteSettingsData>;
    return {
      ...DEFAULT_SITE_SETTINGS,
      ...parsed,
      socialLinks: Array.isArray(parsed.socialLinks)
        ? parsed.socialLinks
        : DEFAULT_SITE_SETTINGS.socialLinks,
      certificateTemplate: parsed.certificateTemplate
        ? { ...DEFAULT_SITE_SETTINGS.certificateTemplate!, ...parsed.certificateTemplate }
        : DEFAULT_SITE_SETTINGS.certificateTemplate,
    };
  } catch {
    return DEFAULT_SITE_SETTINGS;
  }
}

export async function saveDevSiteSettings(input: SiteSettingsData): Promise<SiteSettingsData> {
  await mkdir(DB_DIR, { recursive: true });
  await writeFile(SETTINGS_FILE, JSON.stringify(input, null, 2), "utf8");
  return input;
}

type DevPageView = { path: string; createdAt: string };

async function readDevPageViews(): Promise<DevPageView[]> {
  try {
    const raw = await readFile(PAGE_VIEWS_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DevPageView[]) : [];
  } catch {
    return [];
  }
}

export async function recordDevPageView(pagePath: string): Promise<void> {
  const views = await readDevPageViews();
  views.push({ path: pagePath.slice(0, 256) || "/", createdAt: new Date().toISOString() });
  const trimmed = views.length > 5000 ? views.slice(-5000) : views;
  await mkdir(DB_DIR, { recursive: true });
  await writeFile(PAGE_VIEWS_FILE, JSON.stringify(trimmed), "utf8");
}

export async function readDevDashboardMetrics(days = 30) {
  const [collections, views] = await Promise.all([readDevCollections(), readDevPageViews()]);
  const now = Date.now();
  const windowMs = days * 24 * 60 * 60 * 1000;
  const sinceMs = now - windowMs;

  const recentViews = views.filter((v) => {
    const t = Date.parse(v.createdAt);
    return Number.isFinite(t) && t >= sinceMs;
  });

  const leads = collections.leads;
  const totalLeads = leads.length;
  const publishedPagesCount = collections.pages.filter((p) => p.status === "Published").length;
  const activeServicesCount = collections.services.filter((s) => s.status === "Published").length;

  const sourceCounts = new Map<string, number>();
  for (const lead of leads) {
    const src = (lead.source || "Website Form").trim() || "Website Form";
    sourceCounts.set(src, (sourceCounts.get(src) ?? 0) + 1);
  }
  const sumSources = totalLeads || 1;
  const leadSources = Array.from(sourceCounts.entries())
    .map(([label, count]) => ({
      label,
      count,
      pct: Math.round((count / sumSources) * 100),
    }))
    .sort((a, b) => b.count - a.count);

  const buckets = 7;
  const bucketMs = windowMs / buckets;
  const dailySeries = Array.from({ length: buckets }, (_, idx) => {
    const start = sinceMs + idx * bucketMs;
    const end = start + bucketMs;
    const label = new Date(end).toLocaleDateString("en-US", { month: "short", day: "numeric" });
    const bucketViews = recentViews.filter((v) => {
      const t = Date.parse(v.createdAt);
      return t >= start && t < end;
    }).length;
    const bucketLeads = leads.filter((l) => {
      const t = Date.parse(l.date);
      return Number.isFinite(t) && t >= start && t < end;
    }).length;
    return { label, views: bucketViews, leads: bucketLeads };
  });

  const recentAuditLogs = await readDevAuditLogs({});
  return {
    totalLeads,
    pageViewsCount: recentViews.length,
    publishedPagesCount,
    activeServicesCount,
    leadSources,
    recentAuditLogs: recentAuditLogs.slice(0, 6),
    dailySeries,
  };
}

export type DevAuditLog = {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actorUserId: string;
  createdAt: string;
};

export async function appendDevAuditLog(params: {
  action: string;
  entityType: string;
  entityId?: string;
  actorUserId?: string;
}): Promise<void> {
  try {
    const existing = await readDevAuditLogs({});
    const entry: DevAuditLog = {
      id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId ?? "",
      actorUserId: params.actorUserId ?? "admin@unitydatabasegroup.com",
      createdAt: new Date().toISOString(),
    };
    existing.unshift(entry);
    await mkdir(DB_DIR, { recursive: true });
    await writeFile(AUDIT_LOGS_FILE, JSON.stringify(existing.slice(0, 200), null, 2), "utf8");
  } catch {
    // Non-fatal in local dev mode
  }
}

export async function readDevAuditLogs(filters: {
  query?: string;
  action?: string;
  limit?: number;
}): Promise<DevAuditLog[]> {
  let logs: DevAuditLog[] = [];
  try {
    const raw = await readFile(AUDIT_LOGS_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) logs = parsed as DevAuditLog[];
  } catch {
    logs = [];
  }
  const q = filters.query?.trim().toLowerCase() ?? "";
  const act = filters.action?.trim().toLowerCase() ?? "";
  const filtered = logs.filter((l) => {
    if (act && !l.action.toLowerCase().includes(act)) return false;
    if (
      q &&
      !`${l.action} ${l.entityType} ${l.entityId} ${l.actorUserId}`.toLowerCase().includes(q)
    ) {
      return false;
    }
    return true;
  });
  return filtered.slice(0, filters.limit ?? 60);
}

type DevBuilderDoc = {
  pageId: string;
  draftTree: BuilderDocument;
  publishedTree: BuilderDocument | null;
  draftVersion: number;
  publishedVersion: number;
};

type DevBuilderRevision = {
  id: string;
  pageId: string;
  version: number;
  label: string;
  tree: BuilderDocument;
  createdBy: string;
  createdAt: string;
};

type DevBuilderTemplate = {
  id: string;
  name: string;
  category: string;
  description: string;
  isSystem: boolean;
  tree: BuilderDocument;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

type DevReusableBlock = {
  id: string;
  name: string;
  category: string;
  tree: BuilderNode;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

type DevPageMeta = {
  seoTitle?: string;
  seoDescription?: string;
  canonicalUrl?: string;
  ogImage?: string;
  robots?: string;
};

type DevBuilderStore = {
  docs: Record<string, DevBuilderDoc>;
  revisions: Record<string, DevBuilderRevision[]>;
  templates: DevBuilderTemplate[];
  reusableBlocks: DevReusableBlock[];
  pageMeta: Record<string, DevPageMeta>;
};

function normalizeDevSlug(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === "/" || trimmed === "") return "/";
  const withSlash = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return withSlash
    .replace(/[^a-z0-9/-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/\/$/, "");
}

async function readDevBuilderStore(): Promise<DevBuilderStore> {
  try {
    const raw = await readFile(BUILDER_FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<DevBuilderStore>;
    return {
      docs: parsed.docs ?? {},
      revisions: parsed.revisions ?? {},
      templates: Array.isArray(parsed.templates) ? parsed.templates : [],
      reusableBlocks: Array.isArray(parsed.reusableBlocks) ? parsed.reusableBlocks : [],
      pageMeta: parsed.pageMeta ?? {},
    };
  } catch {
    return { docs: {}, revisions: {}, templates: [], reusableBlocks: [], pageMeta: {} };
  }
}

async function writeDevBuilderStore(store: DevBuilderStore): Promise<void> {
  await mkdir(DB_DIR, { recursive: true });
  await writeFile(BUILDER_FILE, JSON.stringify(store), "utf8");
}

function buildSystemTemplateRows(): DevBuilderTemplate[] {
  const now = new Date().toISOString();
  return SYSTEM_TEMPLATES.map((tpl) => ({
    id: tpl.id,
    name: tpl.name,
    category: tpl.category,
    description: tpl.description,
    isSystem: true,
    tree: tpl.build("template"),
    createdBy: "system",
    createdAt: now,
    updatedAt: now,
  }));
}

export async function listDevBuilderTemplates() {
  const store = await readDevBuilderStore();
  return [...buildSystemTemplateRows(), ...store.templates];
}

function buildFallbackDoc(slug: string, title: string): BuilderDocument {
  return buildPublicPageDocument(slug, title) ?? SYSTEM_TEMPLATES[0]!.build(slug);
}

export async function getDevBuilderPageState(pageId: string) {
  const [collections, store] = await Promise.all([readDevCollections(), readDevBuilderStore()]);
  const pageRec = collections.pages.find((p) => p.id === pageId);
  if (!pageRec) {
    throw new Error(`Page "${pageId}" not found.`);
  }
  const slug = normalizeDevSlug(pageRec.subtitle || `/${pageRec.id}`);
  let doc = store.docs[pageId];
  if (!doc) {
    const initialTree = buildFallbackDoc(slug, pageRec.title);
    doc = {
      pageId,
      draftTree: initialTree,
      publishedTree: pageRec.status === "Published" ? initialTree : null,
      draftVersion: 1,
      publishedVersion: pageRec.status === "Published" ? 1 : 0,
    };
    store.docs[pageId] = doc;
    await writeDevBuilderStore(store);
  }
  const meta = store.pageMeta[pageId] ?? {};
  return {
    page: {
      id: pageRec.id,
      slug,
      title: pageRec.title,
      status: pageRec.status,
      seoTitle: meta.seoTitle ?? pageRec.title,
      seoDescription: meta.seoDescription ?? pageRec.content ?? "",
      canonicalUrl: meta.canonicalUrl ?? "",
      ogImage: meta.ogImage ?? "",
      robots: meta.robots ?? "index, follow",
    },
    draftTree: doc.draftTree,
    publishedTree: doc.publishedTree,
    draftVersion: doc.draftVersion,
    publishedVersion: doc.publishedVersion,
    revisions: store.revisions[pageId] ?? [],
    templates: [...buildSystemTemplateRows(), ...store.templates],
    reusableBlocks: store.reusableBlocks,
  };
}

export async function saveDevBuilderDraft(params: {
  pageId: string;
  tree: BuilderDocument;
  expectedVersion: number;
  userId: string;
  createRevision?: boolean;
  revisionLabel?: string;
}) {
  const store = await readDevBuilderStore();
  const existing = store.docs[params.pageId];
  const nextVersion = (existing?.draftVersion ?? params.expectedVersion) + 1;
  store.docs[params.pageId] = {
    pageId: params.pageId,
    draftTree: params.tree,
    publishedTree: existing?.publishedTree ?? null,
    draftVersion: nextVersion,
    publishedVersion: existing?.publishedVersion ?? 0,
  };
  if (params.createRevision) {
    const list = store.revisions[params.pageId] ?? [];
    list.unshift({
      id: `rev-${Date.now()}`,
      pageId: params.pageId,
      version: nextVersion,
      label: params.revisionLabel || `Draft v${nextVersion}`,
      tree: params.tree,
      createdBy: params.userId,
      createdAt: new Date().toISOString(),
    });
    store.revisions[params.pageId] = list.slice(0, 25);
  }
  await writeDevBuilderStore(store);
  return {
    draftVersion: nextVersion,
    publishedVersion: store.docs[params.pageId]!.publishedVersion,
    revisions: store.revisions[params.pageId] ?? [],
  };
}

export async function publishDevBuilderPage(params: {
  pageId: string;
  tree?: BuilderDocument;
  userId: string;
  notes?: string;
}) {
  const [collections, store] = await Promise.all([readDevCollections(), readDevBuilderStore()]);
  const pageRec = collections.pages.find((p) => p.id === params.pageId);
  if (!pageRec) throw new Error(`Page "${params.pageId}" not found.`);
  const existing = store.docs[params.pageId];
  const tree =
    params.tree ?? existing?.draftTree ?? buildFallbackDoc(pageRec.subtitle || "/", pageRec.title);
  const nextDraft = (existing?.draftVersion ?? 0) + 1;
  const nextPub = (existing?.publishedVersion ?? 0) + 1;
  store.docs[params.pageId] = {
    pageId: params.pageId,
    draftTree: tree,
    publishedTree: tree,
    draftVersion: nextDraft,
    publishedVersion: nextPub,
  };
  const list = store.revisions[params.pageId] ?? [];
  list.unshift({
    id: `rev-${Date.now()}`,
    pageId: params.pageId,
    version: nextDraft,
    label: params.notes || `Published v${nextPub}`,
    tree,
    createdBy: params.userId,
    createdAt: new Date().toISOString(),
  });
  store.revisions[params.pageId] = list.slice(0, 25);
  await Promise.all([
    writeDevBuilderStore(store),
    upsertDevRecord("pages", { ...pageRec, status: "Published" }),
  ]);
  return {
    draftVersion: nextDraft,
    publishedVersion: nextPub,
    revisions: store.revisions[params.pageId] ?? [],
  };
}

export async function unpublishDevBuilderPage(pageId: string) {
  const [collections, store] = await Promise.all([readDevCollections(), readDevBuilderStore()]);
  const pageRec = collections.pages.find((p) => p.id === pageId);
  if (store.docs[pageId]) {
    store.docs[pageId]!.publishedTree = null;
    await writeDevBuilderStore(store);
  }
  if (pageRec) {
    await upsertDevRecord("pages", { ...pageRec, status: "Draft" });
  }
}

export async function createDevBuilderPage(params: {
  title: string;
  slug: string;
  templateId?: string;
  duplicateFromPageId?: string;
}) {
  const slug = normalizeDevSlug(params.slug);
  const [collections, store] = await Promise.all([readDevCollections(), readDevBuilderStore()]);
  const pageId = `page-${Date.now()}`;
  let tree: BuilderDocument;
  if (params.duplicateFromPageId && store.docs[params.duplicateFromPageId]) {
    tree = store.docs[params.duplicateFromPageId]!.draftTree;
  } else if (params.templateId) {
    const allTpls = [...buildSystemTemplateRows(), ...store.templates];
    const tpl = allTpls.find((t) => t.id === params.templateId);
    tree = tpl ? tpl.tree : buildFallbackDoc(slug, params.title);
  } else {
    tree = buildFallbackDoc(slug, params.title);
  }
  const newRec = record(pageId, params.title.trim(), {
    subtitle: slug,
    status: "Draft",
    category: "Page",
    content: "",
  });
  if (!collections.pages.some((p) => normalizeDevSlug(p.subtitle) === slug)) {
    await upsertDevRecord("pages", newRec);
  }
  store.docs[pageId] = {
    pageId,
    draftTree: tree,
    publishedTree: null,
    draftVersion: 1,
    publishedVersion: 0,
  };
  await writeDevBuilderStore(store);
  return { pageId, slug };
}

export async function saveDevBuilderTemplate(params: {
  id?: string;
  name: string;
  category: string;
  description: string;
  tree: BuilderDocument;
  userId: string;
}) {
  const store = await readDevBuilderStore();
  const now = new Date().toISOString();
  const id = params.id || `tpl-custom-${Date.now()}`;
  const existingIdx = store.templates.findIndex((t) => t.id === id);
  const row: DevBuilderTemplate = {
    id,
    name: params.name.trim(),
    category: params.category.trim() || "Custom",
    description: params.description.trim(),
    isSystem: false,
    tree: params.tree,
    createdBy: params.userId,
    createdAt: existingIdx >= 0 ? store.templates[existingIdx]!.createdAt : now,
    updatedAt: now,
  };
  if (existingIdx >= 0) store.templates[existingIdx] = row;
  else store.templates.push(row);
  await writeDevBuilderStore(store);
  return row;
}

export async function deleteDevBuilderTemplate(id: string) {
  const store = await readDevBuilderStore();
  store.templates = store.templates.filter((t) => t.id !== id || t.isSystem);
  await writeDevBuilderStore(store);
}

export async function saveDevReusableBlock(params: {
  id?: string;
  name: string;
  category: string;
  tree: BuilderNode;
  userId: string;
}) {
  const store = await readDevBuilderStore();
  const now = new Date().toISOString();
  const id = params.id || `block-${Date.now()}`;
  const existingIdx = store.reusableBlocks.findIndex((b) => b.id === id);
  const row: DevReusableBlock = {
    id,
    name: params.name.trim(),
    category: params.category.trim() || "Section",
    tree: params.tree,
    createdBy: params.userId,
    createdAt: existingIdx >= 0 ? store.reusableBlocks[existingIdx]!.createdAt : now,
    updatedAt: now,
  };
  if (existingIdx >= 0) store.reusableBlocks[existingIdx] = row;
  else store.reusableBlocks.unshift(row);
  await writeDevBuilderStore(store);
  return row;
}

export async function deleteDevReusableBlock(id: string) {
  const store = await readDevBuilderStore();
  store.reusableBlocks = store.reusableBlocks.filter((b) => b.id !== id);
  await writeDevBuilderStore(store);
}

export async function updateDevBuilderPageSeo(params: {
  pageId: string;
  title: string;
  slug: string;
  seoTitle: string;
  seoDescription: string;
  canonicalUrl: string;
  ogImage: string;
  robots: string;
}) {
  const [collections, store] = await Promise.all([readDevCollections(), readDevBuilderStore()]);
  const pageRec = collections.pages.find((p) => p.id === params.pageId);
  if (pageRec) {
    await upsertDevRecord("pages", {
      ...pageRec,
      title: params.title.trim(),
      subtitle: normalizeDevSlug(params.slug),
    });
  }
  store.pageMeta[params.pageId] = {
    seoTitle: params.seoTitle.trim(),
    seoDescription: params.seoDescription.trim(),
    canonicalUrl: params.canonicalUrl.trim(),
    ogImage: params.ogImage.trim(),
    robots: params.robots.trim() || "index, follow",
  };
  await writeDevBuilderStore(store);
}

export async function getDevPublishedPageTree(rawSlug: string) {
  const slug = normalizeDevSlug(rawSlug);
  const [collections, store] = await Promise.all([readDevCollections(), readDevBuilderStore()]);
  const pageRec = collections.pages.find(
    (p) => p.status === "Published" && normalizeDevSlug(p.subtitle || "") === slug,
  );
  if (!pageRec) return null;
  const doc = store.docs[pageRec.id];
  if (!doc?.publishedTree) return null;
  const meta = store.pageMeta[pageRec.id] ?? {};
  return {
    page: {
      id: pageRec.id,
      slug,
      title: pageRec.title,
      seoTitle: meta.seoTitle ?? pageRec.title,
      seoDescription: meta.seoDescription ?? pageRec.content ?? "",
      canonicalUrl: meta.canonicalUrl ?? "",
      ogImage: meta.ogImage ?? "",
      robots: meta.robots ?? "index, follow",
    },
    tree: doc.publishedTree,
    reusableBlocks: store.reusableBlocks.map((b) => ({ id: b.id, name: b.name, tree: b.tree })),
  };
}

export async function getDevDraftPreviewTree(rawSlug: string) {
  const slug = normalizeDevSlug(rawSlug);
  const [collections, store] = await Promise.all([readDevCollections(), readDevBuilderStore()]);
  const pageRec = collections.pages.find((p) => normalizeDevSlug(p.subtitle || "") === slug);
  if (!pageRec) return null;
  const doc = store.docs[pageRec.id];
  const tree = doc?.draftTree ?? buildFallbackDoc(slug, pageRec.title);
  return {
    tree,
    reusableBlocks: store.reusableBlocks.map((b) => ({ id: b.id, name: b.name, tree: b.tree })),
  };
}

export function verifyDevCredentials(email: string, password: string): string | null {
  const expectedEmail = (process.env["ADMIN_EMAIL"] ?? "admin@unitydatabasegroup.com")
    .trim()
    .toLowerCase();
  const expectedPass = process.env["ADMIN_PASSWORD"] ?? "UnityAdmin2026!";
  if (email.trim().toLowerCase() !== expectedEmail) return null;
  const a = Buffer.from(password);
  const b = Buffer.from(expectedPass);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return expectedEmail;
}

export function signDevSession(email: string): string {
  const payload = Buffer.from(JSON.stringify({ email, iat: Date.now() })).toString("base64url");
  const sig = createHmac("sha256", DEV_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyDevSession(token: string | undefined): string | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = createHmac("sha256", DEV_SECRET).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      email?: string;
    };
    return typeof parsed.email === "string" ? parsed.email : null;
  } catch {
    return null;
  }
}
