# AGENT ON DEAL — QA Defect Resolution & Regression Report

**Generated:** 2026-11-26  
**Workspace:** `d:\real-estate poject`  
**Overall Pipeline Status (`pnpm run qa`):** **PASSED** (`exitCode: 0`, 8/8 phases passed)  
**Scope Executed:** `P0`, `P1`, `P2`, `P3` (Implemented & Verified) · `P5` (Read-Only Advisory & OSV-Scanner Assessment) · `P4` (Deferred Pending Approval)

---

## A. Executive Summary

All approved code, visual accessibility, asset, and regression-gate defects (`P0`–`P3`) in the AGENT ON DEAL platform have been resolved and verified against the live local stack (`http://localhost:3000`, `http://localhost:3001`, `http://localhost:3002`, `http://localhost:4000/api/v1`) without disturbing running development services, seeded PostgreSQL data, Prisma migrations, or `.env` configuration.

- **P0 — Workspace TypeScript Resolution (`TS2345`) Resolved:** Fixed a transitive Zod v3/v4 dual-version resolution mismatch in `@hookform/resolvers@4.1.3` (triggered by root `lighthouse@13.6.0` -> `puppeteer-core` -> `chromium-bidi` hoisting `zod@4.6.7`) via `packageExtensions` in `pnpm-workspace.yaml`, plus expanded `loginSchema` unit tests and E2E login validation coverage. `pnpm run typecheck` now exits `0` across all 5 package builds and 11 workspace projects.
- **P1 — WCAG 2.1 AA Homepage Contrast Resolved:** Updated the homepage CTA eyebrow on `bg-[#101010]` in `apps/web/src/app/page.tsx` from `#DC2626` (`3.94:1`) to `#F87171` (`6.88:1`) and marked the decorative `Sparkles` icon `aria-hidden="true"`. `pnpm run test:a11y` now passes `7/7` routes with `0` violations, and Lighthouse Accessibility reaches `98` across all three portals.
- **P2 — Consistent AOD Favicons Implemented Across All 3 Portals:** Created matching `#DC2626` rounded-square + white `Building2` mark App Router icon routes (`favicon.ico` and `icon.svg`) across `apps/web`, `apps/business`, and `apps/admin`, compatible with both `next dev` and `output: 'standalone'` (`infrastructure/docker/Dockerfile.next`) while preserving all existing `metadata` in `layout.tsx`. Verified HTTP `200` responses on `:3000`, `:3001`, and `:3002`, plus automated E2E assertions.
- **P3 — Accessibility Regression Gate Strengthened:** Upgraded `tests/a11y/portals.a11y.spec.ts` to fail on both `critical` and `serious` WCAG violations, capture selector/summary diagnostics, validate rule execution (`passes + violations + incomplete > 0`), and verify keyboard `Tab` focusability.
- **P4 — Production Build & Performance Verification Kept Pending:** Running dev services (`task-2251`, `task-2252`) were left untouched and production `next build` / `next start` benchmarks remain pending explicit user approval.
- **P5 — Dependency Security Audited Read-Only:** All **14** `pnpm audit` advisories (`2 critical`, `5 high`, `7 moderate`) were mapped by dependency path, runtime vs. dev scope, patched version, compatibility risk (specifically `tinypool`, `postcss`, and `zod`), and remediation path without modifying package versions beyond P0.

---

## B. Defect Resolution Matrix (`P0`–`P5`)

