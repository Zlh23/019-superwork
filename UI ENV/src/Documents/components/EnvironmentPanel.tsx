"use client";
import {useCallback,useMemo,useRef,useState,type CSSProperties,type PointerEvent as ReactPointerEvent} from "react";
import type {EnvironmentDoc,EnvDomain} from "@/shared/bridge/appBridge";
import type {DocumentNavigation} from "@/Context/documentNavigation";
import type {FocusInput} from "@/Context/model";
import {colorsForDomains} from "@/shared/domainColors";
import {displayEnvName} from "@/shared/environmentDisplay";
import {useDocsPanelLayout} from "@/Documents/useDocsPanelLayout";
import {ENV_SPLIT_MIN,ENV_SPLIT_MAX} from "@/Layout/layoutSettings";
import {EnvironmentIntro,EnvironmentIntroComparison,DomainOverview} from "./OverviewSectionsView";
import {DesignDistribution,aspectDistributionGroups,environmentDistributionGroups,projectDistributionGroups,ASPECT_COLORS} from "./DomainDesignDistribution";
import {DesignDescription} from "./DesignDescription";
import type {FloatingPreviewTarget} from "@/shared/environmentRuntime";
import {VersionedTextDetail} from "@/Layout/components/VersionedTextDetail";
import {countFeatureChanges} from "@/Layout/versionComparison";
import type {FeatureFocus} from "@/Context/featureFocus";
type EnvironmentPanelProps={environments:EnvironmentDoc[];previousEnvironments?:EnvironmentDoc[];comparisonActive?:boolean;currentVersionLabel?:string;previousVersionLabel?:string;view:DocumentNavigation;onDocsFocus:(target:FocusInput)=>void;floatingPreviewCounts:Record<string,number>;onOpenFloatingPreview:(target:FloatingPreviewTarget)=>void};
type AspectPanelProps={environments:EnvironmentDoc[];previousEnvironments?:EnvironmentDoc[];comparisonActive?:boolean;currentVersionLabel?:string;previousVersionLabel?:string;view:DocumentNavigation;onDocsFocus:(target:FocusInput)=>void;openFeatures?:FeatureFocus[];onOpenFeaturesChange?:(features:FeatureFocus[])=>void};
const EMPTY_ENVIRONMENTS:EnvironmentDoc[]=[];
function usePanelSplit(onChange:(ratio:number)=>void) {
  const ref=useRef<HTMLDivElement>(null),dragging=useRef(false);
  const onPointerDown=useCallback((event:ReactPointerEvent)=>{event.preventDefault();dragging.current=true;event.currentTarget.setPointerCapture(event.pointerId);},[]);
  const onPointerMove=useCallback((event:ReactPointerEvent)=>{
    if(!dragging.current)return;const box=ref.current?.getBoundingClientRect();
    if(box && box.height>0)onChange((event.clientY-box.top)/box.height);
  },[onChange]);
  const onPointerUp=useCallback((event:ReactPointerEvent)=>{dragging.current=false;try{event.currentTarget.releasePointerCapture(event.pointerId);}catch{/* Already released. */}},[]);
  return {ref,handlers:{onPointerDown,onPointerMove,onPointerUp,onPointerCancel:onPointerUp}};
}
function PanelSplit({label,value,min,max,onChange,handlers}:{label:string;value:number;min:number;max:number;onChange:(value:number)=>void;handlers:ReturnType<typeof usePanelSplit>["handlers"]}) {
  return <div className="env-layer-splitter" role="separator" tabIndex={0} aria-label={label} aria-orientation="horizontal" aria-valuemin={Math.round(min*100)} aria-valuemax={Math.round(max*100)} aria-valuenow={Math.round(value*100)} {...handlers} onKeyDown={event=>{
    const next=event.key==="ArrowUp"?value-.02:event.key==="ArrowDown"?value+.02:event.key==="Home"?min:event.key==="End"?max:null;
    if(next===null)return;event.preventDefault();onChange(next);
  }}/>;
}
export function EnvironmentPanel({environments,previousEnvironments=EMPTY_ENVIRONMENTS,comparisonActive=false,currentVersionLabel="当前版本",previousVersionLabel="历史版本",view,onDocsFocus,floatingPreviewCounts,onOpenFloatingPreview}:EnvironmentPanelProps) {
  const env=environments.find(item=>item.name===view.activeName);
  const domain=env?.parts.domains.find(item=>item.name===view.sectionId);
  const previousEnv=previousEnvironments.find(item=>item.name===view.activeName);
  const previousDomain=previousEnv?.parts.domains.find(item=>item.name===view.sectionId);
  const activeEnv=env||previousEnv;
  const activeDomain=domain||previousDomain;
  const comparisonEnvironments=useMemo(()=>comparisonActive?[...new Map([...environments,...previousEnvironments].map(item=>[item.name,item])).values()]:environments,[comparisonActive,environments,previousEnvironments]);
  const colors=useMemo(()=>colorsForDomains(comparisonEnvironments.flatMap(item=>item.parts.domains.map(domain=>domain.name))),[comparisonEnvironments]);
  const [introTab,setIntroTab]=useState(0);
  const {envSplit,setEnvSplit}=useDocsPanelLayout();const {ref:stackRef,handlers:splitHandlers}=usePanelSplit(setEnvSplit);
  return <div className="env-panel doc-tabbed flex min-h-0 flex-col overflow-hidden">
    <DesignDistribution label="Environment" groups={projectDistributionGroups(comparisonEnvironments).map(group=>{
      const current=environments.find(item=>item.name===group.id),previous=previousEnvironments.find(item=>item.name===group.id);
      const featureChanges=comparisonActive?countFeatureChanges(current?.parts.domains.flatMap(item=>item.documents||[])||[],previous?.parts.domains.flatMap(item=>item.documents||[])||[]):undefined;
      const currentStats=current?projectDistributionGroups([current])[0]?.stats||[]:[];
      return {...group,stats:currentStats,title:displayEnvName(group.title),envName:group.id,featureChanges};
    })} activeId={view.activeName} onChange={envName=>onDocsFocus({envName})}/>
    {activeEnv ?
      <div className="doc-tabbed-panel panel-content-grid is-document env-body" style={{"--domain-accent":colors[activeDomain?.name || ""]} as CSSProperties}>
        <div className="env-body-stack panel-main-scroll"><div className="env-split-stack" ref={stackRef}>
          <div className="env-overview-slot" style={{flexBasis:`${envSplit*100}%`}}><div className="env-overview-scroll">{comparisonActive ? <EnvironmentIntroComparison key={`${activeEnv.name}:comparison`} environmentName={activeEnv.name} currentExists={!!env} currentOverview={env?.overview ?? null} previousOverview={previousEnv?.overview ?? null} activeTab={introTab} onActiveTabChange={setIntroTab} currentVersionLabel={currentVersionLabel} previousVersionLabel={previousVersionLabel} floatingPreviewCount={floatingPreviewCounts[env?.name || ""] || 0} onOpenFloatingPreview={onOpenFloatingPreview}/> : env ? <EnvironmentIntro key={env.name} environmentName={env.name} overview={env.overview} activeTab={introTab} onActiveTabChange={setIntroTab} floatingPreviewCount={floatingPreviewCounts[env.name] || 0} onOpenFloatingPreview={onOpenFloatingPreview}/> : null}</div></div>
          <PanelSplit label="拖动调整 Environment 与 Domain 高度" min={ENV_SPLIT_MIN} max={ENV_SPLIT_MAX} value={envSplit} onChange={setEnvSplit} handlers={splitHandlers}/>
          <div className="env-domains-slot doc-tabbed">
            <DesignDistribution label="Domain" groups={environmentDistributionGroups(comparisonActive?[...new Map([...(env?.parts.domains||[]),...(previousEnv?.parts.domains||[])].map(item=>[item.name,item])).values()]:env?.parts.domains||[]).map(group=>{
              const currentDomain=env?.parts.domains.find(item=>item.name===group.id);
              const prior=previousEnv?.parts.domains.find(item=>item.name===group.id);
              const featureChanges=comparisonActive?countFeatureChanges(currentDomain?.documents||[],prior?.documents||[]):undefined;
              const currentStats=currentDomain?environmentDistributionGroups([currentDomain])[0]?.stats||[]:[];
              return {...group,stats:currentStats,color:colors[group.id],envName:activeEnv.name,domain:group.id,featureChanges};
            })} activeId={view.sectionId} onChange={name=>onDocsFocus({envName:activeEnv.name,domain:name})}/>
            <div className="doc-tabbed-panel env-domain-scroll">{activeDomain ? (comparisonActive
              ? domain && previousDomain && domain.intro.trim()===previousDomain.intro.trim()
                ? <DomainSection envName={env!.name} domain={domain}/>
                : <VersionedTextDetail currentLabel={currentVersionLabel} previousLabel={previousVersionLabel} currentText={domain?.intro ?? null} previousText={previousDomain?.intro ?? null} currentPresent={!!domain} previousPresent={!!previousDomain} entityName="Domain" contentLabel="简介"/>
              : domain ? <DomainSection envName={activeEnv.name} domain={domain}/> : null) : null}</div>
          </div>
        </div>
      </div>
      </div>
     : null}
  </div>;
}
function DomainSection({envName,domain}:{envName:string;domain:EnvDomain}) {
  return <div className="domain-section" data-env={envName} data-domain={domain.name}><div className="domain-overview-scroll"><DomainOverview markdown={domain.intro}/></div></div>;
}
export function AspectPanel({environments,previousEnvironments=EMPTY_ENVIRONMENTS,comparisonActive=false,currentVersionLabel="当前版本",previousVersionLabel="历史版本",view,onDocsFocus,openFeatures,onOpenFeaturesChange}:AspectPanelProps) {
  const env=environments.find(item=>item.name===view.activeName);
  const domain=env?.parts.domains.find(item=>item.name===view.sectionId);
  const previousEnv=previousEnvironments.find(item=>item.name===view.activeName);
  const previousDomain=previousEnv?.parts.domains.find(item=>item.name===view.sectionId);
  const activeEnv=env||previousEnv,activeDomain=domain||previousDomain;
  const docs=domain?.documents || [],previousDocs=previousDomain?.documents || [];
  const selectedPath=view.designTab.replace(/^__document__:/,"");
  const aspect=selectedPath?docs.find(doc=>doc.path===selectedPath):docs[0];
  const previousAspect=selectedPath?previousDocs.find(doc=>doc.path===selectedPath):previousDocs.find(doc=>doc.path===aspect?.path) || previousDocs[0];
  const activeAspect=aspect||previousAspect;
  const allDocs=comparisonActive?[...new Map([...docs,...previousDocs].map(item=>[item.path,item])).values()]:docs;
  const distributionDomain=activeDomain?{...activeDomain,documents:allDocs}:undefined;
  const colors=useMemo(()=>colorsForDomains([...environments,...previousEnvironments].flatMap(item=>item.parts.domains.map(domain=>domain.name))),[environments,previousEnvironments]);
  if(!activeEnv || !activeDomain)return <div className="aspect-panel"/>;
  const activeId=activeAspect?`__document__:${activeAspect.path}`:"";
  return <div className="aspect-panel" aria-label="Aspect 内容"><div className="aspect-panel__scope">
    <div className="domain-content-slot doc-tabbed" style={{"--domain-accent":colors[activeDomain.name]} as CSSProperties}>
      <DesignDistribution label="Aspect" groups={distributionDomain?aspectDistributionGroups(distributionDomain).map((group,index)=>{
        const currentDoc=docs.find(doc=>doc.path===group.id),prior=previousDocs.find(doc=>doc.path===group.id);
        const featureChanges=comparisonActive?countFeatureChanges(currentDoc?[currentDoc]:[],prior?[prior]:[]):undefined;
        return {...group,stats:currentDoc?.resolvedImplementationFileStats||[],id:`__document__:${group.id}`,color:ASPECT_COLORS[index%ASPECT_COLORS.length],envName:activeEnv.name,domain:activeDomain.name,internalFile:`__document__:${group.id}`,featureChanges};
      }):[]} activeId={activeId} onChange={internalFile=>onDocsFocus({envName:activeEnv.name,domain:activeDomain.name,internalFile})}/>
      {activeAspect ? <div className="doc-tabbed-panel domain-content-body domain-design-document" data-env={activeEnv.name} data-domain={activeDomain.name} data-internal-file={activeId} data-entity-type="Aspect">
        <div className="domain-design-desc"><DesignDescription key={activeAspect.path} reading={aspect?.reading} previousReading={previousAspect?.reading} comparisonActive={comparisonActive} currentVersionLabel={currentVersionLabel} previousVersionLabel={previousVersionLabel} openFeatures={openFeatures} onOpenFeaturesChange={onOpenFeaturesChange}/></div>
      </div> : null}
    </div>
  </div></div>;
}
