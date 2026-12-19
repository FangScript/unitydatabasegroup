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
} from "lucide-react";
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { Logo } from "./shared";
import { useDemo } from "./demo-context";
import { services, solutions } from "@/lib/demo-data";
import { AI_SERVICES } from "@/lib/ai-services";

const LazyChatPanel = lazy(() => import("./chat-panel").then((m) => ({ default: m.ChatPanel })));

export function PublicShell({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [mobile, setMobile] = useState(false);
  const [chat, setChat] = useState(false);
  const hydrated = useHydrated();
  const isAdmin = pathname.startsWith("/admin");
  const { siteSettings } = useDemo();

  useEffect(() => {
    if (!hydrated || isAdmin) return;
    void fetch("/api/public/page-view", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: pathname }),
      keepalive: true,
    }).catch(() => {});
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
                <div className="nav-ai-group" role="group" aria-label="AI & Business Automation">
                  <Link
                    to="/services/ai-business-automation"
                    className="nav-ai-parent"
                    onClick={() => setMobile(false)}
                  >
                    AI &amp; Business Automation
                    <ArrowUpRight size={14} />
                  </Link>
                  <div className="nav-ai-sublinks">
                    {AI_SERVICES.map((svc) => (
                      <Link
                        key={svc.slug}
                        to="/services/ai-business-automation/$aiSlug"
                        params={{ aiSlug: svc.slug }}
                        onClick={() => setMobile(false)}
                      >
                        {svc.name}
                      </Link>
                    ))}
                  </div>
                </div>
                {solutions.map((s) => (
                  <Link
                    key={`sol-${s.slug}`}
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
          <button
            type="button"
            className="chat-launcher"
            aria-label={chat ? "Close Unity AI Assistant" : "Open Unity AI Assistant"}
            onClick={() => setChat((v) => !v)}
          >
            {chat ? <X size={24} /> : <MessageCircle size={26} />}
            <span className="chat-indicator" />
          </button>
          {chat && (
            <Suspense fallback={null}>
              <LazyChatPanel onClose={() => setChat(false)} />
            </Suspense>
          )}
        </>
      )}
    </div>
  );
}
