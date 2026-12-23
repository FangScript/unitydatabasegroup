import { useCallback, useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Globe2,
  GripVertical,
  History,
  Plus,
  RotateCcw,
  Save,
  Send,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  discardFooterDraftFn,
  discardNavigationDraftFn,
  getFooterEditorialFn,
  getNavigationEditorialFn,
  publishFooterFn,
  publishNavigationFn,
  restoreFooterRevisionFn,
  restoreNavigationRevisionFn,
  saveFooterDraftFn,
  saveNavigationDraftFn,
  type FooterConfig,
  type NavItemConfig,
} from "@/lib/site-structure-admin";
import { AdminButton, AdminCard, AdminSection, AdminStatusBadge } from "./admin-ui";
import { BuilderConflictDialog, BuilderSaveStatus } from "./builder-chrome";

type RevisionRow<T> = {
  id: string;
  version: number;
  createdAt: string;
  createdBy: string;
  snapshot: { data: T; version: number };
};

function GlobalScopeNotice({ label }: { label: string }) {
  return (
    <div
      role="status"
      style={{
        display: "flex",
        alignItems: "center",
        gap: "0.6rem",
        padding: "0.7rem 1rem",
        borderRadius: "10px",
        background: "#f5efff",
        border: "1px solid #d8b4fe",
        color: "#4c1d95",
        fontSize: "0.84rem",
        fontWeight: 500,
      }}
    >
      <Globe2 size={16} style={{ flexShrink: 0 }} />
      <span>
        <strong>Shared Global Element — {label}:</strong> Changes published here propagate across
        all applicable public website pages. Drafts remain private until published.
      </span>
    </div>
  );
}

