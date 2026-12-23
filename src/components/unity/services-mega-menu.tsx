import { Link, useRouterState } from "@tanstack/react-router";
import { ArrowRight, ArrowUpRight, ChevronDown } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { AI_SERVICES } from "@/lib/ai-services";
import type { NavItemConfig } from "@/lib/site-structure-types";
import { useDemo } from "./demo-context";
import { ServiceIcon } from "./shared";

type NavItem = {
  label: string;
  description: string;
  to: string;
  params?: Record<string, string>;
  cmsId?: string;
};

type NavGroup = {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  viewAllLabel: string;
  viewAllTo: string;
  items: NavItem[];
};

const NAV_GROUPS: NavGroup[] = [
  {
    id: "database-cloud",
    title: "Database & Cloud",
    subtitle: "Performance, security & uptime",
    icon: "database",
    viewAllLabel: "View All Services",
    viewAllTo: "/services",
    items: [
      {
        label: "Database Performance",
        description: "Query tuning and bottleneck removal",
        to: "/services/$slug",
        params: { slug: "database-performance" },
        cmsId: "database-performance",
      },
      {
        label: "Data Security",
        description: "Access control, encryption & compliance",
        to: "/services/$slug",
        params: { slug: "data-security" },
        cmsId: "data-security",
      },
      {
        label: "Cloud Readiness",
        description: "Migration planning & architecture",
        to: "/services/$slug",
        params: { slug: "cloud-readiness" },
        cmsId: "cloud-readiness",
      },
      {
        label: "Ongoing DBA Support",
        description: "Proactive monitoring & stewardship",
        to: "/services/$slug",
        params: { slug: "ongoing-dba-support" },
        cmsId: "ongoing-dba-support",
      },
    ],
  },
  {
    id: "ai-automation",
    title: "AI & Automation",
    subtitle: "7 specialized AI engineering services",
    icon: "sparkles",
    viewAllLabel: "View All 7 AI Services",
    viewAllTo: "/services/ai-business-automation",
    items: AI_SERVICES.slice(0, 4).map((svc) => ({
      label: svc.name,
      description: svc.tagline,
      to: "/services/ai-business-automation/$aiSlug",
      params: { aiSlug: svc.slug },
      cmsId: svc.cmsId,
    })),
  },
  {
    id: "software-apps",
    title: "Software & Applications",
    subtitle: "Modernize & connect core systems",
    icon: "layers",
    viewAllLabel: "View All Solutions",
    viewAllTo: "/solutions",
    items: [
      {
        label: "Database Modernization",
        description: "Cloud-native platform upgrades",
        to: "/solutions/$slug",
        params: { slug: "database-modernization" },
      },
      {
        label: "Cloud Migration",
        description: "Zero-downtime workload moves",
        to: "/solutions/$slug",
        params: { slug: "cloud-migration" },
      },
      {
        label: "Database Management",
        description: "Reliable operations & governance",
        to: "/solutions/$slug",
        params: { slug: "database-management" },
      },
      {
        label: "Performance Optimization",
        description: "Latency & throughput engineering",
        to: "/solutions/$slug",
        params: { slug: "performance-optimization" },
      },
    ],
  },
  {
    id: "growth-creative",
    title: "Business Growth & Creative",
    subtitle: "Analytics, BI & proven outcomes",
    icon: "chart",
    viewAllLabel: "Talk to an Expert",
    viewAllTo: "/contact",
    items: [
      {
        label: "Reporting & Insights",
        description: "Actionable dashboards & KPIs",
        to: "/services/$slug",
        params: { slug: "reporting-insights" },
        cmsId: "reporting-insights",
      },
      {
        label: "Business Intelligence",
        description: "Self-serve analytics & modeling",
        to: "/solutions/$slug",
        params: { slug: "business-intelligence" },
      },
      {
        label: "Case Studies",
        description: "Client results & architectures",
        to: "/case-studies",
      },
      {
        label: "Insights & Resources",
        description: "Practical engineering guides",
        to: "/insights",
      },
    ],
  },
];

const MEGA_GROUP_MAP: Record<string, string> = {
  "mega-db": "database-cloud",
  "mega-cloud": "database-cloud",
  "mega-ai": "ai-automation",
  "mega-software": "software-apps",
  "mega-growth": "growth-creative",
};

