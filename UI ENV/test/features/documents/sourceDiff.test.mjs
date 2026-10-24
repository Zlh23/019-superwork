import { test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { buildSourceTree, SourceTree } from "../../../src/Documents/components/SourceTree";
import { SourceDiff } from "../../../src/Documents/components/SourceDiff";
import { renderToString } from "react-dom/server";

test("historical-only deleted file shows in tree with 0 current lines", () => {
  const currentFiles = ["src/current.ts"];
  const previousFiles = ["src/current.ts", "src/deleted.ts"];
  const lineCounts = new Map([["src/current.ts", 100]]);
  const allFiles = [...new Set([...currentFiles, ...previousFiles])];
  const tree = buildSourceTree(allFiles, lineCounts);
  // Files are in src/ directory, not root
  const srcDir = tree.directories.find(d => d.name === "src");
  assert.ok(srcDir, "src directory should exist");
  const files = srcDir.files;
  assert.equal(files.length, 2);
  const deleted = files.find(f => f.path === "src/deleted.ts");
  assert.ok(deleted, "deleted file should appear in tree");
  assert.equal(deleted.lineCount, 0, "historical-only file has 0 current lines");
});

test("SourceDiff renders historical-only files when the whole Aspect is removed", () => {
  const html = renderToStaticMarkup(React.createElement(SourceDiff, {
    project: "sample-project",
    tag: "alpha-1.0.001",
    aspect: "Backend.Core.RemovedAspect",
    currentSourceFiles: [],
    currentFileStats: [],
    previousSourceFiles: ["src/deleted.ts"],
    state: {
      files: [{ path: "src/deleted.ts", status: "removed", patch: "--- a/src/deleted.ts\n+++ b/src/deleted.ts\n@@ -1 +0,0 @@\n-previous", addedLines: 0, removedLines: 1, lineCount: 0 }],
      aspectStatus: "removed", addedLines: 0, removedLines: 1, error: "", loading: false,
    },
  }));

  assert.match(html, /deleted\.ts/);
  assert.match(html, /0 行/);
  assert.match(html, /source-tree-line-stats-removed/);
  assert.doesNotMatch(html, /暂无已认领源码/);
  assert.doesNotMatch(html, /source-diff__aspect-status/, "change status belongs to each file card, not the Aspect header");
});

test("all file cards are buttons when onFileSelect is provided", () => {
  const tree = buildSourceTree(["src/a.ts", "src/b.ts"], new Map([["src/a.ts", 50], ["src/b.ts", 30]]));
  const diffByPath = new Map([["src/a.ts", { path: "src/a.ts", status: "modified", patch: "" }]]);
  const html = renderToString(
    React.createElement(SourceTree, { node: tree, diffByPath, diffLineCounts: new Map(), onFileSelect: () => {} })
  );
  // Count buttons - both files should be buttons
  const buttonMatches = html.match(/<button/g);
  assert.ok(buttonMatches && buttonMatches.length >= 2, "both files should be clickable buttons");
});

test("empty file has 0 line count", () => {
  const tree = buildSourceTree(["src/empty.ts"], new Map([["src/empty.ts", 0]]));
  const srcDir = tree.directories.find(d => d.name === "src");
  const file = srcDir.files[0];
  assert.equal(file.lineCount, 0);
});
