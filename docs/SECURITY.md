# AGENT ON DEAL — Security Architecture & Controls

1. **Authentication & Sessions**: Bcrypt password hashing (cost 12), short-lived JWT access tokens, opaque SHA-256 hashed refresh tokens rotated on every refresh in PostgreSQL `sessions` table with `HttpOnly`, `SameSite=Lax` cookies.
2. **Authorisation & Tenant Isolation**: `JwtAuthGuard` + `RbacAndOrgGuard` validate every request against PostgreSQL `organisation_members` and `role_permissions`. Client-supplied `organisationId`, `userId`, or payment statuses are never trusted.
3. **Database & Input Safety**: Strict Zod schema validation (`@aod/validation`), parameterized Prisma ORM queries, safe numeric `Decimal` types for pricing/financials, and `Serializable` + optimistic version CAS transactions for unit reservations.
4. **Payment Webhooks**: HMAC-SHA256 constant-time signature verification (`crypto.timingSafeEqual`) + idempotent `PaymentStatus.CAPTURED` checks.
5. **Private Storage & Honest Provider Degradation**: Verification documents and ownership records stay private in R2; external integrations (R2, Razorpay/Cashfree, Resend/SMTP, MSG91/Twilio, Meta WhatsApp, Google OAuth) explicitly fail closed/unconfigured without secrets and never log tokens, passwords, or OTPs.
6. **Transport & Network Security**: Helmet HTTP headers, rate limiting (`@nestjs/throttler`), strict CORS allowlist, Caddy automatic TLS + HSTS, and isolated Docker `internal_net` for PostgreSQL & Redis.
