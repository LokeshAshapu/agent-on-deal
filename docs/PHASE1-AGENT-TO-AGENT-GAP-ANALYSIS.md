# AGENT ON DEAL (AOD) — Phase 1 Agent-to-Agent Scope Correction, Gap Analysis & Implementation Blueprint

**Document Date:** 2026-11-27  
**Supersedes Previous Customer-Facing Scope In:** `real-estate-platform-product-blueprint.docx`, prior prompt requirements covering public customer enquiries/requirements/appointments, and initial customer sections in `docs/PRD.md`, `docs/SRS.md`, and `docs/IMPLEMENTATION_STATUS.md`.  
**Non-Destructive Policy:** Existing working consumer (`B2C`), developer, agency, and property-management code, routes, Prisma models, and seeded data MUST NOT be destructively deleted. Out-of-scope B2C workflows are quarantined/de-prioritized cleanly for Phase 1 while preserving database and code compatibility for future phases.  
**Generation Gate (`<RULE[user_global]>`):** Sections 7 and 8 constitute the mandatory **Step 1 (Complete App Analysis)** and **Step 2 (Implementation Plan & Component Tree)**. No application UI, Prisma schema/migration, or NestJS feature code is generated until explicit confirmation (`"Proceed with generation"`).

---

## 1. Executive Summary — Phase 1 Scope Correction

In Phase 1, **AGENT ON DEAL (AOD)** operates exclusively as an **Agent-to-Agent (B2B) real-estate collaboration, verification, matching, and transaction-execution platform**:

- **Primary Actors:** Verified & onboarding real-estate agents (`AGENT` / `AGENCY` workspaces, senior mentors, RERA-certified & non-RERA onboarding tracks) plus `SUPER_ADMIN` / moderation / operations staff.
- **Core Value Loop:**
  1. Agents onboard through one of **three strict qualification tracks** (training modules/podcasts, assessments, RERA certification guidance & verification, rankings, and senior-agent mentorship).
  2. Verified/eligible agents submit **Property Sale/Lease Enquiries** (with seller details recorded internally without creating a customer account, property-type checklist, missing-document advisory/acquisition timeline, seller commission mandate + consent, and media/documents -> admin verification).
  3. Verified/eligible agents submit **Buyer/Tenant Requirements** (with buyer details recorded internally without creating a customer account, budget & specifications, buyer genuinity validation, buyer-side commission mandate + consent -> admin verification).
  4. An **Agent-to-Agent Matching Engine** pairs Agent A's verified property enquiry with Agent B's verified requirement using **admin-configurable 10%–20% price variation tolerances**, location/type/purpose/area compatibility, and availability status.
  5. Paired agents execute **Collaboration & Deal Closure** inside an authorized Deal Room (accept/reject collaboration, authorized messaging, negotiation terms log, respective client-coordination logs, agreed terms, advance payment proof & verification, registration date scheduling/delay tracking/completion, commission bank-transfer verification, commission split calculation, settlement, closed/failed states, rematching, agent replacement, and inter-agent complaints/disputes).

---

## 2. Explicit Out-of-Scope Catalog (Excluded From Phase 1 — Preserve Non-Destructively)

The following existing capabilities must **not** be expanded, prioritized, or required for Phase 1 acceptance, and existing customer-facing entrypoints on `:3000` must be deactivated/quarantined behind Phase 1 B2B navigation or feature gating without deleting working code:

| Excluded Phase 1 Workflow | Existing Codebase Locations (Keep Non-Destructively) | Phase 1 Handling Strategy |
| :--- | :--- | :--- |
| **Customer registration (`BUYER`, `TENANT`, `OWNER`, `INVESTOR`)** | `apps/web/src/app/auth/register/page.tsx` (lines 85–95 role options); `packages/validation/src/auth.ts` (`registerSchema.initialRoles`) | Restrict public UI role selector on `:3000/auth/register` to Agent / Agency tracks (keep backend enum values intact in Prisma; restrict self-registration allowlist in validation/policy as approved). |
| **Customer login redirects & Customer Dashboard (`/dashboard` favourites, saved searches, customer visits)** | `apps/web/src/app/dashboard/page.tsx`, `apps/api/src/modules/discovery/discovery.module.ts` (`/favourites/*`), `apps/api/src/modules/users/users.module.ts` (`/users/me/dashboard`) | Do not feature Customer Dashboard in `:3000` header navigation (`marketplace-chrome.tsx`); direct signed-in Agents from `:3000` to `:3001` Agent Portal (`apps/business`). |
| **Public customer property-enquiry submission & public callback/site-visit forms** | `apps/web/src/app/properties/[slug]/page.tsx` (`ENQUIRY`/`CALLBACK`/`SITE_VISIT` form), `apps/api/src/modules/crm/crm.module.ts` (`@Public() POST /api/v1/enquiries`), `apps/web/src/app/search/page.tsx` | Disable/hide public customer enquiry & site-visit CTA forms in `:3000` UI (replace with Agent Network / Onboarding CTA) and keep `POST /enquiries` flagged out-of-scope / protected by Phase 1 policy gate without deleting `CrmModule`. |
| **Public customer buyer/tenant requirement submission** | Conceptual conflict from `media_1795773179538_f07c60b5.docx` paragraphs 68–80 (`Customers can post enquiries for purchase/lease`) | **Never expose** public customer requirement forms; requirements exist **solely** inside authenticated Agent Portal (`:3001`) submitted by verified/eligible agents. |
| **Automatic customer-to-agent assignment, customer self-service, customer document collection, customer-agent reassignment & customer-facing deal UI** | Prior blueprint paragraphs 51–94 (`customer appointment`, `customer acknowledge`, `both parties acknowledge`) | Replace customer portals/approvals with **agent-recorded party validations, seller/buyer consent checklists, and agent-to-agent deal room**, leaving non-B2B project unit reservation (`POST /api/v1/units/reserve`, `ProjectsController`) dormant/out-of-scope. |
| **B2C Consumer Marketplace Discovery (`Buy`, `Rent`, `Home Services`, PM tenant portal)** | `apps/web/src/app/search`, `/locations`, `/projects`, `/services`, `/tools`, `apps/business/src/app/property-management`, `/developer` | Preserve existing routes non-destructively so nothing breaks, while re-centering `:3000` primary nav/hero on **AOD Agent-to-Agent Network Intro & Agent Registration/Login**, and gating or keeping `:3001` sidebar focused on Phase 1 Agent-to-Agent workflows (with Developer/PM/Billing intact as non-destructive secondary modules). |

