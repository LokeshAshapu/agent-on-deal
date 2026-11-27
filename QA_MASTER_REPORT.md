# AOD — Enterprise QA Master Report

**Target Date:** November 27, 2026  
**Execution Timestamp:** `2026-11-26T14:09:50.792Z` to `2026-11-26T14:14:55.033Z` (`pnpm run qa`)  
**Consolidated Runner Output:** `qa-artifacts/reports/consolidated-qa-report.json` (`qa-artifacts/reports/consolidated-qa-report.md`)  
**Overall `pnpm run qa` Gate Status:** **FAILED** (1 blocking failure in `static`: TypeScript `TS2345` in `apps/web/src/app/auth/login/page.tsx:27`; all 7 runtime/test phases passed)

---

## 1. Executive Summary

The AGENT ON DEAL (AOD) local enterprise QA environment is configured, documented, and repeatable against the live Windows + WSL2 stack (`3000`, `3001`, `3002`, `4000`, `8025`, `5432`, `6379`, `1025`).

- **What works end-to-end:** Health checks (`9/9` endpoints), Jest unit specs (`27/27`), PostgreSQL/PostGIS + Redis + Mailpit API integration suite (`6/6`), 10-part security verification suite (`10/10`), Playwright E2E portal workflows (`7/7` across all 3 portals with screenshots and automatic `[QA-...]` cleanup), `@axe-core/playwright` accessibility suite (`7/7` scans passing execution thresholds), Lighthouse audits across all 3 portals (`3/3`), and Playwright MCP browser verification.
- **What failed the consolidated QA gate:** `qa:static` exited `1` because `pnpm run typecheck` reported `TS2345` in `apps/web/src/app/auth/login/page.tsx(27,27)` (`zod@3.25.76` + `@hookform/resolvers@4.1.3` schema overload mismatch).
- **What is blocked externally:** Antigravity `browser` subagent (`chrome_devtools` MCP) could not attach to a local Chrome session because `C:\Users\ASUS\AppData\Local\Google\Chrome\User Data\DevToolsActivePort` does not exist (`ENOENT`); browser remote debugging is not enabled in Chrome.

---

## 2. Phase-by-Phase Execution Matrix (`pnpm run qa`)

Source: `qa-artifacts/reports/consolidated-qa-report.json`

| Phase | Command | Status | Duration | Exit Code | Verified Coverage / Outcome |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `health` | `pnpm run qa:health` | **PASSED** | `15.19s` | `0` | 9/9 local service ports & HTTP health endpoints reachable |
| `static` | `pnpm run qa:static` | **FAILED** | `76.42s` | `1` | `prisma:validate` valid; `lint` passed (0 ESLint errors/warnings); `build:packages` passed; `typecheck` failed on `apps/web/src/app/auth/login/page.tsx(27,27)` (`TS2345`) |
| `unit` | `pnpm run qa:unit` | **PASSED** | `15.13s` | `0` | `27/27` (`@aod/validation` `4/4`, `@aod/worker` `4/4`, `@aod/web` `2/2`, `@aod/api` `17/17`) |
| `integration` | `pnpm run qa:integration` | **PASSED** | `10.98s` | `0` | `6/6` (`apps/api/test/integration.int-spec.ts` against live DB, PostGIS, Redis, Mailpit) |
| `security` | `pnpm run qa:security` | **PASSED** | `9.42s` | `0` | `10/10` (`apps/api/test/security.int-spec.ts` — RBAC, IDOR, org isolation, CSRF, session, files, validation, rate limit, WS auth, payment webhook HMAC) |
| `e2e` | `pnpm run qa:e2e` | **PASSED** | `84.81s` (`1.4m`) | `0` | `7/7` (`auth-rbac.spec.ts` `2/2`, `marketplace.spec.ts` `2/2`, `workflows.spec.ts` `3/3`) |
| `a11y` | `pnpm run qa:a11y` | **PASSED** | `23.83s` | `0` | `7/7` routes scanned (`a11y-report.json`); 1 serious WCAG 2 AA contrast issue on `web-home`, 0 violations on remaining 6 routes |
| `perf` | `pnpm run qa:perf` | **PASSED** | `68.43s` | `0` | 3 portals audited in dev mode (`lighthouse-summary.json`) |

