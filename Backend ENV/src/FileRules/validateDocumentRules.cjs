"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { buildSourceOwnershipIndex } = require("./sourceOwnership.cjs");
function validateGlobalDomainNames(environments) {
  const names=new Map(),errors=[];
  for(const env of environments)for(const domain of env.parts?.domains || []) {
    if(names.has(domain.name))errors.push(`Domain 名称必须在 Project 内全局唯一：「${domain.name}」同时属于 ${names.get(domain.name)} 与 ${env.name}`);
    else names.set(domain.name,env.name);
  }
  return errors;
}
function prepareSourceOwnership({projectDir,environments,options}) { return buildSourceOwnershipIndex(projectDir,environments,options); }
function validateDocumentRules(docsDir,{workspace,ownership}={}) {
  if(!workspace || !Array.isArray(workspace.environments))throw new Error("缺少项目文档模型");
  const index=ownership || prepareSourceOwnership({projectDir:path.dirname(fs.realpathSync(docsDir)),environments:workspace.environments,options:{enforceDomainLayout:true}});
  const errors=[...validateGlobalDomainNames(workspace.environments),...index.errors];
  const bare=sig=>sig.split("(")[0].trim();
  for(const env of workspace.environments) {
    if(env.error)errors.push(`${env.name}: ${env.error}`);
    for(const domain of env.parts.domains) {
      if(!domain.implMarkdown?.trim())errors.push(`${env.name}/${domain.name}: 缺少 Domain 主文件`);
      const owners=new Map();
      for(const aspect of domain.documents || []) {
        if(!/^#\s+\S.+$/m.test(aspect.markdown))errors.push(`${env.name}/${domain.name}/${aspect.id}: 缺少 Aspect 标题`);
        for(const sig of aspect.implementedInterfaces) {
          const name=bare(sig);
          if(owners.has(name))errors.push(`${env.name}/${domain.name}.${name}: 接口被多个 Aspect 认领`);
          else owners.set(name,aspect.id);
        }
      }
      for(const iface of domain.interfaces)if(!owners.has(bare(iface.sig)))errors.push(`${env.name}/${domain.name}.${iface.sig}: 接口缺少实现 Aspect`);
    }
  }
  return {ok:!errors.length,errors:[...new Set(errors)],warnings:[]};
}
module.exports={prepareSourceOwnership,validateDocumentRules,validateGlobalDomainNames};
