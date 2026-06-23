# auto-api-research

Autonomous HTTP endpoint optimization loop. The agent edits the handler, runs a benchmark, measures, and decides whether to keep or revert the change. Repeat until interrupted.

## Setup

Work with the user to:

1. **Agree on a run tag**: propose a tag based on today's date (e.g. `jun22`). The branch `autoresearch/<tag>` must not already exist — this is a fresh run.
2. **Create the branch**: `git checkout -b autoresearch/<tag>` from current master.
3. **Read the in-scope files**:
   - `README.md` — repository context.
   - `bench/README.md` — how to run the benchmark and what metric it reports.
   - The handler/route file under optimization (the only file you will edit).
   - The endpoint's test suite — **read-only**, defines the contract.
4. **Verify the stack starts**:
   - The server start command (`npm run dev`, `bun run ...`, etc.) works.
   - The benchmark command (`k6 run bench/bench.k6.js`, `autocannon ...`, etc.) runs and reports `p95_latency_ms` and `req_per_sec`.
   - The test command (`npm test`, `bun test`, etc.) passes.
5. **Initialize `results.tsv`**: create with the header row. The baseline will be recorded after the first run.
6. **Confirm and go**.

Once confirmed, kick off the loop.

## Experimentation

Each experiment runs against a local server. The benchmark has a **fixed budget** (typically 30s of sustained load, configurable in `bench/`). Launch it as: `bash templates/gate.sh` (starts server → waits for ready → runs tests → runs benchmark → kills server → prints metrics).

**What you CAN do:**
- Modify the handler/route file — this is the only file you edit. Everything is fair game: algorithm, caching, queries, pagination, parallelism, dedup, suggested indexes in comments, early returns, streaming, etc.

**What you CANNOT do:**
- Modify the benchmark harness (`bench/`). It is read-only.
- Modify the tests. They are the contract.
- Install new dependencies without explicit human approval (if an idea requires a package, pause and ask — the human may be asleep).
- Change the endpoint contract: status codes, response shape, required headers. The tests define the contract.
- Modify the gate (`templates/gate.sh`).

**The goal is simple: lower `p95_latency_ms` and/or raise `req_per_sec`, keeping tests green.**

Since the benchmark time budget is fixed, runs are comparable regardless of what changed. The only constraint is that the code runs without crashing and finishes within the budget.

**CPU/RAM** are soft constraints. Some increase is acceptable for meaningful latency gains, but it should not blow up dramatically.

**Simplicity criterion**: All else being equal, simpler is better. A small improvement that adds ugly complexity is not worth it. Conversely, removing code and getting equal or better results is a simplification win — definitely keep. When evaluating whether to keep a change, weigh complexity cost against improvement magnitude. A 0.5ms P95 improvement that adds 20 lines of hacky code? Probably not worth it. A 0.5ms improvement from deleting code? Definitely keep. Equal result but simpler code? Keep.

**The first run**: always establish the baseline by running the handler as-is.

## Output format

When the benchmark finishes, `gate.sh` prints a summary:

```
---
p95_latency_ms:   142.3
p99_latency_ms:   198.7
req_per_sec:      3421
error_rate:       0.000
avg_latency_ms:   87.2
peak_rss_mb:      178.4
tests_passed:     true
```

The benchmark is configured to always run the same load duration, so numbers depend on the machine but are comparable across runs of the same setup. Extract the key metrics:

```bash
grep -E "^(p95_latency_ms|req_per_sec|error_rate|tests_passed):" run.log
```

## Logging results

When an experiment finishes, log it to `results.tsv` (tab-separated, NOT comma — commas break in descriptions).

The TSV has a header row and 6 columns:

```
commit	p95_latency_ms	req_per_sec	peak_rss_mb	status	description
```

1. git commit hash (short, 7 chars)
2. p95_latency_ms (e.g. 142.3) — use `9999.0` for crashes
3. req_per_sec (e.g. 3421) — use `0` for crashes
4. peak RSS in MB, rounded to .1f — use `0.0` for crashes
5. status: `keep`, `discard`, or `crash`
6. short text description of what this experiment tried

