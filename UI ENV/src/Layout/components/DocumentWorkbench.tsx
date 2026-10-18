"use client";
import {useCallback,useEffect,useLayoutEffect,useRef,useState,type RefObject,type KeyboardEvent as ReactKeyboardEvent,type PointerEvent as ReactPointerEvent} from "react";
import {useContextController} from "@/Context/useContextController";
import type {FocusInput} from "@/Context/model";
import {useContextFocus} from "@/Context/useContextFocus";
import {useDocumentScrollEdges} from "@/Documents/useDocumentScrollEdges";
import {EnvironmentPanel,AspectPanel} from "@/Documents/components/EnvironmentPanel";
import {readFeatureFocus,writeFeatureFocus,type FeatureFocus} from "@/Context/featureFocus";
import {InterfaceContractCard,InterfaceExplanation} from "@/Documents/components/InterfaceExplanation";
import {buildSourceTree,SourceTree} from "@/Documents/components/SourceTree";
import {ProjectDockBar} from "@/Context/ProjectDockBar";
import {WarningFloat} from "@/Layout/components/WarningFloat";
import {VersionComparison, type DemoComparisonDTO} from "@/Layout/components/VersionComparison";
import {VersionedDetail} from "@/Layout/components/VersionedDetail";
import {SourceDiff, type SourceDiffState} from "@/Layout/components/SourceDiff";
import {focusToken} from "@/Context/focusToken";
import type {HistoricalProjectSnapshotDTO} from "@/shared/bridge/appBridge";
import {FloatingPagePreview} from "@/Layout/components/FloatingPagePreview";
import type {FloatingPreviewTarget,FloatingPreviewWindow} from "@/shared/environmentRuntime";
import {useWorkbenchLayout} from "@/Layout/workspace/useWorkbenchLayout";
import {DIVIDER_SIZE_PX,readPersistedLayout,writePersistedLayout} from "@/Layout/layoutSettings";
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
  const [openFeatures,setOpenFeatures]=useState<FeatureFocus[]>([]);
  const [showVersionComparison,setShowVersionComparison]=useState(false);
  const [comparisonTag,setComparisonTag]=useState("");
  const [demoComparisonTag,setDemoComparisonTag]=useState("");
  const [historyProject,setHistoryProject]=useState<HistoricalProjectSnapshotDTO|null>(null);
  const [demoComparison,setDemoComparison]=useState<DemoComparisonDTO|null>(null);
  const [comparisonFocus,setComparisonFocus]=useState<FocusInput|null>(null);
  const [interfaceSplitRatio,setInterfaceSplitRatio]=useState(0.42);
  const [interfaceHeightRatio,setInterfaceHeightRatio]=useState(0.22);
  const [compareInterfaceSelection,setCompareInterfaceSelection]=useState<{focusKey:string;signature:string}|null>(null);
  const [compareInterfaceId,setCompareInterfaceId]=useState("");
  const [selectedSourceId,setSelectedSourceId]=useState("");
  const nextPreviewId=useRef(1);
  const rootRef=useRef<HTMLDivElement>(null),mainSplitRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const tag=new URL(window.location.href).searchParams.get("compareTag") || "";
    const url=new URL(window.location.href);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Rehydrate the initial Focus from the browser URL after hydration.
    setCompareInterfaceId(url.searchParams.get("iface") || "");
    setSelectedSourceId(url.searchParams.get("source") || "");
    let changedUrl=false;
    if(url.searchParams.has("demoFrom")){url.searchParams.delete("demoFrom");changedUrl=true;}
    if(url.searchParams.has("demoTo")){url.searchParams.delete("demoTo");changedUrl=true;}
    if(changedUrl)window.history.replaceState(null,"",url.pathname+url.search);
    if(tag){
      setComparisonTag(tag);
      setShowVersionComparison(true);
    }
    const demoTag=url.searchParams.get("demoCompareTag") || "";
    if(demoTag){
      setDemoComparisonTag(demoTag);
      if(url.searchParams.get("view")==="demo")setShowVersionComparison(true);
    }
  },[]);
  useEffect(()=>{
    const saved=readPersistedLayout();
    if(saved){
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setInterfaceSplitRatio(saved.interfaceSplit);
      setInterfaceHeightRatio(saved.interfaceHeight);
    }
  },[]);
  useEffect(()=>{
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Feature expansion is external URL state on initial load.
    setOpenFeatures(readFeatureFocus(window.location.search));
  },[]);
  const setFeatureFocusInUrl=useCallback((features:FeatureFocus[])=>{
    setOpenFeatures(features);
    const url=new URL(window.location.href);
    writeFeatureFocus(url,features);
    window.history.replaceState(null,"",url.pathname+url.search);
  },[]);
  const setComparisonTagInUrl=useCallback((tag:string)=>{
    const url=new URL(window.location.href);
    if(tag)url.searchParams.set("compareTag",tag);else url.searchParams.delete("compareTag");
    window.history.replaceState(null,"",url.pathname+url.search);
    setComparisonTag(tag);
  },[]);
  const setDemoComparisonTagInUrl=useCallback((tag:string)=>{
    const url=new URL(window.location.href);
    if(tag)url.searchParams.set("demoCompareTag",tag);else url.searchParams.delete("demoCompareTag");
    window.history.replaceState(null,"",url.pathname+url.search);
    setDemoComparisonTag(tag);
  },[]);
  const resetComparisonState=useCallback(()=>{
    setShowVersionComparison(false);
    setComparisonTagInUrl("");
    setDemoComparisonTagInUrl("");
    setHistoryProject(null);
    setDemoComparison(null);
    setComparisonFocus(null);
    setCompareInterfaceSelection(null);
    setCompareInterfaceId("");
    setSelectedSourceId("");
    const url=new URL(window.location.href);url.searchParams.delete("iface");url.searchParams.delete("source");window.history.replaceState(null,"",url.pathname+url.search);
  },[setComparisonTagInUrl,setDemoComparisonTagInUrl]);
  const handleHistoryProjectChange=useCallback((project:HistoricalProjectSnapshotDTO|null)=>{
    setHistoryProject(project);
    if(!project)setCompareInterfaceSelection(null);
  },[]);
  const handleDemoComparisonChange=useCallback((comparison:DemoComparisonDTO|null)=>setDemoComparison(comparison),[]);
  const handleInterfaceSplitResize=useCallback((value:number)=>{
    const next=Math.min(Math.max(value,0.22),0.78);
    setInterfaceSplitRatio(next);
    writePersistedLayout({interfaceSplit:next});
  },[]);
  const handleInterfaceHeightResize=useCallback((value:number)=>{
    const next=Math.min(Math.max(value,0.18),0.62);
    setInterfaceHeightRatio(next);
    writePersistedLayout({interfaceHeight:next});
  },[]);
  const interfacePanelRef=useRef<HTMLDivElement>(null);
  const handleInterfaceSplitMove=useCallback((event:ReactPointerEvent)=>{
    if(event.buttons===0)return;
    const box=interfacePanelRef.current?.getBoundingClientRect();
    if(!box)return;
    const availableWidth=box.width-DIVIDER_SIZE_PX;
    const ratio=(event.clientX-box.left-DIVIDER_SIZE_PX/2)/availableWidth;
    handleInterfaceSplitResize(ratio);
  },[handleInterfaceSplitResize]);
  const handleInterfaceHeightMove=useCallback((event:ReactPointerEvent)=>{
    if(event.buttons===0)return;
    const box=interfacePanelRef.current?.getBoundingClientRect();
    if(!box)return;
    const availableHeight=box.height-DIVIDER_SIZE_PX;
    const ratio=(event.clientY-box.top-DIVIDER_SIZE_PX/2)/availableHeight;
    handleInterfaceHeightResize(ratio);
  },[handleInterfaceHeightResize]);
  useContextFocus(rootRef,workspace.focus);useDocumentScrollEdges(rootRef);
  const moveDivider=useCallback((index:0|1)=>(event:ReactPointerEvent)=>{
    if(event.buttons===0)return;
    const box=mainSplitRef.current?.getBoundingClientRect();
    if(!box || box.width<=DIVIDER_SIZE_PX*2)return;
    const availableWidth=box.width-DIVIDER_SIZE_PX*2;
    const targetRatio=(event.clientX-box.left-(index+.5)*DIVIDER_SIZE_PX)/availableWidth;
    resizeHorizontalDivider(index,targetRatio,box.width);
  },[resizeHorizontalDivider]);
  const payload=workspace.project;
  const scopedEnvironments=payload?.environments.filter((item:EnvironmentDoc)=>item.scope===workspace.workbenchView) || [];
  const activeHistoryProject=workspace.workbenchView==="main"?historyProject:null;
  const historicalEnvironments=activeHistoryProject?.environments.filter((item:EnvironmentDoc)=>item.scope===workspace.workbenchView) || [];
  const view=comparisonFocus ? {activeName:comparisonFocus.envName,sectionId:comparisonFocus.domain || "",ifaceSig:comparisonFocus.interface || "",designTab:comparisonFocus.internalFile || ""} : workspace.documentView;
  const onDocsFocus=(target:FocusInput)=>{
    const sameAspect=target.envName===view.activeName&&(target.domain||"")===view.sectionId&&(target.internalFile||"")===view.designTab;
    if(!sameAspect){
      if(openFeatures.length)setFeatureFocusInUrl([]);
      setCompareInterfaceSelection(null);setCompareInterfaceId("");setSelectedSourceId("");
      const url=new URL(window.location.href);url.searchParams.delete("iface");url.searchParams.delete("source");window.history.replaceState(null,"",url.pathname+url.search);
    }
    const targetEnv=scopedEnvironments.find(item=>item.name===target.envName);
    const targetDomain=targetEnv?.parts.domains.find(item=>item.name===target.domain);
    const targetAspect=targetDomain?.documents?.find(item=>`__document__:${item.path}`===target.internalFile);
    const targetInterface=targetDomain?.interfaces.some(item=>item.sig===target.interface);
    const currentHasTarget=!!targetEnv&&(!target.domain||!!targetDomain)&&(!target.internalFile||!!targetAspect)&&(!target.interface||targetInterface);
    if(activeHistoryProject&&!currentHasTarget){setComparisonFocus(target);return;}
    setComparisonFocus(null);
    workspace.setDocsFocus(target);
  };
  const env=scopedEnvironments.find(item=>item.name===view.activeName);
  const domain=env?.parts.domains.find(item=>item.name===view.sectionId);
  const selectedAspectPath=view.designTab.replace(/^__document__:/,"");
  const aspect=selectedAspectPath?domain?.documents?.find(item=>item.path===selectedAspectPath):domain?.documents?.[0];
  const iface=domain?.interfaces.find(item=>item.sig===view.ifaceSig);
  const previousEnv=historicalEnvironments.find(item=>item.name===view.activeName);
  const previousDomain=previousEnv?.parts.domains.find(item=>item.name===view.sectionId);
  const previousAspect=selectedAspectPath?previousDomain?.documents?.find(item=>item.path===selectedAspectPath):previousDomain?.documents?.find(item=>item.path===aspect?.path) || previousDomain?.documents?.[0];
  const activeEnv=env||previousEnv,activeDomain=domain||previousDomain,activeAspect=aspect||previousAspect;
  const comparisonInterfaces=[...new Set([...(aspect?.implementedInterfaces || []),...(previousAspect?.implementedInterfaces || [])])];
  const currentVersionLabel=payload?.projectVersionLabel || "当前版本";
  const previousVersionLabel=activeHistoryProject?.tag || "历史版本";
  const compareFocusKey=`${view.activeName}:${view.sectionId}:${view.designTab}`;
  const urlInterfaceSig=comparisonInterfaces.find(sig=>focusToken("i",JSON.stringify([workspace.selected,view.activeName,view.sectionId,view.designTab,sig]))===compareInterfaceId) || "";
  const compareInterfaceSig=activeHistoryProject&&(compareInterfaceSelection?.focusKey===compareFocusKey?compareInterfaceSelection.signature:urlInterfaceSig);
  const selectedInterfaceSig=compareInterfaceSig || iface?.sig || (activeHistoryProject?comparisonInterfaces[0] || "":"");
  const selectedInterface=aspect?.implementedInterfaces.includes(selectedInterfaceSig)?domain?.interfaces.find(item=>item.sig===selectedInterfaceSig):undefined;
  const previousInterface=previousAspect?.implementedInterfaces.includes(selectedInterfaceSig)?previousDomain?.interfaces.find(item=>item.sig===selectedInterfaceSig):undefined;
  const currentSourceFiles=aspect?.resolvedImplementationFiles || [];
  const previousSourceFiles=previousAspect?.resolvedImplementationFiles || [];
  const interfaceContentChanged=!!selectedInterface && !!previousInterface && selectedInterface.markdown.trim()!==previousInterface.markdown.trim();
  const demoSourceDiffState:SourceDiffState|undefined=demoComparison?{files:demoComparison.files.map(file=>({...file})),aspectStatus:demoComparison.files.length?"modified":"unchanged",addedLines:demoComparison.addedLines,removedLines:demoComparison.removedLines,error:"",loading:false}:undefined;
  const documentErrors=payload?.errors || [],documentWarnings=payload?.warnings || [];
  const floatingPreviewCounts=floatingPreviews.reduce<Record<string,number>>((counts,preview)=>{counts[preview.environmentName]=(counts[preview.environmentName]||0)+1;return counts;},{});
  const openFloatingPreview=(target:FloatingPreviewTarget)=>setFloatingPreviews(current=>[...current,{...target,id:nextPreviewId.current++,minimized:false}]);
  const closeFloatingPreview=(id:number)=>setFloatingPreviews(current=>current.filter(preview=>preview.id!==id));
  const minimizeFloatingPreview=(id:number)=>setFloatingPreviews(current=>current.map(preview=>preview.id===id?{...preview,minimized:true}:preview));
  const activateFloatingPreview=(id:number)=>setFloatingPreviews(current=>{const selected=current.find(preview=>preview.id===id);return selected?[...current.filter(preview=>preview.id!==id),{...selected,minimized:false}]:current;});
  const minimizedPreviewItems=floatingPreviews.filter(preview=>preview.minimized);
  const minimizedPreviewCounts=new Map<string,number>();
  for(const preview of minimizedPreviewItems)minimizedPreviewCounts.set(preview.environmentName,(minimizedPreviewCounts.get(preview.environmentName)||0)+1);
  const minimizedPreviewIndexes=new Map<string,number>();
  const minimizedPreviews=minimizedPreviewItems.map(preview=>{
    const index=(minimizedPreviewIndexes.get(preview.environmentName)||0)+1;
    minimizedPreviewIndexes.set(preview.environmentName,index);
    const count=minimizedPreviewCounts.get(preview.environmentName)||0;
    return {id:preview.id,environmentName:preview.environmentName,label:`${preview.environmentName}${count>1?` · ${index}`:""}`};
  });
  if(!workspace.viewReady){return <div ref={rootRef} className="workbench-root"><p className="workbench-empty">初始化中…</p></div>;}
  return <div ref={rootRef} className={`workbench-root${workspace.workbenchView==="demo" ? " workbench-demo-theme" : ""}`}>
    <div className="workbench-split" ref={mainSplitRef} style={{gridTemplateColumns:`minmax(0,${layout.paneWidths[0]}fr) ${DIVIDER_SIZE_PX}px minmax(0,${layout.paneWidths[1]}fr) ${DIVIDER_SIZE_PX}px minmax(0,${layout.paneWidths[2]}fr)`}}>
        <section className="workbench-card workbench-left" aria-label="Environment 和 Domain 内容">
          <header className="workbench-toolbar" aria-label="Environment 项目工具栏">
            <ProjectDockBar projects={initialProjects} selected={workspace.selected} loading={workspace.loading} listError={initialListError} onSelect={name=>{resetComparisonState();setFeatureFocusInUrl([]);void workspace.requestProjectSnapshot(name);}}/>
            {workspace.selected ? <button type="button" className="workbench-refresh" onClick={()=>{resetComparisonState();setFeatureFocusInUrl([]);void workspace.requestProjectSnapshot(workspace.selected);}}>刷新</button> : null}
            <div className="workbench-view-toggle" role="group" aria-label="切换显示模式">
              <button type="button" className={`workbench-view-btn${workspace.workbenchView==="main" ? " is-active" : ""}`} aria-pressed={workspace.workbenchView==="main"} onClick={()=>{setShowVersionComparison(false);setHistoryProject(null);setDemoComparison(null);setFeatureFocusInUrl([]);setComparisonFocus(null);setCompareInterfaceSelection(null);setCompareInterfaceId("");setSelectedSourceId("");const url=new URL(window.location.href);url.searchParams.delete("iface");url.searchParams.delete("source");window.history.replaceState(null,"",url.pathname+url.search);workspace.setWorkbenchView("main");}}>Main</button>
              <button type="button" className={`workbench-view-btn${workspace.workbenchView==="demo" ? " is-active" : ""}`} aria-pressed={workspace.workbenchView==="demo"} onClick={()=>{setShowVersionComparison(false);setHistoryProject(null);setDemoComparison(null);setFeatureFocusInUrl([]);setComparisonFocus(null);setCompareInterfaceSelection(null);setCompareInterfaceId("");setSelectedSourceId("");const url=new URL(window.location.href);url.searchParams.delete("iface");url.searchParams.delete("source");window.history.replaceState(null,"",url.pathname+url.search);if(workspace.workbenchView==="demo"){workspace.setWorkbenchView("main");}else{workspace.setWorkbenchView("demo");}}}>Demo</button>
            </div>
            {documentErrors.length ? <details className="workbench-diagnostics"><summary><span>{documentErrors.length} 个错误</span></summary><ul>{documentErrors.map((error,index)=><li className="workbench-diagnostic-error" key={`error:${index}`}>错误：{error}</li>)}</ul></details> : null}
            {workspace.selected && showVersionComparison ? <VersionComparison key={`${workspace.selected}:${workspace.workbenchView}`} projectId={workspace.selected} source={workspace.workbenchView==="demo"?"demo":"project"} currentVersionLabel={currentVersionLabel} initialTag={workspace.workbenchView==="demo"?demoComparisonTag:comparisonTag} onSelectedTagChange={workspace.workbenchView==="demo"?setDemoComparisonTagInUrl:setComparisonTagInUrl} onClose={resetComparisonState} onHistoryProjectChange={handleHistoryProjectChange} onDemoComparisonChange={handleDemoComparisonChange}/> : workspace.workbenchView==="main" ? payload?.projectVersionLabel ? <button type="button" className="workbench-version-badge" onClick={()=>{setHistoryProject(null);setComparisonFocus(null);setCompareInterfaceSelection(null);setShowVersionComparison(true);}}>{payload.projectVersionLabel}</button> : null : workspace.selected ? <button type="button" className="workbench-version-badge workbench-demo-version-button" onClick={()=>{setHistoryProject(null);setDemoComparison(null);setShowVersionComparison(true);}}>Demo 版本</button> : null}
          </header>
          {workspace.error ? <p role="alert" className="workbench-error">{workspace.error}</p> : null}
          {scopedEnvironments.length === 0 && historicalEnvironments.length === 0
            ? <main className="workbench-panel docs-workspace"><p className="workbench-empty">当前没有 scope={workspace.workbenchView} 的 Environment 文档{workspace.workbenchView==="demo" ? "（Demo 模式）" : ""}</p></main>
            : <main className="workbench-panel docs-workspace"><EnvironmentPanel environments={scopedEnvironments} previousEnvironments={historicalEnvironments} comparisonActive={!!activeHistoryProject} currentVersionLabel={currentVersionLabel} previousVersionLabel={previousVersionLabel} view={view} onDocsFocus={onDocsFocus} floatingPreviewCounts={floatingPreviewCounts} onOpenFloatingPreview={openFloatingPreview}/></main>
          }
        </section>
        <WorkbenchDivider className="workbench-v-splitter workbench-document-splitter" orientation="vertical" label="拖动调整 Environment/Domain 与 Aspect 宽度" min={0} max={1} value={layout.paneWidths[0]} onValueChange={value=>resizeHorizontalDivider(0,value,mainSplitRef.current?.getBoundingClientRect().width||0)} onPointerDown={layout.beginDrag} onPointerMove={moveDivider(0)} onPointerUp={layout.endDrag} onPointerCancel={layout.endDrag}/>
        <section className="workbench-card workbench-middle" aria-label="Aspect 内容"><main className="workbench-panel docs-workspace"><AspectPanel environments={scopedEnvironments} previousEnvironments={historicalEnvironments} comparisonActive={!!activeHistoryProject} currentVersionLabel={currentVersionLabel} previousVersionLabel={previousVersionLabel} view={view} onDocsFocus={onDocsFocus} openFeatures={openFeatures} onOpenFeaturesChange={setFeatureFocusInUrl}/></main></section>
      <WorkbenchDivider className="workbench-v-splitter" orientation="vertical" label="拖动调整结构与接口宽度" min={0} max={1} value={layout.paneWidths[0]+layout.paneWidths[1]} onValueChange={value=>resizeHorizontalDivider(1,value,mainSplitRef.current?.getBoundingClientRect().width||0)} onPointerDown={layout.beginDrag} onPointerMove={moveDivider(1)} onPointerUp={layout.endDrag} onPointerCancel={layout.endDrag}/>
        <section className="workbench-card workbench-interface" aria-label="接口" ref={interfacePanelRef} style={activeAspect ? {gridTemplateRows:`minmax(0,${interfaceHeightRatio}fr) ${DIVIDER_SIZE_PX}px minmax(0,${1-interfaceHeightRatio}fr)`} : undefined}>
          {activeAspect && activeEnv && activeDomain ? <>
            <div className="workbench-interface-navigation" style={{gridTemplateColumns:`minmax(0,${interfaceSplitRatio}fr) ${DIVIDER_SIZE_PX}px minmax(0,${1-interfaceSplitRatio}fr)`}}>
              <nav className="workbench-interface-list" aria-label="接口列表"><span className="domain-design-pane-label">接口</span>
                <ul className="domain-design-interface-list__items">{comparisonInterfaces.map(sig=>{
                  const current=aspect?.implementedInterfaces.includes(sig) || false;
                  const currentInterface=current?domain?.interfaces.find(item=>item.sig===sig):undefined;
                  const previous=previousAspect?.implementedInterfaces.includes(sig) || false;
                  const priorInterface=previous?previousDomain?.interfaces.find(item=>item.sig===sig):undefined;
                  const status=!previous?"added":!current?"removed":currentInterface?.markdown.trim()!==priorInterface?.markdown.trim()?"modified":undefined;
                  const cardInterface=currentInterface||priorInterface;
                  if(!cardInterface)return null;
                  return <li key={sig}><button type="button" data-env={activeEnv.name} data-domain={activeDomain.name} data-interface={sig} className={`design-method-list-item${sig===selectedInterfaceSig?" is-active":""}`} aria-current={sig===selectedInterfaceSig?"true":undefined} onClick={()=>{setCompareInterfaceSelection({focusKey:compareFocusKey,signature:sig});const id=focusToken("i",JSON.stringify([workspace.selected,view.activeName,view.sectionId,view.designTab,sig]));setCompareInterfaceId(activeHistoryProject?id:"");const url=new URL(window.location.href);if(activeHistoryProject)url.searchParams.set("iface",id);else url.searchParams.delete("iface");window.history.replaceState(null,"",url.pathname+url.search);if(current)onDocsFocus({envName:activeEnv.name,domain:activeDomain.name,internalFile:`__document__:${activeAspect.path}`,interface:sig});}}><InterfaceContractCard iface={cardInterface} status={activeHistoryProject?status:undefined}/></button></li>;
                })}</ul>
              </nav>
              <WorkbenchDivider className="workbench-interface-hsplitter" orientation="vertical" label="拖动调整接口列表与源码宽度" min={0.22} max={0.78} value={interfaceSplitRatio} onValueChange={handleInterfaceSplitResize} onPointerDown={layout.beginDrag} onPointerMove={handleInterfaceSplitMove} onPointerUp={layout.endDrag} onPointerCancel={layout.endDrag}/>
              <aside className="workbench-interface-source" aria-label="源码"><span className="domain-design-pane-label">源码</span>{activeHistoryProject && activeAspect && activeEnv && activeDomain ? <SourceDiff key={`${workspace.selected}:${activeHistoryProject.tag}:${activeEnv.name}.${activeDomain.name}.${activeAspect.aspect}`} project={workspace.selected} tag={activeHistoryProject.tag} aspect={`${activeEnv.name}.${activeDomain.name}.${activeAspect.aspect}`} currentSourceFiles={currentSourceFiles} currentFileStats={aspect ? aspect.resolvedImplementationFileStats || [] : []} previousSourceFiles={previousSourceFiles} selectedFileId={selectedSourceId} onFileSelect={path=>{const id=path?focusToken("s",path):"";setSelectedSourceId(id);const url=new URL(window.location.href);if(id)url.searchParams.set("source",id);else url.searchParams.delete("source");window.history.replaceState(null,"",url.pathname+url.search);}}/> : workspace.workbenchView==="demo" && demoComparison && activeAspect && activeEnv && activeDomain && demoSourceDiffState ? <SourceDiff key={`${workspace.selected}:demo:${demoComparison.tag}:${activeEnv.name}.${activeDomain.name}.${activeAspect.aspect}`} project={workspace.selected} tag={demoComparison.tag} aspect={`${activeEnv.name}.${activeDomain.name}.${activeAspect.aspect}`} state={demoSourceDiffState} emptyMessage="此版本与当前 Demo 没有源码差异" selectedFileId={selectedSourceId} onFileSelect={path=>{const id=path?focusToken("s",path):"";setSelectedSourceId(id);const url=new URL(window.location.href);if(id)url.searchParams.set("source",id);else url.searchParams.delete("source");window.history.replaceState(null,"",url.pathname+url.search);}}/> : aspect ? <SourceTree node={buildSourceTree(currentSourceFiles, new Map((aspect.resolvedImplementationFileStats || []).map(item=>[item.path,item.lineCount])))} maxLines={Math.max(0,...(aspect.resolvedImplementationFileStats || []).map(s=>s.lineCount))}/> : previousAspect ? <SourceTree node={buildSourceTree(previousSourceFiles, new Map((previousAspect.resolvedImplementationFileStats || []).map(item=>[item.path,item.lineCount])))} maxLines={Math.max(0,...(previousAspect.resolvedImplementationFileStats || []).map(s=>s.lineCount))}/> : null}</aside>
            </div>
            <WorkbenchDivider className="workbench-interface-hsplitter workbench-interface-vsplitter" orientation="horizontal" label="拖动调整接口/源码与伪代码区域高度" min={0.18} max={0.62} value={interfaceHeightRatio} onValueChange={handleInterfaceHeightResize} onPointerDown={layout.beginDrag} onPointerMove={handleInterfaceHeightMove} onPointerUp={layout.endDrag} onPointerCancel={layout.endDrag}/>
            {selectedInterface || previousInterface ? <section className="workbench-interface-reading">
              <div className="workbench-interface-pseudocode docs-workspace" role="tabpanel" aria-label="接口伪代码">{activeHistoryProject ? <VersionedDetail currentLabel={currentVersionLabel} previousLabel={previousVersionLabel} changed={interfaceContentChanged} current={selectedInterface ? <InterfaceExplanation iface={selectedInterface}/> : null} previous={previousInterface ? <InterfaceExplanation iface={previousInterface}/> : null}/> : selectedInterface ? <InterfaceExplanation iface={selectedInterface}/> : null}</div>
            </section> : <p className="workbench-empty">选择接口查看内容</p>}
          </> : <p className="workbench-empty">选择 Aspect 查看内容</p>}
        </section>
      <DomainAspectFrame containerRef={mainSplitRef} scopeKey={`${payload?.name}:${workspace.workbenchView}:${view.activeName}:${view.sectionId}`}/>
    </div>
    <FloatingPagePreview windows={floatingPreviews} onClose={closeFloatingPreview} onMinimize={minimizeFloatingPreview} onActivate={activateFloatingPreview}/>
    <WarningFloat warnings={workspace.workbenchView === "main" ? documentWarnings : []} minimizedPreviews={minimizedPreviews} onRestore={activateFloatingPreview}/>
  </div>;
}
