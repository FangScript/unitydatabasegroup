import { ImapFlow } from "imapflow";
import { getEmailServerConfig, type MailboxConfig } from "./config";

export type FetchedImapMessage = {
  uid: number;
  source: Buffer;
  flags: Set<string>;
};

export type ImapFetchResult = {
  uidValidity: string;
  highestUid: number;
  messages: FetchedImapMessage[];
};

export type ImapClientLike = {
  connect(): Promise<void>;
  getMailboxLock(folder: string): Promise<{ release(): void }>;
  mailbox: { uidValidity?: bigint | number; exists?: number } | boolean;
  search(query: Record<string, unknown>, options?: { uid?: boolean }): Promise<number[]>;
  fetchAll?(
    range: number[],
    query: Record<string, unknown>,
    options?: { uid?: boolean },
  ): Promise<FetchedImapMessage[]>;
  fetch(
    range: number[] | string,
    query: Record<string, unknown>,
    options?: { uid?: boolean },
  ): AsyncIterable<{ uid: number; source?: Buffer; flags?: Set<string> }>;
  logout(): Promise<void>;
};

export type ImapClientFactory = (mailbox: MailboxConfig) => ImapClientLike;

const defaultImapFactory: ImapClientFactory = (mailbox) => {
  const cfg = getEmailServerConfig();
  return new ImapFlow({
    host: cfg.imapHost,
    port: cfg.imapPort,
    secure: cfg.imapSecure,
    auth: {
      user: mailbox.address,
      pass: mailbox.password,
    },
    logger: false,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
  }) as unknown as ImapClientLike;
};

async function withExponentialBackoff<T>(
  fn: () => Promise<T>,
  retries = 2,
  baseDelayMs = 400,
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message.toLowerCase() : "";
      if (msg.includes("auth") || msg.includes("credentials") || msg.includes("login")) {
        throw err;
      }
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, baseDelayMs * 2 ** attempt));
      }
    }
  }
  throw lastErr;
}

export async function testImapConnection(
  mailbox: MailboxConfig,
  factory: ImapClientFactory = defaultImapFactory,
): Promise<{ ok: boolean; error?: string }> {
  if (!mailbox.configured) {
    return { ok: false, error: `Missing IMAP credentials for ${mailbox.address}.` };
  }
  const client = factory(mailbox);
  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX");
    lock.release();
    await client.logout();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "IMAP connection failed.",
    };
  }
}

export async function fetchNewImapMessages(
  params: {
    mailbox: MailboxConfig;
    folder?: string;
    lastUidValidity?: string;
    lastProcessedUid?: number;
    historyLimit?: number;
  },
  factory: ImapClientFactory = defaultImapFactory,
): Promise<ImapFetchResult> {
  const folder = params.folder ?? "INBOX";
  const historyLimit = params.historyLimit ?? getEmailServerConfig().syncHistoryLimit;

  return await withExponentialBackoff(async () => {
    const client = factory(params.mailbox);
    await client.connect();
    const lock = await client.getMailboxLock(folder);
    try {
      const mbInfo = typeof client.mailbox === "object" ? client.mailbox : {};
      const uidValidity = String(mbInfo.uidValidity ?? "1");
      const isReset = Boolean(params.lastUidValidity && params.lastUidValidity !== uidValidity);
      const effectiveLastUid = isReset ? 0 : (params.lastProcessedUid ?? 0);

      const allUids = await client.search({ all: true }, { uid: true });
      const targetUids =
        effectiveLastUid > 0
          ? allUids.filter((u) => u > effectiveLastUid)
          : allUids.slice(-historyLimit);

      const messages: FetchedImapMessage[] = [];
      if (targetUids.length > 0) {
        for await (const msg of client.fetch(
          targetUids,
          { uid: true, source: true, flags: true },
          { uid: true },
        )) {
          if (msg.source) {
            messages.push({
              uid: msg.uid,
              source: msg.source,
              flags: msg.flags ?? new Set<string>(),
            });
          }
        }
      }

      const highestUid =
        targetUids.length > 0 ? Math.max(...targetUids, effectiveLastUid) : effectiveLastUid;

      return {
        uidValidity,
        highestUid,
        messages,
      };
    } finally {
      lock.release();
      await client.logout().catch(() => {});
    }
  });
}
