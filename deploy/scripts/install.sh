#!/usr/bin/env bash
# First install on a clean Ubuntu/Debian VPS. Run as root from the repository checkout:
#   sudo bash deploy/scripts/install.sh
# Run 1 creates deploy/stack/.env and stops: fill in DOMAIN and the provider secrets, then run it again.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

[ "$(id -u)" = 0 ] || { echo "Run as root (sudo)."; exit 1; }

if ! command -v docker >/dev/null; then
  log "Docker"
  curl -fsSL https://get.docker.com | sh
fi
command -v rsync >/dev/null || apt-get install -y rsync
command -v git >/dev/null || apt-get install -y git

if [ ! -f "$STACK/.env" ]; then
  fetch_supabase
  log "Secrets"
  cp "$STACK/.env.example" "$STACK/.env"
  chmod 600 "$STACK/.env"
  jwt=$(rand 32)
  env_set JWT_SECRET "$jwt"
  env_set ANON_KEY "$(make_jwt anon "$jwt")"
  env_set SERVICE_ROLE_KEY "$(make_jwt service_role "$jwt")"
  env_set POSTGRES_PASSWORD "$(rand 24)"
  env_set DASHBOARD_PASSWORD "$(rand 16)"
  env_set SECRET_KEY_BASE "$(rand 32)"
  env_set VAULT_ENC_KEY "$(rand 16)"
  env_set PG_META_CRYPTO_KEY "$(rand 16)"
  env_set LOGFLARE_PUBLIC_ACCESS_TOKEN "$(rand 24)"
  env_set LOGFLARE_PRIVATE_ACCESS_TOKEN "$(rand 24)"
  env_set POOLER_TENANT_ID "crm"
  env_set FUNCTIONS_VERIFY_JWT "true"
  { echo; echo "# ---- Project ----"; cat "$DEPLOY/env.project.example"; } >> "$STACK/.env"
  echo
  echo "Created $STACK/.env with generated database and JWT keys."
  echo "Now fill in DOMAIN and the provider secrets at the end of that file, then run this script again."
  exit 0
fi

domain=$(env_get DOMAIN)
[ -n "$domain" ] || { echo "DOMAIN is empty in $STACK/.env"; exit 1; }
env_set SITE_URL "https://$domain"
env_set API_EXTERNAL_URL "https://$domain"
env_set SUPABASE_PUBLIC_URL "https://$domain"

[ -f "$STACK/docker-compose.yml" ] || fetch_supabase
cp "$DEPLOY/docker-compose.override.yml" "$DEPLOY/Caddyfile" "$STACK/"
sync_functions
build_site

log "Start"
compose pull -q
compose up -d
migrate
compose restart functions
install_cron

log "Done"
echo "Site:     https://$domain/"
echo "API:      https://$domain/rest/v1, /functions/v1"
echo "Studio:   ssh -L 8000:127.0.0.1:8000 root@<vps>, then http://localhost:8000 (user $(env_get DASHBOARD_USERNAME))"
echo "Next: run scripts/deploy_vapi_assistant.py per business and point the Twilio webhooks to https://$domain/functions/v1/twilio-voice"
