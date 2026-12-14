import { eq } from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import { auditLogs, siteSettings } from "../schema";
import { DEFAULT_SITE_SETTINGS, type SiteSettingsData } from "@/lib/demo-data";

export { DEFAULT_SITE_SETTINGS, type SiteSettingsData };

/** Read site settings from PostgreSQL (returning defaults if not yet customized). */
export async function getSiteSettings(db: UnityDb = getDb()): Promise<SiteSettingsData> {
  const [row] = await db.select().from(siteSettings).where(eq(siteSettings.id, "default")).limit(1);
  if (!row) return DEFAULT_SITE_SETTINGS;
  return {
    companyName: row.companyName,
    tagline: row.tagline,
    contactEmail: row.contactEmail,
    phone: row.phone,
    address: row.address,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    chatbotGreeting: row.chatbotGreeting,
    socialLinks: row.socialLinks ?? DEFAULT_SITE_SETTINGS.socialLinks,
  };
}

/** Persist site settings in PostgreSQL and write an audit log entry. */
export async function updateSiteSettings(
  input: SiteSettingsData,
  actorUserId?: string,
  db: UnityDb = getDb(),
): Promise<SiteSettingsData> {
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .insert(siteSettings)
      .values({
        id: "default",
        ...input,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: siteSettings.id,
        set: {
          ...input,
          updatedAt: now,
        },
      });

    if (actorUserId) {
      await tx.insert(auditLogs).values({
        actorUserId,
        action: "settings.update",
        entityType: "site_settings",
        entityId: "default",
      });
    }
  });
  return input;
}
