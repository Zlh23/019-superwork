"use strict";
const { loadWorkspaceDocs } = require("./loadWorkspaceDocs.cjs");
/** Alpha Workspace reads project.json without compiling an execution model. */
function readProject(docsDir) { return loadWorkspaceDocs(docsDir); }
module.exports = { readProject };
