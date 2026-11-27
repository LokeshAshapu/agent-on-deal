# AGENT ON DEAL (AOD) — Target Backend API & Disclosure Contract Architecture

**Framework:** NestJS 11 + Global Validation/Auth/RBAC Pipeline + Socket.IO (`/realtime`)  
**Prefix:** `/api/v1` (Swagger `/api/docs` disabled when `NODE_ENV === 'production'`)

---

## 1. Global HTTP & Socket Security Pipeline

1. **Ingress & Transport (`main.ts`):** `app.set('trust proxy', 1)`, `helmet()`, `cookieParser()`, `CORS_ORIGINS` allowlist, explicit `app.enableShutdownHooks()`.
2. **Global Guards (`APP_GUARD`, in strict execution order):**
   - `ThrottlerGuard` backed by `@nest-lab/throttler-storage-redis` (with tight per-route limits on auth/OTP/upload endpoints).
   - `JwtAuthGuard` loading live/short-TTL-cached DB `roles`, `permissions`, `status`, and active `organisationMemberships` (solving stale JWT claims up to 15 minutes).
   - `AgentApprovalGuard` (custom `@RequireVerifiedAgent()` decorator for Phase 2/3 Sell Inventory, Buy Requirements, Matching & Collaborations—blocks `PENDING_APPROVAL`/`SUSPENDED`/`REJECTED` agents server-side).
   - `RbacAndOrgGuard` enforcing strict separation between platform system roles (`SUPER_ADMIN`, `MODERATION_STAFF`, `SUPPORT_ADMIN`) and org-scoped `ORG_ALLOWED_PERMISSIONS`.
3. **Validation & Serialization (`APP_PIPE`, `APP_INTERCEPTOR`, `APP_FILTER`):**
   - Every mutation endpoint uses `ZodValidationPipe`; every `:id` param uses `ParseUUIDPipe`.
   - `ResponseEnvelopeInterceptor` passes `StreamableFile`/`Buffer` through untouched and formats JSON envelopes consistently (`{ success: true, data, meta?, timestamp }`).
   - `ApiExceptionFilter` maps Prisma `P2002`/`P2003`/`P2023`/`P2025` cleanly and logs stack traces with request IDs without leaking internals.
4. **Health Endpoints (`HealthController`):**
   - `GET /api/v1/health/live` -> always `200 OK` if process responsive.
   - `GET /api/v1/health/ready` -> pings PostgreSQL + Redis; throws `503 ServiceUnavailableException` when PostgreSQL is down.

---

## 2. Clean NestJS Module & Endpoint Catalog (Phases 1–3)

### Phase 1 — Core Foundation & Identity APIs

| Module | Method & Route | Auth / Guard | Responsibility |
| :--- | :--- | :--- | :--- |
| **`AuthModule`** | `POST /auth/register` | `@Public()` + `@Throttle(10/min)` | Agent-only registration (`AGENT` / optional `AGENCY_OWNER`). Assigns `PENDING_APPROVAL` status cleanly without consumer roles. |
| **`AuthModule`** | `POST /auth/login` | `@Public()` + `@Throttle(10/min)` + Per-Email Backoff | Validates credentials + AES-GCM TOTP 2FA challenge. |
| **`AuthModule`** | `POST /auth/refresh`, `POST /auth/logout` | `@Public()` + Origin CSRF Check | Atomic single-use `revokedAt: null` CAS; revokes entire session `familyId` on replay; honors `COOKIE_DOMAIN`. |
| **`AuthModule`** | `POST /auth/verify-email`, `email-otp/*`, `otp/*`, `forgot-password`, `reset-password`, `2fa/*` | Mixed (`@Public()` / Bearer) | All routes strictly Zod-validated; OTP attempts incremented atomically in Redis; sensitive tokens redacted in `communication_events`. |
| **`AgentsModule`** | `GET /agents/me/dashboard`, `GET/PATCH /agents/me/profile`, `POST /agents/me/rera-certificate/presign` | Bearer | Single consolidated agent dashboard KPIs + unified profile (`agent_profiles`) + `verification/${userId}/` RERA certificate upload. |
| **`AgentsModule`** | `GET /agents/network` | Bearer (`@RequireVerifiedAgent`) | Authenticated B2B partner directory exposing **no email/phone** (name, city, specialisations, verification badge, agency name only). |
| **`OrganisationsModule`** | `POST /organisations`, `GET/PATCH /organisations/current`, `POST/PATCH /organisations/current/members` | Bearer + Org Guard | Brokerage agency grouping (`AGENCY` only), team invitations, `ORG_ALLOWED_PERMISSIONS` anti-escalation guard. |
| **`LocationsModule`** | `GET /locations/hierarchy`, `GET /locations/autocomplete`, `GET /locations/taxonomy` | `@Public()` (Redis cached) | Countries/States/Cities/Localities/Aliases + PropertyTypes/Amenities. Never leaks project units. |
| **`NotificationsModule`** | `GET /notifications`, `PATCH /notifications/:id/read`, `GET/PATCH /notifications/preferences` | Bearer | In-app notifications & channel preferences. |
| **`AdminModule`** | `GET/PATCH /admin/agents`, `PATCH /admin/agents/:id/verification`, `PATCH /admin/users/:id/status`, `GET /admin/audit-logs`, `GET /admin/comms` (`NODE_ENV !== 'production'`) | Bearer + `SUPER_ADMIN` | Approve/reject/suspend agents & RERA docs, inspect audit logs, dev-only comms viewer. |

