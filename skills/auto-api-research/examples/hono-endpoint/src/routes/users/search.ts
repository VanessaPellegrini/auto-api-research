// src/routes/users/search.ts — THIS is the file the agent optimizes.
//
// Intentional inefficiencies in the baseline (see examples/hono-endpoint/README.md):
//   1. Iterates the ENTIRE dataset for each query (no index, no cache).
//   2. Maps before slicing (builds the full array).
//   3. No early return for limit > 100.
//   4. Redundant Date.now() timestamp in the response.
//
// The agent should be able to substantially lower P95 by touching only this file.

import { Hono } from "hono";
import { users } from "../../data/users.ts";

export const searchRoute = new Hono();

searchRoute.get("/search", (c) => {
  const q = (c.req.query("q") ?? "").toLowerCase();
  const limitRaw = Number(c.req.query("limit") ?? "20");
  const limit = Number.isFinite(limitRaw) ? limitRaw : 20;

  // Inefficiency 1: linear scan of the entire dataset
  // Inefficiency 2: maps ALL matches before slicing
  const all = users.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    bio: u.bio,
  }));

  const filtered = all.filter((u) => {
    // Inefficiency: searches all fields (name, email, bio)
    // when the contract only requires searching name.
    return (
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.bio.toLowerCase().includes(q)
    );
  });

  // Inefficiency 3: no early return for limit > 100
  const sliced = filtered.slice(0, Math.min(limit, 100));

  // Inefficiency 4: redundant timestamp
  const took_ms = Date.now();

  return c.json({
    results: sliced,
    total: filtered.length,
    took_ms,
  });
});
