---
name: auto-api-research
description: "Use when optimizing HTTP API performance autonomously (latency/throughput). Adapts Karpathy's autoresearch loop to API work: agent edits one handler, runs a fixed-budget benchmark, keeps improvements and reverts regressions, never stops until interrupted."
metadata:
  author: VanessaPellegrini
  version: "1.0.0"
  license: MIT
  tags: [api, performance, optimization, autoresearch, autonomous, benchmark, latency, hono, k6]
---

# auto-api-research

## Overview

Adaptation of Karpathy's [autoresearch](https://github.com/karpathy/autoresearch) pattern — applied to HTTP API performance optimization instead of LLM training.

The agent runs an autonomous loop: edit a handler, run a reproducible benchmark with a fixed budget, measure `p95_latency_ms`, keep the change if it improved (tests green) or revert if it regressed. Repeat until interrupted. Goal: wake up to a faster endpoint without writing code by hand.

Three principles from the original are preserved:

1. **Single objective metric**: `p95_latency_ms` (lower = better), secondary `req_per_sec`. Analogous to `val_bpb` in the original.
2. **Fixed budget per experiment**: the benchmark always runs 30s with the same load. Makes runs comparable regardless of what changed.
3. **One editable file**: the handler/route. Reviewable diffs.

## When to Use

- User asks to "optimize this endpoint" or "reduce P95 latency" or "improve throughput of /X".
- There's an endpoint with a reproducible benchmark (k6/autocannon/wrk) and a test suite defining the contract.
- User wants to leave optimization running overnight and wake up to results.
- Performance tuning of a specific handler (not architectural refactoring).

**Don't use for:**
- Large cross-file refactors (the pattern requires a single editable file).
- Optimization without a reproducible benchmark (without an objective metric, keep/discard is ambiguous).
- Production APIs without staging (the loop mutates code aggressively).
- Correctness bugs (use `systematic-debugging`).

## Prerequisites

Before launching the loop, the project must have:

1. **Server start command** that listens on a known port (e.g. `bun run src/index.ts`, `npm run dev`).
2. **Reproducible benchmark** in `bench/` (default: k6 with 30s load). Must print `p95_latency_ms`, `req_per_sec`, `error_rate`, `avg_latency_ms`.
3. **Test suite** covering the endpoint contract (status codes, response shape, edge cases). Read-only for the agent.
4. **Defined editable file**: exactly one. Typically the endpoint's handler/route.

## Setup (once per run)

```bash
# 1. Create fresh branch
git checkout -b autoresearch/$(date +%b%d | tr '[:upper:]' '[:lower:]')

# 2. Initialize results.tsv with header
printf "commit\tp95_latency_ms\treq_per_sec\tpeak_rss_mb\tstatus\tdescription\n" > results.tsv

# 3. Ensure results.tsv is in .gitignore
grep -qxF "results.tsv" .gitignore || echo "results.tsv" >> .gitignore
grep -qxF "run.log" .gitignore || echo "run.log" >> .gitignore
```

Point the agent at `program.md` with an initial prompt:

```
Read program.md and kick off a new optimization round on the /users/search endpoint.
The handler is in src/routes/users/search.ts. Suggested branch: autoresearch/jun22.
```

## The loop (summary)

LOOP FOREVER:

1. Edit the handler with an experimental idea.
2. `git commit -am "experiment: <description>"`.
3. `bash templates/gate.sh > run.log 2>&1`
4. `grep -E "^(p95_latency_ms|req_per_sec|error_rate|tests_passed|peak_rss_mb):" run.log`
5. If `tests_passed: false` or grep is empty (crash) → `git reset --hard HEAD~1`, log `discard`/`crash`, continue.
6. If `p95_latency_ms` improved → keep, advance.
7. If `p95_latency_ms` regressed → `git reset --hard HEAD~1`, log `discard`.
8. **Never stop** until the human interrupts.

Full loop details: `program.md` (in this skill directory).

## Files in this skill

| File | Purpose |
|---|---|
| `SKILL.md` | This file — skill definition and decision matrix |
| `program.md` | Autonomous agent loop instructions (point the agent here) |
| `templates/gate.sh` | Orchestrator script — copy into your project |
| `templates/results.tsv` | TSV template for experiment logging |
| `bench/README.md` | How to set up a reproducible benchmark |
| `examples/hono-endpoint/` | Full working example with Hono + Bun + k6 |

