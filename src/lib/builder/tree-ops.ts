import type {
  AnimationConfig,
  BuilderCategory,
  BuilderDocument,
  BuilderElementType,
  BuilderNode,
  StyleBlock,
  ViewportMode,
} from "./types";

export type ElementDefinition = {
  type: BuilderElementType;
  label: string;
  category: BuilderCategory;
  description: string;
  isContainer: boolean;
  defaultProps: Record<string, string | number | boolean | null>;
  defaultStyles?: { desktop?: StyleBlock; tablet?: StyleBlock; mobile?: StyleBlock };
};

export const ELEMENT_REGISTRY: Record<BuilderElementType, ElementDefinition> = {
  section: {
    type: "section",
    label: "Section",
    category: "layout",
    description: "Full-width page section wrapper",
    isContainer: true,
    defaultProps: { background: "ivory", paddingY: "64" },
    defaultStyles: { desktop: { paddingTop: "56px", paddingBottom: "56px" } },
  },
  container: {
    type: "container",
    label: "Container",
    category: "layout",
    description: "Centered max-width content container",
    isContainer: true,
    defaultProps: { maxWidth: "1180px" },
    defaultStyles: { desktop: { maxWidth: "1180px", paddingLeft: "20px", paddingRight: "20px" } },
  },
  group: {
    type: "group",
    label: "Group",
    category: "layout",
    description: "Grouped elements container (flow or free)",
    isContainer: true,
    defaultProps: {},
    defaultStyles: { desktop: { display: "flex", flexDirection: "column", gap: "12px" } },
  },
  flex: {
    type: "flex",
    label: "Flex Container",
    category: "layout",
    description: "Flexible row or column layout",
    isContainer: true,
    defaultProps: {},
    defaultStyles: {
      desktop: { display: "flex", flexDirection: "row", gap: "20px", alignItems: "center" },
      mobile: { flexDirection: "column" },
    },
  },
  grid: {
    type: "grid",
    label: "Grid Container",
    category: "layout",
    description: "Responsive CSS Grid layout",
    isContainer: true,
    defaultProps: {},
    defaultStyles: {
      desktop: { display: "grid", gridColumns: "repeat(2, minmax(0, 1fr))", gap: "24px" },
      mobile: { gridColumns: "1fr" },
    },
  },
  columns: {
    type: "columns",
    label: "Columns",
    category: "layout",
    description: "Two-column balanced layout",
    isContainer: true,
    defaultProps: { ratio: "1fr 1fr" },
    defaultStyles: {
      desktop: { display: "grid", gridColumns: "1fr 1fr", gap: "32px", alignItems: "center" },
      mobile: { gridColumns: "1fr" },
    },
  },
  spacer: {
    type: "spacer",
    label: "Spacer",
    category: "layout",
    description: "Vertical spacing block",
    isContainer: false,
    defaultProps: { height: 40 },
  },
  divider: {
    type: "divider",
    label: "Divider",
    category: "layout",
    description: "Subtle horizontal rule",
    isContainer: false,
    defaultProps: { color: "var(--border)" },
  },
  heading: {
    type: "heading",
    label: "Heading",
    category: "basic",
    description: "H1–H4 section or hero title",
    isContainer: false,
    defaultProps: { text: "Reliable databases. A stronger business.", level: 2 },
  },
  paragraph: {
    type: "paragraph",
    label: "Paragraph",
    category: "basic",
    description: "Body copy paragraph",
    isContainer: false,
    defaultProps: {
      text: "Expert database and cloud consulting services built for measurable performance and security.",
    },
  },
  "rich-text": {
    type: "rich-text",
    label: "Rich Text",
    category: "basic",
    description: "Formatted rich-text block",
    isContainer: false,
    defaultProps: {
      html: "<p>Structured database architecture and ongoing operational support.</p>",
    },
  },
  image: {
    type: "image",
    label: "Image",
    category: "basic",
    description: "3D illustration or media asset",
    isContainer: false,
    defaultProps: {
      src: "/assets/hero-premium.png",
      alt: "Unity database and cloud infrastructure",
      objectFit: "cover",
      objectPosition: "center",
    },
    defaultStyles: { desktop: { width: "100%", borderRadius: "14px" } },
  },
  button: {
    type: "button",
    label: "Button",
    category: "basic",
    description: "Primary or outline CTA button",
    isContainer: false,
    defaultProps: { label: "Get a Consultation", href: "/contact", variant: "primary" },
  },
  icon: {
    type: "icon",
    label: "Icon",
    category: "basic",
    description: "Lucide vector icon badge",
    isContainer: false,
    defaultProps: { name: "database", size: 28 },
  },
  video: {
    type: "video",
    label: "Video",
    category: "basic",
    description: "Embedded responsive video",
    isContainer: false,
    defaultProps: { src: "", poster: "/assets/enterprise-servers.jpg" },
  },
  link: {
    type: "link",
    label: "Text Link",
    category: "basic",
    description: "Arrow action link",
    isContainer: false,
    defaultProps: { label: "Learn More", href: "/services" },
  },
  badge: {
    type: "badge",
    label: "Badge",
    category: "basic",
    description: "Eyebrow or tagline pill",
    isContainer: false,
    defaultProps: { text: "Unified Data. Unlimited Possibilities." },
  },
  list: {
    type: "list",
    label: "Feature List",
    category: "basic",
    description: "Checkmarked list of benefits",
    isContainer: false,
    defaultProps: {
      items: "Built around your business\nExpert-led. Outcome-focused.\n24/7 proactive monitoring",
    },
  },
  card: {
    type: "card",
    label: "Feature Card",
    category: "advanced",
    description: "Elevated card with title & text",
    isContainer: false,
    defaultProps: {
      title: "Higher Performance",
      description: "Faster, reliable databases engineered for scale.",
      icon: "layers",
    },
  },
  "service-card": {
    type: "service-card",
    label: "Service / Solution Card",
    category: "advanced",
    description: "Individual card with 3D illustration, title & CTA",
    isContainer: false,
    defaultProps: {
      title: "Database Performance Tuning",
      description: "Eliminate bottlenecks and accelerate mission-critical workloads.",
      image: "/assets/service-performance.jpg",
      ctaLabel: "Learn More",
      ctaHref: "/services/database-performance",
    },
  },
  tabs: {
    type: "tabs",
    label: "Tabs",
    category: "advanced",
    description: "Interactive tabbed content",
    isContainer: false,
    defaultProps: {
      tabsJson: JSON.stringify([
        { label: "Discovery", content: "Assess current workloads, bottlenecks, and risk." },
        {
          label: "Execution",
          content: "Implement tuning, security hardening, and cloud migration.",
        },
      ]),
    },
  },
  accordion: {
    type: "accordion",
    label: "Accordion",
    category: "advanced",
    description: "Expandable FAQ / details",
    isContainer: false,
    defaultProps: {
      itemsJson: JSON.stringify([
        {
          q: "Which database engines do you support?",
          a: "PostgreSQL, Microsoft SQL Server, Oracle, MySQL, AWS, Azure, and Google Cloud.",
        },
        {
          q: "Do you offer ongoing DBA support?",
          a: "Yes, including proactive monitoring, tuning, backups, and incident response.",
        },
      ]),
    },
  },
  carousel: {
    type: "carousel",
    label: "Carousel",
    category: "advanced",
    description: "Rotating highlight slides",
    isContainer: false,
    defaultProps: {
      slidesJson: JSON.stringify([
        { title: "Query Optimization", text: "Cut p95 query latency across critical workloads." },
        { title: "Zero-Downtime Migration", text: "Move to cloud infrastructure with confidence." },
      ]),
    },
  },
  counter: {
    type: "counter",
    label: "Counter",
    category: "advanced",
    description: "Metric counter highlight",
    isContainer: false,
    defaultProps: { value: "99.9%", label: "Uptime Improvement" },
  },
  progress: {
    type: "progress",
    label: "Progress Bar",
    category: "advanced",
    description: "Labeled percentage indicator",
    isContainer: false,
    defaultProps: { label: "Query Performance Gain", percent: 78 },
  },
  pricing: {
    type: "pricing",
    label: "Engagement Tier",
    category: "advanced",
    description: "Consulting engagement scope card",
    isContainer: false,
    defaultProps: {
      title: "Architecture Assessment",
      subtitle: "Targeted diagnostic & roadmap",
      features: "Full workload audit\nSecurity posture review\nPrioritized action plan",
    },
  },
  stats: {
    type: "stats",
    label: "Statistics Bar",
    category: "advanced",
    description: "4-column enterprise metrics strip",
    isContainer: false,
    defaultProps: {
      statsJson: JSON.stringify([
        { value: "10+", label: "Years of Expertise" },
        { value: "100+", label: "Projects Delivered" },
        { value: "99.9%", label: "Uptime Improvement" },
        { value: "50+", label: "Enterprise Clients" },
      ]),
    },
  },
  timeline: {
    type: "timeline",
    label: "Timeline",
    category: "advanced",
    description: "4-step process timeline",
    isContainer: false,
    defaultProps: { title: "Clarity at every step." },
  },
  "unity-page-intro": {
    type: "unity-page-intro",
    label: "Page Intro Header",
    category: "unity",
    description: "Branded lavender page hero header",
    isContainer: false,
    defaultProps: {
      eyebrow: "EXPERTISE THAT MOVES YOU FORWARD",
      title: "Your data. Our expertise.",
      description:
        "Comprehensive database and cloud services, built around the outcomes that matter to your business.",
      ctaLabel: "",
      ctaHref: "/contact",
    },
  },
  "unity-hero": {
    type: "unity-hero",
    label: "Unity Hero",
    category: "unity",
    description: "Two-column branded hero with wave",
    isContainer: false,
    defaultProps: {
      badge: "Unified Data. Unlimited Possibilities.",
      title: "Reliable databases.",
      highlight: "A stronger business.",
      description:
        "Expert database and cloud consulting services that improve performance, strengthen security, and prepare your business for what’s next.",
      primaryLabel: "Get a Consultation",
      primaryHref: "/contact",
      secondaryLabel: "Explore Our Services",
      secondaryHref: "/services",
      imageSrc: "/assets/hero-premium.png",
      imageAlt: "Lavender database servers connected to a cloud",
    },
  },
  "unity-services": {
    type: "unity-services",
    label: "Database Services Grid",
    category: "unity",
    description: "Dynamic published services from CMS",
    isContainer: false,
    defaultProps: {
      eyebrow: "OUR SERVICES",
      heading: "Comprehensive Database & Cloud Services",
      description: "End-to-end solutions designed for performance, security and business growth.",
      showAll: false,
    },
  },
  "unity-solutions": {
    type: "unity-solutions",
    label: "Solutions Grid",
    category: "unity",
    description: "Solutions cards with 3D illustrations",
    isContainer: false,
    defaultProps: {
      eyebrow: "SOLUTIONS",
      heading: "",
      description: "",
    },
  },
  "unity-process": {
    type: "unity-process",
    label: "Approach / Process",
    category: "unity",
    description: "4-step Discover, Plan, Deliver, Support section",
    isContainer: false,
    defaultProps: {
      eyebrow: "OUR APPROACH",
      heading: "Clarity at every step.",
    },
  },
  "unity-cloud": {
    type: "unity-cloud",
    label: "Cloud & DBA Support",
    category: "unity",
    description: "Technology expertise + DBA banner",
    isContainer: false,
    defaultProps: {
      eyebrow: "BUILT ON THE RIGHT TECHNOLOGY",
      heading: "Technology Expertise",
      description:
        "We work with leading database and cloud platforms to deliver the right solution for your business.",
    },
  },
  "unity-security": {
    type: "unity-security",
    label: "Security Features",
    category: "unity",
    description: "Data protection & governance highlights",
    isContainer: false,
    defaultProps: {
      title: "Defense-in-Depth Data Security",
      description:
        "Least-privilege RBAC, TLS in transit, encryption at rest, and verified recovery.",
    },
  },
  "unity-tech": {
    type: "unity-tech",
    label: "Technology Grid",
    category: "dynamic",
    description: "Live CMS Platforms grid",
    isContainer: false,
    defaultProps: {},
  },
  "unity-cases": {
    type: "unity-cases",
    label: "Case Studies Showcase",
    category: "dynamic",
    description: "Live published Case Studies",
    isContainer: false,
    defaultProps: {
      eyebrow: "REAL-WORLD CASES",
      heading: "Proven Outcomes Across Critical Data Environments",
    },
  },
  "unity-testimonials": {
    type: "unity-testimonials",
    label: "Testimonials",
    category: "dynamic",
    description: "Published client testimonials",
    isContainer: false,
    defaultProps: {},
  },
  "unity-faq": {
    type: "unity-faq",
    label: "FAQ Knowledge",
    category: "dynamic",
    description: "Published RAG knowledge FAQs",
    isContainer: false,
    defaultProps: { heading: "Frequently Asked Questions" },
  },
  "unity-cta": {
    type: "unity-cta",
    label: "Consultation CTA",
    category: "unity",
    description: "Branded lavender consultation banner",
    isContainer: false,
    defaultProps: {},
  },
  "unity-contact": {
    type: "unity-contact",
    label: "Contact Section",
    category: "unity",
    description: "Consultation form & office details",
    isContainer: false,
    defaultProps: {},
  },
  "unity-blog": {
    type: "unity-blog",
    label: "Blog Preview",
    category: "dynamic",
    description: "Latest published Insights posts",
    isContainer: false,
    defaultProps: { heading: "Latest Insights & Resources" },
  },
  "unity-listing": {
    type: "unity-listing",
    label: "Case Studies / Insights Listing",
    category: "dynamic",
    description: "Searchable, filterable collection archive",
    isContainer: false,
    defaultProps: { kind: "cases" },
  },
  "unity-legal": {
    type: "unity-legal",
    label: "Legal Content Block",
    category: "unity",
    description: "Structured privacy or terms policy content",
    isContainer: false,
    defaultProps: { terms: false },
  },
  "reusable-ref": {
    type: "reusable-ref",
    label: "Reusable Block",
    category: "unity",
    description: "Linked reusable CMS block",
    isContainer: false,
    defaultProps: { blockId: "", blockName: "Reusable Block" },
  },
};

