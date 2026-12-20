import { Award, ShieldCheck } from "lucide-react";
import { DEFAULT_CERTIFICATE_TEMPLATE, type CertificateTemplateData } from "@/lib/demo-data";

export function CertificateCard({
  template,
  recipientName,
  courseTitle,
  certificateCode,
  issuedDate,
}: {
  template?: CertificateTemplateData | undefined;
  recipientName: string;
  courseTitle: string;
  certificateCode: string;
  issuedDate: string;
}) {
  const tpl = { ...DEFAULT_CERTIFICATE_TEMPLATE, ...(template ?? {}) };
  return (
    <div
      className="unity-certificate-card"
      style={{
        background: "linear-gradient(135deg, #ffffff 0%, #f8f5ff 100%)",
        border: "2px solid #7c3aed",
        borderRadius: "18px",
        padding: "2.25rem 2rem",
        boxShadow: "0 18px 45px rgba(88, 28, 135, 0.12)",
        position: "relative",
        textAlign: "center",
        color: "#1e1b4b",
      }}
    >
      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: "0.45rem",
          padding: "0.35rem 0.9rem",
          borderRadius: "999px",
          background: "#ede9fe",
          color: "#5b21b6",
          fontSize: "0.75rem",
          fontWeight: 700,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          marginBottom: "0.9rem",
        }}
      >
        <ShieldCheck size={14} />
        {tpl.sealText}
      </div>
      <div style={{ display: "flex", justifyContent: "center", marginBottom: "0.5rem" }}>
        <Award size={36} color="#6d28d9" />
      </div>
      <p style={{ fontSize: "0.9rem", fontWeight: 600, color: "#6d28d9", margin: 0 }}>
        {tpl.organizationName}
      </p>
      <h3 style={{ fontSize: "1.75rem", margin: "0.35rem 0 0.75rem", color: "#1e1b4b" }}>
        {tpl.title}
      </h3>
      <p
        style={{
          fontSize: "0.85rem",
          textTransform: "uppercase",
          letterSpacing: "0.08em",
          opacity: 0.7,
        }}
      >
        {tpl.subtitle}
      </p>
      <div
        style={{
          fontSize: "1.6rem",
          fontWeight: 700,
          margin: "0.5rem auto 0.75rem",
          paddingBottom: "0.4rem",
          borderBottom: "2px solid rgba(124, 58, 237, 0.25)",
          maxWidth: "420px",
          color: "#3b0764",
        }}
      >
        {recipientName || "Your Name Here"}
      </div>
      <p style={{ maxWidth: "520px", margin: "0 auto 0.6rem", fontSize: "0.95rem", opacity: 0.85 }}>
        {tpl.bodyText}
      </p>
      <p style={{ fontSize: "1.15rem", fontWeight: 700, color: "#5b21b6", marginBottom: "1.5rem" }}>
        {courseTitle || "Selected Training Course"}
      </p>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          gap: "1rem",
          flexWrap: "wrap",
          borderTop: "1px solid rgba(124, 58, 237, 0.18)",
          paddingTop: "1rem",
          fontSize: "0.82rem",
        }}
      >
        <div style={{ textAlign: "left" }}>
          <strong style={{ display: "block", fontSize: "0.92rem" }}>{tpl.signatoryName}</strong>
          <span style={{ opacity: 0.72 }}>{tpl.signatoryTitle}</span>
        </div>
        <div style={{ textAlign: "right" }}>
          <strong style={{ display: "block" }}>ID: {certificateCode}</strong>
          <span style={{ opacity: 0.72 }}>Issued: {issuedDate}</span>
        </div>
      </div>
    </div>
  );
}
