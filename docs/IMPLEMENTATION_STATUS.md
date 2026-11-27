# AGENT ON DEAL — Implementation Status

> **Phase 1 Scope Update (2026-11-27):** Following the Phase 1 Agent-to-Agent Scope Correction, modules below distinguish between **existing shared foundation** (reusable), **preserved non-Phase-1 B2C code**, and **pending Phase 1 Agent-to-Agent modules** tracked in [PHASE1-AGENT-TO-AGENT-GAP-ANALYSIS.md](file:///d:/real-estate%20poject/docs/PHASE1-AGENT-TO-AGENT-GAP-ANALYSIS.md).

## Completed Shared Platform Foundation
- Monorepo packages (`@aod/config`, `@aod/types`, `@aod/validation`, `@aod/design-system`, `@aod/ui`, `@aod/api-client`)
- PostgreSQL 18.6 + PostGIS 3.6.2 Prisma schema (`99` models / `24` enums in `apps/api/prisma/schema.prisma`), spatial index SQL (`postgis-indexes.sql`), `3` deployed migrations, and idempotent seed (`seed.ts`)
- NestJS 11 Modular Monolith API (`apps/api`, `14` modules, `15` controllers, `140` HTTP endpoints) + Socket.IO Gateway (`/realtime`) + Integrations adapters (local/R2 storage, SMTP/Resend, MSG91 OTP widget, Razorpay/Cashfree)
- BullMQ Background Worker (`apps/worker`, `3` worker definitions)
- Three Next.js Portals: `apps/web` (`:3000`), `apps/business` (`:3001`), `apps/admin` (`:3002`)
- Docker Compose (dev & prod), Caddyfile, backup/restore scripts, CI/CD workflow, and Playwright QA baseline (`QA-RESOLUTION-REPORT.md`)

## Phase 1 Agent-to-Agent Target Modules (Gap Analysis Completed — Pending Implementation Approval)
- **Agent Onboarding (3 Tracks), Training Podcasts & Assessments, Rankings, RERA Verification & Senior Mentorship (`0%–15%` built — awaiting approval)**
- **Agent Property Enquiries (No Customer Account + Property-Type Checklists + Seller Commission Mandates)** (partial reuse of `PropertiesModule`)
- **Agent Buyer/Tenant Requirements (`0%` built — dedicated module required: No Customer Account + Genuinity + Buyer Mandates)**
- **Configurable Agent-to-Agent Matching Engine (`10%–20%` tolerance, score/reasons/differences, `0%` built)**
- **Collaborative Deal Room, Advance Payment & Registration Milestones, Commission Bank Verification/Splits/Settlement, Failure/Rematch/Replacement & Inter-Agent Disputes**
- **Portal Scope Alignment (`:3000` Agent Intro/Auth, `:3001` Primary Agent Portal, `:3002` Admin Control Tower)** & **Critical/High Audit Remediations (`AUD-001`–`AUD-019` per [BACKEND-AUDIT-REPORT.md](file:///d:/real-estate%20poject/docs/audit/BACKEND-AUDIT-REPORT.md))**

## Preserved Out-of-Scope Capabilities (Not Prioritized in Phase 1 — Non-Destructive)
- B2C consumer marketplace discovery, customer dashboards/favourites/saved searches (`DiscoveryModule`), public customer property enquiry & unit reservation forms, and standalone Developer/PM customer-facing flows remain intact in code but are de-scoped/quarantined from Phase 1 B2B journeys.

## External Provider Credentials Required Before Live Activation
- **Cloudflare R2**: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_PUBLIC_BASE_URL`
- **Payments (Razorpay or Cashfree)**: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (or Cashfree equivalents)
- **Maps**: `NEXT_PUBLIC_MAPBOX_TOKEN` or `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`
- **Email / SMS / WhatsApp**: `RESEND_API_KEY` or SMTP credentials; `MSG91_AUTH_KEY` + `MSG91_TEMPLATE_ID`; `WHATSAPP_PHONE_NUMBER_ID` + `WHATSAPP_ACCESS_TOKEN`
- **Google Sign-In (optional)**: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