export function createNodeId(prefix = "el"): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createNode(
  type: BuilderElementType,
  overrides?: Partial<BuilderNode>,
): BuilderNode {
  const def = ELEMENT_REGISTRY[type];
  return {
    id: overrides?.id ?? createNodeId(type),
    type,
    label: overrides?.label ?? def.label,
    props: { ...def.defaultProps, ...(overrides?.props ?? {}) },
    styles: overrides?.styles ?? def.defaultStyles ?? {},
    ...(overrides?.animation ? { animation: overrides.animation } : {}),
    ...(def.isContainer ? { children: overrides?.children ?? [] } : {}),
  };
}

export function sanitizeBuilderUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return "#";
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("data:") ||
    lower.startsWith("vbscript:")
  ) {
    return "#";
  }
  return trimmed;
}

export function canDropInto(
  parentType: BuilderElementType | "root",
  childType: BuilderElementType,
): boolean {
  if (parentType === "root") return true;
  const def = ELEMENT_REGISTRY[parentType];
  if (!def.isContainer) return false;
  if (parentType !== "section" && childType === "section") return false;
  return true;
}

export function findNode(nodes: BuilderNode[], id: string): BuilderNode | null {
  for (const node of nodes) {
    if (node.id === id) return node;
    if (node.children) {
      const found = findNode(node.children, id);
      if (found) return found;
    }
  }
  return null;
}

