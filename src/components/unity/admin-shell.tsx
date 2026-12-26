import { Link, Outlet, useRouterState, useHydrated } from "@tanstack/react-router";
import {
  LayoutDashboard,
  Files,
  Database,
  MessageSquareQuote,
  Handshake,
  BriefcaseBusiness,
  FileText,
  Images,
  Bot,
  Mail,
  ContactRound,
  UsersRound,
  Settings2,
  Search,
  Bell,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  ArrowUpRight,
  LogOut,
  X,
  ShieldCheck,
  GraduationCap,
  Award,
  FileSignature,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useDemo } from "./demo-context";
import { Logo } from "./shared";
import { listNotificationsFn, markNotificationReadFn } from "@/lib/cms";
export const adminItems = [
  { section: "dashboard", title: "Dashboard", Icon: LayoutDashboard },
  { section: "pages", title: "Pages", Icon: Files },
  { section: "services", title: "Services", Icon: Database },
  { section: "testimonials", title: "Testimonials", Icon: MessageSquareQuote },
  { section: "partners", title: "Tech Stack & Partners", Icon: Handshake },
  { section: "case-studies", title: "Case Studies", Icon: BriefcaseBusiness },
  { section: "blog-posts", title: "Blog Posts", Icon: FileText },
  { section: "careers", title: "Careers", Icon: BriefcaseBusiness },
  { section: "recruitment", title: "Recruitment", Icon: ContactRound },
  { section: "people", title: "Personnel", Icon: UsersRound },
  { section: "trainings", title: "Training", Icon: GraduationCap },
  { section: "certificates", title: "Certificates", Icon: Award },
  { section: "media", title: "Media Library", Icon: Images },
  { section: "knowledge", title: "Chatbot Knowledge", Icon: Bot },
  { section: "email", title: "Email Management", Icon: Mail },
  { section: "contracts", title: "Contracts", Icon: FileSignature },
  { section: "leads", title: "Leads & Inquiries", Icon: ContactRound },
  { section: "users", title: "Users & Roles", Icon: UsersRound },
  { section: "audit", title: "Audit Logs", Icon: ShieldCheck },
  { section: "settings", title: "Settings", Icon: Settings2 },
];
export const adminGroups = [
  { id: "overview", label: "Overview", sections: ["dashboard"] },
  {
    id: "website",
    label: "Website",
    sections: ["pages", "media"],
  },
  {
    id: "content",
    label: "Business Content",
    sections: ["services", "testimonials", "partners", "case-studies", "blog-posts"],
  },
  { id: "sales", label: "Sales & Communication", sections: ["leads", "email"] },
  { id: "people", label: "People & Recruitment", sections: ["careers", "recruitment", "people"] },
  { id: "agreements", label: "Agreements", sections: ["contracts"] },
  { id: "academy", label: "Academy", sections: ["trainings", "certificates"] },
  { id: "ai", label: "AI Management", sections: ["knowledge", "__rag_studio__"] },
  { id: "system", label: "System", sections: ["users", "audit", "settings"] },
] as const;

