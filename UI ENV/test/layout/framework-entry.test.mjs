import { describe, test } from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";
import { proxyBackendRequest } from "../../src/shared/bridge/backendProxy.ts";

const ORIGINAL_BACKEND_ORIGIN = process.env.BACKEND_ORIGIN;
const ORIGINAL_FETCH = globalThis.fetch;

function resolveRepoFile(relativePath) {
  return fileURLToPath(new URL(relativePath, import.meta.url));
}

function setBackendOrigin(value) {
  process.env.BACKEND_ORIGIN = value;
}

function restoreBackendOrigin() {
  if (ORIGINAL_BACKEND_ORIGIN === undefined) {
    delete process.env.BACKEND_ORIGIN;
  } else {
    process.env.BACKEND_ORIGIN = ORIGINAL_BACKEND_ORIGIN;
  }
}

function stubFetch(handler) {
  globalThis.fetch = async function fakeFetch(url, init) {
    return handler(url, init);
  };
}

function restoreFetch() {
  globalThis.fetch = ORIGINAL_FETCH;
}

async function collectBody(body, signal) {
  if (!body) return "";
  if (typeof body === "string") return body;
  if (typeof body === "object" && typeof body.getReader === "function") {
    let result = "";
    const reader = body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        result += typeof value === "string" ? value : new TextDecoder().decode(value);
      }
    } finally {
      reader.releaseLock();
    }
    return result;
  }
  return String(body);
}

describe("U-01 Layout/framework-entry Next/HTTP adapter boundary", () => {
  test("proxy targets BACKEND_ORIGIN when set", async () => {
    let observedUrl = null;
    let observedMethod = null;
    setBackendOrigin("http://localhost:9765");
    stubFetch(async (url, init) => {
      observedUrl = url;
      observedMethod = init?.method;
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    try {
      const req = new Request("http://localhost/api/projects", { method: "GET" });
      const resp = await proxyBackendRequest(req);
      const body = await resp.json();
      assert.ok(body.ok);
      assert.strictEqual(observedUrl, "http://localhost:9765/api/projects");
      assert.strictEqual(observedMethod, "GET");
    } finally {
      restoreBackendOrigin();
      restoreFetch();
    }
  });

  test("proxy uses default origin when BACKEND_ORIGIN is not set", async () => {
    let observedUrl = null;
    stubFetch(async (url) => {
      observedUrl = url;
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    try {
      delete process.env.BACKEND_ORIGIN;
      const req = new Request("http://localhost/api/projects", { method: "GET" });
      const resp = await proxyBackendRequest(req);
      assert.ok(await resp.json());
      assert.strictEqual(observedUrl, "http://127.0.0.1:9765/api/projects");
    } finally {
      restoreBackendOrigin();
      restoreFetch();
    }
  });

  test("proxy forwards POST body", async () => {
    let receivedBody = "";
    setBackendOrigin("http://localhost:9765");
    stubFetch(async (url, init) => {
      receivedBody = await collectBody(init?.body);
      return new Response(JSON.stringify({ created: true }), { status: 201 });
    });
    try {
      const req = new Request("http://localhost/api/test", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ hello: "world" }),
      });
      const resp = await proxyBackendRequest(req);
      assert.strictEqual(resp.status, 201);
      assert.ok(receivedBody.includes('"hello":"world"'));
    } finally {
      restoreBackendOrigin();
      restoreFetch();
    }
  });

  test("proxy passes through response status and headers", async () => {
    setBackendOrigin("http://localhost:9765");
    stubFetch(async () => {
      return new Response(JSON.stringify({ error: "not found" }), {
        status: 404,
        headers: { "x-custom": "bridge-value", "content-type": "application/json" },
      });
    });
    try {
      const req = new Request("http://localhost/api/missing", { method: "GET" });
      const resp = await proxyBackendRequest(req);
      assert.strictEqual(resp.status, 404);
      assert.strictEqual(resp.headers.get("x-custom"), "bridge-value");
      const body = await resp.json();
      assert.strictEqual(body.error, "not found");
    } finally {
      restoreBackendOrigin();
      restoreFetch();
    }
  });

  test("proxy passes through SSE stream", async () => {
    setBackendOrigin("http://localhost:9765");
    const sseBody = "event: project-update\ndata: {\"project\":\"test\"}\n\n";
    stubFetch(async () => {
      return new Response(sseBody, {
        status: 200,
        headers: { "content-type": "text/event-stream", "cache-control": "no-cache" },
      });
    });
    try {
      const req = new Request("http://localhost/api/project/updates", { method: "GET" });
      const resp = await proxyBackendRequest(req);
      assert.strictEqual(resp.status, 200);
      assert.ok(resp.headers.get("content-type").includes("text/event-stream"));
      const text = await resp.text();
      assert.ok(text.includes("project-update"));
      assert.ok(text.includes("test"));
    } finally {
      restoreBackendOrigin();
      restoreFetch();
    }
  });

  test("proxy returns 503 when backend is unreachable", async () => {
    setBackendOrigin("http://127.0.0.1:39999");
    stubFetch(async () => {
      throw new Error("fetch failed");
    });
    try {
      const req = new Request("http://localhost/api/test", { method: "GET" });
      const resp = await proxyBackendRequest(req);
      assert.strictEqual(resp.status, 503);
      const body = await resp.json();
      assert.strictEqual(body.error, "Backend 服务暂不可用");
    } finally {
      restoreBackendOrigin();
      restoreFetch();
    }
  });

  test("no cross-env import: proxy does not import Backend ENV source", () => {
    const proxyPath = resolveRepoFile("../../src/shared/bridge/backendProxy.ts");
    const proxySrc = readFileSync(proxyPath, "utf-8");
    assert.ok(!proxySrc.includes("Backend ENV"));
    assert.ok(!proxySrc.includes("../Backend"));
    assert.ok(!proxySrc.includes("../../Backend"));
  });

  test("no cross-env import: app/api route does not import Backend ENV source", () => {
    const routePath = resolveRepoFile("../../app/api/project/updates/route.ts");
    const routeSrc = readFileSync(routePath, "utf-8");
    assert.ok(!routeSrc.includes("Backend ENV"));
    assert.ok(!routeSrc.includes("../Backend"));
    assert.ok(!routeSrc.includes("../../Backend"));
  });

  test("app entries are thin re-exports", () => {
    const pageSrc = readFileSync(resolveRepoFile("../../app/page.tsx"), "utf-8");
    const layoutSrc = readFileSync(resolveRepoFile("../../app/layout.tsx"), "utf-8");
    assert.ok(pageSrc.includes("export { default } from"));
    assert.ok(layoutSrc.includes("export { default"));
  });
});