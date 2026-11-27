# AGENT ON DEAL — System Architecture

## 1. Monorepo Topology
- `apps/web` (Next.js App Router, Port 3000) — Public Marketplace
- `apps/business` (Next.js App Router, Port 3001) — B2B Workspace
- `apps/admin` (Next.js App Router, Port 3002) — Super Admin Portal
- `apps/api` (NestJS Modular Monolith + Socket.IO + Swagger, Port 4000)
- `apps/worker` (BullMQ Background Job Processor)
- `packages/types`, `packages/validation`, `packages/design-system`, `packages/ui`, `packages/api-client`, `packages/config`

## 2. Modular Monolith Domains (`apps/api`)
- `AuthModule` + `JwtAuthGuard` + `RbacAndOrgGuard`
- `UsersModule` + `OrganisationsModule`
- `LocationsModule` + `PropertiesModule` + `SearchModule` (`SearchEngineAdapter` with `PostgresPostgisSearchAdapter`)
- `DiscoveryModule` (favourites, saved searches, comparisons, recently viewed)
- `ProjectsModule` (developer hierarchy & atomic unit reservation transactions)
- `CrmModule` + `RealtimeModule` (enquiries, leads, notes, tasks, site visits, Socket.IO)
- `ProfessionalsModule` (agents, agencies, developers, property management, home services)
- `CommercialModule` (plans, subscriptions, entitlements, payment webhooks, advertising)
- `OperationsModule` (moderation, verification, CMS, support, admin audit, health)
- `IntegrationsModule` (Cloudflare R2 SigV4 presigner, Razorpay/Cashfree, Mapbox/Google Maps, Resend/SMTP, MSG91/Twilio, Meta WhatsApp)