---

## 3. Comprehensive Phase 1 Agent-to-Agent Gap Matrix

Baseline codebase facts come from the current repository inspection (`14` NestJS modules, `15` HTTP controllers, `140` HTTP endpoints, `99` Prisma models, `24` enums, `3` Next.js portals) and `docs/audit/BACKEND-AUDIT-REPORT.md` (`19` findings: `3` Critical, `9` High, `6` Medium, `1` Low).

| Domain | Phase 1 Requirement | Current Implementation Baseline | Gap Classification & Missing Components |
| :--- | :--- | :--- | :--- |
| **1. Agent Onboarding (3 Tracks) & RERA Rules** | Support 3 mandatory tracks: **(A)** New/inexperienced without RERA, **(B)** Experienced without RERA, **(C)** Experienced with RERA. Gate independent work behind RERA verification OR >=5 mentored/assisted deals (respecting applicable RERA rules). | `User`, `AgentProfile` (basic RERA/bio/city metadata), and `VerificationCase`/`VerificationDocument` exist. Registration (`apps/web/src/app/auth/register`) mixes `BUYER`/`TENANT`/`OWNER`/`INVESTOR` + `AGENT` without experience/RERA track selection or eligibility state machine. | **HIGH GAP (~15% exists):** Missing onboarding track enum & state machine, RERA-exemption/experience declaration, assisted-deal progress counter (`assistedDealsCount >= 5` or `reraVerified === true`), independent-work eligibility guard across enquiry/requirement/match actions, and Admin track/RERA review controls. |
| **2. Agent Training, Podcasts & Assessments** | AGENTS FACTORY NX / in-platform training flow: structured audio/video study modules/podcasts, post-module tests/assessments, score persistence, completion status, and automatic ranking assignment upon completion. | **0% implemented.** No training, lesson, podcast, media progress, quiz, question, attempt, or certification score models or UI exist. | **CRITICAL GAP (0% exists):** Need full training curriculum catalog (audio/video resources + downloadable study guides), module-by-module assessment engine (`TrainingModule`, `TrainingAssessment`, `AssessmentAttempt`), pass-threshold validation, and Super Admin CMS/curriculum manager. |
| **3. Agent Profiles, Rankings & Senior Mentorship** | Compute & display internal Agent Rankings from training/verification/performance; assign junior/unverified agents to eligible senior/RERA agents as Mentors; track assisted deals toward independent eligibility. | Basic `AgentProfile`, public `/agents` & `/agents/[slug]`, and `ProfessionalsModule` (`GET /professionals/agents`) exist. However, `AUD-009` shows `professionals.module.ts` exposes raw `email` and `phone` PII publicly, and zero mentorship or ranking computation exists. | **HIGH GAP (~10% exists):** Missing `MentorProfile` / `MentorshipAssignment` workflows, mentor approval/capacity limits, assisted-deal co-signoff flow where mentor supervises deals `1..5`, automated ranking score calculation & tiers, and PII scrubbing on agent directory APIs (`AUD-009`). |
| **4. Agent Property Enquiry (Sale / Lease)** | Authenticated eligible agent submits property for Sale or Lease: **seller contact details (stored internally — NO customer login created)**, property details, **property-type-specific verification checklist**, missing-document guidance & timeline tracking, **seller commission mandate & consent confirmation**, photos/docs upload -> Admin verification -> eligible for matching. | `PropertiesModule` (`Property`, `PropertyListing`, `PropertyMedia`, `PropertyDocument`, `PropertyStatusHistory`) covers property metadata, local/R2 private uploads, and moderation statuses (`DRAFT -> SUBMITTED -> UNDER_REVIEW -> APPROVED/PUBLISHED`). `AUD-002` reveals critical private document IDOR via unbound `objectKey`. | **HIGH GAP (~40% reusable):** Missing structured **Seller Party Record** (name, phone, WhatsApp, email stored strictly inside private B2B scope, separate from `User` accounts), **Property-Type Verification Checklist** (per Residential/Commercial/Plot/Industrial matrix + missing-doc acquisition timelines), **Commission Mandate & Consent record** (timestamp, percentage/terms, uploaded/acknowledged proof), B2B readiness state (`VERIFIED_FOR_MATCHING`), and fix for `AUD-002` `objectKey` prefix binding. |
| **5. Agent Buyer / Tenant Requirement** | Authenticated eligible agent submits buyer/tenant requirement (Purchase or Lease): **buyer details (NO customer login created)**, preferred locations/types/budget/size/specs, **buyer genuinity validation checklist**, **buyer commission mandate & consent confirmation** -> verification -> eligible for matching. | **0% implemented.** `SavedSearch` is consumer search alerts; `Lead` (`CrmModule`) represents inbound B2C property enquiries. **No `BuyerRequirement` model, service, API, or portal UI exists.** | **CRITICAL GAP (0% exists):** Need dedicated `BuyerRequirement` module (`BuyerParty` private contact without user account, budget min/max, acceptable property types/localities, urgency, genuinity validation checklist & notes, buyer-side commission mandate + consent proof, Admin verification lifecycle). |
| **6. Configurable Agent Matching Engine (`10–20%`)** | Match verified Property Enquiries (Agent A) with verified Buyer/Tenant Requirements (Agent B) using purpose (`SALE`/`LEASE`), property type, city/localities, price vs budget within **admin-configurable 10%–20% variation tolerance**, area/specs, verification status, and availability. Explain match score, matching reasons, and differences strictly to authorized agents/admins. | **0% implemented.** `SearchModule` only searches public listings via SQL/PostGIS filters; zero property-to-requirement cross-matching or configurable tolerance rules exist. | **CRITICAL GAP (0% exists):** Need `MatchingConfig` (admin-tunable `priceTolerancePercent` bounded `[10, 20]` or configurable range, area tolerance, weights), deterministic + BullMQ async matching service generating `PropertyRequirementMatch` rows (`score`, `matchReasonsJson`, `varianceSummaryJson`, status), authorized agent views (masking raw seller/buyer direct PII prior to collaboration acceptance!), and manual/re-run matching triggers. |
| **7. Collaboration, Deal Room, Advance, Registration & Commission Settlement** | End-to-end inter-agent deal workflow: Match notifications -> accept/reject collaboration -> authorized chat -> negotiation terms log -> client coordination records -> agreed deal terms -> advance payment proof & verification -> registration date proposal, delay-reason tracking & completion -> commission bank-transfer verification -> commission split calculation -> settlement -> closed deal; plus failed deals, failure reasons, reopening property/requirement, rematching, agent replacement, and collaboration history. | `Conversation`/`Message` and `RealtimeGateway` exist (`CrmModule`/`RealtimeModule`). `CommercialModule` handles SaaS subscriptions/Razorpay webhooks (`AUD-005` race bug), **not** inter-agent real-estate deal escrow/commission settlements or registration milestones. | **CRITICAL GAP (5% chat primitive only):** Need comprehensive `CollaborationDeal` state machine & Deal Room module covering: invitation accept/reject, authorized deal chat (reusing/linking `Conversation`), `DealNegotiationTerm`, `AdvancePaymentRecord` (receipt upload + Admin/counterparty verification), `RegistrationMilestone` (proposed date, delay reasons, completion proof), `CommissionSettlement` (seller/buyer commission bank transfer proof, split calculation, payout ledger), Deal Failure (`CLOSED_FAILED`, reason codes, auto-reopen property/requirement for rematch), and Agent Replacement workflow. |
| **8. Inter-Agent Complaints & Disputes** | Dedicated inter-agent dispute/complaint reporting (Poaching, misrepresentation, commission evasion, non-cooperation, fake genuinity/checklist) with Admin investigation & resolution tied to deal/agent ranking. | `Report` and `Dispute` models exist in `schema.prisma` (`OperationsModule`), primarily tied to listings/bookings with limited validation (`AUD-006`) and missing user-side ticket listing (`AUD-016`). | **MEDIUM GAP (~25% exists):** Extend `Dispute` / add `AgentComplaint` link to `CollaborationDeal` & `MatchId`, add Agent Portal dispute filing/evidence upload UI, Admin adjudication actions, and linkage to agent ranking/suspension policies. |
| **9. Portal Alignment (`:3000`, `:3001`, `:3002`)** | `:3000` Public Intro + Agent Registration/Login (no customer enquiry); `:3001` Agent Portal (full Phase 1 B2B workspace); `:3002` Super Admin Portal (onboarding/training/RERA/ranking/mentorship, verification, matching config, deals/payments/commissions, disputes, audits). | `:3000` is B2C marketplace + customer dashboard + public enquiry form. `:3001` allows any logged-in user (no strict Agent/B2B role gate, 2FA prompt missing per `AUD-011`) and only covers Inventory/CRM/Agency/Dev/PM/Billing. `:3002` has Admin Billing `500` bug (`AUD-006`) and 2FA lockout (`AUD-011`) and lacks Phase 1 B2B queues. | **HIGH GAP:** Re-focus `:3000` UI cleanly on Agent Network Intro + Agent Registration/Login; add strict B2B/Agent gate + TOTP 2FA challenge & full 10-section Agent Workspace in `:3001`; upgrade `:3002` Admin Portal with Agent Onboarding/Training/RERA/Mentorship, Property & Requirement Verification, Matching Settings & Match Monitor, Deal/Commission Oversight, and Inter-Agent Disputes. |
| **10. Security Audit Prerequisites (`AUD-001`–`AUD-019`)** | Strict RBAC isolation, private seller/buyer/property document security, redacted OTP/reset logs, Zod validation on all routes, reliable BullMQ async matching/notifications, and 2FA portal login parity. | `19` verified audit findings documented in `docs/audit/BACKEND-AUDIT-REPORT.md` (notably `AUD-001` Critical RBAC escalation, `AUD-002` Critical private doc IDOR, `AUD-003` Critical OTP/reset plaintext exposure, `AUD-004` fallback secrets, `AUD-006` unvalidated `@Body()` routes, `AUD-009` Agent PII exposure, `AUD-011` Admin/Business 2FA & `totpSecretEncrypted` leak, `AUD-012` unconnected BullMQ). | **PREREQUISITE BLOCKER:** Remediate `AUD-001`–`AUD-004`, `AUD-006`, `AUD-009`, `AUD-011`, `AUD-012` **before or alongside** Phase 1 Agent-to-Agent generation so confidential seller/buyer records, private mandates, and inter-agent deals cannot be compromised. |