export function ServicesMegaMenu({
  onNavigate,
  label = "Services",
  navItems = [],
}: {
  onNavigate: () => void;
  label?: string;
  navItems?: NavItemConfig[];
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { collections } = useDemo();
  const [open, setOpen] = useState(false);
  const [expandedMobileGroup, setExpandedMobileGroup] = useState<string>("database-cloud");
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const menuId = useId();

  const isActive = pathname.startsWith("/services") || pathname.startsWith("/solutions");

  const groups = useMemo(() => {
    const unpublishedIds = new Set(
      collections.services.filter((r) => r.status !== "Published").map((r) => r.id),
    );
    const cmsExtras = new Map<string, NavItem[]>();
    for (const ni of [...navItems].sort((a, b) => a.displayOrder - b.displayOrder)) {
      if (!ni.visible) continue;
      const targetGroup = MEGA_GROUP_MAP[ni.group];
      if (!targetGroup || !ni.href.trim().startsWith("/")) continue;
      const list = cmsExtras.get(targetGroup) ?? [];
      list.push({
        label: ni.label,
        description: "CMS-managed destination",
        to: ni.href.trim(),
        cmsId: ni.id,
      });
      cmsExtras.set(targetGroup, list);
    }
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: [
        ...group.items.filter((item) => !item.cmsId || !unpublishedIds.has(item.cmsId)),
        ...(cmsExtras.get(group.id) ?? []),
      ],
    }));
  }, [collections.services, navItems]);

  const cancelCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const scheduleClose = () => {
    cancelCloseTimer();
    closeTimerRef.current = window.setTimeout(() => setOpen(false), 140);
  };

  useEffect(() => {
    return () => cancelCloseTimer();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const handleLinkClick = () => {
    cancelCloseTimer();
    setOpen(false);
    onNavigate();
  };

  return (
    <div
      ref={rootRef}
      className={`mega-nav-item${open ? " is-open" : ""}`}
      onMouseEnter={() => {
        if (window.matchMedia("(min-width: 961px)").matches) {
          cancelCloseTimer();
          setOpen(true);
        }
      }}
      onMouseLeave={() => {
        if (window.matchMedia("(min-width: 961px)").matches) {
          scheduleClose();
        }
      }}
    >
      <div className="mega-nav-trigger-wrap">
        <Link
          to="/services"
          className={`mega-nav-link${isActive ? " active" : ""}`}
          onClick={handleLinkClick}
        >
          {label}
        </Link>
        <button
          ref={triggerRef}
          type="button"
          className={`mega-nav-toggle${isActive ? " active" : ""}`}
          aria-expanded={open}
          aria-haspopup="true"
          aria-controls={menuId}
          aria-label="Toggle Services menu"
          onClick={() => setOpen((v) => !v)}
        >
          <ChevronDown size={14} className="mega-nav-chevron" aria-hidden="true" />
        </button>
      </div>

      <div id={menuId} className="mega-menu-panel" role="region" aria-label="Services categories">
        <div className="mega-menu-grid">
          {groups.map((group) => {
            const isMobileOpen = expandedMobileGroup === group.id;
            return (
              <section
                key={group.id}
                className={`mega-menu-col${isMobileOpen ? " mobile-expanded" : ""}`}
                aria-label={group.title}
              >
                <button
                  type="button"
                  className="mega-col-accordion-btn"
                  aria-expanded={isMobileOpen}
                  aria-controls={`${menuId}-${group.id}`}
                  onClick={() =>
                    setExpandedMobileGroup((prev) => (prev === group.id ? "" : group.id))
                  }
                >
                  <span className="mega-col-heading">
                    <span className="mega-col-icon">
                      <ServiceIcon name={group.icon} size={17} />
                    </span>
                    <span>
                      <strong>{group.title}</strong>
                      <small>{group.subtitle}</small>
                    </span>
                  </span>
                  <ChevronDown size={15} className="mega-col-chevron" aria-hidden="true" />
                </button>

                <div id={`${menuId}-${group.id}`} className="mega-col-body">
                  <ul className="mega-col-links">
                    {group.items.map((item) => (
                      <li key={`${group.id}-${item.label}`}>
                        <Link
                          to={item.to as never}
                          {...(item.params ? { params: item.params as never } : {})}
                          className="mega-item-link"
                          onClick={handleLinkClick}
                        >
                          <span className="mega-item-title">{item.label}</span>
                          <span className="mega-item-desc">{item.description}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <Link
                    to={group.viewAllTo as never}
                    className="mega-col-view-all"
                    onClick={handleLinkClick}
                  >
                    {group.viewAllLabel} <ArrowRight size={13} aria-hidden="true" />
                  </Link>
                </div>
              </section>
            );
          })}
        </div>

        <div className="mega-menu-footer">
          <span>
            Not sure where to start? Explore our full catalog or speak with a senior architect.
          </span>
          <div className="mega-menu-footer-links">
            <Link to="/services" onClick={handleLinkClick}>
              All Services <ArrowRight size={14} />
            </Link>
            <Link to="/contact" className="button button-sm" onClick={handleLinkClick}>
              Get a Consultation <ArrowUpRight size={14} />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
