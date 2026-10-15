import { strictEqual, ok } from "node:assert/strict";
import { describe, test } from "node:test";
import { POST, GET } from "../../src/Gateway/mcpRoute.ts";

async function callPost(body, headers = {}) {
  const req = new Request("http://localhost/api/mcp", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  const res = await POST(req);
  const ct = res.headers.get("content-type") || "";
  const json = ct.includes("application/json") ? await res.json() : null;
  const text = ct.includes("text/event-stream") ? await res.text() : null;
  return { status: res.status, headers: res.headers, json, text, ct };
}

describe("G-04 JSON-RPC protocol semantics", () => {
  describe("request structure validation", () => {
    test("valid request with string id preserved", async () => {
      const r = await callPost({ jsonrpc: "2.0", id: "abc", method: "ping" });
      strictEqual(r.status, 200);
      strictEqual(r.json.id, "abc");
    });

    test("valid request with integer id preserved", async () => {
      const r = await callPost({ jsonrpc: "2.0", id: 42, method: "ping" });
      strictEqual(r.status, 200);
      strictEqual(r.json.id, 42);
    });

    test("missing jsonrpc field → -32600", async () => {
      const r = await callPost({ id: "x", method: "ping" });
      strictEqual(r.json.error.code, -32600);
    });

    test("wrong jsonrpc version → -32600", async () => {
      const r = await callPost({ jsonrpc: "1.0", id: "x", method: "ping" });
      strictEqual(r.json.error.code, -32600);
    });

    test("missing method → -32600", async () => {
      const r = await callPost({ jsonrpc: "2.0", id: "x" });
      strictEqual(r.json.error.code, -32600);
    });

    test("empty string method → -32600", async () => {
      const r = await callPost({ jsonrpc: "2.0", id: "x", method: "" });
      strictEqual(r.json.error.code, -32600);
    });

    test("non-string method → -32600", async () => {
      const r = await callPost({ jsonrpc: "2.0", id: "x", method: 123 });
      strictEqual(r.json.error.code, -32600);
    });

    test("object id → -32600", async () => {
      const r = await callPost({ jsonrpc: "2.0", id: { foo: "bar" }, method: "ping" });
      strictEqual(r.json.error.code, -32600);
    });

    test("null id (explicit) → -32600 Invalid Request", async () => {
      const r = await callPost({ jsonrpc: "2.0", id: null, method: "ping" });
      ok(r.json.error);
      strictEqual(r.json.error.code, -32600);
      strictEqual(r.json.id, null);
    });

    test("empty string id is valid", async () => {
      const r = await callPost({ jsonrpc: "2.0", id: "", method: "ping" });
      strictEqual(r.status, 200);
      strictEqual(r.json.id, "");
      ok(r.json.result !== undefined);
    });

    test("float id → -32600", async () => {
      const r = await callPost({ jsonrpc: "2.0", id: 3.14, method: "ping" });
      strictEqual(r.json.error.code, -32600);
    });

    test("params as array → -32600", async () => {
      const r = await callPost({ jsonrpc: "2.0", id: "x", method: "ping", params: [1, 2] });
      strictEqual(r.json.error.code, -32600);
    });

    test("params as null → -32600", async () => {
      const r = await callPost({ jsonrpc: "2.0", id: "x", method: "ping", params: null });
      strictEqual(r.json.error.code, -32600);
    });

    test("invalid request preserves valid string id in error", async () => {
      const r = await callPost({ jsonrpc: "2.0", id: "preserved", method: "ping", params: null });
      ok(r.json.error);
      strictEqual(r.json.error.code, -32600);
      strictEqual(r.json.id, "preserved");
    });

    test("invalid request preserves valid integer id in error", async () => {
      const r = await callPost({ jsonrpc: "2.0", id: 999, method: "ping", params: null });
      ok(r.json.error);
      strictEqual(r.json.error.code, -32600);
      strictEqual(r.json.id, 999);
    });
  });

  describe("notification suppression", () => {
    test("notifications/initialized (no id) → no response", async () => {
      const r = await callPost({ jsonrpc: "2.0", method: "notifications/initialized" });
      strictEqual(r.status, 202);
      strictEqual(r.json, null);
    });

    test("ping without id → no response", async () => {
      const r = await callPost({ jsonrpc: "2.0", method: "ping" });
      strictEqual(r.status, 202);
      strictEqual(r.json, null);
    });

    test("tools/list without id → no response", async () => {
      const r = await callPost({ jsonrpc: "2.0", method: "tools/list" });
      strictEqual(r.status, 202);
      strictEqual(r.json, null);
    });

    test("tools/call without id → no response", async () => {
      const r = await callPost({
        jsonrpc: "2.0",
        method: "tools/call",
        params: { name: "validate_project", arguments: { project: "p", iterationId: "i" } },
      });
      strictEqual(r.status, 202);
      strictEqual(r.json, null);
    });

    test("unknown method without id → no response", async () => {
      const r = await callPost({ jsonrpc: "2.0", method: "unknown_method" });
      strictEqual(r.status, 202);
      strictEqual(r.json, null);
    });

    test("notifications/initialized with id → -32600", async () => {
      const r = await callPost({ jsonrpc: "2.0", id: "n1", method: "notifications/initialized" });
      ok(r.json.error);
      strictEqual(r.json.error.code, -32600);
      strictEqual(r.json.id, "n1");
    });
  });

  describe("initialize version handling", () => {
    test("echo supported version when requested", async () => {
      const r = await callPost({
        jsonrpc: "2.0",
        id: "init1",
        method: "initialize",
        params: { protocolVersion: "2024-11-05" },
      });
      strictEqual(r.json.result.protocolVersion, "2024-11-05");
      ok(r.json.result.serverInfo);
      ok(r.json.result.capabilities.tools);
    });

    test("fallback to server version when client sends different version", async () => {
      const r = await callPost({
        jsonrpc: "2.0",
        id: "init2",
        method: "initialize",
        params: { protocolVersion: "9999-99-99" },
      });
      strictEqual(r.json.result.protocolVersion, "2024-11-05");
    });

    test("missing protocolVersion → -32602", async () => {
      const r = await callPost({ jsonrpc: "2.0", id: "init3", method: "initialize", params: {} });
      ok(r.json.error);
      strictEqual(r.json.error.code, -32602);
    });

    test("non-string protocolVersion → -32602", async () => {
      const r = await callPost({ jsonrpc: "2.0", id: "init4", method: "initialize", params: { protocolVersion: 123 } });
      ok(r.json.error);
      strictEqual(r.json.error.code, -32602);
    });
  });

  describe("ping semantics", () => {
    test("ping with id returns result {}", async () => {
      const r = await callPost({ jsonrpc: "2.0", id: "p1", method: "ping" });
      strictEqual(r.status, 200);
      strictEqual(r.json.id, "p1");
      ok(r.json.result !== undefined);
      strictEqual(typeof r.json.result, "object");
    });
  });

  describe("batch processing", () => {
    test("single request → single response (not array)", async () => {
      const r = await callPost({ jsonrpc: "2.0", id: "b1", method: "ping" });
      ok(!Array.isArray(r.json));
      strictEqual(r.json.id, "b1");
    });

    test("mixed request+notification batch", async () => {
      const r = await callPost([
        { jsonrpc: "2.0", id: "b2a", method: "ping" },
        { jsonrpc: "2.0", method: "notifications/initialized" },
        { jsonrpc: "2.0", id: "b2b", method: "ping" },
      ]);
      ok(Array.isArray(r.json));
      strictEqual(r.json.length, 2);
      strictEqual(r.json[0].id, "b2a");
      strictEqual(r.json[1].id, "b2b");
    });

    test("all-notification batch → HTTP 202, no body", async () => {
      const r = await callPost([
        { jsonrpc: "2.0", method: "notifications/initialized" },
        { jsonrpc: "2.0", method: "ping" },
      ]);
      strictEqual(r.status, 202);
      strictEqual(r.json, null);
    });

    test("empty batch → -32600", async () => {
      const r = await callPost([]);
      ok(r.json.error);
      strictEqual(r.json.error.code, -32600);
    });

    test("batch with invalid request mixed", async () => {
      const r = await callPost([
        { jsonrpc: "2.0", id: "ok1", method: "ping" },
        { jsonrpc: "2.0", id: "bad", method: 123 },
        { jsonrpc: "2.0", id: "ok2", method: "ping" },
      ]);
      ok(Array.isArray(r.json));
      strictEqual(r.json.length, 3);
      ok(r.json[0].result !== undefined);
      ok(r.json[1].error);
      strictEqual(r.json[1].error.code, -32600);
      ok(r.json[2].result !== undefined);
    });
  });

  describe("error code mapping", () => {
    test("parse error → -32700 with 400", async () => {
      const r = await callPost('{"broken": json}');
      strictEqual(r.status, 400);
      strictEqual(r.json.error.code, -32700);
    });

    test("unknown method → -32601", async () => {
      const r = await callPost({ jsonrpc: "2.0", id: "e1", method: "unknown_method" });
      ok(r.json.error);
      strictEqual(r.json.error.code, -32601);
    });

    test("unknown tool → -32601", async () => {
      const r = await callPost({
        jsonrpc: "2.0",
        id: "e2",
        method: "tools/call",
        params: { name: "nonexistent_tool", arguments: {} },
      });
      ok(r.json.error);
      strictEqual(r.json.error.code, -32601);
    });

    test("invalid params → -32602", async () => {
      const r = await callPost({
        jsonrpc: "2.0",
        id: "e3",
        method: "tools/call",
        params: { name: "validate_project", arguments: {} },
      });
      ok(r.json.error);
      strictEqual(r.json.error.code, -32602);
    });
  });

  describe("tools/list", () => {
    test("returns validate_project only (retired tools removed)", async () => {
      const r = await callPost({ jsonrpc: "2.0", id: "t1", method: "tools/list" });
      ok(r.json.result.tools);
      strictEqual(r.json.result.tools.length, 1);
      strictEqual(r.json.result.tools[0].name, "validate_project");
    });
  });

  describe("GET health summary", () => {
    test("lists only validate_project", async () => {
      const res = await GET();
      const json = await res.json();
      ok(json.ok);
      strictEqual(json.tools.length, 1);
      strictEqual(json.tools[0], "validate_project");
    });
  });

  describe("SSE transport", () => {
    test("Accept text/event-stream returns SSE frame", async () => {
      const r = await callPost(
        { jsonrpc: "2.0", id: "sse1", method: "ping" },
        { Accept: "text/event-stream" },
      );
      ok(r.ct.includes("text/event-stream"));
      ok(r.text.includes("event: message"));
      ok(r.text.includes('"id":"sse1"'));
    });
  });
});
