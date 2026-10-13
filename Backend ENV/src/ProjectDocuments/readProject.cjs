"use strict";

const { loadProjectSource } = require("./loadProjectSource.cjs");
const { loadWorkspaceDocs } = require("./loadWorkspaceDocs.cjs");

/** Read and model project documentation; this Domain never compiles flow semantics. */
function readProject(docsDir) {
  const source = loadProjectSource(docsDir);
  const documents = loadWorkspaceDocs(docsDir);
  return { ...documents, source };
}

module.exports = { readProject };
