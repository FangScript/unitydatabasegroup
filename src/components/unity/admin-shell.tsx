import { Link, Outlet, useRouterState, useHydrated } from "@tanstack/react-router";
import {
  ArrowUpRight,
  Award,
  BarChart3,
  Bell,
  Bot,
  BriefcaseBusiness,
  Building2,
  CalendarCheck,
  CalendarDays,
  CalendarOff,
  CheckSquare,
  ChevronDown,
  Clock,
  ContactRound,
  CreditCard,
  Database,
  Files,
  FileSignature,
  FileText,
  Flag,
  FolderKanban,
  GraduationCap,
  Handshake,
  Images,
  Kanban,
  LayoutDashboard,
  LifeBuoy,
  LineChart,
  ListTodo,
  LogOut,
  Mail,
  MessageSquareQuote,
  PackageCheck,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  Search,
  Settings2,
  Shield,
  ShieldCheck,
  Sparkles,
  UserPlus,
  UsersRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useDemo } from "./demo-context";
import { Logo } from "./shared";
import { listNotificationsFn, markNotificationReadFn } from "@/lib/cms";
import { hasPermission, type Permission } from "@/lib/rbac";

export const adminItems = [
  { section: "dashboard", title: "Dashboard", Icon: LayoutDashboard },
  { section: "pages", title: "Pages", Icon: Files },
  { section: "services", title: "Services", Icon: Database },
  { section: "testimonials", title: "Testimonials", Icon: MessageSquareQuote },
  { section: "partners", title: "Tech Stack & Partners", Icon: Handshake },
  { section: "case-studies", title: "Case Studies", Icon: BriefcaseBusiness },
  { section: "blog-posts", title: "Blog Posts", Icon: FileText },
  { section: "careers", title: "Careers", Icon: BriefcaseBusiness },
  { section: "recruitment", title: "Recruitment", Icon: UserPlus },
  { section: "people", title: "Personnel", Icon: UsersRound },
  { section: "trainings", title: "Training", Icon: GraduationCap },
  { section: "certificates", title: "Certificates", Icon: Award },
  { section: "media", title: "Media Library", Icon: Images },
  { section: "knowledge", title: "Chatbot Knowledge", Icon: Bot },
  { section: "email", title: "Business Email", Icon: Mail },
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

type NavLinkTarget =
  | { kind: "static"; to: "/admin"; exact?: boolean }
  | { kind: "static"; to: "/admin/my-tasks" }
  | { kind: "static"; to: "/admin/calendar" }
  | { kind: "static"; to: "/admin/contracts" }
  | { kind: "static"; to: "/admin/support" }
  | { kind: "static"; to: "/admin/portal" }
  | { kind: "static"; to: "/admin/email" }
  | { kind: "static"; to: "/admin/services" }
  | { kind: "static"; to: "/admin/bi" }
  | {
      kind: "section";
      section: string;
      tab?: "inbox" | "pipeline" | "clients" | "proposals" | "pages" | "navigation" | "footer";
    }
  | {
      kind: "projects";
      tab: "projects" | "kanban" | "tasks" | "milestones" | "time" | "deliverables";
    }
  | {
      kind: "finance";
      tab: "invoices" | "payments" | "expenses" | "reports";
    }
  | {
      kind: "hr";
      tab: "employees" | "attendance" | "leave";
    }
  | {
      kind: "chatbot";
      tab: "knowledge";
    };

type EnterpriseNavItem = {
  id: string;
  title: string;
  Icon: LucideIcon;
  target: NavLinkTarget;
  /** Empty array means visible to any authenticated admin; non-empty requires ANY listed permission. */
  anyPermissions: Permission[];
  keywords?: string;
};

type EnterpriseNavEntry =
  | { kind: "item"; item: EnterpriseNavItem }
  | { kind: "group"; id: string; label: string; items: EnterpriseNavItem[] };

const ENTERPRISE_NAV: EnterpriseNavEntry[] = [
  {
    kind: "item",
    item: {
      id: "dashboard",
      title: "Dashboard",
      Icon: LayoutDashboard,
      target: { kind: "static", to: "/admin", exact: true },
      anyPermissions: [],
      keywords: "overview home kpi analytics",
    },
  },
  {
    kind: "item",
    item: {
      id: "my-tasks",
      title: "My Tasks",
      Icon: CheckSquare,
      target: { kind: "static", to: "/admin/my-tasks" },
      anyPermissions: [],
      keywords: "todo queue action items crm tasks project tasks",
    },
  },
  {
    kind: "item",
    item: {
      id: "calendar",
      title: "Calendar",
      Icon: CalendarDays,
      target: { kind: "static", to: "/admin/calendar" },
      anyPermissions: [],
      keywords: "schedule dates milestones deadlines leave due",
    },
  },
  {
    kind: "group",
    id: "sales-crm",
    label: "Sales & CRM",
    items: [
      {
        id: "crm-leads",
        title: "Leads",
        Icon: ContactRound,
        target: { kind: "section", section: "leads", tab: "inbox" },
        anyPermissions: ["leads:read"],
        keywords: "inquiries inbox crm leads",
      },
      {
        id: "crm-opportunities",
        title: "Opportunities",
        Icon: Kanban,
        target: { kind: "section", section: "leads", tab: "pipeline" },
        anyPermissions: ["leads:read"],
        keywords: "pipeline deals stage crm",
      },
      {
        id: "crm-clients",
        title: "Clients",
        Icon: Building2,
        target: { kind: "section", section: "leads", tab: "clients" },
        anyPermissions: ["leads:read"],
        keywords: "accounts organizations customers",
      },
      {
        id: "crm-proposals",
        title: "Proposals",
        Icon: FileText,
        target: { kind: "section", section: "leads", tab: "proposals" },
        anyPermissions: ["proposals:read"],
        keywords: "quotes commercial proposals",
      },
      {
        id: "crm-contracts",
        title: "Contracts",
        Icon: FileSignature,
        target: { kind: "static", to: "/admin/contracts" },
        anyPermissions: ["contracts:read"],
        keywords: "agreements signatures legal",
      },
    ],
  },
  {
    kind: "group",
    id: "project-management",
    label: "Project Management",
    items: [
      {
        id: "pm-projects",
        title: "Projects",
        Icon: FolderKanban,
        target: { kind: "projects", tab: "projects" },
        anyPermissions: ["projects:read"],
        keywords: "engagements delivery portfolio",
      },
      {
        id: "pm-kanban",
        title: "Kanban Board",
        Icon: Kanban,
        target: { kind: "projects", tab: "kanban" },
        anyPermissions: ["projects:read"],
        keywords: "board columns task status",
      },
      {
        id: "pm-tasks",
        title: "Tasks",
        Icon: ListTodo,
        target: { kind: "projects", tab: "tasks" },
        anyPermissions: ["projects:read"],
        keywords: "project tasks backlog",
      },
      {
        id: "pm-milestones",
        title: "Milestones",
        Icon: Flag,
        target: { kind: "projects", tab: "milestones" },
        anyPermissions: ["projects:read"],
        keywords: "phases targets dates",
      },
      {
        id: "pm-time",
        title: "Time Tracking",
        Icon: Clock,
        target: { kind: "projects", tab: "time" },
        anyPermissions: ["projects:read"],
        keywords: "timesheets hours billable",
      },
      {
        id: "pm-deliverables",
        title: "Deliverables",
        Icon: PackageCheck,
        target: { kind: "projects", tab: "deliverables" },
        anyPermissions: ["projects:read"],
        keywords: "client visible handoff",
      },
    ],
  },
  {
    kind: "group",
    id: "finance",
    label: "Finance",
    items: [
      {
        id: "fin-invoices",
        title: "Invoices",
        Icon: Receipt,
        target: { kind: "finance", tab: "invoices" },
        anyPermissions: ["finance:read"],
        keywords: "billing receivables",
      },
      {
        id: "fin-payments",
        title: "Payments",
        Icon: CreditCard,
        target: { kind: "finance", tab: "payments" },
        anyPermissions: ["finance:read"],
        keywords: "collections receipts",
      },
      {
        id: "fin-expenses",
        title: "Expenses",
        Icon: Wallet,
        target: { kind: "finance", tab: "expenses" },
        anyPermissions: ["finance:read"],
        keywords: "costs spend approvals",
      },
      {
        id: "fin-reports",
        title: "Reports",
        Icon: BarChart3,
        target: { kind: "finance", tab: "reports" },
        anyPermissions: ["finance:read"],
        keywords: "financial statements revenue summary",
      },
    ],
  },
  {
    kind: "group",
    id: "human-resources",
    label: "Human Resources",
    items: [
      {
        id: "hr-employees",
        title: "Employees",
        Icon: UsersRound,
        target: { kind: "hr", tab: "employees" },
        anyPermissions: ["hr:read"],
        keywords: "staff directory personnel documents",
      },
      {
        id: "hr-recruitment",
        title: "Recruitment",
        Icon: UserPlus,
        target: { kind: "section", section: "recruitment" },
        anyPermissions: ["recruitment:manage"],
        keywords: "hiring candidates applications",
      },
      {
        id: "hr-attendance",
        title: "Attendance",
        Icon: CalendarCheck,
        target: { kind: "hr", tab: "attendance" },
        anyPermissions: ["hr:read"],
        keywords: "check-in work hours",
      },
      {
        id: "hr-leave",
        title: "Leave Management",
        Icon: CalendarOff,
        target: { kind: "hr", tab: "leave" },
        anyPermissions: ["hr:read"],
        keywords: "pto time off vacation",
      },
    ],
  },
  {
    kind: "item",
    item: {
      id: "support",
      title: "Customer Support",
      Icon: LifeBuoy,
      target: { kind: "static", to: "/admin/support" },
      anyPermissions: ["support:read"],
      keywords: "tickets helpdesk sla",
    },
  },
  {
    kind: "item",
    item: {
      id: "portal",
      title: "Client Portal",
      Icon: Shield,
      target: { kind: "static", to: "/admin/portal" },
      anyPermissions: ["users:read"],
      keywords: "external client users memberships access",
    },
  },
  {
    kind: "item",
    item: {
      id: "email",
      title: "Business Email",
      Icon: Mail,
      target: { kind: "static", to: "/admin/email" },
      anyPermissions: ["email:read"],
      keywords: "inbox messages mailbox",
    },
  },
  {
    kind: "group",
    id: "website-cms",
    label: "Website & CMS",
    items: [
      {
        id: "cms-pages",
        title: "Pages",
        Icon: Files,
        target: { kind: "section", section: "pages" },
        anyPermissions: ["cms:read"],
        keywords: "builder navigation footer homepage",
      },
      {
        id: "cms-services",
        title: "Services",
        Icon: Database,
        target: { kind: "static", to: "/admin/services" },
        anyPermissions: ["cms:read"],
        keywords: "divisions catalog offerings",
      },
      {
        id: "cms-media",
        title: "Media Library",
        Icon: Images,
        target: { kind: "section", section: "media" },
        anyPermissions: ["cms:read"],
        keywords: "assets images uploads",
      },
      {
        id: "cms-testimonials",
        title: "Testimonials",
        Icon: MessageSquareQuote,
        target: { kind: "section", section: "testimonials" },
        anyPermissions: ["cms:read"],
        keywords: "reviews quotes",
      },
      {
        id: "cms-partners",
        title: "Tech Stack & Partners",
        Icon: Handshake,
        target: { kind: "section", section: "partners" },
        anyPermissions: ["cms:read"],
        keywords: "integrations platforms",
      },
      {
        id: "cms-case-studies",
        title: "Case Studies",
        Icon: BriefcaseBusiness,
        target: { kind: "section", section: "case-studies" },
        anyPermissions: ["cms:read"],
        keywords: "solutions portfolio",
      },
      {
        id: "cms-blog-posts",
        title: "Blog Posts",
        Icon: FileText,
        target: { kind: "section", section: "blog-posts" },
        anyPermissions: ["cms:read"],
        keywords: "insights articles",
      },
      {
        id: "cms-careers",
        title: "Careers",
        Icon: BriefcaseBusiness,
        target: { kind: "section", section: "careers" },
        anyPermissions: ["cms:read", "recruitment:manage"],
        keywords: "jobs openings",
      },
      {
        id: "cms-trainings",
        title: "Training",
        Icon: GraduationCap,
        target: { kind: "section", section: "trainings" },
        anyPermissions: ["cms:read"],
        keywords: "courses academy",
      },
      {
        id: "cms-certificates",
        title: "Certificates",
        Icon: Award,
        target: { kind: "section", section: "certificates" },
        anyPermissions: ["cms:read"],
        keywords: "credentials verification",
      },
    ],
  },
  {
    kind: "group",
    id: "ai-automation",
    label: "AI & Automation",
    items: [
      {
        id: "ai-rag-studio",
        title: "RAG AI Studio",
        Icon: Sparkles,
        target: { kind: "chatbot", tab: "knowledge" },
        anyPermissions: ["rag:manage", "cms:read"],
        keywords: "chatbot playground conversations sources",
      },
      {
        id: "ai-knowledge",
        title: "Chatbot Knowledge",
        Icon: Bot,
        target: { kind: "section", section: "knowledge" },
        anyPermissions: ["rag:manage", "cms:read"],
        keywords: "faq knowledge base",
      },
    ],
  },
  {
    kind: "item",
    item: {
      id: "bi",
      title: "Business Intelligence",
      Icon: LineChart,
      target: { kind: "static", to: "/admin/bi" },
      anyPermissions: ["leads:read", "projects:read", "finance:read", "support:read", "hr:read"],
      keywords: "analytics executive bi metrics kpis",
    },
  },
  {
    kind: "group",
    id: "system-settings",
    label: "System Settings",
    items: [
      {
        id: "sys-settings",
        title: "Settings",
        Icon: Settings2,
        target: { kind: "section", section: "settings" },
        anyPermissions: ["settings:write"],
        keywords: "configuration site seo redirects",
      },
      {
        id: "sys-users",
        title: "Users & Roles",
        Icon: UsersRound,
        target: { kind: "section", section: "users" },
        anyPermissions: ["users:read"],
        keywords: "admins rbac permissions",
      },
      {
        id: "sys-audit",
        title: "Audit Logs",
        Icon: ShieldCheck,
        target: { kind: "section", section: "audit" },
        anyPermissions: ["audit:read"],
        keywords: "security activity trail",
      },
    ],
  },
];

function isItemPermitted(role: string | null | undefined, item: EnterpriseNavItem): boolean {
  if (item.anyPermissions.length === 0) return true;
  if (!role) return true;
  return item.anyPermissions.some((perm) => hasPermission(role, perm));
}

function isNavItemActive(
  id: string,
  pathname: string,
  search: Record<string, unknown> | undefined,
): boolean {
  const cleanPath = pathname !== "/" && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  const tab = typeof search?.["tab"] === "string" ? search["tab"] : undefined;

  switch (id) {
    case "dashboard":
      return cleanPath === "/admin";
    case "my-tasks":
      return cleanPath === "/admin/my-tasks";
    case "calendar":
      return cleanPath === "/admin/calendar";
    case "crm-opportunities":
      return cleanPath === "/admin/leads" && (tab === "pipeline" || tab === "opportunities");
    case "crm-clients":
      return cleanPath === "/admin/leads" && tab === "clients";
    case "crm-proposals":
      return cleanPath === "/admin/leads" && tab === "proposals";
    case "crm-leads":
      return (
        cleanPath === "/admin/leads" &&
        tab !== "pipeline" &&
        tab !== "opportunities" &&
        tab !== "clients" &&
        tab !== "proposals"
      );
    case "crm-contracts":
      return cleanPath === "/admin/contracts";
    case "pm-kanban":
      return cleanPath === "/admin/projects" && tab === "kanban";
    case "pm-tasks":
      return cleanPath === "/admin/projects" && tab === "tasks";
    case "pm-milestones":
      return cleanPath === "/admin/projects" && tab === "milestones";
    case "pm-time":
      return cleanPath === "/admin/projects" && tab === "time";
    case "pm-deliverables":
      return cleanPath === "/admin/projects" && tab === "deliverables";
    case "pm-projects":
      return cleanPath === "/admin/projects" && (!tab || tab === "projects");
    case "fin-payments":
      return cleanPath === "/admin/finance" && tab === "payments";
    case "fin-expenses":
      return cleanPath === "/admin/finance" && tab === "expenses";
    case "fin-reports":
      return cleanPath === "/admin/finance" && tab === "reports";
    case "fin-invoices":
      return cleanPath === "/admin/finance" && (!tab || tab === "invoices");
    case "hr-employees":
      return (
        (cleanPath === "/admin/hr" && (!tab || tab === "employees")) ||
        cleanPath === "/admin/people"
      );
    case "hr-recruitment":
      return cleanPath === "/admin/recruitment" || cleanPath === "/admin/applications";
    case "hr-attendance":
      return cleanPath === "/admin/hr" && tab === "attendance";
    case "hr-leave":
      return cleanPath === "/admin/hr" && tab === "leave";
    case "support":
      return cleanPath === "/admin/support";
    case "portal":
      return cleanPath === "/admin/portal";
    case "email":
      return cleanPath === "/admin/email";
    case "cms-pages":
      return (
        cleanPath === "/admin/pages" ||
        cleanPath.startsWith("/admin/pages/") ||
        cleanPath.startsWith("/admin/website")
      );
    case "cms-services":
      return cleanPath === "/admin/services";
    case "cms-media":
      return cleanPath === "/admin/media";
    case "cms-testimonials":
      return cleanPath === "/admin/testimonials";
    case "cms-partners":
      return cleanPath === "/admin/partners";
    case "cms-case-studies":
      return cleanPath === "/admin/case-studies";
    case "cms-blog-posts":
      return cleanPath === "/admin/blog-posts";
    case "cms-careers":
      return cleanPath === "/admin/careers";
    case "cms-trainings":
      return cleanPath === "/admin/trainings";
    case "cms-certificates":
      return cleanPath === "/admin/certificates";
    case "ai-rag-studio":
      return cleanPath === "/admin/chatbot" || cleanPath.startsWith("/admin/chatbot/");
    case "ai-knowledge":
      return cleanPath === "/admin/knowledge";
    case "bi":
      return cleanPath === "/admin/bi";
    case "sys-settings":
      return cleanPath === "/admin/settings";
    case "sys-users":
      return cleanPath === "/admin/users";
    case "sys-audit":
      return cleanPath === "/admin/audit";
    default:
      return false;
  }
}

function NavLinkItem({
  item,
  active,
  onSelect,
  labelOverride,
}: {
  item: EnterpriseNavItem;
  active: boolean;
  onSelect: () => void;
  labelOverride?: string;
}) {
  const className = active ? "selected" : "";
  const ariaCurrent = active ? ("page" as const) : undefined;
  const label = labelOverride ?? item.title;
  const content = labelOverride ? (
    label
  ) : (
    <>
      <item.Icon size={17} />
      <span>{label}</span>
    </>
  );

  switch (item.target.kind) {
    case "static":
      return (
        <Link
          to={item.target.to}
          {...(item.target.to === "/admin" ? { activeOptions: { exact: true } } : {})}
          className={className}
          aria-current={ariaCurrent}
          onClick={onSelect}
          title={item.title}
        >
          {content}
        </Link>
      );
    case "section":
      return (
        <Link
          to="/admin/$section"
          params={{ section: item.target.section }}
          {...(item.target.tab ? { search: { tab: item.target.tab } } : {})}
          className={className}
          aria-current={ariaCurrent}
          onClick={onSelect}
          title={item.title}
        >
          {content}
        </Link>
      );
    case "projects":
      return (
        <Link
          to="/admin/projects"
          search={{ tab: item.target.tab }}
          className={className}
          aria-current={ariaCurrent}
          onClick={onSelect}
          title={item.title}
        >
          {content}
        </Link>
      );
    case "finance":
      return (
        <Link
          to="/admin/finance"
          search={{ tab: item.target.tab }}
          className={className}
          aria-current={ariaCurrent}
          onClick={onSelect}
          title={item.title}
        >
          {content}
        </Link>
      );
    case "hr":
      return (
        <Link
          to="/admin/hr"
          search={{ tab: item.target.tab }}
          className={className}
          aria-current={ariaCurrent}
          onClick={onSelect}
          title={item.title}
        >
          {content}
        </Link>
      );
    case "chatbot":
      return (
        <Link
          to="/admin/chatbot/$tab"
          params={{ tab: item.target.tab }}
          className={className}
          aria-current={ariaCurrent}
          onClick={onSelect}
          title={item.title}
        >
          {content}
        </Link>
      );
  }
}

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

  const routerLocation = useRouterState({
    select: (s) => ({
      pathname: s.location.pathname,
      search: (s.location.search ?? {}) as Record<string, unknown>,
    }),
  });
  const hydrated = useHydrated();

  const visibleNavEntries = useMemo(() => {
    const entries: EnterpriseNavEntry[] = [];
    for (const entry of ENTERPRISE_NAV) {
      if (entry.kind === "item") {
        if (isItemPermitted(adminRole, entry.item)) {
          entries.push(entry);
        }
      } else {
        const permittedItems = entry.items.filter((item) => isItemPermitted(adminRole, item));
        if (permittedItems.length > 0) {
          entries.push({ ...entry, items: permittedItems });
        }
      }
    }
    return entries;
  }, [adminRole]);

  const searchableItems = useMemo(() => {
    const list: Array<{ item: EnterpriseNavItem; groupLabel?: string }> = [];
    for (const entry of visibleNavEntries) {
      if (entry.kind === "item") {
        list.push({ item: entry.item });
      } else {
        for (const item of entry.items) {
          list.push({ item, groupLabel: entry.label });
        }
      }
    }
    return list;
  }, [visibleNavEntries]);

  const filteredSearchItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return searchableItems.filter(({ item, groupLabel }) =>
      `${item.title} ${groupLabel ?? ""} ${item.keywords ?? ""}`.toLowerCase().includes(q),
    );
  }, [search, searchableItems]);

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
            <span className="eyebrow">UNITY ENTERPRISE</span>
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
                Server-backed enterprise workspace.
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
          <h2>Welcome to Unity Enterprise</h2>
          <p>Sign in to manage your website content, operations and clients.</p>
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
            Authenticated PostgreSQL session. Bootstrap your administrator account on the server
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
        <Link to="/admin" className="admin-logo" aria-label="Unity Enterprise home">
          <Logo small />
        </Link>
        <span className="sidebar-label">UNITY ENTERPRISE</span>
        <nav aria-label="Admin navigation">
          {visibleNavEntries.map((entry) => {
            if (entry.kind === "item") {
              const active = isNavItemActive(
                entry.item.id,
                routerLocation.pathname,
                routerLocation.search,
              );
              return (
                <NavLinkItem
                  key={entry.item.id}
                  item={entry.item}
                  active={active}
                  onSelect={() => setMobile(false)}
                />
              );
            }
            const isClosed = Boolean(closedGroups[entry.id]);
            return (
              <div key={entry.id} className="admin-nav-group">
                <button
                  type="button"
                  className="admin-nav-group-toggle"
                  onClick={() => toggleGroup(entry.id)}
                  aria-expanded={!isClosed}
                >
                  <span>{entry.label}</span>
                  <ChevronDown
                    size={13}
                    style={{
                      transform: isClosed ? "rotate(-90deg)" : "rotate(0deg)",
                      transition: "transform 0.16s ease",
                    }}
                  />
                </button>
                {!isClosed &&
                  entry.items.map((item) => {
                    const active = isNavItemActive(
                      item.id,
                      routerLocation.pathname,
                      routerLocation.search,
                    );
                    return (
                      <NavLinkItem
                        key={item.id}
                        item={item}
                        active={active}
                        onSelect={() => setMobile(false)}
                      />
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
              <strong>Unity Enterprise</strong>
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
                {filteredSearchItems.map(({ item, groupLabel }) => (
                  <NavLinkItem
                    key={item.id}
                    item={item}
                    active={isNavItemActive(
                      item.id,
                      routerLocation.pathname,
                      routerLocation.search,
                    )}
                    onSelect={() => {
                      setSearch("");
                      setMobile(false);
                    }}
                    labelOverride={groupLabel ? `${groupLabel} · ${item.title}` : item.title}
                  />
                ))}
                {filteredSearchItems.length === 0 && <span>No matching screens.</span>}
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
                    search={{ tab: "inbox" }}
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
          <span>Unity Enterprise</span>
          <span>PostgreSQL · Signed server session</span>
        </footer>
      </div>
    </div>
  );
}

function GlobeIcon() {
  return <ArrowUpRight size={17} />;
}
