import test from "node:test";
import assert from "node:assert/strict";
import { createBackendServer } from "../../src/Gateway/server.ts";
import { publishProjectUpdate } from "../../src/Gateway/projectUpdates.ts";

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

test("POST request body conversion: Node stream → Fetch Request body via Readable.toWeb", async (t) => {
  const server = createBackendServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

  const address = server.address();
  const payload = {
    jsonrpc: "2.0",
    id: "body-test",
    method: "ping",
  };

  const response = await fetch(`http://127.0.0.1:${address.port}/api/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  // Server converts Node IncomingMessage stream to Fetch Request body via Readable.toWeb()
  // ping returns success with empty result object — proves body was received and parsed
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.id, "body-test");
  assert.equal(body.jsonrpc, "2.0");
  assert.ok(typeof body.result !== "undefined");
});

test("large POST body streaming via Readable.toWeb conversion", async (t) => {
  const server = createBackendServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

  const address = server.address();

  // Large body to test streaming conversion
  const largeData = Array(1000).fill({
    jsonrpc: "2.0",
    id: "stream-test",
    method: "ping",
  });
  const body = JSON.stringify(largeData);
  assert.ok(body.length > 10000);

  const response = await fetch(`http://127.0.0.1:${address.port}/api/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });

  // Node IncomingMessage stream → Readable.toWeb() → Fetch Request body → handler → Response
  assert.equal(response.status, 200);
});

test("Fetch Response to Node ServerResponse conversion preserves status and headers", async (t) => {
  const server = createBackendServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

  const address = server.address();

  // Test 404 status conversion
  const notFound = await fetch(`http://127.0.0.1:${address.port}/nonexistent`);
  assert.equal(notFound.status, 404);
  assert.equal(notFound.headers.get("content-type"), "application/json");
  const notFoundBody = await notFound.json();
  assert.equal(notFoundBody.error, "Not found");

  // Test 404 for unregistered method
  const putResponse = await fetch(`http://127.0.0.1:${address.port}/api/mcp`, { method: "PUT" });
  assert.equal(putResponse.status, 404);
});

test("response body streaming: SSE ReadableStream → Node writable via Readable.fromWeb pipe", async (t) => {
  const server = createBackendServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

  const address = server.address();

  // SSE endpoint returns ReadableStream which server converts to Node writable stream
  const response = await fetch(`http://127.0.0.1:${address.port}/api/project/updates`);
  assert.equal(response.status, 200);
  assert.ok(response.body);

  // Read initial SSE frame
  const reader = response.body.getReader();
  const firstChunk = await reader.read();
  assert.equal(firstChunk.done, false);

  const decoder = new TextDecoder();
  const text = decoder.decode(firstChunk.value);
  assert.ok(text.includes(": connected") || text.includes("event:"));

  reader.cancel();
});

test("client abort of SSE connection triggers request.signal abort and cleanup", async (t) => {
  const server = createBackendServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

  const address = server.address();

  // Connect to SSE endpoint
  const controller = new AbortController();
  const response = await fetch(`http://127.0.0.1:${address.port}/api/project/updates`, {
    signal: controller.signal,
  });
  assert.equal(response.status, 200);

  // Start reading body — this promise will reject with AbortError when controller.abort() is called
  const bodyReader = response.body.getReader();
  const readPromise = bodyReader.read();

  // Client abort → response body read rejects with AbortError
  controller.abort();

  // Observe the expected AbortError
  await assert.rejects(readPromise, { name: "AbortError" });

  // Allow server's outgoing.once("close") event to propagate (bounded wait)
  await new Promise(resolve => setTimeout(resolve, 50));

  // Publish a probe update — should not throw if subscriber was removed
  // If listener remained attached to closed stream, controller.enqueue would throw
  publishProjectUpdate("test-project");
  assert.ok(true, "post-disconnect publish succeeded — subscriber was cleaned up");
});

test("unregistered HTTP methods return 404", async (t) => {
  const server = createBackendServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

  const address = server.address();

  // PATCH method not registered → 404
  const patchResponse = await fetch(`http://127.0.0.1:${address.port}/api/project`, {
    method: "PATCH",
  });
  assert.equal(patchResponse.status, 404);

  // OPTIONS method not registered → 404
  const optionsResponse = await fetch(`http://127.0.0.1:${address.port}/api/project`, {
    method: "OPTIONS",
  });
  assert.equal(optionsResponse.status, 404);
});

test("HEAD request conversion", async (t) => {
  const server = createBackendServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

  const address = server.address();

  // HEAD → no body in Request conversion (method !== GET && !== HEAD check)
  const response = await fetch(`http://127.0.0.1:${address.port}/api/projects`, {
    method: "HEAD",
  });

  // No HEAD handler registered → 404
  assert.equal(response.status, 404);
});

test("server listen and graceful close", async (t) => {
  const server = createBackendServer();

  // Listen on specific port
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const address = server.address();
  assert.ok(address);
  assert.equal(address.address, "127.0.0.1");
  assert.ok(typeof address.port === "number" && address.port > 0);

  // Server is accepting connections
  const response = await fetch(`http://127.0.0.1:${address.port}/api/projects`);
  assert.equal(response.status, 200);

  // Graceful close: server.close() stops accepting new connections
  await new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });

  // After close, new connections fail
  await assert.rejects(
    () => fetch(`http://127.0.0.1:${address.port}/api/projects`),
    { name: "TypeError" }
  );
});

test("concurrent requests served independently", async (t) => {
  const server = createBackendServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

  const address = server.address();

  // Each request creates its own AbortController, converts independently
  const requests = [];
  for (let i = 0; i < 5; i++) {
    requests.push(
      fetch(`http://127.0.0.1:${address.port}/api/projects`)
        .then(r => r.json())
    );
  }

  const results = await Promise.all(requests);
  for (const result of results) {
    assert.ok(Array.isArray(result) || typeof result === "object");
  }
});

test("JSON-RPC validation errors returned via response body (not HTTP status)", async (t) => {
  const server = createBackendServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));

  const address = server.address();

  // Missing params → -32602 validation error at HTTP 200 (JSON-RPC convention)
  const response = await fetch(`http://127.0.0.1:${address.port}/api/mcp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: "error-test",
      method: "tools/call",
      params: {
        name: "validate_project",
        arguments: {},  // Missing required 'project' and 'iterationId'
      },
    }),
  });

  assert.equal(response.status, 200);
  const body = await response.json();
  assert.ok(body.error);
  assert.equal(body.error.code, -32602);
});
