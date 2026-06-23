// bench/bench.k6.js — reproducible benchmark for the Hono example.
// FIXED configuration. The agent must NOT touch this file.

import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  vus: 50,
  duration: '30s',
  thresholds: {
    http_req_failed: ['rate<0.01'],
  },
};

const BASE = __ENV.BASE_URL || 'http://127.0.0.1:3030';

// Fixed query mix. Same scenario every run for comparability.
const QUERIES = ['john', 'alice', 'a', 'smith', 'lee'];

export default function () {
  const q = QUERIES[__ITER % QUERIES.length];
  const res = http.get(`${BASE}/users/search?q=${q}&limit=20`);
  check(res, {
    'status 200': (r) => r.status === 200,
    'has results': (r) => {
      try {
        const b = JSON.parse(r.body);
        return Array.isArray(b.results);
      } catch {
        return false;
      }
    },
  });
}
