"use client";

import type { SuperworkInterface } from "../../../../Backend/src/ProjectData/localWorkspaceContract";
import type { FeatureFocus } from "../../WorkspaceLayout/navigation/focusModel";
import { FeatureCard } from "./DesignDescription";
import { compareEntityLists } from "../documentComparison";

export function InterfaceFeaturePane({ entities, previousEntities = [], comparisonActive = false, envName, domainName, openFeatures = [], onOpenFeaturesChange, communicationNames, onSelect }: { entities: SuperworkInterface[]; previousEntities?: SuperworkInterface[]; comparisonActive?: boolean; envName?: string; domainName?: string; openFeatures?: FeatureFocus[]; onOpenFeaturesChange?: (features: FeatureFocus[]) => void; communicationNames?: ReadonlyMap<string, string>; onSelect?: (feature: SuperworkInterface) => void }) {
  const compared = comparisonActive ? compareEntityLists(entities, previousEntities) : entities.map(entity => ({ entity, change: undefined }));
  if (!compared.length) return <section className="interface-feature-pane design-topic" aria-label="Interface" data-env={envName} data-domain={domainName}><div className="design-topic__body"><p className="workbench-empty">此 Domain 尚无 Interface</p></div></section>;
  return <section className="interface-feature-pane design-topic" aria-label="Interface" data-entity-type-section="Interface" data-env={envName} data-domain={domainName}>
    <div className="design-topic__body">
      {compared.map(({ entity: feature, change }) => <FeatureCard key={feature.id} feature={feature} kind="interface" selected={openFeatures.includes(feature.id)} signalLabel={feature.scope === "external" ? communicationNames?.get(feature.id) : undefined} change={change} onSelect={entity => { onOpenFeaturesChange?.([entity.id]); onSelect?.(entity as SuperworkInterface); }} />)}
    </div>
  </section>;
}
