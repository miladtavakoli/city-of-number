#!/usr/bin/env bash
# Usage: ./deploy.sh [up|down|restart|logs|status]     (PORT=8080 ./deploy.sh uses another port)
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
export PORT="${PORT:-9884}"

die() { echo "Error: $*" >&2; exit 1; }
command -v docker >/dev/null || die "Docker is not installed. See https://docs.docker.com/engine/install/"
if docker compose version >/dev/null 2>&1; then dc=(docker compose)
elif command -v docker-compose >/dev/null; then dc=(docker-compose)
else die "The Docker Compose plugin is not installed."; fi
docker info >/dev/null 2>&1 || die "Cannot reach the Docker daemon. Start Docker, or run this with sudo."

case "${1:-up}" in
  up)
    # The old container keeps serving until the new image has been built.
    "${dc[@]}" build
    "${dc[@]}" up -d --remove-orphans
    echo "Waiting for the game to answer..."
    for _ in $(seq 1 40); do
      id="$("${dc[@]}" ps -q web)"
      state="$(docker inspect -f '{{.State.Health.Status}}' "$id" 2>/dev/null || true)"
      if [ "$state" = healthy ]; then
        ip="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
        echo "Ready: http://localhost:${PORT}"
        if [ -n "$ip" ]; then echo "On the network: http://${ip}:${PORT}"; fi
        exit 0
      fi
      sleep 1
    done
    "${dc[@]}" logs --tail 40 web
    die "The container did not become healthy."
    ;;
  down) "${dc[@]}" down ;;
  restart) "${dc[@]}" restart ;;
  logs) "${dc[@]}" logs -f --tail 100 ;;
  status) "${dc[@]}" ps ;;
  *) die "Unknown command: $1. Use up, down, restart, logs or status." ;;
esac
