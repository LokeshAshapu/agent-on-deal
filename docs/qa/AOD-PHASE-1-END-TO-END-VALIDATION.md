# AGENT ON DEAL (AOD) — Phase 1 Complete End-to-End Functional Validation

**Validation Date:** 2026-11-27  
**Workspace:** `d:\real-estate poject`  
**Scope:** Full-stack Phase 1 validation covering Public Portal (`:3000`), Agent/Business Portal (`:3001`), Super Admin Portal (`:3002`), NestJS API (`:4000`), BullMQ Worker (`@aod/worker`), PostgreSQL/PostGIS, Redis, Mailpit, Clean Core (`/api/v1/core/*`) and Phase-1 B2B workflows (`/agent-onboarding`, `/b2b-intake`, `/matching`, `/deals`).

---

## 1. Environment Health

All core runtime, database, cache, email, and worker services were verified healthy during validation and left running after final builds:

| Service / Component | Endpoint / Address | Verified State | Evidence / Version |
|---|---|---|---|
| Public Marketplace (`@aod/web`) | `http://localhost:3000` | UP (`HTTP 200`) | Next.js 15.5.29 dev & prod build |
| Agent / Business Portal (`@aod/business`) | `http://localhost:3001` | UP (`HTTP 200`) | Next.js 15.5.29 dev & prod build |
| Super Admin Portal (`@aod/admin`) | `http://localhost:3002` | UP (`HTTP 200`) | Next.js 15.5.29 dev & prod build |
| NestJS API (`@aod/api`) | `http://localhost:4000/api/v1` | UP (`HTTP 200` `/health`) | Swagger `/api/docs` `HTTP 200` |
| PostgreSQL + PostGIS (WSL2 Ubuntu) | `127.0.0.1:5432` | UP (TCP + Prisma) | `POSTGIS_VERSION: 3.6 USE_GEOS=1 USE_PROJ=1 USE_STATS=1` |
| Redis | `127.0.0.1:6379` | UP (TCP + BullMQ) | Used by throttler/worker queues |
| Mailpit SMTP + Web UI | `127.0.0.1:1025` / `http://localhost:8025` | UP (`HTTP 200`) | Live OTP capture verified |
| BullMQ Worker (`@aod/worker`) | Background process | UP | Started `listing-lifecycle`, `notifications-dispatch`, `media-processing`, `agent-matching` |

**Local Development Repair Performed:** WSL2 Ubuntu services auto-stop when no foreground WSL session remains open; restored persistent WSL2 daemon (`exec sleep infinity`) so `127.0.0.1:5432`, `127.0.0.1:6379`, and Mailpit stay reachable from Windows Node/Playwright processes.

---

## 2. Real Browser & Functional Test Scenarios

Executed against live portals in headless Chromium (Playwright) plus direct API verification (`validate-phase1.mjs`) and existing Playwright E2E/A11y suites.

### 2.1 User Journey & Portal End-to-End Matrix

