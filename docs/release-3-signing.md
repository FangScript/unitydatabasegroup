# Unity recruitment and signing release record

## Decision

Select unmodified, self-hosted Documenso Community Edition (CE) as a separate HTTPS service, with a dedicated PostgreSQL database and role, private persistent document storage and Unity's existing SMTP infrastructure. Use the existing VPS only after checking CPU, RAM, disk growth, backup capacity and mail throughput. No paid API, per-document fee, enterprise code, SMS or paid verification needed for this design. Server operation, maintenance and certificate trust still require resources. No instance was deployed.

| Production capability            | Documenso CE                                                      | DocuSeal OSS                                                                                                       | OpenSign Community                                                                   |
| -------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| Programmatic requests            | CE REST tokens and envelope API                                   | Ordinary template submission code exists. Dynamic PDF, HTML and DOCX submission endpoints require Pro or test mode | API token excluded from free self-hosting                                            |
| Multiple signers and invitations | Yes, email via SMTP                                               | Yes, email via SMTP                                                                                                | Yes, email via SMTP                                                                  |
| Signed PDFs and evidence         | PDF and completion certificate downloads, recipient history       | Signed documents and audit log, check access on selected version                                                   | Signed PDF and completion certificate via UI                                         |
| Status                           | REST reads and webhooks. Unity uses authenticated reads on demand | Submission status reads for supported flows. Verify webhook entitlement before relying on it                       | UI tracking. No supported free automated sync established                            |
| Persistence and recovery         | PostgreSQL and document store, operator backups                   | PostgreSQL and file/object storage, operator backups                                                               | MongoDB/Parse and file storage, operator backups. Fails Unity PostgreSQL requirement |
| License                          | AGPLv3 community code                                             | AGPLv3 with additional attribution terms                                                                           | AGPLv3 with exclusions                                                               |

These are source and documentation findings. No live edition or restore was tested. Test-mode API access is unsuitable for production. DocuSeal's template flow merits consideration for fixed documents, but Unity generates a specific approved PDF per agreement. If CE validation fails, hold records for human review. Do not accept a manual signed flag or use undocumented endpoints.

