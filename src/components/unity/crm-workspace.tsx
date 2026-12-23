import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  Briefcase,
  Building2,
  CheckCircle2,
  Circle,
  Clock,
  Kanban,
  LayoutDashboard,
  Plus,
  RefreshCw,
  UserCheck,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  convertLeadToClientFn,
  createContactFn,
  createCrmTaskFn,
  createOpportunityFromLeadFn,
  createOrganizationFn,
  getCrmOverviewFn,
  toggleTaskCompleteFn,
  transitionOpportunityStageFn,
} from "@/lib/crm-admin";
import {
  CRM_DIVISIONS,
  CRM_PIPELINE_STAGES,
  CRM_TASK_TYPES,
  formatMoneyCents,
} from "@/lib/crm-types";
import {
  AdminButton,
  AdminCard,
  AdminPage,
  AdminPageHeader,
  AdminSection,
  AdminStatusBadge,
} from "./admin-ui";

type CrmTab = "overview" | "inbox" | "pipeline" | "companies" | "tasks" | "clients";
type CrmState = Awaited<ReturnType<typeof getCrmOverviewFn>>;

export function CrmWorkspace({ inboxSlot }: { inboxSlot: ReactNode }) {
  const [tab, setTab] = useState<CrmTab>("overview");
  const [data, setData] = useState<CrmState | null>(null);
  const [loading, setLoading] = useState(true);
  const [taskFilter, setTaskFilter] = useState<"all" | "overdue" | "completed">("all");

  // Quick creation forms
  const [orgName, setOrgName] = useState("");
  const [orgCountry, setOrgCountry] = useState("United States");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactOrgId, setContactOrgId] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskType, setTaskType] = useState<string>("Follow-up");
  const [taskDue, setTaskDue] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getCrmOverviewFn();
      setData(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load CRM workspace.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleQualify(leadId: string, leadName: string, serviceDivision: string) {
    try {
      await createOpportunityFromLeadFn({
        data: {
          leadId,
          title: `${leadName} Opportunity`,
          serviceDivision: serviceDivision || "Database Engineering",
        },
      });
      toast.success("Lead qualified and opportunity created.");
      await load();
      setTab("pipeline");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to qualify lead.");
    }
  }

  async function handleMoveStage(opportunityId: string, toStage: string, expectedVersion: number) {
    try {
      await transitionOpportunityStageFn({
        data: { opportunityId, toStage, expectedVersion },
      });
      toast.success(`Moved opportunity to ${toStage}.`);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Stage transition failed.");
      await load();
    }
  }

  async function handleConvertClient(leadId: string) {
    try {
      const res = await convertLeadToClientFn({ data: { leadId } });
      toast.success(
        res.alreadyConverted
          ? `Already linked to client "${res.client.companyName}".`
          : `Converted to client "${res.client.companyName}".`,
      );
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Conversion failed.");
    }
  }

  async function handleAddOrg(e: React.FormEvent) {
    e.preventDefault();
    if (!orgName.trim()) return;
    try {
      await createOrganizationFn({ data: { legalName: orgName.trim(), country: orgCountry } });
      setOrgName("");
      toast.success("Organization created.");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create organization.");
    }
  }

  async function handleAddContact(e: React.FormEvent) {
    e.preventDefault();
    if (!contactName.trim()) return;
    try {
      await createContactFn({
        data: {
          fullName: contactName.trim(),
          email: contactEmail.trim(),
          ...(contactOrgId ? { organizationId: contactOrgId } : {}),
        },
      });
      setContactName("");
      setContactEmail("");
      toast.success("Contact created.");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create contact.");
    }
  }

  async function handleAddTask(e: React.FormEvent) {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    try {
      await createCrmTaskFn({
        data: {
          title: taskTitle.trim(),
          taskType,
          ...(taskDue ? { dueAt: new Date(taskDue).toISOString() } : {}),
        },
      });
      setTaskTitle("");
      setTaskDue("");
      toast.success("Follow-up task scheduled.");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create task.");
    }
  }

  const tabs: Array<{ id: CrmTab; label: string; Icon: typeof LayoutDashboard }> = [
    { id: "overview", label: "Overview", Icon: LayoutDashboard },
    { id: "inbox", label: "Lead Inbox", Icon: Users },
    { id: "pipeline", label: "Sales Pipeline", Icon: Kanban },
    { id: "companies", label: "Companies & Contacts", Icon: Building2 },
    { id: "tasks", label: "Follow-ups", Icon: Clock },
    { id: "clients", label: "Clients", Icon: UserCheck },
  ];

  const m = data?.metrics;

  return (
    <AdminPage>
      <AdminPageHeader
        eyebrow="Sales & Communication → Enterprise CRM"
        title="CRM & Sales Pipeline"
        description="Manage inquiries, opportunities, companies, contacts, follow-ups, and client conversions backed by PostgreSQL."
        actions={
          <AdminButton type="button" variant="secondary" onClick={() => void load()}>
            <RefreshCw size={14} /> Refresh
          </AdminButton>
        }
      />

      <div className="filter-tabs" role="tablist" aria-label="CRM workspace views">
        {tabs.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={tab === id ? "active" : ""}
            onClick={() => setTab(id)}
            style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      {tab === "inbox" ? (
        <div style={{ display: "grid", gap: "1rem" }}>
          {data && data.leads.length > 0 && (
            <AdminSection title="Quick CRM Actions">
              <div style={{ display: "grid", gap: "0.45rem" }}>
                {data.leads.slice(0, 8).map((l) => (
                  <div
                    key={l.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "0.75rem",
                      flexWrap: "wrap",
                      padding: "0.55rem 0.75rem",
                      border: "1px solid var(--admin-border)",
                      borderRadius: "8px",
                      fontSize: "0.84rem",
                    }}
                  >
                    <div>
                      <strong>{l.name}</strong> {l.company ? `· ${l.company}` : ""} ·{" "}
                      <span style={{ color: "var(--admin-ink-soft)" }}>{l.source}</span>
                    </div>
                    <div style={{ display: "flex", gap: "0.4rem", alignItems: "center" }}>
                      <AdminStatusBadge>{l.status}</AdminStatusBadge>
                      {data.permissions.canManageOpportunities && (
                        <AdminButton
                          type="button"
                          variant="secondary"
                          onClick={() =>
                            void handleQualify(l.id, l.name, l.serviceDivision || CRM_DIVISIONS[0])
                          }
                        >
                          <Briefcase size={13} /> Qualify
                        </AdminButton>
                      )}
                      {data.permissions.canConvertClient && (
                        <AdminButton
                          type="button"
                          variant="secondary"
                          onClick={() => void handleConvertClient(l.id)}
                        >
                          <UserCheck size={13} />{" "}
                          {l.convertedClientId ? "Client Linked" : "Convert to Client"}
                        </AdminButton>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </AdminSection>
          )}
          {inboxSlot}
        </div>
      ) : loading || !data || !m ? (
        <AdminCard>
          <p style={{ margin: 0, color: "var(--admin-ink-soft)" }}>Loading CRM data…</p>
        </AdminCard>
      ) : tab === "overview" ? (
        <div style={{ display: "grid", gap: "1rem" }}>
          <div
            className="admin-ui-grid-2"
            style={{ gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))" }}
          >
            {[
              ["Total Leads", m.totalLeads],
              ["New Inquiries", m.newLeads],
              ["Qualified Leads", m.qualifiedLeads],
              ["Active Opportunities", m.activeOpportunities],
              ["Unassigned Leads", m.unassignedLeads],
              ["Overdue Follow-ups", m.overdueTasks],
              ["Won Deals", m.wonDeals],
              ["Clients", m.clients],
            ].map(([label, val]) => (
              <AdminCard key={String(label)}>
                <div style={{ fontSize: "0.78rem", color: "var(--admin-ink-soft)" }}>{label}</div>
                <div style={{ fontSize: "1.6rem", fontWeight: 700, color: "#2e1065" }}>{val}</div>
              </AdminCard>
            ))}
          </div>

          <div className="admin-ui-grid-2">
            <AdminSection title="Pipeline Value by Currency">
              {Object.keys(m.pipelineByCurrency).length === 0 ? (
                <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--admin-ink-soft)" }}>
                  No active opportunity value recorded.
                </p>
              ) : (
                <div style={{ display: "grid", gap: "0.4rem" }}>
                  {Object.entries(m.pipelineByCurrency).map(([cur, cents]) => (
                    <div
                      key={cur}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: "0.9rem",
                      }}
                    >
                      <strong>{cur}</strong>
                      <span>{formatMoneyCents(cents, cur)}</span>
                    </div>
                  ))}
                </div>
              )}
            </AdminSection>
            <AdminSection title="Leads by Source">
              {Object.keys(m.bySource).length === 0 ? (
                <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--admin-ink-soft)" }}>
                  No inquiries recorded yet.
                </p>
              ) : (
                <div style={{ display: "grid", gap: "0.4rem" }}>
                  {Object.entries(m.bySource).map(([src, count]) => (
                    <div
                      key={src}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: "0.9rem",
                      }}
                    >
                      <span>{src}</span>
                      <strong>{count}</strong>
                    </div>
                  ))}
                </div>
              )}
            </AdminSection>
          </div>
        </div>
      ) : tab === "pipeline" ? (
        <div
          style={{
            display: "flex",
            gap: "0.75rem",
            overflowX: "auto",
            paddingBottom: "0.75rem",
          }}
        >
          {CRM_PIPELINE_STAGES.map((stage) => {
            const items = data.opportunities.filter((o) => o.stage === stage);
            return (
              <div
                key={stage}
                style={{
                  minWidth: "240px",
                  flex: "0 0 240px",
                  background: "#f8f5fc",
                  border: "1px solid var(--admin-border)",
                  borderRadius: "10px",
                  padding: "0.7rem",
                  display: "grid",
                  gap: "0.55rem",
                  alignContent: "start",
                }}
              >
                <div
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}
                >
                  <strong style={{ fontSize: "0.82rem", color: "#2e1065" }}>{stage}</strong>
                  <AdminStatusBadge>{items.length}</AdminStatusBadge>
                </div>
                {items.length === 0 ? (
                  <p style={{ margin: 0, fontSize: "0.76rem", color: "var(--admin-ink-soft)" }}>
                    No deals
                  </p>
                ) : (
                  items.map((opp) => (
                    <div
                      key={opp.id}
                      style={{
                        background: "#ffffff",
                        border: "1px solid var(--admin-border)",
                        borderRadius: "8px",
                        padding: "0.65rem",
                        display: "grid",
                        gap: "0.4rem",
                        fontSize: "0.8rem",
                      }}
                    >
                      <strong style={{ color: "#1e1233" }}>{opp.title}</strong>
                      <span style={{ color: "var(--admin-ink-soft)" }}>
                        {opp.serviceDivision || "General"}
                      </span>
                      {data.permissions.canViewValues && (
                        <strong style={{ color: "#5b21b6" }}>
                          {formatMoneyCents(opp.valueCents, opp.currency)}
                        </strong>
                      )}
                      {data.permissions.canManageOpportunities && (
                        <select
                          aria-label={`Stage for ${opp.title}`}
                          value={opp.stage}
                          onChange={(e) =>
                            void handleMoveStage(opp.id, e.target.value, opp.version)
                          }
                        >
                          {CRM_PIPELINE_STAGES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  ))
                )}
              </div>
            );
          })}
        </div>
      ) : tab === "companies" ? (
        <div className="admin-ui-grid-2">
          <AdminSection title={`Organizations (${data.organizations.length})`}>
            <form
              onSubmit={handleAddOrg}
              style={{ display: "grid", gap: "0.5rem", marginBottom: "0.85rem" }}
            >
              <input
                placeholder="Organization legal name"
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
              />
              <input
                placeholder="Country"
                value={orgCountry}
                onChange={(e) => setOrgCountry(e.target.value)}
              />
              <AdminButton type="submit">
                <Plus size={14} /> Add Organization
              </AdminButton>
            </form>
            <div style={{ display: "grid", gap: "0.4rem" }}>
              {data.organizations.map((o) => (
                <div
                  key={o.id}
                  style={{
                    padding: "0.55rem 0.7rem",
                    border: "1px solid var(--admin-border)",
                    borderRadius: "8px",
                    fontSize: "0.84rem",
                  }}
                >
                  <strong>{o.legalName}</strong> · {o.country}
                </div>
              ))}
            </div>
          </AdminSection>
          <AdminSection title={`Contacts (${data.contacts.length})`}>
            <form
              onSubmit={handleAddContact}
              style={{ display: "grid", gap: "0.5rem", marginBottom: "0.85rem" }}
            >
              <input
                placeholder="Contact full name"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
              />
              <input
                placeholder="Email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
              />
              <select value={contactOrgId} onChange={(e) => setContactOrgId(e.target.value)}>
                <option value="">No organization</option>
                {data.organizations.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.legalName}
                  </option>
                ))}
              </select>
              <AdminButton type="submit">
                <Plus size={14} /> Add Contact
              </AdminButton>
            </form>
            <div style={{ display: "grid", gap: "0.4rem" }}>
              {data.contacts.map((c) => (
                <div
                  key={c.id}
                  style={{
                    padding: "0.55rem 0.7rem",
                    border: "1px solid var(--admin-border)",
                    borderRadius: "8px",
                    fontSize: "0.84rem",
                  }}
                >
                  <strong>{c.fullName}</strong> {c.email ? `· ${c.email}` : ""}
                </div>
              ))}
            </div>
          </AdminSection>
        </div>
      ) : tab === "tasks" ? (
        <div style={{ display: "grid", gap: "1rem" }}>
          <AdminSection title="Schedule Follow-up">
            <form
              onSubmit={handleAddTask}
              style={{
                display: "grid",
                gridTemplateColumns: "1.4fr 0.7fr 1fr auto",
                gap: "0.5rem",
                alignItems: "center",
              }}
            >
              <input
                placeholder="Follow-up task title"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
              />
              <select value={taskType} onChange={(e) => setTaskType(e.target.value)}>
                {CRM_TASK_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <input
                type="datetime-local"
                value={taskDue}
                onChange={(e) => setTaskDue(e.target.value)}
              />
              <AdminButton type="submit">
                <Plus size={14} /> Add
              </AdminButton>
            </form>
          </AdminSection>
          <AdminSection title={`Tasks (${data.tasks.length})`}>
            <div className="filter-tabs" style={{ marginBottom: "0.75rem" }}>
              {(["all", "overdue", "completed"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  className={taskFilter === f ? "active" : ""}
                  onClick={() => setTaskFilter(f)}
                >
                  {f[0]!.toUpperCase() + f.slice(1)}
                </button>
              ))}
            </div>
            <div style={{ display: "grid", gap: "0.45rem" }}>
              {data.tasks
                .filter((t) =>
                  taskFilter === "overdue"
                    ? t.isOverdue
                    : taskFilter === "completed"
                      ? !!t.completedAt
                      : true,
                )
                .map((t) => (
                  <div
                    key={t.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "0.55rem 0.75rem",
                      border: "1px solid var(--admin-border)",
                      borderRadius: "8px",
                      fontSize: "0.84rem",
                    }}
                  >
                    <button
                      type="button"
                      className="btn-ghost"
                      style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem" }}
                      onClick={async () => {
                        await toggleTaskCompleteFn({
                          data: { taskId: t.id, completed: !t.completedAt },
                        });
                        await load();
                      }}
                    >
                      {t.completedAt ? (
                        <CheckCircle2 size={15} style={{ color: "#15803d" }} />
                      ) : (
                        <Circle size={15} />
                      )}
                      <span style={{ textDecoration: t.completedAt ? "line-through" : "none" }}>
                        {t.title}
                      </span>
                    </button>
                    <div style={{ display: "flex", gap: "0.45rem", alignItems: "center" }}>
                      {t.isOverdue && <AdminStatusBadge tone="danger">Overdue</AdminStatusBadge>}
                      <AdminStatusBadge>{t.taskType}</AdminStatusBadge>
                    </div>
                  </div>
                ))}
            </div>
          </AdminSection>
        </div>
      ) : (
        <AdminSection title={`Clients (${data.clients.length})`}>
          {data.clients.length === 0 ? (
            <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--admin-ink-soft)" }}>
              No clients converted yet. Convert a qualified lead from Lead Inbox.
            </p>
          ) : (
            <div style={{ display: "grid", gap: "0.45rem" }}>
              {data.clients.map((c) => (
                <div
                  key={c.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    padding: "0.6rem 0.8rem",
                    border: "1px solid var(--admin-border)",
                    borderRadius: "8px",
                    fontSize: "0.85rem",
                  }}
                >
                  <div>
                    <strong>{c.companyName}</strong> · {c.contactName} ({c.email})
                  </div>
                  <span style={{ color: "var(--admin-ink-soft)" }}>{c.country}</span>
                </div>
              ))}
            </div>
          )}
        </AdminSection>
      )}
    </AdminPage>
  );
}