export function findParentId(nodes: BuilderNode[], id: string, parentId = "root"): string | null {
  for (const node of nodes) {
    if (node.id === id) return parentId;
    if (node.children) {
      const found = findParentId(node.children, id, node.id);
      if (found) return found;
    }
  }
  return null;
}

function mapNodes(nodes: BuilderNode[], fn: (n: BuilderNode) => BuilderNode): BuilderNode[] {
  return nodes.map((n) => {
    const updated = fn(n);
    if (updated.children) {
      return { ...updated, children: mapNodes(updated.children, fn) };
    }
    return updated;
  });
}

export function insertNode(
  doc: BuilderDocument,
  parentId: string,
  node: BuilderNode,
  index?: number,
): BuilderDocument {
  if (parentId === "root") {
    const next = [...doc.children];
    const at = index !== undefined ? Math.max(0, Math.min(index, next.length)) : next.length;
    next.splice(at, 0, node);
    return { ...doc, children: next };
  }

  return {
    ...doc,
    children: mapNodes(doc.children, (n) => {
      if (n.id !== parentId || !ELEMENT_REGISTRY[n.type].isContainer) return n;
      const kids = [...(n.children ?? [])];
      const at = index !== undefined ? Math.max(0, Math.min(index, kids.length)) : kids.length;
      kids.splice(at, 0, node);
      return { ...n, children: kids };
    }),
  };
}

