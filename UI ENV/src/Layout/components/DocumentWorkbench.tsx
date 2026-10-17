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
import {VersionComparison} from "@/Layout/components/VersionComparison";
import {FloatingPagePreview} from "@/Layout/components/FloatingPagePreview";
import type {FloatingPreviewTarget,FloatingPreviewWindow} from "@/shared/environmentRuntime";
import {useWorkbenchLayout} from "@/Layout/workspace/useWorkbenchLayout";
import {DIVIDER_SIZE_PX} from "@/Layout/layoutSettings";
import type {EnvironmentDoc} from "@/shared/bridge/appBridge";
type Props={initialProjects:string[];initialListError?:string};

function DomainAspectFrame({ containerRef, scopeKey }: { containerRef: RefObject<HTMLDivElement | null>; scopeKey: string }) {
  const [frame, setFrame] = useState<{ points: string; color: string } | null>(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const domain = container.querySelector<HTMLElement>(".env-domains-slot");
    const aspect = container.querySelector<HTMLElement>(".workbench-middle");
    const interfaceSelection = container.querySelector<HTMLElement>(".workbench-interface-list");
    let animation = 0;
    const measure = () => {
      if (!domain || !aspect || !interfaceSelection) {
        setFrame(null);
        return;
      }
      const bounds = container.getBoundingClientRect();
      const d = domain.getBoundingClientRect();
      const a = aspect.getBoundingClientRect();
      const s = interfaceSelection.getBoundingClientRect();
      if (!d.width || !d.height || !a.width || !a.height || !s.width || !s.height) {
        setFrame(null);
        return;
      }
      const left = d.left - bounds.left + 0.5;
      const top = Math.min(a.top, s.top) - bounds.top + 0.5;
      const selectionRight = s.right - bounds.left - 0.5;
      const selectionBottom = s.bottom - bounds.top - 0.5;
      const aspectLeft = a.left - bounds.left + 0.5;
      const aspectRight = a.right - bounds.left - 0.5;
      const domainTop = d.top - bounds.top + 0.5;
      const bottom = Math.min(bounds.height, Math.max(d.bottom, a.bottom) - bounds.top) - 0.5;
      const points = chamferPolygon([
        { x: aspectLeft, y: top },
        { x: selectionRight, y: top },
        { x: selectionRight, y: selectionBottom },
        { x: aspectRight, y: selectionBottom },
        { x: aspectRight, y: bottom },
        { x: left, y: bottom },
        { x: left, y: domainTop },
        { x: aspectLeft, y: domainTop },
      ], 8);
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
    if (interfaceSelection) observer.observe(interfaceSelection);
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
type Point = { x: number; y: number };

function chamferPolygon(vertices: Point[], radius: number): string {
  const unique = vertices.filter((point, index) => {
    const next = vertices[(index + 1) % vertices.length];
    return Math.hypot(next.x - point.x, next.y - point.y) > 0.01;
  });
  const corners = unique.filter((point, index) => {
    const previous = unique[(index + unique.length - 1) % unique.length];
    const next = unique[(index + 1) % unique.length];
    const cross = (point.x - previous.x) * (next.y - point.y) - (point.y - previous.y) * (next.x - point.x);
    return Math.abs(cross) > 0.01;
  });
  return corners.flatMap((point, index) => {
    const previous = corners[(index + corners.length - 1) % corners.length];
    const next = corners[(index + 1) % corners.length];
    const previousLength = Math.hypot(previous.x - point.x, previous.y - point.y);
    const nextLength = Math.hypot(next.x - point.x, next.y - point.y);
    const inset = Math.min(radius, previousLength / 2, nextLength / 2);
    return [
      { x: point.x + (previous.x - point.x) / previousLength * inset, y: point.y + (previous.y - point.y) / previousLength * inset },
      { x: point.x + (next.x - point.x) / nextLength * inset, y: point.y + (next.y - point.y) / nextLength * inset },
    ];
  }).map(point => `${point.x},${point.y}`).join(" ");
}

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
  const {resizeHorizontalDivider}=layout;
  const [floatingPreviews,setFloatingPreviews]=useState<FloatingPreviewWindow[]>([]);
  const [showVersionComparison,setShowVersionComparison]=useState(false);
  const nextPreviewId=useRef(1);
  const rootRef=useRef<HTMLDivElement>(null),mainSplitRef=useRef<HTMLDivElement>(null);
  useContextFocus(rootRef,workspace.focus);useDocumentScrollEdges(rootRef);
  const moveDivider=useCallback((index:0|1)=>(event:ReactPointerEvent)=>{
    const box=mainSplitRef.current?.getBoundingClientRect();
    if(!box || box.width<=DIVIDER_SIZE_PX*2)return;
    const availableWidth=box.width-DIVIDER_SIZE_PX*2;
    const targetRatio=(event.clientX-box.left-(index+.5)*DIVIDER_SIZE_PX)/availableWidth;
    resizeHorizontalDivider(index,targetRatio,box.width);
  },[resizeHorizontalDivider]);
  const payload=workspace.project;
  const scopedEnvironments=payload?.environments.filter((item:EnvironmentDoc)=>item.scope===workspace.workbenchView) || [];
  const view=workspace.documentView;
  const env=scopedEnvironments.find(item=>item.name===view.activeName);
  const domain=env?.parts.domains.find(item=>item.name===view.sectionId);
  const aspect=domain?.documents?.find(item=>`__document__:${item.path}`===view.designTab) || domain?.documents?.[0];
  const iface=domain?.interfaces.find(item=>item.sig===view.ifaceSig);
  const documentErrors=payload?.errors || [],documentWarnings=payload?.warnings || [];
  const floatingPreviewCounts=floatingPreviews.reduce<Record<string,number>>((counts,preview)=>{counts[preview.environmentName]=(counts[preview.environmentName]||0)+1;return counts;},{});
  const openFloatingPreview=(target:FloatingPreviewTarget)=>setFloatingPreviews(current=>[...current,{...target,id:nextPreviewId.current++,minimized:false}]);
  const closeFloatingPreview=(id:number)=>setFloatingPreviews(current=>current.filter(preview=>preview.id!==id));
  const minimizeFloatingPreview=(id:number)=>setFloatingPreviews(current=>current.map(preview=>preview.id===id?{...preview,minimized:true}:preview));
  const activateFloatingPreview=(id:number)=>setFloatingPreviews(current=>{const selected=current.find(preview=>preview.id===id);return selected?[...current.filter(preview=>preview.id!==id),{...selected,minimized:false}]:current;});
  const minimizedPreviews=floatingPreviews.filter(preview=>preview.minimized).map((preview,index,items)=>({id:preview.id,environmentName:preview.environmentName,label:`${preview.environmentName}${items.filter(item=>item.environmentName===preview.environmentName).length>1?` · ${items.filter(item=>item.environmentName===preview.environmentName).findIndex(item=>item.id===preview.id)+1}`:""}`}));
  if(!workspace.viewReady){return <div ref={rootRef} className="workbench-root"><p className="workbench-empty">初始化中…</p></div>;}
  return <div ref={rootRef} className={`workbench-root${workspace.workbenchView==="demo" ? " workbench-demo-theme" : ""}`}>
    <div className="workbench-split" ref={mainSplitRef} style={{gridTemplateColumns:`minmax(0,${layout.paneWidths[0]}fr) ${DIVIDER_SIZE_PX}px minmax(0,${layout.paneWidths[1]}fr) ${DIVIDER_SIZE_PX}px minmax(0,${layout.paneWidths[2]}fr)`}}>
        <section className="workbench-card workbench-left" aria-label="Environment 和 Domain 内容">
          <header className="workbench-toolbar" aria-label="Environment 项目工具栏">
            <ProjectDockBar projects={initialProjects} selected={workspace.selected} loading={workspace.loading} listError={initialListError} onSelect={name=>{setShowVersionComparison(false);void workspace.requestProjectSnapshot(name);}}/>
            {workspace.selected ? <button type="button" className="workbench-refresh" onClick={()=>{setShowVersionComparison(false);void workspace.requestProjectSnapshot(workspace.selected);}}>刷新</button> : null}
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
            {payload?.projectVersionLabel ? <button type="button" className="workbench-version-badge" onClick={()=>setShowVersionComparison(true)}>{payload.projectVersionLabel}</button> : null}
          </header>
          {workspace.error ? <p role="alert" className="workbench-error">{workspace.error}</p> : null}
          {scopedEnvironments.length === 0
            ? <main className="workbench-panel docs-workspace"><p className="workbench-empty">当前没有 scope={workspace.workbenchView} 的 Environment 文档{workspace.workbenchView==="demo" ? "（Demo 模式）" : ""}</p></main>
            : <main className="workbench-panel docs-workspace"><EnvironmentPanel environments={scopedEnvironments} view={view} onDocsFocus={workspace.setDocsFocus} floatingPreviewCounts={floatingPreviewCounts} onOpenFloatingPreview={openFloatingPreview}/></main>
          }
        </section>
        <WorkbenchDivider className="workbench-v-splitter workbench-document-splitter" orientation="vertical" label="拖动调整 Environment/Domain 与 Aspect 宽度" min={0} max={1} value={layout.paneWidths[0]} onValueChange={value=>resizeHorizontalDivider(0,value,mainSplitRef.current?.getBoundingClientRect().width||0)} onPointerDown={layout.beginDrag} onPointerMove={moveDivider(0)} onPointerUp={layout.endDrag} onPointerCancel={layout.endDrag}/>
        <section className="workbench-card workbench-middle" aria-label="Aspect 内容"><main className="workbench-panel docs-workspace"><AspectPanel environments={scopedEnvironments} view={view} onDocsFocus={workspace.setDocsFocus}/></main></section>
      <WorkbenchDivider className="workbench-v-splitter" orientation="vertical" label="拖动调整结构与接口宽度" min={0} max={1} value={layout.paneWidths[0]+layout.paneWidths[1]} onValueChange={value=>resizeHorizontalDivider(1,value,mainSplitRef.current?.getBoundingClientRect().width||0)} onPointerDown={layout.beginDrag} onPointerMove={moveDivider(1)} onPointerUp={layout.endDrag} onPointerCancel={layout.endDrag}/>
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
      <DomainAspectFrame containerRef={mainSplitRef} scopeKey={`${payload?.name}:${workspace.workbenchView}:${view.activeName}:${view.sectionId}`}/>
    </div>
    <FloatingPagePreview windows={floatingPreviews} onClose={closeFloatingPreview} onMinimize={minimizeFloatingPreview} onActivate={activateFloatingPreview}/>
    <WarningFloat warnings={workspace.workbenchView === "main" ? documentWarnings : []} minimizedPreviews={minimizedPreviews} onRestore={activateFloatingPreview}/>
    {showVersionComparison && payload && workspace.selected ? <VersionComparison key={workspace.selected} projectId={workspace.selected} currentProject={payload} onClose={()=>setShowVersionComparison(false)}/> : null}
  </div>;
}
