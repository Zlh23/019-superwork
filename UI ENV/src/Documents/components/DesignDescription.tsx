"use client";

import type { DesignReading } from "@/shared/bridge/appBridge";
import { MarkdownView } from "./MarkdownView";

function FeatureCard({ feature }: { feature: { summary: string; descriptionMarkdown: string } }) {
  return (
    <details className="feature-card" data-entity-type="Feature">
      <summary><MarkdownView markdown={feature.summary} /></summary>
      <div className="feature-card__body"><MarkdownView markdown={feature.descriptionMarkdown} /></div>
    </details>
  );
}

function FeatureGroupCard({ group }: { group: { title: string; features: Array<{ summary: string; descriptionMarkdown: string }> } }) {
  return (
    <details className="design-topic" data-entity-type="FeatureGroup">
      <summary><MarkdownView markdown={group.title} /></summary>
      <div className="design-topic__body">
        {group.features.map((feature, i) => <FeatureCard key={`${feature.summary}:${i}`} feature={feature} />)}
      </div>
    </details>
  );
}

export function DesignDescription({ reading }: { reading?: DesignReading }) {
  return (
    <div className="design-description">
      {(reading?.featureGroups || []).filter(group => group.features.length > 0).map((group, index) => (
        <FeatureGroupCard key={`${group.title}:${index}`} group={group} />
      ))}
    </div>
  );
}
