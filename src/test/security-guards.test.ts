import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockCookies,
  mockSessionRef,
  mockReadAllCollections,
  mockUpsertRecord,
  mockSaveContentRevision,
  mockCreateNotification,
  mockListAllLeads,
  mockAuditInserts,
  mockPublishPageDocument,
  mockUnpublishPageDocument,
  mockGetOrInitPageDocument,
  mockListAllReusableBlocks,
  mockConvertEmailThreadToLead,
  mockCreateCandidateFromEmailThread,
  mockAuthenticateAdmin,
  mockHasPermissionOverride,
} = vi.hoisted(() => ({
  mockCookies: new Map<string, string>(),
  mockSessionRef: {
    current: null as {
      userId: string;
      email: string;
      role: string;
      isAuthorizedSignatory: boolean;
    } | null,
  },
  mockReadAllCollections: vi.fn(async () => ({
    pages: [],
    services: [],
    testimonials: [],
    partners: [],
    "case-studies": [],
    "blog-posts": [],
    careers: [],
    applications: [],
    trainings: [],
    certificates: [],
    media: [],
    knowledge: [],
    leads: [],
    users: [],
  })),
  mockUpsertRecord: vi.fn(async () => {}),
  mockSaveContentRevision: vi.fn(async () => {}),
  mockCreateNotification: vi.fn(async () => {}),
  mockListAllLeads: vi.fn(async () => [
    {
      id: "lead-1",
      title: "=CMD|'/C calc'!A0",
      subtitle: "+EVIL()",
      category: "-SUM(1,2)",
      status: '@HYPERLINK("http://evil")',
      source: "\t=1+1",
      date: "\r=2+2",
      content: 'Normal note with "quotes"',
      email: "attacker@example.com",
      role: "",
      image: "",
    },
  ]),
  mockAuditInserts: [] as unknown[],
  mockPublishPageDocument: vi.fn(async () => ({ draftVersion: 1, publishedVersion: 1 })),
  mockUnpublishPageDocument: vi.fn(async () => {}),
  mockGetOrInitPageDocument: vi.fn(async () => ({
    page: { id: "pg-1", slug: "/about", title: "About" },
    doc: {
      draftTree: { version: 1, nodes: [] },
      publishedTree: null,
      draftVersion: 1,
      publishedVersion: 0,
    },
  })),
  mockListAllReusableBlocks: vi.fn(async () => []),
  mockConvertEmailThreadToLead: vi.fn(async () => ({ ok: true, leadId: "lead-from-email" })),
  mockCreateCandidateFromEmailThread: vi.fn(async () => ({ ok: true, applicationId: "app-1" })),
  mockAuthenticateAdmin: vi.fn(async () => ({
    ok: false as const,
    error: "Invalid email or password.",
  })),
  mockHasPermissionOverride: {
    fn: null as ((role: string | null | undefined, perm: string) => boolean) | null,
  },
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validatorFn: ((input: unknown) => unknown) | undefined;
    const builder = {
      validator(fn: (input: unknown) => unknown) {
        validatorFn = fn;
        return builder;
      },
      inputValidator(fn: (input: unknown) => unknown) {
        validatorFn = fn;
        return builder;
      },
      handler(fn: (ctx: { data: unknown }) => unknown) {
        return async (arg?: { data?: unknown }) => {
          const raw = arg?.data;
          const validated = validatorFn ? validatorFn(raw) : raw;
          return fn({ data: validated });
        };
      },
    };
    return builder;
  },
}));

vi.mock("@tanstack/react-start/server", () => ({
  getCookie: (name: string) => mockCookies.get(name),
  setCookie: (name: string, value: string) => {
    mockCookies.set(name, value);
  },
  deleteCookie: (name: string) => {
    mockCookies.delete(name);
  },
}));

