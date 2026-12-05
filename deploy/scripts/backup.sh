#!/usr/bin/env bash
# Database dump and a copy of the stored files (recordings). Keeps 14 days in deploy/backups/.
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

dir="$DEPLOY/backups"; stamp=$(date +%F-%H%M)
mkdir -p "$dir"
compose exec -T db pg_dump -U postgres -d postgres -Fc > "$dir/db-$stamp.dump"
tar -czf "$dir/storage-$stamp.tar.gz" -C "$STACK/volumes" storage
find "$dir" -type f -mtime +14 -delete
echo "$(date -Is) backup $stamp done"