### Phase 2 — Sell Inventory & Buy Requirements APIs

| Module | Method & Route | Auth / Guard | Responsibility |
| :--- | :--- | :--- | :--- |
| **`InventoryModule`** | `POST /inventory` | Bearer + Verified Agent | Creates `PropertyInventory` + `PropertyConfidentialDetails` inside a transaction (`DRAFT`). Exact address/coords stored exclusively in `property_confidential_details`. |
| **`InventoryModule`** | `GET /inventory/mine`, `GET /inventory/:id` (owner/admin view) | Bearer (Owner/Org or Admin) | Allows originating Seller Agent to inspect/edit their own full inventory including confidential details. |
| **`InventoryModule`** | `PATCH /inventory/:id`, `POST /inventory/:id/submit`, `PATCH /inventory/:id/availability`, `DELETE /inventory/:id` | Bearer + Owner/Org | Submit (`PENDING_REVIEW`), Pause (`PAUSED`), Reopen (`OPEN_FOR_MATCHING`), mark `SOLD` / `UNAVAILABLE` / `INACTIVE`, or Archive. Validates `nearbyConnectivitySummary` & Leaflet map pin coordinates into isolated tables. |
| **`InventoryModule`** | `POST /inventory/:id/media/presign`, `POST /inventory/:id/media`, `POST /inventory/:id/documents`, `GET /inventory/:id/documents/:docId/download` | Bearer + Strict `inventory/${id}/` Key Binding | Validates magic bytes & prefix; owner sees docs directly; matched counterparties route through `/collaborations/:id/documents/:docId/download`. |
| **`RequirementsModule`** | `POST /requirements`, `GET /requirements/mine`, `GET /requirements/:id`, `PATCH /requirements/:id`, `POST /requirements/:id/submit`, `PATCH /requirements/:id/availability`, `DELETE /requirements/:id` | Bearer + Verified Agent | Unified Buy/Lease intake with relational `buyer_requirement_localities`, `preferredFacing`, `additionalPreferencesJson`, `CLOSE`/`INACTIVE` status toggles & isolated `BuyerConfidentialDetails`. |
| **`AdminModule`** | `GET /admin/inventory-queue`, `PATCH /admin/inventory/:id/review`, `GET /admin/requirements-queue`, `PATCH /admin/requirements/:id/review` | Bearer + `SUPER_ADMIN` / `MODERATION_STAFF` | Approve/request changes/reject inventory & requirements before matching eligibility. |

### Phase 3 — Matching, Three-Stage Disclosure & Collaborations APIs

| Module | Method & Route | Auth / Guard | Responsibility |
| :--- | :--- | :--- | :--- |
| **`MatchingModule`** | `POST /matching/run`, `GET /matching/mine`, `POST /matching/:matchId/respond` | Bearer + Verified Agent | Computes matches (`pg_advisory_xact_lock`, `10–20%` price tolerance + locality/PostGIS `geography` distance); `GET /matching/mine` returns strictly **Stage 1 DTO**. Counterparty can `REQUEST_COLLABORATION`, `ACCEPT`, or `REJECT`. Acceptance atomically creates `CollaborationRoom` + `DisclosureGrant (STAGE_2_MATCHED)` + `DisclosureAuditEvent`. |
| **`CollaborationsModule`** | `GET /collaborations/mine`, `GET /collaborations/:id`, `POST /collaborations/:id/status` | Bearer + Match Participant / Admin | Returns **Stage-serialized Collaboration Payload** (`DisclosureSerializer`) strictly gated by `DisclosureGrant.currentStage`. Allows marking `COMPLETED`, `FAILED` (with failure reason + auto-reopen toggle), or `CANCELLED`. |
| **`DisclosureModule`** | `GET /collaborations/:id/disclosure`, `POST /collaborations/:id/disclosure/confirm`, `GET /collaborations/:id/disclosure/audit`, `GET /collaborations/:id/documents/:docId/download` | Bearer + Participant (`Admin` for policy & override/approval) | Executes configurable Stage 3 unlock gate (`MUTUAL_CONFIRMATION` / `ADMIN_APPROVAL_REQUIRED` / `DOCUMENT_PROOF_AND_MUTUAL`), mints short-lived doc URLs (120s TTL) ONLY at Stage 3, and logs every access in `disclosure_audit_events`. |
| **`MessagingModule`** | `GET /messages/threads`, `GET /collaborations/:id/messages`, `POST /collaborations/:id/messages`, WS `/realtime` events (`match.created`, `collaboration.accepted`, `disclosure.stage_updated`, `collaboration.message`) | Bearer + Participant / Admin | Dedicated collaboration thread inbox (`/messages` tab on `:3001`) + direct B2B agent chat strictly scoped to accepted collaborations. |
| **`AdminModule`** | `GET/PATCH /admin/matching-config`, `GET /admin/collaborations`, `POST /admin/collaborations/:id/disclosure/approve`, `POST /admin/collaborations/:id/disclosure/revoke` | Bearer + `SUPER_ADMIN` | Configure tolerance (`10–20%`), configure **Stage 3 confirmation policy**, oversee all matches & disclosure audit logs, approve/revoke Stage 3 access on compliance flags. |

