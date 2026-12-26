import {
  Archive,
  ArchiveRestore,
  Briefcase,
  CheckCircle2,
  Download,
  Forward,
  Inbox,
  Mail,
  MailPlus,
  Paperclip,
  RefreshCw,
  Reply,
  ReplyAll,
  Search,
  Send,
  Settings2,
  Star,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useDemo } from "./demo-context";
import { RichTextEditor } from "./rich-text-editor";
import {
  convertEmailToLeadFn,
  createCandidateFromEmailFn,
  getEmailSettingsFn,
  getEmailThreadFn,
  listEmailInboxFn,
  saveEmailNotificationPrefsFn,
  sendBusinessEmailFn,
  testMailboxConnectionFn,
  triggerEmailSyncFn,
  updateEmailThreadFn,
} from "@/lib/email-admin";
import type { EmailFolderView, EmailNotificationPrefs } from "@/server/email/email-repository";

type ThreadSummary = Awaited<ReturnType<typeof listEmailInboxFn>>["items"][number];
type ThreadDetail = Awaited<ReturnType<typeof getEmailThreadFn>>;
type EmailSettingsData = Awaited<ReturnType<typeof getEmailSettingsFn>>;

const FOLDERS: { key: EmailFolderView; label: string; Icon: typeof Inbox }[] = [
  { key: "all", label: "All Inboxes", Icon: Inbox },
  { key: "business", label: "Business Inquiries", Icon: Mail },
  { key: "careers", label: "Career Emails", Icon: Briefcase },
  { key: "unread", label: "Unread", Icon: Mail },
  { key: "starred", label: "Starred", Icon: Star },
  { key: "sent", label: "Sent", Icon: Send },
  { key: "archived", label: "Archived", Icon: Archive },
];

