import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { ContractsManager } from "@/components/unity/contracts-manager";
import { pageHead } from "@/components/unity/shared";

export const Route = createFileRoute("/admin/contracts")({
  validateSearch: z.object({
    proposalId: z.string().optional(),
    clientId: z.string().optional(),
    contractId: z.string().optional(),
  }),
  head: () =>
    pageHead(
      "Contracts & E-Signatures",
      "Contract lifecycle management, templates, internal approvals, and provider-backed electronic signature tracking.",
    ),
  component: AdminContractsPage,
});

function AdminContractsPage() {
  const { proposalId, clientId, contractId } = Route.useSearch();
  return (
    <ContractsManager
      initialProposalId={proposalId}
      initialClientId={clientId}
      initialContractId={contractId}
    />
  );
}
