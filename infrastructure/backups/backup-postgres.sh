#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
cd "${REPO_ROOT}"

BACKUP_DIR="${BACKUP_DIR:-/var/backups/agent-on-deal}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
FILE_PATH="${BACKUP_DIR}/aod_${TIMESTAMP}.dump"

mkdir -p "${BACKUP_DIR}"

docker compose -f docker-compose.prod.yml exec -T postgres \
  pg_dump -U "${POSTGRES_USER:-aod_user}" -d "${POSTGRES_DB:-agent_on_deal}" -Fc > "${FILE_PATH}"

# Verify backup archive integrity immediately
pg_restore --list "${FILE_PATH}" > /dev/null
find "${BACKUP_DIR}" -type f -name "aod_*.dump" -mtime +14 -delete

echo "Backup created and verified: ${FILE_PATH}"
