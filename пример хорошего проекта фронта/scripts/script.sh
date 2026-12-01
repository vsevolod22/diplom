#!/bin/bash
# tunnel-dev.sh - SSH port forwarding to the dev stand.
#
# macOS-compatible version for the system Bash 3.2.

set -euo pipefail

SSH_USER="v.sevka"
SSH_HOST="85.239.54.176"

SERVICES=(
  "8001 8001 gateway-api"
  "8002 8002 meeting-service"
  "8010 8010 chat-service"
  "8008 8008 cred-service"
  "5432 5432 postgres"
  "6432 6432 pgbouncer"
  "4222 4222 nats-jetstream"
  "8222 8222 nats-monitoring"
  "6379 6379 redis"
  "3000 3000 grafana"
  "9090 9090 prometheus"
  "3100 3100 loki"
  "8200 8200 vault"
  "9000 9000 minio-api"
  "9001 9001 minio-console"
)

CORE_SERVICES=(
  "8011 8011 notification-service"
  "8001 8001 gateway-api"
  "6432 6432 pgbouncer"
  "4222 4222 nats-jetstream"
  "8222 8222 nats-monitoring"
  "3000 3000 grafana"
  "3100 3100 loki"
)

stop_tunnels() {
  echo "Stopping existing tunnels to ${SSH_HOST}..."
  pkill -f "ssh.*${SSH_HOST}" 2>/dev/null || true
  echo "Done."
}

copy_service_list() {
  local list_name=$1
  local raw

  eval "raw=(\"\${${list_name}[@]}\")"
  SERVICE_LIST=("${raw[@]}")
}

print_services() {
  local list_name=$1
  local line local_port remote_port desc

  copy_service_list "$list_name"

  echo ""
  echo "Forwarded services:"
  printf "  %-14s %-8s %s\n" "LOCAL" "REMOTE" "SERVICE"
  printf "  %-14s %-8s %s\n" "-------------" "-------" "-------------------"

  while IFS=' ' read -r local_port remote_port desc; do
    printf "  localhost:%-4s :%-7s %s\n" "$local_port" "$remote_port" "$desc"
  done <<EOF
$(printf '%s\n' "${SERVICE_LIST[@]}" | sort -n -k1,1)
EOF

  echo ""
}

start_tunnels() {
  local list_name=$1
  local label=$2
  local line local_port remote_port desc
  local ssh_args

  copy_service_list "$list_name"

  echo "Starting SSH tunnels [${label}] -> ${SSH_USER}@${SSH_HOST}"
  print_services "$list_name"

  ssh_args=(
    -N
    -o ServerAliveInterval=30
    -o ServerAliveCountMax=3
    -o ExitOnForwardFailure=yes
  )

  for line in "${SERVICE_LIST[@]}"; do
    read -r local_port remote_port desc <<EOF
${line}
EOF
    ssh_args+=(-L "${local_port}:127.0.0.1:${remote_port}")
  done

  echo "Opening SSH tunnel. Press Ctrl+C to stop."
  exec ssh "${ssh_args[@]}" "${SSH_USER}@${SSH_HOST}"
}

MODE="${1:-all}"

case "$MODE" in
  stop)
    stop_tunnels
    ;;
  core)
    start_tunnels CORE_SERVICES "core"
    ;;
  all)
    start_tunnels SERVICES "all"
    ;;
  *)
    echo "Unknown mode: $MODE. Use: all | core | stop"
    exit 1
    ;;
esac
