"use strict";
const { loadWorkspaceDocs } = require("./loadWorkspaceDocs.cjs");
/** Alpha 1.1 reads project.json without compiling an execution model. */
function readProject(docsDir) { return loadWorkspaceDocs(docsDir); }
module.exports = { readProject };