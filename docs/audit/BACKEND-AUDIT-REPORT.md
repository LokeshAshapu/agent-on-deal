# AGENT ON DEAL — Comprehensive Read-Only Backend Audit Report

**Audit Date:** 2026-11-26  
**Target Workspace:** `d:\real-estate poject` (`@aod/api`, `@aod/worker`, `@aod/validation`, `@aod/types`, `@aod/api-client`, `@aod/config`, Prisma schema & migrations, Docker/Caddy/Redis infrastructure, and Business/Admin/Web portal integrations)  
**Audit Mode:** Strictly Read-Only Source, Configuration, Database Metadata & Contract Verification (no code edits, no restarts, no database mutations, no `.env` reads/edits)

---

## 1. Executive Summary & Risk Posture

The AGENT ON DEAL backend implements a modular NestJS 11 REST + Socket.IO monolith (`apps/api`, **14 feature modules**, **15 HTTP controllers**, **140 HTTP endpoints**, **1 WebSocket gateway**), backed by **99 Prisma models / 24 enums** on PostgreSQL 18.6 + PostGIS + `pg_trgm`, Redis 8.0.5, and a BullMQ worker process (`apps/worker`, **3 defined workers**). Core cryptographic primitives (`bcryptjs` cost 12, timing-safe HMAC checks for webhooks/local storage/TOTP, `idx_uniq_confirmed_unit_reservation` partial unique index, PostGIS triggers, and unconfigured-integration safety guards) are well-structured in several places.

However, this read-only audit uncovered **19 findings** (**3 Critical**, **9 High**, **6 Medium**, **1 Low**), including **3 critical multi-tenant / platform-takeover and confidential-document exposure flaws**, significant **input validation gaps** (`46` of `68` `@Body()` mutation endpoints lack Zod validation), **billing/quota integrity bugs**, an **active Admin UI-to-API enum crash**, **unconnected BullMQ job queues**, and **production Docker/Redis deployment blockers** that would prevent external integrations or break job durability under container deployment.

| Severity | Confirmed Defects | Potential Risks | Total Findings |
| :--- | :---: | :---: | :---: |
| **Critical** | 3 | 0 | **3** |
| **High** | 9 | 0 | **9** |
| **Medium** | 5 | 1 | **6** |
| **Low** | 1 | 0 | **1** |
| **Total** | **18** | **1** | **19** |

---

## 2. Prioritized Issue Register

| ID | Severity | Classification | Domain | Module / File | Title |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **AUD-001** | **Critical** | Confirmed Defect | RBAC & Tenant Isolation | `organisations.module.ts`, `auth.guards.ts`, `operations.module.ts`, `commercial.module.ts`, `integrations.module.ts` | Self-service org creation & unvalidated member permissions escalate any `BUYER` to `SUPER_ADMIN` / Moderation access |
| **AUD-002** | **Critical** | Confirmed Defect | Storage & IDOR | `properties.module.ts` | Cross-tenant private document download IDOR via unbound `objectKey` in `attachDocument` |
| **AUD-003** | **Critical** | Confirmed Defect | Secret Handling / Auth | `integrations.module.ts`, `auth.module.ts`, `operations.module.ts` | Password-reset tokens & live Email/SMS OTPs stored plaintext in `communication_events` and exposed without prod guard |
| **AUD-004** | **High** | Confirmed Defect | Cryptography / Config | `auth.module.ts`, `properties.module.ts`, `realtime.module.ts`, `integrations.module.ts` | Hardcoded fallback JWT, AES-256-GCM, and storage signing secrets with no production startup guard |
| **AUD-005** | **High** | Confirmed Defect | Payments & Idempotency | `commercial.module.ts`, `integrations.module.ts` | Webhook ignores event/payment status (activates on failures) & non-atomic `verify`/`webhook` race grants duplicate subscriptions |
| **AUD-006** | **High** | Confirmed Defect | Validation & Mass Assignment | 11 controllers across `apps/api`, `admin/billing/page.tsx` | `46/68` `@Body()` routes skip `ZodValidationPipe` + `0` `ParseUUIDPipe` checks; causes mass assignment & Admin UI `500` crash |
| **AUD-007** | **High** | Confirmed Defect | Business Logic / Billing | `properties.module.ts`, `commercial.module.ts` | Listing quota bypassed via draft submission/renewal; coupons unconsumed; free/trial credits omitted; unsafe ad campaigns & refunds |
| **AUD-008** | **High** | Confirmed Defect | Projects & Rate Limiting | `projects.module.ts` | Unpublished (`DRAFT`/`SUBMITTED`/`REJECTED`) projects readable publicly by slug; unthrottled anonymous unit reservation DoS |
| **AUD-009** | **High** | Confirmed Defect | Authorization / PII / IDOR | `crm.module.ts`, `operations.module.ts`, `professionals.module.ts` | Missing `CRM_ASSIGN_LEAD` guard, arbitrary org/listing verification case spam, PM `propertyId` hijack, and agent PII exposure |
| **AUD-010** | **High** | Confirmed Defect | Infra & Resilience | `docker-compose.prod.yml`, `redis.conf`, `operations.module.ts`, `Dockerfile.api`, `Dockerfile.worker` | Prod `internal_net` blocks all external APIs; Redis `allkeys-lru` evicts BullMQ/OTP keys; `/health` always returns HTTP `200` |
| **AUD-011** | **High** | Confirmed Defect | Auth / Sessions / Portals | `auth.module.ts`, `users.module.ts`, `operations.module.ts`, `admin-shell.tsx`, `business-shell.tsx` | `totpSecretEncrypted` leaked in JSON; missing `/auth/google/callback`; 2FA locks out Admin/Business logins; OTP & refresh race/state bugs |
| **AUD-012** | **High** | Confirmed Defect | Queues, Workers & HTTP Timeouts | `apps/worker/src/*`, `integrations.module.ts`, `apps/api/package.json` | `@aod/api` never enqueues BullMQ jobs; worker swallows failures (no retries/DLQ); non-CAS expiry; missing `fetch()` timeouts |
| **AUD-013** | **Medium** | Confirmed Defect | Observability & Gateway | `envelope.ts`, `audit.module.ts`, `main.ts`, `app.module.ts` | `ApiExceptionFilter` never logs 500s; `AuditService` swallows failures; missing `trust proxy`, shutdown hooks, Sentry, and Swagger prod gate |
| **AUD-014** | **Medium** | Confirmed Defect | Session / Token Freshness | `auth.module.ts`, `realtime.module.ts` | Stale roles/permissions & `orgIds` remain valid in JWT/WebSocket rooms up to 15m after revocation |
| **AUD-015** | **Medium** | Confirmed Defect | Database & Spatial Perf | `search.module.ts`, `schema.prisma`, `locations.module.ts`, `20261125000001` | `ST_DWithin("geoPoint"::geography)` forces `Seq Scan`; missing FK & `Payment.providerOrderId` indexes; uncached locations hierarchy |
| **AUD-016** | **Medium** | Confirmed Defect | Workflows & Completeness | `integrations.module.ts`, `properties.module.ts`, `projects.module.ts`, `professionals.module.ts`, `discovery.module.ts`, `operations.module.ts` | `SEARCH_ENGINE=meilisearch` stub mismatch; un-recomputed `canonicalHash`; missing owner `GET /properties/:id` & user support ticket reads; PM workflow gaps |
| **AUD-017** | **Medium** | Confirmed Defect | Hardening & Constraints | `schema.prisma`, `integrations.module.ts`, `packages/validation/src/auth.ts`, `restore-postgres.sh` | Missing FKs on audit/invoice/history scalar UUIDs; `registerSchema.initialRoles` unbounded; inline private PDF serving; restore script index gap |
| **AUD-018** | **Medium** | Potential Risk | Auth Policy | `auth.module.ts` | Immediate session issuance without email verification gate; no per-account brute-force lockout; non-atomic sliding-TTL OTP counters |
| **AUD-019** | **Low** | Confirmed Defect | API Client & Test Hygiene | `packages/api-client`, `envelope.ts`, `auth.module.ts`, `apps/api/test/*` | `AodApiClient` rejects `204`/non-JSON; `+91` hardcoded phone heuristic; `ResponseEnvelopeInterceptor` `StreamableFile` hazard; test timeout & module coverage gaps |

---

## 3. Architecture & Complete API Surface Coverage

### 3.1 NestJS Module & Worker Topology

- **HTTP Bootstrap (`apps/api/src/main.ts`):** Express adapter with `{ rawBody: true }`, `helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } })`, `cookieParser()`, `enableCors` (`credentials: true`), global prefix `/api/v1`, Swagger UI at `/api/docs` (`components.schemas: 0`), listening on `0.0.0.0:${API_PORT || 4000}`.
- **Global Pipeline (`apps/api/src/app.module.ts`):**
  - Guards (`APP_GUARD`, in order): `ThrottlerGuard` (in-memory `limit: 180, ttl: 60000`) -> `JwtAuthGuard` -> `RbacAndOrgGuard`.
  - Interceptor (`APP_INTERCEPTOR`): `ResponseEnvelopeInterceptor` (wraps payloads into `{ success: true, data, meta?, timestamp }`).
  - Filter (`APP_FILTER`): `ApiExceptionFilter` (normalizes `HttpException` and non-HTTP `Error`s into `{ success: false, error: { code, message, details? }, timestamp }`).
  - Validation: Opt-in per-route `ZodValidationPipe` (`apps/api/src/common/pipes/zod-validation.pipe.ts`) rather than global pipe/DTO classes.
