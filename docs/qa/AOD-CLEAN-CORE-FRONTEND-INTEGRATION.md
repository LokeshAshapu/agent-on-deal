# AGENT ON DEAL (AOD) — Clean Core Frontend Integration & Phase 1 Validation Report

**Date:** 2026-11-27  
**Architecture Decision:** Option B — Clean Core Domain Rebuild & Progressive Cutover Inside Existing Monorepo  
**Primary Authoritative API Surface:** `/api/v1/core/*` (`@aod/api-client` `client.core.*`)  

---

## 1. Summary of Completed Integration

All three portals (`apps/web` on `:3000`, `apps/business` on `:3001`, and `apps/admin` on `:3002`) and `@aod/api-client` are now integrated directly with the Clean Core `/api/v1/core/*` backend while preserving legacy database tables, legacy fallback routes, and seeded data cleanly.

### Key Architectural Fixes Implemented Alongside Frontend Cutover
1. **Cross-Portal Refresh Cookie Alignment (`apps/api/src/modules/agents/agents.module.ts`)**
   - Aligned `REFRESH_COOKIE_NAME` in `AgentsController.register` (`POST /api/v1/core/agents/register`) to `'aod_refresh_token'`, matching `AuthController` (`apps/api/src/modules/auth/auth.module.ts`) so newly registered agents registering on `:3000/auth/register` seamlessly refresh and authenticate when redirected to `:3001/profile`.
2. **Public Directory Privacy Enforcement (`apps/api/src/modules/professionals/professionals.module.ts`)**
   - Public routes (`GET /api/v1/agents`, `GET /api/v1/agents/:slug`) exclude unapproved or directory-hidden Clean Core agent profiles and omit private contact fields (phone, email, RERA certificates, government IDs).
3. **Clean Core Authoritative Precedence Over Legacy RERA Review (`apps/api/src/modules/agent-onboarding/agent-onboarding.module.ts` & `apps/api/src/modules/admin/admin.module.ts`)**
   - `adminReviewRera` rejects overriding Clean Core `REJECTED` or `CHANGES_REQUESTED` decisions (`CLEAN_CORE_AUTHORITATIVE_LOCK`).
   - `AdminService.reviewAgent` syncs legacy `AgentOnboardingProfile` eligibility when Clean Core decisions apply and exposes `GET /api/v1/core/admin/agents/:userId/history`.
   - Notification `actionUrl` values across `agents.module.ts` and `admin.module.ts` route cleanly to `/profile`.
4. **Shared Typed Clean Core SDK & Controlled Idempotent Retry (`packages/api-client/src/core.ts`, `packages/api-client/src/index.ts`)**
   - Exposes `client.core` (`agents`, `inventory`, `requirements`, `matching`, `collaborations`, `disclosure`, `messaging`, `notifications`, `admin`).
   - Enforces at most 1 controlled retry (250ms delay) strictly on `GET`/`HEAD` requests receiving network failures, HTTP `502`, or HTTP `503`. Mutations (`POST`/`PATCH`/`DELETE`) and `4xx` responses never retry automatically.

---

## 2. Clean Core Endpoint-to-Screen Integration Matrix

