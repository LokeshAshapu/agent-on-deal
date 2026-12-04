# AGENT ON DEAL (AOD) — Ordered Three-Phase Rebuild & Security Implementation Plan

**Execution Rule:** No phase runs until the **Phase 0 Safety & Data Preservation Gate** is executed and verified (Git initialized, DB backup taken & tested, user approval obtained).  
**Methodology:** Each phase delivers full vertical slices (Database Migration -> Zod Validation -> NestJS Service/Controller -> Worker -> Frontend UI -> Automated Jest, Supertest Security, Playwright E2E & axe-core A11y Gates).

---

## Phase 0 — Mandatory Safety, Recovery Snapshot, Security Hygiene & Archive

**Objective:** Lock down existing data & source before touching any domain file, and resolve pre-existing infra/dependency hazards. *(Note: Repository currently has NO `.git` directory — do NOT initialize Git blindly without user confirmation.)*
- **Tasks:**
  1. Verify full codebase recovery point per user preference (either initialize Git at `d:\real-estate poject` with `.env`/`uploads/` gitignored and tag `baseline-pre-rebuild-2026-11-27`, OR create an external verified archive outside workspace).
  2. Execute PostgreSQL backup (`pg_dump -Fc` + SQL dump) and restore-test into a verification DB (`AOD-DATA-PRESERVATION-PLAN.md`).
  3. Upgrade runtime `zod` / assess dev dependency advisories without breaking `@hookform/resolvers` (`pnpm audit`).
  4. Fix Docker/Infra readiness blockers: `docker-compose.prod.yml` API/Worker egress networking, `infrastructure/redis/redis.conf` `maxmemory-policy noeviction`, `--frozen-lockfile` + `USER node` in Dockerfiles, `postgis-indexes.sql` parity, and `/health/live` vs `/health/ready` (`503` on DB down).
  5. Lock user confirmation on the exact **Stage 3 Disclosure Confirmation Rule** (`MUTUAL_CONFIRMATION` vs `ADMIN_APPROVAL_REQUIRED` vs `DOCUMENT_PROOF_AND_MUTUAL`) and archive/quarantine non-AOD domain code per user-approved removal list (`AOD-DATA-PRESERVATION-PLAN.md`).
- **Exit Criteria:** Recovery snapshot & DB dump checksum verified; user sign-off on VCS & Stage 3 policy; Docker/Redis config validated; `pnpm run typecheck` passes cleanly.

---

## Phase 1 — Core AOD Foundation (Agents, Auth Hardening, Agencies, Notifications & Admin Governance)

**Objective:** Establish a rock-solid, B2B-only foundation where verified agents and agency teams operate cleanly across `:3000`, `:3001`, and `:3002`.

- **Database & Schema Tasks:**
  - Create non-destructive Prisma migration introducing consolidated `agent_profiles` + `agent_service_areas`, `sessions.familyId`, streamlined roles (`SUPER_ADMIN`, `MODERATION_STAFF`, `SUPPORT_ADMIN`, `AGENCY_OWNER`, `AGENCY_MANAGER`, `AGENT`), and `system_settings` / `matching_configs` shell.
  - Execute deterministic SQL/TS data migration preserving existing users, credentials, RERA metadata, organisations, locations, audit logs, and notification preferences (`AOD-DATA-PRESERVATION-PLAN.md`).
- **Backend Tasks (`apps/api` + `apps/worker`):**
  - Harden `AuthModule`: live/Redis-cached DB role & permission check in `JwtStrategy.validate` & `RealtimeGateway`; atomic refresh-token CAS + `familyId` revocation on replay; `COOKIE_DOMAIN`; fail-fast `ZodValidationPipe` everywhere + `ParseUUIDPipe` on all routes; `/auth/google/callback` if OAuth enabled; remove consumer roles from public `registerSchema`; redact OTP/reset tokens from `communication_events`; gate dev inbox strictly outside `production`.
  - Build `AgentsModule`: `GET /agents/me/dashboard`, `GET/PATCH /agents/me/profile`, RERA certificate presign (`verification/${userId}/`), authenticated `GET /agents/network` (excluding PII phone/email).
  - Simplify `OrganisationsModule`: `AGENCY` workspaces only, retaining strict `ORG_ALLOWED_PERMISSIONS` anti-escalation.
  - Build `AdminModule` (Agent approval/rejection/suspension, RERA cert review, user status, audit viewer) & harden BullMQ `notifications-dispatch` retries + DLQ (`apps/worker`).
