# AGENT ON DEAL (AOD) — Safe Data Preservation, Backup & Non-Destructive Migration Plan

**Database Server:** Local WSL2 PostgreSQL `18.6` + PostGIS `3.6` (`database: agent_on_deal`, user `aod_user`)  
**Current VCS State:** Git uninitialized (`Test-Path ".git"` = `False`)  
**Strict Mandate:** Zero destructive `DROP TABLE`, `TRUNCATE`, `prisma migrate reset`, or file deletions before backups are created, restored-tested, and explicitly approved by the user.

---

## 1. Phase 0 Pre-Rebuild Backup & Safety Protocol (MUST RUN FIRST)

### 1.1 Step A — Establish Codebase Recovery Snapshot (Conditional on User Confirmation)
*Finding: `d:\real-estate poject\.git` does NOT exist. Do not initialize Git blindly without user approval.*
1. **Option 1 (If User Approves Git Initialization):** Confirm `.gitignore` excludes `.env`, `.env.*`, `node_modules/`, `.next/`, `dist/`, `uploads/`, `qa-artifacts/`, then create immutable pre-rebuild commit:
   ```powershell
   git init -b main
   git status --short # verify .env and uploads/ do NOT appear
   git add .
   git commit -m "chore(baseline): preserve pre-rebuild repository snapshot (2026-11-27)"
   git tag baseline-pre-rebuild-2026-11-27
   ```
2. **Option 2 (If Keeping Git Uninitialized):** Create a timestamped external zip/tar backup of `d:\real-estate poject` (excluding `node_modules` / `.next`) at `D:\backups\aod-pre-rebuild\aod_source_20261127.zip` with SHA-256 checksum.

