import { ArrowDown, ArrowUp, Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import { ConsultationBanner, SectionLabel } from "./shared";
import { ServiceCards, TechnologyGrid } from "./home";
import { Process } from "./public-pages";

export const APPROVED_BLOCK_TYPES = [
  { type: "hero", label: "Hero Section" },
  { type: "rich_text", label: "Rich Text" },
  { type: "image_text", label: "Image & Text" },
  { type: "services_grid", label: "Services Grid" },
  { type: "feature_cards", label: "Feature Cards" },
  { type: "process_timeline", label: "Process Timeline" },
  { type: "testimonials", label: "Testimonials" },
  { type: "case_studies", label: "Case Studies" },
  { type: "faq_accordion", label: "FAQ Accordion" },
  { type: "technology_grid", label: "Technology Grid" },
  { type: "cta_banner", label: "CTA Banner" },
  { type: "blog_preview", label: "Blog Preview" },
  { type: "contact_section", label: "Contact Section" },
] as const;

export type PageBlock = {
  id?: string;
  blockType: string;
  sortOrder: number;
  visible: boolean;
  config: Record<string, string | number | boolean | null>;
};

export function PageBlockEditor({
  blocks,
  onChange,
}: {
  blocks: PageBlock[];
  onChange: (next: PageBlock[]) => void;
}) {
  function move(index: number, dir: -1 | 1) {
    const target = index + dir;
    if (target < 0 || target >= blocks.length) return;
    const next = [...blocks];
    const [removed] = next.splice(index, 1);
    if (removed) next.splice(target, 0, removed);
    onChange(next.map((b, i) => ({ ...b, sortOrder: i })));
  }

  function addBlock(blockType: string) {
    const label = APPROVED_BLOCK_TYPES.find((b) => b.type === blockType)?.label ?? blockType;
    onChange([
      ...blocks,
      {
        blockType,
        sortOrder: blocks.length,
        visible: true,
        config: { heading: label, body: "" },
      },
    ]);
  }

  return (
    <div style={{ display: "grid", gap: "12px" }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
        {APPROVED_BLOCK_TYPES.map((b) => (
          <button
            key={b.type}
            type="button"
            className="button button-outline"
            style={{ padding: "6px 10px", fontSize: "11px", minHeight: "auto" }}
            onClick={() => addBlock(b.type)}
          >
            <Plus size={12} /> {b.label}
          </button>
        ))}
      </div>

      {blocks.length === 0 ? (
        <p style={{ fontSize: "12px", color: "var(--muted-foreground)" }}>
          No custom blocks configured for this page yet. Add an approved section above.
        </p>
      ) : (
        blocks.map((block, idx) => (
          <div
            key={`${block.blockType}-${idx}`}
            style={{
              padding: "12px",
              borderRadius: "10px",
              border: "1px solid var(--border)",
              background: "var(--background)",
              display: "grid",
              gap: "8px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <strong style={{ fontSize: "12px" }}>
                #{idx + 1} ·{" "}
                {APPROVED_BLOCK_TYPES.find((b) => b.type === block.blockType)?.label ??
                  block.blockType}
              </strong>
              <span style={{ marginLeft: "auto", display: "flex", gap: "4px" }}>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Toggle visibility"
                  onClick={() =>
                    onChange(blocks.map((b, i) => (i === idx ? { ...b, visible: !b.visible } : b)))
                  }
                >
                  {block.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Move up"
                  onClick={() => move(idx, -1)}
                >
                  <ArrowUp size={14} />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Move down"
                  onClick={() => move(idx, 1)}
                >
                  <ArrowDown size={14} />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Remove block"
                  onClick={() =>
                    onChange(
                      blocks.filter((_, i) => i !== idx).map((b, i) => ({ ...b, sortOrder: i })),
                    )
                  }
                >
                  <Trash2 size={14} />
                </button>
              </span>
            </div>
            <input
              placeholder="Section Heading"
              value={String(block.config["heading"] ?? "")}
              onChange={(e) =>
                onChange(
                  blocks.map((b, i) =>
                    i === idx ? { ...b, config: { ...b.config, heading: e.target.value } } : b,
                  ),
                )
              }
              style={{ padding: "7px 10px", fontSize: "12px" }}
            />
            <textarea
              rows={2}
              placeholder="Section description / body"
              value={String(block.config["body"] ?? "")}
              onChange={(e) =>
                onChange(
                  blocks.map((b, i) =>
                    i === idx ? { ...b, config: { ...b.config, body: e.target.value } } : b,
                  ),
                )
              }
              style={{ padding: "7px 10px", fontSize: "12px" }}
            />
          </div>
        ))
      )}
    </div>
  );
}

/** Reusable renderer for approved CMS page blocks. */
export function PageBlockRenderer({ blocks }: { blocks: PageBlock[] }) {
  return (
    <>
      {blocks
        .filter((b) => b.visible)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((block, idx) => {
          const heading = String(block.config["heading"] ?? "");
          const body = String(block.config["body"] ?? "");
          switch (block.blockType) {
            case "services_grid":
              return (
                <section key={idx} className="container page-section">
                  {heading && <h2>{heading}</h2>}
                  <ServiceCards all />
                </section>
              );
            case "process_timeline":
              return <Process key={idx} />;
            case "technology_grid":
              return (
                <section key={idx} className="container page-section">
                  {heading && <h2>{heading}</h2>}
                  <TechnologyGrid />
                </section>
              );
            case "cta_banner":
              return <ConsultationBanner key={idx} />;
            default:
              return (
                <section key={idx} className="container page-section">
                  <SectionLabel>{block.blockType.replace("_", " ").toUpperCase()}</SectionLabel>
                  {heading && <h2>{heading}</h2>}
                  {body && <p>{body}</p>}
                </section>
              );
          }
        })}
    </>
  );
}
