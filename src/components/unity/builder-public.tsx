import { useEffect, useState, type ReactNode } from "react";
import type { BuilderDocument, BuilderNode } from "@/lib/builder/types";
import { getDraftPreviewTreeFn, getPublishedPageTreeFn } from "@/lib/cms";
import { PageTreeRenderer, type ReusableBlockMap } from "./builder-renderer";

export type LoadedPublishedPage = {
  page: {
    id: string;
    slug: string;
    title: string;
    seoTitle: string;
    seoDescription: string;
    canonicalUrl: string;
    ogImage: string;
    robots: string;
  };
  tree: BuilderDocument | null;
  reusableBlocks: { id: string; name: string; tree: BuilderNode }[];
} | null;

export function BuilderPublicOverride({
  slug,
  initialData,
  children,
}: {
  slug: string;
  initialData?: LoadedPublishedPage;
  children: ReactNode;
}) {
  const [published, setPublished] = useState<{
    tree: BuilderDocument;
    reusableBlocks: ReusableBlockMap;
  } | null>(() => {
    if (initialData?.tree && initialData.tree.children.length > 0) {
      return {
        tree: initialData.tree,
        reusableBlocks: Object.fromEntries(
          (initialData.reusableBlocks ?? []).map((b) => [b.id, b.tree]),
        ),
      };
    }
    return null;
  });

  const [isDraftPreview, setIsDraftPreview] = useState(false);

  useEffect(() => {
    let active = true;
    const isPreview =
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("preview") === "draft";

    if (isPreview) {
      void getDraftPreviewTreeFn({ data: { slug } })
        .then((res) => {
          if (active && res?.tree && res.tree.children.length > 0) {
            const map: ReusableBlockMap = Object.fromEntries(
              (res.reusableBlocks ?? []).map((b) => [b.id, b.tree]),
            );
            setPublished({ tree: res.tree, reusableBlocks: map });
            setIsDraftPreview(true);
          }
        })
        .catch(() => {
          // Unauthorized or missing draft — stay on published view
        });
      return () => {
        active = false;
      };
    }

    if (initialData !== undefined) return;
    void getPublishedPageTreeFn({ data: { slug } })
      .then((res) => {
        if (active && res?.tree && res.tree.children.length > 0) {
          const map: ReusableBlockMap = Object.fromEntries(
            (res.reusableBlocks ?? []).map((b) => [b.id, b.tree]),
          );
          setPublished({ tree: res.tree, reusableBlocks: map });
        }
      })
      .catch(() => {
        // Fallback to static React page component if no builder document is published
      });
    return () => {
      active = false;
    };
  }, [slug, initialData]);

  if (published) {
    return (
      <>
        {isDraftPreview && (
          <div
            style={{
              background: "#4c1d95",
              color: "#fff",
              textAlign: "center",
              padding: "6px 12px",
              fontSize: "12px",
              fontWeight: 600,
            }}
          >
            Draft Preview Mode — Unpublished changes visible only to administrators
          </div>
        )}
        <PageTreeRenderer doc={published.tree} reusableMap={published.reusableBlocks} />
      </>
    );
  }
  return <>{children}</>;
}