| Portal / Route | Backend Endpoint(s) | Key Capabilities Wired |
| :--- | :--- | :--- |
| `:3000/auth/register` | `POST /core/agents/register`, `GET /locations/hierarchy` | Single unified agent registration (`INDEPENDENT_AGENT` / `AGENCY_OWNER` optional `agencyName`), RERA details, primary city, redirects to `:3001/profile` |
| `:3001/` (`Overview`) | `GET /core/agents/me/dashboard`, `GET /core/notifications` | Unified Command Center, authoritative approval/verification/account badges, dual-role capability indicators (`sellInventoryEnabled`, `buyRequirementsEnabled`), Clean Core KPIs |
| `:3001/profile` | `GET /core/agents/me/profile`, `PATCH /core/agents/me/profile`, `POST /core/agents/me/verification/presign`, `POST /core/agents/me/verification/submit`, `GET /core/agents/me/verification/:docType/download` | View/edit profile & service areas, completeness score meter, RERA Certificate + Government ID upload, self-inspection, review notes |
| `:3001/directory` | `GET /core/agents/directory` | Authenticated B2B partner search with city/verified filters and explicit Stage 2 contact protection (`contactRedactedUntilStage2`) |
| `:3001/inventory` | `GET /core/inventory/mine`, `POST /core/inventory`, `PATCH /core/inventory/:id`, `PATCH /core/inventory/:id/status`, `POST /core/inventory/:id/upload/presign`, `POST /core/inventory/:id/media`, `POST /core/inventory/:id/documents`, `GET /core/inventory/:id/documents/:docId/download` | Seller mandate management separating Stage 1/2 specs from Stage 3 isolated confidential details (`exactAddressLine`, coordinates, unit code, seller PII) |
| `:3001/requirements` | `GET /core/requirements/mine`, `POST /core/requirements`, `PATCH /core/requirements/:id`, `PATCH /core/requirements/:id/status` | Buyer requirement briefs with multi-locality selection, budget/area filters, and redacted buyer client PII |
| `:3001/matches` | `GET /core/matching/opportunities/for-requirement/:id`, `GET /core/matching/opportunities/for-inventory/:id`, `POST /core/matching/request`, `GET /core/collaborations`, `POST /core/collaborations/matches/:matchId/respond` | Bidirectional Stage 1 discovery (`matchScore`, `matchReasons`, anonymized preview), collaboration requests, mutual Stage 2 acceptance/decline |
| `:3001/collaborations/[id]` | `GET /core/disclosure/collaborations/:id`, `POST /core/disclosure/collaborations/:id/stage3-request`, `GET /core/disclosure/audit-logs/mine`, `GET /core/messaging/conversations`, `GET/POST /core/messaging/conversations/:id/messages` | 3-Stage Disclosure Stepper, Stage 2 partner contact card, live participant chat + Socket.IO refresh, permanently locked Stage 3 request check (`403 STAGE3_LOCKED_POLICY_UNAPPROVED`) & audit log |
| `:3001/notifications` | `GET /core/notifications`, `PATCH /core/notifications/:id/read`, `POST /core/notifications/read-all`, `GET/PATCH /core/notifications/preferences` | All/Unread inbox tabs, read controls, notification channel toggles, real-time Socket.IO invalidation |
| `:3002/` (`Operations Overview`) | `GET /core/admin/overview` | Authoritative Clean Core counts across agent approvals, inventory, requirements, collaborations, disclosure audits, and Stage 3 policy status |
| `:3002/agents` | `GET /core/admin/agents`, `GET /core/admin/agents/:userId/verification/:docType/download`, `POST /core/admin/agents/:userId/review`, `GET /core/admin/agents/:userId/history`, `PATCH /core/admin/agents/:userId/status` | Authoritative agent verification decisions, private verification download inspection, review history timeline, suspend/reactivate lifecycle controls |
| `:3002/enquiries-review` | `GET /core/admin/inventory`, `POST /core/admin/inventory/:id/verify` (+ Legacy `/b2b-intake/admin/property-enquiries` tab) | Authoritative Clean Core inventory verification/moderation with tabbed legacy queue compatibility |
| `:3002/requirements-review` | `GET /core/admin/requirements` (+ Legacy `/b2b-intake/admin/requirements` tab) | Clean Core buyer requirement oversight with tabbed legacy queue compatibility |
| `:3002/security` | `GET /core/admin/disclosure/policy`, `GET /core/admin/disclosure/audit-logs` | Stage 3 policy lock enforcement state (`DEFAULT_PLATFORM_POLICY`) and immutable `DisclosureAuditEvent` inspection |

---

## 3. Security, Privacy & Stage 3 Verification Outcomes

