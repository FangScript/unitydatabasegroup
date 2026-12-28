import crypto from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { getContractsDir } from "@/lib/env.server";
import { formatProposalMoneyCents, NON_BINDING_PROPOSAL_DISCLAIMER } from "@/lib/proposals";
import {
  getProposalDetail,
  updateProposalPdfStorageMetadata,
} from "@/db/repositories/proposals.repository";
import type { UnityDb } from "@/db/client.server";

export function getProposalPdfDir(): string {
  return path.resolve(path.join(getContractsDir(), "proposals"));
}

export function resolveContainedProposalPdfPath(storageKey: string): string {
  const cleanKey = path.basename(storageKey);
  if (!cleanKey || cleanKey !== storageKey || cleanKey === "." || cleanKey === "..") {
    throw new Error("Invalid proposal PDF storage key.");
  }
  if (!/^[A-Za-z0-9._-]+\.pdf$/i.test(cleanKey)) {
    throw new Error("Unsafe proposal PDF filename.");
  }
  const baseDir = getProposalPdfDir();
  const resolved = path.resolve(baseDir, cleanKey);
  if (!resolved.startsWith(`${baseDir}${path.sep}`)) {
    throw new Error("Path traversal blocked for proposal PDF.");
  }
  return resolved;
}

const EXTRA_WIN_ANSI_CODES = new Set([
  0x2013, // en dash
  0x2014, // em dash
  0x2018, // left single quote
  0x2019, // right single quote
  0x201c, // left double quote
  0x201d, // right double quote
  0x2022, // bullet
  0x2026, // ellipsis
]);

function isWinAnsiSafeCode(code: number): boolean {
  return (
    code === 0x09 ||
    code === 0x0a ||
    (code >= 0x20 && code <= 0x7e) ||
    (code >= 0xa0 && code <= 0xff) ||
    EXTRA_WIN_ANSI_CODES.has(code)
  );
}

/** Sanitize text for pdf-lib StandardFonts (WinAnsi encoding) so arbitrary Unicode never crashes drawText. */
function toWinAnsiSafe(input: string): string {
  const normalized = input
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/→/g, "->")
    .replace(/←/g, "<-");
  let out = "";
  for (const ch of normalized) {
    const code = ch.codePointAt(0) ?? 0;
    out += isWinAnsiSafeCode(code) ? ch : "?";
  }
  return out;
}