- **Global Core Modules:** `ConfigModule`, `PrismaModule`, `RedisModule`, `AuditModule`, `IntegrationsModule`, `RealtimeModule` (`/realtime` Socket.IO namespace).
- **Domain Feature Modules (8):** `AuthModule`, `UsersModule`, `OrganisationsModule`, `LocationsModule`, `PropertiesModule`, `SearchModule`, `DiscoveryModule`, `ProjectsModule`, `CrmModule`, `ProfessionalsModule`, `CommercialModule`, `OperationsModule`. *(14 feature/infra modules under `src/modules/`, `15` HTTP controllers, `140` HTTP endpoints verified across `132` Swagger paths).*
- **Worker Process (`apps/worker/src/main.ts`, `processors.ts`):** Standalone Node process running BullMQ `Worker`s for `'listing-lifecycle'` (hourly repeatable sweep), `'notifications-dispatch'` (concurrency 5), and `'media-processing'`.

### 3.2 Complete Route Inventory & Validation Matrix (`140` Routes)

| Module / Controller | Routes | `@Public()` | Auth + Role/Perm Guarded | `@RequireOrgContext()` | Zod Body Validation (`@Body()`) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `auth` (`AuthController`, `/auth`) | 18 | 13 | 0 role/perm (5 `@ApiBearerAuth` self-service) | 0 | 10 / 12 `@Body()` routes (**2 missing**: `verify-email`, `2fa/enable`) |
| `commercial` (`CommercialController`, `/`) | 12 | 2 | 3 (`ADMIN_AUDIT_VIEW`, `ADMIN_REFUND_PROCESS`, `ADMIN_SETTINGS_MANAGE`) | **0** | **0 / 8** `@Body()` routes validated |
| `crm` (`CrmController`, `/`) | 16 | 1 | 0 role/perm (relies on service checks) | **0** | 7 / 9 `@Body()` routes (**2 missing**: `POST /site-visits`, `POST /messages/conversations/:id`) |
| `discovery` (`DiscoveryController`, `/favourites`) | 8 | 0 | 0 role/perm (`userId` ownership) | 0 | **0 / 2** `@Body()` routes (`saved-searches`, `comparisons`) |
| `integrations` (`IntegrationsController`, `/integrations`) | 3 | 1 | 2 (`ADMIN_SETTINGS_MANAGE`) | 0 | **0 / 1** `@Body()` route (`PATCH /integrations/settings/:key`) |
| `integrations` (`StorageController`, `/storage`) | 3 | 3 (HMAC/public key) | 0 | 0 | N/A (binary stream / query token) |
| `locations` (`LocationsController`, `/locations`) | 4 | 4 | 0 | 0 | N/A (`GET` only; unvalidated `q`) |
| `operations` (`OperationsController`, `/`) | 25 | 5 | 18 (`ADMIN_*`, `VERIFICATION_REVIEW`, `LISTING_MODERATE_PLATFORM`) | 0 | 1 / 12 `@Body()` routes (**11 missing** — only `POST /reports` uses Zod) |
| `organisations` (`OrganisationsController`, `/organisations`) | 7 | 0 | 4 (`ORG_MANAGE_BRANCHES`, `ORG_MANAGE_MEMBERS`) | 5 | **0 / 5** `@Body()` routes validated |
| `professionals` (`ProfessionalsController`, `/`) | 15 | 8 | 7 (`ORG_VIEW_ANALYTICS`, `PM_*`) | 7 | **0 / 6** `@Body()` routes validated |
| `projects` (`ProjectsController`, `/`) | 12 | 3 | 8 (`PROJECT_MANAGE`, `UNIT_RESERVE_UPDATE`, `CHANNEL_PARTNER_MANAGE`) | 9 | 2 / 7 `@Body()` routes (**5 missing**: project/phase/building/units/partner) |
| `properties` (`PropertiesController`, `/properties`) | 13 | 2 | 0 guard decorators (`assertCanMutateListing` inside service) | 0 | 2 / 5 `@Body()` routes (**3 missing**: `media/presign`, `media`, `documents`) |
| `search` (`SearchController`, `/search`) | 1 | 1 | 0 | 0 | Query validated (`propertySearchQuerySchema`) |
| `users` (`UsersController`, `/users`) | 3 | 0 | 0 (self `userId`) | 0 | 1 / 2 `@Body()` routes (**1 missing**: `PATCH /users/me/preferences`) |
| **Total** | **140** | **43** | **42** | **21** | **22 / 68 `@Body()` routes (`46` unvalidated)** |

---

## 4. Detailed Findings (Root Cause, Evidence & Remediation)

### Critical Findings

#### AUD-001: Cross-Tenant Privilege Escalation from Any `BUYER` to `SUPER_ADMIN` / Platform Moderator
- **Severity:** Critical (**Confirmed Defect**)
- **Location:**
  - `apps/api/src/modules/organisations/organisations.module.ts`: `OrganisationsService.createOrganisation` (L90), `inviteMember` (L144-187), `updateMemberPermissions` (L189-213), `OrganisationsController` (L227-296)
  - `apps/api/src/common/guards/auth.guards.ts`: `RbacAndOrgGuard.canActivate` (L108-145)
  - `packages/types/src/enums.ts`: `PERMISSIONS` (L185-213)
  - `apps/api/src/modules/operations/operations.module.ts` (L624-840), `apps/api/src/modules/commercial/commercial.module.ts` (L604, L655, L666), `apps/api/src/modules/integrations/integrations.module.ts` (L1305, L1315)
- **What is implemented:**
  - Any authenticated user can call `POST /api/v1/organisations` (`L227`) to create an organisation and become an active member with `permissions: Object.values(PERMISSIONS).filter((p) => !p.startsWith('admin:') && !p.startsWith('verification:'))` (`L90`).
  - Any user holding `org:manage_members` can call `POST /api/v1/organisations/current/members` or `PATCH /api/v1/organisations/current/members/:memberId` passing raw unvalidated `memberRole` and `permissions` arrays.
  - `RbacAndOrgGuard` (`auth.guards.ts:115, 132-136`) populates `user.activeOrganisation` when `x-organisation-id` matches an active membership, then checks `requiredRoles.some((r) => user.roles.includes(r) || user.activeOrganisation?.memberRole === r)` and merges `user.activeOrganisation.permissions` directly into `effectivePerms`.
- **What is missing or incorrect:**
  1. `PERMISSIONS.LISTING_MODERATE_PLATFORM` is `'listing:moderate_platform'`, which does **not** start with `'admin:'` or `'verification:'`, so `L90` automatically grants platform moderation authority to every org creator.
  2. `inviteMember` and `updateMemberPermissions` do **not** validate `memberRole` or `permissions` against an org-safe allowlist (so an org owner can inject `memberRole: 'SUPER_ADMIN'` and all `admin:*` / `verification:review` strings into their own `OrganisationMember` row).
  3. `RbacAndOrgGuard` trusts org-scoped `memberRole` and `permissions` even for platform-global `@RequireRoles` and platform-admin `@RequirePermissions` routes, none of which restrict to system-level staff roles.
- **Why it matters:** Complete bypass of multi-tenant and platform RBAC isolation. Any unprivileged marketplace account (`BUYER`) can moderate/publish listings & projects, approve verifications, read all platform enquiries/audit logs/plaintext emails & OTPs, refund payments, suspend users, and modify CMS/integrations.
- **Verification evidence:** Direct trace of `organisations.module.ts:90` against `enums.ts:191`, `organisations.module.ts:159-160, 202` against `auth.guards.ts:94-143`, and all 20 admin/moderation/verification/settings decorators in `operations.module.ts`, `commercial.module.ts`, and `integrations.module.ts`. Existing test `security.int-spec.ts` #1 tests a `BUYER` without an organisation context rather than a user supplying a self-owned `x-organisation-id`.
- **Recommended remediation:**
  1. Define an explicit `ORG_SCOPED_PERMISSIONS` allowlist and `ORG_MEMBER_ROLES` enum in `@aod/types` / `@aod/validation`, strictly excluding all `admin:*`, `verification:*`, and `listing:moderate_platform` permissions and platform system roles (`SUPER_ADMIN`, `SUPPORT_ADMIN`, `MODERATION_STAFF`). Enforce with Zod on `POST /organisations`, `POST /organisations/current/members`, and `PATCH /organisations/current/members/:memberId`.
  2. Prevent self-escalation / modifying owners arbitrarily (`updateMemberPermissions`).
  3. Separate platform-level permission evaluation from org-scoped permissions in `RbacAndOrgGuard` (never merge `activeOrganisation.permissions` or `activeOrganisation.memberRole` for non-org routes or platform-admin permissions/roles), and add explicit `@RequireRoles(SystemRole.SUPER_ADMIN, ...)` where platform staff roles are required.