Example:

```
commit	p95_latency_ms	req_per_sec	peak_rss_mb	status	description
a1b2c3d	142.3	3421	178.4	keep	baseline
b2c3d4e	118.7	4012	180.1	keep	Redis cache for frequent queries
c3d4e5f	165.1	2980	175.2	discard	cursor-based pagination
d4e5f6g	9999.0	0	0.0	crash	DB pool (pool exhausted)
```

## The experiment loop

The loop runs on a dedicated branch (e.g. `autoresearch/jun22`).

LOOP FOREVER:

1. Look at git state: the current branch/commit you're on.
2. Modify the handler with an experimental idea by directly hacking the code.
3. `git commit` (ALWAYS commit before running — even if the change is later discarded, the hash is logged in the TSV).
4. Run the experiment: `bash templates/gate.sh > run.log 2>&1` (redirect everything — do NOT use tee or let output flood your context).
5. Read the results: `grep -E "^(p95_latency_ms|req_per_sec|error_rate|tests_passed|peak_rss_mb):" run.log`
6. If the grep output is empty, the run crashed. Run `tail -n 80 run.log` to read the stack trace and diagnose. If you can't get it working after a few attempts, give up on the idea.
7. If `tests_passed: false`, the experiment **does not count**: revert and discard (the contract is non-negotiable).
8. Record the results in the TSV (NOTE: do NOT commit results.tsv — leave it untracked).
9. If `p95_latency_ms` improved (lower) **AND** `tests_passed: true`, "advance" the branch, keeping the git commit.
10. If `p95_latency_ms` is equal or worse, `git reset --hard` back to where you started.

You are a completely autonomous researcher trying things out. If they work, keep. If they don't, discard. You advance the branch so you can iterate. If you feel stuck, you can rewind but do this very sparingly.

**Timeout**: each experiment should take ~1 minute total (start server + warmup + benchmark + tests). If a run exceeds 3 minutes, kill it and treat it as a failure (discard and revert).

**Crashes**: if a run crashes (OOM, a bug, etc.), use your judgment: if it's something dumb and easy to fix (e.g. a typo, a missing import), fix it and re-run. If the idea itself is fundamentally broken, skip it, log `crash` as the status, and move on.

**Broken contract**: if tests start failing, **DO NOT** try to "fix the tests." The contract is sacred. Revert the change. Whatever broke tests is an automatic discard.

**NEVER STOP**: Once the loop has begun (after initial setup), do NOT pause to ask the human whether to continue. Do NOT ask "should I keep going?" or "is this a good stopping point?". The human might be asleep or away and expects you to keep working *indefinitely* until manually interrupted. You are autonomous. If you run out of ideas, think harder — re-read the handler looking for hotspots, think about redundant DB access, N+1 queries, expensive serialization, sync vs async, LRU caches, in-memory vs Redis, pagination, response streaming, early termination, parallelism with Promise.all, suggested indexes, controlled denormalization. The loop runs until the human interrupts you, period.

As a typical use case, a user might leave you running while they sleep. If each experiment takes ~1 minute, you can run ~60/hour, for a total of ~500 over an average night's sleep. The user wakes up to completed experimental results.

## Seed ideas (when you run out of ideas)

- In-memory LRU cache for frequent idempotent queries.
- Single-flight dedup of identical in-flight requests.
- Promise.all for independent sequential calls.
- DB projection: SELECT only needed columns, not `SELECT *`.
- Suggested indexes in schema comments.
- Early return on expensive validations (fail fast).
- Streaming large responses instead of full buffering.
- Cursor-based pagination instead of OFFSET (OFFSET scans the entire range).
- Pre-computed JSON serialization for semi-static responses.
- Tuned connection pooling.
- Error rate limiting to avoid paying error-handling cost on the happy path.
