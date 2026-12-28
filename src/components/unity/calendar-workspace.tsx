import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { getCalendarEventsFn, type CalendarEventDto } from "@/lib/enterprise-workspace";
import {
  AdminButton,
  AdminCard,
  AdminEmptyState,
  AdminPage,
  AdminPageHeader,
  AdminSection,
  AdminStatusBadge,
} from "./admin-ui";

type CalendarData = Awaited<ReturnType<typeof getCalendarEventsFn>>;
type EventCategory = "all" | CalendarEventDto["source"];

const CATEGORY_LABELS: Record<EventCategory, string> = {
  all: "All Sources",
  project_task: "Project Tasks",
  project_milestone: "Project Milestones",
  crm_task: "CRM Follow-Ups",
  leave_request: "HR Leave",
  invoice: "Open Invoices",
};

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

function currentIsoMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

function shiftIsoMonth(month: string, delta: number): string {
  const [yStr, mStr] = month.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return currentIsoMonth();
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
}

function formatMonthHeading(month: string): string {
  const [yStr, mStr] = month.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return month;
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, 1)));
}

function buildMonthGridDays(
  month: string,
): Array<{ date: string | null; dayNumber: number | null }> {
  const [yStr, mStr] = month.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return [];
  const firstDay = new Date(Date.UTC(y, m - 1, 1));
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  // Convert Sunday=0..Saturday=6 into Monday=0..Sunday=6
  const startOffset = (firstDay.getUTCDay() + 6) % 7;
  const cells: Array<{ date: string | null; dayNumber: number | null }> = [];
  for (let i = 0; i < startOffset; i++) {
    cells.push({ date: null, dayNumber: null });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${month}-${String(d).padStart(2, "0")}`;
    cells.push({ date: iso, dayNumber: d });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ date: null, dayNumber: null });
  }
  return cells;
}

function isForbiddenError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /forbidden/i.test(msg);
}

function sourceTone(
  source: CalendarEventDto["source"],
): "default" | "success" | "warning" | "danger" {
  switch (source) {
    case "project_milestone":
      return "success";
    case "invoice":
      return "warning";
    case "leave_request":
      return "danger";
    default:
      return "default";
  }
}

export function CalendarWorkspace({
  initialMonth,
  onMonthChange,
}: {
  initialMonth?: string | undefined;
  onMonthChange?: ((month: string) => void) | undefined;
}) {
  const [month, setMonth] = useState<string>(
    initialMonth && /^\d{4}-\d{2}$/.test(initialMonth) ? initialMonth : currentIsoMonth(),
  );
  const [category, setCategory] = useState<EventCategory>("all");
  const [viewMode, setViewMode] = useState<"month" | "list">("month");
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [data, setData] = useState<CalendarData | null>(null);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (initialMonth && /^\d{4}-\d{2}$/.test(initialMonth)) {
      setMonth(initialMonth);
    }
  }, [initialMonth]);

  const loadEvents = useCallback(async () => {
    setLoading(true);
    setForbidden(false);
    setLoadError(null);
    try {
      const res = await getCalendarEventsFn({ data: { month } });
      setData(res);
    } catch (err) {
      if (isForbiddenError(err)) {
        setForbidden(true);
      } else {
        setLoadError(err instanceof Error ? err.message : "Failed to load calendar schedule.");
      }
    } finally {
      setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  function updateMonth(nextMonth: string) {
    if (!/^\d{4}-\d{2}$/.test(nextMonth)) return;
    setMonth(nextMonth);
    setSelectedDate(null);
    onMonthChange?.(nextMonth);
  }

  const filteredEvents = useMemo(() => {
    const events = data?.events ?? [];
    if (category === "all") return events;
    return events.filter((ev) => ev.source === category);
  }, [data?.events, category]);

  const agendaEvents = useMemo(() => {
    if (!selectedDate) return filteredEvents;
    return filteredEvents.filter((ev) => {
      if (ev.date === selectedDate) return true;
      if (ev.endDate && selectedDate >= ev.date && selectedDate <= ev.endDate) return true;
      return false;
    });
  }, [filteredEvents, selectedDate]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEventDto[]>();
    for (const ev of filteredEvents) {
      const list = map.get(ev.date) ?? [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [filteredEvents]);

  const gridCells = useMemo(() => buildMonthGridDays(month), [month]);
  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);

  if (forbidden) {
    return (
      <AdminPage>
        <AdminPageHeader
          eyebrow="Schedule"
          title="Operational Calendar"
          description="Live PostgreSQL schedule across tasks, milestones, leave, and invoices."
        />
        <AdminCard>
          <AdminEmptyState
            title="Access Restricted"
            description="Your role does not have permission to view calendar events."
          />
        </AdminCard>
      </AdminPage>
    );
  }

  return (
    <AdminPage>
      <AdminPageHeader
        eyebrow="Schedule"
        title="Operational Calendar"
        description="Live PostgreSQL operational schedule across project tasks, milestones, CRM follow-ups, HR leave, and open invoices."
        actions={
          <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
            <AdminButton
              type="button"
              variant={viewMode === "month" ? "primary" : "secondary"}
              onClick={() => setViewMode("month")}
            >
              <CalendarIcon size={15} /> Month Grid
            </AdminButton>
            <AdminButton
              type="button"
              variant={viewMode === "list" ? "primary" : "secondary"}
              onClick={() => setViewMode("list")}
            >
              Agenda List
            </AdminButton>
            <AdminButton type="button" variant="secondary" onClick={() => void loadEvents()}>
              <RefreshCw size={15} /> Refresh
            </AdminButton>
          </div>
        }
      />

      <div
        style={{
          padding: "0.7rem 1rem",
          borderRadius: "10px",
          background: "#faf7ff",
          border: "1px solid var(--admin-border)",
          fontSize: "0.83rem",
          color: "var(--admin-ink-soft)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "0.5rem",
        }}
      >
        <span>
          Source: <strong>PostgreSQL 16 live tables</strong> (external Google Calendar sync is
          disabled).
        </span>
        {data && (
          <span>
            Active feeds:{" "}
            {[
              data.permissions.projects && "Projects",
              data.permissions.crm && "CRM",
              data.permissions.hr && "HR Leave",
              data.permissions.finance && "Invoices",
            ]
              .filter(Boolean)
              .join(" · ") || "None"}
          </span>
        )}
      </div>

      {loadError && (
        <AdminCard>
          <AdminEmptyState
            title="Unable to load calendar"
            description={loadError}
            action={
              <AdminButton type="button" onClick={() => void loadEvents()}>
                Retry
              </AdminButton>
            }
          />
        </AdminCard>
      )}

      {/* Navigation & Filters */}
      <AdminCard>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            flexWrap: "wrap",
            gap: "0.8rem",
            marginBottom: "1rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.45rem", flexWrap: "wrap" }}>
            <AdminButton
              type="button"
              variant="secondary"
              aria-label="Previous month"
              onClick={() => updateMonth(shiftIsoMonth(month, -1))}
            >
              <ChevronLeft size={16} />
            </AdminButton>
            <strong
              style={{
                minWidth: "150px",
                textAlign: "center",
                fontSize: "1.05rem",
                color: "var(--admin-ink)",
              }}
            >
              {formatMonthHeading(month)}
            </strong>
            <AdminButton
              type="button"
              variant="secondary"
              aria-label="Next month"
              onClick={() => updateMonth(shiftIsoMonth(month, 1))}
            >
              <ChevronRight size={16} />
            </AdminButton>
            <AdminButton
              type="button"
              variant="ghost"
              onClick={() => updateMonth(currentIsoMonth())}
            >
              Today
            </AdminButton>
          </div>

          <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap", alignItems: "flex-end" }}>
            <label style={{ minWidth: "150px" }}>
              Jump to Month
              <input type="month" value={month} onChange={(e) => updateMonth(e.target.value)} />
            </label>
            <label style={{ minWidth: "180px" }}>
              Category
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as EventCategory)}
              >
                {(Object.keys(CATEGORY_LABELS) as EventCategory[]).map((key) => (
                  <option key={key} value={key}>
                    {CATEGORY_LABELS[key]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {loading && !data ? (
          <p style={{ color: "var(--admin-ink-soft)" }}>Loading schedule…</p>
        ) : null}

        {viewMode === "month" && (
          <div className="admin-table-wrap">
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(7, minmax(120px, 1fr))",
                minWidth: "840px",
              }}
            >
              {WEEKDAYS.map((day) => (
                <div
                  key={day}
                  style={{
                    padding: "0.6rem",
                    fontSize: "0.75rem",
                    fontWeight: 700,
                    color: "var(--admin-ink-soft)",
                    background: "#faf7ff",
                    borderBottom: "1px solid var(--admin-border)",
                    borderRight: "1px solid var(--admin-border)",
                  }}
                >
                  {day}
                </div>
              ))}
              {gridCells.map((cell, idx) => {
                const dayEvents = cell.date ? (eventsByDate.get(cell.date) ?? []) : [];
                const isToday = cell.date === todayIso;
                return (
                  <div
                    key={cell.date ?? `empty-${idx}`}
                    style={{
                      minHeight: "105px",
                      padding: "0.45rem",
                      borderBottom: "1px solid var(--admin-border)",
                      borderRight: "1px solid var(--admin-border)",
                      background: !cell.date ? "#faf9fc" : isToday ? "#f5f0ff" : "#ffffff",
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.3rem",
                    }}
                  >
                    {cell.dayNumber !== null && (
                      <div
                        style={{
                          fontSize: "0.78rem",
                          fontWeight: isToday ? 700 : 600,
                          color: isToday ? "var(--admin-accent)" : "var(--admin-ink)",
                        }}
                      >
                        {cell.dayNumber}
                      </div>
                    )}
                    {dayEvents.slice(0, 3).map((ev) => (
                      <a
                        key={ev.id}
                        href={ev.linkUrl}
                        style={{
                          display: "block",
                          padding: "0.22rem 0.4rem",
                          borderRadius: "6px",
                          background: "#f3ecff",
                          color: "var(--admin-ink)",
                          fontSize: "0.72rem",
                          fontWeight: 600,
                          textDecoration: "none",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                        title={`${CATEGORY_LABELS[ev.source]}: ${ev.title}`}
                      >
                        {ev.title}
                      </a>
                    ))}
                    {dayEvents.length > 3 && cell.date && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDate(cell.date);
                          setViewMode("list");
                        }}
                        style={{
                          border: "1px solid var(--admin-border)",
                          borderRadius: "6px",
                          background: "#faf7ff",
                          padding: "0.18rem 0.4rem",
                          fontSize: "0.7rem",
                          fontWeight: 600,
                          color: "var(--admin-accent)",
                          cursor: "pointer",
                          textAlign: "left",
                        }}
                        aria-label={`View all ${dayEvents.length} events on ${cell.date}`}
                      >
                        +{dayEvents.length - 3} more
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </AdminCard>

      {/* Agenda List (always visible for quick inspection & accessibility) */}
      <AdminSection
        title={
          selectedDate
            ? `Scheduled Items for ${selectedDate} (${agendaEvents.length})`
            : `Scheduled Items (${agendaEvents.length})`
        }
      >
        {selectedDate && (
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "0.5rem",
              marginBottom: "0.75rem",
            }}
          >
            <span style={{ fontSize: "0.82rem", color: "var(--admin-ink-soft)" }}>
              Filtered to day <strong>{selectedDate}</strong>
            </span>
            <AdminButton
              type="button"
              variant="secondary"
              onClick={() => setSelectedDate(null)}
              style={{ minHeight: "32px", padding: "0 0.7rem", fontSize: "0.78rem" }}
            >
              Show Full Month ({filteredEvents.length})
            </AdminButton>
          </div>
        )}
        {agendaEvents.length === 0 ? (
          <AdminEmptyState
            title={
              selectedDate
                ? `No scheduled items for ${selectedDate}`
                : "No scheduled items for this month"
            }
            description={
              selectedDate
                ? "Clear the date filter to view all scheduled items for this month."
                : "Try navigating to another month or selecting All Sources."
            }
          />
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Source</th>
                  <th>Item</th>
                  <th>Context</th>
                  <th>Status</th>
                  <th>Link</th>
                </tr>
              </thead>
              <tbody>
                {agendaEvents.map((ev) => (
                  <tr key={ev.id}>
                    <td>
                      <strong>{ev.date}</strong>
                      {ev.endDate ? ` → ${ev.endDate}` : ""}
                    </td>
                    <td>
                      <AdminStatusBadge tone={sourceTone(ev.source)}>
                        {CATEGORY_LABELS[ev.source]}
                      </AdminStatusBadge>
                    </td>
                    <td>
                      <strong style={{ color: "var(--admin-ink)" }}>{ev.title}</strong>
                    </td>
                    <td>{ev.meta ?? "—"}</td>
                    <td>{ev.status}</td>
                    <td>
                      <a
                        href={ev.linkUrl}
                        className="btn-secondary"
                        style={{ minHeight: "32px", padding: "0 0.65rem", fontSize: "0.78rem" }}
                      >
                        Open <ExternalLink size={12} />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdminSection>
    </AdminPage>
  );
}