export function GlobalNavigationEditor({
  embedded = false,
  onDirtyChange,
}: {
  embedded?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [items, setItems] = useState<NavItemConfig[]>([]);
  const [publishedItems, setPublishedItems] = useState<NavItemConfig[]>([]);
  const [draftVersion, setDraftVersion] = useState(1);
  const [publishedVersion, setPublishedVersion] = useState(1);
  const [revisions, setRevisions] = useState<RevisionRow<NavItemConfig[]>[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [showCompare, setShowCompare] = useState(false);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [conflict, setConflict] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const setDirtyBoth = useCallback(
    (v: boolean) => {
      setDirty(v);
      onDirtyChange?.(v);
    },
    [onDirtyChange],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setConflict(null);
    try {
      const res = await getNavigationEditorialFn();
      setItems([...res.draft.data].sort((a, b) => a.displayOrder - b.displayOrder));
      setPublishedItems([...res.published.data].sort((a, b) => a.displayOrder - b.displayOrder));
      setDraftVersion(res.draft.version);
      setPublishedVersion(res.published.version);
      setRevisions(res.revisions);
      setDirtyBoth(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load global navigation.");
    } finally {
      setLoading(false);
    }
  }, [setDirtyBoth]);

  useEffect(() => {
    void load();
  }, [load]);

  function mutate(updater: (prev: NavItemConfig[]) => NavItemConfig[]) {
    setItems((prev) => {
      const next = updater(prev);
      setDirtyBoth(true);
      setConflict(null);
      return next;
    });
  }

  function move(idx: number, dir: -1 | 1) {
    const nextIdx = idx + dir;
    mutate((prev) => {
      if (nextIdx < 0 || nextIdx >= prev.length) return prev;
      const copy = [...prev];
      const tmp = copy[idx]!;
      copy[idx] = copy[nextIdx]!;
      copy[nextIdx] = tmp;
      return copy.map((it, i) => ({ ...it, displayOrder: i + 1 }));
    });
  }

  async function handleSaveDraft() {
    setSaving(true);
    setConflict(null);
    try {
      const res = await saveNavigationDraftFn({
        data: { items, expectedVersion: draftVersion },
      });
      setDraftVersion(res.draft.version);
      setDirtyBoth(false);
      toast.success(`Saved navigation draft v${res.draft.version} (live site unchanged).`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Save draft failed.";
      if (/conflict|version/i.test(msg)) setConflict(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  async function handleDiscardDraft() {
    setSaving(true);
    setConflict(null);
    try {
      await discardNavigationDraftFn({ data: { expectedVersion: draftVersion } });
      await load();
      toast.success("Navigation draft discarded.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Discard failed.";
      if (/conflict|version/i.test(msg)) setConflict(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  async function handlePublishConfirmed() {
    setConfirmPublish(false);
    setSaving(true);
    setConflict(null);
    try {
      const saved = await saveNavigationDraftFn({
        data: { items, expectedVersion: draftVersion },
      });
      const res = await publishNavigationFn({
        data: { expectedVersion: saved.draft.version },
      });
      setDraftVersion(res.published.version);
      setPublishedVersion(res.published.version);
      setPublishedItems([...res.published.data].sort((a, b) => a.displayOrder - b.displayOrder));
      setDirtyBoth(false);
      toast.success(`Published global header v${res.published.version}.`);
      await load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Publish failed.";
      if (/conflict|version/i.test(msg)) setConflict(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  async function handleRestore(rev: RevisionRow<NavItemConfig[]>) {
    setSaving(true);
    setConflict(null);
    try {
      const res = await restoreNavigationRevisionFn({
        data: {
          items: rev.snapshot.data,
          expectedVersion: draftVersion,
          revisionVersion: rev.version,
        },
      });
      setItems([...res.draft.data].sort((a, b) => a.displayOrder - b.displayOrder));
      setDraftVersion(res.draft.version);
      setShowHistory(false);
      setDirtyBoth(false);
      toast.success(
        `Restored navigation revision v${rev.version} as draft v${res.draft.version} (live site unchanged).`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Restore failed.";
      if (/conflict|version/i.test(msg)) setConflict(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <AdminCard>
        <p style={{ margin: 0, color: "var(--admin-ink-soft)" }}>Loading global navigation…</p>
      </AdminCard>
    );
  }

  const visibleItems = items.filter((it) => it.visible);
  const headerItems = visibleItems.filter((it) => it.group === "header");
  const hasDraftDiff = JSON.stringify(items) !== JSON.stringify(publishedItems);

  return (
    <div style={{ display: "grid", gap: "1rem" }} data-embedded={embedded ? "true" : "false"}>
      <GlobalScopeNotice label="Header & Navigation" />

      {conflict && <BuilderConflictDialog message={conflict} onReload={() => void load()} />}

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "0.75rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
          <h2 style={{ margin: 0, fontSize: "1.08rem" }}>Global Header &amp; Navigation</h2>
          <BuilderSaveStatus
            dirty={dirty}
            draftVersion={draftVersion}
            publishedVersion={publishedVersion}
          />
          {hasDraftDiff && !dirty && (
            <AdminStatusBadge tone="warning">Unpublished draft</AdminStatusBadge>
          )}
        </div>
        <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
          <AdminButton type="button" variant="secondary" onClick={() => setShowCompare((v) => !v)}>
            Compare
          </AdminButton>
          <AdminButton type="button" variant="secondary" onClick={() => setShowHistory((v) => !v)}>
            <History size={14} /> History ({revisions.length})
          </AdminButton>
          <AdminButton
            type="button"
            variant="secondary"
            disabled={saving || (!dirty && !hasDraftDiff)}
            onClick={() => void handleDiscardDraft()}
          >
            <RotateCcw size={14} /> Discard
          </AdminButton>
          <AdminButton
            type="button"
            variant="secondary"
            disabled={saving}
            onClick={() => void handleSaveDraft()}
          >
            <Save size={14} /> Save Draft
          </AdminButton>
          <AdminButton type="button" disabled={saving} onClick={() => setConfirmPublish(true)}>
            <Send size={14} /> Publish
          </AdminButton>
        </div>
      </div>

      {confirmPublish && (
        <div
          role="dialog"
          aria-label="Confirm global navigation publish"
          style={{
            padding: "0.9rem 1rem",
            borderRadius: "10px",
            background: "#fffbeb",
            border: "1px solid #f59e0b",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "1rem",
            flexWrap: "wrap",
          }}
        >
          <span style={{ fontSize: "0.86rem", color: "#78350f" }}>
            <strong>Publish Global Header?</strong> This change affects all applicable public pages
            immediately.
          </span>
          <div style={{ display: "flex", gap: "0.45rem" }}>
            <AdminButton type="button" variant="secondary" onClick={() => setConfirmPublish(false)}>
              Cancel
            </AdminButton>
            <AdminButton
              type="button"
              disabled={saving}
              onClick={() => void handlePublishConfirmed()}
            >
              Confirm Publish
            </AdminButton>
          </div>
        </div>
      )}

      {showCompare && (
        <AdminSection title="Compare Draft vs Published">
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "1rem",
              fontSize: "0.82rem",
            }}
          >
            <div>
              <strong>Draft (v{draftVersion})</strong>
              <ul style={{ margin: "0.4rem 0 0", paddingLeft: "1.1rem" }}>
                {items.map((it) => (
                  <li key={it.id} style={{ opacity: it.visible ? 1 : 0.55 }}>
                    {it.label} → <code>{it.href}</code> ({it.group})
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <strong>Published (v{publishedVersion})</strong>
              <ul style={{ margin: "0.4rem 0 0", paddingLeft: "1.1rem" }}>
                {publishedItems.map((it) => (
                  <li key={it.id} style={{ opacity: it.visible ? 1 : 0.55 }}>
                    {it.label} → <code>{it.href}</code> ({it.group})
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </AdminSection>
      )}

      {showHistory && (
        <AdminSection title="Navigation Revision History (Restore creates a draft only)">
          {revisions.length === 0 ? (
            <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--admin-ink-soft)" }}>
              No published navigation revisions yet.
            </p>
          ) : (
            <div style={{ display: "grid", gap: "0.4rem" }}>
              {revisions.map((r) => (
                <div
                  key={r.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "0.5rem 0.75rem",
                    border: "1px solid var(--admin-border)",
                    borderRadius: "8px",
                    fontSize: "0.82rem",
                  }}
                >
                  <span>
                    <strong>v{r.version}</strong> · {new Date(r.createdAt).toLocaleString()} ·{" "}
                    {r.createdBy}
                  </span>
                  <AdminButton
                    type="button"
                    variant="secondary"
                    disabled={saving}
                    onClick={() => void handleRestore(r)}
                  >
                    Restore as Draft
                  </AdminButton>
                </div>
              ))}
            </div>
          )}
        </AdminSection>
      )}

      <AdminSection title="Live Header Draft Preview">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "1.25rem",
            flexWrap: "wrap",
            padding: "0.9rem 1.25rem",
            borderRadius: "10px",
            background: "#fcfaf6",
            border: "1px solid var(--admin-border)",
          }}
        >
          <span style={{ fontWeight: 700, color: "#3b0764", marginRight: "0.5rem" }}>Unity</span>
          {(headerItems.length > 0 ? headerItems : visibleItems).map((it) => (
            <span key={it.id} style={{ fontSize: "0.9rem", fontWeight: 500, color: "#2e1065" }}>
              {it.label}
            </span>
          ))}
          <span
            style={{
              marginLeft: "auto",
              padding: "0.42rem 0.9rem",
              borderRadius: "8px",
              background: "#5b21b6",
              color: "#ffffff",
              fontSize: "0.82rem",
              fontWeight: 600,
            }}
          >
            Talk to an Expert
          </span>
        </div>
      </AdminSection>

      <AdminSection title={`Menu Items (${items.length})`}>
        <div style={{ display: "grid", gap: "0.65rem" }}>
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <AdminButton
              type="button"
              variant="secondary"
              onClick={() =>
                mutate((prev) => [
                  ...prev,
                  {
                    id: `nav-${Date.now()}`,
                    label: "New Link",
                    href: "/",
                    visible: true,
                    displayOrder: prev.length + 1,
                    group: "header",
                  },
                ])
              }
            >
              <Plus size={15} /> Add Link
            </AdminButton>
          </div>
          {items.map((item, idx) => (
            <div
              key={item.id}
              style={{
                display: "grid",
                gridTemplateColumns: "auto 1.1fr 1.2fr 0.95fr auto auto",
                gap: "0.6rem",
                alignItems: "center",
                padding: "0.7rem 0.85rem",
                borderRadius: "10px",
                border: "1px solid var(--admin-border)",
                background: item.visible ? "#ffffff" : "#f9f6fd",
                opacity: item.visible ? 1 : 0.72,
              }}
            >
              <GripVertical size={15} style={{ color: "var(--admin-ink-soft)" }} />
              <input
                aria-label="Menu label"
                value={item.label}
                onChange={(e) =>
                  mutate((prev) =>
                    prev.map((x) => (x.id === item.id ? { ...x, label: e.target.value } : x)),
                  )
                }
              />
              <input
                aria-label="Menu URL"
                value={item.href}
                onChange={(e) =>
                  mutate((prev) =>
                    prev.map((x) => (x.id === item.id ? { ...x, href: e.target.value } : x)),
                  )
                }
              />
              <select
                aria-label="Menu group"
                value={item.group}
                onChange={(e) =>
                  mutate((prev) =>
                    prev.map((x) =>
                      x.id === item.id
                        ? { ...x, group: e.target.value as NavItemConfig["group"] }
                        : x,
                    ),
                  )
                }
              >
                <option value="header">Primary Header</option>
                <option value="mega-db">Mega: Database</option>
                <option value="mega-cloud">Mega: Cloud</option>
                <option value="mega-ai">Mega: AI &amp; Automation</option>
                <option value="mega-software">Mega: Software &amp; Apps</option>
                <option value="mega-growth">Mega: Growth &amp; Creative</option>
              </select>
              <AdminStatusBadge tone={item.visible ? "success" : "default"}>
                {item.visible ? "Visible" : "Hidden"}
              </AdminStatusBadge>
              <div style={{ display: "flex", gap: "0.2rem" }}>
                <AdminButton
                  type="button"
                  variant="ghost"
                  aria-label="Move up"
                  disabled={idx === 0}
                  onClick={() => move(idx, -1)}
                >
                  <ArrowUp size={15} />
                </AdminButton>
                <AdminButton
                  type="button"
                  variant="ghost"
                  aria-label="Move down"
                  disabled={idx === items.length - 1}
                  onClick={() => move(idx, 1)}
                >
                  <ArrowDown size={15} />
                </AdminButton>
                <AdminButton
                  type="button"
                  variant="ghost"
                  aria-label={item.visible ? "Hide link" : "Show link"}
                  onClick={() =>
                    mutate((prev) =>
                      prev.map((x) => (x.id === item.id ? { ...x, visible: !x.visible } : x)),
                    )
                  }
                >
                  {item.visible ? <Eye size={15} /> : <EyeOff size={15} />}
                </AdminButton>
                <AdminButton
                  type="button"
                  variant="ghost"
                  aria-label="Delete link"
                  onClick={() => mutate((prev) => prev.filter((x) => x.id !== item.id))}
                >
                  <Trash2 size={15} />
                </AdminButton>
              </div>
            </div>
          ))}
        </div>
      </AdminSection>
    </div>
  );
}

export function GlobalFooterEditor({
  embedded = false,
  onDirtyChange,
}: {
  embedded?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [config, setConfig] = useState<FooterConfig | null>(null);
  const [publishedConfig, setPublishedConfig] = useState<FooterConfig | null>(null);
  const [draftVersion, setDraftVersion] = useState(1);
  const [publishedVersion, setPublishedVersion] = useState(1);
  const [revisions, setRevisions] = useState<RevisionRow<FooterConfig>[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [showCompare, setShowCompare] = useState(false);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [conflict, setConflict] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  const setDirtyBoth = useCallback(
    (v: boolean) => {
      setDirty(v);
      onDirtyChange?.(v);
    },
    [onDirtyChange],
  );

  const load = useCallback(async () => {
    setConflict(null);
    try {
      const res = await getFooterEditorialFn();
      setConfig(res.draft.data);
      setPublishedConfig(res.published.data);
      setDraftVersion(res.draft.version);
      setPublishedVersion(res.published.version);
      setRevisions(res.revisions);
      setDirtyBoth(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load global footer.");
    }
  }, [setDirtyBoth]);

  useEffect(() => {
    void load();
  }, [load]);

  function patchConfig(patch: Partial<FooterConfig>) {
    setConfig((prev) => (prev ? { ...prev, ...patch } : prev));
    setDirtyBoth(true);
    setConflict(null);
  }

  async function handleSaveDraft() {
    if (!config) return;
    setSaving(true);
    setConflict(null);
    try {
      const res = await saveFooterDraftFn({
        data: { config, expectedVersion: draftVersion },
      });
      setDraftVersion(res.draft.version);
      setDirtyBoth(false);
      toast.success(`Saved footer draft v${res.draft.version} (live site unchanged).`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Save draft failed.";
      if (/conflict|version/i.test(msg)) setConflict(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  async function handleDiscardDraft() {
    setSaving(true);
    setConflict(null);
    try {
      await discardFooterDraftFn({ data: { expectedVersion: draftVersion } });
      await load();
      toast.success("Footer draft discarded.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Discard failed.";
      if (/conflict|version/i.test(msg)) setConflict(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  async function handlePublishConfirmed() {
    if (!config) return;
    setConfirmPublish(false);
    setSaving(true);
    setConflict(null);
    try {
      const saved = await saveFooterDraftFn({
        data: { config, expectedVersion: draftVersion },
      });
      const res = await publishFooterFn({
        data: { expectedVersion: saved.draft.version },
      });
      setDraftVersion(res.published.version);
      setPublishedVersion(res.published.version);
      setPublishedConfig(res.published.data);
      setDirtyBoth(false);
      toast.success(`Published global footer v${res.published.version}.`);
      await load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Publish failed.";
      if (/conflict|version/i.test(msg)) setConflict(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  async function handleRestore(rev: RevisionRow<FooterConfig>) {
    setSaving(true);
    setConflict(null);
    try {
      const res = await restoreFooterRevisionFn({
        data: {
          config: rev.snapshot.data,
          expectedVersion: draftVersion,
          revisionVersion: rev.version,
        },
      });
      setConfig(res.draft.data);
      setDraftVersion(res.draft.version);
      setShowHistory(false);
      setDirtyBoth(false);
      toast.success(
        `Restored footer revision v${rev.version} as draft v${res.draft.version} (live site unchanged).`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Restore failed.";
      if (/conflict|version/i.test(msg)) setConflict(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  if (!config) {
    return (
      <AdminCard>
        <p style={{ margin: 0, color: "var(--admin-ink-soft)" }}>Loading global footer…</p>
      </AdminCard>
    );
  }

  const hasDraftDiff = JSON.stringify(config) !== JSON.stringify(publishedConfig);

  return (
    <div style={{ display: "grid", gap: "1rem" }} data-embedded={embedded ? "true" : "false"}>
      <GlobalScopeNotice label="Global Footer" />

      {conflict && <BuilderConflictDialog message={conflict} onReload={() => void load()} />}

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "0.75rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
          <h2 style={{ margin: 0, fontSize: "1.08rem" }}>Global Footer Settings</h2>
          <BuilderSaveStatus
            dirty={dirty}
            draftVersion={draftVersion}
            publishedVersion={publishedVersion}
          />
          {hasDraftDiff && !dirty && (
            <AdminStatusBadge tone="warning">Unpublished draft</AdminStatusBadge>
          )}
        </div>
        <div style={{ display: "flex", gap: "0.45rem", flexWrap: "wrap" }}>
          <AdminButton type="button" variant="secondary" onClick={() => setShowCompare((v) => !v)}>
            Compare
          </AdminButton>
          <AdminButton type="button" variant="secondary" onClick={() => setShowHistory((v) => !v)}>
            <History size={14} /> History ({revisions.length})
          </AdminButton>
          <AdminButton
            type="button"
            variant="secondary"
            disabled={saving || (!dirty && !hasDraftDiff)}
            onClick={() => void handleDiscardDraft()}
          >
            <RotateCcw size={14} /> Discard
          </AdminButton>
          <AdminButton
            type="button"
            variant="secondary"
            disabled={saving}
            onClick={() => void handleSaveDraft()}
          >
            <Save size={14} /> Save Draft
          </AdminButton>
          <AdminButton type="button" disabled={saving} onClick={() => setConfirmPublish(true)}>
            <Send size={14} /> Publish
          </AdminButton>
        </div>
      </div>

      {confirmPublish && (
        <div
          role="dialog"
          aria-label="Confirm global footer publish"
          style={{
            padding: "0.9rem 1rem",
            borderRadius: "10px",
            background: "#fffbeb",
            border: "1px solid #f59e0b",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "1rem",
            flexWrap: "wrap",
          }}
        >
          <span style={{ fontSize: "0.86rem", color: "#78350f" }}>
            <strong>Publish Global Footer?</strong> This change affects all applicable public pages
            immediately.
          </span>
          <div style={{ display: "flex", gap: "0.45rem" }}>
            <AdminButton type="button" variant="secondary" onClick={() => setConfirmPublish(false)}>
              Cancel
            </AdminButton>
            <AdminButton
              type="button"
              disabled={saving}
              onClick={() => void handlePublishConfirmed()}
            >
              Confirm Publish
            </AdminButton>
          </div>
        </div>
      )}

      {showCompare && publishedConfig && (
        <AdminSection title="Compare Draft vs Published">
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr",
              gap: "1rem",
              fontSize: "0.82rem",
            }}
          >
            <div>
              <strong>Draft (v{draftVersion})</strong>
              <p style={{ margin: "0.35rem 0" }}>{config.companyDescription}</p>
              <div>
                {config.contactEmail} · {config.phone}
              </div>
              <div>{config.address}</div>
              <div>{config.copyright}</div>
            </div>
            <div>
              <strong>Published (v{publishedVersion})</strong>
              <p style={{ margin: "0.35rem 0" }}>{publishedConfig.companyDescription}</p>
              <div>
                {publishedConfig.contactEmail} · {publishedConfig.phone}
              </div>
              <div>{publishedConfig.address}</div>
              <div>{publishedConfig.copyright}</div>
            </div>
          </div>
        </AdminSection>
      )}

      {showHistory && (
        <AdminSection title="Footer Revision History (Restore creates a draft only)">
          {revisions.length === 0 ? (
            <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--admin-ink-soft)" }}>
              No published footer revisions yet.
            </p>
          ) : (
            <div style={{ display: "grid", gap: "0.4rem" }}>
              {revisions.map((r) => (
                <div
                  key={r.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "0.5rem 0.75rem",
                    border: "1px solid var(--admin-border)",
                    borderRadius: "8px",
                    fontSize: "0.82rem",
                  }}
                >
                  <span>
                    <strong>v{r.version}</strong> · {new Date(r.createdAt).toLocaleString()} ·{" "}
                    {r.createdBy}
                  </span>
                  <AdminButton
                    type="button"
                    variant="secondary"
                    disabled={saving}
                    onClick={() => void handleRestore(r)}
                  >
                    Restore as Draft
                  </AdminButton>
                </div>
              ))}
            </div>
          )}
        </AdminSection>
      )}

      <AdminSection title="Company Information">
        <label>
          Company Description
          <textarea
            rows={3}
            value={config.companyDescription}
            onChange={(e) => patchConfig({ companyDescription: e.target.value })}
            placeholder="Concise summary shown beneath the Unity logo in the footer."
          />
        </label>
      </AdminSection>

      <AdminSection title="Contact & Legal Details">
        <div className="admin-ui-grid-2">
          <label>
            Contact Email
            <input
              type="email"
              value={config.contactEmail}
              onChange={(e) => patchConfig({ contactEmail: e.target.value })}
              placeholder="info@unitydatabasegroup.com"
            />
          </label>
          <label>
            Telephone
            <input
              value={config.phone}
              onChange={(e) => patchConfig({ phone: e.target.value })}
              placeholder="(540) 555-0194"
            />
          </label>
          <label>
            Business Address
            <input
              value={config.address}
              onChange={(e) => patchConfig({ address: e.target.value })}
              placeholder="2004 State Room Dr., Stafford, VA 22554"
            />
          </label>
          <label>
            Copyright Notice
            <input
              value={config.copyright}
              onChange={(e) => patchConfig({ copyright: e.target.value })}
              placeholder="© 2026 Unity Database Group, LLC. All rights reserved."
            />
          </label>
        </div>
      </AdminSection>

      <AdminSection title="Live Footer Draft Preview">
        <div
          style={{
            padding: "1.25rem",
            borderRadius: "10px",
            background: "linear-gradient(135deg, #2e1065 0%, #4c1d95 100%)",
            color: "#f5f3ff",
            display: "grid",
            gap: "0.75rem",
          }}
        >
          <div style={{ fontWeight: 700, fontSize: "1.05rem" }}>Unity Database Group, LLC</div>
          <p style={{ margin: 0, fontSize: "0.86rem", opacity: 0.9, maxWidth: "560px" }}>
            {config.companyDescription}
          </p>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "1rem",
              fontSize: "0.8rem",
              opacity: 0.85,
            }}
          >
            {config.contactEmail && <span>{config.contactEmail}</span>}
            {config.phone && <span>{config.phone}</span>}
            {config.address && <span>{config.address}</span>}
          </div>
          <div
            style={{
              borderTop: "1px solid rgba(255,255,255,0.18)",
              paddingTop: "0.65rem",
              fontSize: "0.76rem",
              opacity: 0.78,
            }}
          >
            {config.copyright}
          </div>
        </div>
      </AdminSection>
    </div>
  );
}
