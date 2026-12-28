import { Link } from "@tanstack/react-router";
import { RefreshCw, Search, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { inputs, moves } from "@/lib/hiring";
import { changeHiring, readHiring, type Case } from "@/lib/hiring-admin";
import { screenHiringCaseFn } from "@/lib/internal-ai";
import {
  AdminButton,
  AdminCard,
  AdminEmptyState,
  AdminPage,
  AdminPageHeader,
  AdminStatusBadge,
} from "./admin-ui";

function statusTone(status: string): "default" | "success" | "warning" | "danger" {
  if (["Active", "Approved", "Shortlisted", "Offered"].includes(status)) return "success";
  if (
    [
      "New",
      "Scheduled",
      "Reviewing",
      "Draft",
      "Onboarding",
      "Agreement",
      "Prepared",
      "Sent",
    ].includes(status)
  )
    return "warning";
  if (["Rejected", "Withdrawn", "Offboarded"].includes(status)) return "danger";
  return "default";
}

type AiScreeningInfo = {
  score: number;
  shortlisted: boolean;
  reason: string;
  mode?: string;
  screenedAt?: string;
};

function getAiScreening(details: Record<string, unknown> | undefined): AiScreeningInfo | null {
  const raw = details?.["aiScreening"];
  if (!raw || typeof raw !== "object") return null;
  const rec = raw as Record<string, unknown>;
  if (typeof rec["score"] !== "number") return null;
  return {
    score: rec["score"],
    shortlisted: Boolean(rec["shortlisted"]),
    reason: typeof rec["reason"] === "string" ? rec["reason"] : "",
    ...(typeof rec["mode"] === "string" ? { mode: rec["mode"] } : {}),
    ...(typeof rec["screenedAt"] === "string" ? { screenedAt: rec["screenedAt"] } : {}),
  };
}

export function Hiring({ people }: { people: boolean }) {
  const [info, set] = useState<Awaited<ReturnType<typeof readHiring>>>(),
    [msg, say] = useState("Loading…"),
    [loading, setLoading] = useState(true),
    [loadError, setLoadError] = useState(""),
    [search, find] = useState(""),
    [filter, stage] = useState(""),
    [board, toggle] = useState(false),
    [id, open] = useState(""),
    [action, choose] = useState(""),
    [busy, lock] = useState(false),
    [screeningBusy, setScreeningBusy] = useState(false);

  const drawerCloseRef = useRef<HTMLButtonElement>(null);

  async function load(message = "") {
    setLoading(true);
    setLoadError("");
    try {
      set(await readHiring());
      say(message);
    } catch (e) {
      const errText = e instanceof Error ? e.message : String(e);
      setLoadError(errText);
      say(errText);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const rows: Case[] = info ? JSON.parse(info.data) : [];
  const all = rows.filter((x) => !people || x.person);
  const stages = Array.from(new Set(all.map((x) => x.status)));
  const items = all.filter(
    (x) =>
      (!filter || x.status === filter) &&
      [x.name, x.email, x.title, x.owner].join(" ").toLowerCase().includes(search.toLowerCase()),
  );
  const item = all.find((x) => x.id === id);

  useEffect(() => {
    if (!item) return;
    drawerCloseRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        open("");
        choose("");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [item]);

  const link = (x: Case) => (
    <button
      type="button"
      className="hiring-record-link"
      onClick={() => {
        open(x.id);
        choose("");
      }}
    >
      {x.name}
    </button>
  );

  return (
    <section className="hiring">
      <AdminPage>
        <AdminPageHeader
          eyebrow={people ? "People & Recruitment → Personnel" : "People & Recruitment → Hiring"}
          title={people ? "Personnel" : "Recruitment"}
          description={
            people
              ? "Manage onboarded personnel, active contractor records, and offboarding."
              : "Review applicants, schedule interviews, issue offers, and track verified agreements."
          }
          actions={
            <div className="hiring-header-actions">
              <p role="status" className="hiring-status-line">
                {msg && <span>{msg}</span>}
                <AdminButton
                  type="button"
                  variant="secondary"
                  disabled={busy || loading}
                  onClick={() => void load()}
                >
                  <RefreshCw size={14} className={loading ? "spin" : ""} />
                  {loading ? "Refreshing…" : "Refresh"}
                </AdminButton>
              </p>
            </div>
          }
        />

        <nav aria-label="Hiring sections" className="filter-tabs admin-tabs hiring-nav-tabs">
          <Link to="/admin/$section" params={{ section: "careers" }}>
            Careers
          </Link>
          <Link
            to="/admin/$section"
            params={{ section: "recruitment" }}
            className={!people ? "active" : ""}
          >
            Recruitment
          </Link>
          <Link to="/admin/email">Email</Link>
          <Link to="/admin/contracts">Contracts</Link>
          <Link
            to="/admin/$section"
            params={{ section: "people" }}
            className={people ? "active" : ""}
          >
            Personnel
          </Link>
        </nav>

        {loadError && (
          <div role="alert" className="hiring-error-banner">
            <span>{loadError}</span>
            <AdminButton
              type="button"
              variant="secondary"
              disabled={busy || loading}
              onClick={() => void load()}
            >
              Retry
            </AdminButton>
          </div>
        )}

        {!info && loading && !loadError && (
          <AdminCard>
            <p style={{ margin: 0, color: "var(--admin-ink-soft)" }}>
              Loading {people ? "personnel" : "recruitment"}…
            </p>
          </AdminCard>
        )}

        {info && (
          <>
            <AdminCard>
              <div className="hiring-summary-strip">
                <span>
                  {info.jobs} open jobs · {rows.length} applications ·{" "}
                  {rows.filter((x) => x.person).length} personnel
                </span>
                <span>
                  Calendar {info.calendar ? "configured" : "disconnected"} · Signing{" "}
                  {info.sign ? "configured" : "disabled"} · SMTP{" "}
                  {info.mail ? "enabled" : "disabled"}
                </span>
              </div>

              <div className="hiring-stats">
                {Object.entries({
                  New: ["New"],
                  Interviews: ["Scheduled"],
                  Offers: ["Draft", "Reviewing", "Approved", "Offered"],
                  Agreements: ["Agreement", "Prepared", "Sent"],
                  Onboarding: ["Onboarding"],
                  Active: ["Active"],
                }).map(([title, states]) => (
                  <div key={title}>
                    <strong>{rows.filter((r) => states.includes(r.status)).length}</strong>
                    <span>{title}</span>
                  </div>
                ))}
              </div>
            </AdminCard>

            <AdminCard>
              <div className="hiring-toolbar">
                <label className="search-field hiring-search">
                  <Search size={15} />
                  <input
                    aria-label="Search candidates"
                    placeholder="Search name, email, role or recruiter"
                    value={search}
                    onChange={(e) => find(e.target.value)}
                  />
                </label>
                <div className="hiring-toolbar-controls">
                  <select aria-label="Stage" value={filter} onChange={(e) => stage(e.target.value)}>
                    <option value="">All stages</option>
                    {stages.map((s) => (
                      <option key={s} value={s}>
                        {s} ({all.filter((x) => x.status === s).length})
                      </option>
                    ))}
                  </select>
                  <AdminButton type="button" variant="secondary" onClick={() => toggle(!board)}>
                    {board ? "Table" : "Board"}
                  </AdminButton>
                </div>
              </div>

              {!items.length ? (
                <AdminEmptyState
                  title="No matching records."
                  description="Adjust your search or stage filter, or refresh to check for new records."
                  action={
                    (search || filter) && (
                      <AdminButton
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          find("");
                          stage("");
                        }}
                      >
                        Clear filters
                      </AdminButton>
                    )
                  }
                />
              ) : board ? (
                <div className="hiring-board">
                  {stages
                    .filter((s) => !filter || filter === s)
                    .map((s) => (
                      <article key={s} className="hiring-lane">
                        <div className="hiring-lane-head">
                          <h3>{s}</h3>
                          <AdminStatusBadge tone={statusTone(s)}>
                            {items.filter((x) => x.status === s).length}
                          </AdminStatusBadge>
                        </div>
                        <div className="hiring-lane-cards">
                          {items
                            .filter((x) => x.status === s)
                            .map((x) => (
                              <div key={x.id} className="hiring-board-card">
                                {link(x)}
                                <span>{x.title}</span>
                                <small>{x.owner || "Unassigned"}</small>
                              </div>
                            ))}
                        </div>
                      </article>
                    ))}
                </div>
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Candidate</th>
                        <th>Position</th>
                        <th>Stage</th>
                        <th>Recruiter</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((x) => {
                        const screening = getAiScreening(x.details);
                        return (
                          <tr key={x.id}>
                            <td>
                              {link(x)}
                              {screening && (
                                <div style={{ marginTop: "0.2rem" }}>
                                  <AdminStatusBadge
                                    tone={screening.shortlisted ? "success" : "warning"}
                                  >
                                    AI {screening.score}%
                                  </AdminStatusBadge>
                                </div>
                              )}
                            </td>
                            <td>{x.title}</td>
                            <td>
                              <AdminStatusBadge tone={statusTone(x.status)}>
                                {x.status}
                              </AdminStatusBadge>
                            </td>
                            <td>{x.owner || "Unassigned"}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </AdminCard>
          </>
        )}

        {item && (
          <div
            className="hiring-drawer-backdrop"
            role="presentation"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                open("");
                choose("");
              }
            }}
          >
            <article
              className="hiring-drawer-panel"
              role="dialog"
              aria-modal="true"
              aria-labelledby="hiring-drawer-title"
            >
              <div className="hiring-drawer-head">
                <div>
                  <h2 id="hiring-drawer-title">
                    {item.name} · {item.status}
                  </h2>
                  <p className="hiring-drawer-meta">
                    {item.email}
                    {item.phone ? ` · ${item.phone}` : ""}
                  </p>
                </div>
                <AdminButton
                  ref={drawerCloseRef}
                  type="button"
                  variant="ghost"
                  aria-label="Close details"
                  onClick={() => {
                    open("");
                    choose("");
                  }}
                >
                  <X size={16} />
                </AdminButton>
              </div>

              {item.note && <p className="hiring-drawer-note">{item.note}</p>}

              {(() => {
                const screening = getAiScreening(item.details);
                return (
                  <div
                    style={{
                      padding: "0.75rem 0.9rem",
                      borderRadius: "10px",
                      border: "1px solid var(--admin-border, #e5e7eb)",
                      background: "rgba(90, 40, 127, 0.04)",
                      display: "grid",
                      gap: "0.45rem",
                      marginBottom: "0.75rem",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "0.5rem",
                        flexWrap: "wrap",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                        <strong style={{ fontSize: "0.86rem" }}>AI Candidate Screening</strong>
                        {screening && (
                          <AdminStatusBadge tone={screening.shortlisted ? "success" : "warning"}>
                            Score {screening.score}% ·{" "}
                            {screening.shortlisted ? "Shortlisted" : "Manual Review"}
                          </AdminStatusBadge>
                        )}
                      </div>
                      <AdminButton
                        type="button"
                        variant="secondary"
                        disabled={busy || screeningBusy || item.revision === null}
                        onClick={async () => {
                          setScreeningBusy(true);
                          setLoadError("");
                          try {
                            const res = await screenHiringCaseFn({
                              data: { applicationId: item.id },
                            });
                            await load(
                              `AI Screened · ${res.screening.score}% (${res.screening.mode})`,
                            );
                          } catch (error) {
                            const errText = error instanceof Error ? error.message : String(error);
                            setLoadError(errText);
                            say(errText);
                          } finally {
                            setScreeningBusy(false);
                          }
                        }}
                      >
                        <Sparkles size={14} />
                        {screeningBusy ? "Screening…" : "Run AI Screening"}
                      </AdminButton>
                    </div>
                    {screening ? (
                      <div style={{ fontSize: "0.82rem", color: "var(--admin-ink-soft)" }}>
                        <p style={{ margin: "0 0 0.2rem" }}>{screening.reason}</p>
                        <small>
                          Mode: {screening.mode ?? "local"}
                          {screening.screenedAt
                            ? ` · Screened ${new Date(screening.screenedAt).toLocaleString()}`
                            : ""}
                        </small>
                      </div>
                    ) : (
                      <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--admin-ink-soft)" }}>
                        Advisory screening evaluates role keywords, cover note, and resume text
                        without sending emails or changing stage automatically.
                      </p>
                    )}
                  </div>
                );
              })()}

              <div className="hiring-drawer-links">
                {rows
                  .filter((x) => x.email === item.email)
                  .map((x) => (
                    <div key={x.id} className="hiring-related-row">
                      {link(x)} <span>· {x.title}</span>
                      {/^\/api\/(resumes|email-attachments|media)\//.test(x.cv) && (
                        <a href={x.cv} className="btn-secondary">
                          Download CV
                        </a>
                      )}
                    </div>
                  ))}
                {item.contract && (
                  <div className="hiring-related-row">
                    <Link to="/admin/contracts" className="btn-secondary">
                      Agreement {item.contract}
                    </Link>
                    <span>· {item.agreement}</span>
                  </div>
                )}
                {["original", "signed", "certificate"].some((k) => item.details?.[k]) && (
                  <div className="hiring-pdf-links">
                    {["original", "signed", "certificate"].map((k) =>
                      item.details?.[k] ? (
                        <a
                          key={k}
                          href={"/api/hiring-files/" + item.id + "/" + k}
                          className="btn-secondary"
                        >
                          {k} PDF
                        </a>
                      ) : null,
                    )}
                  </div>
                )}
              </div>

              {item.revision === null ? (
                <p role="alert" className="hiring-error-banner">
                  Reconcile legacy job or duplicate before processing.
                </p>
              ) : (
                <form
                  key={item.id + action + item.revision}
                  className="hiring-action-form"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    lock(true);
                    try {
                      const fields = Object.fromEntries(new FormData(e.currentTarget)) as Record<
                        string,
                        string
                      >;
                      const result = await changeHiring({
                        data: { id: item.id, revision: item.revision!, action, fields },
                      });
                      choose("");
                      await load("Saved · " + result);
                    } catch (error) {
                      const errText = error instanceof Error ? error.message : String(error);
                      setLoadError(errText);
                      say(errText);
                    } finally {
                      lock(false);
                    }
                  }}
                >
                  <label>
                    Action
                    <select required value={action} onChange={(e) => choose(e.target.value)}>
                      <option value="">Choose action</option>
                      {[...(moves[item.status] || []), "Note", "Assign"].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  {inputs[action]?.map((k) => (
                    <label key={k}>
                      {k}
                      {k === "Template ID" ? (
                        <select name={k} required>
                          <option value="">Select approved template</option>
                          {(info?.templates ?? []).map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} · {t.keys.join(", ")}
                            </option>
                          ))}
                        </select>
                      ) : ["Activate", "Offboard"].includes(action) ? (
                        <input type="checkbox" name={k} value="Confirmed" required />
                      ) : k === "Attendance" || k === "Company signature" ? (
                        <select required name={k}>
                          {(k === "Attendance" ? ["Present", "Absent"] : ["Yes", "No"]).map((v) => (
                            <option key={v}>{v}</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          required
                          name={k}
                          type={
                            k.endsWith("UTC")
                              ? "datetime-local"
                              : k.endsWith("date") || k === "Contract expiry"
                                ? "date"
                                : k.endsWith("email")
                                  ? "email"
                                  : k === "Minutes"
                                    ? "number"
                                    : "text"
                          }
                        />
                      )}
                    </label>
                  ))}
                  {action === "Invite" && (
                    <label>
                      <input type="checkbox" required /> I checked the original PDF and the required
                      signers.
                    </label>
                  )}
                  <div className="hiring-form-actions">
                    <AdminButton type="submit" disabled={busy || !action}>
                      {busy ? "Saving…" : action || "Save"}
                    </AdminButton>
                  </div>
                </form>
              )}

              <div className="hiring-details-stack">
                {Object.entries({
                  Profile: item.details,
                  Personnel: item.person,
                  History: item.history,
                  Outbox: item.mail,
                  Conversations: item.threads,
                }).map(([k, v]) =>
                  v ? (
                    <details key={k}>
                      <summary>{k}</summary>
                      <RecordView value={v} />
                    </details>
                  ) : null,
                )}
              </div>
            </article>
          </div>
        )}
      </AdminPage>
    </section>
  );
}

function RecordView({ value }: { value: unknown }) {
  if (Array.isArray(value))
    return value.length ? (
      <ol>
        {value.map((entry, i) => (
          <li key={i}>
            <RecordView value={entry} />
          </li>
        ))}
      </ol>
    ) : (
      <p>No entries yet.</p>
    );
  if (value && typeof value === "object")
    return (
      <dl>
        {Object.entries(value).map(([key, entry]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>
              <RecordView value={entry} />
            </dd>
          </div>
        ))}
      </dl>
    );
  return <span>{String(value ?? "—")}</span>;
}
