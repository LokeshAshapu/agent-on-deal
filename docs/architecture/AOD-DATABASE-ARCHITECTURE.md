# AGENT ON DEAL (AOD) — Target Database Architecture & 119-Table Disposition Matrix

**Database Engine:** PostgreSQL 18.6 + PostGIS 3.6 + `pg_trgm`  
**Core Design Goal:** Replace 117 fragmented application tables with a cohesive, normalized, privacy-isolated B2B schema where **confidential addresses, coordinates, client phones, and private documents live in physically separated tables (`PropertyConfidentialDetails`, `BuyerConfidentialDetails`)** so Stage 1 and Stage 2 queries never risk accidental PII serialization.

---

## 1. Core Entity Relationship Model (Phases 1–3)

```mermaid
erDiagram
  users ||--o| credentials : "has password hash"
  users ||--o{ sessions : "has refresh sessions"
  users ||--o| agent_profiles : "unified agent profile"
  users ||--o{ user_roles : "has global roles"
  users ||--o{ organisation_members : "optional agency membership"
  organisations ||--o{ organisation_members : "employs agents"
  countries ||--o{ states : contains
  states ||--o{ cities : contains
  cities ||--o{ localities : contains

  users ||--o{ property_inventories : "submits as Seller Agent"
  property_inventories ||--|| property_confidential_details : "isolates exact address coords seller PII"
  property_inventories ||--o{ property_inventory_media : "photos & brochures"
  property_inventories ||--o{ property_inventory_documents : "confidential Stage 3 docs"
  localities ||--o{ property_inventories : "approximate locality"

  users ||--o{ buyer_requirements : "submits as Buyer Agent"
  buyer_requirements ||--|| buyer_confidential_details : "isolates buyer PII"
  buyer_requirements ||--o{ buyer_requirement_localities : "preferred localities"
  localities ||--o{ buyer_requirement_localities : "referenced target"

  property_inventories ||--o{ property_matches : "matched sell side"
  buyer_requirements ||--o{ property_matches : "matched buy side"
  property_matches ||--o| collaboration_rooms : "opens after accept"
  collaboration_rooms ||--|| disclosure_grants : "tracks Stage 1 2 3 gates"
  collaboration_rooms ||--o{ disclosure_audit_events : "immutable disclosure log"
  collaboration_rooms ||--o{ agent_messages : "direct room chat"
```

---

## 2. Target Phase-by-Phase Table Definitions

### 2.1 Phase 1 Tables — Identity, Unified Agent Profile, Agencies, Locations & Governance

1. **Identity & RBAC (Retained & Simplified):**
   - `users` (`id`, `email`, `phone`, `fullName`, `slug`, `status` [`PENDING_APPROVAL | ACTIVE | SUSPENDED | DEACTIVATED`], `emailVerified`, `phoneVerified`, `twoFactorEnabled`, `totpSecretEncrypted`, `lastLoginAt`, `deletedAt`)
   - `credentials` (`userId`, `passwordHash`, `emailVerificationTokenHash`, `passwordResetTokenHash`, `passwordResetExpiresAt`)
   - `sessions` (`id`, `userId`, `refreshTokenHash`, `familyId`, `userAgent`, `ipAddress`, `expiresAt`, `revokedAt`) — `familyId` enables refresh-reuse session-family revocation!
   - `roles` (`SUPER_ADMIN`, `SUPPORT_ADMIN`, `MODERATION_STAFF`, `AGENCY_OWNER`, `AGENCY_MANAGER`, `AGENT`) + `permissions` + `role_permissions` + `user_roles`
   - `organisations` (`id`, `name`, `slug`, `type` = `AGENCY`, `reraNumber`, `gstNumber`, `cityId`, `verificationStatus`, `deletedAt`) + `organisation_members` + `branches` (strictly agency teams; no Developer/PM types)
