import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import pg from "pg";
import { getPgPool, isDbTemporarilyUnreachable } from "../db/client.server";

export type CmsEventType =
  | "lead.created"
  | "lead.updated"
  | "content.created"
  | "content.updated"
  | "content.published"
  | "content.unpublished"
  | "content.deleted"
  | "media.uploaded"
  | "user.updated"
  | "chatbot.knowledge.updated"
  | "settings.updated";

export type CmsEventPayload = {
  type: CmsEventType;
  ts: number;
};

type WirePayload = {
  instanceId?: unknown;
  origin?: unknown;
  type?: unknown;
  ts?: unknown;
};

// Vitest runs independent applications concurrently against one database.
const worker = process.env["VITEST"] === "true" ? process.env["VITEST_WORKER_ID"] : undefined;
export const CMS_PG_CHANNEL =
  worker && /^\d+$/.test(worker) ? `unity_cms_events_test_${worker}` : "unity_cms_events";
const INSTANCE_ID = randomUUID();

const PUBLIC_SAFE_EVENTS = new Set<CmsEventType>([
  "content.published",
  "content.unpublished",
  "content.deleted",
  "chatbot.knowledge.updated",
  "settings.updated",
]);

const KNOWN_EVENTS = new Set<CmsEventType>([
  "lead.created",
  "lead.updated",
  "content.created",
  "content.updated",
  "content.published",
  "content.unpublished",
  "content.deleted",
  "media.uploaded",
  "user.updated",
  "chatbot.knowledge.updated",
  "settings.updated",
]);

const emitter = new EventEmitter();
emitter.setMaxListeners(100);

let listenClient: pg.Client | null = null;
let connectingPromise: Promise<void> | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectAttempt = 0;
let shuttingDown = false;
let listenerGeneration = 0;

function isValidEventType(raw: unknown): raw is CmsEventType {
  return typeof raw === "string" && KNOWN_EVENTS.has(raw as CmsEventType);
}

function computeReconnectDelayMs(attempt: number): number {
  const base = Math.min(30_000, 1_000 * 2 ** Math.min(attempt, 5));
  const jitter = Math.floor(Math.random() * Math.min(1_000, base * 0.25));
  return Math.min(30_000, base + jitter);
}

export function getCmsInstanceId(): string {
  return INSTANCE_ID;
}

/**
 * Starts a dedicated PostgreSQL LISTEN connection for cross-instance CMS SSE invalidation.
 * Uses a single-flight `connectingPromise` guard so concurrent subscribers share one connection attempt.
 * No-ops gracefully when DATABASE_URL is absent (dev-local fallback).
 */
