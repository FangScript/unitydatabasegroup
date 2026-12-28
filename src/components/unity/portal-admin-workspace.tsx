import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Building2,
  KeyRound,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  AdminButton,
  AdminCard,
  AdminEmptyState,
  AdminPage,
  AdminPageHeader,
  AdminSection,
  AdminStatusBadge,
} from "./admin-ui";
import {
  addPortalMembershipFn,
  createPortalAdminUserFn,
  listPortalAdminWorkspaceFn,
  removePortalMembershipFn,
  resetPortalUserPasswordFn,
  updatePortalUserStatusFn,
} from "@/lib/portal-server";

type PortalAdminData = Awaited<ReturnType<typeof listPortalAdminWorkspaceFn>>;
type PortalRole = "Client Administrator" | "Client User";
type PortalStatus = "Active" | "Invited" | "Suspended";

function isForbiddenError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /forbidden|unauthorized/i.test(msg);
}

function statusTone(status: string): "default" | "success" | "warning" | "danger" {
  if (status === "Active") return "success";
  if (status === "Invited") return "warning";
  if (status === "Suspended") return "danger";
  return "default";
}

export function PortalAdminWorkspace() {
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [workspace, setWorkspace] = useState<PortalAdminData | null>(null);
  const [searchQuery, setSearchQuery] = useState("");

  const [showCreateUser, setShowCreateUser] = useState(false);
  const [creatingUser, setCreatingUser] = useState(false);
  const [createForm, setCreateForm] = useState({
    fullName: "",
    email: "",
    password: "",
    clientId: "",
    role: "Client User" as PortalRole,
  });

  const [membershipUserId, setMembershipUserId] = useState<string | null>(null);
  const [membershipForm, setMembershipForm] = useState({
    clientId: "",
    role: "Client User" as PortalRole,
  });
  const [savingMembership, setSavingMembership] = useState(false);

  const [resetUserId, setResetUserId] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resettingPassword, setResettingPassword] = useState(false);

  const [busyKey, setBusyKey] = useState<string | null>(null);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await listPortalAdminWorkspaceFn({});
      setWorkspace(res);
      setForbidden(false);
      if (res.clients.length > 0) {
        setCreateForm((prev) => (prev.clientId ? prev : { ...prev, clientId: res.clients[0]!.id }));
        setMembershipForm((prev) =>
          prev.clientId ? prev : { ...prev, clientId: res.clients[0]!.id },
        );
      }
    } catch (err) {
      if (isForbiddenError(err)) {
        setForbidden(true);
      } else {
        const msg = err instanceof Error ? err.message : "Failed to load portal users.";
        setErrorMsg(msg);
        toast.error(msg);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspace();
  }, [loadWorkspace]);

  const canManage = workspace?.canManage ?? false;
  const users = useMemo(() => workspace?.users ?? [], [workspace?.users]);
  const clients = useMemo(() => workspace?.clients ?? [], [workspace?.clients]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => {
      const orgs = u.memberships.map((m) => m.companyName).join(" ");
      return `${u.fullName} ${u.email} ${u.status} ${orgs}`.toLowerCase().includes(q);
    });
  }, [users, searchQuery]);

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    if (!canManage) return;
    if (createForm.password.length < 12) {
      toast.error("Password must be at least 12 characters.");
      return;
    }
    setCreatingUser(true);
    try {
      await createPortalAdminUserFn({
        data: {
          fullName: createForm.fullName.trim(),
          email: createForm.email.trim(),
          password: createForm.password,
          clientId: createForm.clientId,
          role: createForm.role,
        },
      });
      toast.success("Client portal user provisioned locally (no email sent).");
      setShowCreateUser(false);
      setCreateForm((prev) => ({
        fullName: "",
        email: "",
        password: "",
        clientId: clients[0]?.id ?? prev.clientId,
        role: "Client User",
      }));
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create portal user.");
    } finally {
      setCreatingUser(false);
    }
  }

  async function handleAddMembership(e: React.FormEvent) {
    e.preventDefault();
    if (!canManage || !membershipUserId) return;
    setSavingMembership(true);
    try {
      await addPortalMembershipFn({
        data: {
          clientUserId: membershipUserId,
          clientId: membershipForm.clientId,
          role: membershipForm.role,
        },
      });
      toast.success("Client organization membership added.");
      setMembershipUserId(null);
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add membership.");
    } finally {
      setSavingMembership(false);
    }
  }

  async function handleRemoveMembership(clientUserId: string, clientId: string) {
    if (!canManage) return;
    const key = `rm:${clientUserId}:${clientId}`;
    setBusyKey(key);
    try {
      await removePortalMembershipFn({ data: { clientUserId, clientId } });
      toast.success("Organization membership removed.");
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove membership.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleStatusChange(clientUserId: string, status: PortalStatus) {
    if (!canManage) return;
    const key = `st:${clientUserId}`;
    setBusyKey(key);
    try {
      await updatePortalUserStatusFn({ data: { clientUserId, status } });
      toast.success(`Portal user status updated to ${status}.`);
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update user status.");
    } finally {
      setBusyKey(null);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!canManage || !resetUserId) return;
    if (newPassword.length < 12) {
      toast.error("New password must be at least 12 characters.");
      return;
    }
    setResettingPassword(true);
    try {
      await resetPortalUserPasswordFn({
        data: {
          clientUserId: resetUserId,
          newPassword,
        },
      });
      toast.success("Portal password reset locally and existing client sessions revoked.");
      setResetUserId(null);
      setNewPassword("");
      await loadWorkspace();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to reset password.");
    } finally {
      setResettingPassword(false);
    }
  }

  if (forbidden) {
    return (
      <AdminPage>
        <AdminPageHeader
          eyebrow="CLIENT PORTAL ACCESS"
          title="Client Portal Management"
          description="Provision external client users and manage tenant organization memberships."
        />
        <AdminCard>
          <AdminEmptyState
            title="Access Restricted"
            description="Your role does not include users:read permission. Contact a Super Admin or Administrator to view Client Portal accounts."
          />
        </AdminCard>
      </AdminPage>
    );
  }

  const membershipTargetUser = users.find((u) => u.id === membershipUserId) ?? null;
  const resetTargetUser = users.find((u) => u.id === resetUserId) ?? null;

  return (
    <AdminPage>
      <AdminPageHeader
        eyebrow="CLIENT PORTAL ACCESS"
        title="Client Portal Management"
        description="Manage external client portal accounts, organization memberships, active/suspended status, and local credential resets."
        actions={
          <div className="admin-ui-actions">
            <Link to="/portal" className="btn-secondary">
              Open Client Portal <ArrowUpRight size={15} />
            </Link>
            <AdminButton
              type="button"
              variant="secondary"
              onClick={() => void loadWorkspace()}
              disabled={loading}
            >
              <RefreshCw size={15} /> Refresh
            </AdminButton>
            {canManage && (
              <AdminButton
                type="button"
                variant="primary"
                onClick={() => setShowCreateUser((v) => !v)}
              >
                <UserPlus size={15} /> New Portal User
              </AdminButton>
            )}
          </div>
        }
      />

      {/* Local Credential Management Notice (Zero outbound emails) */}
      <div
        style={{
          padding: "0.8rem 1rem",
          borderRadius: "10px",
          background: "#f5f0ff",
          border: "1px solid var(--admin-border-strong)",
          color: "var(--admin-ink)",
          display: "flex",
          alignItems: "center",
          gap: "0.65rem",
          fontSize: "0.85rem",
        }}
      >
        <ShieldCheck size={18} style={{ flexShrink: 0 }} />
        <span>
          <strong>Local Credential Management:</strong> Creating portal users or resetting passwords
          never sends automated emails. Share provisioned credentials securely with your client
          contact for sign-in at <Link to="/portal">/portal</Link>.
        </span>
      </div>

      {!canManage && workspace && (
        <div
          style={{
            padding: "0.75rem 1rem",
            borderRadius: "10px",
            background: "#fffbeb",
            border: "1px solid #fde68a",
            color: "#92400e",
            display: "flex",
            alignItems: "center",
            gap: "0.6rem",
            fontSize: "0.84rem",
          }}
        >
          <ShieldAlert size={17} />
          <span>
            Read-only mode: Provisioning portal users, managing memberships, and resetting passwords
            require <strong>users:manage</strong> (Super Admin).
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="hiring-error-banner" role="alert">
          <span>{errorMsg}</span>
          <AdminButton type="button" variant="secondary" onClick={() => void loadWorkspace()}>
            Retry
          </AdminButton>
        </div>
      )}

      {/* KPI Strip */}
      <div className="dashboard-stats">
        <article className="stat-card">
          <span>Portal Users</span>
          <strong>{users.length}</strong>
        </article>
        <article className="stat-card">
          <span>Active Accounts</span>
          <strong>{users.filter((u) => u.status === "Active").length}</strong>
        </article>
        <article className="stat-card">
          <span>Suspended</span>
          <strong>{users.filter((u) => u.status === "Suspended").length}</strong>
        </article>
        <article className="stat-card">
          <span>Client Organizations</span>
          <strong>{clients.length}</strong>
        </article>
      </div>

      {/* Create Portal User Form */}
      {showCreateUser && canManage && (
        <AdminSection title="Provision Client Portal User">
          {clients.length === 0 ? (
            <AdminEmptyState
              title="No Client Organizations Available"
              description="Convert a lead or create a Client in Sales & CRM -> Clients before provisioning portal access."
            />
          ) : (
            <form onSubmit={handleCreateUser} style={{ display: "grid", gap: "0.9rem" }}>
              <div className="crm-form-row-3">
                <label>
                  Full Name *
                  <input
                    required
                    value={createForm.fullName}
                    onChange={(e) => setCreateForm((f) => ({ ...f, fullName: e.target.value }))}
                    placeholder="e.g. Jordan Mercer"
                  />
                </label>
                <label>
                  Email Address *
                  <input
                    type="email"
                    required
                    value={createForm.email}
                    onChange={(e) => setCreateForm((f) => ({ ...f, email: e.target.value }))}
                    placeholder="client.contact@example.com"
                  />
                </label>
                <label>
                  Initial Password (min 12 chars) *
                  <input
                    type="password"
                    minLength={12}
                    required
                    value={createForm.password}
                    onChange={(e) => setCreateForm((f) => ({ ...f, password: e.target.value }))}
                    placeholder="Minimum 12 characters"
                  />
                </label>
              </div>

              <div className="crm-form-row-2">
                <label>
                  Primary Client Organization *
                  <select
                    required
                    value={createForm.clientId}
                    onChange={(e) => setCreateForm((f) => ({ ...f, clientId: e.target.value }))}
                  >
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.companyName} ({c.status})
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Portal Role
                  <select
                    value={createForm.role}
                    onChange={(e) =>
                      setCreateForm((f) => ({ ...f, role: e.target.value as PortalRole }))
                    }
                  >
                    <option value="Client User">Client User</option>
                    <option value="Client Administrator">Client Administrator</option>
                  </select>
                </label>
              </div>

              <div className="hiring-form-actions">
                <AdminButton
                  type="button"
                  variant="secondary"
                  onClick={() => setShowCreateUser(false)}
                >
                  Cancel
                </AdminButton>
                <AdminButton type="submit" variant="primary" disabled={creatingUser}>
                  {creatingUser ? "Creating..." : "Create Portal User"}
                </AdminButton>
              </div>
            </form>
          )}
        </AdminSection>
      )}

      {/* Add Membership Panel */}
      {membershipTargetUser && canManage && (
        <AdminCard>
          <div style={{ display: "grid", gap: "0.9rem" }}>
            <div className="hiring-drawer-head">
              <div>
                <h2 style={{ margin: 0 }}>
                  Add Organization Membership — {membershipTargetUser.fullName}
                </h2>
                <p className="hiring-drawer-meta">{membershipTargetUser.email}</p>
              </div>
              <AdminButton type="button" variant="ghost" onClick={() => setMembershipUserId(null)}>
                <X size={16} /> Close
              </AdminButton>
            </div>

            <form onSubmit={handleAddMembership} className="hiring-action-form">
              <div className="crm-form-row-2">
                <label>
                  Client Organization *
                  <select
                    required
                    value={membershipForm.clientId}
                    onChange={(e) => setMembershipForm((f) => ({ ...f, clientId: e.target.value }))}
                  >
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.companyName}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Membership Role
                  <select
                    value={membershipForm.role}
                    onChange={(e) =>
                      setMembershipForm((f) => ({ ...f, role: e.target.value as PortalRole }))
                    }
                  >
                    <option value="Client User">Client User</option>
                    <option value="Client Administrator">Client Administrator</option>
                  </select>
                </label>
              </div>
              <div className="hiring-form-actions">
                <AdminButton
                  type="button"
                  variant="secondary"
                  onClick={() => setMembershipUserId(null)}
                >
                  Cancel
                </AdminButton>
                <AdminButton type="submit" variant="primary" disabled={savingMembership}>
                  <Building2 size={14} />{" "}
                  {savingMembership ? "Adding..." : "Add Organization Membership"}
                </AdminButton>
              </div>
            </form>
          </div>
        </AdminCard>
      )}

      {/* Reset Password Panel */}
      {resetTargetUser && canManage && (
        <AdminCard>
          <div style={{ display: "grid", gap: "0.9rem" }}>
            <div className="hiring-drawer-head">
              <div>
                <h2 style={{ margin: 0 }}>
                  Reset Local Portal Password — {resetTargetUser.fullName}
                </h2>
                <p className="hiring-drawer-meta">
                  {resetTargetUser.email} · Existing client sessions will be immediately revoked.
                </p>
              </div>
              <AdminButton
                type="button"
                variant="ghost"
                onClick={() => {
                  setResetUserId(null);
                  setNewPassword("");
                }}
              >
                <X size={16} /> Close
              </AdminButton>
            </div>

            <form onSubmit={handleResetPassword} className="hiring-action-form">
              <label>
                New Password (minimum 12 characters) *
                <input
                  type="password"
                  minLength={12}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter new local password"
                />
              </label>
              <div className="hiring-form-actions">
                <AdminButton
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setResetUserId(null);
                    setNewPassword("");
                  }}
                >
                  Cancel
                </AdminButton>
                <AdminButton type="submit" variant="primary" disabled={resettingPassword}>
                  <KeyRound size={14} /> {resettingPassword ? "Resetting..." : "Reset Password"}
                </AdminButton>
              </div>
            </form>
          </div>
        </AdminCard>
      )}

      {/* Portal Users & Memberships Table */}
      <AdminSection title="Portal Users & Tenant Memberships">
        <div className="hiring-toolbar">
          <div className="search-field hiring-search">
            <input
              aria-label="Search portal users"
              placeholder="Search name, email, organization..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        {loading && !workspace ? (
          <p style={{ margin: 0 }}>Loading portal users...</p>
        ) : filteredUsers.length === 0 ? (
          <AdminEmptyState
            title="No Client Portal Users"
            description="Provision a portal user account to grant external client access at /portal."
          />
        ) : (
          <div className="admin-table-wrap table-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Status</th>
                  <th>Organization Memberships</th>
                  <th>Last Login</th>
                  {canManage && <th className="actions-heading">Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <strong>{user.fullName}</strong>
                      <small style={{ display: "block", color: "var(--admin-ink-soft)" }}>
                        {user.email}
                      </small>
                    </td>
                    <td>
                      {canManage ? (
                        <select
                          aria-label={`Status for ${user.fullName}`}
                          value={user.status}
                          disabled={busyKey === `st:${user.id}`}
                          onChange={(e) =>
                            void handleStatusChange(user.id, e.target.value as PortalStatus)
                          }
                          style={{ minWidth: "120px" }}
                        >
                          <option value="Active">Active</option>
                          <option value="Invited">Invited</option>
                          <option value="Suspended">Suspended</option>
                        </select>
                      ) : (
                        <AdminStatusBadge tone={statusTone(user.status)}>
                          {user.status}
                        </AdminStatusBadge>
                      )}
                    </td>
                    <td>
                      {user.memberships.length === 0 ? (
                        <span style={{ color: "var(--admin-ink-soft)" }}>No memberships</span>
                      ) : (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
                          {user.memberships.map((m) => (
                            <span key={m.id} className="admin-ui-badge" style={{ gap: "0.35rem" }}>
                              <Users size={12} />
                              {m.companyName} ({m.role})
                              {canManage && (
                                <button
                                  type="button"
                                  aria-label={`Remove ${m.companyName} membership`}
                                  disabled={busyKey === `rm:${user.id}:${m.clientId}`}
                                  onClick={() => void handleRemoveMembership(user.id, m.clientId)}
                                  style={{
                                    border: 0,
                                    background: "transparent",
                                    color: "inherit",
                                    cursor: "pointer",
                                    padding: 0,
                                    display: "inline-flex",
                                    alignItems: "center",
                                  }}
                                >
                                  <Trash2 size={12} />
                                </button>
                              )}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td>
                      {user.lastLoginAt
                        ? new Date(user.lastLoginAt).toLocaleString()
                        : "Never signed in"}
                    </td>
                    {canManage && (
                      <td className="actions-heading">
                        <div className="table-actions">
                          <AdminButton
                            type="button"
                            variant="secondary"
                            onClick={() => {
                              setMembershipUserId(user.id);
                              setResetUserId(null);
                            }}
                          >
                            <Plus size={14} /> Org
                          </AdminButton>
                          <AdminButton
                            type="button"
                            variant="secondary"
                            onClick={() => {
                              setResetUserId(user.id);
                              setMembershipUserId(null);
                              setNewPassword("");
                            }}
                          >
                            <KeyRound size={14} /> Reset Password
                          </AdminButton>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdminSection>
    </AdminPage>
  );
}
