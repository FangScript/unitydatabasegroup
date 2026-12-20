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
        backgroundColor: "#fbf9f3",
        backgroundImage:
          "radial-gradient(rgba(124, 58, 237, 0.045) 1px, transparent 1px), linear-gradient(135deg, #fdfbf7 0%, #f5f0ff 100%)",
        backgroundSize: "14px 14px, 100% 100%",
        borderRadius: "12px",
        padding: "1.1rem",
        boxShadow: "0 20px 50px rgba(59, 7, 100, 0.16)",
        position: "relative",
        overflow: "hidden",
        color: "#2e1065",
        fontFamily: "Georgia, 'Times New Roman', serif",
      }}
    >
      {/* Top-right lavender & gold wave */}
      <svg
        viewBox="0 0 320 140"
        aria-hidden="true"
        style={{
          position: "absolute",
          top: 0,
          right: 0,
          width: "220px",
          height: "96px",
          pointerEvents: "none",
          zIndex: 2,
        }}
      >
        <defs>
          <linearGradient id="cert-wave-purple-tr" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#7c3aed" />
            <stop offset="100%" stopColor="#4c1d95" />
          </linearGradient>
          <linearGradient id="cert-wave-gold-tr" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#e6c465" />
            <stop offset="100%" stopColor="#b8892b" />
          </linearGradient>
        </defs>
        <path
          d="M40,0 C110,60 220,30 320,120 L320,0 Z"
          fill="url(#cert-wave-gold-tr)"
          opacity="0.95"
        />
        <path d="M60,0 C130,52 230,22 320,104 L320,0 Z" fill="url(#cert-wave-purple-tr)" />
      </svg>

      {/* Bottom-left lavender & gold wave */}
      <svg
        viewBox="0 0 320 140"
        aria-hidden="true"
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          width: "220px",
          height: "96px",
          pointerEvents: "none",
          zIndex: 2,
        }}
      >
        <defs>
          <linearGradient id="cert-wave-purple-bl" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#4c1d95" />
            <stop offset="100%" stopColor="#7c3aed" />
          </linearGradient>
          <linearGradient id="cert-wave-gold-bl" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#b8892b" />
            <stop offset="100%" stopColor="#e6c465" />
          </linearGradient>
        </defs>
        <path
          d="M0,20 C100,110 210,80 280,140 L0,140 Z"
          fill="url(#cert-wave-gold-bl)"
          opacity="0.95"
        />
        <path d="M0,36 C90,118 200,88 260,140 L0,140 Z" fill="url(#cert-wave-purple-bl)" />
      </svg>

      {/* Ornate double gold inner frame */}
      <div
        style={{
          border: "2px solid #c9a24b",
          padding: "5px",
          position: "relative",
          zIndex: 1,
        }}
      >
        <div
          style={{
            border: "1px dashed #d4b25f",
            padding: "2rem 2.25rem 1.75rem",
            textAlign: "center",
            position: "relative",
          }}
        >
          {/* Top-left lavender & gold ribbon rosette */}
          <svg
            viewBox="0 0 90 120"
            aria-hidden="true"
            style={{
              position: "absolute",
              top: "1.1rem",
              left: "1.5rem",
              width: "68px",
              height: "90px",
            }}
          >
            <path d="M28,62 L18,112 L34,100 L44,112 L44,62 Z" fill="#5b21b6" />
            <path d="M46,62 L46,112 L56,100 L72,112 L62,62 Z" fill="#6d28d9" />
            <circle cx="45" cy="40" r="30" fill="#4c1d95" stroke="#d4af37" strokeWidth="3" />
            <circle cx="45" cy="40" r="22" fill="#e8c872" stroke="#b8892b" strokeWidth="2" />
            <circle cx="45" cy="40" r="16" fill="#f7e4a3" />
          </svg>

          <p
            style={{
              fontSize: "0.78rem",
              fontFamily: "system-ui, sans-serif",
              fontWeight: 700,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              color: "#6d28d9",
              margin: "0 0 0.25rem",
            }}
          >
            {tpl.organizationName}
          </p>
          <h3
            style={{
              fontSize: "2.15rem",
              fontWeight: 800,
              letterSpacing: "0.06em",
              margin: 0,
              color: "#3b0764",
              lineHeight: 1.1,
            }}
          >
            {tpl.title}
          </h3>
          <p
            style={{
              fontSize: "1.05rem",
              letterSpacing: "0.16em",
              textTransform: "uppercase",
              margin: "0.2rem 0 1.25rem",
              color: "#4c1d95",
            }}
          >
            {tpl.subtitle}
          </p>

          <p
            style={{
              fontSize: "0.9rem",
              fontWeight: 600,
              margin: "0 0 0.45rem",
              color: "#3b0764",
            }}
          >
            {tpl.sealText}
          </p>

          <div
            style={{
              fontSize: "2.1rem",
              fontStyle: "italic",
              fontWeight: 600,
              color: "#b48a35",
              margin: "0.25rem auto 0.65rem",
              paddingBottom: "0.35rem",
              borderBottom: "1.5px solid #c9a24b",
              maxWidth: "430px",
              lineHeight: 1.2,
            }}
          >
            {recipientName || "Participant Name"}
          </div>

          <p
            style={{
              maxWidth: "520px",
              margin: "0.5rem auto 0.3rem",
              fontSize: "0.92rem",
              lineHeight: 1.5,
              color: "#2e1065",
            }}
          >
            {tpl.bodyText}
          </p>
          <p
            style={{
              fontSize: "1.05rem",
              fontWeight: 700,
              color: "#5b21b6",
              margin: "0 0 1.5rem",
            }}
          >
            {courseTitle || "Selected Training Course"}
          </p>

          {/* Dual signature blocks */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(2, minmax(140px, 1fr))",
              gap: "2rem",
              maxWidth: "460px",
              margin: "0 auto 1.1rem",
              alignItems: "end",
            }}
          >
            <div>
              <svg viewBox="0 0 140 36" width="120" height="32" aria-hidden="true">
                <path
                  d="M12,26 C26,8 42,30 56,14 C64,6 70,24 84,18 C98,12 114,20 130,16"
                  fill="none"
                  stroke="#4c1d95"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
              <div style={{ borderTop: "1.2px solid #c9a24b", paddingTop: "0.35rem" }}>
                <strong
                  style={{
                    display: "block",
                    fontSize: "0.85rem",
                    letterSpacing: "0.06em",
                    color: "#3b0764",
                  }}
                >
                  {tpl.signatoryName}
                </strong>
                <span style={{ fontSize: "0.78rem", fontStyle: "italic", color: "#5b21b6" }}>
                  {tpl.signatoryTitle}
                </span>
              </div>
            </div>
            <div>
              <svg viewBox="0 0 140 36" width="120" height="32" aria-hidden="true">
                <path
                  d="M16,24 C32,6 44,28 62,16 C76,8 92,26 124,14"
                  fill="none"
                  stroke="#4c1d95"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
              <div style={{ borderTop: "1.2px solid #c9a24b", paddingTop: "0.35rem" }}>
                <strong
                  style={{
                    display: "block",
                    fontSize: "0.85rem",
                    letterSpacing: "0.06em",
                    color: "#3b0764",
                  }}
                >
                  {tpl.secondSignatoryName || "JULIANA SILVA"}
                </strong>
                <span style={{ fontSize: "0.78rem", fontStyle: "italic", color: "#5b21b6" }}>
                  {tpl.secondSignatoryTitle || "Training Director"}
                </span>
              </div>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: "0.75rem",
              fontFamily: "system-ui, sans-serif",
              color: "#5b21b6",
              opacity: 0.85,
              paddingTop: "0.4rem",
            }}
          >
            <span>Certificate ID: {certificateCode}</span>
            <span>Date: {issuedDate}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
