import type { ButtonHTMLAttributes, ReactNode } from "react";

export function AdminPage({ children }: { children: ReactNode }) {
  return <div className="admin-ui-page">{children}</div>;
}

export function AdminPageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="admin-ui-header">
      <div>
        {eyebrow && <p className="admin-ui-eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        {description && <p className="admin-ui-desc">{description}</p>}
      </div>
      {actions && <div className="admin-ui-actions">{actions}</div>}
    </div>
  );
}

export function AdminCard({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`admin-ui-card ${className}`.trim()}>{children}</div>;
}

export function AdminSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="admin-ui-card">
      <h2 className="admin-ui-section-title">{title}</h2>
      {children}
    </section>
  );
}

export function AdminButton({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger" | "ghost";
}) {
  return <button className={`btn-${variant} ${className}`.trim()} {...props} />;
}

export function AdminStatusBadge({
  tone = "default",
  children,
}: {
  tone?: "default" | "success" | "warning" | "danger";
  children: ReactNode;
}) {
  return (
    <span className={`admin-ui-badge${tone === "default" ? "" : ` ${tone}`}`}>{children}</span>
  );
}

export function AdminEmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="admin-ui-empty">
      <strong style={{ color: "var(--admin-ink)", fontSize: "0.98rem" }}>{title}</strong>
      <p style={{ margin: 0, maxWidth: "420px", fontSize: "0.86rem" }}>{description}</p>
      {action}
    </div>
  );
}