- **Frontend Tasks:**
  - Rebuild `apps/web` (`:3000`) strictly into Public Agent Gateway (B2B Hero/Explainer + 3-Stage Protection visual + Agent Register + Login/2FA/Email OTP/Verify/Reset).
  - Build `apps/business` (`:3001`) shell with the 8 target navigation items, Dashboard KPIs + pending verification gate banner, `/profile` (`Agent Profile & Verification`), `/notifications`, and `/settings` (2FA + Password + Preferences).
  - Streamline `apps/admin` (`:3002`) shell & `/agents` + `/security` + `/audit`.
- **Phase 1 Acceptance & Test Gate:**
  - Security tests: Verify `PENDING_APPROVAL` / `SUSPENDED` agent cannot access Phase 2/3 routes; verify revoked role takes effect immediately; verify refresh replay revokes session family; verify unauthenticated calls cannot reach `/agents/network` or scrape phone/email.
  - E2E + A11y: Agent registration -> email verification -> Admin approval -> Agent login `:3001` -> update RERA & profile -> `axe-core` WCAG 2.1 AA `0` violations across `:3000`, `:3001`, `:3002`.

---

## Phase 2 — Unified Sell Inventory & Buy Requirements Modules

**Objective:** Deliver clean, reliable, privacy-isolated B2B Sell Inventory and Buy Requirement intake (solving dual-inventory duplication and preventing exact address/coordinate leaks).

- **Database & Schema Tasks:**
  - Migrate/deploy `property_inventories` + `property_confidential_details` (PostGIS `geography(Point, 4326)` + `GIST` index + `sync_property_inventory_geopoint()` trigger!) + `property_inventory_media` (`visibilityStage`) + `property_inventory_documents` + `property_inventory_history`.
  - Migrate existing 6 seeded properties into `property_inventories` + `property_confidential_details` with Stage 3 protections active.
  - Deploy cleaned `buyer_requirements` + relational `buyer_requirement_localities` + `buyer_confidential_details`.
- **Backend Tasks (`apps/api` + `apps/worker`):**
  - Build `InventoryModule` (`/inventory`): CRUD, location/locality validation, `nearbyConnectivitySummary`, interactive map coordinate capture into `property_confidential_details`, `DRAFT -> PENDING_REVIEW -> VERIFIED / CHANGES_REQUESTED / REJECTED`, `OPEN_FOR_MATCHING / PAUSED / SOLD / UNAVAILABLE / INACTIVE / ARCHIVED` transitions, safe `inventory/${id}/` prefix object key validation on both attach and download, magic-byte validation, auto-computation of Stage 1 broad `priceBandMin`/`priceBandMax` and `areaBandLabel`.
  - Build `RequirementsModule` (`/requirements`): CRUD with relational locality IDs, `preferredFacing`, `additionalPreferencesJson`, `CLOSED / INACTIVE` deactivation toggles, and isolated `BuyerConfidentialDetails`.
  - Add `/admin/inventory-queue` & `/admin/requirements-queue` review endpoints (including automated regex check warning if agent put street address or phone number inside `summaryDescription`!).
  - Wire BullMQ `inventory-lifecycle` worker (`apps/worker`) for expiry/renewal notifications.
