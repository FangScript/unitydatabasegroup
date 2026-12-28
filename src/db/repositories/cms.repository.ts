import { asc, desc, eq, isNull } from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import { hashPassword } from "./auth.repository";
import {
  adminUsers,
  auditLogs,
  blogPosts,
  caseStudies,
  certificates,
  jobApplications,
  jobPostings,
  knowledgeItems,
  leadEvents,
  leads,
  mediaAssets,
  pageDocuments,
  pages,
  partners,
  serviceCategories,
  services,
  siteSettings,
  testimonials,
  trainingCourses,
  type ServiceHeroConfig,
  type ServiceMediaConfig,
  type ServiceTechnicalConfig,
} from "../schema";
import {
  careers as defaultCareers,
  type Collection,
  type DemoRecord,
  type MediaVariantMeta,
} from "@/lib/demo-data";
import type { BuilderDocument, BuilderNode, StyleBlock } from "@/lib/builder/types";

const CAREERS_SETTINGS_KEY = "cms_careers_jobs";
const APPLICATIONS_SETTINGS_KEY = "cms_career_applications";
const MEDIA_VARIANTS_MANIFEST_KEY = "media_variants_manifest";

export type MediaVariantManifest = Record<string, MediaVariantMeta>;

async function readMediaVariantsManifest(db: UnityDb): Promise<MediaVariantManifest> {
  const [row] = await db
    .select({ navItems: siteSettings.navItems })
    .from(siteSettings)
    .where(eq(siteSettings.id, MEDIA_VARIANTS_MANIFEST_KEY))
    .limit(1);
  if (row?.navItems && typeof row.navItems === "object" && !Array.isArray(row.navItems)) {
    return row.navItems as unknown as MediaVariantManifest;
  }
  return {};
}

async function writeMediaVariantsManifest(
  manifest: MediaVariantManifest,
  db: UnityDb,
): Promise<void> {
  const now = new Date();
  await db
    .insert(siteSettings)
    .values({
      id: MEDIA_VARIANTS_MANIFEST_KEY,
      navItems: manifest as unknown as { label: string; to: string }[],
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: siteSettings.id,
      set: {
        navItems: manifest as unknown as { label: string; to: string }[],
        updatedAt: now,
      },
    });
}

async function readSettingsCollection(
  key: string,
  fallback: DemoRecord[],
  db: UnityDb,
): Promise<DemoRecord[]> {
  const [row] = await db
    .select({ navItems: siteSettings.navItems })
    .from(siteSettings)
    .where(eq(siteSettings.id, key))
    .limit(1);
  if (row && Array.isArray(row.navItems)) {
    return row.navItems as unknown as DemoRecord[];
  }
  return fallback;
}

function slugify(value: string, fallback: string): string {
  const clean = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return clean || fallback;
}

function emptyCollections(): Record<Collection, DemoRecord[]> {
  return {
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
  };
}

/**
 * Read CMS collections from PostgreSQL.
 * Public callers only receive Published content and never receive leads or admin users.
 */