2. **Consolidated `agent_profiles` (Replaces dual `user_profiles` + `agent_onboarding_profiles`):**
   - `userId` (unique FK -> `users`)
   - `avatarUrl`, `bio`, `cityId` (primary base city FK -> `cities`)
   - `experienceYears` (Int), `languages` (`text[]`), `specialisations` (`text[]`), `serviceCityIds` -> normalized into join table **`agent_service_areas`** (`agentProfileId`, `cityId`, `localityId?`)
   - `reraRegistrationNumber`, `reraStateCode`, `reraCertificateObjectKey`, `reraCertificateFileName`
   - `verificationStatus` (`UNVERIFIED | PENDING | UNDER_REVIEW | VERIFIED | REJECTED`), `verifiedAt`, `reviewerUserId` (FK -> `users`), `reviewNotes`
   - `isActiveForNetwork` (Boolean — Super Admin approval switch allowing inventory/requirement & matching participation)
3. **Reference Taxonomy & Cross-Cutting (Retained):**
   - `countries`, `states`, `cities`, `localities`, `location_aliases`, `property_types`, `amenities`
   - `verification_cases`, `verification_documents`
   - `notifications`, `notification_preferences`, `audit_logs`, `communication_events` (non-sensitive metadata in prod; OTP/tokens always redacted), `system_settings`

### 2.2 Phase 2 Tables — Sell Inventory & Buy Requirements (Privacy-Isolated)

1. **`property_inventories` (Stage 1/Stage 2 Safe Public/Partner Core — NO exact address or lat/lng):**
   - `id`, `referenceCode` (e.g. `INV-BLR-1001`, unique), `agentUserId` (FK -> `users`), `organisationId` (nullable FK -> `organisations`)
   - `title`, `summaryDescription` (scrubbed of street numbers/phone numbers before moderation approval)
   - `purpose` (`SALE | RESALE | LEASE | RENT`), `category` (`RESIDENTIAL | COMMERCIAL`), `propertyTypeId` / `propertyTypeCode`
   - `cityId` (FK -> `cities`), `localityId` (FK -> `localities`), `microMarketZone` (approx area descriptor)
   - `askingPrice` (Decimal(16,2)), `priceBandMin` / `priceBandMax` (Decimal, computed for Stage 1 broad display), `priceNegotiable` (Boolean), `currency`
   - `bedrooms`, `bathrooms`, `balconies`, `builtUpAreaSqFt`, `carpetAreaSqFt`, `plotAreaSqFt`, `areaBandLabel` (e.g. `"1,500–1,800 sq.ft"` for Stage 1!)
   - `facing`, `furnishing`, `constructionStatus`, `propertyAgeYears`, `floorNumber`, `totalFloors`, `reraNumber`
   - `nearbyConnectivitySummary` (`String` — high-level transit/corridor connectivity approved for Stage 2, stripped of exact street address)
   - `verificationStatus` (`DRAFT | PENDING_REVIEW | CHANGES_REQUESTED | VERIFIED | REJECTED`)
   - `availabilityStatus` (`OPEN_FOR_MATCHING | PAUSED | IN_ACTIVE_COLLABORATION | SOLD | UNAVAILABLE | INACTIVE | ARCHIVED`)
   - `verifiedAt`, `verifiedByUserId`, `reviewNotes`, `expiresAt`, `deletedAt`
   - **Indexes:** `[cityId, localityId, purpose, propertyTypeCode, verificationStatus, availabilityStatus]`, `[agentUserId, availabilityStatus]`
2. **`property_confidential_details` (Stage 3 & Owning-Agent Only — 1:1 with `property_inventories`):**
   - `propertyInventoryId` (PK/FK `ON DELETE CASCADE`)
   - `exactAddressLine`, `buildingOrSocietyName`, `landmark`, `postalCode`, `exactConnectivityDistances` (JSONB of exact station/landmark distances reserved for Stage 3)
   - `latitude` (`Double Precision`), `longitude` (`Double Precision`)
   - `geoPoint` (`geography(Point, 4326)`) — synchronized via DB trigger + indexed with **`GIST ("geoPoint")`** (fixing the `Seq Scan` cast issue from `SearchModule`!)
   - `sellerContactName`, `sellerContactPhone`, `sellerContactEmail`, `sellerMandateNotes`, `privateInspectionNotes`
   - **Rule:** Never `include`d in Stage 1 or Stage 2 Prisma queries! Only selected by `InventoryService.getOwn` (owning agent), `AdminService`, or `DisclosureService` when `disclosureStage === 'STAGE_3_FULL_DISCLOSURE'`.
