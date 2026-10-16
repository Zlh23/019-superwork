"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { readDocumentFile, withDocumentFiles } = require("../shared/documentFiles.cjs");
const { parseEnvTypesMarkdown } = require("./parseEnvTypes.cjs");
const { parseSourceChanges } = require("./sourceChanges.cjs");
const ANNOTATION_FENCE_INFO = "workspace-annotations";
const ANNOTATION_FENCE_OPEN_RE = /^ {0,3}(`{3,}|~{3,})([^\n]*)$/;
const ANNOTATION_FENCE_CLOSE_RE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;

function stripAnnotationStorageFences(md) {
  const text = String(md || "");
  const removals = [];
  let open = null;
  let offset = 0;
  for (const line of text.split(/(?<=\n)/)) {
    const body = line.replace(/\r?\n$/, "");
    const lineStart = offset;
    const lineEnd = offset + line.length;
    if (open) {
      const close = body.match(ANNOTATION_FENCE_CLOSE_RE);
      if (close && close[1][0] === open.char && close[1].length >= open.len) {
        if (open.info === ANNOTATION_FENCE_INFO) removals.push([open.start, lineEnd]);
        open = null;
      }
      offset = lineEnd;
      continue;
    }
    const openMatch = body.match(ANNOTATION_FENCE_OPEN_RE);
    if (openMatch) {
      const info = (openMatch[2] || "").trim();
      open = { char: openMatch[1][0], len: openMatch[1].length, start: lineStart, info };
    }
    offset = lineEnd;
  }
  if (!removals.length) return text;
  let out = "";
  let cursor = 0;
  for (const [start, end] of removals) {
    out += text.slice(cursor, start);
    cursor = end;
  }
  out += text.slice(cursor);
  return out.replace(/\n{3,}/g, "\n\n");
}

function projectDesignReading(markdown) {
  const root = {markdown: "", children: []};
  const stack = [{level: 1, node: root}];
  const definitions = [];
  let fence = null, skipPseudo = false;
  for (const line of String(markdown || "").split(/\r?\n/)) {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (fence) {
      if (!skipPseudo) stack.at(-1).node.markdown += line + "\n";
      if (marker && marker[1][0] === fence.char && marker[1].length >= fence.length && !marker[2].trim()) fence = null;
      continue;
    }
    if (marker) {
      fence = {char: marker[1][0], length: marker[1].length};
      if (!skipPseudo) stack.at(-1).node.markdown += line + "\n";
      continue;
    }
    const heading = line.match(/^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      const level = heading[1].length, title = heading[2];
      if (level === 1) continue;
      if (level === 2) skipPseudo = title === "伪代码";
      if (skipPseudo) continue;
      while (stack.length > 1 && stack.at(-1).level >= level) stack.pop();
      const node = {title, markdown: "", children: []};
      stack.at(-1).node.children.push(node);
      stack.push({level, node});
      continue;
    }
    if (skipPseudo || /^(?:实现\s*(?:Interface|Stage\s+Behavior)|实现文件|实现\s*Skill)\s*[：:]/i.test(line)) continue;
    if (/^ {0,3}\[[^\]]+\]:\s*\S/.test(line)) { definitions.push(line); continue; }
    stack.at(-1).node.markdown += line + "\n";
  }
  const finish = node => {
    node.markdown = node.markdown.trim();
    if (node.markdown && definitions.length) node.markdown += "\n\n" + definitions.join("\n");
    node.children.forEach(finish);
  };
  finish(root);
  // Aspect reading contains Feature cards only; introductory prose is not a card.
  const features = root.children.filter(feature => !/^(?:简介|intro|introduction)$/i.test(feature.title));
  return {features};
}

function documentPath(docsDir, relative) {
  const root = path.resolve(docsDir);
  const target = path.resolve(root, relative);
  if (target !== root && !target.startsWith(root + path.sep)) throw new Error(`文档路径越界：${relative}`);
  if (fs.existsSync(target)) {
    const realRoot = fs.realpathSync(root), real = fs.realpathSync(target);
    if (real !== realRoot && !real.startsWith(realRoot + path.sep)) throw new Error(`文档路径越界：${relative}`);
  }
  return target;
}
function readRelative(docsDir, relative) {
  const file = documentPath(docsDir, relative);
  return fs.existsSync(file) ? readDocumentFile(file, "utf8") : "";
}
function stripStructure(markdown) {
  return stripAnnotationStorageFences(markdown)
    .replace(/```(?:structure|interfaces|controlled-flow|flow-tests)[^\n]*\r?\n[\s\S]*?```/gi, "")
    .replace(/\n{3,}/g, "\n\n").trim();
}
function metadata(markdown, label) {
  const result = [];
  const re = new RegExp(`^${label}\\s*[：:]\\s*(.+)$`, "gm");
  for (const match of markdown.matchAll(re)) {
    const quoted = [...match[1].matchAll(/`([^`]+)`/g)].map(item=>item[1]);
    const tokens = [];
    if (quoted.length) tokens.push(...quoted);
    else {
      let depth=0,token="";
      for(const character of match[1]) {
        if("([{<".includes(character))depth++;
        else if(")]}>".includes(character))depth=Math.max(0,depth-1);
        if(/[、,，]/.test(character) && depth===0){tokens.push(token);token="";}else token+=character;
      }
      tokens.push(token);
    }
    for (const token of tokens) {
      const value = token.trim();
      if (value && !result.includes(value)) result.push(value);
    }
  }
  return result;
}
function implementedInterfaces(markdown) { return metadata(markdown, "实现\\s*Interface"); }
function implementationFiles(markdown) { return metadata(markdown, "实现文件"); }
function signatureKey(sig) {
  const value=sig.replace(/^(?:interface|method)\s+/i, "").trim();
  const open=value.indexOf("(");
  let depth=0,close=-1;
  if(open>=0)for(let index=open;index<value.length;index++) {
    if(value[index]==="(")depth++;
    else if(value[index]===")" && --depth===0){close=index;break;}
  }
  return (close>=0 ? value.slice(0,close+1) : value).replace(/\s*,\s*/g, ",").replace(/\s+/g, " ");
}
function signature(line) {
  const value = line.trim().replace(/^(?:interface|method)\s+/i, "").replace(/\s+\[[^\]]*\]\s*$/, "");
  return /^[A-Za-z_]\w*\([^\n]*\)(?:\s*(?:→|->)\s*.+)?$/.test(value) ? value : "";
}
function prose(markdown) {
  return stripStructure(markdown).replace(/^#\s+.+$/m, "").replace(/^实现(?:文件|\s*Interface)\s*[：:].*$/gm, "").trim();
}
function intro(markdown) {
  const text = prose(markdown);
  const explicit = text.match(/^##\s+简介\s*\n([\s\S]*?)(?=^##\s|$(?![\s\S]))/m);
  return explicit ? explicit[1].trim() : text.split(/^##\s/m)[0].trim();
}
function declarationDomains(markdown) {
  const domains = [];
  let current = null;
  for (const block of markdown.matchAll(/```(?:structure|controlled-flow)[^\n]*\n([\s\S]*?)```/g)) {
    for (const line of block[1].split(/\r?\n/)) {
      const domain = line.trim().match(/^domain\s+([A-Za-z_]\w*)$/);
      const depth=line.match(/^\s*/)[0].length;
      if (domain) {current = {name: domain[1], interfaces: [], depth}; domains.push(current);}
      else if (current && signature(line) && depth===current.depth+2) current.interfaces.push(signature(line));
      else if (current && line.trim() && !line.trim().startsWith("#") && depth<=current.depth) current=null;
    }
  }
  return domains;
}
function listLinkedEnvironments(projectRaw, docsDir) {
  const declared = [...projectRaw.matchAll(/^(?:declare\s+)?environment\s+(.+)$/gm)].map(match=>match[1].trim());
  if (declared.length) return [...new Set(declared)].map(name=>{
    const stem = "_" + name.replace(/\s+/g, "-");
    return {name, file: `${stem}/${stem}.md`};
  });
  const linked = [];
  for (const match of projectRaw.matchAll(/\[([^\]]+)\]\(([^)]+\.md)\)/g)) {
    const file = match[2].replace(/^\.\//, "");
    if (path.basename(file) !== path.basename(path.dirname(file)) + ".md") continue;
    if (!/^_.*-ENV\//i.test(file)) continue;
    if (!linked.some(item=>item.file === file)) linked.push({name:match[1].trim(),file});
  }
  if (linked.length) return linked;
  if (!fs.existsSync(docsDir)) return [];
  return fs.readdirSync(docsDir, {withFileTypes:true}).filter(entry=>entry.isDirectory() && /^_.*-ENV$/i.test(entry.name))
    .filter(entry=>fs.existsSync(path.join(docsDir,entry.name,entry.name+".md")))
    .map(entry=>({name:entry.name.slice(1).replace(/-/g," "),file:`${entry.name}/${entry.name}.md`}));
}
function pseudoInterfaces(markdown) {
  const result = [];
  const lines=String(markdown || "").split(/\r?\n/);
  let sectionLines=[], inSection=false, fence=null;
  for (const line of lines) {
    const marker=line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (!fence && !inSection && /^ {0,3}##\s+伪代码\s*#*\s*$/.test(line)) { inSection=true;continue; }
    if (!fence && inSection && /^ {0,3}##\s+/.test(line)) break;
    if (inSection) sectionLines.push(line);
    if (fence) {
      if (marker && marker[1][0]===fence.char && marker[1].length>=fence.length && !marker[2].trim()) fence=null;
    } else if (marker) fence={char:marker[1][0],length:marker[1].length};
  }
  for (let index=0;index<sectionLines.length;index++) {
    const opening=sectionLines[index].match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if(!opening)continue;
    const fence={char:opening[1][0],length:opening[1].length};
    const isPseudo=/^\s*pseudo(?:code)?(?:\s|$)/i.test(opening[2]);
    const body=[];
    for(index++;index<sectionLines.length;index++) {
      const line=sectionLines[index],closing=line.match(/^ {0,3}(`{3,}|~{3,})[ \t]*$/);
      if(closing && closing[1][0]===fence.char && closing[1].length>=fence.length)break;
      body.push(line);
    }
    if(!isPseudo)continue;
    let current = null;
    for (const line of body) {
      const sig = !/^\s/.test(line) && signature(line);
      if (sig) { current = {sig, lines: []};result.push(current); }
      else if (current) current.lines.push(line);
    }
  }
  return result.map(item=>{
    const nonempty=item.lines.filter(line=>line.trim());
    const indent=nonempty.length ? Math.min(...nonempty.map(line=>line.match(/^\s*/)[0].length)) : 0;
    return {sig:item.sig,pseudo:item.lines.map(line=>line.slice(indent)).join("\n").trim()};
  });
}
function loadDomainDocuments(docsDir, envFile, domainName) {
  const relative = path.posix.join(path.posix.dirname(envFile), domainName);
  const dir = documentPath(docsDir, relative);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir,{withFileTypes:true}).filter(entry=>entry.isFile() && /\.md$/i.test(entry.name))
    .filter(entry=>![`${domainName}.md`,"types.md","view.md"].map(name=>name.toLowerCase()).includes(entry.name.toLowerCase()))
    .map(entry=>{
      const file=path.posix.join(relative,entry.name);
      const markdown=stripAnnotationStorageFences(readRelative(docsDir,file)).trim();
      return {id:entry.name,title:markdown.match(/^#\s+(.+)$/m)?.[1]?.trim() || entry.name.replace(/\.md$/i,""),path:file,markdown,
        reading:projectDesignReading(markdown),implementedInterfaces:implementedInterfaces(markdown),implementationFiles:implementationFiles(markdown),...parseSourceChanges(markdown)};
    }).filter(doc=>doc.markdown).sort((a,b)=>a.title.localeCompare(b.title,"zh-CN"));
}
function loadEnvTypes(docsDir, envFile, envName, domains=[]) {
  const dir=path.posix.dirname(envFile);
  const result=parseEnvTypesMarkdown(readRelative(docsDir,`${dir}/types.md`),envName);
  for(const domain of domains) {
    const local=parseEnvTypesMarkdown(readRelative(docsDir,`${dir}/${domain.name}/types.md`),envName);
    for(const [key,value] of Object.entries(local)) if(!result[key])result[key]=value;
  }
  return result;
}
function loadWorkspaceDocs(docsDir) {
  return withDocumentFiles(()=>{
    const projectRaw=readRelative(docsDir,"__Project.md");
    const projectDoc={path:"_docs/__Project.md",markdown:stripStructure(projectRaw),headText:stripStructure(projectRaw)};
    const environments=listLinkedEnvironments(projectRaw,docsDir).map(({name,file})=>{
      const raw=readRelative(docsDir,file);
      const directory=documentPath(docsDir,path.posix.dirname(file));
      const declared=declarationDomains(raw);
      const discovered=fs.existsSync(directory) ? fs.readdirSync(directory,{withFileTypes:true})
        .filter(entry=>entry.isDirectory() && fs.existsSync(path.join(directory,entry.name,entry.name+".md"))).map(entry=>entry.name) : [];
      const names=[...new Set([...declared.map(domain=>domain.name),...discovered])];
      const domains=names.map(domainName=>{
        const main=path.posix.join(path.posix.dirname(file),domainName,`${domainName}.md`);
        const implMarkdown=stripAnnotationStorageFences(readRelative(docsDir,main));
        const documents=loadDomainDocuments(docsDir,file,domainName);
        const interfaces=[];
        const add=(sig,pseudo="")=>{
          const key=signatureKey(sig);
          const existing=interfaces.find(iface=>signatureKey(iface.sig)===key);
          if(existing) {existing.sig=sig;if(pseudo)existing.pseudo=pseudo;return;}
          interfaces.push({sig,desc:"",pseudo});
        };
        for(const sig of declared.find(domain=>domain.name===domainName)?.interfaces || [])add(sig);
        for(const block of implMarkdown.matchAll(/```interfaces[^\n]*\n([\s\S]*?)```/g))for(const line of block[1].split(/\r?\n/))if(signature(line))add(signature(line));
        for(const doc of documents) {
          for(const sig of doc.implementedInterfaces)add(sig);
          for(const iface of pseudoInterfaces(doc.markdown))if(doc.implementedInterfaces.some(sig=>signatureKey(sig)===signatureKey(iface.sig)))add(iface.sig,iface.pseudo);
        }
        return {name:domainName,intro:intro(implMarkdown),overviewMarkdown:stripStructure(implMarkdown),implMarkdown,implementationFiles:implementationFiles(implMarkdown),interfaces,documents};
      });
      return {name,file,markdown:stripStructure(raw),parts:{intro:prose(raw),composition:"",domains},types:loadEnvTypes(docsDir,file,name,domains),...(!raw ? {error:"缺少 Environment 文档"} : {})};
    });
    return {projectDoc,environments};
  });
}
module.exports={loadWorkspaceDocs,loadDomainDocuments,loadEnvTypes,listLinkedEnvironments,projectDesignReading,implementedInterfaces,implementationFiles,stripAnnotationStorageFences,pseudoInterfaces,documentPath};