export async function readAllCollections(
  options: {
    includeUnpublished?: boolean;
    includePrivate?: boolean;
    includeLeads?: boolean;
    includeUsers?: boolean;
    includeCertificates?: boolean;
    includeApplications?: boolean;
  } = {},
  db: UnityDb = getDb(),
): Promise<Record<Collection, DemoRecord[]>> {
  const { includeUnpublished = false, includePrivate = false } = options;
  const wantLeads = options.includeLeads ?? includePrivate;
  const wantUsers = options.includeUsers ?? includePrivate;
  const wantCerts = options.includeCertificates ?? includePrivate;
  const wantApps = options.includeApplications ?? false;
  const result = emptyCollections();

  const [
    pageRows,
    serviceRows,
    testimonialRows,
    partnerRows,
    caseRows,
    blogRows,
    mediaRows,
    knowledgeRows,
    trainingRows,
    jobRows,
    legacyCareerList,
    mediaVariantsManifest,
  ] = await Promise.all([
    includeUnpublished
      ? db.select().from(pages).orderBy(asc(pages.id))
      : db.select().from(pages).where(eq(pages.status, "Published")).orderBy(asc(pages.id)),
    includeUnpublished
      ? db.select().from(services).orderBy(asc(services.createdAt))
      : db
          .select()
          .from(services)
          .where(eq(services.status, "Published"))
          .orderBy(asc(services.createdAt)),
    includeUnpublished
      ? db.select().from(testimonials).orderBy(asc(testimonials.createdAt))
      : db
          .select()
          .from(testimonials)
          .where(eq(testimonials.status, "Published"))
          .orderBy(asc(testimonials.createdAt)),
    includeUnpublished
      ? db.select().from(partners).orderBy(asc(partners.id))
      : db
          .select()
          .from(partners)
          .where(eq(partners.status, "Published"))
          .orderBy(asc(partners.id)),
    includeUnpublished
      ? db.select().from(caseStudies).orderBy(desc(caseStudies.createdAt))
      : db
          .select()
          .from(caseStudies)
          .where(eq(caseStudies.status, "Published"))
          .orderBy(desc(caseStudies.createdAt)),
    includeUnpublished
      ? db.select().from(blogPosts).orderBy(desc(blogPosts.createdAt))
      : db
          .select()
          .from(blogPosts)
          .where(eq(blogPosts.status, "Published"))
          .orderBy(desc(blogPosts.createdAt)),
    includeUnpublished
      ? db.select().from(mediaAssets).orderBy(asc(mediaAssets.id))
      : db
          .select()
          .from(mediaAssets)
          .where(eq(mediaAssets.status, "Published"))
          .orderBy(asc(mediaAssets.id)),
    includeUnpublished
      ? db.select().from(knowledgeItems).orderBy(asc(knowledgeItems.createdAt))
      : db
          .select()
          .from(knowledgeItems)
          .where(eq(knowledgeItems.status, "Published"))
          .orderBy(asc(knowledgeItems.createdAt)),
    includeUnpublished
      ? db.select().from(trainingCourses).orderBy(desc(trainingCourses.createdAt))
      : db
          .select()
          .from(trainingCourses)
          .where(eq(trainingCourses.status, "Published"))
          .orderBy(desc(trainingCourses.createdAt)),
    includeUnpublished
      ? db.select().from(jobPostings).orderBy(desc(jobPostings.createdAt))
      : db
          .select()
          .from(jobPostings)
          .where(eq(jobPostings.status, "Published"))
          .orderBy(desc(jobPostings.createdAt)),
    readSettingsCollection(CAREERS_SETTINGS_KEY, defaultCareers, db),
    readMediaVariantsManifest(db),
  ]);

  result.trainings = trainingRows.map((r) => ({
    id: r.id,
    title: r.title,
    subtitle: r.subtitle,
    category: r.category,
    status: r.status,
    content: r.description,
    date: r.displayDate,
    image: r.image,
    email: "",
    role: r.duration,
    source: r.deliveryMethod,
  }));

  if (jobRows.length > 0) {
    result.careers = jobRows.map((r) => ({
      id: r.id,
      title: r.title,
      subtitle: r.subtitle,
      category: r.category,
      status: r.status,
      content: r.content,
      date: r.displayDate,
      image: r.image,
      email: "",
      role: r.roleType,
      source: r.location,
    }));
  } else {
    result.careers = legacyCareerList.filter((r) => includeUnpublished || r.status === "Published");
  }

  result.pages = pageRows.map((r) => ({
    id: r.id,
    title: r.title,
    subtitle: r.slug,
    category: "",
    status: r.status,
    content: r.content,
    date: r.displayDate,
    image: r.image,
    email: "",
    role: "",
    source: "",
  }));

  result.services = serviceRows.map((r) => ({
    id: r.id,
    title: r.title,
    subtitle: r.subtitle,
    category: r.category,
    status: r.status,
    content: r.description,
    date: r.displayDate,
    image: r.image,
    email: "",
    role: "",
    source: "",
  }));

  result.testimonials = testimonialRows.map((r) => ({
    id: r.id,
    title: r.authorName,
    subtitle: r.authorTitle,
    category: r.company,
    status: r.status,
    content: r.quote,
    date: r.displayDate,
    image: r.avatar,
    email: "",
    role: "",
    source: "",
  }));

  result.partners = partnerRows.map((r) => ({
    id: r.id,
    title: r.name,
    subtitle: "",
    category: r.category,
    status: r.status,
    content: r.description,
    date: r.displayDate,
    image: "",
    email: "",
    role: "",
    source: "",
  }));

  result["case-studies"] = caseRows.map((r) => ({
    id: r.id,
    title: r.title,
    subtitle: r.subtitle,
    category: r.category,
    status: r.status,
    content: r.content,
    date: r.displayDate,
    image: r.image,
    email: "",
    role: "",
    source: "",
  }));

  result["blog-posts"] = blogRows.map((r) => ({
    id: r.id,
    title: r.title,
    subtitle: r.subtitle,
    category: r.category,
    status: r.status,
    content: r.content,
    date: r.displayDate,
    image: r.image,
    email: "",
    role: r.author,
    source: "",
  }));

  result.media = mediaRows.map((r) => {
    const variants = mediaVariantsManifest[r.id] ?? mediaVariantsManifest[r.urlOrKey];
    return {
      id: r.id,
      title: r.title,
      subtitle: r.filename,
      category: r.category,
      status: r.status,
      content: r.altText,
      date: r.displayDate,
      image: r.urlOrKey,
      email: "",
      role: r.width && r.height ? `${r.width}x${r.height}` : r.folder,
      source: r.folder,
      ...(variants ? { mediaVariants: variants } : {}),
    };
  });

  result.knowledge = knowledgeRows.map((r) => ({
    id: r.id,
    title: r.question,
    subtitle: "",
    category: r.category,
    status: r.status,
    content: r.answer,
    date: r.displayDate,
    image: "",
    email: "",
    role: "",
    source: "",
  }));

  if (wantLeads || wantUsers || wantCerts || wantApps) {
    const [leadRows, userRows, certRows, dbAppRows, legacyAppRows] = await Promise.all([
      wantLeads
        ? db
            .select()
            .from(leads)
            .where(isNull(leads.archivedAt))
            .orderBy(desc(leads.createdAt))
            .limit(100)
        : Promise.resolve([]),
      wantUsers
        ? db.select().from(adminUsers).orderBy(asc(adminUsers.createdAt))
        : Promise.resolve([]),
      wantCerts
        ? db.select().from(certificates).orderBy(desc(certificates.createdAt))
        : Promise.resolve([]),
      wantApps
        ? db.select().from(jobApplications).orderBy(desc(jobApplications.createdAt))
        : Promise.resolve([]),
      wantApps ? readSettingsCollection(APPLICATIONS_SETTINGS_KEY, [], db) : Promise.resolve([]),
    ]);

    result.certificates = certRows.map((r) => ({
      id: r.id,
      title: r.recipientName,
      subtitle: r.courseTitle,
      category: r.certificateCode,
      status: r.status,
      content: r.notes,
      date: r.displayDate,
      image: "",
      email: r.recipientEmail,
      role: r.courseId,
      source: r.revokedReason,
    }));

    if (dbAppRows.length > 0) {
      result.applications = dbAppRows.map((r) => ({
        id: r.id,
        title: r.candidateName,
        subtitle: r.jobTitle,
        category: r.resumeFilename,
        status: r.status,
        content: r.coverNote,
        date: r.displayDate,
        image: r.resumeUrl,
        email: r.candidateEmail,
        role: r.jobId,
        source: r.phoneOrRole,
        ...(r.aiScore != null ? { aiScore: r.aiScore } : {}),
        ...(r.aiReason ? { aiReason: r.aiReason } : {}),
      }));
    } else {
      result.applications = options.includeApplications ? legacyAppRows : [];
    }

    result.leads = leadRows.map((r) => ({
      id: r.id,
      title: r.name,
      subtitle: r.company,
      category: r.serviceInterest,
      status: r.status,
      content: r.message,
      date: r.displayDate,
      image: "",
      email: r.email,
      role: r.phoneOrRole,
      source: r.source,
    }));

    result.users = userRows.map((r) => ({
      id: r.id,
      title: r.name,
      subtitle: r.department,
      category: "",
      status: r.status,
      content: "",
      date: r.displayDate,
      image: "",
      email: r.email,
      role: r.role,
      source: "",
    }));
  }

  return result;
}

