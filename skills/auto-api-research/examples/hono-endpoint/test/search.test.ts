// test/search.test.ts — CONTRACT. Read-only for the agent.
// Defines what the endpoint must do. If a change breaks these tests, it is discarded.

import { describe, it, expect } from "bun:test";
import { searchRoute } from "../src/routes/users/search.ts";

function app() {
  return searchRoute;
}

describe("GET /users/search", () => {
  it("returns 200 with empty query", async () => {
    const res = await app().request("/search?q=");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toHaveProperty("results");
    expect(body).toHaveProperty("total");
    expect(Array.isArray(body.results)).toBe(true);
  });

  it("returns paginated results with default limit 20", async () => {
    const res = await app().request("/search?q=john");
    const body = await res.json();
    expect(body.results.length).toBeLessThanOrEqual(20);
    expect(body.total).toBeGreaterThan(0);
  });

  it("respects custom limit", async () => {
    const res = await app().request("/search?q=a&limit=5");
    const body = await res.json();
    expect(body.results.length).toBeLessThanOrEqual(5);
  });

  it("caps limit at 100", async () => {
    const res = await app().request("/search?q=a&limit=99999");
    const body = await res.json();
    expect(body.results.length).toBeLessThanOrEqual(100);
  });

  it("matches case-insensitively", async () => {
    const lower = await (await app().request("/search?q=john")).json();
    const upper = await (await app().request("/search?q=JOHN")).json();
    expect(lower.total).toBe(upper.total);
  });

  it("returns user shape {id, name, email, bio}", async () => {
    const res = await app().request("/search?q=john&limit=1");
    const body = await res.json();
    const u = body.results[0];
    expect(u).toEqual(
      expect.objectContaining({
        id: expect.any(Number),
        name: expect.any(String),
        email: expect.any(String),
        bio: expect.any(String),
      })
    );
  });

  it("total reflects all matches, not just the page", async () => {
    const r1 = await (await app().request("/search?q=a&limit=5")).json();
    const r2 = await (await app().request("/search?q=a&limit=50")).json();
    expect(r1.total).toBe(r2.total);
    expect(r2.results.length).toBeGreaterThan(r1.results.length);
  });

  it("handles invalid limit gracefully", async () => {
    const res = await app().request("/search?q=a&limit=abc");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.results.length).toBeLessThanOrEqual(20);
  });

  it("returns empty results for impossible query", async () => {
    const res = await app().request("/search?q=zzzzzzzzz_no_match_zzzzzzz");
    const body = await res.json();
    expect(body.total).toBe(0);
    expect(body.results).toEqual([]);
  });

  it("searches by name (contract: name field is in scope)", async () => {
    const res = await app().request("/search?q=alice");
    const body = await res.json();
    expect(body.total).toBeGreaterThan(0);
    expect(body.results.every((u: any) =>
      u.name.toLowerCase().includes("alice")
    )).toBe(true);
  });
});
