# CMS-to-Public Ownership & Parity Matrix

| Module | Admin Editor | Authoritative DB Source | Draft / Published Split | Public Renderer | Cache / Live Sync |
| --- | --- | --- | --- | --- | --- |
| Global Header & Navigation | `/admin/pages?tab=navigation` & Universal Visual Builder (`Global Header` scope) | `site_settings` (`site_navigation_config_draft` / `site_navigation_config_published`) | Yes (`content_revisions`: `site_navigation`) | `src/routes/__root.tsx` loader → `PublicShell` `<header>` & `ServicesMegaMenu` | SSR loader + SSE `cms-update` → `router.invalidate()` |
| Global Footer | `/admin/pages?tab=footer` & Universal Visual Builder (`Global Footer` scope) | `site_settings` (`site_footer_config_draft` / `site_footer_config_published`) | Yes (`content_revisions`: `site_footer`) | `src/routes/__root.tsx` loader → `PublicShell` `<footer>` | SSR loader + SSE `cms-update` → `router.invalidate()` |
| Homepage & Hero Carousel | `/admin/pages/0/builder` (`Page Content` scope) | `site_settings` (`homepage_config_draft` / `homepage_config_published`) | Yes (`content_revisions`: `homepage`) | `src/routes/index.tsx` → `EnterpriseHome` | SSR loader + SSE `cms-update` |
| Standard & Custom Pages | `/admin/pages/$pageId/builder` (`Page Content` scope) | `pages` + `page_documents` | Yes (`page_builder_revisions`) | `PageTreeRenderer` | SSR loader + SSE `cms-update` |
| Service Divisions & Services | `/admin/services` | `service_categories` + `services` | Yes (`status`: Draft/Published) | `EnterpriseHome`, `/services`, `/services/$slug`, `ServicesMegaMenu` | SSR loader + SSE |
| Seven AI Services | `/admin/services` | `services` (`sourceKey: ai:*`) | Yes | `/services/ai-business-automation/$aiSlug` | SSR loader + SSE |
| Case Studies, Insights, Training, Careers, Testimonials, Tech Stack | `/admin/$section` | PostgreSQL CMS tables | Yes (`status`: Draft/Published) | Public routes & `EnterpriseHome` | SSR / API + SSE |
| Media Library | `/admin/media` | `media_assets` + `public/assets/` | Published assets | `MediaPicker` / `DemoImage` | Direct URL |
| Public Contact Info | Global Footer + Settings | `site_footer_config_published` + `site_settings` | Footer: Yes | `PublicShell` `<footer>` (`mailto:`/`tel:`) + `/contact` | SSR loader + SSE |
