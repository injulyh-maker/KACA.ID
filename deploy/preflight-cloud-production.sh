#!/usr/bin/env bash
# Read-only production compatibility check for KACA.ID Cloud Control.
# Never prints secrets, executes migrations, restarts services, or modifies storage.
set -euo pipefail
ROOT="${KACA_VPS_ROOT:-/opt/kaca-id/KACA-ID-PUBLIC-VPS}"
echo "KACA.ID production preflight (READ ONLY)"
echo "Date UTC: $(date -u '+%Y-%m-%dT%H:%M:%SZ')"
echo "Deploy directory: $ROOT"
if ! command -v docker >/dev/null 2>&1; then
  echo "BLOCKED: docker CLI unavailable"
  exit 2
fi
echo ""
echo "Running container names and images:"
docker ps --format '  {{.Names}} | {{.Image}} | {{.Status}}'
echo ""
if [ ! -d "$ROOT" ]; then
  echo "BLOCKED: expected production directory not present"
  exit 2
fi
echo "Available disk (summary):"
df -h "$ROOT"
echo ""
if [ -d "$ROOT/.git" ]; then
  echo "Git working tree:"
  (cd "$ROOT" && git status --short && git log -1 --format='  %h %s') || true
fi
echo ""
echo "Service architecture check:"
names="$(docker ps --format '{{.Names}}')"
if printf '%s\n' "$names" | grep -Eq '(^|[-_])postgres([-_]|$)' &&
   printf '%s\n' "$names" | grep -Eq '(^|[-_])cloud-api([-_]|$)'; then
  echo "BLOCKED: PostgreSQL + cloud-api stack detected."
  echo "Do NOT replace this service with cloud_control/server.py SQLite reference stack."
  echo "Port and migrate the cloud analytics schema to the live application/backend first."
  exit 3
fi
if [ -f "$ROOT/cloud_control/docker-compose.yml" ]; then
  echo "Cloud Control SQLite reference compose exists; check mounts and DB backups before deployment."
else
  echo "BLOCKED: source layout differs from Cloud Control reference compose."
  exit 3
fi
echo "PRECHECK ONLY: no deployment was performed."
