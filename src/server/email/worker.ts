import { closeDbPool } from "@/db/client.server";
import { logStructured } from "@/lib/env.server";
import { getEmailServerConfig } from "./config";
import { syncAllMailboxes } from "./sync-service";

let stopping = false;
let timer: ReturnType<typeof setTimeout> | null = null;

async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  if (timer) clearTimeout(timer);
  logStructured("info", "email_worker.shutdown", { signal });
  await closeDbPool().catch(() => {});
  process.exit(0);
}

process.once("SIGTERM", () => void shutdown("SIGTERM"));
process.once("SIGINT", () => void shutdown("SIGINT"));

async function runLoop() {
  const cfg = getEmailServerConfig();
  if (!cfg.syncEnabled) {
    logStructured("info", "email_worker.disabled", {
      message: "EMAIL_SYNC_ENABLED is not true; worker idling safely.",
    });
  } else {
    try {
      const res = await syncAllMailboxes({ useAdvisoryLock: true });
      logStructured("info", "email_worker.cycle", {
        locked: res.locked,
        results: res.results.map((r) => ({
          mailbox: r.mailbox,
          fetched: r.fetched,
          inserted: r.inserted,
          error: r.error ?? null,
        })),
      });
    } catch (err) {
      logStructured("error", "email_worker.cycle_error", {
        error: err instanceof Error ? err.message : "Unknown worker error",
      });
    }
  }

  if (!stopping) {
    timer = setTimeout(() => void runLoop(), cfg.syncIntervalSeconds * 1000);
  }
}

logStructured("info", "email_worker.started", {});
void runLoop();