export function AdminShell() {
  const { collections, loggedIn, adminEmail, adminRole, login, logout } = useDemo();
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [notifItems, setNotifItems] = useState<
    {
      id: string;
      category: string;
      title: string;
      message: string;
      linkUrl: string;
      readAt: string | null;
    }[]
  >([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [profile, setProfile] = useState(false);
  const [search, setSearch] = useState("");
  const [closedGroups, setClosedGroups] = useState<Record<string, boolean>>({});
  const searchRef = useRef<HTMLInputElement>(null);
  const searchWrapRef = useRef<HTMLDivElement>(null);
  const notifWrapRef = useRef<HTMLDivElement>(null);
  const profileWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("unity_admin_closed_groups");
      if (saved) setClosedGroups(JSON.parse(saved) as Record<string, boolean>);
    } catch {
      // Ignore storage errors in restricted environments
    }
  }, []);

  function toggleGroup(id: string) {
    setClosedGroups((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        window.localStorage.setItem("unity_admin_closed_groups", JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === "Escape") {
        if (document.activeElement === searchRef.current || search) {
          setSearch("");
          searchRef.current?.blur();
        }
        setMobile(false);
        setNotifications(false);
        setProfile(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (notifWrapRef.current && !notifWrapRef.current.contains(target)) {
        setNotifications(false);
      }
      if (profileWrapRef.current && !profileWrapRef.current.contains(target)) {
        setProfile(false);
      }
      if (searchWrapRef.current && !searchWrapRef.current.contains(target)) {
        setSearch("");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [search]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const hydrated = useHydrated();
  const selected = path.split("/")[2] ?? "dashboard";

  useEffect(() => {
    if (!loggedIn) return;
    let active = true;
    listNotificationsFn()
      .then((res) => {
        if (!active) return;
        setNotifItems(res.items);
        setUnreadCount(res.unreadCount);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [loggedIn, collections]);
  if (!loggedIn)
    return (
      <div className="admin-login">
        <div className="login-brand">
          <Link to="/" aria-label="Return to website">
            <Logo />
          </Link>
          <div>
            <span className="eyebrow">UNITY CMS · ENTERPRISE</span>
            <h1>
              A beautiful website.
              <br />A simpler way to manage it.
            </h1>
            <p>
              Everything you need to manage your content, conversations and business — in one
              thoughtfully designed workspace.
            </p>
            <div className="login-feature">
              <ShieldCheck size={22} />
              <span>
                Server-backed CMS.
                <br />
                <strong>Signed sessions &amp; persistent storage enabled.</strong>
              </span>
            </div>
          </div>
          <span className="login-copyright">© 2026 Unity Database Group, LLC</span>
        </div>
        <div className="login-panel">
          <span className="login-icon">
            <Database size={27} />
          </span>
          <h2>Welcome to Unity CMS</h2>
          <p>Sign in to manage your website content and leads.</p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setAuthError("");
              setSubmitting(true);
              try {
                const res = await login(email, password);
                if (!res.ok) {
                  setAuthError(res.error ?? "Invalid email or password.");
                }
              } catch {
                setAuthError("Unable to reach authentication server.");
              } finally {
                setSubmitting(false);
              }
            }}
          >
            <label>
              Admin Email
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@unitydatabasegroup.com"
                autoComplete="username"
                required
              />
            </label>
            <label>
              Password
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter admin password"
                autoComplete="current-password"
                required
              />
            </label>
            {authError && (
              <p role="alert" style={{ color: "var(--destructive)", fontSize: "12px", margin: 0 }}>
                {authError}
              </p>
            )}
            <button type="submit" className="button" disabled={!hydrated || submitting}>
              {submitting ? "Signing In..." : "Sign In to Dashboard"} <ArrowUpRight size={17} />
            </button>
          </form>
          <div className="login-disclaimer">
            Authenticated PostgreSQL CMS session. Bootstrap your administrator account on the server
            using <code>scripts/bootstrap-admin.ts</code>.
          </div>
          <Link to="/" className="text-link">
            Back to Website <ArrowUpRight size={14} />
          </Link>
        </div>
      </div>
    );
  return (
    <div
      className={`admin-app ${collapsed ? "sidebar-collapsed" : ""} ${mobile ? "sidebar-mobile-open" : ""}`}
    >
      <aside className="admin-sidebar">
        <Link to="/admin" className="admin-logo" aria-label="Unity CMS home">
          <Logo small />
        </Link>
        <span className="sidebar-label">CMS ADMINISTRATION</span>
        <nav aria-label="Admin navigation">
          {adminGroups.map((group) => {
            const isClosed = Boolean(closedGroups[group.id]);
            const groupItems = group.sections.map((sec) =>
              sec === "__rag_studio__"
                ? null
                : (adminItems.find((it) => it.section === sec) ?? null),
            );
            return (
              <div key={group.id} className="admin-nav-group">
                <button
                  type="button"
                  className="admin-nav-group-toggle"
                  onClick={() => toggleGroup(group.id)}
                  aria-expanded={!isClosed}
                >
                  <span>{group.label}</span>
                  <ChevronDown
                    size={13}
                    style={{
                      transform: isClosed ? "rotate(-90deg)" : "rotate(0deg)",
                      transition: "transform 0.16s ease",
                    }}
                  />
                </button>
                {!isClosed &&
                  group.sections.map((sec, idx) => {
                    if (sec === "__rag_studio__") {
                      return (
                        <Link
                          key="rag-studio"
                          to="/admin/chatbot/$tab"
                          params={{ tab: "knowledge" }}
                          className={selected === "chatbot" ? "selected" : ""}
                          onClick={() => setMobile(false)}
                          title="RAG AI Studio"
                        >
                          <Bot size={17} />
                          <span>RAG AI Studio</span>
                        </Link>
                      );
                    }
                    const item = groupItems[idx];
                    if (!item) return null;
                    if (item.section === "dashboard") {
                      return (
                        <Link
                          key={item.section}
                          to="/admin"
                          activeOptions={{ exact: true }}
                          className={selected === "dashboard" ? "selected" : ""}
                          onClick={() => setMobile(false)}
                          title={item.title}
                        >
                          <item.Icon size={17} />
                          <span>{item.title}</span>
                        </Link>
                      );
                    }
                    return (
                      <Link
                        key={item.section}
                        to="/admin/$section"
                        params={{ section: item.section }}
                        className={selected === item.section ? "selected" : ""}
                        onClick={() => setMobile(false)}
                        title={item.title}
                      >
                        <item.Icon size={17} />
                        <span>{item.title}</span>
                      </Link>
                    );
                  })}
              </div>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <div>
            <Database size={21} />
            <span>
              <strong>Unity CMS 2.0</strong>
              <small>PostgreSQL Edition</small>
            </span>
          </div>
          <Link to="/" className="sidebar-website">
            <GlobeIcon /> <span>View Website</span>
            <ArrowUpRight size={13} />
          </Link>
        </div>
      </aside>
      {mobile && (
        <button
          className="sidebar-scrim"
          aria-label="Close sidebar"
          onClick={() => setMobile(false)}
        />
      )}
      <div className="admin-body">
        <header className="admin-topbar">
          <button
            className="icon-button desktop-sidebar-toggle"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setCollapsed(!collapsed)}
          >
            {collapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
          </button>
          <button
            type="button"
            className="icon-button mobile-sidebar-toggle"
            aria-label={mobile ? "Close sidebar" : "Open sidebar"}
            aria-expanded={mobile}
            onClick={() => setMobile(!mobile)}
          >
            <PanelLeftOpen size={20} />
          </button>
          <div className="admin-global-search" ref={searchWrapRef}>
            <Search size={15} />
            <input
              ref={searchRef}
              aria-label="Search admin navigation"
              placeholder="Search anything…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <kbd>⌘ K</kbd>
            {search && (
              <div className="global-search-results">
                {adminItems
                  .filter((i) => i.title.toLowerCase().includes(search.toLowerCase()))
                  .map((i) =>
                    i.section === "dashboard" ? (
                      <Link key={i.section} to="/admin" onClick={() => setSearch("")}>
                        {i.title}
                      </Link>
                    ) : (
                      <Link
                        key={i.section}
                        to="/admin/$section"
                        params={{ section: i.section }}
                        onClick={() => setSearch("")}
                      >
                        {i.title}
                      </Link>
                    ),
                  )}
                {!adminItems.some((i) => i.title.toLowerCase().includes(search.toLowerCase())) && (
                  <span>No matching screens.</span>
                )}
              </div>
            )}
          </div>
          <div className="topbar-actions">
            <div className="notification-wrap" ref={notifWrapRef}>
              <button
                type="button"
                className="icon-button notification-button"
                aria-label="View notifications"
                aria-expanded={notifications}
                aria-haspopup="true"
                onClick={() => {
                  setNotifications((v) => !v);
                  setProfile(false);
                }}
              >
                <Bell size={19} />
                {unreadCount > 0 && <i />}
              </button>
              {notifications && (
                <div className="topbar-popover" style={{ minWidth: "280px" }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <strong>Notifications ({unreadCount})</strong>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        className="text-link"
                        style={{ fontSize: "11px" }}
                        onClick={async () => {
                          const res = await markNotificationReadFn({ data: { all: true } });
                          setNotifItems(res.items);
                          setUnreadCount(res.unreadCount);
                        }}
                      >
                        Mark all read
                      </button>
                    )}
                  </div>
                  {notifItems.length === 0 ? (
                    <p>No notifications yet.</p>
                  ) : (
                    <div
                      style={{ display: "grid", gap: "6px", maxHeight: "240px", overflowY: "auto" }}
                    >
                      {notifItems.slice(0, 6).map((n) => (
                        <div
                          key={n.id}
                          style={{
                            padding: "6px 8px",
                            borderRadius: "6px",
                            background: n.readAt ? "transparent" : "var(--background)",
                            border: "1px solid var(--border)",
                            fontSize: "11px",
                          }}
                        >
                          <strong>{n.title}</strong>
                          <p style={{ margin: "2px 0", fontSize: "10px" }}>{n.message}</p>
                          {!n.readAt && (
                            <button
                              type="button"
                              className="text-link"
                              style={{ fontSize: "10px" }}
                              onClick={async () => {
                                const res = await markNotificationReadFn({ data: { id: n.id } });
                                setNotifItems(res.items);
                                setUnreadCount(res.unreadCount);
                              }}
                            >
                              Mark read
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                  <Link
                    to="/admin/$section"
                    params={{ section: "leads" }}
                    onClick={() => setNotifications(false)}
                    className="text-link"
                  >
                    View Leads <ArrowUpRight size={13} />
                  </Link>
                </div>
              )}
            </div>
            <div className="profile-wrap" ref={profileWrapRef}>
              <button
                type="button"
                className="admin-profile"
                onClick={() => {
                  setProfile((v) => !v);
                  setNotifications(false);
                }}
                aria-label="Admin account menu"
                aria-expanded={profile}
                aria-haspopup="true"
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: "32px",
                    height: "32px",
                    borderRadius: "50%",
                    display: "grid",
                    placeItems: "center",
                    fontSize: "12px",
                    fontWeight: 700,
                    background: "var(--primary)",
                    color: "var(--primary-foreground)",
                  }}
                >
                  {(adminEmail ?? "AD").slice(0, 2).toUpperCase()}
                </span>
                <span>
                  <strong>Admin</strong>
                  <small>Unity Database Group</small>
                </span>
                <ChevronDown size={13} />
              </button>
              {profile && (
                <div className="topbar-popover">
                  <strong>{adminRole ?? "Administrator"}</strong>
                  <span>{adminEmail ?? ""}</span>
                  <button
                    onClick={() => {
                      void logout();
                      setProfile(false);
                    }}
                  >
                    <LogOut size={15} />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <div className="admin-content">
          <Outlet />
        </div>
        <footer className="admin-footer">
          <span>Unity CMS · Enterprise</span>
          <span>PostgreSQL · Signed server session</span>
        </footer>
      </div>
    </div>
  );
}
function GlobeIcon() {
  return <ArrowUpRight size={17} />;
}
