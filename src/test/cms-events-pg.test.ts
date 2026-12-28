import pg from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { closeDbPool } from "@/db/client.server";
import {
  CMS_PG_CHANNEL,
  closeCmsEventsListener,
  emitCmsUpdate,
  emitCmsUpdateAndWait,
  ensurePgCmsListener,
  getCmsInstanceId,
  isPublicSafeEvent,
  subscribeCmsUpdates,
  type CmsEventPayload,
} from "@/lib/cms-events.server";

const HAS_TEST_DB = Boolean(process.env["TEST_DATABASE_URL"] || process.env["DATABASE_URL"]);

function getTestDbUrl(): string {
  return (process.env["TEST_DATABASE_URL"] || process.env["DATABASE_URL"] || "").trim();
}

describe("AUD-004 — CMS SSE Events unit checks", () => {
  it("preserves isPublicSafeEvent filtering for anonymous vs admin SSE clients", () => {
    expect(isPublicSafeEvent("content.published")).toBe(true);
    expect(isPublicSafeEvent("content.unpublished")).toBe(true);
    expect(isPublicSafeEvent("content.deleted")).toBe(true);
    expect(isPublicSafeEvent("chatbot.knowledge.updated")).toBe(true);
    expect(isPublicSafeEvent("settings.updated")).toBe(true);

    expect(isPublicSafeEvent("lead.created")).toBe(false);
    expect(isPublicSafeEvent("lead.updated")).toBe(false);
    expect(isPublicSafeEvent("content.created")).toBe(false);
    expect(isPublicSafeEvent("content.updated")).toBe(false);
    expect(isPublicSafeEvent("media.uploaded")).toBe(false);
    expect(isPublicSafeEvent("user.updated")).toBe(false);
  });

  it("delivers synchronous emitCmsUpdate locally even when DATABASE_URL is unset", () => {
    const prevDbUrl = process.env["DATABASE_URL"];
    delete process.env["DATABASE_URL"];

    const received: CmsEventPayload[] = [];
    const unsubscribe = subscribeCmsUpdates((payload) => {
      received.push(payload);
    });

    try {
      emitCmsUpdate("content.updated");
      expect(received).toHaveLength(1);
      expect(received[0]?.type).toBe("content.updated");
      expect(typeof received[0]?.ts).toBe("number");
    } finally {
      unsubscribe();
      if (prevDbUrl !== undefined) {
        process.env["DATABASE_URL"] = prevDbUrl;
      }
    }
  });
});

