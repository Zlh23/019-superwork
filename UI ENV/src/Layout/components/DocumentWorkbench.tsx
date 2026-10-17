"use client";
import {useCallback,useLayoutEffect,useRef,useState,type RefObject,type KeyboardEvent as ReactKeyboardEvent,type PointerEvent as ReactPointerEvent} from "react";
import {useContextController} from "@/Context/useContextController";
import {useContextFocus} from "@/Context/useContextFocus";
import {useDocumentScrollEdges} from "@/Documents/useDocumentScrollEdges";
import {EnvironmentPanel,AspectPanel} from "@/Documents/components/EnvironmentPanel";
import {InterfaceExplanation} from "@/Documents/components/InterfaceExplanation";
import {buildSourceTree,SourceTree} from "@/Documents/components/SourceTree";
import {ProjectDockBar} from "@/Context/ProjectDockBar";
import {WarningFloat} from "@/Layout/components/WarningFloat";
import {useWorkbenchLayout} from "@/Layout/workspace/useWorkbenchLayout";
import {MAIN_SPLIT_MIN,MAIN_SPLIT_MAX,DOCUMENT_SPLIT_MIN,DOCUMENT_SPLIT_MAX,DIVIDER_SIZE_PX,splitRatioFromDividerCenter} from "@/Layout/layoutSettings";
import type {EnvironmentDoc} from "@/shared/bridge/appBridge";
type Props={initialProjects:string[];initialListError?:string};

function DomainAspectFrame({ containerRef, scopeKey }: { containerRef: RefObject<HTMLDivElement | null>; scopeKey: string }) {
  const [frame, setFrame] = useState<{ points: string; color: string } | null>(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const domain = container.querySelector<HTMLElement>(".env-domains-slot");
    const aspect = container.querySelector<HTMLElement>(".workbench-middle");
    let animation = 0;
    const measure = () => {
      if (!domain || !aspect) {
        setFrame(null);
        return;
      }
      const bounds = container.getBoundingClientRect();
      const d = domain.getBoundingClientRect();
      const a = aspect.getBoundingClientRect();
      if (!d.width || !d.height || !a.width || !a.height) {
        setFrame(null);
        return;
      }
      const left = d.left - bounds.left + 0.5;
      const top = a.top - bounds.top + 0.5;
      const right = a.right - bounds.left - 0.5;
      const bottom = Math.min(bounds.height, Math.max(d.bottom, a.bottom) - bounds.top) - 0.5;
      const elbowX = a.left - bounds.left + 0.5;
      const elbowY = d.top - bounds.top + 0.5;
      const cut = Math.max(0, Math.min(10, (right - elbowX) / 4, (elbowY - top) / 4, (bottom - elbowY) / 4));
      const points = [
        [elbowX + cut, top], [right - cut, top], [right, top + cut],
        [right, bottom - cut], [right - cut, bottom], [left + cut, bottom],
        [left, bottom - cut], [left, elbowY], [elbowX, elbowY], [elbowX, top + cut],
      ].map(point => point.join(",")).join(" ");
      const color = getComputedStyle(domain).getPropertyValue("--domain-accent").trim() || "#59677a";
      setFrame(current => current?.points === points && current.color === color ? current : { points, color });
    };
    const scheduleMeasure = () => {
      cancelAnimationFrame(animation);
      animation = requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(scheduleMeasure);
    observer.observe(container);
    if (domain) observer.observe(domain);
    if (aspect) observer.observe(aspect);
    scheduleMeasure();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(animation);
    };
  }, [containerRef, scopeKey]);

  return frame ? <svg className="domain-aspect-frame" aria-hidden="true">
    <polygon points={frame.points} fill="none" stroke={frame.color} strokeWidth="1" strokeLinejoin="miter" />
  </svg> : null;
}

type DividerOrientation = "vertical" | "horizontal";
type WorkbenchDividerProps = {
  className: string;
  orientation: DividerOrientation;
  label: string;
  min: number;
  max: number;
  value: number;
  onValueChange: (value: number) => void;
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLDivElement>) => void;
  onPointerCancel: (event: ReactPointerEvent<HTMLDivElement>) => void;
};