3. **`property_inventory_media` & `property_inventory_documents`:**
   - Media adds `visibilityStage` (`STAGE_1_PREVIEW | STAGE_2_APPROVED | STAGE_3_CONFIDENTIAL`), `objectKey`, `mimeType`, `isCover`.
   - Documents add `docType` (`TITLE_SUMMARY | FLOOR_PLAN | RERA_CERT | MANDATE | TAX_RECEIPT`), `isConfidential` (`default true`), `objectKey`, `checksumSha256`. Downloads verify caller is owning agent, Super Admin, or has `STAGE_3_FULL_DISCLOSURE` grant!
4. **`buyer_requirements` (Stage 1/2 Safe Core) + `buyer_confidential_details` + `buyer_requirement_localities`:**
   - `buyer_requirements`: `id`, `referenceCode` (`REQ-BLR-1001`), `agentUserId` (FK), `organisationId`, `purpose`, `category`, `preferredPropertyTypes` (`PropertyTypeCode[]`), `preferredFacing` (`FacingDirection[]`), `cityId` (FK), `budgetMin`, `budgetMax`, `currency`, `minAreaSqFt`, `maxAreaSqFt`, `minBedrooms`, `furnishingPref`, `urgencyLevel`, `requirementsSummary`, `additionalPreferencesJson`, `verificationStatus`, `availabilityStatus` (`OPEN_FOR_MATCHING | PAUSED | CLOSED | INACTIVE | ARCHIVED`), `verifiedByUserId`, `expiresAt`, `deletedAt`.
   - `buyer_requirement_localities`: composite PK `(requirementId, localityId)` with FKs + `ON DELETE CASCADE` (fixes missing FK on `preferredLocalityIds` array!).
   - `buyer_confidential_details`: `requirementId`, `buyerContactName`, `buyerContactPhone`, `buyerContactEmail`, `fundingReadinessNote` (strictly private to originating Buyer Agent & Admin).

### 2.3 Phase 3 Tables — Matching, Collaborations, Three-Stage Disclosure & Audit

1. **`matching_configs` (Replaces `matching_platform_configs` + Disclosure Policy):**
   - `id`, `priceTolerancePct` (Int CHECK `>= 10 AND <= 20`, default `15`), `areaTolerancePct` (Int, default `15`), `minCompatibilityScore` (Int, default `55`), `maxDistanceKm` (Double, default `5.0`)
   - **`stage3ConfirmationMode`** (`MUTUAL_CONFIRMATION | ADMIN_APPROVAL_REQUIRED | DOCUMENT_PROOF_AND_MUTUAL`, configurable before Phase 3 rollout)
   - **`stage3DocDownloadTtlSeconds`** (Int, default `120`)
   - `isActive`, `updatedByUserId`
2. **`property_matches`:**
   - `id`, `inventoryId` (FK), `requirementId` (FK), `sellerAgentUserId` (FK), `buyerAgentUserId` (FK)
   - `compatibilityScore`, `priceVariancePct`, `areaVariancePct`, `distanceKm`, `matchingReasonsJson`, `differencesJson`
   - `status` (`SUGGESTED | COLLABORATION_REQUESTED | ACCEPTED | REJECTED | EXPIRED | SUPERSEDED`)
   - `requestedByUserId`, `rejectedByUserId`, `rejectionReason`, `expiresAt` (`DateTime` — enforced by `apps/worker` match-expiry sweep)
   - Unique index on `(inventoryId, requirementId)`
3. **`collaboration_rooms` (1:1 on accepted `property_matches`):**
   - `id`, `collaborationCode` (`COL-2026-0001`, unique), `matchId` (unique FK), `inventoryId`, `requirementId`, `sellerAgentUserId`, `buyerAgentUserId`
   - `status` (`STAGE_2_ACTIVE | STAGE_3_PENDING | STAGE_3_UNLOCKED | COMPLETED | FAILED | CANCELLED`)
   - `failureCategory`, `failureReason`, `reopenedInventoryAt`, `reopenedRequirementAt`, `closedAt`