| ID | Area | Severity | Root Cause | Resolution Implemented | Verification | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **P0** | Web TypeScript Build (`apps/web/src/app/auth/login/page.tsx:27`) | Critical (`TS2345`) | `@hookform/resolvers@4.1.3` omits `zod` from `peerDependencies`, causing TypeScript to resolve `@hookform/resolvers/zod` against hoisted `zod@4.6.7` (pulled in by root `lighthouse@13.6.0` dev tree) instead of `@aod/web`'s `zod@3.25.76`. | Added `packageExtensions` for `@hookform/resolvers` (`peerDependencies: { zod: "^3.24.2" }`) in `pnpm-workspace.yaml`; ran `pnpm install --ignore-scripts`; added `loginSchema` unit tests and E2E login validation/redirect hardening (`toHaveURL`). | `pnpm run typecheck` (`exit 0`), `@aod/validation` (`5/5`), `auth-rbac.spec.ts` (`2/2`) | **RESOLVED** |
| **P1** | Marketplace Homepage Contrast (`apps/web/src/app/page.tsx:475-476`) | Serious (WCAG 2.1 AA) | Eyebrow text used `text-[#DC2626]` on `bg-[#101010]` (`3.94:1` < `4.5:1` minimum); decorative `Sparkles` icon lacked `aria-hidden="true"`. | Updated line 475 to `text-[#F87171]` (`6.88:1` on `#101010`) and line 476 to `<Sparkles className="h-4 w-4" aria-hidden="true" />`. | `pnpm run test:a11y` (`7/7`, `0` violations); Playwright MCP `browser_evaluate` (`rgb(248, 113, 113)` on `rgb(16, 16, 16)`); Lighthouse A11y `98` | **RESOLVED** |
| **P2** | Portal Favicons (`3000`, `3001`, `3002`) | Medium | No `favicon.ico` or `icon.svg` existed in any Next.js portal, yielding HTTP `404` and browser console errors. | Added `icon.svg` (`574` B) and multi-size `favicon.ico` (`1043` B, 16x16 & 32x32 PNGs via `sharp@0.35.5`) to `apps/{web,business,admin}/src/app/` matching `@aod/ui`'s `BrandLogo`; added E2E favicon assertions in `tests/e2e/marketplace.spec.ts`. | HTTP `200` on `/favicon.ico` (`image/x-icon`) & `/icon.svg` (`image/svg+xml`) for `:3000`, `:3001`, `:3002`; `marketplace.spec.ts` passed (`7/7` E2E) | **RESOLVED** |
| **P3** | A11y Test Gate (`tests/a11y/portals.a11y.spec.ts`) | High | Existing a11y test needed strict `critical` + `serious` blocking, rule-execution assertions, diagnostic capture, and keyboard focus checks. | Enforced failure on `['critical', 'serious']` violations, preserved node selectors & `failureSummary`, enforced `passes + violations + incomplete > 0`, added `networkidle` + `Tab` focus check, excluded dev `<nextjs-portal>`. | Caught P1 contrast failure prior to fix; passed `7/7` after P1 fix (`violations: []`) | **RESOLVED** |
| **P4** | Production Build & Performance Audit | Medium | Dev-mode Next.js servers report elevated TBT (`3,840 ms`–`5,090 ms`) vs production `next start`. | Deferred per explicit user instruction; running dev servers (`task-2251`, `task-2252`) preserved. | Dev-mode Lighthouse baseline recorded in `lighthouse-summary.json` | **PENDING APPROVAL** |
| **P5** | Dependency Security (`pnpm audit` / OSV-Scanner) | Mixed (`2 Crit`, `5 High`, `7 Mod`) | 14 advisories exist in `pnpm-lock.yaml` (`tinypool`, `postcss`, `zod`, `deepmerge-ts`, `effect`, `vitest`, `@vitest/mocker`, `glob`, `minimatch`). | Performed full dependency-path and compatibility audit without modifying package versions beyond P0. | `pnpm audit --json` & `pnpm why -r` verified | **ASSESSED (UNRESOLVED)** |

---

## C. Code & Asset Changes

### Modified Files
1. **`pnpm-workspace.yaml`** — Added `packageExtensions` declaring `peerDependencies: { zod: "^3.24.2" }` for `@hookform/resolvers` so `@hookform/resolvers/zod` links cleanly to Zod v3 (`3.25.76`) instead of hoisted Zod v4 (`4.6.7`). Preserves compatibility with `infrastructure/docker/Dockerfile.next` (which copies `pnpm-workspace.yaml`).
2. **`pnpm-lock.yaml`** — Updated via `pnpm install --ignore-scripts` after P0 `packageExtensions` addition (`@hookform/resolvers@4.1.3(react-hook-form@7.92.0)(zod@3.25.76)`). No dependency packages were upgraded or downgraded.
3. **`apps/web/src/app/page.tsx` (lines 475–476)** — Updated CTA eyebrow color class from `text-[#DC2626]` to `text-[#F87171]` and added `aria-hidden="true"` on decorative `<Sparkles className="h-4 w-4" aria-hidden="true" />`.
4. **`packages/validation/src/validation.spec.ts`** — Added `loginSchema` unit tests verifying email/password validation, normalization, and TOTP format enforcement.
5. **`tests/a11y/portals.a11y.spec.ts`** — Strengthened Playwright + `axe-core` audit gate (`critical` + `serious`, diagnostic reporting, `passes + violations + incomplete > 0`, `networkidle`, `Tab` focus verification, `<nextjs-portal>` exclusion).
6. **`tests/e2e/auth-rbac.spec.ts`** — Added empty/invalid login form validation assertions (`Valid email is required`, `Password is required`), failed login check, valid login -> `/dashboard`, and replaced `page.waitForURL` cold-compile race with `await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 })`.
7. **`tests/e2e/marketplace.spec.ts`** — Added cross-portal assertions validating HTTP `200` on `/favicon.ico` (`image/x-icon`) and `/icon.svg` (`image/svg+xml`) across `QA_URLS.web`, `QA_URLS.business`, and `QA_URLS.admin`.

