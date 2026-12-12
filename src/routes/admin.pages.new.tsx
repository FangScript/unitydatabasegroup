import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useDemo } from "@/components/unity/demo-context";
import { createBuilderPageFn, listBuilderTemplatesFn } from "@/lib/cms";

export const Route = createFileRoute("/admin/pages/new")({
  component: NewBuilderPageRoute,
});

function NewBuilderPageRoute() {
  const navigate = useNavigate();
  const { collections } = useDemo();
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [mode, setMode] = useState<"blank" | "template" | "duplicate">("template");
  const [templateId, setTemplateId] = useState("tpl-migration");
  const [duplicateId, setDuplicateId] = useState(collections.pages[0]?.id ?? "0");
  const [templates, setTemplates] = useState<Awaited<ReturnType<typeof listBuilderTemplatesFn>>>(
    [],
  );
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    void listBuilderTemplatesFn()
      .then(setTemplates)
      .catch(() => {});
  }, []);

  return (
    <div className="admin-panel" style={{ padding: "28px", maxWidth: "760px", margin: "0 auto" }}>
      <h1>Create New Page</h1>
      <p style={{ color: "var(--muted-foreground)", marginBottom: "20px" }}>
        Start from a blank canvas, choose a Unity template, or duplicate an existing page.
      </p>
      <form
        className="editor-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!title.trim()) return;
          setCreating(true);
          try {
            const targetSlug =
              slug.trim() ||
              `/${title
                .trim()
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, "-")}`;
            const res = await createBuilderPageFn({
              data: {
                title,
                slug: targetSlug,
                ...(mode === "template"
                  ? { templateId }
                  : mode === "blank"
                    ? { templateId: "tpl-blank" }
                    : { duplicateFromPageId: duplicateId }),
              },
            });
            toast.success("Page created — opening Visual Builder");
            await navigate({
              to: "/admin/pages/$pageId/builder",
              params: { pageId: res.pageId },
            });
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Failed to create page");
          } finally {
            setCreating(false);
          }
        }}
      >
        <div className="form-grid">
          <label>
            Page Title *
            <input
              required
              placeholder="e.g. Database Migration Consulting"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (!slug) {
                  setSlug(
                    "/" +
                      e.target.value
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, "-")
                        .replace(/^-|-$/g, ""),
                  );
                }
              }}
            />
          </label>
          <label>
            URL Slug *
            <input
              required
              placeholder="/database-migration-consulting"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
            />
          </label>
          <label className="span-full">
            Starting Point
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as "blank" | "template" | "duplicate")}
            >
              <option value="template">Choose a Predefined Template</option>
              <option value="blank">Start from Blank Canvas</option>
              <option value="duplicate">Duplicate an Existing Page</option>
            </select>
          </label>

          {mode === "template" && (
            <label className="span-full">
              Template
              <select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.category}) — {t.description}
                  </option>
                ))}
              </select>
            </label>
          )}

          {mode === "duplicate" && (
            <label className="span-full">
              Source Page
              <select value={duplicateId} onChange={(e) => setDuplicateId(e.target.value)}>
                {collections.pages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.subtitle})
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <div className="modal-footer" style={{ marginTop: "20px" }}>
          <button type="submit" className="button" disabled={creating}>
            {creating ? "Creating…" : "Create & Open Visual Builder"}
          </button>
        </div>
      </form>
    </div>
  );
}