- **Dependencies & regression risks:** Ensure seeded organisation accounts (`seed.ts`) and existing `AGENCY_OWNER` / `DEVELOPER` / `PROPERTY_MANAGER_ORG` workflows retain all valid org permissions (`org:*`, `listing:*` except `listing:moderate_platform`, `crm:*`, `project:*`, `unit:*`, `channel_partner:*`, `pm:*`, `billing:manage`). Clean up any elevated permissions previously seeded/created on `organisation_members` rows.

---

#### AUD-002: Cross-Tenant Private Document Download IDOR via Unbound `objectKey`
- **Severity:** Critical (**Confirmed Defect**)
- **Location:** `apps/api/src/modules/properties/properties.module.ts`: `PropertiesService.attachDocument` (L629-649), `attachMedia` (L651-677), `getSignedPrivateDocumentUrl` (L613-627), `PropertiesController` (L716-790)
- **What is implemented:** `PropertiesService.requestMediaUploadUrl` generates keys matching `listings/${listingId}/${Date.now()}-${cleanName}`. However, `POST /api/v1/properties/:id/documents` (`attachDocument`) only validates listing ownership (`assertCanMutateListing`) and checks `!body.objectKey.includes('..')` (L635). `GET /api/v1/properties/:id/documents/:docId/download` (`getSignedPrivateDocumentUrl`) only calls `assertCanMutateListing(user, listingId)` and then calls `integrations.createPresignedDownload({ objectKey: doc.objectKey, visibility: doc.isPrivate ? 'private' : 'public' })`.
- **What is missing or incorrect:** Neither `attachDocument` nor `attachMedia` verifies that `body.objectKey` starts with `listings/${listingId}/` (nor verifies the uploaded object exists / matches a server-issued upload token). `getSignedPrivateDocumentUrl` also omits prefix verification before signing.
- **Why it matters:** An attacker can create their own free `DRAFT` listing `L_attacker`, bind a victim's private document key (e.g. `listings/<L_victim>/...` or `verification/...`) via `POST /properties/:id/documents`, and call `/download` to mint a valid R2 presigned URL or HMAC local private-download token to exfiltrate confidential title deeds, RERA documents, or KYC records across tenants.
- **Verification evidence:** Code inspection of `properties.module.ts:613-649` and `integrations.module.ts:436-468, 507-522`. `security.int-spec.ts` #2 only tests direct `/documents/:docId/download` against the victim's listing ID, not cross-listing `objectKey` binding on an attacker-owned draft listing.
- **Recommended remediation:** Enforce strict prefix check `objectKey.startsWith(\`listings/\${listingId}/\`)` (with Zod regex validation `^listings\/[0-9a-f-]{36}\/[a-zA-Z0-9._-]+$`) in both `attachDocument`/`attachMedia` AND defensively in `getSignedPrivateDocumentUrl`, or record pending upload object keys in DB on `presign` and bind by upload record ID.
- **Dependencies & regression risks:** `packages/ui/src/molecules/media-uploader.tsx` passes `presign.objectKey` (`listings/${listingId}/...`), so enforcing this prefix preserves existing UI uploads completely; seeded sample documents in `seed.ts` should be checked to confirm their `objectKey` format before adding DB migration constraints.

---

#### AUD-003: Plaintext Password Reset Tokens & Live OTPs Stored in `communication_events` and Exposed via `/admin/communications`
- **Severity:** Critical (**Confirmed Defect**)
- **Location:**
  - `apps/api/src/modules/integrations/integrations.module.ts`: `IntegrationsService.sendEmail` (L914-924, L974-985), `sendSmsOtp` (L1034-1047), `logCommunicationEvent` (L170-205)
  - `apps/api/src/modules/auth/auth.module.ts`: `register` (L407-416), `forgotPassword` (L559-568), `requestEmailOtp` (L724-730)
  - `apps/api/src/modules/operations/operations.module.ts`: `listDevCommunications` (L553-567, L817-821)
- **What is implemented:** Every outbound email sent through `IntegrationsService.sendEmail` logs `body: input.html` (truncated at 4000 chars) into `communication_events`. Both `buildPasswordResetEmail` (reset token) and `buildEmailOtpEmail` (6-digit OTP) include live secret tokens inside HTML. `GET /api/v1/admin/communications` (`listDevCommunications`) queries `communicationEvent.findMany` and returns full rows to callers with `ADMIN_SETTINGS_MANAGE`.
- **What is missing or incorrect:** No `NODE_ENV !== 'production'` guard on `GET /admin/communications`, and no redaction/masking of OTPs, reset tokens, verification tokens, or sensitive HTML bodies before writing `communication_events`.
- **Why it matters:** Any caller able to read `GET /admin/communications` (any `SUPER_ADMIN`, DB reader, or attacker abusing `AUD-001`) can trigger `POST /auth/forgot-password` or `POST /auth/email-otp/request` for any victim account (including higher-privileged admins) and steal live tokens/OTPs for immediate account takeover.
- **Verification evidence:** Verified directly in `auth.module.ts:559-568, 724-730`, `integrations.module.ts:974-985`, and `operations.module.ts:553-567`. Notice `email-templates.ts:52, 73, 178` renders raw `input.token` and `input.code` in `body` HTML.
- **Recommended remediation:** Never persist credential/OTP/reset-token HTML/bodies into `communication_events` (store redacted placeholder metadata only, e.g. `template: 'password_reset'`, `body: '[REDACTED]'`), except optionally for explicitly `isSimulated: true` non-production `local_dev` events when `NODE_ENV === 'development' || 'test'`. Gate `GET /admin/communications` (or at least non-redacted bodies) behind `NODE_ENV !== 'production'`.
- **Dependencies & regression risks:** `AdminSecurityPage` (`apps/admin/src/app/security/page.tsx`) displays `ev.body` in the Local Dev Communications Inbox; ensure dev tests check Mailpit directly (`integration.int-spec.ts:190` uses Mailpit HTTP API, while simulated SMS/WhatsApp tests in `api.spec.ts` check `communicationEvent`).

---

### High Findings

#### AUD-004: Hardcoded Fallback Secrets for JWT Signing, 2FA Encryption, and Storage Tokens
- **Severity:** High (**Confirmed Defect**)
- **Location:**
  - `apps/api/src/modules/auth/auth.module.ts` (L136, L182, L313, L620)
  - `apps/api/src/modules/properties/properties.module.ts` (L605)
  - `apps/api/src/modules/realtime/realtime.module.ts` (L43)
  - `apps/api/src/modules/integrations/integrations.module.ts` (L108)
- **What is implemented:** Every JWT verifier/signer, `AuthService.getEncryptionKey()`, and `IntegrationsService.getSigningSecret()` falls back via `||` to literal strings (`'dev-only-access-secret-change-me'`, `'dev-encryption-key-32bytes-default'`, `'local-dev-storage-signing-secret'`).
- **What is missing or incorrect:** No fail-fast boot validation requiring strong runtime secrets in `NODE_ENV === 'production'` (or non-test envs). Also `.env.example` defines `JWT_REFRESH_SECRET` (L34), which is completely unused by `AuthService`.
- **Why it matters:** If `JWT_ACCESS_SECRET` or `ENCRYPTION_KEY` is missing or empty in a staging/production container, any attacker can forge arbitrary `SUPER_ADMIN` JWTs, mint private storage upload/download tokens, and decrypt leaked `totpSecretEncrypted` values (`AUD-011`).
- **Verification evidence:** Observed hardcoded strings at all 7 line references listed above; no env-schema validation in `app.module.ts` or `main.ts`.
- **Recommended remediation:** Centralize config validation at `AppModule` / `bootstrap()` (`zod` env validation schema) failing startup when `NODE_ENV === 'production'` if `JWT_ACCESS_SECRET`, `ENCRYPTION_KEY`, `DATABASE_URL`, or `REDIS_URL` are missing/weak (<32 chars), and remove hardcoded fallback literals outside explicit test flags (`JEST_WORKER_ID` / `NODE_ENV === 'test'`). Remove or document unused `JWT_REFRESH_SECRET`.
- **Dependencies & regression risks:** Ensure test suites (`api.spec.ts` HTTP boot test) provide safe test env values before running without `NODE_ENV=test` fallbacks.

---

#### AUD-005: Payment Webhook Ignores Payment Status & Non-Atomic Activation Allows Duplicate Subscription Grants
- **Severity:** High (**Confirmed Defect**)
- **Location:**
  - `apps/api/src/modules/commercial/commercial.module.ts`: `handlePaymentWebhook` (L349-395), `activatePaidSubscriptionTx` (L173-253), `verifyRazorpayCheckout` (L255-298), `CommercialController.webhook` (L617-632)
  - `apps/api/src/modules/integrations/integrations.module.ts`: `createPaymentOrder` Cashfree branch (L802-820)
