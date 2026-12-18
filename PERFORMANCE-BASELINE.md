# Performance Baseline — Unity Database Group, LLC

**Date:** December 18, 2026  
**Target:** `https://unitydatabasegroup.com/`  
**Stack:** React 19, TanStack Start, TanStack Router, Vite 8, Nitro, PostgreSQL, Drizzle ORM, GSAP, Motion, Tailwind CSS v4, Nginx `1.27.5`

---

## 1. Lighthouse 13.8.0 Baseline (Provided)

| Metric             | Mobile (Moto G Power, Slow 4G) | Mobile Target |       Desktop | Desktop Target |
| ------------------ | -----------------------------: | ------------: | ------------: | -------------: |
| **Performance**    |                         **72** |           90+ |        **84** |            95+ |
| **Accessibility**  |                         **91** |           100 |        **91** |            100 |
| **Best Practices** |                         **96** |           100 |        **96** |            100 |
| **SEO**            |                         **92** |           100 |        **92** |            100 |
| **FCP**            |                       **2.3s** |         ≤1.8s |      **0.5s** |          ≤1.0s |
| **LCP**            |                      **14.4s** |         ≤2.5s |      **2.8s** |          ≤2.5s |
| **TBT**            |                        **0ms** |        ≤200ms |       **0ms** |         ≤200ms |
| **CLS**            |                      **0.001** |          ≤0.1 |     **0.002** |           ≤0.1 |
| **Speed Index**    |                       **3.1s** |         ≤3.0s |      **0.8s** |          ≤1.5s |
| **Total Payload**  |                  **5,856 KiB** |             — | **6,706 KiB** |              — |

---

## 2. Live Production Audit Findings (`https://unitydatabasegroup.com/`)

Verified via Playwright + `curl` inspection of the live VPS deployment:

1. **Oversized Unoptimized Images (3,850 KiB Mobile / 5,314 KiB Desktop savings):**
   - Hero image `public/assets/hero-premium.png` is **2,046.9 KiB** (`1536×1024` PNG), rendered at `370×247` on mobile.
   - 16 supporting `.jpg` assets (`service-*.jpg`, `case-*.jpg`, `process-*.jpg`, `enterprise-*.jpg`, `dba-support-banner.jpg`) are **398–489 KiB** each (~8.7 MB total), rendered in `352×219` to `384×269` cards.
   - No WebP/AVIF formats or responsive `srcset` / `sizes` variants exist.
2. **Missing Nginx Gzip Compression (`docker/nginx/unity.conf`):**
   - `styles-_7H__lCF.css` (**166.8 KiB**), JS bundles, and HTML documents are served with **no `Content-Encoding: gzip`**.
3. **Render-Blocking Font & CSS Chain (`src/routes/__root.tsx`):**
   - External Google Fonts stylesheet (`fonts.googleapis.com/css2?...`) loads synchronously in `<head>` without `preconnect` hints or non-blocking preload/print-swap.
4. **GSAP Hero `opacity: 0` on Mount (`src/components/unity/visual-motion.tsx`):**
   - `HeroMotion` animates `.hero-copy > *` from `opacity: 0`, delaying visual paint of the `<h1>` (`LCP` text/hero) until hydration + GSAP execution.
5. **Unused JavaScript (`479 KiB` Mobile / `459 KiB` Desktop):**
   - `visual-motion.tsx` and `public-shell.tsx` eagerly bundle `motion/react` (`framer-motion`) alongside `gsap`.
   - `home.tsx` eagerly imports `builder-renderer.tsx` even when no Visual Builder override is active.
   - `public-shell.tsx` eagerly bundles the entire `ChatPanel` and its Lucide icon set before the user ever opens chat.
6. **SEO Generic Link Text (SEO 92):**
   - 4 `"Learn More"` links in `ServiceCards` and 1 `"View All"` link in `Featured Case Study` lack descriptive anchor text / `aria-label`.
7. **Accessibility Touch Targets & Contrast (Accessibility 91):**
   - Testimonial carousel dots (`Show testimonial 1/2/3`) render at `5×5px`–`7×7px`.
   - Footer and inline text links have `12px`–`17px` vertical hit height without adequate spacing/padding.

---

## 3. Risk Assessment & Expected Impact

| Optimization                                                                      | Risk                             | Expected Impact                                              |
| --------------------------------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------ |
| Convert assets to responsive WebP (`640w` / `1024w` / `1536w`) + `srcset`/`sizes` | Low (originals kept as fallback) | **-85% to -92% image payload**; Mobile LCP **14.4s → ≤2.5s** |
| Enable Nginx `gzip` + static asset caching rules                                  | Low                              | **-70% CSS/JS/HTML transfer size**                           |
| Non-blocking Google Fonts + `preconnect` + preload LCP WebP                       | Low                              | **FCP 2.3s → ≤1.5s**                                         |
| Remove `opacity: 0` on hero `<h1>` + lazy-load `ChatPanel` & `PageTreeRenderer`   | Low                              | **-150+ KiB unused JS**, faster LCP                          |
| Descriptive link text + `24px+` touch targets + contrast check                    | Low                              | Accessibility & SEO **→ 98–100**                             |
