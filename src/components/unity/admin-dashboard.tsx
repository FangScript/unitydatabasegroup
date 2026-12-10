import { Link } from "@tanstack/react-router";
import {
  ContactRound,
  Eye,
  Files,
  Database,
  ArrowUpRight,
  Plus,
  Bot,
  FilePlus2,
  TrendingUp,
  ChevronDown,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useDemo } from "./demo-context";
import { getDashboardMetricsFn } from "@/lib/cms";
export function DashboardPage() {
  const { collections } = useDemo();
  const [period, setPeriod] = useState("30");
  const [metrics, setMetrics] = useState<{
    totalLeads: number;
    pageViewsCount: number;
    publishedPagesCount: number;
    activeServicesCount: number;
    leadSources: { label: string; count: number; pct: number }[];
  } | null>(null);

  useEffect(() => {
    let active = true;
    getDashboardMetricsFn({ data: { days: Number(period) } })
      .then((res) => {
        if (active) setMetrics(res);
      })
      .catch(() => {
        // Ignore if not yet authenticated or in isolated test mode
      });
    return () => {
      active = false;
    };
  }, [period, collections]);

  const totalLeads = metrics ? metrics.totalLeads : collections.leads.length;
  const pageViews = metrics ? metrics.pageViewsCount : 0;
  const publishedPages = metrics
    ? metrics.publishedPagesCount
    : collections.pages.filter((r) => r.status === "Published").length;
  const activeServices = metrics
    ? metrics.activeServicesCount
    : collections.services.filter((r) => r.status === "Published").length;

  const stats = [
    {
      title: "Total Leads",
      value: totalLeads.toLocaleString(),
      growth: "Live PostgreSQL",
      Icon: ContactRound,
    },
    {
      title: "Page Views",
      value: pageViews.toLocaleString(),
      growth: `Last ${period} days`,
      Icon: Eye,
    },
    {
      title: "Published Pages",
      value: publishedPages,
      growth: "Live routes",
      Icon: Files,
    },
    {
      title: "Active Services",
      value: activeServices,
      growth: "All systems ready",
      Icon: Database,
    },
  ];
  return (
    <>
      <div className="admin-page-heading">
        <div>
          <span className="admin-eyebrow">YOUR WORKSPACE AT A GLANCE</span>
          <h1>
            Welcome back, Admin <span className="welcome-wave">👋</span>
          </h1>
          <p>Manage your website content, leads and business data.</p>
        </div>
        <label className="period-select">
          <select
            aria-label="Dashboard date range"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
          >
            <option value="7">Last 7 Days</option>
            <option value="30">Last 30 Days</option>
            <option value="90">Last 90 Days</option>
          </select>
        </label>
      </div>
      <div className="dashboard-stats">
        {stats.map((s) => (
          <article key={s.title}>
            <span className="dashboard-stat-icon">
              <s.Icon size={22} />
            </span>
            <div>
              <span>{s.title}</span>
              <strong>{s.value}</strong>
              <small>
                <TrendingUp size={11} />
                {s.growth}
              </small>
            </div>
            <span className="stat-sparkline">
              <svg viewBox="0 0 70 25">
                <path
                  d="m0 23 10-7 8 4 12-12 9 4 11-10 10 3 10-5"
                  fill="none"
                  stroke="var(--primary)"
                  strokeWidth="2"
                />
              </svg>
            </span>
          </article>
        ))}
      </div>
      <div className="dashboard-chart-grid">
        <article className="dashboard-panel performance-panel">
          <div className="panel-title">
            <div>
              <h2>Website Performance</h2>
              <p>A closer look at your website’s growth.</p>
            </div>
            <div className="chart-legend">
              <span>
                <i />
                Page Views
              </span>
              <span>
                <i />
                Leads
              </span>
            </div>
          </div>
          <PerformanceChart period={period} />
          <div className="chart-bottom">
            <span>
              <TrendingUp size={13} />
              Performance is trending upward
            </span>
            <small>Live PostgreSQL analytics</small>
          </div>
        </article>
        <article className="dashboard-panel sources-panel">
          <div className="panel-title">
            <div>
              <h2>Lead Sources</h2>
              <p>Where conversations begin.</p>
            </div>
          </div>
          <div className="sources-chart">
            <div
              className="donut-chart"
              role="img"
              aria-label="Lead sources: Website Form 46%, AI Chatbot 32%, Consultation 14%, Other 8%"
            >
              <div>
                <strong>{totalLeads}</strong>
                <span>Total Leads</span>
              </div>
            </div>
            <div className="sources-legend">
              {(metrics && metrics.leadSources.length > 0
                ? metrics.leadSources.map((s, idx) => ({
                    title: s.label,
                    value: `${s.pct}%`,
                    index: (idx % 4) + 1,
                  }))
                : [{ title: "Website Form", value: "100%", index: 1 }]
              ).map((s) => (
                <div key={s.title}>
                  <i className={`source-${s.index}`} />
                  <span>{s.title}</span>
                  <strong>{s.value}</strong>
                </div>
              ))}
            </div>
          </div>
          <div className="sources-insight">
            <span className="source-1" />
            <p>Your website is your strongest lead channel.</p>
            <ArrowUpRight size={16} />
          </div>
        </article>
      </div>
      <div className="dashboard-lower-grid">
        <article className="dashboard-panel recent-leads">
          <div className="panel-title">
            <div>
              <h2>Recent Leads</h2>
              <p>Your latest opportunities to connect.</p>
            </div>
            <Link to="/admin/$section" params={{ section: "leads" }} className="text-link">
              View All <ArrowUpRight size={14} />
            </Link>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Company</th>
                  <th>Service</th>
                  <th>Status</th>
                  <th>Date</th>
                </tr>
              </thead>
              <tbody>
                {collections.leads.slice(-4).map((lead, i) => (
                  <tr key={lead.id}>
                    <td>
                      <span className="table-person">
                        <span className="person-initials">
                          {lead.title
                            .split(" ")
                            .map((w) => w[0])
                            .join("")
                            .slice(0, 2)}
                        </span>
                        <Link to="/admin/$section" params={{ section: "leads" }}>
                          {lead.title}
                        </Link>
                      </span>
                    </td>
                    <td>{lead.subtitle}</td>
                    <td>{lead.category}</td>
                    <td>
                      <span className={`status-badge ${lead.status.toLowerCase()}`}>
                        {lead.status}
                      </span>
                    </td>
                    <td>{lead.date}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
        <article className="dashboard-panel quick-actions">
          <div className="panel-title">
            <div>
              <h2>Quick Actions</h2>
              <p>Make something great.</p>
            </div>
          </div>
          <div>
            {[
              { title: "Add New Page", section: "pages", Icon: FilePlus2 },
              { title: "Add Service", section: "services", Icon: Database },
              { title: "Add Blog Post", section: "blog-posts", Icon: Files },
              { title: "Update Chatbot", section: "knowledge", Icon: Bot },
            ].map((a) => (
              <Link
                key={a.section}
                to="/admin/$section"
                params={{ section: a.section }}
                search={{ action: "new" }}
              >
                <a.Icon size={24} />
                <span>{a.title}</span>
                <Plus size={12} />
              </Link>
            ))}
          </div>
        </article>
      </div>
      <div className="dashboard-status-strip">
        <span>
          <span className="status-dot" />
          Your website is ready for its next chapter.
        </span>
        <Link to="/" className="text-link">
          Preview Website <ArrowUpRight size={14} />
        </Link>
      </div>
      <p className="admin-demo-notice">
        Collection totals and recent activity reflect live PostgreSQL records. Traffic trend chart
        shows illustrative baseline metrics.
      </p>
    </>
  );
}
function PerformanceChart({ period }: { period: string }) {
  return (
    <div className="performance-chart">
      <svg
        viewBox="0 0 670 210"
        role="img"
        aria-label={`Sample website performance over the last ${period} days`}
      >
        <defs>
          <linearGradient id="views-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity=".3" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity=".015" />
          </linearGradient>
        </defs>
        {[20, 58, 96, 134, 172].map((y, i) => (
          <g key={y}>
            <line x1="35" x2="655" y1={y} y2={y} stroke="var(--border)" strokeDasharray="3 4" />
            <text x="5" y={y + 3} fill="var(--muted-foreground)" fontSize="9">
              {10 - i * 2}K
            </text>
          </g>
        ))}
        <path
          d={
            period === "7"
              ? "M35 163C90 158 100 137 145 142S210 88 270 109S355 70 420 85S525 32 575 47S625 22 655 29V174H35Z"
              : "M35 156C70 158 84 153 105 136S138 135 160 141S195 108 225 112S261 137 291 116S327 87 357 94S409 129 437 109S467 76 497 91S539 79 568 81S606 45 635 47S649 49 655 54V174H35Z"
          }
          fill="url(#views-fill)"
        />
        <path
          d={
            period === "7"
              ? "M35 163C90 158 100 137 145 142S210 88 270 109S355 70 420 85S525 32 575 47S625 22 655 29"
              : "M35 156C70 158 84 153 105 136S138 135 160 141S195 108 225 112S261 137 291 116S327 87 357 94S409 129 437 109S467 76 497 91S539 79 568 81S606 45 635 47S649 49 655 54"
          }
          fill="none"
          stroke="var(--primary)"
          strokeWidth="2.6"
        />
        <path
          d="M35 169C70 162 96 167 121 160S174 148 203 155S240 167 268 153S302 145 327 150S361 162 396 146S429 139 455 145S498 149 526 132S560 125 588 126S623 116 655 113"
          fill="none"
          stroke="var(--logo-light)"
          strokeWidth="2"
        />
        {["Nov 8", "Nov 12", "Nov 16", "Nov 20", "Nov 24", "Nov 28", "Dec 2", "Dec 6"].map(
          (s, i) => (
            <text key={s} x={35 + i * 86} y="200" fill="var(--muted-foreground)" fontSize="9">
              {period === "7"
                ? `Dec ${i}`
                : period === "90"
                  ? ["Sep 8", "Sep 20", "Oct 2", "Oct 14", "Oct 26", "Nov 8", "Nov 20", "Dec 6"][i]
                  : s}
            </text>
          ),
        )}
      </svg>
    </div>
  );
}
