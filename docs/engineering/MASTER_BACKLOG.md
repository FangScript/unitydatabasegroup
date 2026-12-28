# Master Backlog (Remaining After Verification)

1. **Release Approval (P0 gate):** Review, commit, and push local verified changes on `main` @ `0a164cf`, verify GitHub Actions CI + staging smoke test, and approve production deploy.
2. **Electronic Signing Enablement (`AUD-002`, Business Gate):** Complete legal review, configure Documenso webhook secret, and explicitly authorize Natie's account via `is_authorized_signatory`.
3. **Dev-Only Dependency Advisories (`AUD-005`, P2):** Upgrade `drizzle-kit` / `jsdom` once upstream ships non-breaking major updates resolving 6 dev-only findings (`0` prod vulnerabilities).
4. **Optional Staging Scale Benchmark (P3):** High-volume synthetic load test (10k leads / 1k opps / 5k activities) on staging infrastructure.
5. **UI Modularization (P3):** Split oversized components (`crm-workspace.tsx`, `admin-manager.tsx`, `visual-builder.tsx`) incrementally when adding features.
