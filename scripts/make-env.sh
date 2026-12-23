#!/bin/sh
# Создаёт .env для make run. Готовый файл не трогает.
set -eu
cd "$(dirname "$0")/.."
[ -f .env ] && exit 0

# Ключи из server/.env, если проект уже запускали без Docker.
from_server() {
  [ -f server/.env ] || return 0
  sed -n "s/^$1=//p" server/.env | tr -d '\r' | tail -n 1
}

client_id=$(from_server GITHUB_CLIENT_ID)
client_secret=$(from_server GITHUB_CLIENT_SECRET)
session_secret=$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')

umask 077
while IFS= read -r line || [ -n "$line" ]; do
  case "$line" in
    GITHUB_CLIENT_ID=*) printf 'GITHUB_CLIENT_ID=%s\n' "$client_id" ;;
    GITHUB_CLIENT_SECRET=*) printf 'GITHUB_CLIENT_SECRET=%s\n' "$client_secret" ;;
    SESSION_SECRET=*) printf 'SESSION_SECRET=%s\n' "$session_secret" ;;
    *) printf '%s\n' "$line" ;;
  esac
done < .env.example > .env.tmp
mv .env.tmp .env
echo 'Создан файл .env.'