---

## 4. Target Phase 1 Agent-to-Agent End-to-End Business Rules & State Machines

### 4.1 Agent Onboarding & Independent-Work Eligibility State Machine
1. Agent registers (`:3000/auth/register` or Agent invite) choosing one of **3 Onboarding Tracks**:
   - `NEW_NO_RERA`: No prior experience, no RERA registration.
   - `EXPERIENCED_NO_RERA`: Experienced agent, RERA pending/not yet obtained.
   - `EXPERIENCED_RERA`: Experienced agent holding RERA registration (`reraNumber` + certificate document).
2. **Training & Assessment Gate (All Tracks):**
   - Agent completes assigned curriculum modules (audio/video study materials + RERA certification guide where non-RERA) and passes post-module assessments.
   - Completing all required modules computes the agent's initial **Ranking Score & Tier** (`trainingScore`, assessment pass rate, verification completeness) and advances training status -> `COMPLETED`.
3. **Independent Work Eligibility Rule (Respecting RERA & Track Rules):**
   - `EXPERIENCED_RERA`: Eligible for **independent deal work** once Training = `COMPLETED` AND RERA verification (`VerificationCase`) = `APPROVED` (`eligibleForIndependentWork = true`).
   - `NEW_NO_RERA` & `EXPERIENCED_NO_RERA`: Once Training = `COMPLETED`, agent enters **Mentored Practice** (`MENTORSHIP_REQUIRED`) paired with a Super-Admin-approved Senior Agent Mentor. Independent deal eligibility unlocks only when `(assistedDealsCount >= 5) OR (reraVerified === true)` — plus configurable Super Admin / legal compliance toggle (`requireReraEvenAfterAssistedDeals` default configurable to honor regional RERA rules). Until eligible, submissions/collaborations either carry mandatory Mentor Supervision co-signoff or restrict independent deal closure per track policy.

