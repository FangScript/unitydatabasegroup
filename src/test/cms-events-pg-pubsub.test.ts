import pg from "pg";
import { afterAll, describe, expect, it } from "vitest";
import {
  CMS_PG_CHANNEL,
  ensureCmsPgListener,
  isPublicSafeEvent,
  stopCmsPgListener,
  subscribeCmsUpdates,
  type CmsEventPayload,
} from "@/lib/cms-events.server";

const HAS_TEST_DB = Boolean(process.env["TEST_DATABASE_URL"] || process.env["DATABASE_URL"]);

describe("AUD-004 â€” Multi-Instance CMS PostgreSQL LISTEN/NOTIFY Pub/Sub", () => {
  afterAll(async () => {
    await stopCmsPgListener();
  });

  it("keeps draft/private events excluded from public SSE stream", () => {
    expect(isPublicSafeEvent("content.published")).toBe(true);
    expect(isPublicSafeEvent("content.unpublished")).toBe(true);
    expect(isPublicSafeEvent("settings.updated")).toBe(true);
    expect(isPublicSafeEvent("content.updated")).toBe(false);
    expect(isPublicSafeEvent("lead.created")).toBe(false);
    expect(isPublicSafeEvent("user.updated")).toBe(false);
  });

  it.skipIf(!HAS_TEST_DB)(
    "receives CMS publication notifications emitted from an independent PostgreSQL connection",
    async () => {
      const dbUrl = process.env["TEST_DATABASE_URL"] || process.env["DATABASE_URL"]!;
      const prevDbUrl = process.env["DATABASE_URL"];
      process.env["DATABASE_URL"] = dbUrl;

      const received: CmsEventPayload[] = [];
      let resolveEvent!: (p: CmsEventPayload) => void;
      const gotEvent = new Promise<CmsEventPayload>((res) => {
        resolveEvent = res;
      });

      const unsubscribe = subscribeCmsUpdates((payload) => {
        received.push(payload);
        if (payload.type === "content.published") {
          resolveEvent(payload);
        }
      });

      const emitterClient = new pg.Client({ connectionString: dbUrl });
      try {
        const listening = await ensureCmsPgListener();
        expect(listening).toBe(true);

        // Simulate a completely separate Node replica publishing via PostgreSQL NOTIFY
        await emitterClient.connect();
        const ts = Date.now();
        await emitterClient.query("SELECT pg_notify($1, $2)", [
          CMS_PG_CHANNEL,
          JSON.stringify({ type: "content.published", ts, origin: "replica-instance-a" }),
        ]);

        const event = await Promise.race([
          gotEvent,
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("Timed out waiting for PG NOTIFY")), 5000),
          ),
        ]);
        expect(event.type).toBe("content.published");
        expect(event.ts).toBe(ts);
        expect(received.some((e) => e.type === "content.published")).toBe(true);
      } finally {
        unsubscribe();
        await emitterClient.end().catch(() => {});
        await stopCmsPgListener();
        if (prevDbUrl === undefined) {
          delete process.env["DATABASE_URL"];
        } else {
          process.env["DATABASE_URL"] = prevDbUrl;
        }
      }
    },
    15_000,
  );
});
