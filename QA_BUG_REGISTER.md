# AOD — QA Bug Register

**Last Updated:** `2026-11-26`  
**Verified Run:** `pnpm run qa` (`2026-11-26T14:09:50.792Z` – `2026-11-26T14:14:55.033Z`)  
**Policy:** Application source code was **not** modified during QA setup except fixing a blocking TypeScript error inside an existing test spec (`BUG-007`). Production bugs below are documented for targeted remediation.

---

## Summary Table

| ID | Severity | Area | Status | Location | Summary |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `BUG-001` | **High** | Typecheck / CI Gate | **Open** | `apps/web/src/app/auth/login/page.tsx:27` | `TS2345` `zodResolver(loginSchema)` type mismatch breaks `pnpm run typecheck` |
| `BUG-002` | **Medium** | Accessibility (WCAG 2 AA) | **Open** | `http://localhost:3000/` (`web-home`) | Serious `color-contrast` failure on `.tracking-wider.uppercase.text-[#DC2626]` over `#101010` (`3.94:1`) |
| `BUG-003` | **Medium** | Accessibility / Forms | **Open** | `apps/business/src/app/listings/page.tsx:146-194`, `apps/business/src/app/agency/page.tsx:126-158` | Unassociated `<Label>` elements missing matching `htmlFor`/`id` attributes |
| `BUG-004` | **Low** | Browser Console Hygiene | **Open** | `localhost:3000`, `3001`, `3002` | Cold anonymous load logs `404` on `/favicon.ico` and `401` on unconditional `POST /api/v1/auth/refresh` |
| `BUG-005` | **Low** | DX / Tooling | **Open** | Windows `prisma:generate` & Next `15.5.29` apps | `prisma:generate` hits `EPERM` when API/worker are running; `next lint` warns of deprecation |
| `BUG-006` | **Info** | Seed Data Hygiene | **Open** | Seeded project `horizon-crest-whitefield` (`HCR-A-1201`) | Unit `HCR-A-1201` observed already `RESERVED` prior to QA test execution |
| `BUG-007` | **Low** | Test Harness | **Fixed** | `apps/api/test/api.spec.ts:761` | Fixed un-narrowed union type error (`TS2339`) on `verifyEmailOtp` response |

---

## Detailed Bug Entries

### BUG-001 — `@aod/web` TypeScript failure on `zodResolver(loginSchema)`
- **Severity:** High (Blocks `qa:static` / `pnpm run typecheck` and CI builds)
- **Status:** Open
- **File:** `apps/web/src/app/auth/login/page.tsx` (line 27, col 27)
- **Observed Error:** `error TS2345` caused by `zod@3.25.76` exposing Zod v4 schema properties (`def, type, toJSONSchema, check`) that conflict with `@hookform/resolvers@4.1.3` overloads.
- **Reproduction:** Run `pnpm run qa:static` or `pnpm run typecheck`.
- **Suggested Fix:** Align `@hookform/resolvers` and `zod` major/minor versions or type the resolver explicitly while keeping runtime Zod schema validation intact.

---

### BUG-002 — WCAG 2 AA color-contrast violation on Marketplace Home (`web-home`)
- **Severity:** Medium (Accessibility compliance)
- **Status:** Open
- **Location:** `http://localhost:3000/` (`web-home` scan in `qa-artifacts/reports/a11y-report.json`)
- **Selector / Metric:** `.tracking-wider.uppercase.text-[#DC2626]` rendered over `#101010` yields contrast ratio `3.94:1` (`< 4.5:1` required by WCAG 2 AA for 12px bold text; reported as `serious` impact by `@axe-core/playwright`).
- **Reproduction:** Run `pnpm run qa:a11y` and inspect `qa-artifacts/reports/a11y-report.json`.
- **Suggested Fix:** Lighten the red accent foreground text token (or adjust background surface) to achieve at least `4.5:1` contrast (e.g., `#F87171` / `#EF4444` verified against `#101010`).

---

### BUG-003 — Unassociated `<Label>` form controls in Business Portal
- **Severity:** Medium (Screen reader & keyboard label association / E2E testability)
- **Status:** Open
- **Locations:**
  - `apps/business/src/app/listings/page.tsx` lines `146–194` (`Title`, `Purpose`, `State`, `City`, `Locality`, `Address`, `Postal Code`, `Asking Price`, `Area`, `Description`)
  - `apps/business/src/app/agency/page.tsx` lines `126–158`
- **Observed Behavior:** `<Label>` elements lack `htmlFor` bound to corresponding input `id` attributes, preventing assistive technologies (`getByLabel`) from resolving controls cleanly.
- **Suggested Fix:** Add explicit `id` attributes on all inputs/selects/textareas and matching `htmlFor` attributes on every `<Label>`.

---

### BUG-004 — Console `404` (`/favicon.ico`) and `401` (`/api/v1/auth/refresh`) on cold portal loads
- **Severity:** Low (Console noise)
- **Status:** Open
- **Locations:** All three Next.js portals (`http://localhost:3000/`, `http://localhost:3001/`, `http://localhost:3002/`)
- **Observed Behavior:** Playwright MCP inspection logged two browser console/network errors during unauthenticated initial page loads across all three portals:
  1. `404` fetching `/favicon.ico`
  2. `401` from unconditional `POST /api/v1/auth/refresh` before any user session exists.
- **Suggested Fix:** Add `favicon.ico` (or Next app icon route) to all three Next.js apps, and skip calling `/auth/refresh` on boot when no session marker / refresh indicator is present (or handle unauthenticated check cleanly without spurious 401 calls if appropriate with HttpOnly cookie auth).

---

### BUG-005 — Windows `prisma:generate` `EPERM` lock & Next.js `next lint` deprecation warnings
- **Severity:** Low (Developer experience / CI hygiene)
- **Status:** Open
- **Observed Behavior:**
  1. Running `pnpm run prisma:generate` on Windows fails with `EPERM` renaming `query_engine-windows.dll.node` while `apps/api` or `apps/worker` Node processes are active (`pnpm run qa:static` runs `prisma:validate` instead).
  2. Running `pnpm run lint` emits `next lint` deprecation warnings across Next `15.5.29` apps.
- **Suggested Fix:** Stop dev API/worker processes prior to Prisma client regeneration on Windows; migrate `next lint` scripts to ESLint CLI before upgrading to Next 16.

---

### BUG-006 — Pre-reserved unit `HCR-A-1201` in seeded project `horizon-crest-whitefield`
- **Severity:** Info (Local seeded DB state hygiene)
- **Status:** Open (Environment data state, non-destructive QA constraint preserved existing DB)
- **Observed Behavior:** Unit `HCR-A-1201` in `horizon-crest-whitefield` was already in `RESERVED` state prior to QA runner setup (`HCR-A-1201` / `HCR-A-1202` expected `AVAILABLE` in baseline seed expectations).
- **Suggested Fix:** Keep automated reservation tests choosing dynamically from available units (implemented in `tests/e2e/workflows.spec.ts`), or refresh seed state cleanly when resetting a dedicated disposable QA DB.

---

### BUG-007 — Un-narrowed union property in `apps/api/test/api.spec.ts` (Fixed)
- **Severity:** Low (Test code compilation)
- **Status:** **Fixed** during QA setup
- **Location:** `apps/api/test/api.spec.ts` line `761`
- **Resolution:** Added strict TypeScript union narrowing on `verifyEmailOtp` result before accessing `loginResult.accessToken`; `pnpm run qa:unit` (`@aod/api` `17/17`) now compiles and passes.
