import { PDFDocument, StandardFonts } from "pdf-lib";
import { z } from "zod";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { join } from "node:path";
import { getContractsDir } from "@/lib/env.server";
import {
  computeDocumentSha256 as hash,
  type EsignEnvelopeRequest,
  type EsignProviderAdapter,
} from "./adapter";

export async function archive(bytes: Buffer, root = getContractsDir()) {
  const pdf = await PDFDocument.load(bytes);
  if (!pdf.getPageCount()) throw Error("Empty PDF");
  const key = hash(bytes);
  await mkdir(root, { recursive: true, mode: 0o700 });
  const path = join(root, key + ".pdf");
  try {
    await writeFile(path, bytes, { flag: "wx", mode: 0o600 });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
  }
  if (hash(await readFile(path)) !== key) throw Error("Archive mismatch");
  return key;
}

export class Documenso implements EsignProviderAdapter {
  readonly provider = "documenso";
  readonly enabled = true;
  constructor(
    private base: string,
    private token: string,
    private http = fetch,
    private root = getContractsDir(),
  ) {
    if (!token || new URL(base).protocol !== "https:")
      throw Error("Configure Documenso HTTPS and token");
  }
  private async call(path: string, body?: FormData | object) {
    const r = await this.http(this.base.replace(/\/$/, "") + "/api/v2/envelope/" + path, {
      redirect: "error",
      signal: AbortSignal.timeout(25000),
      headers: {
        Authorization: "Bearer " + this.token,
        ...(body && !(body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
      },
      ...(body
        ? { method: "POST", body: body instanceof FormData ? body : JSON.stringify(body) }
        : {}),
    });
    if (!r.ok) throw Error("Documenso request failed " + r.status);
    return r;
  }
  async prepare(req: EsignEnvelopeRequest) {
    if (
      hash(req.documentText) !== req.documentSha256 ||
      !req.recipients.length ||
      req.recipients.length > 6
    )
      throw Error("Invalid approved document");
    const pdf = await PDFDocument.create(),
      font = await pdf.embedFont(StandardFonts.Helvetica);
    let page = pdf.addPage(),
      y = 780;
    for (const line of req.documentText.split("\n")) {
      let row = "";
      for (const word of line.split(" ")) {
        if (font.widthOfTextAtSize(word, 11) > 490) throw Error("Unrenderable contract line");
        if (font.widthOfTextAtSize(row + word, 11) > 490) {
          draw(row);
          row = "";
        }
        row += word + " ";
      }
      draw(row);
    }
    function draw(t: string) {
      if (y < 52) {
        page = pdf.addPage();
        y = 780;
      }
      page.drawText(t, { font, x: 50, y, size: 11 });
      y -= 16;
    }
    page = pdf.addPage();
    const recipients = req.recipients.map((r, i) => {
      page.drawText(r.name + " (" + r.email + ")", { x: 50, y: 790 - i * 126, font, size: 11 });
      return {
        name: r.name,
        email: r.email,
        role: "SIGNER",
        signingOrder: r.order,
        fields: [
          {
            identifier: 0,
            type: "SIGNATURE",
            page: pdf.getPageCount(),
            positionX: 10,
            positionY: 8 + i * 15,
            width: 48,
            height: 8,
          },
        ],
      };
    });
    const bytes = await pdf.save(),
      original = await archive(Buffer.from(bytes), this.root);
    const form = new FormData();
    form.set(
      "payload",
      JSON.stringify({
        type: "DOCUMENT",
        title: req.title,
        externalId: req.contractId,
        recipients,
      }),
    );
    form.set(
      "files",
      new Blob([new Uint8Array(bytes)], { type: "application/pdf" }),
      "agreement.pdf",
    );
    const { id } = z
      .object({ id: z.string().min(1) })
      .parse(await (await this.call("create", form)).json());
    return { id, original };
  }
  async distribute(envelopeId: string, contractId: string, emails: string[], original: string) {
    const remote = await (await this.call(encodeURIComponent(envelopeId))).json();
    if (
      remote.id !== envelopeId ||
      remote.externalId !== contractId ||
      !["DRAFT", "PENDING", "COMPLETED"].includes(remote.status)
    )
      throw Error("Envelope mismatch");
    const signers = z
      .array(z.object({ role: z.literal("SIGNER"), email: z.email() }))
      .parse(remote.recipients);
    const expected = emails.map((e) => e.toLowerCase()).sort();
    if (
      !expected.length ||
      new Set(expected).size !== expected.length ||
      JSON.stringify(expected) !==
        JSON.stringify(signers.map((s) => s.email.toLowerCase()).sort()) ||
      remote.envelopeItems?.length !== 1
    )
      throw Error("Envelope recipients or documents changed");
    const source = await this.call(
      "item/" + encodeURIComponent(remote.envelopeItems[0].id) + "/download?version=original",
    );
    if (hash(Buffer.from(await source.arrayBuffer())) !== original)
      throw Error("Approved PDF mismatch");
    const result =
      remote.status === "DRAFT"
        ? await (await this.call("distribute", { envelopeId })).json()
        : remote;
    if (result.id !== envelopeId) throw Error("Distribution not confirmed");
    return {
      provider: "documenso" as const,
      envelopeId,
      status: "sent" as const,
      message: "Distribution accepted",
    };
  }
  async createEnvelope(req: EsignEnvelopeRequest) {
    const prepared = await this.prepare(req);
    return this.distribute(
      prepared.id,
      req.contractId,
      req.recipients.map((x) => x.email),
      prepared.original,
    );
  }
  async verify(id: string, contract: string, emails: string[], original: string) {
    const key = encodeURIComponent(id);
    const data = z
      .object({
        id: z.literal(id),
        externalId: z.literal(contract),
        status: z.literal("COMPLETED"),
        recipients: z.array(
          z.object({
            email: z.string(),
            role: z.literal("SIGNER"),
            signingStatus: z.literal("SIGNED"),
            signedAt: z.string().datetime(),
          }),
        ),
        envelopeItems: z.array(z.object({ id: z.string() })).length(1),
      })
      .parse(await (await this.call(key)).json());
    const expected = emails.map((x) => x.toLowerCase()).sort();
    if (
      !expected.length ||
      new Set(expected).size !== expected.length ||
      JSON.stringify(expected) !==
        JSON.stringify(data.recipients.map((x) => x.email.toLowerCase()).sort())
    )
      throw Error("Signer mismatch");
    const path = "item/" + encodeURIComponent(data.envelopeItems[0]!.id) + "/download";
    const download = async (p: string) => Buffer.from(await (await this.call(p)).arrayBuffer());
    if (hash(await download(path + "?version=original")) !== original)
      throw Error("Approved PDF mismatch");
    const signed = await archive(await download(path + "?version=signed"), this.root);
    if (signed === original) throw Error("Missing signature document");
    return {
      signed,
      certificate: await archive(await download(key + "/certificate/download"), this.root),
      recipients: data.recipients,
    };
  }
}
