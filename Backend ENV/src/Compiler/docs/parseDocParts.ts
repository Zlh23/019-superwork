/**
 * ENV / Project 文档解析。
 * ENV 文件仅 controlled-flow + flow-tests；Domain（# 说明 /$ 伪代码 / 方法）写在 CF 内。
 * 旧 ## Domain Markdown 仍可被 parseEnvMarkdownParts 解析（过渡）。
 */

import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const requireCjs = createRequire(import.meta.url);
const { extractFlow } = requireCjs("../flow/internal/shared.cjs") as {
  extractFlow: (s: string) => string | null;
};

export type DocPhase = {
  title: string;
  body: string;
};

export type DomainInterface = {
  sig: string;
  declarationKind?: "interface" | "stage-behavior";
  desc: string;
  pseudo: string;
  phases: DocPhase[];
};

export type EnvDomain = {
  name: string;
  intro: string;
  desc?: string;
  state?: string;
  interfaces: DomainInterface[];
};

export type EnvDocParts = {
  /** 无标题简介（去掉 # 标题 / ## 简介） */
  intro: string;
  composition: string;
  preTests: string;
  phases: DocPhase[];
  domains: EnvDomain[];
};

const FLOW_FENCE_RE =
  /```controlled-flow\s*\n[\s\S]*?```/gi;

/** Project 仅允许的两个固定 Phase 名 */
export const PROJECT_PHASE_TITLES = ["前期目标", "项目完成"] as const;

/** Domain 内非公开接口的 ### 小节 */
const DOMAIN_META_HEADINGS = new Set([
  "状态",
  "边界",
  "简介",
  "to do",
  "todo",
  "历史",
  "公开接口",
]);

/** `## 前期目标` | `## 项目完成` | ENV 仍可用 `## Phase N — …` */
const PHASE_HEADING_RE =
  /^##\s+(前期目标|项目完成|Phase\s+\d+\s+—.*)$/;

/** 接口内 Phase：`#### 前期目标` | `#### 项目完成` | 旧 `#### Phase N — …` */
const IFACE_PHASE_HEADING_RE =
  /^####\s+(前期目标|项目完成|Phase\s+\d+\s+—.*)$/;

const DOMAIN_HEADING_RE = /^##\s+Domain\s+(\S+)\s*$/;

