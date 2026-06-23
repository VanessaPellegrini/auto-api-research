#!/usr/bin/env bash
# gate.sh — orchestrates one run of the auto-api-research loop.
#
# Reads environment variables (with defaults):
#   START_CMD     — command that starts the server (e.g. "bun run src/index.ts")
#   PORT          — port the server listens on (default 3030)
#   HEALTH_PATH   — health check path (default /health)
#   BENCH_CMD     — benchmark command (default "k6 run bench/bench.k6.js")
#   TEST_CMD      — endpoint test command (default "bun test")
#   WARMUP_REQS   — warmup requests before measuring (default 50)
#   BENCH_TIMEOUT — total timeout in seconds (default 180)
#
# Output (stdout): metrics in grepable format. Everything else to stderr/run.log.
# Exit codes: 0=OK, 1=tests failed, 2=server didn't start, 3=benchmark crashed, 124=timeout.

set -euo pipefail

START_CMD="${START_CMD:-bun run src/index.ts}"
PORT="${PORT:-3030}"
HEALTH_PATH="${HEALTH_PATH:-/health}"
BENCH_CMD="${BENCH_CMD:-k6 run bench/bench.k6.js}"
TEST_CMD="${TEST_CMD:-bun test}"
WARMUP_REQS="${WARMUP_REQS:-50}"
BENCH_TIMEOUT="${BENCH_TIMEOUT:-180}"

SERVER_PID=""
cleanup() {
  if [[ -n "$SERVER_PID" ]] && kill -0 "$SERVER_PID" 2>/dev/null; then
    kill "$SERVER_PID" 2>/dev/null || true
    wait "$SERVER_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

echo "=== gate.sh start $(date -u +%FT%TZ) ===" >&2

# 1. Tests first (contract is non-negotiable)
echo "--- running tests ---" >&2
if ! $TEST_CMD >&2 2>&1; then
  echo "tests_passed: false"
  echo "=== gate.sh end (tests failed) ===" >&2
  exit 1
fi
echo "tests_passed: true"

# 2. Start server
echo "--- starting server: $START_CMD ---" >&2
$START_CMD >&2 2>&1 &
SERVER_PID=$!

# 3. Wait for health check (up to 30s)
echo "--- waiting for health check on :$PORT$HEALTH_PATH ---" >&2
for i in $(seq 1 60); do
  if curl -fsS "http://127.0.0.1:$PORT$HEALTH_PATH" -o /dev/null 2>/dev/null; then
    break
  fi
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    echo "=== gate.sh end (server died during warmup) ===" >&2
    exit 2
  fi
  sleep 0.5
done

if ! curl -fsS "http://127.0.0.1:$PORT$HEALTH_PATH" -o /dev/null 2>/dev/null; then
  echo "=== gate.sh end (health check never passed) ===" >&2
  exit 2
fi

# 4. Warmup (JIT, connection pool, caches)
echo "--- warmup: $WARMUP_REQS requests ---" >&2
for i in $(seq 1 "$WARMUP_REQS"); do
  curl -fsS "http://127.0.0.1:$PORT$HEALTH_PATH" -o /dev/null 2>/dev/null || true
done

# 5. Capture server RSS before benchmark
PEAK_RSS_KB_BEFORE=$(ps -o rss= -p "$SERVER_PID" 2>/dev/null | tr -d ' ' || echo 0)

# 6. Run benchmark with timeout
echo "--- running benchmark: $BENCH_CMD ---" >&2
BENCH_OUTPUT_FILE=$(mktemp)
if ! timeout "$BENCH_TIMEOUT" bash -c "$BENCH_CMD" >"$BENCH_OUTPUT_FILE" 2>&1; then
  EXIT_CODE=$?
  cat "$BENCH_OUTPUT_FILE" >&2
  rm -f "$BENCH_OUTPUT_FILE"
  echo "=== gate.sh end (benchmark failed, exit $EXIT_CODE) ===" >&2
  exit 3
fi

# 7. Peak RSS after benchmark
PEAK_RSS_KB_AFTER=$(ps -o rss= -p "$SERVER_PID" 2>/dev/null | tr -d ' ' || echo 0)
PEAK_RSS_KB=$((PEAK_RSS_KB_AFTER > PEAK_RSS_KB_BEFORE ? PEAK_RSS_KB_AFTER : PEAK_RSS_KB_BEFORE))
PEAK_RSS_MB=$(awk "BEGIN { printf \"%.1f\", $PEAK_RSS_KB / 1024 }")
echo "peak_rss_mb: $PEAK_RSS_MB"

# 8. Parse benchmark output.
#    k6 with --quiet prints JSON at the end; this parser assumes extended format.
#    Adapt parsing to the actual bench runner (autocannon prints JSON, wrk text).
parse_k6_output() {
  local f="$1"
  python3 - "$f" <<'PY' 2>/dev/null || true
import json, re, sys
text = open(sys.argv[1]).read()
# k6 summary JSON: look for lines with p(95), http_reqs, http_req_failed
m = re.findall(r'\{.*"metrics".*?\}', text, re.DOTALL)
for candidate in m:
    try:
        d = json.loads(candidate)
        metrics = d.get("metrics", {})
        p95 = metrics.get("http_req_duration", {}).get("p(95)")
        if p95 is not None:
            print(f"p95_latency_ms: {p95:.1f}")
        rps = metrics.get("http_reqs", {}).get("rate")
        if rps is not None:
            print(f"req_per_sec: {int(rps)}")
        err = metrics.get("http_req_failed", {}).get("rate")
        if err is not None:
            print(f"error_rate: {err:.3f}")
        avg = metrics.get("http_req_duration", {}).get("avg")
        if avg is not None:
            print(f"avg_latency_ms: {avg:.1f}")
        p99 = metrics.get("http_req_duration", {}).get("p(99)")
        if p99 is not None:
            print(f"p99_latency_ms: {p99:.1f}")
        sys.exit(0)
    except Exception:
        continue
# fallback: regex plain lines
for pat, key in [
    (r'p\(?95\)?[:\s]+([\d.]+)\s*ms?', "p95_latency_ms"),
    (r'http_reqs[:\s]+([\d.]+)', "req_per_sec"),
]:
    mm = re.search(pat, text)
    if mm:
        print(f"{key}: {mm.group(1)}")
PY
}
parse_k6_output "$BENCH_OUTPUT_FILE"
cat "$BENCH_OUTPUT_FILE" >&2  # rest of output goes to run.log
rm -f "$BENCH_OUTPUT_FILE"

echo "--- summary ---" >&2
echo "=== gate.sh end $(date -u +%FT%TZ) ===" >&2
exit 0
