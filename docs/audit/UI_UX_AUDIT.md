# UI/UX, Accessibility & Responsive Audit

Tested live against the locally built production server (`.output/server/index.mjs`) backed by disposable native PostgreSQL `16.16` using Playwright (`channel: "chrome"`).

## Verified Responsive Matrix (15 captures, `0` horizontal overflows)

| Route                              | Viewport    | HTTP | Load (ms) | Overflow | `<h1>` Count | Screenshot                                   |
| ---------------------------------- | ----------- | ---: | --------: | -------- | -----------: | -------------------------------------------- |
| `/`                                | `1920x1080` |  200 |      2068 | No       |            1 | `screenshots/audit-home-1920x1080.png`       |
| `/`                                | `1440x900`  |  200 |      1685 | No       |            1 | `screenshots/audit-home-1440x900.png`        |
| `/`                                | `1280x720`  |  200 |      1672 | No       |            1 | `screenshots/audit-home-1280x720.png`        |
| `/`                                | `1024x768`  |  200 |      1694 | No       |            1 | `screenshots/audit-home-1024x768.png`        |
| `/`                                | `768x1024`  |  200 |      1660 | No       |            1 | `screenshots/audit-home-768x1024.png`        |
| `/`                                | `390x844`   |  200 |      1647 | No       |            1 | `screenshots/audit-home-390x844.png`         |
| `/services`                        | `1440x900`  |  200 |      1729 | No       |            1 | `screenshots/audit-services-1440x900.png`    |
| `/services`                        | `390x844`   |  200 |      1589 | No       |            1 | `screenshots/audit-services-390x844.png`     |
| `/contact`                         | `1440x900`  |  200 |      1613 | No       |            1 | `screenshots/audit-contact-1440x900.png`     |
| `/contact`                         | `390x844`   |  200 |      1615 | No       |            1 | `screenshots/audit-contact-390x844.png`      |
| `/careers`                         | `1440x900`  |  200 |      1626 | No       |            1 | `screenshots/audit-careers-1440x900.png`     |
| `/training`                        | `1440x900`  |  200 |      1595 | No       |            1 | `screenshots/audit-training-1440x900.png`    |
| `/admin` (login)                   | `1440x900`  |  200 |      1657 | No       |            1 | `screenshots/audit-admin-login-1440x900.png` |
| `/admin` (login)                   | `390x844`   |  200 |      1563 | No       |            1 | `screenshots/audit-admin-login-390x844.png`  |
| `/this-route-does-not-exist-audit` | `1440x900`  |  404 |      1595 | No       |            1 | `screenshots/audit-not-found-1440x900.png`   |

## Confirmed UI/Asset Defect (`AUD-015` — P2)

- On `/training` (`1440x900`), **2 broken image requests returned HTTP 404**:
  - `http://127.0.0.1:18089/service-cloud` → `404`
  - `http://127.0.0.1:18089/service-insights` → `404`
- **Exact root cause:** `src/lib/demo-data.ts:789` and `src/lib/demo-data.ts:798` use bare `image: "service-cloud"` / `"service-insights"` instead of `/assets/...` paths. (Not modified during this read-only audit.)

## Live Certificate API Check

- `GET /api/public/certificates/AUDIT-NONEXISTENT` → **HTTP `404`**, body: `{"ok":false,"error":"Certificate not found"}`.

## Prior Authenticated Admin Screenshot Archive

- Authenticated admin views remain archived in `docs/acceptance/screenshots/qa-index.html`.
