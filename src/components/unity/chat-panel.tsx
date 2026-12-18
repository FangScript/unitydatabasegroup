import { Link } from "@tanstack/react-router";
import {
  X,
  Send,
  ArrowRight,
  Copy,
  RotateCcw,
  ThumbsUp,
  ThumbsDown,
  UserPlus,
  Database,
  CloudUpload,
  Shield,
  Calendar,
  Zap,
  BarChart3,
  LayoutGrid,
  Info,
  Minus,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { LogoMark } from "./shared";
import { useDemo } from "./demo-context";
import { demoAnswer, services } from "@/lib/demo-data";
import {
  chatAssistantFn,
  getPublicChatbotConfigFn,
  submitChatbotFeedbackFn,
  submitChatbotLeadFn,
} from "@/lib/cms";

type ChatMessage = {
  id?: string | undefined;
  role: "user" | "assistant";
  text: string;
  timestamp: string;
  sources?: { title: string; url: string }[];
  feedback?: "up" | "down";
};

export function ChatPanel({ onClose }: { onClose: () => void }) {
  const { collections, siteSettings } = useDemo();
  const [config, setConfig] = useState<Awaited<ReturnType<typeof getPublicChatbotConfigFn>> | null>(
    null,
  );
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      text: siteSettings.chatbotGreeting,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    },
  ]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [mode, setMode] = useState<"live" | "rag-local">("rag-local");
  const [showLeadForm, setShowLeadForm] = useState(false);
  const [leadSubmitted, setLeadSubmitted] = useState(false);
  const [leadName, setLeadName] = useState("");
  const [leadEmail, setLeadEmail] = useState("");
  const [leadCompany, setLeadCompany] = useState("");
  const [leadService, setLeadService] = useState("Database Performance");
  const [leadNotes, setLeadNotes] = useState("");
  const [leadConsent, setLeadConsent] = useState(false);
  const messagesContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void getPublicChatbotConfigFn()
      .then((cfg) => {
        setConfig(cfg);
        setMessages((prev) =>
          prev.length === 1 && prev[0]?.role === "assistant"
            ? [{ ...prev[0], text: cfg.welcomeMessage || siteSettings.chatbotGreeting }]
            : prev,
        );
      })
      .catch(() => {});
  }, [siteSettings.chatbotGreeting]);

  useEffect(() => {
    const el = messagesContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, pending, showLeadForm]);

  const nowTime = () => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || pending) return;
    const history = messages.map((m) => ({ role: m.role, text: m.text }));
    setMessages((prev) => [...prev, { role: "user", text: trimmed, timestamp: nowTime() }]);
    setInput("");
    setPending(true);
    try {
      const res = await chatAssistantFn({
        data: {
          message: trimmed,
          history,
          ...(conversationId ? { conversationId } : {}),
        },
      });
      if (res.conversationId) setConversationId(res.conversationId);
      setMode(res.mode);
      setMessages((prev) => [
        ...prev,
        {
          id: res.messageId,
          role: "assistant",
          text: res.reply,
          timestamp: nowTime(),
          sources: res.sources,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: demoAnswer(trimmed, collections.knowledge),
          timestamp: nowTime(),
        },
      ]);
    } finally {
      setPending(false);
    }
  }

  const clearChat = () => {
    setConversationId(undefined);
    setShowLeadForm(false);
    setLeadSubmitted(false);
    setMessages([
      {
        role: "assistant",
        text: config?.welcomeMessage ?? siteSettings.chatbotGreeting,
        timestamp: nowTime(),
      },
    ]);
  };

  const suggestions =
    config?.appearance.suggestedQuestions && config.appearance.suggestedQuestions.length > 0
      ? config.appearance.suggestedQuestions
      : collections.knowledge.filter((r) => r.status === "Published").map((r) => r.title);

  const showCitations = config?.appearance.showCitations ?? true;
  const showFeedback = config?.appearance.showFeedback ?? true;
  const canShowLead =
    (config?.leadCaptureEnabled ?? true) && (config?.appearance.showLeadForm ?? true);
  const hasStarted = messages.length > 1 || showLeadForm;
  const questionIcons = [Database, CloudUpload, Shield, Calendar];
  const topicChips = [
    {
      label: "Database Performance",
      query: "How can Unity improve database performance?",
      Icon: LayoutGrid,
    },
    {
      label: "Cloud Migration",
      query: "How do you handle cloud migration readiness?",
      Icon: CloudUpload,
    },
    {
      label: "Data Security",
      query: "What database security services do you provide?",
      Icon: Shield,
    },
    {
      label: "Reporting",
      query: "Tell me about your reporting and insights solutions.",
      Icon: BarChart3,
    },
  ];

  return (
    <section
      className="chat-panel chat-panel-v2"
      aria-label={config?.displayName ?? "Unity AI Assistant"}
      style={{
        ...(config?.appearance.desktopWidth && config.appearance.desktopWidth > 380
          ? { width: `min(${config.appearance.desktopWidth}px, calc(100vw - 32px))` }
          : {}),
        ...(config?.appearance.position === "bottom-left" ? { left: "26px", right: "auto" } : {}),
      }}
    >
      <div className="chat-header chat-header-v2">
        <span className="chat-header-logo" aria-hidden="true">
          <LogoMark light />
        </span>
        <div>
          <strong>{config?.displayName ?? "Unity AI Assistant"}</strong>
          <span>{config?.availabilityMessage ?? "Your Database & Cloud Consulting Expert"}</span>
        </div>
        <div className="chat-header-actions">
          {canShowLead && (
            <button
              type="button"
              onClick={() => setShowLeadForm((v) => !v)}
              className="icon-button"
              aria-label="Request consultation"
              title="Request consultation"
            >
              <UserPlus size={16} />
            </button>
          )}
          <button
            type="button"
            onClick={clearChat}
            className="icon-button"
            aria-label="Clear conversation"
            title="New conversation"
          >
            <RotateCcw size={16} />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="icon-button"
            aria-label="Minimize chat"
            title="Minimize"
          >
            <Minus size={16} />
          </button>
          <button type="button" onClick={onClose} className="icon-button" aria-label="Close chat">
            <X size={17} />
          </button>
        </div>
      </div>

      <div className="chat-messages chat-body-v2" ref={messagesContainerRef}>
        {!hasStarted ? (
          <div className="chat-welcome-stage">
            <div className="chat-welcome-row">
              <span className="chat-avatar-u" aria-hidden="true">
                <LogoMark />
              </span>
              <div className="chat-welcome-card">
                <div className="chat-welcome-copy">
                  <span className="chat-hello-pill">👋 Hello!</span>
                  <h3>Welcome to Unity.</h3>
                  <p>{messages[0]?.text}</p>
                  <time>{messages[0]?.timestamp}</time>
                </div>
                <img
                  src="/assets/service-security.jpg"
                  alt=""
                  className="chat-welcome-art"
                  aria-hidden="true"
                />
                <div className="chat-welcome-tools">
                  <button
                    type="button"
                    aria-label="Copy welcome message"
                    onClick={() => {
                      void navigator.clipboard?.writeText(messages[0]?.text ?? "");
                      toast.success("Copied to clipboard");
                    }}
                  >
                    <Copy size={12} />
                  </button>
                  <button
                    type="button"
                    aria-label="Helpful"
                    onClick={() => toast.success("Thanks for the feedback!")}
                  >
                    <ThumbsUp size={12} />
                  </button>
                  <button
                    type="button"
                    aria-label="Not helpful"
                    onClick={() => toast("Got it — tell us what you need below.")}
                  >
                    <ThumbsDown size={12} />
                  </button>
                </div>
              </div>
            </div>

            <div className="chat-popular-block">
              <div className="chat-popular-title">
                <span className="chat-popular-badge">
                  <Zap size={11} />
                </span>
                <strong>Popular Questions</strong>
              </div>
              <div className="chat-popular-grid">
                {suggestions.slice(0, 4).map((q, idx) => {
                  const QIcon = questionIcons[idx % questionIcons.length]!;
                  return (
                    <button
                      key={q}
                      type="button"
                      className="chat-popular-card"
                      onClick={() => void send(q)}
                      disabled={pending}
                    >
                      <span className="chat-popular-icon">
                        <QIcon size={16} />
                      </span>
                      <span>{q}</span>
                      <ArrowRight size={14} className="chat-popular-arrow" />
                    </button>
                  );
                })}
              </div>
              <div className="chat-topic-chips">
                {topicChips.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    className="chat-topic-chip"
                    onClick={() => void send(chip.query)}
                    disabled={pending}
                  >
                    <chip.Icon size={12} />
                    <span>{chip.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <>
            {messages.slice(1).map((m, i) => (
              <div key={i} className={`chat-turn ${m.role}`}>
                {m.role === "assistant" && (
                  <span className="chat-avatar-u" aria-hidden="true">
                    <LogoMark />
                  </span>
                )}
                <div className={`chat-message ${m.role}`}>
                  <p>{m.text}</p>
                  {showCitations && m.sources && m.sources.length > 0 && (
                    <div className="chat-sources">
                      {m.sources.map((src) => (
                        <Link key={src.url} to={src.url} onClick={onClose}>
                          {src.title}
                        </Link>
                      ))}
                    </div>
                  )}
                  <div className="chat-msg-meta">
                    <span>{m.timestamp}</span>
                    {m.role === "assistant" && (
                      <div className="chat-msg-actions">
                        <button
                          type="button"
                          aria-label="Copy answer"
                          title="Copy answer"
                          onClick={() => {
                            void navigator.clipboard?.writeText(m.text);
                            toast.success("Copied to clipboard");
                          }}
                        >
                          <Copy size={12} />
                        </button>
                        {showFeedback && m.id && conversationId && (
                          <>
                            <button
                              type="button"
                              aria-label="Helpful"
                              className={m.feedback === "up" ? "active" : ""}
                              onClick={async () => {
                                await submitChatbotFeedbackFn({
                                  data: { conversationId, messageId: m.id!, rating: "up" },
                                });
                                setMessages((prev) =>
                                  prev.map((x, idx) =>
                                    idx === i + 1 ? { ...x, feedback: "up" } : x,
                                  ),
                                );
                              }}
                            >
                              <ThumbsUp size={12} />
                            </button>
                            <button
                              type="button"
                              aria-label="Not helpful"
                              className={m.feedback === "down" ? "active" : ""}
                              onClick={async () => {
                                await submitChatbotFeedbackFn({
                                  data: { conversationId, messageId: m.id!, rating: "down" },
                                });
                                setMessages((prev) =>
                                  prev.map((x, idx) =>
                                    idx === i + 1 ? { ...x, feedback: "down" } : x,
                                  ),
                                );
                              }}
                            >
                              <ThumbsDown size={12} />
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </>
        )}

        {showLeadForm && !leadSubmitted && (
          <form
            className="chat-lead-card"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await submitChatbotLeadFn({
                  data: {
                    ...(conversationId ? { conversationId } : {}),
                    name: leadName,
                    email: leadEmail,
                    company: leadCompany,
                    serviceInterest: leadService,
                    message: leadNotes || "Consultation request from AI Assistant",
                    consentGiven: leadConsent,
                  },
                });
                setLeadSubmitted(true);
                setShowLeadForm(false);
                setMessages((prev) => [
                  ...prev,
                  {
                    role: "assistant",
                    text: "Thank you — your consultation inquiry has been saved to our team queue. You can also visit /contact anytime.",
                    timestamp: nowTime(),
                  },
                ]);
              } catch (err) {
                toast.error(err instanceof Error ? err.message : "Could not submit inquiry");
              }
            }}
          >
            <strong>Request a Consultation</strong>
            <input
              required
              placeholder="Your name *"
              value={leadName}
              onChange={(e) => setLeadName(e.target.value)}
            />
            <input
              required
              type="email"
              placeholder="Work email *"
              value={leadEmail}
              onChange={(e) => setLeadEmail(e.target.value)}
            />
            <input
              placeholder="Company (optional)"
              value={leadCompany}
              onChange={(e) => setLeadCompany(e.target.value)}
            />
            <select value={leadService} onChange={(e) => setLeadService(e.target.value)}>
              {services.map((s) => (
                <option key={s.slug} value={s.title}>
                  {s.title}
                </option>
              ))}
            </select>
            <textarea
              rows={2}
              placeholder="How can we help?"
              value={leadNotes}
              onChange={(e) => setLeadNotes(e.target.value)}
            />
            <label className="chat-consent">
              <input
                type="checkbox"
                checked={leadConsent}
                onChange={(e) => setLeadConsent(e.target.checked)}
              />
              I agree to be contacted regarding this inquiry.
            </label>
            <button type="submit" className="button" style={{ width: "100%" }}>
              Send Inquiry
            </button>
          </form>
        )}
        {pending && (
          <div className="chat-turn assistant">
            <span className="chat-avatar-u" aria-hidden="true">
              <LogoMark />
            </span>
            <p className="chat-message assistant">Thinking…</p>
          </div>
        )}
      </div>

      <div className="chat-composer-wrap">
        <form
          className="chat-form-v2"
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
        >
          <input
            aria-label="Chat message"
            placeholder="Ask me anything about Unity's services..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={pending}
          />
          <button
            className="chat-send-btn"
            aria-label="Send message"
            type="submit"
            disabled={pending}
          >
            <Send size={16} />
          </button>
        </form>
        <small className="chat-disclaimer-v2">
          <Info size={12} />
          {mode === "live"
            ? "Unity RAG Assistant · Powered by live AI & verified knowledge base"
            : "Unity RAG Assistant · Powered by our verified knowledge base"}
        </small>
      </div>
    </section>
  );
}
