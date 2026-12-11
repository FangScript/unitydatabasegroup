import { Link } from "@tanstack/react-router";
import {
  Activity,
  Bot,
  Database,
  FileUp,
  Globe,
  MessageSquare,
  Palette,
  RefreshCw,
  Settings,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  addRagUrlSourceFn,
  createEvaluationFn,
  deleteConversationFn,
  deleteRagDocumentFn,
  getChatbotDashboardStateFn,
  getConversationDetailFn,
  publishPromptVersionFn,
  ragPlaygroundFn,
  runEvaluationsFn,
  saveChatbotSettingsFn,
  savePromptVersionFn,
  syncAllRagSourcesFn,
  syncRagUrlSourceFn,
  toggleConversationFlagFn,
  toggleRagSourceFn,
  uploadRagDocumentFn,
} from "@/lib/cms";
import type { ChatbotSettingsDto } from "@/db/repositories/chatbot.repository";

export type ChatbotTab =
  | "knowledge"
  | "documents"
  | "sources"
  | "personality"
  | "playground"
  | "conversations"
  | "appearance"
  | "settings"
  | "analytics";

const TABS: { id: ChatbotTab; label: string; Icon: typeof Bot }[] = [
  { id: "knowledge", label: "Knowledge Index", Icon: Database },
  { id: "documents", label: "Documents", Icon: FileUp },
  { id: "sources", label: "URL Sources", Icon: Globe },
  { id: "personality", label: "Personality & Prompts", Icon: Sparkles },
  { id: "playground", label: "Playground & Evals", Icon: Bot },
  { id: "conversations", label: "Conversations", Icon: MessageSquare },
  { id: "appearance", label: "Appearance", Icon: Palette },
  { id: "settings", label: "AI & Security Settings", Icon: Settings },
  { id: "analytics", label: "Analytics", Icon: Activity },
];

type DashboardState = Awaited<ReturnType<typeof getChatbotDashboardStateFn>>;

export function ChatbotAdminPage({ tab }: { tab: ChatbotTab }) {
  const [state, setState] = useState<DashboardState | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await getChatbotDashboardStateFn();
      setState(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to load chatbot administration.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [tab]);

  return (
    <>
      <div className="admin-breadcrumb">
        <Link to="/admin">Workspace</Link>
        <span>/</span>
        <span>Chatbot & RAG</span>
        <span>/</span>
        <span>{TABS.find((t) => t.id === tab)?.label ?? tab}</span>
      </div>
      <div className="admin-page-heading">
        <div>
          <h1>Enterprise RAG AI Assistant</h1>
          <p>
            Manage knowledge chunks, document ingestion, hybrid search, prompts, conversations, and
            security policies.
          </p>
        </div>
        <button
          className="button"
          onClick={async () => {
            try {
              const res = await syncAllRagSourcesFn({ data: { forceReindex: true } });
              toast.success(`Reindexed ${res.reindexedSources} of ${res.totalSources} sources`);
              await load();
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "Reindex failed");
            }
          }}
        >
          <RefreshCw size={15} /> Reindex All Knowledge
        </button>
      </div>

      <div className="filter-tabs admin-tabs" style={{ marginBottom: "18px", flexWrap: "wrap" }}>
        {TABS.map((t) => (
          <Link
            key={t.id}
            to="/admin/chatbot/$tab"
            params={{ tab: t.id }}
            className={tab === t.id ? "active" : ""}
            style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
          >
            <t.Icon size={14} />
            {t.label}
          </Link>
        ))}
      </div>

      {loading || !state ? (
        <div className="admin-panel" style={{ padding: "24px" }}>
          Loading chatbot workspace from PostgreSQL…
        </div>
      ) : (
        <>
          {tab === "knowledge" && <KnowledgeTab state={state} onRefresh={load} />}
          {tab === "documents" && <DocumentsTab state={state} onRefresh={load} />}
          {tab === "sources" && <UrlSourcesTab state={state} onRefresh={load} />}
          {tab === "personality" && <PersonalityTab state={state} onRefresh={load} />}
          {tab === "playground" && <PlaygroundTab state={state} onRefresh={load} />}
          {tab === "conversations" && <ConversationsTab state={state} onRefresh={load} />}
          {tab === "appearance" && <AppearanceTab state={state} onRefresh={load} />}
          {tab === "settings" && <SettingsTab state={state} onRefresh={load} />}
          {tab === "analytics" && <AnalyticsTab state={state} />}
        </>
      )}
    </>
  );
}