- **What is implemented:** `CommercialController.webhook` verifies the HMAC signature (`verifyPaymentWebhookSignature`), extracts `orderId`, checks `if (payment.status === PaymentStatus.CAPTURED)`, and calls `activatePaidSubscriptionTx()`. `verifyRazorpayCheckout()` follows the same check-then-activate pattern.
- **What is missing or incorrect:**
  1. `handlePaymentWebhook()` **never inspects webhook `event` or `payload.status`** (`payment.captured`, `payment.failed`, `refund.processed`, `order.paid`). A signed `payment.failed` or `refund.processed` webhook still matches `orderId` and marks `payment.status = CAPTURED` + activates a paid subscription!
  2. `activatePaidSubscriptionTx()` reads `payment.status` before starting `$transaction`, then executes `tx.payment.update({ where: { id: payment.id } })` without an atomic CAS predicate (`status: { not: 'CAPTURED' }`) or serializable lock. Concurrent arrival of `POST /subscriptions/verify-payment` and `POST /payments/webhooks/razorpay` creates **two** `ACTIVE` subscriptions and **double** `ListingCredit` / `PromotionCredit` / `Entitlement` allocations.
  3. Cashfree branch (`L813-820`) returns a synthetic `cf_${invoiceNumber}` without invoking Cashfree Orders REST API, despite claiming `configured: true`.
- **Why it matters:** Direct revenue loss (failed payments granting paid plans; double credit allocation on normal Razorpay checkout-plus-webhook timing) and broken Cashfree checkout flow if `PAYMENT_PROVIDER=cashfree` is enabled.
- **Verification evidence:** Line-by-line inspection of `commercial.module.ts:173-253, 284-288, 349-395` and `integrations.module.ts:802-820`.
- **Recommended remediation:**
  1. Require Razorpay `event === 'payment.captured'` / `event === 'order.paid'` (or Cashfree `PAYMENT_SUCCESS_WEBHOOK` / `PAID`) before calling `activatePaidSubscriptionTx`; handle `payment.failed` explicitly.
  2. Perform atomic CAS inside `$transaction`: `const claimed = await tx.payment.updateMany({ where: { id: payment.id, status: { in: [PaymentStatus.PENDING, PaymentStatus.AUTHORIZED] } }, data: { status: PaymentStatus.CAPTURED, providerPaymentId } }); if (claimed.count !== 1) return;` (returning `{ idempotent: true }`). Also fail `rawBody` verification cleanly if `req.rawBody` is absent instead of falling back to `JSON.stringify(body)`.
  3. Mark Cashfree `UNCONFIGURED` / unimplemented until real HTTP order API integration is added, or implement Cashfree PG `/orders` + HMAC verification completely.
- **Dependencies & regression risks:** Re-verify `security.int-spec.ts` test #9 & `api.spec.ts:253` (synthetic Razorpay webhook payloads must include `event: 'payment.captured'` or match the updated webhook event contract).

---

#### AUD-006: `46/68` `@Body()` Mutation Endpoints Missing Zod Validation & `0` UUID Param Pipes (Includes Confirmed Admin Billing `500` Bug)
- **Severity:** High (**Confirmed Defect**)
- **Location:**
  - Unvalidated body handlers across 11 controllers (`commercial` 8/8, `organisations` 5/5, `professionals` 6/6, `operations` 11/12, `projects` 5/7, `properties` 3/5, `crm` 2/9, `discovery` 2/2, `auth` 2/12, `integrations` 1/1, `users` 1/2 — full list in Section 3.2 & route inventory)
  - Missing `ParseUUIDPipe` on all route `:id` / `:projectId` / `:unitId` / `:listingId` parameters
  - Frontend-backend contract bug: `apps/admin/src/app/billing/page.tsx` (L54, L118-123) vs `apps/api/prisma/schema.prisma` (L169-178) & `commercial.module.ts` (L544-556, L667-683)
- **What is implemented:** Only 22 `@Body()` routes use `ZodValidationPipe`. The other 46 bind raw TypeScript annotations (`@Body() body: { ... }`), which erase at runtime, and pass `body` or spread `{ ...body }` directly into Prisma `create`/`update` or helper methods.
- **What is missing or incorrect:**
  1. **Prisma Mass Assignment:** `OrganisationsService.updateMemberPermissions`, `createBranch`, `createTeam`, `OperationsService.createSupportTicket`, `updateSupportTicket`, `upsertBlogPost`, `ProjectsService.createPhase`, `createBuilding`, `createFloorAndUnits`, `ProfessionalsService.recordRentPayment`, `createMaintenanceRequest`, `submitServiceEnquiry`, and `CommercialService.createPlan` pass raw `body` objects straight to Prisma.
  2. **Runtime `500` Crashes:** Missing body fields trigger unhandled errors (`POST /auth/verify-email` `{}` throws `crypto.createHash('sha256').update(undefined)` `TypeError`; `POST /reviews` `Math.round(undefined)` sends `NaN`; `POST /properties/:id/media` calls `undefined.trim()`; invalid date strings trigger `Invalid Date`). Malformed `:id` params trigger Postgres `P2023` UUID parse exceptions -> HTTP `500`.
  3. **Confirmed Admin Portal Crash (`apps/admin/src/app/billing/page.tsx:54, 118-123`):** Admin UI initializes `tier: 'PRO_AGENCY'` and lists `'GROWTH_AGENT'`, `'PRO_AGENCY'`, `'ENTERPRISE_DEVELOPER'`, none of which exist in Prisma's `SubscriptionPlanTier` enum (`FREE, STARTER, PROFESSIONAL, AGENCY, ENTERPRISE, DEVELOPER, DEVELOPER_ENTERPRISE, PROPERTY_MANAGER`). Submitting the Admin Create Plan form fails with HTTP `500`.
- **Why it matters:** Exposes database fields to unauthorized mass-assignment overwrites, turns ordinary client validation errors into `500 INTERNAL_ERROR` responses, and breaks Super Admin plan creation out-of-the-box.
- **Verification evidence:** AST/regex scan across all 14 modules (`TOTAL_ROUTES=140`, `BODY_MUTATIONS=68`, `WITH_ZOD=22`, `WITHOUT_ZOD=46`), `ParseUUIDPipe` grep (`0` matches), and comparison of `admin/billing/page.tsx:118-123` against `schema.prisma:169-178`.
- **Recommended remediation:** Enable explicit Zod schemas via `ZodValidationPipe` for every remaining `@Body()` and `@Query()` endpoint, add `ParseUUIDPipe` on all UUID route parameters, map Prisma `P2002`/`P2003`/`P2023`/`P2025` cleanly in `ApiExceptionFilter`, and align `apps/admin/src/app/billing/page.tsx` dropdown options with `@aod/types` `SubscriptionPlanTier`.
- **Dependencies & regression risks:** Verify every Business, Admin, and Web frontend caller matches strict Zod schemas before enforcing (especially optional vs empty-string `''` fields like phone numbers or RERA IDs).

---

#### AUD-007: Listing Quota Bypass & Commercial Billing Logic Flaws (Coupons, Trials, Ads, Refunds, Cancellations)
- **Severity:** High (**Confirmed Defect**)
- **Location:**
  - `apps/api/src/modules/properties/properties.module.ts`: `enforceQuotaForUserOrOrg` (L149-172), `transitionStatus` (L390-443), `renewListing` (L445-463)
  - `apps/api/src/modules/commercial/commercial.module.ts`: `checkoutSubscription` (L69-123), `cancelSubscription` (L330-341), `createCampaign` (L451-473, L645), `processRefund` (L475-525)
- **What is implemented & what is broken:**
  1. **Listing Quota Bypass:** `enforceQuotaForUserOrOrg` (`properties.module.ts:159-165`) runs ONLY in `createListing()` when the new listing is still `DRAFT` (and counts `[SUBMITTED, UNDER_REVIEW, APPROVED, PUBLISHED]`). Calling `POST /properties/:id/submit` (`transitionStatus`) or `POST /properties/:id/renew` (`renewListing`) never checks `enforceQuotaForUserOrOrg`. A Free user (`maxActiveListings: 3`) can create 50 `DRAFT`s and submit all 50!
  2. **Infinite Coupon Reuse & Missing Expiry:** `checkoutSubscription` (`commercial.module.ts:78-84`) checks `coupon.isActive` and `usedCount >= maxUses`, **but ignores `coupon.expiresAt` and never increments `coupon.usedCount`** on checkout or activation!
  3. **Free/Trial Plans Missing Credits/Entitlements & Unlimited Trial Resets:** `checkoutSubscription` (`L92-123`) activates `totalAmount === 0 || plan.trialDays > 0` without creating `ListingCredit`, `PromotionCredit`, or `Entitlement` records (unlike `activatePaidSubscriptionTx` at `L216-228`), and allows re-checking out trial plans infinitely. Also multi-active subscriptions per org/user are unconstrained (`orderBy: { createdAt: 'desc' }`).
  4. **Missing `BILLING_MANAGE` Check & Unrestricted Campaigns:** `POST /subscriptions/checkout`, `verify-payment`, `payment-failed`, and `POST /subscriptions/:id/cancel` do NOT require `PERMISSIONS.BILLING_MANAGE` (any org member can purchase/cancel org plans!). `POST /advertising/campaigns` lacks org/permission checks and URL validation (`targetUrl` accepts `javascript:` XSS!).
  5. **Unbounded Refunds (`processRefund`):** Accepts `amount <= 0` or partial refunds summing above `payment.amount`, and never revokes/cancels the paid subscription upon full refund.
