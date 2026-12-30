# Retry only idempotent reads. Discard partial stdout from failed attempts.
remote_read() {
  local attempt result
  for attempt in 1 2 3; do
    if result=$(git -c http.lowSpeedLimit=1 -c http.lowSpeedTime=12 "$@"); then
      printf '%s\n' "$result"
      return 0
    fi
    if (( attempt < 3 )); then sleep "$attempt"; fi
  done
  return 1
}