export function removeNode(doc: BuilderDocument, id: string): BuilderDocument {
  const filterRecursive = (nodes: BuilderNode[]): BuilderNode[] =>
    nodes
      .filter((n) => n.id !== id)
      .map((n) => (n.children ? { ...n, children: filterRecursive(n.children) } : n));
  return { ...doc, children: filterRecursive(doc.children) };
}

function containsId(node: BuilderNode, targetId: string): boolean {
  if (node.id === targetId) return true;
  return Boolean(node.children?.some((c) => containsId(c, targetId)));
}

export function moveNode(
  doc: BuilderDocument,
  activeId: string,
  targetParentId: string,
  targetIndex?: number,
): BuilderDocument {
  const moving = findNode(doc.children, activeId);
  if (!moving) return doc;
  if (targetParentId !== "root") {
    if (containsId(moving, targetParentId)) return doc;
    const parent = findNode(doc.children, targetParentId);
    if (!parent || !canDropInto(parent.type, moving.type)) return doc;
  }
  const without = removeNode(doc, activeId);
  return insertNode(without, targetParentId, moving, targetIndex);
}

/** Moves multiple selected compatible nodes together while preserving relative order. */
export function moveNodes(
  doc: BuilderDocument,
  ids: string[],
  targetParentId: string,
  targetIndex?: number,
): BuilderDocument {
  const normalized = normalizeSelection(doc, ids);
  if (normalized.length <= 1) {
    return normalized[0] ? moveNode(doc, normalized[0], targetParentId, targetIndex) : doc;
  }
  const targetParent = targetParentId === "root" ? null : findNode(doc.children, targetParentId);
  if (targetParentId !== "root" && !targetParent) return doc;

  const nodesToMove: BuilderNode[] = [];
  for (const id of normalized) {
    const n = findNode(doc.children, id);
    if (!n || n.locked) continue;
    if (!canDropInto(targetParent?.type ?? "root", n.type)) continue;
    if (containsId(n, targetParentId)) continue;
    nodesToMove.push(n);
  }
  if (nodesToMove.length === 0) return doc;

  let next = doc;
  for (const n of nodesToMove) {
    next = removeNode(next, n.id);
  }
  let idx = targetIndex;
  for (const n of nodesToMove) {
    next = insertNode(next, targetParentId, n, idx);
    if (idx !== undefined) idx++;
  }
  return next;
}

