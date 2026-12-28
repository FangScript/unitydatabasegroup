# Resume Checkpoint

## Assignment 02-D continuation — local, uncommitted

Current worktree remains on `main @ 0a164cf` with pre-existing changes preserved. No commit, push, deployment, production database operation, live signing, or real payment was performed.

Implemented private HR document upload, authenticated download, archive, and Super Admin deletion using private storage and persisted file metadata. The browser acceptance harness verified HTTP byte integrity, authorization denials, file validation, path traversal protection, and archival/deletion with a disposable PostgreSQL 16 UTF-8 database. It also verified project completion and archival and final invoice payment; the recorded browser run passed 90/90 responsive captures with zero detected errors. Project transitions and completion guards now preserve linked finance records. Lead conversion and source-linked project creation have retry/concurrency guards. The PostgreSQL concurrent-query warning was traced to parallel queries inside a CMS transaction and removed by sequencing those transaction-local reads.

Added database-backed employee workload aggregation, surfaced it in HR and BI, excluded archived project tasks from My Tasks/Calendar, and restricted all-project task scope to `projects:manage`. A Viewer regression now asserts that another user's task is private. Latest verification: `npm run typecheck` passed; `npm run build` passed; fresh disposable UTF-8 migration plus Vitest passed 29/29 files and 202/202 tests, zero skipped, with `--trace-deprecation` showing no warning; touched-file ESLint passed; `git diff --check` passed. The first test run failed one stale Viewer expectation; it was corrected and the suite passed twice. Prettier was applied to the touched workload files after the passing run (formatting only).

Added a populated INT06 regression: a real personnel record joined to an admin identity, project membership at 60% allocation, assigned task, and 90 approved minutes. HR and BI derived those figures; Viewer HR access was rejected; archiving the project removed its active membership and open task while retaining historical approved time. Fresh UTF-8 suite passed 29/29 files and 203/203 tests, zero skipped; typecheck passed. Touched test formatting and ESLint passed. This proves repository/server-function behavior, not the complete browser workflow.

INT09 partial transaction recovery evidence: disposable PostgreSQL test triggers injected failures into invoice line-item insertion and payment insertion for synthetic records. Invoice creation left no header orphan; failed payment left zero payments and zero paid cents. Retry succeeded once, duplicate reference rejected. Fresh UTF-8 suite passed 29/29 files, 204/204 tests, zero skipped; typecheck and touched-file ESLint passed. This does not close the other INT09 transaction types. The local production-build browser harness was rerun after the workload source changes against disposable `unity_hr05`: 90/90 responsive captures passed, zero overflows, console, page, HTTP or network errors. This does not yet cover the full workload UI journey.

Further INT09 coverage: a late lead-conversion audit failure rolled back client creation and lead conversion; retry reused one client. A source-linked project insert failure left no project; retry produced one project and the next retry returned it. Staff deliverable approval had a confirmed atomicity gap: `updateDeliverableFn` wrote status and audit separately. It now calls `updateDeliverableWithAudit`, which writes both in one transaction. An injected audit failure left the deliverable in Draft; retry produced Approved with one audit row. Fresh isolated PostgreSQL 16 UTF-8 run passed 29/29 files and 207/207 tests, zero skipped. Typecheck, touched-file ESLint, and production build passed. Local production-build browser acceptance was rerun after the deliverable change: 90/90 captures, zero overflow and zero console/page/HTTP/network errors. These are synthetic local tests only.

Still open under Assignment 02-D: end-to-end browser proof for the full opportunity-to-project and employee workload chains; review of other multi-record transactions for recovery; security coverage for remaining private document types; read-only Documenso/AI readiness; final release gates and tracker updates. Do not mark these complete. Next work should perform the remaining read-only release review and complete linked browser journeys. The disposable PostgreSQL cluster at `C:\Users\shan\AppData\Local\Temp\unity-hr05-865978747\data` (port 56998) was stopped cleanly after verification.

main @ 0a164cf28b3bac941bef2c1e8172b173b960994e; source SHA-256 55fdaabe3b322dae734721dbfe1ad046dcdb65344789afa398ad9ca1e5721b68. Context initialized. Use 03 for snapshot method and inventory.

