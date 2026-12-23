# Homepage image switch — P0

**Confirmed mechanism on /** — the application replaces the initial React homepage with a separately fetched published builder tree. The two hero implementations choose different URLs for the same source. A React hydration mismatch is not required.

## Evidence

1. src/routes/index.tsx:6–30 preloads responsive WebP with no published-tree loader. src/components/unity/demo-context.tsx:42–65 starts with initialCollections and fetches cms-state after mount. src/lib/demo-data.ts:657 references /assets/hero-premium.png.
2. src/components/unity/home.tsx:159–191 starts builderHome at null. The static hero at line 243 calls media.tsx:103–137, converting recognized PNGs to WebP with width candidates. A separate effect requests /api/public/page-tree?slug=%2F. A nonempty published tree replaces the whole page with LazyPageTreeRenderer under Suspense fallback null.
3. src/components/unity/builder-renderer.tsx:692–694,740–742 prioritizes imageSrc over the page record and uses raw src. The live tree returned imageSrc /assets/hero-premium.png. The static and builder templates share the name but use different assets. A different editorial image can diverge further. Pixel-level differences or an unrelated illustration were not established.
4. Anonymous Chrome desktop at https://unitydatabasegroup.com/ returned HTTP 200. At DOMContentLoaded the first img src was /assets/hero-premium.webp. After 6.2 seconds it was /assets/hero-premium.png. The first four service URLs remained WebP. A separate delayed-response sample briefly had no H1 or images at the observation point, consistent with the null fallback. Duration and visual impact were not measured.

| Chrome 390 × 844, fresh page each | Initial currentSrc   | At 6.5 seconds                      |
| --------------------------------- | -------------------- | ----------------------------------- |
| Block only page-tree in browser   | hero-premium-sm.webp | Same WebP                           |
| Block only cms-state              | hero-premium-sm.webp | hero-premium.png, naturalWidth 1536 |
| Neither blocked                   | hero-premium-sm.webp | Still WebP at sample time           |

The last run demonstrates variable timing. It does not establish a stable render after all requests. Local files are 26,330 bytes small WebP, 75,326 bytes large WebP and 2,095,998 bytes PNG. These are file sizes, not measured duplicate transfer savings. Chrome recorded 26,630 transfer bytes for the small resource. No field LCP estimate is implied.

## Other hypotheses

Responsive selection explains small versus large WebP at different widths. It cannot explain a raw PNG outside that srcset at constant width. visual-motion.tsx:42–59 animates copy, image transforms and waves without selecting the image. Priority and lazy decoding affect timing. The general CMS refresh can change other records but was unnecessary in the isolated reproduction. Anonymous state uses 30 seconds plus 60 stale while the tree uses 60 plus 120 in src/server.ts:395–441. Different cache ages can compound version drift. No proof of stale data causing this switch. The reproduced path requested published data without preview. Draft display was not exercised.

## Correction and regression test

Resolve the published document, referenced blocks, page data and responsive hero descriptor in the index loader. Render directly on the server, hydrate from the same serialized snapshot and use one renderer for builder, static fallback, preload and social image selection. Reserve dimensions. Avoid a blank suspense boundary and retain the prior valid snapshot on refresh failure. Refresh only on explicit newer publication, invalidate related cache keys together and separate authorized draft responses with private no-store.

In Playwright capture SSR HTML, currentSrc, node identity, resource entries, screenshot and heading continuity before and after awaiting both requests and image decode. Exercise cold and warm caches, 390/768/1440 widths, DPR 1 and 2, delayed and failed requests, static fallback, a custom uploaded hero, published versus draft and a new publish. At fixed viewport and revision require one selected resource, stable visible H1, no placeholder swap and no draft leak. A viewport change may select another resolution of the same image.
