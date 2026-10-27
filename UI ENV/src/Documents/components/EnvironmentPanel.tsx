"use client";
import {useMemo,useState,type CSSProperties} from "react";
import type {DesignReading,EnvironmentDoc,EnvDomain,Feature} from "@/shared/bridge/appBridge";
import type {DocumentNavigation} from "@/Context/documentNavigation";
import type {FocusInput} from "@/Context/model";
import {colorsForAspects,colorsForDomains} from "@/shared/domainColors";
import {displayEnvName} from "@/shared/environmentDisplay";
import {WorkspaceSplit} from "@/Layout/workspace/WorkspaceLayout";
import {EnvironmentIntro,EnvironmentIntroComparison,DomainOverview} from "./OverviewSectionsView";
import {DesignDistribution,aspectDistributionGroups,computeItems,documentsContainFutureFeature,environmentDistributionGroups,projectDistributionGroups} from "@/Layout/components/DomainDesignDistribution";
import {buildFeatureLineStats,DesignDescription} from "./DesignDescription";
import {countFeatureChanges} from "@/Layout/versionComparison";
import {InterfaceFeaturePane} from "./InterfaceFeaturePane";
import type {FeatureFocus} from "@/Context/featureFocus";
import type {ProjectSnapshotDTO} from "@/shared/bridge/appBridge";
const EXTERNAL_INTERFACE_GROUP="外部接口";
type EnvironmentPanelProps={projectName:string;environments:EnvironmentDoc[];previousEnvironments?:EnvironmentDoc[];comparisonActive?:boolean;currentVersionLabel?:string;previousVersionLabel?:string;view:DocumentNavigation;onDocsFocus:(target:FocusInput)=>void;openFeatures?:FeatureFocus[];onOpenFeaturesChange?:(features:FeatureFocus[])=>void;onSelectFeature?:(aspect:string,groupTitle:string,summary:string)=>void;currentOwnership?:ProjectSnapshotDTO["sourceOwnership"];previousOwnership?:ProjectSnapshotDTO["sourceOwnership"];sourceDiffFiles?:Array<{path:string;patch:string;binary?:boolean}>};
type AspectPanelProps={environments:EnvironmentDoc[];previousEnvironments?:EnvironmentDoc[];comparisonActive?:boolean;view:DocumentNavigation;onDocsFocus:(target:FocusInput)=>void;openFeatures?:FeatureFocus[];onOpenFeaturesChange?:(features:FeatureFocus[])=>void;onSelectFeature?:(aspect:string,groupTitle:string,summary:string)=>void;onSelectInterface?:(aspect:string,feature:Feature,isCurrent:boolean)=>void;currentOwnership?:ProjectSnapshotDTO["sourceOwnership"];previousOwnership?:ProjectSnapshotDTO["sourceOwnership"];sourceDiffFiles?:Array<{path:string;patch:string;binary?:boolean}>;part?:"all"|"selector"|"content"|"interfaces"|"polygonHeading"};
const EMPTY_ENVIRONMENTS:EnvironmentDoc[]=[];
function ordinaryDocuments(domain:EnvDomain|undefined) {
  return (domain?.documents||[]).filter(document=>!document.isDomainAspect&&document.aspect!=="Domain");
}
function domainAspectDocument(domain:EnvDomain|undefined) {
  return domain?.documents?.find(document=>document.isDomainAspect||document.aspect==="Domain");
}
function domainInterfaceCount(domain:EnvDomain|undefined):number {
  return ordinaryDocuments(domain).reduce((count,document)=>count+(document.reading?.featureGroups.find(group=>group.title==="Interface")?.features.filter(feature=>!feature.isFuture).length||0),0);
}
function domainFeatureCount(domain:EnvDomain|undefined):number {
  return ordinaryDocuments(domain).reduce((count,document)=>count+(document.reading?.featureGroups.reduce((groupCount,group)=>groupCount+group.features.length,0)||0),0);
}
function externalInterfaceCount(reading:DesignReading|undefined):number {
  return reading?.featureGroups.find(group=>group.title===EXTERNAL_INTERFACE_GROUP)?.features.length||0;
}
export function EnvironmentPanel({environments,previousEnvironments=EMPTY_ENVIRONMENTS,comparisonActive=false,currentVersionLabel="当前版本",previousVersionLabel="历史版本",view,onDocsFocus,openFeatures,onOpenFeaturesChange,onSelectFeature,currentOwnership,previousOwnership,sourceDiffFiles}:EnvironmentPanelProps) {
  const env=environments.find(item=>item.name===view.activeName);
  const domain=env?.parts.domains.find(item=>item.name===view.sectionId);
  const previousEnv=previousEnvironments.find(item=>item.name===view.activeName);
  const previousDomain=previousEnv?.parts.domains.find(item=>item.name===view.sectionId);
  const activeEnv=env||previousEnv;
  const activeDomain=domain||previousDomain;
  const comparisonEnvironments=useMemo(()=>comparisonActive?[...new Map([...environments,...previousEnvironments].map(item=>[item.name,item])).values()]:environments,[comparisonActive,environments,previousEnvironments]);
  const colors=useMemo(()=>colorsForDomains(comparisonEnvironments.flatMap(item=>item.parts.domains.map(domain=>domain.name))),[comparisonEnvironments]);
  const [introTab,setIntroTab]=useState(0);
  const visibleIntroTab=Math.min(introTab,3);
  const externalProps={comparisonActive,openFeatures,onOpenFeaturesChange,onSelectFeature,currentOwnership,previousOwnership,sourceDiffFiles,onDocsFocus};
  return <div className="env-panel doc-tabbed flex min-h-0 flex-col overflow-hidden">
    <DesignDistribution label="Environment" groups={projectDistributionGroups(comparisonEnvironments).map(group=>{
      const current=environments.find(item=>item.name===group.id),previous=previousEnvironments.find(item=>item.name===group.id);
      const featureChanges=comparisonActive?countFeatureChanges(current?.parts.domains.flatMap(item=>ordinaryDocuments(item))||[],previous?.parts.domains.flatMap(item=>ordinaryDocuments(item))||[]):undefined;
      const currentStats=current?projectDistributionGroups([current])[0]?.stats||[]:[];
      return {...group,stats:currentStats,title:displayEnvName(group.title),envName:group.id,featureChanges,containsFutureFeature:documentsContainFutureFeature(current?.parts.domains.flatMap(item=>ordinaryDocuments(item))||[])};
    })} activeId={view.activeName} onChange={envName=>onDocsFocus({envName})}/>
    {activeEnv ?
      <div className="doc-tabbed-panel panel-content-grid is-document env-body" style={{"--domain-accent":colors[activeDomain?.name || ""]} as CSSProperties}>
        <div className="env-body-stack panel-main-scroll"><WorkspaceSplit id="environmentContent" className="env-split-stack">
          <div className="env-overview-slot"><div className="env-overview-scroll">{comparisonActive ? <EnvironmentIntroComparison key={`${activeEnv.name}:comparison`} environmentName={activeEnv.name} currentOverview={env?.overview ?? null} previousOverview={previousEnv?.overview ?? null} activeTab={visibleIntroTab} onActiveTabChange={setIntroTab} currentVersionLabel={currentVersionLabel} previousVersionLabel={previousVersionLabel}/> : env ? <EnvironmentIntro key={env.name} environmentName={env.name} overview={env.overview} activeTab={visibleIntroTab} onActiveTabChange={setIntroTab}/> : null}</div></div>
          <div className="env-domains-slot doc-tabbed">
            <DesignDistribution label="Domain" groups={environmentDistributionGroups(comparisonActive?[...new Map([...(env?.parts.domains||[]),...(previousEnv?.parts.domains||[])].map(item=>[item.name,item])).values()]:env?.parts.domains||[]).map(group=>{
              const currentDomain=env?.parts.domains.find(item=>item.name===group.id);
              const prior=previousEnv?.parts.domains.find(item=>item.name===group.id);
              const featureChanges=comparisonActive?countFeatureChanges(ordinaryDocuments(currentDomain),ordinaryDocuments(prior)):undefined;
              const currentStats=currentDomain?environmentDistributionGroups([currentDomain])[0]?.stats||[]:[];
              return {...group,stats:currentStats,color:colors[group.id],envName:activeEnv.name,domain:group.id,featureChanges,containsFutureFeature:documentsContainFutureFeature(ordinaryDocuments(currentDomain))};
            })} activeId={view.sectionId} onChange={name=>onDocsFocus({envName:activeEnv.name,domain:name})}/>
            <div className="doc-tabbed-panel env-domain-scroll">{activeDomain ? (comparisonActive
                ? domain && previousDomain && domain.intro.trim()===previousDomain.intro.trim()
                ? <DomainSection envName={env!.name} domain={domain} previousDomain={previousDomain} featureCount={domainFeatureCount(domain)} interfaceCount={domainInterfaceCount(domain)} {...externalProps}/>
                : <div className="domain-section"><div className="domain-overview-scroll"><DomainOverview markdown={domain?.intro ?? null} previousMarkdown={previousDomain?.intro ?? null} comparison featureCount={domainFeatureCount(domain||previousDomain)} interfaceCount={domainInterfaceCount(domain||previousDomain)} currentPresent={!!domain} previousPresent={!!previousDomain} currentVersionLabel={currentVersionLabel} previousVersionLabel={previousVersionLabel}/><ExternalInterfacesSection envName={activeEnv.name} domainName={activeDomain.name} reading={domainAspectDocument(domain)?.reading} previousReading={domainAspectDocument(previousDomain)?.reading} aspectPath={(domainAspectDocument(domain)||domainAspectDocument(previousDomain))?.path||""} {...externalProps}/></div></div>
              : domain ? <DomainSection envName={activeEnv.name} domain={domain} featureCount={domainFeatureCount(domain)} interfaceCount={domainInterfaceCount(domain)} {...externalProps}/> : null) : null}</div>
          </div>
        </WorkspaceSplit>
      </div>
      </div>
     : null}
  </div>;
}
function DomainSection({envName,domain,previousDomain,featureCount,interfaceCount,comparisonActive=false,openFeatures,onOpenFeaturesChange,onSelectFeature,currentOwnership,previousOwnership,sourceDiffFiles,onDocsFocus}:{envName:string;domain:EnvDomain;previousDomain?:EnvDomain;featureCount:number;interfaceCount:number;comparisonActive?:boolean;openFeatures?:FeatureFocus[];onOpenFeaturesChange?:(features:FeatureFocus[])=>void;onSelectFeature?:(aspect:string,groupTitle:string,summary:string)=>void;currentOwnership?:ProjectSnapshotDTO["sourceOwnership"];previousOwnership?:ProjectSnapshotDTO["sourceOwnership"];sourceDiffFiles?:Array<{path:string;patch:string;binary?:boolean}>;onDocsFocus:(target:FocusInput)=>void}) {
  const currentAspect=domainAspectDocument(domain);
  const previousAspect=domainAspectDocument(previousDomain);
  return <div className="domain-section" data-env={envName} data-domain={domain.name}><div className="domain-overview-scroll"><DomainOverview markdown={domain.intro} featureCount={featureCount} interfaceCount={interfaceCount}/><ExternalInterfacesSection envName={envName} domainName={domain.name} reading={currentAspect?.reading} previousReading={previousAspect?.reading} comparisonActive={comparisonActive} aspectPath={(currentAspect||previousAspect)?.path||""} openFeatures={openFeatures} onOpenFeaturesChange={onOpenFeaturesChange} onSelectFeature={onSelectFeature} currentOwnership={currentOwnership} previousOwnership={previousOwnership} sourceDiffFiles={sourceDiffFiles} onDocsFocus={onDocsFocus}/></div></div>;
}
function ExternalInterfacesSection({envName,domainName,reading,previousReading,comparisonActive=false,aspectPath,openFeatures,onOpenFeaturesChange,onSelectFeature,currentOwnership,previousOwnership,sourceDiffFiles,onDocsFocus}:{envName:string;domainName:string;reading?:DesignReading;previousReading?:DesignReading;comparisonActive?:boolean;aspectPath:string;openFeatures?:FeatureFocus[];onOpenFeaturesChange?:(features:FeatureFocus[])=>void;onSelectFeature?:(aspect:string,groupTitle:string,summary:string)=>void;currentOwnership?:ProjectSnapshotDTO["sourceOwnership"];previousOwnership?:ProjectSnapshotDTO["sourceOwnership"];sourceDiffFiles?:Array<{path:string;patch:string;binary?:boolean}>;onDocsFocus:(target:FocusInput)=>void}) {
  const currentCount=externalInterfaceCount(reading);
  const previousCount=externalInterfaceCount(previousReading);
  if(!currentCount&&!(comparisonActive&&previousCount))return null;
  return <div className="domain-external-interfaces" aria-label={EXTERNAL_INTERFACE_GROUP}>
    <DesignDescription reading={reading} previousReading={previousReading} comparisonActive={comparisonActive} aspectPath={aspectPath} currentOwnership={currentOwnership} previousOwnership={previousOwnership} sourceDiffFiles={sourceDiffFiles} openFeatures={openFeatures} onOpenFeaturesChange={onOpenFeaturesChange} onSelectFeature={(groupTitle,summary)=>{onDocsFocus({envName,domain:domainName});onSelectFeature?.(aspectPath,groupTitle,summary);}} includeGroupTitles={[EXTERNAL_INTERFACE_GROUP]}/>
  </div>;
}
export function AspectPanel({environments,previousEnvironments=EMPTY_ENVIRONMENTS,comparisonActive=false,view,onDocsFocus,openFeatures,onOpenFeaturesChange,onSelectFeature,onSelectInterface,currentOwnership,previousOwnership,sourceDiffFiles,part="all"}:AspectPanelProps) {
  const env=environments.find(item=>item.name===view.activeName);
  const domain=env?.parts.domains.find(item=>item.name===view.sectionId);
  const previousEnv=previousEnvironments.find(item=>item.name===view.activeName);
  const previousDomain=previousEnv?.parts.domains.find(item=>item.name===view.sectionId);
  const activeEnv=env||previousEnv,activeDomain=domain||previousDomain;
  const docs=ordinaryDocuments(domain),previousDocs=ordinaryDocuments(previousDomain);
  const selectedPath=view.designTab.replace(/^__document__:/,"");
  const aspect=selectedPath?docs.find(doc=>doc.path===selectedPath):docs[0];
  const previousAspect=selectedPath?previousDocs.find(doc=>doc.path===selectedPath):previousDocs.find(doc=>doc.path===aspect?.path) || previousDocs[0];
  const activeAspect=aspect||previousAspect;
  const allDocs=comparisonActive?[...new Map([...docs,...previousDocs].map(item=>[item.path,item])).values()]:docs;
  const distributionDomain=activeDomain?{...activeDomain,documents:allDocs}:undefined;
  const colors=useMemo(()=>colorsForDomains([...environments,...previousEnvironments].flatMap(item=>item.parts.domains.map(domain=>domain.name))),[environments,previousEnvironments]);
  const aspectColors=colorsForAspects(allDocs.map(item=>item.aspect));
  if(!activeEnv || !activeDomain)return part==="selector"||part==="interfaces"||part==="polygonHeading"?null:<div className="aspect-panel"/>;
  const featureLineStats=buildFeatureLineStats(aspect?.reading,previousAspect?.reading,comparisonActive,activeAspect?.path||"",currentOwnership,previousOwnership,sourceDiffFiles||[]);
  const activeId=activeAspect?`__document__:${activeAspect.path}`:"";
  const selectorGroups=distributionDomain?aspectDistributionGroups(distributionDomain).map(group=>{
        const currentDoc=docs.find(doc=>doc.path===group.id),prior=previousDocs.find(doc=>doc.path===group.id);
        const featureChanges=comparisonActive?countFeatureChanges(currentDoc?[currentDoc]:[],prior?[prior]:[]):undefined;
        return {...group,stats:currentDoc?.resolvedImplementationFileStats||[],id:`__document__:${group.id}`,color:aspectColors[group.title],envName:activeEnv.name,domain:activeDomain.name,internalFile:`__document__:${group.id}`,featureChanges,containsFutureFeature:documentsContainFutureFeature(currentDoc?[currentDoc]:[])};
      }):[];
  const selector=<DesignDistribution label="Aspect" showHeading={false} groups={selectorGroups} activeId={activeId} onChange={internalFile=>onDocsFocus({envName:activeEnv.name,domain:activeDomain.name,internalFile})}/>;
  const interfacePaneProps={reading:aspect?.reading,previousReading:previousAspect?.reading,comparisonActive,aspectPath:activeAspect?.path||"",currentOwnership,previousOwnership,sourceDiffFiles,lineStats:featureLineStats,openFeatures,onOpenFeaturesChange,onSelect:(feature:Feature,isCurrent:boolean)=>{if(!activeAspect)return;onDocsFocus({envName:activeEnv.name,domain:activeDomain.name,internalFile:activeId,interface:feature.summary});onSelectInterface?.(activeAspect.path,feature,isCurrent);}};
  const interfaces=<div className="workbench-interface-selector"><InterfaceFeaturePane {...interfacePaneProps}/></div>;
  const interfaceHeading=<InterfaceFeaturePane {...interfacePaneProps} headingOnly/>;
  const distributionItems=computeItems(selectorGroups);
  const aspectLineCount=distributionItems.reduce((sum,item)=>sum+item.lineCount,0);
  const aspectFileCount=distributionItems.reduce((sum,item)=>sum+item.fileCount,0);
  const polygonHeading=<div className="workbench-polygon-heading" style={{"--domain-accent":colors[activeDomain.name],"--aspect-accent":aspectColors[activeAspect?.aspect||""]} as CSSProperties}>
    <div className="workbench-polygon-heading__aspect"><span>Aspect</span><small>{aspectLineCount} 行 · {aspectFileCount} 文件</small></div>
    {interfaceHeading}
  </div>;
  const content=activeAspect ? <div className="doc-tabbed-panel domain-content-body domain-design-document" style={{"--domain-accent":colors[activeDomain.name],"--aspect-accent":aspectColors[activeAspect.aspect]} as CSSProperties} data-env={activeEnv.name} data-domain={activeDomain.name} data-internal-file={activeId} data-entity-type="Aspect">
        <WorkspaceSplit id="aspectFeatureContent" className="domain-design-content-split">
          <div className="domain-design-desc"><DesignDescription key={`${activeAspect.path}:state`} reading={aspect?.reading} previousReading={previousAspect?.reading} comparisonActive={comparisonActive} aspectPath={activeAspect.path} currentOwnership={currentOwnership} previousOwnership={previousOwnership} sourceDiffFiles={sourceDiffFiles} lineStats={featureLineStats} openFeatures={openFeatures} onOpenFeaturesChange={onOpenFeaturesChange} onSelectFeature={(groupTitle,summary)=>{onDocsFocus({envName:activeEnv.name,domain:activeDomain.name,internalFile:activeId});onSelectFeature?.(activeAspect.path,groupTitle,summary);}} includeGroupTitles={["State"]}/></div>
          <div className="domain-design-desc"><DesignDescription key={`${activeAspect.path}:features`} reading={aspect?.reading} previousReading={previousAspect?.reading} comparisonActive={comparisonActive} aspectPath={activeAspect.path} currentOwnership={currentOwnership} previousOwnership={previousOwnership} sourceDiffFiles={sourceDiffFiles} lineStats={featureLineStats} openFeatures={openFeatures} onOpenFeaturesChange={onOpenFeaturesChange} onSelectFeature={(groupTitle,summary)=>{onDocsFocus({envName:activeEnv.name,domain:activeDomain.name,internalFile:activeId});onSelectFeature?.(activeAspect.path,groupTitle,summary);}} excludeGroupTitles={["State","Interface"]}/></div>
        </WorkspaceSplit>
      </div> : null;
  if(part==="selector")return selector;
  if(part==="interfaces")return interfaces;
  if(part==="polygonHeading")return polygonHeading;
  if(part==="content")return <div className="aspect-panel" aria-label="Aspect 内容"><div className="aspect-panel__scope"><div className="domain-content-slot doc-tabbed">{content}</div></div></div>;
  return <div className="aspect-panel" aria-label="Aspect 内容"><div className="aspect-panel__scope">
    <div className="domain-content-slot doc-tabbed" style={{"--domain-accent":colors[activeDomain.name]} as CSSProperties}>
      {selector}
      {content}
    </div>
  </div></div>;
}
