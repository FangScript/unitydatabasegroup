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
} from "lucide-react";
import { useState } from "react";
import { useDemo } from "./demo-context";
import { Logo } from "./shared";
export const adminItems = [
  { section: "dashboard", title: "Dashboard", Icon: LayoutDashboard },
  { section: "pages", title: "Pages", Icon: Files },
  { section: "services", title: "Services", Icon: Database },
  { section: "testimonials", title: "Testimonials", Icon: MessageSquareQuote },
  { section: "partners", title: "Partners", Icon: Handshake },
  { section: "case-studies", title: "Case Studies", Icon: BriefcaseBusiness },
  { section: "blog-posts", title: "Blog Posts", Icon: FileText },
  { section: "media", title: "Media Library", Icon: Images },
  { section: "knowledge", title: "Chatbot Knowledge", Icon: Bot },
  { section: "leads", title: "Leads & Inquiries", Icon: ContactRound },
  { section: "users", title: "Users & Roles", Icon: UsersRound },
  { section: "settings", title: "Settings", Icon: Settings2 },
];
export function AdminShell() {
  const { loggedIn, adminEmail, login, logout } = useDemo();
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [profile, setProfile] = useState(false);
  const [search, setSearch] = useState("");
  const [email, setEmail] = useState("admin@unitydatabasegroup.com");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const hydrated = useHydrated();
  const selected = path.split("/")[2] ?? "dashboard";
  if (!loggedIn)
    return (
      <div className="admin-login">
        <div className="login-brand">
          <Link to="/" aria-label="Return to website">
            <Logo />
          </Link>
          <div>
            <span className="eyebrow">UNITY CMS · PHASE 2</span>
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
            Authenticated CMS session. Configure <code>ADMIN_EMAIL</code> /{" "}
            <code>ADMIN_PASSWORD</code> in your environment (default local password:{" "}
            <code>UnityAdmin2026!</code>).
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
          {adminItems.map((item) =>
            item.section === "dashboard" ? (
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
            ) : (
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
            ),
          )}
        </nav>
        <div className="sidebar-bottom">
          <div>
            <Database size={21} />
            <span>
              <strong>Unity CMS v1.0</strong>
              <small>Enterprise Demo Edition</small>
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
            className="icon-button mobile-sidebar-toggle"
            aria-label="Open sidebar"
            onClick={() => setMobile(!mobile)}
          >
            <PanelLeftOpen size={20} />
          </button>
          <div className="admin-global-search">
            <Search size={15} />
            <input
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
            <div className="notification-wrap">
              <button
                className="icon-button notification-button"
                aria-label="View notifications"
                onClick={() => setNotifications(!notifications)}
              >
                <Bell size={19} />
                <i />
              </button>
              {notifications && (
                <div className="topbar-popover">
                  <strong>Notifications</strong>
                  <p>3 sample inquiries are ready for review.</p>
                  <Link
                    to="/admin/$section"
                    params={{ section: "leads" }}
                    onClick={() => setNotifications(false)}
                    className="text-link"
                  >
                    View Leads <ArrowUpRight size={13} />
                  </Link>
                  <small>Demonstration notifications</small>
                </div>
              )}
            </div>
            <div className="profile-wrap">
              <button
                className="admin-profile"
                onClick={() => setProfile(!profile)}
                aria-label="Admin account menu"
              >
                <img
                  src="https://i.pravatar.cc/64?img=47"
                  alt="Demo admin avatar"
                  width="32"
                  height="32"
                />
                <span>
                  <strong>Admin</strong>
                  <small>Unity Database Group</small>
                </span>
                <ChevronDown size={13} />
              </button>
              {profile && (
                <div className="topbar-popover">
                  <strong>Administrator</strong>
                  <span>{adminEmail ?? "admin@unitydatabasegroup.com"}</span>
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
          <span>Unity CMS · Phase 2</span>
          <span>Signed session · Persistent server store</span>
        </footer>
      </div>
    </div>
  );
}
function GlobeIcon() {
  return <ArrowUpRight size={17} />;
}
