"use client";

import type { SuperworkInterface } from "@/ProjectData/localWorkspaceContract";
import type { FeatureFocus } from "@/WorkspaceLayout/featureFocus";
import { FeatureCard } from "./DesignDescription";

export function InterfaceFeaturePane({ entities, envName, domainName, openFeatures = [], onOpenFeaturesChange, communicationNames, onSelect }: { entities: SuperworkInterface[]; envName?: string; domainName?: string; openFeatures?: FeatureFocus[]; onOpenFeaturesChange?: (features: FeatureFocus[]) => void; communicationNames?: ReadonlyMap<string, string>; onSelect?: (feature: SuperworkInterface) => void }) {
  if (!entities.length) return <section className="interface-feature-pane design-topic" aria-label="Interface" data-env={envName} data-domain={domainName}><div className="design-topic__body"><p className="workbench-empty">此 Domain 尚无 Interface</p></div></section>;
  return <section className="interface-feature-pane design-topic" aria-label="Interface" data-entity-type-section="Interface" data-env={envName} data-domain={domainName}>
    <div className="design-topic__body">
      {entities.map(feature => <FeatureCard key={feature.id} feature={feature} kind="interface" selected={openFeatures.includes(feature.id)} signalLabel={feature.scope === "external" ? communicationNames?.get(feature.id) : undefined} onSelect={entity => { onOpenFeaturesChange?.([entity.id]); onSelect?.(entity as SuperworkInterface); }} />)}
    </div>
  </section>;
}