vi.mock("@/lib/rbac", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/rbac")>();
  return {
    ...actual,
    hasPermission: (
      role: string | null | undefined,
      perm: Parameters<typeof actual.hasPermission>[1],
    ) =>
      mockHasPermissionOverride.fn
        ? mockHasPermissionOverride.fn(role, perm)
        : actual.hasPermission(role, perm),
  };
});

vi.mock("@/db/repositories/auth.repository", () => ({
  verifySession: async (token: string | undefined) => {
    if (!token) return null;
    return mockSessionRef.current;
  },
  authenticateAdmin: mockAuthenticateAdmin,
  revokeSession: async () => {},
  assertNotLastSuperAdmin: async () => {},
}));

vi.mock("@/db/repositories/cms.repository", () => ({
  readAllCollections: mockReadAllCollections,
  upsertRecord: mockUpsertRecord,
  deleteRecord: async () => {},
}));

vi.mock("@/db/repositories/settings.repository", () => ({
  DEFAULT_SITE_SETTINGS: {},
  getSiteSettings: async () => ({}),
}));

vi.mock("@/db/repositories/revisions.repository", () => ({
  publishDueScheduledContent: async () => 0,
  saveContentRevision: mockSaveContentRevision,
}));

vi.mock("@/db/repositories/notifications.repository", () => ({
  createNotification: mockCreateNotification,
}));

vi.mock("@/db/repositories/leads.repository", () => ({
  listAllLeads: mockListAllLeads,
}));

vi.mock("@/db/repositories/chatbot.repository", () => ({
  DEFAULT_CHATBOT_SETTINGS: {
    enabled: true,
    displayName: "Unity",
    rateLimitPerMinute: 30,
    maxMessageLength: 1000,
    embeddingProvider: "local",
    embeddingModel: "unity-lexical-hash-v1",
    embeddingDimensions: 128,
    embeddingBatchSize: 16,
  },
  getChatbotSettings: async () => ({
    enabled: true,
    displayName: "Unity",
    rateLimitPerMinute: 30,
    maxMessageLength: 1000,
    embeddingProvider: "local",
    embeddingModel: "unity-lexical-hash-v1",
    embeddingDimensions: 128,
    embeddingBatchSize: 16,
  }),
  getPublishedPromptVersion: async () => ({}),
  saveChatbotLead: async () => ({ leadId: "lead-cb-1", deduplicated: false }),
}));

vi.mock("@/db/repositories/builder.repository", () => ({
  getOrInitPageDocument: mockGetOrInitPageDocument,
  listAllReusableBlocks: mockListAllReusableBlocks,
  listBuilderRevisions: async () => [],
  publishPageDocument: mockPublishPageDocument,
  unpublishPageDocument: mockUnpublishPageDocument,
  normalizeSlug: (s: string) => s,
}));

vi.mock("@/server/email/email-repository", () => ({
  convertEmailThreadToLead: mockConvertEmailThreadToLead,
  createCandidateFromEmailThread: mockCreateCandidateFromEmailThread,
}));

vi.mock("@/db/repositories/proposals.repository", () => ({
  getProposalDetail: async () => null,
}));

vi.mock("@/db/repositories/contracts.repository", () => ({
  getContractDetail: async () => null,
}));

vi.mock("@/db/client.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/db/client.server")>()),
  getDb: () => ({
    insert: () => ({
      values: async (val: unknown) => {
        mockAuditInserts.push(val);
      },
    }),
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => [{ slug: "/about" }],
        }),
      }),
    }),
  }),
  getPgPool: () => ({
    query: async () => ({ rows: [] }),
  }),
}));

import { convertEmailToLeadFn, createCandidateFromEmailFn } from "@/lib/email-admin";
import {
  chatAssistantFn,
  exportLeadsCsvFn,
  getCmsStateFn,
  getDraftPreviewTreeFn,
  loginAdminFn,
  publishBuilderPageFn,
  removeCmsRecordFn,
  sanitizeCsvCell,
  sanitizeSvgMarkupAsync,
  saveCmsRecordFn,
  submitChatbotLeadFn,
  submitJobApplicationFn,
  submitTrainingCertificateFn,
  unpublishBuilderPageFn,
  uploadMediaFn,
  verifyMediaMagicBytes,
} from "@/lib/cms";
import { checkChatRateLimit } from "@/lib/chat.server";
import serverApp from "@/server";

