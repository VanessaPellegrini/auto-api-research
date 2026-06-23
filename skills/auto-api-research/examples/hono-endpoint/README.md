# examples/hono-endpoint

Functional example of auto-api-research applied to a user search endpoint in Hono + Bun.

## Stack

- **Bun** (runtime + test runner)
- **Hono 4** (HTTP framework)
- **k6** (benchmark)
- **No DB**: in-memory mock data so the example is self-contained. In real life this would be Drizzle + PG.

## Endpoint under optimization

`GET /users/search?q=<query>&limit=<n>`

- Searches users whose `name` contains `q` (case-insensitive).
- Paginates with `limit` (default 20, max 100).
- Returns: `{ results: User[], total: number, took_ms: number }`

The handler is in `src/routes/users/search.ts` — that's the only editable file in the loop.

## Setup

```bash
cd examples/hono-endpoint
bun install
brew install k6  # or: sudo apt install k6
```

## Manual verification

```bash
# Terminal 1
bun run src/index.ts
# Terminal 2
curl 'http://127.0.0.1:3030/users/search?q=john&limit=5'
k6 run bench/bench.k6.js
```

## Launching the autonomous loop

Point the agent at this directory with the repo root's `program.md`, but with START_CMD and BENCH_PATH adjusted:

```bash
export START_CMD="bun run src/index.ts"
export PORT=3030
export HEALTH_PATH=/health
export TEST_CMD="bun test"
export BENCH_CMD="k6 run bench/bench.k6.js"
```

And tell the agent:

```
Read ../../program.md. Optimize /users/search. The handler is in
src/routes/users/search.ts. Kick off the loop.
```

## Intentional inefficiencies

The baseline handler has several typical inefficiencies the agent should find and fix:

- Searches all fields instead of just `name`.
- Doesn't cache repeated queries.
- Maps the entire dataset before slicing.
- No early return for `limit` > 100.
- Redundant `Date.now()` timestamp in the response.

See `src/routes/users/search.ts` and tests in `test/search.test.ts`.
