import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { hasPermission, type Permission } from "./rbac";

export type NavItemConfig = {
  id: string;
  label: string;
  href: string;
  visible: boolean;
  displayOrder: number;
  group: "header" | "mega-db" | "mega-cloud" | "mega-ai" | "mega-software" | "mega-growth";
};

export type FooterConfig = {
  companyDescription: string;
  contactEmail: string;
  phone: string;
  address: string;
  copyright: string;
  columns: Array<{
    id: string;
    heading: string;
    links: Array<{ label: string; href: string }>;
  }>;
};

export const DEFAULT_NAV_CONFIG: NavItemConfig[] = [
  { id: "nav-home", label: "Home", href: "/", visible: true, displayOrder: 1, group: "header" },
  {
    id: "nav-services",
    label: "Services",
    href: "/services",
    visible: true,
    displayOrder: 2,
    group: "header",
  },
  {
    id: "nav-cases",
    label: "Case Studies",
    href: "/case-studies",
    visible: true,
    displayOrder: 3,
    group: "header",
  },
  {
    id: "nav-insights",
    label: "Insights",
    href: "/insights",
    visible: true,
    displayOrder: 4,
    group: "header",
  },
  {
    id: "nav-about",
    label: "About",
    href: "/about",
    visible: true,
    displayOrder: 5,
    group: "header",
  },
  {
    id: "nav-training",
    label: "Training",
    href: "/training",
    visible: true,
    displayOrder: 6,
    group: "header",
  },
  {
    id: "nav-careers",
    label: "Careers",
    href: "/careers",
    visible: true,
    displayOrder: 7,
    group: "header",
  },
  {
    id: "nav-contact",
    label: "Contact",
    href: "/contact",
    visible: true,
    displayOrder: 8,
    group: "header",
  },
];

export const DEFAULT_FOOTER_CONFIG: FooterConfig = {
  companyDescription:
    "Database, cloud, AI automation, software engineering, and digital growth services built for reliable business operations.",
  contactEmail: "info@unitydatabasegroup.com",
  phone: "",
  address: "2004 State Room Dr., Stafford, VA 22554",
  copyright: "© 2026 Unity Database Group, LLC. All rights reserved.",
  columns: [
    {
      id: "col-quick",
      heading: "Quick Links",
      links: [
        { label: "Home", href: "/" },
        { label: "Services", href: "/services" },
        { label: "How We Work", href: "/how-we-work" },
        { label: "Case Studies", href: "/case-studies" },
      ],
    },
    {
      id: "col-company",
      heading: "Company",
      links: [
        { label: "About Us", href: "/about" },
        { label: "Training", href: "/training" },
        { label: "Careers", href: "/careers" },
        { label: "Insights", href: "/insights" },
        { label: "Contact", href: "/contact" },
      ],
    },
  ],
};

function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

async function requireStructureSession(permission: Permission) {
  const token = readCookie(getRequestHeader("cookie"), "unity_admin_session");
  if (!token) throw new Error("Unauthorized");
  const isDevLocal =
    process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim();
  if (isDevLocal) {
    const { verifyDevSession } = await import("./dev-local-store.server");
    const email = verifyDevSession(token);
    if (!email) throw new Error("Unauthorized");
    return { userId: "dev-admin", email, role: "Super Admin" };
  }
  const { verifySession } = await import("../db/repositories/auth.repository");
  const session = await verifySession(token);
  if (!session) throw new Error("Unauthorized");
  if (!hasPermission(session.role, permission))
    throw new Error(`Forbidden: requires ${permission}`);
  return session;
}

const NAV_SETTINGS_KEY = "site_navigation_config";
const FOOTER_SETTINGS_KEY = "site_footer_config";

export const getNavigationConfigFn = createServerFn({ method: "GET" }).handler(async () => {
  await requireStructureSession("cms:read");
  const isDevLocal =
    process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim();
  if (isDevLocal) return { ok: true, items: DEFAULT_NAV_CONFIG };
  const { eq } = await import("drizzle-orm");
  const { getDb } = await import("../db/client.server");
  const { siteSettings } = await import("../db/schema");
  const [row] = await getDb()
    .select({ navItems: siteSettings.navItems })
    .from(siteSettings)
    .where(eq(siteSettings.id, NAV_SETTINGS_KEY))
    .limit(1);
  const items =
    Array.isArray(row?.navItems) && row.navItems.length > 0
      ? (row.navItems as unknown as NavItemConfig[])
      : DEFAULT_NAV_CONFIG;
  return { ok: true, items };
});

export const saveNavigationConfigFn = createServerFn({ method: "POST" })
  .validator((data: { items: NavItemConfig[] }) => data)
  .handler(async ({ data }) => {
    await requireStructureSession("cms:publish");
    const isDevLocal =
      process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim();
    if (!isDevLocal) {
      const { getDb } = await import("../db/client.server");
      const { siteSettings } = await import("../db/schema");
      await getDb()
        .insert(siteSettings)
        .values({
          id: NAV_SETTINGS_KEY,
          navItems: data.items as unknown as { label: string; to: string }[],
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: siteSettings.id,
          set: {
            navItems: data.items as unknown as { label: string; to: string }[],
            updatedAt: new Date(),
          },
        });
    }
    const { emitCmsUpdate } = await import("./cms-events.server");
    emitCmsUpdate("content.published");
    return { ok: true, items: data.items };
  });

export const getFooterConfigFn = createServerFn({ method: "GET" }).handler(async () => {
  await requireStructureSession("cms:read");
  const isDevLocal =
    process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim();
  if (isDevLocal) return { ok: true, config: DEFAULT_FOOTER_CONFIG };
  const { eq } = await import("drizzle-orm");
  const { getDb } = await import("../db/client.server");
  const { siteSettings } = await import("../db/schema");
  const [row] = await getDb()
    .select({ navItems: siteSettings.navItems })
    .from(siteSettings)
    .where(eq(siteSettings.id, FOOTER_SETTINGS_KEY))
    .limit(1);
  const config =
    row?.navItems && !Array.isArray(row.navItems)
      ? (row.navItems as unknown as FooterConfig)
      : DEFAULT_FOOTER_CONFIG;
  return { ok: true, config };
});

export const saveFooterConfigFn = createServerFn({ method: "POST" })
  .validator((data: { config: FooterConfig }) => data)
  .handler(async ({ data }) => {
    await requireStructureSession("cms:publish");
    const isDevLocal =
      process.env["NODE_ENV"] !== "production" && !process.env["DATABASE_URL"]?.trim();
    if (!isDevLocal) {
      const { getDb } = await import("../db/client.server");
      const { siteSettings } = await import("../db/schema");
      await getDb()
        .insert(siteSettings)
        .values({
          id: FOOTER_SETTINGS_KEY,
          navItems: data.config as unknown as { label: string; to: string }[],
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: siteSettings.id,
          set: {
            navItems: data.config as unknown as { label: string; to: string }[],
            updatedAt: new Date(),
          },
        });
    }
    const { emitCmsUpdate } = await import("./cms-events.server");
    emitCmsUpdate("content.published");
    return { ok: true, config: data.config };
  });
