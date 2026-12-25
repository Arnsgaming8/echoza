#!/bin/bash
# Echoza watchdog: restart dead services and an unresponsive backend.
# Runs every minute via cron. Skips restarts while memory is critically low,
# because restarting into an OOM state is what made the outage worse.

HEALTH_URL="http://127.0.0.1:3001/api/health"
LOG="/home/ubuntu/echoza/watchdog.log"
APP_DIR="/home/ubuntu/echoza/server"
PM2=/usr/lib/node_modules/pm2/bin/pm2

log() { echo "$(date -Is) $*" >> "$LOG"; }

# keep the log bounded
if [ -f "$LOG" ] && [ "$(stat -c%s "$LOG")" -gt 1048576 ]; then
  tail -n 2000 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"
fi

AVAIL_KB=$(awk '/MemAvailable/ {print $2}' /proc/meminfo)
if [ "${AVAIL_KB:-0}" -lt 102400 ]; then
  log "SKIP restarts: only $((AVAIL_KB / 1024))MB available"
  exit 0
fi

for svc in nginx coturn pm2-ubuntu; do
  if ! systemctl is-active --quiet "$svc"; then
    log "$svc is inactive, starting it"
    sudo -n systemctl restart "$svc" >>"$LOG" 2>&1
  fi
done

if curl -fsS --max-time 8 "$HEALTH_URL" > /dev/null 2>&1; then
  exit 0
fi

log "HEALTH CHECK FAILED - recovering"
$PM2 ping > /dev/null 2>&1

if $PM2 describe echoza > /dev/null 2>&1; then
  $PM2 restart echoza --update-env >> "$LOG" 2>&1
  log "pm2 restarted echoza"
else
  cd "$APP_DIR" && $PM2 start ecosystem.config.cjs --update-env >> "$LOG" 2>&1
  log "pm2 started echoza from ecosystem config"
fi

sleep 6
if curl -fsS --max-time 8 "$HEALTH_URL" > /dev/null 2>&1; then
  log "RECOVERY OK - backend healthy"
else
  log "RECOVERY FAILED - backend still down"
fi
