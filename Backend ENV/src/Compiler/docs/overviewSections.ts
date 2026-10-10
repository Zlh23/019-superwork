/**
 * 所有概览（Project / Environment / Domain）固定四段 Type：
 * 简介 · to do · 历史 · 测试
 * 前三段用 ## 标题书写；测试由测试表注入（也可写 ## 测试 markdown）。
 * UI 用 DocTabs（与 Type 页签同形态）切换。
 */

export type OverviewSectionId = "intro" | "todo" | "history" | "tests";

export type OverviewSections = {
  intro: string;
  todo: string;
  history: string;
  /** 可选：文档里 ## 测试 的补充说明；主测试表由 UI 注入 */
  tests: string;
};

export const OVERVIEW_TAB_ITEMS: Array<{ id: OverviewSectionId; label: string }> = [
  { id: "intro", label: "简介" },
  { id: "todo", label: "to do" },
  { id: "history", label: "历史" },
];

const INTRO_ALIASES = new Set(["简介", "introduction", "intro"]);
const TODO_ALIASES = new Set(["to do", "todo", "to-do", "TODO", "状态"]);
const HISTORY_ALIASES = new Set(["历史", "history", "History"]);
const TESTS_ALIASES = new Set(["测试", "tests", "Tests", "验证"]);

function normalizeHeading(raw: string): OverviewSectionId | null {
  const h = String(raw || "").trim();
  if (INTRO_ALIASES.has(h)) return "intro";
  if (TODO_ALIASES.has(h)) return "todo";
  if (HISTORY_ALIASES.has(h)) return "history";
  if (TESTS_ALIASES.has(h)) return "tests";
  return null;
}

export type ParsedOverview = OverviewSections & {
  /** 文档是否已用 ## 简介 / to do / 历史（/ 测试）结构化 */
  structured: boolean;
};

/** 从 markdown 抽出固定段；无概览标题时整篇落入简介（structured=false）。 */
export function parseOverviewSections(markdown: string): ParsedOverview {
  const text = String(markdown || "").trim();
  const empty: ParsedOverview = {
    intro: "",
    todo: "",
    history: "",
    tests: "",
    structured: false,
  };
  if (!text) return empty;

  const lines = text.split(/\r?\n/);
  const buckets: OverviewSections = {
    intro: "",
    todo: "",
    history: "",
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

/** 拼回供旧路径使用的 overviewMarkdown（含标题）。 */
export function formatOverviewMarkdown(sections: OverviewSections): string {
  const blocks: string[] = [];
  if (sections.intro) blocks.push(`## 简介\n\n${sections.intro}`);
  if (sections.todo) blocks.push(`## to do\n\n${sections.todo}`);
  if (sections.history) blocks.push(`## 历史\n\n${sections.history}`);
  if (sections.tests) blocks.push(`## 测试\n\n${sections.tests}`);
  return blocks.join("\n\n").trim();
}