export function WorkbenchDivider({
  className,
  orientation,
  label,
  min,
  max,
  value,
  onValueChange,
  ...pointerHandlers
}: WorkbenchDividerProps) {
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const negative = orientation === "vertical" ? "ArrowLeft" : "ArrowUp";
    const positive = orientation === "vertical" ? "ArrowRight" : "ArrowDown";
    let next: number | null = null;
    if (event.key === "Home") next = min;
    else if (event.key === "End") next = max;
    else if (event.key === negative) next = Math.max(min, value - 0.02);
    else if (event.key === positive) next = Math.min(max, value + 0.02);
    if (next === null) return;
    event.preventDefault();
    onValueChange(next);
  };

  return <div
    className={className}
    role="separator"
    aria-orientation={orientation}
    aria-valuemin={Math.round(min * 100)}
    aria-valuemax={Math.round(max * 100)}
    aria-valuenow={Math.round(value * 100)}
    aria-label={label}
    tabIndex={0}
    onKeyDown={onKeyDown}
    {...pointerHandlers}
  />;
}

export function DocumentWorkbench({initialProjects,initialListError=""}:Props) {
  const workspace=useContextController(initialProjects);
  const layout=useWorkbenchLayout();
  const rootRef=useRef<HTMLDivElement>(null),mainSplitRef=useRef<HTMLDivElement>(null),documentSplitRef=useRef<HTMLDivElement>(null);
  useContextFocus(rootRef,workspace.focus);useDocumentScrollEdges(rootRef);
  const move=useCallback((event:ReactPointerEvent)=>{
    const edge=layout.draggingRef.current;if(!edge)return;
    const box=(edge==="main"?mainSplitRef:documentSplitRef).current?.getBoundingClientRect();
    if(!box || box.width<=DIVIDER_SIZE_PX)return;
    const ratio=splitRatioFromDividerCenter(event.clientX-box.left,box.width);
    if(edge==="main")layout.setMainSplit(ratio);else layout.setDocumentSplit(ratio);
  },[layout]);
  const payload=workspace.project;
  const scopedEnvironments=payload?.environments.filter((item:EnvironmentDoc)=>item.scope===workspace.workbenchView) || [];
  const view=workspace.documentView;
  const env=scopedEnvironments.find(item=>item.name===view.activeName);
  const domain=env?.parts.domains.find(item=>item.name===view.sectionId);
  const aspect=domain?.documents?.find(item=>`__document__:${item.path}`===view.designTab) || domain?.documents?.[0];
  const iface=domain?.interfaces.find(item=>item.sig===view.ifaceSig);
  const documentErrors=payload?.errors || [],documentWarnings=payload?.warnings || [];
  if(!workspace.viewReady){return <div ref={rootRef} className="workbench-root"><p className="workbench-empty">初始化中…</p></div>;}
  return <div ref={rootRef} className={`workbench-root${workspace.workbenchView==="demo" ? " workbench-demo-theme" : ""}`}>
    <div className="workbench-split" ref={mainSplitRef} style={{gridTemplateColumns:`minmax(0,${layout.mainSplit}fr) ${DIVIDER_SIZE_PX}px minmax(0,${1-layout.mainSplit}fr)`}}>
      <div className="workbench-documents" ref={documentSplitRef} style={{gridTemplateColumns:`minmax(0,${layout.documentSplit}fr) ${DIVIDER_SIZE_PX}px minmax(0,${1-layout.documentSplit}fr)`}}>
        <section className="workbench-card workbench-left" aria-label="Environment 和 Domain 内容">
          <header className="workbench-toolbar" aria-label="Environment 项目工具栏">
            <ProjectDockBar projects={initialProjects} selected={workspace.selected} loading={workspace.loading} listError={initialListError} onSelect={name=>void workspace.requestProjectSnapshot(name)}/>
            {workspace.selected ? <button type="button" className="workbench-refresh" onClick={()=>void workspace.requestProjectSnapshot(workspace.selected)}>刷新</button> : null}
            <div className="workbench-view-toggle" role="group" aria-label="切换显示模式">
              <button
                type="button"
                className={`workbench-view-btn${workspace.workbenchView==="main" ? " is-active" : ""}`}
                aria-pressed={workspace.workbenchView==="main"}
                onClick={()=>workspace.setWorkbenchView("main")}
              >Main</button>
              <button
                type="button"
                className={`workbench-view-btn${workspace.workbenchView==="demo" ? " is-active" : ""}`}
                aria-pressed={workspace.workbenchView==="demo"}
                onClick={()=>{ if(workspace.workbenchView==="demo"){workspace.setWorkbenchView("main");}else{workspace.setWorkbenchView("demo");} }}
              >Demo</button>
            </div>
            {documentErrors.length ? <details className="workbench-diagnostics">
              <summary><span>{documentErrors.length} 个错误</span></summary>
              <ul>
                {documentErrors.map((error,index)=><li className="workbench-diagnostic-error" key={`error:${index}`}>错误：{error}</li>)}
              </ul>
            </details> : null}
            {payload?.projectVersionLabel ? <strong className="workbench-project-version">{payload.projectVersionLabel}</strong> : null}
          </header>
          {workspace.error ? <p role="alert" className="workbench-error">{workspace.error}</p> : null}
          {scopedEnvironments.length === 0
            ? <main className="workbench-panel docs-workspace"><p className="workbench-empty">当前没有 scope={workspace.workbenchView} 的 Environment 文档{workspace.workbenchView==="demo" ? "（Demo 模式）" : ""}</p></main>
            : <main className="workbench-panel docs-workspace"><EnvironmentPanel environments={scopedEnvironments} view={view} onDocsFocus={workspace.setDocsFocus}/></main>
          }
        </section>
        <WorkbenchDivider className="workbench-v-splitter workbench-document-splitter" orientation="vertical" label="拖动调整 Environment/Domain 与 Aspect 宽度" min={DOCUMENT_SPLIT_MIN} max={DOCUMENT_SPLIT_MAX} value={layout.documentSplit} onValueChange={layout.setDocumentSplit} onPointerDown={event=>layout.beginDrag("documents",event)} onPointerMove={move} onPointerUp={layout.endDrag} onPointerCancel={layout.endDrag}/>
        <section className="workbench-card workbench-middle" aria-label="Aspect 内容"><main className="workbench-panel docs-workspace"><AspectPanel environments={scopedEnvironments} view={view} onDocsFocus={workspace.setDocsFocus}/></main></section>
        <DomainAspectFrame containerRef={documentSplitRef} scopeKey={`${payload?.name}:${workspace.workbenchView}:${view.activeName}:${view.sectionId}`}/>
      </div>
      <WorkbenchDivider className="workbench-v-splitter" orientation="vertical" label="拖动调整结构与接口宽度" min={MAIN_SPLIT_MIN} max={MAIN_SPLIT_MAX} value={layout.mainSplit} onValueChange={layout.setMainSplit} onPointerDown={event=>layout.beginDrag("main",event)} onPointerMove={move} onPointerUp={layout.endDrag} onPointerCancel={layout.endDrag}/>
        <section className="workbench-card workbench-interface" aria-label="接口">
          {aspect && env && domain ? <>
            <div className="workbench-interface-navigation">
              <nav className="workbench-interface-list" aria-label="接口列表"><span className="domain-design-pane-label">接口</span>
                <ul className="domain-design-interface-list__items">{aspect.implementedInterfaces.map(sig=><li key={sig}><button type="button" className={`design-method-list-item${sig===iface?.sig?" is-active":""}`} aria-current={sig===iface?.sig?"true":undefined} onClick={()=>workspace.setDocsFocus({envName:env.name,domain:domain.name,internalFile:`__document__:${aspect.path}`,interface:sig})}>{sig}</button></li>)}</ul>
              </nav>
              <aside className="workbench-interface-source" aria-label="源码"><span className="domain-design-pane-label">源码</span><SourceTree node={buildSourceTree(aspect.resolvedImplementationFiles || [], new Map((aspect.resolvedImplementationFileStats || []).map(item=>[item.path,item.lineCount])))} maxLines={Math.max(0,...(aspect.resolvedImplementationFileStats || []).map(s=>s.lineCount))}/></aside>
            </div>
            {iface ? <section className="workbench-interface-reading">
              <div className="workbench-interface-pseudocode docs-workspace" role="tabpanel" aria-label="接口伪代码"><InterfaceExplanation iface={iface}/></div>
            </section> : <p className="workbench-empty">选择接口查看内容</p>}
          </> : <p className="workbench-empty">选择 Aspect 查看内容</p>}
        </section>
    </div>
    {workspace.workbenchView === "main" ? <WarningFloat warnings={documentWarnings}/> : null}
  </div>;
}