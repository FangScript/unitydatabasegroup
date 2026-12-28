export type AdminRole =
  "Super Admin" | "Administrator" | "Content Editor" | "Lead Manager" | "Viewer";

export type Permission =
  | "recruitment:manage"
  | "cms:read"
  | "cms:write"
  | "cms:publish"
  | "cms:delete"
  | "leads:read"
  | "leads:write"
  | "leads:export"
  | "media:write"
  | "media:delete"
  | "settings:write"
  | "seo:write"
  | "users:read"
  | "users:manage"
  | "audit:read"
  | "rag:manage"
  | "email:read"
  | "email:write"
  | "email:send"
  | "email:settings"
  | "contracts:read"
  | "contracts:prepare"
  | "contracts:approve"
  | "contracts:sign"
  | "finance:read"
  | "finance:approve"
  | "crm:read_all"
  | "crm:assign"
  | "crm:opportunities"
  | "crm:view_values"
  | "crm:convert_client"
  | "crm:settings"
  | "proposals:read"
  | "proposals:write"
  | "proposals:approve"
  | "proposals:send"
  | "projects:read"
  | "projects:write"
  | "projects:manage"
  | "time:write"
  | "time:approve"
  | "support:read"
  | "support:write"
  | "support:manage"
  | "hr:read"
  | "hr:manage";

const ALL_PERMISSIONS: Permission[] = [
  "recruitment:manage",
  "cms:read",
  "cms:write",
  "cms:publish",
  "cms:delete",
  "leads:read",
  "leads:write",
  "leads:export",
  "media:write",
  "media:delete",
  "settings:write",
  "seo:write",
  "users:read",
  "users:manage",
  "audit:read",
  "rag:manage",
  "email:read",
  "email:write",
  "email:send",
  "email:settings",
  "contracts:read",
  "contracts:prepare",
  "contracts:approve",
  "contracts:sign",
  "finance:read",
  "finance:approve",
  "crm:read_all",
  "crm:assign",
  "crm:opportunities",
  "crm:view_values",
  "crm:convert_client",
  "crm:settings",
  "proposals:read",
  "proposals:write",
  "proposals:approve",
  "proposals:send",
  "projects:read",
  "projects:write",
  "projects:manage",
  "time:write",
  "time:approve",
  "support:read",
  "support:write",
  "support:manage",
  "hr:read",
  "hr:manage",
];

export type ContractSignatoryPermission = "contracts:approve" | "contracts:sign";

const SIGNATORY_ONLY_PERMISSIONS = new Set<Permission>([
  "users:manage",
  "contracts:approve",
  "contracts:sign",
]);

const FINANCE_ONLY_PERMISSIONS = new Set<Permission>(["finance:approve"]);

const ROLE_PERMISSIONS: Record<string, Permission[]> = {
  "Super Admin": ALL_PERMISSIONS,
  Administrator: ALL_PERMISSIONS.filter(
    (p) => !SIGNATORY_ONLY_PERMISSIONS.has(p) && !FINANCE_ONLY_PERMISSIONS.has(p),
  ),
  "Content Editor": [
    "cms:read",
    "cms:write",
    "cms:publish",
    "media:write",
    "seo:write",
    "rag:manage",
  ],
  Editor: ["cms:read", "cms:write", "cms:publish", "media:write", "seo:write", "rag:manage"],
  "Lead Manager": [
    "cms:read",
    "leads:read",
    "leads:write",
    "leads:export",
    "crm:read_all",
    "crm:assign",
    "crm:opportunities",
    "crm:view_values",
    "crm:convert_client",
    "email:read",
    "email:write",
    "email:send",
    "proposals:read",
    "proposals:write",
    "proposals:send",
  ],
  Viewer: ["cms:read", "leads:read", "proposals:read", "projects:read", "support:read"],
};

export function hasPermission(role: string | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  const perms = ROLE_PERMISSIONS[role];
  if (!perms) return false;
  return perms.includes(permission);
}

/**
 * Dual-gate check for company-side contract approval and signing.
 * Requires BOTH the RBAC role permission AND explicit account-level
 * `is_authorized_signatory = true` — Super Admin alone is NOT sufficient.
 * Financial approval (`finance:approve`) is intentionally kept separate.
 */
export function canApproveOrSignContracts(
  role: string | null | undefined,
  isAuthorizedSignatory: boolean | null | undefined,
  permission: ContractSignatoryPermission,
): boolean {
  return isAuthorizedSignatory === true && hasPermission(role, permission);
}