---

## 3. Authoritative Stage-Based Serialization DTO Contract

To guarantee zero accidental leakage across controllers or WebSockets, `DisclosureSerializer.serializeMatchOrCollaboration(viewerUserId, record, grant)` builds **distinct DTO shapes per stage**:

### 3.1 `Stage1MatchPreviewDto` (Before Match Acceptance)
```json
{
  "matchId": "uuid",
  "status": "SUGGESTED",
  "disclosureStage": "STAGE_1_DISCOVERY",
  "compatibilityScore": 88,
  "priceVariancePct": 8.4,
  "matchingReasons": ["Exact locality match", "Within ±15% price tolerance"],
  "differences": ["Ask is +8.4% above target midpoint"],
  "counterpartyAgent": {
    "anonymizedHandle": "Verified Partner • Bengaluru",
    "verificationBadge": "RERA_VERIFIED",
    "agencyCity": "Bengaluru"
  },
  "inventoryPreview": {
    "referenceCode": "INV-BLR-1001",
    "category": "RESIDENTIAL",
    "propertyType": "APARTMENT",
    "purpose": "SALE",
    "cityName": "Bengaluru",
    "localityName": "Indiranagar",
    "priceBandLabel": "₹1.80 Cr – ₹2.10 Cr",
    "areaBandLabel": "1,600 – 1,900 sq.ft",
    "bedrooms": 3,
    "verifiedMediaCount": 4,
    "exactAddressDisclosed": false,
    "exactCoordinatesDisclosed": false
  },
  "requirementPreview": {
    "referenceCode": "REQ-BLR-0204",
    "purpose": "SALE",
    "cityName": "Bengaluru",
    "localityNames": ["Indiranagar", "Domlur"],
    "budgetBandLabel": "₹1.60 Cr – ₹1.95 Cr",
    "minBedrooms": 3
  }
}
```

### 3.2 `Stage2CollaborationDto` (After Match Acceptance)
Adds ONLY:
- `counterpartyAgent`: `fullName`, `phone`, `email`, `reraRegistrationNumber`, `agencyName`.
- `inventoryDetails`: full `title`, `summaryDescription`, exact `askingPrice`, `priceNegotiable`, exact `builtUpAreaSqFt`, `carpetAreaSqFt`, `plotAreaSqFt`, `facing`, `floorNumber`, `totalFloors`, `propertyAgeYears`, `furnishing`, `amenities`, approved Stage 2 photos.
- **Explicitly Omitted/Masked (`null`):** `exactAddressLine`, `buildingOrSocietyName`, `landmark`, `postalCode`, `latitude`, `longitude`, Stage 3 confidential document URLs (`documentCountAvailable` shown as metadata only), and end-client seller/buyer phone/email.

### 3.3 `Stage3CollaborationDto` (After Configurable Stage 3 Confirmation)
Unlocks inside `confidentialPropertyDossier`:
- `exactAddressLine`, `buildingOrSocietyName`, `landmark`, `postalCode`
- `latitude`, `longitude` (enables Leaflet interactive pin on `:3001`)
- `documents`: array of `{ id, docType, title, mimeType }` whose download endpoint `GET /collaborations/:id/documents/:docId/download` verifies `currentStage === 'STAGE_3_FULL_DISCLOSURE'` and writes a `CONFIDENTIAL_DOC_SIGNED` audit event before minting a 120-second signed token!
- Seller/buyer end-client direct phone/email remain masked by default unless explicitly shared by the owning agent through controlled workflow rules (avoiding unauthorized poaching).

---

## 4. Background Worker & Asynchronous Reliability (`apps/worker`)

- Configure BullMQ `Queue` + `Worker` with `attempts: 3`, exponential backoff (`5000ms`), `removeOnFail: false` (DLQ inspection), and `redis.conf` **`maxmemory-policy noeviction`**.
- **Active Queues:**
  1. `notifications-dispatch`: Sends non-blocking emails/SMS/push notifications with `AbortSignal.timeout(8000)` HTTP guards and throws on transient 5xx failures so BullMQ retries.
  2. `matching-sweep`: Runs scheduled and admin/API-enqueued match recomputation under `pg_advisory_xact_lock`.
  3. `inventory-lifecycle`: Marks stale `OPEN_FOR_MATCHING` inventory/requirements past `expiresAt` as `EXPIRED` and dispatches renewal reminders (zero legacy consumer unit reservation jobs).
