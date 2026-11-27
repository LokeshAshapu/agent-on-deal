# AGENT ON DEAL — QA Tool Inventory

**Last Audited:** 2026-11-26

---

## 1. Repository Testing & Quality Packages

| Category | Tool / Package | Version / Source | Scope | Installation Status |
| :--- | :--- | :--- | :--- | :--- |
| E2E Browser Runner | `@playwright/test` | `^1.50.0` (CLI `1.65.1`, `chromium-1255`) | Cross-portal E2E (`tests/e2e/`) & accessibility (`tests/a11y/`) | Pre-installed (config upgraded) |
| Accessibility Engine | `@axe-core/playwright` | `^4.14.1` | Automated WCAG 2.0/2.1 A/AA DOM & contrast audits | Installed for QA setup (`package.json`) |
| Performance & Web Vitals | `lighthouse` | `^13.6.0` (bundled `chrome-launcher`) | Headless Perf/A11y/Best-Practices/SEO audits (`scripts/qa-lighthouse.mjs`) | Installed for QA setup (`package.json`) |
| API & Security Test Runner | `jest` / `ts-jest` / `@nestjs/testing` / `supertest` | `^29.7.0` / `^29.2.6` / `^11.0.10` / `^7.0.0` | Unit + offline Nest checks (`jest.config.js`) & live DB/Security (`jest.integration.config.js`) | Pre-installed in `apps/api` |
| WebSocket Security Testing | `socket.io-client` | `^4.8.4` | `/realtime` JWT handshake & room join IDOR checks | Added to `apps/api` `devDependencies` (resolved from existing lockfile ecosystem) |
| Unit Test Runner | `vitest` | `^3.0.7` (CLI `v3.2.7`) | `@aod/validation`, `@aod/worker`, `@aod/web` unit specs | Pre-installed |
| Static Type Checking | `typescript` | `^5.7.3` | Workspace package builds & `tsc --noEmit` across 11 projects | Pre-installed |
| Linting & Static A11y Rules | `eslint` / `eslint-config-next` | `^9.39.5` / `^15.5.29` (includes `eslint-plugin-jsx-a11y`) | Next.js rules, hooks, and JSX accessibility lints (`apps/web`, `business`, `admin`) | Pre-installed |
| Schema & Migration Validation | `prisma` | `^6.4.1` (CLI `6.19.3`) | `prisma:validate` (`apps/api/prisma/schema.prisma`) | Pre-installed |
| Unified QA Orchestrator | Node + PowerShell (`scripts/qa-runner.mjs`, `scripts/qa-run.ps1`) | Repo scripts | Single-command 8-stage execution + consolidated JSON/Markdown reporting | Created for QA setup |

---

## 2. Antigravity Plugins, MCP Servers, Skills & Subagents

### Active MCP Servers Exposed in Session
- `playwright` (**Verified working**): `browser_navigate`, `browser_snapshot`, `browser_console_messages`, `browser_network_requests`, `browser_take_screenshot`, `browser_click`, `browser_evaluate`, `browser_fill_form`, `browser_close`, etc.
- `Neon`, `StitchMCP`, `figma_figma`, `flutter_dart-mcp-server`, `gemini-api_gemini-api-docs`, `data-agent-kit-plugin_dak-notebook`, `data-agent-kit-plugin_dak-viz`, `structural-biology_structure_viewer_mcp`.

### Chrome DevTools Plugin & Subagent
- **Plugin:** `chrome-devtools-plugin` (`v0.21.0`, `C:\Users\ASUS\.gemini\config\plugins\chrome-devtools-plugin\plugin.json`) providing skills `chrome-devtools`, `a11y-debugging`, `debug-optimize-lcp`, `memory-leak-debugging`, and `troubleshooting`.
- **Subagent:** `browser` (`7865d1c0-44ba-41ed-9f0f-79c952f57494`), backed by `chrome_devtools` MCP:
  - **Connection Status:** **Blocked** (`DevToolsActivePort` `ENOENT` until user enables remote debugging in Chrome at `chrome://inspect/#remote-debugging`).
  - **Tool Manifest Observed:** Exposes eager `list_pages`, `select_page`, `close_page`, `click`, `drag`, `fill`, `hover`, `type_text`, `handle_dialog`, `resize_page`, `get_console_message`, `performance_stop_trace`, `take_heapsnapshot` + lazy `get_css_styles`, `screencast_start`, `screencast_stop`, `set_logpoints`. Tools `navigate_page`, `new_page`, `take_snapshot`, `take_screenshot`, `list_console_messages`, `list_network_requests`, `evaluate_script`, `get_network_request` are not exposed in the subagent's active manifest (even though schemas exist on disk).

### Available Antigravity Subagents & Workspace Skills
- **Subagents:** `self`, `research`, `browser`, `image-generator`, `firestore-rules-author`, `flutter_a11y_agent`.
- **Workspace Security Skill:** `.agents/skills/security-audit/SKILL.md`.

---

## 3. Suite & File Layout Added/Configured for Enterprise QA

| Path | Responsibility |
| :--- | :--- |
| `playwright.config.ts` | Multi-project config (`e2e` and `a11y`), separate trace/screenshot output directories, JSON + HTML reporters |
| `apps/api/jest.integration.config.js` | Dedicated integration & security Jest runner (`**/*.int-spec.ts`, `45s` timeout) kept separate from offline CI unit tests |
| `apps/api/test/integration.int-spec.ts` | Live PostgreSQL/PostGIS, Redis, Mailpit OTP, MSG91 gate, listing moderation lifecycle, CAS reservation tests |
| `apps/api/test/security.int-spec.ts` | 10-part OWASP/API/WebSocket/File/Webhook security suite against isolated ephemeral Nest HTTP + Socket.IO server |
| `tests/fixtures/qa-cleanup.ts`, `qa-cleanup-cli.ts`, `aod-qa.ts` | Isolated `[QA-...]` test data cleanup & portal/Mailpit helpers |
| `tests/e2e/auth-rbac.spec.ts` | Auth validation, buyer registration, Mailpit Email OTP, MSG91 state guard, portal RBAC gates |
| `tests/e2e/marketplace.spec.ts` | Core marketplace UI/token checks, search, Leaflet/OSM attribution, calculators, auth forms |
| `tests/e2e/workflows.spec.ts` | Listing create/submit -> Admin moderation -> Public search -> Site visit enquiry -> CRM lead notes/status, atomic unit reservation, agency branch CRUD, billing & GSTIN |
| `tests/a11y/portals.a11y.spec.ts` | `@axe-core/playwright` WCAG 2.0/2.1 A/AA audits across Marketplace, Business, and Admin portals |
| `scripts/qa-lighthouse.mjs` | Programmatic headless Lighthouse audits producing JSON, HTML, and summary metrics |
| `scripts/qa-runner.mjs`, `scripts/qa-run.ps1` | Master QA orchestrator (`--suite all|health|static|unit|integration|security|e2e|a11y|perf`) + consolidated report writer |
