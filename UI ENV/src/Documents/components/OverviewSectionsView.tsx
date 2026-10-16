"use client";

import { useMemo, useState, useId, type ReactNode } from "react";
import { MarkdownView } from "@/Documents/components/MarkdownView";
import {
  parseOverviewSections,
  parseEnvironmentIntro,
  type OverviewSections,
} from "../../shared/bridge/ProjectDocuments/overviewSections";

type Props = {
  markdown?: string;
  sections?: Partial<OverviewSections>;
  panelExtra?: ReactNode;
  className?: string;
  emptyLabel?: string;
};

/** Project / Environment / Domain 共用的简介正文。 */
export function OverviewSectionsView({
  markdown = "",
  sections,
  panelExtra,
  className = "",
  emptyLabel = "暂无",
}: Props) {
  const intro = useMemo(
    () => sections?.intro ?? parseOverviewSections(markdown).intro,
    [markdown, sections?.intro],
  );

  return (
    <div className={`overview-sections ${className}`.trim()}>
      <div className="overview-section-body">
        {intro ? (
          <MarkdownView markdown={intro} />
        ) : (
          <p className="overview-section-empty">{emptyLabel}</p>
        )}
        {panelExtra}
      </div>
    </div>
  );
}

export function EnvironmentIntro({ markdown }: { markdown: string }) {
  const [active, setActive] = useState(0);
  const id = useId();
  const sections = useMemo(() => parseEnvironmentIntro(markdown), [markdown]);
  return <div className="environment-intro">
    <nav role="tablist" aria-label="Environment 简介" aria-orientation="vertical" className="environment-intro-tabs">
      {["依赖", "通信", "分工"].map((title, index) => <button key={title} role="tab" id={`${id}-tab-${index}`} aria-selected={active === index} aria-controls={`${id}-panel`} onClick={() => setActive(index)}>{title}</button>)}
    </nav>
    <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${active}`} className="overview-section-body">
      {sections[active] ? <MarkdownView markdown={sections[active]} /> : <p className="overview-section-empty">暂无说明</p>}
    </div>
  </div>;
}

export function DomainOverview({markdown}:{markdown:string}) {
  return <section className="domain-summary-content" aria-label="Domain 简介"><h4>简介</h4><MarkdownView markdown={markdown || "暂无简介"}/></section>;
}
