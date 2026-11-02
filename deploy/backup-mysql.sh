#!/usr/bin/env bash
# Usage: backup-mysql.sh ENV_FILE COMPOSE_FILE OUTPUT_DIRECTORY
set -euo pipefail
umask 077
[[ $# == 3 ]] || { echo 'Usage: backup-mysql.sh ENV_FILE COMPOSE_FILE OUTPUT_DIRECTORY' >&2; exit 2; }
env_file=$1
compose_file=$2
output_dir=$3
docker_bin=${DOCKER_BIN:-docker}
mkdir -p "$output_dir"
output_dir=$(cd "$output_dir" && pwd)
archive="$output_dir/xmarching-$(date -u +%Y%m%dT%H%M%SZ)-$$.sql.gz"
temporary=$(mktemp "$output_dir/.backup.XXXXXX")
trap 'rm -f "$temporary"' EXIT
"$docker_bin" compose --env-file "$env_file" -f "$compose_file" exec -T mysql sh -c \
  'MYSQL_PWD="$MYSQL_PASSWORD" exec mysqldump -u "$MYSQL_USER" --single-transaction --quick --routines --triggers --events --no-tablespaces --set-gtid-purged=OFF "$MYSQL_DATABASE"' | gzip -c > "$temporary"
gzip -t "$temporary"
mv "$temporary" "$archive"
(cd "$output_dir" && shasum -a 256 "$(basename "$archive")") > "$archive.sha256"
printf 'Backup saved: %s\n' "$archive"