| Command                                           | Local result                                                                                          |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| npm run format:check                              | Failed on docs/engineering/RESUME_CHECKPOINT.md                                                       |
| npm run typecheck                                 | Passed                                                                                                |
| npm run lint                                      | 0 errors, 21 warnings                                                                                 |
| npm audit --omit=dev --audit-level=high           | 0 vulnerabilities reported                                                                            |
| npm run build                                     | Passed                                                                                                |
| git diff --check                                  | Passed                                                                                                |
| npx drizzle-kit migrate                           | Passed on isolated PostgreSQL 16.16, 14 migrations, 92 public tables                                  |
| npx vitest run, default Windows database encoding | 196 passed, 3 CRM failures on Unicode conversion, 15 unhandled errors, 18.49 s                        |
| npx vitest run, fresh UTF-8 database              | 29 files, 27 passed, 2 failed. 197 tests passed, 2 failed, zero skipped, 15 unhandled errors, 13.38 s |

Latest failed verification was Vitest. INT10 received two notifications while expecting one. The independent listener test observed a different timestamp. Concurrent use of one channel is a hypothesis. The 15 unhandled rejections reported a missing isDbTemporarilyUnreachable mock in security-guards.test.ts. Last successful inspection queried synthetic residue. Tables still containing rows after tests:

audit_logs|18
lead_events|2
page_views|1
chat_logs|2
notifications|2
site_settings|2
content_revisions|1
user_invitations|1
chatbot_embedding_jobs|10
chatbot_prompt_versions|1
chatbot_settings|1
chatbot_knowledge_sources|10
chatbot_conversations|3
chatbot_messages|6
chatbot_leads|1
chatbot_message_sources|10
chatbot_chunks|9
page_templates|1
reusable_blocks|1
pages|2
page_builder_revisions|5
page_documents|2
page_publications|2
email_audit_logs|9
email_accounts|2
email_sync_state|2
leads|2
crm_activities|55
client_users|1
client_sessions|1
expenses|1

Next assignment for separate authorization: fix the incomplete mock and isolate or correlate PG notification tests. Repeat parallel runs on fresh UTF-8 databases, then exercise two actual server instances. Preserve existing source until authorized. No release or electronic signing authorization.

## Assignment 02 checkpoint

All three isolated PostgreSQL 16 UTF-8 runs passed 29 files and 200 tests with zero skips or unhandled errors (10.54, 10.92 and 10.91 seconds). Typecheck, build and dependency audit passed. Lint reported 21 warnings and zero errors. Two local instances verified cross-instance publication and anonymous visibility. Restoring a database with 14 migrations and 92 tables preserved the Unicode invoice title, client/project links and exact 12345-cent amount. The overlapping payment regression persisted one payment. The authorized invoice PDF download passed browser verification.

Source SHA-256 ca4f74f8ff97da1b8d1cb8e46fd15d3061a727b97c44f032a824d5ccd5d100d3. Next authorized assignment is to verify portal expiry/logout and direct private downloads with two organizations, then close remaining linked browser journeys. See ../engineering/FINAL_RELEASE_CANDIDATE.md.

Portal lifecycle regression verified both expired-session rejection and server-side rejection of a replayed token after logout. Three fresh isolated database runs passed 201/201 tests in 12.86, 10.19 and 9.51 seconds. Source fingerprint: 019aa4b00cf06b35e91cb23b5dc231a06f96706b522006735bd94a89ea9c406b. Next verify private document downloads through real HTTP using two distinct organization sessions.

## Assignment 02 continuation: private files and linked business journeys

On local main with all existing uncommitted work preserved, implemented an authenticated portal signed-PDF route and an organization-scoped repository lookup. Browser acceptance used two independently signed-in synthetic organizations against a disposable PostgreSQL 16 database and the local production build: owner received HTTP 200 with byte-for-byte PDF match; foreign organization received an empty 404; anonymous access received 401. Live e-signing remained disabled. No production data or configuration was touched.

The same browser run verified a client/project-linked $100 draft invoice remained private, then appeared in the portal after approval and Sent transition, followed by a $50 partial payment with the persisted balance. It also verified client deliverable approval and feedback, plus ticket creation, staff assignment, private-note isolation, public reply, resolution, and client reopening. The final browser run passed 90/90 responsive captures with zero detected overflow, console, page, HTTP, or network errors. See `docs/acceptance/final-release/results.json` and `docs/engineering/INTERACTIVE_BROWSER_ACCEPTANCE.md`.

Verification: `npm run build` passed; `npm run typecheck` passed; touched-file ESLint and Prettier passed; `git diff --check` passed; fresh isolated PostgreSQL 16 UTF-8 migration and Vitest run passed 29/29 files and 201/201 tests with zero skips. The test run emitted a `pg@9` deprecation warning about concurrent `client.query`; track separately. No commit, push, deployment, or signing activation occurred. Next Assignment 02 work: verify HR private document downloads and the remaining opportunity-to-project and release gates in isolated environments.
