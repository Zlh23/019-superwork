"use client";

import { useMemo, useState, useId } from "react";
import { MarkdownView } from "@/Documents/components/MarkdownView";
import { parseEnvironmentIntro } from "../../shared/bridge/ProjectDocuments/overviewSections";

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
