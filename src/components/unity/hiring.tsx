import { useState, useEffect } from "react";
import { readHiring, changeHiring, type Case } from "@/lib/hiring-admin";
import { inputs, moves } from "@/lib/hiring";
export function Hiring({ people }: { people: boolean }) {
  const [info, set] = useState<Awaited<ReturnType<typeof readHiring>>>(),
    [msg, say] = useState("Loading…"),
    [search, find] = useState(""),
    [filter, stage] = useState(""),
    [board, toggle] = useState(false),
    [id, open] = useState(""),
    [action, choose] = useState(""),
    [busy, lock] = useState(false);
  async function load(message = "") {
    try {
      set(await readHiring());
      say(message);
    } catch (e) {
      say(String(e));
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
  const link = (x: Case) => (
    <button
      type="button"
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
      <h1>{people ? "Personnel" : "Recruitment"}</h1>
      <nav>
        {["careers", "recruitment", "email", "contracts", "people"].map((x) => (
          <a key={x} href={"/admin/" + x}>
            {x}
          </a>
        ))}
      </nav>
      <p role="status">
        {msg}{" "}
        <button disabled={busy} onClick={() => load()}>
          Refresh
        </button>
      </p>
      {info && (
        <>
          <p>
            {info.jobs} open jobs · {rows.length} applications ·{" "}
            {rows.filter((x) => x.person).length} personnel
          </p>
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
                {title}
              </div>
            ))}
          </div>
          <p>
            Calendar {info.calendar ? "configured" : "disconnected"} · Signing{" "}
            {info.sign ? "configured" : "disabled"} · SMTP {info.mail ? "enabled" : "disabled"}
          </p>
          <input
            aria-label="Search candidates"
            placeholder="Search name, email, role or recruiter"
            value={search}
            onChange={(e) => find(e.target.value)}
          />
          <select aria-label="Stage" value={filter} onChange={(e) => stage(e.target.value)}>
            <option value="">All stages</option>
            {stages.map((s) => (
              <option key={s} value={s}>
                {s} ({all.filter((x) => x.status === s).length})
              </option>
            ))}
          </select>
          <button onClick={() => toggle(!board)}>{board ? "Table" : "Board"}</button>
          {!items.length ? (
            <p>No matching records.</p>
          ) : board ? (
            <div className="lanes">
              {stages
                .filter((s) => !filter || filter === s)
                .map((s) => (
                  <article key={s}>
                    <h3>{s}</h3>
                    {items
                      .filter((x) => x.status === s)
                      .map((x) => (
                        <p key={x.id}>
                          {link(x)} {x.title}
                        </p>
                      ))}
                  </article>
                ))}
            </div>
          ) : (
            <div className="lanes">
              <table>
                <thead>
                  <tr>
                    <th>Candidate</th>
                    <th>Position</th>
                    <th>Stage</th>
                    <th>Recruiter</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((x) => (
                    <tr key={x.id}>
                      <td>{link(x)}</td>
                      <td>{x.title}</td>
                      <td>{x.status}</td>
                      <td>{x.owner || "Unassigned"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {item && (
            <article>
              <h2>
                {item.name} · {item.status}
              </h2>
              <p>
                {item.email} · {item.phone}
              </p>
              <p>{item.note}</p>
              {rows
                .filter((x) => x.email === item.email)
                .map((x) => (
                  <p key={x.id}>
                    {link(x)} · {x.title}{" "}
                    {/^\/api\/(resumes|email-attachments|media)\//.test(x.cv) && (
                      <a href={x.cv}>Download CV</a>
                    )}
                  </p>
                ))}
              {item.contract && (
                <p>
                  <a href="/admin/contracts">Agreement {item.contract}</a> · {item.agreement}
                </p>
              )}
              {["original", "signed", "certificate"].map((k) =>
                item.details?.[k] ? (
                  <a key={k} href={"/api/hiring-files/" + item.id + "/" + k}>
                    {k} PDF{" "}
                  </a>
                ) : null,
              )}
              {item.revision === null ? (
                <p>Reconcile legacy job or duplicate before processing.</p>
              ) : (
                <form
                  key={item.id + action + item.revision}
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
                      say(String(error));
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
                          {info.templates.map((t) => (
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
                  <button className="button" disabled={busy || !action}>
                    {busy ? "Saving…" : action || "Save"}
                  </button>
                </form>
              )}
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
            </article>
          )}
        </>
      )}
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