/** Upsert a CMS record inside a PostgreSQL transaction and record an audit log entry. */
export async function upsertRecord(
  collection: Collection,
  item: DemoRecord & { password?: string; scheduledAt?: string },
  actorUserId?: string,
  db: UnityDb = getDb(),
): Promise<void> {
  const now = new Date();
  const scheduledDate = item.scheduledAt ? new Date(item.scheduledAt) : null;
  await db.transaction(async (tx) => {
    switch (collection) {
      case "pages": {
        const slug = item.subtitle.trim() || `/${slugify(item.title, item.id)}`;
        await tx
          .insert(pages)
          .values({
            id: item.id,
            slug,
            title: item.title,
            status: item.status || "Published",
            content: item.content,
            image: item.image,
            displayDate: item.date,
            scheduledAt: scheduledDate,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: pages.id,
            set: {
              slug,
              title: item.title,
              status: item.status || "Published",
              content: item.content,
              image: item.image,
              displayDate: item.date,
              scheduledAt: scheduledDate,
              updatedAt: now,
            },
          });
        break;
      }
      case "services": {
        const slug = slugify(item.id || item.title, item.id);
        await tx
          .insert(services)
          .values({
            id: item.id,
            slug,
            title: item.title,
            subtitle: item.subtitle,
            category: item.category,
            status: item.status || "Published",
            description: item.content,
            image: item.image,
            displayDate: item.date,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: services.id,
            set: {
              slug,
              title: item.title,
              subtitle: item.subtitle,
              category: item.category,
              status: item.status || "Published",
              description: item.content,
              image: item.image,
              displayDate: item.date,
              updatedAt: now,
            },
          });
        break;
      }
      case "case-studies": {
        const slug = slugify(item.id || item.title, item.id);
        await tx
          .insert(caseStudies)
          .values({
            id: item.id,
            slug,
            title: item.title,
            subtitle: item.subtitle,
            category: item.category,
            status: item.status || "Published",
            content: item.content,
            image: item.image,
            displayDate: item.date,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: caseStudies.id,
            set: {
              slug,
              title: item.title,
              subtitle: item.subtitle,
              category: item.category,
              status: item.status || "Published",
              content: item.content,
              image: item.image,
              displayDate: item.date,
              updatedAt: now,
            },
          });
        break;
      }
      case "blog-posts": {
        const slug = slugify(item.id || item.title, item.id);
        await tx
          .insert(blogPosts)
          .values({
            id: item.id,
            slug,
            title: item.title,
            subtitle: item.subtitle,
            category: item.category,
            author: item.role,
            status: item.status || "Published",
            content: item.content,
            image: item.image,
            displayDate: item.date,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: blogPosts.id,
            set: {
              slug,
              title: item.title,
              subtitle: item.subtitle,
              category: item.category,
              author: item.role,
              status: item.status || "Published",
              content: item.content,
              image: item.image,
              displayDate: item.date,
              updatedAt: now,
            },
          });
        break;
      }
      case "knowledge": {
        const slug = slugify(item.id || item.title, item.id);
        await tx
          .insert(knowledgeItems)
          .values({
            id: item.id,
            slug,
            question: item.title,
            answer: item.content,
            category: item.category,
            status: item.status || "Published",
            displayDate: item.date,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: knowledgeItems.id,
            set: {
              slug,
              question: item.title,
              answer: item.content,
              category: item.category,
              status: item.status || "Published",
              displayDate: item.date,
              updatedAt: now,
            },
          });
        break;
      }
      case "testimonials": {
        await tx
          .insert(testimonials)
          .values({
            id: item.id,
            authorName: item.title,
            authorTitle: item.subtitle,
            company: item.category,
            quote: item.content,
            avatar: item.image,
            status: item.status || "Published",
            displayDate: item.date,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: testimonials.id,
            set: {
              authorName: item.title,
              authorTitle: item.subtitle,
              company: item.category,
              quote: item.content,
              avatar: item.image,
              status: item.status || "Published",
              displayDate: item.date,
              updatedAt: now,
            },
          });
        break;
      }
      case "partners": {
        await tx
          .insert(partners)
          .values({
            id: item.id,
            name: item.title,
            category: item.category,
            description: item.content,
            status: item.status || "Published",
            displayDate: item.date,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: partners.id,
            set: {
              name: item.title,
              category: item.category,
              description: item.content,
              status: item.status || "Published",
              displayDate: item.date,
              updatedAt: now,
            },
          });
        break;
      }
      case "media": {
        await tx
          .insert(mediaAssets)
          .values({
            id: item.id,
            title: item.title,
            filename: item.subtitle,
            category: item.category || "Image",
            urlOrKey: item.image,
            status: item.status || "Published",
            displayDate: item.date,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: mediaAssets.id,
            set: {
              title: item.title,
              filename: item.subtitle,
              category: item.category || "Image",
              urlOrKey: item.image,
              status: item.status || "Published",
              displayDate: item.date,
              updatedAt: now,
            },
          });
        break;
      }
      case "leads": {
        await tx
          .insert(leads)
          .values({
            id: item.id,
            name: item.title,
            company: item.subtitle,
            serviceInterest: item.category,
            email: item.email,
            phoneOrRole: item.role,
            source: item.source || "Website Form",
            status: item.status || "New",
            message: item.content,
            displayDate: item.date,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: leads.id,
            set: {
              name: item.title,
              company: item.subtitle,
              serviceInterest: item.category,
              email: item.email,
              phoneOrRole: item.role,
              source: item.source || "Website Form",
              status: item.status || "New",
              message: item.content,
              displayDate: item.date,
              updatedAt: now,
            },
          });
        await tx.insert(leadEvents).values({
          leadId: item.id,
          eventType: actorUserId ? "admin_updated" : "submitted",
          note: `Status: ${item.status || "New"}`,
        });
        break;
      }
      case "users": {
        const normalizedEmail = item.email.trim().toLowerCase();
        const passwordHash =
          item.password && item.password.length >= 8 ? hashPassword(item.password) : undefined;
        await tx
          .insert(adminUsers)
          .values({
            id: item.id,
            name: item.title,
            email: normalizedEmail,
            role: item.role || "Editor",
            department: item.subtitle,
            status: item.status || "Active",
            ...(passwordHash ? { passwordHash } : {}),
            displayDate: item.date,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: adminUsers.id,
            set: {
              name: item.title,
              email: normalizedEmail,
              role: item.role || "Editor",
              department: item.subtitle,
              status: item.status || "Active",
              ...(passwordHash ? { passwordHash } : {}),
              displayDate: item.date,
              updatedAt: now,
            },
          });
        break;
      }
      case "trainings": {
        await tx
          .insert(trainingCourses)
          .values({
            id: item.id,
            slug: slugify(item.title, item.id),
            title: item.title,
            subtitle: item.subtitle,
            category: item.category || "Training",
            status: item.status || "Published",
            description: item.content,
            image: item.image,
            displayDate: item.date,
            duration: item.role,
            deliveryMethod: item.source,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: trainingCourses.id,
            set: {
              slug: slugify(item.title, item.id),
              title: item.title,
              subtitle: item.subtitle,
              category: item.category || "Training",
              status: item.status || "Published",
              description: item.content,
              image: item.image,
              displayDate: item.date,
              duration: item.role,
              deliveryMethod: item.source,
              updatedAt: now,
            },
          });
        break;
      }
      case "certificates": {
        const code = (item.category || `UDG-CERT-${new Date().getFullYear()}-${item.id.slice(-4)}`)
          .trim()
          .toUpperCase();
        const isIssued = item.status === "Issued" || item.status === "Active";
        const isRevoked = item.status === "Revoked";
        await tx
          .insert(certificates)
          .values({
            id: item.id,
            certificateCode: code,
            recipientName: item.title,
            recipientEmail: item.email,
            courseId: item.role,
            courseTitle: item.subtitle,
            status: item.status || "Pending",
            notes: item.content,
            displayDate: item.date,
            issuedAt: isIssued ? now : null,
            revokedAt: isRevoked ? now : null,
            revokedReason: isRevoked ? item.source : "",
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: certificates.id,
            set: {
              certificateCode: code,
              recipientName: item.title,
              recipientEmail: item.email,
              courseId: item.role,
              courseTitle: item.subtitle,
              status: item.status || "Pending",
              notes: item.content,
              displayDate: item.date,
              ...(isIssued ? { issuedAt: now, revokedAt: null, revokedReason: "" } : {}),
              ...(isRevoked ? { revokedAt: now, revokedReason: item.source } : {}),
              updatedAt: now,
            },
          });
        break;
      }
      case "careers": {
        await tx
          .insert(jobPostings)
          .values({
            id: item.id,
            title: item.title,
            subtitle: item.subtitle,
            category: item.category,
            status: item.status || "Published",
            content: item.content,
            image: item.image,
            displayDate: item.date,
            roleType: item.role,
            location: item.source,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: jobPostings.id,
            set: {
              title: item.title,
              subtitle: item.subtitle,
              category: item.category,
              status: item.status || "Published",
              content: item.content,
              image: item.image,
              displayDate: item.date,
              roleType: item.role,
              location: item.source,
              updatedAt: now,
            },
          });
        break;
      }
      case "applications": {
        await tx
          .insert(jobApplications)
          .values({
            id: item.id,
            jobId: item.role,
            jobTitle: item.subtitle,
            candidateName: item.title,
            candidateEmail: item.email,
            phoneOrRole: item.source,
            resumeFilename: item.category,
            resumeUrl: item.image,
            coverNote: item.content,
            status: item.status || "New",
            aiScore: typeof item.aiScore === "number" ? item.aiScore : null,
            aiReason: typeof item.aiReason === "string" ? item.aiReason : "",
            displayDate: item.date,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: jobApplications.id,
            set: {
              jobId: item.role,
              jobTitle: item.subtitle,
              candidateName: item.title,
              candidateEmail: item.email,
              phoneOrRole: item.source,
              resumeFilename: item.category,
              resumeUrl: item.image,
              coverNote: item.content,
              status: item.status || "New",
              aiScore: typeof item.aiScore === "number" ? item.aiScore : null,
              aiReason: typeof item.aiReason === "string" ? item.aiReason : "",
              displayDate: item.date,
              updatedAt: now,
            },
          });
        break;
      }
    }

    if (actorUserId) {
      await tx.insert(auditLogs).values({
        actorUserId,
        action: "cms.upsert",
        entityType: collection,
        entityId: item.id,
        metadata: { status: item.status },
      });
    }
  });
}