export function EmailManager({ initialFolder = "all" }: { initialFolder?: EmailFolderView }) {
  const { collections } = useDemo();
  const [folder, setFolder] = useState<EmailFolderView>(initialFolder);
  const [viewMode, setViewMode] = useState<"inbox" | "settings">("inbox");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [convertingLead, setConvertingLead] = useState(false);
  const [convertingCandidate, setConvertingCandidate] = useState(false);

  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [accounts, setAccounts] = useState<
    Awaited<ReturnType<typeof listEmailInboxFn>>["accounts"]
  >([]);
  const [admins, setAdmins] = useState<Awaited<ReturnType<typeof listEmailInboxFn>>["admins"]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ThreadDetail | null>(null);
  const [notesDraft, setNotesDraft] = useState("");
  const [selectedJobId, setSelectedJobId] = useState("");

  // Settings state
  const [settings, setSettings] = useState<EmailSettingsData | null>(null);
  const [testingMailbox, setTestingMailbox] = useState<string | null>(null);

  // Composer state
  const [composerOpen, setComposerOpen] = useState(false);
  const [fromAddress, setFromAddress] = useState("info@unitydatabasegroup.com");
  const [toInput, setToInput] = useState("");
  const [ccInput, setCcInput] = useState("");
  const [bccInput, setBccInput] = useState("");
  const [subjectInput, setSubjectInput] = useState("");
  const [bodyHtml, setBodyHtml] = useState("<p></p>");
  const [replyThreadId, setReplyThreadId] = useState<string | undefined>(undefined);
  const [replyInReplyTo, setReplyInReplyTo] = useState<string | undefined>(undefined);
  const [replyReferences, setReplyReferences] = useState<string[] | undefined>(undefined);
  const [composeAttachments, setComposeAttachments] = useState<
    { filename: string; mimeType: string; base64Data: string }[]
  >([]);
  const [sending, setSending] = useState(false);

  const jobs = collections.careers.filter((j) => j.status === "Published");

  const loadInbox = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listEmailInboxFn({
        data: {
          folder,
          ...(query.trim() ? { query: query.trim() } : {}),
          page,
          pageSize: 20,
        },
      });
      setThreads(res.items);
      setTotal(res.total);
      setAccounts(res.accounts);
      setAdmins(res.admins);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load inbox.");
    } finally {
      setLoading(false);
    }
  }, [folder, page, query]);

  const loadSettings = useCallback(async () => {
    try {
      const res = await getEmailSettingsFn();
      setSettings(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load email settings.");
    }
  }, []);

  useEffect(() => {
    setFolder(initialFolder);
    setPage(1);
  }, [initialFolder]);

  useEffect(() => {
    if (viewMode === "inbox") void loadInbox();
    else void loadSettings();
  }, [viewMode, loadInbox, loadSettings]);

  useEffect(() => {
    if (!composerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setComposerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [composerOpen]);

  const openThread = async (threadId: string) => {
    setSelectedThreadId(threadId);
    try {
      const res = await getEmailThreadFn({ data: { threadId } });
      setDetail(res);
      setNotesDraft(res.thread.internalNotes || "");
      setSelectedJobId(res.thread.linkedJobId || jobs[0]?.id || "");
      setThreads((prev) => prev.map((t) => (t.id === threadId ? { ...t, unreadCount: 0 } : t)));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load conversation.");
    }
  };

  const handleSyncNow = async () => {
    setSyncing(true);
    try {
      const res = await triggerEmailSyncFn();
      const inserted = res.results.reduce((acc, r) => acc + r.inserted, 0);
      const errors = res.results.filter((r) => r.error).map((r) => `${r.address}: ${r.error}`);
      if (errors.length > 0) {
        toast.warning(`Sync completed with notices: ${errors.join(" | ")}`);
      } else {
        toast.success(`Synced mailboxes (${inserted} new messages).`);
      }
      if (viewMode === "inbox") await loadInbox();
      else await loadSettings();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Sync failed.");
    } finally {
      setSyncing(false);
    }
  };

  const openComposer = (mode: "new" | "reply" | "replyAll" | "forward") => {
    setComposeAttachments([]);
    if (mode === "new" || !detail) {
      setFromAddress(
        folder === "careers" ? "career@unitydatabasegroup.com" : "info@unitydatabasegroup.com",
      );
      setToInput("");
      setCcInput("");
      setBccInput("");
      setSubjectInput("");
      setBodyHtml("<p></p>");
      setReplyThreadId(undefined);
      setReplyInReplyTo(undefined);
      setReplyReferences(undefined);
      setComposerOpen(true);
      return;
    }

    const lastMsg = detail.messages[detail.messages.length - 1];
    const defaultFrom =
      detail.thread.mailboxKey === "career"
        ? "career@unitydatabasegroup.com"
        : "info@unitydatabasegroup.com";
    setFromAddress(defaultFrom);
    setReplyThreadId(mode === "forward" ? undefined : detail.thread.id);
    setReplyInReplyTo(mode === "forward" ? undefined : lastMsg?.internetMessageId || undefined);
    setReplyReferences(
      mode === "forward"
        ? undefined
        : [
            ...(lastMsg?.referencesJson ?? []),
            ...(lastMsg?.internetMessageId ? [lastMsg.internetMessageId] : []),
          ],
    );

    if (mode === "reply") {
      setToInput(lastMsg?.senderEmail || "");
      setCcInput("");
      setSubjectInput(
        detail.thread.subject.toLowerCase().startsWith("re:")
          ? detail.thread.subject
          : `Re: ${detail.thread.subject}`,
      );
      setBodyHtml("<p></p>");
    } else if (mode === "replyAll") {
      const others = new Set<string>([
        ...(lastMsg?.senderEmail ? [lastMsg.senderEmail] : []),
        ...(lastMsg?.recipientsJson ?? []),
        ...(lastMsg?.ccJson ?? []),
      ]);
      others.delete("info@unitydatabasegroup.com");
      others.delete("career@unitydatabasegroup.com");
      setToInput(Array.from(others).join(", "));
      setCcInput("");
      setSubjectInput(
        detail.thread.subject.toLowerCase().startsWith("re:")
          ? detail.thread.subject
          : `Re: ${detail.thread.subject}`,
      );
      setBodyHtml("<p></p>");
    } else {
      setToInput("");
      setCcInput("");
      setSubjectInput(
        detail.thread.subject.toLowerCase().startsWith("fwd:")
          ? detail.thread.subject
          : `Fwd: ${detail.thread.subject}`,
      );
      setBodyHtml(
        `<p></p><blockquote><strong>Forwarded message from ${lastMsg?.senderEmail ?? ""}:</strong><br/>${lastMsg?.sanitizedHtmlBody || lastMsg?.textBody || ""}</blockquote>`,
      );
    }
    setComposerOpen(true);
  };

  const handleAttachmentPick = async (files: FileList | null) => {
    if (!files) return;
    const next: { filename: string; mimeType: string; base64Data: string }[] = [];
    for (const file of Array.from(files)) {
      if (file.size > 15 * 1024 * 1024) {
        toast.error(`${file.name} exceeds 15 MB limit.`);
        continue;
      }
      const base64Data = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => {
          const v = String(r.result ?? "");
          resolve(v.includes(",") ? v.split(",")[1]! : v);
        };
        r.onerror = () => reject(new Error("Read failed"));
        r.readAsDataURL(file);
      });
      next.push({
        filename: file.name,
        mimeType: file.type || "application/octet-stream",
        base64Data,
      });
    }
    setComposeAttachments((prev) => [...prev, ...next]);
  };

  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const parseAddrs = (s: string) =>
      s
        .split(/[,\s]+/)
        .map((x) => x.trim())
        .filter(Boolean);
    const to = parseAddrs(toInput);
    if (to.length === 0) {
      toast.error("Please enter at least one recipient.");
      return;
    }
    setSending(true);
    try {
      const res = await sendBusinessEmailFn({
        data: {
          fromAddress,
          to,
          cc: parseAddrs(ccInput),
          bcc: parseAddrs(bccInput),
          subject: subjectInput.trim() || "(No Subject)",
          html: bodyHtml,
          ...(replyThreadId ? { threadId: replyThreadId } : {}),
          ...(replyInReplyTo ? { inReplyTo: replyInReplyTo } : {}),
          ...(replyReferences ? { references: replyReferences } : {}),
          attachments: composeAttachments,
        },
      });
      toast.success(`Email sent from ${fromAddress}.`);
      setComposerOpen(false);
      await loadInbox();
      if (res.threadId) await openThread(res.threadId);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send email.");
    } finally {
      setSending(false);
    }
  };

  const handleThreadPatch = async (patch: Parameters<typeof updateEmailThreadFn>[0]["data"]) => {
    try {
      const updated = await updateEmailThreadFn({ data: patch });
      setDetail((prev) => (prev ? { ...prev, thread: updated } : prev));
      setThreads((prev) => prev.map((t) => (t.id === updated.id ? { ...t, ...updated } : t)));
      toast.success("Conversation updated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update conversation.");
    }
  };

  return (
    <div className="email-workspace">
      <div className="email-topbar surface-card">
        <div>
          <span className="eyebrow">BUSINESS EMAIL MANAGEMENT</span>
          <h2>Unified Admin Inbox</h2>
        </div>
        <div className="email-topbar-actions">
          <button type="button" className="button" onClick={() => openComposer("new")}>
            <MailPlus size={16} /> Compose
          </button>
          <button
            type="button"
            className="button button-outline"
            onClick={handleSyncNow}
            disabled={syncing}
          >
            <RefreshCw size={15} className={syncing ? "spin" : ""} />{" "}
            {syncing ? "Syncing..." : "Sync Mailboxes"}
          </button>
          <button
            type="button"
            className={viewMode === "settings" ? "button" : "button button-outline"}
            onClick={() => setViewMode(viewMode === "settings" ? "inbox" : "settings")}
          >
            <Settings2 size={15} /> Email Settings
          </button>
        </div>
      </div>

      {viewMode === "settings" ? (
        <div className="surface-card email-settings-panel">
          <h3>Namecheap Private Email &amp; Gmail Notification Settings</h3>
          {settings ? (
            <>
              <div className="email-settings-grid">
                <div className="admin-panel" style={{ padding: "18px" }}>
                  <h4>Mailboxes &amp; Connection Status</h4>
                  <p style={{ fontSize: "13px", color: "var(--muted-foreground)" }}>
                    IMAP: {settings.imapHost}:{settings.imapPort} · SMTP: {settings.smtpHost}:
                    {settings.smtpPort}
                  </p>
                  <div style={{ display: "grid", gap: "12px", marginTop: "12px" }}>
                    {settings.mailboxes.map((mb) => {
                      const acc = settings.accounts.find((a) => a.emailAddress === mb.address);
                      return (
                        <div
                          key={mb.key}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: "12px",
                            padding: "12px",
                            borderRadius: "10px",
                            border: "1px solid var(--border)",
                          }}
                        >
                          <div>
                            <strong>{mb.address}</strong>
                            <div style={{ fontSize: "12px", color: "var(--muted-foreground)" }}>
                              Env Credentials: {mb.configured ? "Configured" : "Not Set"} · IMAP:{" "}
                              {acc?.status ?? "Unknown"} · SMTP: {acc?.smtpStatus ?? "Unknown"}
                              {acc?.lastSyncError ? ` · Error: ${acc.lastSyncError}` : ""}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="button button-outline"
                            disabled={testingMailbox === mb.key}
                            onClick={async () => {
                              setTestingMailbox(mb.key);
                              try {
                                const res = await testMailboxConnectionFn({
                                  data: { mailboxKey: mb.key },
                                });
                                if (res.imap.ok && res.smtp.ok) {
                                  toast.success(`${mb.address}: IMAP & SMTP connected.`);
                                } else {
                                  toast.error(
                                    `${mb.address}: IMAP=${res.imap.error ?? "OK"} | SMTP=${res.smtp.error ?? "OK"}`,
                                  );
                                }
                                await loadSettings();
                              } finally {
                                setTestingMailbox(null);
                              }
                            }}
                          >
                            {testingMailbox === mb.key ? "Testing..." : "Test IMAP & SMTP"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="admin-panel" style={{ padding: "18px" }}>
                  <h4>Gmail Notifications ({settings.notificationEmail})</h4>
                  <p style={{ fontSize: "13px", color: "var(--muted-foreground)" }}>
                    Provider forwarding copies incoming emails to Gmail automatically. Enable app
                    notifications for website forms and admin assignments below:
                  </p>
                  <div style={{ display: "grid", gap: "10px", marginTop: "12px" }}>
                    {(
                      [
                        ["notifyWebsiteContact", "Website Contact Form Submissions"],
                        ["notifyWebsiteCareer", "Website Career Applications"],
                        ["notifyThreadAssigned", "Admin Email Assignment Alerts"],
                        ["notifyImapBusiness", "IMAP Synced Business Emails (if forwarding off)"],
                        ["notifyImapCareer", "IMAP Synced Career Emails (if forwarding off)"],
                      ] as [keyof EmailNotificationPrefs, string][]
                    ).map(([key, label]) => (
                      <label
                        key={key}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                          fontSize: "14px",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(settings.prefs[key])}
                          onChange={async (e) => {
                            try {
                              const updated = await saveEmailNotificationPrefsFn({
                                data: { [key]: e.target.checked },
                              });
                              setSettings((prev) => (prev ? { ...prev, prefs: updated } : prev));
                              toast.success("Notification preference saved.");
                            } catch (err) {
                              toast.error(
                                err instanceof Error
                                  ? err.message
                                  : "Failed to save notification preference.",
                              );
                            }
                          }}
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              <div className="admin-panel" style={{ padding: "18px", marginTop: "18px" }}>
                <h4>Synchronization Checkpoints</h4>
                {settings.history.length === 0 ? (
                  <p style={{ fontSize: "13px", color: "var(--muted-foreground)" }}>
                    No IMAP synchronization checkpoints recorded yet.
                  </p>
                ) : (
                  <div className="admin-table-wrap">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Account</th>
                          <th>Folder</th>
                          <th>UIDVALIDITY</th>
                          <th>Last UID</th>
                          <th>Last Success</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {settings.history.map((h) => (
                          <tr key={h.id}>
                            <td>{h.accountId}</td>
                            <td>{h.folder}</td>
                            <td>{h.uidValidity}</td>
                            <td>{h.lastProcessedUid}</td>
                            <td>
                              {h.lastSuccessAt
                                ? new Date(h.lastSuccessAt).toLocaleString()
                                : "Never"}
                            </td>
                            <td>{h.errorStatus || "Healthy"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          ) : (
            <p>Loading settings...</p>
          )}
        </div>
      ) : (
        <div className="email-panes">
          <aside className="surface-card email-folders">
            {FOLDERS.map(({ key, label, Icon }) => (
              <button
                key={key}
                type="button"
                className={folder === key ? "email-folder-btn active" : "email-folder-btn"}
                onClick={() => {
                  setFolder(key);
                  setPage(1);
                }}
              >
                <Icon size={16} />
                <span>{label}</span>
              </button>
            ))}
            <div className="email-mailbox-badges">
              {accounts.map((acc) => (
                <div key={acc.id} className="email-mailbox-chip">
                  <strong>{acc.emailAddress}</strong>
                  <span>{acc.status}</span>
                </div>
              ))}
            </div>
          </aside>

          <section className="surface-card email-list-pane">
            <div className="email-search-bar">
              <Search size={15} />
              <input
                placeholder="Search sender, subject, or body..."
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            {loading ? (
              <p className="email-empty">Loading conversations...</p>
            ) : threads.length === 0 ? (
              <div className="email-empty">
                <p>No emails in this folder yet.</p>
                <span>Configure Namecheap credentials or click Sync Mailboxes.</span>
              </div>
            ) : (
              <div className="email-thread-list">
                {threads.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={
                      selectedThreadId === t.id ? "email-thread-item active" : "email-thread-item"
                    }
                    onClick={() => void openThread(t.id)}
                  >
                    <div className="email-thread-top">
                      <strong>{t.latestSenderName || t.latestSenderEmail || t.mailboxKey}</strong>
                      <span>{new Date(t.latestMessageAt).toLocaleDateString()}</span>
                    </div>
                    <div className="email-thread-subject">
                      {t.unreadCount > 0 && <span className="email-unread-dot" />}
                      <span>{t.subject}</span>
                    </div>
                    <p className="email-thread-snippet">{t.snippet}</p>
                    <div className="email-thread-meta">
                      <span className="pill-badge">{t.category}</span>
                      {t.starred && <Star size={12} />}
                    </div>
                  </button>
                ))}
              </div>
            )}
            <div className="email-pagination">
              <button
                type="button"
                className="button button-outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <span>
                Page {page} · {total} total
              </span>
              <button
                type="button"
                className="button button-outline"
                disabled={page * 20 >= total}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          </section>

          <section className="surface-card email-preview-pane">
            {!detail ? (
              <div className="email-empty">
                <Mail size={32} />
                <p>Select a conversation to read, reply, or convert to a Lead / Candidate.</p>
              </div>
            ) : (
              <div className="email-detail-stack">
                <div className="email-detail-header">
                  <div>
                    <span className="pill-badge">{detail.thread.mailboxKey}@</span>
                    <h3>{detail.thread.subject}</h3>
                  </div>
                  <div className="email-detail-actions">
                    <button
                      type="button"
                      className="button button-outline"
                      onClick={() => openComposer("reply")}
                    >
                      <Reply size={14} /> Reply
                    </button>
                    <button
                      type="button"
                      className="button button-outline"
                      onClick={() => openComposer("replyAll")}
                    >
                      <ReplyAll size={14} /> Reply All
                    </button>
                    <button
                      type="button"
                      className="button button-outline"
                      onClick={() => openComposer("forward")}
                    >
                      <Forward size={14} /> Forward
                    </button>
                    <button
                      type="button"
                      className="button button-outline"
                      onClick={() =>
                        void handleThreadPatch({
                          threadId: detail.thread.id,
                          starred: !detail.thread.starred,
                        })
                      }
                    >
                      <Star size={14} /> {detail.thread.starred ? "Starred" : "Star"}
                    </button>
                    <button
                      type="button"
                      className="button button-outline"
                      onClick={() =>
                        void handleThreadPatch({
                          threadId: detail.thread.id,
                          archived: !detail.thread.archived,
                        })
                      }
                    >
                      {detail.thread.archived ? (
                        <ArchiveRestore size={14} />
                      ) : (
                        <Archive size={14} />
                      )}
                      {detail.thread.archived ? "Unarchive" : "Archive"}
                    </button>
                  </div>
                </div>

                <div className="email-crm-bar">
                  <label>
                    Status
                    <select
                      value={detail.thread.status}
                      onChange={(e) =>
                        void handleThreadPatch({
                          threadId: detail.thread.id,
                          status: e.target.value,
                        })
                      }
                    >
                      <option value="Open">Open</option>
                      <option value="Pending">Pending</option>
                      <option value="Closed">Closed</option>
                    </select>
                  </label>
                  <label>
                    Priority
                    <select
                      value={detail.thread.priority}
                      onChange={(e) =>
                        void handleThreadPatch({
                          threadId: detail.thread.id,
                          priority: e.target.value,
                        })
                      }
                    >
                      <option value="Normal">Normal</option>
                      <option value="High">High</option>
                      <option value="Urgent">Urgent</option>
                    </select>
                  </label>
                  <label>
                    Assignee
                    <select
                      value={detail.thread.assignedAdminId ?? ""}
                      onChange={(e) =>
                        void handleThreadPatch({
                          threadId: detail.thread.id,
                          assignedAdminId: e.target.value || null,
                        })
                      }
                    >
                      <option value="">Unassigned</option>
                      {admins.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className="button button-outline"
                    disabled={convertingLead || !!detail.thread.linkedLeadId}
                    onClick={async () => {
                      setConvertingLead(true);
                      try {
                        const res = await convertEmailToLeadFn({
                          data: { threadId: detail.thread.id },
                        });
                        toast.success(
                          res.created
                            ? `Lead created (${res.leadId}) in CRM Leads.`
                            : `Linked existing Lead (${res.leadId}).`,
                        );
                        await openThread(detail.thread.id);
                      } catch (err) {
                        toast.error(
                          err instanceof Error ? err.message : "Failed to convert email to lead.",
                        );
                      } finally {
                        setConvertingLead(false);
                      }
                    }}
                  >
                    <UserPlus size={14} />{" "}
                    {detail.thread.linkedLeadId
                      ? "Lead Linked"
                      : convertingLead
                        ? "Converting..."
                        : "Convert to Lead"}
                  </button>
                  {detail.thread.linkedLeadId && (
                    <Link
                      to="/admin/$section"
                      params={{ section: "leads" }}
                      className="button button-outline"
                    >
                      Open Lead
                    </Link>
                  )}
                </div>

                {detail.thread.mailboxKey === "career" ? (
                  <div className="email-crm-bar">
                    <label style={{ flex: 1 }}>
                      Associate Published Job Opening
                      <select
                        value={selectedJobId}
                        disabled={!!detail.thread.linkedApplicationId || jobs.length === 0}
                        onChange={(e) => setSelectedJobId(e.target.value)}
                      >
                        <option value="">
                          {jobs.length === 0
                            ? "No published jobs available"
                            : "Select an open position"}
                        </option>
                        {jobs.map((j) => (
                          <option key={j.id} value={j.id}>
                            {j.title}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      className="button"
                      disabled={
                        convertingCandidate || !selectedJobId || !!detail.thread.linkedApplicationId
                      }
                      onClick={async () => {
                        setConvertingCandidate(true);
                        try {
                          const jobTitle =
                            jobs.find((j) => j.id === selectedJobId)?.title ||
                            "General Application";
                          const res = await createCandidateFromEmailFn({
                            data: {
                              threadId: detail.thread.id,
                              jobId: selectedJobId,
                              jobTitle,
                            },
                          });
                          toast.success(
                            res.created
                              ? `Candidate application created (${res.applicationId}) in Recruitment.`
                              : `Linked to existing application (${res.applicationId}) — duplicate prevented.`,
                          );
                          await openThread(detail.thread.id);
                        } catch (e) {
                          toast.error(
                            e instanceof Error ? e.message : "Failed to create candidate.",
                          );
                        } finally {
                          setConvertingCandidate(false);
                        }
                      }}
                    >
                      <UserCheck size={14} />{" "}
                      {detail.thread.linkedApplicationId
                        ? "Candidate Linked"
                        : convertingCandidate
                          ? "Linking..."
                          : "Link or create candidate"}
                    </button>
                    {detail.thread.linkedApplicationId && (
                      <Link
                        to="/admin/$section"
                        params={{ section: "recruitment" }}
                        className="button button-outline"
                      >
                        Open Recruitment
                      </Link>
                    )}
                  </div>
                ) : (
                  <p style={{ fontSize: "12px", color: "var(--muted-foreground)", margin: 0 }}>
                    Business inquiry mailbox (info@): eligible for Lead conversion. Candidate
                    conversion is restricted to career@ threads.
                  </p>
                )}

                <div className="email-messages-list">
                  {detail.messages.map((m) => (
                    <article
                      key={m.id}
                      className={
                        m.direction === "outgoing"
                          ? "email-message-card outgoing"
                          : "email-message-card"
                      }
                    >
                      <div className="email-message-head">
                        <div>
                          <strong>{m.senderName || m.senderEmail}</strong>{" "}
                          <span>&lt;{m.senderEmail}&gt;</span>
                        </div>
                        <span>
                          {new Date(m.receivedAt || m.sentAt || m.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <div className="email-message-body">
                        {m.sanitizedHtmlBody ? (
                          <div dangerouslySetInnerHTML={{ __html: m.sanitizedHtmlBody }} />
                        ) : (
                          <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit", margin: 0 }}>
                            {m.textBody}
                          </pre>
                        )}
                      </div>
                      {m.attachments.length > 0 && (
                        <div className="email-attachments-row">
                          {m.attachments.map((att) => (
                            <a
                              key={att.id}
                              href={`/api/email-attachments/${att.id}`}
                              className="button button-outline"
                              style={{ padding: "5px 10px", fontSize: "12px", minHeight: "auto" }}
                            >
                              <Download size={13} /> {att.originalFilename} (
                              {Math.max(1, Math.round(att.sizeBytes / 1024))} KB)
                            </a>
                          ))}
                        </div>
                      )}
                    </article>
                  ))}
                </div>

                <div className="email-notes-box">
                  <strong>Internal Admin Notes</strong>
                  <textarea
                    rows={2}
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    placeholder="Private notes visible only to authorized administrators..."
                  />
                  <button
                    type="button"
                    className="button button-outline"
                    onClick={() =>
                      void handleThreadPatch({
                        threadId: detail.thread.id,
                        internalNotes: notesDraft,
                      })
                    }
                  >
                    <CheckCircle2 size={14} /> Save Notes
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {composerOpen && (
        <div
          className="email-composer-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Compose Email"
          onClick={(e) => {
            if (e.target === e.currentTarget) setComposerOpen(false);
          }}
        >
          <form className="surface-card email-composer-modal" onSubmit={handleSendEmail}>
            <div className="email-composer-header">
              <h3>{replyThreadId ? "Reply to Conversation" : "New Business Email"}</h3>
              <button
                type="button"
                className="icon-button"
                aria-label="Close composer"
                onClick={() => setComposerOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="email-composer-fields">
              <label>
                From Mailbox
                <select
                  value={fromAddress}
                  disabled={Boolean(replyThreadId)}
                  onChange={(e) => setFromAddress(e.target.value)}
                >
                  <option value="info@unitydatabasegroup.com">
                    Unity Database Group &lt;info@unitydatabasegroup.com&gt;
                  </option>
                  <option value="career@unitydatabasegroup.com">
                    Unity Careers &lt;career@unitydatabasegroup.com&gt;
                  </option>
                </select>
              </label>
              <label>
                To (comma separated)
                <input
                  required
                  value={toInput}
                  onChange={(e) => setToInput(e.target.value)}
                  placeholder="client@company.com"
                />
              </label>
              <div className="crm-form-row-2">
                <label>
                  CC
                  <input
                    value={ccInput}
                    onChange={(e) => setCcInput(e.target.value)}
                    placeholder="Optional CC"
                  />
                </label>
                <label>
                  BCC
                  <input
                    value={bccInput}
                    onChange={(e) => setBccInput(e.target.value)}
                    placeholder="Optional BCC"
                  />
                </label>
              </div>
              <label>
                Subject
                <input
                  required
                  value={subjectInput}
                  onChange={(e) => setSubjectInput(e.target.value)}
                  placeholder="Subject"
                />
              </label>
              <div>
                <RichTextEditor value={bodyHtml} onChange={setBodyHtml} />
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                <label className="button button-outline" style={{ cursor: "pointer" }}>
                  <Paperclip size={14} /> Attach File (max 15 MB)
                  <input
                    type="file"
                    multiple
                    style={{ display: "none" }}
                    onChange={(e) => void handleAttachmentPick(e.target.files)}
                  />
                </label>
                {composeAttachments.map((a, idx) => (
                  <span key={`${a.filename}-${idx}`} className="pill-badge">
                    {a.filename}
                  </span>
                ))}
              </div>
            </div>
            <div className="email-composer-footer">
              <button
                type="button"
                className="button button-outline"
                onClick={() => setComposerOpen(false)}
              >
                Cancel
              </button>
              <button type="submit" className="button" disabled={sending}>
                <Send size={15} /> {sending ? "Sending..." : "Send Email"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
