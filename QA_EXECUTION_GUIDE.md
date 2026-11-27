# AGENT ON DEAL — Enterprise QA Execution Guide

---

## 1. Prerequisites & Starting the Local Stack

Start PostgreSQL+PostGIS, Redis, Mailpit, API, Worker, and all three Next.js portals from `d:\real-estate poject`:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\dev-start.ps1 -CleanPorts -SkipSeed
```

Check that all 9 local ports and endpoints report `[OK]`:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\dev-health.ps1
```

Stop services when finished:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\dev-stop.ps1
```

---

## 2. Running the Consolidated Enterprise QA Command

Run every phase sequentially (`health` -> `static` -> `unit` -> `integration` -> `security` -> `e2e` -> `a11y` -> `perf`) and generate consolidated JSON + Markdown reports:

```powershell
pnpm run qa
```

Equivalent PowerShell script:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\qa-run.ps1 -Suite all
```

---

## 3. Running Individual QA Suites

| Suite | npm / pnpm Command | PowerShell Runner | What It Verifies |
| :--- | :--- | :--- | :--- |
| Health Check | `pnpm run qa:health` | `.\scripts\qa-run.ps1 -Suite health` | HTTP 200 on `3000`, `3001`, `3002`, `4000/api/v1/health`, `4000/api/docs`, `8025` + TCP on `5432`, `6379`, `1025` |
| Static Checks | `pnpm run qa:static` | `.\scripts\qa-run.ps1 -Suite static` | Prisma schema validation, ESLint across 11 projects, workspace builds, `tsc --noEmit` |
| Unit & Mocked API | `pnpm run qa:unit` | `.\scripts\qa-run.ps1 -Suite unit` | `@aod/validation`, `@aod/worker`, `@aod/web` (Vitest) + `@aod/api` (`jest.config.js`) |
| Live Integration | `pnpm run qa:integration` | `.\scripts\qa-run.ps1 -Suite integration` | Real PostgreSQL/PostGIS spatial queries, Redis, Mailpit Email OTP, listing/moderation/CRM, CAS unit reservation |
| Security Suite | `pnpm run qa:security` | `.\scripts\qa-run.ps1 -Suite security` | RBAC, IDOR, cross-org isolation, CORS/CSRF/cookies, session rotation, local file security, Zod validation, WebSocket auth, Razorpay HMAC webhook, HTTP `429` throttling |
| Playwright E2E | `pnpm run qa:e2e` | `.\scripts\qa-run.ps1 -Suite e2e` | Multi-portal browser journeys across `3000`, `3001`, `3002` with isolated test data cleanup |
| Accessibility | `pnpm run qa:a11y` | `.\scripts\qa-run.ps1 -Suite a11y` | `@axe-core/playwright` WCAG 2.0/2.1 A/AA audits across all 3 portals |
| Performance | `pnpm run qa:perf` | `.\scripts\qa-run.ps1 -Suite perf` | Headless Lighthouse Perf / Accessibility / Best-Practices / SEO & Core Web Vitals on `3000`, `3001`, `3002` |

*(Direct Playwright invocations: `pnpm exec playwright test --project=e2e --headed` or `pnpm exec playwright test tests/e2e/workflows.spec.ts`.)*

---

## 4. Viewing Generated QA Reports & Visual Evidence

| Output Artifact | Path | How to Open |
| :--- | :--- | :--- |
| Consolidated Report (Markdown) | `qa-artifacts/reports/consolidated-qa-report.md` | Open directly in IDE or `Get-Content qa-artifacts\reports\consolidated-qa-report.md` |
| Consolidated Report (JSON) | `qa-artifacts/reports/consolidated-qa-report.json` | Machine-readable status, timings, and artifact pointers |
| Playwright E2E HTML Report | `qa-artifacts/playwright-report-e2e/index.html` | `pnpm exec playwright show-report qa-artifacts/playwright-report-e2e` |
| Playwright E2E JSON Results | `qa-artifacts/e2e-results.json` | Inspect test-by-test durations and assertions |
| Accessibility JSON Report | `qa-artifacts/reports/a11y-report.json` | Inspect per-route pass counts and WCAG violations/nodes |
| Playwright A11y HTML Report | `qa-artifacts/playwright-report-a11y/index.html` | `pnpm exec playwright show-report qa-artifacts/playwright-report-a11y` |
| Lighthouse Summary JSON | `qa-artifacts/reports/lighthouse-summary.json` | Inspect scores and FCP/LCP/CLS/TBT/TTFB |
| Lighthouse HTML Dashboards | `qa-artifacts/lighthouse/*.report.html` | Open `web-marketplace.report.html`, `business-portal.report.html`, `admin-portal.report.html` in a browser |
| E2E Evidence Screenshots | `qa-artifacts/screenshots/*.png` | Captured during Playwright MCP and E2E workflows (`e2e-business-listing.png`, `e2e-admin-moderation.png`, `e2e-marketplace-search.png`, `e2e-project-reservation.png`, `e2e-business-billing.png`, etc.) |

---

## 5. Enabling Chrome DevTools Subagent Connection (Optional Interactive Browser Attachment)

If you want Antigravity's `browser` subagent (`chrome_devtools` MCP) to inspect your live desktop Chrome tabs:
1. Ensure **Google Chrome** is open (`C:\Program Files\Google\Chrome\Application\chrome.exe`).
2. Visit `chrome://inspect/#remote-debugging` in Chrome and check **Enable remote debugging**.
3. Confirm `C:\Users\ASUS\AppData\Local\Google\Chrome\User Data\DevToolsActivePort` now exists.
4. *(Note: Playwright E2E, Playwright MCP, axe-core, and Lighthouse do NOT depend on desktop Chrome remote debugging — they run automatically via Playwright Chromium.)*