- **Why it matters:** Circumvents core SaaS monetization limits, breaks financial reconciliation, exposes billing actions to unprivileged org staff, and permits malicious `javascript:` URLs in advertisement slots.
- **Verification evidence:** Direct inspection of `properties.module.ts:149-172, 390-463` and `commercial.module.ts:69-123, 330-525`.
- **Recommended remediation:** Enforce `enforceQuotaForUserOrOrg` on `submit` & `renew` transitions (`EXPIRED`/`DRAFT` -> `SUBMITTED`/`PUBLISHED`); atomically increment `Coupon.usedCount` (`where: { id, isActive: true, usedCount: { lt: maxUses } }`) & enforce `expiresAt`; extract a shared `createSubscriptionAllocationsTx()` helper used by both free/trial and paid activation; require `BILLING_MANAGE` when acting under `activeOrganisation`; validate `targetUrl` `https?://` + admin approval for ad campaigns; cap cumulative refunds to `payment.amount`.
- **Dependencies & regression risks:** Existing E2E workflow (`tests/e2e/workflows.spec.ts`) tests Free plan checkout — ensure free plan `ListingCredit`/`Entitlement` creation works smoothly with existing tests.

---

#### AUD-008: Unpublished Developer Projects Exposed Publicly & Unthrottled Anonymous Unit Reservation DoS
- **Severity:** High (**Confirmed Defect**)
- **Location:** `apps/api/src/modules/projects/projects.module.ts`: `getPublicProjectBySlug` (L83-116), `reserveUnit` (L323-384), `ProjectsController` (L521-525, L616-622)
- **What is implemented & what is incorrect:**
  1. `GET /api/v1/projects/:slug` (`L114`) only checks `if (!project || project.deletedAt)` — **failing to check `project.status === ListingStatus.PUBLISHED`**. Any unauthenticated user can query `DRAFT`, `SUBMITTED`, or `REJECTED` projects by slug (exposing unpublished pricing, phases, RERA numbers, floor plans, and unit inventory).
  2. `@Public() POST /api/v1/units/reserve` (`L617-622`) has **no tighter `@Throttle` decorator** (inherits `180 req/min`), accepts `tokenAmount: 0` unauthenticated, and `ProjectsController.reserveUnit` omits extracting `requesterUserId` even when a Bearer token is supplied (`buyerUserId` is always stored as `null`).
- **Why it matters:** Leaks pre-launch confidential project data before moderation approval, and lets an unauthenticated actor lock every `AVAILABLE` unit across all developers' projects for 72 hours (`RESERVED`) in seconds.
- **Verification evidence:** `projects.module.ts:114` vs `properties.module.ts:508` (which properly checks `listingStatus === PUBLISHED`), and `projects.module.ts:617-622`.
- **Recommended remediation:** Enforce `project.status === ListingStatus.PUBLISHED` in `getPublicProjectBySlug`; add strict rate limiting (`@Throttle({ default: { limit: 5, ttl: 60000 } })`), optional authenticated `buyerUserId` extraction (or require signed-in verified user in production), and OTP/token-payment gating on public reservations.
- **Dependencies & regression risks:** Re-check `tests/e2e/workflows.spec.ts:105` (isolated reservation test) if authentication is required for `/units/reserve` (currently E2E signs in as buyer or reserves from project page).

---

#### AUD-009: Authorization & Tenant-Ownership Gaps Across CRM, Verification, PM & Directory Endpoints
- **Severity:** High (**Confirmed Defect**)
- **Location:**
  - `apps/api/src/modules/crm/crm.module.ts`: `assignLead` (L289-302, L571-578), `listSiteVisits` (L392-403), `createSiteVisit` (L405-447, L613-619)
  - `apps/api/src/modules/operations/operations.module.ts`: `submitVerificationCase` (L261-283, L708-722)
  - `apps/api/src/modules/professionals/professionals.module.ts`: `listAgents` (L47-48), `getAgentProfile` (L60-86), `getAgencyProfile` (L103-122), `createManagedProperty` (L224-234)
- **What is missing or incorrect:**
  1. **Unpermissioned Lead Reassignment (`crm.module.ts:289-302`):** `POST /leads/:id/assign` lacks `@RequirePermissions(PERMISSIONS.CRM_ASSIGN_LEAD)`. Any assignee can reassign their lead, and when `lead.organisationId === null`, `L295` skips target user validation, allowing assignment to any arbitrary user UUID.
  2. **Unchecked `SiteVisit` Target (`crm.module.ts:405-447`):** When `leadId` is omitted in `POST /site-visits`, any user can book a site visit against any `propertyListingId` or `projectId` (setting `hostUserId = user.userId` rather than the listing owner). Also `listSiteVisits` ignores `x-organisation-id` / `crm:read_org` manager oversight.
  3. **Arbitrary Verification Case Submission (`operations.module.ts:261-283`):** `POST /verification/cases` allows any authenticated user to pass **any** `organisationId` or `propertyListingId` without verifying they own or belong to it (allowing attackers to submit fraudulent verification docs under another agency/listing).
  4. **PM `propertyId` Hijack (`professionals.module.ts:224-234`):** `POST /property-management/portfolio` attaches any arbitrary `body.propertyId` without verifying the caller/org owns or listed that property.
  5. **Directory User Enumeration & PII Leakage (`professionals.module.ts:47-48, 60-86, 103-122`):** `GET /agents/:slug` queries *any* `User` by `slug` without filtering `userRoles` for agents or checking `status: 'ACTIVE'` / `deletedAt: null`, exposing `email`, `phone`, and org memberships of non-agent accounts (`BUYER` / `SUPER_ADMIN`!). `GET /agents` also exposes private `email` and `phone` publicly; `GET /agencies/:slug` omits `deletedAt: null` & `type: AGENCY`.
- **Why it matters:** Cross-tenant spam/tampering on verification compliance records and PM portfolios, unauthorized lead routing, and unauthenticated scraping of user `email`/`phone` PII.
- **Verification evidence:** Direct inspection of all cited methods and line ranges.
- **Recommended remediation:** Enforce `PERMISSIONS.CRM_ASSIGN_LEAD` on `assignLead`; verify target listing/project exists & `PUBLISHED` in `createSiteVisit` (assigning actual owner/agent as `hostUserId`); require ownership or active org membership in `submitVerificationCase` and `createManagedProperty`; filter `getAgentProfile` by `status: 'ACTIVE'`, `deletedAt: null`, and agent role, and omit `email`/`phone` unless explicitly consented public business contact fields.
- **Dependencies & regression risks:** Verify `apps/web/src/app/agents/*` and `apps/business/src/app/crm/page.tsx` expectations on public contact display before removing fields.

---

#### AUD-010: Production Docker Networking Block, Redis Eviction Policy & `/health` Always-200 Bug
- **Severity:** High (**Confirmed Defect**)
- **Location:**
  - `docker-compose.prod.yml` (L66-101, L162-164)
  - `infrastructure/redis/redis.conf` (L1-5)
  - `apps/api/src/modules/operations/operations.module.ts`: `getHealthStatus` (L481-507, L575-579)
  - `infrastructure/docker/Dockerfile.api` (L11, L22-34) & `infrastructure/docker/Dockerfile.worker` (L11, L19-27)
- **What is implemented & what is incorrect:**
  1. **`internal_net` Egress Blockage (`docker-compose.prod.yml:162-164`):** Both `api` and `worker` services are attached **only** to `internal_net` (`internal: true`), which disables external routing in Docker. Neither container can reach external APIs (`api.razorpay.com`, `api.resend.com`, `control.msg91.com`, `graph.facebook.com`, `accounts.google.com`, `*.r2.cloudflarestorage.com`, external SMTP)!
  2. **Redis Eviction Policy (`redis.conf:3`):** Configures `maxmemory-policy allkeys-lru` with `256mb` maxmemory. BullMQ strictly requires `noeviction` — LRU eviction corrupts queue locks, job schedulers (`hourly-lifecycle-sweep`), and deletes active Redis OTP hashes prematurely.
  3. **Healthcheck Always HTTP `200` (`operations.module.ts:481-507`):** `GET /api/v1/health` returns `{ status: 'degraded', dependencies: { postgresql: 'down' } }` with HTTP **`200 OK`**! Both Docker `HEALTHCHECK` (`wget -qO- ... || exit 1`) and `docker-compose.prod.yml` / Uptime Kuma treat a DB-down API container as healthy.
  4. **Container Build/Run Hygiene:** Both Dockerfiles build with `--no-frozen-lockfile` (ignoring exact lockfile checksums), run Node processes as `root` (`USER node` absent), `Dockerfile.api` runs `prisma migrate deploy` on every API replica boot (race on scale-out), and `Dockerfile.worker` does not copy `apps/api/node_modules` where `prisma generate` outputs generated artifacts unless hoisted into `/app/node_modules`. Also `docker-compose.prod.yml` provides no shared persistent volume if `STORAGE_PROVIDER=local` is accidentally used.
