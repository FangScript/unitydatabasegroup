import { Hiring } from "./hiring";
import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Link } from "@tanstack/react-router";
import {
  Plus,
  Search,
  Pencil,
  Eye,
  Trash2,
  X,
  ImagePlus,
  Upload,
  FileText,
  ArrowUpRight,
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered,
  Link2,
  Check,
  Save,
  ShieldCheck,
  Globe2,
  Bot,
  Database,
  Settings2,
  Mail,
  CircleHelp,
  LayoutTemplate,
} from "lucide-react";
import { toast } from "sonner";
import { useDemo, type DemoRecordWithPassword } from "./demo-context";
import {
  type Collection,
  type DemoRecord,
  DEFAULT_CERTIFICATE_TEMPLATE,
  filterRecords,
  isHtmlContent,
  record,
  stripHtml,
} from "@/lib/demo-data";
import {
  addLeadNoteFn,
  clearRevisionsFn,
  deleteRedirectFn,
  deleteRevisionFn,
  exportLeadsCsvFn,
  getChatLogsFn,
  getLeadEventsFn,
  inviteUserFn,
  listAuditLogsFn,
  listPageBlocksFn,
  listRedirectsFn,
  listRevisionsFn,
  savePageBlocksFn,
  saveRedirectFn,
  testRagQueryFn,
} from "@/lib/cms";
import { safeDeleteMediaAssetFn, scanMediaUsageFn } from "@/lib/media-admin";
import { MEDIA_FOLDERS } from "@/lib/media-library";
import { RichTextEditor } from "./rich-text-editor";
import { PageBlockEditor, type PageBlock } from "./page-blocks";
import { ServiceIcon } from "./shared";
import { DemoImage, images } from "./media";
import { adminItems } from "./admin-shell";
import { SOCIAL_ICON_OPTIONS, SocialIcon, inferSocialIcon } from "./social-icons";
import { CertificateCard } from "./certificate-card";
import { GlobalFooterEditor, GlobalNavigationEditor } from "./site-structure-editors";
import { CrmWorkspace } from "./crm-workspace";
import type { AdminSectionTab } from "@/routes/admin.$section";
const singular: Record<Collection, string> = {
  pages: "Page",
  services: "Service",
  testimonials: "Testimonial",
  partners: "Partner",
  "case-studies": "Case Study",
  "blog-posts": "Blog Post",
  careers: "Job Posting",
  applications: "Application",
  trainings: "Training Course",
  certificates: "Certificate",
  media: "Media",
  knowledge: "Knowledge Entry",
  leads: "Inquiry",
  users: "User",
};
const descriptions: Record<Collection, string> = {
  pages: "Manage your website pages and content.",
  services: "Manage your service offerings.",
  testimonials: "Manage client stories and testimonials.",
  partners: "Manage technology platforms and partner cards.",
  "case-studies": "Create and manage published and draft case studies.",
  "blog-posts": "Create, manage and share your insights.",
  careers: "Post, edit, and publish open job positions on the Careers page.",
  applications: "Review candidate job applications and view or download uploaded resumes.",
  trainings: "Create, edit, and publish training courses shown on the Training page.",
  certificates: "Edit your certificate template and issue or print course certificates.",
  media: "Manage images, videos and documents.",
  knowledge: "Manage the knowledge base powering your RAG AI assistant.",
  leads: "View and manage inquiries submitted from your website.",
  users: "View and manage CMS administrator accounts.",
};
export function ManagerPage({
  section,
  query,
  status,
  category,
  action,
  tab,
  opportunityId,
  clientId,
  update,
}: {
  section: string;
  query: string;
  status: string;
  category: string;
  action?: string | undefined;
  tab?: AdminSectionTab | undefined;
  opportunityId?: string | undefined;
  clientId?: string | undefined;
  update: (q: string, status: string, category: string, action?: string) => void;
}) {
  const isCollection = (v: string): v is Collection =>
    [
      "pages",
      "services",
      "testimonials",
      "partners",
      "case-studies",
      "blog-posts",
      "careers",
      "applications",
      "trainings",
      "certificates",
      "media",
      "knowledge",
      "leads",
      "users",
    ].includes(v);
  if (section === "settings") return <SettingsPage />;
  if (section === "audit") return <AuditLogsPage />;
  if (["applications", "recruitment", "people"].includes(section))
    return <Hiring people={section === "people"} />;
  if (section === "certificates") {
    return (
      <>
        <div className="filter-tabs" style={{ marginBottom: "1rem" }}>
          <Link to="/admin/$section" params={{ section: "trainings" }}>
            Training Courses
          </Link>
          <Link to="/admin/$section" params={{ section: "certificates" }} className="active">
            Certificates &amp; Template
          </Link>
        </div>
        <CertificatesManager />
      </>
    );
  }
  if (!isCollection(section))
    return (
      <div className="admin-empty">
        <h1>Screen not found</h1>
        <p>Choose a section from the sidebar.</p>
        <Link to="/admin" className="button">
          Return to Dashboard
        </Link>
      </div>
    );
  const pagesTab = section === "pages" ? (tab ?? "pages") : "pages";
  return (
    <>
      {section === "pages" && (
        <div
          className="filter-tabs"
          role="tablist"
          aria-label="Pages workspace tabs"
          style={{ marginBottom: "1rem" }}
        >
          <Link
            to="/admin/$section"
            params={{ section: "pages" }}
            className={pagesTab === "pages" ? "active" : ""}
            role="tab"
            aria-selected={pagesTab === "pages"}
          >
            All Pages
          </Link>
          <Link
            to="/admin/$section"
            params={{ section: "pages" }}
            search={{ tab: "navigation" }}
            className={pagesTab === "navigation" ? "active" : ""}
            role="tab"
            aria-selected={pagesTab === "navigation"}
          >
            Global Header &amp; Navigation
          </Link>
          <Link
            to="/admin/$section"
            params={{ section: "pages" }}
            search={{ tab: "footer" }}
            className={pagesTab === "footer" ? "active" : ""}
            role="tab"
            aria-selected={pagesTab === "footer"}
          >
            Global Footer
          </Link>
        </div>
      )}
      {section === "pages" && pagesTab === "navigation" ? (
        <GlobalNavigationEditor embedded />
      ) : section === "pages" && pagesTab === "footer" ? (
        <GlobalFooterEditor embedded />
      ) : section === "leads" ? (
        <CrmWorkspace
          initialTab={tab}
          initialOpportunityId={opportunityId}
          initialClientId={clientId}
          inboxSlot={
            <CollectionManager
              key={section}
              collection={section}
              query={query}
              status={status}
              category={category}
              action={action}
              update={update}
            />
          }
        />
      ) : (
        <>
          {section === "careers" && (
            <div className="filter-tabs" style={{ marginBottom: "1rem" }}>
              <Link to="/admin/$section" params={{ section: "careers" }} className="active">
                Open Positions
              </Link>
              <Link to="/admin/$section" params={{ section: "applications" }}>
                Applications &amp; Resumes
              </Link>
            </div>
          )}
          {section === "trainings" && (
            <div className="filter-tabs" style={{ marginBottom: "1rem" }}>
              <Link to="/admin/$section" params={{ section: "trainings" }} className="active">
                Training Courses
              </Link>
              <Link to="/admin/$section" params={{ section: "certificates" }}>
                Certificates &amp; Template
              </Link>
            </div>
          )}
          <CollectionManager
            key={section}
            collection={section}
            query={query}
            status={status}
            category={category}
            action={action}
            update={update}
          />
        </>
      )}
    </>
  );
}
function CollectionManager({
  collection,
  query,
  status,
  category,
  action,
  update,
}: {
  collection: Collection;
  query: string;
  status: string;
  category: string;
  action?: string | undefined;
  update: (q: string, status: string, category: string, action?: string) => void;
}) {
  const { collections, save, remove, uploadMedia, replaceMedia, refreshCmsState } = useDemo();
  const rows = collections[collection];
  const [editing, setEditing] = useState<DemoRecord | null>(null);
  const [preview, setPreview] = useState<DemoRecord | null>(null);
  const [deleting, setDeleting] = useState<DemoRecord | null>(null);
  const [deleteRefs, setDeleteRefs] = useState<
    Array<{ table: string; recordId: string; label: string; field: string }>
  >([]);
  const [loadingDeleteRefs, setLoadingDeleteRefs] = useState(false);
  const [unlinkBeforeDelete, setUnlinkBeforeDelete] = useState(false);
  const [replacingTarget, setReplacingTarget] = useState<DemoRecord | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [sortOrder, setSortOrder] = useState<"default" | "asc" | "desc">("default");
  const fileRef = useRef<HTMLInputElement>(null);
  const replaceFileRef = useRef<HTMLInputElement>(null);
  const title = adminItems.find((i) => i.section === collection)?.title ?? collection;
  useEffect(() => {
    if (action === "new") setNewOpen(true);
  }, [action]);
  useEffect(() => {
    if (!deleting || collection !== "media") {
      setDeleteRefs([]);
      setLoadingDeleteRefs(false);
      setUnlinkBeforeDelete(false);
      return;
    }
    let active = true;
    setLoadingDeleteRefs(true);
    setUnlinkBeforeDelete(false);
    scanMediaUsageFn({ data: { id: deleting.id, url: deleting.image } })
      .then((res) => {
        if (active) setDeleteRefs(res.references);
      })
      .catch(() => {
        if (active) setDeleteRefs([]);
      })
      .finally(() => {
        if (active) setLoadingDeleteRefs(false);
      });
    return () => {
      active = false;
    };
  }, [deleting, collection]);
  const tabs =
    collection === "leads"
      ? ["All", "New", "Contacted", "Qualified", "Proposal Sent", "Won", "Lost"]
      : collection === "users"
        ? ["All", "Active", "Inactive"]
        : ["All", "Published", "In Review", "Scheduled", "Draft", "Archived"];
  const filtered = filterRecords(rows, query, status, category);
  const visible =
    sortOrder === "default"
      ? filtered
      : [...filtered].sort((a, b) =>
          sortOrder === "asc" ? a.title.localeCompare(b.title) : b.title.localeCompare(a.title),
        );
  const closeEdit = () => {
    setEditing(null);
    setNewOpen(false);
    if (action) update(query, status, category);
  };
  const openNew = () => {
    if (collection === "media") fileRef.current?.click();
    else setNewOpen(true);
  };
  return (
    <>
      <div className="admin-breadcrumb">
        <Link to="/admin">Workspace</Link>
        <span>/</span>
        <span>{title}</span>
      </div>
      <div className="admin-page-heading">
        <div>
          <h1>{title}</h1>
          <p>{descriptions[collection]}</p>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          {collection === "leads" && (
            <button
              className="button button-outline"
              onClick={async () => {
                try {
                  const { csv } = await exportLeadsCsvFn();
                  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `unity-leads-${new Date().toISOString().slice(0, 10)}.csv`;
                  a.click();
                  URL.revokeObjectURL(url);
                  toast.success("Leads exported to CSV");
                } catch {
                  toast.error("Export requires Lead Manager or Admin permissions.");
                }
              }}
            >
              Export CSV
            </button>
          )}
          {collection === "users" && (
            <button
              className="button button-outline"
              onClick={async () => {
                const email = window.prompt("Invite admin email:");
                if (!email) return;
                const role =
                  window.prompt(
                    "Role (Super Admin, Administrator, Content Editor, Lead Manager, Viewer):",
                    "Content Editor",
                  ) ?? "Content Editor";
                try {
                  const res = await inviteUserFn({ data: { email, role } });
                  toast.success(`Invitation created (token: ${res.token.slice(0, 10)}...)`);
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Failed to invite user");
                }
              }}
            >
              Invite User
            </button>
          )}
          {collection === "pages" && (
            <Link to="/admin/pages/new" className="button button-outline">
              <LayoutTemplate size={15} /> Visual Page Wizard
            </Link>
          )}
          <button className="button" onClick={openNew}>
            {collection === "media" ? <Upload size={15} /> : <Plus size={15} />}
            {collection === "pages"
              ? "Create Page"
              : collection === "case-studies"
                ? "Create Case Study"
                : collection === "blog-posts"
                  ? "Add New Post"
                  : collection === "media"
                    ? "Upload Media"
                    : collection === "knowledge"
                      ? "Add Knowledge"
                      : `Add ${singular[collection]}`}
          </button>
        </div>
      </div>
      <div className="manager-toolbar">
        <div className="filter-tabs admin-tabs">
          {tabs.map((t) => (
            <button
              key={t}
              className={status === t ? "active" : ""}
              onClick={() => update(query, t, category)}
            >
              {t}
              <span>{t === "All" ? rows.length : rows.filter((r) => r.status === t).length}</span>
            </button>
          ))}
        </div>
        <div className="manager-filters">
          <label className="search-field">
            <Search size={15} />
            <input
              aria-label={`Search ${title.toLowerCase()}`}
              placeholder={`Search ${title.toLowerCase()}…`}
              value={query}
              onChange={(e) => update(e.target.value, status, category)}
            />
          </label>
          {["leads", "case-studies", "blog-posts", "media"].includes(collection) && (
            <select
              aria-label="Category filter"
              value={category}
              onChange={(e) => update(query, status, e.target.value)}
            >
              <option value="All">
                {collection === "leads"
                  ? "All Services"
                  : collection === "case-studies"
                    ? "All Industries"
                    : collection === "media"
                      ? "All File Types"
                      : "All Categories"}
              </option>
              {[...new Set(rows.map((r) => r.category).filter(Boolean))].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          )}
          <select
            aria-label="Sort records"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as "default" | "asc" | "desc")}
          >
            <option value="default">Sort: Default</option>
            <option value="asc">Title: A → Z</option>
            <option value="desc">Title: Z → A</option>
          </select>
        </div>
      </div>
      {collection === "media" && (
        <>
          <input
            ref={fileRef}
            className="hidden-file-input"
            type="file"
            aria-label="Upload media file"
            accept="image/*,video/*,.pdf"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              if (file.size > 10 * 1024 * 1024) {
                toast.error("Please use a file smaller than 10 MB.");
                return;
              }
              const ok = await uploadMedia(file);
              if (ok) toast.success("Media uploaded with responsive WebP variants");
            }}
          />
          <input
            ref={replaceFileRef}
            className="hidden-file-input"
            type="file"
            aria-label="Replace media file in place"
            accept="image/*,video/*,.pdf"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              const target = replacingTarget;
              setReplacingTarget(null);
              e.target.value = "";
              if (!file || !target) return;
              if (file.size > 10 * 1024 * 1024) {
                toast.error("Please use a file smaller than 10 MB.");
                return;
              }
              const url = await replaceMedia(target.id, file);
              if (url) {
                toast.success(`Replaced "${target.title}" in place (URL preserved: ${url})`);
              }
            }}
          />
        </>
      )}
      {["services", "testimonials", "partners", "media"].includes(collection) ? (
        <div className={`manager-card-grid ${collection}`}>
          {visible.map((item) => (
            <article className="manager-card" key={item.id}>
              {collection === "media" ? (
                <button
                  className="media-thumb"
                  onClick={() => setPreview(item)}
                  aria-label={`Preview ${item.title}`}
                >
                  {item.category === "Video" ? (
                    <span>
                      <FileText size={38} />
                      Video
                    </span>
                  ) : item.category === "Document" ? (
                    <span>
                      <FileText size={38} />
                      Document
                    </span>
                  ) : (
                    <DemoImage name={item.image} alt={item.title} />
                  )}
                </button>
              ) : collection === "services" ? (
                <span className="manager-service-icon">
                  <ServiceIcon
                    name={
                      item.title.toLowerCase().includes("security")
                        ? "shield"
                        : item.title.toLowerCase().includes("cloud")
                          ? "cloud"
                          : item.title.toLowerCase().includes("report")
                            ? "chart"
                            : "database"
                    }
                  />
                </span>
              ) : collection === "partners" ? (
                <div className="partner-logo">
                  <span>
                    {item.title === "AWS" ? "aws" : item.title === "Oracle" ? "ORACLE" : item.title}
                  </span>
                  <small>{item.category}</small>
                </div>
              ) : (
                <div className="testimonial-admin-person">
                  <span className="person-initials">
                    {item.title
                      .split(" ")
                      .map((w) => w[0])
                      .join("")
                      .slice(0, 2)}
                  </span>
                  <div>
                    <h3>{item.title}</h3>
                    <span>{item.subtitle}</span>
                  </div>
                </div>
              )}
              {collection !== "partners" && collection !== "testimonials" && <h3>{item.title}</h3>}
              {collection === "testimonials" ? (
                <p>“{stripHtml(item.content)}”</p>
              ) : collection !== "media" && collection !== "partners" ? (
                <p>{stripHtml(item.content)}</p>
              ) : collection === "media" ? (
                <p>
                  {item.category} · {item.role || "Server storage"}
                  {item.mediaVariants ? " · WebP + 640w" : ""}
                </p>
              ) : null}
              <div className="card-manager-actions">
                <button
                  className={`publish-switch ${item.status === "Published" ? "on" : ""}`}
                  role="switch"
                  aria-checked={item.status === "Published"}
                  aria-label={`Publish ${item.title}`}
                  onClick={() => {
                    save(collection, {
                      ...item,
                      status: item.status === "Published" ? "Draft" : "Published",
                    });
                    toast.success("Publication status updated");
                  }}
                >
                  <span>{item.status}</span>
                  <i />
                </button>
                <div>
                  {collection === "media" && item.image.startsWith("/api/media/") && (
                    <button
                      type="button"
                      className="table-action"
                      title="Replace file in place (preserves ID & URL)"
                      aria-label={`Replace file for ${item.title}`}
                      onClick={() => {
                        setReplacingTarget(item);
                        replaceFileRef.current?.click();
                      }}
                    >
                      <Upload size={14} />
                    </button>
                  )}
                  <button
                    className="table-action"
                    aria-label={`Edit ${item.title}`}
                    onClick={() => setEditing(item)}
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    className="table-action"
                    aria-label={`Preview ${item.title}`}
                    onClick={() => setPreview(item)}
                  >
                    <Eye size={14} />
                  </button>
                  <button
                    className="table-action"
                    aria-label={`Delete ${item.title}`}
                    onClick={() => setDeleting(item)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="manager-table-wrapper">
          <table className="manager-table">
            <thead>
              <tr>
                <th>
                  {collection === "pages"
                    ? "Page Title"
                    : collection === "knowledge"
                      ? "Knowledge Item"
                      : collection === "leads" || collection === "users"
                        ? "Name"
                        : "Title"}
                </th>
                {collection === "leads" ? (
                  <>
                    <th>Company</th>
                    <th>Service</th>
                    <th>Source</th>
                  </>
                ) : collection === "users" ? (
                  <>
                    <th>Email</th>
                    <th>Role</th>
                  </>
                ) : collection === "knowledge" ? (
                  <th>Answer</th>
                ) : (
                  <th>{collection === "pages" ? "URL Slug" : "Category"}</th>
                )}
                <th>Status</th>
                <th>{collection === "users" ? "Team" : "Last Updated"}</th>
                <th className="actions-heading">Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((item) => (
                <tr key={item.id}>
                  <td>
                    <div className="table-title">
                      {["pages", "case-studies", "blog-posts"].includes(collection) ? (
                        <DemoImage name={item.image || "servers"} alt="" />
                      ) : ["leads", "users"].includes(collection) ? (
                        <span className="person-initials">
                          {item.title
                            .split(" ")
                            .map((w) => w[0])
                            .join("")
                            .slice(0, 2)}
                        </span>
                      ) : (
                        <span className="knowledge-table-icon">
                          <CircleHelp size={17} />
                        </span>
                      )}
                      <span>
                        <strong>{item.title}</strong>
                        {collection === "leads" && <small>{item.email}</small>}
                        {collection === "blog-posts" && (
                          <small>{item.role || "Unity Editorial Team"}</small>
                        )}
                      </span>
                    </div>
                  </td>
                  {collection === "leads" ? (
                    <>
                      <td>{item.subtitle}</td>
                      <td>{item.category}</td>
                      <td>{item.source}</td>
                    </>
                  ) : collection === "users" ? (
                    <>
                      <td>{item.email}</td>
                      <td>
                        <span className="role-badge">{item.role}</span>
                      </td>
                    </>
                  ) : collection === "knowledge" ? (
                    <td className="answer-cell">{stripHtml(item.content).slice(0, 75)}…</td>
                  ) : (
                    <td>{collection === "pages" ? item.subtitle : item.category}</td>
                  )}
                  <td>
                    {collection === "knowledge" ? (
                      <button
                        className={`publish-switch ${item.status === "Published" ? "on" : ""}`}
                        role="switch"
                        aria-checked={item.status === "Published"}
                        aria-label={`Publish ${item.title}`}
                        onClick={() =>
                          save(collection, {
                            ...item,
                            status: item.status === "Published" ? "Draft" : "Published",
                          })
                        }
                      >
                        <span>{item.status}</span>
                        <i />
                      </button>
                    ) : (
                      <span className={`status-badge ${item.status.toLowerCase()}`}>
                        {item.status}
                      </span>
                    )}
                  </td>
                  <td>{collection === "users" ? item.subtitle : item.date}</td>
                  <td>
                    <div className="table-actions">
                      <button
                        className="table-action"
                        aria-label={`Edit ${item.title}`}
                        onClick={() => setEditing(item)}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        className="table-action"
                        aria-label={`Preview ${item.title}`}
                        onClick={() => setPreview(item)}
                      >
                        <Eye size={14} />
                      </button>
                      {["pages", "services", "case-studies", "blog-posts", "knowledge"].includes(
                        collection,
                      ) && (
                        <button
                          className="table-action"
                          title="Duplicate"
                          aria-label={`Duplicate ${item.title}`}
                          onClick={async () => {
                            const suffix = Date.now().toString().slice(-4);
                            const nextId = `${item.id}-copy-${suffix}`;
                            const nextSubtitle =
                              collection === "pages"
                                ? `${item.subtitle === "/" ? "/home" : item.subtitle || "/page"}-copy-${suffix}`
                                : item.subtitle;
                            const ok = await save(collection, {
                              ...item,
                              id: nextId,
                              title: `${item.title} (Copy)`,
                              subtitle: nextSubtitle,
                              status: "Draft",
                            });
                            if (ok) toast.success("Duplicated as Draft");
                          }}
                        >
                          <Plus size={14} />
                        </button>
                      )}
                      {collection === "pages" && (
                        <Link
                          to="/admin/pages/$pageId/builder"
                          params={{ pageId: item.id }}
                          className="table-action"
                          title="Open Visual Builder"
                          aria-label={`Open Visual Builder for ${item.title}`}
                        >
                          <LayoutTemplate size={14} />
                        </Link>
                      )}
                      <button
                        className="table-action"
                        aria-label={`Delete ${item.title}`}
                        onClick={() => setDeleting(item)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="table-footer">
            <span>
              Showing {visible.length} of {rows.length} {title.toLowerCase()}
            </span>
            <span>Unity CMS · PostgreSQL</span>
          </div>
        </div>
      )}
      {visible.length === 0 && (
        <div className="empty-state">
          <Search size={28} />
          <h3>No {title.toLowerCase()} found</h3>
          <p>Try another filter or add a new item.</p>
          <button className="button button-outline" onClick={() => update("", "All", "All")}>
            Clear Filters
          </button>
        </div>
      )}
      <p className="admin-demo-notice">
        {collection === "partners"
          ? "Platform cards highlight supported technologies. No third-party partnership affiliation is claimed."
          : collection === "users"
            ? "Administrator accounts are stored in PostgreSQL with scrypt password hashes and revocable sessions."
            : "Changes are persisted to PostgreSQL and sync immediately with the public website and RAG assistant."}
      </p>
      {collection === "knowledge" && <RagPlaygroundPanel />}
      {collection === "pages" && <PageBuilderPanel pages={rows} />}
      <EditorModal
        collection={collection}
        item={editing}
        open={newOpen || !!editing}
        onClose={closeEdit}
        onSave={async (item) => {
          const ok = await save(collection, item);
          if (ok) {
            closeEdit();
            toast.success(`${singular[collection]} saved to database`);
          }
        }}
      />
      <Dialog.Root
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="modal-overlay" />
          <Dialog.Content className="modal-content confirm-modal">
            <Dialog.Title>Delete {singular[collection]}?</Dialog.Title>
            <Dialog.Description>
              Remove “{deleting?.title}” from the database? This action cannot be undone.
              {collection === "media" && loadingDeleteRefs && " Scanning references across CMS..."}
              {collection === "media" &&
                !loadingDeleteRefs &&
                deleteRefs.length > 0 &&
                ` Warning: ${deleteRefs.length} reference(s) currently use this media asset.`}
            </Dialog.Description>
            {collection === "media" && deleteRefs.length > 0 && (
              <div
                style={{
                  margin: "0.75rem 0",
                  padding: "0.75rem",
                  borderRadius: "8px",
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  fontSize: "0.8rem",
                  display: "grid",
                  gap: "0.45rem",
                }}
              >
                <strong style={{ color: "#991b1b" }}>
                  Active Media References ({deleteRefs.length})
                </strong>
                <ul
                  style={{
                    margin: 0,
                    paddingLeft: "1.1rem",
                    maxHeight: "130px",
                    overflowY: "auto",
                  }}
                >
                  {deleteRefs.map((ref, idx) => (
                    <li key={`${ref.table}-${ref.recordId}-${ref.field}-${idx}`}>
                      <strong>{ref.label}</strong> ({ref.field})
                    </li>
                  ))}
                </ul>
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "0.45rem",
                    fontWeight: 600,
                    color: "#7f1d1d",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={unlinkBeforeDelete}
                    onChange={(e) => setUnlinkBeforeDelete(e.target.checked)}
                  />
                  Unlink all references across pages, services, and builder trees before deleting
                </label>
              </div>
            )}
            <div className="modal-footer">
              <button className="button button-outline" onClick={() => setDeleting(null)}>
                Cancel
              </button>
              <button
                className="button danger-button"
                disabled={
                  collection === "media" &&
                  (loadingDeleteRefs || (deleteRefs.length > 0 && !unlinkBeforeDelete))
                }
                onClick={async () => {
                  const target = deleting;
                  const unlink = unlinkBeforeDelete;
                  if (!target) return;
                  if (collection === "media") {
                    const res = await safeDeleteMediaAssetFn({
                      data: { id: target.id, unlinkReferences: unlink },
                    });
                    if (res.blocked) {
                      setDeleteRefs(res.references);
                      toast.error(
                        `Cannot delete: ${res.references.length} active reference(s) found.`,
                      );
                      return;
                    }
                    setDeleting(null);
                    await refreshCmsState();
                    toast.success(
                      unlink && res.references.length > 0
                        ? `Unlinked ${res.references.length} reference(s) and deleted asset`
                        : "Media asset deleted from database",
                    );
                    return;
                  }
                  setDeleting(null);
                  const ok = await remove(collection, target.id);
                  if (ok) toast.success("Item deleted from database");
                }}
              >
                {collection === "media" && deleteRefs.length > 0 ? "Unlink & Delete" : "Delete"}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <PreviewModal item={preview} collection={collection} onClose={() => setPreview(null)} />
    </>
  );
}
function EditorModal({
  collection,
  item,
  open,
  onClose,
  onSave,
}: {
  collection: Collection;
  item: DemoRecord | null;
  open: boolean;
  onClose: () => void;
  onSave: (item: DemoRecordWithPassword) => void | Promise<void>;
}) {
  const { collections, uploadMedia, replaceMedia, refreshCmsState } = useDemo();
  const deviceFileRef = useRef<HTMLInputElement>(null);
  const replaceModalFileRef = useRef<HTMLInputElement>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [draft, setDraft] = useState<DemoRecord>(record("", ""));
  const [password, setPassword] = useState("");
  const [scheduledAt, setScheduledAt] = useState("");
  const [revisions, setRevisions] = useState<
    { id: string; version: number; snapshot: DemoRecord; createdAt: string }[]
  >([]);
  const [format, setFormat] = useState<string[]>([]);
  const [chooseImage, setChooseImage] = useState(false);
  const title = singular[collection];
  useEffect(() => {
    if (open) {
      setDraft(
        item ??
          record("", "", {
            status: collection === "leads" ? "New" : collection === "users" ? "Active" : "Draft",
            role: collection === "users" ? "Editor" : "",
            source: collection === "leads" ? "Website Form" : "",
            image:
              collection === "partners" ||
              collection === "knowledge" ||
              collection === "leads" ||
              collection === "users"
                ? ""
                : "servers",
          }),
      );
      setPassword("");
      setScheduledAt("");
      setFormat([]);
      setChooseImage(false);
      if (item?.id) {
        listRevisionsFn({ data: { collection, recordId: item.id } })
          .then((res) => setRevisions(res.revisions))
          .catch(() => setRevisions([]));
      } else {
        setRevisions([]);
      }
    }
  }, [item, open, collection]);
  const set = (key: keyof DemoRecord, value: string) => setDraft((d) => ({ ...d, [key]: value }));
  const hasImage = [
    "pages",
    "services",
    "testimonials",
    "partners",
    "case-studies",
    "blog-posts",
    "media",
  ].includes(collection);
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="modal-overlay" />
        <Dialog.Content className="modal-content editor-modal">
          <div className="modal-heading">
            <div>
              <Dialog.Title>
                {item ? "Edit" : "Add"} {title}
              </Dialog.Title>
              <Dialog.Description>
                Update {title.toLowerCase()} record in PostgreSQL.
              </Dialog.Description>
            </div>
            <Dialog.Close className="icon-button" aria-label="Close editor">
              <X size={20} />
            </Dialog.Close>
          </div>
          <form
            className="editor-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (!draft.title.trim()) {
                toast.error("Please enter a title or name.");
                return;
              }
              void onSave({
                ...draft,
                title: draft.title.trim(),
                id: draft.id || `${collection}-${Date.now()}`,
                date: new Date().toLocaleDateString("en-US"),
                ...(collection === "pages" && !draft.subtitle
                  ? { subtitle: "/" + draft.title.toLowerCase().replaceAll(" ", "-") }
                  : {}),
                ...(collection === "users" && password ? { password } : {}),
                ...(draft.status === "Scheduled" && scheduledAt ? { scheduledAt } : {}),
              });
            }}
          >
            <div className="form-grid">
              <label className="span-full">
                {collection === "testimonials"
                  ? "Client Name"
                  : collection === "users" || collection === "leads"
                    ? "Full Name"
                    : collection === "knowledge"
                      ? "Question"
                      : `${title} Title`}{" "}
                *
                <input
                  value={draft.title}
                  onChange={(e) => set("title", e.target.value)}
                  required
                  placeholder={`Enter ${title.toLowerCase()} ${collection === "knowledge" ? "question" : "name"}`}
                />
              </label>
              {collection !== "knowledge" && (
                <label>
                  {collection === "pages"
                    ? "URL Slug"
                    : collection === "testimonials"
                      ? "Job Title & Company"
                      : collection === "leads"
                        ? "Company"
                        : collection === "users"
                          ? "Team"
                          : "Subtitle"}
                  <input
                    value={draft.subtitle}
                    onChange={(e) => set("subtitle", e.target.value)}
                    placeholder={
                      collection === "pages" ? "/your-page" : "Short supporting description"
                    }
                  />
                </label>
              )}
              <label>
                Status
                <select
                  aria-label="Publication status"
                  value={draft.status}
                  onChange={(e) => set("status", e.target.value)}
                >
                  {(collection === "leads"
                    ? ["New", "Contacted", "Qualified", "Proposal Sent", "Won", "Lost"]
                    : collection === "users"
                      ? ["Active", "Inactive"]
                      : ["Draft", "In Review", "Scheduled", "Published", "Archived"]
                  ).map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              {draft.status === "Scheduled" && (
                <label>
                  Scheduled Publish Date &amp; Time
                  <input
                    type="datetime-local"
                    value={scheduledAt}
                    onChange={(e) => setScheduledAt(e.target.value)}
                    required
                  />
                </label>
              )}
              {[
                "services",
                "testimonials",
                "case-studies",
                "blog-posts",
                "partners",
                "media",
                "leads",
              ].includes(collection) && (
                <label>
                  {collection === "case-studies"
                    ? "Industry"
                    : collection === "leads"
                      ? "Service Interested In"
                      : collection === "testimonials"
                        ? "Company"
                        : "Category"}
                  <input
                    value={draft.category}
                    onChange={(e) => set("category", e.target.value)}
                    placeholder="Enter category"
                  />
                </label>
              )}
              {["users", "leads"].includes(collection) && (
                <label>
                  Email
                  <input
                    type="email"
                    value={draft.email}
                    onChange={(e) => set("email", e.target.value)}
                    placeholder="name@example.com"
                    required
                  />
                </label>
              )}
              {collection === "users" && (
                <>
                  <label>
                    Role
                    <select
                      value={draft.role || "Editor"}
                      onChange={(e) => set("role", e.target.value)}
                    >
                      <option>Super Admin</option>
                      <option>Admin</option>
                      <option>Editor</option>
                    </select>
                  </label>
                  <label className="span-full">
                    {item ? "New Password (optional)" : "Password (min 8 chars)"}
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      minLength={8}
                      required={!item}
                      placeholder={
                        item ? "Leave blank to keep existing password" : "Set login password"
                      }
                      autoComplete="new-password"
                    />
                  </label>
                </>
              )}
              {collection === "leads" && (
                <label>
                  Source
                  <select
                    value={draft.source || "Website Form"}
                    onChange={(e) => set("source", e.target.value)}
                  >
                    <option>Website Form</option>
                    <option>AI Chatbot</option>
                    <option>Consultation</option>
                    <option>Other</option>
                  </select>
                </label>
              )}
              {collection === "blog-posts" && (
                <label>
                  Author
                  <input
                    value={draft.role}
                    onChange={(e) => set("role", e.target.value)}
                    placeholder="Author name"
                  />
                </label>
              )}
              {collection === "media" && (
                <>
                  <label>
                    Media Folder
                    <select
                      value={draft.source || "General"}
                      onChange={(e) => set("source", e.target.value)}
                    >
                      <option value="General">General</option>
                      {MEDIA_FOLDERS.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="span-full">
                    Alt Text / Accessibility Description
                    <input
                      value={draft.content}
                      onChange={(e) => set("content", e.target.value)}
                      placeholder="Describe the image for screen readers and SEO"
                    />
                  </label>
                  {item?.id && draft.image.startsWith("/api/media/") && (
                    <div
                      className="span-full"
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "10px",
                        flexWrap: "wrap",
                        padding: "10px 12px",
                        borderRadius: "8px",
                        border: "1px solid var(--border)",
                        background: "var(--background)",
                      }}
                    >
                      <input
                        ref={replaceModalFileRef}
                        type="file"
                        accept="image/*,video/*,.pdf"
                        className="hidden-file-input"
                        aria-label="Replace asset file in place"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";
                          if (!file) return;
                          if (file.size > 10 * 1024 * 1024) {
                            toast.error("Please choose a file smaller than 10 MB.");
                            return;
                          }
                          setUploadingImage(true);
                          const nextUrl = await replaceMedia(item.id, file, {
                            title: draft.title,
                            altText: draft.content,
                            folder: draft.source,
                          });
                          setUploadingImage(false);
                          if (nextUrl) {
                            set("image", nextUrl);
                            set("subtitle", file.name);
                            toast.success("Media file replaced in place (URL preserved)");
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="button button-outline"
                        disabled={uploadingImage}
                        onClick={() => replaceModalFileRef.current?.click()}
                      >
                        <Upload size={15} />
                        {uploadingImage ? "Replacing..." : "Replace File In-Place"}
                      </button>
                      <span style={{ fontSize: "12px", opacity: 0.78 }}>
                        Stable URL: <code>{draft.image}</code>
                      </span>
                    </div>
                  )}
                </>
              )}
              {collection !== "users" && collection !== "media" && (
                <label className="span-full">
                  {collection === "knowledge"
                    ? "Answer"
                    : collection === "testimonials"
                      ? "Testimonial"
                      : collection === "leads"
                        ? "Inquiry Message"
                        : "Main Content"}
                  {["pages", "services", "case-studies", "blog-posts"].includes(collection) ? (
                    <RichTextEditor
                      value={draft.content}
                      onChange={(html) => set("content", html)}
                      placeholder="Write your rich content here…"
                    />
                  ) : (
                    <textarea
                      aria-label={
                        collection === "knowledge"
                          ? "Answer"
                          : collection === "testimonials"
                            ? "Testimonial"
                            : collection === "leads"
                              ? "Inquiry Message"
                              : "Main Content"
                      }
                      rows={5}
                      value={draft.content}
                      onChange={(e) => set("content", e.target.value)}
                      placeholder="Write your content here…"
                      className={format.join(" ")}
                    />
                  )}
                </label>
              )}
              {collection === "case-studies" && (
                <label className="span-full">
                  Results & Outcomes
                  <input
                    value={draft.role}
                    onChange={(e) => set("role", e.target.value)}
                    placeholder="Example: 70% faster queries · 99.9% uptime"
                  />
                </label>
              )}
              {hasImage && (
                <div className="span-full image-selector">
                  <label>Featured Image</label>
                  <div
                    style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}
                  >
                    {draft.image && <DemoImage name={draft.image} alt="Selected image" />}
                    <input
                      ref={deviceFileRef}
                      type="file"
                      accept="image/*"
                      className="hidden-file-input"
                      aria-label="Upload image from device"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (!file) return;
                        if (file.size > 10 * 1024 * 1024) {
                          toast.error("Please choose an image smaller than 10 MB.");
                          return;
                        }
                        setUploadingImage(true);
                        const url = await uploadMedia(file);
                        setUploadingImage(false);
                        if (url) {
                          set("image", url);
                          toast.success("Image uploaded from device");
                        }
                      }}
                    />
                    <button
                      className="button"
                      type="button"
                      disabled={uploadingImage}
                      onClick={() => deviceFileRef.current?.click()}
                    >
                      <Upload size={16} />
                      {uploadingImage ? "Uploading..." : "Upload from Device"}
                    </button>
                    <button
                      className="button button-outline"
                      type="button"
                      onClick={() => setChooseImage(!chooseImage)}
                    >
                      <ImagePlus size={16} />
                      Choose from Library
                    </button>
                    {draft.image && (
                      <button
                        className="button button-outline"
                        type="button"
                        onClick={() => set("image", "")}
                      >
                        <Trash2 size={15} />
                        Remove Image
                      </button>
                    )}
                  </div>
                </div>
              )}
              {chooseImage && (
                <div className="span-full image-choices">
                  {Object.entries(images).map(([name, url]) => (
                    <button
                      type="button"
                      key={name}
                      aria-label={`Choose ${name} image`}
                      onClick={() => {
                        set("image", name);
                        setChooseImage(false);
                      }}
                    >
                      <img src={url} alt={name} width="160" height="100" />
                      <span>
                        {(
                          {
                            office: "Enterprise Headquarters",
                            servers: "Database & Cloud",
                            hero: "Hero Database Cloud",
                            support: "DBA Support Banner",
                            "case-healthcare": "Case Study: Healthcare",
                            "case-finance": "Case Study: Finance",
                            "case-retail": "Case Study: Retail",
                          } as Record<string, string>
                        )[name] ?? name}
                      </span>
                    </button>
                  ))}
                  {collections.media
                    .filter((m) => m.category === "Image" && m.image)
                    .map((m) => (
                      <div className="image-choice-card" key={m.id}>
                        <button
                          type="button"
                          aria-label={`Choose ${m.title}`}
                          onClick={() => {
                            set("image", m.image);
                            setChooseImage(false);
                          }}
                        >
                          <DemoImage name={m.image} alt={m.title} />
                          <span>{m.title}</span>
                        </button>
                        <button
                          type="button"
                          className="image-choice-delete"
                          aria-label={`Delete ${m.title} from gallery`}
                          title="Delete from gallery"
                          onClick={async () => {
                            try {
                              const res = await safeDeleteMediaAssetFn({
                                data: { id: m.id, unlinkReferences: false },
                              });
                              if (res.blocked) {
                                toast.error(
                                  `Cannot delete "${m.title}": referenced in ${res.references.length} place(s). Unlink via Media Library first.`,
                                );
                                return;
                              }
                              if (res.ok) {
                                if (draft.image === m.image || draft.image === m.id) {
                                  set("image", "");
                                }
                                await refreshCmsState();
                                toast.success("Image deleted from gallery");
                              }
                            } catch (err) {
                              toast.error(
                                err instanceof Error
                                  ? err.message
                                  : "Failed to delete media asset.",
                              );
                            }
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                </div>
              )}
              {revisions.length > 0 && (
                <div
                  className="span-full"
                  style={{
                    padding: "10px 12px",
                    borderRadius: "8px",
                    border: "1px solid var(--border)",
                    background: "var(--background)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginBottom: "8px",
                    }}
                  >
                    <strong style={{ fontSize: "12px" }}>
                      Revision History ({revisions.length})
                    </strong>
                    {item?.id && (
                      <button
                        type="button"
                        className="button button-outline"
                        style={{
                          padding: "3px 8px",
                          fontSize: "10px",
                          minHeight: "auto",
                          color: "#b42318",
                        }}
                        onClick={async () => {
                          await clearRevisionsFn({ data: { collection, recordId: item.id } });
                          setRevisions([]);
                          toast.success("Revision history cleared");
                        }}
                      >
                        <Trash2 size={12} /> Clear All
                      </button>
                    )}
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                    {revisions.slice(0, 5).map((rev) => (
                      <div
                        key={rev.id}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          borderRadius: "999px",
                          border: "1px solid var(--border)",
                          background: "var(--card)",
                          overflow: "hidden",
                        }}
                      >
                        <button
                          type="button"
                          className="button button-outline"
                          style={{
                            padding: "5px 9px",
                            fontSize: "11px",
                            minHeight: "auto",
                            border: 0,
                            borderRadius: 0,
                          }}
                          onClick={() => {
                            setDraft(rev.snapshot);
                            toast.success(`Loaded revision v${rev.version}`);
                          }}
                        >
                          Restore v{rev.version} ({new Date(rev.createdAt).toLocaleDateString()})
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete revision v${rev.version}`}
                          title={`Delete revision v${rev.version}`}
                          style={{
                            padding: "5px 8px",
                            border: 0,
                            borderLeft: "1px solid var(--border)",
                            background: "transparent",
                            color: "#b42318",
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                          }}
                          onClick={async () => {
                            await deleteRevisionFn({ data: { id: rev.id } });
                            setRevisions((prev) => prev.filter((r) => r.id !== rev.id));
                            toast.success(`Deleted revision v${rev.version}`);
                          }}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="modal-footer">
              <span className="demo-note">Saved to PostgreSQL</span>
              <button className="button button-outline" type="button" onClick={onClose}>
                Cancel
              </button>
              <button className="button" type="submit">
                <Save size={15} />
                Save Changes
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
function PreviewModal({
  item,
  collection,
  onClose,
}: {
  item: DemoRecord | null;
  collection: Collection;
  onClose: () => void;
}) {
  const [events, setEvents] = useState<
    { id: string; eventType: string; note: string; createdAt: string }[]
  >([]);
  const [note, setNote] = useState("");
  const [savingNote, setSavingNote] = useState(false);

  useEffect(() => {
    if (!item || collection !== "leads") {
      setEvents([]);
      return;
    }
    let active = true;
    getLeadEventsFn({ data: { leadId: item.id } })
      .then((res) => {
        if (active) setEvents(res.events);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [item, collection]);

  return (
    <Dialog.Root
      open={!!item}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="modal-overlay" />
        <Dialog.Content className="modal-content preview-modal">
          <div className="modal-heading">
            <div>
              <Dialog.Title>
                {collection === "leads" ? "Inquiry Details" : "Content Preview"}
              </Dialog.Title>
              <Dialog.Description>
                {collection === "leads"
                  ? "Lead record and PostgreSQL activity timeline."
                  : "Live record from PostgreSQL CMS."}
              </Dialog.Description>
            </div>
            <Dialog.Close className="icon-button" aria-label="Close preview">
              <X size={20} />
            </Dialog.Close>
          </div>
          {item && (
            <div className="preview-body">
              {item.image &&
                collection !== "testimonials" &&
                (collection === "media" && item.category === "Video" ? (
                  <video src={item.image} controls preload="none" />
                ) : collection === "media" && item.category === "Document" ? (
                  <p>Document preview: {item.subtitle}</p>
                ) : (
                  <DemoImage name={item.image} alt={item.title} />
                ))}
              <span className={`status-badge ${item.status.toLowerCase()}`}>{item.status}</span>
              <h2>{item.title}</h2>
              <p>{item.subtitle}</p>
              {item.email && (
                <p>
                  <strong>Email: </strong>
                  {item.email}
                </p>
              )}
              {item.category && (
                <p>
                  <strong>{collection === "leads" ? "Service" : "Category"}: </strong>
                  {item.category}
                </p>
              )}
              {item.source && (
                <p>
                  <strong>Source: </strong>
                  {item.source}
                </p>
              )}
              {item.role && (
                <p>
                  <strong>
                    {collection === "users"
                      ? "Role"
                      : collection === "case-studies"
                        ? "Results"
                        : "Details"}
                    :{" "}
                  </strong>
                  {item.role}
                </p>
              )}
              {isHtmlContent(item.content) ? (
                <div
                  className="preview-text rich-content"
                  dangerouslySetInnerHTML={{ __html: item.content }}
                />
              ) : (
                <p className="preview-text">{item.content}</p>
              )}
              <small className="demo-note">PostgreSQL record · {item.date}</small>
              {collection === "media" && item.image && (
                <div style={{ marginTop: "10px", display: "grid", gap: "8px" }}>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="button button-outline"
                      onClick={async () => {
                        await navigator.clipboard?.writeText(item.image);
                        toast.success("Copied media URL to clipboard");
                      }}
                    >
                      Copy Media URL
                    </button>
                  </div>
                  {item.mediaVariants && (
                    <div
                      style={{
                        fontSize: "11px",
                        padding: "8px 10px",
                        borderRadius: "8px",
                        background: "var(--background)",
                        border: "1px solid var(--border)",
                      }}
                    >
                      <strong>Responsive WebP Variants Registered:</strong>
                      <div>
                        WebP: <code>{item.mediaVariants.webpUrl}</code>
                      </div>
                      <div>
                        Mobile ({item.mediaVariants.mobileWidth ?? 640}px):{" "}
                        <code>{item.mediaVariants.mobileUrl}</code>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {collection === "leads" && (
                <div
                  style={{
                    marginTop: "16px",
                    borderTop: "1px solid var(--border)",
                    paddingTop: "14px",
                  }}
                >
                  <strong style={{ fontSize: "12px", display: "block", marginBottom: "8px" }}>
                    Activity &amp; Internal Notes
                  </strong>
                  <form
                    style={{
                      display: "flex",
                      gap: "8px",
                      flexWrap: "wrap",
                      marginBottom: "10px",
                    }}
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!note.trim() || savingNote) return;
                      setSavingNote(true);
                      try {
                        const res = await addLeadNoteFn({
                          data: { leadId: item.id, note: note.trim() },
                        });
                        setEvents(res.events);
                        setNote("");
                        toast.success("Note added to lead timeline");
                      } catch {
                        toast.error("Failed to save lead note");
                      } finally {
                        setSavingNote(false);
                      }
                    }}
                  >
                    <input
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="Add follow-up note..."
                      style={{ flex: 1, padding: "8px 10px", fontSize: "12px" }}
                    />
                    <button type="submit" className="button" disabled={savingNote}>
                      Add Note
                    </button>
                  </form>
                  {events.length === 0 ? (
                    <p style={{ fontSize: "11px" }}>No recorded events yet.</p>
                  ) : (
                    <ul
                      style={{
                        listStyle: "none",
                        padding: 0,
                        margin: 0,
                        display: "grid",
                        gap: "6px",
                      }}
                    >
                      {events.map((ev) => (
                        <li
                          key={ev.id}
                          style={{
                            fontSize: "11px",
                            padding: "6px 8px",
                            borderRadius: "6px",
                            background: "var(--background)",
                            border: "1px solid var(--border)",
                          }}
                        >
                          <strong>{ev.eventType}</strong>: {ev.note}{" "}
                          <span style={{ opacity: 0.65 }}>
                            ({new Date(ev.createdAt).toLocaleString()})
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
function getSocialUrl(
  links: { label: string; url: string }[] | undefined,
  kind: "linkedin" | "twitter",
): string {
  const match = (links ?? []).find((item) => {
    const label = item.label.toLowerCase();
    return kind === "linkedin"
      ? label.includes("linkedin")
      : label.includes("twitter") || label === "x" || label.includes("x (");
  });
  return match?.url ?? "";
}

function SettingsPage() {
  const { siteSettings, saveSiteSettings } = useDemo();
  const [selected, setSelected] = useState<string | null>(null);
  const [company, setCompany] = useState(siteSettings.companyName);
  const [email, setEmail] = useState(siteSettings.contactEmail);
  const [phone, setPhone] = useState(siteSettings.phone);
  const [address, setAddress] = useState(siteSettings.address);
  const [tagline, setTagline] = useState(siteSettings.tagline);
  const [seoTitle, setSeoTitle] = useState(siteSettings.seoTitle);
  const [seoDescription, setSeoDescription] = useState(siteSettings.seoDescription);
  const [socialLinks, setSocialLinks] = useState<
    { label: string; url: string; icon?: string | undefined }[]
  >(siteSettings.socialLinks ?? []);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setCompany(siteSettings.companyName);
    setEmail(siteSettings.contactEmail);
    setPhone(siteSettings.phone);
    setAddress(siteSettings.address);
    setTagline(siteSettings.tagline);
    setSeoTitle(siteSettings.seoTitle);
    setSeoDescription(siteSettings.seoDescription);
    setSocialLinks(siteSettings.socialLinks ?? []);
  }, [siteSettings]);
  const cards = [
    {
      title: "General Settings",
      text: "Company info and add/remove Contact Email, Phone, and Address.",
      Icon: Settings2,
    },
    {
      title: "Social Accounts",
      text: "Add, edit, or remove LinkedIn, X (Twitter), or any other social link.",
      Icon: Link2,
    },
    { title: "SEO Settings", text: "Titles, descriptions and search appearance.", Icon: Globe2 },
    { title: "Integrations", text: "Email, CRM and external services.", Icon: Mail },
    { title: "Users & Permissions", text: "Team roles and access settings.", Icon: ShieldCheck },
    { title: "Chatbot Settings", text: "Assistant appearance and knowledge.", Icon: Bot },
    {
      title: "Backup & Maintenance",
      text: "PostgreSQL backup, recovery, and maintenance overview.",
      Icon: Database,
    },
  ];
  return (
    <>
      <div className="admin-page-heading">
        <div>
          <h1>Settings</h1>
          <p>Manage site settings, integrations and general configuration.</p>
        </div>
      </div>
      <div className="settings-grid">
        {cards.map((c) => (
          <button
            key={c.title}
            className="settings-card"
            onClick={() => {
              setSelected(c.title);
              setSaved(false);
            }}
          >
            <span>
              <c.Icon size={25} />
            </span>
            <div>
              <h2>{c.title}</h2>
              <p>{c.text}</p>
            </div>
            <ArrowUpRight size={17} />
          </button>
        ))}
      </div>
      <div className="settings-demo-panel">
        <ShieldCheck size={27} />
        <div>
          <h2>PostgreSQL &amp; RAG Active</h2>
          <p>
            CMS content, leads, and admin sessions persist in PostgreSQL. Published services, case
            studies, insights, and knowledge entries feed the AI RAG assistant automatically.
          </p>
        </div>
      </div>
      <Dialog.Root
        open={!!selected}
        onOpenChange={(v) => {
          if (!v) setSelected(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="modal-overlay" />
          <Dialog.Content className="modal-content settings-modal">
            <div className="modal-heading">
              <div>
                <Dialog.Title>{selected}</Dialog.Title>
                <Dialog.Description>Unity CMS configuration overview.</Dialog.Description>
              </div>
              <Dialog.Close className="icon-button" aria-label="Close settings">
                <X size={20} />
              </Dialog.Close>
            </div>
            {selected === "General Settings" ? (
              <form
                className="editor-form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await saveSiteSettings({
                    ...siteSettings,
                    companyName: company,
                    contactEmail: email,
                    phone,
                    address,
                    tagline,
                  });
                  if (ok) {
                    setSaved(true);
                    toast.success("General settings saved to PostgreSQL");
                  }
                }}
              >
                <div className="form-grid">
                  <label className="span-full">
                    Company Name
                    <input value={company} onChange={(e) => setCompany(e.target.value)} required />
                  </label>
                  <label className="span-full">
                    Contact Email
                    <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                      <input
                        value={email}
                        type="email"
                        onChange={(e) => {
                          setEmail(e.target.value);
                          setSaved(false);
                        }}
                        placeholder="hello@unitydatabasegroup.com"
                        style={{ flex: 1 }}
                      />
                      {email && (
                        <button
                          type="button"
                          className="button button-outline"
                          onClick={() => {
                            setEmail("");
                            setSaved(false);
                          }}
                          title="Remove contact email"
                        >
                          <Trash2 size={15} />
                          Remove
                        </button>
                      )}
                    </div>
                  </label>
                  <label className="span-full">
                    Phone
                    <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                      <input
                        value={phone}
                        onChange={(e) => {
                          setPhone(e.target.value);
                          setSaved(false);
                        }}
                        placeholder="(540) 555-0194"
                        style={{ flex: 1 }}
                      />
                      {phone && (
                        <button
                          type="button"
                          className="button button-outline"
                          onClick={() => {
                            setPhone("");
                            setSaved(false);
                          }}
                          title="Remove phone number"
                        >
                          <Trash2 size={15} />
                          Remove
                        </button>
                      )}
                    </div>
                  </label>
                  <label className="span-full">
                    Business Address
                    <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
                      <input
                        value={address}
                        onChange={(e) => {
                          setAddress(e.target.value);
                          setSaved(false);
                        }}
                        placeholder="2004 State Room Dr., Stafford, VA 22554"
                        style={{ flex: 1 }}
                      />
                      {address && (
                        <button
                          type="button"
                          className="button button-outline"
                          onClick={() => {
                            setAddress("");
                            setSaved(false);
                          }}
                          title="Remove business address"
                        >
                          <Trash2 size={15} />
                          Remove
                        </button>
                      )}
                    </div>
                  </label>
                  <label className="span-full">
                    Tagline / Slogan
                    <input value={tagline} onChange={(e) => setTagline(e.target.value)} required />
                  </label>
                </div>
                {saved && (
                  <p className="settings-saved">
                    <Check size={16} />
                    Settings saved to PostgreSQL and synced to the public website.
                  </p>
                )}
                <div className="modal-footer">
                  <button type="submit" className="button">
                    <Save size={15} />
                    Save Settings
                  </button>
                </div>
              </form>
            ) : selected === "Social Accounts" ? (
              <form
                className="editor-form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const cleaned = socialLinks
                    .map((s) => ({
                      label: s.label.trim(),
                      url: s.url.trim(),
                      icon: inferSocialIcon(s.label, s.icon),
                    }))
                    .filter((s) => s.label && s.url);
                  const ok = await saveSiteSettings({
                    ...siteSettings,
                    socialLinks: cleaned,
                  });
                  if (ok) {
                    setSaved(true);
                    toast.success("Social accounts updated");
                  }
                }}
              >
                <div className="form-grid">
                  {socialLinks.map((item, idx) => {
                    const iconKey = inferSocialIcon(item.label, item.icon);
                    return (
                      <div
                        key={idx}
                        className="span-full"
                        style={{
                          display: "flex",
                          gap: "0.5rem",
                          alignItems: "center",
                          flexWrap: "wrap",
                        }}
                      >
                        <span
                          className="social-circle"
                          style={{ flexShrink: 0 }}
                          title={`Icon: ${iconKey}`}
                        >
                          <SocialIcon label={item.label} icon={iconKey} />
                        </span>
                        <select
                          aria-label="Social icon"
                          value={iconKey}
                          onChange={(e) => {
                            const nextIcon = e.target.value;
                            const opt = SOCIAL_ICON_OPTIONS.find((o) => o.value === nextIcon);
                            const next = [...socialLinks];
                            next[idx] = {
                              ...item,
                              icon: nextIcon,
                              label: item.label.trim() ? item.label : (opt?.label ?? ""),
                            };
                            setSocialLinks(next);
                            setSaved(false);
                          }}
                          style={{ flex: "1 1 130px", minWidth: 0 }}
                        >
                          {SOCIAL_ICON_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <input
                          value={item.label}
                          onChange={(e) => {
                            const next = [...socialLinks];
                            next[idx] = { ...item, label: e.target.value };
                            setSocialLinks(next);
                            setSaved(false);
                          }}
                          placeholder="Label (e.g. Instagram)"
                          style={{ flex: "1 1 130px", minWidth: 0 }}
                          aria-label="Social platform name"
                        />
                        <input
                          type="url"
                          value={item.url}
                          onChange={(e) => {
                            const next = [...socialLinks];
                            next[idx] = { ...item, url: e.target.value };
                            setSocialLinks(next);
                            setSaved(false);
                          }}
                          placeholder="https://..."
                          style={{ flex: "2 1 180px", minWidth: 0 }}
                          aria-label="Social account URL"
                        />
                        <button
                          type="button"
                          className="button button-outline"
                          onClick={() => {
                            setSocialLinks(socialLinks.filter((_, i) => i !== idx));
                            setSaved(false);
                          }}
                          title={`Remove ${item.label || "social account"}`}
                        >
                          <Trash2 size={15} />
                          Remove
                        </button>
                      </div>
                    );
                  })}
                  {socialLinks.length === 0 && (
                    <p className="span-full demo-note">
                      No social accounts added. Click “Add Social Account” below to add one.
                    </p>
                  )}
                  <div className="span-full">
                    <button
                      type="button"
                      className="button button-outline"
                      onClick={() => {
                        setSocialLinks([
                          ...socialLinks,
                          { label: "Instagram", url: "", icon: "instagram" },
                        ]);
                        setSaved(false);
                      }}
                    >
                      <Plus size={15} />
                      Add Social Account
                    </button>
                  </div>
                </div>
                {saved && (
                  <p className="settings-saved">
                    <Check size={16} />
                    Social links saved and synced to the public website footer.
                  </p>
                )}
                <div className="modal-footer">
                  <button type="submit" className="button">
                    <Save size={15} />
                    Save Social Accounts
                  </button>
                </div>
              </form>
            ) : selected === "SEO Settings" ? (
              <form
                className="editor-form"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const ok = await saveSiteSettings({
                    ...siteSettings,
                    seoTitle,
                    seoDescription,
                  });
                  if (ok) {
                    setSaved(true);
                    toast.success("SEO settings saved to PostgreSQL");
                  }
                }}
              >
                <div className="form-grid">
                  <label className="span-full">
                    Default Site Title
                    <input
                      value={seoTitle}
                      onChange={(e) => setSeoTitle(e.target.value)}
                      required
                    />
                  </label>
                  <label className="span-full">
                    Default Meta Description
                    <textarea
                      rows={3}
                      value={seoDescription}
                      onChange={(e) => setSeoDescription(e.target.value)}
                      required
                    />
                  </label>
                </div>
                {saved && (
                  <p className="settings-saved">
                    <Check size={16} />
                    SEO settings saved to PostgreSQL.
                  </p>
                )}
                <div className="modal-footer">
                  <button type="submit" className="button">
                    <Save size={15} />
                    Save SEO Settings
                  </button>
                </div>
              </form>
            ) : selected === "Users & Permissions" || selected === "Chatbot Settings" ? (
              <div className="settings-modal-body">
                <p>
                  {selected === "Users & Permissions"
                    ? "Manage administrator accounts in Users & Roles. Authentication uses scrypt password hashes and revocable PostgreSQL sessions."
                    : "The RAG assistant retrieves published Services, Case Studies, Insights, and Chatbot Knowledge from PostgreSQL (using Gemini/OpenAI when configured, or local RAG fallback)."}
                </p>
                <Link
                  to="/admin/$section"
                  params={{ section: selected === "Users & Permissions" ? "users" : "knowledge" }}
                  className="button"
                  onClick={() => setSelected(null)}
                >
                  Manage {selected === "Users & Permissions" ? "Users" : "Knowledge"}{" "}
                  <ArrowUpRight size={15} />
                </Link>
              </div>
            ) : (
              <div className="settings-modal-body">
                <span className="settings-placeholder-icon">
                  <Settings2 size={35} />
                </span>
                <h2>{selected}</h2>
                <p>
                  {selected === "SEO Settings"
                    ? "Route metadata is configured per page in TanStack Router head() definitions."
                    : selected === "Integrations"
                      ? "PostgreSQL (Drizzle ORM) and Gemini/OpenAI RAG providers are configured via environment variables (.env)."
                      : "PostgreSQL persistence is active. Daily pg_dump backups and recovery scripts are located in scripts/backup-postgres.sh and docs/POSTGRES_VPS_GUIDE.md."}
                </p>
                <button className="button button-outline" onClick={() => setSelected(null)}>
                  Got It
                </button>
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <RedirectsPanel />
    </>
  );
}

function RagPlaygroundPanel() {
  const [query, setQuery] = useState("");
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{
    corpusCount: number;
    retrieved: { id: string; kind: string; title: string; url: string }[];
    reply: string;
    mode: string;
    sources: { title: string; url: string }[];
  } | null>(null);
  const [logs, setLogs] = useState<
    {
      id: string;
      query: string;
      mode: string;
      provider: string;
      sourcesCount: number;
      createdAt: string;
    }[]
  >([]);

  useEffect(() => {
    getChatLogsFn()
      .then((res) => setLogs(res.logs))
      .catch(() => {});
  }, []);

  return (
    <section
      className="dashboard-panel"
      style={{ marginTop: "20px", padding: "20px", display: "grid", gap: "14px" }}
    >
      <div>
        <h2 style={{ fontSize: "17px" }}>RAG Assistant Playground &amp; Monitoring</h2>
        <p style={{ fontSize: "12px" }}>
          Test queries against published PostgreSQL content, inspect retrieved source chunks, and
          monitor recent chat usage.
        </p>
      </div>
      <form
        style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!query.trim() || testing) return;
          setTesting(true);
          try {
            const res = await testRagQueryFn({ data: { query: query.trim() } });
            setResult(res);
            const updatedLogs = await getChatLogsFn().catch(() => null);
            if (updatedLogs) setLogs(updatedLogs.logs);
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Failed to run RAG test");
          } finally {
            setTesting(false);
          }
        }}
      >
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Ask a test question (e.g., How do you handle cloud migration?)..."
          style={{ flex: 1, padding: "9px 12px", fontSize: "12px" }}
        />
        <button type="submit" className="button" disabled={testing}>
          {testing ? "Testing..." : "Test RAG"}
        </button>
      </form>
      {result && (
        <div
          style={{
            padding: "12px",
            borderRadius: "8px",
            background: "var(--background)",
            border: "1px solid var(--border)",
            display: "grid",
            gap: "8px",
            fontSize: "12px",
          }}
        >
          <div>
            <strong>Mode:</strong> {result.mode} · <strong>Indexed Docs:</strong>{" "}
            {result.corpusCount}
          </div>
          <div>
            <strong>Reply:</strong> {result.reply}
          </div>
          <div>
            <strong>Retrieved Context:</strong>{" "}
            {result.retrieved.map((d) => `${d.kind}: ${d.title} (${d.url})`).join(" | ") || "None"}
          </div>
        </div>
      )}
      {logs.length > 0 && (
        <div>
          <strong style={{ fontSize: "12px" }}>Recent Chat Queries ({logs.length})</strong>
          <ul
            style={{
              listStyle: "none",
              padding: 0,
              margin: "8px 0 0",
              display: "grid",
              gap: "4px",
            }}
          >
            {logs.slice(0, 6).map((l) => (
              <li key={l.id} style={{ fontSize: "11px", color: "var(--muted-foreground)" }}>
                [{l.mode}/{l.provider}] “{l.query}” · {l.sourcesCount} citations ·{" "}
                {new Date(l.createdAt).toLocaleString()}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function PageBuilderPanel({ pages }: { pages: DemoRecord[] }) {
  const [selectedSlug, setSelectedSlug] = useState(pages[0]?.subtitle || "/");
  const [blocks, setBlocks] = useState<PageBlock[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!selectedSlug) return;
    listPageBlocksFn({ data: { pageSlug: selectedSlug } })
      .then((res) => setBlocks(res.blocks))
      .catch(() => {});
  }, [selectedSlug]);

  return (
    <section
      className="dashboard-panel"
      style={{ marginTop: "20px", padding: "20px", display: "grid", gap: "14px" }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <div>
          <h2 style={{ fontSize: "17px" }}>Visual Page Block Builder</h2>
          <p style={{ fontSize: "12px" }}>
            Add, reorder, and toggle approved sections for any public page route.
          </p>
        </div>
        <select
          aria-label="Select page route"
          value={selectedSlug}
          onChange={(e) => setSelectedSlug(e.target.value)}
          style={{ padding: "8px 10px", fontSize: "12px" }}
        >
          {pages.map((p) => (
            <option key={p.id} value={p.subtitle || "/"}>
              {p.title} ({p.subtitle || "/"})
            </option>
          ))}
        </select>
      </div>
      <PageBlockEditor blocks={blocks} onChange={setBlocks} />
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button
          type="button"
          className="button"
          disabled={saving}
          onClick={async () => {
            setSaving(true);
            try {
              const res = await savePageBlocksFn({ data: { pageSlug: selectedSlug, blocks } });
              setBlocks(res.blocks);
              toast.success(`Saved ${res.blocks.length} page blocks for ${selectedSlug}`);
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "Failed to save page blocks");
            } finally {
              setSaving(false);
            }
          }}
        >
          <Save size={15} /> {saving ? "Saving..." : "Save Page Blocks"}
        </button>
      </div>
    </section>
  );
}

function RedirectsPanel() {
  const [redirects, setRedirects] = useState<
    { id: string; fromPath: string; toPath: string; statusCode: number; enabled: boolean }[]
  >([]);
  const [fromPath, setFromPath] = useState("");
  const [toPath, setToPath] = useState("");
  const [statusCode, setStatusCode] = useState(301);

  useEffect(() => {
    listRedirectsFn()
      .then((res) => setRedirects(res.redirects))
      .catch(() => {});
  }, []);

  return (
    <section
      className="dashboard-panel"
      style={{ marginTop: "24px", padding: "20px", display: "grid", gap: "14px" }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "8px",
        }}
      >
        <div>
          <h2 style={{ fontSize: "17px" }}>SEO Redirects &amp; Sitemap</h2>
          <p style={{ fontSize: "12px" }}>
            Manage 301/302 URL redirects and verify your live{" "}
            <a href="/sitemap.xml" target="_blank" rel="noreferrer" className="text-link">
              /sitemap.xml
            </a>
            .
          </p>
        </div>
      </div>
      <form
        style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}
        onSubmit={async (e) => {
          e.preventDefault();
          if (!fromPath.trim() || !toPath.trim()) return;
          try {
            const res = await saveRedirectFn({
              data: { fromPath: fromPath.trim(), toPath: toPath.trim(), statusCode },
            });
            setRedirects(res.redirects);
            setFromPath("");
            setToPath("");
            toast.success("Redirect saved");
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Failed to save redirect");
          }
        }}
      >
        <input
          value={fromPath}
          onChange={(e) => setFromPath(e.target.value)}
          placeholder="/old-path"
          style={{ padding: "8px 10px", fontSize: "12px", flex: "1 1 140px", minWidth: 0 }}
        />
        <input
          value={toPath}
          onChange={(e) => setToPath(e.target.value)}
          placeholder="/new-path"
          style={{ padding: "8px 10px", fontSize: "12px", flex: "1 1 140px", minWidth: 0 }}
        />
        <select
          value={statusCode}
          onChange={(e) => setStatusCode(Number(e.target.value))}
          style={{ padding: "8px 10px", fontSize: "12px" }}
        >
          <option value={301}>301 Permanent</option>
          <option value={302}>302 Temporary</option>
        </select>
        <button type="submit" className="button">
          Add Redirect
        </button>
      </form>
      {redirects.length > 0 && (
        <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: "6px" }}>
          {redirects.map((r) => (
            <li
              key={r.id}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                fontSize: "12px",
                padding: "8px 10px",
                border: "1px solid var(--border)",
                borderRadius: "8px",
              }}
            >
              <span>
                <code>{r.fromPath}</code> → <code>{r.toPath}</code> ({r.statusCode})
              </span>
              <button
                type="button"
                className="table-action"
                aria-label={`Delete redirect ${r.fromPath}`}
                onClick={async () => {
                  const res = await deleteRedirectFn({ data: { id: r.id } });
                  setRedirects(res.redirects);
                  toast.success("Redirect deleted");
                }}
              >
                <Trash2 size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function AuditLogsPage() {
  const [logs, setLogs] = useState<
    {
      id: string;
      actorUserId: string | null;
      action: string;
      entityType: string;
      entityId: string;
      createdAt: string;
    }[]
  >([]);
  const [query, setQuery] = useState("");

  useEffect(() => {
    listAuditLogsFn({ data: query ? { query } : {} })
      .then((res) => setLogs(res.logs))
      .catch(() => {});
  }, [query]);

  return (
    <>
      <div className="admin-breadcrumb">
        <Link to="/admin">Workspace</Link>
        <span>/</span>
        <span>Audit Logs</span>
      </div>
      <div className="admin-page-heading">
        <div>
          <h1>Audit Logs</h1>
          <p>Security, authentication, and CMS mutation history in PostgreSQL.</p>
        </div>
        <label className="search-field">
          <Search size={15} />
          <input
            aria-label="Search audit logs"
            placeholder="Filter by action, entity, or ID..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead>
            <tr>
              <th>Timestamp</th>
              <th>Action</th>
              <th>Resource</th>
              <th>Record ID</th>
              <th>Actor</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.id}>
                <td>{new Date(l.createdAt).toLocaleString()}</td>
                <td>
                  <code>{l.action}</code>
                </td>
                <td>{l.entityType}</td>
                <td>{l.entityId || "—"}</td>
                <td>{l.actorUserId || "system"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function CertificatesManager() {
  const { collections, siteSettings, save, remove, saveSiteSettings } = useDemo();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [previewCert, setPreviewCert] = useState<DemoRecord | null>(null);
  const [editingTemplate, setEditingTemplate] = useState(false);
  const [issuingOpen, setIssuingOpen] = useState(false);
  const [editingCertId, setEditingCertId] = useState<string | null>(null);

  const [tpl, setTpl] = useState({
    ...DEFAULT_CERTIFICATE_TEMPLATE,
    ...(siteSettings.certificateTemplate ?? {}),
  });
  useEffect(() => {
    setTpl({
      ...DEFAULT_CERTIFICATE_TEMPLATE,
      ...(siteSettings.certificateTemplate ?? {}),
    });
  }, [siteSettings.certificateTemplate]);

  const [studentName, setStudentName] = useState("");
  const [studentEmail, setStudentEmail] = useState("");
  const [courseTitle, setCourseTitle] = useState(
    collections.trainings?.[0]?.title ?? "PostgreSQL High Availability & Performance Mastery",
  );
  const [certCode, setCertCode] = useState("");
  const [certDate, setCertDate] = useState("");
  const [certStatus, setCertStatus] = useState("Issued");

  const rows = collections.certificates ?? [];
  const statuses = ["All", "Issued", "Pending"];
  const visible = filterRecords(rows, query, statusFilter, "All");

  return (
    <>
      <div className="admin-page-heading">
        <div>
          <h1>Certificates &amp; Template</h1>
          <p>
            Customize your official course certificate design and issue or print certificates for
            learners who complete training courses.
          </p>
        </div>
        <div style={{ display: "flex", gap: "0.6rem", flexWrap: "wrap" }}>
          <button
            type="button"
            className="button button-outline"
            onClick={() => setEditingTemplate(true)}
          >
            <Pencil size={15} />
            Edit Certificate Template
          </button>
          <button
            type="button"
            className="button"
            onClick={() => {
              setEditingCertId(null);
              setStudentName("");
              setStudentEmail("");
              setCourseTitle(
                collections.trainings?.[0]?.title ??
                  "PostgreSQL High Availability & Performance Mastery",
              );
              setCertCode(`UDG-CERT-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`);
              setCertDate(
                new Date().toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                }),
              );
              setCertStatus("Issued");
              setIssuingOpen(true);
            }}
          >
            <Plus size={15} />
            Issue Certificate
          </button>
        </div>
      </div>

      <div className="admin-toolbar">
        <div className="filter-tabs">
          {statuses.map((s) => (
            <button
              key={s}
              className={statusFilter === s ? "active" : ""}
              onClick={() => setStatusFilter(s)}
            >
              {s} {s === "All" ? rows.length : rows.filter((r) => r.status === s).length}
            </button>
          ))}
        </div>
        <label className="search-field">
          <Search size={16} />
          <input
            aria-label="Search certificates"
            placeholder="Search by learner, email, course, or ID…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>

      <div className="admin-table-card">
        <table>
          <thead>
            <tr>
              <th>Learner</th>
              <th>Course</th>
              <th>Certificate ID</th>
              <th>Status</th>
              <th>Date</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((item) => (
              <tr key={item.id}>
                <td>
                  <strong>{item.title}</strong>
                  <small style={{ display: "block", opacity: 0.75 }}>{item.email}</small>
                </td>
                <td>{item.subtitle || "—"}</td>
                <td>
                  <code>{item.category || "—"}</code>
                </td>
                <td>
                  <span
                    className={`status-pill ${item.status === "Issued" ? "published" : "draft"}`}
                  >
                    {item.status}
                  </span>
                </td>
                <td>{item.date}</td>
                <td>
                  <div className="row-actions">
                    {item.status !== "Issued" && (
                      <button
                        type="button"
                        className="button"
                        style={{ padding: "0.35rem 0.7rem", fontSize: "0.8rem" }}
                        onClick={async () => {
                          await save("certificates", { ...item, status: "Issued" });
                          toast.success(`Issued certificate for ${item.title}`);
                        }}
                      >
                        <Check size={14} />
                        Issue
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon-button"
                      title="Edit certificate"
                      onClick={() => {
                        setEditingCertId(item.id);
                        setStudentName(item.title);
                        setStudentEmail(item.email);
                        setCourseTitle(item.subtitle || "");
                        setCertCode(item.category || "");
                        setCertDate(item.date || "");
                        setCertStatus(item.status || "Issued");
                        setIssuingOpen(true);
                      }}
                    >
                      <Pencil size={16} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      title="Preview & print certificate"
                      onClick={() => setPreviewCert(item)}
                    >
                      <Eye size={16} />
                    </button>
                    <button
                      type="button"
                      className="icon-button"
                      title="Delete certificate"
                      onClick={async () => {
                        await remove("certificates", item.id);
                        toast.success(`Removed certificate for ${item.title}`);
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={6} style={{ textAlign: "center", padding: "2rem" }}>
                  No certificates yet. Learners can request one on{" "}
                  <Link to="/training" className="text-link">
                    /training
                  </Link>{" "}
                  or you can click <strong>Issue Certificate</strong> above.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Dialog.Root open={editingTemplate} onOpenChange={setEditingTemplate}>
        <Dialog.Portal>
          <Dialog.Overlay className="modal-overlay" />
          <Dialog.Content className="modal-content settings-modal" style={{ maxWidth: "780px" }}>
            <div className="modal-heading">
              <div>
                <Dialog.Title>Edit Certificate Template</Dialog.Title>
                <Dialog.Description>
                  Customize the wording, organization, and signatory shown on all course
                  certificates.
                </Dialog.Description>
              </div>
              <Dialog.Close className="icon-button" aria-label="Close certificate template editor">
                <X size={20} />
              </Dialog.Close>
            </div>
            <form
              className="editor-form"
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await saveSiteSettings({
                  ...siteSettings,
                  certificateTemplate: tpl,
                });
                if (ok) {
                  toast.success("Certificate template saved");
                  setEditingTemplate(false);
                }
              }}
            >
              <div style={{ marginBottom: "1.25rem" }}>
                <CertificateCard
                  template={tpl}
                  recipientName="Alex Morgan"
                  courseTitle={
                    collections.trainings?.[0]?.title ??
                    "PostgreSQL High Availability & Performance Mastery"
                  }
                  certificateCode="UDG-CERT-2026-101"
                  issuedDate="Dec 20, 2026"
                />
              </div>
              <div className="form-grid">
                <label>
                  Certificate Title
                  <input
                    required
                    value={tpl.title}
                    onChange={(e) => setTpl({ ...tpl, title: e.target.value })}
                  />
                </label>
                <label>
                  Organization Name
                  <input
                    required
                    value={tpl.organizationName}
                    onChange={(e) => setTpl({ ...tpl, organizationName: e.target.value })}
                  />
                </label>
                <label>
                  Subtitle (above Name)
                  <input
                    required
                    value={tpl.subtitle}
                    onChange={(e) => setTpl({ ...tpl, subtitle: e.target.value })}
                  />
                </label>
                <label>
                  Badge / Seal Text
                  <input
                    required
                    value={tpl.sealText}
                    onChange={(e) => setTpl({ ...tpl, sealText: e.target.value })}
                  />
                </label>
                <label className="span-full">
                  Body Text
                  <input
                    required
                    value={tpl.bodyText}
                    onChange={(e) => setTpl({ ...tpl, bodyText: e.target.value })}
                  />
                </label>
                <label>
                  Left Signatory Name
                  <input
                    required
                    value={tpl.signatoryName}
                    onChange={(e) => setTpl({ ...tpl, signatoryName: e.target.value })}
                  />
                </label>
                <label>
                  Left Signatory Title
                  <input
                    required
                    value={tpl.signatoryTitle}
                    onChange={(e) => setTpl({ ...tpl, signatoryTitle: e.target.value })}
                  />
                </label>
                <label>
                  Right Signatory Name
                  <input
                    required
                    value={tpl.secondSignatoryName ?? ""}
                    onChange={(e) => setTpl({ ...tpl, secondSignatoryName: e.target.value })}
                  />
                </label>
                <label>
                  Right Signatory Title
                  <input
                    required
                    value={tpl.secondSignatoryTitle ?? ""}
                    onChange={(e) => setTpl({ ...tpl, secondSignatoryTitle: e.target.value })}
                  />
                </label>
              </div>
              <div className="modal-footer">
                <Dialog.Close asChild>
                  <button type="button" className="button button-outline">
                    Cancel
                  </button>
                </Dialog.Close>
                <button type="submit" className="button">
                  <Save size={15} />
                  Save Certificate Template
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root open={issuingOpen} onOpenChange={setIssuingOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="modal-overlay" />
          <Dialog.Content className="modal-content">
            <div className="modal-heading">
              <div>
                <Dialog.Title>
                  {editingCertId ? "Edit Course Certificate" : "Issue Course Certificate"}
                </Dialog.Title>
                <Dialog.Description>
                  {editingCertId
                    ? "Update participant name, course, date, ID, or status."
                    : "Create and immediately issue a verifiable certificate for a learner."}
                </Dialog.Description>
              </div>
              <Dialog.Close className="icon-button" aria-label="Close issue certificate modal">
                <X size={20} />
              </Dialog.Close>
            </div>
            <form
              className="editor-form"
              onSubmit={async (e) => {
                e.preventDefault();
                const existing = editingCertId
                  ? rows.find((r) => r.id === editingCertId)
                  : undefined;
                const item = record(editingCertId || `cert-${Date.now()}`, studentName.trim(), {
                  email: studentEmail.trim(),
                  subtitle: courseTitle.trim(),
                  category: certCode.trim() || `UDG-CERT-${Date.now()}`,
                  status: certStatus,
                  date:
                    certDate.trim() ||
                    new Date().toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    }),
                  content: existing?.content || "Issued directly from Unity Admin Training Portal.",
                });
                const ok = await save("certificates", item);
                if (ok) {
                  toast.success(
                    editingCertId
                      ? `Updated certificate for ${studentName.trim()}`
                      : `Issued certificate for ${studentName.trim()}`,
                  );
                  setIssuingOpen(false);
                }
              }}
            >
              <div className="form-grid">
                <label>
                  Participant Full Name *
                  <input
                    required
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="Rufus Stewart"
                  />
                </label>
                <label>
                  Participant Email *
                  <input
                    required
                    type="email"
                    value={studentEmail}
                    onChange={(e) => setStudentEmail(e.target.value)}
                    placeholder="alex@example.com"
                  />
                </label>
                <label className="span-full">
                  Course Name *
                  <input
                    list="training-course-options"
                    required
                    value={courseTitle}
                    onChange={(e) => setCourseTitle(e.target.value)}
                    placeholder="Course title"
                  />
                  <datalist id="training-course-options">
                    {(collections.trainings ?? []).map((c) => (
                      <option key={c.id} value={c.title} />
                    ))}
                  </datalist>
                </label>
                <label>
                  Certificate ID *
                  <input required value={certCode} onChange={(e) => setCertCode(e.target.value)} />
                </label>
                <label>
                  Issue Date *
                  <input
                    required
                    value={certDate}
                    onChange={(e) => setCertDate(e.target.value)}
                    placeholder="Dec 21, 2026"
                  />
                </label>
                <label className="span-full">
                  Status
                  <select value={certStatus} onChange={(e) => setCertStatus(e.target.value)}>
                    <option value="Issued">Issued</option>
                    <option value="Pending">Pending</option>
                  </select>
                </label>
              </div>
              <div className="modal-footer">
                <Dialog.Close asChild>
                  <button type="button" className="button button-outline">
                    Cancel
                  </button>
                </Dialog.Close>
                <button type="submit" className="button">
                  <Save size={15} />
                  {editingCertId ? "Save Certificate" : "Issue Certificate"}
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      <Dialog.Root
        open={!!previewCert}
        onOpenChange={(open) => {
          if (!open) setPreviewCert(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="modal-overlay" />
          <Dialog.Content className="modal-content" style={{ maxWidth: "740px" }}>
            <div className="modal-heading">
              <div>
                <Dialog.Title>Certificate Preview</Dialog.Title>
                <Dialog.Description>
                  {previewCert?.title} · {previewCert?.category}
                </Dialog.Description>
              </div>
              <Dialog.Close className="icon-button" aria-label="Close certificate preview">
                <X size={20} />
              </Dialog.Close>
            </div>
            {previewCert && (
              <div>
                <CertificateCard
                  template={siteSettings.certificateTemplate}
                  recipientName={previewCert.title}
                  courseTitle={previewCert.subtitle}
                  certificateCode={previewCert.category}
                  issuedDate={previewCert.date}
                />
                <div className="modal-footer" style={{ marginTop: "1.25rem" }}>
                  <button type="button" className="button" onClick={() => window.print()}>
                    Print / Save PDF
                  </button>
                  <Dialog.Close asChild>
                    <button type="button" className="button button-outline">
                      Close
                    </button>
                  </Dialog.Close>
                </div>
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
