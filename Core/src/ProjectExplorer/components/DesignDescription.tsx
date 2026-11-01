"use client";

import type { SuperworkData, SuperworkFeature, SuperworkInterface } from "@/ProjectData/localWorkspaceContract";
import { MarkdownView } from "./MarkdownView";
import type { FeatureFocus } from "@/WorkspaceLayout/featureFocus";

type Entity = SuperworkData | SuperworkFeature | SuperworkInterface;
type EntityKind = "data" | "feature" | "interface";

export function EntityTypeHeading({ title, count }: { title: string; count: number }) {
  return <div className="design-topic__heading" aria-label={`${title}，${count} 项`} data-entity-type-heading={title}>
    <MarkdownView markdown={title} />
    <span className="distribution-navigation__changes entity-type-count" aria-label={`${count} 项 ${title}`} data-feature-count="true">{count}</span>
  </div>;
}

export function FeatureCard({ feature, kind, selected, muted, signalLabel, onSelect }: { feature: Entity; kind: EntityKind; selected?: boolean; muted?: boolean; signalLabel?: string; onSelect?: (feature: Entity) => void }) {
  const subtitle = kind === "feature" || !("subtitle" in feature) ? undefined : feature.subtitle;
  const showMethod = kind === "interface" && !!subtitle;
  const externalSignal = kind === "interface" && "scope" in feature && feature.scope === "external";
  return <section className="feature-card" data-entity-type={kind} data-interface={kind === "interface" ? feature.id : undefined} data-interface-scope={kind === "interface" && "scope" in feature ? feature.scope : undefined} data-selected={!!selected} data-focused={!!selected} data-focus-muted={muted ? "1" : undefined}>
    <div className="feature-card__title" role="button" tabIndex={0} aria-pressed={!!selected} onClick={() => onSelect?.(feature)} onKeyDown={event => { if (event.repeat) return; if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect?.(feature); } }}>
      {externalSignal ? <span className="interface-feature__signal" role="img" title={signalLabel || "外部通信信号"} aria-label={`外部通信信号${signalLabel ? `：${signalLabel}` : ""}`} data-communication-signal="true" data-interface-id={feature.id}><svg viewBox="0 0 18 16" aria-hidden="true"><polygon points="4,1 14,1 17,8 14,15 4,15 1,8" /></svg></span> : null}
      <MarkdownView className={showMethod ? "interface-feature__title" : undefined} markdown={feature.title} />
      {subtitle && !showMethod ? <span className="feature-card__subtitle">{subtitle}</span> : null}
      {showMethod ? <span className="interface-feature__method" aria-label="接口类型">{subtitle}</span> : null}
    </div>
  </section>;
}

function EntityTypeSection({ title, kind, entities, openFeatures, onOpenFeaturesChange, onSelectFeature, focusId, focusKind, showHeading = true }: { title: string; kind: EntityKind; entities: Entity[]; openFeatures?: FeatureFocus[]; onOpenFeaturesChange?: (features: FeatureFocus[]) => void; onSelectFeature?: (feature: Entity) => void; focusId?: string; focusKind?: EntityKind; showHeading?: boolean }) {
  return <section className="design-topic" data-entity-type-section={title}>
    {showHeading ? <EntityTypeHeading title={title} count={entities.length} /> : null}
    <div className="design-topic__body">
      {entities.map(feature => {
        const selected = focusKind ? focusKind === kind && focusId === feature.id : openFeatures?.includes(feature.id);
        return <FeatureCard key={feature.id} feature={feature} kind={kind} selected={selected} muted={focusKind === kind && focusId !== feature.id} onSelect={entity => { if (openFeatures && onOpenFeaturesChange) onOpenFeaturesChange([entity.id]); onSelectFeature?.(entity); }} />;
      })}
    </div>
  </section>;
}

export function DesignDescription({ entities, collectionTitle, entityKind, openFeatures, onOpenFeaturesChange, onSelectFeature, focusId, focusKind, showHeading = true }: { entities: Entity[]; collectionTitle: string; entityKind: EntityKind; openFeatures?: FeatureFocus[]; onOpenFeaturesChange?: (features: FeatureFocus[]) => void; onSelectFeature?: (feature: Entity) => void; focusId?: string; focusKind?: EntityKind; showHeading?: boolean }) {
  return <div className="design-description">
    <EntityTypeSection title={collectionTitle} kind={entityKind} entities={entities} openFeatures={openFeatures} onOpenFeaturesChange={onOpenFeaturesChange} onSelectFeature={onSelectFeature} focusId={focusId} focusKind={focusKind} showHeading={showHeading} />
  </div>;
}
