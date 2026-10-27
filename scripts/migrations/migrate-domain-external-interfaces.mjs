#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const file = path.resolve(process.argv[2] || ".Alpha_Workspace/project.json");
const project = JSON.parse(fs.readFileSync(file, "utf8"));
if (![5, 6].includes(project.schemaVersion)) throw new Error(`只支持从 schemaVersion 5 迁移，实际为 ${project.schemaVersion}`);
project.schemaVersion = 6;
let moved = 0;
for (const environment of project.environments || []) for (const domain of environment.domains || []) {
  const retained = [];
  for (const aspect of domain.aspects || []) {
    if (aspect.aspect !== "Domain") { retained.push(aspect); continue; }
    const group = aspect.featureGroups?.find((item) => item.title === "外部接口");
    const features = group?.features || [];
    domain.externalInterfaces = [...(domain.externalInterfaces || []), ...features];
    moved += features.length;
  }
  domain.aspects = retained;
  domain.externalInterfaces ??= [];
}
for (const table of [project.sourceOwnership, project.testOwnership]) for (const record of Object.values(table || {})) for (const claim of record?.claims || []) {
  if (claim.owner?.aspect?.endsWith(".Domain") && claim.owner.groupTitle === "外部接口") claim.owner.aspect = claim.owner.aspect.slice(0, -".Domain".length);
}
fs.writeFileSync(file, `${JSON.stringify(project, null, 2)}\n`);
console.log(`迁移完成：${moved} 个外部接口 Feature → Domain.externalInterfaces (${file})`);
