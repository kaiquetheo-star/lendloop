#!/usr/bin/env sh
# Imports and publishes the three workflows, then restarts n8n to register triggers.
set -eu
cd "$(dirname "$0")"
FILES="-f docker-compose.yml"
[ "$(uname -s)" = "Linux" ] && FILES="$FILES -f docker-compose.linux.yml"
docker compose $FILES up -d
until docker compose $FILES exec -T n8n wget -qO- http://127.0.0.1:5678/healthz/readiness >/dev/null 2>&1; do sleep 2; done
docker compose $FILES exec -T n8n n8n import:workflow --separate --input=/workflows
for id in lendloopErrors001 lendloopNotify001 lendloopOverdue01; do
  docker compose $FILES exec -T n8n n8n publish:workflow --id="$id"
done
docker compose $FILES restart n8n
