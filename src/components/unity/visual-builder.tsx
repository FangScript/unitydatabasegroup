import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useDraggable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import * as Dialog from "@radix-ui/react-dialog";
import { Link, useBlocker } from "@tanstack/react-router";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  ArrowLeft,
  Blocks,
  Check,
  Copy,
  Eye,
  Grid as GridIcon,
  Group,
  History,
  Layers,
  LayoutTemplate,
  Maximize2,
  Monitor,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Redo2,
  Save,
  Search,
  Settings,
  Smartphone,
  Tablet,
  Trash2,
  Undo2,
  Ungroup,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  deleteBuilderTemplateFn,
  deleteReusableBlockFn,
  getBuilderPageStateFn,
  publishBuilderPageFn,
  saveBuilderDraftFn,
  saveBuilderTemplateFn,
  saveReusableBlockFn,
  unpublishBuilderPageFn,
  updateBuilderPageSeoFn,
} from "@/lib/cms";
import {
  ELEMENT_REGISTRY,
  alignNodes,
  cloneNodeWithFreshIds,
  computeSnap,
  createNode,
  distributeNodes,
  duplicateNode,
  duplicateNodes,
  findNode,
  findParentId,
  groupNodes,
  haveSameParent,
  insertNode,
  moveNode,
  moveNodes,
  normalizeSelection,
  nudgeNodes,
  pasteNodes,
  removeNode,
  removeNodes,
  toggleNodeLock,
  ungroupNode,
  updateNodeAnimation,
  updateNodeLabel,
  updateNodeProps,
  updateNodeStyle,
  type AlignType,
  type RectBox,
  type SnapGuide,
} from "@/lib/builder/tree-ops";
import type {
  BuilderCategory,
  BuilderDocument,
  BuilderElementType,
  BuilderNode,
  StyleBlock,
  ViewportMode,
} from "@/lib/builder/types";
import { BuilderContentInspector, BuilderLayersPanel } from "./builder-inspector";
import { PageTreeRenderer, type ReusableBlockMap } from "./builder-renderer";
import { useDemo } from "./demo-context";
import { BuilderConflictDialog, BuilderScopeSelector, type BuilderScope } from "./builder-chrome";
import { MediaPicker } from "./media-picker";
import { GlobalFooterEditor, GlobalNavigationEditor } from "./site-structure-editors";

type BuilderState = Awaited<ReturnType<typeof getBuilderPageStateFn>>;
type InspectorTab = "content" | "style" | "motion" | "responsive";
type LibraryTab = "elements" | "layers" | "templates" | "reusable" | "revisions";

const LAYOUT_PREFS_KEY = "unity-builder-layout-v1";
const LEFT_DEFAULT = 260;
const LEFT_MIN = 200;
const LEFT_MAX = 450;
const RIGHT_DEFAULT = 320;
const RIGHT_MIN = 260;
const RIGHT_MAX = 500;
const CENTER_MIN = 500;

function readLayoutPrefs() {
  if (typeof window === "undefined") {
    return { leftWidth: LEFT_DEFAULT, rightWidth: RIGHT_DEFAULT, showLeft: true, showRight: true };
  }
  try {
    const raw = window.localStorage.getItem(LAYOUT_PREFS_KEY);
    if (!raw) throw new Error("none");
    const parsed = JSON.parse(raw) as Partial<{
      leftWidth: number;
      rightWidth: number;
      showLeft: boolean;
      showRight: boolean;
    }>;
    return {
      leftWidth: Math.min(LEFT_MAX, Math.max(LEFT_MIN, Number(parsed.leftWidth) || LEFT_DEFAULT)),
      rightWidth: Math.min(
        RIGHT_MAX,
        Math.max(RIGHT_MIN, Number(parsed.rightWidth) || RIGHT_DEFAULT),
      ),
      showLeft: parsed.showLeft ?? true,
      showRight: parsed.showRight ?? true,
    };
  } catch {
    return { leftWidth: LEFT_DEFAULT, rightWidth: RIGHT_DEFAULT, showLeft: true, showRight: true };
  }
}

const CATEGORY_LABELS: { id: BuilderCategory; label: string }[] = [
  { id: "layout", label: "Layout" },
  { id: "basic", label: "Basic Elements" },
  { id: "advanced", label: "Advanced" },
  { id: "unity", label: "Unity Components" },
  { id: "dynamic", label: "Dynamic Collections" },
];

function DraggablePaletteItem({
  type,
  label,
  description,
  onAdd,
}: {
  type: BuilderElementType;
  label: string;
  description: string;
  onAdd: () => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `palette:${type}`,
    data: { fromPalette: true, elementType: type },
  });

  return (
    <div
      ref={setNodeRef}
      className={`builder-palette-item ${isDragging ? "dragging" : ""}`}
      title={description}
    >
      <div
        className="builder-palette-drag"
        style={{ touchAction: "none", cursor: "grab" }}
        {...attributes}
        {...listeners}
        onClick={onAdd}
      >
        <strong>{label}</strong>
        <span>{description}</span>
      </div>
      <button
        type="button"
        className="builder-palette-add"
        aria-label={`Add ${label}`}
        onClick={onAdd}
      >
        <Plus size={14} />
      </button>
    </div>
  );
}