/** Delete a CMS record inside a PostgreSQL transaction and log the action. */
export async function deleteRecord(
  collection: Collection,
  id: string,
  actorUserId?: string,
  db: UnityDb = getDb(),
): Promise<void> {
  await db.transaction(async (tx) => {
    switch (collection) {
      case "pages":
        await tx.delete(pages).where(eq(pages.id, id));
        break;
      case "services":
        await tx.delete(services).where(eq(services.id, id));
        break;
      case "case-studies":
        await tx.delete(caseStudies).where(eq(caseStudies.id, id));
        break;
      case "blog-posts":
        await tx.delete(blogPosts).where(eq(blogPosts.id, id));
        break;
      case "knowledge":
        await tx.delete(knowledgeItems).where(eq(knowledgeItems.id, id));
        break;
      case "testimonials":
        await tx.delete(testimonials).where(eq(testimonials.id, id));
        break;
      case "partners":
        await tx.delete(partners).where(eq(partners.id, id));
        break;
      case "media":
        await tx.delete(mediaAssets).where(eq(mediaAssets.id, id));
        break;
      case "leads":
        await tx.delete(leads).where(eq(leads.id, id));
        break;
      case "users":
        await tx.delete(adminUsers).where(eq(adminUsers.id, id));
        break;
      case "trainings":
        await tx.delete(trainingCourses).where(eq(trainingCourses.id, id));
        break;
      case "certificates":
        await tx.delete(certificates).where(eq(certificates.id, id));
        break;
      case "careers":
        await tx.delete(jobPostings).where(eq(jobPostings.id, id));
        break;
      case "applications":
        await tx.delete(jobApplications).where(eq(jobApplications.id, id));
        break;
    }

    if (actorUserId) {
      await tx.insert(auditLogs).values({
        actorUserId,
        action: "cms.delete",
        entityType: collection,
        entityId: id,
      });
    }
  });
}

export type PublicCertificateVerification = {
  certificateCode: string;
  recipientName: string;
  courseTitle: string;
  status: string;
  issuedDate: string;
  revokedReason: string;
};