### 4.2 Agent Property Enquiry vs Buyer Requirement Privacy Boundary
- **No Seller/Buyer User Accounts in Phase 1:** Seller contact details (name, phone, WhatsApp, optional email, commission mandate acknowledgment) and Buyer contact details (name, phone, WhatsApp, optional email, genuinity validation notes, commission mandate acknowledgment) live in dedicated private party records attached to `PropertyListing`/`PropertyEnquiryMeta` and `BuyerRequirement`, **never** generating public customer `User` logins.
- **Need-to-Know PII Visibility Rule:**
  - Before collaboration acceptance (`MatchStatus = SUGGESTED`), matched agents see **property/requirement specs, locality, compatibility score/reasons, variance %, and counterparty agent profile/ranking**, while **direct seller/buyer phone/WhatsApp/address remains redacted/hidden**.
  - Upon collaboration acceptance, counterparty agents collaborate directly inside the Deal Room; seller/buyer party details remain scoped strictly to the owning agent (never transferred across to unsolicited agents, protecting against poaching) unless explicitly shared in a coordinated milestone. Super Admin retains full read/audit visibility.

### 4.3 Matching Tolerance & Status Transitions
- **Admin Configurable Setting:** `priceToleranceMinPct` / `priceToleranceMaxPct` / default `priceTolerancePct` bounded `[10, 20]` (default e.g. `15%`, configurable `10%–20%`), plus `areaTolerancePct`, `locationMatchMode`, and `minCompatibilityScore`.
- **Match Calculation:**
  - Hard eligibility: Property Enquiry `verificationStatus === 'APPROVED'` AND `availabilityStatus === 'OPEN_FOR_MATCHING'`; Buyer Requirement `verificationStatus === 'APPROVED'` AND `availabilityStatus === 'OPEN_FOR_MATCHING'`; matching `purpose` (`SALE`/`PURCHASE` vs `LEASE`/`RENT`), compatible `propertyType`, overlapping locality/city, and `abs(propertyPrice - buyerBudget) / buyerBudget <= configuredTolerance`.
  - Match output persists `compatibilityScore` (`0–100`), `matchingReasons` (structured bullets: exact locality, price delta %, size match, purpose match), and `differences` (e.g. `+12.5% above target budget`, `-1 bedroom`).

### 4.4 Deal Lifecycle & Failure/Replacement Recovery
- `MATCH_SUGGESTED` -> Counterparty Agent actions: `ACCEPT_COLLABORATION` / `REJECT_COLLABORATION` (rejection records reason, frees queue).
- Both accepted -> `COLLABORATION_ACTIVE` -> `NEGOTIATION` (upload/record T&C, party meeting logs) -> `TERMS_AGREED`.
- `ADVANCE_PENDING` -> Upload advance payment proof & proposed registration date -> Admin/mutual verification -> `REGISTRATION_SCHEDULED` (supports `DELAYED` with mandatory delay reason logging) -> `REGISTERED`.
- `COMMISSION_PENDING` -> Upload seller-side & buyer-side commission bank-transfer proofs -> Admin verification -> automatic commission split computation -> `SETTLEMENT_PENDING` -> `DEAL_CLOSED` (triggers assisted deal increment if mentored + ranking recalculation!).
- At any pre-closure failure point -> `DEAL_FAILED` (mandatory failure category & detailed reason) -> Admin/System reopens `Property` and/or `BuyerRequirement` (`OPEN_FOR_MATCHING`) and optionally handles **Agent Replacement** (if one party/side requests reassignment with logged reason, detaches conflicted match while preserving full audit/collaboration history) and re-runs fresh matching.

---

## 5. Three-Portal Target Scope (Phase 1 B2B Alignment)

| Portal | Port | Phase 1 Target Role & Experience | What Is Kept / Quarantined |
| :--- | :--- | :--- | :--- |
| **Public Showcase & Agent Gateway (`apps/web`)** | `:3000` | Clean editorial introduction to **AGENT ON DEAL**'s B2B Agent-to-Agent ecosystem: how AOD + Training/RERA + Verified Matching + Commission Protection works, **3-track Agent Registration**, **Agent Login / Email OTP**, Agent Network & RERA Credibility overview. | **Quarantined from nav/CTAs:** Customer registration options (`BUYER`/`TENANT`/`OWNER`), `/dashboard` customer tabs, public customer enquiry/callback/visit forms on `/properties/[slug]`. Existing routes remain non-destructively preserved in filesystem unless flagged. |
| **Agent Portal (`apps/business`)** | `:3001` | **Primary Phase 1 Operating Workspace** (`AGENT`, `AGENCY` roles + 2FA support): Dashboard Overview, Onboarding Track & Eligibility tracker, Training Library (Audio/Video Podcasts) & Assessments, RERA Verification & Rank Profile, Mentorship & Assisted Deals (`x/5`), Property Enquiries (Sale/Lease + Property Checklist + Seller Mandate), Buyer/Tenant Requirements (Genuinity + Buyer Mandate), Compatible Matches Explorer, Active Collaborations & Deal Room (Chat, Negotiation Terms, Advance Payment, Registration, Commission Split/Settlement), Failure/Replacement/Complaints, Notifications & Reports. | Existing `/listings`, `/crm`, `/agency`, `/developer`, `/property-management`, `/billing` remain non-destructively; `/listings` and `/agency` integrate cleanly with Property Enquiries & Agent Teams, while `/developer` and `/property-management` remain secondary non-Phase-1 workspaces. |
| **Super Admin Portal (`apps/admin`)** | `:3002` | **Platform Control Tower** (`SUPER_ADMIN`, `MODERATION_STAFF`, `SUPPORT_ADMIN` + 2FA support): Operations Overview, Agent Onboarding / Training / RERA / Rankings / Mentorship Management, Property Enquiry & Verification Queue, Buyer Requirement Verification Queue, Matching Engine Config (`10%–20%` tolerance) & Match Review, Deal Closure / Advance Payment / Registration / Commission Verification & Settlement Console, Inter-Agent Complaints & Disputes, Audit Logs & System Settings. | Existing `/moderation`, `/verification`, `/users`, `/cms`, `/billing`, `/support`, `/security` preserved and extended (with `AUD-006` Admin Billing `500` fix and `AUD-011` 2FA UI fix applied). |

