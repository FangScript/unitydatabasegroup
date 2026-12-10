import "./lib/error-capture";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { isPublicSafeEvent, subscribeCmsUpdates } from "./lib/cms-events.server";
import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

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

async function isAuthorizedSseClient(request: Request): Promise<boolean> {
  const token = readCookieFromHeader(request.headers.get("cookie"), "unity_admin_session");
  if (!token) return false;
  if (process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim()) {
    const { verifyDevSession } = await import("./lib/dev-local-store.server");
    return Boolean(verifyDevSession(token));
  }
  const { verifySession } = await import("./db/repositories/auth.repository");
  return Boolean(await verifySession(token));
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

async function handleUploadedMedia(pathname: string): Promise<Response> {
  const rawName = pathname.slice("/api/media/".length);
  const safeName = path.basename(decodeURIComponent(rawName));
  if (!safeName || safeName !== decodeURIComponent(rawName)) {
    return new Response("Not found", { status: 404 });
  }
  const filePath = path.resolve(process.cwd(), ".data", "uploads", safeName);
  try {
    const data = await readFile(filePath);
    const ext = path.extname(safeName).toLowerCase();
    return new Response(data, {
      headers: {
        "Content-Type": MIME_BY_EXT[ext] ?? "application/octet-stream",
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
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
      const url = new URL(request.url);
      if (request.method === "GET" && url.pathname === "/api/cms/events") {
        return await handleCmsEventsStream(request);
      }
      if (request.method === "GET" && url.pathname.startsWith("/api/media/")) {
        return await handleUploadedMedia(url.pathname);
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
        !url.pathname.startsWith("/api/") &&
        process.env["DATABASE_URL"]
      ) {
        const { findActiveRedirect } = await import("./db/repositories/seo.repository");
        const redir = await findActiveRedirect(url.pathname).catch(() => null);
        if (redir) {
          return Response.redirect(new URL(redir.toPath, url.origin), redir.statusCode);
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
