#!/usr/bin/env bash
# Only creates a NEW isolated database. Never overwrites the service database.
# Usage: restore-mysql-isolated.sh ENV_FILE COMPOSE_FILE ARCHIVE.sql.gz xmarching_restore_SUFFIX
set -euo pipefail
umask 077
[[ $# == 4 ]] || { echo 'Usage: restore-mysql-isolated.sh ENV_FILE COMPOSE_FILE ARCHIVE.sql.gz xmarching_restore_SUFFIX' >&2; exit 2; }
env_file=$1
compose_file=$2
archive=$3
restore_db=$4
docker_bin=${DOCKER_BIN:-docker}
[[ "$restore_db" =~ ^xmarching_restore_[a-z0-9]+$ ]] || { echo 'Only a new xmarching_restore_SUFFIX database is permitted' >&2; exit 2; }
[[ -f "$archive" && -f "$archive.sha256" ]] || { echo 'Archive and checksum required' >&2; exit 2; }
(cd "$(dirname "$archive")" && shasum -a 256 -c "$(basename "$archive").sha256")
gzip -t "$archive"
compose=("$docker_bin" compose --env-file "$env_file" -f "$compose_file")
root_sql() {
  "${compose[@]}" exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql -u root'
}
# Identifier is validated above. CREATE without IF NOT EXISTS intentionally refuses an existing target.
printf 'CREATE DATABASE `%s` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;\n' "$restore_db" | root_sql
# SQL can contain USE or qualified table names. Never execute the dump as root.
restore_user="xm_restore_$(openssl rand -hex 8)"
restore_password=$(openssl rand -hex 32)
user_created=false
cleanup() {
  result=$?
  trap - EXIT
  if [[ "$user_created" == true ]]; then
    if ! printf "DROP USER '%s'@'localhost';\n" "$restore_user" | root_sql >/dev/null; then
      echo "Temporary restore account cleanup failed: $restore_user; remove it before retrying" >&2
      [[ "$result" != 0 ]] || result=1
    fi
  fi
  exit "$result"
}
trap cleanup EXIT
printf "CREATE USER '%s'@'localhost' IDENTIFIED BY '%s';\n" "$restore_user" "$restore_password" | root_sql
user_created=true
grant_db=${restore_db//_/\\_}
printf "GRANT ALL PRIVILEGES ON \`%s\`.* TO '%s'@'localhost';\n" "$grant_db" "$restore_user" | root_sql
# Pass the short-lived password through stdin, not process arguments or logs.
{ printf '%s\n' "$restore_password"; gzip -dc "$archive"; } | \
  "${compose[@]}" exec -T mysql sh -c 'IFS= read -r MYSQL_PWD; export MYSQL_PWD; exec mysql --binary-mode=1 --local-infile=0 -u "$1" "$2"' sh "$restore_user" "$restore_db"
printf 'SELECT COUNT(*) AS successful_migrations FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL; SELECT COUNT(*) AS tables_restored FROM information_schema.tables WHERE table_schema=DATABASE();\n' | \
  "${compose[@]}" exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql -u root "$1"' sh "$restore_db"
printf 'Restored into isolated database: %s (no application traffic switched)\n' "$restore_db"
