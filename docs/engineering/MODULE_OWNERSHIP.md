# Module Ownership Matrix

| Capability          | Primary Route(s)                         | Owner Layer                                                                |
| ------------------- | ---------------------------------------- | -------------------------------------------------------------------------- |
| Pages & Site Chrome | `/admin/pages`, `/admin/pages/*/builder` | `admin-manager.tsx`, `homepage-visual-builder.tsx`, `visual-builder.tsx`   |
| Global Header/Nav   | `/admin/pages?tab=navigation`            | `site-structure-editors.tsx`, `site-structure.repository.ts`, `__root.tsx` |
| Global Footer       | `/admin/pages?tab=footer`                | `site-structure-editors.tsx`, `site-structure.repository.ts`, `__root.tsx` |
| Services Catalog    | `/admin/services`                        | `services-catalog-manager.tsx`, `services-catalog.repository.ts`           |
| Media Library       | `/admin/media`                           | `media-admin.ts`, `media-picker.tsx`, `media.tsx`                          |
| CRM & Sales         | `/admin/leads`                           | `crm-workspace.tsx`, `crm-admin.ts`, `crm.repository.ts`                   |
| Proposals & Quotes  | `/admin/leads` / Proposals               | `proposals-manager.tsx`, `proposals-admin.ts`, `proposals.repository.ts`   |
| Contracts           | `/admin/contracts`                       | `contracts-manager.tsx`, `contracts-admin.ts`, `contracts.repository.ts`   |
| Email & Recruitment | `/admin/email`, `/admin/careers`         | `email-manager.tsx`, `hiring.tsx`, `src/server/email/*`, `hiring.ts`       |
| Security & RBAC     | Cross-cutting                            | `src/lib/rbac.ts`, `src/db/repositories/auth.repository.ts`                |
