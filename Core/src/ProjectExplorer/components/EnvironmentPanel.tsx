"use client";

import { useMemo, useState, type CSSProperties } from "react";
import type { SuperworkData, SuperworkEnvironment, SuperworkFeature, SuperworkInterface, ProjectGraph } from "@/ProjectData/localWorkspaceContract";
import type { DocumentNavigation } from "@/WorkspaceLayout/navigation/documentNavigation";
import type { FocusInput } from "@/WorkspaceLayout/navigation/model";
import { colorsForDomains } from "@/ProjectExplorer/domainColors";
import { displayEnvName } from "@/ProjectExplorer/environmentDisplay";
import { WorkspaceSplit } from "@/shared/workspaceSplit";
import { MarkdownView } from "./MarkdownView";
import { ProjectGraphView } from "./ProjectGraphView";
import { DomainOverview } from "./OverviewSectionsView";
import { DesignDistribution, computeItems, environmentDistributionGroups, projectDistributionGroups } from "@/ProjectExplorer/components/DomainDesignDistribution";
import { DesignDescription, EntityTypeHeading } from "./DesignDescription";
import { InterfaceFeaturePane } from "./InterfaceFeaturePane";
import type { FeatureFocus } from "@/WorkspaceLayout/featureFocus";

type EnvironmentPanelProps = { projectGraph: ProjectGraph; environments: SuperworkEnvironment[]; view: DocumentNavigation; onDocsFocus: (target: FocusInput) => void };
type DomainPanelProps = { projectGraph?: ProjectGraph; environments: SuperworkEnvironment[]; view: DocumentNavigation; onDocsFocus: (target: FocusInput) => void; openFeatures?: FeatureFocus[]; onOpenFeaturesChange?: (features: FeatureFocus[]) => void; selectedEntity?: { domainId: string; entityType: "Data" | "Feature" | "Interface"; featureId: string } | null; onSelectFeature?: (domainId: string, entityType: "Data" | "Feature", feature: SuperworkData | SuperworkFeature) => void; onSelectInterface?: (domainId: string, feature: SuperworkInterface) => void; part?: "all" | "selector" | "content" | "interfaces" | "polygonHeading" };

export function EnvironmentPanel({ projectGraph, environments, view, onDocsFocus }: EnvironmentPanelProps) {
  const [detailMode, setDetailMode] = useState<"diagram" | "description">("diagram");
  const env = environments.find(item => item.name === view.activeName);
  const environmentId = projectGraph.environments.find(item => item.name === env?.name)?.id;
  const selectGraphEnvironment = (environmentName: string) => onDocsFocus({ envName: environmentName });
  const selectGraphDomain = (domainId: string) => {
    const domain = projectGraph.domains.find(item => item.id === domainId);
    const owner = domain && projectGraph.environments.find(item => item.id === domain.environmentId);
    if (domain && owner) onDocsFocus({ envName: owner.name, domain: domain.name });
  };
  const selectGraphInterface = (interfaceId: string) => {
    const definition = projectGraph.interfaces.find(item => item.interfaceId === interfaceId);
    const domain = definition && projectGraph.domains.find(item => item.id === definition.definitionDomainId);
    const owner = domain && projectGraph.environments.find(item => item.id === domain.environmentId);
    if (domain && owner) onDocsFocus({ envName: owner.name, domain: domain.name, interface: interfaceId });
  };
  return <div className="env-panel doc-tabbed flex min-h-0 flex-col overflow-hidden">
    <DesignDistribution label="Environment" groups={projectDistributionGroups(environments).map(group => ({ ...group, title: displayEnvName(group.title), envName: group.id }))} activeId={view.activeName} onChange={envName => onDocsFocus({ envName })} />
    {env ? <div className="doc-tabbed-panel panel-content-grid is-document env-body"><div className="env-body-stack panel-main-scroll"><div className="env-overview-slot"><div className="env-overview-scroll environment-detail-scroll" onContextMenu={event=>{event.preventDefault();setDetailMode(mode=>mode==="diagram"?"description":"diagram");}}>{detailMode==="diagram"?<section className="environment-domain-diagram" aria-label="Environment 图">{environmentId ? <ProjectGraphView graph={projectGraph} environmentId={environmentId} onSelectEnvironment={selectGraphEnvironment} onSelectDomain={selectGraphDomain} onSelectInterface={selectGraphInterface}/> : null}</section>:<section className="environment-description" aria-label="Environment 简介"><MarkdownView markdown={env.introduction}/></section>}</div></div></div></div> : null}
  </div>;
}

