# AGENT ON DEAL — Local Windows Development & Testing Guide

This guide covers running and verifying **AGENT ON DEAL** locally on Windows 11/10 (either directly on the host with Docker infrastructure, or full-stack inside Docker Compose) without paid external SaaS accounts or live payment credentials.

---

## 1. Verified Local URLs & Port Assignments

| Service / Package | Local URL / Address | Verified Endpoint / Notes |
|---|---|---|
| Public Marketplace (`@aod/web`) | `http://localhost:3000` | Homepage, search, OSM Leaflet map, calculators, buyer/owner dashboard, auth |
| Business Portal (`@aod/business`) | `http://localhost:3001` | Agency, CRM, developer inventory, property management, Razorpay Test Mode billing |
| Super Admin Portal (`@aod/admin`) | `http://localhost:3002` | Moderation, verification, CMS, billing/refunds, audit logs, Dev Messaging Inbox (`/security`) |
| NestJS API (`@aod/api`) | `http://localhost:4000/api/v1` | Unified REST API (`API_PORT=4000`) + Socket.IO WebSocket on `http://localhost:4000` |
| Swagger OpenAPI Docs | `http://localhost:4000/api/docs` | Mounted at `/api/docs` outside global `/api/v1` prefix |
| Mailpit Web Inbox & SMTP | `http://localhost:8025` (`127.0.0.1:1025`) | Captures transactional HTML emails locally when `EMAIL_PROVIDER=smtp` & `SMTP_HOST=localhost` or `mailpit` |
| PostgreSQL 16+ & PostGIS 3.4+ | `127.0.0.1:5432` | Relational + spatial DB (`POSTGRES_DB=agent_on_deal`, `POSTGRES_USER=aod_user`; tested live on WSL2 PostgreSQL `18.6` + PostGIS `3.6.2`) |
| Redis 7.4+ | `127.0.0.1:6379` | Sessions/OTP store, rate limits, and `@aod/worker` BullMQ queues (tested live on WSL2 Redis `8.0.5`) |

---

## 2. Prerequisites on Windows

1. **Node.js 20+** and **pnpm 10.15+** (`corepack enable`).
2. **Docker Desktop for Windows** *or* **WSL2 `Ubuntu` local services**:
   - **Docker Desktop (if installed):** starts `postgres`, `redis`, and `mailpit` via `docker-compose.yml`.
   - **WSL2 `Ubuntu` fallback (configured on this workstation when `docker` CLI is absent):** `.\scripts\dev-start.ps1` automatically detects missing `docker`, starts PostgreSQL `18.6` (`postgis` `3.6.2` + `pg_trgm`), `redis-server` `8.0.5` (`requirepass aod_dev_redis`), and `mailpit` `v1.34.0` inside WSL2 `Ubuntu`, and maintains a hidden keepalive (`-StopWsl` on `.\scripts\dev-stop.ps1` tears WSL down cleanly).
   - **Alternative native Windows setup:** Install PostgreSQL 16+ with PostGIS (`CREATE EXTENSION IF NOT EXISTS postgis; CREATE EXTENSION IF NOT EXISTS pg_trgm;`), Redis on port `6379`, and Mailpit on ports `1025`/`8025`.

---

## 3. Environment Configuration & Host vs Docker Networking

Root `.env` is automatically loaded across `@aod/api`, `@aod/worker`, Next.js portals, and Prisma CLI scripts via `@aod/config/load-env` and `@aod/config/run-with-env.js` without overriding explicit process environment variables. Existing `.env` files are always preserved (`scripts/dev-start.ps1` only copies `.env.example` if `.env` does not exist).

### Windows Host vs Docker Compose
- **Running apps directly on Windows (`pnpm run dev`):**
  - Connects via `localhost`: `DATABASE_URL="postgresql://aod_user:aod_dev_password@localhost:5432/agent_on_deal?schema=public"`, `REDIS_URL="redis://:aod_dev_redis@localhost:6379"`, `SMTP_HOST=localhost`, `SMTP_PORT=1025`.
  - Relative `LOCAL_UPLOAD_DIR=./uploads` automatically resolves relative to the monorepo root (`<repo>/uploads`) across API and workspace scripts.
