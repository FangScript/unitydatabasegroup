import { createFileRoute } from "@tanstack/react-router";
import { ContractsManager } from "@/components/unity/contracts-manager";
import { pageHead } from "@/components/unity/shared";

export const Route = createFileRoute("/admin/contracts")({
  head: () =>
    pageHead(
      "Contracts & E-Signatures",
      "Contract lifecycle management, templates, internal approvals, and provider-backed electronic signature tracking.",
    ),
  component: ContractsManager,
});
