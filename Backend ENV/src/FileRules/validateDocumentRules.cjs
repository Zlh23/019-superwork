"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { buildSourceOwnershipIndex } = require("./sourceOwnership.cjs");
function validateGlobalDomainNames(environments) {
  const names=new Map(),environmentNames=new Set(),warnings=[];
  for(const env of environments) {
    if(environmentNames.has(env.name))warnings.push(`Environment 名称在 Project 内必须唯一：「${env.name}」重复`);
    environmentNames.add(env.name);
  }
  for(const env of environments)for(const domain of env.parts?.domains || []) {
    if(names.has(domain.name))warnings.push(`Domain 名称必须在 Project 内全局唯一：「${domain.name}」同时属于 ${names.get(domain.name)} 与 ${env.name}`);
    else names.set(domain.name,env.name);
  }
  return warnings;
}
function prepareSourceOwnership({projectDir,environments,options}) { return buildSourceOwnershipIndex(projectDir,environments,options); }
function interfaceKey(sig) {
  let value=String(sig || "").replace(/^(?:interface|method)\s+/i, "").trim();
  const open=value.indexOf("(");
  if(open<0) return value;
  let depth=0,close=-1;
  for(let index=open;index<value.length;index++) {
    if(value[index]==="(")depth++;
    else if(value[index]===")" && --depth===0){close=index;break;}
  }
  if(close<0) return value;
  const name=value.slice(0,open).trim();
  const rawParams=value.slice(open+1,close);
  const params=rawParams.split(",").map(p=>p.trim());
  if(params.length===1 && params[0].length===0) return name+"()";
  return name+"("+params.join(", ")+")";
}
function validateDocumentRules(docsDir,{workspace,ownership}={}) {
  if(!workspace || !Array.isArray(workspace.environments))throw new Error("缺少项目文档模型");
  const index=ownership || prepareSourceOwnership({projectDir:path.dirname(fs.realpathSync(docsDir)),environments:workspace.environments,options:{docsDir,enforceDomainLayout:true,sourceOwnership:workspace.sourceOwnership}});
  const warnings=[...validateGlobalDomainNames(workspace.environments),...index.warnings];
  const demoSummary=workspace.demoSummaryMarkdown ?? workspace.demoDoc?.markdown;
  if(workspace.environments.some(env=>env.scope==="demo") && (typeof demoSummary!=="string" || !demoSummary.trim())) {
    warnings.push("Demo 项目详情 demoSummaryMarkdown 为空");
  }
  for(const env of workspace.environments) {
    if(env.error)warnings.push(`${env.name}: ${env.error}`);
    const overview=env.parts?.overview;
    if(typeof overview?.description!=="string" || !overview.description.trim())warnings.push(`${env.name}: Environment overview.description 为空`);
    for(const key of ["dependencies","communication","startup"]) {
      if(typeof overview?.[key]!=="string" || !overview[key].trim())warnings.push(`${env.name}: Environment overview.${key} 为空`);
    }
    for(const domain of env.parts.domains) {
      const owners=new Map();
      const aspectNames=new Set();
      for(const aspect of domain.documents || []) {
        const aspectPath=`${env.name}.${domain.name}.${aspect.aspect}`;
        if(aspectNames.has(aspect.aspect))warnings.push(`${aspectPath}: Aspect 名称在同一 Domain 内必须唯一`);
        aspectNames.add(aspect.aspect);
        const featureGroups=aspect.reading?.featureGroups || [];
        if(!featureGroups.length)warnings.push(`${aspectPath}: Aspect 必须至少包含一个 Feature Group`);
        for(const group of featureGroups) {
          if(!group.title.trim())warnings.push(`${aspectPath}: Feature Group 缺少标题`);
          if(!group.features?.length)warnings.push(`${aspectPath}: Feature Group「${group.title}」必须至少包含一个 Feature`);
          for(const feature of group.features || []) {
            if(!feature || typeof feature.summary !== "string" || !feature.summary.trim()) warnings.push(`${aspectPath}: Feature 缺少摘要`);
            if(!feature || typeof feature.descriptionMarkdown !== "string" || !feature.descriptionMarkdown.trim()) warnings.push(`${aspectPath}: Feature 缺少详细描述`);
          }
        }
        for(const sig of aspect.implementedInterfaces) {
          const name=interfaceKey(sig);
          if(owners.has(name)) {
            const previous=owners.get(name);
            warnings.push(previous===aspectPath
              ? `${env.name}/${domain.name}.${name}: 接口在同一 Aspect 内重复声明`
              : `${env.name}/${domain.name}.${name}: 接口被多个 Aspect 认领`);
          }
          else owners.set(name,aspectPath);
        }
      }
      for(const iface of domain.interfaces) {
        if(!iface.markdown?.trim())warnings.push(`${env.name}/${domain.name}.${iface.sig}: 缺少接口 README`);
        if(!owners.has(interfaceKey(iface.sig)))warnings.push(`${env.name}/${domain.name}.${iface.sig}: 接口缺少实现 Aspect`);
      }
    }
  }
  return {ok:true,errors:[],warnings:[...new Set(warnings)]};
}
module.exports={prepareSourceOwnership,validateDocumentRules,validateGlobalDomainNames};
