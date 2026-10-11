"use client";

import type { DesignReading, DesignSection } from "../../shared/bridge/ProjectDocuments/parseDocParts";
import { MarkdownView } from "./MarkdownView";

function Topic({section}: {section: DesignSection}) {
  return <details className="design-topic">
    <summary><MarkdownView markdown={section.title} /></summary>
    <div className="design-topic__body">
      {section.markdown ? <MarkdownView markdown={section.markdown} /> : null}
      {section.children.map((child, index) => <Topic key={`${child.title}:${index}`} section={child} />)}
    </div>
  </details>;
}

export function DesignDescription({reading}: {reading?: DesignReading}) {
  if (!reading) return <p className="domain-empty">没有设计描述</p>;
  return <div className="design-description">
    {reading.intro ? <MarkdownView markdown={reading.intro} className="design-description__intro" /> : null}
    {reading.sections.map((section, index) => <Topic key={`${section.title}:${index}`} section={section} />)}
  </div>;
}
