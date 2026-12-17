# Business Email Testing Report

- **Automated Test Suite (`src/test/business-email.test.ts`):**
  - Security & RBAC: XSS sanitization, blocked `.html`/`.svg`/oversized/invalid-PDF attachments, path-traversal rejection, SMTP header injection, sender spoofing prevention, and role permission matrix.
  - Mock IMAP: Auth failure handling, transient `ECONNRESET` exponential-backoff reconnect, `UIDVALIDITY` checkpoint reset, and duplicate `(accountId, folder, uidValidity, providerUid)` prevention.
  - Mock SMTP & PostgreSQL Integration: `Message-ID` & `In-Reply-To`/`References` reply headers, invalid recipient rejection, `convertEmailThreadToLead`, and `createCandidateFromEmailThread` against `unity_database_test`.
- **Live Namecheap IMAP/SMTP Verification:** Pending live mailbox passwords (`INFO_EMAIL_PASSWORD`, `CAREER_EMAIL_PASSWORD`) in `.env` / `.env.production`.
