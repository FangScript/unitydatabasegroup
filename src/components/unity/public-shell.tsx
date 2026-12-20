import { Link, useRouterState, useHydrated } from "@tanstack/react-router";
import {
  ArrowUpRight,
  Menu,
  X,
  Mail,
  MapPin,
  Phone,
  MessageCircle,
} from "lucide-react";
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { Logo } from "./shared";
import { useDemo } from "./demo-context";
import { ServicesMegaMenu } from "./services-mega-menu";
import { SocialIcon } from "./social-icons";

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
            <ServicesMegaMenu onNavigate={() => setMobile(false)} />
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
              to="/training"
              activeProps={{ className: "active" }}
              onClick={() => setMobile(false)}
            >
              Training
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
            <Link to="/training">Training</Link>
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
                      <SocialIcon label={item.label} icon={item.icon} />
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