/** Public, privacy-safe lookup for verifying a certificate code (never exposes email or notes). */
export async function findPublicCertificateByCode(
  code: string,
  db: UnityDb = getDb(),
): Promise<PublicCertificateVerification | null> {
  const normalized = code.trim().toUpperCase();
  if (!normalized || normalized.length > 64) return null;
  const [row] = await db
    .select({
      certificateCode: certificates.certificateCode,
      recipientName: certificates.recipientName,
      courseTitle: certificates.courseTitle,
      status: certificates.status,
      displayDate: certificates.displayDate,
      revokedReason: certificates.revokedReason,
    })
    .from(certificates)
    .where(eq(certificates.certificateCode, normalized))
    .limit(1);
  if (!row) return null;
  return {
    certificateCode: row.certificateCode,
    recipientName: row.recipientName,
    courseTitle: row.courseTitle,
    status: row.status,
    issuedDate: row.displayDate,
    revokedReason: row.status === "Revoked" ? row.revokedReason : "",
  };
}

// ============================================================================
// Media Library Lifecycle: Usage Scan, Variants, In-Place Replace, Safe Delete
// ============================================================================

export type MediaUsageReference = {
  table: string;
  recordId: string;
  label: string;
  field: string;
};

function buildCandidateMatcher(candidates: string[]) {
  const exactSet = new Set<string>();
  const urlSubstrings: string[] = [];
  for (const raw of candidates) {
    const val = raw.trim();
    if (!val) continue;
    exactSet.add(val);
    if (val.startsWith("/") || val.startsWith("http://") || val.startsWith("https://")) {
      urlSubstrings.push(val);
    }
  }
  return {
    exactSet,
    urlSubstrings,
    matchesValue(value: string | null | undefined): boolean {
      const trimmed = (value ?? "").trim();
      if (!trimmed) return false;
      if (exactSet.has(trimmed)) return true;
      return urlSubstrings.some((u) => trimmed.includes(u));
    },
    matchesRichText(value: string | null | undefined): boolean {
      const trimmed = value ?? "";
      if (!trimmed) return false;
      return urlSubstrings.some((u) => trimmed.includes(u));
    },
  };
}

function scanBuilderTreeForMedia(
  nodes: BuilderNode[] | undefined,
  matcher: ReturnType<typeof buildCandidateMatcher>,
  treeKind: "draftTree" | "publishedTree",
  pageId: string,
  pageTitle: string,
  out: MediaUsageReference[],
) {
  if (!Array.isArray(nodes)) return;
  for (const node of nodes) {
    for (const propKey of ["src", "image", "imageSrc", "poster"] as const) {
      const v = node.props?.[propKey];
      if (typeof v === "string" && matcher.matchesValue(v)) {
        out.push({
          table: "page_documents",
          recordId: pageId,
          label: `Visual Builder: ${pageTitle || pageId} (${treeKind})`,
          field: `${treeKind}.node[${node.id}].props.${propKey}`,
        });
      }
    }
    for (const vp of ["desktop", "tablet", "mobile"] as const) {
      const bg = node.styles?.[vp]?.backgroundImage;
      if (typeof bg === "string" && matcher.matchesValue(bg)) {
        out.push({
          table: "page_documents",
          recordId: pageId,
          label: `Visual Builder: ${pageTitle || pageId} (${treeKind})`,
          field: `${treeKind}.node[${node.id}].styles.${vp}.backgroundImage`,
        });
      }
    }
    if (Array.isArray(node.children) && node.children.length > 0) {
      scanBuilderTreeForMedia(node.children, matcher, treeKind, pageId, pageTitle, out);
    }
  }
}

function scrubBuilderTreeMedia(
  nodes: BuilderNode[],
  matcher: ReturnType<typeof buildCandidateMatcher>,
): { nodes: BuilderNode[]; changed: boolean } {
  let changed = false;
  const next = nodes.map((node) => {
    let nextProps = node.props;
    let propsChanged = false;
    for (const propKey of ["src", "image", "imageSrc", "poster"] as const) {
      const v = node.props?.[propKey];
      if (typeof v === "string" && matcher.matchesValue(v)) {
        if (!propsChanged) {
          nextProps = { ...node.props };
          propsChanged = true;
        }
        nextProps[propKey] = "";
        changed = true;
      }
    }

    let nextStyles = node.styles;
    let stylesChanged = false;
    if (node.styles) {
      for (const vp of ["desktop", "tablet", "mobile"] as const) {
        const block = node.styles[vp];
        if (block?.backgroundImage && matcher.matchesValue(block.backgroundImage)) {
          if (!stylesChanged || !nextStyles) {
            nextStyles = { ...node.styles };
            stylesChanged = true;
          }
          const updatedBlock: StyleBlock = { ...block, backgroundImage: "" };
          nextStyles[vp] = updatedBlock;
          changed = true;
        }
      }
    }

    let nextChildren = node.children;
    if (Array.isArray(node.children) && node.children.length > 0) {
      const childRes = scrubBuilderTreeMedia(node.children, matcher);
      if (childRes.changed) {
        nextChildren = childRes.nodes;
        changed = true;
      }
    }

    if (!propsChanged && !stylesChanged && nextChildren === node.children) {
      return node;
    }
    return {
      ...node,
      props: nextProps,
      ...(nextStyles ? { styles: nextStyles } : {}),
      ...(nextChildren ? { children: nextChildren } : {}),
    };
  });
  return { nodes: next, changed };
}

function scrubJsonValue(
  value: unknown,
  matcher: ReturnType<typeof buildCandidateMatcher>,
): { value: unknown; changed: boolean } {
  if (typeof value === "string") {
    if (matcher.matchesValue(value)) {
      return { value: "", changed: true };
    }
    return { value, changed: false };
  }
  if (Array.isArray(value)) {
    let anyChanged = false;
    const next = value.map((item) => {
      const res = scrubJsonValue(item, matcher);
      if (res.changed) anyChanged = true;
      return res.value;
    });
    return { value: anyChanged ? next : value, changed: anyChanged };
  }
  if (value && typeof value === "object") {
    let anyChanged = false;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const res = scrubJsonValue(v, matcher);
      if (res.changed) anyChanged = true;
      out[k] = res.value;
    }
    return { value: anyChanged ? out : value, changed: anyChanged };
  }
  return { value, changed: false };
}

function collectJsonMediaMatches(
  value: unknown,
  matcher: ReturnType<typeof buildCandidateMatcher>,
  pathPrefix: string,
  out: string[],
) {
  if (typeof value === "string") {
    if (matcher.matchesValue(value)) out.push(pathPrefix);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, idx) =>
      collectJsonMediaMatches(item, matcher, `${pathPrefix}[${idx}]`, out),
    );
    return;
  }
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      collectJsonMediaMatches(v, matcher, `${pathPrefix}.${k}`, out);
    }
  }
}