4. **`disclosure_grants` (1:1 with `collaboration_rooms`, Authoritative State Gate):**
   - `id`, `collaborationId` (unique FK)
   - `currentStage` (`STAGE_1_DISCOVERY | STAGE_2_MATCHED | STAGE_3_FULL_DISCLOSURE`, default `STAGE_2_MATCHED` upon room creation)
   - `stage2UnlockedAt` (timestamp of match acceptance)
   - `sellerAgentStage3ConfirmedAt`, `sellerAgentStage3Ip`, `sellerUndertakingText`
   - `buyerAgentStage3ConfirmedAt`, `buyerAgentStage3Ip`, `buyerUndertakingText`
   - `stage3DocumentProofObjectKey`, `stage3DocumentProofVerifiedAt`
   - `adminStage3ApprovedByUserId`, `adminStage3ApprovedAt`, `adminStage3Notes`
   - `stage3UnlockedAt`, `revokedAt`, `revokedByUserId`, `revokedReason`
5. **`disclosure_audit_events` (Append-Only Immutable Compliance Log):**
   - `id`, `collaborationId`, `matchId`, `inventoryId`, `actorUserId`, `targetStage` (`STAGE_1 | STAGE_2 | STAGE_3`), `eventType` (`MATCH_STAGE1_VIEWED | COLLABORATION_STAGE2_UNLOCKED | STAGE3_AGENT_CONFIRMED | STAGE3_ADMIN_APPROVED | STAGE3_UNLOCKED | CONFIDENTIAL_ADDRESS_VIEWED | CONFIDENTIAL_DOC_SIGNED | DISCLOSURE_REVOKED`), `fieldsDisclosedJson`, `documentId`, `ipAddress`, `userAgent`, `createdAt`
6. **`agent_conversations` & `agent_messages`:** Scoped 1:1 to `collaborationId`; no generic public/B2C CRM leads.

---

## 3. Complete Disposition Matrix of All 119 Current PostgreSQL Tables

Every single table verified via `pg_tables` (`inspect-db.js`) is mapped below with its live row count (`2026-11-27`) and exact migration disposition:

