"use client";

import type { SuperworkFeature } from "../../../../Backend/src/ProjectData/localWorkspaceContract";
import { MarkdownView } from "./MarkdownView";
import { compareEntityLists, type DocumentChange } from "../documentComparison";
import { DocumentChangeMarker } from "./DesignDescription";

export function FeatureDetails({ feature, previousFeature, comparisonActive = false, change }: { feature: SuperworkFeature; previousFeature?: SuperworkFeature; comparisonActive?: boolean; change?: DocumentChange }) {
  const sections = comparisonActive
    ? compareEntityLists(
        (change === "removed" ? [] : feature.sections || []).map(section => ({ ...section, id: section.title })),
        (previousFeature?.sections || []).map(section => ({ ...section, id: section.title })),
      )
    : (feature.sections || []).map(section => ({ entity: section, change: undefined }));
  return <div className="feature-details" aria-label={`${feature.title}详情`}>
    <header className="document-detail-heading"><DocumentChangeMarker change={change}/><h2>{feature.title}</h2></header>
    {sections.map(({entity:section,change:sectionChange}) => <details className={`feature-detail-card${sectionChange?` is-document-${sectionChange}`:""}`} key={section.title}>
      <summary className="feature-detail-card__summary">
        <DocumentChangeMarker change={sectionChange}/><span>{section.title}</span>
      </summary>
      <MarkdownView className="feature-detail-card__content" markdown={section.contentMarkdown}/>
      {comparisonActive&&sectionChange==="modified"?<details className="document-previous-content"><summary>上一版本内容</summary><MarkdownView markdown={previousFeature?.sections.find(item=>item.title===section.title)?.contentMarkdown||"暂无内容"}/></details>:null}
    </details>)}
  </div>;
}