export function VisualBuilderStudio({ pageId }: { pageId: string }) {
  const { collections, uploadMedia } = useDemo();
  const [serverState, setServerState] = useState<BuilderState | null>(null);
  const [doc, setDoc] = useState<BuilderDocument>({ version: 1, pageId, children: [] });
  const [history, setHistory] = useState<BuilderDocument[]>([]);
  const [redoStack, setRedoStack] = useState<BuilderDocument[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selectedId = selectedIds[0] ?? null;
  const setSelectedId = (id: string | null) => setSelectedIds(id ? [id] : []);
  const [clipboard, setClipboard] = useState<BuilderNode[]>([]);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [snapGrid, setSnapGrid] = useState<number>(8);
  const [alignScope, setAlignScope] = useState<"selection" | "parent" | "canvas">("selection");
  const [marquee, setMarquee] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const [multiBbox, setMultiBbox] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const [viewport, setViewport] = useState<ViewportMode>("desktop");
  const [editScope, setEditScope] = useState<BuilderScope>("page");
  const [visitedScopes, setVisitedScopes] = useState<{ header: boolean; footer: boolean }>({
    header: false,
    footer: false,
  });
  const [headerDirty, setHeaderDirty] = useState(false);
  const [footerDirty, setFooterDirty] = useState(false);
  const [zoom, setZoom] = useState(100);
  const [fitScale, setFitScale] = useState(false);
  const [activeDragLabel, setActiveDragLabel] = useState<string | null>(null);
  const initialPrefs = useMemo(() => readLayoutPrefs(), []);
  const [showLeft, setShowLeft] = useState(initialPrefs.showLeft);
  const [showRight, setShowRight] = useState(initialPrefs.showRight);
  const [leftWidth, setLeftWidth] = useState(initialPrefs.leftWidth);
  const [rightWidth, setRightWidth] = useState(initialPrefs.rightWidth);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(
        LAYOUT_PREFS_KEY,
        JSON.stringify({ leftWidth, rightWidth, showLeft, showRight }),
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [leftWidth, rightWidth, showLeft, showRight]);
  const [stageWidth, setStageWidth] = useState(960);
  const [frameHeight, setFrameHeight] = useState(640);
  const stageRef = useRef<HTMLElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [libTab, setLibTab] = useState<LibraryTab>("elements");
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("content");
  const [search, setSearch] = useState("");
  const [draftVersion, setDraftVersion] = useState(1);
  const [saveStatus, setSaveStatus] = useState<"saved" | "unsaved" | "saving" | "error">("saved");
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [seoOpen, setSeoOpen] = useState(false);
  const [tplName, setTplName] = useState("");
  const [blockName, setBlockName] = useState("");
  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [seoForm, setSeoForm] = useState({
    title: "",
    slug: "",
    seoTitle: "",
    seoDescription: "",
    canonicalUrl: "",
    ogImage: "",
    robots: "index, follow",
  });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const load = async () => {
    try {
      const res = await getBuilderPageStateFn({ data: { pageId } });
      setServerState(res);
      setDoc(res.draftTree);
      setDraftVersion(res.draftVersion);
      setSaveStatus("saved");
      setConflictMessage(null);
      setSeoForm({
        title: res.page.title,
        slug: res.page.slug,
        seoTitle: res.page.seoTitle,
        seoDescription: res.page.seoDescription,
        canonicalUrl: res.page.canonicalUrl,
        ogImage: res.page.ogImage,
        robots: res.page.robots,
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load Visual Builder.");
    }
  };

  useEffect(() => {
    void load();
  }, [pageId]);

  const hasUnsavedChanges = saveStatus === "unsaved" || headerDirty || footerDirty;

  useEffect(() => {
    if (typeof window === "undefined" || !hasUnsavedChanges) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [hasUnsavedChanges]);

  useBlocker({
    shouldBlockFn: () => {
      if (!hasUnsavedChanges) return false;
      if (typeof window === "undefined") return false;
      return !window.confirm(
        "You have unsaved changes in the Visual Builder. Leave this page and discard unsaved edits?",
      );
    },
    enableBeforeUnload: false,
  });

  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl || typeof ResizeObserver === "undefined") return;
    const update = () => setStageWidth(stageEl.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(stageEl);
    return () => ro.disconnect();
  }, [serverState]);

  useEffect(() => {
    const frameEl = frameRef.current;
    if (!frameEl || typeof ResizeObserver === "undefined") return;
    const update = () => setFrameHeight(Math.max(520, frameEl.scrollHeight));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(frameEl);
    return () => ro.disconnect();
  }, [serverState, doc, viewport]);

  const startSidebarResize = (side: "left" | "right", e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const initial = side === "left" ? leftWidth : rightWidth;
    const vw = typeof window !== "undefined" ? window.innerWidth : 1440;
    const onMove = (ev: PointerEvent) => {
      const delta = ev.clientX - startX;
      if (side === "left") {
        const maxAllowed = Math.min(
          LEFT_MAX,
          Math.max(LEFT_MIN, vw - (showRight ? rightWidth : 0) - CENTER_MIN),
        );
        setLeftWidth(Math.min(maxAllowed, Math.max(LEFT_MIN, initial + delta)));
      } else {
        const maxAllowed = Math.min(
          RIGHT_MAX,
          Math.max(RIGHT_MIN, vw - (showLeft ? leftWidth : 0) - CENTER_MIN),
        );
        setRightWidth(Math.min(maxAllowed, Math.max(RIGHT_MIN, initial - delta)));
      }
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const handleResizerKeyDown = (side: "left" | "right", e: React.KeyboardEvent) => {
    if (e.key === "Home") {
      e.preventDefault();
      if (side === "left") setLeftWidth(LEFT_DEFAULT);
      else setRightWidth(RIGHT_DEFAULT);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      const step = e.key === "ArrowRight" ? 16 : -16;
      if (side === "left") {
        setLeftWidth((w) => Math.min(LEFT_MAX, Math.max(LEFT_MIN, w + step)));
      } else {
        setRightWidth((w) => Math.min(RIGHT_MAX, Math.max(RIGHT_MIN, w - step)));
      }
    }
  };

  const applyDoc = (next: BuilderDocument) => {
    setHistory((h) => [...h.slice(-29), doc]);
    setRedoStack([]);
    setDoc(next);
    setSaveStatus("unsaved");
  };

  const undo = () => {
    if (history.length === 0) return;
    const prev = history[history.length - 1]!;
    setHistory((h) => h.slice(0, -1));
    setRedoStack((r) => [...r, doc]);
    setDoc(prev);
    setSaveStatus("unsaved");
  };

  const redo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1]!;
    setRedoStack((r) => r.slice(0, -1));
    setHistory((h) => [...h.slice(-29), doc]);
    setDoc(next);
    setSaveStatus("unsaved");
  };

  const saveDraft = async (createRevision = false, revisionLabel?: string) => {
    setSaveStatus("saving");
    setConflictMessage(null);
    try {
      const res = await saveBuilderDraftFn({
        data: {
          pageId,
          tree: doc,
          expectedVersion: draftVersion,
          createRevision,
          ...(revisionLabel ? { revisionLabel } : {}),
        },
      });
      setDraftVersion(res.draftVersion);
      setServerState((s) =>
        s ? { ...s, revisions: res.revisions, draftVersion: res.draftVersion } : s,
      );
      setSaveStatus("saved");
      if (createRevision) toast.success("Draft & revision snapshot saved");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save draft";
      setSaveStatus("error");
      if (/conflict|version|stale/i.test(msg)) {
        setConflictMessage(msg);
      }
      toast.error(msg);
    }
  };

  // Debounced autosave
  useEffect(() => {
    if (saveStatus !== "unsaved") return;
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    autosaveTimer.current = setTimeout(() => {
      void saveDraft(false);
    }, 10000);
    return () => {
      if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    };
  }, [doc, saveStatus, draftVersion]);

  const selectedNode = useMemo(
    () => (selectedId ? findNode(doc.children, selectedId) : null),
    [doc.children, selectedId],
  );

  const reusableMap: ReusableBlockMap = useMemo(() => {
    const map: ReusableBlockMap = {};
    for (const b of serverState?.reusableBlocks ?? []) {
      map[b.id] = b.tree;
    }
    return map;
  }, [serverState?.reusableBlocks]);

  const addElementToSelection = (type: BuilderElementType) => {
    const newNode = createNode(type);
    const targetParent =
      selectedNode && ELEMENT_REGISTRY[selectedNode.type].isContainer
        ? selectedNode.id
        : selectedId
          ? (findParentId(doc.children, selectedId) ?? "root")
          : "root";
    const next = insertNode(doc, targetParent, newNode);
    applyDoc(next);
    setSelectedId(newNode.id);
  };

  const selectNode = (id: string, mods?: { ctrl?: boolean; shift?: boolean }) => {
    if (mods?.ctrl) {
      setSelectedIds((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : normalizeSelection(doc, [...prev, id]),
      );
    } else if (mods?.shift) {
      setSelectedIds((prev) => normalizeSelection(doc, [...prev, id]));
    } else {
      setSelectedIds([id]);
    }
  };

  const canGroup = selectedIds.length >= 2 && Boolean(haveSameParent(doc, selectedIds));
  const canUngroup =
    selectedIds.length === 1 && findNode(doc.children, selectedIds[0]!)?.type === "group";

  const handleGroup = () => {
    if (!canGroup) {
      toast.info("Select 2 or more sibling elements in the same container to group.");
      return;
    }
    const res = groupNodes(doc, selectedIds, "Group", viewport);
    if (res.groupId) {
      applyDoc(res.doc);
      setSelectedIds([res.groupId]);
      toast.success("Grouped selected elements");
    }
  };

  const handleUngroup = () => {
    if (!canUngroup) return;
    const res = ungroupNode(doc, selectedIds[0]!, viewport);
    applyDoc(res.doc);
    setSelectedIds(res.childIds);
    toast.success("Ungrouped elements");
  };

  const collectDomRects = (): RectBox[] => {
    const frameEl = frameRef.current;
    if (!frameEl) return [];
    const fRect = frameEl.getBoundingClientRect();
    const s = scale || 1;
    const nodes = Array.from(frameEl.querySelectorAll<HTMLElement>("[data-node-id]"));
    return nodes.map((el) => {
      const r = el.getBoundingClientRect();
      return {
        id: el.dataset["nodeId"]!,
        left: (r.left - fRect.left) / s,
        top: (r.top - fRect.top) / s,
        width: r.width / s,
        height: r.height / s,
      };
    });
  };

  const handleAlign = (alignment: AlignType) => {
    if (selectedIds.length === 0) return;
    const rects = collectDomRects();
    let bounds: { left: number; top: number; width: number; height: number } | undefined;
    if (alignScope === "canvas" && frameRef.current) {
      bounds = {
        left: 0,
        top: 0,
        width: frameRef.current.clientWidth,
        height: frameRef.current.clientHeight,
      };
    } else if (alignScope === "parent" && selectedId) {
      const pId = findParentId(doc.children, selectedId);
      if (pId && pId !== "root") {
        const pRect = rects.find((r) => r.id === pId);
        if (pRect) bounds = pRect;
      }
    }
    applyDoc(alignNodes(doc, selectedIds, viewport, alignment, rects, bounds));
  };

  const handleDistribute = (axis: "horizontal" | "vertical") => {
    if (selectedIds.length < 3) {
      toast.info("Select at least 3 elements to distribute evenly.");
      return;
    }
    applyDoc(distributeNodes(doc, selectedIds, viewport, axis, collectDomRects()));
  };

  const handleFreeDragPreview = (
    id: string,
    dx: number,
    dy: number,
    disableSnap: boolean,
  ): { dx: number; dy: number; guides: SnapGuide[] } => {
    const rects = collectDomRects();
    const me = rects.find((r) => r.id === id);
    if (!me) return { dx, dy, guides: [] };
    const candidates = rects.filter((r) => r.id !== id && !selectedIds.includes(r.id));
    const snapped = computeSnap(
      { left: me.left + dx, top: me.top + dy, width: me.width, height: me.height },
      candidates,
      snapGrid,
      6,
      disableSnap,
    );
    setSnapGuides(snapped.guides);
    return {
      dx: Math.round(snapped.left - me.left),
      dy: Math.round(snapped.top - me.top),
      guides: snapped.guides,
    };
  };

  const handleFreeDragCommit = (id: string, dx: number, dy: number) => {
    setSnapGuides([]);
    const targets = selectedIds.includes(id) ? selectedIds : [id];
    applyDoc(nudgeNodes(doc, targets, viewport, dx, dy));
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("[data-node-id], .builder-floating-bar")) return;
    const stageEl = stageRef.current;
    if (!stageEl) return;
    const sRect = stageEl.getBoundingClientRect();
    const startX = e.clientX - sRect.left + stageEl.scrollLeft;
    const startY = e.clientY - sRect.top + stageEl.scrollTop;
    let moved = false;
    let box = { left: startX, top: startY, width: 0, height: 0 };

    const onMove = (ev: PointerEvent) => {
      const curX = ev.clientX - sRect.left + stageEl.scrollLeft;
      const curY = ev.clientY - sRect.top + stageEl.scrollTop;
      if (!moved && Math.hypot(curX - startX, curY - startY) < 6) return;
      moved = true;
      box = {
        left: Math.min(startX, curX),
        top: Math.min(startY, curY),
        width: Math.abs(curX - startX),
        height: Math.abs(curY - startY),
      };
      setMarquee(box);
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setMarquee(null);
      if (!moved) {
        setSelectedIds([]);
        return;
      }
      const frameEl = frameRef.current;
      if (!frameEl) return;
      const fRect = frameEl.getBoundingClientRect();
      const selLeft = sRect.left + box.left - stageEl.scrollLeft;
      const selTop = sRect.top + box.top - stageEl.scrollTop;
      const selRight = selLeft + box.width;
      const selBottom = selTop + box.height;
      const hits: string[] = [];
      for (const el of Array.from(frameEl.querySelectorAll<HTMLElement>("[data-node-id]"))) {
        const r = el.getBoundingClientRect();
        const intersects =
          r.left < selRight && r.right > selLeft && r.top < selBottom && r.bottom > selTop;
        if (intersects && r.width < fRect.width * 0.98) {
          hits.push(el.dataset["nodeId"]!);
        }
      }
      setSelectedIds(normalizeSelection(doc, hits));
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const mod = e.ctrlKey || e.metaKey;
      if (e.key === "Escape") {
        if (target?.isContentEditable) target.blur();
        setSelectedIds([]);
        return;
      }
      if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (editScope === "page") {
          void saveDraft(false);
        }
        return;
      }
      if (mod && e.key.toLowerCase() === "g") {
        e.preventDefault();
        if (e.shiftKey) handleUngroup();
        else handleGroup();
        return;
      }
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && e.key.toLowerCase() === "a") {
        e.preventDefault();
        const pId = selectedId ? (findParentId(doc.children, selectedId) ?? "root") : "root";
        const siblings =
          pId === "root" ? doc.children : (findNode(doc.children, pId)?.children ?? []);
        setSelectedIds(siblings.map((s) => s.id));
        return;
      }
      if (mod && e.key.toLowerCase() === "c" && selectedIds.length > 0) {
        e.preventDefault();
        const copied = selectedIds
          .map((id) => findNode(doc.children, id))
          .filter((n): n is BuilderNode => Boolean(n));
        setClipboard(copied);
        toast.success(`Copied ${copied.length} element(s)`);
        return;
      }
      if (mod && e.key.toLowerCase() === "x" && selectedIds.length > 0) {
        e.preventDefault();
        const copied = selectedIds
          .map((id) => findNode(doc.children, id))
          .filter((n): n is BuilderNode => Boolean(n));
        setClipboard(copied);
        applyDoc(removeNodes(doc, selectedIds));
        setSelectedIds([]);
        return;
      }
      if (mod && e.key.toLowerCase() === "v" && clipboard.length > 0) {
        e.preventDefault();
        const targetParent =
          selectedNode && ELEMENT_REGISTRY[selectedNode.type].isContainer
            ? selectedNode.id
            : selectedId
              ? (findParentId(doc.children, selectedId) ?? "root")
              : "root";
        const res = pasteNodes(doc, targetParent, clipboard);
        applyDoc(res.doc);
        setSelectedIds(res.newIds);
        return;
      }
      if (mod && e.key.toLowerCase() === "d" && selectedIds.length > 0) {
        e.preventDefault();
        const res = duplicateNodes(doc, selectedIds);
        applyDoc(res.doc);
        setSelectedIds(res.newIds);
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && selectedIds.length > 0) {
        e.preventDefault();
        applyDoc(removeNodes(doc, selectedIds));
        setSelectedIds([]);
        return;
      }
      if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key) &&
        selectedIds.length > 0
      ) {
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        e.preventDefault();
        applyDoc(nudgeNodes(doc, selectedIds, viewport, dx, dy));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as
      | {
          fromPalette?: boolean;
          elementType?: BuilderElementType;
          nodeId?: string;
          nodeType?: BuilderElementType;
        }
      | undefined;
    if (data?.fromPalette && data.elementType) {
      setActiveDragLabel(ELEMENT_REGISTRY[data.elementType]?.label ?? data.elementType);
    } else if (data?.nodeType) {
      setActiveDragLabel(ELEMENT_REGISTRY[data.nodeType]?.label ?? data.nodeType);
    } else if (data?.nodeId) {
      const n = findNode(doc.children, data.nodeId);
      setActiveDragLabel(n ? n.label || ELEMENT_REGISTRY[n.type]?.label || n.type : "Element");
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDragLabel(null);
    const { active, over } = event;
    if (!over) return;
    const activeData = active.data.current as
      { fromPalette?: boolean; elementType?: BuilderElementType; nodeId?: string } | undefined;

    let targetParentId = "root";
    let targetIndex: number | undefined = undefined;
    const overId = String(over.id);

    if (overId.startsWith("container:")) {
      targetParentId = overId.slice("container:".length);
    } else {
      targetParentId = findParentId(doc.children, overId) ?? "root";
      const parentList =
        targetParentId === "root"
          ? doc.children
          : (findNode(doc.children, targetParentId)?.children ?? []);
      const idx = parentList.findIndex((n) => n.id === overId);
      if (idx >= 0) targetIndex = idx;
    }

    // Never nest dragged cards/elements inside a service-card group; reorder in its parent grid instead
    const resolvedParent =
      targetParentId === "root" ? null : findNode(doc.children, targetParentId);
    if (resolvedParent?.type === "group" && resolvedParent.props?.["variant"] === "service-card") {
      const cardId = resolvedParent.id;
      targetParentId = findParentId(doc.children, cardId) ?? "root";
      const parentList =
        targetParentId === "root"
          ? doc.children
          : (findNode(doc.children, targetParentId)?.children ?? []);
      const idx = parentList.findIndex((n) => n.id === cardId);
      if (idx >= 0) targetIndex = idx;
    }

    if (activeData?.fromPalette && activeData.elementType) {
      const created = createNode(activeData.elementType);
      applyDoc(insertNode(doc, targetParentId, created, targetIndex));
      setSelectedId(created.id);
      return;
    }

    if (activeData?.nodeId && activeData.nodeId !== overId) {
      if (selectedIds.includes(activeData.nodeId) && selectedIds.length > 1) {
        applyDoc(moveNodes(doc, selectedIds, targetParentId, targetIndex));
      } else {
        applyDoc(moveNode(doc, activeData.nodeId, targetParentId, targetIndex));
      }
    }
  };

  const moveStep = (id: string, dir: -1 | 1) => {
    const parentId = findParentId(doc.children, id) ?? "root";
    const siblings =
      parentId === "root" ? doc.children : (findNode(doc.children, parentId)?.children ?? []);
    const idx = siblings.findIndex((s) => s.id === id);
    const targetIdx = idx + dir;
    if (idx < 0 || targetIdx < 0 || targetIdx >= siblings.length) return;
    applyDoc(moveNode(doc, id, parentId, targetIdx));
  };

  const isFluidDesktop = viewport === "desktop" && !fitScale && zoom === 100;
  const targetWidthPx = viewport === "mobile" ? 390 : viewport === "tablet" ? 768 : 1280;
  const effectiveZoom = fitScale
    ? Math.min(100, Math.max(45, Math.floor(((stageWidth - 40) / targetWidthPx) * 100)))
    : zoom;
  const scale = effectiveZoom / 100;

  useEffect(() => {
    if (selectedIds.length < 2) {
      setMultiBbox(null);
      return;
    }
    const frameEl = frameRef.current;
    if (!frameEl) return;
    const fRect = frameEl.getBoundingClientRect();
    const s = isFluidDesktop ? 1 : scale || 1;
    const rects = selectedIds
      .map((id) => frameEl.querySelector<HTMLElement>(`[data-node-id="${id}"]`))
      .filter((el): el is HTMLElement => Boolean(el))
      .map((el) => {
        const r = el.getBoundingClientRect();
        return {
          left: (r.left - fRect.left) / s,
          top: (r.top - fRect.top) / s,
          right: (r.right - fRect.left) / s,
          bottom: (r.bottom - fRect.top) / s,
        };
      });
    if (rects.length < 2) {
      setMultiBbox(null);
      return;
    }
    const minL = Math.min(...rects.map((r) => r.left));
    const minT = Math.min(...rects.map((r) => r.top));
    const maxR = Math.max(...rects.map((r) => r.right));
    const maxB = Math.max(...rects.map((r) => r.bottom));
    setMultiBbox({ left: minL, top: minT, width: maxR - minL, height: maxB - minT });
  }, [selectedIds, doc, viewport, zoom, fitScale, leftWidth, rightWidth, isFluidDesktop, scale]);

  if (!serverState) {
    return (
      <div className="admin-panel" style={{ padding: "32px", textAlign: "center" }}>
        Loading Visual Website Builder…
      </div>
    );
  }

  return (
    <div className="builder-studio">
      {/* TOP TOOLBAR */}
      <header className="builder-topbar">
        <div className="builder-topbar-left">
          <Link
            to="/admin/$section"
            params={{ section: "pages" }}
            className="button button-outline"
            style={{ minHeight: "34px", padding: "6px 10px", fontSize: "11px" }}
          >
            <ArrowLeft size={14} /> Exit
          </Link>
          <div>
            <strong>{serverState.page.title}</strong>
            <span className="builder-meta-line">
              {serverState.page.slug} · {serverState.page.status} · v{draftVersion} ·{" "}
              <em>
                {saveStatus === "saving"
                  ? "Saving…"
                  : saveStatus === "unsaved"
                    ? "Unsaved changes"
                    : saveStatus === "error"
                      ? "Save failed"
                      : "Saved"}
              </em>
            </span>
          </div>
        </div>

        <div className="builder-topbar-center">
          <button
            type="button"
            className={`icon-button ${showLeft ? "active" : ""}`}
            onClick={() => setShowLeft((v) => !v)}
            aria-label={showLeft ? "Hide elements panel" : "Show elements panel"}
            title={showLeft ? "Hide elements panel" : "Show elements panel"}
          >
            {showLeft ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
          </button>
          <span className="builder-sep" />
          <button
            type="button"
            className="icon-button"
            onClick={undo}
            disabled={history.length === 0}
            aria-label="Undo"
            title="Undo"
          >
            <Undo2 size={16} />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={redo}
            disabled={redoStack.length === 0}
            aria-label="Redo"
            title="Redo"
          >
            <Redo2 size={16} />
          </button>
          <span className="builder-sep" />
          <button
            type="button"
            className={`icon-button ${snapGrid > 0 ? "active" : ""}`}
            onClick={() => setSnapGrid((g) => (g > 0 ? 0 : 8))}
            aria-label="Toggle 8px snap grid"
            title={snapGrid > 0 ? "Snap grid: 8px (Alt disables while dragging)" : "Snap grid: Off"}
          >
            <GridIcon size={15} />
          </button>
          <span className="builder-sep" />
          <BuilderScopeSelector
            scope={editScope}
            onChange={(next) => {
              if (next === editScope) return;
              const currentDirty =
                (editScope === "page" && saveStatus === "unsaved") ||
                (editScope === "header" && headerDirty) ||
                (editScope === "footer" && footerDirty);
              if (currentDirty) {
                toast.info(
                  `Unsaved edits in ${editScope === "page" ? "Page Content" : editScope === "header" ? "Global Header" : "Global Footer"} are preserved while switching scopes.`,
                );
              }
              setEditScope(next);
              if (next === "header") setVisitedScopes((p) => ({ ...p, header: true }));
              if (next === "footer") setVisitedScopes((p) => ({ ...p, footer: true }));
            }}
            dirtyScopes={{
              page: saveStatus === "unsaved",
              header: headerDirty,
              footer: footerDirty,
            }}
          />
          <span className="builder-sep" />
          <button
            type="button"
            className={`icon-button ${viewport === "desktop" ? "active" : ""}`}
            onClick={() => setViewport("desktop")}
            aria-label="Desktop preview"
            title="Desktop (1280px)"
          >
            <Monitor size={16} />
          </button>
          <button
            type="button"
            className={`icon-button ${viewport === "tablet" ? "active" : ""}`}
            onClick={() => setViewport("tablet")}
            aria-label="Tablet preview"
            title="Tablet (768px)"
          >
            <Tablet size={16} />
          </button>
          <button
            type="button"
            className={`icon-button ${viewport === "mobile" ? "active" : ""}`}
            onClick={() => setViewport("mobile")}
            aria-label="Mobile preview"
            title="Mobile (390px)"
          >
            <Smartphone size={16} />
          </button>
          <span className="builder-sep" />
          <button
            type="button"
            className={`icon-button ${fitScale ? "active" : ""}`}
            onClick={() => setFitScale((f) => !f)}
            aria-label="Fit canvas to screen"
            title={fitScale ? "Auto-fit enabled (click for manual zoom)" : "Fit canvas to screen"}
          >
            <Maximize2 size={15} />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={() => {
              setFitScale(false);
              setZoom(Math.max(40, effectiveZoom - 10));
            }}
            aria-label="Zoom out"
          >
            <ZoomOut size={15} />
          </button>
          <button
            type="button"
            className="builder-zoom-readout"
            onClick={() => {
              setFitScale(false);
              setZoom(100);
            }}
            title="Reset to 100%"
          >
            {effectiveZoom}%
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={() => {
              setFitScale(false);
              setZoom(Math.min(130, effectiveZoom + 10));
            }}
            aria-label="Zoom in"
          >
            <ZoomIn size={15} />
          </button>
          <span className="builder-sep" />
          <button
            type="button"
            className={`icon-button ${showRight ? "active" : ""}`}
            onClick={() => setShowRight((v) => !v)}
            aria-label={showRight ? "Hide inspector panel" : "Show inspector panel"}
            title={showRight ? "Hide inspector panel" : "Show inspector panel"}
          >
            {showRight ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
          </button>
        </div>

        <div className="builder-topbar-right">
          <button
            type="button"
            className="button button-outline"
            style={{ minHeight: "34px", padding: "6px 10px", fontSize: "11px" }}
            onClick={() => setSeoOpen(true)}
          >
            <Settings size={14} /> SEO & Page
          </button>
          <button
            type="button"
            className="button button-outline"
            style={{ minHeight: "34px", padding: "6px 10px", fontSize: "11px" }}
            onClick={() => void saveDraft(true, `Manual save v${draftVersion + 1}`)}
          >
            <Save size={14} /> Save Draft
          </button>
          <a
            href={`${serverState.page.slug}${serverState.page.slug.includes("?") ? "&" : "?"}preview=draft`}
            target="_blank"
            rel="noopener noreferrer"
            className="button button-outline"
            style={{ minHeight: "34px", padding: "6px 10px", fontSize: "11px" }}
          >
            <Eye size={14} /> Preview Draft
          </a>
          <a
            href={serverState.page.slug}
            target="_blank"
            rel="noopener noreferrer"
            className="button button-outline"
            style={{ minHeight: "34px", padding: "6px 10px", fontSize: "11px" }}
          >
            <Eye size={14} /> View Live
          </a>
          <button
            type="button"
            className="button"
            disabled={serverState?.page.slug === "/"}
            title={
              serverState?.page.slug === "/"
                ? "Live homepage (/) is published from Homepage Manager (/admin/website/homepage)."
                : "Publish page to live website"
            }
            style={{ minHeight: "34px", padding: "6px 14px", fontSize: "11px" }}
            onClick={async () => {
              if (serverState?.page.slug === "/") {
                toast.error(
                  "The live homepage (/) is published from Homepage Manager (/admin/website/homepage).",
                );
                return;
              }
              if (doc.children.length === 0) {
                toast.error("Cannot publish an empty page. Add at least one section first.");
                return;
              }
              try {
                const res = await publishBuilderPageFn({ data: { pageId, tree: doc } });
                setDraftVersion(res.draftVersion);
                setServerState((s) =>
                  s
                    ? {
                        ...s,
                        page: { ...s.page, status: "Published" },
                        revisions: res.revisions,
                      }
                    : s,
                );
                setSaveStatus("saved");
                toast.success("Page published to live website!");
              } catch (err) {
                const msg = err instanceof Error ? err.message : "Publish failed";
                if (/conflict|version|stale/i.test(msg)) {
                  setConflictMessage(msg);
                }
                toast.error(msg);
              }
            }}
          >
            <Check size={14} /> Publish
          </button>
        </div>
      </header>

      {conflictMessage && (
        <BuilderConflictDialog message={conflictMessage} onReload={() => void load()} />
      )}

      {serverState?.page.slug === "/" && (
        <div
          role="status"
          style={{
            background: "#fffbeb",
            borderBottom: "1px solid #fde68a",
            color: "#92400e",
            padding: "0.55rem 1.25rem",
            fontSize: "0.82rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "1rem",
            flexWrap: "wrap",
          }}
        >
          <span>
            <strong>Legacy Homepage Document (v{draftVersion}):</strong> The live homepage{" "}
            <code>/</code> is now powered by <strong>Homepage Manager</strong>. This builder tree is
            preserved for historical recovery and does not overwrite the live site.
          </span>
          <a
            href="/admin/pages/0/builder"
            style={{
              color: "#5b21b6",
              fontWeight: 700,
              textDecoration: "underline",
              whiteSpace: "nowrap",
            }}
          >
            Open Homepage Builder →
          </a>
        </div>
      )}

      {(visitedScopes.header || editScope === "header") && (
        <div
          style={{
            display: editScope === "header" ? "block" : "none",
            overflowY: "auto",
            padding: "1.25rem",
            background: "#f7f4fb",
            flex: 1,
          }}
        >
          <div style={{ maxWidth: "1080px", margin: "0 auto" }}>
            <GlobalNavigationEditor embedded onDirtyChange={setHeaderDirty} />
          </div>
        </div>
      )}
      {(visitedScopes.footer || editScope === "footer") && (
        <div
          style={{
            display: editScope === "footer" ? "block" : "none",
            overflowY: "auto",
            padding: "1.25rem",
            background: "#f7f4fb",
            flex: 1,
          }}
        >
          <div style={{ maxWidth: "1080px", margin: "0 auto" }}>
            <GlobalFooterEditor embedded onDirtyChange={setFooterDirty} />
          </div>
        </div>
      )}

      <div style={{ display: editScope === "page" ? "contents" : "none" }}>
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
        >
          <div className="builder-workspace">
            {/* LEFT SIDEBAR: ELEMENTS / TEMPLATES / REUSABLE / REVISIONS */}
            {showLeft && (
              <>
                <aside className="builder-sidebar-left" style={{ width: `${leftWidth}px` }}>
                  <div className="builder-left-tabs builder-left-tabs-5">
                    <button
                      type="button"
                      className={libTab === "elements" ? "active" : ""}
                      onClick={() => setLibTab("elements")}
                    >
                      <Plus size={13} /> Elements
                    </button>
                    <button
                      type="button"
                      className={libTab === "layers" ? "active" : ""}
                      onClick={() => setLibTab("layers")}
                    >
                      <Layers size={13} /> Layers
                    </button>
                    <button
                      type="button"
                      className={libTab === "templates" ? "active" : ""}
                      onClick={() => setLibTab("templates")}
                    >
                      <LayoutTemplate size={13} /> Templates
                    </button>
                    <button
                      type="button"
                      className={libTab === "reusable" ? "active" : ""}
                      onClick={() => setLibTab("reusable")}
                    >
                      <Blocks size={13} /> Blocks
                    </button>
                    <button
                      type="button"
                      className={libTab === "revisions" ? "active" : ""}
                      onClick={() => setLibTab("revisions")}
                    >
                      <History size={13} /> History
                    </button>
                  </div>

                  {libTab === "layers" && (
                    <BuilderLayersPanel
                      nodes={doc.children}
                      selectedId={selectedId}
                      selectedIds={selectedIds}
                      parentId={selectedId ? findParentId(doc.children, selectedId) : null}
                      canGroup={canGroup}
                      canUngroup={canUngroup}
                      onSelect={selectNode}
                      onRename={(id, label) => applyDoc(updateNodeLabel(doc, id, label))}
                      onToggleHidden={(id, hidden) =>
                        applyDoc(updateNodeStyle(doc, id, "desktop", { hidden }))
                      }
                      onToggleLock={(id) => applyDoc(toggleNodeLock(doc, id))}
                      onMoveStep={moveStep}
                      onDuplicate={(id) => applyDoc(duplicateNode(doc, id))}
                      onDelete={(id) => {
                        applyDoc(removeNode(doc, id));
                        setSelectedIds((prev) => prev.filter((x) => x !== id));
                      }}
                      onGroup={handleGroup}
                      onUngroup={handleUngroup}
                    />
                  )}

                  {libTab === "elements" && (
                    <div className="builder-left-body">
                      <label className="search-field" style={{ width: "100%" }}>
                        <Search size={14} />
                        <input
                          placeholder="Search elements…"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                        />
                      </label>
                      {CATEGORY_LABELS.map((cat) => {
                        const items = Object.values(ELEMENT_REGISTRY).filter(
                          (el) =>
                            el.category === cat.id &&
                            el.type !== "reusable-ref" &&
                            `${el.label} ${el.description}`
                              .toLowerCase()
                              .includes(search.toLowerCase()),
                        );
                        if (items.length === 0) return null;
                        return (
                          <div key={cat.id} className="builder-cat-group">
                            <strong>{cat.label}</strong>
                            <div className="builder-palette-grid">
                              {items.map((el) => (
                                <DraggablePaletteItem
                                  key={el.type}
                                  type={el.type}
                                  label={el.label}
                                  description={el.description}
                                  onAdd={() => addElementToSelection(el.type)}
                                />
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {libTab === "templates" && (
                    <div className="builder-left-body">
                      <div style={{ display: "grid", gap: "8px" }}>
                        <input
                          placeholder="Save current page as template…"
                          value={tplName}
                          onChange={(e) => setTplName(e.target.value)}
                        />
                        <button
                          type="button"
                          className="button"
                          onClick={async () => {
                            if (!tplName.trim()) return;
                            await saveBuilderTemplateFn({
                              data: {
                                name: tplName,
                                category: "Custom",
                                description: `Saved from ${serverState.page.title}`,
                                tree: doc,
                              },
                            });
                            setTplName("");
                            toast.success("Template saved");
                            await load();
                          }}
                        >
                          Save as Template
                        </button>
                      </div>
                      {serverState.templates.map((tpl) => (
                        <div key={tpl.id} className="builder-library-card">
                          <strong>{tpl.name}</strong>
                          <p>{tpl.description}</p>
                          <div style={{ display: "flex", gap: "6px" }}>
                            <button
                              type="button"
                              className="button button-outline"
                              style={{ padding: "4px 8px", fontSize: "11px", minHeight: "auto" }}
                              onClick={() => {
                                applyDoc({
                                  ...tpl.tree,
                                  pageId,
                                  children: tpl.tree.children.map(cloneNodeWithFreshIds),
                                });
                                toast.success(`Applied "${tpl.name}" template`);
                              }}
                            >
                              Apply
                            </button>
                            {!tpl.isSystem && (
                              <button
                                type="button"
                                className="table-action"
                                aria-label={`Delete ${tpl.name}`}
                                onClick={async () => {
                                  await deleteBuilderTemplateFn({ data: { id: tpl.id } });
                                  await load();
                                }}
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {libTab === "reusable" && (
                    <div className="builder-left-body">
                      {selectedNode && (
                        <div style={{ display: "grid", gap: "6px" }}>
                          <input
                            placeholder={`Save "${selectedNode.label || selectedNode.type}" as reusable…`}
                            value={blockName}
                            onChange={(e) => setBlockName(e.target.value)}
                          />
                          <button
                            type="button"
                            className="button"
                            onClick={async () => {
                              if (!blockName.trim()) return;
                              await saveReusableBlockFn({
                                data: {
                                  name: blockName,
                                  category: "Section",
                                  tree: selectedNode,
                                },
                              });
                              setBlockName("");
                              toast.success("Reusable block saved");
                              await load();
                            }}
                          >
                            Save Selected Block
                          </button>
                        </div>
                      )}
                      {serverState.reusableBlocks.map((blk) => (
                        <div key={blk.id} className="builder-library-card">
                          <strong>{blk.name}</strong>
                          <div
                            style={{
                              display: "flex",
                              gap: "6px",
                              flexWrap: "wrap",
                              marginTop: "6px",
                            }}
                          >
                            <button
                              type="button"
                              className="button button-outline"
                              style={{ padding: "4px 8px", fontSize: "10px", minHeight: "auto" }}
                              onClick={() => {
                                const linked = createNode("reusable-ref", {
                                  label: `Linked: ${blk.name}`,
                                  props: { blockId: blk.id, blockName: blk.name },
                                });
                                applyDoc(insertNode(doc, "root", linked));
                              }}
                            >
                              Insert Linked
                            </button>
                            <button
                              type="button"
                              className="button button-outline"
                              style={{ padding: "4px 8px", fontSize: "10px", minHeight: "auto" }}
                              onClick={() => {
                                applyDoc(insertNode(doc, "root", cloneNodeWithFreshIds(blk.tree)));
                              }}
                            >
                              Insert Copy
                            </button>
                            <button
                              type="button"
                              className="table-action"
                              onClick={async () => {
                                await deleteReusableBlockFn({ data: { id: blk.id } });
                                await load();
                              }}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      ))}
                      {serverState.reusableBlocks.length === 0 && (
                        <p style={{ fontSize: "11px", color: "var(--muted-foreground)" }}>
                          Select any element on the canvas to save it as a reusable block.
                        </p>
                      )}
                    </div>
                  )}

                  {libTab === "revisions" && (
                    <div className="builder-left-body">
                      {serverState.page.status === "Published" && (
                        <button
                          type="button"
                          className="button button-outline"
                          onClick={async () => {
                            await unpublishBuilderPageFn({ data: { pageId } });
                            toast.success("Page unpublished to Draft");
                            await load();
                          }}
                        >
                          Unpublish Page
                        </button>
                      )}
                      {serverState.revisions.map((rev) => (
                        <div key={rev.id} className="builder-library-card">
                          <strong>{rev.label || `v${rev.version}`}</strong>
                          <p>{new Date(rev.createdAt).toLocaleString()}</p>
                          <button
                            type="button"
                            className="button button-outline"
                            style={{ padding: "4px 8px", fontSize: "11px", minHeight: "auto" }}
                            onClick={() => {
                              applyDoc(rev.tree);
                              toast.success(`Loaded ${rev.label || `v${rev.version}`} into draft`);
                            }}
                          >
                            Restore Revision
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </aside>
                <div
                  className="builder-resizer"
                  role="separator"
                  tabIndex={0}
                  aria-orientation="vertical"
                  aria-label="Resize elements panel"
                  aria-valuenow={leftWidth}
                  aria-valuemin={LEFT_MIN}
                  aria-valuemax={LEFT_MAX}
                  title="Drag to resize · Double-click to reset"
                  onPointerDown={(e) => startSidebarResize("left", e)}
                  onDoubleClick={() => setLeftWidth(LEFT_DEFAULT)}
                  onKeyDown={(e) => handleResizerKeyDown("left", e)}
                />
              </>
            )}

            {/* CENTER LIVE CANVAS */}
            <main
              ref={stageRef}
              className="builder-canvas-stage"
              style={{ position: "relative" }}
              onPointerDown={handleStagePointerDown}
            >
              {(selectedIds.length >= 2 || canUngroup) && (
                <div className="builder-floating-bar" onClick={(e) => e.stopPropagation()}>
                  <span className="builder-floating-count">{selectedIds.length} selected</span>
                  <select
                    aria-label="Alignment relative to"
                    value={alignScope}
                    onChange={(e) =>
                      setAlignScope(e.target.value as "selection" | "parent" | "canvas")
                    }
                    className="builder-floating-select"
                  >
                    <option value="selection">Rel: Selection</option>
                    <option value="parent">Rel: Parent</option>
                    <option value="canvas">Rel: Canvas</option>
                  </select>
                  <button
                    type="button"
                    className="table-action"
                    title="Align Left"
                    onClick={() => handleAlign("left")}
                  >
                    <AlignStartVertical size={13} />
                  </button>
                  <button
                    type="button"
                    className="table-action"
                    title="Align Horizontal Center"
                    onClick={() => handleAlign("center")}
                  >
                    <AlignCenterVertical size={13} />
                  </button>
                  <button
                    type="button"
                    className="table-action"
                    title="Align Right"
                    onClick={() => handleAlign("right")}
                  >
                    <AlignEndVertical size={13} />
                  </button>
                  <button
                    type="button"
                    className="table-action"
                    title="Align Top"
                    onClick={() => handleAlign("top")}
                  >
                    <AlignStartHorizontal size={13} />
                  </button>
                  <button
                    type="button"
                    className="table-action"
                    title="Align Vertical Middle"
                    onClick={() => handleAlign("middle")}
                  >
                    <AlignCenterHorizontal size={13} />
                  </button>
                  <button
                    type="button"
                    className="table-action"
                    title="Align Bottom"
                    onClick={() => handleAlign("bottom")}
                  >
                    <AlignEndHorizontal size={13} />
                  </button>
                  <span className="builder-sep" />
                  <button
                    type="button"
                    className="table-action"
                    title={
                      selectedIds.length < 3
                        ? "Select at least 3 elements to distribute horizontally"
                        : "Distribute Horizontally"
                    }
                    disabled={selectedIds.length < 3}
                    onClick={() => handleDistribute("horizontal")}
                  >
                    <AlignHorizontalDistributeCenter size={13} />
                  </button>
                  <button
                    type="button"
                    className="table-action"
                    title={
                      selectedIds.length < 3
                        ? "Select at least 3 elements to distribute vertically"
                        : "Distribute Vertically"
                    }
                    disabled={selectedIds.length < 3}
                    onClick={() => handleDistribute("vertical")}
                  >
                    <AlignVerticalDistributeCenter size={13} />
                  </button>
                  <span className="builder-sep" />
                  <button
                    type="button"
                    className="builder-mini-btn"
                    disabled={!canGroup}
                    title={
                      canGroup
                        ? "Group selected (Ctrl+G)"
                        : "Select 2+ sibling elements in the same container to group"
                    }
                    onClick={handleGroup}
                  >
                    <Group size={12} /> Group
                  </button>
                  {canUngroup && (
                    <button
                      type="button"
                      className="builder-mini-btn"
                      title="Ungroup (Ctrl+Shift+G)"
                      onClick={handleUngroup}
                    >
                      <Ungroup size={12} /> Ungroup
                    </button>
                  )}
                  <button
                    type="button"
                    className="table-action"
                    title="Duplicate selected (Ctrl+D)"
                    onClick={() => {
                      const res = duplicateNodes(doc, selectedIds);
                      applyDoc(res.doc);
                      setSelectedIds(res.newIds);
                    }}
                  >
                    <Copy size={13} />
                  </button>
                  <button
                    type="button"
                    className="table-action"
                    title="Delete selected (Del)"
                    onClick={() => {
                      applyDoc(removeNodes(doc, selectedIds));
                      setSelectedIds([]);
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              )}

              {marquee && (
                <div
                  className="builder-marquee-box"
                  style={{
                    left: marquee.left,
                    top: marquee.top,
                    width: marquee.width,
                    height: marquee.height,
                  }}
                />
              )}

              <div
                className="builder-canvas-scaler"
                style={
                  isFluidDesktop
                    ? { width: "100%" }
                    : {
                        width: `${Math.round(targetWidthPx * scale)}px`,
                        height: `${Math.max(520, Math.ceil(frameHeight * scale))}px`,
                      }
                }
              >
                <div
                  ref={frameRef}
                  className={`builder-canvas-frame viewport-${viewport}`}
                  style={
                    isFluidDesktop
                      ? { width: "100%", position: "relative" }
                      : {
                          width: `${targetWidthPx}px`,
                          transform: `scale(${scale})`,
                          transformOrigin: "top left",
                          position: "relative",
                        }
                  }
                >
                  {snapGuides.map((g, i) => (
                    <div
                      key={i}
                      className={`builder-snap-guide ${g.axis === "x" ? "vertical" : "horizontal"}`}
                      style={g.axis === "x" ? { left: `${g.pos}px` } : { top: `${g.pos}px` }}
                    />
                  ))}
                  {multiBbox && (
                    <div
                      className="builder-multi-bbox"
                      style={{
                        left: `${multiBbox.left}px`,
                        top: `${multiBbox.top}px`,
                        width: `${multiBbox.width}px`,
                        height: `${multiBbox.height}px`,
                      }}
                    >
                      <span>{selectedIds.length} selected</span>
                    </div>
                  )}
                  <PageTreeRenderer
                    doc={doc}
                    reusableMap={reusableMap}
                    editor={{
                      viewport,
                      scale: isFluidDesktop ? 1 : scale,
                      selectedId,
                      selectedIds,
                      onSelect: selectNode,
                      onDelete: (id) => {
                        applyDoc(removeNode(doc, id));
                        setSelectedIds((prev) => prev.filter((x) => x !== id));
                      },
                      onDuplicate: (id) => applyDoc(duplicateNode(doc, id)),
                      onLockToggle: (id) => applyDoc(toggleNodeLock(doc, id)),
                      onInlineEdit: (id, key, value) =>
                        applyDoc(updateNodeProps(doc, id, { [key]: value })),
                      onMoveStep: moveStep,
                      onResizeCommit: (id, patch) =>
                        applyDoc(updateNodeStyle(doc, id, viewport, patch)),
                      onFreeDragPreview: handleFreeDragPreview,
                      onFreeDragCommit: handleFreeDragCommit,
                    }}
                  />
                </div>
              </div>
            </main>

            {/* RIGHT SIDEBAR: PROPERTIES INSPECTOR */}
            {showRight && (
              <>
                <div
                  className="builder-resizer"
                  role="separator"
                  tabIndex={0}
                  aria-orientation="vertical"
                  aria-label="Resize inspector panel"
                  aria-valuenow={rightWidth}
                  aria-valuemin={RIGHT_MIN}
                  aria-valuemax={RIGHT_MAX}
                  title="Drag to resize · Double-click to reset"
                  onPointerDown={(e) => startSidebarResize("right", e)}
                  onDoubleClick={() => setRightWidth(RIGHT_DEFAULT)}
                  onKeyDown={(e) => handleResizerKeyDown("right", e)}
                />
                <aside className="builder-sidebar-right" style={{ width: `${rightWidth}px` }}>
                  {!selectedNode ? (
                    <div
                      style={{
                        padding: "20px",
                        fontSize: "12px",
                        color: "var(--muted-foreground)",
                      }}
                    >
                      <strong>Properties Inspector</strong>
                      <p style={{ marginTop: "8px" }}>
                        Click any element on the canvas to customize its content, spacing,
                        typography, background, GSAP animation, or responsive visibility.
                      </p>
                    </div>
                  ) : selectedIds.length >= 2 ? (
                    <div className="builder-inspector-body">
                      <div className="builder-inspector-head" style={{ padding: "0 0 10px" }}>
                        <div>
                          <strong>{selectedIds.length} Elements Selected</strong>
                          <span>Batch Multi-Selection ({viewport})</span>
                        </div>
                      </div>
                      <div className="builder-prop-stack">
                        <label>
                          Batch Text Alignment
                          <select
                            defaultValue=""
                            onChange={(e) => {
                              if (!e.target.value) return;
                              let nextDoc = doc;
                              for (const sid of selectedIds) {
                                nextDoc = updateNodeStyle(nextDoc, sid, viewport, {
                                  textAlign: e.target.value,
                                });
                              }
                              applyDoc(nextDoc);
                            }}
                          >
                            <option value="">— Mixed / Unchanged —</option>
                            <option value="left">Left</option>
                            <option value="center">Center</option>
                            <option value="right">Right</option>
                          </select>
                        </label>
                        <label>
                          Batch Background Color
                          <input
                            type="color"
                            defaultValue="#ffffff"
                            onChange={(e) => {
                              let nextDoc = doc;
                              for (const sid of selectedIds) {
                                nextDoc = updateNodeStyle(nextDoc, sid, viewport, {
                                  backgroundColor: e.target.value,
                                });
                              }
                              applyDoc(nextDoc);
                            }}
                          />
                        </label>
                        <label>
                          Batch Border Radius
                          <input
                            placeholder="e.g. 12px"
                            onBlur={(e) => {
                              if (!e.target.value.trim()) return;
                              let nextDoc = doc;
                              for (const sid of selectedIds) {
                                nextDoc = updateNodeStyle(nextDoc, sid, viewport, {
                                  borderRadius: e.target.value.trim(),
                                });
                              }
                              applyDoc(nextDoc);
                            }}
                          />
                        </label>
                        <div
                          style={{
                            display: "flex",
                            gap: "8px",
                            flexWrap: "wrap",
                            marginTop: "6px",
                          }}
                        >
                          <button
                            type="button"
                            className="button"
                            disabled={!canGroup}
                            onClick={handleGroup}
                          >
                            <Group size={14} /> Group ({selectedIds.length})
                          </button>
                          <button
                            type="button"
                            className="button button-outline"
                            onClick={() => {
                              applyDoc(removeNodes(doc, selectedIds));
                              setSelectedIds([]);
                            }}
                          >
                            <Trash2 size={14} /> Delete Selected
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="builder-inspector-head">
                        <div>
                          <strong>
                            {selectedNode.label || ELEMENT_REGISTRY[selectedNode.type].label}
                          </strong>
                          <span>{selectedNode.type}</span>
                        </div>
                        <div style={{ display: "flex", gap: "4px" }}>
                          <button
                            type="button"
                            className="table-action"
                            onClick={() => applyDoc(duplicateNode(doc, selectedNode.id))}
                            aria-label="Duplicate selected"
                          >
                            <Copy size={13} />
                          </button>
                          <button
                            type="button"
                            className="table-action"
                            onClick={() => {
                              applyDoc(removeNode(doc, selectedNode.id));
                              setSelectedId(null);
                            }}
                            aria-label="Delete selected"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      <div className="builder-left-tabs">
                        {(["content", "style", "motion", "responsive"] as InspectorTab[]).map(
                          (t) => (
                            <button
                              key={t}
                              type="button"
                              className={inspectorTab === t ? "active" : ""}
                              onClick={() => setInspectorTab(t)}
                            >
                              {t[0]!.toUpperCase() + t.slice(1)}
                            </button>
                          ),
                        )}
                      </div>

                      <div className="builder-inspector-body">
                        {inspectorTab === "content" && (
                          <div className="builder-prop-stack">
                            <BuilderContentInspector
                              node={selectedNode}
                              viewport={viewport}
                              onUpdateProps={(patch) =>
                                applyDoc(updateNodeProps(doc, selectedNode.id, patch))
                              }
                              onUpdateStyle={(vp, patch) =>
                                applyDoc(updateNodeStyle(doc, selectedNode.id, vp, patch))
                              }
                              onUploadImage={uploadMedia}
                              onDetachCollection={() => {
                                const parentId =
                                  findParentId(doc.children, selectedNode.id) ?? "root";
                                if (selectedNode.type === "unity-page-intro") {
                                  const p = selectedNode.props;
                                  const introChildren: BuilderNode[] = [];
                                  if (p["eyebrow"]) {
                                    introChildren.push(
                                      createNode("badge", {
                                        props: { text: String(p["eyebrow"]) },
                                      }),
                                    );
                                  }
                                  introChildren.push(
                                    createNode("heading", {
                                      props: { text: String(p["title"] ?? "Page Title"), level: 1 },
                                    }),
                                    createNode("paragraph", {
                                      props: { text: String(p["description"] ?? "") },
                                    }),
                                  );
                                  if (p["ctaLabel"]) {
                                    introChildren.push(
                                      createNode("button", {
                                        props: {
                                          label: String(p["ctaLabel"]),
                                          href: String(p["ctaHref"] ?? "/contact"),
                                          variant: "primary",
                                        },
                                      }),
                                    );
                                  }
                                  const introSec = createNode("section", {
                                    label: "Detached Page Intro",
                                    styles: {
                                      desktop: { paddingTop: "56px", paddingBottom: "40px" },
                                    },
                                    children: [
                                      createNode("container", {
                                        label: "Intro Container",
                                        styles: { desktop: { maxWidth: "1200px" } },
                                        children: introChildren,
                                      }),
                                    ],
                                  });
                                  const without = removeNode(doc, selectedNode.id);
                                  applyDoc(insertNode(without, parentId, introSec));
                                  setSelectedId(introSec.id);
                                  toast.success("Page intro detached into editable elements.");
                                  return;
                                }
                                if (selectedNode.type === "unity-cta") {
                                  const p = selectedNode.props;
                                  const ctaSec = createNode("section", {
                                    label: "Detached CTA Banner",
                                    styles: {
                                      desktop: {
                                        paddingTop: "48px",
                                        paddingBottom: "48px",
                                        backgroundColor: "var(--card)",
                                      },
                                    },
                                    children: [
                                      createNode("container", {
                                        label: "CTA Container",
                                        styles: {
                                          desktop: {
                                            maxWidth: "820px",
                                            textAlign: "center",
                                          },
                                        },
                                        children: [
                                          createNode("badge", {
                                            props: { text: String(p["eyebrow"] ?? "GET STARTED") },
                                          }),
                                          createNode("heading", {
                                            props: {
                                              text: String(p["title"] ?? "Ready to talk?"),
                                              level: 2,
                                            },
                                          }),
                                          createNode("paragraph", {
                                            props: { text: String(p["description"] ?? "") },
                                          }),
                                          createNode("button", {
                                            props: {
                                              label: String(
                                                p["buttonLabel"] ?? "Book Consultation",
                                              ),
                                              href: String(p["buttonHref"] ?? "/contact"),
                                              variant: "primary",
                                            },
                                          }),
                                        ],
                                      }),
                                    ],
                                  });
                                  const without = removeNode(doc, selectedNode.id);
                                  applyDoc(insertNode(without, parentId, ctaSec));
                                  setSelectedId(ctaSec.id);
                                  toast.success("CTA banner detached into editable elements.");
                                  return;
                                }
                                if (selectedNode.type === "unity-hero") {
                                  const p = selectedNode.props;
                                  const heroSec = createNode("section", {
                                    label: "Detached Hero Section",
                                    styles: {
                                      desktop: { paddingTop: "48px", paddingBottom: "48px" },
                                    },
                                    children: [
                                      createNode("container", {
                                        children: [
                                          createNode("columns", {
                                            children: [
                                              createNode("flex", {
                                                styles: {
                                                  desktop: {
                                                    flexDirection: "column",
                                                    alignItems: "flex-start",
                                                    gap: "14px",
                                                  },
                                                },
                                                children: [
                                                  createNode("badge", {
                                                    props: {
                                                      text: String(
                                                        p["eyebrow"] ??
                                                          "DATABASE & CLOUD CONSULTING",
                                                      ),
                                                    },
                                                  }),
                                                  createNode("heading", {
                                                    props: {
                                                      text: `${String(p["headline"] ?? "Reliable databases.")} ${String(p["highlight"] ?? "A stronger business.")}`,
                                                      level: 1,
                                                    },
                                                  }),
                                                  createNode("paragraph", {
                                                    props: {
                                                      text: String(
                                                        p["description"] ??
                                                          "Expert database and cloud consulting designed for real business impact.",
                                                      ),
                                                    },
                                                  }),
                                                  createNode("flex", {
                                                    children: [
                                                      createNode("button", {
                                                        props: {
                                                          label: String(
                                                            p["primaryLabel"] ??
                                                              "Get a Consultation",
                                                          ),
                                                          href: String(
                                                            p["primaryHref"] ?? "/contact",
                                                          ),
                                                          variant: "primary",
                                                        },
                                                      }),
                                                      createNode("button", {
                                                        props: {
                                                          label: String(
                                                            p["secondaryLabel"] ??
                                                              "Explore Our Services",
                                                          ),
                                                          href: String(
                                                            p["secondaryHref"] ?? "/services",
                                                          ),
                                                          variant: "outline",
                                                        },
                                                      }),
                                                    ],
                                                  }),
                                                ],
                                              }),
                                              createNode("flex", {
                                                styles: {
                                                  desktop: { flexDirection: "column", gap: "16px" },
                                                },
                                                children: [
                                                  createNode("image", {
                                                    props: {
                                                      src: String(
                                                        p["imageSrc"] ?? "/assets/hero-premium.png",
                                                      ),
                                                      alt: String(
                                                        p["imageAlt"] ??
                                                          "Lavender database servers connected to a cloud",
                                                      ),
                                                      objectFit: "contain",
                                                    },
                                                  }),
                                                  createNode("grid", {
                                                    styles: {
                                                      desktop: {
                                                        display: "grid",
                                                        gridColumns: "repeat(3, minmax(0, 1fr))",
                                                        gap: "10px",
                                                      },
                                                      mobile: { gridColumns: "1fr" },
                                                    },
                                                    children: [
                                                      createNode("card", {
                                                        props: {
                                                          title: "Higher Performance",
                                                          description:
                                                            "Faster, reliable databases.",
                                                        },
                                                      }),
                                                      createNode("card", {
                                                        props: {
                                                          title: "Stronger Security",
                                                          description:
                                                            "Protect your critical data.",
                                                        },
                                                      }),
                                                      createNode("card", {
                                                        props: {
                                                          title: "Cloud Ready",
                                                          description: "Plan, migrate and scale.",
                                                        },
                                                      }),
                                                    ],
                                                  }),
                                                ],
                                              }),
                                            ],
                                          }),
                                        ],
                                      }),
                                    ],
                                  });
                                  const without = removeNode(doc, selectedNode.id);
                                  applyDoc(insertNode(without, parentId, heroSec));
                                  setSelectedId(heroSec.id);
                                  toast.success("Hero detached into individual editable elements");
                                  return;
                                }

                                const isSolutions = selectedNode.type === "unity-solutions";
                                const cards = (
                                  isSolutions
                                    ? [
                                        {
                                          slug: "performance-tuning",
                                          title: "Performance Optimization",
                                          desc: "Eliminate bottlenecks and accelerate mission-critical workloads.",
                                          img: "/assets/service-performance.jpg",
                                        },
                                        {
                                          slug: "security-compliance",
                                          title: "Data Security & Compliance",
                                          desc: "Protect sensitive records with defense-in-depth governance.",
                                          img: "/assets/service-security.jpg",
                                        },
                                        {
                                          slug: "cloud-modernization",
                                          title: "Cloud Modernization",
                                          desc: "Migrate and scale resiliently across AWS, Azure, and GCP.",
                                          img: "/assets/service-cloud.jpg",
                                        },
                                      ]
                                    : collections.services
                                        .filter((s) => s.status === "Published")
                                        .map((s) => ({
                                          slug: s.id,
                                          title: s.title,
                                          desc: s.content,
                                          img: `/assets/service-${s.id.includes("security") ? "security" : s.id.includes("cloud") ? "cloud" : s.id.includes("report") ? "insights" : s.id.includes("dba") ? "support" : "performance"}.jpg`,
                                        }))
                                ).map((c) =>
                                  createNode("group", {
                                    label: c.title,
                                    props: { variant: "service-card" },
                                    styles: { desktop: { height: "100%" } },
                                    children: [
                                      createNode("image", {
                                        props: {
                                          src: c.img,
                                          alt: c.title,
                                          objectFit: "contain",
                                        },
                                        styles: { desktop: { width: "100%", height: "200px" } },
                                      }),
                                      createNode("heading", { props: { text: c.title, level: 3 } }),
                                      createNode("paragraph", {
                                        props: { text: c.desc.replace(/<[^>]+>/g, "") },
                                      }),
                                      createNode("button", {
                                        props: {
                                          label: isSolutions ? "Explore Solution" : "Learn More",
                                          href: `/${isSolutions ? "solutions" : "services"}/${c.slug}`,
                                          variant: "outline",
                                          size: "sm",
                                        },
                                      }),
                                    ],
                                  }),
                                );
                                const gridNode = createNode("grid", {
                                  label: isSolutions
                                    ? "Detached Solutions Grid"
                                    : "Detached Services Grid",
                                  styles: {
                                    desktop: {
                                      display: "grid",
                                      gridColumns: "repeat(3, minmax(0, 1fr))",
                                      gap: "24px",
                                    },
                                    tablet: { gridColumns: "repeat(2, minmax(0, 1fr))" },
                                    mobile: { gridColumns: "1fr" },
                                  },
                                  children: cards,
                                });
                                const without = removeNode(doc, selectedNode.id);
                                applyDoc(insertNode(without, parentId, gridNode));
                                setSelectedId(gridNode.id);
                                toast.warning(
                                  "Detached into editable cards. Changes here will no longer auto-sync from CMS records.",
                                );
                              }}
                            />

                            {(selectedNode.type === "image" ||
                              selectedNode.type === "service-card" ||
                              selectedNode.type === "unity-hero") &&
                              collections.media.some((m) => m.category === "Image" && m.image) && (
                                <div>
                                  <strong style={{ fontSize: "11px" }}>Uploaded Media</strong>
                                  <div className="builder-media-chips">
                                    {collections.media
                                      .filter((m) => m.category === "Image" && m.image)
                                      .map((m) => (
                                        <button
                                          key={m.id}
                                          type="button"
                                          className="button button-outline"
                                          style={{
                                            padding: "4px 8px",
                                            fontSize: "10px",
                                            minHeight: "auto",
                                          }}
                                          onClick={() =>
                                            applyDoc(
                                              updateNodeProps(doc, selectedNode.id, {
                                                [selectedNode.type === "unity-hero"
                                                  ? "imageSrc"
                                                  : selectedNode.type === "service-card"
                                                    ? "image"
                                                    : "src"]: m.image,
                                              }),
                                            )
                                          }
                                        >
                                          {m.title.slice(0, 18)}
                                        </button>
                                      ))}
                                  </div>
                                </div>
                              )}
                          </div>
                        )}

                        {inspectorTab === "style" && (
                          <StyleInspector
                            style={selectedNode.styles?.[viewport] ?? {}}
                            onChange={(patch) =>
                              applyDoc(updateNodeStyle(doc, selectedNode.id, viewport, patch))
                            }
                          />
                        )}

                        {inspectorTab === "motion" && (
                          <div className="builder-prop-stack">
                            <label>
                              Entrance Preset
                              <select
                                value={selectedNode.animation?.preset ?? "none"}
                                onChange={(e) =>
                                  applyDoc(
                                    updateNodeAnimation(doc, selectedNode.id, {
                                      preset: e.target.value as NonNullable<
                                        NonNullable<typeof selectedNode.animation>["preset"]
                                      >,
                                    }),
                                  )
                                }
                              >
                                <option value="none">None</option>
                                <option value="fade-in">Fade In</option>
                                <option value="fade-up">Fade Up</option>
                                <option value="slide-left">Slide Left</option>
                                <option value="slide-right">Slide Right</option>
                                <option value="scale-in">Scale In</option>
                                <option value="stagger">Stagger Children</option>
                              </select>
                            </label>
                            <label>
                              Scroll Trigger
                              <select
                                value={selectedNode.animation?.scroll ?? "none"}
                                onChange={(e) =>
                                  applyDoc(
                                    updateNodeAnimation(doc, selectedNode.id, {
                                      scroll: e.target.value as "none" | "reveal" | "parallax",
                                    }),
                                  )
                                }
                              >
                                <option value="none">Immediate</option>
                                <option value="reveal">Scroll Reveal</option>
                                <option value="parallax">Parallax</option>
                              </select>
                            </label>
                            <label>
                              Hover Effect
                              <select
                                value={selectedNode.animation?.hover ?? "none"}
                                onChange={(e) =>
                                  applyDoc(
                                    updateNodeAnimation(doc, selectedNode.id, {
                                      hover: e.target.value as "none" | "lift" | "scale" | "glow",
                                    }),
                                  )
                                }
                              >
                                <option value="none">None</option>
                                <option value="lift">Lift</option>
                                <option value="scale">Scale</option>
                                <option value="glow">Glow</option>
                              </select>
                            </label>
                            <label>
                              Duration (seconds)
                              <input
                                type="number"
                                step="0.1"
                                min="0"
                                max="3"
                                value={selectedNode.animation?.duration ?? 0.5}
                                onChange={(e) =>
                                  applyDoc(
                                    updateNodeAnimation(doc, selectedNode.id, {
                                      duration: Number(e.target.value),
                                    }),
                                  )
                                }
                              />
                            </label>
                            <label>
                              Delay (seconds)
                              <input
                                type="number"
                                step="0.05"
                                min="0"
                                max="2"
                                value={selectedNode.animation?.delay ?? 0}
                                onChange={(e) =>
                                  applyDoc(
                                    updateNodeAnimation(doc, selectedNode.id, {
                                      delay: Number(e.target.value),
                                    }),
                                  )
                                }
                              />
                            </label>
                          </div>
                        )}

                        {inspectorTab === "responsive" && (
                          <div className="builder-prop-stack">
                            <p
                              style={{
                                fontSize: "11px",
                                color: "var(--muted-foreground)",
                                margin: 0,
                              }}
                            >
                              Editing overrides for: <strong>{viewport.toUpperCase()}</strong>
                            </p>
                            <label style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                              <input
                                type="checkbox"
                                checked={Boolean(selectedNode.styles?.[viewport]?.hidden)}
                                onChange={(e) =>
                                  applyDoc(
                                    updateNodeStyle(doc, selectedNode.id, viewport, {
                                      hidden: e.target.checked,
                                    }),
                                  )
                                }
                              />
                              Hide on {viewport}
                            </label>
                            <label>
                              Grid Columns ({viewport})
                              <input
                                placeholder="e.g. 1fr or repeat(2, 1fr)"
                                value={selectedNode.styles?.[viewport]?.gridColumns ?? ""}
                                onChange={(e) =>
                                  applyDoc(
                                    updateNodeStyle(doc, selectedNode.id, viewport, {
                                      gridColumns: e.target.value,
                                    }),
                                  )
                                }
                              />
                            </label>
                            <label>
                              Flex Direction ({viewport})
                              <select
                                value={selectedNode.styles?.[viewport]?.flexDirection ?? ""}
                                onChange={(e) =>
                                  applyDoc(
                                    updateNodeStyle(doc, selectedNode.id, viewport, {
                                      flexDirection: e.target.value,
                                    }),
                                  )
                                }
                              >
                                <option value="">Inherit</option>
                                <option value="row">Row</option>
                                <option value="column">Column</option>
                              </select>
                            </label>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </aside>
              </>
            )}
          </div>
          <DragOverlay>
            {activeDragLabel ? <div className="builder-drag-overlay">{activeDragLabel}</div> : null}
          </DragOverlay>
        </DndContext>
      </div>

      {/* CONFLICT RECOVERY MODAL */}
      <Dialog.Root
        open={Boolean(conflictMessage)}
        onOpenChange={(open) => {
          if (!open) setConflictMessage(null);
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="modal-overlay" />
          <Dialog.Content className="modal-content confirm-modal">
            <div className="modal-heading">
              <div>
                <Dialog.Title>Version Conflict Detected</Dialog.Title>
                <Dialog.Description>
                  Another editor saved a newer draft version while you were editing.
                </Dialog.Description>
              </div>
              <Dialog.Close className="icon-button" aria-label="Dismiss conflict modal">
                <X size={18} />
              </Dialog.Close>
            </div>
            <p style={{ fontSize: "0.9rem", color: "#991b1b", margin: "0.5rem 0 1rem" }}>
              {conflictMessage}
            </p>
            <div className="modal-footer">
              <button
                type="button"
                className="button button-outline"
                onClick={() => setConflictMessage(null)}
              >
                Keep Editing Local Draft
              </button>
              <button
                type="button"
                className="button"
                onClick={() => {
                  setConflictMessage(null);
                  void load();
                }}
              >
                Reload Latest Draft
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* PAGE & SEO SETTINGS DIALOG */}
      <Dialog.Root open={seoOpen} onOpenChange={setSeoOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="modal-overlay" />
          <Dialog.Content className="modal-content editor-modal">
            <div className="modal-heading">
              <div>
                <Dialog.Title>Page & SEO Settings</Dialog.Title>
                <Dialog.Description>Configure route slug and search metadata.</Dialog.Description>
              </div>
              <Dialog.Close className="icon-button" aria-label="Close">
                <X size={18} />
              </Dialog.Close>
            </div>
            <form
              className="editor-form"
              onSubmit={async (e) => {
                e.preventDefault();
                await updateBuilderPageSeoFn({ data: { pageId, ...seoForm } });
                toast.success("Page & SEO settings saved");
                setSeoOpen(false);
                await load();
              }}
            >
              <div className="form-grid">
                <label>
                  Page Title
                  <input
                    value={seoForm.title}
                    onChange={(e) => setSeoForm({ ...seoForm, title: e.target.value })}
                  />
                </label>
                <label>
                  URL Slug
                  <input
                    value={seoForm.slug}
                    onChange={(e) => setSeoForm({ ...seoForm, slug: e.target.value })}
                  />
                </label>
                <label className="span-full">
                  SEO Title
                  <input
                    value={seoForm.seoTitle}
                    onChange={(e) => setSeoForm({ ...seoForm, seoTitle: e.target.value })}
                  />
                </label>
                <label className="span-full">
                  Meta Description
                  <textarea
                    rows={3}
                    value={seoForm.seoDescription}
                    onChange={(e) => setSeoForm({ ...seoForm, seoDescription: e.target.value })}
                  />
                </label>
                <label>
                  Canonical URL
                  <input
                    value={seoForm.canonicalUrl}
                    onChange={(e) => setSeoForm({ ...seoForm, canonicalUrl: e.target.value })}
                  />
                </label>
                <label>
                  Robots Directive
                  <input
                    value={seoForm.robots}
                    onChange={(e) => setSeoForm({ ...seoForm, robots: e.target.value })}
                  />
                </label>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="button button-outline"
                  onClick={() => setSeoOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="button">
                  Save SEO Settings
                </button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

function StyleInspector({
  style,
  onChange,
}: {
  style: StyleBlock;
  onChange: (patch: Partial<StyleBlock>) => void;
}) {
  const isFree = style.positionMode === "free";
  const leftNum = parseFloat(style.left ?? "0") || 0;
  const widthNum = parseFloat(style.width ?? "0") || 0;
  const mayOverflowMobile = isFree && leftNum + widthNum > 390;

  return (
    <div className="builder-prop-stack">
      <label>
        Layout Positioning
        <select
          value={style.positionMode ?? "flow"}
          onChange={(e) =>
            onChange({
              positionMode: e.target.value as "flow" | "free",
              ...(e.target.value === "free" && !style.left ? { left: "24px", top: "24px" } : {}),
            })
          }
        >
          <option value="flow">Flow (Responsive Grid/Flex)</option>
          <option value="free">Free Position (Canvas Coordinates)</option>
        </select>
      </label>
      {isFree && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "6px" }}>
            <label>
              Left
              <input
                placeholder="24px"
                value={style.left ?? ""}
                onChange={(e) => onChange({ left: e.target.value })}
              />
            </label>
            <label>
              Top
              <input
                placeholder="24px"
                value={style.top ?? ""}
                onChange={(e) => onChange({ top: e.target.value })}
              />
            </label>
            <label>
              Rotate (deg)
              <input
                placeholder="0"
                value={style.rotation ?? ""}
                onChange={(e) => onChange({ rotation: e.target.value })}
              />
            </label>
          </div>
          {mayOverflowMobile && (
            <div className="builder-collection-note" style={{ borderColor: "#d97706" }}>
              <strong>Mobile Overflow Warning</strong>
              <p>
                Free-positioned coordinates ({leftNum}px + {widthNum}px) may overflow a 390px mobile
                screen. Add a Mobile override or switch to Flow layout.
              </p>
            </div>
          )}
        </>
      )}
      <label>
        Width
        <input
          placeholder="e.g. 100%, 600px"
          value={style.width ?? ""}
          onChange={(e) => onChange({ width: e.target.value })}
        />
      </label>
      <label>
        Max Width
        <input
          placeholder="e.g. 1180px"
          value={style.maxWidth ?? ""}
          onChange={(e) => onChange({ maxWidth: e.target.value })}
        />
      </label>
      <label>
        Padding (Top / Right / Bottom / Left)
        <div className="builder-4grid">
          <input
            placeholder="T"
            value={style.paddingTop ?? ""}
            onChange={(e) => onChange({ paddingTop: e.target.value })}
          />
          <input
            placeholder="R"
            value={style.paddingRight ?? ""}
            onChange={(e) => onChange({ paddingRight: e.target.value })}
          />
          <input
            placeholder="B"
            value={style.paddingBottom ?? ""}
            onChange={(e) => onChange({ paddingBottom: e.target.value })}
          />
          <input
            placeholder="L"
            value={style.paddingLeft ?? ""}
            onChange={(e) => onChange({ paddingLeft: e.target.value })}
          />
        </div>
      </label>
      <label>
        Margin (Top / Right / Bottom / Left)
        <div className="builder-4grid">
          <input
            placeholder="T"
            value={style.marginTop ?? ""}
            onChange={(e) => onChange({ marginTop: e.target.value })}
          />
          <input
            placeholder="R"
            value={style.marginRight ?? ""}
            onChange={(e) => onChange({ marginRight: e.target.value })}
          />
          <input
            placeholder="B"
            value={style.marginBottom ?? ""}
            onChange={(e) => onChange({ marginBottom: e.target.value })}
          />
          <input
            placeholder="L"
            value={style.marginLeft ?? ""}
            onChange={(e) => onChange({ marginLeft: e.target.value })}
          />
        </div>
      </label>
      <label>
        Font Size
        <input
          placeholder="e.g. 18px, 2.2rem"
          value={style.fontSize ?? ""}
          onChange={(e) => onChange({ fontSize: e.target.value })}
        />
      </label>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}>
        <label>
          Font Weight
          <select
            value={style.fontWeight ?? ""}
            onChange={(e) => onChange({ fontWeight: e.target.value })}
          >
            <option value="">Default</option>
            <option value="400">400 Regular</option>
            <option value="500">500 Medium</option>
            <option value="600">600 Semibold</option>
            <option value="700">700 Bold</option>
          </select>
        </label>
        <label>
          Line Height
          <input
            placeholder="e.g. 1.5"
            value={style.lineHeight ?? ""}
            onChange={(e) => onChange({ lineHeight: e.target.value })}
          />
        </label>
      </div>
      <label>
        Text Align
        <select
          value={style.textAlign ?? ""}
          onChange={(e) => onChange({ textAlign: e.target.value })}
        >
          <option value="">Default</option>
          <option value="left">Left</option>
          <option value="center">Center</option>
          <option value="right">Right</option>
        </select>
      </label>
      <label>
        Text Color
        <input
          placeholder="e.g. #2d1b4e"
          value={style.color ?? ""}
          onChange={(e) => onChange({ color: e.target.value })}
        />
      </label>
      <label>
        Background Color
        <input
          placeholder="e.g. #faf6f0"
          value={style.backgroundColor ?? ""}
          onChange={(e) => onChange({ backgroundColor: e.target.value })}
        />
      </label>
      <label>
        Background Gradient
        <input
          placeholder="e.g. linear-gradient(135deg, #f5efff, #faf6f0)"
          value={style.backgroundGradient ?? ""}
          onChange={(e) => onChange({ backgroundGradient: e.target.value })}
        />
      </label>
      <MediaPicker
        label="Background Image"
        value={style.backgroundImage ?? ""}
        onChange={(url) => onChange({ backgroundImage: url })}
      />
      <label>
        Border Radius
        <input
          placeholder="e.g. 12px"
          value={style.borderRadius ?? ""}
          onChange={(e) => onChange({ borderRadius: e.target.value })}
        />
      </label>
      <label>
        Box Shadow
        <input
          placeholder="e.g. 0 12px 30px rgba(0,0,0,0.08)"
          value={style.boxShadow ?? ""}
          onChange={(e) => onChange({ boxShadow: e.target.value })}
        />
      </label>
    </div>
  );
}
