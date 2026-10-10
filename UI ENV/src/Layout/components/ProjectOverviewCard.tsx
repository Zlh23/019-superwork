"use client";

import type { PhaseTests } from "@/Layout/components/PhaseTestsTable";
import { OverviewSectionsView } from "@/Layout/components/OverviewSectionsView";
import { TypeHoverProvider, TypeHoverScope } from "@/Layout/components/TypeHover";
import type { TypesCatalog } from "@backend/Compiler/docs/typeRefs";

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

/** 项目概览：简介 / to do / 历史 / 测试（第四个 Type）。 */
export function ProjectOverviewCard({ doc, types }: Props) {
  if (!doc) {
    return (
      <div className="overview-card flex min-h-0 flex-col overflow-hidden">
        <p className="px-3 py-3 text-xs text-zinc-500">无项目详情</p>
      </div>
    );
  }

  const phases = doc.phases || [];

  return (
    <div className="overview-card flex min-h-0 flex-col overflow-hidden">
      <TypeHoverProvider catalog={types || {}}>
        <TypeHoverScope className="overview-scroll panel-main-scroll min-h-0 flex-1 overflow-hidden">
          <OverviewSectionsView
            markdown={doc.headText || doc.markdown}
          />
        </TypeHoverScope>
      </TypeHoverProvider>
    </div>
  );
}
