#!/usr/bin/env bash
set -euo pipefail

# Use Neon's direct endpoint only for migrations. CI uses its local database.
docker compose run --rm --no-deps backend sh -c \
  'DATABASE_URL="${DIRECT_URL:-$DATABASE_URL}" exec ./node_modules/.bin/prisma migrate deploy'
docker compose up -d --no-build --wait --wait-timeout 150
curl -fsS http://127.0.0.1:5000/ready
curl -fsS -o /dev/null http://127.0.0.1:3000/auth
if [[ -n ${RELAY_TAG:-} ]]; then
  sed -i "/^RELAY_TAG=/d" .env
  echo "RELAY_TAG=$RELAY_TAG" >> .env
fi
