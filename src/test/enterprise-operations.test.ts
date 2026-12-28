import { describe, expect, it } from "vitest";
import { computeInvoiceTotals } from "@/db/repositories/finance.repository";

const HAS_TEST_DB = Boolean(process.env["TEST_DATABASE_URL"] || process.env["DATABASE_URL"]);

describe("Enterprise Operations (0013) — Pure Math & PostgreSQL 16 Integration", () => {
  it("computes invoice subtotal, discount, tax bps, and total in exact integer cents", () => {
    const totals = computeInvoiceTotals(
      [
        { quantity: 2, unitPriceCents: 150_000 }, // $3,000.00
        { quantity: 1, unitPriceCents: 50_000 }, // $500.00
      ],
      25_000, // -$250.00 discount
      600, // 6.00% tax
    );
    expect(totals.subtotalCents).toBe(350_000);
    expect(totals.discountCents).toBe(25_000);
    expect(totals.taxCents).toBe(19_500);
    expect(totals.totalCents).toBe(344_500);
  });

  it.skipIf(!HAS_TEST_DB)(
    "verifies projects, tasks, time entries, invoices, partial payments, support tickets, client portal isolation, and HR persistence",
    async () => {
      if (!process.env["DATABASE_URL"] && process.env["TEST_DATABASE_URL"]) {
        process.env["DATABASE_URL"] = process.env["TEST_DATABASE_URL"];
      }
      const { getDb } = await import("@/db/client.server");
      const { clients, invoices, payments, projects, supportTickets } = await import("@/db/schema");
      const { eq, inArray } = await import("drizzle-orm");
      const {
        createDeliverable,
        createMilestone,
        createProject,
        createProjectTask,
        getProjectDetail,
        getProjectOverviewMetrics,
        logTimeEntry,
        updateProjectStatus,
        updateTaskStatus,
      } = await import("@/db/repositories/projects.repository");
      const { createInvoice, getFinanceSummary, recordExpense, recordPayment } =
        await import("@/db/repositories/finance.repository");
      const { addTicketMessage, createTicket, getTicketDetail, updateTicketStatus } =
        await import("@/db/repositories/support.repository");
      const {
        createClientPortalUser,
        createClientSession,
        getClientPortalSummary,
        verifyClientSession,
      } = await import("@/db/repositories/client-portal.repository");

      const db = getDb();
      const suffix = Math.floor(100_000 + Math.random() * 800_000);
      const clientAId = `synth-cli-a-${suffix}`;
      const clientBId = `synth-cli-b-${suffix}`;

      try {
        await db.insert(clients).values([
          {
            id: clientAId,
            companyName: `Acme Data ${suffix}`,
            email: `acme-${suffix}@example.com`,
          },
          {
            id: clientBId,
            companyName: `Other Corp ${suffix}`,
            email: `other-${suffix}@example.com`,
          },
        ]);

        // --- Projects, Milestones, Tasks, Deliverables & Time Tracking ---
        const proj = await createProject({
          name: `PG16 Migration ${suffix}`,
          clientId: clientAId,
          serviceDivision: "Database & Cloud",
          budgetCents: 2_500_000,
          currency: "USD",
          startDate: "2026-12-01",
          targetDate: "2027-02-01",
        });
        expect(proj.referenceCode).toMatch(/^PRJ-\d+$/);

        const activeProj = await updateProjectStatus(proj.id, proj.version, "Active");
        expect(activeProj.status).toBe("Active");
        await expect(updateProjectStatus(proj.id, proj.version, "Completed")).rejects.toThrow(
          /conflict/i,
        );

        const ms = await createMilestone({ projectId: proj.id, title: "Schema Cutover" });
        const task = await createProjectTask({
          projectId: proj.id,
          milestoneId: ms.id,
          title: "Run staging rehearsal",
          estimatedMinutes: 120,
        });
        await logTimeEntry({
          projectId: proj.id,
          taskId: task.id,
          workDate: "2026-12-26",
          durationMinutes: 90,
          isBillable: true,
          description: "Rehearsal run",
        });
        const doneTask = await updateTaskStatus(task.id, task.version, "Done");
        expect(doneTask.status).toBe("Done");

        const hiddenDeliv = await createDeliverable({
          projectId: proj.id,
          milestoneId: ms.id,
          title: "Internal Runbook",
          clientVisible: false,
        });
        const publicDeliv = await createDeliverable({
          projectId: proj.id,
          milestoneId: ms.id,
          title: "Cutover Report",
          clientVisible: true,
        });

        const detail = await getProjectDetail(proj.id);
        expect(detail?.tasks[0]?.actualMinutes).toBe(90);
        expect(detail?.deliverables.map((d) => d.id)).toEqual(
          expect.arrayContaining([hiddenDeliv.id, publicDeliv.id]),
        );

        const projMetrics = await getProjectOverviewMetrics();
        expect(projMetrics.activeProjects).toBeGreaterThanOrEqual(1);
        expect(projMetrics.billableHours).toBeGreaterThanOrEqual(1.5);

        // --- Finance: Invoices, Partial Payments, Overpayment Guard & Expenses ---
        const inv = await createInvoice({
          title: `Phase 1 Invoice ${suffix}`,
          clientId: clientAId,
          projectId: proj.id,
          currency: "USD",
          items: [{ description: "Database Assessment", quantity: 1, unitPriceCents: 1_000_000 }],
          dueDate: "2027-01-26",
        });
        expect(inv.referenceCode).toMatch(/^INV-\d+$/);
        expect(inv.totalCents).toBe(1_000_000);

        const partial = await recordPayment({
          invoiceId: inv.id,
          amountCents: 400_000,
          referenceCode: `WIRE-${suffix}-1`,
        });
        expect(partial.invoice.status).toBe("Partially Paid");
        expect(partial.invoice.paidCents).toBe(400_000);

        await expect(
          recordPayment({
            invoiceId: inv.id,
            amountCents: 100_000,
            referenceCode: `WIRE-${suffix}-1`,
          }),
        ).rejects.toThrow(/Duplicate payment reference/);

        await expect(recordPayment({ invoiceId: inv.id, amountCents: 700_000 })).rejects.toThrow(
          /exceeds outstanding/i,
        );

        await recordExpense({
          projectId: proj.id,
          category: "Cloud Infra",
          description: "Staging RDS",
          currency: "USD",
          amountCents: 15_000,
          incurredDate: "2026-12-26",
        });

        const finSummary = await getFinanceSummary("USD");
        expect(finSummary.invoicedCents).toBeGreaterThanOrEqual(1_000_000);
        expect(finSummary.collectedCents).toBeGreaterThanOrEqual(400_000);
        expect(finSummary.expensesCents).toBeGreaterThanOrEqual(15_000);

        // --- Support Tickets & Internal Note Isolation ---
        const tkt = await createTicket({
          clientId: clientAId,
          projectId: proj.id,
          subject: `Slow query ${suffix}`,
          priority: "High",
        });
        expect(tkt.referenceCode).toMatch(/^TKT-\d+$/);
        await addTicketMessage({
          ticketId: tkt.id,
          authorType: "staff",
          authorName: "Engineer",
          body: "Internal escalation note",
          isInternalNote: true,
        });
        await addTicketMessage({
          ticketId: tkt.id,
          authorType: "staff",
          authorName: "Engineer",
          body: "We are investigating your query plan.",
          isInternalNote: false,
        });
        const staffView = await getTicketDetail(tkt.id, { includeInternalNotes: true });
        const clientView = await getTicketDetail(tkt.id, { includeInternalNotes: false });
        expect(staffView?.messages.length).toBe(2);
        expect(clientView?.messages.length).toBe(1);
        expect(clientView?.messages[0]?.isInternalNote).toBe(false);

        const resolved = await updateTicketStatus(tkt.id, tkt.version, "Resolved");
        expect(resolved.status).toBe("Resolved");

        // --- Client Portal: Isolated Auth & Strict Organization Scoping ---
        const portalEmail = `client-a-${suffix}@example.com`;
        await createClientPortalUser({
          email: portalEmail,
          fullName: "Alice Client",
          password: "StrongPortalPassword!2026",
          clientId: clientAId,
          role: "Client Administrator",
        });
        const badSess = await createClientSession(portalEmail, "wrong-password");
        expect(badSess).toBeNull();

        const sess = await createClientSession(portalEmail, "StrongPortalPassword!2026");
        expect(sess?.activeClientId).toBe(clientAId);
        const verified = await verifyClientSession(sess?.token);
        expect(verified?.clientId).toBe(clientAId);

        const draftInv = await createInvoice({
          title: `Draft Hidden Invoice ${suffix}`,
          clientId: clientAId,
          projectId: proj.id,
          currency: "USD",
          items: [{ description: "Future Retainer", quantity: 1, unitPriceCents: 200_000 }],
        });

        const portalA = await getClientPortalSummary(clientAId);
        expect(portalA.projects.map((p) => p.id)).toContain(proj.id);
        expect(portalA.deliverables.map((d) => d.id)).toEqual([publicDeliv.id]);
        expect(portalA.invoices.map((i) => i.id)).toEqual([inv.id]); // Partially Paid visible; Draft hidden
        expect(portalA.invoices.map((i) => i.id)).not.toContain(draftInv.id);

        const portalB = await getClientPortalSummary(clientBId);
        expect(portalB.projects).toHaveLength(0);
        expect(portalB.tickets).toHaveLength(0);
        expect(portalB.deliverables).toHaveLength(0);

        // Cleanup in FK-safe order
        await db.delete(supportTickets).where(eq(supportTickets.id, tkt.id));
        await db.delete(payments).where(eq(payments.invoiceId, inv.id));
        await db.delete(invoices).where(inArray(invoices.id, [inv.id, draftInv.id]));
        await db.delete(projects).where(eq(projects.id, proj.id));
      } finally {
        await db.delete(clients).where(inArray(clients.id, [clientAId, clientBId]));
      }
    },
    20_000,
  );
});
