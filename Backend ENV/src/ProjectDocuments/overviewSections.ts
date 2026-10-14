/**
 * Overview projection exposes the project introduction and optional test note.
 */

export type OverviewSectionId = "intro" | "tests";

export type OverviewSections = {
  intro: string;
  /** 可选：文档里 ## 测试 的补充说明；主测试表由 UI 注入 */
  tests: string;
};

// 受支持标题集合（主 Agent 决定，与 UI 镜像 overviewSections.ts 精确对照）：
// intro = 简介/introduction/intro；tests = 测试/tests/Tests/验证。不做大小写猜测，不扩大集合。
const INTRO_ALIASES = new Set(["简介", "introduction", "intro"]);
const TESTS_ALIASES = new Set(["测试", "tests", "Tests", "验证"]);

function normalizeHeading(raw: string): OverviewSectionId | null {
  const h = String(raw || "").trim();
  if (INTRO_ALIASES.has(h)) return "intro";
  if (TESTS_ALIASES.has(h)) return "tests";
  return null;
}

export type ParsedOverview = OverviewSections & {
  /** 文档是否包含受支持的 ## 简介 或 ## 测试 标题 */
  structured: boolean;
};

/** 从 Markdown 抽取简介和测试说明；其他章节不进入概览。 */
export function parseOverviewSections(markdown: string): ParsedOverview {
  const text = String(markdown || "").trim();
  const empty: ParsedOverview = {
    intro: "",
    tests: "",
    structured: false,
  };
  if (!text) return empty;

  const lines = text.split(/\r?\n/);
  const buckets: OverviewSections = {
    intro: "",
    tests: "",
  };
  let active: OverviewSectionId | null = null;
  let structured = false;

  for (const line of lines) {
    const heading = line.match(/^##\s+(.+)$/)?.[1]?.trim();
    if (heading) {
      const id = normalizeHeading(heading);
      if (id) {
        structured = true;
        active = id;
        continue;
      }
      active = null;
      continue;
    }
    if (active) {
      buckets[active] += (buckets[active] ? "\n" : "") + line;
    }
  }

  if (!structured) {
    const withoutH1 = text.replace(/^#\s+[^\n]+\n*/m, "").trim();
    buckets.intro = withoutH1;
  }

  for (const key of Object.keys(buckets) as OverviewSectionId[]) {
    buckets[key] = buckets[key].replace(/\n{3,}/g, "\n\n").trim();
  }
  return { ...buckets, structured };
}

/** 拼回概览 Markdown。 */
export function formatOverviewMarkdown(sections: OverviewSections): string {
  const blocks: string[] = [];
  if (sections.intro) blocks.push(`## 简介\n\n${sections.intro}`);
  if (sections.tests) blocks.push(`## 测试\n\n${sections.tests}`);
  return blocks.join("\n\n").trim();
}

export function parseEnvironmentIntro(markdown: string): string[] {
  const sections = ["", "", ""];
  const titles = ["基础与依赖", "外部沟通", "Domain 职责"];
  let active = 0;
  let fenced = false;
  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const title = !fenced ? line.match(/^###\s+(.+)$/)?.[1]?.trim() : undefined;
    const index = title ? titles.indexOf(title) : -1;
    if (index >= 0) active = index;
    else sections[active] += line + "\n";
  }
  return sections.map(section => section.trim());
}

export function parseDomainMaintainedState(markdown: string): string {
  let active = false, fenced = false;
  const result: string[] = [];
  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    const heading = !fenced ? line.match(/^##\s+(.+)$/)?.[1]?.trim() : undefined;
    if (heading) active = heading === "维护状态";
    else if (active) result.push(line);
  }
  return result.join("\n").trim();
}
