#!/usr/bin/env bash
# Send due reminders (admin -> reminders). Called by cron every 15 minutes.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

curl -fsS -X POST "https://$(env_get DOMAIN)/functions/v1/admin" \
  -H "Authorization: Bearer $(env_get ANON_KEY)" \
  -H "x-admin-pin: $(env_get ADMIN_PIN)" \
  -H "Content-Type: application/json" \
  -d '{"action":"reminders"}'
echo
