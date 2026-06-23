# bench/

**Read-only directory for the agent.** Contains the reproducible benchmark.

## Benchmark requirements

1. **Fixed load.** Same number of VUs (virtual users), same duration, same endpoint. No randomization across runs.
2. **Parseable output.** Must print metrics in grepable format or JSON parseable by `templates/gate.sh`.
3. **Reproducible.** Same machine → same result ±5% (acceptable noise). If there's >5% variation between identical runs, the gate is lying and needs adjustment.

## Default: k6

`gate.sh` assumes k6 by default. Install:

```bash
# macOS
brew install k6
# Linux
sudo gpg -k && \
  sudo gpg --no-default-keyring --keyring /usr/share/keyrings/k6-archive-keyring.gpg --keyserver hkp://keyserver.ubuntu.com:80 --recv-keys C5AD17C747E3415A3642D57D77C6C491D6AC1D69 && \
  echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] https://dl.k6.io/deb stable main" | sudo tee /etc/apt/sources.list.d/k6.list && \
  sudo apt update && sudo apt install k6
```

## bench.k6.js (template)

```js
import http from 'k6/http';
import { check } from 'k6';

// FIXED load. Do not randomize across runs.
export const options = {
  vus: 50,
  duration: '30s',
  thresholds: {
    // The threshold is informational — the gate parses the actual number.
    http_req_failed: ['rate<0.01'],
  },
};

const BASE = __ENV.BASE_URL || 'http://127.0.0.1:3030';
const PATH = __ENV.BENCH_PATH || '/users/search?q=john';

export default function () {
  const res = http.get(`${BASE}${PATH}`);
  check(res, {
    'status 200': (r) => r.status === 200,
  });
}
```

Run standalone (debug):

```bash
k6 run bench/bench.k6.js
```

## Adapting to other runners

- **autocannon** (Node.js): prints JSON by default. The `gate.sh` parser should extract `p95` and `requests.average` from the JSON.
- **wrk** (C): plain text output. Requires custom regex in the parser.
- **hey** (Go): similar to wrk.
- **vegeta** (Go): JSON or text, very flexible.

If you switch runners, adjust the `parse_k6_output` function in `gate.sh`.

## Multi-endpoint case

If the endpoint has variability (different params, pagination, filters), use a `scenarios` block in k6 with fixed weights — but total load must remain constant across runs.

```js
export const options = {
  scenarios: {
    search_short: {
      executor: 'constant-vus', vus: 30, duration: '30s',
      exec: 'searchShort',
    },
    search_long: {
      executor: 'constant-vus', vus: 20, duration: '30s',
      exec: 'searchLong',
    },
  },
};
function searchShort() { http.get(`${BASE}/users/search?q=jo`); }
function searchLong()  { http.get(`${BASE}/users/search?q=john+doe+legacy`); }
```

## Noise and reliability

- **Expected variation**: 3-5% between identical runs. If the agent sees deltas <5%, repeat the run once to confirm before keeping.
- **Warmup**: `gate.sh` already does N warmup requests before measuring (default 50).
- **GC**: GC'd languages (JS, Go, Java) may have pauses. Consider reporting P99 alongside P95 to detect outliers.
- **Port contention**: ensure the port is free before each run (`lsof -i :3030` should be empty between runs).