/** 去掉所有 controlled-flow 围栏，留下产品 Markdown */
export function stripControlledFlowFence(md: string): string {
  return String(md || "")
    .replace(FLOW_FENCE_RE, "")
    .replace(/```flow-tests[^\n]*\r?\n[\s\S]*?```/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function parsePhases(text: string): {
  headText: string;
  phases: DocPhase[];
} {
  const lines = String(text || "").split(/\r?\n/);
  const head: string[] = [];
  const phases: DocPhase[] = [];
  let current: DocPhase | null = null;
  for (const line of lines) {
    if (/^%%\s/.test(line)) continue;
    const match = line.match(PHASE_HEADING_RE);
    if (match) {
      current = { title: match[1], body: "" };
      phases.push(current);
      continue;
    }
    if (current) {
      current.body += (current.body ? "\n" : "") + line;
    } else {
      head.push(line);
    }
  }
  return { headText: head.join("\n").trim(), phases };
}

function sectionAfter(head: string, title: string): string {
  const parts = String(head || "").split(/^##\s+/m);
  for (const part of parts.slice(1)) {
    const lines = part.split("\n");
    const t = (lines.shift() || "").trim();
    if (t === title) return lines.join("\n").trim();
  }
  return "";
}

function introFromHead(head: string): string {
  const parts = String(head || "").split(/^##\s+/m);
  let intro = (parts[0] || "")
    .replace(/^#\s+.+\n+/m, "")
    .replace(/^##\s*简介\s*\n+/m, "")
    .trim();
  return intro || "缺少中文简介";
}

function oneSentence(text: string): string {
  const line =
    String(text || "")
      .trim()
      .split(/\n+/)
      .map((part) => part.trim())
      .find(Boolean) || "";
  const match =
    line.match(/^.*?[。！？]/) || line.match(/^.*?[.!?](?=\s|$)/);
  return ((match && match[0]) || line).trim();
}

function parseIfacePhases(text: string): {
  headText: string;
  phases: DocPhase[];
} {
  const lines = String(text || "").split(/\r?\n/);
  const head: string[] = [];
  const phases: DocPhase[] = [];
  let current: DocPhase | null = null;
  for (const line of lines) {
    const match = line.match(IFACE_PHASE_HEADING_RE);
    if (match) {
      current = { title: match[1], body: "" };
      phases.push(current);
      continue;
    }
    if (current) {
      current.body += (current.body ? "\n" : "") + line;
    } else {
      head.push(line);
    }
  }
  return {
    headText: head.join("\n").trim(),
    phases: phases.map((p) => ({ title: p.title, body: p.body.trim() })),
  };
}

/**
 * 从 ENV 正文切出 `## Domain <Name>` 块；其余留给 ENV 概览 / Phase。
 * Domain 块在遇到下一个非 Domain 的 `##` 时结束。
 */
export function extractDomainSections(prose: string): {
  envText: string;
  rawDomains: { name: string; body: string }[];
} {
  const lines = String(prose || "").split(/\r?\n/);
  const envLines: string[] = [];
  const rawDomains: { name: string; body: string }[] = [];
  let current: { name: string; body: string } | null = null;
  for (const line of lines) {
    const domainMatch = line.match(DOMAIN_HEADING_RE);
    if (domainMatch) {
      current = { name: domainMatch[1], body: "" };
      rawDomains.push(current);
      continue;
    }
    if (current && /^##\s+/.test(line)) {
      current = null;
      envLines.push(line);
      continue;
    }
    if (current) {
      current.body += (current.body ? "\n" : "") + line;
    } else {
      envLines.push(line);
    }
  }
  return {
    envText: envLines.join("\n").trim(),
    rawDomains: rawDomains.map((d) => ({
      name: d.name,
      body: d.body.trim(),
    })),
  };
}

/** 解析单个 Domain 正文 → intro + 公开接口 */
export function parseDomainBody(body: string): {
  intro: string;
  interfaces: DomainInterface[];
} {
  const lines = String(body || "").split(/\r?\n/);
  const introLines: string[] = [];
  const interfaces: { sig: string; raw: string }[] = [];
  let current: { sig: string; raw: string } | null = null;

  for (const line of lines) {
    const h3 = line.match(/^###\s+(.+)$/);
    if (h3) {
      const title = h3[1].trim();
      if (DOMAIN_META_HEADINGS.has(title)) {
        current = null;
        introLines.push(line);
        continue;
      }
      current = { sig: title, raw: "" };
      interfaces.push(current);
      continue;
    }
    if (current) {
      current.raw += (current.raw ? "\n" : "") + line;
    } else {
      introLines.push(line);
    }
  }

  const parsed: DomainInterface[] = interfaces.map(({ sig, raw }) => {
    const withoutMermaid = raw.replace(/```mermaid[\s\S]*?```/g, "");
    const pseudo =
      (withoutMermaid.match(/```pseudocode\s*\n([\s\S]*?)```/) || [])[1]
        ?.replace(/\s+$/, "") || "";
    const afterCode = withoutMermaid.replace(/```pseudocode[\s\S]*?```/g, "");
    const split = parseIfacePhases(afterCode);
    return {
      sig,
      desc: oneSentence(split.headText),
      pseudo,
      phases: split.phases,
    };
  });

  return {
    intro: introLines.join("\n").trim(),
    interfaces: parsed,
  };
}

/** 解析 Environment 围栏外 Markdown → 概览 parts + 内嵌 Domains */
export function parseEnvMarkdownParts(md: string): EnvDocParts {
  const prose = stripControlledFlowFence(md);
  const { envText, rawDomains } = extractDomainSections(prose);
  const { headText, phases } = parsePhases(envText);
  return {
    intro: introFromHead(headText),
    composition: sectionAfter(headText, "组成"),
    preTests:
      sectionAfter(headText, "就绪检查") ||
      sectionAfter(headText, "项目前测试"),
    phases: phases.map((p) => ({
      title: p.title,
      body: p.body.trim(),
    })),
    domains: rawDomains.map(({ name, body }) => {
      const { intro, interfaces } = parseDomainBody(body);
      return { name, intro, interfaces };
    }),
  };
}

export type LinkedEnvironment = {
  name: string;
  file: string;
  markdown: string;
  parts: EnvDocParts;
};

export type ProjectDocPayload = {
  path: string;
  markdown: string;
  headText: string;
  phases: DocPhase[];
};

/** 从 Project 的 declare environment 列出 ENV 文档（约定路径；不再要 @link） */
export function listLinkedEnvironments(
  projectRaw: string,
  docsDir?: string,
): { name: string; file: string }[] {
  const flow = extractFlow(projectRaw) || String(projectRaw || "");
  const names = [...flow.matchAll(/^declare environment\s+(.+)$/gm)].map((m) =>
    m[1].trim(),
  );
  return names.map((name) => {
    const stem = "_" + name.replace(/\s+/g, "-");
    const nestedRel = `${stem}/${stem}.md`;
    const flatRel = `${stem}.md`;
    if (docsDir) {
      if (fs.existsSync(path.join(docsDir, nestedRel))) {
        return { name, file: nestedRel };
      }
      if (fs.existsSync(path.join(docsDir, flatRel))) {
        return { name, file: flatRel };
      }
    }
    return { name, file: nestedRel };
  });
}

/**
 * 选项目详情文档：优先 __Project.md 围栏外（含固定 Phase）；
 * 无正文时再试 __Requirements.md / __Plan.md。
 */
export function pickProjectDoc(
  docsDir: string,
  readFile: (p: string) => string | null,
): ProjectDocPayload {
  const candidates = ["__Project.md", "__Requirements.md", "__Plan.md"];
  for (const name of candidates) {
    const full = `${docsDir.replace(/\/$/, "")}/${name}`;
    const raw = readFile(full);
    if (raw == null) continue;
    const markdown =
      name === "__Project.md" ? stripControlledFlowFence(raw) : raw.trim();
    if (!markdown) continue;
    const { headText, phases } = parsePhases(markdown);
    return {
      path: `docs/${name}`,
      markdown,
      headText: headText || markdown,
      phases,
    };
  }
  return {
    path: "",
    markdown: "",
    headText: "缺少项目详情文档",
    phases: [],
  };
}
