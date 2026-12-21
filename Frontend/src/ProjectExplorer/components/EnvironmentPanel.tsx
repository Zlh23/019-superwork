"use client";

import { useMemo, type CSSProperties, type ReactNode } from "react";
import type { SuperworkData, SuperworkEnvironment, SuperworkFeature, SuperworkInterface, ProjectGraph } from "../../../../Backend/src/ProjectData/localWorkspaceContract";
import { colorsForDomains, displayEnvName } from "../displayModel";
import type { DocumentNavigation, FeatureFocus, FocusInput } from "../../WorkspaceLayout/navigation/focusModel";
import { WorkspaceLayoutTree, type SplitDefinition } from "../../shared/workspaceSplit";
import { findSplitDefinition } from "../../shared/workbenchLayoutTree";
import { ProjectGraphView } from "./ProjectGraphView";
import { DomainOverview } from "./OverviewSectionsView";
import { computeItems, environmentDistributionGroups, projectDistributionGroups } from "../domainDistributionModel";
import { DesignDistribution } from "./DomainDesignDistribution";
import { DesignDescription, EntityTypeHeading } from "./DesignDescription";
import { InterfaceFeaturePane } from "./InterfaceFeaturePane";
import { countDomainChanges, countEnvironmentChanges, countChanges, compareEntityLists } from "../documentComparison";
import type { TestStatusIndicatorMaps } from "../../shared/testStatusIndicator";

type EnvironmentPanelProps = { testIndicators?: TestStatusIndicatorMaps; projectKey: string; projectGraph: ProjectGraph; environments: SuperworkEnvironment[]; previousEnvironments?: SuperworkEnvironment[]; comparisonActive?: boolean; view: DocumentNavigation; onDocsFocus: (target: FocusInput) => void; onSelectExternalInterface?: (externalEnvironmentId: string, interfaceId: string) => void };
type DomainPanelProps = { testIndicators?: TestStatusIndicatorMaps; projectGraph?: ProjectGraph; environments: SuperworkEnvironment[]; previousEnvironments?: SuperworkEnvironment[]; comparisonActive?: boolean; view: DocumentNavigation; onDocsFocus: (target: FocusInput) => void; onSelectSourceFile?: (domainName: string, path: string) => void; openFeatures?: FeatureFocus[]; onOpenFeaturesChange?: (features: FeatureFocus[]) => void; selectedEntity?: { domainId: string; entityType: "Data" | "Feature" | "Interface"; featureId: string } | null; onSelectFeature?: (domainId: string, entityType: "Data" | "Feature", feature: SuperworkData | SuperworkFeature) => void; onSelectInterface?: (domainId: string, feature: SuperworkInterface) => void; onSelectExternalInterface?: (externalEnvironmentId: string, interfaceId: string) => void; part?: "all" | "selector" | "content" | "interfaces" | "polygonHeading" };

function domainHoverSourceId(domainId: string) {
  const encoded = Array.from(domainId, character => character.codePointAt(0)!.toString(16)).join("-");
  return `domain-source-${encoded}`;
}

