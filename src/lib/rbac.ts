export type AdminRole =
  "Super Admin" | "Administrator" | "Content Editor" | "Lead Manager" | "Viewer";

export type Permission =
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
  | "email:settings";

const ALL_PERMISSIONS: Permission[] = [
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
];

const ROLE_PERMISSIONS: Record<string, Permission[]> = {
  "Super Admin": ALL_PERMISSIONS,
  Administrator: ALL_PERMISSIONS.filter((p) => p !== "users:manage"),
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
    "email:read",
    "email:write",
    "email:send",
  ],
  Viewer: ["cms:read", "leads:read"],
};

export function hasPermission(role: string | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  const perms = ROLE_PERMISSIONS[role];
  if (!perms) return false;
  return perms.includes(permission);
}