### Added Files
1. **`apps/web/src/app/icon.svg`** (`574` bytes) & **`apps/web/src/app/favicon.ico`** (`1043` bytes) — App Router metadata icon routes matching AOD `BrandLogo` (`#DC2626` rounded square `rx="7"` + white `Building2` geometry).
2. **`apps/business/src/app/icon.svg`** (`574` bytes) & **`apps/business/src/app/favicon.ico`** (`1043` bytes) — Identical AOD icon assets for Business Portal (`:3001`).
3. **`apps/admin/src/app/icon.svg`** (`574` bytes) & **`apps/admin/src/app/favicon.ico`** (`1043` bytes) — Identical AOD icon assets for Admin Portal (`:3002`).
4. **`docs/qa/QA-RESOLUTION-REPORT.md`** — This report.

> **Standalone Deployment Note (`P2`):** `infrastructure/docker/Dockerfile.next` copies `.next/standalone` and `.next/static` (without copying `public/`). Placing `favicon.ico` and `icon.svg` inside each portal's `src/app/` uses Next.js App Router file conventions so icon routes compile directly into `.next/standalone` as well as working seamlessly in `next dev`, without modifying `layout.tsx` `metadata` or `Dockerfile.next`.

---

## D. Test Results (Before vs After)

### 1. Summary Comparison Matrix

| Check / Suite | Baseline / Before Fixes | After Final Fixes (Latest Observed Output) | Exit Code |
| :--- | :--- | :--- | :---: |
| Service Health (`dev-health.ps1` / `qa:health`) | `9/9 [OK]` (`3000`, `3001`, `3002`, `4000`, `8025`, `5432`, `6379`, `1025`) | `PASSED` — `9/9` checks HTTP `200` / open (`3.19s`) | `0` |
| Static Validation (`prisma:validate`, `lint`, `typecheck`) | `lint` `0` errors; **`typecheck` FAILED** (`TS2345` in `apps/web/src/app/auth/login/page.tsx:27`) | `PASSED` (`90.29s`) — Prisma schema valid, `lint` `0` warnings/errors (11 projects), `typecheck` `0` errors (5 package builds + 11 typechecks) | `0` |
| Unit Tests (`pnpm run test`) | Prior concurrent run hit 1 timeout (`5021ms` > `5000ms`) on `apps/api/test/api.spec.ts:357` | `PASSED` — Standalone run: `5/5` `@aod/validation`, `4/4` `@aod/worker`, `2/2` `@aod/web`, `17/17` `@aod/api` (`4.582s`, `AppModule` boot `794ms`). Consolidated QA run: all 4 suites passed (`@aod/api` `17/17` in `4.872s`, boot `798ms`) | `0` |
| Integration (`pnpm run qa:integration`) | `6/6` passed | `PASSED` (`8.43s`) — `6/6` passed (`6.419s` Jest time) | `0` |
| Security (`pnpm run qa:security`) | `10/10` passed | `PASSED` (`6.72s`) — `10/10` passed (`4.848s` Jest time) | `0` |
| E2E (`pnpm run test:e2e`) | Needed login form validation & favicon coverage | `PASSED` — Standalone run: `7/7` (`2.7m`); Consolidated QA run: `7/7` (`2.0m`) | `0` |
| Accessibility (`pnpm run test:a11y`) | Failed after P3 gate on `web-home` contrast (`text-[#DC2626]` on `#101010`) | `PASSED` — `7/7` routes passed (`33.1s`), `0` violations across all 7 routes (`a11y-report.json`) | `0` |
| Favicons (`:3000`, `:3001`, `:3002`) | `GET /favicon.ico` returned HTTP `404` on all 3 portals | `GET /favicon.ico` -> `200` (`image/x-icon`, `1043` B) and `GET /icon.svg` -> `200` (`image/svg+xml`, `574` B) on `:3000`, `:3001`, `:3002` | `0` |
| Full QA Runner (`pnpm run qa`) | Not passing while P0/P1 open | **`PASSED` (`2026-11-26T16:11:25.388Z` -> `2026-11-26T16:17:14.580Z`)**, all 8 phases `PASSED` | **`0`** |

### 2. Detailed Consolidated QA Pipeline Output (`pnpm run qa`)

From `qa-artifacts/reports/consolidated-qa-report.json` (`startedAt: 2026-11-26T16:11:25.388Z`, `completedAt: 2026-11-26T16:17:14.580Z`, `overallStatus: "PASSED"`):

