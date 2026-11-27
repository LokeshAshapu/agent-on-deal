# AGENT ON DEAL — Ubuntu 24.04 VPS Deployment & Rollback Runbook

## 1. Server Preparation (Ubuntu 24.04 LTS)
1. Provision a 4 vCPU / 8 GB RAM (or 8 vCPU / 16 GB RAM recommended) VPS.
2. Harden SSH (key-only auth, disable root password login) and enable UFW:
   ```bash
   ufw allow OpenSSH
   ufw allow 80/tcp
   ufw allow 443/tcp
   ufw enable
   ```
   PostgreSQL (`5432`) and Redis (`6379`) remain exclusively on the `internal_net` Docker bridge and are never exposed publicly.
3. Install Docker Engine & Docker Compose plugin.
4. Configure DNS A/AAAA records in Cloudflare pointing `www`, `business`, `admin`, `api`, `status` to your VPS IP.

## 2. Production Configuration
1. Copy `.env.example` to `.env.production` and populate strong secrets (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `APP_DOMAIN`, plus R2 / Razorpay / Email / SMS / Maps keys as ready).
2. Deploy via pre-built GHCR images (recommended so heavy Next.js builds stay in GitHub Actions CI rather than exhausting VPS RAM):
   ```bash
   docker compose -f docker-compose.prod.yml pull
   docker compose -f docker-compose.prod.yml up -d
   ```
3. Apply PostGIS spatial indexes after first schema deploy:
   ```bash
   cat apps/api/prisma/postgis-indexes.sql | docker compose -f docker-compose.prod.yml exec -T postgres psql -U $POSTGRES_USER -d $POSTGRES_DB
   ```

## 3. Backups, Verification & Rollback
- Daily backup cron: `0 2 * * * /opt/agent-on-deal/infrastructure/backups/backup-postgres.sh`
- Restore drill: `./infrastructure/backups/restore-postgres.sh /var/backups/agent-on-deal/<file>.dump`
- Rollback: Pin `IMAGE_TAG=<previous_commit_sha>` in `.env` and run `docker compose -f docker-compose.prod.yml up -d`.
