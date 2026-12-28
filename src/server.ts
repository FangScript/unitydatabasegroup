import "./lib/error-capture";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { isPublicSafeEvent, subscribeCmsUpdates } from "./lib/cms-events.server";
import { getResumeDir, getUploadDir, logStructured, validateServerEnv } from "./lib/env.server";
import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

let envValidated = false;
function ensureEnvValidated() {
  if (envValidated) return;
  const result = validateServerEnv();
  for (const w of result.warnings) {
    logStructured("warn", "env.warning", { message: w });
  }
  envValidated = true;
}

let shutdownRegistered = false;
function registerGracefulShutdown() {
  if (shutdownRegistered) return;
  shutdownRegistered = true;
  const handleSignal = async (signal: string) => {
    logStructured("info", "server.shutdown", { signal });
    try {
      const { closeCmsEventsListener } = await import("./lib/cms-events.server");
      await closeCmsEventsListener();
    } catch {
      // ignore if listener was never opened
    }
    try {
      const { closeDbPool } = await import("./db/client.server");
      await closeDbPool();
    } catch {
      // ignore if pool was never opened
    }
    process.exit(0);
  };
  process.once("SIGTERM", () => void handleSignal("SIGTERM"));
  process.once("SIGINT", () => void handleSignal("SIGINT"));
}

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

const MIME_BY_EXT: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".mp4": "video/mp4",
};

function readCookieFromHeader(cookieHeader: string | null, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

function safeDecodeURIComponent(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

function sanitizeDispositionFilename(name: string): string {
  return name.replace(/[\r\n"\\]/g, "_").slice(0, 180) || "file";
}

async function getAuthorizedSession(
  request: Request,
): Promise<{ userId: string; email: string; role: string } | null> {
  const token = readCookieFromHeader(request.headers.get("cookie"), "unity_admin_session");
  if (!token) return null;
  if (process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim()) {
    const { verifyDevSession } = await import("./lib/dev-local-store.server");
    const email = verifyDevSession(token);
    return email ? { userId: "dev-admin", email, role: "Super Admin" } : null;
  }
  const { verifySession } = await import("./db/repositories/auth.repository");
  return await verifySession(token);
}

async function isAuthorizedSseClient(request: Request): Promise<boolean> {
  return Boolean(await getAuthorizedSession(request));
}

async function handleCmsEventsStream(request: Request): Promise<Response> {
  const isAdmin = await isAuthorizedSseClient(request);
  const encoder = new TextEncoder();
  let cleanup: (() => void) | undefined;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: string, data: unknown) => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };

      send("connected", { ts: Date.now(), scope: isAdmin ? "admin" : "public" });

      const unsubscribe = subscribeCmsUpdates((payload) => {
        if (isAdmin || isPublicSafeEvent(payload.type)) {
          send("cms-update", payload);
        }
      });

      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": keepalive\n\n"));
        } catch {
          // Stream already closed.
        }
      }, 25_000);

      cleanup = () => {
        clearInterval(heartbeat);
        unsubscribe();
      };

      request.signal.addEventListener("abort", () => {
        cleanup?.();
      });
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