- **Running full stack in Docker Compose (`docker compose up --build -d` or `.\scripts\dev-start.ps1 -FullDocker`):**
  - `api` and `worker` containers automatically override container-to-container hosts on bridge network `aod_net`: `DATABASE_URL` uses `@postgres:5432`, `REDIS_URL` uses `@redis:6379`, `SMTP_HOST=mailpit`, and `LOCAL_UPLOAD_DIR=/app/uploads` (bind-mounted from `./uploads:/app/uploads`).
  - `web`, `business`, and `admin` Docker builds accept `NEXT_PUBLIC_*` build arguments from `.env` via `docker-compose.yml`.

### Built-in Development Safeguards
- **Zero Optional Keys Required to Boot:** The ecosystem starts cleanly with optional third-party keys (`GOOGLE_CLIENT_ID`, `R2_*`, `RAZORPAY_KEY_SECRET`, `MSG91_AUTH_KEY`, `RESEND_API_KEY`, `WHATSAPP_*`, `NEXT_PUBLIC_MAPBOX_TOKEN`) left empty in `.env`.
- **Free Mailing & Email OTP via Nodemailer (`EMAIL_PROVIDER=smtp`):** All transactional emails (verification links, password reset, enquiries, and 6-digit **Email OTP** via `POST /api/v1/auth/email-otp/request` & `/email-otp/verify`) are delivered via Nodemailer (`Mailpit` on `localhost:1025` locally, or any external SMTP credentials via `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`).
- **Mobile OTP via MSG91 (`SMS_PROVIDER=msg91`, Paused Until API Key Added):** Twilio has been removed in favor of **MSG91** (`https://msg91.com`). Both `POST /api/v1/auth/otp/request`, `POST /api/v1/auth/otp/widget-verify`, and the frontend `Msg91OtpWidgetPanel` (`initSendOTP` + server-side `https://control.msg91.com/api/v5/widget/verifyAccessToken`) stay strictly **paused/disabled with zero outbound MSG91 requests** while `MSG91_AUTH_KEY` is empty in `.env`. Add `MSG91_AUTH_KEY` (along with `MSG91_WIDGET_ID` and `MSG91_WIDGET_TOKEN_AUTH`) to `.env` and restart `@aod/api` when ready to activate live Mobile OTP.
- **Private Storage Isolation (`STORAGE_PROVIDER=local`):** Public media writes under `./uploads/public` and serves from `/api/v1/storage/public/...`. Private documents (`isPrivate: true`) write under `./uploads/private`, are rejected from `/storage/public/...`, enforce path-traversal and magic-byte MIME validation (`JPG`, `PNG`, `WEBP`, `PDF`, `MP4`, max 25 MB), and require owner/org/admin authorization (`GET /api/v1/properties/:id/documents/:docId/download`) plus a short-lived HMAC download token (`/api/v1/storage/private/download?token=...`).
- **Simulated WhatsApp Production Block (`WHATSAPP_PROVIDER=local_dev`):** Locally logged messages are persisted with `deliveryStatus: SIMULATED_LOCAL` and `isSimulated: true`, inspectable under Super Admin (`/security`). When `NODE_ENV=production`, `local_dev` simulation is strictly blocked (`UNCONFIGURED` / `503`) so simulated messages cannot leak in production.
- **OpenStreetMap & Local Locality Search (`MAPS_PROVIDER=osm`):** Leaflet renders tiles via `NEXT_PUBLIC_MAP_TILE_URL` (`https://tile.openstreetmap.org/{z}/{x}/{y}.png`) with `© OpenStreetMap contributors` attribution, while location autocomplete queries local PostgreSQL (`GET /api/v1/locations/autocomplete`). Public OSM tile servers enforce usage policies and are **not** intended for unlimited high-volume production traffic — configure `MAPS_PROVIDER=mapbox`/`google_maps` or a dedicated tile server before public launch.
- **Razorpay Test Mode (`PAYMENT_PROVIDER=razorpay`):**
  1. Never place `rzp_live_*` keys in local `.env` — the backend explicitly blocks `rzp_live_*` keys outside `NODE_ENV=production` across order creation, status checks, and refunds. Never place secrets in `NEXT_PUBLIC_*` variables.
  2. In Razorpay Dashboard, toggle **Test Mode**, create Test API Keys (`rzp_test_...`) and a webhook secret, and add them to root `.env`:
     ```env
     PAYMENT_PROVIDER=razorpay
     RAZORPAY_KEY_ID=rzp_test_your_key_id
     RAZORPAY_KEY_SECRET=your_test_key_secret
     RAZORPAY_WEBHOOK_SECRET=your_test_webhook_secret
     ```
  3. Restart `@aod/api` and open `http://localhost:3001/billing` to test real Razorpay Test Mode Checkout, `/subscriptions/verify-payment` HMAC verification, and Super Admin Test Refunds (`/billing`).
  4. **Testing Webhooks Locally:** Either point a Razorpay Test Mode webhook at a temporary HTTPS tunnel targeting `http://localhost:4000/api/v1/payments/webhooks/razorpay` (for example `cloudflared tunnel --url http://localhost:4000`), or send a locally signed `x-razorpay-signature` (`HMAC-SHA256` of raw request body using `RAZORPAY_WEBHOOK_SECRET`).

