"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { AsyncLocalStorage } = require("node:async_hooks");
const files = new AsyncLocalStorage();

// Request-local content reuse; nested compiler operations share the same snapshot.
function withCompilationFiles(operation) {
  return files.getStore() ? operation() : files.run(new Map(), operation);
}

function readCompilationFile(file, encoding = "utf8") {
  const cache = files.getStore();
  if (!cache || encoding !== "utf8") return fs.readFileSync(file, encoding);
  const key = path.resolve(file);
  if (!cache.has(key)) cache.set(key, fs.readFileSync(key, encoding));
  return cache.get(key);
}

module.exports = { withCompilationFiles, readCompilationFile };
