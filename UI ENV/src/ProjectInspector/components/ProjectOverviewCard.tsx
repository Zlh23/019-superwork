"use client";

import { OverviewSectionsView } from "@/Documents/components/OverviewSectionsView";
import { TypeHoverProvider, TypeHoverScope } from "@/Documents/components/TypeHover";
import type { TypesCatalog } from "../../shared/bridge/ProjectDocuments/typeRefs";
import type { ProjectDocView } from "../../shared/bridge/appBridge";

export function ProjectOverviewCard({ doc, types }: { doc: ProjectDocView | null; types?: TypesCatalog }) {
  if (!doc) return <div className="overview-card"><p className="project-inspector-empty">无项目详情</p></div>;

  return <div className="overview-card">
    <TypeHoverProvider catalog={types || {}}>
      <TypeHoverScope className="overview-scroll panel-main-scroll">
        <OverviewSectionsView markdown={doc.headText || doc.markdown} />
      </TypeHoverScope>
    </TypeHoverProvider>
  </div>;
}
