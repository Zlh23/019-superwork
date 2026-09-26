"use client";

import { MarkdownView } from "@/components/MarkdownView";
import {
  PhaseTestsTable,
  type PhaseTests,
} from "@/components/PhaseTestsTable";
import { TypeHoverProvider, TypeHoverScope } from "@/components/TypeHover";
import type { TypesCatalog } from "@/lib/docs/typeRefs";

export type ProjectDocView = {
  path: string;
  markdown: string;
  headText: string;
  phases: PhaseTests[];
};

type Props = {
  doc: ProjectDocView | null;
  /** 各 ENV types 合并，供 Project 测试里的 {{Type}} 悬停 */
  types?: TypesCatalog;
};

/** 左上：项目详情；测试用表格 */
export function ProjectOverviewCard({ doc, types }: Props) {
  if (!doc) {
    return (
      <div className="overview-card flex min-h-0 flex-col overflow-hidden">
        <h3 className="overview-label">项目</h3>
        <p className="px-3 pb-3 text-xs text-zinc-500">无项目详情</p>
      </div>
    );
  }

  const phases = doc.phases || [];

  return (
    <div className="overview-card flex min-h-0 flex-col overflow-hidden">
      <h3 className="overview-label">
        项目
        {doc.path ? (
          <span className="ml-2 font-normal text-zinc-500">{doc.path}</span>
        ) : null}
      </h3>
      <TypeHoverProvider catalog={types || {}}>
        <TypeHoverScope className="overview-scroll min-h-0 flex-1 overflow-auto px-3 pb-3">
          <MarkdownView markdown={doc.headText || doc.markdown} />
          {phases.length ? (
            <section className="mt-3">
              <PhaseTestsTable phases={phases} />
            </section>
          ) : null}
        </TypeHoverScope>
      </TypeHoverProvider>
    </div>
  );
}