---

## 6. Prerequisite Security & Stability Fixes (`docs/audit/BACKEND-AUDIT-REPORT.md`)

Phase 1 implementation MUST bundle the critical security/data-integrity fixes uncovered in the audit alongside new B2B modules:
1. **`AUD-001` (Critical):** Restrict self-service `POST /organisations` permission grants, validate member permissions via allowlist (`org:*`, `listing:*`, `crm:*`, never `admin:*` or `verification:*`), and add `@RequirePlatformRole()` guards on Admin/Moderation endpoints.
2. **`AUD-002` (Critical):** Enforce strict storage prefix ownership when attaching private documents (`listings/<listingId>/...`, `verification/<caseId>/...`, `deals/<dealId>/...`).
3. **`AUD-003` (Critical) & `AUD-004` (High):** Redact/hash reset tokens and OTPs before `communication_events` persistence, block `GET /admin/communications` outside dev/test, and fail-fast on missing production secrets (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `TOTP_ENCRYPTION_KEY`, `STORAGE_SIGNING_SECRET`).
4. **`AUD-006` (High):** Apply `ZodValidationPipe` and `ParseUUIDPipe` systematically across all endpoints (including every new Phase 1 B2B endpoint) and fix Admin `/billing` `500` mismatch.
5. **`AUD-009` (High):** Strip raw `email`/`phone` PII from public agent directory responses; enforce granular RBAC across workspace actions.
6. **`AUD-011` (High):** Fix `totpSecretEncrypted` exposure in `GET /auth/me` & `OrganisationsService`, and add TOTP 2FA input in `:3001` and `:3002` login gates.
7. **`AUD-012` (High):** Wire `@aod/api` -> BullMQ queue producers (`notifications-dispatch`, plus new `agent-matching` / `training-scoring`) with retry/backoff & `fetch()` timeouts.

---

## 7. `<RULE[user_global]>` STEP 1 — COMPLETE APP ANALYSIS (BEFORE CODE GENERATION)

### 7.1 Design System Blueprint
Inspection of `packages/design-system/src/{tokens.ts,brand.css,tailwind.preset.ts}`, `apps/*/src/app/globals.css`, and `packages/ui/src/`:
- **Color Tokens & WCAG AAA Palette:**
  - Brand Primary / Danger Accent: `#DC2626` (`--color-brand-red`)
  - WCAG AAA Interactive Red (white text on red): `#991B1B` (`--color-brand-deep-red`), hover `#7F1D1D` (`buttonVariants.primary`)
  - Charcoal / Editorial Dark Surfaces: `#101010` (`--color-brand-black`), `#181818` (`--color-brand-surface`, used for dark sidebar), `#222222` (elevated dark card/border)
  - Light Canvas & Cards: `#FFFFFF` (surfaces), `#F7F7F8` (`--color-brand-light-bg` app backdrop), `#E5E5E5` (`1px` subtle card/input borders)
  - Text Hierarchy: `#101010` (primary headings & body on light), `#525252` (`aaaMutedText`, passes WCAG AAA contrast on `#FFFFFF` and `#F7F7F8`)
  - Semantic Status Tones (`Badge` & KPI accents): Success `#16A34A` / `#14532D`, Warning `#F59E0B`, Info `#2563EB` / `#1E40AF`, Neutral `#F7F7F8` / `#525252`
- **Typography Scale:** `--font-sans` (`Inter`), `--font-display` (`Manrope`), bold/extrabold tracked headers (`tracking-tight`), compact `text-xs` / `text-sm` operational data density in tables/cards, tabular numbers for financials, budgets, tolerances, and commission splits.
- **Spacing & Surface Radii:** `SPAClNG_TOKENS` (`xs: 0.25rem` through `3xl: 4rem`), `rounded-2xl` main cards/KPIs, `rounded-xl` secondary blocks/nav pills, `rounded-lg` inputs/buttons (`h-10` standard, `h-9` `sm`, `h-12` `lg`), thin `1px solid #E5E5E5` borders and clean whitespace rather than heavy drop shadows.
- **Reusable Component Primitives (`@aod/ui`):** `Button` / `buttonVariants`, `SegmentedTabs`, `Label`, `Input`, `Textarea`, `Select`, `Badge`, `Card` (+ `CardHeader`/`CardTitle`/`CardDescription`/`CardContent`/`CardFooter`), `Skeleton`, `BrandLogo`, `KpiMetricCard`, `DataTable`, `MediaUploadDropzone`, `EmptyState`, `WorkspaceSidebarShell` (`lg:grid-cols-[260px_minmax(0,1fr)]`, fixed `#181818` left sidebar, mobile slide drawer, sticky white top bar, fluid `<main>` container).

### 7.2 Layout & Structure Mapping
1. **Public Marketplace (`apps/web`, `:3000`):**
   - `MarketplaceHeader` + Hero + Network Explainer sections in `apps/web/src/app/page.tsx` + `/auth/register` + `/auth/login`.
   - Integration plan: Reframe `:3000` header navigation and homepage sections around **AOD Agent-to-Agent Network** (Onboarding 3 Tracks, Training/RERA Pathway, Verified Collaboration & Commission Safety, Agent Registration CTA, Agent Login CTA -> redirects authenticated Agents cleanly to `:3001` Portal), while hiding/disabling customer registration roles, `/dashboard` customer link, and public property enquiry/callback forms cleanly.
2. **Agent Portal (`apps/business`, `:3001`):**
   - Root layout wraps `BusinessAuthGate` (`apps/business/src/components/business-shell.tsx`) -> `WorkspaceSidebarShell` (`260px` dark `#181818` sidebar on `lg+`, sticky top bar with active role/track/eligibility badge + notification bell + mobile drawer, `<main className="p-4 sm:p-6 lg:p-8">` fluid content canvas).
   - Integration plan: Add Phase 1 Agent-to-Agent navigation groups (`Command Center`, `Onboarding & Training`, `RERA & Mentorship`, `Property Enquiries`, `Buyer Requirements`, `Match Explorer`, `Deal Rooms`, `Settlements & Disputes`) cleanly above/alongside existing secondary routes (`/agency`, `/billing`, `/developer`, `/property-management`), upgrade `BusinessAuthGate` to enforce B2B Agent/Business role checks + optional TOTP 2FA verification.