/**
 * Scan all CMS content tables, structured service/category media fields,
 * Visual Builder trees, and site settings (homepage/nav/footer) for active references.
 */
export async function scanMediaUsageReferences(
  target: { id?: string; urlOrKey?: string; extraUrls?: string[] },
  db: UnityDb = getDb(),
): Promise<MediaUsageReference[]> {
  const manifest = await readMediaVariantsManifest(db);
  const candidates: string[] = [];
  if (target.id) {
    candidates.push(target.id);
    const v = manifest[target.id];
    if (v) {
      candidates.push(v.webpUrl, v.mobileUrl);
    }
  }
  if (target.urlOrKey) {
    candidates.push(target.urlOrKey);
    const v = manifest[target.urlOrKey];
    if (v) {
      candidates.push(v.webpUrl, v.mobileUrl);
    }
  }
  if (target.extraUrls) candidates.push(...target.extraUrls);

  const matcher = buildCandidateMatcher(candidates);
  if (matcher.exactSet.size === 0) return [];

  const [
    pageRows,
    serviceRows,
    categoryRows,
    caseRows,
    blogRows,
    testimonialRows,
    docRows,
    settingsRows,
  ] = await Promise.all([
    db.select().from(pages),
    db.select().from(services),
    db.select().from(serviceCategories),
    db.select().from(caseStudies),
    db.select().from(blogPosts),
    db.select().from(testimonials),
    db.select().from(pageDocuments),
    db.select().from(siteSettings),
  ]);

  const pageTitleById = new Map(pageRows.map((p) => [p.id, p.title || p.slug]));
  const refs: MediaUsageReference[] = [];

  for (const p of pageRows) {
    if (matcher.matchesValue(p.image)) {
      refs.push({
        table: "pages",
        recordId: p.id,
        label: `Page: ${p.title} (${p.slug})`,
        field: "image",
      });
    }
    if (matcher.matchesValue(p.ogImage)) {
      refs.push({
        table: "pages",
        recordId: p.id,
        label: `Page: ${p.title} (${p.slug})`,
        field: "ogImage",
      });
    }
    if (matcher.matchesRichText(p.content)) {
      refs.push({
        table: "pages",
        recordId: p.id,
        label: `Page: ${p.title} (${p.slug})`,
        field: "content",
      });
    }
  }

  for (const s of serviceRows) {
    if (matcher.matchesValue(s.image)) {
      refs.push({
        table: "services",
        recordId: s.id,
        label: `Service: ${s.title}`,
        field: "image",
      });
    }
    if (matcher.matchesValue(s.ogImage)) {
      refs.push({
        table: "services",
        recordId: s.id,
        label: `Service: ${s.title}`,
        field: "ogImage",
      });
    }
    const heroFields: Array<[keyof ServiceHeroConfig, string | undefined]> = [
      ["heroImage", s.heroConfig?.heroImage],
      ["mobileImage", s.heroConfig?.mobileImage],
    ];
    for (const [k, val] of heroFields) {
      if (matcher.matchesValue(val)) {
        refs.push({
          table: "services",
          recordId: s.id,
          label: `Service: ${s.title}`,
          field: `heroConfig.${k}`,
        });
      }
    }
    const mediaFields: Array<[keyof ServiceMediaConfig, string | undefined]> = [
      ["heroIllustration", s.mediaConfig?.heroIllustration],
      ["cardIllustration", s.mediaConfig?.cardIllustration],
      ["mobileVariant", s.mediaConfig?.mobileVariant],
      ["socialImage", s.mediaConfig?.socialImage],
    ];
    for (const [k, val] of mediaFields) {
      if (matcher.matchesValue(val)) {
        refs.push({
          table: "services",
          recordId: s.id,
          label: `Service: ${s.title}`,
          field: `mediaConfig.${k}`,
        });
      }
    }
    for (const [idx, val] of (s.mediaConfig?.supportingImages ?? []).entries()) {
      if (matcher.matchesValue(val)) {
        refs.push({
          table: "services",
          recordId: s.id,
          label: `Service: ${s.title}`,
          field: `mediaConfig.supportingImages[${idx}]`,
        });
      }
    }
    for (const [idx, val] of (s.mediaConfig?.workflowDiagrams ?? []).entries()) {
      if (matcher.matchesValue(val)) {
        refs.push({
          table: "services",
          recordId: s.id,
          label: `Service: ${s.title}`,
          field: `mediaConfig.workflowDiagrams[${idx}]`,
        });
      }
    }
    if (matcher.matchesValue(s.technicalConfig?.architectureDiagram)) {
      refs.push({
        table: "services",
        recordId: s.id,
        label: `Service: ${s.title}`,
        field: "technicalConfig.architectureDiagram",
      });
    }
  }

  for (const c of categoryRows) {
    if (matcher.matchesValue(c.illustration)) {
      refs.push({
        table: "service_categories",
        recordId: c.id,
        label: `Service Division: ${c.name}`,
        field: "illustration",
      });
    }
    if (matcher.matchesValue(c.heroImage)) {
      refs.push({
        table: "service_categories",
        recordId: c.id,
        label: `Service Division: ${c.name}`,
        field: "heroImage",
      });
    }
  }

  for (const cs of caseRows) {
    if (matcher.matchesValue(cs.image)) {
      refs.push({
        table: "case_studies",
        recordId: cs.id,
        label: `Case Study: ${cs.title}`,
        field: "image",
      });
    }
    if (matcher.matchesRichText(cs.content)) {
      refs.push({
        table: "case_studies",
        recordId: cs.id,
        label: `Case Study: ${cs.title}`,
        field: "content",
      });
    }
  }

  for (const bp of blogRows) {
    if (matcher.matchesValue(bp.image)) {
      refs.push({
        table: "blog_posts",
        recordId: bp.id,
        label: `Insight: ${bp.title}`,
        field: "image",
      });
    }
    if (matcher.matchesRichText(bp.content)) {
      refs.push({
        table: "blog_posts",
        recordId: bp.id,
        label: `Insight: ${bp.title}`,
        field: "content",
      });
    }
  }

  for (const t of testimonialRows) {
    if (matcher.matchesValue(t.avatar)) {
      refs.push({
        table: "testimonials",
        recordId: t.id,
        label: `Testimonial: ${t.authorName}`,
        field: "avatar",
      });
    }
  }

  for (const d of docRows) {
    const title = pageTitleById.get(d.pageId) ?? d.pageId;
    scanBuilderTreeForMedia(d.draftTree?.children, matcher, "draftTree", d.pageId, title, refs);
    scanBuilderTreeForMedia(
      d.publishedTree?.children,
      matcher,
      "publishedTree",
      d.pageId,
      title,
      refs,
    );
  }

  for (const st of settingsRows) {
    if (st.id === MEDIA_VARIANTS_MANIFEST_KEY) continue;
    const jsonFields: string[] = [];
    collectJsonMediaMatches(st.navItems, matcher, "navItems", jsonFields);
    collectJsonMediaMatches(st.socialLinks, matcher, "socialLinks", jsonFields);
    const label = st.id.startsWith("homepage_")
      ? `Homepage Settings (${st.id})`
      : st.id.startsWith("site_navigation_")
        ? `Navigation Settings (${st.id})`
        : st.id.startsWith("site_footer_")
          ? `Footer Settings (${st.id})`
          : `Site Settings (${st.id})`;
    for (const f of jsonFields) {
      refs.push({
        table: "site_settings",
        recordId: st.id,
        label,
        field: f,
      });
    }
  }

  return refs;
}