### 1.2 Step B — Full Verified PostgreSQL & Local Uploads Backup
Execute inside WSL2 Ubuntu (or Docker Postgres) into an external timestamped backup folder outside the workspace (e.g., `D:\backups\aod-2026-11-27\`):
```bash
mkdir -p /mnt/d/backups/aod-pre-rebuild
# 1. Custom binary dump (supports selective pg_restore + schema/data)
pg_dump -h 127.0.0.1 -U aod_user -d agent_on_deal -Fc -f /mnt/d/backups/aod-pre-rebuild/aod_full_20261127.dump
# 2. Human-readable plain SQL backup
pg_dump -h 127.0.0.1 -U aod_user -d agent_on_deal --inserts -f /mnt/d/backups/aod-pre-rebuild/aod_full_20261127.sql
# 3. Verify archive readability & write SHA-256 checksum
pg_restore --list /mnt/d/backups/aod-pre-rebuild/aod_full_20261127.dump > /mnt/d/backups/aod-pre-rebuild/dump_manifest.txt
sha256sum /mnt/d/backups/aod-pre-rebuild/aod_full_* > /mnt/d/backups/aod-pre-rebuild/SHA256SUMS.txt
```
Also archive `./uploads` (containing local uploaded assets) and copy `.env` offline (encrypted/safe local location, never committed to Git).

### 1.3 Step C — Dry-Run Restore Proof
Restore `aod_full_20261127.dump` into a disposable local database `agent_on_deal_restore_check` and assert identical row counts (`users=14`, `properties=6`, `localities=5`, `audit_logs=438`) before proceeding.

---

## 2. Seeded Data & Active Records Inventory (What MUST Be Preserved)

Verified live PostgreSQL counts (`inspect-db.js`) & `apps/api/prisma/seed.ts`:

| Record Group | Exact Live Table(s) & Verified Row Counts | Business Value / Reason to Preserve |
| :--- | :--- | :--- |
| **User Accounts & Credentials** | `users` (`14`), `credentials` (`14`), `sessions` (`319`), `notification_preferences` (`14`) | Preserves core accounts (`admin@agentondeal.local`, `agent@agentondeal.local`, `agency@agentondeal.local`, `agency.agent@agentondeal.local`) with existing bcrypt hashes, slugs & TOTP secrets. |
| **RBAC Roles & Permissions** | `roles` (`17`), `permissions` (`27`), `role_permissions` (`93`), `user_roles` (`18`) | Preserves active admin & agent permission mappings while mapping legacy roles cleanly during Phase 1 consolidation. |
| **Agencies & Memberships** | `organisations` (`3`), `organisation_members` (`4`), `branches` (`1`) | Preserves `Apex Prime Realty` (`AGENCY`) brokerage membership for Meera Kapoor & Siddharth Verma (`developer`/`pm` org rows archived cleanly). |
| **Location & Property Taxonomy** | `countries` (`2`), `states` (`4`), `cities` (`4`), `localities` (`5`), `location_aliases` (`4`), `property_types` (`17`), `amenities` (`10`) | Critical seed lookup taxonomy (Bengaluru/Mumbai/Gurugram/Hyderabad + Indiranagar/Whitefield/Bandra West etc.). |
| **Seeded Properties & Media** | `properties` (`6`), `property_listings` (`6`), `property_media` (`6`), `property_documents` (`2`), `property_amenities` (`30`), `property_status_history` (`6`) | Migrated directly into Phase 2 `property_inventories` + `property_confidential_details` so seeded Bengaluru/Mumbai properties remain usable in B2B matching! |
| **Audit & Config Logs** | `audit_logs` (`438`), `communication_events` (`60`), `matching_platform_configs` (`1`), `verification_cases` (`1`), `notifications` (`3`) | Compliance trail & configured matching tolerance baseline (`10–20%`). |

---

## 3. Non-Destructive Two-Step Schema Migration Strategy (`Zero Data Loss`)

Rather than running `prisma migrate reset` or dropping populated tables abruptly, schema evolution executes in **additive + dual-write/backfill + safe archiving** steps:

### Step 1: Additive Schema Creation (Zero Existing Table Drops)
- Add new Phase 1–3 tables in `public` via standard forward Prisma migration (`20261128000001_aod_b2b_core`):
  - `agent_profiles`, `agent_service_areas`
  - `property_inventories`, `property_confidential_details`, `property_inventory_media`, `property_inventory_documents`, `property_inventory_history`
  - `buyer_requirement_localities`, `buyer_confidential_details`
  - `matching_configs`, `property_matches`, `collaboration_rooms`, `disclosure_grants`, `disclosure_audit_events`, `agent_conversations`, `agent_messages`
  - Plus `geography(Point, 4326)` column + trigger + GIST index on `property_confidential_details`.

### Step 2: Deterministic Idempotent Backfill Script (`scripts/migrate-legacy-to-core.ts`)
Run inside a single PostgreSQL transaction (verifying row counts before commit):
1. **Profiles:** Merge `user_profiles` + `agent_onboarding_profiles` (`COALESCE(aop."reraRegistrationNumber", up."reraAgentRegistration")`, `GREATEST(aop."yearsExperienceDeclared", up."experienceYears")`, `bio`, `verificationStatus`) into `agent_profiles` for all users holding agent/admin roles (`isActiveForNetwork = true` for previously verified seeded agents `agent@`, `agency@`, `agency.agent@`).
2. **Legacy B2C Accounts (`buyer@`, `owner@`, `developer@`, `pm@`):** Preserve rows intact in `users` (`status` left queryable for audit references) with clear metadata flag or non-agent role so historical `audit_logs` and foreign keys never break!
3. **Seeded Properties -> Consolidated Inventory + Confidential Split:**
   - For each of the `6` existing `properties` + `property_listings`:
     - Insert Stage 1/2 summary fields into `property_inventories` (computing `priceBandMin`/`priceBandMax` at ±10% and `areaBandLabel`, setting `verificationStatus = 'VERIFIED'` for previously `PUBLISHED` agent-owned properties, `availabilityStatus = 'OPEN_FOR_MATCHING'`).
     - Move `addressLine`, `landmark`, `postalCode`, `latitude`, `longitude`, `geoPoint` into `property_confidential_details` (guaranteed locked behind Stage 3 confirmation).
     - Copy `property_media` -> `property_inventory_media` (`visibilityStage = 'STAGE_2_APPROVED'` except cover `'STAGE_1_PREVIEW'`) and `property_documents` -> `property_inventory_documents` (`isConfidential = true`).
4. **Matching Config:** Copy existing `matching_platform_configs` tolerance settings into `matching_configs` with default `stage3ConfirmationMode = 'MUTUAL_CONFIRMATION'`.

### Step 3: Non-Destructive Archiving (`legacy` PostgreSQL Schema — No Data Deleted!)
Instead of issuing destructive `DROP TABLE` commands on the ~75 non-AOD tables (`projects`, `units`, `managed_properties`, `rental_agreements`, `favourites`, `subscriptions`, `invoices`, `leads`, `enquiries`, `training_modules`, `deal_collaborations`, etc.):
- Move retired tables cleanly to a separate **`legacy` schema** (`CREATE SCHEMA IF NOT EXISTS legacy; ALTER TABLE public.<table_name> SET SCHEMA legacy;`) ONLY after Phase 3 sign-off and verification!
- **Why this is superior to immediate `DROP`:** Zero data is lost (`1` project, `4` units, `1` managed property, `12` subscriptions, `11` invoices, `4` leads, `4` enquiries remain safely queryable for reporting or Phase 4/5 future reactivation), while `public` schema becomes pristine, readable, and fast for Prisma Client & developers.

---

## 4. QA Hygiene & Ephemeral Test Data Policy

- Live audit (`inspect-db.js`) confirms existing Playwright/Jest teardown helpers (`tests/fixtures/qa-cleanup.ts` and `security.int-spec.ts` `afterAll`) have already kept `agent_on_deal` clean of leaked `qa-*` records (`users=14` matches `seed.ts`).
- Ensure any newly created Phase 1–3 tests preserve the same `qa-*` tagging + transactional/deterministic teardown pattern so seeded accounts and migrated B2B inventories are never mutated.

---

## 5. Post-Migration Verification & Rollback Checklist

### 5.1 Verification Checks (Must Pass 100%)
- [ ] `users` row count >= `14`; all seeded passwords login cleanly (`admin@agentondeal.local`, `agent@agentondeal.local`, `agency@agentondeal.local`, `agency.agent@agentondeal.local`).
- [ ] `agent_profiles` contains migrated rows for every active agent; RERA status preserved.
- [ ] `property_inventories` = `6` rows and `property_confidential_details` = `6` rows matching source property IDs cleanly.
- [ ] `EXPLAIN (ANALYZE)` confirms PostGIS spatial lookup on `property_confidential_details."geoPoint"` uses `Index Scan` (`GIST`), NOT `Seq Scan`.
- [ ] Public unauthenticated curl/API requests return **`401`/`404`** for all inventory, coordinates, addresses, and agent contacts.
- [ ] Location & taxonomy tables (`countries=2`, `states=4`, `cities=4`, `localities=5`, `property_types=17`, `amenities=10`) unchanged.

### 5.2 Emergency Rollback Procedure
If any anomaly occurs during Phase 0/1/2 migration:
1. Stop `api` & `worker` processes.
2. Restore pre-rebuild dump: `pg_restore -h 127.0.0.1 -U aod_user -d agent_on_deal --clean --if-exists /mnt/d/backups/aod-pre-rebuild/aod_full_20261127.dump`.
3. Re-run `git checkout baseline-pre-rebuild-2026-11-27`.
4. Verify health with `.\scripts\dev-health.ps1`.