- **Frontend Tasks:**
  - Build `/inventory` + `/inventory/[id]` (`My Inventory`) on `:3001` with segmented **Stage 1 Summary | Stage 2 Specs, Facing, Connectivity & Photos | Stage 3 Exact Address, Leaflet Map Picker & Confidential Docs** tabs + live Stage 1/2/3 Visibility Preview Card.
  - Build `/requirements` + `/requirements/[id]` (`My Requirements`) on `:3001` with multi-locality selector, budget/area ranges, preferred facing, and close/deactivate controls.
  - Build `/inventory-review` & `/requirements-review` verification queues on `:3002`.
- **Phase 2 Acceptance & Test Gate:**
  - Security tests: Cross-agent `GET /inventory/:id` returns `403 Forbidden`; `GET /inventory/:id/documents/:docId/download` blocks non-owners without a Stage 3 collaboration grant; confirm zero public `/properties/*` or `/search/*` endpoints exist or expose coordinates.
  - Integration + E2E: Single verified agent uploads **1 Sell Inventory** (with map pin & PDF doc) AND submits **1 Buy Requirement** (proving unified dual-role capability); Admin verifies both into `OPEN_FOR_MATCHING`.

---

## Phase 3 — Intelligent Matching Engine, Three-Stage Disclosure & Collaboration Rooms

**Objective:** Deliver AOD's core differentiator: smart configurable B2B matching + strictly enforced Stage 1 -> Stage 2 -> Stage 3 progressive disclosure + collaboration workspace & immutable audit trail. *(Requires confirmed `stage3ConfirmationMode` selection prior to build.)*

- **Database & Schema Tasks:**
  - Deploy `matching_configs` (`priceTolerancePct` `[10..20]`, `stage3ConfirmationMode`, `stage3DocDownloadTtlSeconds`), `property_matches` (with `expiresAt`), `collaboration_rooms`, `disclosure_grants`, `disclosure_audit_events`, `agent_conversations`, `agent_messages`.
- **Backend Tasks (`apps/api` + `apps/worker`):**
  - Build `MatchingModule`: configurable tolerance scoring (`priceTolerancePct`, `areaTolerancePct`, PostGIS `ST_DWithin` geography `Index Scan`), self-match guard (`inventory.agentUserId !== requirement.agentUserId`), advisory-locked `runMatchingSweep`, `REQUEST_COLLABORATION` / `ACCEPT` / `REJECT` transitions, and scheduled match-expiry sweep (`apps/worker`).
  - Build `DisclosureModule` + **`DisclosureSerializer`**:
    - Stage 1 serialization (`Stage1MatchPreviewDto`) on `/matching/mine`.
    - Stage 2 serialization (`Stage2CollaborationDto`) upon mutual `ACCEPT`.
    - Configurable Stage 3 unlock workflow (`MUTUAL_CONFIRMATION` | `ADMIN_APPROVAL_REQUIRED` | `DOCUMENT_PROOF_AND_MUTUAL`), unlocking `exactAddressLine`, `latitude`, `longitude`, and Stage 3 document downloads (`120s` TTL) + writing immutable `DisclosureAuditEvent` entries for every unlock & document view/download.
    - Admin emergency `revoke` control immediately dropping active room back from Stage 3 -> Stage 2.
  - Build `CollaborationsModule` & `MessagingModule` (scoped thread list `/messages/threads`, room chat via REST + Socket.IO `/realtime`, room completion/failure + automatic reopening of Inventory/Requirement to `OPEN_FOR_MATCHING` on failure).
- **Frontend Tasks:**
  - Build `/matches` + `/matches/[id]` (`Matches`) on `:3001`: Stage 1 anonymized match cards with compatibility score, variances, expiry countdown, Request/Accept/Reject actions, and Stage 2/3 Collaboration Dossier view (`InteractiveMapCanvas`, logged PDF downloads, Disclosure Audit Timeline, Step 3 confirmation UI).
  - Build `/messages` + `/messages/[id]` (`Messages`) on `:3001`: dedicated collaboration chat threads workspace linked to `/matches/[id]`.
  - Build `/matches` & `/settings` (Tolerance & Stage 3 Disclosure Policy) + `/audit` views on `:3002`.