| Phase ID | Label | Status | Duration | Exit Code | Key Details |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `health` | Environment & Service Health | `PASSED` | `3,190 ms` | `0` | `9/9` checks passed (`API Health`, `Swagger Docs`, `Public Marketplace`, `Business Portal`, `Super Admin Portal`, `Mailpit Web UI`, `PostgreSQL :5432`, `Redis :6379`, `Mailpit SMTP :1025`) |
| `static` | Prisma Validate + Lint + Typecheck | `PASSED` | `90,288 ms` | `0` | `prisma validate` clean; `next lint` `✔ No ESLint warnings or errors` on `web`, `business`, `admin`; `tsc --noEmit` clean on all 11 projects |
| `unit` | Unit & Package Tests (Jest + Vitest) | `PASSED` | `14,927 ms` | `0` | `@aod/validation` `5/5` (`3.03s`), `@aod/worker` `4/4` (`3.32s`), `@aod/web` `2/2` (`1.40s`), `@aod/api` `17/17` (`4.872s`) |
| `integration` | Live DB/PostGIS/Redis/Mailpit Integration Suite | `PASSED` | `8,427 ms` | `0` | `6/6` passed (`6.419s`): PostgreSQL/PostGIS+Redis health, spatial radius & alias search, Email OTP via Mailpit, MSG91 `503` pause guard, listing->admin->enquiry CRM lifecycle, atomic project unit CAS |
| `security` | OWASP / RBAC / IDOR / CSRF / WS / Webhook Suite | `PASSED` | `6,722 ms` | `0` | `10/10` passed (`4.848s`): RBAC, IDOR, org isolation, CORS/cookies/CSRF, refresh token rotation, upload magic bytes/traversal, Zod/XSS guard, WebSocket auth, Razorpay HMAC webhook, 429 rate limiting |
| `e2e` | Playwright End-to-End Suites (Portals 3000/3001/3002) | `PASSED` | `120,391 ms` | `0` | `7/7` passed (`2.0m`): Buyer Email OTP + MSG91 guard (`21.4s`), Cross-portal RBAC (`10.7s`), Marketplace/OSM/calculators/favicons (`30.2s`), Registration/OTP/login validation (`4.0s`), Listing->Admin->Enquiry CRM (`21.3s`), Atomic unit reservation (`9.1s`), Org branch & Free plan/Razorpay guard billing UI (`14.4s`) |
| `a11y` | Playwright + axe-core WCAG 2.1 AA Suite | `PASSED` | `35,722 ms` | `0` | `7/7` passed (`33.1s`): `web-home` (`9.2s`, `25` rules), `web-search` (`4.6s`, `26` rules), `web-tools` (`3.8s`, `24` rules), `web-login` (`2.9s`, `26` rules), `web-register` (`2.8s`, `26` rules), `business-login` (`3.3s`, `23` rules), `admin-login` (`3.8s`, `20` rules); **`0` violations** across all routes |
| `perf` | Headless Lighthouse Audit (3000/3001/3002) | `PASSED` | `69,496 ms` | `0` | Measured against dev servers (see Lighthouse table below) |

### 3. Live Favicon Verification Output (`:3000`, `:3001`, `:3002`)

Executed directly via Node `fetch` after `pnpm run qa`:

```text
http://localhost:3000/favicon.ico -> 200 | type=image/x-icon | bytes=1043
http://localhost:3000/icon.svg -> 200 | type=image/svg+xml | bytes=574
http://localhost:3001/favicon.ico -> 200 | type=image/x-icon | bytes=1043
http://localhost:3001/icon.svg -> 200 | type=image/svg+xml | bytes=574
http://localhost:3002/favicon.ico -> 200 | type=image/x-icon | bytes=1043
http://localhost:3002/icon.svg -> 200 | type=image/svg+xml | bytes=574
```

### 4. Dev-Mode Headless Lighthouse Summary (`qa-artifacts/reports/lighthouse-summary.json`)

> Note: Measured against running `next dev` servers (`task-2252`); production `next build` + `next start` benchmarking remains pending under **P4**.

| Portal | URL | Perf | A11y | Best Practices | SEO | FCP | LCP | CLS | TBT | TTFB |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `web-marketplace` | `http://localhost:3000/` | `70` | **`98`** | `96` | `83` | `1.0 s` | `1.0 s` | `0.015` | `3,840 ms` | `200 ms` |
| `business-portal` | `http://localhost:3001/` | `70` | **`98`** | `96` | `91` | `0.8 s` | `0.8 s` | `0` | `5,090 ms` | `70 ms` |
| `admin-portal` | `http://localhost:3002/` | `70` | **`98`** | `96` | `91` | `0.8 s` | `0.8 s` | `0` | `4,520 ms` | `140 ms` |

---

## E. Security & Data Safety Confirmations