| ID | Scenario | Surface Tested | Result | Observed Evidence |
|---|---|---|---|---|
| S2.1 | Public website landing page & B2B-only nav | Browser (`:3000/`) | **PASS** | Renders B2B Agent-to-Agent hero, 3 onboarding tracks, workflow; consumer Buy/Rent/Sell/Home Services nav absent |
| S2.2 | Register new agent (Track 3 `EXPERIENCED_RERA`) | Browser (`:3000/auth/register`) | **PASS** | `qa-val-1795795341251-alpha@example.local` registered and redirected to `http://localhost:3001/onboarding` |
| S2.3 | Email OTP verification via Mailpit | Browser (`:3000/auth/verify-email`) | **PASS** | OTP (`703463`) delivered to Mailpit and verified via UI |
| S2.4–S2.5 | Complete onboarding track, upload private RERA PDF, pass all 3 training modules & quizzes | Browser (`:3001/onboarding`) | **PASS** | Track settings saved, `PrivateFileUploader` PDF presign/upload succeeded, all 3 assessments passed |
| S2.5b | Register second agent (Track 2 `EXPERIENCED_NO_RERA`) for rejection flow | Browser (`:3000/auth/register`) | **PASS** | `qa-val-1795795341251-beta@example.local` registered and redirected to onboarding |
| S2.6–S2.9 | Admin login, inspect RERA cert, approve Agent A & reject Agent B | Browser (`:3002/agents`) | **PASS** | `Inspect RERA Cert` rendered for Alpha; Alpha updated to `RERA: VERIFIED`, `Legal: ELIGIBLE`, `Independent: YES`; Beta updated to `RERA: REJECTED`, `Legal: RESTRICTED`, `Independent: NO` |
| S2.10–S2.11 | Fresh Agent A login confirms unlocked dashboard & eligibility badges | Browser (`:3001/`) | **PASS** | `SILVER (65/100)` + `Independent Access Unlocked` badge + dashboard KPIs rendered |
| S2.12–S2.13 (UI) | Agent profile editing UI & Notification inbox UI | Browser (`:3000`, `:3001`, `:3002`) | **FAIL (GAP)** | No Agent Profile edit form exists in `apps/web` or `apps/business` (`PATCH /users/me/profile` and `PATCH /core/agents/me/profile` are unreferenced in frontend); no Notifications inbox/bell UI exists (only transient Socket.IO `liveToast` in `BusinessAuthGate` and unread metric on legacy `/dashboard`) |
| S2.12 (API) | Agent profile sync/update & notifications via Clean Core API | Direct API (`/core/agents/me/profile`, `/core/notifications`) | **PASS** | `approvalStatus=APPROVED` auto-synced; `PATCH` returned `200`; `GET /core/notifications` returned `2` notifications |

### 2.2 Agent Role, Permission & Account State Matrix

| ID | Scenario | Surface Tested | Result | Observed Evidence |
|---|---|---|---|---|
| S3.1 | Single verified agent creates BOTH Property Sale Enquiry and Buyer Requirement | Browser (`:3001/enquiries`, `:3001/requirements`) | **PASS** | Both records submitted from `qa-val-1795795341251-alpha@example.local` and persisted |
| S3.2 | Agent blocked from Admin routes; tampered JWT rejected | Direct API (`/core/admin/agents`, `/admin/users`, `/core/agents/me/dashboard`) | **PASS** | Agent on admin routes -> `403`; tampered Bearer token -> `401` |
| S3.3 | Unapproved agent blocked from Clean Core inventory creation | Direct API (`POST /core/inventory`) | **PASS** | Returned `403` prior to Core Admin approval |
| S3.4 | Suspended agent blocked on active session & login | Direct API (`PATCH /core/admin/agents/:id/status`) | **PASS** | Suspend `200`; existing token `GET /core/agents/me/dashboard` -> `401`; login while suspended -> `403` |
| S3.5 | Cross-portal RBAC boundary & Deal Room lifecycle | Playwright E2E (`auth-rbac.spec.ts`, `phase1-agent-to-agent.spec.ts`) | **PASS** | Buyer blocked on `:3002`; unauthenticated visitor gated on `:3001`; 65/35 Deal Room negotiation/settlement passed |

### 2.3 Property & Buyer Data Privacy (Three-Stage Disclosure)

| Stage / Check | Surface Tested | Result | Observed Evidence |
|---|---|---|---|
| **Clean Core Stage 1 Discovery** | Direct API (`GET /core/matching/opportunities/for-requirement/:id`) | **PASS** | `exactAddressLine: null`, `latitude: null`, `longitude: null`, `agentContactUnlocked: false`, `sellerClientName: undefined` |
| **Clean Core Stage 2 Matched Contact** | Direct API (`GET /core/disclosure/collaborations/:id`) | **PASS** | `effectiveStage: STAGE_2_MATCHED`, `agentContactUnlocked: true` (partner agent email unlocked), Stage 3 fields still `null` |
| **Clean Core Stage 3 Permanent Lock** | Direct API (`POST /core/disclosure/collaborations/:id/stage3-request`) | **PASS** | Returned `403` with `error.code: STAGE3_LOCKED_POLICY_UNAPPROVED` |
| **Clean Core Cross-Agent IDOR** | Integration (`clean-core.int-spec.ts`) | **PASS** | Non-participant `agentC` receives `403` on conversation messages (`GET`/`POST`), collaboration disclosure (`GET`), raw inventory (`GET`), and private docs (`GET`) |
| **Legacy Phase-1 UI & Public Search Scrubbing** | Browser + API (`/matches`, `/deals/:id`, `/search/properties`, `/properties/:slug`) | **PASS** | Counterparty `sellerPartyPrivate`/`buyerPartyPrivate` masked (`null`) on `/matching/mine`; public `/search/properties` and `/properties/:slug` scrub coords, `postalCode`, `landmark`, `documents: []` |
| **Clean Core 3-Stage UI Integration Gap** | Browser (`:3000`, `:3001`, `:3002`) | **FAIL (GAP)** | **0 references** to `/api/v1/core/*` exist in `apps/web`, `apps/business`, `apps/admin`, or `packages/api-client`; portals operate solely on legacy `/agent-onboarding`, `/b2b-intake`, `/matching`, `/deals` |

