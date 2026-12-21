import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CheckCircle2, Clock, ShieldAlert, SearchX } from "lucide-react";
import { CertificateCard } from "@/components/unity/certificate-card";
import { PageIntro, pageHead } from "@/components/unity/shared";

type VerifiedCert = {
  certificateCode: string;
  recipientName: string;
  courseTitle: string;
  status: string;
  issuedDate: string;
  revokedReason: string;
};

export const Route = createFileRoute("/verify/$code")({
  head: () =>
    pageHead(
      "Verify Certificate",
      "Public verification for course completion certificates issued by Unity Database Group, LLC.",
    ),
  component: VerifyCertificatePage,
});

function VerifyCertificatePage() {
  const { code } = Route.useParams();
  const [state, setState] = useState<
    | { kind: "loading" }
    | { kind: "found"; cert: VerifiedCert }
    | { kind: "not_found" }
    | { kind: "error" }
  >({ kind: "loading" });

  useEffect(() => {
    let active = true;
    fetch(`/api/public/certificates/${encodeURIComponent(code)}`)
      .then(async (res) => {
        if (!active) return;
        if (res.status === 404) {
          setState({ kind: "not_found" });
          return;
        }
        if (!res.ok) {
          setState({ kind: "error" });
          return;
        }
        const data = (await res.json()) as { ok?: boolean; certificate?: VerifiedCert };
        if (data.ok && data.certificate) {
          setState({ kind: "found", cert: data.certificate });
        } else {
          setState({ kind: "not_found" });
        }
      })
      .catch(() => {
        if (active) setState({ kind: "error" });
      });
    return () => {
      active = false;
    };
  }, [code]);

  return (
    <>
      <PageIntro
        label="CERTIFICATE VERIFICATION"
        title="Verify a Unity Completion Certificate"
        description={`Checking certificate code ${code.toUpperCase()} against Unity Database Group, LLC records.`}
      />

      <section className="section">
        <div className="container" style={{ maxWidth: "760px" }}>
          {state.kind === "loading" && (
            <div className="surface-card" style={{ padding: "2rem", textAlign: "center" }}>
              <p>Verifying certificate record...</p>
            </div>
          )}

          {state.kind === "not_found" && (
            <div className="surface-card" style={{ padding: "2rem", textAlign: "center" }}>
              <SearchX size={40} style={{ margin: "0 auto 1rem", color: "#6d28d9" }} />
              <h2>Certificate Not Found</h2>
              <p style={{ marginTop: "0.5rem" }}>
                No record matched <code>{code.toUpperCase()}</code>. Check the code printed on the
                certificate or contact our team if you believe this is an error.
              </p>
              <div style={{ marginTop: "1.25rem" }}>
                <Link to="/training" className="btn-secondary">
                  Back to Training
                </Link>
              </div>
            </div>
          )}

          {state.kind === "error" && (
            <div className="surface-card" style={{ padding: "2rem", textAlign: "center" }}>
              <h2>Verification Temporarily Unavailable</h2>
              <p style={{ marginTop: "0.5rem" }}>
                We could not complete verification right now. Please try again shortly.
              </p>
            </div>
          )}

          {state.kind === "found" && (
            <div style={{ display: "grid", gap: "1.5rem" }}>
              <div
                className="surface-card"
                style={{
                  padding: "1.5rem",
                  display: "flex",
                  gap: "1rem",
                  alignItems: "flex-start",
                }}
              >
                {state.cert.status === "Revoked" ? (
                  <ShieldAlert size={28} style={{ color: "#b91c1c", flexShrink: 0 }} />
                ) : state.cert.status === "Issued" || state.cert.status === "Active" ? (
                  <CheckCircle2 size={28} style={{ color: "#15803d", flexShrink: 0 }} />
                ) : (
                  <Clock size={28} style={{ color: "#b45309", flexShrink: 0 }} />
                )}
                <div>
                  <h2 style={{ margin: 0, fontSize: "1.25rem" }}>Status: {state.cert.status}</h2>
                  <p style={{ marginTop: "0.35rem" }}>
                    <strong>Recipient:</strong> {state.cert.recipientName}
                    <br />
                    <strong>Program:</strong> {state.cert.courseTitle}
                    <br />
                    <strong>Certificate ID:</strong> <code>{state.cert.certificateCode}</code>
                    {state.cert.issuedDate ? (
                      <>
                        <br />
                        <strong>Date:</strong> {state.cert.issuedDate}
                      </>
                    ) : null}
                  </p>
                  {state.cert.status === "Revoked" && state.cert.revokedReason ? (
                    <p style={{ marginTop: "0.5rem", color: "#991b1b" }}>
                      <strong>Revocation Note:</strong> {state.cert.revokedReason}
                    </p>
                  ) : null}
                </div>
              </div>

              {(state.cert.status === "Issued" || state.cert.status === "Active") && (
                <CertificateCard
                  recipientName={state.cert.recipientName}
                  courseTitle={state.cert.courseTitle}
                  certificateCode={state.cert.certificateCode}
                  issuedDate={state.cert.issuedDate}
                />
              )}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
