# Homepage Ownership Architecture

| Surface                                      | Backing Store                                                          | Currently Controls Live `/`?   |
| -------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------ |
| Public `/` (`src/routes/index.tsx`)          | `getPublicHomepageSnapshotFn()` → `homepage_config` (`EnterpriseHome`) | **YES (Authoritative)**        |
| Homepage Manager (`/admin/website/homepage`) | `homepage_config` draft & published revisions                          | **YES (Authoritative Editor)** |
| Visual Builder (`/admin/pages/0/builder`)    | `page_documents` (`pageId: "0"`, legacy Hero V1 tree v2)               | **NO — Preserved Legacy Tree** |

## Safeguards

- Neither record was overwritten or deleted.
- Opening `/` inside Visual Builder displays an explicit warning banner explaining that live `/` is managed by **Homepage Manager** (`/admin/website/homepage`) with a direct navigation link.
- Draft and published revisions remain cleanly separated inside `homepage.repository.ts`.
