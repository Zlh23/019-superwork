"use client";

import type { DesignReading } from "@/shared/bridge/appBridge";
import { MarkdownView } from "./MarkdownView";

function FeatureGroupCard({ group }: { group: { title: string; features: string[] } }) {
  return (
    <details className="design-topic" data-entity-type="FeatureGroup">
      <summary><MarkdownView markdown={group.title} /></summary>
      <div className="design-topic__body">
        <ul className="feature-list">
          {group.features.map((f, i) => (
            <li key={i} className="feature-list__item">
              <MarkdownView markdown={f} />
            </li>
          ))}
        </ul>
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