- **Phase 3 Acceptance & Full Regression Gate:**
  - **Negative Security Proof (`security.int-spec.ts`):**
    1. At **Stage 1 (`SUGGESTED` / `COLLABORATION_REQUESTED`)**, assert API JSON response for both Buyer Agent & Seller Agent contains `null`/omits `exactAddressLine`, `latitude`, `longitude`, counterparty `fullName`, `phone`, `email`, and returns `403` on `/collaborations/:id/documents/:docId/download`.
    2. At **Stage 2 (`ACCEPTED`)**, assert counterparty agent details & exact specs ARE present, while `exactAddressLine`, `latitude`, `longitude`, `postalCode`, Seller/Buyer private client phone, and doc download URLs STILL return `null` / `403 FORBIDDEN`.
    3. Test **Admin Policy Switching (`MUTUAL_CONFIRMATION` vs `ADMIN_APPROVAL_REQUIRED`)**: confirm single-sided confirmation never unlocks Stage 3; confirm Admin approval unlocks Stage 3 under `ADMIN_APPROVAL_REQUIRED`; confirm `STAGE_3_UNLOCKED` and `CONFIDENTIAL_DOC_SIGNED` write immutable `disclosure_audit_events`.
    4. Test **Revocation**: Admin revokes Stage 3 -> verify Buyer Agent immediately loses address/coords/doc downloads cleanly (`403`).
  - **Full QA Pipeline (`pnpm run qa`):** Health + Lint + Typecheck + Unit + PostGIS/Redis Integration + OWASP Security + Multi-Agent Playwright E2E + axe-core WCAG 2.1 AA + Lighthouse verification (`exit 0`).

---

## Future Phases (Post-Phase-3 Roadmap Reference Only)
- **Phase 4 — Transaction Execution & Settlement Governance:** Advance payment proof uploads, registration milestone/delay tracking, customizable agent commission split agreements, commission settlement ledger, formal poaching/circumvention dispute resolution.
- **Phase 5 — Commercial Growth & Academy:** Brokerage subscriptions, promoted collaboration slots, optional LMS courses & mentorship badges.


---

## Clean Core Frontend Cutover & Phase 1 Completion Status (2026-11-27)

- **@aod/api-client & Backend Authority:** Added typed `client.core` namespaces (`agents`, `inventory`, `requirements`, `matching`, `collaborations`, `disclosure`, `messaging`, `notifications`, `admin`) with single controlled retry on idempotent `GET`/`HEAD` (`502`/`503`/network failures), aligned `aod_refresh_token` cross-portal cookie on `/core/agents/register`, enforced public directory filtering, and locked Clean Core review authority over legacy RERA review overrides.
- **Public Portal (`:3000`):** Wired `/auth/register` to `POST /core/agents/register` directing unified agent accounts straight to `:3001/profile`.
- **Business Workspace (`:3001`):** Integrated Clean Core Command Center (`/`), Profile & Verification (`/profile`), Partner Directory (`/directory`), Sell Inventory (`/inventory`), Buyer Requirements (`/requirements`), Agent Matches (`/matches`), Collaboration Workspace & 3-Stage Disclosure (`/collaborations/[id]`), and Notifications & Preferences (`/notifications`).
- **Admin Portal (`:3002`):** Wired Operations Overview (`/`), Agent Governance & History (`/agents`), Clean Core Inventory QC (`/enquiries-review`), Buyer Requirements Oversight (`/requirements-review`), and Stage 3 Policy & Disclosure Audits (`/security`) alongside non-breaking legacy queue tabs.
- **Stage 3 Policy:** Maintained strict backend + UI `STAGE3_LOCKED_POLICY_UNAPPROVED` isolation across all discovery, matching, disclosure, messaging, and admin audit views.