export function DomainPanel({ projectGraph, environments, view, onDocsFocus, openFeatures, onOpenFeaturesChange, selectedEntity, onSelectFeature, onSelectInterface, part = "all" }: DomainPanelProps) {
  const env = environments.find(item => item.name === view.activeName);
  const domain = env?.domains.find(item => item.name === view.sectionId);
  const activeSelection = selectedEntity?.domainId === domain?.id ? selectedEntity : null;
  const openEntityId = openFeatures?.[0];
  const matchesData = Boolean(openEntityId && domain?.data.some(item => item.id === openEntityId));
  const matchesFeature = Boolean(openEntityId && domain?.features.some(item => item.id === openEntityId));
  const matchesInterface = Boolean(openEntityId && domain?.interfaces.some(item => item.id === openEntityId));
  const matchingCategories = Number(matchesData) + Number(matchesFeature) + Number(matchesInterface);
  const inferredFocusKind: "data" | "feature" | "interface" | undefined = view.interfaceId
    ? "interface"
    : matchingCategories === 1
      ? matchesData ? "data" : matchesFeature ? "feature" : "interface"
      : undefined;
  const focusKind = activeSelection?.entityType === "Data" ? "data"
    : activeSelection?.entityType === "Feature" ? "feature"
    : activeSelection?.entityType === "Interface" ? "interface"
    : inferredFocusKind;
  const focusId = activeSelection?.featureId || (view.interfaceId || (inferredFocusKind ? openEntityId : undefined));
  const selectionForKind = (kind: "data" | "feature" | "interface") => focusKind
    ? focusKind === kind && focusId ? [focusId] : []
    : matchingCategories > 1 ? []
    : openFeatures;
  const colors = useMemo(() => colorsForDomains(
    environments.flatMap(item => item.domains.map(entry => entry.name)),
    Object.fromEntries((projectGraph?.domains || []).map(item => [item.name, item.accent])),
  ), [environments, projectGraph]);
  if (!env || !domain) return part === "selector" || part === "interfaces" || part === "polygonHeading" ? null : <div className="domain-panel" />;

  const selectorGroups = environmentDistributionGroups(env.domains).map(group => {
    const current = env.domains.find(item => item.name === group.id);
    return { ...group, stats: current ? environmentDistributionGroups([current])[0]?.stats || [] : [], color: colors[group.id], envName: env.name, domain: group.id };
  });
  const selector = <DesignDistribution label="Domain" showHeading={false} groups={selectorGroups} activeId={domain.name} onChange={name => onDocsFocus({ envName: env.name, domain: name })} />;
  const interfaces = <div className="workbench-interface-selector">
    <div className="workbench-interface-selector__heading"><EntityTypeHeading title="Interface" count={domain.interfaces.length} /></div>
    <InterfaceFeaturePane entities={domain.interfaces} envName={env.name} domainName={domain.name} communicationNames={new Map((projectGraph?.communications || []).map(communication => [communication.interfaceId, communication.name]))} openFeatures={selectionForKind("interface")} onOpenFeaturesChange={onOpenFeaturesChange} onSelect={feature => { onDocsFocus({ envName: env.name, domain: domain.name, interface: feature.id }); onSelectInterface?.(domain.id, feature); }} />
  </div>;
  const distributionItems = computeItems(selectorGroups);
  const lineCount = distributionItems.reduce((sum, item) => sum + item.lineCount, 0), fileCount = distributionItems.reduce((sum, item) => sum + item.fileCount, 0);
  const polygonHeading = <div className="workbench-polygon-heading" style={{ "--domain-accent": colors[domain.name] } as CSSProperties}><div className="workbench-polygon-heading__domain"><span>Domain</span><small>{lineCount} 行 · {fileCount} 文件</small></div></div>;
  const content = <div className="doc-tabbed-panel domain-content-body domain-design-document" style={{ "--domain-accent": colors[domain.name] } as CSSProperties} data-env={env.name} data-domain={domain.name} data-entity-type="Domain">
    <WorkspaceSplit id="domainFeatureContent" className="domain-design-content-split">
      <div className="domain-design-desc domain-overview-scroll"><DomainOverview markdown={domain.intro} /></div>
      <WorkspaceSplit id="domainDataFeature" className="domain-entities-split" headerRowMode="overlay" headerRow={[
        <EntityTypeHeading key="data-heading" title="Data" count={domain.data.length} />,
        <EntityTypeHeading key="feature-heading" title="Feature" count={domain.features.length} />,
      ]}>
        <div className="domain-entities-pane domain-data-pane"><DesignDescription key={`${domain.id}:data`} entities={domain.data} entityKind="data" collectionTitle="Data" showHeading={false} openFeatures={selectionForKind("data")} onOpenFeaturesChange={onOpenFeaturesChange} focusKind={focusKind} focusId={focusId} onSelectFeature={entity => { onDocsFocus({ envName: env.name, domain: domain.name }); onSelectFeature?.(domain.id, "Data", entity as SuperworkData); }} /></div>
        <div className="domain-entities-pane domain-features-pane"><DesignDescription key={`${domain.id}:features`} entities={domain.features} entityKind="feature" collectionTitle="Feature" showHeading={false} openFeatures={selectionForKind("feature")} onOpenFeaturesChange={onOpenFeaturesChange} focusKind={focusKind} focusId={focusId} onSelectFeature={entity => { onDocsFocus({ envName: env.name, domain: domain.name }); onSelectFeature?.(domain.id, "Feature", entity as SuperworkFeature); }} /></div>
      </WorkspaceSplit>
    </WorkspaceSplit>
  </div>;
  if (part === "selector") return selector;
  if (part === "interfaces") return interfaces;
  if (part === "polygonHeading") return polygonHeading;
  if (part === "content") return <div className="domain-panel" aria-label="Domain 内容"><div className="domain-panel__scope"><div className="domain-content-slot doc-tabbed">{content}</div></div></div>;
  return <div className="domain-panel" aria-label="Domain 内容"><div className="domain-panel__scope"><div className="domain-content-slot doc-tabbed" style={{ "--domain-accent": colors[domain.name] } as CSSProperties}>{selector}{content}</div></div></div>;
}