---

## 3. Browser Connectivity & Verification (Step 2)

| Channel | Status | Scope Verified | Evidence / Root Cause |
| :--- | :--- | :--- | :--- |
| **Playwright MCP (`# playwright`)** | **Verified Working** | Navigated `http://localhost:3000/`, `http://localhost:3001/`, `http://localhost:3002/`; inspected DOM snapshots, network requests, console errors (`404` `/favicon.ico`, `401` `POST /api/v1/auth/refresh`), and interactive navigation (`Search Properties` -> `http://localhost:3000/search?purpose=BUY`, `h1: "Property Discovery"`, `inputs: 25`) | Captured MCP screenshots during interactive verification; closed cleanly via `browser_close` |
| **Antigravity `browser` subagent (`chrome_devtools` MCP)** | **BLOCKED** | Attempted `mcp_chrome_devtools_list_pages` via subagent `7865d1c0-44ba-41ed-9f0f-79c952f57494`; Chrome binary exists (`C:\Program Files\Google\Chrome\Application\chrome.exe`), `DevToolsActivePort` missing | Exact error: `Could not connect to Chrome. Check if Chrome is running and remote debugging is enabled by going to chrome://inspect/#remote-debugging. Cause: Could not find DevToolsActivePort for chrome at C:\Users\ASUS\AppData\Local\Google\Chrome\User Data\DevToolsActivePort Cause: ENOENT: no such file or directory`. Also noted its active manifest omits `navigate_page`, `new_page`, `take_snapshot`, `take_screenshot`, `list_console_messages`, `list_network_requests`, `evaluate_script`, `get_network_request`. |

**Required user action to unblock `chrome_devtools` MCP:** Open Google Chrome, navigate to `chrome://inspect/#remote-debugging` (or start Chrome with `--remote-debugging-port=9222`) so `DevToolsActivePort` is created, then re-verify connectivity.

---

## 4. Playwright E2E Suite Results (Step 3)

Runner: `@playwright/test` (`e2e` project in `playwright.config.ts`, `workers: 1`, `retries: 0`, `timeout: 60_000`)  
Result: **7/7 passed** (`qa-artifacts/e2e-results.json`, HTML report at `qa-artifacts/playwright-report-e2e/index.html`)

- **Authentication & RBAC (`tests/e2e/auth-rbac.spec.ts` — 2/2):** Auth validation, buyer registration, Mailpit Email OTP, MSG91 state guard, and portal RBAC gates across customer (`3000`), business (`3001`), and admin (`3002`) portals.
- **Marketplace & Search (`tests/e2e/marketplace.spec.ts` — 2/2):** Core marketplace UI/token checks, search, Leaflet/OSM attribution, calculators, and auth forms (`qa-artifacts/screenshots/e2e-marketplace-search.png`).
- **Business, Developer, Billing & Admin Workflows (`tests/e2e/workflows.spec.ts` — 3/3):** Listing create/submit -> Admin moderation -> Public search -> Site visit enquiry -> CRM lead notes/status, atomic unit reservation, agency branch CRUD, and billing & GSTIN (`qa-artifacts/screenshots/e2e-business-listing.png`, `e2e-admin-moderation.png`, `e2e-project-reservation.png`, `e2e-business-billing.png`).
- **Data Isolation & Cleanup:** All synthetic entities carry `[QA-...]` / `qa-e2e-` markers and are purged automatically via `tests/fixtures/qa-cleanup.ts` (`tests/fixtures/qa-cleanup-cli.ts`), leaving seeded accounts and reference listings intact.

---

## 5. Quality Tool Results: Integration, Accessibility & Performance (Step 4)