1. **PostgreSQL & Migrations Untouched:** Verified read-only via WSL `psql` against `agent_on_deal`: `users = 14`, `organisations = 3`, `properties = 6`, `projects = 1`, `_prisma_migrations = 3`. No database resets, truncations, reseeds, or schema/migration changes were performed.
2. **Environment & Secrets Untouched:** Verified `d:\real-estate poject\.env` (`3280` bytes, `LastWriteTime: 26-11-2026 16:52:47`) remained unmodified throughout defect resolution.
3. **Zero Unsafe Code & Zero Live Paid External Calls:** No `any`, unsafe type assertions, or `@ts-ignore` / `@ts-expect-error` suppressions were introduced; `MSG91` remains guarded (`503`) and Razorpay live calls remain disabled in dev.
4. **No Unintended Package Alterations:** Only `pnpm-workspace.yaml` `packageExtensions` (for `@hookform/resolvers` peer resolution) was added in `P0`; no dependencies were upgraded or downgraded for `P5`.

---

## F. Unresolved Issues, Pending Tasks & Dependency Vulnerabilities (Reported Separately)

### 1. Pending Task — `P4`: Production Build & Performance Verification
- **Status:** Intentionally left pending per user instruction; active dev servers (`task-2251`, `task-2252`) remain running.
- **Why Deferred:** Dev-mode Next.js serves unminified HMR client bundles (`TBT: 3,840 ms`–`5,090 ms`). Validating true production performance requires stopping dev portals cleanly (`scripts/dev-stop.ps1`), building production bundles (`pnpm run build`), booting `next start` on ports `3000`/`3001`/`3002` with `@aod/api`, and re-running Lighthouse + smoke checks.

### 2. Observed Residual Runtime / Test / Validation Items
- **Anonymous Cold-Load Console Request on `/`:** Unauthenticated loads of `http://localhost:3000/` trigger `1` HTTP `401` console error on `/api/v1/auth/refresh` during initial `AuthProvider` session hydration (expected unauthenticated response; `/favicon.ico` `404` error is eliminated).
- **Jest `5000ms` Timeout Sensitivity in `apps/api/test/api.spec.ts:357`:** When running all workspaces concurrently under heavy CPU load (`pnpm run test` in an earlier run), the full `AppModule` HTTP boot test (`boots real NestJS HTTP pipeline...`) took `5021ms` against Jest's default `5000ms` timeout. In both subsequent verification runs (isolated `794ms`, consolidated QA `798ms`), `apps/api` passed `17/17`. Recommend monitoring or giving `api.spec.ts:357` an explicit `jest.setTimeout` / per-test timeout only if CI runners hit parallel CPU contention.
- **Unbounded Role Array Schema (`packages/validation/src/auth.ts:23`):** Defense-in-depth inspection for Zod advisory `GHSA-mrhx-c7xc-m3w5` showed array schemas use explicit `.max(...)` bounds (`auth.ts:97` `.max(10)`, `auth.ts:98` `.max(12)`, `property.ts:52` `.max(50)`), except `registerSchema.initialRoles` (`z.array(...).min(1)` without `.max(...)`), currently mitigated by Express's default 100 KB JSON body parser limit. Adding an explicit `.max(...)` is recommended in a follow-up PR.

### 3. Unresolved Dependency Vulnerabilities (`P5` — 14 Advisories)

`pnpm audit --json` reports **`14` advisories** across **`1187` dependencies**: **`2` Critical**, **`5` High**, **`7` Moderate** (`0` Low, `0` Info).  
*Important tooling nuance:* `pnpm audit --json` emits `"dev": false` on workspace dependency paths in its JSON schema even when `package.json` declares the root package in `devDependencies`. Using `pnpm why -r`, the actual **Production Runtime vs. Dev/CLI/Build Tooling** exposure is classified accurately below:

#### Priority Deep-Dive Analysis
1. **`tinypool@1.1.1` (2 Critical — `GHSA-5gmw-xhrv-c9v3` & `GHSA-85c8-ppgw-ccpr`):**
   - **Scope:** **Development/test tooling only** (`@aod/web`, `@aod/worker`, `@aod/validation` -> `devDependencies` `vitest@3.2.7` -> `tinypool@1.1.1`). Neither `tinypool` nor `vitest` is bundled into Next.js runtime, NestJS API runtime, or Docker images.
   - **Compatibility Risk:** Patched `tinypool >=2.1.2` requires upgrading `vitest` from `3.2.7` (`^3.0.7`) to `vitest >=4.1.x` (major version jump with potential breaking Vitest runner/config changes across 3 workspace packages). Do **not** blindly override `tinypool@2.x` under `vitest@3.2.7`.
