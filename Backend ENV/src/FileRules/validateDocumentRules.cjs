"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { buildSourceOwnershipIndex } = require("./sourceOwnership.cjs");
const { buildTestOwnershipIndex } = require("./testOwnership.cjs");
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
function environmentRoot(environment) {
  return environment.scope === "demo" ? `.Demo/${environment.name}` : environment.name;
}
function hasSubstantiveMarkdown(markdown) {
  if (typeof markdown !== "string") return false;
  const body = markdown
    .replace(/^---\s*\r?\n[\s\S]*?\r?\n---\s*(?:\r?\n|$)/, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/^\s{0,3}#{1,6}\s+.*$/gm, "")
    .replace(/^\s*(?:[-*_]\s*){3,}\s*$/gm, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]*>/g, " ")
    .replace(/[`*_~>#|]/g, "")
    .replace(/&(?:nbsp|ensp|emsp);/gi, " ")
    .trim();
  return /[\p{L}\p{N}]/u.test(body);
}
const stateFeatureFields = ["name", "type", "initialValue", "persistence", "writers", "readers", "lifecycle"];
function stateFeatureWarnings(feature, groupTitle, location) {
  const warnings=[];
  if(groupTitle!=="State") {
    if(feature?.state!==undefined)warnings.push(`${location}: 错误：只有 State Feature 可以包含 state 结构化数据`);
    return warnings;
  }
  const state=feature?.state;
  const missing=stateFeatureFields.filter(field=>typeof state?.[field]!=="string"||!state[field].trim());
  if(missing.length)warnings.push(`${location}: 错误：State Feature 缺少必填结构化字段：${missing.join("、")}`);
  if(/^\s{0,3}#{1,6}\s+状态定义\s*$/mu.test(feature?.descriptionMarkdown||""))warnings.push(`${location}: 错误：状态定义必须保存在 state JSON 对象中，不得放在详情 Markdown`);
  return warnings;
}
function isCanonicalAlphaVersion(value) {
  return typeof value === "string" && /^Alpha (?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.\d{3}$/.test(value.trim());
}
function validateProductVersion(workspace) {
  const warnings = [];
  const label = typeof workspace.projectVersionLabel === "string" ? workspace.projectVersionLabel.trim() : "";
  if (!label) warnings.push("项目缺少当前产品版本 versionLabel；格式必须为 Alpha <主版本>.<次版本>.<三位序号>");
  else if (!isCanonicalAlphaVersion(label)) warnings.push(`项目 versionLabel「${label}」格式无效；必须为 Alpha <主版本>.<次版本>.<三位序号>，例如 Alpha 1.9.000`);

  const entries = Array.isArray(workspace.versionHistory?.entries) ? workspace.versionHistory.entries : [];
  const latest = entries.at(-1);
  if (!latest) return warnings;
  const latestVersion = typeof latest.version === "string" ? latest.version.trim() : "";
  if (!isCanonicalAlphaVersion(latestVersion)) {
    warnings.push(`versionHistory 最新条目版本「${latestVersion || "（缺失）"}」格式无效；必须为 Alpha <主版本>.<次版本>.<三位序号>`);
  }
  if (label && isCanonicalAlphaVersion(label) && latestVersion !== label) {
    warnings.push(`当前 versionLabel「${label}」与 versionHistory 最新版本「${latestVersion || "（缺失）"}」不一致`);
  }
  const versionParts = latestVersion.match(/^Alpha ((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.\d{3})$/);
  if (latest.tag && versionParts && !new RegExp(`^alpha-${versionParts[1].replaceAll(".", "\\.")}(?:-[a-z0-9][a-z0-9.-]*)?$`).test(latest.tag)) {
    warnings.push(`versionHistory 最新 tag「${latest.tag}」与版本「${latestVersion}」不一致`);
  }
  return warnings;
}
/** @param {string} docsDir @param {{workspace: any, target: "main"|"demo"}} options */
function validateDocumentRulesForTarget(docsDir,{workspace,target}={}) {
  if(target!=="main"&&target!=="demo")throw new Error("target 必须是 main 或 demo");
  if(!workspace||!Array.isArray(workspace.environments))throw new Error("缺少项目文档模型");
  const environments=workspace.environments.filter(environment=>(environment.scope||"main")===target);
  const sourceRoots=environments.map(environment=>`${environmentRoot(environment)}/src/`);
  const testRoots=environments.map(environment=>`${environmentRoot(environment)}/test/`);
  const sourceOwnership=Object.fromEntries(Object.entries(workspace.sourceOwnership||{}).filter(([file])=>
    (target==="main"&&(file.startsWith("src/")||(/(?:\.py|\.i3\.conf\.example|\.service)$/i.test(file)&&!file.startsWith("tests/"))))||sourceRoots.some(root=>file.startsWith(root))));
  const mainEnvironments=environments.filter(environment=>(environment.scope||"main")==="main");
  const testOwnership=Object.fromEntries(Object.entries(workspace.testOwnership||{}).filter(([file])=>
    testRoots.some(root=>file.startsWith(root))||(target==="main"&&mainEnvironments.length===1&&file.startsWith("tests/"))));
  const scopedWorkspace={
    ...workspace,
    environments,
    sourceOwnership,
    testOwnership,
    demoSummaryMarkdown:target==="demo"?(workspace.demoSummaryMarkdown??workspace.demoDoc?.markdown):"",
  };
  return validateDocumentRules(docsDir,{workspace:scopedWorkspace,testScope:target,sourceOptions:{includeSharedRoot:target==="main"}});
}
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
function splitInterfaceParameters(value) {
  const result=[];let start=0,depth=0;
  for(let index=0;index<value.length;index++) {
    const char=value[index];
    if("<([{".includes(char))depth++;
    else if(">)]}".includes(char))depth=Math.max(0,depth-1);
    else if(char===","&&depth===0){result.push(value.slice(start,index).trim());start=index+1;}
  }
  const last=value.slice(start).trim();if(last)result.push(last);
  return result;
}
function interfaceMarkdownSections(markdown) {
  const sections={input:"",output:"",description:""};
  let active="";
  for(const line of String(markdown||"").split(/\r?\n/)) {
    const heading=line.match(/^##\s+(输入|输出|描述)\s*#*\s*$/u);
    if(heading) { active=heading[1]==="输入"?"input":heading[1]==="输出"?"output":"description"; continue; }
    // Non-contract headings belong to the current section (especially nested
    // headings inside the Interface description) until the next fixed section.
    if(active)sections[active]+=(sections[active]?"\n":"")+line;
  }
  for(const key of Object.keys(sections))sections[key]=sections[key].trim();
  return sections;
}
function interfaceContractWarnings(iface,location) {
  const warnings=[],signature=String(iface.sig||""),markdown=String(iface.markdown||"");
  const sections=interfaceMarkdownSections(markdown);
  const expectedOrder=[...markdown.matchAll(/^##\s+(输入|输出|描述)\s*#*\s*$/gmu)].map(match=>match[1]);
  if(expectedOrder.length!==3||expectedOrder.join("、")!=="输入、输出、描述")warnings.push(`${location}: Interface 详情必须按顺序包含「输入」「输出」「描述」三个独立章节`);
  for(const [key,label] of [["input","输入"],["output","输出"],["description","描述"]]) {
    if(!sections[key]||!hasSubstantiveMarkdown(sections[key]))warnings.push(`${location}: Interface「${label}」内容为空或无实质内容`);
  }
  if(/未注明|文档未注明/.test(`${sections.input}\n${sections.output}`))warnings.push(`${location}: Interface 输入或输出不能使用“未注明”`);
  const open=signature.indexOf("(");let close=-1,depth=0;
  if(open>=0)for(let index=open;index<signature.length;index++) {
    if(signature[index]==="(")depth++;
    else if(signature[index]===")"&&--depth===0){close=index;break;}
  }
  const documentedParameters=new Map();let inParameters=false;
  for(const line of markdown.split(/\r?\n/)) {
    const trimmed=line.trim();
    const heading=trimmed.match(/^#{1,6}\s+(.+?)\s*#*$/)?.[1]?.trim();
    if(heading){inParameters=/^(?:输入|输入参数|参数|inputs?|parameters?)$/i.test(heading);continue;}
    if(/^(?:\*\*)?(?:输入|参数)\s*[：:]\*\*/i.test(trimmed)){inParameters=true;continue;}
    if(/^(?:\*\*)?(?:返回值?|输出)\s*[：:]\*\*/i.test(trimmed)){inParameters=false;continue;}
    if(!inParameters)continue;
    const bullet=line.match(/^\s*[-*]\s+(?:`([^`]+)`|([\w$]+\??))\s*(?:—|–|:|-)?\s*(.*)$/);
    if(!bullet)continue;
    const name=(bullet[1]||bullet[2]).replace(/\?$/,""),detail=(bullet[3]||"").trim().replace(/^可选的?\s*/,"");
    const type=detail.match(/^([\w$.]+(?:<[^>]+>)?(?:\[\])?)(?:\s+|，|,|；|;|$)/)?.[1]||(detail.includes("回调")?"回调":"");
    if(type)documentedParameters.set(name,type);
  }
  if(open>=0&&close>=open)for(const parameter of splitInterfaceParameters(signature.slice(open+1,close))) {
    const parsed=parameter.match(/^(?:\.\.\.)?([\w$]+)\??\s*(?::\s*(.+))?$/);
    if(!parsed)continue;
    const name=parsed[1],type=parsed[2]?.trim()||documentedParameters.get(name);
    if(!type)warnings.push(`${location}: 接口输入「${name}」未注明类型`);
  }
  const explicitOutput=sections.output.split(/\r?\n/).find(line=>line.trim())?.trim()||markdown.match(/\*\*返回值?\s*[：:]\*\*\s*([^\n]+)/i)?.[1]?.trim();
  const skillOutput=markdown.match(/\*\*(?:outputs?|输出)\s*[：:]\*\*\s*([\s\S]*?)(?=\n\*\*(?:inputs?|outputs?|输入|输出)\s*[：:]\*\*|\n#{1,6}\s|$)/i)?.[1]?.trim();
  const route=markdown.match(/\b(?:GET|POST|PUT|PATCH|DELETE)\s+`([^`]+)`/i)?.[1]
    ||markdown.match(/^\s*(?:#{1,6}\s+)?(?:GET|POST|PUT|PATCH|DELETE)\s+(\S+)/im)?.[1];
  const routeEndpoint=route?.split("?")[0];
  const knownRoutes=new Set(["/api/projects","/api/project","/api/project/tags","/api/project/compare","/api/project/source-diff","/api/project/source","/api/demo/tags","/api/demo/compare","/api/environment-execution","/mcp"]);
  const hasSignatureOutput=close>=0&&/^\s*:\s*\S/.test(signature.slice(close+1));
  if(!hasSignatureOutput&&!explicitOutput&&!skillOutput&&!(routeEndpoint&&knownRoutes.has(routeEndpoint)))warnings.push(`${location}: 接口输出未注明`);
  return warnings;
}
function validateAgentSkillInterfaces(projectDir,environments) {
  const agentEnvironment=environments.find(environment=>environment.name==="Agent");
  if(!agentEnvironment)return [];
  const sourceRoot=path.join(projectDir,"Agent","src");
  if(!fs.existsSync(sourceRoot))return ["Agent Environment: Agent/src 不存在，无法核对 Skill 与 Interface"];
  const warnings=[];
  for(const domain of agentEnvironment.parts?.domains||[]) {
    const domainRoot=path.join(sourceRoot,domain.name),skillNames=new Set();
    if(fs.existsSync(domainRoot))for(const entry of fs.readdirSync(domainRoot,{withFileTypes:true})) {
      if(!entry.isDirectory())continue;
      const skillFile=path.join(domainRoot,entry.name,"SKILL.md");
      if(fs.existsSync(skillFile)&&fs.statSync(skillFile).isFile())skillNames.add(entry.name);
    }
    const interfaces=new Set((domain.documents||[]).flatMap(aspect => (aspect.reading?.featureGroups||[]).filter(group=>group.title==='Interface').flatMap(group=>group.features||[]).map(feature=>feature.summary)));
    for(const skill of skillNames)if(!interfaces.has(skill))warnings.push(`Agent.${domain.name}.${skill}: 存在 SKILL.md，但缺少同名 Interface`);
    for(const sig of interfaces)if(!skillNames.has(sig))warnings.push(`Agent.${domain.name}.${sig}: Interface 缺少同名 Skill 文件`);
  }
  return warnings;
}
/** @param {string} docsDir @param {{workspace: any, ownership?: any, testScope?: "main"|"demo", sourceOptions?: {includeSharedRoot?: boolean}}} options */
function validateDocumentRules(docsDir,{workspace,ownership,testScope,sourceOptions={}}={}) {
  if(!workspace || !Array.isArray(workspace.environments))throw new Error("缺少项目文档模型");
  const index=ownership || prepareSourceOwnership({projectDir:path.dirname(fs.realpathSync(docsDir)),environments:workspace.environments,options:{docsDir,enforceDomainLayout:true,sourceOwnership:workspace.sourceOwnership,...sourceOptions}});
  const warnings=[...validateGlobalDomainNames(workspace.environments),...index.warnings,...validateProductVersion(workspace)];
  const testIndex=buildTestOwnershipIndex(path.dirname(fs.realpathSync(docsDir)),workspace.environments,workspace.testOwnership,testScope);
  warnings.push(...testIndex.warnings);
  const interfaceTitles=new Map();
  warnings.push(...validateAgentSkillInterfaces(path.dirname(fs.realpathSync(docsDir)),workspace.environments));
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
            warnings.push(...stateFeatureWarnings(feature,group.title,`${aspectPath}/${group.title}/${feature?.summary||"（无摘要）"}`));
            if (!feature || feature.isFuture !== true) {
              const displayName = group.title === "Interface"
                ? (typeof feature?.title === "string" ? feature.title.trim() : "")
                : (typeof feature?.summary === "string" ? feature.summary.trim() : "");
              if (!/\p{Script=Han}/u.test(displayName)) {
                warnings.push(`${aspectPath}: Feature 展示名称「${displayName || "（缺失）"}」不含中文字符`);
              }
              if (!hasSubstantiveMarkdown(feature?.descriptionMarkdown)) {
                if (typeof feature?.descriptionMarkdown !== "string" || !feature.descriptionMarkdown.trim()) {
                  warnings.push(`${aspectPath}: Feature 缺少详细描述`);
                } else {
                  warnings.push(`${aspectPath}: Feature「${feature?.summary || "（无摘要）"}」缺少实质性详细描述`);
                }
              }
            }
          }
        }
        const interfaceFeatures=featureGroups.filter(group=>group.title==='Interface').flatMap(group=>group.features||[]);
        if(featureGroups.some(group=>group.title==='Interface') && featureGroups.filter(group=>group.title==='Interface').length>1) {
          warnings.push(`${aspectPath}: 每个 Aspect 只能有一个固定的 Interface Feature Group`);
        }
        for(const iface of interfaceFeatures) {
          const name=interfaceKey(iface.summary);
          if(env.scope!=='demo') {
            const title=typeof iface.title==='string'?iface.title.trim():'';
            if(/^(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s/i.test(iface.summary) && !title)warnings.push(`${env.name}/${domain.name}.${iface.summary}: HTTP Interface 缺少提炼标题`);
            if(title) {
              const previous=interfaceTitles.get(title);
              if(previous)warnings.push(`${aspectPath}: Interface 标题「${title}」与 ${previous} 重复`);
              else interfaceTitles.set(title,aspectPath);
            }
          }
          if(owners.has(name)) {
            const previous=owners.get(name);
            warnings.push(previous===aspectPath
              ? `${env.name}/${domain.name}.${name}: 接口在同一 Aspect 内重复声明`
              : `${env.name}/${domain.name}.${name}: 接口被多个 Aspect 认领`);
          }
          else owners.set(name,aspectPath);
        }
      }
      for(const aspect of domain.documents||[]) for(const group of aspect.reading?.featureGroups||[]) if(group.title==='Interface') for(const iface of group.features||[]) {
        const location=`${env.name}/${domain.name}.${iface.summary}`;
        if(!iface.descriptionMarkdown?.trim())warnings.push(`${location}: 缺少接口详细描述`);
        warnings.push(...interfaceContractWarnings({sig:iface.summary,markdown:iface.descriptionMarkdown},location));
        if(!owners.has(interfaceKey(iface.summary)))warnings.push(`${location}: 接口缺少实现 Aspect`);
        const implementationAspect=owners.get(interfaceKey(iface.summary));
        if(iface.implementation && implementationAspect && env.scope!=='demo') {
          const record=workspace.sourceOwnership?.[iface.implementation.path];
          const featureClaim=record && !Array.isArray(record) && record.claims?.find(claim=>
            claim.owner?.kind==='feature' && claim.owner.aspect===implementationAspect && claim.owner.groupTitle==='Interface' && claim.owner.featureSummary===iface.summary &&
            claim.ranges?.some(([start,end])=>iface.implementation.line>=start&&iface.implementation.line<=end));
          if(!featureClaim)warnings.push(`${location}: 实现源码行必须由对应的 Interface Feature 直接认领`);
        }
      }
    }
  }
  return {ok:true,errors:[],warnings:[...new Set(warnings)]};
}
module.exports={prepareSourceOwnership,validateDocumentRules,validateDocumentRulesForTarget,validateGlobalDomainNames,interfaceContractWarnings,validateAgentSkillInterfaces};