- **Single Unified Account Rule:** Both `Sell Inventory` and `Buy Requirements` operate inside one unified agent account (`INDEPENDENT_AGENT` / `AGENCY_OWNER`). Verified in E2E (`clean-core-lifecycle.spec.ts` Test 1) where Agent A creates both a Sell Inventory mandate and a Buyer Requirement from the same session.
- **Stage 1 & Stage 2 Confidentiality:** Verified in both Playwright UI checks and direct API checks (`GET /core/matching/opportunities/for-requirement/:id`, `GET /core/disclosure/collaborations/:id`) that exact street address, unit number, GPS latitude/longitude, seller PII, and buyer PII remain redacted (`null` / omitted).
- **Stage 3 Permanent Policy Lock:** Clicking `Request Stage 3 Unlock` in `/collaborations/[id]` calls `POST /core/disclosure/collaborations/:id/stage3-request`, remains denied (`403`), displays policy lock enforcement, and records an immutable `DENIED` `DisclosureAuditEvent` visible both to participants and on Admin `:3002/security`.
- **Cross-Agent IDOR Isolation:** Verified via direct HTTP requests from unrelated Agent C (`clean-core-lifecycle.spec.ts` Test 2) receiving `403`/`404` on Agent A's inventory, Agent B's requirement, the Stage 2 collaboration disclosure view, and the collaboration conversation thread.
- **Account Suspension Enforcement:** Verified via Admin UI suspension on `:3002/agents` blocking authenticated Clean Core mutations for the suspended agent before reactivation restores `ACTIVE` access.

---

## 4. Remaining Legacy Dependencies (Coexistence Strategy)

Legacy routes and tables remain intentionally preserved for backward compatibility and phased migration without breaking existing platform modules or seeded records:
- **Public & Marketplace Catalog:** `/properties`, `/projects`, `/search`, and public `/agents` read from legacy marketplace models (with public `/agents` gated against unapproved Clean Core profiles).
- **Business Legacy Routes:** `/onboarding`, `/mentorship`, `/enquiries`, `/deals`, `/listings`, `/crm`, `/agency`, `/developer`, `/property-management`, and `/billing` remain active in navigation for legacy workflow compatibility and Phase 2+ settlement/CRM expansion.
- **Admin Legacy Tabs:** `:3002/enquiries-review` and `:3002/requirements-review` keep legacy `/b2b-intake/admin/*` tabs secondary to the default Clean Core authoritative tabs.

---

## 5. Verification Evidence

| Check | Scope | Result |
| :--- | :--- | :--- |
| `pnpm run typecheck` | 11/12 workspace packages & apps | Passed (`tsc --noEmit` 0 errors across `@aod/types`, `@aod/validation`, `@aod/design-system`, `@aod/api-client`, `@aod/ui`, `@aod/api`, `@aod/worker`, `@aod/web`, `@aod/business`, `@aod/admin`) |
| `pnpm test` | Workspace unit tests (`@aod/validation`, `@aod/worker`, `@aod/web`, `@aod/api`) | Passed (Validation: 7/7, Worker: 4/4, Web: 6/6 including `api-client-core.spec.ts` retry suite, API: 30/30 across `phase1-b2b.spec.ts` + `api.spec.ts`) |
| `pnpm --filter @aod/api test:all-int` | API integration & security suites | Passed (3 suites / 19 tests across `integration.int-spec.ts`, `clean-core.int-spec.ts`, `security.int-spec.ts`) |
| `pnpm run test:e2e` | End-to-end Playwright suite (all portals) | Passed (`11/11` tests across `auth-rbac.spec.ts`, `clean-core-lifecycle.spec.ts`, `marketplace.spec.ts`, `phase1-agent-to-agent.spec.ts`, `workflows.spec.ts`) |
| `pnpm run test:a11y` | axe-core WCAG 2.1 AA audits | Passed (`7/7` routes across `:3000`, `:3001`, `:3002`) |
| `pnpm run build` | Full production builds | Passed (`5/5` packages and `5/5` apps built cleanly with Next.js lint + type validation) |
