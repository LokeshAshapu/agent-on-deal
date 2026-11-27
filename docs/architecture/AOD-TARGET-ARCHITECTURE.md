# AGENT ON DEAL (AOD) — Target B2B Platform Architecture

**Document Status:** Target Blueprint (Phases 1–3 Core Architecture)  
**Product Scope:** Exclusively B2B Real Estate Agent Networking, Sell Inventory, Buy Requirements, Intelligent Property Matching & Three-Stage Information Disclosure.

---

## 1. Core Architectural Principles

1. **Pure B2B Agent-to-Agent Network (Zero Consumer Surface):** Public unauthenticated routes exist only for landing overview, agent onboarding/registration, authentication, password reset, email verification, and health/location lookup. Property inventory, buyer requirements, agent contacts, and coordinates never exist on public web endpoints.
2. **One Agent Account, Two Operational Hats (No Account Splitting):** Every approved `AGENT` account (independent or belonging to an `AGENCY` organisation) can simultaneously act as:
   - **Seller Agent:** uploads verified properties for Sale/Lease with private seller details & confidential location/documents.
   - **Buyer Agent:** submits verified buyer/tenant requirements with private client details & search tolerances.
   - A single collaboration/match grants role context per match (`SELLER_AGENT` on the inventory side vs `BUYER_AGENT` on the requirement side), automatically forbidding self-matching (`inventory.agentUserId !== requirement.agentUserId`) unless explicitly permitted by admin policy.
3. **Backend-Enforced Three-Stage Information Disclosure:** Field visibility is governed by a first-class database state machine (`DisclosureStage`) and server-side serialization DTOs—never frontend hiding alone. Even an authenticated agent cannot inspect exact street addresses, map pins, confidential title documents, or counterparty direct contact until the specific match reaches the corresponding disclosure stage.
4. **Immutable Auditability:** Every authentication event, verification decision, inventory/requirement status change, match response, Stage 1 -> Stage 2 -> Stage 3 transition, and Stage 3 document download emits a durable audit record.

---

## 2. System Topology & Portals

```mermaid
flowchart TB
  subgraph Portals["Client Portals (Next.js 15)"]
    WEB["Port 3000 — apps/web (Public Agent Gateway & Auth)"]
    BIZ["Port 3001 — apps/business (Unified 8-Module Agent Workspace)"]
    ADM["Port 3002 — apps/admin (Super Admin Governance Control Tower)"]
  end

  subgraph CoreServices["Application Tier"]
    API["apps/api — NestJS 11 REST + Socket.IO (/api/v1 & /realtime)"]
    WRK["apps/worker — BullMQ Background Workers"]
  end

  subgraph DataTier["Infrastructure & Storage"]
    PG["PostgreSQL 18.6 + PostGIS 3.6 + pg_trgm"]
    RED["Redis 8.0.5 (noeviction: BullMQ, OTP, Throttling, Cache)"]
    SMTP["Nodemailer SMTP / Mailpit / Resend"]
    OBJ["Local Signed Storage or Cloudflare R2"]
  end

  WEB --> API
  BIZ --> API
  ADM --> API
  API --> PG
  API --> RED
  API --> OBJ
  API -->|Enqueue Jobs| RED
  RED -->|Consume Jobs| WRK
  WRK --> PG
  WRK --> SMTP
  API --> SMTP
```

---

## 3. Target Backend Domain Architecture (`apps/api`)

### 3.1 Phase-Aligned Modules
- **Shared Core Layer (`common/` + core modules):**
  - `AuthModule`: JWT access + rotating SHA-256 refresh sessions, TOTP 2FA, Email/Phone OTP, strict role/org permission guards, live DB/cache role resolution on every authenticated request.
  - `LocationsModule`: Cached `Country -> State -> City -> Locality` hierarchy + aliases + PostGIS coordinate validation helpers.
  - `OrganisationsModule`: Optional brokerage (`AGENCY`) grouping, branch structure, strict org-permission allowlists (`ORG_ALLOWED_PERMISSIONS`).
  - `StorageModule` & `DeliveryModule` (split from `IntegrationsModule`): Private/public signed uploads (`local` + R2), magic-byte validation, collaboration/stage-aware private file authorization, SMTP/SMS dispatch with HTTP timeouts.
  - `AuditModule`: General `AuditLog` + dedicated `DisclosureAuditEvent` persistence.
  - `RealtimeModule`: Socket.IO `/realtime` gateway validating live DB session/membership on handshake and emitting collaboration/disclosure/match alerts to authorized rooms only.
  - `HealthModule`: `/health/live` (`200`) and `/health/ready` (`503` when DB/Redis unavailable).
