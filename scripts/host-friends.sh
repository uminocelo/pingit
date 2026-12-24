#!/usr/bin/env bash
# Share this Pingit with friends through an ngrok tunnel until Ctrl+C.
set -euo pipefail
cd "$(dirname "$0")/.."
for tool in docker ngrok curl; do
  command -v "$tool" >/dev/null || { echo "Install $tool first. See HOSTING.md." >&2; exit 1; }
done
port=${PINGIT_PORT:-3000}
log=$(mktemp)
tunnel=""
started=""
finish() {
  trap - EXIT INT TERM
  if [[ -n "$tunnel" ]]; then kill "$tunnel" 2>/dev/null || true; fi
  if [[ -n "$started" ]]; then
    docker compose stop pingit >/dev/null 2>&1 || true
    echo "Sharing stopped. Run 'docker compose up -d' to play on this computer only."
  fi
  rm -f -- "$log"
}
trap finish EXIT
trap 'exit 0' INT TERM

# Without inspection ngrok keeps no copy of requests or session cookies.
ngrok http "127.0.0.1:$port" --inspect=false --log stdout --log-format json >"$log" 2>&1 &
tunnel=$!
url=""
for _ in $(seq 30); do
  url=$(sed -n 's/.*"url":"\(https:[^"]*\)".*/\1/p' "$log" | tail -1)
  [[ -n "$url" ]] && break
  kill -0 "$tunnel" 2>/dev/null || break
  sleep 0.5
done
if [[ -z "$url" ]]; then
  echo "ngrok did not start:" >&2
  sed -n 's/.*"err":"\([^"]*\)".*/\1/p' "$log" | tail -2 >&2
  exit 1
fi

# The local OAuth App only works on localhost. GitHub sign-in for friends
# needs its own OAuth App for this address, kept in .env.friends.
files=()
if [[ -f .env ]]; then files+=(--env-file .env); fi
if [[ -f .env.friends ]]; then
  files+=(--env-file .env.friends)
else
  export GITHUB_CLIENT_ID="" GITHUB_CLIENT_SECRET=""
  echo "Friends can play with nicknames. To add GitHub sign-in, see HOSTING.md."
fi
export APP_URL="$url" TRUST_PROXY=1
started=1
docker compose ${files[@]+"${files[@]}"} up -d --build
for _ in $(seq 60); do
  curl -fsS -o /dev/null "http://127.0.0.1:$port/healthz" 2>/dev/null && break
  sleep 0.5
done
curl -fsS -o /dev/null "http://127.0.0.1:$port/healthz" ||
  { echo "Pingit did not start. Run 'docker compose logs pingit'." >&2; exit 1; }

# Keep a Mac awake while sharing. Closing the lid still puts it to sleep.
if command -v caffeinate >/dev/null; then caffeinate -i -w "$tunnel" & fi
echo
echo "Pingit is ready for friends: $url"
echo "Use this link yourself too. Anyone who has it can join. Press Ctrl+C to stop."
wait "$tunnel" || true
echo "The tunnel closed." >&2
