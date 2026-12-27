#!/usr/bin/env bash
# Runs on the Oracle server. Deploys the release archive built by GitHub Actions.
# Usage: bash deploy-oracle-server.sh <commit-sha> <release-tarball>
set -euo pipefail

SHA="${1:?commit sha required}"
TARBALL="${2:?release archive path required}"
APP="/home/ubuntu/echoza"
PM2="/usr/lib/node_modules/pm2/bin/pm2"
BACKUPS="/home/ubuntu/backups"

cd "$APP"

OLD_SHA="$(git rev-parse HEAD)"
git fetch --prune origin master
git reset --hard "$SHA"

if ! git diff --quiet "$OLD_SHA" "$SHA" -- server/package.json server/package-lock.json; then
  echo "Server dependencies changed; installing production packages..."
  npm ci --omit=dev --prefix server --no-audit --no-fund
fi

mkdir -p "$BACKUPS"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
tar -czf "$BACKUPS/client-dist-$STAMP.tar.gz" -C client dist
tar -czf "$BACKUPS/server-dist-$STAMP.tar.gz" -C server dist
ls -1t "$BACKUPS"/client-dist-*.tar.gz 2>/dev/null | tail -n +21 | xargs -r rm -f
ls -1t "$BACKUPS"/server-dist-*.tar.gz 2>/dev/null | tail -n +21 | xargs -r rm -f

rm -rf "$APP/.release-stage"
mkdir -p "$APP/.release-stage"
tar -xzf "$TARBALL" -C "$APP/.release-stage"
rm -rf client/dist.new server/dist.new client/dist.old server/dist.old
mv "$APP/.release-stage/client/dist" client/dist.new
mv "$APP/.release-stage/server/dist" server/dist.new
mv client/dist client/dist.old
mv server/dist server/dist.old
mv client/dist.new client/dist
mv server/dist.new server/dist
rm -rf "$APP/.release-stage" "$TARBALL"

cd "$APP/server"
"$PM2" startOrRestart ecosystem.config.cjs --update-env

HEALTHY=0
for _ in $(seq 1 30); do
  if curl -fsS --max-time 5 http://127.0.0.1:3001/api/health >/dev/null 2>&1; then
    HEALTHY=1
    break
  fi
  sleep 2
done

cd "$APP"
if [ "$HEALTHY" != "1" ]; then
  echo "Health check failed; rolling back to previous build." >&2
  rm -rf client/dist server/dist
  mv client/dist.old client/dist
  mv server/dist.old server/dist
  cd "$APP/server"
  "$PM2" startOrRestart ecosystem.config.cjs --update-env
  exit 1
fi

curl -fsS --max-time 5 http://127.0.0.1:3001/api/health
echo
echo "Deployed $SHA"
