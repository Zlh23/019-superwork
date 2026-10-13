"use strict";

const path = require("node:path");
const fs = require("node:fs");
const { prepareSourceOwnership } = require("../FileRules/public.cjs");
const { projectInterfaceReadModel } = require("../Compiler/compileFlow.cjs");

function prepareWorkspaceModel(docsDir, workspace, ir) {
  const projectDir = path.dirname(fs.realpathSync(path.resolve(docsDir)));
  const ownership = prepareSourceOwnership({
    projectDir,
    environments: workspace.environments,
    options: { enforceDomainLayout: true },
  });
  const callStructure = ir?.callStructure || null;
  workspace.callStructure = callStructure;
  for (const environment of workspace.environments || []) {
    for (const domain of environment.parts?.domains || []) {
      for (const iface of domain.interfaces || []) {
        const bare = String(iface.name || iface.sig || "").replace(/\(.*$/, "").trim();
        if (!iface.steps?.length && iface.pseudo) {
          iface.steps = iface.pseudo.split("\n").map((line) => line.trim()).filter(Boolean)
            .map((text) => ({ kind: text.startsWith("$") ? "pseudo" : "note", text: text.replace(/^\$\s*/, "") }));
        }
        const readModel = projectInterfaceReadModel(ir, domain.name, bare, iface.steps || []);
        iface.steps = readModel.steps;
        iface.segmentation = readModel.segmentation;
        if (readModel.callTree) iface.callTree = readModel.callTree;
      }
    }
  }
  return ownership;
}

module.exports = { prepareWorkspaceModel };
