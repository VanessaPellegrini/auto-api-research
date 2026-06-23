# auto-api-research

[![skills.sh](https://skills.sh/b/VanessaPellegrini/auto-api-research)](https://skills.sh/VanessaPellegrini/auto-api-research)

> *Adaptation of [@karpathy](https://x.com/karpathy)'s [autoresearch](https://github.com/karpathy/autoresearch) pattern — applied to autonomous API optimization.*

Karpathy's original idea: give an AI agent a real LLM training setup, let it experiment overnight. It edits code, trains for 5 minutes, checks if the result improved, keeps or discards, and repeats. You wake up to a log of experiments and (hopefully) a better model.

This repo ports that pattern to **HTTP API performance optimization**. The agent edits the handler/service, runs a reproducible benchmark, measures P95 latency and throughput, and decides whether to keep or revert. Repeat until interrupted.

## Why the pattern works

Three ingredients from the original are preserved:

1. **Single objective metric.** In autoresearch it was `val_bpb`. Here it's `p95_latency_ms` (lower = better). A single metric eliminates ambiguity in keep/discard decisions.
2. **Fixed budget per experiment.** The benchmark always runs the same duration (~30s) with the same load. This makes runs comparable regardless of what the agent changed.
3. **One editable file.** Scope is limited to a single handler/route. Reviewable diffs, no sprawl.

What changes vs the original:

| autoresearch | auto-api-research |
|---|---|
| `val_bpb` | `p95_latency_ms` (with `req_per_sec` as secondary) |
| `train.py` (5 min wall clock) | `bench/` (30s fixed load) |
| VRAM (soft) | CPU/RAM (soft) |
| ML convergence metric | performance metric + contract (green tests) |

## How to use

### Install as a skill

```bash
npx skills add VanessaPellegrini/auto-api-research
```

Works with Claude Code, Cursor, Codex, GitHub Copilot, Windsurf, Gemini, Hermes Agent, and more.

### Manual setup

1. Point at the handler/route of the endpoint under optimization (one file).
2. Copy `skills/auto-api-research/templates/gate.sh` into your project.
3. Configure the reproducible benchmark in your project's `bench/` dir (k6, autocannon, wrk — whatever you use).
4. Point your agent at `skills/auto-api-research/program.md`.
5. Let it run. Sleep. Wake up to `results.tsv` with progress.

```bash
# Setup (once)
cp skills/auto-api-research/templates/gate.sh ./gate.sh
cp skills/auto-api-research/templates/results.tsv ./results.tsv
git checkout -b autoresearch/$(date +%b%d | tr '[:upper:]' '[:lower:]')

# Example prompt to the agent
# "Read skills/auto-api-research/program.md and kick off a new optimization round on /users/search"
```

## Structure

```
skills/auto-api-research/
  SKILL.md             — skill definition and decision matrix
  program.md           — autonomous agent loop instructions
  templates/
    gate.sh            — orchestrator script (copy into your project)
    results.tsv        — TSV template for experiment logging
  bench/
    README.md          — how to set up a reproducible benchmark
  examples/
    hono-endpoint/     — full working example (Hono + Bun + k6)
README.md
LICENSE
```

## Target stack

Designed for HTTP APIs in any language. The included example uses **Hono 4 + TypeScript**, but the pattern is agnostic. You only need:

- A command that starts the server in test mode (e.g. `npm run dev` or `bun run src/index.ts`).
- A command that runs the benchmark against that server.
- A command that runs the tests (tests are **read-only** for the agent: they define the contract).

## License

MIT. Original pattern credit to [@karpathy/autoresearch](https://github.com/karpathy/autoresearch).

## Disclaimer

Unlike the original (where a worse model breaks nothing), optimizing API performance in production can break the contract if tests aren't exhaustive. Before deploying any changes, run the full suite + smoke tests in staging. The autonomous loop does **not** replace human code review before production.