export async function saveMediaAssetWithVariants(
  input: {
    id: string;
    title: string;
    filename: string;
    category: string;
    urlOrKey: string;
    altText: string;
    folder: string;
    mimeType: string;
    fileSize: number;
    width: number | null;
    height: number | null;
    displayDate: string;
    variants?: MediaVariantMeta | undefined;
  },
  actorUserId?: string,
  db: UnityDb = getDb(),
): Promise<void> {
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.insert(mediaAssets).values({
      id: input.id,
      title: input.title,
      filename: input.filename,
      category: input.category,
      urlOrKey: input.urlOrKey,
      altText: input.altText,
      folder: input.folder || "General",
      mimeType: input.mimeType,
      fileSize: input.fileSize,
      width: input.width,
      height: input.height,
      status: "Published",
      displayDate: input.displayDate,
      updatedAt: now,
    });

    if (input.variants) {
      const manifest = await readMediaVariantsManifest(tx as unknown as UnityDb);
      manifest[input.id] = input.variants;
      manifest[input.urlOrKey] = input.variants;
      await writeMediaVariantsManifest(manifest, tx as unknown as UnityDb);
    }

    if (actorUserId) {
      await tx.insert(auditLogs).values({
        actorUserId,
        action: "media.uploaded",
        entityType: "media",
        entityId: input.id,
        metadata: {
          url: input.urlOrKey,
          hasVariants: Boolean(input.variants),
        },
      });
    }
  });
}

export async function replaceMediaAssetInDb(
  input: {
    id: string;
    title?: string;
    filename: string;
    category: string;
    altText?: string;
    folder?: string;
    mimeType: string;
    fileSize: number;
    width: number | null;
    height: number | null;
    displayDate: string;
    variants?: MediaVariantMeta | undefined;
  },
  actorUserId?: string,
  db: UnityDb = getDb(),
): Promise<{
  id: string;
  urlOrKey: string;
  title: string;
  filename: string;
  category: string;
  altText: string;
  folder: string;
  width: number | null;
  height: number | null;
}> {
  const now = new Date();
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(mediaAssets)
      .where(eq(mediaAssets.id, input.id))
      .limit(1);
    if (!existing) {
      throw new Error("Media asset not found.");
    }

    const nextTitle = input.title?.trim() || existing.title || input.filename;
    const nextAlt = input.altText !== undefined ? input.altText.trim() : existing.altText;
    const nextFolder = input.folder?.trim() || existing.folder || "General";

    const [updated] = await tx
      .update(mediaAssets)
      .set({
        title: nextTitle,
        filename: input.filename,
        category: input.category,
        altText: nextAlt,
        folder: nextFolder,
        mimeType: input.mimeType,
        fileSize: input.fileSize,
        width: input.width,
        height: input.height,
        displayDate: input.displayDate,
        updatedAt: now,
      })
      .where(eq(mediaAssets.id, input.id))
      .returning();

    const manifest = await readMediaVariantsManifest(tx as unknown as UnityDb);
    if (input.variants) {
      manifest[existing.id] = input.variants;
      manifest[existing.urlOrKey] = input.variants;
      await writeMediaVariantsManifest(manifest, tx as unknown as UnityDb);
    } else if (manifest[existing.id] || manifest[existing.urlOrKey]) {
      delete manifest[existing.id];
      delete manifest[existing.urlOrKey];
      await writeMediaVariantsManifest(manifest, tx as unknown as UnityDb);
    }

    if (actorUserId) {
      await tx.insert(auditLogs).values({
        actorUserId,
        action: "media.replaced",
        entityType: "media",
        entityId: existing.id,
        metadata: {
          url: existing.urlOrKey,
          filename: input.filename,
          hasVariants: Boolean(input.variants),
        },
      });
    }

    return {
      id: updated!.id,
      urlOrKey: updated!.urlOrKey,
      title: updated!.title,
      filename: updated!.filename,
      category: updated!.category,
      altText: updated!.altText,
      folder: updated!.folder,
      width: updated!.width,
      height: updated!.height,
    };
  });
}