export async function ensurePgCmsListener(): Promise<boolean> {
  const databaseUrl = process.env["DATABASE_URL"]?.trim();
  if (!databaseUrl) return false;
  shuttingDown = false;
  if (listenClient) return true;
  if (connectingPromise) {
    await connectingPromise;
    return Boolean(listenClient);
  }

  const currentGeneration = listenerGeneration;
  connectingPromise = (async () => {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }

    const client = new pg.Client({
      connectionString: databaseUrl,
      connectionTimeoutMillis: 2_500,
    });

    client.on("notification", (msg) => {
      if (msg.channel !== CMS_PG_CHANNEL || !msg.payload) return;
      let parsed: WirePayload;
      try {
        const raw: unknown = JSON.parse(msg.payload);
        if (!raw || typeof raw !== "object") return;
        parsed = raw as WirePayload;
      } catch {
        // Ignore malformed JSON payloads
        return;
      }
      if (!isValidEventType(parsed.type)) return;
      const senderId =
        typeof parsed.instanceId === "string"
          ? parsed.instanceId
          : typeof parsed.origin === "string"
            ? parsed.origin
            : null;
      if (senderId === INSTANCE_ID) return; // Already delivered locally
      emitter.emit("update", {
        type: parsed.type,
        ts: typeof parsed.ts === "number" && Number.isFinite(parsed.ts) ? parsed.ts : Date.now(),
      } satisfies CmsEventPayload);
    });

    let disconnectHandled = false;
    const handleDisconnect = () => {
      if (disconnectHandled) return;
      disconnectHandled = true;
      if (listenClient === client) {
        listenClient = null;
      }
      if (shuttingDown || currentGeneration !== listenerGeneration) return;
      if (reconnectTimer || emitter.listenerCount("update") === 0) return;
      const delayMs = computeReconnectDelayMs(reconnectAttempt);
      reconnectAttempt += 1;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        if (
          !shuttingDown &&
          currentGeneration === listenerGeneration &&
          emitter.listenerCount("update") > 0
        ) {
          void ensurePgCmsListener();
        }
      }, delayMs);
      reconnectTimer.unref();
    };

    client.on("error", handleDisconnect);
    client.on("end", handleDisconnect);

    try {
      await client.connect();
      if (shuttingDown || currentGeneration !== listenerGeneration) {
        await client.end().catch(() => {});
        return;
      }
      await client.query(`LISTEN ${CMS_PG_CHANNEL}`);
      if (shuttingDown || currentGeneration !== listenerGeneration) {
        await client.query(`UNLISTEN ${CMS_PG_CHANNEL}`).catch(() => {});
        await client.end().catch(() => {});
        return;
      }
      listenClient = client;
      reconnectAttempt = 0;
    } catch {
      await client.end().catch(() => {});
      handleDisconnect();
    } finally {
      connectingPromise = null;
    }
  })();

  await connectingPromise;
  return Boolean(listenClient);
}

/** Backward-compatible alias for `ensurePgCmsListener`. */
export const ensureCmsPgListener = ensurePgCmsListener;

/** Stop the dedicated PostgreSQL LISTEN client and cancel any pending reconnect timer. */
export async function closeCmsEventsListener(): Promise<void> {
  shuttingDown = true;
  listenerGeneration += 1;
  reconnectAttempt = 0;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (connectingPromise) {
    await connectingPromise.catch(() => {});
    connectingPromise = null;
  }
  const c = listenClient;
  listenClient = null;
  if (c) {
    await c.query(`UNLISTEN ${CMS_PG_CHANNEL}`).catch(() => {});
    await c.end().catch(() => {});
  }
}

/** Backward-compatible alias for `closeCmsEventsListener`. */
export const stopCmsPgListener = closeCmsEventsListener;

async function publishPgNotification(payload: CmsEventPayload): Promise<void> {
  const databaseUrl = process.env["DATABASE_URL"]?.trim();
  if (!databaseUrl || isDbTemporarilyUnreachable()) return;
  try {
    const serialized = JSON.stringify({
      instanceId: INSTANCE_ID,
      type: payload.type,
      ts: payload.ts,
    });
    await getPgPool().query("SELECT pg_notify($1, $2)", [CMS_PG_CHANNEL, serialized]);
  } catch (err) {
    console.warn(
      "[cms-events] Failed to publish pg_notify:",
      err instanceof Error ? err.message : String(err),
    );
  }
}

export function emitCmsUpdate(type: CmsEventType): void {
  const payload: CmsEventPayload = { type, ts: Date.now() };
  emitter.emit("update", payload);
  void publishPgNotification(payload);
}

export async function emitCmsUpdateAndWait(type: CmsEventType): Promise<void> {
  const payload: CmsEventPayload = { type, ts: Date.now() };
  emitter.emit("update", payload);
  await publishPgNotification(payload);
}

export function isPublicSafeEvent(type: CmsEventType): boolean {
  return PUBLIC_SAFE_EVENTS.has(type);
}

export function subscribeCmsUpdates(listener: (payload: CmsEventPayload) => void): () => void {
  emitter.on("update", listener);
  if (process.env["DATABASE_URL"]?.trim()) {
    void ensurePgCmsListener();
  }
  return () => {
    emitter.off("update", listener);
  };
}
