"use client";
import {useCallback,useMemo,useRef,type CSSProperties,type PointerEvent as ReactPointerEvent} from "react";
import type {EnvironmentDoc,EnvDomain} from "@/shared/bridge/appBridge";
import type {DocumentNavigation} from "@/Context/documentNavigation";
import type {FocusInput} from "@/Context/model";
import {colorsForDomains} from "@/shared/domainColors";
import {displayEnvName} from "@/shared/environmentDisplay";
import {useDocsPanelLayout} from "@/Documents/useDocsPanelLayout";
import {ENV_SPLIT_MIN,ENV_SPLIT_MAX} from "@/Layout/layoutSettings";
import {EnvironmentIntro,DomainOverview} from "./OverviewSectionsView";
import {DesignDistribution,aspectDistributionGroups,environmentDistributionGroups,projectDistributionGroups,ASPECT_COLORS} from "./DomainDesignDistribution";
import {DesignDescription} from "./DesignDescription";
import type {FloatingPreviewTarget} from "@/shared/environmentRuntime";
type EnvironmentPanelProps={environments:EnvironmentDoc[];view:DocumentNavigation;onDocsFocus:(target:FocusInput)=>void;floatingPreviewCounts:Record<string,number>;onOpenFloatingPreview:(target:FloatingPreviewTarget)=>void};
type AspectPanelProps={environments:EnvironmentDoc[];view:DocumentNavigation;onDocsFocus:(target:FocusInput)=>void};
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
export function EnvironmentPanel({environments,view,onDocsFocus,floatingPreviewCounts,onOpenFloatingPreview}:EnvironmentPanelProps) {
  const env=environments.find(item=>item.name===view.activeName);
  const domain=env?.parts.domains.find(item=>item.name===view.sectionId);
  const colors=useMemo(()=>colorsForDomains(environments.flatMap(item=>item.parts.domains.map(domain=>domain.name))),[environments]);
  const {envSplit,setEnvSplit}=useDocsPanelLayout();const {ref:stackRef,handlers:splitHandlers}=usePanelSplit(setEnvSplit);
  return <div className="env-panel doc-tabbed flex min-h-0 flex-col overflow-hidden">
    <DesignDistribution label="Environment" groups={projectDistributionGroups(environments).map(group=>({...group,title:displayEnvName(group.title),envName:group.id}))} activeId={view.activeName} onChange={envName=>onDocsFocus({envName})}/>
    {env ?
      <div className="doc-tabbed-panel panel-content-grid is-document env-body" style={{"--domain-accent":colors[domain?.name || ""]} as CSSProperties}>
        <div className="env-body-stack panel-main-scroll"><div className="env-split-stack" ref={stackRef}>
          <div className="env-overview-slot" style={{flexBasis:`${envSplit*100}%`}}><div className="env-overview-scroll"><EnvironmentIntro key={env.name} environmentName={env.name} markdown={env.parts.intro} floatingPreviewCount={floatingPreviewCounts[env.name] || 0} onOpenFloatingPreview={onOpenFloatingPreview}/></div></div>
          <PanelSplit label="拖动调整 Environment 与 Domain 高度" min={ENV_SPLIT_MIN} max={ENV_SPLIT_MAX} value={envSplit} onChange={setEnvSplit} handlers={splitHandlers}/>
          <div className="env-domains-slot doc-tabbed">
            <DesignDistribution label="Domain" groups={environmentDistributionGroups(env.parts.domains).map(group=>({...group,color:colors[group.id],envName:env.name,domain:group.id}))} activeId={view.sectionId} onChange={name=>onDocsFocus({envName:env.name,domain:name})}/>
            <div className="doc-tabbed-panel env-domain-scroll">{domain ? <DomainSection envName={env.name} domain={domain}/> : null}</div>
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
export function AspectPanel({environments,view,onDocsFocus}:AspectPanelProps) {
  const env=environments.find(item=>item.name===view.activeName);
  const domain=env?.parts.domains.find(item=>item.name===view.sectionId);
  const docs=domain?.documents || [];
  const aspect=docs.find(doc=>`__document__:${doc.path}`===view.designTab) || docs[0];
  const colors=useMemo(()=>colorsForDomains(environments.flatMap(item=>item.parts.domains.map(domain=>domain.name))),[environments]);
  if(!env || !domain)return <div className="aspect-panel"/>;
  const activeId=aspect?`__document__:${aspect.path}`:"";
  return <div className="aspect-panel" aria-label="Aspect 内容"><div className="aspect-panel__scope">
    <div className="domain-content-slot doc-tabbed" style={{"--domain-accent":colors[domain.name]} as CSSProperties}>
      <DesignDistribution label="Aspect" groups={aspectDistributionGroups(domain).map((group,index)=>({...group,id:`__document__:${group.id}`,color:ASPECT_COLORS[index%ASPECT_COLORS.length],envName:env.name,domain:domain.name,internalFile:`__document__:${group.id}`}))} activeId={activeId} onChange={internalFile=>onDocsFocus({envName:env.name,domain:domain.name,internalFile})}/>
      {aspect ? <div className="doc-tabbed-panel domain-content-body domain-design-document" data-env={env.name} data-domain={domain.name} data-internal-file={activeId} data-entity-type="Aspect">
        <div className="domain-design-desc"><DesignDescription key={aspect.path} reading={aspect.reading}/></div>
      </div> : null}
    </div>
  </div></div>;
}