## Decision matrix

| Condition | Action |
|---|---|
| `tests_passed: false` | Always `discard` (broken contract is non-negotiable) |
| `tests_passed: true` AND `p95 < baseline` AND `req_per_sec >= baseline * 0.95` | `keep` |
| `tests_passed: true` AND `p95 >= baseline` | `discard` |
| Crash / OOM / timeout | `crash` + `git reset --hard HEAD~1` |

If `p95` improves but `req_per_sec` drops >5%, the agent should pause and report — there's a trade-off the human must decide. Do not auto-discard, do not auto-keep.

## Gate.sh

The `templates/gate.sh` script orchestrates each run:

```
1. Start server in background (configurable port).
2. Wait for health check OK (with timeout, fallback to error).
3. Run tests (any failure = abort, do not run benchmark).
4. Run benchmark (fixed budget).
5. Measure peak RSS of server.
6. Kill server.
7. Print summary with key metrics.
```

The script is **read-only** for the agent. If an idea requires changing the gate, pause and ask the human.

## Seed ideas

For when the agent runs out of ideas (non-exhaustive, in typical ROI order):

1. **DB N+1**: queries in loops → JOIN or batch fetch.
2. **SELECT \***: project only needed columns.
3. **In-memory LRU cache** for frequent idempotent queries.
4. **Single-flight** to dedup identical in-flight requests.
5. **Promise.all** for independent sequential calls.
6. **OFFSET pagination** → cursor-based (OFFSET scans the full range).
7. **Pre-computed JSON serialization** for semi-static responses.
8. **Early return** on expensive validations (fail fast).
9. **Streaming** large responses (don't buffer fully).
10. **Connection pool tuning** (size, idle timeout, acquire timeout).
11. **Indexes** suggested in schema comments (review EXPLAIN).
12. **Controlled denormalization** to avoid expensive joins on hot path.

## Differences vs original autoresearch

| Aspect | autoresearch (Karpathy) | auto-api-research |
|---|---|---|
| Metric | `val_bpb` (lower = better) | `p95_latency_ms` (lower = better) |
| Editable file | `train.py` | endpoint handler/route |
| Budget | 5 min wall clock | 30s fixed load |
| Read-only | `prepare.py`, eval harness | tests, `bench/`, `gate.sh` |
| Soft constraint | VRAM | CPU/RAM (peak RSS) |
| ML equivalent | convergence | contract (tests) |
| Contract risk | low (worse model breaks nothing) | high (tests define the contract) |

## Common Pitfalls

1. **Modifying tests to make them pass.** The contract is sacred. If a change breaks tests, the change is wrong — revert, don't touch tests.

2. **Running benchmark without warmup.** The first request always pays JIT/compilation. The gate should wait for a health check and optionally do N warmup requests before measuring.

3. **Measuring on a noisy machine.** If the human is using the machine for other things during the loop, metrics get distorted. Recommendation: run on a dedicated machine or CI runner.

4. **Not committing before running.** Always `git commit` before the gate. The hash is logged in the TSV and enables reproducibility.

5. **Optimizing without a baseline.** The first run MUST be the unmodified handler, to establish the baseline. Without a baseline there's no "better" or "worse."

6. **Assuming better P95 = better everything.** P95 is the decision metric, but if `req_per_sec` drops >5% or `error_rate` rises above 0, there are trade-offs. Pause and report to the human.

7. **Leaving the server running.** The gate must always kill the server at the end, even on crash. Use `trap` in bash to guarantee cleanup.

8. **Modifying `bench/` or `gate.sh`.** They are the source of truth for the metric. If the agent touches them, comparisons become invalid. Pause and ask the human.

## Verification Checklist

- [ ] Branch `autoresearch/<tag>` created from clean master
- [ ] `results.tsv` initialized with header and added to `.gitignore`
- [ ] `run.log` in `.gitignore`
- [ ] `bash templates/gate.sh` runs end-to-end without errors
- [ ] Baseline recorded (first run with unmodified handler)
- [ ] Tests pass before any experiment
- [ ] Server killed correctly after each run (verify with `lsof -i :<port>`)
- [ ] Loop started and does not ask the human for confirmation between runs

## References

- Original repo: https://github.com/karpathy/autoresearch
- Karpathy's tweet: https://x.com/karpathy/status/2029701092347630069
- Conceptual adaptation and examples: this repo (`examples/`)
