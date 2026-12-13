#!/bin/sh
set -eu
: "${MAILPIT_WEB_PASSWORD:?Set a password for the Mailpit demo mailbox.}"

if [ "${#MAILPIT_WEB_PASSWORD}" -lt 16 ] || [ "${#MAILPIT_WEB_PASSWORD}" -gt 72 ]; then
  echo 'MAILPIT_WEB_PASSWORD must contain 16–72 characters.' >&2
  exit 1
fi

umask 077
printf '%s\n' "$MAILPIT_WEB_PASSWORD" | htpasswd -B -n -i demo > /tmp/mailpit.htpasswd
unset MAILPIT_WEB_PASSWORD

mailpit --listen 127.0.0.1:8025 --smtp 127.0.0.1:1025 --webroot /mailpit --max 100 &
mail_pid=$!
attempts=0
until wget -q -O /dev/null http://127.0.0.1:8025/mailpit/; do
  attempts=$((attempts + 1))
  if [ "$attempts" -ge 10 ] || ! kill -0 "$mail_pid" 2>/dev/null; then
    echo 'Mailpit did not start.' >&2
    exit 1
  fi
  sleep 1
done

PORT=3000 SMTP_HOST=127.0.0.1 SMTP_PORT=1025 node /app/server.js &
app_pid=$!
nginx -c /etc/nginx/render.conf -g 'daemon off;' &
proxy_pid=$!

wait -n "$mail_pid" "$app_pid" "$proxy_pid"