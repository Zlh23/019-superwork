"use strict";

const path = require("node:path");
const { loadProjectSourceModel } = require("./loadProjectSource.cjs");
const { loadWorkspaceDocs } = require("./loadWorkspaceDocs.cjs");
const {
  collectCompilationFiles,
  computeSourceRevision,
  parseSourceAnnotations,
  prepareAnnotationSelectionWrite,
  commitSourceUpdate,
} = require("./sourceAnnotations.cjs");

/** Read and model project documentation; this Domain never compiles flow semantics. */
function readProject(docsDir) {
  const { source, sourceMap } = loadProjectSourceModel(docsDir);
  const documents = loadWorkspaceDocs(docsDir);
  const files = collectCompilationFiles(docsDir);
  const { sourceAnnotations, sourceAnnotationDiagnostics } = parseSourceAnnotations(docsDir, files);
  const sourceRevision = computeSourceRevision(files);
  return { ...documents, source, sourceMap, sourceRoot: path.resolve(docsDir), sourceRevision, sourceAnnotations, sourceAnnotationDiagnostics };
}

// Stable ProjectDocuments boundary for Workspace. The implementation lives with the
// source-annotation model, while callers import only these declared operations.
module.exports = { readProject, prepareAnnotationSelectionWrite, commitSourceUpdate };