- Documenso [CE features](https://docs.documenso.com/docs/policies/community-edition), [license FAQ](https://github.com/documenso/documenso/blob/main/apps/docs/content/docs/policies/licenses.mdx), [envelope source reviewed](https://github.com/documenso/documenso/tree/9ffe6f6dddc080e511b3dfac22e9de7f7d1f28b5/packages/trpc/server/envelope-router), [recovery](https://docs.documenso.com/docs/self-hosting/maintenance/backups).
- DocuSeal [submission controller](https://github.com/docusealco/docuseal/blob/master/app/controllers/api/submissions_controller.rb), [additional terms](https://github.com/docusealco/docuseal/blob/master/LICENSE_ADDITIONAL_TERMS), [API restrictions](https://www.docuseal.com/faq/which-endpoints-are-available-only-with-the-pro-plan), [test mode](https://www.docuseal.com/resources/use-test-mode).
- OpenSign [repository and deployment](https://github.com/OpenSignLabs/OpenSign), [license exceptions](https://github.com/OpenSignLabs/OpenSign/blob/main/LICENSE), [API token eligibility](https://docs.opensignlabs.com/docs/help/Settings/APIToken/).

### License boundary

Keep Unity independently built and exchange only documented HTTP messages. No copied provider source, linked libraries, embedded editor or modified fork. The publisher's FAQ supports API-only use without buying a license. Service separation alone does not settle whether software constitutes a combined or derivative work. Review the actual pinned image, dependencies, distributed browser assets, license exceptions and integration with counsel. Exclude enterprise-only packages and features. Preserve attribution, notices and license links and make corresponding source for the exact CE release available. GPL-family conveyance obligations can include license and corresponding source delivery. [AGPL section 13](https://www.gnu.org/licenses/agpl-3.0.en.html#section13) additionally requires a prominent corresponding source offer to remote users of a modified version. Reassess before modifying, bundling or distributing. Do not assume legal sufficiency of email identity or a PDF certificate.

## Local implementation

- Public job applications require consent. Private CVs, manual mailbox intake, review, assignment, notes, interview rounds, independent offer approval, queued mail, acceptance evidence, contract preparation, onboarding, renewal and offboarding share a case history. No automated hiring decision.
- Admin interfaces include /admin/applications, /admin/recruitment, /admin/people, /admin/contracts and the existing email manager. Recruitment access is restricted to Administrator and Super Admin. Contract approval and signing also require signatory authority. No authority granted.
- Migration 0009_hiring follows the existing 0007 and 0008 contract migrations. It adds candidate_profiles, hiring_cases, hiring_events, hiring_mail and personnel_profiles, canonical email matching, application uniqueness and transactional intake triggers. Review unmatched legacy applications and duplicates before migration. Only disposable databases were migrated.
- Prepare signing renders the approved text and creates a draft via POST /api/v2/envelope/create. Invite checks envelope identity, recipients and original PDF digest before POST /api/v2/envelope/distribute. Verify reads the envelope via the server token, requires completed status and matching signed recipients, checks the original and archives signed PDF and certificate before onboarding. Operators must run Verify after completion. No webhook or periodic polling is active. This validates provider evidence and file integrity, without independently validating a PDF trust chain.
- Private downloads use /api/hiring-files/{application}/{original|signed|certificate}. Preserve the provider audit history alongside Unity's event records and SHA-256 indexed files.

## Configuration and release gates

1. Use the existing production environment guide for DATABASE_URL, UNITY_SESSION_SECRET and HTTPS APP_URL. Set private persistent RESUME_DIR, CONTRACTS_DIR and EMAIL_ATTACHMENT_DIR outside public assets. Use separate access credentials per service.
2. Keep EMAIL_SYNC_ENABLED=false and HIRING_SMTP_ENABLED=false for isolated work. Configure CAREER_EMAIL_ADDRESS, CAREER_EMAIL_PASSWORD, EMAIL_IMAP_HOST, EMAIL_IMAP_PORT, EMAIL_IMAP_SECURE, EMAIL_SMTP_HOST, EMAIL_SMTP_PORT and EMAIL_SMTP_SECURE on the worker. Both switches are required for hiring sends. Inspect queued messages before enabling. SMTP acceptance does not establish delivery. Reconcile ambiguous Sending or Review states against mailbox and server logs before retrying.
3. Calendar is mock-tested only. Provision GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN and GOOGLE_CALENDAR_ID externally for an authorized account with event and availability access. Use a dedicated test calendar and test attendees. Scheduling can send invitations independently of the SMTP switch. Check UTC times, Meet permissions, free/busy, reschedule and cancellation. No built-in OAuth consent or calendar picker.
4. Keep ESIGN_PROVIDER=none, ESIGN_ENABLED=false and UNITY_SIGNING_APPROVED=false. Leave DOCUMENSO_URL and DOCUMENSO_TOKEN unset. For an approved isolated pilot use the documenso provider, an HTTPS origin without API suffix and a dedicated CE team token stored server-side. Both signing switches must be true for requests. Use a mail sink and synthetic recipients. Never use live signing before implementation, legal templates, retention and the named company signatory have written approval.
5. Pin and review a CE release. Configure its signing key, certificate, encryption secrets, SMTP, database and storage independently. Check actual API schemas, original byte preservation, signer placement and order, Unicode rendering, evidence exports, rejected/expired requests and access revocation. Current signing requests lack a finite expiry policy. Resolve ambiguous remote successes before retries, particularly if a database transaction fails after a provider call. Exercise concurrent workers and recovery on real PostgreSQL. No live mail, Calendar or signing tests performed.
6. Remaining product work includes editable hiring email templates, finer assigned-recruiter controls, automated completion reconciliation and expiry handling. Confirm offer and mail wording, identity assurance, countersignature policy, retention periods and legal holds with the business.

## Backup and restore rehearsal

Pause writes and workers for a consistent recovery point. Record image digests, migration versions and timestamps. Take separate custom-format pg_dump backups for both databases and capture role grants. Snapshot private CVs, mail attachments, Unity contract PDFs and any external Documenso document store at the same point. Escrow encryption secrets, signing keys and certificates separately under restricted access. Encrypt backups, record checksums, store an independent off-host copy and apply approved retention and legal holds.

Restore into isolated empty databases with pg_restore --exit-on-error and matching service versions. Restore corresponding private volumes, ownership, secrets and keys. Block egress, mail and signing. Verify backup checksums, case and envelope counts, original, signed and certificate hashes, audit history and denial of anonymous access. Review pending messages and remote IDs before allowing any workers to resume. Record recovery time and loss window. Rehearse before release and after storage changes. No production backup or restore was attempted.

## Change inventory

Paths below include the existing contract foundation used by this release.

- Root and deployment — Dockerfile, package.json, package-lock.json, deploy/compose/compose.{staging,production}.yml, scripts/test-hiring.mjs.
- src/db — schema.ts, migrations/0007_zippy_glorian.sql, 0008_rich_nightcrawler.sql, 0009_hiring.sql, corresponding meta snapshots and journal, repositories/{auth,cms,contracts}.repository.ts.
- src/lib — cms.ts, contracts.ts, contracts-admin.ts, email-admin.ts, env.server.ts, hiring.ts, hiring-admin.ts, rbac.ts.
- src/server — calendar.ts, hiring.ts, email/{email-repository,hiring-mail,worker}.ts, esign/{adapter,documenso}.ts. Also src/server.ts.
- src/components/unity — {admin-manager,admin-shell,contracts-manager,email-manager,hiring,public-pages}.tsx. Also src/styles.css, src/routes/admin.contracts.tsx and src/routeTree.gen.ts.
- src/test — contracts.test.ts, hiring.test.ts, setup.ts.

## Local verification

- npm run typecheck and npm run build passed.
- Isolated Vitest command below passed 49 tests across 12 files with 12 skipped. Includes local migrations, authorization and stale revision failures, approval separation, mocked envelope mismatch and missing evidence failures, personnel lifecycle and mocked Calendar token recovery.
- node scripts/test-hiring.mjs passed one local browser journey covering application and CV upload, anonymous download denial, administrator access, review, shortlisting and the people screen.
- npm run lint failed with 1,576 Prettier errors and 17 warnings. The targeted ESLint command below completed with zero errors and one Fast Refresh warning.

```powershell
node -e "process.env.DATABASE_URL='';process.env.TEST_DATABASE_URL='';process.argv=['node','vitest','run'];import('./node_modules/vitest/vitest.mjs')"
npx eslint --fix src/server/hiring.ts src/server/calendar.ts src/server/esign/documenso.ts src/server/esign/adapter.ts src/server/email/hiring-mail.ts src/server/email/worker.ts src/lib/hiring.ts src/lib/hiring-admin.ts src/lib/contracts-admin.ts src/lib/rbac.ts src/lib/cms.ts src/lib/env.server.ts src/db/schema.ts src/db/repositories/cms.repository.ts src/components/unity/admin-manager.tsx src/components/unity/hiring.tsx src/components/unity/public-pages.tsx src/components/unity/admin-shell.tsx src/server.ts src/components/unity/email-manager.tsx src/components/unity/contracts-manager.tsx src/lib/contracts.ts src/lib/email-admin.ts src/server/email/email-repository.ts src/db/repositories/contracts.repository.ts src/test/setup.ts src/test/hiring.test.ts scripts/test-hiring.mjs
```
