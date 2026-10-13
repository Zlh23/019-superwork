import test from "node:test";
import assert from "node:assert/strict";
import { createBackendServer } from "../../src/Gateway/server.ts";

test("standalone Backend HTTP process exposes the App Bridge without Next.js", async (t) => {
  const server = createBackendServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

  const address = server.address();
  assert.ok(address && typeof address === "object");
  const response = await fetch(`http://127.0.0.1:${address.port}/api/mcp`);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.endpoint, "/api/mcp");
  assert.ok(body.tools.includes("validate_project"));
  assert.equal(body.tools.includes("present"), false);

  const legacyPresent = await fetch(`http://127.0.0.1:${address.port}/api/present`);
  assert.equal(legacyPresent.status, 404);

  const unusedDeleteRoute = await fetch(`http://127.0.0.1:${address.port}/api/annotations?project=demo`, { method: "DELETE" });
  assert.equal(unusedDeleteRoute.status, 404);
});
