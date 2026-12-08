#!/usr/bin/env bash
# Runs on the server as ~/wow-crm-cicd/deploy.sh. The GitHub deploy key can run only this file.
# Takes a commit id, backs up the database, rebuilds, checks the site, and rolls back if it fails.
set -euo pipefail

BASE="$HOME/wow-crm-cicd"
REPO="$BASE/repo"
sha="${SSH_ORIGINAL_COMMAND:-${1:-}}"
[[ "$sha" =~ ^[0-9a-f]{40}$ ]] || { echo "Expected a commit id."; exit 1; }

exec 9>"$BASE/deploy.lock"
flock -n 9 || { echo "Another deploy is running."; exit 1; }

cd "$REPO"
git fetch --quiet origin main
git merge-base --is-ancestor "$sha" origin/main || { echo "Commit is not on main."; exit 1; }
git checkout --quiet --force "$sha"

compose() { docker compose --env-file "$BASE/.env" -f "$REPO/docker-compose.yml" "$@"; }
port="$(grep -E '^WEB_PORT=' "$BASE/.env" | cut -d= -f2 | tr -d '\r')"

# 1. Back up the database (keeps the newest 10)
if [ -n "$(compose ps -q --status running backend)" ]; then
    mkdir -p "$BASE/backups"
    compose exec -T backend python -c "import sqlite3; s=sqlite3.connect('/data/db.sqlite3'); d=sqlite3.connect('/data/backup.sqlite3'); s.backup(d); d.close()"
    compose cp backend:/data/backup.sqlite3 "$BASE/backups/db-$(date +%Y%m%d-%H%M%S).sqlite3"
    ls -1t "$BASE"/backups/db-*.sqlite3 | tail -n +11 | xargs -r rm --
fi

# 2. Remember the running images, then build and start the new ones
for name in backend web; do
    if docker image inspect "wow-crm-$name:latest" >/dev/null 2>&1; then
        docker tag "wow-crm-$name:latest" "wow-crm-$name:previous"
    fi
done
compose build
compose up -d

# 3. Health check
healthy() {
    for _ in $(seq 1 30); do
        curl -fsS -m 5 "http://localhost:${port:-80}/api/me" >/dev/null 2>&1 && return 0
        sleep 2
    done
    return 1
}
if healthy; then
    echo "Deployed $sha"
    exit 0
fi

# 4. Roll back the code (the database is not restored automatically)
echo "Health check failed. Rolling back."
compose logs --tail 50 backend || true
for name in backend web; do docker tag "wow-crm-$name:previous" "wow-crm-$name:latest"; done
compose up -d --no-build --force-recreate
healthy && echo "Previous version is running again." || echo "Rollback also failed. Check the server."
exit 1