3. **Super Admin Portal (`apps/admin`, `:3002`):**
   - `AdminAuthGate` (`ADMIN_ALLOWED_ROLES = ['SUPER_ADMIN', 'SUPPORT_ADMIN', 'MODERATION_STAFF']`) -> `WorkspaceSidebarShell` (`#181818` sidebar + sticky top bar + fluid `<main>`).
   - Integration plan: Extend sidebar & routes cleanly for `Agents & Onboarding` (track/training/RERA/ranking/mentorship), `Enquiries & Requirements` (verification checklists & buyer genuinity review), `Matching Engine` (`10%–20%` tolerance controls & match oversight), `Deals & Settlements` (advance payment verification, registration delays/completion, commission bank-transfer & split settlement), `Inter-Agent Disputes`, plus repaired `/billing` (`AUD-006`) and 2FA login support (`AUD-011`).

### 7.3 State & Logic Flows
- **Client State & Auth Stores:**
  - `apps/web/src/lib/store.ts` (`useMarketplaceStore`, `apiClient`), `apps/business/src/lib/store.ts` (`useBusinessStore`, `businessApi`), `apps/admin/src/lib/store.ts` (`useAdminStore`, `adminApi`) — Zustand persisted sessions holding `accessToken`, `user` (with `roles`, `permissions`, `organisations`, plus proposed `agentOnboardingStatus`, `onboardingTrack`, `eligibleForIndependentWork`, `rankingTier`), and automatic refresh-cookie rotation on `401`.
  - `@tanstack/react-query` manages server state (`['biz-agent-onboarding']`, `['biz-training-modules']`, `['biz-property-enquiries']`, `['biz-requirements']`, `['biz-matches']`, `['biz-deals']`, `['admin-matching-config']`, etc.) with targeted cache invalidation after mutations.
- **Realtime Flow:**
  - `BusinessAuthGate` connects Socket.IO (`/realtime`) authenticated via JWT (`AUD-014` token freshness/re-auth aligned) and listens for Phase 1 B2B events: `agent.track_updated`, `training.completed`, `rera.verified`, `match.created`, `collaboration.requested`, `collaboration.accepted`, `deal.milestone_updated`, `deal.message`, `settlement.updated`, `complaint.updated`, triggering real-time notification badges and React Query invalidations.
- **Authorization & PII Flow:**
  - All B2B routes verify JWT -> Active Session -> Agent Track Eligibility (where required for independent actions vs mentored submissions) -> Record Ownership or Counterparty Match Participation -> Audit Log emission.

---

## 8. `<RULE[user_global]>` STEP 2 — ARCHITECTURAL IMPLEMENTATION PLAN & COMPONENT TREE

> **STOP GATE:** Per `<RULE[user_global]>`, this architectural plan and component tree are presented **for your confirmation**. No frontend, backend, or Prisma code will be generated until you explicitly reply **"Proceed with generation"**.

### 8.1 Visual Breakdown (CSS Grid / Flexbox, Fluid Spacing, Micro-Interactions & WCAG AAA)
- **Layout Architecture:**
  - Maintain the unified `WorkspaceSidebarShell` CSS Grid (`grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)]`) on `:3001` and `:3002` with zero horizontal overflow (`min-w-0`), sticky top header (`h-16`), generous card gutters (`gap-6`, `p-6`), and responsive flex/grid stat strips (`grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4`).
  - Multi-step Wizards (Agent Onboarding Track selection, Property Enquiry + Checklist + Seller Mandate, Buyer Requirement + Genuinity + Buyer Mandate) use a two-column split grid on desktop (`grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-6`): left fluid form step card, right sticky live progress / compliance checklist / eligibility summary card.
  - **Match Explorer (`:3001/matches`):** Clean CSS Grid (`grid-cols-1 xl:grid-cols-2 gap-5`) of match cards featuring a **Compatibility Header Bar** (`88% Match` badge + variance pill `+8.4% vs Budget`), **Side-by-Side Comparison Grid** (`grid-cols-2` Property Enquiry vs Buyer Requirement key metrics), explicit **"Why It Matched" (`matchingReasons`)** vs **"Key Differences" (`differences`)** pills, masked party privacy badge, and instant `Request Collaboration` / `Pass` actions.
  - **Collaboration Deal Room (`:3001/deals/[id]`):** Desktop 2-panel CSS Grid (`grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] gap-6`): left column houses a **7-Stage Vertical Deal Stepper** (Collaboration -> Negotiation Terms -> Client Coordination -> Advance Payment -> Registration -> Commission Verification & Settlement -> Closed/Failed), interactive forms, and document proof uploader (`MediaUploadDropzone`); right column houses the **Counterparty Agent Card + Authorized Deal Chat Thread + Financial Commission Split Breakdown Card**.
- **Micro-Interactions & Accessibility (WCAG AAA):**
  - High-contrast text (`#101010` primary, `#525252` secondary on `#FFFFFF`/`#F7F7F8`), interactive red buttons `#991B1B` (`>7:1` contrast with `#FFFFFF` text), explicit `focus-visible:ring-2 focus-visible:ring-[#101010] focus-visible:ring-offset-2`, `aria-current="step"` on stepper stages, keyboard-accessible tabs (`SegmentedTabs`) and accordion/modals, `aria-live="polite"` status banners on submission/verification state changes, and subtle `transition-colors duration-150` hover states without jarring motion.

### 8.2 Frontend Component Tree (Modular Atomic Architecture)

