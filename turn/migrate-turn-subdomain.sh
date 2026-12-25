#!/bin/bash
# Migrate TURN-TLS from turns:echozachat.com:4433 to turns:turn.echozachat.com:4433
# Run AFTER adding the DNS record:  turn.echozachat.com  A  161.153.23.76  (GREY cloud)
set -euo pipefail

SERVER_IP="161.153.23.76"
TURN_HOST="turn.echozachat.com"
ENV_FILE="/home/ubuntu/echoza/server/.env"
CERT_DIR="/etc/letsencrypt/live/echozachat.com"

echo "=== Step 1: DNS check ==="
RESOLVED=$(getent hosts "$TURN_HOST" | awk '{print $1}' | head -1 || true)
if [ -z "$RESOLVED" ]; then
  echo "FAIL: $TURN_HOST does not resolve yet."
  echo "Add this record in Cloudflare (GREY cloud / DNS only), wait for propagation, re-run:"
  echo "  Type: A   Name: turn   Content: $SERVER_IP   Proxy: DNS only"
  exit 1
fi
if [ "$RESOLVED" != "$SERVER_IP" ]; then
  echo "FAIL: $TURN_HOST resolves to $RESOLVED, expected $SERVER_IP"
  exit 1
fi
echo "OK: $TURN_HOST -> $RESOLVED"

echo ""
echo "=== Step 2: Reissue cert with turn.echozachat.com SAN ==="
sudo certbot certonly --nginx --non-interactive --agree-tos --expand \
  -d echozachat.com -d turn.echozachat.com

echo ""
echo "=== Step 3: Verify cert now covers the subdomain ==="
SANS=$(sudo openssl x509 -in "$CERT_DIR/fullchain.pem" -noout -text | grep -A1 "Subject Alternative Name" | tail -1)
echo "SANS: $SANS"
if ! echo "$SANS" | grep -q "turn.echozachat.com"; then
  echo "FAIL: cert does not cover turn.echozachat.com"
  exit 1
fi

echo ""
echo "=== Step 4: Copy cert to coturn + restart (same as renewal hook) ==="
sudo cp -f "$CERT_DIR/fullchain.pem" /etc/echoza-turn/fullchain.pem
sudo cp -f "$CERT_DIR/privkey.pem" /etc/echoza-turn/privkey.pem
sudo chown turnserver:turnserver /etc/echoza-turn/fullchain.pem /etc/echoza-turn/privkey.pem
sudo chmod 644 /etc/echoza-turn/fullchain.pem /etc/echoza-turn/privkey.pem
sudo systemctl restart coturn
sleep 2
sudo systemctl is-active coturn

echo ""
echo "=== Step 5: Point app at the new TURN-TLS host ==="
sudo cp "$ENV_FILE" "$ENV_FILE.bak-turn"
sudo sed -i "s|^TURN_TLS_URL=.*|TURN_TLS_URL=turns:${TURN_HOST}:4433|" "$ENV_FILE"
grep -E "^TURN_URL|^TURN_TLS_URL" "$ENV_FILE"
cd /home/ubuntu/echoza/server && pm2 restart echoza --update-env >/dev/null 2>&1
sleep 8

echo ""
echo "=== Step 6: Verify TLS handshake on the new host:4433 ==="
echo | timeout 8 openssl s_client -connect "$TURN_HOST:4433" -servername "$TURN_HOST" 2>/dev/null \
  | grep -E "subject=|issuer=" | head -2

echo ""
echo "=== Step 7: Verify /api/ice-config now advertises the subdomain ==="
curl -s --max-time 8 https://echozachat.com/api/ice-config | python3 -m json.tool

echo ""
echo "DONE. Once echozachat.com is flipped to orange cloud, TURN-TLS keeps working via $TURN_HOST."