export function cloneNodeWithFreshIds(node: BuilderNode): BuilderNode {
  return {
    ...node,
    id: createNodeId(node.type),
    props: { ...node.props },
    styles: node.styles ? structuredClone(node.styles) : {},
    ...(node.animation ? { animation: { ...node.animation } } : {}),
    ...(node.children ? { children: node.children.map(cloneNodeWithFreshIds) } : {}),
  };
}

export function duplicateNode(doc: BuilderDocument, id: string): BuilderDocument {
  const parentId = findParentId(doc.children, id) ?? "root";
  const target = findNode(doc.children, id);
  if (!target) return doc;
  const siblings =
    parentId === "root" ? doc.children : (findNode(doc.children, parentId)?.children ?? []);
  const idx = siblings.findIndex((s) => s.id === id);
  return insertNode(doc, parentId, cloneNodeWithFreshIds(target), idx >= 0 ? idx + 1 : undefined);
}

export function updateNodeProps(
  doc: BuilderDocument,
  id: string,
  patch: Record<string, string | number | boolean | null>,
): BuilderDocument {
  return {
    ...doc,
    children: mapNodes(doc.children, (n) =>
      n.id === id ? { ...n, props: { ...n.props, ...patch } } : n,
    ),
  };
}

export function updateNodeStyle(
  doc: BuilderDocument,
  id: string,
  viewport: ViewportMode,
  patch: Partial<StyleBlock>,
): BuilderDocument {
  return {
    ...doc,
    children: mapNodes(doc.children, (n) => {
      if (n.id !== id) return n;
      return {
        ...n,
        styles: {
          ...(n.styles ?? {}),
          [viewport]: { ...(n.styles?.[viewport] ?? {}), ...patch },
        },
      };
    }),
  };
}

export function updateNodeAnimation(
  doc: BuilderDocument,
  id: string,
  patch: Partial<AnimationConfig>,
): BuilderDocument {
  return {
    ...doc,
    children: mapNodes(doc.children, (n) =>
      n.id === id ? { ...n, animation: { ...(n.animation ?? {}), ...patch } } : n,
    ),
  };
}

export function updateNodeLabel(doc: BuilderDocument, id: string, label: string): BuilderDocument {
  return {
    ...doc,
    children: mapNodes(doc.children, (n) => (n.id === id ? { ...n, label } : n)),
  };
}

function isDescendant(parent: BuilderNode, targetId: string): boolean {
  if (!parent.children) return false;
  for (const child of parent.children) {
    if (child.id === targetId || isDescendant(child, targetId)) return true;
  }
  return false;
}

/** Ensures an element cannot be selected twice via both an ancestor and its descendant. */
export function normalizeSelection(doc: BuilderDocument, ids: string[]): string[] {
  const unique = Array.from(new Set(ids)).filter((id) => Boolean(findNode(doc.children, id)));
  return unique.filter((id) => {
    return !unique.some((otherId) => {
      if (otherId === id) return false;
      const otherNode = findNode(doc.children, otherId);
      return otherNode ? isDescendant(otherNode, id) : false;
    });
  });
}

export function haveSameParent(doc: BuilderDocument, ids: string[]): string | null {
  if (ids.length === 0) return null;
  const firstParent = findParentId(doc.children, ids[0]!);
  if (!firstParent) return null;
  for (const id of ids.slice(1)) {
    if (findParentId(doc.children, id) !== firstParent) return null;
  }
  return firstParent;
}

function parsePx(val: string | undefined, fallback = 0): number {
  if (!val) return fallback;
  const num = parseFloat(val);
  return Number.isFinite(num) ? num : fallback;
}

