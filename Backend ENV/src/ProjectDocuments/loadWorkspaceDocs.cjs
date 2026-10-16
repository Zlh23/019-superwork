"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { readDocumentFile, withDocumentFiles } = require("../shared/documentFiles.cjs");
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
    if (skipPseudo || /^(?:实现\s*(?:Interface|Stage\s+Behavior))\s*[：:]/i.test(line)) continue;
    if (/^ {0,3}\[[^\]]+\]:\s*\S/.test(line)) { definitions.push(line); continue; }
    stack.at(-1).node.markdown += line + "\n";
  }
  const finish = node => {
    node.markdown = node.markdown.trim();
    if (node.markdown && definitions.length) node.markdown += "\n\n" + definitions.join("\n");
    node.children.forEach(finish);
  };
  finish(root);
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

function parseInterfaceFile(raw) {
  const text = String(raw || "").trim();
  const lines = text.split(/\r?\n/);
  let sig = "";
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (fence) {
      if (marker && marker[1][0] === fence.char && marker[1].length >= fence.length && !marker[2].trim()) fence = null;
      continue;
    }
    if (marker) { fence = {char: marker[1][0], length: marker[1].length}; continue; }
    const heading = line.match(/^ {0,3}#(?!#)\s+(.+?)\s*#*\s*$/);
    if (heading) {
      sig = heading[1].trim();
      break;
    }
  }
  if (!sig) return null;
  return {sig, markdown: text};
}

function loadDomainInterfaces(docsDir, envFile, domainName) {
  const relative = path.posix.join(path.posix.dirname(envFile), domainName, "Interfaces");
  const dir = documentPath(docsDir, relative);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, {withFileTypes: true})
    .filter(entry => (entry.isFile() || entry.isSymbolicLink()) && /\.md$/i.test(entry.name))
    .map(entry => {
      const file = path.posix.join(relative, entry.name);
      const absolute = documentPath(docsDir, file);
      if (!fs.statSync(absolute).isFile()) return null;
      const content = readRelative(docsDir, file);
      const parsed = parseInterfaceFile(content);
      if (!parsed) return null;
      return parsed;
    })
    .filter(item => item)
    .sort((a, b) => a.sig.localeCompare(b.sig));
}

function signatureKey(sig) {
  const value = sig.replace(/^(?:interface|method)\s+/i, "").trim();
  const open = value.indexOf("(");
  let depth = 0, close = -1;
  if (open >= 0) {
    for (let index = open; index < value.length; index++) {
      if (value[index] === "(") depth++;
      else if (value[index] === ")" && --depth === 0) { close = index; break; }
    }
  }
  return (close >= 0 ? value.slice(0, close + 1) : value).replace(/\s*,\s*/g, ",").replace(/\s+/g, " ");
}

function signature(line) {
  const value = line.trim().replace(/^(?:interface|method)\s+/i, "").replace(/\s+\[[^\]]*\]\s*$/, "");
  return /^[A-Za-z_]\w*\([^\n]*\)(?:\s*(?:→|->)\s*.+)?$/.test(value) ? value : "";
}