2. **`postcss@8.4.31` (2 High, 2 Moderate — `GHSA-6g55-p6wh-862q`, `GHSA-r28c-9q8g-f849`, `GHSA-qx2v-qp2m-jg93`, `GHSA-fxqj-rqcc-2cmp`):**
   - **Scope:** Direct dependency of `next@15.5.29` in `@aod/web`, `@aod/business`, `@aod/admin` (note `@tailwindcss/postcss@4.3.5` and `vite@7.3.8` already resolve `postcss@8.5.33`). Next.js runs `postcss@8.4.31` during CSS build/dev compilation on trusted repository stylesheets (`globals.css`, `@aod/design-system/brand.css`), not arbitrary untrusted user CSS at runtime.
   - **Compatibility Risk:** `next@15.5.29` pins `postcss: "8.4.31"` directly; forcing an override via `pnpm.overrides` could conflict with Next.js CSS loaders unless verified with full `next build` + `next start`. Prefer upgrading Next.js when a patched release updates its `postcss` pin, or testing a scoped override carefully against production builds.
3. **`zod@3.25.76` (1 High — `GHSA-mrhx-c7xc-m3w5`):**
   - **Scope:** **Production runtime dependency** (`@aod/api`, `@aod/web`, `@aod/validation`; `zod@4.6.7` exists only in root dev `lighthouse@13.6.0 > puppeteer-core > chromium-bidi`).
   - **Vulnerability & Mitigation:** Uncontrolled memory consumption on unbounded arrays in `handleArrayResult`. Existing AOD schemas use `.max(...)` on array fields except `registerSchema.initialRoles` (`packages/validation/src/auth.ts:23`), while Express's default 100 KB JSON body limit restricts raw request size.
   - **Compatibility Risk & P0 Interaction:** Patched `zod >=4.6.6` is a **breaking major upgrade (v3 -> v4)** that changes schema error APIs (`errorMap` in `packages/validation/src/crm-projects.ts:17`, `.errors` vs `.issues`) AND **breaks `@hookform/resolvers@4.1.3`** (fixed in P0 to `zod: "^3.24.2"`). Do **not** upgrade `zod` to `4.x` without a dedicated cross-workspace migration across `@aod/validation`, `@aod/api`, `@aod/web`, `@hookform/resolvers`, and `@nestjs` pipes.

#### Complete 14-Advisory Assessment Table

