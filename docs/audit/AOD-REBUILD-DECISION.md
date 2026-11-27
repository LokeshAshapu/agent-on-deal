# AGENT ON DEAL (AOD) — Clean Rebuild vs Refactor Decision & Disposition Blueprint

**Decision Date:** 2026-11-27  
**Benchmark Document:** [AOD-COMPLETE-PROJECT-AUDIT.md](file:///d:/real-estate%20poject/docs/audit/AOD-COMPLETE-PROJECT-AUDIT.md)  
**Policy:** Zero files or DB tables are deleted by this document. Every file/module removal or quarantine requires explicit user confirmation after reviewing this decision and executing pre-rebuild Git + database backups.

---

## 1. Strategic Options Evaluated

| Option | Description | Pros | Cons / Risks | Verdict |
| :--- | :--- | :--- | :--- | :---: |
| **Option A: Patch In-Place** | Keep all 117 app tables, 18 API modules, 3 portals, and dual `Properties` + `B2bIntake` pipelines; bolt Three-Stage Disclosure onto `PropertyListing` / `AgentMatch` / `DealCollaboration` and hide extra UI links. | Minimal initial diff; avoids refactoring existing tests immediately. | Retains ~85 unrelated B2C/PM/Developer/LMS/Settlement tables in PostgreSQL; preserves two conflicting Sell Inventory tables; forces maintainers & AI agents to constantly guard against B2C leaks (`PropertiesModule` public coordinates, `@Public()` agents/projects endpoints); UI remains cognitively bloated; high ongoing defect rate. | **REJECTED** |
| **Option B: Clean Core Rebuild Inside Existing Monorepo (RECOMMENDED)** | Keep the battle-tested monorepo tooling, infra, `@aod/design-system`, `@aod/ui` primitives, `@aod/api-client`, `AuthModule`, `RbacAndOrgGuard`, `LocationsModule`, `IntegrationsModule` (storage/email), `AuditModule`, `RealtimeModule`, and `apps/worker` skeleton; cleanly rebuild the core AOD schema, domain modules (`Agents`, `Inventory`, `Requirements`, `Matching`, `Disclosure`, `Collaborations`, `Admin`), and 3 focused portal UIs in Phases 1–3; archive/quarantine legacy non-AOD modules and preserve all valid seeded accounts/locations/audit data. | Preserves ~58% weighted engineering investment (auth, 2FA, RBAC, PostGIS, R2/local signed storage, Mailpit/SMTP, tokens/UI primitives, Playwright/Jest harness); eliminates all ~85 confusing tables & dual inventory conflicts; delivers true DB-enforced **Three-Stage Information Disclosure** and unified dual-role Agent UX cleanly; lowest total time-to-production risk. | Requires structured schema/data migration (`AOD-DATA-PRESERVATION-PLAN.md`) and refactoring Playwright E2E/unit specs from B2C/LMS flows to clarified Phases 1–3 flows. | **RECOMMENDED** |
| **Option C: Fresh Parallel Clean Repo (`v2` repo)** | Scaffold a brand-new repository from scratch and cherry-pick files manually. | Zero legacy clutter on day one. | Duplicates Dockerfiles, `Caddyfile`, Mailpit/WSL scripts, ESLint/TS/pnpm monorepo wiring, `tsconfig`, Next standalone config, and design tokens (~2–3 weeks pure boilerplate work), and disconnects from the live seeded PostgreSQL database unless rebuilt manually. | **REJECTED** |
| **Option D: Full Rewrite From Zero** | Rewrite auth, JWT, 2FA, OTP, signed storage, PostGIS migrations, and UI component library from scratch. | Pure greenfield aesthetics. | Re-introduces solved security risks (password hashing, refresh token rotation, magic-byte file checks, HMAC signatures, PostGIS triggers, WCAG AA/AAA tokens) and wastes months of verified foundation engineering. | **REJECTED** |

---

## 2. Quantified Reusability Estimate (~58% Overall Effort Reusable)

*Note: Percentage reflects reasoned engineering-effort reuse weighted across repository subsystems verified in [AOD-COMPLETE-PROJECT-AUDIT.md](file:///d:/real-estate%20poject/docs/audit/AOD-COMPLETE-PROJECT-AUDIT.md):*

| Architectural Layer | Estimated Reuse % | Weight in Total System | Key Reusable Assets | What Changes / Is Replaced |
| :--- | :---: | :---: | :--- | :--- |
| **Monorepo Tooling, QA Harness & Infra Foundation** | **80%** | 20% | `pnpm-workspace.yaml`, `tsconfig.base.json`, `playwright.config.ts`, `axe-core` gate, ESLint/Next configs, `scripts/dev-*.ps1`, `Caddyfile`, Docker skeletons, `postgis-indexes.sql` trigger mechanics | Fix `docker-compose.prod.yml` egress network, `redis.conf` `noeviction`, Docker `--frozen-lockfile`, runtime `zod` advisory, initialize `.git`. |
| **Design System, UI Primitives & Client SDK** | **75%** | 20% | `@aod/design-system` (`tokens.ts`, `brand.css`, currency/area formatters), `@aod/api-client` (token refresh + Socket helper), `@aod/ui` (`Button`, `Input`, `Select`, `DataTable`, `KpiMetricCard`, `WorkspaceSidebarShell`, `MediaUploadDropzone`, `PrivateFileUploader`, `BrandLogo`, `Badge`, `Card`, `StepProgressPill`, `VarianceDiffList`, `InteractiveMapCanvas`) | Remove/quarantine B2C `PropertyCard` consumer toggles, `InvestmentCalculatorsSuite`, and Phase-1 LMS `AgentEligibilityMatrixCard`; add Stage 1/2/3 Disclosure badges & blurred/locked map & spec views. |
| **Backend Cross-Cutting Platform Modules** | **65%** | 25% | `AuthModule` (bcrypt, JWT+session table checks, TOTP AES-GCM 2FA, Email/Phone OTP, reset password), `RbacAndOrgGuard`, `OrganisationsModule` (agency workspace), `LocationsModule`, `IntegrationsModule` (local/R2 HMAC presign + magic bytes + Nodemailer SMTP/Mailpit), `AuditModule`, `RealtimeModule`, `ZodValidationPipe`, `Envelope`/`Secrets` | Enforce live/cached role refresh, atomic refresh-token replay revocation, `/health/ready` `503` check, BullMQ worker retries/DLQ, remove B2C/SaaS payment webhooks from active core. |
| **Core B2B Business Domain (`apps/api` + `prisma` + `worker`)** | **20%** | 25% | Matching tolerance math concepts (`packages/config/agent-matching.js` + `pg_advisory_xact_lock`), location taxonomy (`countries`/`states`/`cities`/`localities`/`property_types`), base `Property`/`PropertyMedia`/`PropertyDocument` media patterns | Replace `PropertiesModule` + `B2bIntakeModule` + `MatchingModule` + `DealsModule` + `AgentOnboardingModule` + B2C/ERP modules with unified Phase 1–3 modules + **Three-Stage Disclosure Engine & `PropertyConfidentialDetails`**. |
| **Three Next.js Portals (`web`, `business`, `admin`)** | **35%** | 10% | Favicons/SVG icons, Tailwind CSS v4 setup, React Query + Zustand auth/refresh shells (`AdminAuthGate`, `BusinessAuthGate` 2FA), auth sub-pages (`/login`, `/forgot-password`, `/reset-password`, `/verify-email`) | Cleanly rebuild `:3000` (remove consumer UI), consolidate `:3001` into the 8-tab Agent Workspace, streamline `:3002` Admin into focused Phase 1–3 approval & disclosure queues. |
| **Weighted Total Platform Reuse** | **~58%** | **100%** | — | **Keep & harden platform foundation; cleanly rebuild the domain core & portals.** |

---

## 3. Target Disposition Map (Retain vs Rebuild vs Defer vs Legacy/Remove)

### 3.1 Retain (Minor Hardening Only)
- `packages/design-system/*`, `packages/api-client/*` (add HTTP `204` guard), `packages/config/*` (prune/refactor `agent-matching.js` into backend service).
- `apps/api/src/common/*` (`auth.decorators.ts`, `auth.guards.ts`, `audit.module.ts`, `secrets.ts`, `envelope.ts`, `zod-validation.pipe.ts`, `prisma/*`, `redis/*`).
- `apps/api/src/modules/auth/*`, `locations/*`, `integrations/*` (storage + SMTP/Mailpit + OTP delivery; split payment webhooks into deferred billing module), `realtime/*`.
- Core `@aod/ui` atoms/molecules (`button`, `inputs`, `primitives`, `segmented-tabs`, `brand`, `data-table`, `kpi-card`, `media-uploader`, `workspace-shell`, `map-canvas`).
- `apps/web` favicons, icons, providers, `/auth/login`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/verify-email`.

### 3.2 Cleanly Rebuild Inside Monorepo
- **Database Core Schema:** Consolidate into focused Phase 1–3 tables (`AgentProfile`, `PropertyInventory`, `PropertyConfidentialDetails`, `BuyerRequirement`, `BuyerConfidentialDetails`, `PropertyMatch`, `CollaborationRoom`, `DisclosureGrant`, `DisclosureAuditEvent`, `AgentConversation`, `AgentMessage`, `SystemConfig`).
- **Backend Domain Modules:**
  - `AgentsModule` (replaces consumer `UsersModule` + bloated `ProfessionalsModule` directory)
  - `InventoryModule` (replaces dual `PropertiesModule` + `B2bIntakeModule` sell-side flows)
  - `RequirementsModule` (replaces B2B `B2bIntakeModule` requirement flow with normalized localities)
  - `MatchingModule` + `DisclosureModule` + `CollaborationsModule` (clean Stage 1 / Stage 2 / Stage 3 workflow + audit trail + deal chat)
  - `AdminModule` + `HealthModule` (replaces mixed `OperationsModule`)
  - **Frontend Portals:**
  - `apps/web` (`:3000`): Agent-only Gateway (`/` B2B intro, `/auth/register`, `/auth/login`, `/auth/*`).
  - `apps/business` (`:3001`): Unified 8-section Agent Workspace matching the exact clarified navigation (`Dashboard`, `My Profile`, `My Inventory`, `My Requirements`, `Matches`, `Messages`, `Notifications`, `Settings`).
  - `apps/admin` (`:3002`): Clean Super Admin Governance Console (`Overview`, `Agents & Verification`, `Inventory Monitoring`, `Requirement Monitoring`, `Match Monitoring`, `Platform Settings & Disclosure Policy`, `Notifications & Audit Logs`).

### 3.3 Defer to Phase 4+ (Preserve Concepts / Archive Code Out of Active Runtime)
- **Agent Training & Mentorship (`agent-onboarding` LMS podcasts/quizzes/mentorship/assisted deals)** -> Phase 4+ Academy extension.
- **Financial Deal Closure (`deals` advance payments, bank commission transfer proofs, split agreements, settlements, sub-registrar delays, formal complaints)** -> Phase 4+ Transaction Closing extension.
- **SaaS Monetization & Featured Ads (`commercial` subscriptions, coupons, Razorpay/Cashfree invoices, campaigns)** -> Phase 4+ Monetization extension.

### 3.4 Proposed Files & Tables for Archiving / Removal (REQUIRES EXPLICIT USER APPROVAL FIRST)
*Do not execute deletions until Git is initialized, PostgreSQL & filesystem backups are verified, and the user approves Phase 1 cleanup:*
- **Unrelated ERP / Consumer Backend Modules (`apps/api/src/modules/`):**
  - `discovery/discovery.module.ts` (consumer favourites, saved searches, comparison, recently viewed)
  - `projects/projects.module.ts` (developer ERP, towers, floors, unit reservations, channel partners)
  - `crm/crm.module.ts` (consumer public enquiries, B2C leads/follow-ups/site visits — replaced by `CollaborationsModule` + `MessagingModule`)
  - Legacy PM ERP & Home Services handlers inside `professionals/professionals.module.ts` (`ManagedProperty`, `RentalAgreement`, `RentSchedule`, `RentPaymentRecord`, `MaintenanceRequest`, `WorkOrder`, `PropertyInspection`, `OwnerStatement`, `ServiceProvider`, `ServiceEnquiry`)
  - B2C CMS/Blogs/Testimonials/Reviews handlers inside `operations/operations.module.ts`
  - Public unauthenticated property/search leakage routes (`search.module.ts` public `/search/properties`, `properties.module.ts` public `/:slug`)
- **Legacy Frontend Routes & Components:**
  - `apps/web/src/app/`: `search/`, `properties/[slug]/`, `projects/`, `services/`, `locations/`, `tools/`, `insights/`, `dashboard/`, `agents/`, `agencies/`, plus `MarketplaceHeader` & `CompareTrayDock` in `marketplace-chrome.tsx`
  - `apps/business/src/app/`: `onboarding/`, `mentorship/`, `crm/`, `developer/`, `property-management/`, `billing/`, `listings/` & `enquiries/` (merged cleanly into `/inventory`), `disputes/` (deferred or simplified report), heavy settlement components in `components/deals/`
  - `apps/admin/src/app/`: `cms/`, `billing/`, `moderation/` (replaced by `/inventory-review` + `/requirements-review`)

---

## 4. Mandatory Pre-Execution Prerequisites Before Writing Phase 1 Code

*Current Version-Control Finding: `Test-Path "d:\real-estate poject\.git"` returned **`False`** — no `.git` repository is configured. Git MUST NOT be initialized blindly without user confirmation.*

1. **Create Verified Recovery Point (Pending User Decision on VCS):** Ask the user whether to initialize a fresh Git repository (`git init -b main` + `baseline-pre-rebuild-2026-11-27` commit, keeping `.env` and `uploads/` ignored) or first create an external zip/tar snapshot archive alongside PostgreSQL backups.
2. **Full PostgreSQL Backup (`pg_dump -Fc` + plain SQL):** Create and restore-test verified binary & SQL dumps of `agent_on_deal` before touching migrations or schemas (`AOD-DATA-PRESERVATION-PLAN.md`).
3. **Lock Configurable Stage 3 Confirmation Rule:** Obtain explicit sign-off on which business trigger authorizes Stage 3 Full Disclosure (`MUTUAL_CONFIRMATION` vs `ADMIN_APPROVAL_REQUIRED` vs `DOCUMENT_PROOF_AND_MUTUAL`).
4. **Environment Lock & Dependency Hygiene:** Confirm `.env` remains untracked; address runtime `zod <4.6.6` advisory carefully without breaking `@hookform/resolvers`.
5. **Explicit Approval of Removal/Archive List:** Present this rebuild decision, target architecture, database/API/UI architecture, 3-phase plan, and data preservation plan for explicit user go-ahead before removing/quarantining legacy files or generating rebuilt modules.