```text
packages/ui/src/ (Shared Additive B2B Primitives — No Breaking Changes to Existing Exports)
├── atoms/
│   ├── step-progress-pill.tsx          # WCAG AAA accessible numbered wizard/milestone step pill
│   ├── score-meter-bar.tsx             # Match compatibility & training score horizontal progress bar
│   └── status-timeline-dot.tsx         # Semantic state dot (Verified, Mentored, Delayed, Closed, Failed)
├── molecules/
│   ├── verification-checklist-panel.tsx# Reusable property/genuinity checklist item + doc status row
│   ├── mandate-consent-box.tsx         # Commission mandate terms + explicit consent checkbox + timestamp
│   ├── agent-badge-card.tsx            # Compact agent profile + RERA badge + Ranking tier + Assisted count
│   └── variance-diff-list.tsx          # Matching reasons (green checks) vs differences (amber deltas)
└── organisms/
    └── deal-milestone-stepper.tsx      # 7-stage collapsible/vertical milestone shell for Deal Room

apps/web/src/ (Port 3000 — Quarantined Public Showcase + Agent Registration/Login)
├── components/
│   └── marketplace-chrome.tsx          # [MODIFY] Update Phase 1 nav to AOD Overview / Agent Network / Register / Login; hide Customer Dashboard link
├── app/
│   ├── page.tsx                        # [MODIFY] Reframe Hero & Sections on B2B Agent-to-Agent Network + 3 Onboarding Tracks + Agent CTA (preserve data safety)
│   ├── auth/register/page.tsx          # [MODIFY] Restrict self-signup options to Agent Onboarding Tracks (Track A/B/C) + RERA fields
│   └── properties/[slug]/page.tsx      # [MODIFY] Phase 1 notice replacing public customer ENQUIRY/CALLBACK/SITE_VISIT form cleanly

apps/business/src/ (Port 3001 — Primary Phase 1 Agent Portal)
├── components/
│   ├── business-shell.tsx              # [MODIFY] Strict B2B role gate, 2FA login step (AUD-011), Phase 1 B2B sidebar nav, new B2B Socket.IO events
│   ├── onboarding/
│   │   ├── track-selector-banner.tsx   # Track A (New no-RERA) / Track B (Exp no-RERA) / Track C (Exp RERA) progress card
│   │   ├── podcast-player-card.tsx     # Audio/video study material player + completion tracker
│   │   ├── assessment-quiz-panel.tsx   # Post-module timed/scored assessment runner
│   │   └── mentorship-tracker-card.tsx # Assigned senior mentor + 0/5 assisted deals -> independent unlock meter
│   ├── enquiries/
│   │   ├── property-enquiry-wizard.tsx # Seller contact (no customer acct) + specs + property-type checklist + Seller mandate
│   │   └── missing-docs-tracker.tsx    # Checklist missing-doc guidance + acquisition timeline dates
│   ├── requirements/
│   │   └── requirement-wizard.tsx      # Buyer contact (no customer acct) + budget/locality specs + genuinity checklist + Buyer mandate
│   ├── matching/
│   │   ├── match-comparison-card.tsx   # Property vs Requirement card, score meter, tolerance delta, masked PII notice
│   │   └── collaboration-action-bar.tsx# Accept / Reject (with reason) / Request Replacement actions
│   └── deals/
│       ├── deal-room-layout.tsx        # 2-panel CSS Grid Deal Room shell
│       ├── deal-chat-panel.tsx         # Authorized counterparty agent messaging
│       ├── negotiation-log-panel.tsx   # Negotiation terms, party coordination meeting log & agreed terms
│       ├── advance-payment-panel.tsx   # Advance payment upload + proposed registration date + verification state
│       ├── registration-panel.tsx      # Registration date, delay reason logger & completion proof
│       ├── commission-split-panel.tsx  # Commission bank-transfer proof + split ledger + settlement status
│       └── deal-failure-modal.tsx      # Failure reasons, reopen property/requirement, rematch & complaint trigger
└── app/
    ├── page.tsx                        # [MODIFY] Agent Command Center (Eligibility, Onboarding, Verified Enquiries/Reqs, Matches, Active Deals)
    ├── onboarding/page.tsx             # [NEW] 3-Track Onboarding, RERA Guidance, Training Podcasts & Assessments
    ├── mentorship/page.tsx             # [NEW] Senior Mentor Assignment, Assisted Deals Log & Ranking Breakdown
    ├── enquiries/page.tsx              # [NEW] Agent Property Enquiries (Sale/Lease), Checklists & Seller Mandates
    ├── requirements/page.tsx           # [NEW] Agent Buyer/Tenant Requirements, Genuinity & Buyer Mandates
    ├── matches/page.tsx                # [NEW] Compatible Match Explorer & Collaboration Requests
    ├── deals/page.tsx                  # [NEW] Active/Closed/Failed Deals Pipeline
    ├── deals/[id]/page.tsx             # [NEW] Full 7-Stage Collaborative Deal Room
    └── disputes/page.tsx               # [NEW] Inter-Agent Complaints & Dispute Resolution

apps/admin/src/ (Port 3002 — Phase 1 Super Admin Control Tower)
├── components/
│   ├── admin-shell.tsx                 # [MODIFY] Phase 1 B2B Admin nav groups + 2FA login challenge (AUD-011)
│   └── b2b/
│       ├── matching-tolerance-form.tsx # Admin config panel for 10%–20% price tolerance & scoring weights
│       └── settlement-ledger-drawer.tsx# Verify advance/commission bank proofs & approve splits
└── app/
    ├── page.tsx                        # [MODIFY] Phase 1 Agent/Enquiry/Requirement/Match/Deal KPIs
    ├── agents/page.tsx                 # [NEW] Agent Track Approval, Training/Assessment Manager, RERA Verification, Rankings & Mentorship Assignments
    ├── enquiries-review/page.tsx       # [NEW] Agent Property Enquiry Checklist & Seller Mandate Verification Queue
    ├── requirements-review/page.tsx    # [NEW] Buyer Requirement Genuinity & Mandate Verification Queue
    ├── matching/page.tsx               # [NEW] Matching Tolerance Settings (`10%–20%`) & Match Health Monitor
    ├── deals/page.tsx                  # [NEW] Active Deal Oversight, Advance/Registration Verification, Commission Settlement & Failed Deal Reopening
    └── billing/page.tsx                # [MODIFY] Fix AUD-006 enum mismatch alongside commission oversight link
```