export function groupNodes(
  doc: BuilderDocument,
  ids: string[],
  label = "Group",
  viewport: ViewportMode = "desktop",
): { doc: BuilderDocument; groupId: string | null } {
  const normalized = normalizeSelection(doc, ids);
  if (normalized.length < 2) return { doc, groupId: null };
  const parentId = haveSameParent(doc, normalized);
  if (!parentId) return { doc, groupId: null };

  const parentList =
    parentId === "root" ? doc.children : (findNode(doc.children, parentId)?.children ?? []);
  const idSet = new Set(normalized);
  const selectedSiblings = parentList.filter((n) => idSet.has(n.id));
  if (selectedSiblings.length < 2) return { doc, groupId: null };

  const firstIndex = parentList.findIndex((n) => idSet.has(n.id));
  const allFree = selectedSiblings.every((n) => n.styles?.[viewport]?.positionMode === "free");

  let groupStyles: BuilderNode["styles"] = {
    desktop: { display: "flex", flexDirection: "column", gap: "12px" },
  };
  let groupChildren = selectedSiblings;

  if (allFree) {
    const minLeft = Math.min(...selectedSiblings.map((n) => parsePx(n.styles?.[viewport]?.left)));
    const minTop = Math.min(...selectedSiblings.map((n) => parsePx(n.styles?.[viewport]?.top)));
    const maxRight = Math.max(
      ...selectedSiblings.map(
        (n) => parsePx(n.styles?.[viewport]?.left) + parsePx(n.styles?.[viewport]?.width, 220),
      ),
    );
    const maxBottom = Math.max(
      ...selectedSiblings.map(
        (n) => parsePx(n.styles?.[viewport]?.top) + parsePx(n.styles?.[viewport]?.height, 80),
      ),
    );
    groupStyles = {
      [viewport]: {
        positionMode: "free",
        left: `${Math.round(minLeft)}px`,
        top: `${Math.round(minTop)}px`,
        width: `${Math.max(80, Math.round(maxRight - minLeft))}px`,
        height: `${Math.max(60, Math.round(maxBottom - minTop))}px`,
      },
    };
    groupChildren = selectedSiblings.map((n) => ({
      ...n,
      styles: {
        ...(n.styles ?? {}),
        [viewport]: {
          ...(n.styles?.[viewport] ?? {}),
          left: `${Math.round(parsePx(n.styles?.[viewport]?.left) - minLeft)}px`,
          top: `${Math.round(parsePx(n.styles?.[viewport]?.top) - minTop)}px`,
        },
      },
    }));
  }

  const groupNode = createNode("group", {
    label,
    styles: groupStyles,
    children: groupChildren,
  });

  const remaining = parentList.filter((n) => !idSet.has(n.id));
  remaining.splice(firstIndex, 0, groupNode);

  const nextDoc: BuilderDocument =
    parentId === "root"
      ? { ...doc, children: remaining }
      : {
          ...doc,
          children: mapNodes(doc.children, (n) =>
            n.id === parentId ? { ...n, children: remaining } : n,
          ),
        };
  return { doc: nextDoc, groupId: groupNode.id };
}

export function ungroupNode(
  doc: BuilderDocument,
  groupId: string,
  viewport: ViewportMode = "desktop",
): { doc: BuilderDocument; childIds: string[] } {
  const group = findNode(doc.children, groupId);
  if (!group || group.type !== "group") return { doc, childIds: [] };
  const parentId = findParentId(doc.children, groupId);
  if (!parentId) return { doc, childIds: [] };

  const isFreeGroup = group.styles?.[viewport]?.positionMode === "free";
  const gLeft = parsePx(group.styles?.[viewport]?.left);
  const gTop = parsePx(group.styles?.[viewport]?.top);

  const restoredChildren = (group.children ?? []).map((child) => {
    if (!isFreeGroup) return child;
    return {
      ...child,
      styles: {
        ...(child.styles ?? {}),
        [viewport]: {
          ...(child.styles?.[viewport] ?? {}),
          positionMode: "free" as const,
          left: `${Math.round(gLeft + parsePx(child.styles?.[viewport]?.left))}px`,
          top: `${Math.round(gTop + parsePx(child.styles?.[viewport]?.top))}px`,
        },
      },
    };
  });

  const replaceInList = (list: BuilderNode[]) => {
    const idx = list.findIndex((n) => n.id === groupId);
    if (idx < 0) return list;
    return [...list.slice(0, idx), ...restoredChildren, ...list.slice(idx + 1)];
  };

  const nextDoc: BuilderDocument =
    parentId === "root"
      ? { ...doc, children: replaceInList(doc.children) }
      : {
          ...doc,
          children: mapNodes(doc.children, (n) =>
            n.id === parentId ? { ...n, children: replaceInList(n.children ?? []) } : n,
          ),
        };

  return { doc: nextDoc, childIds: restoredChildren.map((c) => c.id) };
}

export function removeNodes(doc: BuilderDocument, ids: string[]): BuilderDocument {
  let next = doc;
  for (const id of normalizeSelection(doc, ids)) {
    const node = findNode(next.children, id);
    if (node?.locked) continue;
    next = removeNode(next, id);
  }
  return next;
}

