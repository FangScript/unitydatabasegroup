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
  MessageCircle,
  Send,
  Sparkles,
  ArrowRight,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Logo } from "./shared";
import { useDemo } from "./demo-context";
import { demoAnswer, services, solutions } from "@/lib/demo-data";
import { chatAssistantFn, trackPageViewFn } from "@/lib/cms";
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
            <Link to="/insights">Insights & Resources</Link>
            <Link to="/contact">Contact</Link>
          </div>
          <div className="footer-contact">
            <h3>Contact Us</h3>
            <span>
              <Mail size={14} />
              {siteSettings.contactEmail}
            </span>
            <span>
              <Phone size={14} />
              {siteSettings.phone}
            </span>
            <span>
              <MapPin size={14} />
              {siteSettings.address}
            </span>
          </div>
          <div>
            <h3>Stay Connected</h3>
            <div className="social-links">
              <a
                href="https://www.linkedin.com/company/unitydatabasegroup"
                target="_blank"
                rel="noopener noreferrer"
                className="social-circle"
                aria-label="Unity Database Group on LinkedIn"
                title="LinkedIn"
              >
                <Linkedin size={17} />
              </a>
              <a
                href="https://x.com/unitydatabase"
                target="_blank"
                rel="noopener noreferrer"
                className="social-circle"
                aria-label="Unity Database Group on X (Twitter)"
                title="X (Twitter)"
              >
                <svg
                  viewBox="0 0 24 24"
                  width="15"
                  height="15"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
              </a>
            </div>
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
            className="chat-launcher"
            aria-label={chat ? "Close Unity AI Assistant" : "Open Unity AI Assistant"}
            onClick={() => setChat(!chat)}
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
  role: "user" | "assistant";
  text: string;
  sources?: { title: string; url: string }[];
};

function ChatPanel({ onClose }: { onClose: () => void }) {
  const { collections, siteSettings } = useDemo();
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      text: siteSettings.chatbotGreeting,
    },
  ]);
  const [input, setInput] = useState("");
  const [pending, setPending] = useState(false);
  const [mode, setMode] = useState<"live" | "rag-local">("rag-local");

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || pending) return;
    const history = messages.map((m) => ({ role: m.role, text: m.text }));
    setMessages((prev) => [...prev, { role: "user", text: trimmed }]);
    setInput("");
    setPending(true);
    try {
      const res = await chatAssistantFn({ data: { message: trimmed, history } });
      setMode(res.mode);
      setMessages((prev) => [
        ...prev,
        { role: "assistant", text: res.reply, sources: res.sources },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", text: demoAnswer(trimmed, collections.knowledge) },
      ]);
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="chat-panel" aria-label="Unity AI Assistant">
      <div className="chat-header">
        <span className="chat-header-icon">
          <Sparkles size={20} />
        </span>
        <div>
          <strong>Unity AI Assistant</strong>
          <span>Here to help you move forward</span>
        </div>
        <button onClick={onClose} className="icon-button" aria-label="Close chat">
          <X size={18} />
        </button>
      </div>
      <div className="chat-messages">
        {messages.map((m, i) => (
          <div key={i} className={`chat-message ${m.role}`}>
            <p>{m.text}</p>
            {m.sources && m.sources.length > 0 && (
              <div className="chat-sources">
                {m.sources.map((src) => (
                  <Link key={src.url} to={src.url} onClick={onClose}>
                    {src.title}
                  </Link>
                ))}
              </div>
            )}
          </div>
        ))}
        {pending && <p className="chat-message assistant">Thinking…</p>}
      </div>
      <div className="chat-suggestions">
        {collections.knowledge
          .filter((r) => r.status === "Published")
          .map((q) => (
            <button key={q.id} onClick={() => void send(q.title)} disabled={pending}>
              {q.title}
              <ArrowRight size={13} />
            </button>
          ))}
      </div>
      <form
        className="chat-form"
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
      >
        <input
          aria-label="Chat message"
          placeholder="Ask us a question…"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={pending}
        />
        <button className="icon-button" aria-label="Send message" type="submit" disabled={pending}>
          <Send size={18} />
        </button>
      </form>
      <small className="chat-disclaimer">
        {mode === "live"
          ? "Unity RAG Agent · Live AI + CMS citations"
          : "Unity RAG Agent · Grounded in CMS knowledge base"}
      </small>
    </section>
  );
}