- **Why it matters:** Production rollout using `docker-compose.prod.yml` will fail all external gateway calls, fail health/failover detection, and risk silent BullMQ/OTP corruption under Redis memory pressure.
- **Verification evidence:** Direct inspection of `docker-compose.prod.yml`, `redis.conf`, `operations.module.ts:481-507`, `Dockerfile.api`, and `Dockerfile.worker`.
- **Recommended remediation:** Add an egress-capable bridge network for `api`/`worker` (or split Redis/Postgres onto `internal_net` and attach `api`/`worker` to both internal + egress networks); change `redis.conf` to `maxmemory-policy noeviction` (or separate cache vs queue/OTP Redis instances); throw `ServiceUnavailableException` (`503`) on `/health` when `postgresql === 'down'` (keeping `/health/live` vs `/health/ready`); switch Dockerfiles to `--frozen-lockfile`, non-root `USER node`, and a dedicated one-shot migration container/step.
- **Dependencies & regression risks:** Re-test `integration.int-spec.ts` / `dev-health.ps1` after changing `/health` HTTP status on degraded dependencies (note `SKIP_DB_CONNECT=true` test mode should remain `200` on a dedicated liveness route or when `postgresql === 'skipped'`).

---

#### AUD-011: TOTP Ciphertext Disclosure, Unimplemented `/auth/google/callback`, Portal 2FA Lockout & Auth State/Race Flaws
- **Severity:** High (**Confirmed Defect**)
- **Location:**
  - `apps/api/src/modules/users/users.module.ts`: `updateProfile` (L92)
  - `apps/api/src/modules/operations/operations.module.ts`: `listAdminUsers` (L353), `updateUserStatus` (L375)
  - `apps/api/src/modules/auth/auth.module.ts`: `refresh` (L501-520), `logout` (L522-533, L1006-1012), `requestOtp` (L628-654), `verifyOtp` (L656-680), `requestEmailOtp` (L700-744), `verifyEmailOtp` (L746-772), `setRefreshCookie` (L946-954), `googleAuthStatus` (L1116-1132)
  - `apps/admin/src/components/admin-shell.tsx` (L64-84) & `apps/business/src/components/business-shell.tsx` (L74-89)
- **What is incorrect or incomplete:**
  1. **`totpSecretEncrypted` Exposed in JSON:** `PATCH /users/me/profile`, `GET /admin/users`, and `PATCH /admin/users/:id/status` return full Prisma `User` objects including `totpSecretEncrypted`.
  2. **Broken Google OAuth Flow:** `GET /api/v1/auth/google` constructs `redirect_uri = .../api/v1/auth/google/callback`, **but no `callback` handler exists** in `AuthController`, resulting in `404` after Google consent.
  3. **Cross-Portal 2FA Lockout:** Web Dashboard (`apps/web/src/app/dashboard/page.tsx:818-832`) allows enabling 2FA (`POST /auth/2fa/enable`), after which `AuthService.login` requires `totpCode`. Neither `BusinessAuthGate` (`business-shell.tsx:79`) nor `AdminAuthGate` (`admin-shell.tsx:69`) has a `totpCode` UI input, locking 2FA-enabled admins/org owners out of ports `3001`/`3002`.
  4. **Refresh Token Race & Missing Reuse Detection / Cookie Domain:** `AuthService.refresh` (`L506-519`) lacks atomic single-use `updateMany({ where: { id, revokedAt: null } })` (`count === 1`), allowing concurrent refresh requests with the same cookie to mint multiple active sessions, and does not revoke all active sessions for `userId` when a previously revoked token is replayed. `setRefreshCookie` (`L946-954`) ignores `COOKIE_DOMAIN` from `.env.example` (needed for cross-subdomain cookies under `Caddyfile`).
  5. **Logout Audit Gap (`L1011`) & OTP Bugs (`L630-771`):** `AuthController.logout` calls `this.auth.logout(rawRefresh)` without `userId`, so `AUTH_LOGOUT` audit logging (`L529`) is dead code. `requestOtp` (`L630-646`) sends paid SMS *before* verifying Redis availability. OTP failed-attempt tracking (`L676, L767`) uses non-atomic `getJson` + `setJson(..., 300)`, allowing parallel brute-force guesses and extending the 300s TTL on failure. `requestEmailOtp` (`L714-736`) leaks user existence (`200` for nonexistent email vs `503` for valid email when SMTP fails).
- **Why it matters:** Leaks MFA secrets, breaks OAuth and 2FA admin sign-in, breaks multi-subdomain cookie auth in Caddy production (`admin.domain` / `business.domain` -> `api.domain`), and weakens OTP/refresh replay resilience.
- **Verification evidence:** Direct inspection of all listed lines (`auth.module.ts`, `users.module.ts`, `operations.module.ts`, `admin-shell.tsx`, `business-shell.tsx`, `Caddyfile`).
- **Recommended remediation:** Always use explicit Prisma `select` excluding `totpSecretEncrypted` across `UsersService` and `OperationsService`; implement `/auth/google/callback` (exchanging code & verifying ID token); add 2FA TOTP step in Business & Admin login shells; use atomic `updateMany` + token-family revocation on refresh reuse; pass `domain: process.env.COOKIE_DOMAIN || undefined` in `setRefreshCookie` (note: cross-origin fetch with separate subdomains like `admin.example.com` -> `api.example.com` also requires evaluating `SameSite=None; Secure` + domain scoping carefully in `Caddyfile`/HTTPS); check Redis before dispatching OTPs and use atomic Redis `INCR` counters without resetting TTL.
- **Dependencies & regression risks:** Re-verify `security.int-spec.ts` #4/#5 (`SameSite` cookie expectations on `localhost` dev HTTP vs HTTPS prod).

---

#### AUD-012: Disconnected BullMQ Queues, Silent Worker Failure Swallowing, Non-CAS Expiry & Missing External `fetch` Timeouts
- **Severity:** High (**Confirmed Defect**)
- **Location:**
  - `apps/api/package.json` (`L36`); `apps/api/src/modules/*` (`0` BullMQ producer usages)
  - `apps/worker/src/main.ts` (`L27-70`) & `apps/worker/src/processors.ts` (`L37-71, L73-189`)
  - `apps/api/src/modules/integrations/integrations.module.ts` (`L762, L843, L902, L1071, L1119, L1213`)
- **What is implemented & what is missing:**
  1. **API Never Enqueues Jobs:** Although `@aod/api` declares `"bullmq": "^5.41.5"`, no controller or service enqueues jobs to `'notifications-dispatch'` or `'media-processing'`. All notifications execute synchronously inside API HTTP requests, and `mediaWorker` never runs (and if triggered, blindly sets `processedStatus: 'READY'` without verifying object storage existence or generating thumbnails).
  2. **Silent Worker Failures = Zero Retries / Zero DLQ:** In `dispatchExternalNotification` (`processors.ts:82-188`), failed Resend/Meta HTTP calls or caught SMTP errors log `deliveryStatus = 'FAILED'` to PostgreSQL and **return normally instead of throwing**. BullMQ therefore marks failed notifications as completed and never retries them, and `apps/worker/src/main.ts` configures zero `defaultJobOptions` (`attempts`, `backoff`), zero `worker.on('failed')` logging, and no Dead-Letter Queue.
  3. **Non-CAS Unit Reservation Expiry (`processors.ts:37-71`):** Queries `expiredReservations` before `$transaction`, then unconditionally executes `tx.unit.update({ where: { id: res.unitId }, data: { status: 'AVAILABLE' } })` without checking `status: 'RESERVED'` CAS — risking reverting a `SOLD` / `AVAILABLE` unit under concurrent admin update or worker duplication.
  4. **Unbounded External `fetch()` Timeouts:** Zero external HTTP calls in `integrations.module.ts` (Razorpay orders/refunds, Resend, MSG91 OTP & widget verify, Meta WhatsApp) or `processors.ts` set `signal: AbortSignal.timeout(...)` or catch network `TypeError` rejects cleanly in all paths.
- **Why it matters:** Hanging third-party APIs can exhaust HTTP request sockets / worker concurrency slots; transient notification failures are silently lost without retries; concurrent reservation expiry can corrupt unit statuses.
- **Verification evidence:** Grep across `apps/api/src` for `Bull`/`Queue` (`0` producer matches) and line-by-line inspection of `apps/worker/src/main.ts`, `processors.ts`, and `integrations.module.ts`.
- **Recommended remediation:** Add `signal: AbortSignal.timeout(8000)` + `try/catch` around every outbound `fetch()`; add atomic `where: { id: res.unitId, status: 'RESERVED' }` & `where: { id: res.id, status: 'CONFIRMED' }` CAS guards in `processUnitReservationExpiry`; configure BullMQ `attempts: 3`, exponential `backoff`, and failed/DLQ listeners, and throw on transient 5xx/network dispatch errors (or wire API non-OTP notification dispatch through BullMQ).
- **Dependencies & regression risks:** Preserve `processors.spec.ts` unit test behavior if `dispatchExternalNotification` starts throwing on transient errors (tests checking `UNCONFIGURED` / `SIMULATED_LOCAL` should not throw!).

---

### Medium & Low Findings

#### AUD-013: Silent Error & Audit Logging Failures, Missing `trust proxy`, In-Memory Throttler & Unauthenticated Prod Swagger
- **Severity:** Medium (**Confirmed Defect**)
- **Location:**
  - `apps/api/src/common/http/envelope.ts`: `ApiExceptionFilter` (L43-77)
  - `apps/api/src/common/audit/audit.module.ts`: `AuditService.log` (L30-32)
  - `apps/api/src/main.ts` (L10-41); `apps/api/src/app.module.ts` (L38); `.env.example` (`SENTRY_DSN`)