---

## 3. Database & Audit Validation

Inspected PostgreSQL directly via `verify-db-audit.ts` after browser and API scenarios:

- **Agent profile uniqueness:** `SELECT "userId", COUNT(*) FROM agent_profiles GROUP BY "userId" HAVING COUNT(*) > 1` returned `0` duplicates.
- **Persistence:** Confirmed `User`, `AgentOnboardingProfile`, `AgentProfile`, `AgentPropertyEnquiry`, `BuyerRequirement`, `PropertyInventory`, `CoreRequirement`, `CoreCollaboration`, and `Notification` rows persisted with expected statuses (`alpha` -> `VERIFIED` / `legalEligible: true` / `independentWorkEligible: true`; `beta` -> `REJECTED` / `legalEligible: false`).
- **AuditLog records (15 actor-linked rows for run `qa-val-1795795341251`):** `AUTH_REGISTER`, `AGENT_TRACK_SELECTED`, `AUTH_EMAIL_VERIFIED_OTP`, `AGENT_RERA_SUBMITTED`, `AUTH_LOGIN`, `LISTING_CREATED`, `B2B_PROPERTY_ENQUIRY_SUBMITTED`, `B2B_BUYER_REQUIREMENT_SUBMITTED`, `CORE_INVENTORY_CREATED`, `CORE_REQUIREMENT_CREATED`.
- **DisclosureAuditEvent records:** Confirmed `STAGE1_PREVIEW_VIEWED` (`allowed: true`), `STAGE2_GRANTED` (`allowed: true`), `STAGE2_DATA_ACCESSED` (`allowed: true`), and `STAGE3_GRANT_BLOCKED` (`allowed: false`, `reason: LOCKED_PENDING_APPROVED_CONFIRMATION_POLICY`).
- **Synthetic QA Test Records Created (preserved without destructive resets):** Isolated `@example.local` accounts under `qa-val-1795795221732-*` (initial partial run) and `qa-val-1795795341251-*` (`alpha` active/verified, `beta` suspended at end of suspension check), plus automated Playwright specs cleaning their own run tags.

---

## 4. Visual & Evidence Artifacts

