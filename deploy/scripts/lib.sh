#!/usr/bin/env bash
# Shared steps of install.sh and update.sh. Paths are relative to the repository checkout on the VPS.
set -euo pipefail

DEPLOY="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO="$(cd "$DEPLOY/.." && pwd)"
STACK="$DEPLOY/stack"
SUPABASE_REF="${SUPABASE_REF:-master}"   # branch or commit of github.com/supabase/supabase

log() { printf '\n== %s\n' "$*"; }
compose() { (cd "$STACK" && docker compose "$@"); }

# Value of KEY in the stack .env
env_get() { grep -E "^$1=" "$STACK/.env" | tail -n1 | cut -d= -f2-; }

# Set KEY=VALUE in the stack .env (replace or append)
env_set() {
  if grep -qE "^$1=" "$STACK/.env"; then
    sed -i "s|^$1=.*|$1=$2|" "$STACK/.env"
  else
    printf '%s=%s\n' "$1" "$2" >> "$STACK/.env"
  fi
}

rand() { openssl rand -hex "${1:-32}"; }
b64url() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }

# HS256 JWT for a Supabase role (anon / service_role), valid 10 years
make_jwt() {
  local role="$1" secret="$2" now exp header payload sig
  now=$(date +%s); exp=$((now + 10 * 365 * 24 * 3600))
  header=$(printf '{"alg":"HS256","typ":"JWT"}' | b64url)
  payload=$(printf '{"role":"%s","iss":"supabase","iat":%d,"exp":%d}' "$role" "$now" "$exp" | b64url)
  sig=$(printf '%s.%s' "$header" "$payload" | openssl dgst -sha256 -hmac "$secret" -binary | b64url)
  printf '%s.%s.%s' "$header" "$payload" "$sig"
}

# Official Supabase docker/ folder -> deploy/stack (keeps an existing .env and data volumes)
fetch_supabase() {
  log "Supabase docker files ($SUPABASE_REF)"
  local src="$DEPLOY/.supabase-src"
  rm -rf "$src"
  git clone --filter=blob:none --no-checkout https://github.com/supabase/supabase.git "$src"
  git -C "$src" sparse-checkout set docker
  git -C "$src" checkout "$SUPABASE_REF"
  echo "Supabase commit: $(git -C "$src" rev-parse HEAD)"
  mkdir -p "$STACK"
  # Do not overwrite the database and storage data of a running install
  rsync -a --exclude 'volumes/db/data' --exclude 'volumes/storage' "$src/docker/" "$STACK/"
  rm -rf "$src"
  cp "$DEPLOY/docker-compose.override.yml" "$DEPLOY/Caddyfile" "$STACK/"
}

# supabase/functions -> stack/volumes/functions, with the project's router as main
sync_functions() {
  log "Edge Functions"
  local dst="$STACK/volumes/functions"
  find "$dst" -mindepth 1 -maxdepth 1 ! -name main -exec rm -rf {} +
  rsync -a --delete --exclude main "$REPO/supabase/functions/" "$dst/"
  mkdir -p "$dst/main"
  cp "$DEPLOY/functions-main/index.ts" "$dst/main/index.ts"
}

# docs/ -> stack/site, every config.js pointed at this domain and anon key
build_site() {
  log "Site"
  local site="$STACK/site" domain anon
  domain=$(env_get DOMAIN); anon=$(env_get ANON_KEY)
  rm -rf "$site"
  rsync -a --exclude '*.md' --exclude '*.pdf' "$REPO/docs/" "$site/"
  find "$site" -name config.js -print0 | while IFS= read -r -d '' f; do
    sed -i -E \
      -e "s#(supabaseUrl: *)\"[^\"]*\"#\1\"https://$domain\"#" \
      -e "s#(supabaseAnonKey: *)\"[^\"]*\"#\1\"$anon\"#" \
      -e "s#(publicUrl: *)\"[^\"]*\"#\1\"\"#" "$f"
    echo "  $f"
  done
}

# Apply supabase/migrations/*.sql that are not applied yet (same table as the Supabase CLI)
migrate() {
  log "Database migrations"
  local psql=(compose exec -T db psql -v ON_ERROR_STOP=1 -U postgres -d postgres -qtA)
  echo -n "Waiting for the storage schema"
  for _ in $(seq 1 60); do
    [ "$("${psql[@]}" -c "select to_regclass('storage.buckets') is not null" 2>/dev/null)" = "t" ] && break
    echo -n "."; sleep 5
  done
  echo
  "${psql[@]}" -c "create schema if not exists supabase_migrations;
    create table if not exists supabase_migrations.schema_migrations (version text primary key, name text, statements text[]);"
  for f in "$REPO"/supabase/migrations/*.sql; do
    local base version
    base=$(basename "$f" .sql); version=${base%%_*}
    if [ -z "$("${psql[@]}" -c "select 1 from supabase_migrations.schema_migrations where version = '$version'")" ]; then
      echo "  apply $base"
      { echo "begin;"; cat "$f"; echo; echo "insert into supabase_migrations.schema_migrations (version, name) values ('$version', '${base#*_}');"; echo "commit;"; } \
        | "${psql[@]}"
    fi
  done
}

# Reminders every 15 minutes and a nightly backup
install_cron() {
  log "Cron jobs"
  cat > /etc/cron.d/crm-demo <<EOF
SHELL=/bin/bash
*/15 * * * * root $DEPLOY/scripts/reminders.sh >> /var/log/crm-reminders.log 2>&1
30 3 * * * root $DEPLOY/scripts/backup.sh >> /var/log/crm-backup.log 2>&1
EOF
  chmod 644 /etc/cron.d/crm-demo
}