- **What is wrong:** `ApiExceptionFilter` swallows unexpected `Error` stacks without logging to `Logger.error()`; `AuditService.log` silently discards DB write failures (`catch {}`); Express lacks `app.set('trust proxy', 1)` (`main.ts`), causing `ThrottlerGuard` and `AuditLog.ipAddress` to record Caddy's internal bridge IP instead of real client IPs behind reverse proxy; `ThrottlerModule` uses per-process memory instead of `@nest-lab/throttler-storage-redis`; Swagger `/api/docs` exposes all 132 paths publicly in production (`0` schema models); `app.enableShutdownHooks()` is absent; `@sentry/node`/`@sentry/nestjs` is never installed or initialized despite `SENTRY_DSN` in `.env.example`.
- **Recommended remediation:** Add `Logger` error logging (with request ID/method/path, omitting bodies/headers) in `ApiExceptionFilter` and `AuditService`; configure `app.set('trust proxy', 1)` (when proxied), `app.enableShutdownHooks()`, Redis-backed throttler storage, and gate Swagger UI on `NODE_ENV !== 'production'`.
- **Dependencies & regression risks:** Low risk; ensure `test` env doesn't suppress expected `ApiExceptionFilter` assertions.

---

#### AUD-014: Stale Permissions & Org Memberships Cached in JWT & WebSocket Rooms
- **Severity:** Medium (**Confirmed Defect**)
- **Location:** `apps/api/src/modules/auth/auth.module.ts` (`JwtStrategy.validate` L140-164, L303-316); `apps/api/src/modules/realtime/realtime.module.ts` (`handleConnection` L33-56)
- **What is wrong:** `JwtStrategy.validate` verifies session revocation & user `ACTIVE` status, **but returns `payload.roles` and `payload.permissions` directly from JWT claims**, ignoring subsequent role revocations up to 15 minutes. `RealtimeGateway.handleConnection` subscribes sockets to `org:${orgId}` rooms from `payload.orgIds` without verifying current `OrganisationMember.status === 'ACTIVE'` or checking session revocation! Removed staff members continue receiving live `lead.created` PII over existing/reconnected WebSockets until JWT expiry, while newly created orgs aren't subscribed until token refresh.
- **Recommended remediation:** Verify active session + query current DB roles/permissions and active `organisationMemberships` (or maintain short-lived Redis cache invalidated on role/member mutations) in `JwtStrategy.validate` and `RealtimeGateway.handleConnection`, and proactively emit/revoke room memberships on org membership changes.

---

#### AUD-015: PostGIS `ST_DWithin` Cast Bypasses Spatial Index & Missing DB Indexes / Uncached Hierarchy
- **Severity:** Medium (**Confirmed Defect**)
- **Location:**
  - `apps/api/src/modules/search/search.module.ts` (L59-83, L114-121)
  - `apps/api/prisma/migrations/20261125000001_postgis_indexes/migration.sql` (L27-38)
  - `apps/api/prisma/schema.prisma` (`Payment` L1713-1731, `PropertyListing`, `PropertyDocument`, `ManagedProperty`, `RentalAgreement`, `VerificationCase`, `CommunicationEvent`)
  - `apps/api/src/modules/locations/locations.module.ts` (`getHierarchy` L11-35)
- **What is wrong:**
  1. `EXPLAIN` on live PostgreSQL confirms `ST_DWithin("geoPoint"::geography, ...)` executes a **`Seq Scan on properties`** because `idx_properties_geopoint_gist` is indexed on `geometry(Point, 4326)` rather than `geography` (casting disables index usage). Also `search.module.ts:60-61` does not validate `south <= north` or valid lat/lng coordinate bounds, `q` runs unindexed `ILIKE` across 8000-char `description`, `referenceCode`, and `LocationAlias.alias`, and listings with `hideExactAddress = true` (which still belong to a `localityId`/`cityId`) are completely dropped from map/radius search (`AND "hideExactAddress" = false`).
  2. Missing indexes on hot lookup/FK columns: `payments.providerOrderId` (queried on every checkout verification & webhook), `property_listings.propertyId`, `property_documents.propertyListingId`, `managed_properties.organisationId`, `rental_agreements.managedPropertyId`, `verification_cases.{organisationId,propertyListingId,subjectUserId}`, and `communication_events.leadId`.
  3. `GET /locations/hierarchy` runs 4 nested queries including unbounded country->state->city->locality trees on every page load across Web and Business portals with zero Redis caching.
- **Recommended remediation:** Add a functional `GIST (("geoPoint")::geography)` index or use `ST_DWithin` on metric projected/geography index cleanly; add Prisma `@@index` on `Payment.providerOrderId` and missing FK columns; add trigram index on `LocationAlias.alias` and `PropertyListing.referenceCode`; cache `/locations/hierarchy` in Redis (`ttlSeconds = 300`, fallback cleanly to Postgres).

---

#### AUD-016: Workflow Completeness Gaps, `meilisearch` Config Mismatch & Stale `canonicalHash`
- **Severity:** Medium (**Confirmed Defect**)
- **Location:**
  - `integrations.module.ts` (L261-262, L379-385) & `search.module.ts`
  - `properties.module.ts` (`updateListing` L330-388, `renewListing` L445-463, `PropertiesController` L690-797)
  - `projects.module.ts` (`transitionUnitStatus` L386-464)
  - `operations.module.ts` (`listTickets` L751-756, `listDevCommunications`, no audit pagination)
  - `discovery.module.ts` (`toggleFavourite` L30-53, `getComparisonDetails` L109-122)
  - `professionals.module.ts` (`recordRentPayment` L322-337, unused PM models)
- **What is wrong:**
  - `SEARCH_ENGINE=meilisearch` falsely reports Meilisearch enabled in `/integrations/public-capabilities` and `/integrations/status` while `SearchModule` only has `PostgresPostgisSearchAdapter` (`search_engine` mismatch).
  - `PropertiesService.updateListing` does not recompute `canonicalHash` when address/bedrooms/area change; `renewListing` writes neither `PropertyStatusHistory` nor `AuditLog`; no `GET /properties/:id` owner detail endpoint or media/document deletion route exists; `StorageController.servePublicFile` (`:scope/:ownerId/:fileName`) only matches 3-segment keys.
  - `ProjectsService.transitionUnitStatus` uses non-CAS `tx.unit.update` inside `$transaction` and calls `this.audit.log` outside `tx`.
  - Non-admin users can create `POST /support/tickets` (`L743`), yet `GET /support/tickets` (`L753`) requires `ADMIN_USERS_MANAGE` (creators cannot list their own tickets).
  - `DiscoveryService.toggleFavourite` can decrement `favouriteCount` below `0`, throws `500` on invalid `listingId`/`P2002` concurrency, and allows favouriting `DRAFT` listings; `getComparisonDetails` omits `listingStatus: PUBLISHED, deletedAt: null`.
  - `ProfessionalsService.recordRentPayment` marks a full `RentSchedule` `PAID` even for partial payments; `PropertyInspection`, `OwnerStatement`, and `WorkOrder` models in `schema.prisma` have read queries in `getPmDashboard` but zero API write/create endpoints; `POST /verification/cases` lacks a presign upload endpoint for verification documents (`createPresignedUpload` is only wired to `/properties/:id/media/presign`).
- **Recommended remediation:** Address iteratively per priority backlog: align `SEARCH_ENGINE` adapter/reporting, recompute `canonicalHash` + audit `renewListing`, add `GET /properties/:id` (owner/org scoped) + `GET /support/tickets/mine`, enforce `PUBLISHED` checks + idempotent upsert/delete in `DiscoveryService`, add CAS in `transitionUnitStatus`, and add verification presign route.

---

#### AUD-017: Schema Foreign-Key Integrity, Bounded Role Arrays, Private PDF Disposition & Restore Script Gap
- **Severity:** Medium (**Confirmed Defect**)
- **Location:**
  - `apps/api/prisma/schema.prisma`: `Invoice`, `PropertyStatusHistory`, `UnitStatusHistory`, `ReservationRecord`, `Refund`, `Dispute`, `AuditLog`, `AnalyticsEvent`
  - `packages/validation/src/auth.ts`: `registerSchema.initialRoles` (L22-38)
  - `apps/api/src/modules/integrations/integrations.module.ts`: `servePrivateFile` (L1387)
  - `infrastructure/backups/restore-postgres.sh` (L24) vs `apps/api/prisma/postgis-indexes.sql`
- **What is wrong:**
  1. Scalar UUID columns (`Invoice.{userId,organisationId}`, `ReservationRecord.buyerUserId`, `Refund.processedById`, etc.) lack Prisma `@relation` FKs, permitting orphaned references.
  2. `registerSchema.initialRoles` has `.min(1)` without `.max(5)` (noted against `zod` `GHSA-mrhx-c7xc-m3w5` unbounded array consumption).
  3. `servePrivateFile` sets `Content-Disposition: inline; filename=...` on user-uploaded PDFs served from the API origin. Using `attachment` (or sandbox CSP `Content-Security-Policy: sandbox`) eliminates same-origin active PDF/browser rendering risk.
  4. `restore-postgres.sh` re-runs `postgis-indexes.sql`, which lacks `CREATE UNIQUE INDEX idx_uniq_confirmed_unit_reservation` present in `20261125000001_postgis_indexes/migration.sql` (while `pg_dump` preserves it, fresh bootstrap using `postgis-indexes.sql` alone omits that critical constraint).