describe.skipIf(!HAS_TEST_DB)("AUD-004 — PostgreSQL LISTEN/NOTIFY integration suite", () => {
  afterAll(async () => {
    await closeCmsEventsListener();
    await closeDbPool();
  });

  it("uses single-flight connectingPromise guard on concurrent ensurePgCmsListener calls", async () => {
    const prevDbUrl = process.env["DATABASE_URL"];
    process.env["DATABASE_URL"] = getTestDbUrl();

    try {
      await closeCmsEventsListener();
      const results = await Promise.all([
        ensurePgCmsListener(),
        ensurePgCmsListener(),
        ensurePgCmsListener(),
        ensurePgCmsListener(),
        ensurePgCmsListener(),
      ]);
      expect(results).toEqual([true, true, true, true, true]);
    } finally {
      await closeCmsEventsListener();
      if (prevDbUrl === undefined) {
        delete process.env["DATABASE_URL"];
      } else {
        process.env["DATABASE_URL"] = prevDbUrl;
      }
    }
  }, 15_000);

  it("delivers cross-client pg_notify payloads, suppresses own instanceId echo, and survives malformed JSON", async () => {
    const dbUrl = getTestDbUrl();
    const prevDbUrl = process.env["DATABASE_URL"];
    process.env["DATABASE_URL"] = dbUrl;

    const receivedLocally: CmsEventPayload[] = [];
    const unsubscribe = subscribeCmsUpdates((payload) => {
      receivedLocally.push(payload);
    });

    const remoteObserver = new pg.Client({ connectionString: dbUrl });
    const remotePublisher = new pg.Client({ connectionString: dbUrl });

    try {
      expect(await ensurePgCmsListener()).toBe(true);

      await remoteObserver.connect();
      await remoteObserver.query(`LISTEN ${CMS_PG_CHANNEL}`);
      await remotePublisher.connect();

      const observerNotifications: Array<{ channel: string; payload?: string }> = [];
      let resolveObserverPublished!: () => void;
      const gotObserverPublished = new Promise<void>((res) => {
        resolveObserverPublished = res;
      });

      remoteObserver.on("notification", (msg) => {
        observerNotifications.push({
          channel: msg.channel,
          ...(msg.payload !== undefined ? { payload: msg.payload } : {}),
        });
        if (msg.payload?.includes('"content.published"')) {
          resolveObserverPublished();
        }
      });

      // 1. Emit from this instance via emitCmsUpdateAndWait -> local subscriber receives once (echo suppressed),
      //    and independent remoteObserver receives the JSON wire payload with { instanceId, type, ts }.
      await emitCmsUpdateAndWait("content.published");
      await Promise.race([
        gotObserverPublished,
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error("Timed out waiting for remoteObserver PG NOTIFY")),
            5000,
          ),
        ),
      ]);

      // Give PG a brief moment to verify no duplicate echo arrives locally
      await new Promise((r) => setTimeout(r, 150));
      expect(receivedLocally.filter((e) => e.type === "content.published")).toHaveLength(1);

      const observed = observerNotifications.find((n) => n.payload?.includes("content.published"));
      expect(observed?.channel).toBe(CMS_PG_CHANNEL);
      const parsedObserved = JSON.parse(observed?.payload ?? "{}") as {
        instanceId?: string;
        type?: string;
        ts?: number;
      };
      expect(parsedObserved.instanceId).toBe(getCmsInstanceId());
      expect(parsedObserved.type).toBe("content.published");
      expect(typeof parsedObserved.ts).toBe("number");

      // 2. Malformed JSON, non-object JSON, unknown event type, and same-instanceId NOTIFY must all be ignored safely
      receivedLocally.length = 0;
      await remotePublisher.query("SELECT pg_notify($1, $2)", [CMS_PG_CHANNEL, "{malformed-json"]);
      await remotePublisher.query("SELECT pg_notify($1, $2)", [CMS_PG_CHANNEL, "null"]);
      await remotePublisher.query("SELECT pg_notify($1, $2)", [
        CMS_PG_CHANNEL,
        JSON.stringify({ instanceId: "instance-b", type: "unknown.event.type", ts: Date.now() }),
      ]);
      await remotePublisher.query("SELECT pg_notify($1, $2)", [
        CMS_PG_CHANNEL,
        JSON.stringify({
          instanceId: getCmsInstanceId(),
          type: "settings.updated",
          ts: Date.now(),
        }),
      ]);

      // 3. Valid remote notification from another instanceId MUST still arrive cleanly after malformed payloads
      let resolveRemoteValid!: (p: CmsEventPayload) => void;
      const gotRemoteValid = new Promise<CmsEventPayload>((res) => {
        resolveRemoteValid = res;
      });
      const unsubValid = subscribeCmsUpdates((p) => {
        if (p.type === "content.unpublished") {
          resolveRemoteValid(p);
        }
      });

      try {
        const remoteTs = Date.now();
        await remotePublisher.query("SELECT pg_notify($1, $2)", [
          CMS_PG_CHANNEL,
          JSON.stringify({
            instanceId: "remote-instance-b",
            type: "content.unpublished",
            ts: remoteTs,
          }),
        ]);

        const delivered = await Promise.race([
          gotRemoteValid,
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("Timed out waiting for remote valid NOTIFY")), 5000),
          ),
        ]);
        expect(delivered).toEqual({ type: "content.unpublished", ts: remoteTs });
        expect(receivedLocally.some((e) => e.type === "settings.updated")).toBe(false);
        expect(receivedLocally.every((e) => e.type === "content.unpublished")).toBe(true);
      } finally {
        unsubValid();
      }
    } finally {
      unsubscribe();
      await remoteObserver.end().catch(() => {});
      await remotePublisher.end().catch(() => {});
      await closeCmsEventsListener();
      await closeDbPool();
      if (prevDbUrl === undefined) {
        delete process.env["DATABASE_URL"];
      } else {
        process.env["DATABASE_URL"] = prevDbUrl;
      }
    }
  }, 15_000);
});
