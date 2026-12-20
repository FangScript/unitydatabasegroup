import { and, desc, eq, inArray } from "drizzle-orm";
import type { UnityDb } from "@/db/client.server";
import { emailMessages, emailThreads } from "@/db/schema";

export function normalizeSubject(subject: string): string {
  return subject
    .replace(/^(\s*(re|fwd|fw)\s*:\s*)+/i, "")
    .trim()
    .toLowerCase();
}

export async function findMatchingThreadId(
  db: UnityDb,
  params: {
    accountId: string;
    inReplyTo?: string;
    references?: string[];
    subject: string;
  },
): Promise<string | null> {
  const refIds = [
    ...(params.inReplyTo ? [params.inReplyTo.trim()] : []),
    ...(params.references ?? []).map((r) => r.trim()),
  ].filter(Boolean);

  if (refIds.length > 0) {
    const [matched] = await db
      .select({ threadId: emailMessages.threadId })
      .from(emailMessages)
      .where(
        and(
          eq(emailMessages.accountId, params.accountId),
          inArray(emailMessages.internetMessageId, refIds),
        ),
      )
      .limit(1);
    if (matched?.threadId) return matched.threadId;
  }

  const norm = normalizeSubject(params.subject);
  if (norm) {
    const [bySub] = await db
      .select({ id: emailThreads.id })
      .from(emailThreads)
      .where(
        and(eq(emailThreads.accountId, params.accountId), eq(emailThreads.normalizedSubject, norm)),
      )
      .orderBy(desc(emailThreads.latestMessageAt))
      .limit(1);
    if (bySub?.id) return bySub.id;
  }

  return null;
}
