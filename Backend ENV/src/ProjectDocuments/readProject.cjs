"use strict";
const { loadWorkspaceDocs } = require("./loadWorkspaceDocs.cjs");
/** Alpha Workspace reads project.json without compiling an execution model. */
function readProject(docsDir, options) { return loadWorkspaceDocs(docsDir, undefined, options); }
module.exports = { readProject };