---

## 4. Exact PowerShell Commands (Start, Inspect & Stop)

> **Important:** `.\scripts\dev-start.ps1` runs `pnpm run dev` in the foreground (so open a second PowerShell window to run `.\scripts\dev-health.ps1` or `.\scripts\dev-stop.ps1`). Do **not** run `pnpm run build` while `next dev` is running in `.next` — stop dev servers with `.\scripts\dev-stop.ps1` before running a production build.

```powershell
# Start infra (Docker Desktop or WSL2 Ubuntu fallback), build workspace packages, migrate & seed DB, and launch all apps
.\scripts\dev-start.ps1

# Optional flags:
.\scripts\dev-start.ps1 -CleanPorts   # Terminate existing listeners on ports 3000, 3001, 3002, 4000 first
.\scripts\dev-start.ps1 -SkipSeed     # Skip running prisma:seed on startup
.\scripts\dev-start.ps1 -FullDocker   # Build and run all 8 containers via Docker Compose

# Inspect HTTP endpoints & TCP port health (run from a second terminal while dev-start.ps1 runs)
.\scripts\dev-health.ps1

# Stop local Node listeners (add -StopDocker or -StopWsl to stop background infrastructure)
.\scripts\dev-stop.ps1
.\scripts\dev-stop.ps1 -StopWsl
.\scripts\dev-stop.ps1 -StopDocker
```

### Manual Step-by-Step Local Commands
```powershell
if (-not (Test-Path '.env')) { Copy-Item '.env.example' '.env' }
# Either start Docker containers:
docker compose up -d postgres redis mailpit
# OR ensure WSL2 Ubuntu services are active on 127.0.0.1:5432, 6379, 1025/8025
pnpm run build:packages
pnpm run prisma:generate
pnpm run prisma:deploy
pnpm run prisma:seed
pnpm run dev
```

---

## 5. Verification Commands & Seeded Accounts

### Automated Checks
```powershell
pnpm run lint
pnpm run typecheck
pnpm run test
pnpm run build
npx playwright install chromium
pnpm run test:e2e
```

### Seeded Development Accounts (`apps/api/prisma/seed.ts`)
All seeded local demo accounts share password **`Password123!`**:

| Role | Email |
|---|---|
| Super Admin | `admin@agentondeal.local` |
| Buyer / Tenant / Investor | `buyer@agentondeal.local` |
| Owner / Landlord | `owner@agentondeal.local` |
| Independent Agent | `agent@agentondeal.local` |
| Agency Owner | `agency@agentondeal.local` |
| Agency Agent | `agency.agent@agentondeal.local` |
| Builder / Developer | `developer@agentondeal.local` |
| Property Manager | `pm@agentondeal.local` |
