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
} from "lucide-react";
import { toast } from "sonner";
import { useDemo } from "./demo-context";
import { type Collection, type DemoRecord, filterRecords, record } from "@/lib/demo-data";
import { ServiceIcon } from "./shared";
import { DemoImage, images } from "./media";
import { adminItems } from "./admin-shell";
const singular: Record<Collection, string> = {
  pages: "Page",
  services: "Service",
  testimonials: "Testimonial",
  partners: "Partner",
  "case-studies": "Case Study",
  "blog-posts": "Blog Post",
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
  "case-studies": "Create and manage your sample project stories.",
  "blog-posts": "Create, manage and share your insights.",
  media: "Manage images, videos and documents.",
  knowledge: "Manage the knowledge behind your demo assistant.",
  leads: "View and manage inquiries from your website.",
  users: "Manage your demonstration team members.",
};
export function ManagerPage({
  section,
  query,
  status,
  category,
  action,
  update,
}: {
  section: string;
  query: string;
  status: string;
  category: string;
  action?: string | undefined;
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
      "media",
      "knowledge",
      "leads",
      "users",
    ].includes(v);
  if (section === "settings") return <SettingsPage />;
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
  return (
    <CollectionManager
      key={section}
      collection={section}
      query={query}
      status={status}
      category={category}
      action={action}
      update={update}
    />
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
  const { collections, save, remove } = useDemo();
  const rows = collections[collection];
  const [editing, setEditing] = useState<DemoRecord | null>(null);
  const [preview, setPreview] = useState<DemoRecord | null>(null);
  const [deleting, setDeleting] = useState<DemoRecord | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const title = adminItems.find((i) => i.section === collection)?.title ?? collection;
  useEffect(() => {
    if (action === "new") setNewOpen(true);
  }, [action]);
  const tabs =
    collection === "leads"
      ? ["All", "New", "Contacted", "Qualified", "Closed"]
      : collection === "users"
        ? ["All", "Active", "Inactive"]
        : ["All", "Published", "Draft", "Archived"];
  const visible = filterRecords(rows, query, status, category);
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
        </div>
      </div>
      {collection === "media" && (
        <input
          ref={fileRef}
          className="hidden-file-input"
          type="file"
          aria-label="Upload media file"
          accept="image/*,video/*,.pdf"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (file.size > 10 * 1024 * 1024) {
              toast.error("Please use a file smaller than 10 MB for this demo.");
              return;
            }
            const reader = new FileReader();
            reader.onload = () => {
              save(
                "media",
                record(`media-${Date.now()}`, file.name, {
                  image: typeof reader.result === "string" ? reader.result : "",
                  subtitle: file.name,
                  category: file.type.startsWith("image/")
                    ? "Image"
                    : file.type.startsWith("video/")
                      ? "Video"
                      : "Document",
                }),
              );
              toast.success("Media added to this demo session");
            };
            reader.readAsDataURL(file);
            e.target.value = "";
          }}
        />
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
                <p>“{item.content}”</p>
              ) : collection !== "media" && collection !== "partners" ? (
                <p>{item.content}</p>
              ) : collection === "media" ? (
                <p>{item.category} · Session asset</p>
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
                    <td className="answer-cell">{item.content.slice(0, 75)}…</td>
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
            <span>Unity CMS · Demo content</span>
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
          ? "Platform cards demonstrate technology expertise. No verified partnership or certification is claimed."
          : collection === "users"
            ? "Roles and accounts are visual demo data only. They do not grant permissions or provide real authentication."
            : "All content shown is demonstration data. Changes are held in this session and reset on refresh."}
      </p>
      <EditorModal
        collection={collection}
        item={editing}
        open={newOpen || !!editing}
        onClose={closeEdit}
        onSave={(item) => {
          save(collection, item);
          closeEdit();
          toast.success(`${singular[collection]} saved in this demo session`);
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
              Remove “{deleting?.title}” from this demo session? This action cannot be undone until
              the demo is refreshed.
            </Dialog.Description>
            <div className="modal-footer">
              <button className="button button-outline" onClick={() => setDeleting(null)}>
                Cancel
              </button>
              <button
                className="button danger-button"
                onClick={() => {
                  if (deleting) remove(collection, deleting.id);
                  setDeleting(null);
                  toast.success("Item deleted from this demo");
                }}
              >
                Delete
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
  onSave: (item: DemoRecord) => void;
}) {
  const [draft, setDraft] = useState<DemoRecord>(record("", ""));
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
      setFormat([]);
      setChooseImage(false);
    }
  }, [item, open, collection]);
  const set = (key: keyof DemoRecord, value: string) => setDraft((d) => ({ ...d, [key]: value }));
  const hasImage = [
    "pages",
    "services",
    "testimonials",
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
                Update your demonstration {title.toLowerCase()}. Changes reset on refresh.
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
              onSave({
                ...draft,
                title: draft.title.trim(),
                id: draft.id || `${collection}-${Date.now()}`,
                date: new Date().toLocaleDateString("en-US"),
                ...(collection === "pages" && !draft.subtitle
                  ? { subtitle: "/" + draft.title.toLowerCase().replaceAll(" ", "-") }
                  : {}),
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
                    ? ["New", "Contacted", "Qualified", "Closed"]
                    : collection === "users"
                      ? ["Active", "Inactive"]
                      : ["Draft", "Published", "Archived"]
                  ).map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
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
              {collection !== "users" && collection !== "media" && (
                <label className="span-full">
                  {collection === "knowledge"
                    ? "Answer"
                    : collection === "testimonials"
                      ? "Testimonial"
                      : collection === "leads"
                        ? "Inquiry Message"
                        : "Main Content"}
                  {["pages", "blog-posts"].includes(collection) && (
                    <div className="editor-toolbar">
                      {[
                        { id: "bold", Icon: Bold, label: "Bold" },
                        { id: "italic", Icon: Italic, label: "Italic" },
                        { id: "underline", Icon: Underline, label: "Underline" },
                        { id: "list", Icon: List, label: "Insert bullet list" },
                        { id: "ordered", Icon: ListOrdered, label: "Insert numbered list" },
                        { id: "link", Icon: Link2, label: "Insert link" },
                      ].map((b) => (
                        <button
                          type="button"
                          key={b.id}
                          aria-label={b.label}
                          aria-pressed={format.includes(b.id)}
                          className={format.includes(b.id) ? "active" : ""}
                          onClick={() => {
                            if (b.id === "list" || b.id === "ordered" || b.id === "link")
                              set(
                                "content",
                                draft.content +
                                  (b.id === "list"
                                    ? "\n• List item"
                                    : b.id === "ordered"
                                      ? "\n1. List item"
                                      : "\n[Link text](https://example.com)"),
                              );
                            else {
                              setFormat((prev) =>
                                prev.includes(b.id)
                                  ? prev.filter((v) => v !== b.id)
                                  : [...prev, b.id],
                              );
                              set(
                                "content",
                                b.id === "bold"
                                  ? `**${draft.content}**`
                                  : b.id === "italic"
                                    ? `_${draft.content}_`
                                    : `<u>${draft.content}</u>`,
                              );
                            }
                          }}
                        >
                          <b.Icon size={15} />
                        </button>
                      ))}
                      <button
                        type="button"
                        aria-label="Insert image"
                        onClick={() => setChooseImage(!chooseImage)}
                      >
                        <ImagePlus size={16} />
                      </button>
                      <span>Demo text formatting</span>
                    </div>
                  )}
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
                    rows={collection === "pages" || collection === "blog-posts" ? 9 : 5}
                    value={draft.content}
                    onChange={(e) => set("content", e.target.value)}
                    placeholder="Write your content here…"
                    className={format.join(" ")}
                  />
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
                  <div>
                    {draft.image && <DemoImage name={draft.image} alt="Selected demo image" />}
                    <button
                      className="button button-outline"
                      type="button"
                      onClick={() => setChooseImage(!chooseImage)}
                    >
                      <ImagePlus size={16} />
                      Choose Image
                    </button>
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
                        if (collection === "pages" || collection === "blog-posts")
                          set("content", draft.content + `\n![${name}](${url})`);
                        setChooseImage(false);
                      }}
                    >
                      <img src={url} alt={name} width="160" height="100" />
                      <span>
                        {name === "office" ? "Enterprise Headquarters" : "Database & Cloud"}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="modal-footer">
              <span className="demo-note">Session-only demonstration</span>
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
                Sample content from your current demo session.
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
              <p className="preview-text">{item.content}</p>
              <small className="demo-note">Demonstration content · {item.date}</small>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
function SettingsPage() {
  const [selected, setSelected] = useState<string | null>(null);
  const [company, setCompany] = useState("Unity Database Group, LLC");
  const [email, setEmail] = useState("hello@unity.example");
  const [saved, setSaved] = useState(false);
  const cards = [
    { title: "General Settings", text: "Site title, logo and brand information.", Icon: Settings2 },
    { title: "SEO Settings", text: "Titles, descriptions and search appearance.", Icon: Globe2 },
    { title: "Integrations", text: "Email, CRM and external services.", Icon: Mail },
    { title: "Users & Permissions", text: "Team roles and access settings.", Icon: ShieldCheck },
    { title: "Chatbot Settings", text: "Assistant appearance and knowledge.", Icon: Bot },
    { title: "Backup & Maintenance", text: "Demo reset and maintenance overview.", Icon: Database },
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
          <h2>Designed for the next phase.</h2>
          <p>
            Production integrations, real accounts and security will be configured after client
            approval. Nothing on this screen connects to a live service.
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
                <Dialog.Description>Visual demonstration settings only.</Dialog.Description>
              </div>
              <Dialog.Close className="icon-button" aria-label="Close settings">
                <X size={20} />
              </Dialog.Close>
            </div>
            {selected === "General Settings" ? (
              <form
                className="editor-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  setSaved(true);
                  toast.success("General settings saved for this demonstration");
                }}
              >
                <div className="form-grid">
                  <label className="span-full">
                    Company Name
                    <input value={company} onChange={(e) => setCompany(e.target.value)} required />
                  </label>
                  <label className="span-full">
                    Contact Email
                    <input
                      value={email}
                      type="email"
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </label>
                  <label className="span-full">
                    Tagline
                    <input defaultValue="Optimize. Secure. Modernize." />
                  </label>
                </div>
                {saved && (
                  <p className="settings-saved">
                    <Check size={16} />
                    Demo settings saved. Public company details remain sample content.
                  </p>
                )}
                <div className="modal-footer">
                  <button type="submit" className="button">
                    <Save size={15} />
                    Save Demo Settings
                  </button>
                </div>
              </form>
            ) : selected === "Users & Permissions" || selected === "Chatbot Settings" ? (
              <div className="settings-modal-body">
                <p>
                  {selected === "Users & Permissions"
                    ? "Explore team roles in the Users & Roles screen. These are sample roles and do not control real access."
                    : "The assistant uses published questions and answers from Chatbot Knowledge. It does not make AI requests."}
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
                <h2>Reserved for Phase 2</h2>
                <p>
                  {selected === "SEO Settings"
                    ? "Search engine settings will be reviewed after client approval. No SEO services are configured."
                    : selected === "Integrations"
                      ? "No email, CRM, analytics or production services are connected. Integrations will be agreed with the client after approval."
                      : "This demonstration uses temporary session data. Refreshing the page restores sample content and resets the demo login. No production backups or maintenance tasks are configured."}
                </p>
                <button className="button button-outline" onClick={() => setSelected(null)}>
                  Got It
                </button>
              </div>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
