"use strict";
const { loadWorkspaceDocs } = require("./loadWorkspaceDocs.cjs");
/** Alpha 1.1 reads the six document entities without compiling an execution model. */
function readProject(docsDir) { return loadWorkspaceDocs(docsDir); }
module.exports = { readProject };