| Table Group | Exact Table Name(s) & Current Live Row Count | Disposition in Clean AOD Schema |
| :--- | :--- | :--- |
| **PostgreSQL / Prisma System (2)** | `_prisma_migrations` (`4`), `spatial_ref_sys` (`8500`) | **Retain** (Managed by Prisma & PostGIS) |
| **Core Identity, RBAC & Agencies (11)** | `users` (`14`), `credentials` (`14`), `sessions` (`319`), `roles` (`17`), `permissions` (`27`), `role_permissions` (`93`), `user_roles` (`18`), `organisations` (`3`), `organisation_members` (`4`), `branches` (`1`), `teams` (`0`), `team_members` (`0`) *(Note: 12 tables listed)* | **Retain / Prune Roles:** Preserve accounts, credentials, sessions & agency orgs; filter B2C/PM/Dev roles & migrate `teams` only if needed for multi-agent agencies. |
| **Locations & Property Types (9)** | `countries` (`2`), `states` (`4`), `cities` (`4`), `localities` (`5`), `location_aliases` (`4`), `neighbourhoods` (`0`), `postal_codes` (`0`), `property_types` (`17`), `amenities` (`10`) | **Retain** (`neighbourhoods`/`postal_codes` optional/retain empty; all geo lookup taxonomy preserved verbatim). |
| **Audit, Comms, Notifications & Verification (7)** | `audit_logs` (`438`), `communication_events` (`60`), `notifications` (`3`), `notification_preferences` (`14`), `verification_cases` (`1`), `verification_documents` (`0`), `support_tickets` (`1`) | **Retain / Harden** (redact sensitive tokens in `communication_events`, keep audit/notification history). |
| **Profile & Onboarding Consolidation (5)** | `user_profiles` (`14`), `agent_onboarding_profiles` (`2`), `training_modules` (`3`), `training_progress` (`0`), `assessment_attempts` (`0`), `mentorship_assignments` (`0`), `assisted_deal_records` (`0`) *(7 tables)* | **Consolidate `user_profiles` + `agent_onboarding_profiles` -> `agent_profiles`**; **Defer to Phase 4+ Archive** (`training_modules`, `training_progress`, `assessment_attempts`, `mentorship_assignments`, `assisted_deal_records`). |
| **Sell Inventory & Media Consolidation (8)** | `properties` (`6`), `property_listings` (`6`), `property_media` (`6`), `property_documents` (`2`), `property_amenities` (`30`), `property_features` (`0`), `property_ownership_records` (`0`), `property_status_history` (`6`) | **Migrate & Consolidate** into `property_inventories` + `property_confidential_details` + `property_inventory_media` + `property_inventory_documents` + `property_inventory_history` (setting `hideExactAddress = true` / Stage 3 protected). |
| **Buy Requirements & Matching Config (3)** | `buyer_requirements` (`0`), `matching_platform_configs` (`1`), `agent_property_enquiries` (`0`), `agent_matches` (`0`) *(4 tables)* | **Migrate & Rebuild** -> `buyer_requirements` + `buyer_confidential_details` + `buyer_requirement_localities`, `matching_configs` (add Stage 3 policy), `property_matches`. |
| **Phase 1 Deal Financial Bloat (8)** | `deal_collaborations` (`0`), `deal_activity_entries` (`0`), `deal_advance_payments` (`0`), `deal_registration_milestones` (`0`), `deal_commission_split_agreements` (`0`), `deal_commission_settlements` (`0`), `deal_failure_records` (`0`), `agent_complaints` (`0`) | **Replace / Defer:** Phase 3 introduces lightweight `collaboration_rooms`, `disclosure_grants`, `disclosure_audit_events`; financial payment/settlement/complaint tables archived for Phase 4+. |
| **B2C Discovery & Consumer CRM (16)** | `favourites` (`2`), `saved_searches` (`0`), `comparisons` (`0`), `recently_viewed` (`1`), `enquiries` (`4`), `leads` (`4`), `lead_assignments` (`0`), `lead_notes` (`1`), `lead_tasks` (`1`), `follow_ups` (`0`), `site_visits` (`1`), `conversations` (`4`), `messages` (`5`), `reviews` (`0`), `reports` (`0`), `disputes` (`0`) | **Archive in `legacy` Schema / Drop After Confirmation:** Move existing `4` leads/`4` enquiries/`1` site_visit cleanly to read-only archive schema (or preserve during migration period); replace `conversations`/`messages` with `agent_conversations`/`agent_messages`. |
| **Developer ERP (12)** | `developers` (`1`), `projects` (`1`), `project_phases` (`1`), `buildings` (`1`), `floors` (`1`), `unit_types` (`1`), `floor_plans` (`0`), `units` (`4`), `unit_status_history` (`1`), `reservation_records` (`1`), `project_media` (`0`), `channel_partners` (`1`), `channel_partner_referrals` (`0`) *(13 tables)* | **Archive in `legacy` Schema / Remove After Confirmation** (outside AOD B2B core). |
| **Property Management ERP (9)** | `managed_properties` (`1`), `rental_agreements` (`1`), `rent_schedules` (`2`), `rent_payment_records` (`1`), `vendors` (`1`), `maintenance_requests` (`1`), `work_orders` (`1`), `property_inspections` (`0`), `owner_statements` (`1`) | **Archive in `legacy` Schema / Remove After Confirmation** (outside AOD B2B core). |
| **Home Services, Commercial Billing & Misc CMS (22)** | `service_categories` (`2`), `service_providers` (`2`), `service_enquiries` (`0`), `subscription_plans` (`5`), `subscriptions` (`12`), `entitlements` (`6`), `listing_credits` (`2`), `promotion_credits` (`2`), `coupons` (`0`), `invoices` (`11`), `payments` (`0`), `refunds` (`0`), `campaigns` (`0`), `advertisements` (`0`), `cms_pages` (`0`), `cms_sections` (`1`), `blog_posts` (`1`), `faq_items` (`3`), `testimonials` (`2`), `seo_metadata` (`0`), `integration_settings` (`0`), `analytics_events` (`0`), `jurisdiction_stamp_duty_rules` (`2`), `moderation_records` (`0`) *(24 tables)* | **Defer Billing (`subscription_*`, `invoices`, `payments`, `coupons`) + Archive CMS/Home Services/StampDuty** in `legacy` schema; keep `integration_settings` & `faq_items` if needed for `:3000` Agent Intro FAQ. *(Grand total verified across all 9 groups: 2 + 12 + 9 + 7 + 7 + 8 + 4 + 8 + 16 + 13 + 9 + 24 = **119 tables**.)* |
