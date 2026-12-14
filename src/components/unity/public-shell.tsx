import { Link, useRouterState, useHydrated } from "@tanstack/react-router";
import {
  ArrowUpRight,
  ChevronDown,
  Menu,
  X,
  Mail,
  MapPin,
  Phone,
  Linkedin,
  Github,
  Youtube,
  Instagram,
  Facebook,
  Globe2,
  MessageCircle,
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
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { toast } from "sonner";
import { Logo, LogoMark } from "./shared";
import { useDemo } from "./demo-context";
import { demoAnswer, services, solutions } from "@/lib/demo-data";
import {
  chatAssistantFn,
  getPublicChatbotConfigFn,
  submitChatbotFeedbackFn,
  submitChatbotLeadFn,
  trackPageViewFn,
} from "@/lib/cms";
export function PublicShell({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [mobile, setMobile] = useState(false);
  const [chat, setChat] = useState(false);
  const reduced = useReducedMotion();
  const hydrated = useHydrated();
  const isAdmin = pathname.startsWith("/admin");
  const { siteSettings } = useDemo();

  useEffect(() => {
    if (!hydrated || isAdmin) return;
    void trackPageViewFn({ data: { path: pathname } }).catch(() => {});
  }, [hydrated, isAdmin, pathname]);

  if (isAdmin) return children;
  return (
    <div className="public-site">
      <header className="site-header">
        <div className="container header-inner">
          <Link to="/" aria-label="Unity home" onClick={() => setMobile(false)}>
            <Logo />
          </Link>
          <nav aria-label="Main navigation" className={mobile ? "main-nav open" : "main-nav"}>
            <Link
              to="/"
              activeOptions={{ exact: true }}
              activeProps={{ className: "active" }}
              onClick={() => setMobile(false)}
            >
              Home
            </Link>
            <div className="nav-dropdown">
              <Link
                to="/services"
                activeProps={{ className: "active" }}
                onClick={() => setMobile(false)}
              >
                Services <ChevronDown size={12} />
              </Link>
              <div className="dropdown-panel">
                {services.map((s) => (
                  <Link
                    key={s.slug}
                    to="/services/$slug"
                    params={{ slug: s.slug }}
                    onClick={() => setMobile(false)}
                  >
                    {s.title}
                    <ArrowUpRight size={14} />
                  </Link>
                ))}
              </div>
            </div>
            <div className="nav-dropdown">
              <Link
                to="/solutions"
                activeProps={{ className: "active" }}
                onClick={() => setMobile(false)}
              >
                Solutions <ChevronDown size={12} />
              </Link>
              <div className="dropdown-panel">
                {solutions.map((s) => (
                  <Link
                    key={s.slug}
                    to="/solutions/$slug"
                    params={{ slug: s.slug }}
                    onClick={() => setMobile(false)}
                  >
                    {s.title}
                    <ArrowUpRight size={14} />
                  </Link>
                ))}
              </div>
            </div>
            <Link
              to="/case-studies"
              activeProps={{ className: "active" }}
              onClick={() => setMobile(false)}
            >
              Case Studies
            </Link>
            <Link
              to="/insights"
              activeProps={{ className: "active" }}
              onClick={() => setMobile(false)}
            >
              Insights
            </Link>
            <Link
              to="/about"
              activeProps={{ className: "active" }}
              onClick={() => setMobile(false)}
            >
              About
            </Link>
            <Link
              to="/careers"
              activeProps={{ className: "active" }}
              onClick={() => setMobile(false)}
            >
              Careers
            </Link>
            <Link
              to="/contact"
              activeProps={{ className: "active" }}
              onClick={() => setMobile(false)}
            >
              Contact
            </Link>
          </nav>
          <Link to="/contact" className="button header-cta">
            Talk to an Expert <ArrowUpRight size={15} />
          </Link>
          <button
            className="mobile-menu icon-button"
            aria-label={mobile ? "Close menu" : "Open menu"}
            onClick={() => setMobile(!mobile)}
          >
            {mobile ? <X /> : <Menu />}
          </button>
        </div>
      </header>
      <main id="main-content">{children}</main>
      <footer className="site-footer">
        <div className="container footer-grid">
          <div className="footer-brand">
            <Link to="/" aria-label="Unity home">
              <Logo />
            </Link>
            <p className="footer-slogan">{siteSettings.tagline}</p>
            <p>
              Database and cloud consulting services that improve performance, strengthen security,
              and prepare your business for what’s next.
            </p>
          </div>
          <div>
            <h3>Quick Links</h3>
            <Link to="/">Home</Link>
            <Link to="/services">Services</Link>
            <Link to="/solutions">Solutions</Link>
            <Link to="/how-we-work">How We Work</Link>
            <Link to="/case-studies">Case Studies</Link>
          </div>
          <div>
            <h3>Company</h3>
            <Link to="/about">About Us</Link>
            <Link to="/careers">Careers</Link>
            <Link to="/insights">Insights & Resources</Link>
            <Link to="/contact">Contact</Link>
          </div>
          <div className="footer-contact">
            <h3>Contact Us</h3>
            {siteSettings.contactEmail?.trim() && (
              <span>
                <Mail size={14} />
                {siteSettings.contactEmail}
              </span>
            )}
            {siteSettings.phone?.trim() && (
              <span>
                <Phone size={14} />
                {siteSettings.phone}
              </span>
            )}
            {siteSettings.address?.trim() && (
              <span>
                <MapPin size={14} />
                {siteSettings.address}
              </span>
            )}
          </div>
          <div>
            <h3>Stay Connected</h3>
            {(() => {
              const links = (siteSettings.socialLinks ?? []).filter(
                (l) => l.label.trim() && /^https?:\/\//i.test(l.url.trim()),
              );
              const renderIcon = (label: string) => {
                const lbl = label.toLowerCase();
                if (lbl.includes("linkedin")) return <Linkedin size={17} />;
                if (lbl.includes("twitter") || lbl === "x" || lbl.includes("x (")) {
                  return (
                    <svg
                      viewBox="0 0 24 24"
                      width="15"
                      height="15"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                    </svg>
                  );
                }
                if (lbl.includes("github")) return <Github size={17} />;
                if (lbl.includes("youtube")) return <Youtube size={17} />;
                if (lbl.includes("instagram")) return <Instagram size={17} />;
                if (lbl.includes("facebook")) return <Facebook size={17} />;
                return <Globe2 size={17} />;
              };
              return links.length > 0 ? (
                <div className="social-links">
                  {links.map((item, i) => (
                    <a
                      key={`${item.label}-${i}`}
                      href={item.url.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="social-circle"
                      aria-label={`Unity Database Group on ${item.label}`}
                      title={item.label}
                    >
                      {renderIcon(item.label)}
                    </a>
                  ))}
                </div>
              ) : null;
            })()}
            <p className="small-copy">Let’s start a conversation.</p>
          </div>
        </div>
        <div className="container footer-bottom">
          <span>© 2026 Unity Database Group, LLC. All rights reserved.</span>
          <div>
            <Link to="/privacy">Privacy Policy</Link>
            <Link to="/terms">Terms of Use</Link>
          </div>
        </div>
      </footer>
      {hydrated && (
        <>
          <motion.button
            type="button"
            className="chat-launcher"
            aria-label={chat ? "Close Unity AI Assistant" : "Open Unity AI Assistant"}
            onClick={() => setChat((v) => !v)}
            {...(reduced ? {} : { whileHover: { scale: 1.08 }, whileTap: { scale: 0.94 } })}
          >
            {chat ? <X size={24} /> : <MessageCircle size={26} />}
            <span className="chat-indicator" />
          </motion.button>
          <AnimatePresence>
            {chat && (
              <motion.div
                initial={reduced ? false : { opacity: 0, y: 14, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.97 }}
                transition={{ duration: reduced ? 0 : 0.22 }}
              >
                <ChatPanel onClose={() => setChat(false)} />
              </motion.div>
            )}
          </AnimatePresence>
        </>
      )}
    </div>
  );
}
type ChatMessage = {
  id?: string | undefined;
  role: "user" | "assistant";
  text: string;
  timestamp: string;
  sources?: { title: string; url: string }[];
  feedback?: "up" | "down";
};

function ChatPanel({ onClose }: { onClose: () => void }) {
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