async function handleHealthLive(): Promise<Response> {
  return new Response(JSON.stringify({ status: "ok" }), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

async function handleHealthReady(): Promise<Response> {
  try {
    ensureEnvValidated();
    const dbUrl = process.env["DATABASE_URL"]?.trim();
    if (!dbUrl && process.env["NODE_ENV"] !== "production") {
      return new Response(JSON.stringify({ status: "ready", mode: "dev-local" }), {
        status: 200,
        headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
    const { checkDbHealth } = await import("./db/client.server");
    const ok = await Promise.race([
      checkDbHealth(),
      new Promise<boolean>((_, reject) => setTimeout(() => reject(new Error("DB timeout")), 2500)),
    ]);
    if (!ok) throw new Error("Database readiness failed");
    return new Response(JSON.stringify({ status: "ready" }), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    logStructured("error", "health.ready_failed", {
      message: err instanceof Error ? err.message : "Readiness check failed",
    });
    return new Response(JSON.stringify({ status: "not_ready" }), {
      status: 503,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }
}

async function handlePrivateResume(request: Request, pathname: string): Promise<Response> {
  const session = await getAuthorizedSession(request);
  if (!session) {
    return new Response("Unauthorized", { status: 401 });
  }
  const { hasPermission } = await import("./lib/rbac");
  if (!hasPermission(session.role, "recruitment:manage")) {
    return new Response("Forbidden", { status: 403 });
  }
  const prefix = pathname.startsWith("/api/resumes/") ? "/api/resumes/" : "/api/media/";
  const rawName = pathname.slice(prefix.length);
  const decoded = safeDecodeURIComponent(rawName);
  if (!decoded) return new Response("Bad Request", { status: 400 });
  const safeName = path.basename(decoded);
  if (!safeName || safeName !== decoded) {
    return new Response("Not found", { status: 404 });
  }
  const candidates = [path.join(getResumeDir(), safeName), path.join(getUploadDir(), safeName)];
  for (const filePath of candidates) {
    try {
      const data = await readFile(filePath);
      const ext = path.extname(safeName).toLowerCase();
      return new Response(data, {
        headers: {
          "Content-Type": MIME_BY_EXT[ext] ?? "application/octet-stream",
          "Content-Disposition": `inline; filename="${sanitizeDispositionFilename(safeName)}"`,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, no-store",
        },
      });
    } catch {
      // try next candidate
    }
  }
  return new Response("Not found", { status: 404 });
}

async function handlePrivateEmailAttachment(request: Request, pathname: string): Promise<Response> {
  const session = await getAuthorizedSession(request);
  if (!session) {
    return new Response("Unauthorized", { status: 401 });
  }
  const { hasPermission } = await import("./lib/rbac");
  if (!hasPermission(session.role, "email:read")) {
    return new Response("Forbidden", { status: 403 });
  }
  const decodedId = safeDecodeURIComponent(pathname.slice("/api/email-attachments/".length));
  if (!decodedId) return new Response("Bad Request", { status: 400 });
  const attachmentId = decodedId.trim();
  if (!attachmentId || attachmentId.includes("/")) {
    return new Response("Not found", { status: 404 });
  }
  try {
    const { getAttachmentById } = await import("./server/email/email-repository");
    const { readEmailAttachmentFile } = await import("./server/email/attachment-service");
    const meta = await getAttachmentById(attachmentId);
    if (!meta) return new Response("Not found", { status: 404 });
    const data = await readEmailAttachmentFile(meta.storageKey);
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": meta.mimeType || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${sanitizeDispositionFilename(meta.originalFilename)}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}

async function handleUploadedMedia(request: Request, pathname: string): Promise<Response> {
  const rawName = pathname.slice("/api/media/".length);
  const decoded = safeDecodeURIComponent(rawName);
  if (!decoded) return new Response("Bad Request", { status: 400 });
  const safeName = path.basename(decoded);
  if (!safeName || safeName !== decoded) {
    return new Response("Not found", { status: 404 });
  }
  if (safeName.startsWith("resume-")) {
    return handlePrivateResume(request, pathname);
  }
  const filePath = path.join(getUploadDir(), safeName);
  try {
    const data = await readFile(filePath);
    const ext = path.extname(safeName).toLowerCase();
    const headers: Record<string, string> = {
      "Content-Type": MIME_BY_EXT[ext] ?? "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=31536000, immutable",
    };
    if (ext === ".svg") {
      headers["Content-Security-Policy"] = "sandbox; default-src 'none'; style-src 'unsafe-inline'";
    }
    return new Response(data, { headers });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}

async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      ensureEnvValidated();
      registerGracefulShutdown();
      const url = new URL(request.url);
      if (request.method === "GET" && url.pathname === "/api/health/live") {
        return await handleHealthLive();
      }
      if (request.method === "GET" && url.pathname === "/api/health/ready") {
        return await handleHealthReady();
      }
      if (request.method === "GET" && url.pathname === "/api/cms/events") {
        return await handleCmsEventsStream(request);
      }
      if (request.method === "GET" && url.pathname === "/api/public/cms-state") {
        const isDevLocal =
          process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim();
        if (isDevLocal) {
          const { readDevCollections, readDevSiteSettings, verifyDevSession } =
            await import("./lib/dev-local-store.server");
          const adminEmail = verifyDevSession(
            readCookieFromHeader(request.headers.get("cookie"), "unity_admin_session"),
          );
          const [collections, siteSettings] = await Promise.all([
            readDevCollections(),
            readDevSiteSettings(),
          ]);
          return Response.json(
            {
              collections,
              siteSettings,
              loggedIn: Boolean(adminEmail),
              adminEmail,
              adminRole: adminEmail ? "Super Admin" : null,
            },
            {
              headers: {
                "Cache-Control": adminEmail
                  ? "private, no-store"
                  : "public, max-age=30, stale-while-revalidate=60",
              },
            },
          );
        }
        const [{ verifySession }, { readAllCollections }, { getSiteSettings }, { hasPermission }] =
          await Promise.all([
            import("./db/repositories/auth.repository"),
            import("./db/repositories/cms.repository"),
            import("./db/repositories/settings.repository"),
            import("./lib/rbac"),
          ]);
        const token = readCookieFromHeader(request.headers.get("cookie"), "unity_admin_session");
        const session = await verifySession(token);
        const role = session?.role ?? null;
        const isAdmin = Boolean(session);
        const [collections, siteSettings] = await Promise.all([
          readAllCollections({
            includeUnpublished: Boolean(role && hasPermission(role, "cms:write")),
            includeLeads: Boolean(role && hasPermission(role, "leads:read")),
            includeUsers: Boolean(role && hasPermission(role, "users:read")),
            includeCertificates: Boolean(role && hasPermission(role, "cms:write")),
            includeApplications: Boolean(role && hasPermission(role, "recruitment:manage")),
          }),
          getSiteSettings(),
        ]);
        return Response.json(
          {
            collections,
            siteSettings,
            loggedIn: isAdmin,
            adminEmail: session?.email ?? null,
            adminRole: session?.role ?? null,
          },
          {
            headers: {
              "Cache-Control": isAdmin
                ? "private, no-store"
                : "public, max-age=30, stale-while-revalidate=60",
              Vary: "Cookie",
            },
          },
        );
      }
      if (request.method === "GET" && url.pathname === "/api/public/page-tree") {
        const slug = (url.searchParams.get("slug") || "/").slice(0, 200);
        const isDevLocal =
          process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim();
        if (isDevLocal) {
          const { getDevPublishedPageTree } = await import("./lib/dev-local-store.server");
          const data = await getDevPublishedPageTree(slug);
          return Response.json(data, {
            headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=120" },
          });
        }
        const { getPublishedPageDocumentBySlug, listAllReusableBlocks } =
          await import("./db/repositories/builder.repository");
        const [res, reusableBlocks] = await Promise.all([
          getPublishedPageDocumentBySlug(slug),
          listAllReusableBlocks(),
        ]);
        if (!res) {
          return Response.json(null, {
            headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=120" },
          });
        }
        return Response.json(
          {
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
          },
          {
            headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=120" },
          },
        );
      }
      if (request.method === "POST" && url.pathname === "/api/public/page-view") {
        let viewPath = "/";
        try {
          const body = (await request.json()) as { path?: unknown };
          if (typeof body?.path === "string" && body.path.startsWith("/")) {
            viewPath = body.path.slice(0, 200);
          }
        } catch {
          // ignore malformed beacon body
        }
        const isDevLocal =
          process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim();
        if (isDevLocal) {
          const { recordDevPageView } = await import("./lib/dev-local-store.server");
          await recordDevPageView(viewPath).catch(() => {});
        } else {
          const { recordPageView } = await import("./db/repositories/analytics.repository");
          await recordPageView(viewPath).catch(() => {});
        }
        return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
      }
      if (request.method === "POST" && url.pathname === "/api/webhooks/esign") {
        const { getEsignConfig } = await import("./lib/env.server");
        const cfg = getEsignConfig();
        if (cfg.provider === "documenso" || !cfg.enabled || !cfg.webhookSecret) {
          return Response.json(
            {
              ok: false,
              error: "E-signature webhook handler is disabled pending provider approval.",
            },
            { status: 503, headers: { "Cache-Control": "no-store" } },
          );
        }
        const rawBody = await request.text();
        const { computeDocumentSha256, verifyEsignWebhookSignature } =
          await import("./server/esign/adapter");
        const sig =
          request.headers.get("x-esign-signature") ||
          request.headers.get("x-hellosign-signature") ||
          request.headers.get("x-docusign-signature-1");
        if (!verifyEsignWebhookSignature(rawBody, sig, cfg.webhookSecret)) {
          return Response.json(
            { ok: false, error: "Invalid webhook signature" },
            { status: 401, headers: { "Cache-Control": "no-store" } },
          );
        }
        let payload: { eventId?: string; contractId?: string; eventType?: string };
        try {
          payload = JSON.parse(rawBody) as {
            eventId?: string;
            contractId?: string;
            eventType?: string;
          };
        } catch {
          return Response.json(
            { ok: false, error: "Malformed JSON payload" },
            { status: 400, headers: { "Cache-Control": "no-store" } },
          );
        }
        if (!payload.eventId || !payload.contractId || !payload.eventType) {
          return Response.json(
            { ok: false, error: "Missing required webhook fields" },
            { status: 400, headers: { "Cache-Control": "no-store" } },
          );
        }
        const { recordVerifiedSignatureEvent } =
          await import("./db/repositories/contracts.repository");
        const res = await recordVerifiedSignatureEvent({
          contractId: payload.contractId,
          provider: cfg.provider,
          providerEventId: payload.eventId,
          eventType: payload.eventType,
          payloadHash: computeDocumentSha256(rawBody),
        });
        return Response.json(
          { ok: true, duplicate: res.duplicate },
          { headers: { "Cache-Control": "no-store" } },
        );
      }
      if (request.method === "GET" && url.pathname.startsWith("/api/public/certificates/")) {
        const code = safeDecodeURIComponent(url.pathname.slice("/api/public/certificates/".length));
        if (!code || !/^[A-Za-z0-9_-]{4,64}$/.test(code.trim())) {
          return Response.json(
            { ok: false, error: "Invalid certificate code" },
            { status: 400, headers: { "Cache-Control": "no-store" } },
          );
        }
        const isDevLocal =
          process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim();
        let record: {
          certificateCode: string;
          recipientName: string;
          courseTitle: string;
          status: string;
          issuedDate: string;
          revokedReason: string;
        } | null = null;
        if (isDevLocal) {
          const { readDevCollections } = await import("./lib/dev-local-store.server");
          const cols = await readDevCollections();
          const match = (cols.certificates ?? []).find(
            (c) => (c.category || "").trim().toUpperCase() === code.trim().toUpperCase(),
          );
          if (match) {
            record = {
              certificateCode: match.category,
              recipientName: match.title,
              courseTitle: match.subtitle,
              status: match.status,
              issuedDate: match.date,
              revokedReason: match.status === "Revoked" ? match.source : "",
            };
          }
        } else {
          const { findPublicCertificateByCode } = await import("./db/repositories/cms.repository");
          record = await findPublicCertificateByCode(code);
        }
        if (!record) {
          return Response.json(
            { ok: false, error: "Certificate not found" },
            { status: 404, headers: { "Cache-Control": "no-store" } },
          );
        }
        return Response.json(
          { ok: true, certificate: record },
          { headers: { "Cache-Control": "no-store" } },
        );
      }
      const file = url.pathname.match(
        /^\/api\/hiring-files\/([\w-]+)\/(original|signed|certificate)$/,
      );
      if (request.method === "GET" && file) {
        const actor = await getAuthorizedSession(request);
        const { hasPermission } = await import("./lib/rbac");
        if (
          !actor ||
          !hasPermission(actor.role, "recruitment:manage") ||
          !hasPermission(actor.role, "contracts:read")
        )
          return new Response(null, { status: 403 });
        const { getPgPool } = await import("./db/client.server");
        const { getContractsDir } = await import("./lib/env.server");
        const key = (
          await getPgPool().query(
            "select details->>($2::text) as key from hiring_cases where application=$1",
            [file[1], file[2]],
          )
        ).rows[0]?.key;
        if (!key || !/^[a-f0-9]{64}$/.test(key)) return new Response(null, { status: 404 });
        const bytes = await readFile(path.join(getContractsDir(), key + ".pdf"));
        const { computeDocumentSha256 } = await import("./server/esign/adapter");
        if (computeDocumentSha256(bytes) !== key) return new Response(null, { status: 409 });
        return new Response(new Uint8Array(bytes), {
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": "attachment; filename=" + file[2] + ".pdf",
            "Cache-Control": "private, no-store",
          },
        });
      }
      const proposalPdfMatch = url.pathname.match(/^\/api\/proposals\/([^/]+)\/pdf$/);
      if (request.method === "GET" && proposalPdfMatch) {
        const session = await getAuthorizedSession(request);
        if (!session) {
          return new Response("Unauthorized", {
            status: 401,
            headers: {
              "Cache-Control": "private, no-store",
              "X-Content-Type-Options": "nosniff",
            },
          });
        }
        const { hasPermission } = await import("./lib/rbac");
        if (
          !hasPermission(session.role, "proposals:read") ||
          !hasPermission(session.role, "crm:view_values")
        ) {
          return new Response("Forbidden", {
            status: 403,
            headers: {
              "Cache-Control": "private, no-store",
              "X-Content-Type-Options": "nosniff",
            },
          });
        }
        const proposalId = safeDecodeURIComponent(proposalPdfMatch[1]!);
        if (
          !proposalId ||
          proposalId === "." ||
          proposalId === ".." ||
          !/^[A-Za-z0-9._-]{1,128}$/.test(proposalId)
        ) {
          return new Response("Bad Request", {
            status: 400,
            headers: {
              "Cache-Control": "private, no-store",
              "X-Content-Type-Options": "nosniff",
            },
          });
        }
        const { handleProposalPdfRequest } = await import("./server/proposals/http");
        return await handleProposalPdfRequest(request, proposalId);
      }
      const portalArtifact = url.pathname.match(
        /^\/api\/portal\/contracts\/([a-zA-Z0-9._-]{1,128})\/signed$/,
      );
      if (request.method === "GET" && portalArtifact) {
        const { verifyClientSession, findClientSignedArtifact } =
          await import("./db/repositories/client-portal.repository");
        const token = readCookieFromHeader(request.headers.get("cookie"), "unity_client_session");
        const session = await verifyClientSession(token);
        const headers = { "Cache-Control": "private, no-store" };
        if (!session) return new Response(null, { status: 401, headers });
        const id = portalArtifact[1]!;
        const key = await findClientSignedArtifact(session.clientId, id);
        if (!key) return new Response(null, { status: 404, headers });
        const { signedArtifactResponse } = await import("./server/contracts/http");
        return signedArtifactResponse(id, key, "attachment");
      }
      if (url.pathname === "/api/hr/documents" || url.pathname.startsWith("/api/hr/documents/")) {
        const { handleHrDocumentRequest } = await import("./server/hr/documents");
        return handleHrDocumentRequest(request);
      }
      const contractPreviewMatch = url.pathname.match(/^\/api\/contracts\/([^/]+)\/preview$/);
      if (request.method === "GET" && contractPreviewMatch) {
        const session = await getAuthorizedSession(request);
        if (!session) {
          return new Response("Unauthorized", {
            status: 401,
            headers: {
              "Cache-Control": "private, no-store",
              "X-Content-Type-Options": "nosniff",
            },
          });
        }
        const { hasPermission } = await import("./lib/rbac");
        if (!hasPermission(session.role, "contracts:read")) {
          return new Response("Forbidden", {
            status: 403,
            headers: {
              "Cache-Control": "private, no-store",
              "X-Content-Type-Options": "nosniff",
            },
          });
        }
        const contractId = safeDecodeURIComponent(contractPreviewMatch[1]!);
        if (
          !contractId ||
          contractId === "." ||
          contractId === ".." ||
          !/^[A-Za-z0-9._-]{1,128}$/.test(contractId)
        ) {
          return new Response("Bad Request", {
            status: 400,
            headers: {
              "Cache-Control": "private, no-store",
              "X-Content-Type-Options": "nosniff",
            },
          });
        }
        const { handleContractPreviewRequest } = await import("./server/contracts/http");
        return await handleContractPreviewRequest(request, contractId);
      }
      if (request.method === "GET" && url.pathname.startsWith("/api/resumes/")) {
        return await handlePrivateResume(request, url.pathname);
      }
      if (request.method === "GET" && url.pathname.startsWith("/api/email-attachments/")) {
        return await handlePrivateEmailAttachment(request, url.pathname);
      }
      if (request.method === "GET" && url.pathname.startsWith("/api/media/")) {
        return await handleUploadedMedia(request, url.pathname);
      }
      if (
        request.method === "GET" &&
        url.pathname === "/sitemap.xml" &&
        process.env["DATABASE_URL"]
      ) {
        const { generateSitemapXml } = await import("./db/repositories/seo.repository");
        const xml = await generateSitemapXml(url.origin);
        return new Response(xml, {
          headers: { "Content-Type": "application/xml; charset=utf-8" },
        });
      }
      if (
        request.method === "GET" &&
        !url.pathname.startsWith("/admin") &&
        !url.pathname.startsWith("/portal") &&
        !url.pathname.startsWith("/api/") &&
        process.env["DATABASE_URL"]
      ) {
        const { isDbTemporarilyUnreachable, markDbUnreachable } =
          await import("./db/client.server");
        if (!isDbTemporarilyUnreachable()) {
          const { findActiveRedirect } = await import("./db/repositories/seo.repository");
          const redir = await findActiveRedirect(url.pathname).catch((err) => {
            markDbUnreachable(err);
            return null;
          });
          if (redir) {
            return Response.redirect(new URL(redir.toPath, url.origin), redir.statusCode);
          }
        }
      }

      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
