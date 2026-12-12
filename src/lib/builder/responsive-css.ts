import type { BuilderNode, StyleBlock } from "./types";

function cleanCssVal(raw: string): string {
  return raw
    .replace(/[{};<>]/g, "")
    .replace(/expression\s*\(/gi, "")
    .replace(/javascript:/gi, "")
    .replace(/vbscript:/gi, "")
    .trim();
}

function cleanSelectorId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, "");
}

export function styleBlockToCssDecls(block: StyleBlock | undefined): string {
  if (!block) return "";
  const decls: string[] = [];
  const push = (prop: string, val: string | undefined) => {
    if (!val) return;
    const safe = cleanCssVal(val);
    if (safe) decls.push(`${prop}:${safe}`);
  };

  if (block.hidden) {
    decls.push("display:none");
  } else {
    push("display", block.display);
  }
  push("flex-direction", block.flexDirection);
  push("grid-template-columns", block.gridColumns);
  push("align-items", block.alignItems);
  push("justify-content", block.justifyContent);
  push("gap", block.gap);
  push("row-gap", block.rowGap);
  push("column-gap", block.columnGap);
  push("width", block.width);
  push("max-width", block.maxWidth);
  push("height", block.height);
  push("min-height", block.minHeight);
  push("overflow", block.overflow);
  push("margin-top", block.marginTop);
  push("margin-right", block.marginRight);
  push("margin-bottom", block.marginBottom);
  push("margin-left", block.marginLeft);
  push("padding-top", block.paddingTop);
  push("padding-right", block.paddingRight);
  push("padding-bottom", block.paddingBottom);
  push("padding-left", block.paddingLeft);
  push("font-family", block.fontFamily);
  push("font-size", block.fontSize);
  push("font-weight", block.fontWeight);
  push("line-height", block.lineHeight);
  push("letter-spacing", block.letterSpacing);
  push("text-align", block.textAlign);
  push("color", block.color);
  push("text-decoration", block.textDecoration);
  push("background-color", block.backgroundColor);
  push("background-image", block.backgroundGradient);
  if (block.backgroundImage) {
    const safeUrl = cleanCssVal(block.backgroundImage).replace(/["']/g, "");
    if (safeUrl) {
      decls.push(`background-image:url("${safeUrl}")`);
      decls.push(`background-size:${cleanCssVal(block.backgroundSize || "cover")}`);
      decls.push(`background-position:${cleanCssVal(block.backgroundPosition || "center")}`);
    }
  }
  if (block.borderWidth) {
    decls.push("border-style:solid");
    push("border-width", block.borderWidth);
  }
  push("border-color", block.borderColor);
  push("border-radius", block.borderRadius);
  push("box-shadow", block.boxShadow);
  push("opacity", block.opacity);
  if (block.rotation) {
    const rot = cleanCssVal(block.rotation);
    const baseT = block.transform ? `${cleanCssVal(block.transform)} ` : "";
    if (rot) decls.push(`transform:${baseT}rotate(${rot}deg)`);
  } else {
    push("transform", block.transform);
  }
  if (block.positionMode === "free") {
    decls.push("position:absolute");
    push("left", block.left);
    push("top", block.top);
  } else if (block.positionMode === "flow") {
    decls.push("position:relative");
    decls.push("left:auto");
    decls.push("top:auto");
  }
  push("z-index", block.zIndex);

  return decls.join(";");
}

export function buildResponsiveTreeCss(nodes: BuilderNode[]): string {
  const desktopRules: string[] = [];
  const tabletRules: string[] = [];
  const mobileRules: string[] = [];

  const visit = (list: BuilderNode[]) => {
    for (const node of list) {
      const sid = cleanSelectorId(node.id);
      if (sid && node.styles) {
        const dCss = styleBlockToCssDecls(node.styles.desktop);
        const tCss = styleBlockToCssDecls(node.styles.tablet);
        const mCss = styleBlockToCssDecls(node.styles.mobile);
        if (dCss) desktopRules.push(`[data-pub-node="${sid}"]{${dCss}}`);
        if (tCss) tabletRules.push(`[data-pub-node="${sid}"]{${tCss}}`);
        if (mCss) mobileRules.push(`[data-pub-node="${sid}"]{${mCss}}`);
      }
      if (node.children?.length) visit(node.children);
    }
  };

  visit(nodes);

  const parts: string[] = [];
  if (desktopRules.length) parts.push(desktopRules.join(""));
  if (tabletRules.length) parts.push(`@media (max-width:1024px){${tabletRules.join("")}}`);
  if (mobileRules.length) parts.push(`@media (max-width:767px){${mobileRules.join("")}}`);
  return parts.join("\n");
}