const root = path.resolve(import.meta.dirname, "..");

describe("M3 Security, RBAC & Server Guard Hardening", () => {
  let tmpDir: string;
  const origDbUrl = process.env["DATABASE_URL"];
  const origUploadDir = process.env["UPLOAD_DIR"];
  const origResumeDir = process.env["RESUME_DIR"];

  beforeAll(() => {
    tmpDir = mkdtempSync(path.join(os.tmpdir(), "unity-m3-sec-"));
    process.env["DATABASE_URL"] = "postgresql://test:test@127.0.0.1:54397/unity_test";
    process.env["UPLOAD_DIR"] = path.join(tmpDir, "uploads");
    process.env["RESUME_DIR"] = path.join(tmpDir, "resumes");
  });

  afterAll(() => {
    if (origDbUrl === undefined) delete process.env["DATABASE_URL"];
    else process.env["DATABASE_URL"] = origDbUrl;
    if (origUploadDir === undefined) delete process.env["UPLOAD_DIR"];
    else process.env["UPLOAD_DIR"] = origUploadDir;
    if (origResumeDir === undefined) delete process.env["RESUME_DIR"];
    else process.env["RESUME_DIR"] = origResumeDir;
    rmSync(tmpDir, { recursive: true, force: true });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockCookies.clear();
    mockSessionRef.current = null;
    mockAuditInserts.length = 0;
    mockHasPermissionOverride.fn = null;
  });

  it("fixes swapped email-admin permissions (convertEmailToLeadFn -> leads:write, createCandidateFromEmailFn -> recruitment:manage)", async () => {
    mockCookies.set("unity_admin_session", "tok-lead-mgr");
    mockSessionRef.current = {
      userId: "u-lm",
      email: "lm@unity.test",
      role: "Lead Manager",
      isAuthorizedSignatory: false,
    };

    // Lead Manager has leads:write but NOT recruitment:manage
    await expect(convertEmailToLeadFn({ data: { threadId: "th-1" } })).resolves.toEqual({
      ok: true,
      leadId: "lead-from-email",
    });
    await expect(
      createCandidateFromEmailFn({
        data: { threadId: "th-1", jobId: "job-1", jobTitle: "DBA" },
      }),
    ).rejects.toThrow(/recruitment:manage/);

    // Administrator has both
    mockSessionRef.current.role = "Administrator";
    await expect(
      createCandidateFromEmailFn({
        data: { threadId: "th-1", jobId: "job-1", jobTitle: "DBA" },
      }),
    ).resolves.toEqual({ ok: true, applicationId: "app-1" });

    // Viewer has neither
    mockSessionRef.current.role = "Viewer";
    await expect(convertEmailToLeadFn({ data: { threadId: "th-1" } })).rejects.toThrow(
      /leads:write/,
    );
  });

  it("replaces includePrivate reliance in cms.ts with explicit granular RBAC flags and fixes server.ts includeApplications", async () => {
    const cmsSrc = readFileSync(path.join(root, "lib", "cms.ts"), "utf8");
    const serverSrc = readFileSync(path.join(root, "server.ts"), "utf8");
    expect(cmsSrc).not.toContain("includePrivate");
    expect(serverSrc).toContain(
      'includeApplications: Boolean(role && hasPermission(role, "recruitment:manage"))',
    );

    // Viewer: no drafts, no users, no certs, no applications; only leads (leads:read)
    mockCookies.set("unity_admin_session", "tok-viewer");
    mockSessionRef.current = {
      userId: "u-v",
      email: "viewer@unity.test",
      role: "Viewer",
      isAuthorizedSignatory: false,
    };
    await getCmsStateFn();
    expect(mockReadAllCollections).toHaveBeenLastCalledWith({
      includeUnpublished: false,
      includeLeads: true,
      includeUsers: false,
      includeCertificates: false,
      includeApplications: false,
    });

    // Lead Manager: no drafts, no users, no certs, no applications; only leads
    mockSessionRef.current.role = "Lead Manager";
    await getCmsStateFn();
    expect(mockReadAllCollections).toHaveBeenLastCalledWith({
      includeUnpublished: false,
      includeLeads: true,
      includeUsers: false,
      includeCertificates: false,
      includeApplications: false,
    });

    await saveCmsRecordFn({
      data: {
        collection: "leads",
        item: {
          id: "l-1",
          title: "Lead",
          subtitle: "",
          category: "",
          status: "New",
          content: "hello",
          date: "Jan 1, 2026",
          image: "",
          email: "lead@example.com",
          role: "",
          source: "",
        },
      },
    });
    expect(mockReadAllCollections).toHaveBeenLastCalledWith({
      includeUnpublished: false,
      includeLeads: true,
      includeUsers: false,
      includeCertificates: false,
      includeApplications: false,
    });

    // Content Editor: drafts & certs only (no leads, no users, no applications)
    mockSessionRef.current.role = "Content Editor";
    await getCmsStateFn();
    expect(mockReadAllCollections).toHaveBeenLastCalledWith({
      includeUnpublished: true,
      includeLeads: false,
      includeUsers: false,
      includeCertificates: true,
      includeApplications: false,
    });

    await saveCmsRecordFn({
      data: {
        collection: "blog-posts",
        item: {
          id: "post-1",
          title: "Insight",
          subtitle: "",
          category: "Engineering",
          status: "Draft",
          content: "<p>Body</p>",
          date: "Jan 1, 2026",
          image: "",
          email: "",
          role: "Team",
          source: "",
        },
      },
    });
    expect(mockReadAllCollections).toHaveBeenLastCalledWith({
      includeUnpublished: true,
      includeLeads: false,
      includeUsers: false,
      includeCertificates: true,
      includeApplications: false,
    });

    mockSessionRef.current.role = "Administrator";
    await removeCmsRecordFn({ data: { collection: "blog-posts", id: "post-1" } });
    expect(mockReadAllCollections).toHaveBeenLastCalledWith({
      includeUnpublished: true,
      includeLeads: true,
      includeUsers: true,
      includeCertificates: true,
      includeApplications: true,
    });

    // /api/public/cms-state scopes Lead Manager with includeApplications: false
    mockSessionRef.current.role = "Lead Manager";
    const res = await serverApp.fetch(
      new Request("https://unity.test/api/public/cms-state", {
        headers: { cookie: "unity_admin_session=tok-lm" },
      }),
      {},
      {},
    );
    expect(res.status).toBe(200);
    expect(mockReadAllCollections).toHaveBeenLastCalledWith({
      includeUnpublished: false,
      includeLeads: true,
      includeUsers: false,
      includeCertificates: false,
      includeApplications: false,
    });
  });

  it("enforces cms:publish on publishable records & builder publish/unpublish, and cms:read on getDraftPreviewTreeFn", async () => {
    // Unauthenticated getDraftPreviewTreeFn must fail
    await expect(getDraftPreviewTreeFn({ data: { slug: "/about" } })).rejects.toThrow(
      /authentication required/i,
    );

    // Role lacking cms:read fails getDraftPreviewTreeFn
    mockCookies.set("unity_admin_session", "tok-no-read");
    mockSessionRef.current = {
      userId: "u-1",
      email: "noread@unity.test",
      role: "UnknownRole",
      isAuthorizedSignatory: false,
    };
    await expect(getDraftPreviewTreeFn({ data: { slug: "/about" } })).rejects.toThrow(/cms:read/);

    // Viewer has cms:read so getDraftPreviewTreeFn succeeds
    mockSessionRef.current.role = "Viewer";
    await expect(getDraftPreviewTreeFn({ data: { slug: "/about" } })).resolves.toBeTruthy();

    // Role with cms:write & rag:manage but WITHOUT cms:publish can save Drafts, NOT Published
    mockHasPermissionOverride.fn = (_role, perm) =>
      perm === "cms:read" || perm === "cms:write" || perm === "rag:manage";
    mockSessionRef.current.role = "Content Editor";

    for (const col of [
      "pages",
      "services",
      "testimonials",
      "partners",
      "case-studies",
      "blog-posts",
      "careers",
      "trainings",
      "certificates",
      "knowledge",
    ] as const) {
      await expect(
        saveCmsRecordFn({
          data: {
            collection: col,
            item: {
              id: `${col}-1`,
              title: "Item",
              subtitle: "",
              category: "",
              status: "Published",
              content: "<p>Safe</p>",
              date: "Jan 1, 2026",
              image: "",
              email: "",
              role: "",
              source: "",
            },
          },
        }),
      ).rejects.toThrow(/cms:publish/);
    }

    await expect(
      saveCmsRecordFn({
        data: {
          collection: "pages",
          item: {
            id: "pg-draft-1",
            title: "Draft Item",
            subtitle: "/draft",
            category: "",
            status: "Draft",
            content: "<p>Draft</p>",
            date: "Jan 1, 2026",
            image: "",
            email: "",
            role: "",
            source: "",
          },
        },
      }),
    ).resolves.toBeTruthy();

    await expect(publishBuilderPageFn({ data: { pageId: "pg-1" } })).rejects.toThrow(/cms:publish/);
    await expect(unpublishBuilderPageFn({ data: { pageId: "pg-1" } })).rejects.toThrow(
      /cms:publish/,
    );

    // Role with cms:publish still cannot publish legacy "/" via publishBuilderPageFn
    mockHasPermissionOverride.fn = null;
    mockSessionRef.current.role = "Administrator";
    const cmsSrc = readFileSync(path.join(root, "lib", "cms.ts"), "utf8");
    expect(cmsSrc).toContain('targetPage?.slug === "/"');
  });

  it("validates binary magic bytes and sanitizes SVG uploads in uploadMediaFn", async () => {
    // Valid magic byte signatures
    expect(
      verifyMediaMagicBytes(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
        "image/png",
      ),
    ).toBe(true);
    expect(verifyMediaMagicBytes(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), "image/jpeg")).toBe(true);
    expect(verifyMediaMagicBytes(Buffer.from("RIFF1234WEBP"), "image/webp")).toBe(true);
    expect(verifyMediaMagicBytes(Buffer.from("GIF89a..."), "image/gif")).toBe(true);
    expect(verifyMediaMagicBytes(Buffer.from("%PDF-1.7\n"), "application/pdf")).toBe(true);
    expect(verifyMediaMagicBytes(Buffer.from("\x00\x00\x00\x18ftypmp42"), "video/mp4")).toBe(true);
    expect(verifyMediaMagicBytes(Buffer.from("<script>alert(1)</script>"), "image/png")).toBe(
      false,
    );

    mockCookies.set("unity_admin_session", "tok-editor");
    mockSessionRef.current = {
      userId: "u-ed",
      email: "editor@unity.test",
      role: "Content Editor",
      isAuthorizedSignatory: false,
    };

    // Spoofed MIME upload rejected
    await expect(
      uploadMediaFn({
        data: {
          filename: "fake.png",
          mimeType: "image/png",
          base64Data: Buffer.from("<html><script>alert(1)</script></html>").toString("base64"),
        },
      }),
    ).rejects.toThrow(/does not match declared MIME type/i);

    // Dangerous extension rejected even with PNG magic bytes
    await expect(
      uploadMediaFn({
        data: {
          filename: "payload.html",
          mimeType: "image/png",
          base64Data: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString(
            "base64",
          ),
        },
      }),
    ).rejects.toThrow(/Unsupported file extension/i);

    // SVG sanitizer strips script, on* handlers, javascript: URLs, foreignObject while preserving valid SVG
    const dirtySvg =
      '<svg viewBox="0 0 24 24" onload="alert(1)"><script>alert(1)</script><foreignObject><div>xss</div></foreignObject><a href="javascript:alert(2)" xlink:href="&#106;avascript:alert(3)"><path d="M0 0h24v24H0z" onclick="alert(4)"/></a></svg>';
    const cleanSvg = await sanitizeSvgMarkupAsync(dirtySvg);
    expect(cleanSvg).toContain('viewBox="0 0 24 24"');
    expect(cleanSvg).toContain('<path d="M0 0h24v24H0z"');
    expect(cleanSvg).not.toContain("<script");
    expect(cleanSvg).not.toContain("foreignObject");
    expect(cleanSvg).not.toContain("onload");
    expect(cleanSvg).not.toContain("onclick");
    expect(cleanSvg).not.toContain("javascript:");

    // uploadMediaFn writes sanitized SVG bytes to disk
    const uploaded = await uploadMediaFn({
      data: {
        filename: "logo.svg",
        mimeType: "image/svg+xml",
        base64Data: Buffer.from(dirtySvg, "utf8").toString("base64"),
      },
    });
    expect(uploaded.url).toMatch(/^\/api\/media\//);
    const savedName = decodeURIComponent((uploaded.url ?? "").replace("/api/media/", ""));
    const diskContent = readFileSync(path.join(tmpDir, "uploads", savedName), "utf8");
    expect(diskContent).not.toContain("<script");
    expect(diskContent).not.toContain("onload");
    expect(diskContent).not.toContain("foreignObject");
    expect(diskContent).toContain("<path");
  });

  it("neutralizes CSV formula injection and logs leads.export audit entry", async () => {
    expect(sanitizeCsvCell("=CMD()")).toBe('"\'=CMD()"');
    expect(sanitizeCsvCell("+1+1")).toBe('"\'+1+1"');
    expect(sanitizeCsvCell("-2+3")).toBe('"\'-2+3"');
    expect(sanitizeCsvCell("@SUM(1,1)")).toBe('"\'@SUM(1,1)"');
    expect(sanitizeCsvCell("\t=1")).toBe('"\'\t=1"');
    expect(sanitizeCsvCell("\r=1")).toBe('"\'\r=1"');
    expect(sanitizeCsvCell('Hello "Unity"')).toBe('"Hello ""Unity"""');

    mockCookies.set("unity_admin_session", "tok-lm");
    mockSessionRef.current = {
      userId: "u-lm",
      email: "lm@unity.test",
      role: "Lead Manager",
      isAuthorizedSignatory: false,
    };

    const { csv } = await exportLeadsCsvFn();
    expect(csv).toContain("\"'=CMD|'/C calc'!A0\"");
    expect(csv).toContain('"\'+EVIL()"');
    expect(csv).toContain('"\'-SUM(1,2)"');
    expect(csv).toContain('"\'@HYPERLINK(""http://evil"")"');
    expect(csv).toContain('"\'\t=1+1"');
    expect(csv).toContain('"\'\r=2+2"');
    expect(mockAuditInserts).toContainEqual(
      expect.objectContaining({
        actorUserId: "u-lm",
        action: "leads.export",
        entityType: "leads",
      }),
    );
  });

  it("enforces brute-force login rate limiting with lockout audit log and public endpoint rate limits", async () => {
    const email = `bruteforce-${Date.now()}@unity.test`;
    for (let i = 0; i < 10; i++) {
      const res = await loginAdminFn({ data: { email, password: "wrong-password" } });
      expect(res.ok).toBe(false);
    }
    const lockedRes = await loginAdminFn({ data: { email, password: "wrong-password" } });
    expect(lockedRes.ok).toBe(false);
    if (!lockedRes.ok) {
      expect(lockedRes.error).toMatch(/too many failed login attempts/i);
    }
    expect(
      mockAuditInserts.some((a) => (a as { action?: string }).action === "auth.login_lockout"),
    ).toBe(true);

    // submitChatbotLeadFn rate limit (5/10min per email)
    const cbEmail = `cb-rate-${Date.now()}@example.com`;
    for (let i = 0; i < 5; i++) {
      await expect(
        submitChatbotLeadFn({
          data: {
            name: "Alice",
            email: cbEmail,
            serviceInterest: "Database Performance",
            message: "Need help with PostgreSQL performance tuning.",
            consentGiven: true,
          },
        }),
      ).resolves.toMatchObject({ ok: true });
    }
    await expect(
      submitChatbotLeadFn({
        data: {
          name: "Alice",
          email: cbEmail,
          serviceInterest: "Database Performance",
          message: "Need help with PostgreSQL performance tuning.",
          consentGiven: true,
        },
      }),
    ).rejects.toThrow(/Too many inquiries/i);

    // submitJobApplicationFn rate limit (5/10min per email)
    const appEmail = `app-rate-${Date.now()}@example.com`;
    const pdfBase64 = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n").toString("base64");
    for (let i = 0; i < 5; i++) {
      await expect(
        submitJobApplicationFn({
          data: {
            jobId: "job-1",
            jobTitle: "Senior DBA",
            name: "Bob",
            email: appEmail,
            coverNote: "Experienced PostgreSQL administrator applying for the role.",
            resumeFilename: "resume.pdf",
            resumeMimeType: "application/pdf",
            consent: true,
            resumeBase64: pdfBase64,
          },
        }),
      ).resolves.toEqual({ ok: true });
    }
    await expect(
      submitJobApplicationFn({
        data: {
          jobId: "job-1",
          jobTitle: "Senior DBA",
          name: "Bob",
          email: appEmail,
          coverNote: "Experienced PostgreSQL administrator applying for the role.",
          resumeFilename: "resume.pdf",
          resumeMimeType: "application/pdf",
          consent: true,
          resumeBase64: pdfBase64,
        },
      }),
    ).rejects.toThrow(/Too many job applications/i);

    // submitTrainingCertificateFn rate limit (5/10min per email)
    const certEmail = `cert-rate-${Date.now()}@example.com`;
    for (let i = 0; i < 5; i++) {
      await expect(
        submitTrainingCertificateFn({
          data: {
            courseId: "course-1",
            courseTitle: "PostgreSQL Mastery",
            name: "Carol",
            email: certEmail,
            notes: "Requesting course enrollment and completion certificate.",
          },
        }),
      ).resolves.toMatchObject({ ok: true });
    }
    await expect(
      submitTrainingCertificateFn({
        data: {
          courseId: "course-1",
          courseTitle: "PostgreSQL Mastery",
          name: "Carol",
          email: certEmail,
          notes: "Requesting course enrollment and completion certificate.",
        },
      }),
    ).rejects.toThrow(/Too many certificate requests/i);

    // chat.server.ts & chatAssistantFn rate limiting (works in dev-local and DB modes)
    const visitor = `visitor-${Date.now()}`;
    for (let i = 0; i < 30; i++) {
      expect(checkChatRateLimit(visitor, 30)).toBe(true);
    }
    expect(checkChatRateLimit(visitor, 30)).toBe(false);

    // Calling chatAssistantFn with an already-exhausted visitorId returns rate-limit reply
    delete process.env["DATABASE_URL"];
    const limitedReply = await chatAssistantFn({
      data: { message: "Tell me about Unity", visitorId: visitor },
    });
    expect(limitedReply.reply).toMatch(/too many messages/i);
    process.env["DATABASE_URL"] = "postgresql://test:test@127.0.0.1:54397/unity_test";
  });

  it("enforces authentication, RBAC, and private headers on /api/proposals/:id/pdf and /api/contracts/:id/preview", async () => {
    // Unauthenticated -> 401
    const propUnauth = await serverApp.fetch(
      new Request("https://unity.test/api/proposals/prop-1001/pdf"),
      {},
      {},
    );
    expect(propUnauth.status).toBe(401);
    expect(propUnauth.headers.get("cache-control")).toBe("private, no-store");
    expect(propUnauth.headers.get("x-content-type-options")).toBe("nosniff");

    const ctrUnauth = await serverApp.fetch(
      new Request("https://unity.test/api/contracts/ctr-1001/preview"),
      {},
      {},
    );
    expect(ctrUnauth.status).toBe(401);

    // Viewer: has proposals:read but NOT crm:view_values -> 403 on proposal PDF; no contracts:read -> 403 on contract preview
    mockSessionRef.current = {
      userId: "u-v",
      email: "viewer@unity.test",
      role: "Viewer",
      isAuthorizedSignatory: false,
    };
    const propViewer = await serverApp.fetch(
      new Request("https://unity.test/api/proposals/prop-1001/pdf", {
        headers: { cookie: "unity_admin_session=tok-v" },
      }),
      {},
      {},
    );
    expect(propViewer.status).toBe(403);

    const ctrViewer = await serverApp.fetch(
      new Request("https://unity.test/api/contracts/ctr-1001/preview", {
        headers: { cookie: "unity_admin_session=tok-v" },
      }),
      {},
      {},
    );
    expect(ctrViewer.status).toBe(403);

    // Lead Manager: has proposals:read + crm:view_values -> reaches handler (404 when not found); no contracts:read -> 403
    mockSessionRef.current.role = "Lead Manager";
    const propLeadMgr = await serverApp.fetch(
      new Request("https://unity.test/api/proposals/prop-1001/pdf", {
        headers: { cookie: "unity_admin_session=tok-lm" },
      }),
      {},
      {},
    );
    expect(propLeadMgr.status).toBe(404);
    expect(propLeadMgr.headers.get("cache-control")).toBe("private, no-store");
    expect(propLeadMgr.headers.get("x-content-type-options")).toBe("nosniff");

    const ctrLeadMgr = await serverApp.fetch(
      new Request("https://unity.test/api/contracts/ctr-1001/preview", {
        headers: { cookie: "unity_admin_session=tok-lm" },
      }),
      {},
      {},
    );
    expect(ctrLeadMgr.status).toBe(403);

    // Administrator: authorized for both -> reaches handlers (404 when not found) with secure headers
    mockSessionRef.current.role = "Administrator";
    const propAdmin = await serverApp.fetch(
      new Request("https://unity.test/api/proposals/prop-1001/pdf", {
        headers: { cookie: "unity_admin_session=tok-adm" },
      }),
      {},
      {},
    );
    expect(propAdmin.status).toBe(404);
    expect(propAdmin.headers.get("cache-control")).toBe("private, no-store");
    expect(propAdmin.headers.get("x-content-type-options")).toBe("nosniff");

    const ctrAdmin = await serverApp.fetch(
      new Request("https://unity.test/api/contracts/ctr-1001/preview", {
        headers: { cookie: "unity_admin_session=tok-adm" },
      }),
      {},
      {},
    );
    expect(ctrAdmin.status).toBe(404);
    expect(ctrAdmin.headers.get("cache-control")).toBe("private, no-store");
    expect(ctrAdmin.headers.get("x-content-type-options")).toBe("nosniff");

    // Path traversal / invalid ID -> 400
    const badProp = await serverApp.fetch(
      new Request("https://unity.test/api/proposals/..%2fsecret/pdf", {
        headers: { cookie: "unity_admin_session=tok-adm" },
      }),
      {},
      {},
    );
    expect(badProp.status).toBe(400);

    const badCtr = await serverApp.fetch(
      new Request("https://unity.test/api/contracts/bad%2ftraversal/preview", {
        headers: { cookie: "unity_admin_session=tok-adm" },
      }),
      {},
      {},
    );
    expect(badCtr.status).toBe(400);
  });
});
