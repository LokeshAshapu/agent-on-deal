#!/usr/bin/env bash
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "Usage: $0 <path-to-backup.dump>"
  exit 1
fi

BACKUP_FILE="$1"
if [ ! -f "${BACKUP_FILE}" ]; then
  echo "Backup file not found: ${BACKUP_FILE}"
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
cd "${REPO_ROOT}"

echo "Restoring ${BACKUP_FILE} into PostgreSQL container..."
cat "${BACKUP_FILE}" | docker compose -f docker-compose.prod.yml exec -T postgres \
  pg_restore -U "${POSTGRES_USER:-aod_user}" -d "${POSTGRES_DB:-agent_on_deal}" --clean --if-exists

echo "Re-applying PostGIS index & trigger verification..."
cat apps/api/prisma/postgis-indexes.sql | docker compose -f docker-compose.prod.yml exec -T postgres \
  psql -U "${POSTGRES_USER:-aod_user}" -d "${POSTGRES_DB:-agent_on_deal}"

echo "Database restore completed."
