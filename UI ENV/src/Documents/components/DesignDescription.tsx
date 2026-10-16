"use client";

import type { DesignReading, Feature } from "../../shared/bridge/ProjectDocuments/parseDocParts";
import { MarkdownView } from "./MarkdownView";

function FeatureCard({feature}: {feature: Feature}) {
  return <details className="design-topic" data-entity-type="Feature">
    <summary><MarkdownView markdown={feature.title} /></summary>
    <div className="design-topic__body">
      {feature.markdown ? <MarkdownView markdown={feature.markdown} /> : null}
      {feature.children.map((child, index) => <FeatureCard key={`${child.title}:${index}`} feature={child} />)}
    </div>
  </details>;
}

export function DesignDescription({reading}: {reading?: DesignReading}) {
  return <div className="design-description">
    {(reading?.features || []).map((feature, index) => <FeatureCard key={`${feature.title}:${index}`} feature={feature} />)}
  </div>;
}