- **Phase 1 — Foundation (`AgentsModule`, `AdminAgentsModule`):**
  - Consolidated `AgentProfile` (RERA ID, certificate objectKey, verification state, service cities/localities, experience years, bio, agency affiliation, verification decision timestamp/reviewer).
  - Status gate (`PENDING_APPROVAL` -> `ACTIVE` / `VERIFIED` / `REJECTED` / `SUSPENDED`): only active/verified agents can access Stage 1 matching and submit live Sell Inventory / Buy Requirements.
  - Authenticated B2B `AgentNetworkDirectory` (excludes private phone/email and shows high-level verified profile badges only).
  - Notification preferences & in-app notifications center (`NotificationsModule`).
- **Phase 2 — Core Assets (`InventoryModule`, `RequirementsModule`, `AdminReviewModule`):**
  - **Sell Inventory:** Unified property intake replacing `PropertiesModule` + `B2bIntakeModule`, explicitly splitting general summary attributes (`PropertyInventory`) from restricted details (`PropertyConfidentialDetails` containing `addressLine`, `landmark`, `postalCode`, `latitude`, `longitude`, `geoPoint`, and private seller contact details).
  - **Buy Requirements:** Dedicated requirement intake with relational locality selections (`BuyerRequirementLocality`), budget bounds, size/bedroom targets, transaction purpose (`BUY`/`LEASE`/`RENT`), urgency, and `BuyerConfidentialDetails` (private client info).
  - Admin verification queues (`PENDING_REVIEW` -> `APPROVED` / `CHANGES_REQUESTED` / `REJECTED`) before inventory/requirements enter matching pools.
- **Phase 3 — Intelligence, Privacy & Collaboration (`MatchingModule`, `DisclosureModule`, `CollaborationsModule`, `MessagingModule`):**
  - **Matching Engine:** Runs deterministic + spatial-proximity scoring between `APPROVED + OPEN_FOR_MATCHING` Sell Inventory and Buy Requirements under admin-configured `priceTolerancePct` (`10–20%`), `areaTolerancePct`, and weights, serialized under PostgreSQL advisory lock (`pg_advisory_xact_lock`).
  - **Three-Stage Disclosure Engine:** Evaluates viewer access per match/collaboration and enforces confirmation gates + audit logging before unlocking progressive details.
  - **Collaboration & Messaging:** Room lifecycle (`SUGGESTED` -> `COLLABORATION_REQUESTED` -> `ACCEPTED` -> `STAGE_3_CONFIRMED` -> `ACTIVE_COORDINATION` -> `CLOSED_SUCCESS` / `CLOSED_FAILED` / `CANCELLED`), scoped real-time chat, activity confirmation notes, and clean reopen-on-failure back to `OPEN_FOR_MATCHING`.

---

## 4. Three-Stage Information Disclosure Architecture (Core Differentiator)

### 4.1 Stage State Machine

```mermaid
stateDiagram-v2
  [*] --> STAGE_1_DISCOVERY : "Match Created (SUGGESTED or REQUESTED)"
  STAGE_1_DISCOVERY --> REJECTED : "Either Agent Rejects / Expires"
  STAGE_1_DISCOVERY --> STAGE_2_MATCHED : "Counterparty Accepts Collaboration"
  STAGE_2_MATCHED --> CLOSED_OR_CANCELLED : "Agent Cancels Before Stage 3"
  STAGE_2_MATCHED --> STAGE_3_PENDING : "One Agent Requests Full Disclosure"
  STAGE_3_PENDING --> STAGE_3_FULL_DISCLOSURE : "Configured Gate Satisfied (Mutual / Admin / Verified Doc)"
  STAGE_3_FULL_DISCLOSURE --> COLLABORATION_COMPLETED : "Deal Marked Closed"
  STAGE_3_FULL_DISCLOSURE --> COLLABORATION_FAILED : "Marked Failed -> Auto-Reopen Inventory/Req"
```

### 4.2 Authoritative Field-Visibility Matrix

