import type { UnityDb } from "@/db/client.server";
import { getProposalDetail } from "@/db/repositories/proposals.repository";
import { hasPermission } from "@/lib/rbac";
import { generateAndStoreProposalPdf, readStoredProposalPdfIfValid } from "./pdf";

const SECURITY_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
} as const;

function readCookieFromHeader(cookieHeader: string | null, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

function sanitizeDispositionFilename(name: string): string {
  return name.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120) || "proposal.pdf";
}

async function resolveRequestSession(
  request: Request,
  db?: UnityDb,
): Promise<{ userId: string; email: string; role: string } | null> {
  const token = readCookieFromHeader(request.headers.get("cookie"), "unity_admin_session");
  if (!token) return null;
  if (process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim()) {
    const { verifyDevSession } = await import("@/lib/dev-local-store.server");
    const email = verifyDevSession(token);
    return email ? { userId: "dev-admin", email, role: "Super Admin" } : null;
  }
  const { verifySession } = await import("@/db/repositories/auth.repository");
  return await verifySession(token, db);
}

export async function handleProposalPdfRequest(
  request: Request,
  proposalId: string,
  db?: UnityDb,
): Promise<Response> {
  if (
    !proposalId ||
    proposalId === "." ||
    proposalId === ".." ||
    !/^[A-Za-z0-9._-]{1,128}$/.test(proposalId)
  ) {
    return new Response("Bad Request", { status: 400, headers: SECURITY_HEADERS });
  }

  const session = await resolveRequestSession(request, db);
  if (!session) {
    return new Response("Unauthorized", { status: 401, headers: SECURITY_HEADERS });
  }

  if (
    !hasPermission(session.role, "proposals:read") ||
    !hasPermission(session.role, "crm:view_values")
  ) {
    return new Response("Forbidden", { status: 403, headers: SECURITY_HEADERS });
  }

  const detail = await getProposalDetail(proposalId, db);
  if (!detail) {
    return new Response("Not found", { status: 404, headers: SECURITY_HEADERS });
  }

  const safeRef = detail.proposal.referenceCode.replace(/[^A-Za-z0-9._-]/g, "_");
  const filename = sanitizeDispositionFilename(`${safeRef}-v${detail.proposal.currentVersion}.pdf`);

  let bytes = await readStoredProposalPdfIfValid(
    detail.proposal.pdfStorageKey,
    detail.proposal.pdfSha256,
  );
  let sha256 = detail.proposal.pdfSha256;

  if (!bytes) {
    const generated = await generateAndStoreProposalPdf(proposalId, db);
    if (!generated) {
      return new Response("Not found", { status: 404, headers: SECURITY_HEADERS });
    }
    bytes = generated.bytes;
    sha256 = generated.sha256;
  }

  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      ...SECURITY_HEADERS,
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${filename}"`,
      "X-Proposal-Sha256": sha256,
    },
  });
}
