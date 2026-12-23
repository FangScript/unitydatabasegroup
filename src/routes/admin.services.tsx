import { createFileRoute } from "@tanstack/react-router";
import { ServicesCatalogManager } from "@/components/unity/services-catalog-manager";
import { pageHead } from "@/components/unity/shared";

export const Route = createFileRoute("/admin/services")({
  head: () =>
    pageHead(
      "Services Catalog",
      "Unified CMS management for business divisions, services, AI capabilities, media, relationships, and publication state.",
    ),
  component: ServicesCatalogManager,
});
