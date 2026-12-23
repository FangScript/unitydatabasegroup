import { asc, desc, eq } from "drizzle-orm";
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
  pages,
  partners,
  services,
  siteSettings,
  testimonials,
  trainingCourses,
} from "../schema";
import { careers as defaultCareers, type Collection, type DemoRecord } from "@/lib/demo-data";

const CAREERS_SETTINGS_KEY = "cms_careers_jobs";
const APPLICATIONS_SETTINGS_KEY = "cms_career_applications";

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

  result.media = mediaRows.map((r) => ({
    id: r.id,
    title: r.title,
    subtitle: r.filename,
    category: r.category,
    status: r.status,
    content: "",
    date: r.displayDate,
    image: r.urlOrKey,
    email: "",
    role: "",
    source: "",
  }));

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
      wantLeads ? db.select().from(leads).orderBy(desc(leads.createdAt)) : Promise.resolve([]),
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
