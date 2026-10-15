// G-07: validate_project tool — protocol semantics, notification gating,
// business/protocol error distinction.
//
// Uses the createServeValidate dependency-injection seam from mcpValidateTool.ts.
// Does not mutate ESM namespace exports; no require() in ESM.

import { strictEqual, ok } from "node:assert/strict";
import { describe, test } from "node:test";

import { createServeValidate, VALIDATE_PROJECT_TOOL } from "@backend/Gateway/mcpValidateTool";

describe("serveValidate — G-07 protocol semantics", () => {
  describe("normal validation success (ok:true)", () => {
    test("returns ValidationResult with ok:true, isError:false", () => {
      const serveValidate = createServeValidate({
        validateProjectFn: () => ({ ok: true, errors: [], warnings: [] }),
        publishFn: () => {},
      });
      const result = serveValidate(1, { project: "test-project", iterationId: "iter-1" }, null);
      strictEqual(result.jsonrpc, "2.0");
      strictEqual(result.id, 1);
      strictEqual(result.result.isError, false);
      const parsed = JSON.parse(result.result.content[0].text);
      strictEqual(parsed.iterationId, "iter-1");
      strictEqual(parsed.ok, true);
      strictEqual(parsed.diagnostics.length, 0);
    });

    test("publishes project-update exactly once on validation success", () => {
      let published = 0;
      const serveValidate = createServeValidate({
        validateProjectFn: () => ({ ok: true, errors: [], warnings: [] }),
        publishFn: () => { published++; },
      });
      serveValidate(2, { project: "test-project", iterationId: "iter-2" }, null);
      strictEqual(published, 1, "must publish project-update exactly once on success");
    });

    test("includes warnings in diagnostics array", () => {
      const serveValidate = createServeValidate({
        validateProjectFn: () => ({ ok: true, errors: [], warnings: ["w1", "w2"] }),
        publishFn: () => {},
      });
      const result = serveValidate(3, { project: "test-project", iterationId: "iter-3" }, null);
      const parsed = JSON.parse(result.result.content[0].text);
      strictEqual(parsed.ok, true);
      strictEqual(parsed.diagnostics.length, 2);
      strictEqual(parsed.diagnostics[0], "w1");
      strictEqual(parsed.diagnostics[1], "w2");
    });
  });

  describe("warning-only success (ok:true with warnings)", () => {
    test("returns ok:true with warnings in diagnostics", () => {
      const serveValidate = createServeValidate({
        validateProjectFn: () => ({ ok: true, errors: [], warnings: ["w1"] }),
        publishFn: () => {},
      });
      const result = serveValidate(4, { project: "test-project", iterationId: "iter-4" }, null);
      const parsed = JSON.parse(result.result.content[0].text);
      strictEqual(parsed.ok, true);
      strictEqual(parsed.diagnostics.length, 1);
      strictEqual(parsed.diagnostics[0], "w1");
    });

    test("publishes project-update on warning-only success", () => {
      let published = 0;
      const serveValidate = createServeValidate({
        validateProjectFn: () => ({ ok: true, errors: [], warnings: ["w"] }),
        publishFn: () => { published++; },
      });
      serveValidate(5, { project: "test-project", iterationId: "iter-5" }, null);
      strictEqual(published, 1, "must publish exactly one event on warning-only success");
    });
  });

  describe("business validation failure (ok:false with errors)", () => {
    test("returns ValidationResult with isError:false (not JSON-RPC error)", () => {
      const serveValidate = createServeValidate({
        validateProjectFn: () => ({
          ok: false,
          errors: ["e1", "e2"],
          warnings: ["w1"],
        }),
        publishFn: () => {},
      });
      const result = serveValidate(6, { project: "test-project", iterationId: "iter-6" }, null);
      strictEqual(result.jsonrpc, "2.0");
      strictEqual(result.id, 6);
      strictEqual(result.result.isError, false, "business failure must not be JSON-RPC error");
      const parsed = JSON.parse(result.result.content[0].text);
      strictEqual(parsed.ok, false);
      strictEqual(parsed.diagnostics.length, 3);
      ok(parsed.diagnostics.includes("e1"));
      ok(parsed.diagnostics.includes("e2"));
      ok(parsed.diagnostics.includes("w1"));
    });

    test("does NOT publish project-update on validation failure", () => {
      let published = 0;
      const serveValidate = createServeValidate({
        validateProjectFn: () => ({ ok: false, errors: ["e1"], warnings: [] }),
        publishFn: () => { published++; },
      });
      serveValidate(7, { project: "test-project", iterationId: "iter-7" }, null);
      strictEqual(published, 0, "must not publish when ok:false");
    });
  });

  describe("assembly failure (ok:false, errors:[], warnings:[]) — missing project", () => {
    test("returns JSON-RPC server error -32001, not ValidationResult", () => {
      const serveValidate = createServeValidate({
        validateProjectFn: () => ({ ok: false, errors: [], warnings: [] }),
        publishFn: () => {},
      });
      const result = serveValidate(8, { project: "missing-project", iterationId: "iter-8" }, null);
      strictEqual(result.jsonrpc, "2.0");
      strictEqual(result.id, 8);
      ok(result.error, "assembly failure must be JSON-RPC error");
      strictEqual(result.error.code, -32001);
      ok(result.error.message.includes("missing-project"));
    });

    test("does NOT publish project-update on assembly failure", () => {
      let published = 0;
      const serveValidate = createServeValidate({
        validateProjectFn: () => ({ ok: false, errors: [], warnings: [] }),
        publishFn: () => { published++; },
      });
      serveValidate(9, { project: "missing-project", iterationId: "iter-9" }, null);
      strictEqual(published, 0);
    });
  });

  describe("malformed params", () => {
    test("calls invalid callback when project missing", () => {
      const serveValidate = createServeValidate({});
      let called = false;
      serveValidate(10, { project: "", iterationId: "iter-10" }, () => { called = true; });
      ok(called, "must call invalid callback for missing project");
    });

    test("calls invalid callback when iterationId missing", () => {
      const serveValidate = createServeValidate({});
      let called = false;
      serveValidate(11, { project: "test", iterationId: "" }, () => { called = true; });
      ok(called, "must call invalid callback for missing iterationId");
    });

    test("calls invalid callback when both params missing", () => {
      const serveValidate = createServeValidate({});
      let called = false;
      serveValidate(12, {}, () => { called = true; });
      ok(called, "must call invalid callback when all params missing");
    });

    test("calls invalid callback when project is non-string", () => {
      const serveValidate = createServeValidate({});
      let called = false;
      serveValidate(13, { project: 123, iterationId: "iter-13" }, () => { called = true; });
      ok(called, "must call invalid callback for non-string project");
    });

    test("does not call toString() on object project before invalid callback", () => {
      const obj = { toString: () => { throw new Error("toString called"); } };
      const serveValidate = createServeValidate({});
      let called = false;
      serveValidate(20, { project: obj, iterationId: "iter-20" }, () => { called = true; });
      ok(called, "must call invalid callback without invoking toString on object");
    });

    test("does not call toString() on object iterationId before invalid callback", () => {
      const obj = { toString: () => { throw new Error("toString called"); } };
      const serveValidate = createServeValidate({});
      let called = false;
      serveValidate(21, { project: "test", iterationId: obj }, () => { called = true; });
      ok(called, "must call invalid callback without invoking toString on object");
    });

    test("calls invalid callback when iterationId is non-string", () => {
      const serveValidate = createServeValidate({});
      let called = false;
      serveValidate(14, { project: "test", iterationId: true }, () => { called = true; });
      ok(called, "must call invalid callback for non-string iterationId");
    });

    test("does not call validateProject for malformed params", () => {
      let validateCalled = false;
      const serveValidate = createServeValidate({
        validateProjectFn: () => { validateCalled = true; return { ok: true, errors: [], warnings: [] }; },
        publishFn: () => {},
      });
      serveValidate(15, { project: "", iterationId: "iter-15" }, () => {});
      ok(!validateCalled, "must not call Workspace for malformed params");
    });
  });

  describe("thrown exception → JSON-RPC internal-error (-32603)", () => {
    test("wraps thrown exception in -32603 JSON-RPC internal-error", () => {
      const serveValidate = createServeValidate({
        validateProjectFn: () => { throw new Error("unexpected workspace failure"); },
        publishFn: () => {},
      });
      const result = serveValidate(16, { project: "test", iterationId: "iter-16" }, null);
      strictEqual(result.jsonrpc, "2.0");
      strictEqual(result.id, 16);
      ok(result.error, "thrown exception must produce JSON-RPC error");
      strictEqual(result.error.code, -32603, "unexpected exception must be -32603");
      ok(result.error.message.includes("validate_project"));
    });

    test("does not expose raw exception message in -32603 protocol error", () => {
      const serveValidate = createServeValidate({
        validateProjectFn: () => { throw new Error("secret db error at /internal/path"); },
        publishFn: () => {},
      });
      const result = serveValidate(22, { project: "test", iterationId: "iter-22" }, null);
      ok(result.error, "thrown exception must produce JSON-RPC error");
      strictEqual(result.error.code, -32603);
      ok(!result.error.message.includes("secret db error"), "must not expose raw exception message");
      ok(!result.error.message.includes("/internal/path"), "must not expose raw path");
    });

    test("does NOT publish when validation throws", () => {
      let published = 0;
      const serveValidate = createServeValidate({
        validateProjectFn: () => { throw new Error("fail"); },
        publishFn: () => { published++; },
      });
      serveValidate(17, { project: "test", iterationId: "iter-17" }, null);
      strictEqual(published, 0);
    });
  });

  describe("publish failure → JSON-RPC internal-error (-32603)", () => {
    test("wraps publish throw in -32603", () => {
      const serveValidate = createServeValidate({
        validateProjectFn: () => ({ ok: true, errors: [], warnings: [] }),
        publishFn: () => { throw new Error("publish failure"); },
      });
      const result = serveValidate(18, { project: "test", iterationId: "iter-18" }, null);
      strictEqual(result.jsonrpc, "2.0");
      strictEqual(result.id, 18);
      ok(result.error, "publish failure must produce JSON-RPC error");
      strictEqual(result.error.code, -32603);
    });

    test("does not expose raw exception detail in protocol error", () => {
      const serveValidate = createServeValidate({
        validateProjectFn: () => ({ ok: true, errors: [], warnings: [] }),
        publishFn: () => { throw new Error("internal secret: db timeout at /etc/passwd"); },
      });
      const result = serveValidate(19, { project: "test", iterationId: "iter-19" }, null);
      ok(!result.error.message.includes("/etc/passwd"), "must not expose raw path in protocol error");
    });
  });

  describe("tool descriptor", () => {
    test("has correct name and schema", () => {
      strictEqual(VALIDATE_PROJECT_TOOL.name, "validate_project");
      ok(VALIDATE_PROJECT_TOOL.inputSchema.type === "object");
      ok(VALIDATE_PROJECT_TOOL.inputSchema.required.includes("project"));
      ok(VALIDATE_PROJECT_TOOL.inputSchema.required.includes("iterationId"));
    });
  });
});