| # | Advisory ID / GHSA / CVE | Package (Installed) | Criticality & Vulnerability Details | Runtime vs Dev Scope | Dependency Path(s) | Patched Version | Stack Compatibility Risk | Recommended Remediation |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `1241260` / `GHSA-5gmw-xhrv-c9v3` / `CVE-2026-104848` | `tinypool@1.1.1` | **CRITICAL** — Prototype Pollution gadget in worker options passed to `worker_threads.Worker` leading to RCE | **Dev tooling only** (`vitest` test runner) | `apps/web`, `apps/worker`, `packages/validation` -> `devDependencies` `vitest@3.2.7` -> `tinypool@1.1.1` | `>=2.1.1` | High if overridden (`tinypool` 2.x targets `vitest` v4 major release) | Plan controlled upgrade of `vitest` from `3.2.7` to `>=4.1.12` across 3 packages and re-run `pnpm run test` |
| 2 | `1241261` / `GHSA-85c8-ppgw-ccpr` / `CVE-2026-104849` | `tinypool@1.1.1` | **CRITICAL** — Prototype Pollution gadget in `pool.run(task, options)` `filename` fallback to `Object.prototype` leading to RCE | **Dev tooling only** (`vitest` test runner) | `apps/web`, `apps/worker`, `packages/validation` -> `devDependencies` `vitest@3.2.7` -> `tinypool@1.1.1` | `>=2.1.2` | High if overridden (`tinypool` 2.x targets `vitest` v4 major release) | Resolved together with #1 by upgrading `vitest >=4.1.12` |
| 3 | `1124252` / `GHSA-6g55-p6wh-862q` / `CVE-2026-45623` | `postcss@8.4.31` | **HIGH** (`CVSS 7.5`) — `PreviousMap` parses `/*# sourceMappingURL=PATH */` without scheme/traversal checks -> local file read on untrusted CSS input | **Build / Dev CSS compilation** under `next@15.5.29` (trusted local CSS only) | `apps/web`, `apps/business`, `apps/admin` -> `dependencies` `next@15.5.29` -> `postcss@8.4.31` | `>=8.5.12` | Medium (`next@15.5.29` pins `postcss: 8.4.31` directly) | Upgrade `next` when patched release ships `postcss >=8.5.23`, or test scoped `postcss` override with full `next build` |
| 4 | `1139510` / `GHSA-r28c-9q8g-f849` / `CVE-2026-73646` | `postcss@8.4.31` | **HIGH** (`CVSS 7.5`) — Path traversal in previous source map auto-loading -> arbitrary `.map` file disclosure when `map: false` unset | **Build / Dev CSS compilation** under `next@15.5.29` | Same (`apps/{web,business,admin}` -> `next@15.5.29` -> `postcss@8.4.31`) | `>=8.5.18` | Medium (pinned by `next@15.5.29`) | Resolved together with #3 (`postcss >=8.5.23`) |
| 5 | `1117015` / `GHSA-qx2v-qp2m-jg93` / `CVE-2026-41305` | `postcss@8.4.31` | **MODERATE** (`CVSS 6.1`) — XSS via unescaped `</style>` in CSS stringify output for untrusted CSS embedded in `<style>` | **Build / Dev CSS compilation** under `next@15.5.29` | Same (`apps/{web,business,admin}` -> `next@15.5.29` -> `postcss@8.4.31`) | `>=8.5.10` | Medium (pinned by `next@15.5.29`) | Resolved together with #3 (`postcss >=8.5.23`) |
| 6 | `1130709` / `GHSA-fxqj-rqcc-2cmp` / `CVE-2026-69153` | `postcss@8.4.31` | **MODERATE** — Incomplete fix for `GHSA-6g55-p6wh-862q` when `opts.from` is unset | **Build / Dev CSS compilation** under `next@15.5.29` | Same (`apps/{web,business,admin}` -> `next@15.5.29` -> `postcss@8.4.31`) | `>=8.5.23` | Medium (pinned by `next@15.5.29`) | Resolved together with #3 (`postcss >=8.5.23`) |
| 7 | `1243066` / `GHSA-mrhx-c7xc-m3w5` / `CVE-2023-54404` | `zod@3.25.76` | **HIGH** (`CVSS 7.5`) — Uncontrolled memory consumption on unbounded arrays in `handleArrayResult` | **Production runtime** (`@aod/api`, `@aod/web`, `@aod/validation`) | `apps/api`, `apps/web`, `packages/validation` -> `dependencies` `zod@^3.24.2` (`3.25.76`) | `>=4.6.6` | **Very High** — Zod v4 breaks `@hookform/resolvers@4.1.3` (P0 fix) & v3 schemas (`errorMap`) | Keep `zod@3.25.76` for now; add `.max(...)` on `registerSchema.initialRoles` (`auth.ts:23`); schedule dedicated Zod v4 + resolver v5 migration |
| 8 | `1145093` / `GHSA-ggr8-5vv4-36mx` / `CVE-2026-40345` | `deepmerge-ts@7.1.5` | **HIGH** — Stack exhaustion (`Maximum call stack size exceeded`) on crafted recursive object graphs | **CLI / Dev tooling only** (`prisma` CLI; `@prisma/client` runtime excludes it) | `apps/api` (`devDependencies`), `apps/worker` (optional peer via `@prisma/client`) -> `prisma@6.19.3` -> `@prisma/config@6.19.3` -> `deepmerge-ts@7.1.5` | `>=8.0.0` | High (major `deepmerge-ts` bump required by Prisma 7+) | Defer until planned Prisma 7 upgrade; CLI only operates on trusted `prisma.config` / schema |
| 9 | `1248071` / `GHSA-7589-6fvf-x4pw` / `CVE-2026-121707` | `effect@3.21.0` | **HIGH** — ReDoS in `Schema.TemplateLiteral` compiled regex with >=2 `Schema.String` spans | **CLI / Dev tooling only** (`prisma` CLI) | `apps/api` (`devDependencies`), `apps/worker` (optional peer) -> `prisma@6.19.3` -> `@prisma/config@6.19.3` -> `effect@3.21.0` | `>=3.22.1` | Low–Medium (minor bump under `@prisma/config@6.19.3`) | Optional minor override test or resolve with future Prisma upgrade after verifying `prisma generate`/`validate` |
| 10 | `1193683` / `GHSA-82fw-gwwq-j7x9` / `CVE-2026-84373` | `vitest@3.2.7` | **MODERATE** (`CVSS 5.9`) — Path traversal via `@vitest/mocker` redirect mock when dev-server WebSocket reachable | **Dev tooling only** | `apps/web`, `apps/worker`, `packages/validation` -> `devDependencies` `vitest@3.2.7` | `>=4.1.11` | High (major Vitest v3 -> v4 bump) | Upgrade `vitest` cleanly to `>=4.1.12` in a dedicated PR |
| 11 | `1193684` / `GHSA-82fw-gwwq-j7x9` / `CVE-2026-84373` | `@vitest/mocker@3.2.7` | **MODERATE** (`CVSS 5.9`) — Same WebSocket/redirect mock traversal under `vitest@3.2.7` | **Dev tooling only** | Same -> `vitest@3.2.7` -> `@vitest/mocker@3.2.7` | `>=4.1.11` | High (major Vitest v3 -> v4 bump) | Resolved with #10 (`vitest >=4.1.12`) |
| 12 | `1242767` / `GHSA-qxg6-89mg-rqv8` / `CVE-2026-112949` | `@vitest/mocker@3.2.7` | **MODERATE** (`CVSS 4.7`) — Unauthenticated mock registration on Vite dev-server WebSocket (`url` interpolation) | **Dev tooling only** | Same -> `vitest@3.2.7` -> `@vitest/mocker@3.2.7` | `>=4.1.12` | High (major Vitest v3 -> v4 bump) | Resolved with #10 (`vitest >=4.1.12`) |
| 13 | `1244013` / `GHSA-3g3m-2fjr-6pw4` / `CVE-2026-118773` | `glob@13.0.6` | **MODERATE** — Aborted async `glob` walk continues reading directories in background | **Dev CLI tooling only** (`@nestjs/cli`) | `apps/api` -> `devDependencies` `@nestjs/cli@11.0.5` -> `glob@13.0.6` (root `lighthouse` already uses `glob@14.0.6`) | `>=14.0.2` | Medium (CLI major bump 13 -> 14) | Upgrade `@nestjs/cli` or test `glob` override against `nest build` |
| 14 | `1244623` / `GHSA-g3hv-75wg-m249` / `CVE-2026-118764` | `minimatch@10.2.6` | **MODERATE** — Pattern amplification DoS in `firstPhasePreProcess()` (`optimizationLevel >= 2`) | **Dev CLI tooling only** (`@nestjs/cli`) | `apps/api` -> `devDependencies` `@nestjs/cli@11.0.5` -> `glob@13.0.6` -> `minimatch@10.2.6` (root & `typescript-eslint` already use `11.0.9`) | `>=11.0.1` | Medium (paired with `glob` 13 -> 14) | Resolved via `@nestjs/cli` upgrade or `pnpm.overrides` tested against `nest build` |

