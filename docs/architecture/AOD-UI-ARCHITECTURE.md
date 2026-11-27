# AGENT ON DEAL (AOD) — Target Three-Portal UI & UX Architecture

**Design System Continuity (`@aod/design-system` + `@aod/ui`):** Retain exact AOD visual brand identity (`#DC2626` Primary Red, `#991B1B` Deep Red Interactive, `#101010` Ink Black, `#181818` Dark Surface, `#F7F7F8` Canvas, `#FFFFFF` Cards, `Inter`/`Manrope` typography, existing favicons/SVG logos, WCAG AA/AAA focus rings & reduced-motion support).  
**Key Principle:** Eliminate consumer clutter, B2C search/favourites, and ERP bloat; center all interactions around **unified dual-role Agents** and crystal-clear **Three-Stage Information Disclosure states**.

---

## 1. Portal Responsibilities & Route Maps

| Portal | Port | Target Audience | Explicit Exclusions |
| :--- | :---: | :--- | :--- |
| **`apps/web` — Agent Network Gateway** | `:3000` | Prospective & returning Real Estate Agents / Brokerages | **ZERO** property search, `/properties/[slug]`, consumer `/dashboard`, favourites, compare dock, home services, developer projects, or investment calculator consumer funnels. |
| **`apps/business` — Unified Agent Workspace** | `:3001` | Approved & Pending Verification Agents (Seller + Buyer capabilities on every account) | **ZERO** PM Rent/Work Orders, Developer Tower/Unit Reservations, B2C Customer CRM/Leads, or premature Podcast Quizzes / Financial Settlement Ledgers. |
| **`apps/admin` — Super Admin Control Tower** | `:3002` | Platform `SUPER_ADMIN`, `MODERATION_STAFF`, `SUPPORT_ADMIN` | **ZERO** consumer blog/testimonial CMS management or consumer billing coupons/ads in Phases 1–3. |

---

## 2. Port 3000 (`apps/web`) — Public Agent Gateway

1. **`/` (Landing Page):** Clean editorial B2B hero explaining AOD's verified agent collaboration network, how Seller Inventory & Buyer Requirements match intelligently, and visual walkthrough of the **3-Stage Information Disclosure Protection** (Stage 1 Anonymized Match -> Stage 2 Partner Contact & Full Specs -> Stage 3 Confirmed Address/Map Pin/Docs). CTAs: **Apply as Agent (`/auth/register`)**, **Agent Portal Sign In (`localhost:3001`)**, and **Admin Console (`localhost:3002`)**.
2. **`/auth/register`:** Clean registration form collecting Full Name, Email, Mobile Phone (`E.164`), Password, City, Optional Agency Name (`AGENCY_OWNER` vs independent `AGENT`), Experience Years, and optional RERA Registration Number. Assigns Agent account -> directs to `/auth/verify-email` / `:3001`.
3. **`/auth/login`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/verify-email`:** Retain existing strong validation + Email OTP + 2FA TOTP flows, routing authenticated Agents smoothly to `:3001` and Admins to `:3002`.

---

## 3. Port 3001 (`apps/business`) — Unified Agent Workspace (Exact 8 Sidebar Modules)

Rendered inside `@aod/ui`'s `WorkspaceSidebarShell` with dark charcoal rail (`#181818`), live Socket.IO notification badge, and optional Agency switcher for brokerage accounts using the exact clarified navigation structure:

1. **`Dashboard` (`/`):**
   - Verification Status Banner (if `PENDING_APPROVAL`: clearly indicates admin review in progress; what actions unlock once verified).
   - 4 KPI cards: `Active Sell Inventory`, `Active Buy Requirements`, `Open Matches`, `Active Collaborations` (plus `Pending Stage 3 Unlocks` alert banner).
   - Quick Actions: `+ Add Sell Property`, `+ Add Buy Requirement`, `Review New Matches`.
2. **`My Profile` (`/profile`):**
   - Unified personal + RERA + service cities/localities + bio + agency affiliation card.
   - Upload private RERA certificate (`PrivateFileUploader`) and view verification reviewer feedback.
   - Optional Team tab (`/profile/agency`) visible when signed in under an `AGENCY` organisation, plus authenticated Partner Network Directory sub-view (non-PII verified agent cards).
3. **`My Inventory` (`/inventory` & `/inventory/[id]`):**
   - Replaces conflicting `/listings` + `/enquiries`.
   - Split-step form with explicit **Privacy Classification Indicators**:
     - *Stage 1 Summary Fields* (City, Locality, Property Type, Sale/Lease, Asking Price + Band preview, Bedrooms, Sq.Ft)
     - *Stage 2 Spec Fields* (Facing, Floor, Furnishing, Age, Characteristics, Nearby Connectivity summary, Approved Interior Photos)
     - *Stage 3 Restricted Fields* (Exact Street Address, Building Name, Landmark, Exact Map Pin via Leaflet click/coords, Confidential Property Docs `PrivateFileUploader`, plus Private Seller Contact Note locked to you + Admin).
   - Status actions: Submit for Review, Mark `SOLD` / `UNAVAILABLE` / `INACTIVE` / `OPEN_FOR_MATCHING`.
   - Live **3-Stage Disclosure Preview Toggle** showing the submitting agent exactly what Stage 1 vs Stage 2 vs Stage 3 counterparties will see.
4. **`My Requirements` (`/requirements` & `/requirements/[id]`):**
   - Multi-locality city selector (writes relational `buyer_requirement_localities`), Transaction Purpose, Property Category/Types, Budget Min–Max, Area Min–Max, Bedrooms, **Preferred Facing**, Additional Requirements, and Private Buyer Contact (encrypted/isolated).
   - Status toggles: Submit for Review, Pause, Close / Deactivate (`CLOSED` / `INACTIVE`).
