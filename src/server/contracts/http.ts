import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { getContractsDir } from "@/lib/env.server";
import { hasPermission } from "@/lib/rbac";
import { verifyDocumentSha256 } from "@/server/esign/adapter";

const PRIVATE_SECURITY_HEADERS: Record<string, string> = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

function readCookieFromHeader(cookieHeader: string | null, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

function sanitizeDispositionFilename(raw: string): string {
  const cleaned = raw
    .replace(/[\r\n"\\]/g, "_")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 120);
  return cleaned || "contract-preview.pdf";
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isWinAnsiSafeCode(code: number): boolean {
  return (
    code === 0x09 ||
    code === 0x0a ||
    code === 0x0d ||
    (code >= 0x20 && code <= 0x7e) ||
    (code >= 0xa1 && code <= 0xff)
  );
}

function toWinAnsiSafe(text: string): string {
  const normalized = text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2014/g, "--")
    .replace(/\u2013/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u2192/g, "->")
    .replace(/\u00a0/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");

  let out = "";
  for (let i = 0; i < normalized.length; i++) {
    const code = normalized.charCodeAt(i);
    out += isWinAnsiSafeCode(code) ? normalized[i] : "?";
  }
  return out;
}

function wrapTextLines(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const out: string[] = [];
  const paragraphs = toWinAnsiSafe(text).split(/\r?\n/);

  for (const para of paragraphs) {
    if (para.trim() === "") {
      out.push("");
      continue;
    }
    const words = para.split(/\s+/);
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else {
        if (current) {
          out.push(current);
          current = "";
        }
        // Break oversized tokens cleanly so pdf-lib never overflows page bounds.
        if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
          let chunk = "";
          for (const ch of word) {
            const nextChunk = chunk + ch;
            if (font.widthOfTextAtSize(nextChunk, fontSize) > maxWidth && chunk) {
              out.push(chunk);
              chunk = ch;
            } else {
              chunk = nextChunk;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }
    if (current) out.push(current);
  }
  return out;
}

async function authorizePreviewRequest(
  request: Request,
): Promise<{ ok: true; role: string } | { ok: false; response: Response }> {
  const token = readCookieFromHeader(request.headers.get("cookie"), "unity_admin_session");
  if (!token) {
    return {
      ok: false,
      response: new Response("Unauthorized", {
        status: 401,
        headers: PRIVATE_SECURITY_HEADERS,
      }),
    };
  }

  const isDevLocal =
    process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim();

  let role: string | null = null;
  if (isDevLocal) {
    const { verifyDevSession } = await import("@/lib/dev-local-store.server");
    const email = verifyDevSession(token);
    if (email) role = "Super Admin";
  } else {
    const { verifySession } = await import("@/db/repositories/auth.repository");
    const session = await verifySession(token);
    if (session) role = session.role;
  }

  if (!role) {
    return {
      ok: false,
      response: new Response("Unauthorized", {
        status: 401,
        headers: PRIVATE_SECURITY_HEADERS,
      }),
    };
  }

  if (!hasPermission(role, "contracts:read")) {
    return {
      ok: false,
      response: new Response("Forbidden", {
        status: 403,
        headers: PRIVATE_SECURITY_HEADERS,
      }),
    };
  }

  return { ok: true, role };
}

export async function generateContractPreviewPdf(input: {
  contract: {
    id: string;
    title: string;
    category: string;
    status: string;
    currentVersion: number;
    contractAmountUsd: number | null;
    currency: string;
    paymentTerms: string;
    startDate: string;
    provider: string;
    providerEnvelopeId: string;
  };
  version: {
    versionNumber: number;
    renderedText: string;
    sha256Hash: string;
    status: string;
    isLocked: boolean;
  };
  parties: Array<{
    role: string;
    fullName: string;
    email: string;
    organization: string;
    signingOrder: number;
    verificationMethod: string;
    status: string;
  }>;
}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(toWinAnsiSafe(`${input.contract.title} (v${input.version.versionNumber})`));
  pdf.setAuthor("Unity Database Group, LLC");
  pdf.setSubject(toWinAnsiSafe(`${input.contract.category} - ${input.version.status}`));

  const fontRegular = await pdf.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 612;
  const pageHeight = 792;
  const marginX = 50;
  const maxWidth = pageWidth - marginX * 2;
  const bottomLimit = 62;

  let page = pdf.addPage([pageWidth, pageHeight]);
  let y = pageHeight - 54;

  const ensureSpace = (needed: number) => {
    if (y - needed < bottomLimit) {
      page = pdf.addPage([pageWidth, pageHeight]);
      y = pageHeight - 54;
    }
  };

  // Brand Header
  page.drawRectangle({
    x: marginX,
    y: y - 42,
    width: maxWidth,
    height: 46,
    color: rgb(0.11, 0.08, 0.24),
  });
  page.drawText("UNITY DATABASE GROUP, LLC", {
    x: marginX + 14,
    y: y - 18,
    size: 10,
    font: fontBold,
    color: rgb(0.86, 0.82, 0.98),
  });
  page.drawText(
    toWinAnsiSafe(
      `CONTRACT PREVIEW · v${input.version.versionNumber} · ${input.version.status.toUpperCase()}`,
    ),
    {
      x: marginX + 14,
      y: y - 34,
      size: 9,
      font: fontRegular,
      color: rgb(0.95, 0.95, 1),
    },
  );
  y -= 58;

  // Non-execution notice banner unless Signed
  const isSigned = input.version.status === "Signed" && input.contract.status === "Signed";
  page.drawRectangle({
    x: marginX,
    y: y - 22,
    width: maxWidth,
    height: 24,
    color: isSigned ? rgb(0.86, 0.98, 0.9) : rgb(1, 0.95, 0.78),
    borderColor: isSigned ? rgb(0.53, 0.9, 0.65) : rgb(0.95, 0.76, 0.28),
    borderWidth: 1,
  });
  page.drawText(
    isSigned
      ? `EXECUTED AGREEMENT RECORD (v${input.version.versionNumber}) -- VERIFIED EVIDENCE ON FILE`
      : `DRAFT / PRE-EXECUTION PREVIEW (v${input.version.versionNumber}) -- NOT AN EXECUTED CONTRACT`,
    {
      x: marginX + 10,
      y: y - 14,
      size: 8.5,
      font: fontBold,
      color: isSigned ? rgb(0.09, 0.4, 0.2) : rgb(0.57, 0.25, 0.05),
    },
  );
  y -= 38;

  // Contract Title & Metadata
  for (const titleLine of wrapTextLines(input.contract.title, fontBold, 14, maxWidth)) {
    ensureSpace(18);
    page.drawText(titleLine, {
      x: marginX,
      y,
      size: 14,
      font: fontBold,
      color: rgb(0.1, 0.1, 0.14),
    });
    y -= 18;
  }

  const metaLines = [
    `Contract ID: ${input.contract.id}   |   Category: ${input.contract.category}`,
    `Version: v${input.version.versionNumber} (${input.version.isLocked ? "LOCKED" : "Editable Draft"})   |   Contract Status: ${input.contract.status}`,
    `Amount: ${
      input.contract.contractAmountUsd !== null
        ? `$${input.contract.contractAmountUsd.toLocaleString("en-US")} ${input.contract.currency}`
        : "Not specified"
    }   |   Start Date: ${input.contract.startDate || "TBD"}`,
    `Payment Terms: ${input.contract.paymentTerms || "Not specified"}`,
    `Document SHA-256: ${input.version.sha256Hash}`,
  ];
  for (const meta of metaLines) {
    for (const wrapped of wrapTextLines(meta, fontRegular, 8.5, maxWidth)) {
      ensureSpace(13);
      page.drawText(wrapped, {
        x: marginX,
        y,
        size: 8.5,
        font: fontRegular,
        color: rgb(0.32, 0.34, 0.4),
      });
      y -= 12;
    }
  }
  y -= 8;

  // Parties Section
  ensureSpace(28);
  page.drawText("SIGNING PARTIES", {
    x: marginX,
    y,
    size: 9.5,
    font: fontBold,
    color: rgb(0.28, 0.16, 0.56),
  });
  y -= 14;
  if (input.parties.length === 0) {
    page.drawText("No parties assigned.", {
      x: marginX,
      y,
      size: 9,
      font: fontRegular,
      color: rgb(0.35, 0.35, 0.4),
    });
    y -= 14;
  } else {
    for (const party of input.parties) {
      const partyText = `${party.signingOrder}. [${party.role}] ${party.fullName}${
        party.organization ? ` (${party.organization})` : ""
      } -- ${party.email} · ${party.verificationMethod} · ${party.status}`;
      for (const wrapped of wrapTextLines(partyText, fontRegular, 8.8, maxWidth)) {
        ensureSpace(13);
        page.drawText(wrapped, {
          x: marginX,
          y,
          size: 8.8,
          font: fontRegular,
          color: rgb(0.15, 0.17, 0.22),
        });
        y -= 12.5;
      }
    }
  }
  y -= 10;

  // Divider
  ensureSpace(18);
  page.drawLine({
    start: { x: marginX, y },
    end: { x: pageWidth - marginX, y },
    thickness: 0.75,
    color: rgb(0.82, 0.83, 0.87),
  });
  y -= 16;

  // Agreement Body
  page.drawText("AGREEMENT TEXT", {
    x: marginX,
    y,
    size: 9.5,
    font: fontBold,
    color: rgb(0.28, 0.16, 0.56),
  });
  y -= 16;

  const bodyLines = wrapTextLines(input.version.renderedText, fontRegular, 10, maxWidth);
  for (const line of bodyLines) {
    ensureSpace(15);
    if (line !== "") {
      page.drawText(line, {
        x: marginX,
        y,
        size: 10,
        font: fontRegular,
        color: rgb(0.12, 0.13, 0.17),
      });
    }
    y -= 14;
  }

  // Page Footers
  const pages = pdf.getPages();
  pages.forEach((p, idx) => {
    p.drawText(
      toWinAnsiSafe(
        `Unity Database Group, LLC · ${input.contract.id} v${input.version.versionNumber} · SHA256:${input.version.sha256Hash.slice(0, 12)} · Page ${idx + 1} of ${pages.length}`,
      ),
      {
        x: marginX,
        y: 30,
        size: 7.5,
        font: fontRegular,
        color: rgb(0.45, 0.47, 0.52),
      },
    );
  });

  return pdf.save();
}

function buildContractPreviewHtml(input: {
  contract: {
    id: string;
    title: string;
    category: string;
    status: string;
    contractAmountUsd: number | null;
    currency: string;
    paymentTerms: string;
    startDate: string;
  };
  version: {
    versionNumber: number;
    renderedText: string;
    sha256Hash: string;
    status: string;
    isLocked: boolean;
  };
  parties: Array<{
    role: string;
    fullName: string;
    email: string;
    organization: string;
    signingOrder: number;
    verificationMethod: string;
    status: string;
  }>;
}): string {
  const isSigned = input.version.status === "Signed" && input.contract.status === "Signed";
  const partyRows = input.parties
    .map(
      (p) =>
        `<tr><td>${p.signingOrder}</td><td>${escapeHtml(p.role)}</td><td>${escapeHtml(p.fullName)}</td><td>${escapeHtml(p.organization || "-")}</td><td>${escapeHtml(p.email)}</td><td>${escapeHtml(p.status)}</td></tr>`,
    )
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${escapeHtml(input.contract.title)} — v${input.version.versionNumber} Preview</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #18181b; max-width: 820px; margin: 2rem auto; padding: 0 1.25rem; line-height: 1.55; }
    .banner { padding: 0.75rem 1rem; border-radius: 8px; font-weight: 600; font-size: 0.88rem; margin-bottom: 1.25rem; border: 1px solid; }
    .draft { background: #fef3c7; border-color: #f59e0b; color: #92400e; }
    .signed { background: #dcfce7; border-color: #22c55e; color: #166534; }
    .meta { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 0.9rem 1rem; font-size: 0.85rem; margin-bottom: 1.25rem; }
    table { width: 100%; border-collapse: collapse; font-size: 0.85rem; margin-bottom: 1.25rem; }
    th, td { text-align: left; padding: 0.45rem 0.6rem; border-bottom: 1px solid #e2e8f0; }
    pre { white-space: pre-wrap; background: #faf8f5; border: 1px solid #e2e8f0; padding: 1.1rem; border-radius: 8px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.86rem; }
  </style>
</head>
<body>
  <div class="banner ${isSigned ? "signed" : "draft"}">
    ${isSigned ? "EXECUTED AGREEMENT RECORD" : "DRAFT / PRE-EXECUTION PREVIEW — NOT AN EXECUTED CONTRACT"}
  </div>
  <h1>${escapeHtml(input.contract.title)}</h1>
  <div class="meta">
    <div><strong>Contract ID:</strong> ${escapeHtml(input.contract.id)} &middot; <strong>Category:</strong> ${escapeHtml(input.contract.category)}</div>
    <div><strong>Version:</strong> v${input.version.versionNumber} (${input.version.isLocked ? "LOCKED" : "Editable Draft"}) &middot; <strong>Status:</strong> ${escapeHtml(input.contract.status)}</div>
    <div><strong>SHA-256:</strong> <code>${escapeHtml(input.version.sha256Hash)}</code></div>
  </div>
  <h2>Signing Parties</h2>
  <table>
    <thead><tr><th>Order</th><th>Role</th><th>Name</th><th>Organization</th><th>Email</th><th>Status</th></tr></thead>
    <tbody>${partyRows || "<tr><td colspan='6'>No parties assigned.</td></tr>"}</tbody>
  </table>
  <h2>Agreement Text</h2>
  <pre>${escapeHtml(input.version.renderedText)}</pre>
</body>
</html>`;
}

export async function handleContractPreviewRequest(
  request: Request,
  contractId: string,
): Promise<Response> {
  const auth = await authorizePreviewRequest(request);
  if (!auth.ok) return auth.response;

  if (
    !contractId ||
    contractId === "." ||
    contractId === ".." ||
    !/^[A-Za-z0-9._-]{1,128}$/.test(contractId)
  ) {
    return new Response("Bad Request", {
      status: 400,
      headers: PRIVATE_SECURITY_HEADERS,
    });
  }

  const isDevLocal =
    process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim();
  if (isDevLocal) {
    return new Response("Not Found", {
      status: 404,
      headers: PRIVATE_SECURITY_HEADERS,
    });
  }

  const url = new URL(request.url);
  const format = (url.searchParams.get("format") || "pdf").trim().toLowerCase();
  const artifact = (url.searchParams.get("artifact") || "").trim().toLowerCase();
  const dispositionType =
    url.searchParams.get("download") === "1" || url.searchParams.get("download") === "true"
      ? "attachment"
      : "inline";

  const versionParam = url.searchParams.get("version");
  let requestedVersion: number | null = null;
  if (versionParam !== null && versionParam.trim() !== "") {
    const parsed = Number(versionParam);
    if (!Number.isInteger(parsed) || parsed < 1) {
      return new Response("Invalid version parameter", {
        status: 400,
        headers: PRIVATE_SECURITY_HEADERS,
      });
    }
    requestedVersion = parsed;
  }

  const { getContractDetail } = await import("@/db/repositories/contracts.repository");
  const detail = await getContractDetail(contractId);
  if (
    !detail ||
    !detail.contract?.id ||
    !Array.isArray(detail.versions) ||
    detail.versions.length === 0
  ) {
    return new Response("Contract not found", {
      status: 404,
      headers: PRIVATE_SECURITY_HEADERS,
    });
  }

  // Optional signed artifact stream with strict path containment & SHA-256 verification.
  if (artifact === "signed") {
    const key = detail.contract.signedPdfStorageKey?.trim() ?? "";
    return signedArtifactResponse(detail.contract.id, key, dispositionType);
  }

  const targetVersion =
    requestedVersion !== null
      ? detail.versions.find((v) => v.versionNumber === requestedVersion)
      : (detail.versions.find((v) => v.versionNumber === detail.contract.currentVersion) ??
        detail.versions[0]);

  if (!targetVersion) {
    return new Response("Contract version not found", {
      status: 404,
      headers: PRIVATE_SECURITY_HEADERS,
    });
  }

  if (format === "html") {
    const html = buildContractPreviewHtml({
      contract: detail.contract,
      version: targetVersion,
      parties: detail.parties,
    });
    const filename = sanitizeDispositionFilename(
      `${detail.contract.id}-v${targetVersion.versionNumber}-preview.html`,
    );
    return new Response(html, {
      status: 200,
      headers: {
        ...PRIVATE_SECURITY_HEADERS,
        "Content-Type": "text/html; charset=utf-8",
        "Content-Disposition": `${dispositionType}; filename="${filename}"`,
        "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'",
      },
    });
  }

  const pdfBytes = await generateContractPreviewPdf({
    contract: detail.contract,
    version: targetVersion,
    parties: detail.parties,
  });
  const filename = sanitizeDispositionFilename(
    `${detail.contract.id}-v${targetVersion.versionNumber}-preview.pdf`,
  );

  return new Response(new Uint8Array(pdfBytes), {
    status: 200,
    headers: {
      ...PRIVATE_SECURITY_HEADERS,
      "Content-Type": "application/pdf",
      "Content-Disposition": `${dispositionType}; filename="${filename}"`,
    },
  });
}

export async function signedArtifactResponse(
  contractId: string,
  key: string,
  dispositionType: string,
) {
  if (!/^[a-f0-9]{64}$/.test(key)) {
    return new Response("Signed artifact not available", {
      status: 404,
      headers: PRIVATE_SECURITY_HEADERS,
    });
  }
  const root = path.resolve(getContractsDir());
  const resolvedPath = path.resolve(root, `${key}.pdf`);
  if (!resolvedPath.startsWith(root + path.sep)) {
    return new Response("Bad Request", {
      status: 400,
      headers: PRIVATE_SECURITY_HEADERS,
    });
  }
  try {
    const bytes = await readFile(resolvedPath);
    if (!verifyDocumentSha256(bytes, key)) {
      return new Response("Artifact integrity mismatch", {
        status: 409,
        headers: PRIVATE_SECURITY_HEADERS,
      });
    }
    const filename = sanitizeDispositionFilename(`${contractId}-signed.pdf`);
    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        ...PRIVATE_SECURITY_HEADERS,
        "Content-Type": "application/pdf",
        "Content-Disposition": `${dispositionType}; filename="${filename}"`,
      },
    });
  } catch {
    return new Response("Signed artifact not found", {
      status: 404,
      headers: PRIVATE_SECURITY_HEADERS,
    });
  }
}