- **Recommended remediation:** Add `.max(5)` on `initialRoles`; serve private files with `Content-Disposition: attachment` (or configurable download param) + `Content-Security-Policy: default-src 'none'; sandbox`; keep `postgis-indexes.sql` in sync with `migration.sql`; schedule FK additions via non-destructive Prisma migrations.

---

#### AUD-018: Unverified Email Session Access, Missing Account Lockout & Non-Atomic Sliding-TTL OTP Counters
- **Severity:** Medium (**Potential Risk**)
- **Location:** `apps/api/src/modules/auth/auth.module.ts`: `register` (L426), `login` (L429-471), `verifyOtp` (L671-677), `verifyEmailOtp` (L762-768)
- **What is currently implemented:** `register()` issues live access/refresh tokens immediately while `emailVerified` defaults to `false`. `login()` relies purely on IP-based `@Throttle({ limit: 10, ttl: 60000 })`. Failed OTP verification checks (`L671-677`, `L762-768`) read JSON from Redis, increment `attempts`, and call `redis.setJson(..., 300)`.
- **What is missing or risky:**
  - Unverified users can create organisations (`POST /organisations`) and submit listings or reviews before verifying ownership of their email.
  - IP-only rate limiting does not prevent slow/distributed brute-force against a single `email` account without per-account failure counters/lockout.
  - Non-atomic Redis `get` + `set(..., 300)` extends the 5-minute OTP expiry window on failed guesses and can race under concurrent requests to allow >5 attempts.
- **Recommended remediation:** Gate sensitive actions (`createOrganisation`, listing submission, reviews) on `emailVerified === true` (if product UX permits); add per-email failed-login backoff in Redis; use atomic Redis Lua / `INCR` + `KEEPTTL` (`EXPIRE ... NX`) for OTP failure counters.

---

#### AUD-019: API Client `204` Handling, Envelope `StreamableFile` Risk, Multi-Country Phone Heuristic & Test Coverage Gaps
- **Severity:** Low (**Confirmed Defect**)
- **Location:**
  - `packages/api-client/src/index.ts` (`request` L75)
  - `apps/api/src/common/http/envelope.ts` (`ResponseEnvelopeInterceptor` L16-40)
  - `apps/api/src/modules/auth/auth.module.ts` (`buildPhoneCandidates` L600-612)
  - `apps/api/test/api.spec.ts` (L357) & module test coverage
- **What is wrong:**
  1. `AodApiClient.request` calls `await response.json().catch(() => null)` unconditionally (`L75`) and throws if `!payload`, so any `204 No Content` endpoint fails on the client.
  2. `ResponseEnvelopeInterceptor` wraps non-`success` objects without checking `payload instanceof StreamableFile` or `Buffer`.
  3. `AuthService.buildPhoneCandidates` hardcodes `+91` 10-digit normalization (`L608-609`), despite international multi-country modeling (`Country.phoneCode` in `schema.prisma:525`).
  4. `api.spec.ts:357` (full `AppModule` boot) runs near Jest's `5000ms` default timeout under parallel workspace CPU contention (`5021ms` failure observed prior to re-run passing in `794ms`), and unit/integration tests have **0 coverage** on `OrganisationsService`, `UsersService`, `LocationsService`, `DiscoveryService`, `ProfessionalsService` PM/service flows, and `CommercialService` paid checkout/trial/refund/campaign branches.
- **Recommended remediation:** Guard `204` / `StreamableFile` in `AodApiClient` and `ResponseEnvelopeInterceptor`; derive default country dialing prefix dynamically or normalize E.164 at boundary; add targeted tests for every unverified domain flow and give `api.spec.ts:357` an explicit `15000ms` Jest timeout.

---

## 5. Explicit Classification: Potential Risks & Unverified Assumptions

To maintain strict audit accuracy, the following items were **not** verified against live external production services and are documented as **Potential Risks** or **Unverified Assumptions**:

1. **Unverified Live External Providers:** Because `.env` leaves `RAZORPAY_KEY_ID`, `CASHFREE_APP_ID`, `MSG91_AUTH_KEY`, `RESEND_API_KEY`, `WHATSAPP_ACCESS_TOKEN`, `GOOGLE_CLIENT_ID`, and `R2_ACCOUNT_ID` empty in local development, actual wire behavior against Cloudflare R2 SigV4 PUT/GET (`integrations.module.ts:527-675`), Razorpay REST API (`L762, L843`), MSG91 OTP/Widget APIs (`L1071, L1119`), Resend (`L902`), and Meta Graph API (`L1213`) was audited statically by source inspection rather than live external wire execution.
2. **Horizontal Multi-Replica Scale Assumptions:** Running multiple `api` or `worker` replicas introduces unverified contention risks on single-instance `ThrottlerModule`, WebSocket Socket.IO broadcasting (no Redis adapter configured), `processUnitReservationExpiry` non-CAS sweeps (`processors.ts:37-71`), and `Dockerfile.api` executing `prisma migrate deploy` on every container start.
3. **Dataset Scale & Query Latency:** Current local DB holds small seeded counts (`users: 14`, `organisations: 3`, `properties: 6`, `projects: 1`); index/query bottlenecks (`AUD-015`: `ST_DWithin` sequential scan verified via `EXPLAIN`, missing FK indexes, full-tree `/locations/hierarchy`) will surface noticeably once dataset size scales into thousands of rows.
4. **Caddy Reverse-Proxy Cookie & IP Behavior:** Production cross-subdomain session behavior between `www.`/`business.`/`admin.` and `api.` (`SameSite=Lax` without explicit `COOKIE_DOMAIN` in `setRefreshCookie`, plus missing `trust proxy` in Express `main.ts`) is inferred from `Caddyfile`, `docker-compose.prod.yml`, and `auth.module.ts` source and was not live-tested behind Caddy TLS termination.

---

## 6. Recommended Fix Priority Sequence (Aligned With Phase 1 Agent-to-Agent Scope)

> **Phase 1 Scope Annotation (2026-11-27):** Per [PHASE1-AGENT-TO-AGENT-GAP-ANALYSIS.md](file:///d:/real-estate%20poject/docs/PHASE1-AGENT-TO-AGENT-GAP-ANALYSIS.md), Phase 1 is exclusively **Agent-to-Agent (B2B)**. Security remediations impacting agent RBAC, private seller/buyer/property document boundaries, OTP/token hygiene, validation, B2B queues, and Portal 2FA are prioritized immediately alongside new Agent-to-Agent modules; purely B2C defects (`ProjectsModule` unit reservation public exposure `AUD-008`, `DiscoveryService` `/favourites` `AUD-016`) are still patched cleanly without expanding B2C feature scope.

1. **Phase 1 — Immediate Security Blockers (`Critical` + `AUD-004`):**
   - Lock down `AUD-001` (`organisations` permission/role allowlists + strict guard separation in `RbacAndOrgGuard` + platform role decorators on admin endpoints).
   - Bind `objectKey` prefixes in `properties.module.ts` (`AUD-002`) — essential before storing seller mandates, checklists, and deal advance/commission receipts.
   - Redact tokens/OTPs from `communication_events` and gate `GET /admin/communications` outside dev/test (`AUD-003`).
   - Add startup fail-fast secret checks in production (`AUD-004`).
2. **Phase 2 — B2B Authorization, Validation & Portal Auth Integrity (`AUD-005`–`AUD-009`, `AUD-011`):**
   - Fix webhook event-status checks + atomic `Payment` CAS (`AUD-005`).
   - Add `ZodValidationPipe` schemas across all 46 unvalidated `@Body()` routes + `ParseUUIDPipe` + fix Admin Billing enum values (`AUD-006`).
   - Enforce listing quotas on `submit`/`renew`, fix coupon/trial/refund/campaign logic (`AUD-007`), restrict `GET /projects/:slug` to `PUBLISHED` (`AUD-008`), tighten `assignLead`/`createSiteVisit`/`submitVerificationCase`/`createManagedProperty`/`agents` PII checks (`AUD-009`), and scrub `totpSecretEncrypted` + 2FA portal login UI + `/auth/google/callback` (`AUD-011`).
3. **Phase 3 — Production Infra, Workers & Performance (`AUD-010`, `AUD-012`–`AUD-019`):**
   - Fix `docker-compose.prod.yml` egress, `redis.conf` `noeviction`, `/health` `503` on DB down (`AUD-010`), `fetch()` timeouts, BullMQ retries/DLQ & reservation-expiry CAS (`AUD-012`), `ApiExceptionFilter` logging + `trust proxy` + Sentry/Swagger prod gate (`AUD-013`), spatial `geography` index + missing FK indexes (`AUD-015`), and expanded integration/security tests covering all existing modules plus Phase 1 Agent-to-Agent workflows (`AUD-019`).
