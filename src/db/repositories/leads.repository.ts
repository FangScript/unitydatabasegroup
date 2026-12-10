import { desc } from "drizzle-orm";
import { getDb, type UnityDb } from "../client.server";
import { leadEvents, leads } from "../schema";
import type { DemoRecord } from "@/lib/demo-data";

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
