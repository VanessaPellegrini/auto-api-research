// src/index.ts — entry point for the example server.
// NOT the optimizable file. The handler is in src/routes/users/search.ts.

import { Hono } from "hono";
import { searchRoute } from "./routes/users/search.ts";

const app = new Hono();

app.get("/health", (c) => c.json({ ok: true }));

app.route("/users", searchRoute);

const port = Number(process.env.PORT) || 3030;
console.log(`server listening on :${port}`);
export default { port, fetch: app.fetch };
