"use client";

import { useMemo, useState, type ReactNode } from "react";
import { DocTabs } from "@/Layout/components/DocTabs";
import { MarkdownView } from "@/Layout/components/MarkdownView";
import {
  OVERVIEW_TAB_ITEMS,
  parseOverviewSections,
  type OverviewSectionId,
  type OverviewSections,
} from "@backend/Compiler/docs/overviewSections";

type Props = {
  /** 原始概览 markdown（含 ## 简介 / to do / 历史） */
  markdown?: string;
  /** 已解析的段；优先于 markdown */
  sections?: Partial<OverviewSections>;
  /** 画在内容框内、当前段之后（如 Domain 字段表） */
  panelExtra?: ReactNode;
  className?: string;
  emptyLabel?: string;
};

/**
 * 概览固定三段：简介 / to do / 历史。
 * Project / Environment / Domain 概览共用。
 */
export function OverviewSectionsView({
  markdown = "",
  sections: sectionsProp,
  panelExtra,
  className = "",
  emptyLabel = "暂无",
}: Props) {
  const sections = useMemo(() => {
    const parsed = parseOverviewSections(markdown);
    return {
      intro: sectionsProp?.intro ?? parsed.intro,
      todo: sectionsProp?.todo ?? parsed.todo,
      history: sectionsProp?.history ?? parsed.history,
      tests: sectionsProp?.tests ?? parsed.tests,
    } satisfies OverviewSections;
  }, [
    markdown,
    sectionsProp?.intro,
    sectionsProp?.todo,
    sectionsProp?.history,
    sectionsProp?.tests,
  ]);

  const [activeId, setActiveId] = useState<OverviewSectionId>("intro");

  return (
    <div className={`doc-tabbed is-side overview-sections ${className}`.trim()}>
      <DocTabs
        className="overview-section-tabs"
        orientation="side"
        items={OVERVIEW_TAB_ITEMS}
        activeId={activeId}
        onChange={(id) => setActiveId(id as OverviewSectionId)}
      />
      <div className="doc-tabbed-panel overview-section-body">
        {sections[activeId] ? (
          <MarkdownView markdown={sections[activeId]} />
        ) : (
          <p className="overview-section-empty">{emptyLabel}</p>
        )}
        {panelExtra}
      </div>
    </div>
  );
}