5. **`Matches` (`/matches` & `/matches/[id]`):**
   - Two clean sub-tabs: `Recommended Matches` and `Accepted Collaborations` — keeping primary sidebar crisp at 8 items.
   - Match cards strictly render **`Stage1MatchPreviewDto`**: Compatibility Score meter (`ScoreMeterBar`), Variance bullets (`VarianceDiffList`), Locality badge, broad Price & Area bands, **Anonymized Partner badge** (`Verified Partner • Bengaluru • RERA Verified`), Match Expiry countdown, and **Stage 1 Privacy Notice** (*"Exact address, coordinates & direct agent contacts are protected until match acceptance & Stage 3 confirmation"*). Actions: `Request Collaboration` / `Accept` / `Reject with Reason`.
   - Accepted Match Detail (`/matches/[id]`) renders the **3-Stage Disclosure Stepper** (`Stage 1 Matched ✓` -> `Stage 2 Partner & Specs Unlocked ✓` -> `Stage 3 Address, Map & Docs [Locked / Pending / Unlocked]`):
     - **Stage 2 Panel (Visible Immediately):** Unlocked Counterparty Agent Card (Name, Agency, RERA #, Phone, Email, *"Open in Messages"* link), Exact Price & Measurements, Facing/Floor/Connectivity/Characteristics, Approved Photos.
     - **Stage 3 Panel:** Displays the configured confirmation rule (`Mutual Confirmation Required`, `Mutual Confirmation + Admin Approval`, or `Document Proof + Mutual Confirmation`), confirmation status/undertaking action when `Locked`, or unlocks `Exact Street Address`, `InteractiveMapCanvas` Leaflet pin (`latitude`/`longitude`), time-limited audited **"Secure Download (Logged)"** document links, and collapsible Disclosure Audit Timeline when `Unlocked`. Includes `Mark Collaboration Complete` / `Mark Failed & Reopen Inventory & Requirement`.
6. **`Messages` (`/messages` & `/messages/[id]`):**
   - Dedicated real-time agent-to-agent messaging inbox (`MessagingModule` + Socket.IO `/realtime`), grouped by active Stage 2/Stage 3 Match Collaboration thread with direct link to the Match Dossier.
7. **`Notifications` (`/notifications`):**
   - Dedicated platform notification feed (new matches, collaboration acceptances/rejections, verification decisions, Stage 3 unlock requests, expiry alerts) with read/unread filters.
8. **`Settings` (`/settings`):**
   - Change Password, Enable/Disable TOTP 2FA Authenticator QR setup, Notification Channel Preferences (In-App / Email / SMS), Active Sessions list.

---

## 4. Port 3002 (`apps/admin`) — Super Admin Control Tower

Streamlined sidebar navigation (`7` clean routes aligned with Part 6):
1. **`Overview` (`/`):** Real-time platform counts (`Pending Agent Approvals`, `Pending Inventory Reviews`, `Pending Requirements`, `Active Collaborations`, `Pending Stage 3 Approvals`).
2. **`Agents & Verification` (`/agents`):** Approve/Reject/Suspend Agents & Agency Organisations, inspect RERA certificates (`signed private download`), set `isActiveForNetwork`.
3. **`Inventory Monitoring` (`/inventory-review`):** Review pending sell properties, verify scrubbed summary text (no leaked phone/address in Stage 1 description), approve/request changes/reject or suspend stale inventory.
4. **`Requirement Monitoring` (`/requirements-review`):** Review pending buyer requirements & budget/locality/facing completeness.
5. **`Match Monitoring` (`/matches`):** Inspect active Stage 1/2/3 matches & collaborations, approve pending Stage 3 requests (`POST /admin/collaborations/:id/disclosure/approve`), revoke abusive Stage 3 access (`revoke`), or run a manual matching sweep.
6. **`Platform Settings` (`/settings`):** Tune `priceTolerancePct` (`10–20%`), `areaTolerancePct`, `minCompatibilityScore`, and configure global **`stage3ConfirmationMode`** (`MUTUAL_CONFIRMATION` | `ADMIN_APPROVAL_REQUIRED` | `DOCUMENT_PROOF_AND_MUTUAL`).
7. **`Notifications & Audit Logs` (`/audit` & `/security`):** Immutable `AuditLog` + `DisclosureAuditEvent` explorer, Health readiness diagnostics, and non-prod Dev Email/OTP Inbox (`NODE_ENV !== 'production'`).

---

## 5. UX States, Loading, Errors & Accessibility Standards

- **Every async list & detail view** must implement explicit **Loading Skeleton** (`@aod/ui Skeleton`), contextual **Empty State** (`EmptyState` with primary CTA), and non-destructive **Error Alert** (`role="alert"`) with retry button.
- **Stage 1 / Stage 2 Locked UX:** Locked fields never display blank errors—display crisp locked badges with exact next step to unlock (e.g., `"Exact Street Address & Map Pin locked until Stage 3 Confirmation"`).
- **Accessibility Baseline:** Preserve WCAG 2.1 AA/AAA compliance enforced by `tests/a11y/portals.a11y.spec.ts` (`contrast >= 4.5:1` / `#991B1B` / `#F87171` on dark, keyboard `Tab` focusability, landmark `<main>`/`<nav>` regions, explicit `<label htmlFor>`, decorative SVGs `aria-hidden="true"`).