| Data Category | Stage 1: Before Match Acceptance | Stage 2: After Match Acceptance | Stage 3: After Further Confirmation | Never Disclosed Cross-Agent (Unless Explicit Consent) |
| :--- | :--- | :--- | :--- | :--- |
| **Inventory Identity** | Reference handle (`INV-XXXX`) + Match ID | Full listing title & Seller Agent reference | Full title, reference & dossier | Internal DB foreign keys of other matches |
| **Counterparty Agent Identity** | **Anonymized** (`Verified Partner • Brokerage City • RERA Verified Badge`) — no name/phone/email | **Unlocked:** Full Agent Name, Agency Name, RERA ID, Verified Phone & Business Email | Unlocked + full verification credentials | Account auth/2FA secrets |
| **Location & Map** | City, Locality / Micro-market zone **ONLY** (`approxLocationSummary`) | City, Locality, project/corridor type (still NO street address, NO map pin/coords) | **Unlocked:** Exact `addressLine`, `landmark`, `postalCode`, `latitude`, `longitude`, Leaflet map pin | Exact coords before Stage 3 (`null` in API JSON!) |
| **Financial / Budget** | Broad price/budget band (e.g., `₹1.10 Cr – ₹1.30 Cr`) + variance badge (`+8%`) | Exact asking price / buyer min-max budget & negotiability flag | Full exact financials & maintenance/deposit | Platform fee / internal admin notes |
| **Property Specs** | Property category, type, purpose, broad area band (`~1,500–1,800 sq.ft`), BHK count | **Unlocked:** Exact built-up/carpet/plot sq.ft, facing, floor, age, furnishing, amenities, approved non-sensitive photos | Complete specs + confidential structural/ownership highlights | Confidential unapproved drafts |
| **Documents & Media** | Clean summary count (e.g. `4 public photos verified`) | Approved non-identifying interior/spec photos | **Unlocked:** Time-limited signed URLs for confidential property docs (e.g. title summary, floor plan, RERA extract) | Cross-tenant objects or raw storage paths |
| **End-Client PII (`sellerName`/`Phone`, `buyerName`/`Phone`)** | Masked (`null`) | Masked (`null` — agents coordinate through Deal Chat & represent their respective clients) | Masked by default (or optional explicit client-visit coordination log only if enabled by platform rules) | Unsolicited cross-agent client harvesting |

### 4.3 Configurable Stage 3 Confirmation Mechanisms
Stored in `MatchingAndDisclosureConfig` (singleton/versioned admin config table) — **the default active rule must be explicitly confirmed by product ownership prior to Phase 3 implementation**:
1. **`MUTUAL_CONFIRMATION`:** Both Seller Agent and Buyer Agent must explicitly sign/click *"Confirm Client Readiness & Accept Non-Circumvention Undertaking"* inside the Stage 2 match room (`Matches` -> `/matches/[id]`). Both signatures are persisted with timestamps, user IDs, and IP metadata in `disclosure_grants`.
2. **`ADMIN_APPROVAL_REQUIRED`:** After mutual agent request, a Super Admin reviews collaboration validity in `:3002` and clicks *"Approve Stage 3 Disclosure"*.
3. **`DOCUMENT_PROOF_AND_MUTUAL`:** Requires agents to confirm client readiness AND attach a verified document proof (e.g., signed NDA / client inspection authorization uploaded to private storage and admin-checked or validated) before Stage 3 unlocks.

### 4.4 Stage 3 Unlock Sequence & Audit Enforcement

```mermaid
sequenceDiagram
  autonumber
  participant BA as "Buyer Agent (:3001)"
  participant API as "DisclosureController & Service"
  participant DB as "PostgreSQL (disclosure_grants + audit)"
  participant SA as "Seller Agent (:3001)"

  BA->>API: POST /collaborations/{id}/disclosure/confirm (Stage 3 Undertaking)
  API->>DB: Record buyerAgentConfirmedAt + write DisclosureAuditEvent (STAGE_3_REQUESTED)
  API-->>SA: Socket.IO notification ("Counterparty requested Stage 3 unlock")
  SA->>API: POST /collaborations/{id}/disclosure/confirm (Stage 3 Undertaking)
  API->>DB: Verify policy == MUTUAL_CONFIRMATION -> Update currentStage = STAGE_3_FULL_DISCLOSURE
  API->>DB: Insert DisclosureAuditEvent (STAGE_3_UNLOCKED)
  API-->>BA: Return unlocked Stage 3 DTO + time-limited doc tokens
  BA->>API: GET /collaborations/{id}/documents/{docId}/download
  API->>DB: Assert stage == STAGE_3_FULL_DISCLOSURE -> Log DOCUMENT_DOWNLOADED in DisclosureAuditEvent
  API-->>BA: Signed private download URL (max 120s TTL)
```

---

## 5. Deferred Modules (Phase 4+ Scope Boundary)

To keep Phases 1–3 focused, reliable, and bug-free, the following modules are **explicitly deferred** beyond Phase 3:
- **Phase 4 — Deal Execution & Financial Governance:** Advance payment proof uploads, sub-registrar registration scheduling/delay logs, commission split negotiation agreements (`65/35`, etc.), commission settlement bank verification, formal inter-agent poaching dispute adjudication.
- **Phase 5 — SaaS Monetization & Agent Academy:** Subscription plans, Razorpay/Cashfree billing, coupons, promoted/sponsored boosts, structured audio/video LMS training podcasts & mentorship 5-deal tracking.
