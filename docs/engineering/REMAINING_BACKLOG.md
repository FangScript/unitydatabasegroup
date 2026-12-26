# Remaining Backlog

Items intentionally deferred or awaiting explicit business approval:

1. **Multi-Instance SSE Cache Invalidation:** Add shared pub/sub (e.g., PostgreSQL `LISTEN/NOTIFY`) for cross-instance invalidation when running multiple replicas.
2. **Dev-Only Dependency Advisories:** Upgrade `drizzle-kit` / `jsdom` once upstream ships non-breaking major updates resolving the 6 dev-only findings (`4` moderate in `esbuild`, `2` high in `parse5`). Production dependencies remain at `0` high/critical vulnerabilities.
3. **Production Electronic Signing Enablement:** Keep the e-signature provider disabled until legal review, Documenso webhook configuration, and explicit signatory authorization (`is_authorized_signatory`) are approved.
4. **High-Volume Staging Scale Benchmark:** Optional synthetic load test (e.g., 10k leads / 1k opportunities / 5k activities) on staging infrastructure.
5. **Release Authorization:** Commit, push, staging/production migration, and deploy require explicit owner approval.
