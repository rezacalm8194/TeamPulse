#!/usr/bin/env bash
set -euo pipefail

site=/home/pachim/staging.teampulse.ir
production_health=http://127.0.0.1:3001/api/health
staging_health=http://127.0.0.1:3002/api/health
expected="${1:-}"

health() {
  curl -fsS --max-time 4 "$1" | node -e '
    const body = JSON.parse(require("fs").readFileSync(0, "utf8"));
    const staging = process.argv[1] === "staging";
    if (body.status !== "ok" || (body.environment === "staging") !== staging) process.exit(1);
  ' "$2"
}

staging_pids() {
  local pid
  for pid in $(pgrep -u "$(id -u)" -fx '/usr/bin/node backend/staging-server\.js' || true); do
    if [[ "$(readlink -f "/proc/$pid/cwd" 2>/dev/null || true)" == "$site" ]]; then
      printf '%s\n' "$pid"
    fi
  done
}

cd "$site"
[[ "$(pwd -P)" == "$site" ]] || { echo 'Unexpected staging checkout path' >&2; exit 1; }
[[ "$(git branch --show-current)" == staging ]] || { echo 'Expected staging branch' >&2; exit 1; }
[[ -z "$(git status --porcelain)" ]] || { echo 'Staging checkout has local changes' >&2; exit 1; }
health "$production_health" production
# Run the final production check on failures as well as successful releases.
trap 'code=$?; trap - EXIT; health "$production_health" production || code=1; exit "$code"' EXIT
old="$(staging_pids)"
[[ "$old" =~ ^[0-9]+$ ]] || { echo 'Expected one supervised staging process in the staging checkout' >&2; exit 1; }

git fetch origin staging
release="$(git rev-parse FETCH_HEAD)"
[[ -z "$expected" || "$release" == "$expected" ]] || { echo 'Push the selected staging commit separately before deploying' >&2; exit 1; }
git merge --ff-only "$release"
[[ "$(git rev-parse HEAD)" == "$release" ]] || { echo 'Staging checkout is ahead of the published branch' >&2; exit 1; }

npm --prefix backend ci --omit=dev
/usr/bin/node backend/staging-server.js --check-config
node scripts/precompress-assets.js

[[ "$(staging_pids)" == "$old" ]] || { echo 'Staging process changed during deployment' >&2; exit 1; }
# Pachim supervisord restarts its own staging program after SIGTERM.
kill -TERM "$old"
for ((i = 0; i < 40; i++)); do
  sleep 1
  new="$(staging_pids)"
  if [[ "$new" =~ ^[0-9]+$ && "$new" != "$old" ]] && health "$staging_health" staging; then
    echo "Staging restarted (PID $new)"
    exit 0
  fi
done
echo 'Staging did not become healthy on port 3002' >&2
exit 1
