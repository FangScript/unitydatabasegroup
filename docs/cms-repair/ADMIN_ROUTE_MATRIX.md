# Admin Route Matrix & Remaining Gaps

## Repaired / Verified Routes

| Route                                                   | Sidebar Group         | Status                                                                        |
| ------------------------------------------------------- | --------------------- | ----------------------------------------------------------------------------- |
| `/admin`                                                | Overview              | Repaired (honest live-data chart + Today filter + dynamic aria-label)         |
| `/admin/website/homepage`                               | Website               | Styled via `.admin-app` design system + Support Banner & About Unity controls |
| `/admin/website/navigation`                             | Website               | Rebuilt with `AdminPage` components + live header preview                     |
| `/admin/website/footer`                                 | Website               | Rebuilt with `AdminSection` panels + live footer preview                      |
| `/admin/pages`                                          | Website               | Working (reference visual style)                                              |
| `/admin/pages/0/builder`                                | Website               | Ownership warning banner added for legacy `/` tree                            |
| `/admin/media`                                          | Website               | Working (`8` DB uploads + built-in WebP Media Picker assets)                  |
| `/admin/services`                                       | Business Content      | Styled via `.admin-app` CSS; 12 services / 5 divisions live                   |
| `/admin/testimonials`                                   | Business Content      | Working (3 records; owner evidence review recommended)                        |
| `/admin/partners`                                       | Business Content      | Relabeled `Tech Stack & Partners`                                             |
| `/admin/case-studies`                                   | Business Content      | Working (12 seeded locally; production DB has 3)                              |
| `/admin/blog-posts`                                     | Business Content      | Working                                                                       |
| `/admin/leads`                                          | Sales & Communication | Working                                                                       |
| `/admin/email`                                          | Sales & Communication | Working (styled inputs/buttons via `.admin-app` CSS)                          |
| `/admin/careers`, `/admin/recruitment`, `/admin/people` | People & Recruitment  | Working                                                                       |
| `/admin/contracts`                                      | Agreements            | Styled via `.admin-app` CSS; e-signature safely disabled pending approval     |
| `/admin/trainings`, `/admin/certificates`               | Academy               | Working (0 records currently in production DB)                                |
| `/admin/knowledge`, `/admin/chatbot/knowledge`          | AI Management         | Working (4 FAQs / 34 indexed chunks)                                          |
| `/admin/users`, `/admin/audit`, `/admin/settings`       | System                | Working                                                                       |

## Remaining Gaps / Business Decisions

1. **Production DB seeding:** Production PostgreSQL still has 7 tech stack items (missing `Docker`, `Kubernetes`, `React`, `TypeScript`, `Python`), 3 case studies (missing 9 service-matched studies), and 0 training courses. Requires explicit approval before seeding production.
2. **Historical daily analytics:** Current DB endpoint returns period totals (`pageViewsCount`, `totalLeads`); adding a daily `GROUP BY date_trunc('day', created_at)` series is recommended as a follow-up additive enhancement if trend lines are desired.
3. **Testimonials evidence:** Existing 3 testimonials originate from seed fixtures and should be verified or replaced with documented client approvals.
4. **External integrations:** Calendar, SMTP hiring alerts, and Documenso signing remain intentionally disabled until owner approval and credentials are verified.