export async function safeDeleteMediaAssetInDb(
  id: string,
  options: { unlinkReferences?: boolean } = {},
  actorUserId?: string,
  db: UnityDb = getDb(),
): Promise<{
  deleted: boolean;
  blocked: boolean;
  notFound?: boolean;
  references: MediaUsageReference[];
  deletedUrls: string[];
}> {
  const [existing] = await db.select().from(mediaAssets).where(eq(mediaAssets.id, id)).limit(1);
  if (!existing) {
    return { deleted: false, blocked: false, notFound: true, references: [], deletedUrls: [] };
  }

  const manifest = await readMediaVariantsManifest(db);
  const variants = manifest[existing.id] ?? manifest[existing.urlOrKey];
  const extraUrls = variants ? [variants.webpUrl, variants.mobileUrl] : [];
  const references = await scanMediaUsageReferences(
    { id: existing.id, urlOrKey: existing.urlOrKey, extraUrls },
    db,
  );

  if (references.length > 0 && !options.unlinkReferences) {
    return {
      deleted: false,
      blocked: true,
      references,
      deletedUrls: [],
    };
  }

  const matcher = buildCandidateMatcher([existing.id, existing.urlOrKey, ...extraUrls]);
  const now = new Date();

  await db.transaction(async (tx) => {
    const txDb = tx as unknown as UnityDb;
    if (options.unlinkReferences && references.length > 0) {
      // A transaction uses one pg Client. Issuing concurrent queries on that
      // connection triggers pg's concurrent-query deprecation and risks pg@9.
      const pageRows = await tx.select().from(pages);
      const serviceRows = await tx.select().from(services);
      const categoryRows = await tx.select().from(serviceCategories);
      const caseRows = await tx.select().from(caseStudies);
      const blogRows = await tx.select().from(blogPosts);
      const testimonialRows = await tx.select().from(testimonials);
      const docRows = await tx.select().from(pageDocuments);
      const settingsRows = await tx.select().from(siteSettings);

      for (const p of pageRows) {
        const nextImg = matcher.matchesValue(p.image) ? "" : p.image;
        const nextOg = matcher.matchesValue(p.ogImage) ? "" : p.ogImage;
        if (nextImg !== p.image || nextOg !== p.ogImage) {
          await tx
            .update(pages)
            .set({ image: nextImg, ogImage: nextOg, updatedAt: now })
            .where(eq(pages.id, p.id));
        }
      }

      for (const s of serviceRows) {
        let changed = false;
        const nextImg = matcher.matchesValue(s.image) ? ((changed = true), "") : s.image;
        const nextOg = matcher.matchesValue(s.ogImage) ? ((changed = true), "") : s.ogImage;
        let nextHero: ServiceHeroConfig | null = s.heroConfig;
        if (nextHero) {
          const heroRes = scrubJsonValue(nextHero, matcher);
          if (heroRes.changed) {
            nextHero = heroRes.value as ServiceHeroConfig;
            changed = true;
          }
        }
        let nextMedia: ServiceMediaConfig | null = s.mediaConfig;
        if (nextMedia) {
          const mediaRes = scrubJsonValue(nextMedia, matcher);
          if (mediaRes.changed) {
            nextMedia = mediaRes.value as ServiceMediaConfig;
            changed = true;
          }
        }
        let nextTech: ServiceTechnicalConfig | null = s.technicalConfig;
        if (nextTech) {
          const techRes = scrubJsonValue(nextTech, matcher);
          if (techRes.changed) {
            nextTech = techRes.value as ServiceTechnicalConfig;
            changed = true;
          }
        }
        if (changed) {
          await tx
            .update(services)
            .set({
              image: nextImg,
              ogImage: nextOg,
              heroConfig: nextHero,
              mediaConfig: nextMedia,
              technicalConfig: nextTech,
              updatedAt: now,
            })
            .where(eq(services.id, s.id));
        }
      }

      for (const c of categoryRows) {
        const nextIll = matcher.matchesValue(c.illustration) ? "" : c.illustration;
        const nextHero = matcher.matchesValue(c.heroImage) ? "" : c.heroImage;
        if (nextIll !== c.illustration || nextHero !== c.heroImage) {
          await tx
            .update(serviceCategories)
            .set({ illustration: nextIll, heroImage: nextHero, updatedAt: now })
            .where(eq(serviceCategories.id, c.id));
        }
      }

      for (const cs of caseRows) {
        if (matcher.matchesValue(cs.image)) {
          await tx
            .update(caseStudies)
            .set({ image: "", updatedAt: now })
            .where(eq(caseStudies.id, cs.id));
        }
      }

      for (const bp of blogRows) {
        if (matcher.matchesValue(bp.image)) {
          await tx
            .update(blogPosts)
            .set({ image: "", updatedAt: now })
            .where(eq(blogPosts.id, bp.id));
        }
      }

      for (const t of testimonialRows) {
        if (matcher.matchesValue(t.avatar)) {
          await tx
            .update(testimonials)
            .set({ avatar: "", updatedAt: now })
            .where(eq(testimonials.id, t.id));
        }
      }

      for (const d of docRows) {
        let changed = false;
        let nextDraft: BuilderDocument = d.draftTree;
        if (d.draftTree?.children) {
          const res = scrubBuilderTreeMedia(d.draftTree.children, matcher);
          if (res.changed) {
            nextDraft = { ...d.draftTree, children: res.nodes };
            changed = true;
          }
        }
        let nextPub: BuilderDocument | null = d.publishedTree;
        if (d.publishedTree?.children) {
          const res = scrubBuilderTreeMedia(d.publishedTree.children, matcher);
          if (res.changed) {
            nextPub = { ...d.publishedTree, children: res.nodes };
            changed = true;
          }
        }
        if (changed) {
          await tx
            .update(pageDocuments)
            .set({ draftTree: nextDraft, publishedTree: nextPub, updatedAt: now })
            .where(eq(pageDocuments.pageId, d.pageId));
        }
      }

      for (const st of settingsRows) {
        if (st.id === MEDIA_VARIANTS_MANIFEST_KEY) continue;
        const navRes = scrubJsonValue(st.navItems, matcher);
        const socRes = scrubJsonValue(st.socialLinks, matcher);
        if (navRes.changed || socRes.changed) {
          await tx
            .update(siteSettings)
            .set({
              navItems: navRes.value as typeof st.navItems,
              socialLinks: socRes.value as typeof st.socialLinks,
              updatedAt: now,
            })
            .where(eq(siteSettings.id, st.id));
        }
      }
    }

    await tx.delete(mediaAssets).where(eq(mediaAssets.id, id));

    const nextManifest = await readMediaVariantsManifest(txDb);
    if (nextManifest[existing.id] || nextManifest[existing.urlOrKey]) {
      delete nextManifest[existing.id];
      delete nextManifest[existing.urlOrKey];
      await writeMediaVariantsManifest(nextManifest, txDb);
    }

    if (actorUserId) {
      await tx.insert(auditLogs).values({
        actorUserId,
        action: "media.deleted",
        entityType: "media",
        entityId: id,
        metadata: {
          url: existing.urlOrKey,
          unlinkedCount: references.length,
        },
      });
    }
  });

  const deletedUrls = Array.from(new Set([existing.urlOrKey, ...extraUrls].filter(Boolean)));
  return {
    deleted: true,
    blocked: false,
    references,
    deletedUrls,
  };
}