function KnowledgeTab({ state, onRefresh }: { state: DashboardState; onRefresh: () => void }) {
  const [filter, setFilter] = useState("");
  const visible = state.sources.filter((s) =>
    `${s.title} ${s.sourceType} ${s.url}`.toLowerCase().includes(filter.toLowerCase()),
  );
  return (
    <div className="admin-panel" style={{ padding: "20px", display: "grid", gap: "14px" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          gap: "12px",
          flexWrap: "wrap",
          alignItems: "center",
        }}
      >
        <div>
          <h3>Indexed Knowledge Sources ({state.sources.length})</h3>
          <p style={{ fontSize: "12px", color: "var(--muted-foreground)" }}>
            Active embedding models:{" "}
            {state.chunkStats.map((c) => `${c.embeddingModel} (${c.count} chunks)`).join(", ") ||
              "None yet"}
          </p>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <input
            placeholder="Filter sources…"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <Link
            to="/admin/$section"
            params={{ section: "knowledge" }}
            className="button button-outline"
          >
            Manage FAQs
          </Link>
        </div>
      </div>

      <div className="manager-table-wrapper">
        <table className="manager-table">
          <thead>
            <tr>
              <th>Source</th>
              <th>Type</th>
              <th>Chunks</th>
              <th>Status</th>
              <th>Last Indexed</th>
              <th className="align-right">Enabled</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((s) => (
              <tr key={s.id}>
                <td>
                  <strong>{s.title}</strong>
                  <div style={{ fontSize: "11px", color: "var(--muted-foreground)" }}>{s.url}</div>
                </td>
                <td>
                  <span className="status-pill">{s.sourceType}</span>
                </td>
                <td>{s.chunkCount}</td>
                <td>
                  <span
                    className={`status-pill ${s.status === "Published" ? "published" : "draft"}`}
                  >
                    {s.status}
                  </span>
                </td>
                <td>{s.lastIndexedAt ? new Date(s.lastIndexedAt).toLocaleString() : "Pending"}</td>
                <td className="align-right">
                  <button
                    className={`publish-switch ${s.enabled ? "on" : ""}`}
                    role="switch"
                    aria-checked={s.enabled}
                    onClick={async () => {
                      await toggleRagSourceFn({ data: { id: s.id, enabled: !s.enabled } });
                      toast.success(
                        s.enabled ? "Source excluded from retrieval" : "Source enabled",
                      );
                      onRefresh();
                    }}
                  >
                    <span>{s.enabled ? "On" : "Off"}</span>
                    <i />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DocumentsTab({ state, onRefresh }: { state: DashboardState; onRefresh: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const handleUpload = async (file: File) => {
    setUploading(true);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const res = String(reader.result ?? "");
          resolve(res.split(",")[1] ?? "");
        };
        reader.onerror = () => reject(new Error("Failed to read file"));
        reader.readAsDataURL(file);
      });
      const res = await uploadRagDocumentFn({
        data: { filename: file.name, mimeType: file.type || "text/plain", base64Data },
      });
      toast.success(`Indexed "${file.name}" into ${res.chunkCount} chunks`);
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Document upload failed");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="admin-panel" style={{ padding: "20px", display: "grid", gap: "16px" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
        }}
      >
        <div>
          <h3>Document Ingestion (.pdf, .docx, .txt, .md)</h3>
          <p style={{ fontSize: "12px", color: "var(--muted-foreground)" }}>
            Uploaded documents are extracted, normalized, chunked, and embedded into PostgreSQL.
          </p>
        </div>
        <div>
          <input
            ref={fileRef}
            type="file"
            accept=".txt,.md,.pdf,.docx"
            className="hidden-file-input"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void handleUpload(f);
            }}
          />
          <button className="button" disabled={uploading} onClick={() => fileRef.current?.click()}>
            <FileUp size={15} /> {uploading ? "Processing…" : "Upload Document"}
          </button>
        </div>
      </div>

      <div className="manager-table-wrapper">
        <table className="manager-table">
          <thead>
            <tr>
              <th>Filename</th>
              <th>Size</th>
              <th>Status</th>
              <th>Chunks</th>
              <th>Uploaded By</th>
              <th className="align-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {state.documents.map((d) => (
              <tr key={d.id}>
                <td>
                  <strong>{d.filename}</strong>
                  {d.errorMessage && (
                    <div style={{ fontSize: "11px", color: "#b42318" }}>{d.errorMessage}</div>
                  )}
                </td>
                <td>{Math.max(1, Math.round(d.fileSize / 1024))} KB</td>
                <td>
                  <span className={`status-pill ${d.status === "Indexed" ? "published" : "draft"}`}>
                    {d.status}
                  </span>
                </td>
                <td>{d.chunkCount}</td>
                <td>{d.uploadedBy}</td>
                <td className="align-right">
                  <button
                    className="table-action"
                    aria-label={`Delete ${d.filename}`}
                    onClick={async () => {
                      await deleteRagDocumentFn({ data: { sourceId: d.sourceId } });
                      toast.success("Document removed from RAG index");
                      onRefresh();
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </td>
              </tr>
            ))}
            {state.documents.length === 0 && (
              <tr>
                <td colSpan={6} style={{ textAlign: "center", padding: "24px" }}>
                  No documents uploaded yet. Upload a `.txt`, `.md`, `.pdf`, or `.docx` file above.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function UrlSourcesTab({ state, onRefresh }: { state: DashboardState; onRefresh: () => void }) {
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [adding, setAdding] = useState(false);
  const urlSources = state.sources.filter((s) => s.sourceType === "url");

  return (
    <div className="admin-panel" style={{ padding: "20px", display: "grid", gap: "16px" }}>
      <div>
        <h3>Approved External Website Sources (SSRF-Protected)</h3>
        <p style={{ fontSize: "12px", color: "var(--muted-foreground)" }}>
          Unity CMS pages sync automatically. Use this panel for approved public external URLs;
          private/internal IPs and localhost are blocked.
        </p>
      </div>
      <form
        className="form-grid"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!url.trim()) return;
          setAdding(true);
          try {
            const res = await addRagUrlSourceFn({ data: { title, url } });
            toast.success(`Indexed URL (${res.chunksCount} chunks)`);
            setTitle("");
            setUrl("");
            onRefresh();
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Failed to index URL");
          } finally {
            setAdding(false);
          }
        }}
      >
        <label>
          Title
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Documentation Title"
          />
        </label>
        <label>
          HTTPS URL *
          <input
            type="url"
            required
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example.com/docs"
          />
        </label>
        <div>
          <button className="button" type="submit" disabled={adding}>
            {adding ? "Indexing…" : "Add & Sync URL"}
          </button>
        </div>
      </form>

      <div className="manager-table-wrapper">
        <table className="manager-table">
          <thead>
            <tr>
              <th>Title & URL</th>
              <th>Chunks</th>
              <th>Last Synced</th>
              <th className="align-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {urlSources.map((s) => (
              <tr key={s.id}>
                <td>
                  <strong>{s.title}</strong>
                  <div style={{ fontSize: "11px", color: "var(--muted-foreground)" }}>{s.url}</div>
                </td>
                <td>{s.chunkCount}</td>
                <td>{s.lastIndexedAt ? new Date(s.lastIndexedAt).toLocaleString() : "Never"}</td>
                <td className="align-right">
                  <div className="table-actions">
                    <button
                      className="table-action"
                      aria-label={`Sync ${s.title}`}
                      onClick={async () => {
                        await syncRagUrlSourceFn({ data: { sourceId: s.id } });
                        toast.success("URL source resynced");
                        onRefresh();
                      }}
                    >
                      <RefreshCw size={14} />
                    </button>
                    <button
                      className="table-action"
                      aria-label={`Delete ${s.title}`}
                      onClick={async () => {
                        await deleteRagDocumentFn({ data: { sourceId: s.id } });
                        toast.success("URL source removed");
                        onRefresh();
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {urlSources.length === 0 && (
              <tr>
                <td colSpan={4} style={{ textAlign: "center", padding: "20px" }}>
                  No external URL sources added yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function PersonalityTab({ state, onRefresh }: { state: DashboardState; onRefresh: () => void }) {
  const active =
    state.promptVersions.find((v) => v.status === "Published") ?? state.promptVersions[0];
  const [assistantName, setAssistantName] = useState(active?.assistantName ?? "Unity AI Assistant");
  const [welcomeMessage, setWelcomeMessage] = useState(active?.welcomeMessage ?? "");
  const [communicationStyle, setCommunicationStyle] = useState(active?.communicationStyle ?? "");
  const [supportedLanguages, setSupportedLanguages] = useState(
    active?.supportedLanguages ?? "English",
  );
  const [responseLength, setResponseLength] = useState(active?.responseLength ?? "concise");
  const [suggestedText, setSuggestedText] = useState((active?.suggestedQuestions ?? []).join("\n"));
  const [escalationWording, setEscalationWording] = useState(active?.escalationWording ?? "");
  const [businessInstructions, setBusinessInstructions] = useState(
    active?.businessInstructions ?? "",
  );

  const savePrompt = async (publish: boolean) => {
    await savePromptVersionFn({
      data: {
        assistantName,
        welcomeMessage,
        communicationStyle,
        supportedLanguages,
        responseLength,
        suggestedQuestions: suggestedText
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
        escalationWording,
        businessInstructions,
        publish,
      },
    });
    toast.success(publish ? "New prompt version published" : "Prompt draft saved");
    onRefresh();
  };

  return (
    <div className="admin-panel" style={{ padding: "20px", display: "grid", gap: "18px" }}>
      <div>
        <h3>System Prompt & Personality Management</h3>
        <p style={{ fontSize: "12px", color: "var(--muted-foreground)" }}>
          Non-editable anti-hallucination and security guardrails remain enforced server-side.
        </p>
      </div>
      <div className="form-grid">
        <label>
          Assistant Name
          <input value={assistantName} onChange={(e) => setAssistantName(e.target.value)} />
        </label>
        <label>
          Response Length
          <select value={responseLength} onChange={(e) => setResponseLength(e.target.value)}>
            <option value="concise">Concise (2-4 sentences)</option>
            <option value="detailed">Detailed (4-7 sentences)</option>
          </select>
        </label>
        <label>
          Communication Style
          <input
            value={communicationStyle}
            onChange={(e) => setCommunicationStyle(e.target.value)}
          />
        </label>
        <label>
          Supported Languages
          <input
            value={supportedLanguages}
            onChange={(e) => setSupportedLanguages(e.target.value)}
          />
        </label>
        <label className="span-full">
          Welcome Message
          <textarea
            rows={2}
            value={welcomeMessage}
            onChange={(e) => setWelcomeMessage(e.target.value)}
          />
        </label>
        <label className="span-full">
          Suggested Questions (one per line)
          <textarea
            rows={4}
            value={suggestedText}
            onChange={(e) => setSuggestedText(e.target.value)}
          />
        </label>
        <label className="span-full">
          Escalation Wording
          <textarea
            rows={2}
            value={escalationWording}
            onChange={(e) => setEscalationWording(e.target.value)}
          />
        </label>
        <label className="span-full">
          Business-Specific Instructions
          <textarea
            rows={3}
            value={businessInstructions}
            onChange={(e) => setBusinessInstructions(e.target.value)}
          />
        </label>
      </div>
      <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
        <button className="button button-outline" onClick={() => void savePrompt(false)}>
          Save Draft Version
        </button>
        <button className="button" onClick={() => void savePrompt(true)}>
          Publish Prompt Version
        </button>
      </div>

      <div>
        <h4>Prompt Revision History</h4>
        <div style={{ display: "grid", gap: "8px", marginTop: "8px" }}>
          {state.promptVersions.map((v) => (
            <div
              key={v.id}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "10px 12px",
                border: "1px solid var(--border)",
                borderRadius: "8px",
              }}
            >
              <div>
                <strong>
                  v{v.version} · {v.assistantName}
                </strong>{" "}
                <span className={`status-pill ${v.status === "Published" ? "published" : "draft"}`}>
                  {v.status}
                </span>
                <div style={{ fontSize: "11px", color: "var(--muted-foreground)" }}>
                  {v.communicationStyle}
                </div>
              </div>
              {v.status !== "Published" && (
                <button
                  className="button button-outline"
                  onClick={async () => {
                    await publishPromptVersionFn({ data: { id: v.id } });
                    toast.success(`Rolled back / published v${v.version}`);
                    onRefresh();
                  }}
                >
                  Publish / Rollback
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function PlaygroundTab({ state, onRefresh }: { state: DashboardState; onRefresh: () => void }) {
  const [question, setQuestion] = useState("What database consulting services does Unity offer?");
  const [result, setResult] = useState<Awaited<ReturnType<typeof ragPlaygroundFn>> | null>(null);
  const [running, setRunning] = useState(false);
  const [evalName, setEvalName] = useState("");
  const [evalQuestion, setEvalQuestion] = useState("");
  const [evalFacts, setEvalFacts] = useState("");

  return (
    <div style={{ display: "grid", gap: "18px" }}>
      <div className="admin-panel" style={{ padding: "20px", display: "grid", gap: "12px" }}>
        <h3>RAG Retrieval & Generation Playground</h3>
        <form
          style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}
          onSubmit={async (e) => {
            e.preventDefault();
            setRunning(true);
            try {
              const res = await ragPlaygroundFn({ data: { query: question } });
              setResult(res);
            } finally {
              setRunning(false);
            }
          }}
        >
          <input
            style={{ flex: "1 1 280px" }}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask a test question…"
          />
          <button className="button" type="submit" disabled={running}>
            {running ? "Testing…" : "Run RAG Query"}
          </button>
        </form>

        {result && (
          <div style={{ display: "grid", gap: "10px", marginTop: "6px" }}>
            <div style={{ fontSize: "12px", color: "var(--muted-foreground)" }}>
              Mode: <strong>{result.mode}</strong> · Corpus chunks:{" "}
              <strong>{result.corpusCount}</strong> · Latency:{" "}
              <strong>{result.latencyMs ?? 0}ms</strong> · Tokens:{" "}
              <strong>{(result.promptTokens ?? 0) + (result.completionTokens ?? 0)}</strong>
            </div>
            <div
              style={{
                padding: "12px",
                background: "var(--background)",
                borderRadius: "8px",
                border: "1px solid var(--border)",
              }}
            >
              <strong>Answer:</strong>
              <p style={{ marginTop: "4px" }}>{result.reply}</p>
            </div>
            <div>
              <strong>Retrieved Chunks ({result.retrieved.length}):</strong>
              <div style={{ display: "grid", gap: "6px", marginTop: "6px" }}>
                {result.retrieved.map((r) => (
                  <div
                    key={r.id}
                    style={{
                      padding: "8px 10px",
                      border: "1px solid var(--border)",
                      borderRadius: "6px",
                      fontSize: "12px",
                    }}
                  >
                    <strong>
                      [{r.kind}] {r.title}
                    </strong>{" "}
                    ({r.url}) · RRF: {r.score}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="admin-panel" style={{ padding: "20px", display: "grid", gap: "12px" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "10px",
          }}
        >
          <h3>Evaluation Dataset ({state.evaluations.length})</h3>
          <button
            className="button button-outline"
            onClick={async () => {
              const res = await runEvaluationsFn();
              toast.success(`Executed ${res.count} evaluation test(s)`);
              onRefresh();
            }}
          >
            Run All Evals
          </button>
        </div>
        <form
          className="form-grid"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!evalName.trim() || !evalQuestion.trim()) return;
            await createEvaluationFn({
              data: { name: evalName, question: evalQuestion, expectedFacts: evalFacts },
            });
            setEvalName("");
            setEvalQuestion("");
            setEvalFacts("");
            toast.success("Evaluation test added");
            onRefresh();
          }}
        >
          <input
            placeholder="Test name"
            value={evalName}
            onChange={(e) => setEvalName(e.target.value)}
          />
          <input
            placeholder="Question"
            value={evalQuestion}
            onChange={(e) => setEvalQuestion(e.target.value)}
          />
          <input
            placeholder="Expected keywords (comma-separated)"
            value={evalFacts}
            onChange={(e) => setEvalFacts(e.target.value)}
          />
          <button className="button" type="submit">
            Add Test Case
          </button>
        </form>
        {state.evaluations.map((ev) => (
          <div
            key={ev.id}
            style={{
              padding: "10px",
              border: "1px solid var(--border)",
              borderRadius: "8px",
              display: "flex",
              justifyContent: "space-between",
              gap: "12px",
            }}
          >
            <div>
              <strong>{ev.name}</strong> — {ev.question}
              <div style={{ fontSize: "11px", color: "var(--muted-foreground)" }}>
                Last answer: {ev.lastAnswer || "Not run yet"}
              </div>
            </div>
            <span className={`status-pill ${ev.passed ? "published" : "draft"}`}>
              {ev.lastRunAt ? (ev.passed ? "Passed" : "Needs Review") : "Pending"}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ConversationsTab({ state, onRefresh }: { state: DashboardState; onRefresh: () => void }) {
  const [selected, setSelected] =
    useState<Awaited<ReturnType<typeof getConversationDetailFn>>>(null);
  return (
    <div style={{ display: "grid", gap: "16px" }}>
      <div className="admin-panel" style={{ padding: "20px" }}>
        <h3>Visitor Conversations ({state.conversations.length})</h3>
        <div className="manager-table-wrapper" style={{ marginTop: "12px" }}>
          <table className="manager-table">
            <thead>
              <tr>
                <th>Topic</th>
                <th>Model</th>
                <th>Messages</th>
                <th>Lead</th>
                <th>Last Activity</th>
                <th className="align-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {state.conversations.map((c) => (
                <tr key={c.id}>
                  <td>
                    <button
                      type="button"
                      className="text-link"
                      onClick={async () => {
                        const detail = await getConversationDetailFn({
                          data: { conversationId: c.id },
                        });
                        setSelected(detail);
                      }}
                    >
                      {c.title}
                    </button>
                  </td>
                  <td>{c.modelUsed}</td>
                  <td>{c.messageCount}</td>
                  <td>{c.leadStatus}</td>
                  <td>{new Date(c.lastActivityAt).toLocaleString()}</td>
                  <td className="align-right">
                    <div className="table-actions">
                      <button
                        className="table-action"
                        onClick={async () => {
                          await toggleConversationFlagFn({
                            data: { conversationId: c.id, flagged: !c.flagged },
                          });
                          onRefresh();
                        }}
                      >
                        {c.flagged ? "Unflag" : "Flag"}
                      </button>
                      <button
                        className="table-action"
                        onClick={async () => {
                          await deleteConversationFn({ data: { conversationId: c.id } });
                          if (selected?.id === c.id) setSelected(null);
                          toast.success("Conversation deleted");
                          onRefresh();
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {state.conversations.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", padding: "20px" }}>
                    No public conversations recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selected && (
        <div className="admin-panel" style={{ padding: "20px", display: "grid", gap: "10px" }}>
          <h4>Transcript: {selected.title}</h4>
          {selected.messages.map((m) => (
            <div
              key={m.id}
              style={{
                padding: "10px 12px",
                borderRadius: "8px",
                background: m.role === "user" ? "var(--secondary)" : "var(--background)",
                border: "1px solid var(--border)",
              }}
            >
              <strong>{m.role === "user" ? "Visitor" : "Assistant"}</strong> ({m.latencyMs}ms)
              <p style={{ marginTop: "4px" }}>{m.content}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function AppearanceTab({ state, onRefresh }: { state: DashboardState; onRefresh: () => void }) {
  const [draft, setDraft] = useState<ChatbotSettingsDto>(state.settings);
  const app = draft.appearance;

  const setApp = <K extends keyof ChatbotSettingsDto["appearance"]>(
    k: K,
    v: ChatbotSettingsDto["appearance"][K],
  ) => setDraft((d) => ({ ...d, appearance: { ...d.appearance, [k]: v } }));

  return (
    <div className="admin-panel" style={{ padding: "20px", display: "grid", gap: "16px" }}>
      <h3>Widget Appearance & Public Behavior</h3>
      <div className="form-grid">
        <label>
          Display Name
          <input
            value={draft.displayName}
            onChange={(e) => setDraft({ ...draft, displayName: e.target.value })}
          />
        </label>
        <label>
          Desktop Width (px)
          <input
            type="number"
            min={320}
            max={480}
            value={app.desktopWidth}
            onChange={(e) => setApp("desktopWidth", Number(e.target.value) || 380)}
          />
        </label>
        <label>
          Primary Color
          <input
            value={app.primaryColor}
            onChange={(e) => setApp("primaryColor", e.target.value)}
          />
        </label>
        <label>
          Widget Position
          <select
            value={app.position}
            onChange={(e) => setApp("position", e.target.value as "bottom-right" | "bottom-left")}
          >
            <option value="bottom-right">Bottom Right</option>
            <option value="bottom-left">Bottom Left</option>
          </select>
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <input
            type="checkbox"
            checked={app.showCitations}
            onChange={(e) => setApp("showCitations", e.target.checked)}
          />
          Show Source Citations
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <input
            type="checkbox"
            checked={app.showFeedback}
            onChange={(e) => setApp("showFeedback", e.target.checked)}
          />
          Show Thumbs Feedback
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <input
            type="checkbox"
            checked={app.showLeadForm}
            onChange={(e) => setApp("showLeadForm", e.target.checked)}
          />
          Show Inline Consultation Form
        </label>
      </div>
      <button
        className="button"
        onClick={async () => {
          await saveChatbotSettingsFn({ data: { settings: draft } });
          toast.success("Widget appearance published");
          onRefresh();
        }}
      >
        Save & Publish Appearance
      </button>
    </div>
  );
}

function SettingsTab({ state, onRefresh }: { state: DashboardState; onRefresh: () => void }) {
  const [draft, setDraft] = useState<ChatbotSettingsDto>(state.settings);
  return (
    <div className="admin-panel" style={{ padding: "20px", display: "grid", gap: "18px" }}>
      <div>
        <h3>AI Provider, Embeddings, Retrieval & Security Settings</h3>
        <p style={{ fontSize: "12px", color: "var(--muted-foreground)" }}>
          Server API key status: Gemini (
          {state.apiKeyStatus.geminiConfigured ? "Configured" : "Not set"}) · OpenAI (
          {state.apiKeyStatus.openaiConfigured ? "Configured" : "Not set"}). Raw secrets are never
          exposed.
        </p>
      </div>
      <div className="form-grid">
        <label style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <input
            type="checkbox"
            checked={draft.enabled}
            onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
          />
          Chatbot Enabled
        </label>
        <label>
          AI Provider
          <select
            value={draft.aiProvider}
            onChange={(e) =>
              setDraft({ ...draft, aiProvider: e.target.value as "gemini" | "openai" })
            }
          >
            <option value="gemini">Google Gemini</option>
            <option value="openai">OpenAI</option>
          </select>
        </label>
        <label>
          AI Model
          <input
            value={draft.aiModel}
            onChange={(e) => setDraft({ ...draft, aiModel: e.target.value })}
          />
        </label>
        <label>
          Temperature
          <input
            type="number"
            step="0.1"
            min="0"
            max="1"
            value={draft.temperature}
            onChange={(e) => setDraft({ ...draft, temperature: Number(e.target.value) })}
          />
        </label>
        <label>
          Embedding Provider
          <select
            value={draft.embeddingProvider}
            onChange={(e) =>
              setDraft({
                ...draft,
                embeddingProvider: e.target.value as "local" | "gemini" | "openai",
              })
            }
          >
            <option value="local">Local Lexical-Hash (Zero API cost)</option>
            <option value="gemini">Gemini Embeddings</option>
            <option value="openai">OpenAI Embeddings</option>
          </select>
        </label>
        <label>
          Search Mode
          <select
            value={draft.searchMode}
            onChange={(e) =>
              setDraft({ ...draft, searchMode: e.target.value as "hybrid" | "vector" | "keyword" })
            }
          >
            <option value="hybrid">Hybrid (Vector + PostgreSQL FTS)</option>
            <option value="vector">Vector Only</option>
            <option value="keyword">Keyword FTS Only</option>
          </select>
        </label>
        <label>
          Top-K Chunks
          <input
            type="number"
            min={1}
            max={20}
            value={draft.topK}
            onChange={(e) => setDraft({ ...draft, topK: Number(e.target.value) || 5 })}
          />
        </label>
        <label>
          Grounding Policy
          <select
            value={draft.groundingPolicy}
            onChange={(e) =>
              setDraft({ ...draft, groundingPolicy: e.target.value as "strict" | "balanced" })
            }
          >
            <option value="strict">Strict (Approved CMS knowledge only)</option>
            <option value="balanced">Balanced (Approved facts + general DB context)</option>
          </select>
        </label>
        <label>
          Rate Limit (msgs / min)
          <input
            type="number"
            min={5}
            max={200}
            value={draft.rateLimitPerMinute}
            onChange={(e) =>
              setDraft({ ...draft, rateLimitPerMinute: Number(e.target.value) || 30 })
            }
          />
        </label>
        <label>
          Retention Days
          <input
            type="number"
            min={7}
            max={365}
            value={draft.retentionDays}
            onChange={(e) => setDraft({ ...draft, retentionDays: Number(e.target.value) || 90 })}
          />
        </label>
      </div>
      <button
        className="button"
        onClick={async () => {
          await saveChatbotSettingsFn({ data: { settings: draft, reindexIfModelChanged: true } });
          toast.success("Chatbot settings saved & applied");
          onRefresh();
        }}
      >
        Save Settings
      </button>
    </div>
  );
}

function AnalyticsTab({ state }: { state: DashboardState }) {
  const a = state.analytics;
  return (
    <div style={{ display: "grid", gap: "18px" }}>
      <div className="dashboard-stats">
        <div className="stat-card">
          <span>Conversations</span>
          <strong>{a.totalConversations}</strong>
        </div>
        <div className="stat-card">
          <span>Messages</span>
          <strong>{a.totalMessages}</strong>
        </div>
        <div className="stat-card">
          <span>Avg Latency</span>
          <strong>{a.avgLatencyMs} ms</strong>
        </div>
        <div className="stat-card">
          <span>Fallback Rate</span>
          <strong>{a.fallbackRate}%</strong>
        </div>
        <div className="stat-card">
          <span>Lead Conversion</span>
          <strong>{a.leadConversionRate}%</strong>
        </div>
        <div className="stat-card">
          <span>Feedback (+ / -)</span>
          <strong>
            {a.positiveFeedback} / {a.negativeFeedback}
          </strong>
        </div>
      </div>

      <div className="admin-panel" style={{ padding: "20px" }}>
        <h3>Most Cited Knowledge Sources</h3>
        <div style={{ display: "grid", gap: "8px", marginTop: "10px" }}>
          {a.topSources.map((s) => (
            <div
              key={`${s.title}-${s.url}`}
              style={{ display: "flex", justifyContent: "space-between", fontSize: "13px" }}
            >
              <span>
                <strong>{s.title}</strong> ({s.url})
              </span>
              <span>{s.hits} citations</span>
            </div>
          ))}
          {a.topSources.length === 0 && (
            <p style={{ color: "var(--muted-foreground)" }}>No citation data recorded yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}
