import { createServerFn } from "@tanstack/react-start";
import { getCookie, getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { hasPermission, type Permission } from "./rbac";
import type {
  BiBriefingDto,
  BiSnapshotLike,
  HiringScreeningDto,
  ProposalDraftAssistDto,
  SupportTriageDto,
} from "./internal-ai.server";

const SESSION_COOKIE = "unity_admin_session";

const BI_READ_PERMISSIONS: readonly Permission[] = [
  "leads:read",
  "projects:read",
  "finance:read",
  "support:read",
  "hr:read",
];

function readCookieFromHeader(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

function getSessionCookieToken(): string | undefined {
  const direct = typeof getCookie === "function" ? getCookie(SESSION_COOKIE) : undefined;
  if (direct) return direct;
  if (typeof getRequestHeader === "function") {
    return readCookieFromHeader(getRequestHeader("cookie"), SESSION_COOKIE);
  }
  return undefined;
}

async function requireAdminSession() {
  const token = getSessionCookieToken();
  if (!token) throw new Error("Unauthorized");
  if (!process.env["DATABASE_URL"]?.trim()) {
    throw new Error("PostgreSQL DATABASE_URL is required");
  }
  const { verifySession } = await import("../db/repositories/auth.repository");
  const session = await verifySession(token);
  if (!session) throw new Error("Unauthorized");
  return session;
}

async function requireInternalAiSession(permission: Permission) {
  const session = await requireAdminSession();
  if (!hasPermission(session.role, permission)) {
    throw new Error(`Forbidden: requires ${permission}`);
  }
  return session;
}

const ScreenHiringCaseInputSchema = z.object({
  applicationId: z.string().trim().min(1, "applicationId is required").max(128),
});

export const screenHiringCaseFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof ScreenHiringCaseInputSchema>) =>
    ScreenHiringCaseInputSchema.parse(data),
  )
  .handler(async ({ data }): Promise<{ ok: true; screening: HiringScreeningDto }> => {
    const session = await requireInternalAiSession("recruitment:manage");
    const { screenHiringCaseInternal } = await import("./internal-ai.server");
    const screening = await screenHiringCaseInternal({
      applicationId: data.applicationId,
      actorUserId: session.userId,
    });
    return { ok: true, screening };
  });

const TriageSupportTicketInputSchema = z.object({
  ticketId: z.string().trim().min(1, "ticketId is required").max(128),
});

export const triageSupportTicketFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof TriageSupportTicketInputSchema>) =>
    TriageSupportTicketInputSchema.parse(data),
  )
  .handler(async ({ data }): Promise<{ ok: true; triage: SupportTriageDto }> => {
    const session = await requireInternalAiSession("support:write");
    const { triageSupportTicketInternal } = await import("./internal-ai.server");
    const triage = await triageSupportTicketInternal({
      ticketId: data.ticketId,
      actorUserId: session.userId,
    });
    return { ok: true, triage };
  });

const AssistProposalDraftInputSchema = z.object({
  leadId: z.string().trim().max(128).optional(),
  opportunityId: z.string().trim().max(128).optional(),
  title: z.string().trim().max(240).optional(),
  serviceDivision: z.string().trim().max(120).optional(),
});

export const assistProposalDraftFn = createServerFn({ method: "POST" })
  .validator((data: z.input<typeof AssistProposalDraftInputSchema>) =>
    AssistProposalDraftInputSchema.parse(data ?? {}),
  )
  .handler(async ({ data }): Promise<{ ok: true; draft: ProposalDraftAssistDto }> => {
    const session = await requireInternalAiSession("proposals:write");
    const canViewValues = hasPermission(session.role, "crm:view_values");
    const { assistProposalDraftInternal } = await import("./internal-ai.server");
    const draft = await assistProposalDraftInternal({
      ...(data.leadId ? { leadId: data.leadId } : {}),
      ...(data.opportunityId ? { opportunityId: data.opportunityId } : {}),
      ...(data.title ? { title: data.title } : {}),
      ...(data.serviceDivision ? { serviceDivision: data.serviceDivision } : {}),
      canViewValues,
      actorUserId: session.userId,
    });
    return { ok: true, draft };
  });

const GenerateBiBriefingInputSchema = z.object({
  days: z.number().int().min(7).max(365).optional(),
  currency: z.string().trim().min(3).max(8).optional(),
});

export const generateBiBriefingFn = createServerFn({ method: "POST" })
  .validator((data?: z.input<typeof GenerateBiBriefingInputSchema>) =>
    GenerateBiBriefingInputSchema.parse(data ?? {}),
  )
  .handler(async ({ data }): Promise<{ ok: true; briefing: BiBriefingDto }> => {
    const session = await requireAdminSession();
    const canReadAnyBi = BI_READ_PERMISSIONS.some((perm) => hasPermission(session.role, perm));
    if (!canReadAnyBi) {
      throw new Error("Forbidden: requires BI module read permission");
    }

    const { getBusinessIntelligenceFn } = await import("./enterprise-workspace");
    const biSnapshot = (await getBusinessIntelligenceFn({
      data: {
        ...(data.days !== undefined ? { days: data.days } : {}),
        ...(data.currency !== undefined ? { currency: data.currency } : {}),
      },
    })) as BiSnapshotLike;

    const { generateBiBriefingInternal } = await import("./internal-ai.server");
    const briefing = await generateBiBriefingInternal({
      biSnapshot,
      actorUserId: session.userId,
    });
    return { ok: true, briefing };
  });
