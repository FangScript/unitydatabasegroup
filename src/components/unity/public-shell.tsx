import { Link, useRouter, useRouterState, useHydrated } from "@tanstack/react-router";
import { ArrowUpRight, Menu, X, Mail, MapPin, Phone, MessageCircle } from "lucide-react";
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { Logo } from "./shared";
import { useDemo } from "./demo-context";
import { ServicesMegaMenu } from "./services-mega-menu";
import { SocialIcon } from "./social-icons";
import {
  DEFAULT_FOOTER_CONFIG,
  DEFAULT_NAV_CONFIG,
  type FooterConfig,
  type NavItemConfig,
} from "@/lib/site-structure-types";

const LazyChatPanel = lazy(() => import("./chat-panel").then((m) => ({ default: m.ChatPanel })));

export type PublicSiteStructureDto = {
  navigation: NavItemConfig[];
  footer: FooterConfig;
};

function isExternalHref(href: string): boolean {
  return /^https?:\/\//i.test(href.trim());
}

function isSafeHref(href: string): boolean {
  const t = href.trim();
  return t.startsWith("/") || /^https?:\/\//i.test(t) || /^mailto:/i.test(t) || /^tel:/i.test(t);
}

export function PublicShell({
  children,
  siteStructure,
}: {
  children: ReactNode;
  siteStructure?: PublicSiteStructureDto;
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const router = useRouter();
  const [mobile, setMobile] = useState(false);
  const [chat, setChat] = useState(false);
  const hydrated = useHydrated();
  const isIsolatedShell = pathname.startsWith("/admin") || pathname.startsWith("/portal");
  const { siteSettings } = useDemo();

  const navSource = siteStructure?.navigation ?? DEFAULT_NAV_CONFIG;
  const footer = siteStructure?.footer ?? DEFAULT_FOOTER_CONFIG;

  const headerItems = [...navSource]
    .filter((item) => item.visible && item.group === "header" && isSafeHref(item.href))
    .sort((a, b) => a.displayOrder - b.displayOrder);

  const contactEmail = footer.contactEmail?.trim() ?? "";
  const contactPhone = footer.phone?.trim() ?? "";
  const contactAddress = footer.address?.trim() ?? "";
  const telHref = contactPhone ? `tel:${contactPhone.replace(/[^+\d]/g, "")}` : "";

  useEffect(() => {
    if (!hydrated || isIsolatedShell) return;
    void fetch("/api/public/page-view", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: pathname }),
      keepalive: true,
    }).catch(() => {});
  }, [hydrated, isIsolatedShell, pathname]);

  // Refresh SSR root loader data when CMS publishes global header/footer/homepage updates
  useEffect(() => {
    if (typeof window === "undefined" || isIsolatedShell || typeof EventSource === "undefined")
      return;
    let es: EventSource | null = null;
    const timer = window.setTimeout(() => {
      es = new EventSource("/api/cms/events");
      es.addEventListener("cms-update", () => {
        void router.invalidate();
      });
    }, 1500);
    return () => {
      window.clearTimeout(timer);
      es?.close();
    };
  }, [isIsolatedShell, router]);

  if (isIsolatedShell) return children;
  return (
    <div className="public-site">
      <header className="site-header">
        <div className="container header-inner">
          <Link to="/" aria-label="Unity home" onClick={() => setMobile(false)}>
            <Logo />
          </Link>
          <nav aria-label="Main navigation" className={mobile ? "main-nav open" : "main-nav"}>
            {headerItems.map((item) => {
              const href = item.href.trim();
              if (href === "/services" || item.id === "nav-services") {
                return (
                  <ServicesMegaMenu
                    key={item.id}
                    label={item.label}
                    navItems={navSource}
                    onNavigate={() => setMobile(false)}
                  />
                );
              }
              if (isExternalHref(href)) {
                return (
                  <a
                    key={item.id}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setMobile(false)}
                  >
                    {item.label}
                  </a>
                );
              }
              return (
                <Link
                  key={item.id}
                  to={href}
                  {...(href === "/" ? { activeOptions: { exact: true } } : {})}
                  activeProps={{ className: "active" }}
                  onClick={() => setMobile(false)}
                >
                  {item.label}
                </Link>
              );
            })}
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
            {footer.companyDescription?.trim() && <p>{footer.companyDescription}</p>}
          </div>
          {(footer.columns ?? []).map((col) => (
            <div key={col.id}>
              <h3>{col.heading}</h3>
              {col.links
                .filter((l) => l.label.trim() && isSafeHref(l.href))
                .map((l, idx) =>
                  isExternalHref(l.href) ? (
                    <a
                      key={`${col.id}-${idx}`}
                      href={l.href.trim()}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {l.label}
                    </a>
                  ) : (
                    <Link key={`${col.id}-${idx}`} to={l.href.trim()}>
                      {l.label}
                    </Link>
                  ),
                )}
            </div>
          ))}
          <div className="footer-contact">
            <h3>Contact Us</h3>
            {contactEmail && (
              <span>
                <Mail size={14} />
                <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
              </span>
            )}
            {contactPhone && (
              <span>
                <Phone size={14} />
                <a href={telHref}>{contactPhone}</a>
              </span>
            )}
            {contactAddress && (
              <span>
                <MapPin size={14} />
                {contactAddress}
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
          <span>{footer.copyright}</span>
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
