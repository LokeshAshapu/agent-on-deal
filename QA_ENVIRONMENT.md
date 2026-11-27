# AGENT ON DEAL — Enterprise Local QA Environment

**Last Verified:** 2026-11-26  
**Workspace Root:** `d:\real-estate poject`  
**OS / Runtime:** Windows (PowerShell) + WSL2 Ubuntu (`postgresql`, `redis-server`, `mailpit`), Node.js `v24.21.0`, `pnpm@10.15.0`

---

## 1. Active Local Application Topology

| Service / Surface | Local URL / Endpoint | Process / Runtime | Purpose |
| :--- | :--- | :--- | :--- |
| Public Marketplace (`@aod/web`) | `http://localhost:3000` | Next.js `15.5.29` (`next dev -p 3000`) | Public search, PostGIS map, calculators, project units, auth |
| Business Portal (`@aod/business`) | `http://localhost:3001` | Next.js `15.5.29` (`next dev -p 3001`) | Inventory, CRM, agency teams, developer projects, PM, billing |
| Super Admin Portal (`@aod/admin`) | `http://localhost:3002` | Next.js `15.5.29` (`next dev -p 3002`) | Operations overview, moderation, verification, users, CMS, audit |
| Unified REST & Socket.IO API (`@aod/api`) | `http://localhost:4000/api/v1` | NestJS `11` (`nest start --watch`) | Modular monolith API + `/realtime` Socket.IO gateway |
| Swagger OpenAPI Docs | `http://localhost:4000/api/docs` | NestJS Swagger | Interactive OpenAPI schema inspection |
| Background Worker (`@aod/worker`) | Headless BullMQ queues | `tsx watch src/main.ts` | `listing-lifecycle`, `notifications-dispatch`, `media-processing` |
| PostgreSQL + PostGIS | `127.0.0.1:5432` | WSL2 Ubuntu PostgreSQL + PostGIS | Primary DB `agent_on_deal` + spatial GIST & trigram indexes |
| Redis | `127.0.0.1:6379` | WSL2 Ubuntu `redis-server` | BullMQ queues & ephemeral OTP store (`otp:email:*`, `otp:phone:*`) |
| Mailpit SMTP & Inbox UI | SMTP `127.0.0.1:1025`, Web/API `http://localhost:8025` | WSL2 Ubuntu `mailpit` | Zero-cost local SMTP capture for Nodemailer OTP & transactional mail |

---

## 2. Environment Configuration & Safety State

- **Environment File Preservation:** `.env` was preserved untouched (secrets never overwritten or committed).
- **Database Safety:** Seeded reference data (`@agentondeal.local` accounts, seeded properties `AOD-BLR-1001` through `AOD-BLR-1006`, organisations, subscription plans) is preserved. All integration, security, and Playwright E2E tests tag ephemeral records (`qa-int-`, `qa-sec-`, `qa-e2e-`) and clean them up in `afterAll` via `tests/fixtures/qa-cleanup.ts`.
- **Storage Provider:** `STORAGE_PROVIDER=local` (`./uploads`, private docs protected behind HMAC-signed 5-minute download tokens at `/api/v1/storage/private/download`).
- **Email & OTP Providers:**
  - **Email / Email OTP:** `EMAIL_PROVIDER=smtp` via **Nodemailer** (`10.6.1`) -> local **Mailpit** (`localhost:1025` / UI `http://localhost:8025`).
  - **Mobile OTP (`MSG91`):** Live capability checks (`GET /api/v1/integrations/public-capabilities`) confirm `MSG91 (msg91.com)` is configured in `.env` (`sms.configured: true, widgetEnabled: true`); automated tests inspect this state dynamically without triggering live paid SMS sends.
- **Payments (`Razorpay`):** `RAZORPAY_KEY_SECRET` and `RAZORPAY_WEBHOOK_SECRET` are unset in `.env`, so live checkout returns honest `503 PAYMENT_GATEWAY_UNCONFIGURED` while Free starter checkout and isolated HMAC-SHA256 webhook verification run cleanly inside the Jest security harness using ephemeral synthetic test secrets (`NEVER` live payment keys).
- **Maps:** `OpenStreetMap + Leaflet` + PostgreSQL PostGIS locality/alias autocomplete (no paid map token required).

---

## 3. Starting, Inspecting, and Stopping the QA Target Stack

### Start Local Stack (PowerShell from `d:\real-estate poject`)
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\dev-start.ps1 -CleanPorts -SkipSeed
```
*(Omit `-SkipSeed` on a completely empty database to populate reference locations, roles, plans, users, and sample listings.)*

### Verify Stack Health
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\dev-health.ps1
```

### Stop Local Stack
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\dev-stop.ps1
```
*(Add `-StopWsl` or `-StopDocker` to shut down background infrastructure containers/VM.)*

---

## 4. Chrome DevTools vs. Playwright Browser Access

| Browser Path | Status | Details |
| :--- | :--- | :--- |
| **Playwright (`@playwright/test` + `chromium-1255`)** | **WORKING** | Verified all E2E & axe-core accessibility suites across `3000`, `3001`, `3002`. |
| **Playwright MCP Server (`# playwright`)** | **WORKING** | Verified navigation, DOM snapshot, console errors, network requests, interactions, and PNG screenshots on `3000`, `3001`, `3002`. |
| **Antigravity `browser` Subagent (`chrome_devtools` MCP)** | **BLOCKED (User Action Required)** | `C:\Program Files\Google\Chrome\Application\chrome.exe` is installed, but `mcp_chrome_devtools_list_pages` fails with `Could not find DevToolsActivePort for chrome at C:\Users\ASUS\AppData\Local\Google\Chrome\User Data\DevToolsActivePort (ENOENT)`. User must open Chrome and enable remote debugging at `chrome://inspect/#remote-debugging`. |