export function EnvironmentPanel({ projectKey, projectGraph, environments, previousEnvironments = [], comparisonActive = false, view, onDocsFocus, onSelectExternalInterface, testIndicators }: EnvironmentPanelProps) {
  const env = environments.find(item => item.name === view.activeName);
  const previousEnv = comparisonActive ? previousEnvironments.find(item => item.id === env?.id) : undefined;
  const environmentId = projectGraph.environments.find(item => item.name === env?.name)?.id;
  const selectGraphEnvironment = (environmentName: string) => onDocsFocus({ envName: environmentName });
  const selectGraphDomain = (domainId: string) => {
    const domain = projectGraph.domains.find(item => item.id === domainId);
    const owner = domain && projectGraph.environments.find(item => item.id === domain.environmentId);
    if (domain && owner) onDocsFocus({ envName: owner.name, domain: domain.name });
  };
  const selectGraphInterface = (interfaceId: string) => {
    const definition = projectGraph.interfaces.find(item => item.interfaceId === interfaceId);
    if (!definition) {
      const externalOwner = projectGraph.externalEnvironments.find(environment => environment.interfaces?.some(item => item.id === interfaceId));
      if (externalOwner) onSelectExternalInterface?.(externalOwner.id, interfaceId);
      return;
    }
    const domain = definition && projectGraph.domains.find(item => item.id === definition.definitionDomainId);
    const owner = domain && projectGraph.environments.find(item => item.id === domain.environmentId);
    if (domain && owner) onDocsFocus({ envName: owner.name, domain: domain.name, interface: interfaceId });
  };
  const environmentGroups = projectDistributionGroups(environments).map(group => {
    const current = environments.find(item => item.name === group.id);
    const previous = current && previousEnvironments.find(item => item.id === current.id);
    return {
      ...group,
      title: displayEnvName(group.title),
      envName: group.id,
      changeCounts: comparisonActive ? countEnvironmentChanges(current, previous) : undefined,
      testIndicator: current ? testIndicators?.environments.get(current.id) : undefined,
    };
  });
  return <div className="env-panel doc-tabbed flex min-h-0 flex-col overflow-hidden">
    <DesignDistribution label="Environment" groups={environmentGroups} activeId={view.activeName} onChange={envName => onDocsFocus({ envName })} />
    {env ? <div className="doc-tabbed-panel panel-content-grid is-document env-body"><div className="env-body-stack panel-main-scroll"><div className="env-overview-slot"><div className="env-overview-scroll"><section className="environment-domain-diagram" aria-label="Environment 图">{environmentId ? <ProjectGraphView projectKey={projectKey} graph={projectGraph} environmentId={environmentId} environmentIntroduction={env.introduction} environmentDeploymentConfigs={env.deploymentConfigs} previousEnvironmentDeploymentConfigs={previousEnv?.deploymentConfigs} previousEnvironmentIntroduction={previousEnv?.introduction} comparisonActive={comparisonActive} onSelectEnvironment={selectGraphEnvironment} onSelectDomain={selectGraphDomain} onSelectInterface={selectGraphInterface}/> : null}</section></div></div></div></div> : null}
  </div>;
}

