import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const projectRoot = path.resolve(backendRoot, "..");
const readJson = (file) => JSON.parse(readFileSync(path.join(projectRoot, file), "utf8"));

test("UI and Backend keep independent npm projects; root scripts do not become a third npm project", () => {
  const backend = readJson("Backend ENV/package.json");
  const ui = readJson("UI ENV/package.json");

  assert.equal(existsSync(path.join(projectRoot, "package.json")), false);
  assert.equal(existsSync(path.join(projectRoot, "package-lock.json")), false);
  assert.equal(existsSync(path.join(projectRoot, "scripts/package.json")), false);
  assert.equal(backend.dependencies?.next, undefined);
  assert.equal(backend.dependencies?.react, undefined);
  assert.equal(ui.dependencies?.next, "16.3.5");
  assert.ok(readFileSync(path.join(projectRoot, "Backend ENV/package-lock.json"), "utf8"));
  assert.ok(readFileSync(path.join(projectRoot, "UI ENV/package-lock.json"), "utf8"));

  const backendRequire = createRequire(path.join(projectRoot, "Backend ENV/package.json"));
  const uiRequire = createRequire(path.join(projectRoot, "UI ENV/package.json"));
  assert.doesNotThrow(() => uiRequire.resolve("next"));
  assert.throws(() => backendRequire.resolve("next"), { code: "MODULE_NOT_FOUND" });
  assert.throws(() => backendRequire.resolve("react"), { code: "MODULE_NOT_FOUND" });
});

test("UI source and API entries do not import Backend implementation modules", () => {
  const uiRoot = path.join(projectRoot, "UI ENV");
  const forbidden = ["@backend/", "Backend ENV/src/"];
  const sourceFiles = [];
  const walk = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory() && ![".next", "node_modules"].includes(entry.name)) walk(fullPath);
      else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) sourceFiles.push(fullPath);
    }
  };
  walk(path.join(uiRoot, "src"));
  walk(path.join(uiRoot, "app"));
  const violations = sourceFiles.flatMap((file) => {
    const source = readFileSync(file, "utf8");
    return forbidden.filter((value) => source.includes(value)).map((value) => `${file}: ${value}`);
  });
  assert.deepEqual(violations, []);
});
