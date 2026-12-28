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
    dailySeries?: { label: string; views: number; leads: number }[];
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

  const periodLabel = period === "1" ? "Today" : `Last ${period} days`;

  const stats = [
    {
      title: "Total Leads",
      value: totalLeads.toLocaleString(),
      growth: "Current total · PostgreSQL",
      Icon: ContactRound,
    },
    {
      title: "Page Views",
      value: pageViews.toLocaleString(),
      growth: periodLabel,
      Icon: Eye,
    },
    {
      title: "Published Pages",
      value: publishedPages,
      growth: "Current inventory",
      Icon: Files,
    },
    {
      title: "Active Services",
      value: activeServices,
      growth: "Current inventory",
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
            <option value="1">Today</option>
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
          <PerformanceChart periodLabel={periodLabel} dailySeries={metrics?.dailySeries ?? []} />
          <div className="chart-bottom">
            <span>
              <TrendingUp size={13} />
              Verified totals for {periodLabel.toLowerCase()}
            </span>
            <small>Live PostgreSQL metrics</small>
          </div>
        </article>
        <article className="dashboard-panel sources-panel">
          <div className="panel-title">
            <div>
              <h2>Lead Sources</h2>
              <p>Calculated from actual lead records.</p>
            </div>
          </div>
          <div className="sources-chart">
            <div
              className="donut-chart"
              role="img"
              aria-label={
                metrics && metrics.leadSources.length > 0
                  ? `Lead sources: ${metrics.leadSources.map((s) => `${s.label} ${s.pct}%`).join(", ")}`
                  : `Total leads: ${totalLeads}`
              }
            >
              <div>
                <strong>{totalLeads}</strong>
                <span>Total Leads</span>
              </div>
            </div>
            <div className="sources-legend">
              {metrics && metrics.leadSources.length > 0 ? (
                metrics.leadSources.map((s, idx) => (
                  <div key={s.label}>
                    <i className={`source-${(idx % 4) + 1}`} />
                    <span>{s.label}</span>
                    <strong>{s.pct}%</strong>
                  </div>
                ))
              ) : (
                <p style={{ margin: 0, fontSize: "0.84rem", color: "#6b5b7d" }}>
                  No lead source data recorded yet.
                </p>
              )}
            </div>
          </div>
          <div className="sources-insight">
            <span className="source-1" />
            <p>
              {metrics && metrics.leadSources.length > 0
                ? `${metrics.leadSources[0]!.label} is your strongest lead channel (${metrics.leadSources[0]!.pct}%).`
                : "Lead channel insights appear as inquiries arrive."}
            </p>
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
                {[...collections.leads]
                  .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
                  .slice(0, 4)
                  .map((lead) => (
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
        All KPI totals, lead source shares, and chart bars reflect live PostgreSQL records — no
        simulated traffic curves are displayed.
      </p>
    </>
  );
}
function PerformanceChart({
  periodLabel,
  dailySeries,
}: {
  periodLabel: string;
  dailySeries: { label: string; views: number; leads: number }[];
}) {
  const maxViews = Math.max(1, ...dailySeries.map((d) => d.views));
  const maxLeads = Math.max(1, ...dailySeries.map((d) => d.leads));
  const hasData = dailySeries.some((d) => d.views > 0 || d.leads > 0);

  if (dailySeries.length === 0 || !hasData) {
    return (
      <div className="admin-ui-empty">
        <strong>No traffic recorded for {periodLabel.toLowerCase()}</strong>
        <p style={{ margin: 0, fontSize: "0.84rem" }}>
          Real PostgreSQL time-series bars appear here as public page views and leads arrive.
        </p>
      </div>
    );
  }

  return (
    <div
      className="performance-chart"
      role="img"
      aria-label={`PostgreSQL activity for ${periodLabel}: ${dailySeries.map((d) => `${d.label} ${d.views} views ${d.leads} leads`).join(", ")}`}
      style={{ display: "grid", gap: "0.85rem", padding: "0.75rem 0.25rem" }}
    >
      <div
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${dailySeries.length}, minmax(0, 1fr))`,
          gap: "0.6rem",
          alignItems: "end",
          height: "155px",
          borderBottom: "1px solid var(--admin-border)",
          paddingBottom: "0.5rem",
        }}
      >
        {dailySeries.map((bucket) => {
          const viewH = Math.max(
            bucket.views > 0 ? 6 : 0,
            Math.round((bucket.views / maxViews) * 125),
          );
          const leadH = Math.max(
            bucket.leads > 0 ? 6 : 0,
            Math.round((bucket.leads / maxLeads) * 125),
          );
          return (
            <div
              key={bucket.label}
              title={`${bucket.label}: ${bucket.views} views, ${bucket.leads} leads`}
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "0.35rem",
                height: "100%",
                justifyContent: "flex-end",
              }}
            >
              <div style={{ display: "flex", alignItems: "flex-end", gap: "4px", height: "130px" }}>
                <div
                  style={{
                    width: "14px",
                    height: `${viewH}px`,
                    borderRadius: "4px 4px 0 0",
                    background: "#6d28d9",
                  }}
                />
                <div
                  style={{
                    width: "14px",
                    height: `${leadH}px`,
                    borderRadius: "4px 4px 0 0",
                    background: "#c4b5fd",
                  }}
                />
              </div>
              <span style={{ fontSize: "0.7rem", color: "#6b5b7d", whiteSpace: "nowrap" }}>
                {bucket.label}
              </span>
            </div>
          );
        })}
      </div>
      <p style={{ margin: 0, fontSize: "0.74rem", color: "#6b5b7d" }}>
        Time-series buckets aggregated directly from PostgreSQL timestamps ({periodLabel}).
      </p>
    </div>
  );
}
