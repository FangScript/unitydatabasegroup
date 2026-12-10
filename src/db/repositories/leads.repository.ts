import { desc, eq } from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import { auditLogs, leadEvents, leads } from "../schema";
import type { DemoRecord } from "@/lib/demo-data";

export type LeadEventItem = {
  id: string;
  leadId: string;
  eventType: string;
  note: string;
  createdAt: string;
};

/** Persist a public contact form submission with an initial lead event in a transaction. */
export async function submitPublicLead(item: DemoRecord, db: UnityDb = getDb()): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.insert(leads).values({
      id: item.id,
      name: item.title,
      company: item.subtitle,
      serviceInterest: item.category,
      email: item.email,
      phoneOrRole: item.role,
      source: item.source || "Website Form",
      status: "New",
      message: item.content,
      displayDate: item.date,
    });

    await tx.insert(leadEvents).values({
      leadId: item.id,
      eventType: "submitted",
      note: `Public submission via ${item.source || "Website Form"}`,
    });
  });
}

/** Retrieve all leads (admin-only). */
export async function listAllLeads(db: UnityDb = getDb()): Promise<DemoRecord[]> {
  const rows = await db.select().from(leads).orderBy(desc(leads.createdAt));
  return rows.map((r) => ({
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
}

/** Retrieve timeline events for a specific lead (admin-only). */
export async function getLeadEvents(
  leadId: string,
  db: UnityDb = getDb(),
): Promise<LeadEventItem[]> {
  const rows = await db
    .select()
    .from(leadEvents)
    .where(eq(leadEvents.leadId, leadId))
    .orderBy(desc(leadEvents.createdAt));
  return rows.map((r) => ({
    id: r.id,
    leadId: r.leadId,
    eventType: r.eventType,
    note: r.note,
    createdAt: r.createdAt.toISOString(),
  }));
}

/** Add an internal follow-up note to a lead and record an audit log entry. */
export async function addLeadNote(
  leadId: string,
  note: string,
  actorUserId?: string,
  db: UnityDb = getDb(),
): Promise<LeadEventItem[]> {
  await db.transaction(async (tx) => {
    await tx.insert(leadEvents).values({
      leadId,
      eventType: "note",
      note: note.trim(),
    });
    if (actorUserId) {
      await tx.insert(auditLogs).values({
        actorUserId,
        action: "lead.note_added",
        entityType: "leads",
        entityId: leadId,
      });
    }
  });
  return getLeadEvents(leadId, db);
}