export function DomainPanel({ projectGraph, environments, previousEnvironments = [], comparisonActive = false, view, onDocsFocus, onSelectSourceFile, openFeatures, onOpenFeaturesChange, selectedEntity, onSelectFeature, onSelectInterface, testIndicators, part = "all", layoutDefinition }: DomainPanelProps & { layoutDefinition?: SplitDefinition }) {
  const env = environments.find(item => item.name === view.activeName);
  const domain = env?.domains.find(item => item.name === view.sectionId);
  const previousEnv = comparisonActive ? previousEnvironments.find(item => item.id === env?.id) : undefined;
  const previousDomain = previousEnv?.domains.find(item => item.id === domain?.id);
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
    const previous = current && previousEnv?.domains.find(item => item.id === current.id);
    return { ...group, stats: current ? environmentDistributionGroups([current])[0]?.stats || [] : [], color: colors[group.id], envName: env.name, domain: group.id, changeCounts: comparisonActive ? countDomainChanges(current, previous) : undefined, testIndicator: current ? testIndicators?.domains.get(current.id) : undefined };
  });
  const sourceHoverId = domainHoverSourceId(domain.id);
  const selector = <DesignDistribution label="Domain" showHeading={false} groups={selectorGroups} activeId={domain.name} onChange={name => onDocsFocus({ envName: env.name, domain: name })} onSelectSourceFile={onSelectSourceFile} hoverSourceId={sourceHoverId} />;
  const interfaces = <div className="workbench-interface-selector">
    <div className="workbench-interface-selector__heading"><EntityTypeHeading title="Interface" count={domain.interfaces.length} changes={comparisonActive ? countChanges(compareEntityLists(domain.interfaces, previousDomain?.interfaces || []).map(item => item.change)) : undefined} /></div>
    <InterfaceFeaturePane entities={domain.interfaces} previousEntities={previousDomain?.interfaces} comparisonActive={comparisonActive} envName={env.name} domainName={domain.name} communicationNames={new Map((projectGraph?.communications || []).map(communication => [communication.interfaceId, communication.name]))} openFeatures={selectionForKind("interface")} onOpenFeaturesChange={onOpenFeaturesChange} onSelect={feature => { onDocsFocus({ envName: env.name, domain: domain.name, interface: feature.id }); onSelectInterface?.(domain.id, feature); }} />
  </div>;
  const distributionItems = computeItems(selectorGroups);
  const lineCount = distributionItems.reduce((sum, item) => sum + item.lineCount, 0), fileCount = distributionItems.reduce((sum, item) => sum + item.fileCount, 0);
  const polygonHeading = <div className="workbench-polygon-heading" style={{ "--domain-accent": colors[domain.name] } as CSSProperties}><div className="workbench-polygon-heading__domain"><span>Domain</span><small>{lineCount} 行 · {fileCount} 文件</small></div></div>;
  const renderDomainRegion = (region: string, nestedLayout: SplitDefinition | null): ReactNode => {
    if (region === "domainOverview") return <div className="domain-design-desc domain-overview-scroll"><DomainOverview markdown={domain.intro} previousMarkdown={previousDomain?.intro} comparisonActive={comparisonActive} /></div>;
    if (region === "domainEntities" && nestedLayout) return <WorkspaceLayoutTree definition={nestedLayout} splitProps={{domainDataFeature:{className:"domain-entities-split",headerRowMode:"overlay",headerRow:[
      <EntityTypeHeading key="data-heading" title="Data" count={domain.data.length} changes={comparisonActive ? countChanges(compareEntityLists(domain.data, previousDomain?.data || []).map(item => item.change)) : undefined} />,
      <EntityTypeHeading key="feature-heading" title="Feature" count={domain.features.length} changes={comparisonActive ? countChanges(compareEntityLists(domain.features, previousDomain?.features || []).map(item => item.change)) : undefined} />,
    ]}}} renderRegion={renderDomainRegion}/>;
    if (region === "domainData") return <div className="domain-entities-pane domain-data-pane"><DesignDescription key={`${domain.id}:data`} entities={domain.data} previousEntities={previousDomain?.data} comparisonActive={comparisonActive} entityKind="data" collectionTitle="Data" showHeading={false} openFeatures={selectionForKind("data")} onOpenFeaturesChange={onOpenFeaturesChange} focusKind={focusKind} focusId={focusId} onSelectFeature={entity => { onDocsFocus({ envName: env.name, domain: domain.name }); onSelectFeature?.(domain.id, "Data", entity as SuperworkData); }} /></div>;
    if (region === "domainFeatures") return <div className="domain-entities-pane domain-features-pane"><DesignDescription key={`${domain.id}:features`} entities={domain.features} previousEntities={previousDomain?.features} comparisonActive={comparisonActive} entityKind="feature" collectionTitle="Feature" testIndicators={testIndicators?.features} showHeading={false} openFeatures={selectionForKind("feature")} onOpenFeaturesChange={onOpenFeaturesChange} focusKind={focusKind} focusId={focusId} onSelectFeature={entity => { onDocsFocus({ envName: env.name, domain: domain.name }); onSelectFeature?.(domain.id, "Feature", entity as SuperworkFeature); }} /></div>;
    throw new Error(`Unknown Domain layout region: ${region}`);
  };
  const domainLayout = layoutDefinition ?? findSplitDefinition("domainFeatureContent");
  const content = <div className="doc-tabbed-panel domain-content-body domain-design-document" style={{ "--domain-accent": colors[domain.name] } as CSSProperties} data-env={env.name} data-domain={domain.name} data-entity-type="Domain">
    {domainLayout ? <WorkspaceLayoutTree definition={domainLayout} splitProps={{domainFeatureContent:{className:"domain-design-content-split"}}} renderRegion={renderDomainRegion}/> : null}
  </div>;
  if (part === "selector") return selector;
  if (part === "interfaces") return interfaces;
  if (part === "polygonHeading") return polygonHeading;
  if (part === "content") return <div className="domain-panel" aria-label="Domain 内容"><div className="domain-panel__scope"><div className="domain-content-slot doc-tabbed">{content}</div></div></div>;
  return <div className="domain-panel" aria-label="Domain 内容"><div className="domain-panel__scope"><div className="domain-content-slot doc-tabbed" style={{ "--domain-accent": colors[domain.name] } as CSSProperties}>{selector}{content}</div></div></div>;
}