export function wrapText(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
): string[] {
  const safe = toWinAnsiSafe(text);
  const paragraphs = safe.split("\n");
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push("");
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        // Break oversized single word if needed
        if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
          let chunk = "";
          for (const ch of word) {
            if (font.widthOfTextAtSize(chunk + ch, fontSize) <= maxWidth) {
              chunk += ch;
            } else {
              if (chunk) lines.push(chunk);
              chunk = ch;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

export type ProposalPdfPayload = {
  referenceCode: string;
  versionNumber: number;
  status: string;
  title: string;
  currency: string;
  validUntil: string;
  paymentSchedule: string;
  scopeSummary: string;
  deliverables: string[];
  exclusions: string[];
  assumptions: string[];
  milestones: Array<{
    title: string;
    targetDate?: string | undefined;
    percentage?: number | undefined;
    amountCents?: number | undefined;
    description?: string | undefined;
  }>;
  notes: string;
  subtotalCents: number;
  discountCents: number;
  taxRateBps: number;
  taxCents: number;
  totalCents: number;
  clientName?: string | null;
  clientEmail?: string | null;
  organizationName?: string | null;
  organizationAddress?: string | null;
  contactName?: string | null;
  contactEmail?: string | null;
  opportunityTitle?: string | null;
  lineItems: Array<{
    title: string;
    description: string;
    isOptional: boolean;
    isSelected: boolean;
    quantity: number;
    unitPriceCents: number;
    lineTotalCents: number;
  }>;
};

export async function renderProposalPdfBytes(payload: ProposalPdfPayload): Promise<{
  bytes: Uint8Array;
  sha256: string;
}> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${payload.referenceCode} - ${toWinAnsiSafe(payload.title)}`);
  doc.setAuthor("Unity Database Group, LLC");
  doc.setSubject(NON_BINDING_PROPOSAL_DISCLAIMER);

  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const PAGE_W = 612;
  const PAGE_H = 792;
  const MARGIN_X = 48;
  const CONTENT_W = PAGE_W - MARGIN_X * 2;
  const BOTTOM_SAFE_Y = 64;

  const unityPurple = rgb(0.294, 0.114, 0.439);
  const unityAccent = rgb(0.486, 0.227, 0.929);
  const ink = rgb(0.11, 0.13, 0.18);
  const muted = rgb(0.4, 0.44, 0.52);
  const border = rgb(0.86, 0.88, 0.92);
  const softBg = rgb(0.96, 0.95, 0.99);
  const warnBg = rgb(0.996, 0.953, 0.78);
  const warnInk = rgb(0.573, 0.251, 0.055);

  const pages: PDFPage[] = [];
  let page = doc.addPage([PAGE_W, PAGE_H]);
  pages.push(page);
  let y = PAGE_H - 44;

  const drawHeader = (target: PDFPage, isFirst: boolean) => {
    if (isFirst) {
      target.drawRectangle({
        x: 0,
        y: PAGE_H - 96,
        width: PAGE_W,
        height: 96,
        color: unityPurple,
      });
      target.drawText("UNITY DATABASE GROUP, LLC", {
        x: MARGIN_X,
        y: PAGE_H - 38,
        size: 15,
        font: fontBold,
        color: rgb(1, 1, 1),
      });
      target.drawText("2004 State Room Dr., Stafford, VA 22554  |  Enterprise Data, Cloud & AI", {
        x: MARGIN_X,
        y: PAGE_H - 56,
        size: 8.5,
        font: fontRegular,
        color: rgb(0.88, 0.84, 0.96),
      });
      target.drawText("COMMERCIAL PROPOSAL", {
        x: PAGE_W - MARGIN_X - fontBold.widthOfTextAtSize("COMMERCIAL PROPOSAL", 11),
        y: PAGE_H - 38,
        size: 11,
        font: fontBold,
        color: rgb(1, 1, 1),
      });
      const refMeta = `${payload.referenceCode}  |  v${payload.versionNumber}  |  ${payload.status}`;
      target.drawText(toWinAnsiSafe(refMeta), {
        x: PAGE_W - MARGIN_X - fontRegular.widthOfTextAtSize(toWinAnsiSafe(refMeta), 8.5),
        y: PAGE_H - 56,
        size: 8.5,
        font: fontRegular,
        color: rgb(0.88, 0.84, 0.96),
      });

      // Non-binding banner right below header
      target.drawRectangle({
        x: MARGIN_X,
        y: PAGE_H - 124,
        width: CONTENT_W,
        height: 20,
        color: warnBg,
      });
      target.drawText(NON_BINDING_PROPOSAL_DISCLAIMER, {
        x: MARGIN_X + 10,
        y: PAGE_H - 117,
        size: 8.5,
        font: fontBold,
        color: warnInk,
      });
      y = PAGE_H - 144;
    } else {
      target.drawText(
        toWinAnsiSafe(
          `Unity Database Group, LLC  |  ${payload.referenceCode} v${payload.versionNumber}`,
        ),
        {
          x: MARGIN_X,
          y: PAGE_H - 34,
          size: 8.5,
          font: fontBold,
          color: unityPurple,
        },
      );
      target.drawLine({
        start: { x: MARGIN_X, y: PAGE_H - 42 },
        end: { x: PAGE_W - MARGIN_X, y: PAGE_H - 42 },
        thickness: 0.75,
        color: border,
      });
      y = PAGE_H - 60;
    }
  };

  drawHeader(page, true);

  const ensureSpace = (neededHeight: number) => {
    if (y - neededHeight < BOTTOM_SAFE_Y) {
      page = doc.addPage([PAGE_W, PAGE_H]);
      pages.push(page);
      drawHeader(page, false);
    }
  };

  const drawSectionHeading = (label: string) => {
    ensureSpace(28);
    y -= 6;
    page.drawText(toWinAnsiSafe(label.toUpperCase()), {
      x: MARGIN_X,
      y,
      size: 9.5,
      font: fontBold,
      color: unityPurple,
    });
    y -= 5;
    page.drawLine({
      start: { x: MARGIN_X, y },
      end: { x: PAGE_W - MARGIN_X, y },
      thickness: 0.8,
      color: border,
    });
    y -= 13;
  };

  const drawWrappedParagraph = (text: string, size = 9.5, font = fontRegular, color = ink) => {
    const lines = wrapText(text, font, size, CONTENT_W);
    for (const line of lines) {
      ensureSpace(size + 5);
      if (line) {
        page.drawText(line, { x: MARGIN_X, y, size, font, color });
      }
      y -= size + 4;
    }
  };

  const drawBulletList = (items: string[]) => {
    for (const item of items) {
      const wrapped = wrapText(`• ${item}`, fontRegular, 9, CONTENT_W - 10);
      for (let i = 0; i < wrapped.length; i++) {
        ensureSpace(14);
        page.drawText(wrapped[i]!, {
          x: MARGIN_X + (i === 0 ? 4 : 12),
          y,
          size: 9,
          font: fontRegular,
          color: ink,
        });
        y -= 13;
      }
    }
  };

  // Title & Client metadata block
  const titleLines = wrapText(payload.title, fontBold, 15, CONTENT_W);
  for (const tl of titleLines) {
    ensureSpace(20);
    page.drawText(tl, { x: MARGIN_X, y, size: 15, font: fontBold, color: ink });
    y -= 19;
  }
  y -= 4;

  ensureSpace(64);
  page.drawRectangle({
    x: MARGIN_X,
    y: y - 56,
    width: CONTENT_W,
    height: 60,
    color: softBg,
    borderColor: border,
    borderWidth: 0.8,
  });

  const clientLabel = payload.organizationName || payload.clientName || "Prospective Client";
  const contactLabel = [payload.contactName, payload.contactEmail || payload.clientEmail]
    .filter(Boolean)
    .join(" | ");
  const validLabel = payload.validUntil || "30 days from issue";

  page.drawText(toWinAnsiSafe(`Prepared For: ${clientLabel}`), {
    x: MARGIN_X + 10,
    y: y - 14,
    size: 9.5,
    font: fontBold,
    color: ink,
  });
  page.drawText(toWinAnsiSafe(`Contact: ${contactLabel || "Primary Account Contact"}`), {
    x: MARGIN_X + 10,
    y: y - 28,
    size: 8.5,
    font: fontRegular,
    color: muted,
  });
  if (payload.opportunityTitle) {
    page.drawText(toWinAnsiSafe(`Opportunity: ${payload.opportunityTitle}`), {
      x: MARGIN_X + 10,
      y: y - 42,
      size: 8.5,
      font: fontRegular,
      color: muted,
    });
  }
  const rightMeta1 = `Valid Until: ${validLabel}`;
  const rightMeta2 = `Currency: ${payload.currency}`;
  page.drawText(toWinAnsiSafe(rightMeta1), {
    x: PAGE_W - MARGIN_X - 10 - fontBold.widthOfTextAtSize(toWinAnsiSafe(rightMeta1), 9),
    y: y - 14,
    size: 9,
    font: fontBold,
    color: unityPurple,
  });
  page.drawText(toWinAnsiSafe(rightMeta2), {
    x: PAGE_W - MARGIN_X - 10 - fontRegular.widthOfTextAtSize(toWinAnsiSafe(rightMeta2), 8.5),
    y: y - 28,
    size: 8.5,
    font: fontRegular,
    color: muted,
  });
  y -= 72;

  if (payload.scopeSummary.trim()) {
    drawSectionHeading("Executive Scope Summary");
    drawWrappedParagraph(payload.scopeSummary);
    y -= 4;
  }

  if (payload.deliverables.length > 0) {
    drawSectionHeading("Deliverables");
    drawBulletList(payload.deliverables);
    y -= 4;
  }

  if (payload.assumptions.length > 0) {
    drawSectionHeading("Assumptions");
    drawBulletList(payload.assumptions);
    y -= 4;
  }

  if (payload.exclusions.length > 0) {
    drawSectionHeading("Exclusions");
    drawBulletList(payload.exclusions);
    y -= 4;
  }

  if (payload.milestones.length > 0) {
    drawSectionHeading("Delivery Milestones");
    for (const ms of payload.milestones) {
      const parts = [ms.title];
      if (ms.targetDate) parts.push(`Target: ${ms.targetDate}`);
      if (typeof ms.percentage === "number") parts.push(`${ms.percentage}%`);
      if (typeof ms.amountCents === "number") {
        parts.push(formatProposalMoneyCents(ms.amountCents, payload.currency));
      }
      drawBulletList([parts.join(" — ") + (ms.description ? ` (${ms.description})` : "")]);
    }
    y -= 4;
  }

  // Itemized Pricing Table
  drawSectionHeading("Itemized Commercial Quotation");
  ensureSpace(32);
  page.drawRectangle({
    x: MARGIN_X,
    y: y - 16,
    width: CONTENT_W,
    height: 18,
    color: unityPurple,
  });
  page.drawText("Item / Description", {
    x: MARGIN_X + 6,
    y: y - 10,
    size: 8.5,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  page.drawText("Qty", {
    x: MARGIN_X + 315,
    y: y - 10,
    size: 8.5,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  page.drawText("Unit Price", {
    x: MARGIN_X + 360,
    y: y - 10,
    size: 8.5,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  page.drawText("Line Total", {
    x: MARGIN_X + 445,
    y: y - 10,
    size: 8.5,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  y -= 24;

  for (const item of payload.lineItems) {
    const tag = item.isOptional
      ? item.isSelected
        ? " [OPTIONAL - SELECTED]"
        : " [OPTIONAL - EXCLUDED]"
      : "";
    const titleWrapped = wrapText(`${item.title}${tag}`, fontBold, 9, 295);
    const descWrapped = item.description ? wrapText(item.description, fontRegular, 8, 295) : [];
    const rowHeight = Math.max(20, titleWrapped.length * 12 + descWrapped.length * 10 + 8);
    ensureSpace(rowHeight + 6);

    const rowTop = y;
    let textY = rowTop;
    for (const tl of titleWrapped) {
      page.drawText(tl, {
        x: MARGIN_X + 6,
        y: textY,
        size: 9,
        font: fontBold,
        color: item.isOptional && !item.isSelected ? muted : ink,
      });
      textY -= 12;
    }
    for (const dl of descWrapped) {
      page.drawText(dl, {
        x: MARGIN_X + 6,
        y: textY,
        size: 8,
        font: fontRegular,
        color: muted,
      });
      textY -= 10;
    }

    page.drawText(String(item.quantity), {
      x: MARGIN_X + 318,
      y: rowTop,
      size: 9,
      font: fontRegular,
      color: ink,
    });
    page.drawText(toWinAnsiSafe(formatProposalMoneyCents(item.unitPriceCents, payload.currency)), {
      x: MARGIN_X + 360,
      y: rowTop,
      size: 9,
      font: fontRegular,
      color: ink,
    });
    page.drawText(
      toWinAnsiSafe(
        item.isOptional && !item.isSelected
          ? `(${formatProposalMoneyCents(item.lineTotalCents, payload.currency)})`
          : formatProposalMoneyCents(item.lineTotalCents, payload.currency),
      ),
      {
        x: MARGIN_X + 445,
        y: rowTop,
        size: 9,
        font: fontBold,
        color: item.isOptional && !item.isSelected ? muted : ink,
      },
    );

    y -= rowHeight;
    page.drawLine({
      start: { x: MARGIN_X, y: y + 4 },
      end: { x: PAGE_W - MARGIN_X, y: y + 4 },
      thickness: 0.4,
      color: border,
    });
  }

  // Totals block
  ensureSpace(88);
  y -= 8;
  const totalsX = MARGIN_X + 310;
  const valX = MARGIN_X + 445;

  const drawTotalRow = (label: string, value: string, bold = false, accent = false) => {
    page.drawText(toWinAnsiSafe(label), {
      x: totalsX,
      y,
      size: bold ? 10.5 : 9,
      font: bold ? fontBold : fontRegular,
      color: accent ? unityPurple : ink,
    });
    page.drawText(toWinAnsiSafe(value), {
      x: valX,
      y,
      size: bold ? 10.5 : 9,
      font: bold ? fontBold : fontRegular,
      color: accent ? unityPurple : ink,
    });
    y -= bold ? 18 : 14;
  };

  drawTotalRow(
    "Subtotal (selected items)",
    formatProposalMoneyCents(payload.subtotalCents, payload.currency),
  );
  if (payload.discountCents > 0) {
    drawTotalRow(
      "Discount",
      `-${formatProposalMoneyCents(payload.discountCents, payload.currency)}`,
    );
  }
  const taxPct = (payload.taxRateBps / 100).toFixed(2).replace(/\.00$/, "");
  drawTotalRow(`Tax (${taxPct}%)`, formatProposalMoneyCents(payload.taxCents, payload.currency));
  page.drawLine({
    start: { x: totalsX, y: y + 6 },
    end: { x: PAGE_W - MARGIN_X, y: y + 6 },
    thickness: 1,
    color: unityAccent,
  });
  y -= 4;
  drawTotalRow(
    "TOTAL QUOTATION",
    formatProposalMoneyCents(payload.totalCents, payload.currency),
    true,
    true,
  );

  if (payload.paymentSchedule.trim()) {
    drawSectionHeading("Payment Schedule");
    drawWrappedParagraph(payload.paymentSchedule);
    y -= 4;
  }

  if (payload.notes.trim()) {
    drawSectionHeading("Notes & Commercial Terms");
    drawWrappedParagraph(payload.notes, 9, fontRegular, muted);
  }

  // Draw page footers with page numbers & non-binding notice
  const totalPages = pages.length;
  for (let i = 0; i < totalPages; i++) {
    const p = pages[i]!;
    p.drawLine({
      start: { x: MARGIN_X, y: 42 },
      end: { x: PAGE_W - MARGIN_X, y: 42 },
      thickness: 0.6,
      color: border,
    });
    p.drawText(NON_BINDING_PROPOSAL_DISCLAIMER, {
      x: MARGIN_X,
      y: 28,
      size: 7.5,
      font: fontBold,
      color: warnInk,
    });
    const pgLabel = `Page ${i + 1} of ${totalPages}`;
    p.drawText(pgLabel, {
      x: PAGE_W - MARGIN_X - fontRegular.widthOfTextAtSize(pgLabel, 7.5),
      y: 28,
      size: 7.5,
      font: fontRegular,
      color: muted,
    });
  }

  const finalBytes = await doc.save();
  const finalSha256 = crypto.createHash("sha256").update(finalBytes).digest("hex");
  return { bytes: finalBytes, sha256: finalSha256 };
}

export async function generateAndStoreProposalPdf(
  proposalId: string,
  db?: UnityDb,
): Promise<{
  bytes: Uint8Array;
  sha256: string;
  storageKey: string;
  downloadFilename: string;
} | null> {
  const detail = await getProposalDetail(proposalId, db);
  if (!detail) return null;

  const { proposal, lineItems, client, organization, contact, opportunity } = detail;

  const { bytes, sha256 } = await renderProposalPdfBytes({
    referenceCode: proposal.referenceCode,
    versionNumber: proposal.currentVersion,
    status: proposal.status,
    title: proposal.title,
    currency: proposal.currency,
    validUntil: proposal.validUntil,
    paymentSchedule: proposal.paymentSchedule,
    scopeSummary: proposal.scopeSummary,
    deliverables: proposal.deliverablesJson,
    exclusions: proposal.exclusionsJson,
    assumptions: proposal.assumptionsJson,
    milestones: proposal.milestonesJson,
    notes: proposal.notes,
    subtotalCents: proposal.subtotalCents,
    discountCents: proposal.discountCents,
    taxRateBps: proposal.taxRateBps,
    taxCents: proposal.taxCents,
    totalCents: proposal.totalCents,
    clientName: client?.companyName ?? null,
    clientEmail: client?.email ?? null,
    organizationName: organization?.legalName ?? null,
    organizationAddress: organization?.address ?? null,
    contactName: contact?.fullName ?? client?.contactName ?? null,
    contactEmail: contact?.email ?? client?.email ?? null,
    opportunityTitle: opportunity?.title ?? null,
    lineItems,
  });

  const safeRef = proposal.referenceCode.replace(/[^A-Za-z0-9._-]/g, "_");
  const storageKey = `${safeRef}-v${proposal.currentVersion}-${sha256.slice(0, 12)}.pdf`;
  const pdfDir = getProposalPdfDir();
  await mkdir(pdfDir, { recursive: true });
  const targetPath = resolveContainedProposalPdfPath(storageKey);
  await writeFile(targetPath, bytes);
  await updateProposalPdfStorageMetadata(
    {
      proposalId: proposal.id,
      storageKey,
      pdfSha256: sha256,
    },
    db,
  );

  return {
    bytes,
    sha256,
    storageKey,
    downloadFilename: `${safeRef}-v${proposal.currentVersion}.pdf`,
  };
}

export async function readStoredProposalPdfIfValid(
  storageKey: string,
  expectedSha256: string,
): Promise<Uint8Array | null> {
  if (!storageKey || !expectedSha256) return null;
  try {
    const filePath = resolveContainedProposalPdfPath(storageKey);
    const buf = await readFile(filePath);
    const actualHash = crypto.createHash("sha256").update(buf).digest("hex");
    if (actualHash !== expectedSha256) return null;
    return new Uint8Array(buf);
  } catch {
    return null;
  }
}