### 5.1 Live Integration Suite (`apps/api/test/integration.int-spec.ts` — 6/6)
- Verified live PostgreSQL/PostGIS spatial queries (`lat=12.9765&lng=77.6412&radiusKm=10`, `bounds=12.8,77.5,13.1,77.8`, `apps/api/prisma/postgis-indexes.sql`), Redis, Mailpit Email OTP, MSG91 state gate (`GET /api/v1/integrations/public-capabilities`), listing/moderation/CRM lifecycle, and CAS unit reservation.
- Live capabilities observed via `GET /api/v1/integrations/public-capabilities`: `sms` (`MSG91`, `configured: true`, `mode: "live"`, `paused: false`, `widgetEnabled: true`), `maps` (`OpenStreetMap + Leaflet`, `live`), `emailOtp` (`Nodemailer Mailpit`, `sandbox`), `storage` (`local filesystem`, `sandbox`), `whatsapp` (`sandbox`), `payment` (`Razorpay`, `unconfigured`), `googleAuth` (`unconfigured`).
- Safety guard: E2E/integration/security tests **never** invoke paid SMS dispatch or live payment charges.

### 5.2 Accessibility (`@axe-core/playwright` — `qa-artifacts/reports/a11y-report.json`)
- **7/7 page scans executed successfully** (`23.83s`; HTML report at `qa-artifacts/playwright-report-a11y/index.html`, Playwright JSON at `qa-artifacts/a11y-results.json`):
  - `web-home` (`http://localhost:3000/`): `25` passing rule groups, **1 serious violation** (`color-contrast` on `.tracking-wider.uppercase.text-[#DC2626]` over `#101010`, ratio `3.94:1 < 4.5:1` for 12px bold text — logged as `BUG-002`).
  - `web-search`: `26` passes, `0` violations
  - `web-tools`: `24` passes, `0` violations
  - `web-login`: `26` passes, `0` violations
  - `web-register`: `26` passes, `0` violations
  - `business-login`: `23` passes, `0` violations
  - `admin-login`: `20` passes, `0` violations
- **Additional UI finding:** Unassociated `<Label>` elements in `apps/business/src/app/listings/page.tsx` (`146–194`) and `apps/business/src/app/agency/page.tsx` (`126–158`) logged as `BUG-003`.

### 5.3 Performance (`lighthouse` — `qa-artifacts/reports/lighthouse-summary.json`, `2026-11-26T14:14:54.761Z`)
Measured against local **Next.js development servers** (`next dev`; production `next start` figures were not measured because `BUG-001` currently blocks a clean full-workspace typecheck gate; per-portal HTML reports are saved in `qa-artifacts/lighthouse/`):

| Portal | URL | Perf | A11y | Best Practices | SEO | FCP | LCP | CLS | TBT | TTFB Note |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Marketplace | `http://localhost:3000/` | `70` | `95` | `96` | `83` | `0.9 s` | `0.9 s` | `0.015` | `8,160 ms` | Root document took `170 ms` |
| Business Portal | `http://localhost:3001/` | `70` | `98` | `96` | `91` | `0.8 s` | `0.8 s` | `0` | `6,810 ms` | Root document took `440 ms` |
| Admin Portal | `http://localhost:3002/` | `70` | `98` | `96` | `91` | `1.0 s` | `1.0 s` | `0` | `7,750 ms` | Root document took `240 ms` |

---

## 6. Automated Security Verification (Step 5)

Suite: `apps/api/test/security.int-spec.ts` (`pnpm run qa:security`)  
Result: **10/10 passed** (`9.42s`)

Executed against an isolated ephemeral Nest HTTP + Socket.IO server using strictly synthetic/sandbox data and ephemeral test HMAC secrets (never real payment credentials):
1. **RBAC**
2. **IDOR**
3. **Cross-organisation isolation**
4. **CORS / CSRF / cookie protections**
5. **Session rotation**
6. **Local file access security**
7. **API validation (Zod)**
8. **Rate limiting (`HTTP 429` throttling)**
9. **WebSocket authorization (`socket.io-client`)**
10. **Payment webhook integrity (Razorpay HMAC signature verification)**

---

## 7. Safety Compliance (Step 7)

- Preserved all pre-existing seeded database records (`qa-cleanup.ts` restricts cleanup strictly to `[QA-...]` fixtures).
- Ran zero destructive Prisma migrations or `migrate reset` commands.
- Kept `.env` secrets untouched and unprinted in reports and logs.
- Performed no deployments and relaxed no authentication/permission guards.
- Created/updated tests only; source defects discovered (`BUG-001` through `BUG-006`) remain documented for review/approval before editing application code.
