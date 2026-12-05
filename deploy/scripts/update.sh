#!/usr/bin/env bash
# Update the code on the VPS: pull the repository, copy functions and pages, apply new migrations.
#   sudo bash deploy/scripts/update.sh
# Set SUPABASE_REF=<commit> and add --stack to also refresh the Supabase docker files.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

[ -f "$STACK/.env" ] || { echo "Not installed: run install.sh first."; exit 1; }

log "git pull"
git -C "$REPO" pull --ff-only

[ "${1:-}" = "--stack" ] && fetch_supabase
cp "$DEPLOY/docker-compose.override.yml" "$DEPLOY/Caddyfile" "$STACK/"
sync_functions
build_site

compose up -d
migrate
compose restart functions caddy
log "Updated"