### 8.3 Planned Backend Architecture (Additive Prisma Models & NestJS Modules — Pending Approval)
All additions extend `apps/api/prisma/schema.prisma` **additively** via non-destructive migrations without altering/dropping existing seeded tables:
- **Agent Onboarding, Training & Mentorship (`apps/api/src/modules/agent-onboarding/`):**
  - Models: `AgentOnboardingRecord` (`track`: `NEW_NO_RERA | EXPERIENCED_NO_RERA | EXPERIENCED_RERA`, `trainingStatus`, `reraVerificationStatus`, `assistedDealsCount`, `independentWorkEligible`, `rankingScore`, `rankingTier`), `TrainingModule` (audio/video URL, duration, track applicability), `TrainingProgress`, `TrainingAssessment`, `AssessmentAttempt`, `MentorshipAssignment` (`mentorUserId`, `menteeUserId`, `status`), `AssistedDealRecord`.
- **Agent Property Enquiries & Buyer Requirements (`apps/api/src/modules/b2b-intake/` or extending `properties` + new `requirements` module):**
  - Seller Party & Checklist extensions on `PropertyListing` / `AgentPropertyEnquiry` (`sellerName`, `sellerPhone`, `sellerWhatsapp`, `sellerMandateAccepted`, `sellerMandateConsentAt`, `sellerMandateProofKey`, `checklistStatus`, `missingDocumentsJson`, `documentAcquisitionTimelineJson`, `matchingAvailability`).
  - New `BuyerRequirement` model (`agentUserId`, `purpose`: `SALE | LEASE`, `propertyCategory`, `propertyType`, `cityId`, `localityIdsJson`, `budgetMin`, `budgetMax`, `currency`, `minAreaSqFt`, `maxAreaSqFt`, `bedrooms`, `specsJson`, `buyerName`, `buyerPhone`, `buyerWhatsapp`, `buyerGenuinityStatus`, `buyerGenuinityNotes`, `buyerMandateAccepted`, `buyerMandateConsentAt`, `verificationStatus`, `availabilityStatus`).
- **Matching Engine (`apps/api/src/modules/matching/` + BullMQ `'agent-matching'` worker):**
  - Models: `MatchingSettings` (`priceTolerancePct` constrained `10..20`, `areaTolerancePct`, `weightsJson`, updatedBy Admin audit), `AgentMatch` (`propertyListingId`, `buyerRequirementId`, `propertyAgentId`, `requirementAgentId`, `compatibilityScore`, `priceVariancePct`, `matchingReasonsJson`, `differencesJson`, `status`, `rejectedReason`).
- **Deal Collaboration, Registration & Commission Settlement (`apps/api/src/modules/deals/`):**
  - Models: `DealCollaboration`, `DealNegotiationLog`, `DealMeetingCoordination`, `DealAdvancePayment`, `DealRegistrationMilestone` (`proposedDate`, `actualDate`, `delayReasonsJson`, `status`), `DealCommissionSettlement` (`sellerCommissionAmount`, `buyerCommissionAmount`, `agentSplitConfigJson`, `sellerBankTransferRef`, `buyerBankTransferRef`, `verifiedByAdminId`, `settlementStatus`), `DealFailureRecord`, `AgentComplaint` (or extended `Dispute` linked to `DealCollaboration`).

---

## 9. Phase 1 QA & E2E Acceptance Criteria (Post-Generation)
Once generated and approved, automated Playwright & Jest/Supertest E2E suites will target **exclusively** Phase 1 Agent-to-Agent journeys:
1. **Track A Onboarding (`NEW_NO_RERA`):** Agent registers -> completes training podcasts/modules + passes assessments -> receives initial ranking -> restricted from independent deal closure until assigned Mentor assists 5 deals OR RERA certificate is verified by Super Admin.
2. **Track B (`EXPERIENCED_NO_RERA`) & Track C (`EXPERIENCED_RERA`):** Track C passes training + Admin approves RERA -> immediately unlocked (`eligibleForIndependentWork = true`).
3. **Agent-to-Agent Intake Verification:** Agent A creates Property Enquiry (seller contact without customer user account + property checklist + seller mandate -> Admin verifies). Agent B creates Buyer Requirement (buyer contact without customer user account + genuinity validation + buyer mandate -> Admin verifies).
4. **Configurable Matching (`10%–20%`):** Admin sets price tolerance (`e.g. 15%`), system matches Agent A property with Agent B requirement within tolerance and excludes out-of-tolerance pairs, surfacing compatibility score, reasons, differences, and masked seller/buyer contact.
5. **Collaboration -> Deal Closure & Commission Settlement:** Agents accept collaboration -> message in Deal Room -> log negotiation & coordination -> agree terms -> upload/verify advance payment -> propose/complete registration (and verify delay reason flow) -> verify bank-transfer commissions -> compute splits -> close deal (plus negative E2E path: fail deal -> reopen property/requirement -> rematch -> file inter-agent complaint).
6. **Out-of-Scope Quarantine & Security Regression:** Confirm `:3000` has no public customer enquiry/requirement creation CTA, private seller/buyer docs reject unauthorized cross-agent access (`AUD-002` fix), and no privilege escalation (`AUD-001` fix).

---

## 10. Decisions Requested Before Generation
Please review and confirm **Step 1 & Step 2** above (reply **"Proceed with generation"** to authorize code/schema work), along with any preference on these 3 open business parameters:
1. **Default RERA Legal Rule:** Should `NEW_NO_RERA` / `EXPERIENCED_NO_RERA` unlock independent work automatically after `5` mentored assisted deals even before RERA upload (as stated in `>=5 deals or RERA registration whichever is earlier`), or should RERA certificate always be mandatory for final deal closure while mentorship allows deal participation?
2. **Commission Split Ratio:** Should default Deal Commission Split be configurable globally by Super Admin (e.g., `Property Agent % / Requirement Agent % / AOD Platform Fee %` default `40 / 40 / 20` or `50 / 50` gross pre-platform fee) with per-deal override during negotiation?
3. **Existing B2C Routes (`/search`, `/properties/[slug]`, `/dashboard` on `:3000`):** Confirm whether you want them kept reachable directly with a `"Phase 1 Agent-Only Mode"` notice replacing public customer enquiry forms (recommended non-destructive approach), or strictly redirected to `:3000` / `:3001`.
