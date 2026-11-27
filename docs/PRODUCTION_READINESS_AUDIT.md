# AGENT ON DEAL — Production Readiness & Verification Audit Report

**Audit Date:** 2026-11-26  
**Scope:** Complete full-stack verification of the `AGENT ON DEAL` monorepo (`packages/*`, `apps/api`, `apps/worker`, `apps/web`, `apps/business`, `apps/admin`, `infrastructure/*`, `docs/*`).  
**Verification Policy:** No component is marked `VERIFIED` without direct execution evidence on this workstation. Capabilities requiring Docker Engine, PostgreSQL + PostGIS, Redis, Mailpit, or third-party credentials unavailable on this Windows host are explicitly labeled `PARTIALLY VERIFIED`, `NOT VERIFIED`, or `BLOCKED`.

---

## Executive Summary of Environment Constraints
On this Windows workstation (`Node v24.21.0`, `pnpm 10.15.0`, `Python 3.13.0`), **PostgreSQL `18.6` + PostGIS `3.6.2` (`127.0.0.1:5432`), Redis `8.0.5` (`127.0.0.1:6379`), and Mailpit `v1.34.0` (`127.0.0.1:1025` / `http://localhost:8025`)** are installed and running inside **WSL2 `Ubuntu 26.04.1 LTS`**, auto-managed by [scripts/dev-start.ps1](file:///d:/real-estate%20poject/scripts/dev-start.ps1) and [scripts/dev-stop.ps1](file:///d:/real-estate%20poject/scripts/dev-stop.ps1). `docker` CLI and `caddy` remain **not installed** on Windows, and Razorpay Test Mode secret keys (`RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`), `MSG91_AUTH_KEY`, and optional cloud credentials (Cloudflare R2, Google OAuth, Mapbox/Google Maps, Resend, Meta WhatsApp) are currently **empty** in `.env`. Headless Playwright Chromium (`chromium_headless_shell-1255`) **is installed**.

Accordingly:
- **Code Quality & Build:** Static validation (`prisma validate`, `eslint` / `next lint`, `tsc --noEmit`), unit & Supertest tests (`17/17` API, `4/4` Worker, `4/4` Validation, `2/2` Web), NestJS/worker/Next.js builds (`web` 20 pages, `business` 10 pages, `admin` 11 pages), client bundle secret scan (0 credential secret leaks; only 3 static UI strings referencing `"MSG91_AUTH_KEY"`/`"RAZORPAY_KEY_SECRET"` key names), and PowerShell AST validation (`PS_SYNTAX_OK` x3) all passed.
- **Live Full-Stack Verification (`localhost:3000`, `3001`, `3002`, `4000`, `8025`):**
  - `pnpm run prisma:generate`, `pnpm run prisma:deploy` (all 3 migrations including PostGIS extensions/triggers/GIST indexes and `idx_uniq_confirmed_unit_reservation`), and **twice-repeated idempotent `pnpm run prisma:seed`** ran cleanly against live WSL2 PostgreSQL `18.6` + PostGIS `3.6.2`.
  - Live API health check confirmed `{"postgresql":"ok","redis":"ok"}`, discovery/search returned live seeded data (`featured=4`, `suggestions=1`, `search=5`), `@aod/worker` connected to live BullMQ queues (`listing-lifecycle, notifications-dispatch, media-processing`), Nodemailer SMTP (`EMAIL_PROVIDER=smtp`) delivered live verification & **6-digit Email OTP** emails captured in Mailpit (`http://localhost:8025`), local storage passed PNG upload/public serve (`200`), private leak guard (`404`), and HMAC signed private download (`200`), and Razorpay unconfigured checkout returned `503` (zero-trial `PLAN_PM`) with `401` on invalid webhook signatures.
  - Twilio was removed and replaced with **MSG91 (`SMS_PROVIDER=msg91`)** supporting MSG91 OTP Widget (`initSendOTP` + `https://control.msg91.com/api/v5/widget/verifyAccessToken`). Verified live that while `MSG91_AUTH_KEY` is empty in `.env`, `/integrations/public-capabilities` exposes `sms: { configured: false, paused: true, widgetEnabled: false, widgetId: null, tokenAuth: null }`, `/auth/otp/request` and `/auth/otp/widget-verify` return `503`, and Playwright confirms zero outbound requests to `msg91.com`, `phone91.com`, or `twilio.com`.
  - `.\scripts\dev-health.ps1` reported `[OK]` on all 9 endpoints (`3000`, `3001`, `3002`, `4000/api/v1/health`, `4000/api/docs`, `8025`, `5432`, `6379`, `1025`).
  - Live headless Chromium Playwright (`pnpm run test:e2e`, `2/2`, `31.7s`), `verify-otp-flows.mjs` (Nodemailer Email OTP sign-in -> `/dashboard` -> paused MSG91 guard + Admin `/security` verification), and cross-portal Chromium verification across `:3000`, `:3001`, and `:3002` all passed with WCAG AAA computed button styles (`rgb(153, 27, 27)`, `rgb(16, 16, 16)`, `rgb(255, 255, 255)`) and zero page errors.
- **Remaining Externally Blocked Items:** Full multi-container Docker Compose runtime (`docker compose up --build`), shell backup/restore script execution (`pg_dump`/`psql` on Linux/Docker), and live `api.razorpay.com` Test Mode Checkout/webhook roundtrips (until `rzp_test_*` keys are supplied in `.env`).

---

## Module-by-Module Audit Matrix

### 1. Monorepo Build, Lint & Type Safety
- **Status:** `VERIFIED`
- **Evidence of Verification:**
  - `pnpm run lint` exited `0` with zero errors/warnings across all 11 projects (`admin`, `business`, `web`, `api`, `worker`, `ui`, `validation`, `design-system`, `api-client`, `types`).
  - `pnpm run typecheck` exited `0` across all 11 projects.
  - `@aod/types`, `@aod/design-system`, `@aod/api-client`, `@aod/validation`, `@aod/ui`, `@aod/api`, `@aod/worker`, `@aod/web` (20 static pages), `@aod/business` (10 static pages), and `@aod/admin` (11 static pages) built cleanly after final edits (`apps/web` rebuilt individually after the search map fix; `apps/admin` rebuilt individually cleanly).
- **Defects Identified:**
  1. `pnpm run lint` failed interactively across `web`, `business`, and `admin` because `eslint`, `eslint-config-next`, and `.eslintrc.json` were missing.
  2. `useEffect` dependency warnings in `apps/business/src/app/listings/page.tsx` and `apps/web/src/app/dashboard/page.tsx`.
- **Fixes Applied:**
  - Installed `eslint@^9.21.0` and `eslint-config-next@^15.2.3` in `web`, `business`, and `admin`, added `.eslintrc.json`, and updated `.github/workflows/ci-cd.yml` to run `pnpm run lint`.
  - Wrapped `states` derivations in `React.useMemo` to achieve zero warnings.
- **Production-Ready:** Yes (build & static pipeline).

### 2. Database Schema, Migrations, PostGIS & Seed
- **Status:** `VERIFIED` (Executed live against WSL2 PostgreSQL `18.6` + PostGIS `3.6.2`)
- **Evidence of Verification:**
  - `prisma validate --schema=prisma/schema.prisma` passed (`PRISMA_VALIDATE_STATUS=0`).
  - `pnpm run prisma:deploy` applied all 3 migrations (`20261125000000_init`, `20261125000001_postgis_indexes`, `20261125000002_dev_comms_fields`) against clean database `agent_on_deal` with extensions `postgis` and `pg_trgm`, `sync_property_geopoint()`, GIST/trigram indexes, and `idx_uniq_confirmed_unit_reservation`.
  - `pnpm run prisma:seed` ran **twice sequentially** with exit code `0` (`Seed completed successfully.`), confirming full upsert idempotency (`featured=4`, `suggestions=1`, `search=5`).
- **Defects Identified:**
  1. `apps/api/prisma/migrations/` directory did not exist, so `prisma migrate deploy` in `Dockerfile.api` would deploy zero tables on a fresh database.
  2. PowerShell UTF-8 output created a 3-byte BOM (`0xEF 0xBB 0xBF`) in `migration.sql`.
  3. `LocationAlias` lacked a composite unique constraint `@@unique([localityId, alias])`, breaking `skipDuplicates: true` idempotency in `seed.ts`.
  4. `postgis-indexes.sql` was not part of Prisma's `migrations/` chain, and `reservation_records` lacked a database-level partial unique index enforcing single `CONFIRMED` reservation per unit.
- **Fixes Applied:**
  - Added `@@unique([localityId, alias])` to `LocationAlias` and local dev comms fields on `CommunicationEvent` in `apps/api/prisma/schema.prisma`.
  - Created `apps/api/prisma/migrations/migration_lock.toml`, `20261125000000_init/migration.sql` (BOM stripped), `20261125000001_postgis_indexes/migration.sql` (idempotent `postgis`/`pg_trgm`, `sync_property_geopoint()` trigger, GIST/trigram indexes, and `idx_uniq_confirmed_unit_reservation` partial unique index), and `20261125000002_dev_comms_fields/migration.sql`.
- **Production-Ready:** Yes (schema, migrations, PostGIS extensions, and idempotent seed verified live).

### 3. Authentication, Sessions, 2FA, Email OTP & MSG91 Mobile OTP
- **Status:** `PARTIALLY VERIFIED` (Guard/TOTP/CSRF unit tests, live Nodemailer 6-digit Email OTP verification & sign-in, live registration + email verification, MSG91 pre-key gate (`503` + zero outbound requests), `MSG91 verifyAccessToken` mocked unit test, and B2B/Admin sign-ins `VERIFIED`; live MSG91 widget OTP roundtrip pending `MSG91_AUTH_KEY` in `.env`)
- **Tests Executed:**
  - `RbacAndOrgGuard` blocks non-member `x-organisation-id` (`ForbiddenException`).
  - `RbacAndOrgGuard` denies missing granular permission even when active org member (`ForbiddenException`).
  - `verifyTotpCode` validates generated RFC-6238 6-digit TOTP codes and rejects invalid codes.
  - Real `NestApplication` Supertest `POST /api/v1/properties` without Bearer token returns `401 Unauthorized`.
  - Live API/Redis/Mailpit integration verified buyer registration -> Mailpit verification email, free **Nodemailer Email OTP** (`POST /auth/email-otp/request` -> Mailpit 6-digit OTP -> `POST /auth/email-otp/verify` -> `/dashboard`), MSG91 pre-key pause (`503` on `/auth/otp/request` & `/auth/otp/widget-verify`), `agency@agentondeal.local` B2B sign-in, and `admin@agentondeal.local` Admin sign-in.
  - Jest unit tests verified MSG91 zero-call pause before `MSG91_AUTH_KEY`, `https://control.msg91.com/api/v5/widget/verifyAccessToken` payload/response handling when configured, and Nodemailer Email OTP lockout/issuance.
- **Defects Identified:**
  1. `AuthService.login` checked `if (user.twoFactorEnabled && !dto.totpCode)` without verifying the TOTP code, and lacked 2FA setup/enable endpoints.
  2. `JwtStrategy.validate` did not check `Session.revokedAt` / `expiresAt`, so revoked sessions stayed accepted until JWT expiry.
  3. `AuthController` lacked stricter per-route `@Throttle` limits on `/auth/login`, `/auth/register`, `/auth/forgot-password`, `/auth/otp/request`, and `/enquiries`.
  4. `AuthController.refresh` and `logout` lacked CSRF Origin verification.
  5. `AuthService.requestOtp` wrote to Redis silently even when Redis was unconfigured/down, causing `verifyOtp` to always fail afterwards.
  6. `UsersService.getMyDashboard` returned `User` without omitting `totpSecretEncrypted`.
- **Fixes Applied:**
  - Implemented AES-256-GCM encrypted TOTP secrets, RFC-6238 TOTP verification in `login`, and `POST /auth/2fa/setup` + `POST /auth/2fa/enable` in [auth.module.ts](file:///d:/real-estate%20poject/apps/api/src/modules/auth/auth.module.ts).
  - Added DB session revocation/active status verification in `JwtStrategy.validate`, `@Throttle` tightening, Origin check on cookie-based `refresh`/`logout`, and explicit `503 OTP_STORE_UNAVAILABLE` when Redis is unavailable.
  - Restricted `UsersService.getMyDashboard` `select` fields in [users.module.ts](file:///d:/real-estate%20poject/apps/api/src/modules/users/users.module.ts) so `totpSecretEncrypted` is never returned.
- **Remaining Dependencies:** Interactive end-to-end UI walkthrough of 2FA setup + challenge login and multi-tab session revocation.
- **Production-Ready:** Pending interactive 2FA/session revocation E2E check.

### 4. Properties, Search & Discovery Modules
- **Status:** `PARTIALLY VERIFIED` (Live PostgreSQL search/autocomplete/featured queries, `/search` OSM Map View, property details, private document upload/HMAC signed download, RBAC mutation test, and XSS URL rejection `VERIFIED`; bounding-box/radius `ST_DWithin` SQL branch verified by query inspection & schema GIST index deployment)
- **Tests Executed:**
  - `PropertiesService.updateListing` rejects non-creator org members lacking `listing:update_org`.
  - `PropertiesService.attachMedia` rejects `javascript:alert(1)` XSS URL (`BadRequestException`).
  - `PostgresPostgisSearchAdapter.searchProperties` enforces `listingStatus: 'PUBLISHED'`, `deletedAt: null`, price range, and bedroom filters.
- **Defects Identified:**
  1. `assertCanMutateListing` allowed any active member of an organisation to edit/pause/archive any listing without checking `LISTING_UPDATE_ORG`.
  2. `attachMedia` did not validate URL scheme (`http://`, `https://`, `/`).
  3. `updateListing` did not recalculate `pricePerSqFt` when `price` or area changed.
  4. `GET /properties/:slug` skipped optional JWT decoding, so `RecentlyViewed` was never recorded for authenticated viewers.
  5. `PropertiesController.getFeatured` used bracket access `this.properties['prisma']`, and no private document signed download endpoint existed.
- **Fixes Applied:**
  - Fixed `assertCanMutateListing`, URL scheme validation, `pricePerSqFt` sync, `getFeaturedListings()`, optional JWT decoding on `GET /properties/:slug`, and added `GET /properties/:id/documents/:docId/download` using `IntegrationsService.createR2PresignedDownload` in [properties.module.ts](file:///d:/real-estate%20poject/apps/api/src/modules/properties/properties.module.ts).
- **Remaining Dependencies:** End-to-end test of `ST_DWithin` / `ST_Within` and duplicate `canonicalHash` enforcement against live PostGIS.

### 5. Developer Projects & Unit Reservation Concurrency
- **Status:** `PARTIALLY VERIFIED` (Cross-org IDOR protection, unpublished project reservation block, CAS double-reservation conflict unit test, and deployed `idx_uniq_confirmed_unit_reservation` partial unique index `VERIFIED`; live multi-client concurrent DB contention test not yet executed)
- **Defects Identified:**
  1. **Cross-Org IDOR:** `createPhase`, `createBuilding`, and `createFloorAndUnits` did not verify that `projectId` / `phaseId` / `buildingId` belonged to `user.activeOrganisation.organisationId`.
  2. `reserveUnit` permitted reserving units inside unpublished (`DRAFT`) projects.
  3. Transitioning a unit from `RESERVED -> AVAILABLE` left previous `ReservationRecord` rows in `CONFIRMED` status.
- **Fixes Applied:**
  - Added strict `organisationId` ownership checks on `createPhase`, `createBuilding`, `createFloorAndUnits`, blocked reservations on non-`PUBLISHED` projects, cancelled `CONFIRMED` reservations on `RESERVED -> AVAILABLE` rollback, and added DB partial unique index `idx_uniq_confirmed_unit_reservation` in [projects.module.ts](file:///d:/real-estate%20poject/apps/api/src/modules/projects/projects.module.ts) and [20261125000001_postgis_indexes/migration.sql](file:///d:/real-estate%20poject/apps/api/prisma/migrations/20261125000001_postgis_indexes/migration.sql).

### 6. Enquiries, CRM, Site Visits & Real-Time WebSockets
- **Status:** `PARTIALLY VERIFIED` (WebSocket room IDOR test, unpublished listing enquiry block, and consent validation HTTP 400 `VERIFIED`; live Socket.IO event delivery `NOT VERIFIED`)
- **Defects Identified:**
  1. **WebSocket Room IDOR:** `RealtimeGateway.handleJoinConversation` allowed any authenticated socket client to join any `conv:{id}` room without verifying `Conversation.participantIds`.
  2. `CrmService.submitEnquiry` accepted enquiries targeting unpublished `DRAFT`/`REJECTED` listings or projects.
- **Fixes Applied:**
  - Added participant membership verification against `prisma.conversation` in `RealtimeGateway.handleJoinConversation` ([realtime.module.ts](file:///d:/real-estate%20poject/apps/api/src/modules/realtime/realtime.module.ts)).
  - Enforced `ListingStatus.PUBLISHED` on listings and projects in `submitEnquiry` plus `@Throttle` protection in [crm.module.ts](file:///d:/real-estate%20poject/apps/api/src/modules/crm/crm.module.ts).

### 7. Professionals & Property Management
- **Status:** `PARTIALLY VERIFIED` (Cross-org lease IDOR test `VERIFIED`; full PM workflow against live DB `BLOCKED`)
- **Defects Identified:**
  1. **Cross-Org IDOR:** `createRentalAgreement`, `recordRentPayment`, `createMaintenanceRequest`, and `updateMaintenanceStatus` lacked ownership checks against `user.activeOrganisation.organisationId`.
  2. `recordRentPayment` recorded payment without updating the matching `DUE` `RentSchedule` row to `PAID`.
- **Fixes Applied:**
  - Added strict `organisationId` validation on all four PM endpoints and transactional `RentSchedule` `PAID` updates in [professionals.module.ts](file:///d:/real-estate%20poject/apps/api/src/modules/professionals/professionals.module.ts).

### 8. Subscriptions, Payments, Webhooks & Promotions
- **Status:** `PARTIALLY VERIFIED` (Webhook HMAC check, nested Razorpay payload parsing, idempotency, promotion quota enforcement, live `503` unconfigured checkout guard on zero-trial `PLAN_PM`, and live `401` invalid webhook signature guard `VERIFIED`; live gateway `api.razorpay.com` checkout `BLOCKED` by absent `rzp_test_*` keys in `.env`)
- **Defects Identified:**
  1. `promoteListing` did not verify listing ownership and never counted currently active promoted listings against `plan.featuredCredits`.
  2. `handlePaymentWebhook` only checked flat `{ orderId, paymentId }` and would not parse nested Razorpay (`payload.payment.entity`) or Cashfree (`data.order`) webhook structures.
  3. Zero-trial checkout guard / non-production `rzp_live_` block needed uniform coverage across orders and refunds.
- **Fixes Applied:**
  - Enforced listing ownership and active sponsored slot quota checks in `promoteListing`, and added nested Razorpay & Cashfree payload extraction in [commercial.module.ts](file:///d:/real-estate%20poject/apps/api/src/modules/commercial/commercial.module.ts).
  - Blocked `rzp_live_` outside `NODE_ENV=production` in `createRazorpayRefund` and `getIntegrationStatuses` in [integrations.module.ts](file:///d:/real-estate%20poject/apps/api/src/modules/integrations/integrations.module.ts).

### 9. Super Admin Operations, CMS & BullMQ Worker
- **Status:** `VERIFIED` (Live `@aod/worker` BullMQ startup against Redis `8.0.5`, live Mailpit SMTP delivery to `http://localhost:8025`, `SIMULATED_LOCAL` Admin Dev Communications Inbox UI at `:3002/security`, production `local_dev` block, and Vitest `4/4`)
- **Defects Identified:**
  1. `OperationsController.getBlog` and `getPublicHomepageData` did not filter `CmsPublishStatus.PUBLISHED` strictly, exposing draft articles/sections if queried directly.
  2. Missing `/admin/enquiries` oversight (with audit trail), `/analytics/platform`, `POST /reviews`, project/report moderation endpoints, and Dev Communications Inbox inspection.
- **Fixes Applied:**
  - Enforced `CmsPublishStatus.PUBLISHED` filtering and added `GET /admin/enquiries`, `PATCH /admin/moderation/projects/:id`, `PATCH /admin/reports/:id`, `GET /admin/communications` (audited), `GET /analytics/platform`, and `POST /reviews` in [operations.module.ts](file:///d:/real-estate%20poject/apps/api/src/modules/operations/operations.module.ts).
  - Updated [apps/worker/src/processors.ts](file:///d:/real-estate%20poject/apps/worker/src/processors.ts) to send SMTP email via `nodemailer` (Mailpit) and log `local_dev` SMS/WhatsApp strictly as `SIMULATED_LOCAL` when `NODE_ENV !== 'production'`.

### 10. Frontends (`apps/web`, `apps/business`, `apps/admin`), Calculators & UI E2E
- **Status:** `VERIFIED` (`next lint`, `tsc`, `next build`, Vitest `2/2`, live HTTP `200 OK` across all routes, Playwright `2/2` in `tests/e2e/marketplace.spec.ts`, and cross-portal Chromium verification across `:3000`, `:3001`, and `:3002` against live PostgreSQL + Redis + API)
- **Defects Identified:**
  1. Favourite toggle on Home, Search, and Property Detail did not invalidate `['my-favourites']` in React Query.
  2. `SearchPage` did not re-sync filter state when navbar links updated `useSearchParams()`, and zero search matches hid the `Map` view canvas instead of rendering the split map view.
  3. `PropertyDetailPage` report submission silently swallowed errors and did not sync contact inputs when silent session refresh completed.
  4. `PropertyCard` lacked an `onError` image fallback.
  5. `@source "../../../packages/ui/src"` missed `packages/ui/src`, omitting `@aod/ui` Tailwind classes (`bg-[#991B1B]`, etc.) so primary buttons rendered uncolored, and `<Link><Button>` created nested interactive DOM elements.
  6. `tests/e2e/marketplace.spec.ts` `getByText(/OpenStreetMap contributors/i)` hit a Playwright strict-mode collision when live Leaflet attribution + footer attribution both rendered.
- **Fixes Applied:**
  - Added `queryClient.invalidateQueries({ queryKey: ['my-favourites'] })`, `useSearchParams` sync, persistent split `InteractiveMapCanvas` when `searchViewMode === 'map'`, `InteractiveMapCanvas` (Leaflet + OpenStreetMap) & `MediaUploadDropzone` in `@aod/ui`, `user` contact field hydration, report feedback alerts, and graceful `PropertyCard` image fallback.
  - Fixed `@source "../../../../packages/ui/src";` in all three `globals.css` files and added Tailwind v4 `@theme` design tokens in [brand.css](file:///d:/real-estate%20poject/packages/design-system/src/brand.css) so `@aod/ui` button/badge utility classes generate across all apps.
  - Added WCAG AAA `Button` + `buttonVariants()` in [button.tsx](file:///d:/real-estate%20poject/packages/ui/src/atoms/button.tsx) and `SegmentedTabs` in [segmented-tabs.tsx](file:///d:/real-estate%20poject/packages/ui/src/atoms/segmented-tabs.tsx), eliminating `<Link><Button>` nesting across portals.
  - Updated [tests/e2e/marketplace.spec.ts](file:///d:/real-estate%20poject/tests/e2e/marketplace.spec.ts) to assert both Leaflet attribution (`.leaflet-control-attribution`) and the explicit `Map tiles: © OpenStreetMap contributors` span cleanly.
  - Added complete UI workflows across Auth (`verify-email`, `reset-password`, `forgot-password`), `dashboard` (2FA + email verification + uploads), `business` (`listings`, `crm`, `developer`, `property-management`, `billing` Razorpay Test Checkout), and `admin` (`moderation`, `billing`, `security` Dev Communications Inbox), plus [LOCAL_DEVELOPMENT_GUIDE.md](file:///d:/real-estate%20poject/docs/LOCAL_DEVELOPMENT_GUIDE.md) and PowerShell scripts in [scripts/](file:///d:/real-estate%20poject/scripts/dev-start.ps1).

### 11. Local Dev & External Integrations Readiness
- **Status:** Local adapters (`local` storage, free `smtp` Nodemailer/Mailpit, `osm` OpenStreetMap + Leaflet, `local_dev` simulated WhatsApp) and **MSG91 Mobile OTP pre-key guard (`SMS_PROVIDER=msg91` paused until `MSG91_AUTH_KEY` set)** + production safety blocks (`local_dev` disabled in `NODE_ENV=production`, `rzp_live_` blocked outside `production`, strict private storage token visibility) **verified live & via `17/17` API tests**; live Razorpay Test Mode `api.razorpay.com` checkout & live MSG91 SMS delivery **`BLOCKED` locally** (`RAZORPAY_KEY_SECRET` & `MSG91_AUTH_KEY` empty in `.env`)
- **Verified Behavior:**
  - `/api/v1/integrations/public-capabilities` and `IntegrationsService.getIntegrationStatuses()` reflect exact runtime state (`STORAGE_PROVIDER=local`, `EMAIL_PROVIDER=smtp` Nodemailer, `MAPS_PROVIDER=osm`, `SMS_PROVIDER=msg91` with `paused: true, configured: false` until `MSG91_AUTH_KEY` is supplied, `WHATSAPP_PROVIDER=local_dev`).
  - Live local storage test passed PNG upload (`PUT /storage/local/upload`), public serve (`GET /storage/public/...` `200`), private file isolation guard (`404` on `/storage/public/...`), and HMAC-signed private download (`GET /storage/private/download` `200`) under monorepo-root `./uploads`.
  - Live Nodemailer SMTP captured registration verification & **6-digit Email OTP** messages in Mailpit (`http://localhost:8025`), and Admin `/security` rendered `Nodemailer Local SMTP (Mailpit)` + `MSG91 (msg91.com)` cleanly (zero Twilio references).
  - Live Razorpay unconfigured checkout returned `503` (zero-trial `PLAN_PM`) and invalid webhook signature returned `401` without fabricating external payments.
- **Required Credentials for External / Razorpay Test Mode & MSG91 Activation:**
  - **Mobile OTP via MSG91 (`https://msg91.com`):** `SMS_PROVIDER=msg91`, `MSG91_AUTH_KEY` (already paired in local `.env` with `MSG91_WIDGET_ID` & `MSG91_WIDGET_TOKEN_AUTH`), plus optional `MSG91_TEMPLATE_ID` for direct SMS fallback.
  - **Razorpay Test Mode (Optional Local Billing Test):** `PAYMENT_PROVIDER=razorpay`, `RAZORPAY_KEY_ID=rzp_test_...`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
  - **Optional Production Cloud Services:** Cloudflare R2 (`R2_*`), Resend (`RESEND_API_KEY`), Meta WhatsApp (`WHATSAPP_*`), Mapbox/Google Maps, Google OAuth (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`).

### 12. Infrastructure, WSL2 Ubuntu, Docker Compose & Backups
- **Status:** **WSL2 `Ubuntu` local stack + PowerShell lifecycle scripts `VERIFIED` live (`9/9 [OK]`)**; multi-container Docker Compose runtime & `backup-postgres.sh` / `restore-postgres.sh` execution **`NOT VERIFIED` / `BLOCKED` locally** (`docker` CLI not installed on this Windows host)
- **Fixes Applied & Live Setup:**
  1. `Dockerfile.api` & `Dockerfile.worker` pin workspace `./node_modules/.bin/prisma` / local `./apps/api/node_modules/.bin/prisma` and initialize `/app/uploads/{public,private}`; `Dockerfile.next` sets `ENV HOSTNAME=0.0.0.0`, `docker-compose.yml` forwards `NEXT_PUBLIC_*` build args, `mailpit`, `./uploads:/app/uploads`, and localhost-bound infrastructure ports.
  2. `backup-postgres.sh` and `restore-postgres.sh` resolve `REPO_ROOT` dynamically.
  3. [scripts/dev-start.ps1](file:///d:/real-estate%20poject/scripts/dev-start.ps1), [scripts/dev-health.ps1](file:///d:/real-estate%20poject/scripts/dev-health.ps1), and [scripts/dev-stop.ps1](file:///d:/real-estate%20poject/scripts/dev-stop.ps1) automatically detect missing `docker`, start PostgreSQL `18.6` (`postgis` `3.6.2` + `pg_trgm`), `redis-server` `8.0.5`, and `mailpit` `v1.34.0` inside WSL2 `Ubuntu`, auto-copy `.env.example` only when `.env` is absent, run `build:packages`, `prisma:generate`, `prisma:deploy`, `prisma:seed`, and launch `pnpm run dev`.
- **Verification Still Required on Docker Host / VPS:** `docker compose up --build -d` container networking drill and `backup-postgres.sh` + `restore-postgres.sh` roundtrip on Linux/Docker.

---

## Automated Tests & Live Verification Executed
| Suite / Check | Command | Result | Scope / Conditions |
|---|---|---|---|
| Workspace Lint | `pnpm run lint` | Passed (0 errors, 0 warnings) | All 11 projects (`tsc` + `next lint`) |
| Workspace Typecheck | `pnpm run typecheck` | Passed (0 errors) | All 11 workspace packages & apps |
| Validation & Calculators | `pnpm --filter @aod/validation test` | Passed (4/4 Vitest) | Zod schemas & EMI/affordability/yield/buy-vs-rent math |
| Worker Processors | `pnpm --filter @aod/worker test` | Passed (4/4 Vitest) | Lifecycle sweep, Mailpit SMTP config, `SIMULATED_LOCAL`/`UNCONFIGURED`, & `NODE_ENV=production` `local_dev` block |
| Web Formatters | `pnpm --filter @aod/web test` | Passed (2/2 Vitest) | INR Crores/Lakhs & area formatters |
| API Security, Storage, Email OTP & MSG91 | `pnpm --filter @aod/api test` | Passed (17/17 Jest) | RBAC, cross-org IDORs, WS room auth, XSS URL, CAS unit lock, webhook HMAC, TOTP, root `.env` loader, local storage upload/download + private token isolation, Razorpay checkout/refund `rzp_live_` block, Nodemailer Email OTP + lockout, MSG91 pre-key gate & `verifyAccessToken`, real `AppModule` HTTP |
| App & Package Builds | `pnpm run build` | Passed | `packages/*`, `api`, `worker`, `web` (20 routes), `business` (10 routes), `admin` (11 routes) |
| Client Bundle Secret Audit | `.next/static` scan | Passed (0 credential secrets) | Zero credential values (`MSG91_WIDGET_ID`/`TOKEN_AUTH`/`MSG91_AUTH_KEY`/`aod_dev_*`) leaked; only UI label names (`MSG91_AUTH_KEY`, `RAZORPAY_KEY_SECRET`) |
| PowerShell Scripts & Live Health | `.\scripts\dev-start.ps1` + `.\scripts\dev-health.ps1` | Passed (`[OK]` x9) | `3000`, `3001`, `3002`, `4000/api/v1/health` (`postgresql: ok`, `redis: ok`), `4000/api/docs`, `8025`, `5432`, `6379`, `1025` |
| Live DB Migrations & Repeat Seed | `pnpm run prisma:generate && pnpm run prisma:deploy`, `pnpm run prisma:seed` x2 | Passed (`exit 0` x2) | 3 migrations + PostGIS `3.6.2` on PostgreSQL `18.6`; seed ran twice idempotently |
| Live OTP & MSG91 Gate E2E | `verify-otp-flows.mjs` | Passed | Live `/integrations/public-capabilities`, `503` pre-key MSG91 guard, live Nodemailer 6-digit Email OTP -> Mailpit -> `/dashboard`, paused MSG91 widget card (0 `msg91.com` requests), Admin `/security` (`Nodemailer` + `MSG91`, 0 Twilio) |
| Playwright E2E (Marketplace) | `pnpm run test:e2e` (`tests/e2e/marketplace.spec.ts`) | Passed (2/2, `31.7s`) | Live `next dev` `:3000` + `:4000` API: homepage, computed WCAG AAA button colors, calculators, `/search` PostGIS Map + Leaflet & OSM attribution, Email OTP & disabled MSG91 tabs, `/auth/*` |
| Cross-Portal Chromium Check | `verify-all-portals.mjs` | Passed | Live login + CTA button colors + zero page errors across `:3001` (`/`, `/listings`, `/crm`, `/billing`), `:3002` (`/`, `/security` simulated OTP view, `/moderation`), and `:3000` (`5 verified & active listings` -> `/properties/grade-a-office-floor-whitefield-itpl`) |