function intro(markdown) {
  const match = String(markdown || "").match(/^##\s+简介\s*\n([\s\S]*?)(?=^##\s|$(?![\s\S]))/m);
  return match ? match[1].trim() : "";
}

function prose(markdown) {
  return stripStructure(markdown).replace(/^#\s+.+$/m, "").trim();
}

function declarationDomains(markdown) {
  const domains = [];
  let current = null;
  for (const block of markdown.matchAll(/```(?:structure|controlled-flow)[^\n]*\n([\s\S]*?)```/g)) {
    for (const line of block[1].split(/\r?\n/)) {
      const domain = line.trim().match(/^domain\s+([A-Za-z_]\w*)$/);
      const depth = line.match(/^\s*/)[0].length;
      if (domain) { current = {name: domain[1], interfaces: [], depth}; domains.push(current); }
      else if (current && depth === current.depth + 2 && signature(line)) current.interfaces.push(signature(line));
      else if (current && line.trim() && depth <= current.depth) current = null;
    }
  }
  return domains;
}

function listLinkedEnvironments(projectRaw, docsDir) {
  const declared = [...projectRaw.matchAll(/^(?:declare\s+)?environment\s+(.+)$/gm)].map(match => match[1].trim());
  if (declared.length) return [...new Set(declared)].map(name => {
    const stem = "_" + name.replace(/\s+/g, "-");
    return {name, file: `${stem}/${stem}.md`};
  });
  const linked = [];
  for (const match of projectRaw.matchAll(/\[([^\]]+)\]\(([^)]+\.md)\)/g)) {
    const file = match[2].replace(/^\.\//, "");
    if (path.basename(file) !== path.basename(path.dirname(file)) + ".md") continue;
    if (!/^_.*-ENV\//i.test(file)) continue;
    if (!linked.some(item => item.file === file)) linked.push({name: match[1].trim(), file});
  }
  if (linked.length) return linked;
  if (!fs.existsSync(docsDir)) return [];
  return fs.readdirSync(docsDir, {withFileTypes: true})
    .filter(entry => entry.isDirectory() && /^_.*-ENV$/i.test(entry.name))
    .filter(entry => fs.existsSync(path.join(docsDir, entry.name, entry.name + ".md")))
    .map(entry => ({name: entry.name.slice(1).replace(/-/g, " "), file: `${entry.name}/${entry.name}.md`}));
}

function loadDomainDocuments(docsDir, envFile, domainName) {
  const relative = path.posix.join(path.posix.dirname(envFile), domainName);
  const dir = documentPath(docsDir, relative);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, {withFileTypes: true})
    .filter(entry => entry.isFile() && /\.md$/i.test(entry.name))
    .filter(entry => entry.name.toLowerCase() !== `${domainName}.md`.toLowerCase())
    .map(entry => {
      const file = path.posix.join(relative, entry.name);
      const markdown = stripAnnotationStorageFences(readRelative(docsDir, file)).trim();
      return {
        id: entry.name,
        title: markdown.match(/^#\s+(.+)$/m)?.[1]?.trim() || entry.name.replace(/\.md$/i, ""),
        path: file,
        markdown,
        reading: projectDesignReading(markdown),
        implementedInterfaces: implementedInterfaces(markdown)
      };
    })
    .filter(doc => doc.markdown)
    .sort((a, b) => a.title.localeCompare(b.title, "zh-CN"));
}

function loadWorkspaceDocs(docsDir) {
  return withDocumentFiles(() => {
    const projectRaw = readRelative(docsDir, "__Project.md");
    const projectDoc = {path: "_docs/__Project.md", markdown: stripStructure(projectRaw), headText: stripStructure(projectRaw)};
    const environments = listLinkedEnvironments(projectRaw, docsDir).map(({name, file}) => {
      const raw = readRelative(docsDir, file);
      const directory = documentPath(docsDir, path.posix.dirname(file));
      const declared = declarationDomains(raw);
      const discovered = fs.existsSync(directory)
        ? fs.readdirSync(directory, {withFileTypes: true})
            .filter(entry => entry.isDirectory() && fs.existsSync(path.join(directory, entry.name, entry.name + ".md")))
            .map(entry => entry.name)
        : [];
      const names = [...new Set([...declared.map(domain => domain.name), ...discovered])];
      const domains = names.map(domainName => {
        const main = path.posix.join(path.posix.dirname(file), domainName, `${domainName}.md`);
        const implMarkdown = stripAnnotationStorageFences(readRelative(docsDir, main));
        const documents = loadDomainDocuments(docsDir, file, domainName);
        const interfaces = loadDomainInterfaces(docsDir, file, domainName);
        const declaredInterfaces = declared.find(domain => domain.name === domainName)?.interfaces || [];
        for (const sig of declaredInterfaces) {
          const key = signatureKey(sig);
          if (!interfaces.find(iface => signatureKey(iface.sig) === key)) {
            interfaces.push({sig, markdown: ""});
          }
        }
      const domain = {name: domainName, intro: intro(implMarkdown), documents, interfaces};
      Object.defineProperty(domain, "hasMainDocument", {value: Boolean(implMarkdown.trim()), enumerable: true});
      return domain;
      });
      return {
        name,
        file,
        markdown: stripStructure(raw),
        parts: {
          intro: prose(raw),
          domains: domains.map(domain => {
            const result = {name: domain.name, intro: domain.intro, interfaces: domain.interfaces, documents: domain.documents};
            Object.defineProperty(result, "hasMainDocument", {value: domain.hasMainDocument});
            return result;
          })
        },
        ...(raw.length === 0 ? {error: "缺少 Environment 文档"} : {})
      };
    });
    return {projectDoc, environments};
  });
}

module.exports = {
  loadWorkspaceDocs,
  loadDomainDocuments,
  loadDomainInterfaces,
  listLinkedEnvironments,
  projectDesignReading,
  implementedInterfaces,
  stripAnnotationStorageFences,
  documentPath
};