Captured during live browser runs in `qa-artifacts/screenshots/`:
- [val-01-public-home.png](file:///d:/real-estate%20poject/qa-artifacts/screenshots/val-01-public-home.png) — Public homepage (`localhost:3000`)
- [val-02-agent-onboarding-ui.png](file:///d:/real-estate%20poject/qa-artifacts/screenshots/val-02-agent-onboarding-ui.png) — Business onboarding & passed assessments (`localhost:3001/onboarding`)
- [val-03-admin-overview.png](file:///d:/real-estate%20poject/qa-artifacts/screenshots/val-03-admin-overview.png) — Admin operations dashboard (`localhost:3002`)
- [val-04-admin-agents-review.png](file:///d:/real-estate%20poject/qa-artifacts/screenshots/val-04-admin-agents-review.png) — Admin 6-dimension eligibility matrix (`localhost:3002/agents`)
- [val-05-agent-dashboard.png](file:///d:/real-estate%20poject/qa-artifacts/screenshots/val-05-agent-dashboard.png) — Verified agent command center (`localhost:3001`)
- [val-06-property-detail.png](file:///d:/real-estate%20poject/qa-artifacts/screenshots/val-06-property-detail.png) — Pre-fix property detail trailing em-dash evidence
- [val-06-property-detail-fixed.png](file:///d:/real-estate%20poject/qa-artifacts/screenshots/val-06-property-detail-fixed.png) — Post-fix clean address line (`localhost:3000/properties/grade-a-office-floor-whitefield-itpl`)

---

## 5. UI/UX Audit, Defects Discovered & Fixes Applied

### 5.1 Defects Fixed Safely

1. **Admin Overview `404` API Error (`apps/admin/src/app/page.tsx`)**
   - **Defect:** Admin overview queried non-existent `GET /api/v1/properties/admin/pending` (producing two `404` errors on every dashboard load and leaving `"Complaints & Listings QC"` pending count inaccurate).
   - **Fix:** Updated query to `GET /api/v1/admin/overview` (`kpis.pendingListings`). Verified `0` 404s on reload.
2. **Session Drop via `/auth/refresh` Rate Limiting (`apps/api/src/modules/auth/auth.module.ts`)**
   - **Defect:** `POST /api/v1/auth/refresh` had `@Throttle({ default: { limit: 20, ttl: 60000 } })`. Because Next.js portals hold access tokens in memory and refresh on page loads, navigating across Admin pages triggered `429 Too Many Requests` and dropped the Admin UI back to the sign-in screen.
   - **Fix:** Increased `@Post('refresh')` throttle limit to `120 / 60s` while preserving strict `10 / 60s` protection on `/auth/login` (verified by `security.int-spec.ts` Test 10). Verified multi-page Admin navigation stays authenticated with zero `429` responses.
3. **Public Property Detail Trailing Em-Dash & Duplicated Location (`apps/web/src/app/properties/[slug]/page.tsx`)**
   - **Defect:** Phase 0 public scrubbing set `postalCode: null` and prefixed `addressLine` with locality/city, causing the page to render `Whitefield, Bengaluru (Exact location disclosed only after approved confirmation), Whitefield, Bengaluru, Karnataka —`.
   - **Fix:** Conditionally format location text when `postalCode` is null, removing duplicate locality/city and the dangling em-dash.
4. **Stale Map E2E Expectation (`tests/e2e/marketplace.spec.ts`)**
   - **Defect:** `marketplace.spec.ts:53` failed waiting for `.leaflet-control-attribution` because Phase 0 coordinate scrubbing sets public `latitude`/`longitude` to `null`, causing `InteractiveMapCanvas` to render its privacy notice instead of Leaflet.
   - **Fix:** Updated test assertion to verify the privacy-preserving fallback message (`No public coordinates matched the current selection (exact street coordinates hidden or unpinned).`).

### 5.2 Remaining Open Defects & Pilot Blockers

1. **BLOCKER — Clean Core Backend (`/api/v1/core/*`) Not Wired to Portals:**  
   - **Severity:** High (Architectural / Product Scope Blocker for Clean Core Pilot)  
   - **Detail:** `apps/web`, `apps/business`, `apps/admin`, and `packages/api-client` contain zero calls to `/core/*`. Registration uses `/auth/register` + `/agent-onboarding/track` rather than `/core/agents/register`, creating separate state machines (`AgentOnboardingProfile` vs `AgentProfile`). For example, rejecting Agent Beta's RERA in `/agent-onboarding` did not prevent `POST /core/admin/agents/:id/review` from approving Beta's `AgentProfile`. Likewise, the Three-Stage Disclosure lifecycle (`STAGE_1_DISCOVERY` -> `STAGE_2_MATCHED` -> `STAGE3_LOCKED_POLICY_UNAPPROVED` audit/banner) is enforced on `/core/*` APIs but has no UI in `apps/business` or `apps/admin`.
2. **BLOCKER — Missing Agent Profile Edit UI & Notification Inbox UI:**  
   - **Severity:** High (Functional Gap from Section 2 Steps 12–13)  
   - **Detail:** Agents have no UI form in `:3000` or `:3001` to update profile fields (`fullName`, `displayName`, `bio`, `specialisations`, `languages`, `serviceAreas`, directory visibility) or view/mark read in-app notifications (`/core/notifications`).
3. **MEDIUM — Public `/search` Map Tab Renders Static Fallback Box:**  
   - **Severity:** Medium (UX Polish)  
   - **Detail:** Because public search scrubs `latitude`/`longitude` to `null`, `InteractiveMapCanvas` shows `"No public coordinates matched..."` instead of rendering city/locality-centered OpenStreetMap tiles without exact property pins, even though the header reads `OpenStreetMap + Leaflet Live`.
4. **LOW — Missing `htmlFor`/`id` Associations in Business Intake Forms:**  
   - **Severity:** Low (Accessibility / Semantics)  
   - **Detail:** `<Label>` elements in `apps/business/src/app/enquiries/page.tsx` and `apps/business/src/app/requirements/page.tsx` lack `htmlFor` linked to input `id` attributes.
5. **Responsive & Runtime Hygiene (25 Routes Audited):**  
   - Desktop (`1440x900`) and mobile (`390x844`): `0` horizontal overflow issues and `0` uncaught JS `pageerror` exceptions across all 25 audited routes on `:3000`, `:3001`, and `:3002`.

---

## 6. Final Verification Suite Results (Post-Final Edit)

Every verification command below ran **after all fixes were applied** and exited with code `0`:

| Suite / Command | Scope | Result |
|---|---|---|
| `pnpm run typecheck` | All 11 workspace packages & apps | **PASS** (11/11, exit `0`) |
| `pnpm test` | `@aod/validation` (7), `@aod/worker` (4), `@aod/web` (2), `@aod/api` (30) | **PASS** (43/43 unit tests, exit `0`) |
| `pnpm --filter @aod/api test:all-int` | `integration.int-spec.ts`, `security.int-spec.ts` (12), `clean-core.int-spec.ts` (1) | **PASS** (3 suites, 19/19 tests, exit `0`) |
| `pnpm run test:e2e` | Playwright E2E (`auth-rbac`, `marketplace`, `phase1-agent-to-agent`, `workflows`) | **PASS** (9/9 tests, exit `0`) |
| `pnpm run test:a11y` | Playwright axe-core WCAG 2.1 AA across `:3000`, `:3001`, `:3002` | **PASS** (7/7 pages, exit `0`) |
| `pnpm run build` | Production builds (`@aod/api`, `@aod/worker`, `@aod/web` 22 routes, `@aod/business` 19 routes, `@aod/admin` 18 routes) | **PASS** (exit `0`) |

---

## 7. Final Phase 1 Pilot Readiness Assessment

**Verdict: CONDITIONAL GO (Legacy Phase-1 B2B UI) / NO-GO FOR CLEAN-CORE THREE-STAGE DISCLOSURE PILOT UNTIL FRONTEND WIRING IS COMPLETED**

1. **What IS ready today:**  
   - Security boundaries (RBAC, IDOR, CSRF/origin checks, TOTP, refresh token rotation, public PII/coordinate scrubbing, Stage 3 backend lock), infrastructure health (PostgreSQL/PostGIS, Redis, Mailpit, BullMQ worker), accessibility baseline (`7/7` WCAG 2.1 AA), production builds, and the existing Phase-1 B2B browser flow (`:3000/auth/register` -> `:3001/onboarding` -> `:3002/agents` RERA review -> `:3001/enquiries` + `/requirements` -> `:3001/matches` PII masking -> `:3001/deals/[id]`) all passed real-browser and automated verification.
2. **What MUST be completed before a Clean-Core real-agent pilot:**  
   - Wire `apps/web`, `apps/business`, `apps/admin`, and `packages/api-client` to the Clean Core `/api/v1/core/*` endpoints (specifically unified `AgentProfile` registration/approval, Clean Core Inventory & Requirements, Three-Stage Disclosure view + Stage 3 locked status UI, and Admin `/core/admin/*` review & disclosure audit console).
   - Add an **Agent Profile & Service Area Editor** and an **In-App Notifications Inbox** in the Business/Agent Portal (`:3001`) backed by `/core/agents/me/profile` and `/core/notifications`.
   - Reconcile or retire the dual onboarding state (`AgentOnboardingProfile` vs `AgentProfile`) so Admin approvals/rejections enforce a single source of truth across both UI and API.