export function duplicateNodes(
  doc: BuilderDocument,
  ids: string[],
): { doc: BuilderDocument; newIds: string[] } {
  let next = doc;
  const newIds: string[] = [];
  for (const id of normalizeSelection(doc, ids)) {
    const orig = findNode(next.children, id);
    if (!orig) continue;
    const parentId = findParentId(next.children, id) ?? "root";
    const copy = cloneNodeWithFreshIds(orig);
    if (copy.styles?.desktop?.positionMode === "free") {
      copy.styles = {
        ...copy.styles,
        desktop: {
          ...copy.styles.desktop,
          left: `${parsePx(copy.styles.desktop.left) + 20}px`,
          top: `${parsePx(copy.styles.desktop.top) + 20}px`,
        },
      };
    }
    const siblings =
      parentId === "root" ? next.children : (findNode(next.children, parentId)?.children ?? []);
    const idx = siblings.findIndex((s) => s.id === id);
    next = insertNode(next, parentId, copy, idx >= 0 ? idx + 1 : undefined);
    newIds.push(copy.id);
  }
  return { doc: next, newIds };
}

export function pasteNodes(
  doc: BuilderDocument,
  targetParentId: string,
  clipboardNodes: BuilderNode[],
): { doc: BuilderDocument; newIds: string[] } {
  let next = doc;
  const newIds: string[] = [];
  for (const node of clipboardNodes) {
    const copy = cloneNodeWithFreshIds(node);
    if (copy.styles?.desktop?.positionMode === "free") {
      copy.styles = {
        ...copy.styles,
        desktop: {
          ...copy.styles.desktop,
          left: `${parsePx(copy.styles.desktop.left) + 24}px`,
          top: `${parsePx(copy.styles.desktop.top) + 24}px`,
        },
      };
    }
    next = insertNode(next, targetParentId, copy);
    newIds.push(copy.id);
  }
  return { doc: next, newIds };
}

export function toggleNodeLock(
  doc: BuilderDocument,
  id: string,
  locked?: boolean,
): BuilderDocument {
  return {
    ...doc,
    children: mapNodes(doc.children, (n) =>
      n.id === id ? { ...n, locked: locked ?? !n.locked } : n,
    ),
  };
}

export function bringForward(doc: BuilderDocument, id: string): BuilderDocument {
  const parentId = findParentId(doc.children, id) ?? "root";
  const siblings =
    parentId === "root" ? doc.children : (findNode(doc.children, parentId)?.children ?? []);
  const idx = siblings.findIndex((n) => n.id === id);
  if (idx < 0 || idx >= siblings.length - 1) return doc;
  return moveNode(doc, id, parentId, idx + 1);
}

export function sendBackward(doc: BuilderDocument, id: string): BuilderDocument {
  const parentId = findParentId(doc.children, id) ?? "root";
  const siblings =
    parentId === "root" ? doc.children : (findNode(doc.children, parentId)?.children ?? []);
  const idx = siblings.findIndex((n) => n.id === id);
  if (idx <= 0) return doc;
  return moveNode(doc, id, parentId, idx - 1);
}

export function nudgeNodes(
  doc: BuilderDocument,
  ids: string[],
  viewport: ViewportMode,
  dx: number,
  dy: number,
): BuilderDocument {
  const idSet = new Set(normalizeSelection(doc, ids));
  return {
    ...doc,
    children: mapNodes(doc.children, (n) => {
      if (!idSet.has(n.id) || n.locked) return n;
      const st = n.styles?.[viewport] ?? {};
      if (st.positionMode !== "free") return n;
      return {
        ...n,
        styles: {
          ...(n.styles ?? {}),
          [viewport]: {
            ...st,
            left: `${Math.round(parsePx(st.left) + dx)}px`,
            top: `${Math.round(parsePx(st.top) + dy)}px`,
          },
        },
      };
    }),
  };
}

export type AlignType = "left" | "center" | "right" | "top" | "middle" | "bottom";
export type RectBox = { id: string; left: number; top: number; width: number; height: number };

