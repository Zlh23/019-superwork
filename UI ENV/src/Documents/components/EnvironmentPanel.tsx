"use client";
import {useCallback,useMemo,useRef,type CSSProperties,type PointerEvent as ReactPointerEvent} from "react";
import type {EnvironmentDoc,EnvDomain,DomainInterface} from "@/shared/bridge/appBridge";
import type {DocumentNavigation} from "@/Context/documentNavigation";
import type {FocusInput} from "@/Context/model";
import {colorsForDomains} from "@/shared/domainColors";
import {displayEnvName} from "@/shared/environmentDisplay";
import {useDocsPanelLayout} from "@/Documents/useDocsPanelLayout";
import {ENV_SPLIT_MIN,ENV_SPLIT_MAX,DESIGN_SPLIT_MIN,DESIGN_SPLIT_MAX} from "@/Layout/layoutSettings";
import {EnvironmentIntro,DomainOverview} from "./OverviewSectionsView";
import {TypeHoverProvider,TypeHoverScope} from "./TypeHover";
import {DomainColorProvider} from "./TypeRichText";
import {DesignDistribution,aspectDistributionGroups,environmentDistributionGroups,projectDistributionGroups,ASPECT_COLORS} from "./DomainDesignDistribution";
import {DesignDescription} from "./DesignDescription";
import {buildSourceTree,SourceTree,SourceChangeList} from "./SourceTree";
export type {EnvironmentDoc,EnvDomain,DomainInterface};
type Props={environments:EnvironmentDoc[];view:DocumentNavigation;onDocsFocus:(target:FocusInput)=>void};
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
export function EnvironmentPanel({environments,view,onDocsFocus}:Props) {
  const env=environments.find(item=>item.name===view.activeName);
  const domain=env?.parts.domains.find(item=>item.name===view.sectionId);
  const colors=useMemo(()=>colorsForDomains(environments.flatMap(item=>item.parts.domains.map(domain=>domain.name))),[environments]);
  const {envSplit,setEnvSplit}=useDocsPanelLayout();const {ref:stackRef,handlers:splitHandlers}=usePanelSplit(setEnvSplit);
  return <div className="env-panel doc-tabbed flex min-h-0 flex-col overflow-hidden">
    <DesignDistribution label="Environment" groups={projectDistributionGroups(environments).map(group=>({...group,title:displayEnvName(group.title),envName:group.id}))} activeId={view.activeName} onChange={envName=>onDocsFocus({envName})}/>
    {env ? <DomainColorProvider colors={colors}><TypeHoverProvider catalog={env.types || {}} envName={env.name}>
      <div className="doc-tabbed-panel panel-content-grid is-document env-body" style={{"--domain-accent":colors[domain?.name || ""]} as CSSProperties}>
        <TypeHoverScope className="env-body-stack panel-main-scroll"><div className="env-split-stack" ref={stackRef}>
          <div className="env-overview-slot" style={{flexBasis:`${envSplit*100}%`}}><div className="env-overview-scroll"><EnvironmentIntro key={env.name} markdown={env.parts.intro}/></div></div>
          <PanelSplit label="拖动调整 Environment 与 Domain 高度" min={ENV_SPLIT_MIN} max={ENV_SPLIT_MAX} value={envSplit} onChange={setEnvSplit} handlers={splitHandlers}/>
          <div className="env-domains-slot doc-tabbed">
            <DesignDistribution label="Domain" groups={environmentDistributionGroups(env.parts.domains).map(group=>({...group,color:colors[group.id],envName:env.name,domain:group.id}))} activeId={view.sectionId} onChange={name=>onDocsFocus({envName:env.name,domain:name})}/>
            <div className="doc-tabbed-panel env-domain-scroll">{domain ? <DomainSection envName={env.name} domain={domain}/> : null}</div>
          </div>
        </div></TypeHoverScope>
      </div>
    </TypeHoverProvider></DomainColorProvider> : null}
  </div>;
}
export function DomainSection({envName,domain}:{envName:string;domain:EnvDomain}) {
  return <div className="domain-section" data-env={envName} data-domain={domain.name}><div className="domain-overview-scroll"><DomainOverview markdown={domain.intro}/></div></div>;
}
export function AspectPanel({environments,view,onDocsFocus}:Props) {
  const env=environments.find(item=>item.name===view.activeName);
  const domain=env?.parts.domains.find(item=>item.name===view.sectionId);
  const docs=domain?.documents || [];
  const aspect=docs.find(doc=>`__document__:${doc.id}`===view.designTab) || docs[0];
  const colors=useMemo(()=>colorsForDomains(environments.flatMap(item=>item.parts.domains.map(domain=>domain.name))),[environments]);
  const {designSplit,setDesignSplit}=useDocsPanelLayout();const {ref:stackRef,handlers:splitHandlers}=usePanelSplit(setDesignSplit);
  const files=[...new Set([...(aspect?.resolvedImplementationFiles || []),...(aspect?.sourceClaims || []).map(claim=>claim.path)])];
  const counts=new Map((aspect?.resolvedImplementationFileStats || []).map(item=>[item.path,item.lineCount]));
  const tree=buildSourceTree(files,counts,aspect?.sourceClaims || [],aspect?.sourceChanges || []);
  if(!env || !domain)return <div className="aspect-panel"/>;
  const activeId=aspect?`__document__:${aspect.id}`:"";
  const selectedIface=aspect?.implementedInterfaces.includes(view.ifaceSig)?view.ifaceSig:aspect?.implementedInterfaces[0];
  return <div className="aspect-panel" aria-label="Aspect 内容"><DomainColorProvider colors={colors}><TypeHoverProvider catalog={env.types || {}} envName={env.name}><TypeHoverScope className="aspect-panel__scope">
    <div className="domain-content-slot doc-tabbed" style={{"--domain-accent":colors[domain.name]} as CSSProperties}>
      <DesignDistribution label="Aspect" groups={aspectDistributionGroups(domain).map((group,index)=>({...group,id:`__document__:${group.id}`,color:ASPECT_COLORS[index%ASPECT_COLORS.length],envName:env.name,domain:domain.name,internalFile:`__document__:${group.id}`}))} activeId={activeId} onChange={internalFile=>onDocsFocus({envName:env.name,domain:domain.name,internalFile})}/>
      {aspect ? <div className="doc-tabbed-panel domain-content-body domain-design-document" ref={stackRef} data-env={env.name} data-domain={domain.name} data-internal-file={activeId} data-entity-type="Aspect">
        <div className="domain-design-desc" style={{flex:`0 0 ${designSplit*100}%`}}><DesignDescription key={`${env.name}:${domain.name}:${aspect.id}`} reading={aspect.reading}/></div>
        <PanelSplit label="拖动调整 Feature 与源码接口高度" min={DESIGN_SPLIT_MIN} max={DESIGN_SPLIT_MAX} value={designSplit} onChange={setDesignSplit} handlers={splitHandlers}/>
        <div className="domain-design-methods">
          <aside className="domain-design-source-list" aria-label="源码"><span className="domain-design-pane-label">源码</span><SourceTree node={tree} maxLines={Math.max(0,...counts.values())}/><SourceChangeList changes={aspect.sourceChanges || []} errors={aspect.sourceChangeErrors}/></aside>
          <nav className="domain-design-interface-pane domain-design-interface-list" aria-label="接口列表"><span className="domain-design-pane-label">接口</span>
            <ul className="domain-design-interface-list__items">{aspect.implementedInterfaces.map(sig=><li key={sig}><button type="button" className={`design-method-list-item${selectedIface===sig?" is-active":""}`} aria-current={selectedIface===sig?"true":undefined} onClick={()=>onDocsFocus({envName:env.name,domain:domain.name,internalFile:activeId,interface:sig})}>{sig}</button></li>)}</ul>
          </nav>
        </div>
      </div> : null}
    </div>
  </TypeHoverScope></TypeHoverProvider></DomainColorProvider></div>;
}
