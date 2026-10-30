"use client";

import type { SuperworkFeature } from "@/ProjectData/localWorkspaceContract";
import { MarkdownView } from "./MarkdownView";

export function FeatureDetails({ feature }: { feature: SuperworkFeature }) {
  const sections = feature.sections || [];
  return <div className="feature-details" aria-label={`${feature.title}详情`}>
    {sections.map(section => <details className="feature-detail-card" key={section.title}>
      <summary className="feature-detail-card__summary">
        <span>{section.title}</span>
      </summary>
      <MarkdownView className="feature-detail-card__content" markdown={section.contentMarkdown}/>
    </details>)}
  </div>;
}