#### OSV-Scanner & CI/CD Security Integration Assessment
- **Local Tooling Check:** `osv-scanner`, `semgrep`, and `lhci` are currently not installed in the local Windows environment (`exit 1`).
- **CI Workflow Gap (`.github/workflows/ci-cd.yml`):** Currently runs `pnpm install --frozen-lockfile`, `prisma:generate`, `lint`, `typecheck`, `test`, `build`, and Docker builds, with no dependency vulnerability gate (`pnpm audit` / OSV-Scanner) and no `.github/dependabot.yml`.
- **Recommendation:** Add an automated lockfile scan step in `.github/workflows/ci-cd.yml` using `google/osv-scanner-action` (targeting `pnpm-lock.yaml`, separating runtime dependencies from dev dependencies via config/ignore policy where appropriate) paired with `pnpm audit --prod --audit-level=high` for release gates.

---

## G. Final Workspace & Repository Status

- **Git Status:** `d:\real-estate poject` does **not** contain a `.git` repository (`git status` exited `1`: `fatal: not a git repository (or any of the parent directories): .git`). All file tracking below was verified directly via filesystem inspection.
- **Source & Test Files Modified During Resolution:**
  - `pnpm-workspace.yaml`
  - `pnpm-lock.yaml`
  - `apps/web/src/app/page.tsx`
  - `packages/validation/src/validation.spec.ts`
  - `tests/a11y/portals.a11y.spec.ts`
  - `tests/e2e/auth-rbac.spec.ts`
  - `tests/e2e/marketplace.spec.ts`
- **Assets & Documentation Created:**
  - `apps/web/src/app/favicon.ico`, `apps/web/src/app/icon.svg`
  - `apps/business/src/app/favicon.ico`, `apps/business/src/app/icon.svg`
  - `apps/admin/src/app/favicon.ico`, `apps/admin/src/app/icon.svg`
  - `docs/qa/QA-RESOLUTION-REPORT.md`
- **Generated Build Caches / QA Outputs Updated by Runs:**
  - `apps/web/tsconfig.tsbuildinfo`, `apps/business/tsconfig.tsbuildinfo`, `apps/admin/tsconfig.tsbuildinfo` (created by `tsc --noEmit`; note `tsconfig.tsbuildinfo` is not currently listed in `.gitignore`)
  - `qa-artifacts/reports/consolidated-qa-report.{json,md}`, `qa-artifacts/reports/a11y-report.json`, `qa-artifacts/reports/lighthouse-summary.json`, `qa-artifacts/e2e-results.json`, `qa-artifacts/playwright-report-e2e/` (`.gitignore`d under `qa-artifacts/`)
- **Running Background Services (Maintained Intact for `P4` Confirmation):**
  - `task-2251`: WSL2 Ubuntu (`PostgreSQL 18.6 + PostGIS 3.6.2`, `Redis 8.0.5`, `Mailpit`)
  - `task-2252`: `scripts\dev-start.ps1 -CleanPorts -SkipSeed` (`web :3000`, `business :3001`, `admin :3002`, `api :4000`, `@aod/worker`)