export function alignNodes(
  doc: BuilderDocument,
  ids: string[],
  viewport: ViewportMode,
  alignment: AlignType,
  rects: RectBox[],
  bounds?: { left: number; top: number; width: number; height: number },
): BuilderDocument {
  const targetRects = rects.filter((r) => ids.includes(r.id));
  if (targetRects.length === 0) return doc;

  const ref = bounds ?? {
    left: Math.min(...targetRects.map((r) => r.left)),
    top: Math.min(...targetRects.map((r) => r.top)),
    width:
      Math.max(...targetRects.map((r) => r.left + r.width)) -
      Math.min(...targetRects.map((r) => r.left)),
    height:
      Math.max(...targetRects.map((r) => r.top + r.height)) -
      Math.min(...targetRects.map((r) => r.top)),
  };

  let next = doc;
  for (const r of targetRects) {
    const node = findNode(next.children, r.id);
    if (!node || node.locked) continue;
    const st = node.styles?.[viewport] ?? {};
    if (st.positionMode === "free") {
      let left = r.left;
      let top = r.top;
      if (alignment === "left") left = ref.left;
      if (alignment === "center") left = ref.left + (ref.width - r.width) / 2;
      if (alignment === "right") left = ref.left + ref.width - r.width;
      if (alignment === "top") top = ref.top;
      if (alignment === "middle") top = ref.top + (ref.height - r.height) / 2;
      if (alignment === "bottom") top = ref.top + ref.height - r.height;
      next = updateNodeStyle(next, r.id, viewport, {
        left: `${Math.round(left)}px`,
        top: `${Math.round(top)}px`,
      });
    } else if (alignment === "left" || alignment === "center" || alignment === "right") {
      next = updateNodeStyle(next, r.id, viewport, { textAlign: alignment });
    }
  }
  return next;
}

export function distributeNodes(
  doc: BuilderDocument,
  ids: string[],
  viewport: ViewportMode,
  axis: "horizontal" | "vertical",
  rects: RectBox[],
): BuilderDocument {
  const targetRects = rects.filter((r) => ids.includes(r.id));
  if (targetRects.length < 3) return doc;

  const sorted = [...targetRects].sort((a, b) =>
    axis === "horizontal" ? a.left - b.left : a.top - b.top,
  );
  const first = sorted[0]!;
  const last = sorted[sorted.length - 1]!;
  const totalSpan =
    axis === "horizontal"
      ? last.left + last.width - first.left
      : last.top + last.height - first.top;
  const sumSizes = sorted.reduce((acc, r) => acc + (axis === "horizontal" ? r.width : r.height), 0);
  const gap = (totalSpan - sumSizes) / (sorted.length - 1);

  let cursor = axis === "horizontal" ? first.left : first.top;
  let next = doc;
  for (const r of sorted) {
    const node = findNode(next.children, r.id);
    if (node && !node.locked && node.styles?.[viewport]?.positionMode === "free") {
      next = updateNodeStyle(
        next,
        r.id,
        viewport,
        axis === "horizontal"
          ? { left: `${Math.round(cursor)}px` }
          : { top: `${Math.round(cursor)}px` },
      );
    }
    cursor += (axis === "horizontal" ? r.width : r.height) + gap;
  }
  return next;
}

export type SnapGuide = { axis: "x" | "y"; pos: number };

export function computeSnap(
  moving: { left: number; top: number; width: number; height: number },
  candidates: { left: number; top: number; width: number; height: number }[],
  gridSize = 8,
  threshold = 6,
  disableSnap = false,
): { left: number; top: number; guides: SnapGuide[] } {
  if (disableSnap) return { left: moving.left, top: moving.top, guides: [] };

  let bestLeft = moving.left;
  let bestTop = moving.top;
  let minDx = threshold + 1;
  let minDy = threshold + 1;
  const guides: SnapGuide[] = [];

  const mCx = moving.left + moving.width / 2;
  const mRight = moving.left + moving.width;
  const mCy = moving.top + moving.height / 2;
  const mBottom = moving.top + moving.height;

  for (const c of candidates) {
    const cXs = [c.left, c.left + c.width / 2, c.left + c.width];
    for (const cx of cXs) {
      for (const [edge, offset] of [
        [moving.left, 0],
        [mCx, moving.width / 2],
        [mRight, moving.width],
      ] as [number, number][]) {
        const dx = Math.abs(cx - edge);
        if (dx < minDx) {
          minDx = dx;
          bestLeft = cx - offset;
        }
      }
    }

    const cYs = [c.top, c.top + c.height / 2, c.top + c.height];
    for (const cy of cYs) {
      for (const [edge, offset] of [
        [moving.top, 0],
        [mCy, moving.height / 2],
        [mBottom, moving.height],
      ] as [number, number][]) {
        const dy = Math.abs(cy - edge);
        if (dy < minDy) {
          minDy = dy;
          bestTop = cy - offset;
        }
      }
    }
  }

  if (minDx <= threshold) {
    guides.push({ axis: "x", pos: Math.round(bestLeft) });
  } else if (gridSize > 1) {
    bestLeft = Math.round(moving.left / gridSize) * gridSize;
  }

  if (minDy <= threshold) {
    guides.push({ axis: "y", pos: Math.round(bestTop) });
  } else if (gridSize > 1) {
    bestTop = Math.round(moving.top / gridSize) * gridSize;
  }

  return { left: Math.round(bestLeft), top: Math.round(bestTop), guides };
}
