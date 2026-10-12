import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../src");
const extensions = [".ts", ".tsx", ".js", ".jsx", ".cjs", ".mjs"];

function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? sourceFiles(full) : /\.(?:[cm]?[jt]sx?)$/.test(entry.name) ? [full] : [];
  });
}

function resolveImport(from, specifier) {
  const base = specifier.startsWith("@backend/")
    ? path.join(backendRoot, specifier.slice("@backend/".length))
    : specifier.startsWith(".") ? path.resolve(path.dirname(from), specifier) : null;
  if (!base) return null;
  const candidates = [base, ...extensions.map((extension) => base + extension), ...extensions.map((extension) => path.join(base, "index" + extension))];
  return candidates.find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile()) || null;
}

function dependencyGraph(files) {
  const known = new Set(files);
  const graph = new Map(files.map((file) => [file, new Set()]));
  const importPattern = /(?:from\s*|import\s*|require\s*\(\s*)["']([^"']+)["']/g;
  for (const file of files) {
    const source = fs.readFileSync(file, "utf8");
    for (const match of source.matchAll(importPattern)) {
      const target = resolveImport(file, match[1]);
      if (target && known.has(target)) graph.get(file).add(target);
    }
  }
  return graph;
}

function findCycle(graph) {
  const active = new Set();
  const complete = new Set();
  const pathStack = [];
  function visit(node) {
    if (active.has(node)) return [...pathStack.slice(pathStack.indexOf(node)), node];
    if (complete.has(node)) return null;
    active.add(node);
    pathStack.push(node);
    for (const next of graph.get(node) || []) {
      const cycle = visit(next);
      if (cycle) return cycle;
    }
    pathStack.pop();
    active.delete(node);
    complete.add(node);
    return null;
  }
  for (const node of graph.keys()) {
    const cycle = visit(node);
    if (cycle) return cycle;
  }
  return null;
}

test("Backend 静态模块依赖无循环", () => {
  const graph = dependencyGraph(sourceFiles(backendRoot));
  const cycle = findCycle(graph);
  assert.equal(cycle, null, cycle?.map((file) => path.relative(backendRoot, file)).join(" → "));
});

test("Workspace 通过 Domain 门面调用 Compiler 与 FileRules", () => {
  const workspaceRoot = path.join(backendRoot, "Workspace");
  const violations = sourceFiles(workspaceRoot).flatMap((file) => {
    const source = fs.readFileSync(file, "utf8");
    return [
      /(?:from\s*|require\s*\()\s*["'][^"']*Compiler\/flow\/internal\//.test(source)
        ? `${path.relative(backendRoot, file)} imports Compiler internals`
        : null,
      /(?:from\s*|require\s*\()\s*["'][^"']*ProjectDocuments\/(?!readProject(?:\.cjs)?["'])/.test(source)
        ? `${path.relative(backendRoot, file)} imports ProjectDocuments internals`
        : null,
      /(?:from\s*|require\s*\()\s*["'][^"']*FileRules\/sourceOwnership/.test(source)
        ? `${path.relative(backendRoot, file)} imports FileRules internals`
        : null,
    ].filter(Boolean);
  });
  assert.deepEqual(violations, []);
});
